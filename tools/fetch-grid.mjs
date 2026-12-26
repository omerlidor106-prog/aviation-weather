// Fetches the forecast grid for the map (clouds, wind, temperature at pressure levels, and
// surface fields) from Open-Meteo and writes grid.json. Run by .github/workflows/grid.yml
// four times a day, so each visitor downloads one ready file instead of hundreds of points.
import { writeFileSync } from 'node:fs';
import { GRIDX as G, GRID_LEVELS as LEVELS, GRID_CLOUD_LEVELS, GRID_SURFACE as SURFACE } from '../js/config.js';

const VARS = [...SURFACE];
LEVELS.forEach(p => VARS.push(`cloud_cover_${p}hPa`, `temperature_${p}hPa`, `wind_speed_${p}hPa`, `wind_direction_${p}hPa`));
GRID_CLOUD_LEVELS.forEach(p => VARS.push(`cloud_cover_${p}hPa`));
// Values are stored as integers; these are multiplied by 10 first.
const TENTHS = v => /^temperature|^dew_point|^precipitation|^pressure_msl/.test(v);
const HOURS = 54, BATCH = 25, PAUSE_MS = 20000;

const pts = [];
for (let j = 0; j < G.ny; j++) for (let i = 0; i < G.nx; i++) pts.push([+(G.lat0 + j * G.step).toFixed(2), +(G.lon0 + i * G.step).toFixed(2)]);
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function get(url) {
  for (let k = 0; k < 4; k++) {
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
      return await r.json();
    } catch (e) { if (k === 3) throw e; await sleep(15000 * (k + 1)); }
  }
}
const q = (ps, vars, base, extra = '') => `${base}?latitude=${ps.map(p => p[0]).join(',')}&longitude=${ps.map(p => p[1]).join(',')}` +
  `&hourly=${vars.join(',')}&timezone=GMT&timeformat=unixtime&forecast_days=3${extra}`;

const now = Math.floor(Date.now() / 3600000) * 3600 - 3600;
let times = null;
const out = { fetched: Math.floor(Date.now() / 1000), ...G, levels: LEVELS, tenths: VARS.filter(TENTHS), t: null, elev: [], v: {} };
VARS.concat('dust').forEach(v => { out.v[v] = []; });
const N = G.ny * G.nx;
const put = (v, h, k, x) => { out.v[v][h * N + k] = x == null ? null : Math.round(TENTHS(v) ? x * 10 : x); };

for (let b = 0; b < pts.length; b += BATCH) {
  if (b) await sleep(PAUSE_MS);
  const part = pts.slice(b, b + BATCH);
  let r = await get(q(part, VARS, 'https://api.open-meteo.com/v1/forecast', '&wind_speed_unit=kn'));
  if (!Array.isArray(r)) r = [r];
  r.forEach((d, n) => {
    const k = b + n, ht = d.hourly.time;
    if (!times) { const s = Math.max(0, ht.findIndex(t => t >= now)); times = ht.slice(s, s + HOURS); out.t = times; }
    out.elev[k] = Math.round(d.elevation ?? 0);
    const pos = new Map(ht.map((t, i) => [t, i]));
    VARS.forEach(v => times.forEach((t, h) => put(v, h, k, pos.has(t) ? d.hourly[v]?.[pos.get(t)] : null)));
  });
  console.log(`forecast ${Math.min(b + BATCH, pts.length)}/${pts.length}`);
}

// Dust (CAMS), optional.
try {
  for (let b = 0; b < pts.length; b += 100) {
    await sleep(5000);
    let r = await get(q(pts.slice(b, b + 100), ['dust'], 'https://air-quality-api.open-meteo.com/v1/air-quality'));
    if (!Array.isArray(r)) r = [r];
    r.forEach((d, n) => { const pos = new Map(d.hourly.time.map((t, i) => [t, i])); times.forEach((t, h) => put('dust', h, b + n, pos.has(t) ? d.hourly.dust[pos.get(t)] : null)); });
  }
} catch (e) { console.error('dust failed:', e.message); delete out.v.dust; }

writeFileSync('grid.json', JSON.stringify(out));
console.log(`hours ${times.length}, vars ${Object.keys(out.v).length}`);
