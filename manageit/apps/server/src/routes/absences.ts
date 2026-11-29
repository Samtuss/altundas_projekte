/**
 * /api/absences – Fehlstunden
 *
 * GET    /api/absences?from=&to=&subjectId=
 * POST   /api/absences       { date, hours, subjectId?, excused?, note? }
 * PATCH  /api/absences/:id
 * DELETE /api/absences/:id
 */
import { and, desc, eq, gte, lte } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db/index.js';
import { absences, subjects } from '../db/schema.js';
import { assertSubjectExists, HttpError, idParams, isoDate, subjectRef } from './common.js';

const absenceInput = z.strictObject({
  date: isoDate,
  hours: z.number().int().min(1).max(16),
  subjectId: z.number().int().positive().nullable().optional(),
  excused: z.boolean().optional(),
  note: z.string().max(500).nullable().optional(),
});

const listQuery = z.object({
  from: isoDate.optional(),
  to: isoDate.optional(),
  subjectId: z.coerce.number().int().positive().optional(),
});

export function absenceRoutes(app: FastifyInstance, db: Db) {
  const select = () =>
    db.select({ absence: absences, subject: subjectRef }).from(absences).leftJoin(subjects, eq(absences.subjectId, subjects.id));
  const toDto = (r: { absence: typeof absences.$inferSelect; subject: unknown }) => ({ ...r.absence, subject: r.subject });
  const getOne = (id: number) => {
    const row = select().where(eq(absences.id, id)).get();
    if (!row) throw new HttpError(404, 'Abwesenheit nicht gefunden');
    return toDto(row);
  };

  app.get('/api/absences', async (req) => {
    const q = listQuery.parse(req.query);
    return select()
      .where(
        and(
          q.from ? gte(absences.date, q.from) : undefined,
          q.to ? lte(absences.date, q.to) : undefined,
          q.subjectId ? eq(absences.subjectId, q.subjectId) : undefined,
        ),
      )
      .orderBy(desc(absences.date))
      .all()
      .map(toDto);
  });

  app.post('/api/absences', async (req, reply) => {
    const input = absenceInput.parse(req.body);
    assertSubjectExists(db, input.subjectId);
    const { id } = db.insert(absences).values(input).returning({ id: absences.id }).get();
    return reply.status(201).send(getOne(id));
  });

  app.patch('/api/absences/:id', async (req) => {
    const { id } = idParams.parse(req.params);
    const patch = absenceInput.partial().parse(req.body);
    getOne(id);
    assertSubjectExists(db, patch.subjectId);
    db.update(absences).set(patch).where(eq(absences.id, id)).run();
    return getOne(id);
  });

  app.delete('/api/absences/:id', async (req, reply) => {
    const { id } = idParams.parse(req.params);
    getOne(id);
    db.delete(absences).where(eq(absences.id, id)).run();
    return reply.status(204).send();
  });
}
