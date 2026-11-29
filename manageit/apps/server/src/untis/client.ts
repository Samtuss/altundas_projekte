/**
 * Alles rund um Login und Fehler bei WebUntis.
 * Wird vom Testskript (scripts/untis-check.ts) und vom Sync-Job benutzt.
 */
import { WebUntis, WebUntisSecretAuth } from 'webuntis';
import { authenticator } from 'otplib';
import { env } from '../config.js';

export interface UntisConfig {
  server: string;
  school: string;
  username: string;
  password?: string;
  secret?: string;
}

export type UntisConfigResult = { ok: true; config: UntisConfig } | { ok: false; missing: string[] };

/** Liest die Untis-Zugangsdaten aus den Umgebungsvariablen (vorher loadDotEnv() aufrufen). */
export function readUntisConfig(): UntisConfigResult {
  // Falls jemand "https://xyz.webuntis.com/WebUntis/..." einträgt: nur den Hostnamen behalten.
  const server = env('UNTIS_SERVER')?.replace(/^https?:\/\//, '').split('/')[0];
  const school = env('UNTIS_SCHOOL');
  const username = env('UNTIS_USERNAME');
  const password = env('UNTIS_PASSWORD');
  const secret = env('UNTIS_SECRET')?.replace(/\s+/g, '');

  const missing: string[] = [];
  if (!server) missing.push('UNTIS_SERVER');
  if (!school) missing.push('UNTIS_SCHOOL');
  if (!username) missing.push('UNTIS_USERNAME');
  if (!password && !secret) missing.push('UNTIS_PASSWORD oder UNTIS_SECRET');
  if (missing.length > 0) return { ok: false, missing };

  return { ok: true, config: { server: server!, school: school!, username: username!, password, secret } };
}

// ─── Fehlerbehandlung ────────────────────────────────────────────────────────
// Die webuntis-Bibliothek wirft nur generische Errors. Wir übersetzen sie in
// verständliche Meldungen. WICHTIG: Nie das ganze Error-Objekt ausgeben oder
// weiterreichen – axios-Fehler enthalten die gesendete Anfrage inkl. Passwort!

export type UntisErrorKind = 'credentials' | 'school' | 'network' | 'session' | 'permission' | 'unknown';

type HttpError = {
  message?: string;
  code?: string;
  response?: { status?: number; data?: { error?: { message?: string; code?: number } } };
};

/** Fehlermeldung inkl. JSON-RPC-Fehler aus der Server-Antwort (z. B. "invalid schoolname (-8500)"). */
function errorText(err: unknown): string {
  const e = err as HttpError;
  const rpc = e?.response?.data?.error;
  const base = String(e?.message ?? err);
  return rpc?.message ? `${base} – Untis: ${rpc.message} (${rpc.code})` : base;
}

export function classifyError(err: unknown): UntisErrorKind {
  if (err instanceof UntisError) return err.kind;
  const e = err as HttpError;
  const msg = errorText(err).toLowerCase();
  const netCodes = ['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ECONNABORTED', 'ERR_NETWORK'];

  if (e?.code && netCodes.includes(e.code)) return 'network';
  if (msg.includes('invalid schoolname') || msg.includes('-8500')) return 'school';
  if (e?.response?.status === 404 || e?.response?.status === 502 || e?.response?.status === 503) return 'network';
  if (msg.includes('bad credentials') || msg.includes('-8504') || msg.includes('invalid code')) return 'credentials';
  if (msg.includes('session is not valid') || msg.includes('-8520') || msg.includes('not authenticated')) return 'session';
  if (msg.includes('no right') || msg.includes('-8509') || e?.response?.status === 403) return 'permission';
  return 'unknown';
}

export function explain(kind: UntisErrorKind, cfg: UntisConfig): string {
  switch (kind) {
    case 'credentials':
      return cfg.secret
        ? 'Benutzername oder Secret falsch. Prüfe UNTIS_USERNAME und UNTIS_SECRET.'
        : 'Benutzername oder Passwort falsch. Prüfe UNTIS_USERNAME und UNTIS_PASSWORD.\n' +
            'Tipp: Loggt sich deine Schule per Microsoft/SSO ein, funktioniert das Passwort hier nicht → nimm UNTIS_SECRET.';
    case 'school':
      return `Schule "${cfg.school}" wurde auf ${cfg.server} nicht gefunden. Prüfe UNTIS_SCHOOL.`;
    case 'network':
      return `Server "${cfg.server}" ist nicht erreichbar. Prüfe UNTIS_SERVER und deine Internetverbindung.`;
    case 'session':
      return 'Die Untis-Session ist abgelaufen und ein erneuter Login hat nicht geholfen.';
    case 'permission':
      return 'Untis verweigert diese Abfrage (fehlende Berechtigung). Deine Schule hat diese Daten wohl für Schüler nicht freigegeben.';
    default:
      return 'Unbekannter Fehler bei Untis.';
  }
}

/** Ein bereinigter Untis-Fehler: `message` ist verständlich, `technical` enthält garantiert kein Passwort/Secret. */
export class UntisError extends Error {
  constructor(
    public readonly kind: UntisErrorKind,
    message: string,
    public readonly technical: string,
  ) {
    super(message);
    this.name = 'UntisError';
  }
}

/** Wandelt einen beliebigen Fehler in einen sicheren UntisError um. */
export function toUntisError(err: unknown, cfg: UntisConfig): UntisError {
  if (err instanceof UntisError) return err;
  let technical = errorText(err);
  for (const s of [cfg.password, cfg.secret]) if (s) technical = technical.split(s).join('***');
  const kind = classifyError(err);
  return new UntisError(kind, explain(kind, cfg), technical);
}

// ─── Login ───────────────────────────────────────────────────────────────────

export type UntisClient = InstanceType<typeof WebUntis>;

export function createClient(cfg: UntisConfig): UntisClient {
  if (cfg.secret) {
    // Secret-Login: aus dem Secret wird ein Einmal-Code (wie bei einer 2FA-App) berechnet.
    // otplib wird explizit übergeben, weil die Bibliothek es sonst per require() sucht (geht in ESM nicht).
    return new WebUntisSecretAuth(cfg.school, cfg.username, cfg.secret, cfg.server, 'ManageIT', authenticator);
  }
  return new WebUntis(cfg.school, cfg.username, cfg.password!, cfg.server, 'ManageIT');
}

/**
 * Führt eine Untis-Abfrage aus. Ist die Session abgelaufen, wird einmal neu
 * eingeloggt und die Abfrage wiederholt.
 */
export async function withSession<T>(untis: UntisClient, fn: () => Promise<T>, onRelogin?: () => void): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (classifyError(err) !== 'session') throw err;
    onRelogin?.();
    await untis.login();
    return fn();
  }
}
