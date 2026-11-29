/**
 * Fehlstunden: Übersicht pro Fach und Abwesenheits-Planer.
 */
import { diffDays } from './dates.js';
import { difficultyFactor, type EventType } from './settings.js';

// ─── Übersicht ───────────────────────────────────────────────────────────────

export interface AbsenceEntry {
  date: string;
  hours: number;
  subjectId: number | null;
  excused: boolean;
}

export interface LimitSubject {
  id: number;
  name: string;
  difficulty: number;
  maxAbsences: number | null;
}

export type AbsenceStatus = 'ok' | 'achtung' | 'limit';

export interface AbsenceSummary {
  subjectId: number;
  hours: number;
  unexcused: number;
  limit: number | null;
  /** Anteil vom Limit in Prozent (null, wenn kein Limit eingetragen) */
  percent: number | null;
  /** Wie viele Stunden noch gehen, bevor das Limit überschritten ist */
  remaining: number | null;
  status: AbsenceStatus;
}

/** Ab diesem Anteil vom Limit wird gewarnt */
export const ABSENCE_WARN_PERCENT = 75;

export function absenceSummaries(absences: AbsenceEntry[], subjects: LimitSubject[]): AbsenceSummary[] {
  return subjects.map((s) => {
    const mine = absences.filter((a) => a.subjectId === s.id);
    const hours = mine.reduce((sum, a) => sum + a.hours, 0);
    const unexcused = mine.filter((a) => !a.excused).reduce((sum, a) => sum + a.hours, 0);
    const limit = s.maxAbsences;
    const percent = limit != null && limit > 0 ? Math.round((hours / limit) * 100) : null;
    const remaining = limit != null ? limit - hours : null;
    // "limit": Limit erreicht oder überschritten – jede weitere Stunde wäre zu viel
    const status: AbsenceStatus =
      remaining != null && remaining <= 0 ? 'limit' : percent != null && percent >= ABSENCE_WARN_PERCENT ? 'achtung' : 'ok';
    return { subjectId: s.id, hours, unexcused, limit, percent, remaining, status };
  });
}

// ─── Abwesenheits-Planer ────────────────────────────────────────────────────

export interface PlannerLesson {
  date: string;
  subjectId: number | null;
  /** Entfall-Stunden verpasst man nicht */
  status: 'normal' | 'entfall' | 'vertretung' | 'geaendert';
}

export interface PlannerEvent {
  date: string;
  subjectId: number | null;
  type: EventType;
  title: string;
  done: boolean;
}

export type DayRating = 'gut' | 'mittel' | 'schlecht' | 'ausgeschlossen';

export interface DayAssessment {
  date: string;
  /** Stunden, die du an dem Tag verpassen würdest (ohne Entfall) */
  lessons: number;
  cancelled: number;
  /** Je niedriger, desto besser eignet sich der Tag. null = ausgeschlossen */
  cost: number | null;
  rating: DayRating;
  /** Warum der Tag ausgeschlossen ist (harte Regel) */
  excludedBecause: string | null;
  /** Kurze Begründungen, wichtigste zuerst */
  reasons: string[];
}

export interface PlannerOptions {
  /** Wie viele Tage voraus bewertet werden (Standard 21) */
  horizonDays?: number;
  /** Prüfungen innerhalb so vieler Tage nach dem Fehltag zählen als "verpasster Stoff" */
  examWindowDays?: number;
}

const EXAM_WEIGHT: Partial<Record<EventType, number>> = { schularbeit: 1.5, test: 1, praesentation: 0.7 };
const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Bewertet jeden kommenden Schultag: Wie "teuer" wäre es, an diesem Tag zu fehlen?
 *
 * Kosten setzen sich zusammen aus:
 *  1. Schwierigkeit: jede verpasste Stunde × Schwierigkeitsfaktor des Fachs (0,6–1,4)
 *  2. Prüfungsstoff: Stunden eines Fachs, in dem bald eine Prüfung ist, kosten extra –
 *     je näher die Prüfung, desto mehr (SA × 1,5, Test × 1, Präsentation × 0,7)
 *  3. Fehlstunden-Druck: Fächer, die durch den Tag nahe ans Limit kommen, kosten extra
 *
 * Harte Regeln (Tag wird nie vorgeschlagen):
 *  - Ein Fach würde über sein Fehlstunden-Limit kommen
 *  - An dem Tag ist eine Prüfung oder Präsentation (die würdest du verpassen)
 */
export function assessAbsenceDays(
  lessons: PlannerLesson[],
  events: PlannerEvent[],
  subjects: LimitSubject[],
  usedHours: Map<number, number>,
  today: string,
  opts: PlannerOptions = {},
): DayAssessment[] {
  const horizon = opts.horizonDays ?? 21;
  const window = opts.examWindowDays ?? 7;
  const subjectById = new Map(subjects.map((s) => [s.id, s]));
  const name = (id: number) => subjectById.get(id)?.name ?? '?';
  const openExams = events.filter((e) => !e.done && EXAM_WEIGHT[e.type] != null);

  const days = [...new Set(lessons.map((l) => l.date))].filter((d) => d > today && diffDays(today, d) <= horizon).sort();

  return days.map((date): DayAssessment => {
    const dayLessons = lessons.filter((l) => l.date === date);
    const attended = dayLessons.filter((l) => l.status !== 'entfall');
    const cancelled = dayLessons.length - attended.length;

    // Verpasste Stunden pro Fach
    const perSubject = new Map<number, number>();
    for (const l of attended) if (l.subjectId != null) perSubject.set(l.subjectId, (perSubject.get(l.subjectId) ?? 0) + 1);

    const base = { date, lessons: attended.length, cancelled };

    // ── Harte Regel 1: Fehlstunden-Limit ──
    for (const [sid, n] of perSubject) {
      const limit = subjectById.get(sid)?.maxAbsences;
      const used = usedHours.get(sid) ?? 0;
      if (limit != null && used + n > limit) {
        return {
          ...base,
          cost: null,
          rating: 'ausgeschlossen',
          excludedBecause: `${name(sid)} käme über das Limit (${used} + ${n} > ${limit} Fehlstunden)`,
          reasons: [],
        };
      }
    }

    // ── Harte Regel 2: Prüfung an diesem Tag ──
    const examToday = openExams.find((e) => e.date === date);
    if (examToday) {
      return { ...base, cost: null, rating: 'ausgeschlossen', excludedBecause: `An dem Tag ist „${examToday.title}“`, reasons: [] };
    }

    if (attended.length === 0) {
      return { ...base, cost: 0, rating: 'gut', excludedBecause: null, reasons: ['Alle Stunden entfallen ohnehin'] };
    }

    // ── Kosten ──
    const reasons: { weight: number; text: string }[] = [];
    let cost = 0;

    // 1. Schwierigkeit
    let diffCost = 0;
    for (const [sid, n] of perSubject) diffCost += n * difficultyFactor(subjectById.get(sid)?.difficulty ?? 3);
    cost += diffCost;
    const hardest = [...perSubject.keys()].filter((sid) => (subjectById.get(sid)?.difficulty ?? 3) >= 4);
    if (hardest.length) reasons.push({ weight: diffCost, text: `Schwere Fächer: ${hardest.map(name).join(', ')}` });

    // 2. Verpasster Prüfungsstoff
    for (const [sid, n] of perSubject) {
      const upcoming = openExams
        .filter((e) => e.subjectId === sid && e.date > date && diffDays(date, e.date) <= window)
        .sort((a, b) => a.date.localeCompare(b.date))[0];
      if (!upcoming) continue;
      const daysBefore = diffDays(date, upcoming.date);
      const closeness = (window + 1 - daysBefore) / window; // 1 Tag vorher ≈ 1, 7 Tage vorher ≈ 0,14
      const examCost = n * 2 * EXAM_WEIGHT[upcoming.type]! * closeness;
      cost += examCost;
      reasons.push({
        weight: examCost,
        text: `${name(sid)}: „${upcoming.title}“ ${daysBefore === 1 ? 'am nächsten Tag' : `${daysBefore} Tage später`} – du verpasst Stoff`,
      });
    }

    // 3. Fehlstunden-Druck (ab 50 % vom Limit)
    for (const [sid, n] of perSubject) {
      const limit = subjectById.get(sid)?.maxAbsences;
      if (!limit) continue;
      const after = (usedHours.get(sid) ?? 0) + n;
      const pressure = after / limit;
      if (pressure < 0.5) continue;
      const limitCost = 4 * (pressure - 0.5) * n;
      cost += limitCost;
      reasons.push({ weight: limitCost, text: `${name(sid)}: danach ${after} von ${limit} Fehlstunden` });
    }

    if (cancelled > 0) reasons.push({ weight: -1, text: `${cancelled} Stunde(n) entfallen ohnehin` });
    if (attended.length <= 4) reasons.push({ weight: -0.5, text: `Nur ${attended.length} Stunde(n)` });

    // Grobe Einordnung relativ zu einem "normalen" Tag (6 mittelschwere Stunden ≈ 6)
    const rating: DayRating = cost <= 4.5 ? 'gut' : cost <= 8 ? 'mittel' : 'schlecht';
    return {
      ...base,
      cost: round1(cost),
      rating,
      excludedBecause: null,
      reasons: reasons.sort((a, b) => b.weight - a.weight).map((r) => r.text),
    };
  });
}

/** Die besten Tage zum Fehlen (aufsteigend nach Kosten, ohne ausgeschlossene) */
export function bestAbsenceDays(assessed: DayAssessment[], count = 3): DayAssessment[] {
  return assessed
    .filter((d) => d.cost != null)
    .sort((a, b) => a.cost! - b.cost! || a.date.localeCompare(b.date))
    .slice(0, count);
}
