// hors ligne : on essaie le réseau d'abord (pour avoir toujours la dernière version), sinon la copie en cache.
const CACHE = 'centrale-v3';
self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const mine = url.origin === location.origin, lib = url.hostname === 'cdn.jsdelivr.net';
  if (!mine && !lib) return; // supabase : jamais en cache
  e.respondWith(fetch(req, mine ? { cache: 'no-cache' } : {}).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req)));
});
