/**
 * Startpunkt des Backends: npm run dev (mit Neustart bei Änderungen) oder npm start.
 */
import { existsSync } from 'node:fs';
import type { FastifyInstance } from 'fastify';
import { buildApp } from './app.js';
import { isLoopback, loadDotEnv, readAppConfig } from './config.js';
import { createDb } from './db/index.js';
import { EveningNotifier, webPushSender } from './push/push.js';
import { SyncService, type Log } from './sync/service.js';
import { readUntisConfig } from './untis/client.js';
import { openUntisSource } from './untis/source.js';

loadDotEnv();
const config = readAppConfig();
const untis = readUntisConfig();

// Sicherheitsgurt: Wer den Server im Netzwerk erreichbar macht, braucht ein Passwort.
if (!isLoopback(config.host) && !config.appPassword) {
  console.error(
    `\n❌ HOST=${config.host} macht den Server im Netzwerk erreichbar, aber APP_PASSWORD ist nicht gesetzt.\n` +
      '   Ohne Passwort könnte jeder im WLAN deine Daten sehen. Setz APP_PASSWORD in der .env.\n',
  );
  process.exit(1);
}
const db = createDb(config.dbPath);

// Der Sync loggt über den Fastify-Logger. Die App gibt es erst weiter unten,
// darum greifen diese Funktionen erst beim Aufruf auf `app` zu.
let app: FastifyInstance;
const log: Log = {
  info: (m) => app.log.info(m),
  warn: (m) => app.log.warn(m),
  error: (m) => app.log.error(m),
};

const sync = new SyncService(db, untis.ok ? () => openUntisSource(untis.config, log.warn) : null, {
  intervalMinutes: config.syncIntervalMinutes,
  log,
});

const pushConfig = { subject: config.pushSubject, notifyTime: config.notifyTime };
const send = webPushSender(db, pushConfig);
const notifier = new EveningNotifier(db, send, pushConfig, { log });

// Logger: gibt Anfragen (Methode + URL) aus, nie Request-Bodies oder Header.
// Ausnahme: der iCal-Link enthält einen geheimen Token → im Log unkenntlich machen.
app = buildApp({
  db,
  sync,
  logger: {
    level: 'info',
    serializers: { req: (req) => ({ method: req.method, url: req.url.replace(/\/api\/calendar\/[^/]+\//, '/api/calendar/***/') }) },
  },
  auth: { password: config.appPassword, secret: config.sessionSecret },
  webDir: config.webDir,
  push: { send, config: pushConfig, notifier },
});

if (!untis.ok) log.warn(`Untis nicht konfiguriert, fehlend: ${untis.missing.join(', ')}`);
if (config.appPassword && config.appPassword.length < 10) log.warn('APP_PASSWORD ist kürzer als 10 Zeichen – nimm ein längeres.');

await app.listen({ port: config.port, host: config.host });
log.info(`Datenbank: ${config.dbPath}`);
log.info(config.appPassword ? 'Login: aktiv (APP_PASSWORD)' : 'Login: aus (nur lokal erreichbar)');
log.info(existsSync(config.webDir) ? `Web-App: ${config.webDir}` : 'Web-App nicht gebaut – nur API. "npm run build" baut sie.');
sync.startScheduler();
notifier.start();
log.info(`Abend-Benachrichtigung: täglich ab ${config.notifyTime}`);

// Sauber beenden mit Strg+C
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => {
    sync.stop();
    notifier.stop();
    await app.close();
    process.exit(0);
  });
}
