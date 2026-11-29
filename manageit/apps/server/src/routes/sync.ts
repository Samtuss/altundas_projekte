/**
 * /api/sync – Untis-Abgleich
 *
 * GET  /api/sync/status   letzter Lauf, nächster erlaubter Zeitpunkt
 * POST /api/sync          jetzt synchronisieren (höchstens einmal pro Stunde)
 */
import type { FastifyInstance } from 'fastify';
import { SyncBlockedError, type SyncService } from '../sync/service.js';

const STATUS_BY_REASON = { not_configured: 503, running: 409, cooldown: 429 } as const;

export function syncRoutes(app: FastifyInstance, sync: SyncService) {
  app.get('/api/sync/status', async () => sync.status());

  app.post('/api/sync', async (_req, reply) => {
    try {
      const run = await sync.run();
      return { ...run, stats: run.stats ? JSON.parse(run.stats) : null };
    } catch (err) {
      if (err instanceof SyncBlockedError) {
        return reply.status(STATUS_BY_REASON[err.reason]).send({ error: err.message, nextAllowedAt: err.nextAllowedAt ?? null });
      }
      throw err;
    }
  });
}
