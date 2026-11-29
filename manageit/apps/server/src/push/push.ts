/**
 * Web Push: Benachrichtigungen ans Handy, auch wenn die App geschlossen ist.
 *
 * Ablauf:
 *  1. Der Server hat ein Schlüsselpaar (VAPID). Der öffentliche Schlüssel geht an den Browser.
 *  2. Der Browser meldet sich beim Push-Dienst seines Herstellers an (Google, Apple, Mozilla)
 *     und gibt uns eine "Subscription": eine Adresse (endpoint) + Schlüssel zum Verschlüsseln.
 *  3. Zum Senden verschlüsseln wir die Nachricht und schicken sie an diese Adresse.
 *     Der Push-Dienst stellt sie zu; der Service Worker zeigt sie an.
 *
 * Der Inhalt ist Ende-zu-Ende verschlüsselt – der Push-Dienst kann ihn nicht lesen.
 */
import { and, eq } from 'drizzle-orm';
import { studyToday } from '@manageit/core';
import { generateVAPIDKeys, sendNotification, WebPushError } from 'web-push';
import type { Db } from '../db/index.js';
import { events, lessons, pushSubscriptions, subjects } from '../db/schema.js';
import { getOrCreateSetting, getSetting, setSetting } from '../db/settings.js';
import { addDays, fromIsoDate, toIsoDate } from '../lib/dates.js';
import { computeStudyPlan, visibleSubject } from '../plan-data.js';
import type { Log } from '../sync/service.js';
import { composeEveningSummary, type PushMessage } from './summary.js';

export interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

/** Schlüsselpaar beim ersten Mal erzeugen und in der DB speichern (data/ ist nicht im Git) */
export function vapidKeys(db: Db): VapidKeys {
  return JSON.parse(getOrCreateSetting(db, 'vapid_keys', () => JSON.stringify(generateVAPIDKeys())));
}

export interface PushConfig {
  /** Kontakt für die Push-Dienste: "mailto:…" oder "https://…" */
  subject: string;
  /** Uhrzeit der Abend-Benachrichtigung, "HH:MM" */
  notifyTime: string;
}

export type Sender = (sub: { endpoint: string; keys: { p256dh: string; auth: string } }, payload: string) => Promise<unknown>;

export function webPushSender(db: Db, cfg: PushConfig): Sender {
  return (sub, payload) => {
    const keys = vapidKeys(db);
    return sendNotification(sub, payload, {
      vapidDetails: { subject: cfg.subject, publicKey: keys.publicKey, privateKey: keys.privateKey },
      TTL: 6 * 60 * 60, // 6 h zustellbar, falls das Handy offline ist
    });
  };
}

/** Schickt an alle Geräte. Abgelaufene Abos (404/410) werden gelöscht. */
export async function sendToAll(db: Db, send: Sender, message: PushMessage, log?: Log) {
  const subs = db.select().from(pushSubscriptions).all();
  let sent = 0;
  let removed = 0;
  for (const s of subs) {
    try {
      await send({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(message));
      sent++;
    } catch (err) {
      const status = err instanceof WebPushError ? err.statusCode : (err as { statusCode?: number })?.statusCode;
      if (status === 404 || status === 410) {
        db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, s.id)).run();
        removed++;
      } else {
        log?.warn(`Push an ein Gerät fehlgeschlagen (Status ${status ?? '?'})`);
      }
    }
  }
  return { sent, removed, total: subs.length };
}

/** Baut die Abend-Nachricht für den Tag nach `today` aus der DB */
export function buildEveningMessage(db: Db, today: string): PushMessage | null {
  const tomorrow = addDays(today, 1);
  const lessonRows = db
    .select({ lesson: lessons, subject: subjects.name })
    .from(lessons)
    .leftJoin(subjects, eq(lessons.subjectId, subjects.id))
    .where(and(eq(lessons.date, tomorrow), visibleSubject))
    .orderBy(lessons.start)
    .all();
  const eventRows = db
    .select({ event: events, subject: subjects.name })
    .from(events)
    .leftJoin(subjects, eq(events.subjectId, subjects.id))
    .where(and(eq(events.date, tomorrow), eq(events.done, false), visibleSubject))
    .all();

  // "Lernen" aus Sicht von morgen: was läuft morgen, ohne die Termine, die morgen selbst sind
  const plan = computeStudyPlan(db, tomorrow);
  const study = studyToday(plan).map((i) => ({ title: i.title, daysLeft: i.daysLeft }));

  const dayLabel = fromIsoDate(tomorrow).toLocaleDateString('de-AT', { weekday: 'short', day: '2-digit', month: '2-digit' });
  return composeEveningSummary({
    dayLabel,
    lessons: lessonRows.map(({ lesson: l, subject }) => ({ start: l.start, end: l.end, subject, status: l.status, teacher: l.teacher })),
    events: eventRows.map(({ event: e, subject }) => ({ type: e.type, title: e.title, subject })),
    study,
  });
}

/**
 * Prüft jede Minute, ob es Zeit für die Abend-Nachricht ist.
 * Das Datum des letzten Versands steht in der DB → auch nach Neustart nicht doppelt.
 */
export class EveningNotifier {
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly db: Db,
    private readonly send: Sender,
    private readonly cfg: PushConfig,
    private readonly opts: { clock?: () => Date; log?: Log } = {},
  ) {}

  private now() {
    return this.opts.clock?.() ?? new Date();
  }

  lastSentDate() {
    return getSetting(this.db, 'push_last_sent') ?? null;
  }

  /** Einmal prüfen und ggf. senden. Gibt zurück, ob gesendet wurde. */
  async tick(): Promise<boolean> {
    const now = this.now();
    const today = toIsoDate(now);
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    if (hhmm < this.cfg.notifyTime || this.lastSentDate() === today) return false;
    if (this.db.select().from(pushSubscriptions).all().length === 0) return false;

    setSetting(this.db, 'push_last_sent', today); // vorher setzen: lieber einmal verpassen als doppelt senden
    const message = buildEveningMessage(this.db, today);
    if (!message) {
      this.opts.log?.info('Abend-Benachrichtigung: morgen ist nichts los, nichts gesendet');
      return false;
    }
    const result = await sendToAll(this.db, this.send, message, this.opts.log);
    this.opts.log?.info(`Abend-Benachrichtigung an ${result.sent}/${result.total} Gerät(e) gesendet`);
    return true;
  }

  start() {
    const run = () => this.tick().catch((err) => this.opts.log?.error(`Abend-Benachrichtigung fehlgeschlagen: ${(err as Error).message}`));
    run();
    this.timer = setInterval(run, 60 * 1000);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
  }
}
