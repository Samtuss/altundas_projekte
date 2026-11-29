/**
 * Der eigentliche Abgleich Untis → Datenbank.
 *
 * Grundregeln:
 *  1. UPSERT: Gibt es einen Datensatz schon (gleicher Schlüssel), wird er aktualisiert,
 *     sonst neu angelegt. So entstehen nie Duplikate, egal wie oft der Sync läuft.
 *  2. Manuelle Events haben keinen externalKey → der Sync kann sie nie treffen.
 *  3. Was du selbst setzt (z. B. "erledigt" bei einer Prüfung), überschreibt der Sync nicht.
 *  4. Was in Untis verschwunden ist (z. B. abgesagte Prüfung), wird entfernt –
 *     aber NUR im abgefragten Zeitraum und NUR wenn die Abfrage geklappt hat.
 *  5. Alles passiert in einer Transaktion: entweder ganz oder gar nicht.
 */
import { and, eq, gte, inArray, lte } from 'drizzle-orm';
import type { Exam, Lesson } from 'webuntis';
import type { Db } from '../db/index.js';
import { events, lessons, subjects } from '../db/schema.js';
import { addDays, fromIsoDate, startOfWeek } from '../lib/dates.js';
import { isHiddenByDefault, mapExam, mapLesson, type MappedSubject } from '../untis/mappers.js';
import type { UntisSource } from '../untis/source.js';

export interface SyncOptions {
  /** Wie viele Wochen Stundenplan ab Montag dieser Woche (Standard 4) */
  timetableWeeks?: number;
  /** Wie viele Tage Prüfungen ab heute (Standard 90) */
  examDays?: number;
}

export interface SyncStats {
  subjectsCreated: number;
  lessons: { upserted: number; removed: number } | null;
  exams: { upserted: number; removed: number } | null;
}

export interface SyncOutcome {
  stats: SyncStats;
  warnings: string[];
}

const errMsg = (err: unknown) => String((err as Error)?.message ?? err);

export async function syncFromUntis(db: Db, source: UntisSource, today: string, opts: SyncOptions = {}): Promise<SyncOutcome> {
  const ttFrom = startOfWeek(today);
  const ttTo = addDays(ttFrom, (opts.timetableWeeks ?? 4) * 7 - 1);
  const exFrom = today;
  const exTo = addDays(today, opts.examDays ?? 90);
  const warnings: string[] = [];

  // ── 1. Daten holen (nacheinander, damit ein Re-Login nicht doppelt passiert) ──
  let rawLessons: Lesson[] | null = null;
  let rawExams: Exam[] | null = null;
  try {
    rawLessons = await source.fetchTimetable(fromIsoDate(ttFrom), fromIsoDate(ttTo));
  } catch (err) {
    warnings.push(`Stundenplan: ${errMsg(err)}`);
  }
  try {
    rawExams = await source.fetchExams(fromIsoDate(exFrom), fromIsoDate(exTo));
  } catch (err) {
    warnings.push(`Prüfungen: ${errMsg(err)}`);
  }
  if (rawLessons === null && rawExams === null) throw new Error(warnings.join(' | '));

  // ── 2. In die DB schreiben (eine Transaktion) ──
  const stats: SyncStats = { subjectsCreated: 0, lessons: null, exams: null };
  const nowIso = new Date().toISOString();

  db.transaction((tx) => {
    // Fach über den Kurznamen finden oder anlegen. Cache spart doppelte Abfragen.
    const subjectIds = new Map<string, number>();
    const ensureSubject = (s: MappedSubject): number => {
      const cached = subjectIds.get(s.name);
      if (cached) return cached;
      const existing = tx.select().from(subjects).where(eq(subjects.name, s.name)).get();
      let id: number;
      if (existing) {
        id = existing.id;
        // Nur Untis-Infos ergänzen – deine Einstellungen (Schwierigkeit usw.) bleiben unberührt
        if ((s.longName && s.longName !== existing.longName) || (s.untisId && s.untisId !== existing.untisId)) {
          tx.update(subjects)
            .set({ longName: s.longName ?? existing.longName, untisId: s.untisId ?? existing.untisId })
            .where(eq(subjects.id, id))
            .run();
        }
      } else {
        id = tx
          .insert(subjects)
          .values({ name: s.name, longName: s.longName, untisId: s.untisId, hidden: isHiddenByDefault(s.name) })
          .returning({ id: subjects.id })
          .get().id;
        stats.subjectsCreated++;
      }
      subjectIds.set(s.name, id);
      return id;
    };

    // ── Stundenplan ──
    if (rawLessons) {
      const lessonKey = (l: { untisId: number; date: string; start: string }) => `${l.untisId}|${l.date}|${l.start}`;
      const seen = new Set<string>();
      for (const l of rawLessons.map(mapLesson)) {
        if (l.date < ttFrom || l.date > ttTo || seen.has(lessonKey(l))) continue;
        seen.add(lessonKey(l));
        const data = {
          subjectId: l.subject ? ensureSubject(l.subject) : null,
          end: l.end,
          status: l.status,
          room: l.room,
          teacher: l.teacher,
          originalTeacher: l.originalTeacher,
          info: l.info,
          updatedAt: nowIso,
        };
        tx.insert(lessons)
          .values({ untisId: l.untisId, date: l.date, start: l.start, ...data })
          .onConflictDoUpdate({ target: [lessons.untisId, lessons.date, lessons.start], set: data })
          .run();
      }
      // Stunden, die Untis im Zeitraum nicht mehr liefert, entfernen
      const stale = tx
        .select({ id: lessons.id, untisId: lessons.untisId, date: lessons.date, start: lessons.start })
        .from(lessons)
        .where(and(gte(lessons.date, ttFrom), lte(lessons.date, ttTo)))
        .all()
        .filter((r) => !seen.has(lessonKey(r)))
        .map((r) => r.id);
      if (stale.length) tx.delete(lessons).where(inArray(lessons.id, stale)).run();
      stats.lessons = { upserted: seen.size, removed: stale.length };
    }

    // ── Prüfungen → Events ──
    if (rawExams) {
      const seen = new Set<string>();
      for (const e of rawExams.map(mapExam)) {
        if (seen.has(e.externalKey)) continue;
        seen.add(e.externalKey);
        // Bewusst OHNE "done": das gehört dir und wird beim Sync nie zurückgesetzt
        const data = {
          subjectId: e.subjectName ? ensureSubject({ name: e.subjectName }) : null,
          type: e.type,
          untisType: e.untisType,
          date: e.date,
          startTime: e.startTime,
          endTime: e.endTime,
          title: e.title,
          description: e.description,
          updatedAt: nowIso,
        };
        tx.insert(events)
          .values({ ...data, source: 'untis', externalKey: e.externalKey })
          .onConflictDoUpdate({ target: events.externalKey, set: data })
          .run();
      }
      // Untis-Prüfungen im Zeitraum, die es nicht mehr gibt (abgesagt/verschoben), entfernen.
      // Manuelle Events sind durch source = 'untis' ausgeschlossen.
      const stale = tx
        .select({ id: events.id, key: events.externalKey })
        .from(events)
        .where(and(eq(events.source, 'untis'), gte(events.date, exFrom), lte(events.date, exTo)))
        .all()
        .filter((r) => !r.key || !seen.has(r.key))
        .map((r) => r.id);
      if (stale.length) tx.delete(events).where(inArray(events.id, stale)).run();
      stats.exams = { upserted: seen.size, removed: stale.length };
    }
  });

  return { stats, warnings };
}
