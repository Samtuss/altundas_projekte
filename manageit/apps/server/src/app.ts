/**
 * Baut die Fastify-App zusammen. Getrennt von index.ts, damit Tests die App
 * mit einer Test-Datenbank erzeugen und per app.inject() ansprechen können,
 * ohne einen echten Server zu starten.
 */
import Fastify, { type FastifyServerOptions } from 'fastify';
import { ZodError } from 'zod';
import { registerAuth, type AuthOptions } from './auth.js';
import type { Db } from './db/index.js';
import type { EveningNotifier, PushConfig, Sender } from './push/push.js';
import { absenceToolRoutes } from './routes/absence-tools.js';
import { absenceRoutes } from './routes/absences.js';
import { calendarRoutes, PUBLIC_CALENDAR_PATH } from './routes/calendar.js';
import { HttpError } from './routes/common.js';
import { eventRoutes } from './routes/events.js';
import { gradeRoutes } from './routes/grades.js';
import { planRoutes } from './routes/plan.js';
import { pushRoutes } from './routes/push.js';
import { subjectRoutes } from './routes/subjects.js';
import { syncRoutes } from './routes/sync.js';
import { timetableRoutes } from './routes/timetable.js';
import type { SyncService } from './sync/service.js';
import { securityHeaders, serveWebApp } from './web.js';

export interface AppDeps {
  db: Db;
  sync: SyncService;
  /** Aktuelle Zeit. In Tests fest eingestellt, damit "heute" planbar ist. */
  clock?: () => Date;
  logger?: FastifyServerOptions['logger'];
  /** Login-Einstellungen. Ohne Passwort ist der Login aus. */
  auth?: AuthOptions;
  /** Ordner mit der gebauten Web-App. Fehlt er, gibt es nur die API. */
  webDir?: string;
  /** Push-Benachrichtigungen. In Tests ein Fake-Sender. */
  push?: { send: Sender; config: PushConfig; notifier?: EveningNotifier };
}

const DEFAULT_PUSH = { send: async () => {}, config: { subject: 'mailto:manageit@example.com', notifyTime: '19:00' } };

export function buildApp({ db, sync, clock = () => new Date(), logger = false, auth, webDir, push = DEFAULT_PUSH }: AppDeps) {
  const app = Fastify({
    logger,
    // Nur einem Proxy auf diesem Rechner (z. B. "tailscale serve") glauben wir,
    // dass die Verbindung eigentlich HTTPS ist (X-Forwarded-Proto).
    trustProxy: ['127.0.0.1', '::1'],
  });

  // Einheitliche Fehlerantworten: { error: "...", issues?: [...] }
  app.setErrorHandler((err: Error & { statusCode?: number }, req, reply) => {
    if (err instanceof ZodError) {
      return reply.status(400).send({
        error: 'Ungültige Eingabe',
        issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
    }
    if (err instanceof HttpError) return reply.status(err.statusCode).send({ error: err.message });
    // Fastify-eigene Fehler, z. B. kaputtes JSON im Body → 400
    if (err.statusCode && err.statusCode < 500) return reply.status(err.statusCode).send({ error: err.message });
    req.log.error(err);
    return reply.status(500).send({ error: 'Interner Serverfehler' });
  });

  securityHeaders(app);
  registerAuth(app, { ...auth, publicPaths: [PUBLIC_CALENDAR_PATH] });

  app.get('/api/health', async () => ({ ok: true }));
  timetableRoutes(app, db, clock);
  eventRoutes(app, db, clock);
  subjectRoutes(app, db);
  absenceRoutes(app, db);
  absenceToolRoutes(app, db, clock);
  syncRoutes(app, sync);
  planRoutes(app, db, clock);
  gradeRoutes(app, db);
  calendarRoutes(app, db, clock);
  pushRoutes(app, db, { ...push, clock });

  if (webDir) serveWebApp(app, webDir);

  return app;
}
