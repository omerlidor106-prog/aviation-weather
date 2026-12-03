// Fetching and aligning data from Open-Meteo and aviationweather.gov.
import { STATIONS, LEVELS, WIND_LEVELS, SURFACE_VARS, GRID_VARS, GRID, API, HOURS } from './config.js';
import { arr } from './util.js';

async function getJSON(url) {
  const r = await fetch(url);
  if (!r.ok) {
    let m = '';
    try { m = (await r.json()).reason || ''; } catch (e) { /* not JSON */ }
    throw new Error('HTTP ' + r.status + (m ? ' – ' + m : ''));
  }
  return r.json();
}

// Query string for several points at once, hourly data in GMT unix seconds.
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
  LEVELS.forEach(p => v.push(`cloud_cover_${p}hPa`, `geopotential_height_${p}hPa`, `temperature_${p}hPa`));
  WIND_LEVELS.forEach(p => v.push(`wind_speed_${p}hPa`, `wind_direction_${p}hPa`));
  return v;
}

// Slice every hourly series so it lines up with `times` (missing hours become null).
function align(h, times) {
  const pos = new Map();
  (h.time || []).forEach((t, i) => pos.set(t, i));
  const o = {};
  for (const k in h) {
    if (k === 'time' || !Array.isArray(h[k])) continue;
    o[k] = times.map(t => pos.has(t) ? h[k][pos.get(t)] : null);
  }
  return o;
}

// Loads the model forecast for the stations and the cloud grid, plus dust (optional).
export async function fetchForecast() {
  const sp = STATIONS.map(s => [s.lat, s.lon]), gp = gridPoints();
  const [sr, gr, aq] = await Promise.all([
    getJSON(API.forecast + query(sp, stationVars(), '&wind_speed_unit=kn')),
    getJSON(API.forecast + query(gp, GRID_VARS)),
    getJSON(API.airQuality + query(sp, ['dust'])).catch(() => null),
  ]);
  const sa = arr(sr), ga = arr(gr), qa = aq ? arr(aq) : null;
  const now = Math.floor(Date.now() / 3600000) * 3600, t0 = sa[0].hourly.time;
  let s0 = t0.findIndex(t => t >= now);
  if (s0 < 0) s0 = 0;
  const times = t0.slice(s0, s0 + HOURS);
  const S = STATIONS.map((s, k) => {
    const o = { ...s, elev: sa[k].elevation || 0, h: align(sa[k].hourly, times), dust: null };
    const qh = qa && qa[k] && qa[k].hourly;
    if (qh && qh.time && qh.dust) o.dust = align({ time: qh.time, dust: qh.dust }, times).dust;
    return o;
  });
  const G = gp.map((g, k) => ({ lat: g[0], lon: g[1], h: align(ga[k].hourly, times) }));
  return { times, S, G };
}

// Real METAR/TAF. Throws if the browser cannot reach aviationweather.gov (e.g. CORS).
export async function fetchObs() {
  const ids = STATIONS.filter(s => s.id.startsWith('LL')).map(s => s.id).join(',');
  const [m, t] = await Promise.all([
    getJSON(`${API.metar}?ids=${ids}&format=json`),
    getJSON(`${API.taf}?ids=${ids}&format=json`).catch(() => []),
  ]);
  const obs = {};
  arr(m).forEach(o => { if (o && o.icaoId) (obs[o.icaoId] = obs[o.icaoId] || {}).metar = o.rawOb; });
  arr(t).forEach(o => { if (o && o.icaoId) (obs[o.icaoId] = obs[o.icaoId] || {}).taf = o.rawTAF; });
  return obs;
}
