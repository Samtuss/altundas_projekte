/**
 * /api/timetable – Stundenplan einer Woche
 *
 * GET /api/timetable?date=2026-12-02&includeHidden=true
 *   date: irgendein Tag der gewünschten Woche (Standard: heute)
 *
 * Liefert Mo–Fr immer, Sa/So nur wenn dort Stunden sind.
 */
import { and, asc, eq, gte, isNull, lte, or } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db/index.js';
import { lessons, subjects } from '../db/schema.js';
import { addDays, startOfWeek, toIsoDate } from '../lib/dates.js';
import { boolQuery, isoDate, subjectRef } from './common.js';

const query = z.object({ date: isoDate.optional(), includeHidden: boolQuery.optional() });

export function timetableRoutes(app: FastifyInstance, db: Db, clock: () => Date) {
  app.get('/api/timetable', async (req) => {
    const q = query.parse(req.query);
    const weekStart = startOfWeek(q.date ?? toIsoDate(clock()));
    const weekEnd = addDays(weekStart, 6);

    const rows = db
      .select({ lesson: lessons, subject: subjectRef })
      .from(lessons)
      .leftJoin(subjects, eq(lessons.subjectId, subjects.id))
      .where(
        and(
          gte(lessons.date, weekStart),
          lte(lessons.date, weekEnd),
          q.includeHidden ? undefined : or(isNull(subjects.id), eq(subjects.hidden, false)),
        ),
      )
      .orderBy(asc(lessons.date), asc(lessons.start))
      .all();

    const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).map((date) => ({
      date,
      lessons: rows
        .filter((r) => r.lesson.date === date)
        .map(({ lesson: { untisId: _u, updatedAt: _t, subjectId: _s, ...l }, subject }) => ({ ...l, subject })),
    }));

    return {
      weekStart,
      weekEnd,
      // Wochenende nur, wenn dort Unterricht ist
      days: days.filter((d, i) => i < 5 || d.lessons.length > 0),
    };
  });
}
