/**
 * /api/events – Termine (Tests, Schularbeiten, Präsentationen, HÜs, Sonstiges)
 *
 * GET    /api/events?from=&to=&type=&done=&includeHidden=
 * GET    /api/events/:id
 * POST   /api/events          manuellen Termin anlegen
 * PATCH  /api/events/:id      ändern (Untis-Termine: nur "done" und "studyDays")
 * DELETE /api/events/:id      löschen (nur manuelle Termine)
 */
import { and, asc, eq, gte, isNull, lte, or, type SQL } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db/index.js';
import { EVENT_TYPES, events, subjects } from '../db/schema.js';
import { toIsoDate } from '../lib/dates.js';
import { assertSubjectExists, boolQuery, HttpError, idParams, isoDate, subjectRef, time } from './common.js';

// strictObject: unbekannte Felder (Tippfehler, "source", "externalKey" …) → 400
const eventInput = z.strictObject({
  type: z.enum(EVENT_TYPES),
  date: isoDate,
  startTime: time.nullable().optional(),
  endTime: time.nullable().optional(),
  title: z.string().trim().min(1, 'Titel darf nicht leer sein').max(200),
  description: z.string().max(5000).nullable().optional(),
  subjectId: z.number().int().positive().nullable().optional(),
  done: z.boolean().optional(),
  studyDays: z.number().int().min(0).max(60).nullable().optional(),
});
const eventPatch = eventInput.partial();

/** Diese Felder gehören dir und dürfen auch bei Untis-Terminen geändert werden */
const USER_FIELDS_ON_UNTIS_EVENTS = new Set(['done', 'studyDays']);

const listQuery = z.object({
  from: isoDate.optional(),
  to: isoDate.optional(),
  type: z.enum(EVENT_TYPES).optional(),
  done: boolQuery.optional(),
  includeHidden: boolQuery.optional(),
});

function selectEvents(db: Db) {
  return db.select({ event: events, subject: subjectRef }).from(events).leftJoin(subjects, eq(events.subjectId, subjects.id));
}

type Joined = { event: typeof events.$inferSelect; subject: { id: number; name: string; longName: string | null } | null };
const toDto = ({ event, subject }: Joined) => {
  const { externalKey: _key, ...rest } = event;
  return { ...rest, subject };
};

export function eventRoutes(app: FastifyInstance, db: Db, clock: () => Date) {
  const getOne = (id: number) => {
    const row = selectEvents(db).where(eq(events.id, id)).get();
    if (!row) throw new HttpError(404, 'Termin nicht gefunden');
    return row;
  };

  app.get('/api/events', async (req) => {
    const q = listQuery.parse(req.query);
    const conds: (SQL | undefined)[] = [
      gte(events.date, q.from ?? toIsoDate(clock())), // Standard: ab heute
      q.to ? lte(events.date, q.to) : undefined,
      q.type ? eq(events.type, q.type) : undefined,
      q.done !== undefined ? eq(events.done, q.done) : undefined,
      q.includeHidden ? undefined : or(isNull(subjects.id), eq(subjects.hidden, false)),
    ];
    const rows = selectEvents(db)
      .where(and(...conds))
      .orderBy(asc(events.date), asc(events.startTime))
      .all();
    return rows.map(toDto);
  });

  app.get('/api/events/:id', async (req) => toDto(getOne(idParams.parse(req.params).id)));

  app.post('/api/events', async (req, reply) => {
    const input = eventInput.parse(req.body);
    assertSubjectExists(db, input.subjectId);
    const { id } = db.insert(events).values({ ...input, source: 'manuell' }).returning({ id: events.id }).get();
    return reply.status(201).send(toDto(getOne(id)));
  });

  app.patch('/api/events/:id', async (req) => {
    const { id } = idParams.parse(req.params);
    const patch = eventPatch.parse(req.body);
    const { event } = getOne(id);

    // Untis-Termine würden beim nächsten Sync ohnehin überschrieben → nur eigene Felder erlauben
    if (event.source === 'untis' && Object.keys(patch).some((k) => !USER_FIELDS_ON_UNTIS_EVENTS.has(k))) {
      throw new HttpError(409, 'Termine aus Untis werden beim Sync überschrieben. Hier kannst du nur "done" und "studyDays" ändern.');
    }
    assertSubjectExists(db, patch.subjectId);
    db.update(events)
      .set({ ...patch, updatedAt: new Date().toISOString() })
      .where(eq(events.id, id))
      .run();
    return toDto(getOne(id));
  });

  app.delete('/api/events/:id', async (req, reply) => {
    const { id } = idParams.parse(req.params);
    const { event } = getOne(id);
    if (event.source === 'untis') {
      throw new HttpError(409, 'Termine aus Untis kommen beim nächsten Sync zurück. Markiere ihn stattdessen als erledigt.');
    }
    db.delete(events).where(eq(events.id, id)).run();
    return reply.status(204).send();
  });
}
