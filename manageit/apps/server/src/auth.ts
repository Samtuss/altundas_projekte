/**
 * Einfacher Login mit einem App-Passwort (APP_PASSWORD in der .env).
 *
 *  - Ist kein Passwort gesetzt, ist der Login aus (nur sinnvoll, solange der Server
 *    ausschließlich auf 127.0.0.1 hört – das prüft index.ts).
 *  - Nach dem Login bekommt der Browser ein Cookie "manageit_session":
 *      <Ablaufzeit>.<Signatur>
 *    Die Signatur ist ein HMAC (kryptografische Prüfsumme mit geheimem Schlüssel).
 *    Ohne den Schlüssel kann niemand ein gültiges Cookie bauen oder die Ablaufzeit ändern.
 *  - Das Cookie ist httpOnly (JavaScript kommt nicht ran) und SameSite=Strict
 *    (andere Webseiten können es nicht mitschicken).
 *  - Nach 5 falschen Passwörtern ist die IP 15 Minuten gesperrt.
 */
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import cookie from '@fastify/cookie';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';

export interface AuthOptions {
  /** App-Passwort. Leer/undefined = Login aus. */
  password?: string;
  /** Optionaler eigener Schlüssel für die Cookie-Signatur (SESSION_SECRET) */
  secret?: string;
  /** Uhr in Millisekunden – in Tests einstellbar */
  now?: () => number;
  /** API-Pfade, die ohne Login erreichbar sind, weil sie sich selbst schützen (z. B. iCal-Link mit Token) */
  publicPaths?: RegExp[];
}

export const SESSION_COOKIE = 'manageit_session';
const MAX_AGE_S = 90 * 24 * 60 * 60; // 90 Tage angemeldet bleiben
const MAX_FAILS = 5;
const LOCK_MS = 15 * 60 * 1000;

const sha256 = (s: string) => createHash('sha256').update(s).digest();

export function registerAuth(app: FastifyInstance, opts: AuthOptions = {}) {
  const required = Boolean(opts.password);
  const now = opts.now ?? Date.now;
  const key = sha256(opts.secret ?? `manageit-session:${opts.password ?? ''}`);

  const sign = (exp: number) => createHmac('sha256', key).update(`v1.${exp}`).digest('base64url');
  const issueToken = () => {
    const exp = Math.floor(now() / 1000) + MAX_AGE_S;
    return `${exp}.${sign(exp)}`;
  };
  const isValid = (token: string | undefined) => {
    if (!token) return false;
    const [expText, mac = ''] = token.split('.');
    const exp = Number(expText);
    if (!Number.isInteger(exp) || exp * 1000 < now()) return false;
    const given = Buffer.from(mac);
    const expected = Buffer.from(sign(exp));
    // timingSafeEqual: Vergleich dauert immer gleich lang → verrät nichts über richtige Zeichen
    return given.length === expected.length && timingSafeEqual(given, expected);
  };
  const passwordMatches = (input: string) => timingSafeEqual(sha256(input), sha256(opts.password ?? ''));

  const sessionOf = (req: FastifyRequest) => (req.cookies ?? app.parseCookie(req.headers.cookie ?? ''))[SESSION_COOKIE];
  const loggedIn = (req: FastifyRequest) => !required || isValid(sessionOf(req));

  // Fehlversuche pro IP
  const failures = new Map<string, { count: number; lockedUntil: number }>();

  app.register(cookie);

  // Wächter für alle API-Aufrufe (außer Login und Health-Check)
  app.addHook('onRequest', async (req, reply) => {
    if (!required) return;
    const path = req.url.split('?')[0];
    if (!path.startsWith('/api/') || path.startsWith('/api/auth/') || path === '/api/health') return;
    if (opts.publicPaths?.some((re) => re.test(path))) return;
    if (!loggedIn(req)) return reply.status(401).send({ error: 'Nicht angemeldet' });
  });

  app.get('/api/auth/status', async (req) => ({ required, loggedIn: loggedIn(req) }));

  app.post('/api/auth/login', async (req, reply) => {
    if (!required) return { required, loggedIn: true };
    const { password } = z.object({ password: z.string().max(500) }).parse(req.body);

    const f = failures.get(req.ip);
    if (f && f.lockedUntil > now()) {
      const minutes = Math.ceil((f.lockedUntil - now()) / 60000);
      return reply.status(429).send({ error: `Zu viele Fehlversuche. Versuch es in ${minutes} Min. wieder.` });
    }
    if (!passwordMatches(password)) {
      const count = (f && f.lockedUntil <= now() && f.count >= MAX_FAILS ? 0 : (f?.count ?? 0)) + 1;
      failures.set(req.ip, { count, lockedUntil: count >= MAX_FAILS ? now() + LOCK_MS : 0 });
      return reply.status(401).send({ error: 'Falsches Passwort' });
    }

    failures.delete(req.ip);
    reply.setCookie(SESSION_COOKIE, issueToken(), {
      httpOnly: true,
      sameSite: 'strict',
      secure: req.protocol === 'https',
      path: '/',
      maxAge: MAX_AGE_S,
    });
    return { required, loggedIn: true };
  });

  app.post('/api/auth/logout', async (_req, reply) => {
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return reply.status(204).send();
  });
}
