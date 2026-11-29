import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { SESSION_COOKIE } from '../src/auth.js';
import { SyncService } from '../src/sync/service.js';
import { memoryDb } from './helpers.js';

function makeApp(opts: { password?: string; now?: () => number; webDir?: string } = {}) {
  const db = memoryDb();
  return buildApp({ db, sync: new SyncService(db, null), auth: { password: opts.password, now: opts.now }, webDir: opts.webDir });
}

const login = (app: ReturnType<typeof makeApp>, password: string) =>
  app.inject({ method: 'POST', url: '/api/auth/login', payload: { password } });

const sessionCookie = (res: { cookies: { name: string; value: string }[] }) =>
  `${SESSION_COOKIE}=${res.cookies.find((c) => c.name === SESSION_COOKIE)!.value}`;

describe('Login', () => {
  it('ist ohne APP_PASSWORD aus', async () => {
    const app = makeApp();
    expect((await app.inject('/api/events')).statusCode).toBe(200);
    expect((await app.inject('/api/auth/status')).json()).toEqual({ required: false, loggedIn: true });
  });

  it('sperrt die API ohne Anmeldung, Health-Check bleibt offen', async () => {
    const app = makeApp({ password: 'sehr-geheimes-passwort' });
    expect((await app.inject('/api/events')).statusCode).toBe(401);
    expect((await app.inject('/api/subjects')).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: '/api/sync' })).statusCode).toBe(401);
    expect((await app.inject('/api/health')).statusCode).toBe(200);
  });

  it('meldet mit richtigem Passwort an (httpOnly, SameSite=Strict) und wieder ab', async () => {
    const app = makeApp({ password: 'sehr-geheimes-passwort' });
    expect((await login(app, 'falsch')).statusCode).toBe(401);

    const res = await login(app, 'sehr-geheimes-passwort');
    expect(res.statusCode).toBe(200);
    const c = res.cookies.find((x) => x.name === SESSION_COOKIE)!;
    expect(c).toMatchObject({ httpOnly: true, sameSite: 'Strict', path: '/' });
    expect(c.value).not.toContain('geheim');

    const cookie = sessionCookie(res);
    expect((await app.inject({ url: '/api/events', headers: { cookie } })).statusCode).toBe(200);
    expect((await app.inject({ url: '/api/auth/status', headers: { cookie } })).json().loggedIn).toBe(true);

    const out = await app.inject({ method: 'POST', url: '/api/auth/logout', headers: { cookie } });
    expect(out.cookies.find((x) => x.name === SESSION_COOKIE)?.value).toBe('');
  });

  it('erkennt manipulierte und abgelaufene Cookies', async () => {
    let now = Date.parse('2026-12-01T10:00:00Z');
    const app = makeApp({ password: 'sehr-geheimes-passwort', now: () => now });
    const cookie = sessionCookie(await login(app, 'sehr-geheimes-passwort'));

    // Ablaufzeit verlängern ohne passende Signatur
    const [, token] = cookie.split('=');
    const [exp, mac] = token.split('.');
    const forged = `${SESSION_COOKIE}=${Number(exp) + 999999}.${mac}`;
    expect((await app.inject({ url: '/api/events', headers: { cookie: forged } })).statusCode).toBe(401);

    now += 91 * 24 * 60 * 60 * 1000; // nach 91 Tagen
    expect((await app.inject({ url: '/api/events', headers: { cookie } })).statusCode).toBe(401);
  });

  it('sperrt nach 5 Fehlversuchen für 15 Minuten', async () => {
    let now = Date.parse('2026-12-01T10:00:00Z');
    const app = makeApp({ password: 'sehr-geheimes-passwort', now: () => now });
    for (let i = 0; i < 5; i++) expect((await login(app, 'falsch')).statusCode).toBe(401);

    // Auch das richtige Passwort hilft während der Sperre nicht
    expect((await login(app, 'sehr-geheimes-passwort')).statusCode).toBe(429);

    now += 16 * 60 * 1000;
    expect((await login(app, 'sehr-geheimes-passwort')).statusCode).toBe(200);
  });
});

describe('Web-App ausliefern', () => {
  const webDir = mkdtempSync(join(tmpdir(), 'manageit-web-'));
  writeFileSync(join(webDir, 'index.html'), '<!doctype html><title>ManageIT</title>');
  mkdirSync(join(webDir, '_app', 'immutable'), { recursive: true });
  writeFileSync(join(webDir, '_app', 'immutable', 'app.abc123.js'), 'console.log(1)');

  it('liefert Dateien mit passenden Cache-Headern und index.html für App-Pfade', async () => {
    const app = makeApp({ webDir, password: 'sehr-geheimes-passwort' });

    const asset = await app.inject('/_app/immutable/app.abc123.js');
    expect(asset.statusCode).toBe(200);
    expect(asset.headers['cache-control']).toContain('immutable');

    // App-Seiten sind ohne Login erreichbar (die Daten dahinter nicht)
    for (const path of ['/', '/termine', '/stundenplan']) {
      const page = await app.inject(path);
      expect(page.statusCode, path).toBe(200);
      expect(page.body).toContain('<title>ManageIT</title>');
      expect(page.headers['cache-control']).toBe('no-cache');
    }

    expect((await app.inject('/gibts-nicht.png')).statusCode).toBe(404);
    expect((await app.inject('/api/gibts-nicht')).statusCode).toBe(401); // erst Login, dann 404
  });

  it('setzt Sicherheits-Header', async () => {
    const res = await makeApp({ webDir }).inject('/');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
  });
});
