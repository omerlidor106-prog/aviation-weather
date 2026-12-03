// Leaflet map: cloud masses on a grid, thunderstorm rings and station plots.
// Leaflet is loaded as a classic script and is available as the global `L`.
import { MAP, THRESH } from './config.js';
import { st, actions } from './state.js';
import { pad, cssVar } from './util.js';
import { snap, windTxt, hasGust } from './analysis.js';

const KINDS = ['high', 'mid', 'low'];
let map = null, ren = null, blobs = [], marks = [], colors = null;

export function initMap() {
  if (typeof L === 'undefined') return false;
  colors = { low: cssVar('--cl-low'), mid: cssVar('--cl-mid'), high: cssVar('--cl-high'), ts: cssVar('--ts') };
  map = L.map('map', { preferCanvas: true, zoomSnap: 0.5 }).fitBounds(MAP.bounds);
  L.tileLayer(MAP.tiles, { subdomains: 'abcd', maxZoom: MAP.maxZoom, attribution: MAP.attribution }).addTo(map);
  ren = L.canvas({ padding: 0.5 });
  map.on('zoomend', renderMarks);
  return true;
}

export const hasMap = () => !!map;

export function panTo(lat, lon) { if (map) map.panTo([lat, lon]); }

// (Re)creates all map layers for the current data.
export function buildMap() {
  if (!map) return;
  blobs.forEach(b => { b.c.forEach(c => c.remove()); b.ts.remove(); });
  marks.forEach(m => m.remove());
  blobs = st.G.map(g => ({
    g,
    c: KINDS.map(k => L.circle([g.lat, g.lon], { radius: MAP.cloudRadiusM, stroke: false, fillColor: colors[k], fillOpacity: 0, renderer: ren, interactive: false }).addTo(map)),
    ts: L.circleMarker([g.lat, g.lon], { radius: 8, color: colors.ts, weight: 2, fillColor: colors.ts, fillOpacity: 0, opacity: 0, renderer: ren, interactive: false }).addTo(map),
  }));
  marks = st.S.map((s, k) => L.marker([s.lat, s.lon], { icon: L.divIcon({ className: 'stw', html: '', iconSize: null }), keyboard: true, title: s.he })
    .on('click', () => actions.select(k)).addTo(map));
}

export function renderBlobs() {
  if (!map) return;
  const i = st.idx, all = st.mode === 'all';
  blobs.forEach(b => {
    KINDS.forEach((k, j) => {
      const v = b.g.h['cloud_cover_' + k]?.[i] || 0, show = all || st.mode === k;
      b.c[j].setStyle({ fillOpacity: show ? v / 100 * (all ? MAP.opacityAll : MAP.opacitySingle) : 0 });
    });
    const ts = (b.g.h.weather_code?.[i] ?? 0) >= THRESH.tsGridWc;
    b.ts.setStyle({ opacity: ts ? 1 : 0, fillOpacity: ts ? 0.3 : 0 });
  });
}

// Arrow pointing where the wind blows to.
export function arrowSvg(d) {
  if (d == null) return '';
  return `<svg width="12" height="12" viewBox="0 0 14 14" aria-hidden="true"><path transform="rotate(${(d + 180) % 360} 7 7)" d="M7 13V1M7 1L3.5 5M7 1l3.5 4" stroke="currentColor" fill="none" stroke-width="1.7" stroke-linecap="round"/></svg>`;
}

export function renderMarks() {
  if (!map || !st.loaded) return;
  const full = map.getZoom() >= MAP.detailZoom;
  st.S.forEach((s, k) => {
    if (!marks[k]) return;
    const x = snap(s, st.idx);
    const ly = x.L.length
      ? x.L.slice(0, full ? 3 : 1).map(l => `<div class="ly ${l.type === 'CB' ? 'cb' : ''}">${l.cov}${pad(l.baseFt / 100, 3)}${l.type === 'CB' || l.type === 'TCU' || full ? ' ' + l.type : ''}</div>`).join('')
      : '<div class="ly">SKC</div>';
    const wind = full ? windTxt(x.d, x.sp, x.g) : Math.round(x.sp ?? 0) + (hasGust(x.sp, x.g) ? 'G' + Math.round(x.g) : '');
    const html = `<div class="st ${x.cat.toLowerCase()} ${st.sel === k ? 'on' : ''}"><div class="hd"><i class="dot"></i><b>${s.id}</b><span class="w">${arrowSvg(x.d)}${wind}</span></div>${ly}</div>`;
    marks[k].setIcon(L.divIcon({ className: 'stw', html, iconSize: null }));
  });
}
