// Offline helper: the app's own files and the map library are fetched from the network first
// and kept as a backup copy for offline use. Weather data and map tiles are never cached here,
// so the app never shows old weather as if it were new.
const CACHE = 'avwx-v1';
const SHELL = ['./', 'index.html', 'css/styles.css', 'manifest.webmanifest', 'icons/icon-192.png',
  'js/main.js', 'js/config.js', 'js/util.js', 'js/state.js', 'js/data.js', 'js/metar.js', 'js/analysis.js',
  'js/map.js', 'js/panel.js', 'js/board.js', 'js/timeline.js', 'js/events.js', 'js/marks.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  const mine = u.origin === location.origin, lib = u.hostname === 'cdnjs.cloudflare.com' || u.hostname.endsWith('fonts.googleapis.com') || u.hostname.endsWith('fonts.gstatic.com');
  if (e.request.method !== 'GET' || !(mine || lib)) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: mine }).then(r => r || caches.match('index.html'))));
});
