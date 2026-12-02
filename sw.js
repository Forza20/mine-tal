// Bump CACHE when the list of shell files changes.
// Shell is stale-while-revalidate; data.enc.json is network-first so the newest build shows when online.
const CACHE = 'mine-tal-v1';
const SHELL = ['./', 'index.html', 'app.js', 'app.css', 'dashboard.js', 'dashboard.css', 'manifest.webmanifest',
  'icon.svg', 'icon-192.png', 'icon-512.png', 'https://cdn.jsdelivr.net/npm/d3@7.9.0/dist/d3.min.js'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.pathname.endsWith('/data.enc.json')) {
    e.respondWith(fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('data.enc.json', copy)); }
      return res;
    }).catch(() => caches.match('data.enc.json')));
    return;
  }
  // Stale-while-revalidate: open fast from cache, pick up new app files on the next start.
  const fresh = fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return res;
  });
  e.respondWith(caches.match(e.request, {ignoreSearch: true}).then((hit) => {
    if (hit) { e.waitUntil(fresh.catch(() => {})); return hit; }
    return fresh;
  }));
});
