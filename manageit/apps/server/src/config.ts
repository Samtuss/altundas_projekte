import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** manageit/ (Wurzel des Monorepos). Diese Datei liegt in apps/server/src/. */
export const ROOT_DIR = fileURLToPath(new URL('../../../', import.meta.url));

/** Lädt manageit/.env. Bereits gesetzte Umgebungsvariablen haben Vorrang. */
export function loadDotEnv(): void {
  const envPath = join(ROOT_DIR, '.env');
  if (existsSync(envPath)) process.loadEnvFile(envPath);
}

export const env = (key: string): string | undefined => process.env[key]?.trim() || undefined;

export interface AppConfig {
  port: number;
  host: string;
  dbPath: string;
  /** Wie oft automatisch synchronisiert wird. Nie öfter als alle 60 Minuten. */
  syncIntervalMinutes: number;
  /** App-Passwort für den Login. Leer = kein Login (nur mit HOST=127.0.0.1 erlaubt). */
  appPassword?: string;
  sessionSecret?: string;
  /** Gebaute Web-App */
  webDir: string;
  /** Kontaktangabe für Push-Dienste (Pflicht laut Standard): "mailto:…" oder "https://…" */
  pushSubject: string;
  /** Uhrzeit der Abend-Benachrichtigung */
  notifyTime: string;
}

export const isLoopback = (host: string) => ['127.0.0.1', 'localhost', '::1'].includes(host);

export function readAppConfig(): AppConfig {
  return {
    // Bewusst nicht "PORT": den setzen viele Tools (z. B. Vite-Vorschau) für sich selbst
    port: Number(env('API_PORT') ?? 3001),
    // Standard: nur von diesem Rechner aus erreichbar. Siehe README → Sicherheit.
    host: env('HOST') ?? '127.0.0.1',
    dbPath: env('DB_PATH') ?? join(ROOT_DIR, 'data', 'manageit.db'),
    syncIntervalMinutes: Math.max(60, Number(env('SYNC_INTERVAL_MINUTES') ?? 60)),
    appPassword: env('APP_PASSWORD'),
    sessionSecret: env('SESSION_SECRET'),
    webDir: env('WEB_DIR') ?? join(ROOT_DIR, 'apps', 'web', 'build'),
    pushSubject: env('VAPID_SUBJECT') ?? 'mailto:manageit@example.com',
    notifyTime: /^([01]\d|2[0-3]):[0-5]\d$/.test(env('NOTIFY_TIME') ?? '') ? env('NOTIFY_TIME')! : '19:00',
  };
}
