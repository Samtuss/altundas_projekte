/**
 * /api/subjects – Fächer und ihre Einstellungen
 *
 * GET   /api/subjects
 * PATCH /api/subjects/:id   { difficulty, studyDays, maxAbsences, hidden }
 *
 * Fächer werden vom Sync angelegt. Name/Langname kommen aus Untis und sind nicht änderbar.
 */
import { asc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db/index.js';
import { subjects } from '../db/schema.js';
import { HttpError, idParams } from './common.js';

const subjectPatch = z.strictObject({
  difficulty: z.number().int().min(1).max(5).optional(),
  studyDays: z.number().int().min(0).max(60).nullable().optional(),
  maxAbsences: z.number().int().min(0).max(1000).nullable().optional(),
  hidden: z.boolean().optional(),
});

export function subjectRoutes(app: FastifyInstance, db: Db) {
  app.get('/api/subjects', async () => db.select().from(subjects).orderBy(asc(subjects.name)).all());

  app.patch('/api/subjects/:id', async (req) => {
    const { id } = idParams.parse(req.params);
    const patch = subjectPatch.parse(req.body);
    const updated = db.update(subjects).set(patch).where(eq(subjects.id, id)).returning().get();
    if (!updated) throw new HttpError(404, 'Fach nicht gefunden');
    return updated;
  });
}
