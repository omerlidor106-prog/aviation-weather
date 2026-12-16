// Fetching and aligning model data from Open-Meteo.
import { STATIONS, LEVELS, SURFACE_VARS, DAILY_VARS, GRID_VARS, GRID, API, HOURS, MODELS, MODEL_VARS } from './config.js';
import { arr } from './util.js';

export async function getJSON(url, opts) {
  const r = await fetch(url, opts);
  if (!r.ok) {
    let m = '';
    try { m = (await r.json()).reason || ''; } catch (e) { /* not JSON */ }
    throw new Error('HTTP ' + r.status + (m ? ' – ' + m : ''));
  }
  return r.json();
}

// Query string for several points at once, data in GMT unix seconds.
const query = (pts, vars, extra = '') =>
  `?latitude=${pts.map(p => p[0]).join(',')}&longitude=${pts.map(p => p[1]).join(',')}` +
  `&hourly=${vars.join(',')}&timezone=GMT&timeformat=unixtime&forecast_days=${API.forecastDays}${extra}`;

export function gridPoints() {
  const g = [];
  for (let la = GRID.lat0; la <= GRID.lat1; la += GRID.step)
    for (let lo = GRID.lon0; lo <= GRID.lon1; lo += GRID.step) g.push([+la.toFixed(2), +lo.toFixed(2)]);
  return g;
}

export function stationVars() {
  const v = [...SURFACE_VARS];
  LEVELS.forEach(p => v.push(`cloud_cover_${p}hPa`, `geopotential_height_${p}hPa`, `temperature_${p}hPa`,
    `wind_speed_${p}hPa`, `wind_direction_${p}hPa`));
  return v;
}

// Line every hourly series up with `times` (missing hours become null).
export function align(h, times, suffix = '') {
  const pos = new Map();
  (h.time || []).forEach((t, i) => pos.set(t, i));
  const o = {};
  for (const k in h) {
    if (k === 'time' || !Array.isArray(h[k])) continue;
    if (suffix && !k.endsWith(suffix)) continue;
    o[suffix ? k.slice(0, -suffix.length) : k] = times.map(t => pos.has(t) ? h[k][pos.get(t)] : null);
  }
  return o;
}

// Model forecast for the stations and the cloud grid, plus dust (optional).
export async function fetchForecast() {
  const sp = STATIONS.map(s => [s.lat, s.lon]), gp = gridPoints();
  const [sr, gr, aq] = await Promise.all([
    getJSON(API.forecast + query(sp, stationVars(), `&wind_speed_unit=kn&daily=${DAILY_VARS.join(',')}`)),
    getJSON(API.forecast + query(gp, GRID_VARS)),
    getJSON(API.airQuality + query(sp, ['dust'])).catch(() => null),
  ]);
  const sa = arr(sr), ga = arr(gr), qa = aq ? arr(aq) : null;
  const now = Math.floor(Date.now() / 3600000) * 3600, t0 = sa[0].hourly.time;
  let s0 = t0.findIndex(t => t >= now);
  if (s0 < 0) s0 = 0;
  const times = t0.slice(s0, s0 + HOURS);
  const S = STATIONS.map((s, k) => {
    const d = sa[k].daily || {};
    const sun = (d.sunrise || []).map((r, j) => ({ rise: r, set: (d.sunset || [])[j] })).filter(x => x.rise && x.set);
    const o = { ...s, elev: sa[k].elevation || 0, h: align(sa[k].hourly, times), dust: null, sun, _times: times };
    const qh = qa && qa[k] && qa[k].hourly;
    if (qh && qh.time && qh.dust) o.dust = align({ time: qh.time, dust: qh.dust }, times).dust;
    return o;
  });
  const G = gp.map((g, k) => ({ lat: g[0], lon: g[1], h: align(ga[k].hourly, times) }));
  return { times, S, G };
}

// Several models for one station, for the agreement view: { modelId: hourly series }.
export async function fetchModels(s, times) {
  const url = API.forecast + query([[s.lat, s.lon]], MODEL_VARS, `&wind_speed_unit=kn&models=${MODELS.map(m => m.id).join(',')}`);
  const r = await getJSON(url);
  const out = {};
  MODELS.forEach(m => { out[m.id] = align(r.hourly, times, '_' + m.id); });
  return out;
}
