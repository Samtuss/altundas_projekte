/**
 * SyncService: kümmert sich darum, WANN synchronisiert wird.
 *  - Höchstens ein Untis-Abruf pro Stunde – auch über Neustarts hinweg,
 *    weil der Zeitpunkt des letzten Laufs in der DB (sync_runs) steht.
 *  - Nie zwei Läufe gleichzeitig.
 *  - Ein Timer prüft alle 5 Minuten, ob der nächste Lauf fällig ist.
 */
import { desc, eq } from 'drizzle-orm';
import type { Db } from '../db/index.js';
import { syncRuns, type SyncRun } from '../db/schema.js';
import { toIsoDate } from '../lib/dates.js';
import { UntisError } from '../untis/client.js';
import type { OpenedSource } from '../untis/source.js';
import { syncFromUntis, type SyncOptions } from './sync.js';

/** Untis höchstens einmal pro Stunde abfragen */
export const MIN_SYNC_INTERVAL_MS = 60 * 60 * 1000;
const CHECK_EVERY_MS = 5 * 60 * 1000;

export type SourceFactory = () => Promise<OpenedSource>;

export interface Log {
  info(msg: string): void;
  warn(msg: string): void;
  error(msg: string): void;
}

export class SyncBlockedError extends Error {
  constructor(
    public readonly reason: 'not_configured' | 'running' | 'cooldown',
    message: string,
    public readonly nextAllowedAt?: string,
  ) {
    super(message);
  }
}

export interface SyncServiceOptions {
  intervalMinutes?: number;
  clock?: () => Date;
  log?: Log;
  syncOptions?: SyncOptions;
}

export class SyncService {
  private running = false;
  private timer?: NodeJS.Timeout;

  /** openSource = null → Untis ist nicht konfiguriert, Sync ist deaktiviert */
  constructor(
    private readonly db: Db,
    private readonly openSource: SourceFactory | null,
    private readonly opts: SyncServiceOptions = {},
  ) {
    // Ein Lauf, der beim letzten Beenden noch "running" war, ist abgebrochen worden.
    db.update(syncRuns)
      .set({ status: 'error', message: 'Abgebrochen (Server wurde beendet)', finishedAt: this.now().toISOString() })
      .where(eq(syncRuns.status, 'running'))
      .run();
  }

  private now() {
    return this.opts.clock?.() ?? new Date();
  }

  get configured() {
    return this.openSource !== null;
  }

  lastRun(): SyncRun | undefined {
    return this.db.select().from(syncRuns).orderBy(desc(syncRuns.id)).limit(1).get();
  }

  lastSuccess(): SyncRun | undefined {
    return this.db.select().from(syncRuns).where(eq(syncRuns.status, 'ok')).orderBy(desc(syncRuns.id)).limit(1).get();
  }

  /** Frühester Zeitpunkt, zu dem Untis wieder gefragt werden darf */
  nextAllowedAt(): Date | null {
    const last = this.lastRun();
    return last ? new Date(Date.parse(last.startedAt) + MIN_SYNC_INTERVAL_MS) : null;
  }

  status() {
    const last = this.lastRun();
    const next = this.nextAllowedAt();
    return {
      configured: this.configured,
      running: this.running,
      lastRun: last ? { ...last, stats: last.stats ? JSON.parse(last.stats) : null } : null,
      lastSuccessAt: this.lastSuccess()?.finishedAt ?? null,
      nextAllowedAt: next && next > this.now() ? next.toISOString() : null,
    };
  }

  /** Startet einen Sync. Wirft SyncBlockedError, wenn gerade nicht erlaubt. */
  async run(): Promise<SyncRun> {
    if (!this.openSource) throw new SyncBlockedError('not_configured', 'Untis ist nicht konfiguriert (.env prüfen).');
    if (this.running) throw new SyncBlockedError('running', 'Ein Sync läuft bereits.');
    const next = this.nextAllowedAt();
    if (next && next > this.now()) {
      throw new SyncBlockedError('cooldown', 'Untis wird höchstens einmal pro Stunde abgefragt.', next.toISOString());
    }

    this.running = true;
    const started = this.now();
    const runId = this.db.insert(syncRuns).values({ startedAt: started.toISOString(), status: 'running' }).returning({ id: syncRuns.id }).get().id;

    let status: SyncRun['status'];
    let message: string | null = null;
    let stats: string | null = null;
    try {
      const opened = await this.openSource();
      try {
        const outcome = await syncFromUntis(this.db, opened.source, toIsoDate(started), this.opts.syncOptions);
        stats = JSON.stringify(outcome.stats);
        status = outcome.warnings.length ? 'partial' : 'ok';
        message = outcome.warnings.length ? outcome.warnings.join('\n') : null;
      } finally {
        await opened.close();
      }
      this.opts.log?.info(`Untis-Sync ${status}: ${stats}`);
    } catch (err) {
      status = 'error';
      // UntisError ist bereits bereinigt (kein Passwort). Andere Fehler: nur die Meldung.
      message = err instanceof UntisError ? `${err.message} (${err.technical})` : String((err as Error)?.message ?? err);
      this.opts.log?.error(`Untis-Sync fehlgeschlagen: ${message}`);
    } finally {
      this.running = false;
    }

    this.db.update(syncRuns).set({ status, message, stats, finishedAt: this.now().toISOString() }).where(eq(syncRuns.id, runId)).run();
    return this.db.select().from(syncRuns).where(eq(syncRuns.id, runId)).get()!;
  }

  /** Automatischer Sync: sofort prüfen, dann alle 5 Minuten. */
  startScheduler() {
    if (!this.openSource) {
      this.opts.log?.warn('Untis nicht konfiguriert – automatischer Sync ist aus.');
      return;
    }
    const intervalMs = Math.max(MIN_SYNC_INTERVAL_MS, (this.opts.intervalMinutes ?? 60) * 60 * 1000);
    const tick = () => {
      const last = this.lastRun();
      if (this.running || (last && Date.parse(last.startedAt) + intervalMs > this.now().getTime())) return;
      this.run().catch(() => {}); // Fehler stehen schon in sync_runs und im Log
    };
    tick();
    this.timer = setInterval(tick, CHECK_EVERY_MS);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
  }
}
