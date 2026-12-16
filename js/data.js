// Fetching and aligning model data from Open-Meteo: the airfields, any single point on the map,
// and several models for one place (how sure the forecast is).
import { STATIONS, LEVELS, SURFACE_VARS, DAILY_VARS, API, HOURS, MODELS, MODEL_VARS } from './config.js';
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
export const query = (pts, vars, extra = '') =>
  `?latitude=${pts.map(p => p[0]).join(',')}&longitude=${pts.map(p => p[1]).join(',')}` +
  `&hourly=${vars.join(',')}&timezone=GMT&timeformat=unixtime&forecast_days=${API.forecastDays}${extra}`;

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

// The hours shown: from the current hour, HOURS long.
export function pickTimes(all) {
  const now = Math.floor(Date.now() / 3600000) * 3600;
  let s0 = all.findIndex(t => t >= now);
  if (s0 < 0) s0 = 0;
  return all.slice(s0, s0 + HOURS);
}

const stationLike = (base, d, times, dust) => {
  const dd = d.daily || {};
  const sun = (dd.sunrise || []).map((r, j) => ({ rise: r, set: (dd.sunset || [])[j] })).filter(x => x.rise && x.set);
  return { ...base, elev: d.elevation || 0, h: align(d.hourly, times), dust, sun, _times: times };
};

// Model forecast for the airfields, plus dust (optional).
export async function fetchForecast() {
  const sp = STATIONS.map(s => [s.lat, s.lon]);
  const [sr, aq] = await Promise.all([
    getJSON(API.forecast + query(sp, stationVars(), `&wind_speed_unit=kn&daily=${DAILY_VARS.join(',')}`)),
    getJSON(API.airQuality + query(sp, ['dust'])).catch(() => null),
  ]);
  const sa = arr(sr), qa = aq ? arr(aq) : null;
  const times = pickTimes(sa[0].hourly.time);
  const S = STATIONS.map((s, k) => {
    const qh = qa && qa[k] && qa[k].hourly;
    const dust = qh && qh.time && qh.dust ? align({ time: qh.time, dust: qh.dust }, times).dust : null;
    return stationLike(s, sa[k], times, dust);
  });
  return { times, S };
}

// Full forecast for one point anywhere on the map, shaped like an airfield (no runways).
export async function fetchPoint(lat, lon, times) {
  const d = await getJSON(API.forecast + query([[lat, lon]], stationVars(), `&wind_speed_unit=kn&daily=${DAILY_VARS.join(',')}`));
  return stationLike({ id: '', he: '', lat, lon, rwy: [] }, arr(d)[0], times, null);
}

// Several models for one place, for the agreement view: { modelId: hourly series }.
export async function fetchModels(s, times) {
  const url = API.forecast + query([[s.lat, s.lon]], MODEL_VARS, `&wind_speed_unit=kn&models=${MODELS.map(m => m.id).join(',')}`);
  const r = await getJSON(url);
  const out = {};
  MODELS.forEach(m => { out[m.id] = align(r.hourly, times, '_' + m.id); });
  return out;
}
