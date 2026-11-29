/**
 * iCal-Export (Phase 5)
 *
 * GET  /api/calendar                          Abo-Link anzeigen (Login nötig)
 * POST /api/calendar/rotate                   neuen Link erzeugen, der alte wird ungültig
 * GET  /api/calendar/<token>/manageit.ics     der Kalender selbst (ohne Login!)
 *
 * Kalender-Apps können sich nicht einloggen. Darum steckt ein langer, geheimer Token
 * im Link – wer den Link kennt, sieht deine Termine. Nicht teilen; bei Bedarf neu erzeugen.
 */
import { timingSafeEqual } from 'node:crypto';
import { and, eq, gte, lte } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db/index.js';
import { events, subjects } from '../db/schema.js';
import { getOrCreateSetting, randomToken, setSetting } from '../db/settings.js';
import { buildIcs } from '../ical.js';
import { addDays, toIsoDate } from '../lib/dates.js';
import { computeStudyPlan, visibleSubject } from '../plan-data.js';
import { HttpError } from './common.js';

const TOKEN_KEY = 'ical_token';
const TYPE_LABEL: Record<string, string> = {
  schularbeit: 'Schularbeit',
  test: 'Test',
  praesentation: 'Präsentation',
  hue: 'Hausübung',
  sonstiges: 'Sonstiges',
};

/** Pfad des öffentlichen Kalender-Links – der Login-Wächter lässt nur genau diesen durch */
export const PUBLIC_CALENDAR_PATH = /^\/api\/calendar\/[A-Za-z0-9_-]{20,}\/manageit\.ics$/;

export function calendarRoutes(app: FastifyInstance, db: Db, clock: () => Date) {
  const token = () => getOrCreateSetting(db, TOKEN_KEY, randomToken);
  const pathFor = (t: string) => `/api/calendar/${t}/manageit.ics`;

  app.get('/api/calendar', async () => ({ path: pathFor(token()) }));

  app.post('/api/calendar/rotate', async () => {
    const t = randomToken();
    setSetting(db, TOKEN_KEY, t);
    return { path: pathFor(t) };
  });

  app.get('/api/calendar/:token/manageit.ics', async (req, reply) => {
    const { token: given } = z.object({ token: z.string() }).parse(req.params);
    const expected = token();
    const ok = given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
    if (!ok) throw new HttpError(404, 'Nicht gefunden');

    const { lernen } = z.object({ lernen: z.enum(['0', '1']).optional() }).parse(req.query);
    const today = toIsoDate(clock());
    const rows = db
      .select({ event: events, subjectName: subjects.name })
      .from(events)
      .leftJoin(subjects, eq(events.subjectId, subjects.id))
      .where(and(gte(events.date, addDays(today, -60)), lte(events.date, addDays(today, 180)), visibleSubject))
      .all();

    const studyStarts =
      lernen === '0'
        ? []
        : computeStudyPlan(db, today)
            .items.filter((i) => i.studyDays > 0)
            .map((i) => ({ eventId: i.eventId, title: i.title, start: i.start, studyDays: i.studyDays, hoursPerDay: i.hoursPerDay }));

    const ics = buildIcs(
      rows.map(({ event: e, subjectName }) => ({
        id: e.id,
        type: e.type,
        typeLabel: TYPE_LABEL[e.type] ?? e.type,
        date: e.date,
        startTime: e.startTime,
        endTime: e.endTime,
        title: e.title,
        description: e.description,
        subjectName,
        done: e.done,
      })),
      studyStarts,
      clock(),
    );
    return reply
      .header('content-type', 'text/calendar; charset=utf-8')
      .header('content-disposition', 'inline; filename="manageit.ics"')
      .header('cache-control', 'no-cache')
      .send(ics);
  });
}
