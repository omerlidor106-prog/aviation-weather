// Leaflet map: smooth cloud-cover field, thunderstorm rings and station plots.
// Leaflet is loaded as a classic script and is available as the global `L`.
import { MAP, THRESH } from './config.js';
import { st, actions } from './state.js';
import { pad, cssVar } from './util.js';
import { snap, windTxt, hasGust } from './analysis.js';
import { ageMin } from './metar.js';

let map = null, ren = null, overlay = null, rings = [], marks = [], look = null, field = null, sigLayer = null;

// Colours and band opacities come from the CSS variables in styles.css.
function readLook() {
  const rgb = hex => { const h = hex.replace('#', ''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
  look = {
    colour: { all: rgb(cssVar('--cl-total')), low: rgb(cssVar('--cl-low')), mid: rgb(cssVar('--cl-mid')), high: rgb(cssVar('--cl-high')) },
    band: ['--band-few', '--band-sct', '--band-bkn', '--band-ovc'].map(v => parseFloat(cssVar(v)) || 0),
    ts: cssVar('--ts'),
    sig: cssVar('--sigmet'),
  };
}

export function initMap() {
  if (typeof L === 'undefined') return false;
  readLook();
  map = L.map('map', { preferCanvas: true, zoomSnap: 0.5 }).fitBounds(MAP.bounds);
  L.tileLayer(MAP.tiles, { maxZoom: MAP.maxZoom, attribution: MAP.attribution, className: 'basemap' }).addTo(map);
  ren = L.canvas({ padding: 0.5 });
  map.on('zoomend', renderMarks);
  sigLayer = L.layerGroup().addTo(map);
  return true;
}

export const hasMap = () => !!map;

export function panTo(lat, lon) { if (map) map.panTo([lat, lon]); }

// Arranges the grid points into rows (south to north) and columns (west to east).
function gridShape() {
  const lats = [...new Set(st.G.map(g => g.lat))].sort((a, b) => a - b);
  const lons = [...new Set(st.G.map(g => g.lon))].sort((a, b) => a - b);
  const at = new Map(st.G.map(g => [g.lat + ',' + g.lon, g]));
  const cells = lats.map(la => lons.map(lo => at.get(la + ',' + lo) || null));
  const dLat = lats.length > 1 ? lats[1] - lats[0] : 0.25, dLon = lons.length > 1 ? lons[1] - lons[0] : 0.25;
  const bounds = [[lats[0] - dLat / 2, lons[0] - dLon / 2], [lats[lats.length - 1] + dLat / 2, lons[lons.length - 1] + dLon / 2]];
  return { lats, lons, cells, bounds };
}

// (Re)creates all map layers for the current data.
export function buildMap() {
  if (!map) return;
  if (overlay) overlay.remove();
  rings.forEach(r => r.remove());
  marks.forEach(m => m.remove());
  field = st.G.length ? gridShape() : null;
  const cv = document.createElement('canvas');
  if (field) { cv.width = field.lons.length * MAP.cloudPx; cv.height = field.lats.length * MAP.cloudPx; }
  field && (field.canvas = cv);
  overlay = field ? L.imageOverlay(cv.toDataURL(), field.bounds, { className: 'cloud-ov', interactive: false }).addTo(map) : null;
  rings = st.G.map(g => L.circleMarker([g.lat, g.lon], { radius: 10, color: look.ts, weight: 3, fillColor: look.ts, fillOpacity: 0, opacity: 0, renderer: ren, interactive: false }).addTo(map));
  marks = st.S.map((s, k) => L.marker([s.lat, s.lon], { icon: L.divIcon({ className: 'stw', html: '', iconSize: null }), keyboard: true, title: s.he })
    .on('click', () => actions.select(k)).addTo(map));
}

// Cloud cover % -> band 0 (none), 1 FEW, 2 SCT, 3 BKN, 4 OVC, using the okta rules.
const bandOf = v => { const o = Math.round(v / THRESH.oktaPct); return o >= 8 ? 4 : o >= 5 ? 3 : o >= 3 ? 2 : o >= 1 ? 1 : 0; };

// Draws the selected cloud layer as a smooth field with clear FEW/SCT/BKN/OVC bands.
function drawField() {
  if (!field || !overlay) return;
  const key = st.mode === 'all' ? 'cloud_cover' : 'cloud_cover_' + st.mode;
  const nr = field.lats.length, nc = field.lons.length, i = st.idx, px = MAP.cloudPx;
  const val = field.cells.map(row => row.map(g => {
    if (!g) return 0;
    let v = g.h[key]?.[i];
    if (v == null && key === 'cloud_cover') v = Math.max(g.h.cloud_cover_low?.[i] || 0, g.h.cloud_cover_mid?.[i] || 0, g.h.cloud_cover_high?.[i] || 0);
    return v || 0;
  }));
  const cv = field.canvas, ctx = cv.getContext('2d'), W = cv.width, H = cv.height;
  const img = ctx.createImageData(W, H), d = img.data, [r, g, b] = look.colour[st.mode] || look.colour.all;
  for (let y = 0; y < H; y++) {
    // Image row 0 is the north edge; field row 0 is the south row.
    const fy = Math.min(nr - 1, Math.max(0, nr - 1 - ((y + 0.5) / px - 0.5))), y0 = Math.floor(fy), y1 = Math.min(nr - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < W; x++) {
      const fx = Math.min(nc - 1, Math.max(0, (x + 0.5) / px - 0.5)), x0 = Math.floor(fx), x1 = Math.min(nc - 1, x0 + 1), tx = fx - x0;
      const v = (val[y0][x0] * (1 - tx) + val[y0][x1] * tx) * (1 - ty) + (val[y1][x0] * (1 - tx) + val[y1][x1] * tx) * ty;
      const bnd = bandOf(v), o = (y * W + x) * 4;
      d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = bnd ? Math.round(255 * look.band[bnd - 1]) : 0;
    }
  }
  // Thin edge where the band changes, so the areas read like a weather chart.
  const A = new Uint8Array(W * H);
  for (let p = 0; p < W * H; p++) A[p] = d[p * 4 + 3];
  for (let y = 1; y < H; y++) for (let x = 1; x < W; x++) {
    const p = y * W + x, a = A[p], l = A[p - 1], u = A[p - W];
    if (a !== l || a !== u) d[p * 4 + 3] = Math.min(255, Math.max(a, l, u) + 70);
  }
  ctx.putImageData(img, 0, 0);
  overlay.setUrl(cv.toDataURL());
}

export function renderBlobs() {
  if (!map) return;
  drawField();
  st.G.forEach((g, k) => {
    const ts = (g.h.weather_code?.[st.idx] ?? 0) >= THRESH.tsGridWc;
    rings[k]?.setStyle({ opacity: ts ? 1 : 0, fillOpacity: ts ? 0.25 : 0 });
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
    const x = snap(s, st.idx), cat = x.cat.toLowerCase(), on = st.sel === k;
    // Ring around the dot: the latest real report's category (only while showing the first hours).
    const o = st.idx <= 1 && st.obs && st.obs.stations[s.id] && st.obs.stations[s.id].latest;
    const ring = o && ageMin(o.time || o.obsT) <= 120 ? ` ring-${o.cat.toLowerCase()}` : '';
    let html;
    if (!st.labels && !on) {
      // Station names off: a small coloured dot that can still be tapped.
      html = `<div class="st-pin ${cat}${ring}"><i class="dot"></i></div>`;
    } else {
      const ly = x.L.length
        ? x.L.slice(0, full ? 3 : 1).map(l => `<div class="ly ${l.type === 'CB' ? 'cb' : ''}">${l.cov}${pad(l.baseFt / 100, 3)}${l.type === 'CB' || l.type === 'TCU' || full ? ' ' + l.type : ''}</div>`).join('')
        : '<div class="ly">SKC</div>';
      const wind = full ? windTxt(x.d, x.sp, x.g) : Math.round(x.sp ?? 0) + (hasGust(x.sp, x.g) ? 'G' + Math.round(x.g) : '');
      html = `<div class="st ${cat} ${on ? 'on' : ''}${ring}"><div class="hd"><i class="dot"></i><b>${s.id}</b><span class="w">${arrowSvg(x.d)}${wind}</span></div>${ly}</div>`;
    }
    marks[k].setIcon(L.divIcon({ className: 'stw', html, iconSize: null }));
    marks[k].setZIndexOffset(on ? 1000 : 0);
  });
}

// SIGMET areas valid at the selected hour (from the real-reports feed).
export function renderSigmetMap() {
  if (!map || !sigLayer) return;
  sigLayer.clearLayers();
  if (!st.obs || !st.times.length) return;
  const t = st.times[st.idx];
  (st.obs.sigmets || []).forEach(s => {
    if (!s.coords || s.coords.length < 3) return;
    if ((s.from && t + 3600 <= s.from) || (s.to && t >= s.to)) return;
    L.polygon(s.coords, { color: look.sig, weight: 2, dashArray: '6 5', fillColor: look.sig, fillOpacity: 0.08, interactive: true })
      .bindTooltip('SIGMET ' + (s.hazard || ''), { sticky: true }).addTo(sigLayer);
  });
}
