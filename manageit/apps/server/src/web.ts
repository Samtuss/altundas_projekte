/**
 * Liefert die gebaute Web-App (apps/web/build) aus.
 *  - Dateien unter /_app/immutable/ haben einen Hash im Namen → dürfen ewig gecacht werden.
 *  - index.html und service-worker.js nie cachen, sonst kommen Updates nicht an.
 *  - Unbekannte Pfade wie /termine → index.html (der Svelte-Router übernimmt im Browser).
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import fastifyStatic from '@fastify/static';
import type { FastifyInstance } from 'fastify';

export function serveWebApp(app: FastifyInstance, webDir: string): boolean {
  if (!existsSync(join(webDir, 'index.html'))) return false;

  app.register(fastifyStatic, {
    root: webDir,
    wildcard: true,
    setHeaders(res, filePath) {
      const p = filePath.replaceAll('\\', '/');
      if (p.includes('/_app/immutable/')) res.header('cache-control', 'public, max-age=31536000, immutable');
      else if (p.endsWith('/index.html') || p.endsWith('/service-worker.js')) res.header('cache-control', 'no-cache');
      else res.header('cache-control', 'public, max-age=3600');
    },
  });

  app.setNotFoundHandler((req, reply) => {
    const path = req.url.split('?')[0];
    if (req.method === 'GET' && !path.startsWith('/api/') && !/\.[a-z0-9]+$/i.test(path)) {
      return reply.header('cache-control', 'no-cache').sendFile('index.html');
    }
    return reply.status(404).send({ error: 'Nicht gefunden' });
  });
  return true;
}

/** Sicherheits-Header für alle Antworten */
export function securityHeaders(app: FastifyInstance) {
  app.addHook('onSend', async (_req, reply) => {
    reply.header('x-content-type-options', 'nosniff');
    reply.header('referrer-policy', 'no-referrer');
    reply.header('x-frame-options', 'DENY');
    reply.header(
      'content-security-policy',
      [
        "default-src 'self'",
        // SvelteKit startet die App mit einem kleinen Inline-Script in index.html
        "script-src 'self' 'unsafe-inline'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data:",
        "connect-src 'self'",
        "manifest-src 'self'",
        "worker-src 'self'",
        "frame-ancestors 'none'",
        "base-uri 'self'",
        "form-action 'self'",
      ].join('; '),
    );
  });
}
