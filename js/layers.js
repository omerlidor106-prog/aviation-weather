// The weather layers on the map: what each one is (name, icon, options, legend) and how it is
// drawn from the forecast grid at the selected hour and altitude.
import { ALTS, STATIONS, CITIES, COUNTRIES, CLOUDMAP, API, FT } from './config.js';
import { st, actions } from './state.js';
import { getMap, lineRenderer } from './basemap.js';
import { field, gridPoints, pointClouds } from './grid.js';
import { contours, upsample, cubic, scallop, smooth, chainLen } from './contour.js';
import { rasterImage } from './raster.js';
import { SCALES } from './scales.js';
import { layersMsl, cloudStack, region, fillGaps, cloudAreas } from './cloudareas.js';
import { snap, isConvective } from './analysis.js';
import { cssVar, esc, pad } from './util.js';
import { ageMin } from './metar.js';
import { startFlow, stopFlow } from './flow.js';

export const GROUPS = [
  ['שמיים', ['clouds', 'types']],
  ['משקעים וסופות', ['precip', 'radar', 'ts']],
  ['רוח וטמפרטורה', ['wind', 'temp', 'frz', 'isob']],
  ['סיכונים', ['turb', 'ice', 'llws', 'vis', 'dust', 'sigmet']],
  ['תעופה', ['fields', 'cat']],
];

// alt: follows the altitude tape. opts: choices shown under the row. scale: legend from scales.js.
export const LAYERS = {
  clouds: { he: 'עננים', icon: 'cl', alt: true, fade: true, opts: [['alt', 'בגובה'], ['low', 'נמוכים'], ['mid', 'בינוניים'], ['high', 'גבוהים'], ['all', 'הכל']],
    colors: [['cover', 'כיסוי'], ['base', 'גובה בסיס'], ['tops', 'גובה צמרות']] },
  types: { he: 'גבהי העננים', icon: 'type', alt: true, note: 'שורה לכל שכבת ענן: סוג, בסיס עד צמרות ברגל מעל פני הים, וכיסוי. שכבות נמוכות למטה' },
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
const IMG_ORDER = ['cat', 'temp', 'dust', 'vis', 'precip', 'radar', 'turb', 'ice', 'llws'];
const OVER = new Set(['precip', 'radar', 'turb', 'ice', 'llws']); // drawn above the clouds

let groups = {}, radarMeta = null, radarErr = false;
const group = id => groups[id] || (groups[id] = L.layerGroup().addTo(getMap()));
const label = (ll, html, cls, pane = 'labels') => L.marker(ll, { interactive: false, pane, keyboard: false,
  icon: L.divIcon({ className: '', iconSize: [0, 0], html: `<div class="${cls}">${html}</div>` }) });
const opa = id => st.opacity[id] ?? 1;
export const altHe = a => a === 0 ? 'ליד הקרקע' : `בגובה ${ALTS[a].he}${ALTS[a].ft < 18000 ? ' רגל' : ''}`;

function image(id, values, f) {
  const G = st.grid.G, im = rasterImage(values, G, f, 14);
  L.imageOverlay(im.url, im.bounds, { pane: OVER.has(id) ? 'wx2' : 'wx', interactive: false, opacity: opa(id), className: 'wx-img' }).addTo(group(id));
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

// What the clouds view shows now: for each band (low, middle, high) its cover and heights at every grid
// point, smoothed; and the total cover with the label rows. Kept until the hour or view changes.
const UP = 6; // steps drawn inside one grid square
function cloudView(i, a) {
  const g = st.grid, G = g.G, view = st.opt.clouds || 'all', key = `cloudview|${i}|${a}|${view}`;
  if (g._f.has(key)) return g._f.get(key);
  // At ground level "at this altitude" means all low cloud.
  const S = gridPoints(g).map(s => cloudStack(layersMsl(s, i), view === 'alt' && a === 0 ? 'low' : view, ALTS[a].ft)), at = view === 'alt' ? field(g, 'clouds', i, a, '') : null;
  const pct = (s, q, k) => !s.bands[k] ? 0 : at ? (Number.isNaN(at[q]) ? 0 : at[q]) : s.bands[k].ok * 12.5;
  const bands = [0, 1, 2].map(k => {
    if (!S.some(s => s.bands[k])) return null;
    const ft = p => cubic(fillGaps(S.map(s => s.bands[k] ? s.bands[k][p] : NaN), G.ny, G.nx), G.ny, G.nx, UP);
    return { cover: cubic(Float32Array.from(S, (s, q) => pct(s, q, k)), G.ny, G.nx, UP), base: ft('b'), tops: ft('t') };
  });
  const cover = Float32Array.from(S, (s, q) => Math.max(...[0, 1, 2].map(k => pct(s, q, k)))), picks = S.map(s => { const p = s.bands.find(Boolean); return p ? { ...p, rows: s.rows } : null; });
  const v = { bands, cover, picks };
  g._f.set(key, v);
  return v;
}

// Fillings: low cloud is solid, middle cloud is lines, high cloud is dots. The patterns live in one
// hidden drawing on the page and are made when first needed.
export const FILLS = ['solid', 'lines', 'dots'];
function fillOf(band, color) {
  if (!band) return color;
  const id = `cf${band}-${color.replace(/[^0-9a-z]/gi, '_')}`;
  if (!document.getElementById(id)) {
    let d = document.getElementById('cfills');
    if (!d) { document.body.insertAdjacentHTML('beforeend', '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs id="cfills"></defs></svg>'); d = document.getElementById('cfills'); }
    d.insertAdjacentHTML('beforeend', band === 1 ? `<pattern id="${id}" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3.6" height="9" fill="${color}"/></pattern>`
      : `<pattern id="${id}" width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="2.2" cy="2.2" r="1.7" fill="${color}"/><circle cx="6.7" cy="6.7" r="1.7" fill="${color}"/></pattern>`);
  }
  return `url(#${id})`;
}
const cloudInk = () => `rgb(${cssVar('--cloud')})`;
let cloudR = null;
const EDGE = [null, '7 5', '1.5 5']; // outline of each band
const cloudEdges = (v, id) => v.bands.forEach((B, k) => B && contours(B.cover.v, B.cover.ny, B.cover.nx, { lat0: st.grid.G.lat0, lon0: st.grid.G.lon0, step: st.grid.G.step / UP }, CLOUDMAP.minCover).filter(c => chainLen(c) > 0.35)
  .forEach(c => L.polyline(c, { renderer: cloudR || (cloudR = L.svg({ pane: 'clouds' })), color: cssVar('--cloudline'), weight: k ? 1.6 : 1.8, dashArray: EDGE[k], opacity: 0.95, interactive: false }).addTo(group(id))));
// Rounded to what the model can tell: 100 ft low down, 500 ft above 5,000.
const ftTxt = ft => ft >= 18000 ? 'FL' + pad(Math.round(ft / 1000) * 10, 3) : (ft < 5000 ? Math.round(ft / 100) * 100 : Math.round(ft / 500) * 500).toLocaleString('en');
const COV = { FEW: 'מעט', SCT: 'מפוזר', BKN: 'שבור', OVC: 'מעונן' };
const h3 = ft => pad(Math.round(ft / 100), 3);

const sigmetsAt = i => { const t = st.times[i]; return (st.obs?.sigmets || []).filter(s => (!s.from || s.from <= t + 3599) && (!s.to || s.to > t) && s.coords && s.coords.length > 2); };
const topOf = ll => ll.reduce((m, p) => p[0] > m[0] ? p : m, ll[0]); // northern corner, where its label stands

const DRAW = {
  // Every band is a set of closed areas: by cover in four steps, or by height in clear colours.
  clouds(i, a) {
    const v = cloudView(i, a), color = st.opt.cloudColor || 'cover', G = st.grid.G, C = CLOUDMAP.cover;
    cloudR = cloudR || L.svg({ pane: 'clouds' });
    getMap().getPane('clouds').style.opacity = opa('clouds');
    const area = (conds, k, col, o) => { const rings = region(G, conds, UP); if (rings.length) L.polygon(rings, { renderer: cloudR, interactive: false, stroke: false, fill: true, fillColor: fillOf(k, col), fillOpacity: k ? Math.min(1, o * 1.45) : o, fillRule: 'evenodd' }).addTo(group('clouds')); };
    v.bands.forEach((B, k) => {
      if (!B) return;
      if (color === 'cover') { C.forEach(([lo, , o], n) => area([{ u: B.cover, lo, hi: C[n + 1]?.[0] }], k, cloudInk(), o)); return; }
      const F = color === 'tops' ? B.tops : B.base, H = SCALES[color === 'tops' ? 'height' : 'base'].lg;
      H.forEach(([col, , lo], n) => [[C[0][0], C[2][0], 0.4], [C[2][0], undefined, 0.66]].forEach(([c0, c1, o]) => area([{ u: B.cover, lo: c0, hi: c1 }, { u: F, lo: n ? lo : -1e5, hi: H[n + 1]?.[2], scale: 50 }], k, col, o)));
    });
    cloudEdges(v, 'clouds');
  },
  // The cloud layers over each patch, one row for each: type, base to top, cover. Placed inside what is
  // seen of the map now, so this is drawn again after every move (redrawTypes).
  types(i, a) {
    const v = cloudView(i, a), map = getMap(), z = map.getZoom(), ink = cssVar('--cloudline'), color = st.opt.cloudColor || 'cover', wide = innerWidth > 700;
    if (!st.on.has('clouds')) { getMap().getPane('clouds').style.opacity = 1; cloudEdges(v, 'types'); }
    const { labels } = cloudAreas(st.grid.G, v.cover, v.picks, 1.25 * Math.pow(2, 7.5 - Math.min(9.5, z)));
    const swatch = r => { const H = SCALES[color === 'tops' ? 'height' : 'base'].lg, c = color === 'cover' ? cloudInk() : H.reduce((x, h) => (color === 'tops' ? r.t : r.b) >= h[2] ? h[0] : x, H[0][0]); return `<svg class="cs" width="16" height="12"><rect x=".5" y=".5" width="15" height="11" rx="2" fill="${fillOf(r.band, c)}" stroke="${ink}"/></svg>`; };
    // A label that does not fit inside its patch stands beside it, tied to it with a line.
    // Skip a label that would cover another one or the name of a country, a city or an airfield.
    const box = (la, lo, l, t, r, b) => { const p = map.latLngToLayerPoint([la, lo]); return [p.x + l, p.y + t, p.x + r, p.y + b]; };
    const taken = [...COUNTRIES.map(c => box(c[1], c[2], -32, -11, 32, 11)), ...CITIES.map(c => box(c[1], c[2], -26, -9, 26, 9)), ...(st.on.has('fields') ? STATIONS.filter(f => f.id.startsWith('LL')).map(f => box(f.lat, f.lon, -8, -9, 42, 9)) : [])];
    if (st.on.has('sigmet')) for (const s of sigmetsAt(i)) { const n = topOf(s.coords); taken.push(box(n[0], n[1], -46, -40, 46, 2)); }
    const o = map.containerPointToLayerPoint([0, 0]), size = map.getSize();
    document.querySelectorAll('.pane,#tape,#lchips').forEach(e => { const r = e.getBoundingClientRect(); if (r.width) taken.push([o.x + r.left - 4, o.y + r.top - 4, o.x + r.right + 4, o.y + r.bottom + 4]); });
    const seen = b => b[0] > o.x && b[1] > o.y && b[2] < o.x + size.x && b[3] < o.y + size.y;
    for (const l of labels) {
      const rows = l.rows.slice(0, 4).reverse();
      if (!rows.length) continue;
      const w = (wide ? 186 : 150) / 2, h = (rows.length * 18 + 8) / 2;
      const p = map.latLngToLayerPoint([l.lat, l.lon]), q = map.latLngToLayerPoint([l.lat + l.r, l.lon]), R = p.y - q.y, side = Math.max(w + 14, R + w * 0.6), up = Math.max(h + 13, R + h * 0.6);
      const out = [[0, -up], [0, up], [-side, 0], [side, 0], [-side, -up], [side, -up], [-side, up], [side, up]];
      const spot = (R >= 30 ? [[0, 0], [0, -R / 3], [0, R / 3], [-R / 3, 0], [R / 3, 0], ...out] : out).map(([dx, dy]) => [p.x + dx - w, p.y + dy - h, p.x + dx + w, p.y + dy + h, dx, dy]).find(b => seen(b) && !taken.some(t => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1]));
      if (!spot) continue;
      taken.push(spot);
      if (Math.abs(spot[4]) + Math.abs(spot[5]) > R / 2) {
        const dot = [l.lat, l.lon], st1 = { renderer: lineRenderer(), color: ink, interactive: false };
        L.polyline([dot, map.layerPointToLatLng([p.x + spot[4], p.y + spot[5]])], { ...st1, weight: 1.4 }).addTo(group('types'));
        L.circleMarker(dot, { ...st1, radius: 3, weight: 0, fillColor: ink, fillOpacity: 1 }).addTo(group('types'));
      }
      label([l.lat, l.lon], rows.map(r => `<div class="${r.off ? 'off' : ''}${r.type === 'CB' || r.type === 'TCU' ? ' cb' : ''}">${swatch(r)}<b>${r.type}</b><span>${ftTxt(r.b)}–${ftTxt(r.t)}</span>${wide ? `<i>${COV[r.cov]}</i>` : ''}</div>`).join(''), 'ty-lbl').addTo(group('types')).getElement().firstChild.style.cssText = `position:absolute;left:${spot[4]}px;top:${spot[5]}px`;
    }
  },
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
    L.tileLayer(`${radarMeta.host}${f.path}/256/{z}/{x}/{y}/2/1_1.png`, { pane: 'wx2', opacity: 0.75 * opa('radar'), maxNativeZoom: 7, maxZoom: 11, attribution: 'RainViewer' }).addTo(group('radar'));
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
    const color = cssVar('--sig');
    sigmetsAt(i).forEach(s => {
      const ll = s.coords;
      L.polygon(ll, { renderer: lineRenderer(), color, weight: 1.6, dashArray: '7 5', fillColor: color, fillOpacity: 0.06, interactive: false }).addTo(group('sigmet'));
      const n = topOf(ll);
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
  const order = [...IMG_ORDER, 'clouds', 'ts', 'isob', 'frz', 'sigmet', 'types', 'wind', 'fields'];
  for (const id of order) if (st.on.has(id) && DRAW[id]) {
    try { DRAW[id](i, a); } catch (e) { console.warn('layer', id, e); }
  }
  // Keep image layers stacked in IMG_ORDER.
  IMG_ORDER.forEach(id => groups[id]?.eachLayer(l => l.bringToFront && l.bringToFront()));
}

export function redrawTypes() { if (st.grid && st.on.has('types')) { group('types').clearLayers(); DRAW.types(st.idx, st.alt); } }

// Opacity change without redrawing.
export function setOpacity(id, v) {
  if (id === 'clouds') { getMap().getPane('clouds').style.opacity = v; return; }
  groups[id]?.eachLayer(l => l.setOpacity && l.setOpacity(id === 'radar' ? 0.75 * v : v));
}

// Is anything of this layer to see at hour i (for the "nothing here now" hint)?
export function layerEmpty(id) {
  const g = groups[id];
  return !g || g.getLayers().length === 0;
}

export const radarState = () => radarErr ? 'error' : radarMeta ? 'ok' : 'loading';
export { isConvective };
