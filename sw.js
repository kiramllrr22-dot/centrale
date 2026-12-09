// vitesse + hors ligne :
// - fichiers de tide : réseau d'abord (pour avoir la dernière version), mais si le réseau met plus de 1,5 s on prend la copie en cache.
// - bibliothèques des cdn (versions figées) : cache d'abord.
const CACHE = 'centrale-v4';
self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
const store = (req, res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return res; };
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const mine = url.origin === location.origin, lib = /^(cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com)$/.test(url.hostname);
  if (!mine && !lib) return; // supabase, tuiles, géocodage : jamais en cache
  if (lib) { e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => store(req, res)))); return; }
  e.respondWith((async () => {
    const net = fetch(req, { cache: 'no-cache' }).then(res => store(req, res));
    const hit = await caches.match(req);
    if (!hit) return net;
    const slow = new Promise(r => setTimeout(() => r(hit), 1500));
    return Promise.race([net.catch(() => hit), slow]);
  })());
});
