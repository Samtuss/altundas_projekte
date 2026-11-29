/**
 * Fehlstunden-Werkzeuge (Phase 5)
 *
 * GET  /api/absences/summary          Fehlstunden pro Fach im Vergleich zum Limit
 * POST /api/absences/day              { date, excused?, note? } – ganzen Fehltag eintragen:
 *                                     legt pro Fach eine Abwesenheit mit der Anzahl Stunden an
 * GET  /api/absences/planner?days=21  Abwesenheits-Planer: Wie gut eignet sich jeder Schultag?
 */
import { absenceSummaries, assessAbsenceDays, bestAbsenceDays } from '@manageit/core';
import { and, eq, gt, lte, ne } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db/index.js';
import { absences, events, lessons, subjects } from '../db/schema.js';
import { addDays, toIsoDate } from '../lib/dates.js';
import { visibleSubject } from '../plan-data.js';
import { HttpError, isoDate } from './common.js';

export function absenceToolRoutes(app: FastifyInstance, db: Db, clock: () => Date) {
  const visibleSubjects = () => db.select().from(subjects).where(eq(subjects.hidden, false)).all();

  const usedHours = () => {
    const map = new Map<number, number>();
    for (const a of db.select().from(absences).all()) if (a.subjectId != null) map.set(a.subjectId, (map.get(a.subjectId) ?? 0) + a.hours);
    return map;
  };

  app.get('/api/absences/summary', async () => {
    const subs = visibleSubjects();
    const byId = new Map(subs.map((s) => [s.id, s]));
    const all = db.select().from(absences).all();
    return {
      totalHours: all.reduce((s, a) => s + a.hours, 0),
      unexcusedHours: all.filter((a) => !a.excused).reduce((s, a) => s + a.hours, 0),
      subjects: absenceSummaries(all, subs)
        .map((s) => ({ ...s, subject: { id: s.subjectId, name: byId.get(s.subjectId)!.name, longName: byId.get(s.subjectId)!.longName } }))
        .sort((a, b) => (b.percent ?? -1) - (a.percent ?? -1) || b.hours - a.hours),
    };
  });

  app.post('/api/absences/day', async (req, reply) => {
    const input = z
      .strictObject({ date: isoDate, excused: z.boolean().optional(), note: z.string().max(500).nullable().optional() })
      .parse(req.body);

    const dayLessons = db
      .select({ subjectId: lessons.subjectId })
      .from(lessons)
      .leftJoin(subjects, eq(lessons.subjectId, subjects.id))
      .where(and(eq(lessons.date, input.date), ne(lessons.status, 'entfall'), visibleSubject))
      .all();
    if (dayLessons.length === 0) throw new HttpError(400, 'An diesem Tag hast du laut Stundenplan keinen Unterricht.');

    const perSubject = new Map<number | null, number>();
    for (const l of dayLessons) perSubject.set(l.subjectId, (perSubject.get(l.subjectId) ?? 0) + 1);

    const created = db.transaction((tx) =>
      [...perSubject].map(([subjectId, hours]) =>
        tx
          .insert(absences)
          .values({ date: input.date, hours, subjectId, excused: input.excused ?? false, note: input.note ?? null })
          .returning()
          .get(),
      ),
    );
    return reply.status(201).send({ created: created.length, hours: dayLessons.length, absences: created });
  });

  app.get('/api/absences/planner', async (req) => {
    const q = z
      .object({ days: z.coerce.number().int().min(1).max(28).optional(), date: isoDate.optional() })
      .parse(req.query);
    const today = q.date ?? toIsoDate(clock());
    const horizon = q.days ?? 21;
    const until = addDays(today, horizon);

    const plannerLessons = db
      .select({ date: lessons.date, subjectId: lessons.subjectId, status: lessons.status })
      .from(lessons)
      .leftJoin(subjects, eq(lessons.subjectId, subjects.id))
      .where(and(gt(lessons.date, today), lte(lessons.date, until), visibleSubject))
      .all();
    const plannerEvents = db
      .select({ date: events.date, subjectId: events.subjectId, type: events.type, title: events.title, done: events.done })
      .from(events)
      .where(and(gt(events.date, today), lte(events.date, addDays(until, 7))))
      .all();

    const days = assessAbsenceDays(plannerLessons, plannerEvents, visibleSubjects(), usedHours(), today, { horizonDays: horizon });
    return { today, horizonDays: horizon, best: bestAbsenceDays(days, 3), days };
  });
}
