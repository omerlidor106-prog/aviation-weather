// Offline helper: the app's own files and the map library are fetched from the network first
// and kept as a backup copy for offline use. Weather data and radar tiles are never cached here,
// so the app never shows old weather as if it were new.
const CACHE = 'avwx-v7';
const SHELL = ['./', 'index.html', 'css/styles.css', 'manifest.webmanifest', 'icons/icon-192.png',
  'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css',
  'assets/base.geojson', 'assets/terrain-night.jpg', 'assets/terrain-day.jpg', 'assets/elev.bin',
  'fonts/ibm-plex-sans-hebrew-hebrew-400-normal.woff2', 'fonts/ibm-plex-sans-hebrew-hebrew-500-normal.woff2', 'fonts/ibm-plex-sans-hebrew-hebrew-600-normal.woff2',
  'fonts/ibm-plex-sans-hebrew-latin-400-normal.woff2', 'fonts/ibm-plex-sans-hebrew-latin-500-normal.woff2', 'fonts/ibm-plex-sans-hebrew-latin-600-normal.woff2',
  'fonts/ibm-plex-mono-latin-400-normal.woff2', 'fonts/ibm-plex-mono-latin-500-normal.woff2',
  'js/main.js', 'js/config.js', 'js/util.js', 'js/state.js', 'js/data.js', 'js/metar.js', 'js/analysis.js',
  'js/grid.js', 'js/contour.js', 'js/raster.js', 'js/scales.js', 'js/basemap.js', 'js/layers.js', 'js/icons.js',
  'js/ui.js', 'js/timeline.js', 'js/column.js', 'js/route.js', 'js/routecalc.js', 'js/sheets.js', 'js/theme.js',
  'js/board.js', 'js/events.js', 'js/marks.js',
  'js/brief.js', 'js/briefsheet.js', 'js/plain.js', 'js/minima.js', 'js/flysheet.js', 'js/flow.js', 'js/share.js', 'js/scene3d.js', 'js/volume.js', 'js/cloudareas.js', 'js/limits.js', 'js/xsection.js', 'js/tour.js', 'js/aircraft.js', 'js/tracker.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  const mine = u.origin === location.origin;
  if (e.request.method !== 'GET' || !mine) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: mine }).then(r => r || caches.match('index.html'))));
});
