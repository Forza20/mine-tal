// Bump CACHE on every change to a shell file: open pages then reload once with the whole new set.
// Shell is stale-while-revalidate; data.enc.json is network-first so the newest build shows when online.
const CACHE = 'mine-tal-v2';
const SHELL = ['./', 'index.html', 'app.js', 'app.css', 'dashboard.js', 'dashboard.css', 'manifest.webmanifest',
  'icon.svg', 'icon-192.png', 'icon-512.png', 'https://cdn.jsdelivr.net/npm/d3@7.9.0/dist/d3.min.js'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, {cache: 'reload'})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const old = (await caches.keys()).filter((k) => k.startsWith('mine-tal-') && k !== CACHE);
    await Promise.all(old.map((k) => caches.delete(k)));
    await self.clients.claim();
    // An update, not a first install: the open page still runs the old files.
    if (old.length) (await self.clients.matchAll({type: 'window'})).forEach((c) => c.navigate(c.url).catch(() => {}));
  })());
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
  // no-cache: GitHub Pages lets the browser keep files for 10 minutes, which would mix old and new ones.
  const fresh = (url.origin === location.origin ? fetch(url.href, {cache: 'no-cache'}) : fetch(e.request)).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return res;
  });
  e.respondWith(caches.match(e.request, {ignoreSearch: true}).then((hit) => {
    if (hit) { e.waitUntil(fresh.catch(() => {})); return hit; }
    return fresh;
  }));
});
