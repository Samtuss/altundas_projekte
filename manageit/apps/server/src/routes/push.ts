/**
 * /api/push – Push-Benachrichtigungen (Phase 5)
 *
 * GET  /api/push/status        Anzahl Geräte, Uhrzeit, öffentlicher Schlüssel
 * POST /api/push/subscribe     Gerät anmelden (Subscription vom Browser)
 * POST /api/push/unsubscribe   Gerät abmelden
 * POST /api/push/test          Probe-Nachricht (mit der echten Zusammenfassung für morgen)
 */
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db/index.js';
import { pushSubscriptions } from '../db/schema.js';
import { toIsoDate } from '../lib/dates.js';
import { buildEveningMessage, sendToAll, vapidKeys, type EveningNotifier, type PushConfig, type Sender } from '../push/push.js';

const subscription = z.object({
  // Nur echte HTTPS-Adressen von Push-Diensten – der Server schickt dorthin Anfragen
  endpoint: z
    .string()
    .url()
    .max(1000)
    .refine((u) => u.startsWith('https://'), 'endpoint muss https sein'),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(10).max(100) }),
});

export function pushRoutes(
  app: FastifyInstance,
  db: Db,
  deps: { send: Sender; config: PushConfig; notifier?: EveningNotifier; clock: () => Date },
) {
  app.get('/api/push/status', async () => ({
    publicKey: vapidKeys(db).publicKey,
    devices: db.select().from(pushSubscriptions).all().length,
    notifyTime: deps.config.notifyTime,
    lastSentDate: deps.notifier?.lastSentDate() ?? null,
  }));

  app.post('/api/push/subscribe', async (req, reply) => {
    const s = subscription.parse(req.body);
    db.insert(pushSubscriptions)
      .values({ endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth })
      .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { p256dh: s.keys.p256dh, auth: s.keys.auth } })
      .run();
    return reply.status(201).send({ ok: true });
  });

  app.post('/api/push/unsubscribe', async (req, reply) => {
    const { endpoint } = z.object({ endpoint: z.string().max(1000) }).parse(req.body);
    db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint)).run();
    return reply.status(204).send();
  });

  app.post('/api/push/test', async () => {
    const message = buildEveningMessage(db, toIsoDate(deps.clock())) ?? {
      title: 'ManageIT',
      body: 'Benachrichtigungen funktionieren 🎉 (Morgen ist nichts los.)',
      url: '/',
    };
    return sendToAll(db, deps.send, { ...message, title: `Test: ${message.title}` }, app.log);
  });
}
