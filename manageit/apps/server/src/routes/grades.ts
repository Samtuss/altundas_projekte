/**
 * /api/grades – Noten (Phase 5)
 *
 * GET    /api/grades?subjectId=
 * GET    /api/grades/summary     Schnitt + Status pro Fach (kritische zuerst)
 * POST   /api/grades             { subjectId, grade, weight?, date, kind?, note? }
 * PATCH  /api/grades/:id
 * DELETE /api/grades/:id
 */
import { gradeSummaries } from '@manageit/core';
import { desc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db/index.js';
import { grades, subjects } from '../db/schema.js';
import { assertSubjectExists, HttpError, idParams, isoDate, subjectRef } from './common.js';

const gradeInput = z.strictObject({
  subjectId: z.number().int().positive(),
  grade: z.number().int().min(1, 'Note 1–5').max(5, 'Note 1–5'),
  weight: z.number().min(0.1).max(10).optional(),
  date: isoDate,
  kind: z.string().trim().max(50).nullable().optional(),
  note: z.string().max(500).nullable().optional(),
});

const STATUS_ORDER = { kritisch: 0, achtung: 1, gut: 2 } as const;

export function gradeRoutes(app: FastifyInstance, db: Db) {
  const select = () => db.select({ grade: grades, subject: subjectRef }).from(grades).innerJoin(subjects, eq(grades.subjectId, subjects.id));
  const toDto = (r: { grade: typeof grades.$inferSelect; subject: unknown }) => ({ ...r.grade, subject: r.subject });
  const getOne = (id: number) => {
    const row = select().where(eq(grades.id, id)).get();
    if (!row) throw new HttpError(404, 'Note nicht gefunden');
    return toDto(row);
  };

  app.get('/api/grades', async (req) => {
    const { subjectId } = z.object({ subjectId: z.coerce.number().int().positive().optional() }).parse(req.query);
    return select()
      .where(subjectId ? eq(grades.subjectId, subjectId) : undefined)
      .orderBy(desc(grades.date), desc(grades.id))
      .all()
      .map(toDto);
  });

  app.get('/api/grades/summary', async () => {
    const all = db.select().from(grades).all();
    const subjectById = new Map(db.select(subjectRef).from(subjects).all().map((s) => [s.id, s]));
    return gradeSummaries(all)
      .map((s) => ({ ...s, subject: subjectById.get(s.subjectId) ?? null }))
      .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.average - a.average);
  });

  app.post('/api/grades', async (req, reply) => {
    const input = gradeInput.parse(req.body);
    assertSubjectExists(db, input.subjectId);
    const { id } = db.insert(grades).values(input).returning({ id: grades.id }).get();
    return reply.status(201).send(getOne(id));
  });

  app.patch('/api/grades/:id', async (req) => {
    const { id } = idParams.parse(req.params);
    const patch = gradeInput.partial().parse(req.body);
    getOne(id);
    assertSubjectExists(db, patch.subjectId);
    db.update(grades).set(patch).where(eq(grades.id, id)).run();
    return getOne(id);
  });

  app.delete('/api/grades/:id', async (req, reply) => {
    const { id } = idParams.parse(req.params);
    getOne(id);
    db.delete(grades).where(eq(grades.id, id)).run();
    return reply.status(204).send();
  });
}
