// The weather layers on the map: what each one is (name, icon, options, legend) and how it is
// drawn from the forecast grid at the selected hour and altitude.
import { ALTS, STATIONS, API, FT } from './config.js';
import { st, actions } from './state.js';
import { getMap, lineRenderer } from './basemap.js';
import { field, gridPoints, pointClouds } from './grid.js';
import { contours, upsample, scallop, smooth, chainLen } from './contour.js';
import { rasterImage } from './raster.js';
import { SCALES, cloudScale } from './scales.js';
import { snap, oktas, covCode, isConvective } from './analysis.js';
import { cssVar, esc, pad } from './util.js';
import { ageMin } from './metar.js';
import { startFlow, stopFlow } from './flow.js';

export const GROUPS = [
  ['שמיים', ['clouds', 'types', 'base', 'tops']],
  ['משקעים וסופות', ['precip', 'radar', 'ts']],
  ['רוח וטמפרטורה', ['wind', 'temp', 'frz', 'isob']],
  ['סיכונים', ['turb', 'ice', 'llws', 'vis', 'dust', 'sigmet']],
  ['תעופה', ['fields', 'cat']],
];

// alt: follows the altitude tape. opts: choices shown under the row. scale: legend from scales.js.
export const LAYERS = {
  clouds: { he: 'עננים', icon: 'cl', alt: true, fade: true, opts: [['alt', 'בגובה'], ['low', 'נמוכים'], ['mid', 'בינוניים'], ['high', 'גבוהים'], ['all', 'הכל']] },
  types: { he: 'סוגי עננים ובסיסים', icon: 'type', note: 'סוג, כיסוי, בסיס–צמרות במאות רגל מעל פני הים' },
  base: { he: 'בסיס העננים הנמוך', icon: 'base', scale: 'base', fade: true },
  tops: { he: 'גובה צמרות', icon: 'top', scale: 'tops', fade: true },
  precip: { he: 'משקעים לפי המודל', icon: 'precip', scale: 'precip', fade: true },
  radar: { he: 'מכ"ם גשם, נצפה', icon: 'radar', fade: true, note: 'תמונת המכ"ם האחרונה, רק בשעה הנוכחית' },
  ts: { he: 'סופות רעמים', icon: 'ts', note: 'אזורי CB לפי המודל, צמרות/בסיס במאות רגל' },
  wind: { he: 'רוח', icon: 'wind', alt: true, opts: [['barb', 'חצים'], ['flow', 'זרימה'], ['color', 'צבע']] },
  temp: { he: 'טמפרטורה', icon: 'temp', alt: true, scale: 'temp', fade: true },
  frz: { he: 'מפלס האפס', icon: 'frz', note: 'קווים כל 2,000 רגל מעל פני הים' },
  isob: { he: 'לחץ ואיזוברים', icon: 'isob', note: 'לחץ מתוקנן לפני הים, כל 2 hPa' },
  turb: { he: 'מערבולות', icon: 'turb', alt: true, scale: 'turb', fade: true },
  ice: { he: 'קרח', icon: 'ice', alt: true, scale: 'ice', fade: true },
  llws: { he: 'גזירת רוח נמוכה', icon: 'llws', scale: 'llws', fade: true },
  vis: { he: 'ראות וערפל', icon: 'vis', scale: 'vis', fade: true },
  dust: { he: 'אבק', icon: 'dust', scale: 'dust', fade: true },
  sigmet: { he: 'אזהרות SIGMET', icon: 'sig' },
  fields: { he: 'שדות ודיווחים', icon: 'fields', note: 'עיגול כפול = דיווח אמיתי מהשעה האחרונה' },
  cat: { he: 'קטגוריית טיסה', icon: 'cat', scale: 'cat', fade: true },
};

// Drawing order of image layers (bottom first).
const IMG_ORDER = ['cat', 'temp', 'dust', 'vis', 'base', 'tops', 'clouds', 'precip', 'radar', 'turb', 'ice', 'llws'];

let groups = {}, radarMeta = null, radarErr = false;
const group = id => groups[id] || (groups[id] = L.layerGroup().addTo(getMap()));
const label = (ll, html, cls, pane = 'labels') => L.marker(ll, { interactive: false, pane, keyboard: false,
  icon: L.divIcon({ className: '', iconSize: [0, 0], html: `<div class="${cls}">${html}</div>` }) });
const opa = id => st.opacity[id] ?? 1;
export const altHe = a => a === 0 ? 'ליד הקרקע' : `בגובה ${ALTS[a].he}${ALTS[a].ft < 18000 ? ' רגל' : ''}`;

function image(id, values, f) {
  const G = st.grid.G, im = rasterImage(values, G, f, 14);
  L.imageOverlay(im.url, im.bounds, { pane: 'wx', interactive: false, opacity: opa(id), className: 'wx-img' }).addTo(group(id));
}

// Contour lines of a field with a label on each long line.
function lines(id, values, levels, style, txt, k = 3) {
  const G = st.grid.G, u = upsample(values, G.ny, G.nx, k), geo = { lat0: G.lat0, lon0: G.lon0, step: G.step / k };
  for (const lv of levels) {
    const s = typeof style === 'function' ? style(lv) : style;
    for (const ch of contours(u.v, u.ny, u.nx, geo, lv)) {
      const len = chainLen(ch);
      if (len < 0.15) continue;
      const sm = smooth(ch, 2);
      L.polyline(sm, { ...s, renderer: lineRenderer(), interactive: false }).addTo(group(id));
      if (len > 0.5 && txt) {
        const m = sm[Math.floor(sm.length / 2)];
        label(m, txt(lv), 'cl-lbl').addTo(group(id)).getElement().firstChild.style.color = s.color;
      }
    }
  }
}

const range = (v, step) => {
  let lo = Infinity, hi = -Infinity;
  for (const x of v) if (!Number.isNaN(x)) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
  const out = [];
  if (lo === Infinity) return out;
  for (let x = Math.ceil(lo / step) * step; x <= hi; x += step) out.push(x);
  return out;
};

// Wind barb as SVG (direction the wind comes from, knots).
export function barb(dir, kt, color, size = 40) {
  let h = '<line x1="0" y1="0" x2="0" y2="-18"/>', y = -18, k = Math.round(kt / 5) * 5;
  if (k < 3) return `<svg width="${size}" height="${size}" viewBox="-20 -20 40 40"><circle r="3.5" fill="none" stroke="${color}" stroke-width="1.2"/></svg>`;
  while (k >= 50) { h += `<path d="M0 ${y}L8 ${y + 2}L0 ${y + 4}z" fill="${color}" stroke="none"/>`; y += 5; k -= 50; }
  while (k >= 10) { h += `<line x1="0" y1="${y}" x2="8" y2="${y - 3}"/>`; y += 3.5; k -= 10; }
  if (k >= 5) h += `<line x1="0" y1="${y === -18 ? y + 3 : y}" x2="4.5" y2="${(y === -18 ? y + 3 : y) - 1.7}"/>`;
  return `<svg width="${size}" height="${size}" viewBox="-20 -20 40 40" style="overflow:visible"><g transform="rotate(${Math.round(dir)})" stroke="${color}" stroke-width="1.25" stroke-linecap="round">${h}<circle r="1.5" fill="${color}" stroke="none"/></g></svg>`;
}

// Cloud layers at one grid point for the label: lowest two significant layers.
function cloudLines(s, i) {
  const c = pointClouds(s, i), out = [], el = s.elev * FT;
  const L0 = c.x.L.filter(l => l.ok >= 1);
  const lowOk = oktas(s.h.cloud_cover_low?.[i]);
  if (lowOk >= 1 && c.base != null && (!L0.length || c.base < L0[0].baseFt - 300)) {
    const cape = s.h.cape?.[i] ?? 0;
    out.push({ cov: covCode(lowOk), type: c.base < 1500 && lowOk >= 6 ? 'ST' : cape >= 150 ? 'CU' : 'SC', b: c.base + el, t: Math.max(c.base + 1000, (L0[0]?.baseFt ?? c.base + 2000) - 500) + el });
  }
  L0.forEach(l => out.push({ cov: l.cov, type: l.type, b: l.baseFt + el, t: l.topFt + el }));
  return out.filter(l => l.cov !== 'SKC').slice(0, 2);
}
const h3 = ft => pad(Math.round(ft / 100), 3);

const DRAW = {
  clouds(i, a) {
    const o = st.opt.clouds || 'alt', rgb = cssVar('--cloud').split(',').map(Number);
    image('clouds', field(st.grid, 'clouds', i, a, o === 'alt' ? '' : o), cloudScale(rgb, +cssVar('--cloudA')));
  },
  types(i) {
    const P = gridPoints(st.grid), G = st.grid.G, z = getMap().getZoom(), every = z >= 9.5 ? 1 : z >= 8.5 ? 2 : z >= 7.5 ? 3 : 4;
    P.forEach((s, q) => {
      const j = Math.floor(q / G.nx), x = q % G.nx;
      if (j % every || x % every || (every > 1 && ((j / every + x / every) % 2))) return;
      if (st.on.has('fields') && STATIONS.some(f => f.id.startsWith('LL') && Math.hypot(f.lat - s.lat, (f.lon - s.lon) * 0.85) < 0.06 * every + 0.08)) return;
      const ls = cloudLines(s, i);
      if (!ls.length) return;
      const html = ls.map(l => `<span class="${l.type === 'CB' || l.type === 'TCU' ? 'cb' : ''}"><b>${l.cov} ${l.type}</b> ${h3(l.b)}–${h3(l.t)}</span>`).join('');
      label([s.lat, s.lon], html, 'ty-lbl').addTo(group('types'));
    });
  },
  base(i) { image('base', field(st.grid, 'base', i), SCALES.base.f); },
  tops(i) { image('tops', field(st.grid, 'tops', i), SCALES.tops.f); },
  precip(i) { image('precip', field(st.grid, 'precip', i), SCALES.precip.f); },
  radar(i) {
    if (Math.abs(st.times[i] - Date.now() / 1000) > 5400) return;
    if (!radarMeta) {
      if (radarErr) return;
      fetch(API.radar).then(r => r.json()).then(j => { radarMeta = j; actions.render(); }).catch(() => { radarErr = true; actions.render(); });
      return;
    }
    const f = (radarMeta.radar?.past || []).slice(-1)[0];
    if (!f) return;
    L.tileLayer(`${radarMeta.host}${f.path}/256/{z}/{x}/{y}/2/1_1.png`, { pane: 'wx', opacity: 0.75 * opa('radar'), maxNativeZoom: 7, maxZoom: 11, attribution: 'RainViewer' }).addTo(group('radar'));
  },
  ts(i) {
    const G = st.grid.G, conv = field(st.grid, 'conv', i), cape = field(st.grid, 'cape', i);
    image('ts', cape, SCALES.cape.f);
    const k = 4, u = upsample(conv, G.ny, G.nx, k), color = cssVar('--ts'), P = gridPoints(st.grid);
    for (const ch of contours(u.v, u.ny, u.nx, { lat0: G.lat0, lon0: G.lon0, step: G.step / k }, 0.5, 0)) {
      if (chainLen(ch) < 0.2) continue;
      const sm = smooth(ch, 2);
      L.polygon(scallop(sm, 0.07), { renderer: lineRenderer(), color, weight: 1.5, fill: true, fillColor: color, fillOpacity: 0.06, interactive: false }).addTo(group('ts'));
      // Label: strongest point inside the area.
      const la = sm.map(p => p[0]), lo = sm.map(p => p[1]);
      let best = -1;
      P.forEach((s, q) => { if (conv[q] === 1 && s.lat >= Math.min(...la) && s.lat <= Math.max(...la) && s.lon >= Math.min(...lo) && s.lon <= Math.max(...lo) && (best < 0 || cape[q] > cape[best])) best = q; });
      if (best < 0) continue;
      const c = pointClouds(P[best], i), el = P[best].elev * FT;
      const top = c.tops != null ? h3(c.tops) : 'XXX', base = c.base != null ? h3(c.base + el) : '///';
      label([Math.max(...la) + 0.04, (Math.min(...lo) + Math.max(...lo)) / 2], `CB<span>${top}/${base}</span>`, 'sw-lbl').addTo(group('ts')).getElement().firstChild.style.color = color;
    }
  },
  wind(i, a) {
    const sp = field(st.grid, 'wspd', i, a), dr = field(st.grid, 'wdir', i, a), colorOpt = st.opt.wind === 'color';
    if (st.opt.wind === 'flow') { startFlow(st.grid.G, sp, dr); return; }
    if (colorOpt) image('wind', sp, SCALES.wspd.f);
    const P = gridPoints(st.grid), G = st.grid.G, z = getMap().getZoom(), every = z >= 9 ? 1 : 2, base = cssVar('--wind');
    P.forEach((s, q) => {
      const j = Math.floor(q / G.nx), x = q % G.nx;
      if (every > 1 && (j % 2 || x % 2)) return;
      if (Number.isNaN(sp[q]) || Number.isNaN(dr[q])) return;
      const col = colorOpt ? cssVar('--ink') : base;
      L.marker([s.lat, s.lon], { interactive: false, keyboard: false, icon: L.divIcon({ className: 'barb', iconSize: [40, 40], iconAnchor: [20, 20], html: barb(dr[q], sp[q], col) }) }).addTo(group('wind'));
    });
  },
  temp(i, a) {
    const v = field(st.grid, 'temp', i, a), ice = cssVar('--ice'), ink = cssVar('--ink2');
    image('temp', v, SCALES.temp.f);
    lines('temp', v, range(v, 5), lv => lv === 0 ? { color: ice, weight: 2 } : { color: ink, weight: 0.8, opacity: 0.7 }, lv => `${lv}°`);
  },
  frz(i) {
    const v = field(st.grid, 'frz', i), ice = cssVar('--ice');
    lines('frz', v, range(v, 2000), { color: ice, weight: 1.6, dashArray: '6 4' }, lv => `0° ${lv.toLocaleString('en')}`);
  },
  isob(i) {
    const v = field(st.grid, 'mslp', i), ink = cssVar('--ink2');
    lines('isob', v, range(v, 2), { color: ink, weight: 1.1, opacity: 0.85 }, lv => String(lv));
  },
  turb(i, a) { image('turb', field(st.grid, 'turb', i, a), SCALES.turb.f); },
  ice(i, a) { image('ice', field(st.grid, 'ice', i, a), SCALES.ice.f); },
  llws(i) { image('llws', field(st.grid, 'llws', i), SCALES.llws.f); },
  vis(i) { image('vis', field(st.grid, 'vis', i), SCALES.vis.f); },
  dust(i) { image('dust', field(st.grid, 'dust', i), SCALES.dust.f); },
  cat(i) { image('cat', field(st.grid, 'cat', i), SCALES.cat.f); },
  sigmet(i) {
    if (!st.obs) return;
    const t = st.times[i], color = cssVar('--sig');
    (st.obs.sigmets || []).filter(s => (!s.from || s.from <= t + 3599) && (!s.to || s.to > t) && s.coords && s.coords.length > 2).forEach(s => {
      const ll = s.coords;
      L.polygon(ll, { renderer: lineRenderer(), color, weight: 1.6, dashArray: '7 5', fillColor: color, fillOpacity: 0.06, interactive: false }).addTo(group('sigmet'));
      const n = ll.reduce((m, p) => p[0] > m[0] ? p : m, ll[0]);
      const fl = `${s.base != null ? 'FL' + pad(s.base / 100, 3) : 'SFC'}–${s.top != null ? 'FL' + pad(s.top / 100, 3) : ''}`;
      label(n, `SIGMET ${esc(s.hazard || '')}<span>${fl}</span>`, 'sig-lbl').addTo(group('sigmet'));
    });
  },
  fields(i) {
    STATIONS.forEach((s0, k) => {
      if (!s0.id.startsWith('LL')) return;
      const s = st.S[k];
      if (!s) return;
      const o = st.obs?.stations?.[s.id]?.latest, age = o ? ageMin(o.time || o.obsT) : null;
      const obs = o && age != null && age <= 90 && Math.abs(st.times[i] - Date.now() / 1000) < 3600;
      const cat = (obs ? o.cat : snap(s, i).cat).toLowerCase();
      const m = L.marker([s.lat, s.lon], { pane: 'markerPane', title: `${s.he} ${s.id}`,
        icon: L.divIcon({ className: '', iconSize: [0, 0], html: `<div class="fm${obs ? ' ring' : ''}" style="color:var(--${cat})"><i></i><span>${s.id}</span></div>` }) });
      m.on('click', e => { L.DomEvent.stop(e); actions.mapClick(s.lat, s.lon, k); });
      m.addTo(group('fields'));
    });
  },
};

// Redraws every layer that is on.
export function drawLayers() {
  for (const id in groups) groups[id].clearLayers();
  if (!(st.grid && st.on.has('wind') && st.opt.wind === 'flow')) stopFlow();
  if (!st.grid) return;
  const i = st.idx, a = st.alt;
  const order = [...IMG_ORDER, 'ts', 'isob', 'frz', 'sigmet', 'types', 'wind', 'fields'];
  for (const id of order) if (st.on.has(id) && DRAW[id]) {
    try { DRAW[id](i, a); } catch (e) { console.warn('layer', id, e); }
  }
  // Keep image layers stacked in IMG_ORDER.
  IMG_ORDER.forEach(id => groups[id]?.eachLayer(l => l.bringToFront && l.bringToFront()));
}

// Opacity change without redrawing.
export function setOpacity(id, v) {
  groups[id]?.eachLayer(l => l.setOpacity && l.setOpacity(id === 'radar' ? 0.75 * v : v));
}

// Is anything of this layer to see at hour i (for the "nothing here now" hint)?
export function layerEmpty(id) {
  const g = groups[id];
  return !g || g.getLayers().length === 0;
}

export const radarState = () => radarErr ? 'error' : radarMeta ? 'ok' : 'loading';
export { isConvective };
