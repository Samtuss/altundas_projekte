/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />
/**
 * Service Worker: läuft im Hintergrund des Browsers, auch ohne offene Seite.
 *
 * Strategie:
 *  - App-Dateien (JS, CSS, Icons): beim Installieren speichern → App startet auch offline.
 *  - /api/…: "Network first" – immer frisch vom Server holen und eine Kopie speichern.
 *    Ohne Netz wird die letzte Kopie angezeigt (z. B. Stundenplan in der U-Bahn).
 *  - /api/auth/… und alles außer GET wird nie gespeichert.
 *
 * SvelteKit stellt `build` (App-Dateien), `files` (static/) und `version` bereit.
 */
import { build, files, version } from '$service-worker';

const sw = self as unknown as ServiceWorkerGlobalScope;
const APP_CACHE = `app-${version}`;
const API_CACHE = 'api-v1';
const APP_FILES = [...build, ...files, '/index.html'];

sw.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(APP_CACHE);
      await cache.addAll([...build, ...files]);
      // index.html gibt es nur im fertigen Build, nicht im Dev-Modus
      await cache.add('/index.html').catch(() => {});
      await sw.skipWaiting();
    })(),
  );
});

sw.addEventListener('activate', (event) => {
  // Alte App-Versionen aufräumen
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('app-') && k !== APP_CACHE).map((k) => caches.delete(k))))
      .then(() => sw.clients.claim()),
  );
});

// ── Push: Nachricht vom Server anzeigen ──
sw.addEventListener('push', (event) => {
  let data = { title: 'ManageIT', body: '', url: '/' };
  try {
    data = { ...data, ...(event.data?.json() ?? {}) };
  } catch {
    data.body = event.data?.text() ?? '';
  }
  event.waitUntil(
    sw.registration.showNotification(data.title, {
      body: data.body,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: 'manageit-abend', // neue Nachricht ersetzt die alte statt sich zu stapeln
      data: { url: data.url },
    }),
  );
});

// Antippen der Benachrichtigung: offene App nach vorne holen oder neu öffnen
sw.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data as { url?: string })?.url ?? '/';
  event.waitUntil(
    (async () => {
      const windows = await sw.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const existing = windows.find((w) => new URL(w.url).origin === sw.location.origin);
      if (existing) {
        await existing.focus();
        await existing.navigate(url);
      } else {
        await sw.clients.openWindow(url);
      }
    })(),
  );
});

sw.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== sw.location.origin) return;

  // ── API: Netz zuerst, Kopie als Offline-Reserve ──
  if (url.pathname.startsWith('/api/')) {
    if (url.pathname.startsWith('/api/auth/')) return;
    event.respondWith(
      (async () => {
        const cache = await caches.open(API_CACHE);
        try {
          const res = await fetch(req);
          if (res.ok) cache.put(req, res.clone());
          return res;
        } catch {
          const cached = await cache.match(req);
          if (cached) return cached;
          return new Response(JSON.stringify({ error: 'Offline – und für diese Ansicht ist noch nichts gespeichert.' }), {
            status: 503,
            headers: { 'content-type': 'application/json' },
          });
        }
      })(),
    );
    return;
  }

  // ── App-Dateien: aus dem Speicher, sonst Netz ──
  if (APP_FILES.includes(url.pathname)) {
    event.respondWith(caches.match(url.pathname).then((r) => r ?? fetch(req)));
    return;
  }

  // ── Seitenaufrufe (/termine usw.): Netz, offline die gespeicherte index.html ──
  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(async () => (await caches.match('/index.html')) ?? Response.error()));
  }
});
