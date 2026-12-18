// Service Worker: Offline-Funktion (Cache-first mit versioniertem App-Shell-Cache)
//
// WICHTIG: Bei jeder Änderung an App-Dateien die Versionsnummer unten erhöhen,
// damit installierte Apps die neuen Dateien laden.

const VERSION = 'v1.0.0';
const CACHE = `workout-pwa-${VERSION}`;

const ASSETS = [
  './',
  'index.html',
  'style.css',
  'manifest.json',
  'js/app.js',
  'js/charts.js',
  'js/db.js',
  'js/dock.js',
  'js/levels.js',
  'js/model.js',
  'js/pwa.js',
  'js/stats.js',
  'js/store.js',
  'js/timer.js',
  'js/ui.js',
  'js/utils.js',
  'js/workout-ctl.js',
  'js/views/dashboard.js',
  'js/views/history.js',
  'js/views/plans.js',
  'js/views/settings.js',
  'js/views/stats.js',
  'js/views/workout.js',
  'icons/favicon.png',
  'icons/apple-touch-icon.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' })))),
  );
  // Kein automatisches skipWaiting: Die App fragt den Nutzer, damit ein laufendes Training nicht unterbrochen wird.
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('workout-pwa-') && k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Seitenaufrufe: immer die App-Shell liefern (auch offline)
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      return (await cache.match('index.html')) || (await cache.match('./')) || fetch(req).catch(() => Response.error());
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    } catch {
      return Response.error();
    }
  })());
});

// Tipp auf die Timer-Benachrichtigung öffnet die App
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) { if ('focus' in c) return c.focus(); }
    return self.clients.openWindow('./#/workout');
  })());
});
