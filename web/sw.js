const CACHE = 'krikbuzz-v7';
const SHELL = ['/', '/index.html', '/styles.css', '/config.js?v=7', '/app.js?v=7', '/manifest.webmanifest', '/icon.svg'];
self.addEventListener('install', event => { event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', event => { event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))); self.clients.claim(); });
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  const isScore = url.pathname === '/api/matches/demo/score' || url.pathname === '/api/matches/demo/balls';
  if (isScore) {
    event.respondWith((async () => {
      const cached = await caches.match(event.request);
      try {
        const response = await fetch(event.request);
        if (response.ok) await (await caches.open(CACHE)).put(event.request, response.clone());
        return response;
      } catch {
        if (cached) return cached;
        return new Response(JSON.stringify({ error: 'Offline and no saved score is available yet.' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
      }
    })());
  } else if (SHELL.some(path => new URL(path, self.location.origin).pathname === url.pathname)) {
    event.respondWith(fetch(event.request).then(response => {
      if (response.ok) caches.open(CACHE).then(cache => cache.put(event.request, response.clone()));
      return response;
    }).catch(() => caches.match(event.request).then(cached => cached || caches.match(url.pathname))));
  }
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clients => {
    const existing = clients.find(client => 'focus' in client);
    return existing ? existing.focus() : self.clients.openWindow(event.notification.data?.url || '/');
  }));
});
