/**
 * Holt die Daten für den Lernplan aus der DB und rechnet ihn aus.
 * Wird von /api/plan, dem iCal-Export und der Abend-Benachrichtigung benutzt.
 */
import { buildStudyPlan, type StudyPlan } from '@manageit/core';
import { and, eq, gt, isNull, or } from 'drizzle-orm';
import type { Db } from './db/index.js';
import { events, subjects } from './db/schema.js';

/** Bedingung: Fach nicht ausgeblendet (oder gar kein Fach) */
export const visibleSubject = or(isNull(subjects.id), eq(subjects.hidden, false));

export function computeStudyPlan(db: Db, today: string): StudyPlan {
  const rows = db
    .select({ event: events })
    .from(events)
    .leftJoin(subjects, eq(events.subjectId, subjects.id))
    .where(and(gt(events.date, today), eq(events.done, false), visibleSubject))
    .all();

  return buildStudyPlan(
    rows.map(({ event: e }) => ({
      id: e.id,
      type: e.type,
      date: e.date,
      title: e.title,
      subjectId: e.subjectId,
      done: e.done,
      studyDays: e.studyDays,
    })),
    db.select().from(subjects).all(),
    today,
  );
}
