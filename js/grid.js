// The forecast grid behind the map layers: loading (grid.json from the grid-data branch, or
// a coarser grid fetched directly), and every field the layers draw, per hour and altitude.
// Pure logic apart from fetch: no DOM, so it can be tested.
import { API, GRIDX, GRID_LEVELS, GRID_CLOUD_LEVELS, GRID_SURFACE, GRID_FALLBACK_EVERY, ALTS, FT } from './config.js';
import { getJSON, query } from './data.js';
import { arr } from './util.js';
import { snap, oktas, lclFt, flightCat, isConvective } from './analysis.js';

export const gridVars = () => {
  const v = [...GRID_SURFACE];
  GRID_LEVELS.forEach(p => v.push(`cloud_cover_${p}hPa`, `temperature_${p}hPa`, `wind_speed_${p}hPa`, `wind_direction_${p}hPa`));
  GRID_CLOUD_LEVELS.forEach(p => v.push(`cloud_cover_${p}hPa`));
  return v;
};
// Levels with cloud cover in this grid, from the ground up (older files lack the extra ones).
export const cloudLevels = g => [...GRID_LEVELS, ...GRID_CLOUD_LEVELS].filter(p => g.data[`cloud_cover_${p}hPa`]).sort((a, b) => b - a);

// Standard-atmosphere height (m) of a pressure level; the grid has no geopotential height.
export const stdHeightM = p => 44330.8 * (1 - Math.pow(p / 1013.25, 0.190263));

// Builds the grid object from { G, t: [unix], elev: [m], v: { name: [values, hour-major] } }.
export function makeGrid({ G, t, elev, v, fetched = null, source = '' }, times) {
  const N = G.ny * G.nx, n = times.length;
  const pos = new Map(t.map((x, i) => [x, i]));
  const data = {};
  for (const k in v) {
    const src = v[k], a = new Float32Array(n * N).fill(NaN);
    times.forEach((x, i) => { const h = pos.get(x); if (h == null) return; for (let q = 0; q < N; q++) { const y = src[h * N + q]; if (y != null) a[i * N + q] = y; } });
    data[k] = a;
  }
  const g = { G, N, n, times, data, elev: Float32Array.from(elev), fetched, source, _pts: null, _f: new Map() };
  return g;
}

// grid.json stores integers; some are tenths.
export function decodeGridJSON(j, times) {
  const tenths = new Set(j.tenths || []);
  const v = {};
  for (const k in j.v) v[k] = tenths.has(k) ? j.v[k].map(x => x == null ? null : x / 10) : j.v[k];
  return makeGrid({ G: { lat0: j.lat0, lon0: j.lon0, step: j.step, ny: j.ny, nx: j.nx }, t: j.t, elev: j.elev, v, fetched: j.fetched, source: 'github' }, times);
}

// The prepared grid file, or null when it is missing or too old for `now`.
export async function fetchGridFile() {
  try {
    const j = await getJSON(`${API.grid}?v=${Math.floor(Date.now() / 900000)}`, { cache: 'no-store' });
    const now = Math.floor(Date.now() / 3600000) * 3600;
    if (j && j.v && j.t && j.t.includes(now)) return j;
  } catch (e) { /* not published yet, or offline */ }
  return null;
}

// Fallback: a coarser grid fetched by the browser from Open-Meteo.
export async function fetchGridDirect(times) {
  const k = GRID_FALLBACK_EVERY, G = { lat0: GRIDX.lat0, lon0: GRIDX.lon0, step: GRIDX.step * k, ny: Math.ceil(GRIDX.ny / k), nx: Math.ceil(GRIDX.nx / k) };
  const pts = [];
  for (let j = 0; j < G.ny; j++) for (let i = 0; i < G.nx; i++) pts.push([+(G.lat0 + j * G.step).toFixed(2), +(G.lon0 + i * G.step).toFixed(2)]);
  const vars = gridVars();
  const [r, aq] = await Promise.all([
    getJSON(API.forecast + query(pts, vars, '&wind_speed_unit=kn')),
    getJSON(API.airQuality + query(pts, ['dust'])).catch(() => null),
  ]);
  const ra = arr(r), qa = aq ? arr(aq) : null, t = ra[0].hourly.time, N = pts.length, v = {};
  vars.concat(qa ? ['dust'] : []).forEach(name => {
    const out = new Array(t.length * N).fill(null);
    (name === 'dust' ? qa : ra).forEach((d, q) => { const pos = new Map(d.hourly.time.map((x, i) => [x, i])); t.forEach((x, h) => { const i = pos.get(x); out[h * N + q] = i == null ? null : d.hourly[name]?.[i] ?? null; }); });
    v[name] = out;
  });
  return makeGrid({ G, t, elev: ra.map(d => d.elevation || 0), v, fetched: Math.floor(Date.now() / 1000), source: 'direct' }, times);
}

export const latOf = (g, j) => g.G.lat0 + j * g.G.step;
export const lonOf = (g, i) => g.G.lon0 + i * g.G.step;

// Raw value of one variable at hour i (NaN when missing).
export const raw = (g, name, i) => { const a = g.data[name]; return a ? a.subarray(i * g.N, (i + 1) * g.N) : null; };

// Bilinear value of a variable at any point inside the grid (NaN outside or missing).
export function sample(g, name, i, lat, lon) {
  const a = raw(g, name, i);
  if (!a) return NaN;
  const { lat0, lon0, step, ny, nx } = g.G;
  const y = (lat - lat0) / step, x = (lon - lon0) / step;
  if (y < 0 || x < 0 || y > ny - 1 || x > nx - 1) return NaN;
  const j = Math.min(ny - 2, Math.floor(y)), k = Math.min(nx - 2, Math.floor(x)), fy = y - j, fx = x - k;
  const v = (jj, kk) => a[jj * nx + kk];
  return (v(j, k) * (1 - fx) + v(j, k + 1) * fx) * (1 - fy) + (v(j + 1, k) * (1 - fx) + v(j + 1, k + 1) * fx) * fy;
}

// Each grid point shaped like an airfield, so the airfield analysis (layers, ceiling, shear,
// icing) works on it. Heights of levels come from the standard atmosphere.
export function gridPoints(g) {
  if (g._pts) return g._pts;
  const names = Object.keys(g.data);
  g._pts = [];
  for (let q = 0; q < g.N; q++) {
    const j = Math.floor(q / g.G.nx), i = q % g.G.nx, h = {};
    names.forEach(nm => { const a = new Array(g.n); for (let x = 0; x < g.n; x++) { const y = g.data[nm][x * g.N + q]; a[x] = Number.isNaN(y) ? null : y; } h[nm] = a; });
    cloudLevels(g).forEach(p => { h[`geopotential_height_${p}hPa`] = new Array(g.n).fill(stdHeightM(p)); });
    g._pts.push({ id: '', lat: latOf(g, j), lon: lonOf(g, i), elev: g.elev[q] || 0, rwy: [], h, _times: g.times });
  }
  return g._pts;
}

// Lowest cloud base (ft above ground), ceiling and flight category at one grid point.
// The grid has no levels below 925 hPa, so low cloud there takes its base from the dew point spread.
export function pointClouds(s, i) {
  const x = snap(s, i), lowOk = oktas(s.h.cloud_cover_low?.[i]);
  let base = x.L.length ? x.L[0].baseFt : null, ceil = x.ceil, low = null;
  // Only when the levels do not already show that low cloud: otherwise damp ground air at night
  // would pull the base down to a few hundred feet.
  const seen = Math.max(0, ...x.L.filter(l => l.baseFt < 6500).map(l => l.ok));
  if (lowOk >= 1 && lowOk - seen >= 2) {
    const l = lclFt(s.h.temperature_2m?.[i], s.h.dew_point_2m?.[i]);
    const below = l != null ? Math.max(200, l) : 1500;
    if (base == null || below < base) { base = below; low = below; }
    if (lowOk >= 5 && (ceil == null || below < ceil)) ceil = below;
  }
  let tops = null;
  x.L.forEach(l => { if (l.ok >= 3) tops = Math.max(tops ?? 0, l.topFt + Math.round(s.elev * FT)); });
  return { base, ceil, tops, low, cat: flightCat(ceil, x.vis), x };
}

const rad = d => d * Math.PI / 180;
const uv = (d, s) => [-s * Math.sin(rad(d)), -s * Math.cos(rad(d))];
const levelName = (a, what) => ALTS[a].p ? `${what}_${ALTS[a].p}hPa` : { cloud_cover: 'cloud_cover_low', temperature: 'temperature_2m', wind_speed: 'wind_speed_10m', wind_direction: 'wind_direction_10m' }[what];

// One field at hour i as Float32Array (row-major from the south-west), NaN where there is nothing.
// kind: clouds (opt: alt|low|mid|high|all), cat (0..3), precip, cape, conv (0/1), wspd,
// wdir, temp, frz (ft), mslp, turb (kt per 1000 ft), ice (0..2), llws (kt), vis (m), dust.
export function field(g, kind, i, a = 0, opt = '') {
  const key = `${kind}|${i}|${a}|${opt}`;
  if (g._f.has(key)) return g._f.get(key);
  const out = new Float32Array(g.N).fill(NaN), P = () => gridPoints(g);
  const r = n => raw(g, n, i);
  const copy = src => { if (src) out.set(src); };
  switch (kind) {
    case 'clouds': copy(r(opt === 'low' ? 'cloud_cover_low' : opt === 'mid' ? 'cloud_cover_mid' : opt === 'high' ? 'cloud_cover_high' : opt === 'all' ? 'cloud_cover' : levelName(a, 'cloud_cover'))); break;
    case 'cat': P().forEach((s, q) => { out[q] = ['VFR', 'MVFR', 'IFR', 'LIFR'].indexOf(pointClouds(s, i).cat); }); break;
    case 'precip': copy(r('precipitation')); break;
    case 'cape': copy(r('cape')); break;
    case 'conv': { const wc = r('weather_code'), cp = r('cape'), pr = r('precipitation'); if (wc) for (let q = 0; q < g.N; q++) out[q] = isConvective(wc[q], cp?.[q], pr?.[q]) ? 1 : 0; break; }
    case 'wspd': copy(r(levelName(a, 'wind_speed'))); break;
    case 'wdir': copy(r(levelName(a, 'wind_direction'))); break;
    case 'temp': copy(r(levelName(a, 'temperature'))); break;
    case 'frz': { const f = r('freezing_level_height'); if (f) for (let q = 0; q < g.N; q++) out[q] = f[q] * FT; break; }
    case 'mslp': copy(r('pressure_msl')); break;
    case 'turb': {
      // Shear between this altitude and the next one up, per 1000 ft.
      const b = Math.min(ALTS.length - 1, a + 1); if (b === a || a === 0) break;
      const s0 = r(levelName(a, 'wind_speed')), d0 = r(levelName(a, 'wind_direction')), s1 = r(levelName(b, 'wind_speed')), d1 = r(levelName(b, 'wind_direction'));
      if (!s0 || !s1) break;
      const kft = (ALTS[b].ft - ALTS[a].ft) / 1000;
      for (let q = 0; q < g.N; q++) { const [u0, v0] = uv(d0[q], s0[q]), [u1, v1] = uv(d1[q], s1[q]); out[q] = Math.hypot(u1 - u0, v1 - v0) / kft; }
      break;
    }
    case 'ice': {
      if (a === 0) break;
      const cc = r(levelName(a, 'cloud_cover')), t = r(levelName(a, 'temperature'));
      if (cc) for (let q = 0; q < g.N; q++) out[q] = cc[q] >= 60 && t[q] <= 0 && t[q] >= -15 ? (cc[q] >= 90 && t[q] >= -10 && t[q] <= -2 ? 2 : 1) : 0;
      break;
    }
    case 'llws': {
      const s0 = r('wind_speed_10m'), d0 = r('wind_direction_10m'), s1 = r('wind_speed_925hPa'), d1 = r('wind_direction_925hPa');
      if (s0 && s1) for (let q = 0; q < g.N; q++) { const [u0, v0] = uv(d0[q], s0[q]), [u1, v1] = uv(d1[q], s1[q]); out[q] = Math.hypot(u1 - u0, v1 - v0); }
      break;
    }
    case 'vis': copy(r('visibility')); break;
    case 'dust': copy(r('dust')); break;
  }
  g._f.set(key, out);
  return out;
}

// Cloud cover (%) and temperature (°C) through the column at a point, for cross-sections:
// [{ ft, cc, t, ws, wd }] from the lowest grid level up, plus the surface.
export function column(g, i, lat, lon) {
  const out = [];
  for (const p of cloudLevels(g)) {
    out.push({ ft: stdHeightM(p) * FT, cc: sample(g, `cloud_cover_${p}hPa`, i, lat, lon), t: sample(g, `temperature_${p}hPa`, i, lat, lon),
      ws: sample(g, `wind_speed_${p}hPa`, i, lat, lon), wd: sample(g, `wind_direction_${p}hPa`, i, lat, lon) });
  }
  return {
    levels: out, low: sample(g, 'cloud_cover_low', i, lat, lon), t2: sample(g, 'temperature_2m', i, lat, lon), td2: sample(g, 'dew_point_2m', i, lat, lon),
    frzFt: sample(g, 'freezing_level_height', i, lat, lon) * FT,
  };
}
