// Keeps, once a day, the forecast next to the real airfield reports, so its accuracy can be measured
// later (also two days ahead). Run by .github/workflows/archive.yml: node tools/archive-day.mjs <folder>
//   forecast/YYYY-MM-DD.json  the published grid at the point nearest each airfield, raw model values
//   reports/YYYY-MM.txt       every METAR once, "<unix seconds> <report>", oldest first
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { API, STATIONS } from '../js/config.js';

// Airfields that publish METARs all year.
export const IDS = ['LLBG', 'LLHA', 'LLIB', 'LLER'];
const HOURS_BACK = 72; // more than a day, so a day the job missed is filled by the next one

// The published grid (grid.json) reduced to the nearest point of each airfield. Values stay as
// stored there: integers, those in `tenths` multiplied by 10.
export function forecastAt(j, stations) {
  const out = { fetched: j.fetched, t: j.t, tenths: j.tenths || [], stations: {} }, N = j.ny * j.nx;
  for (const s of stations) {
    const y = Math.max(0, Math.min(j.ny - 1, Math.round((s.lat - j.lat0) / j.step))), x = Math.max(0, Math.min(j.nx - 1, Math.round((s.lon - j.lon0) / j.step))), q = y * j.nx + x;
    out.stations[s.id] = { lat: j.lat0 + y * j.step, lon: j.lon0 + x * j.step, elev: j.elev[q] ?? null, v: Object.fromEntries(Object.entries(j.v).map(([k, a]) => [k, j.t.map((_, h) => a[h * N + q] ?? null)])) };
  }
  return out;
}

// Adds reports ([{ t, raw }]) to the text of a month: each once, by time.
export function mergeLines(text, reports) {
  const all = new Set(text.split('\n').filter(Boolean));
  reports.forEach(r => all.add(`${r.t} ${r.raw.trim().replace(/\s+/g, ' ')}`));
  return [...all].sort((a, b) => parseInt(a) - parseInt(b) || (a < b ? -1 : a > b ? 1 : 0)).join('\n') + '\n';
}

const day = t => new Date(t * 1000).toISOString().slice(0, 10);
async function get(url) {
  for (let k = 0; ; k++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'aviation-weather-israel (static site data job)' } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) { if (k === 2) throw e; await new Promise(res => setTimeout(res, 5000 * (k + 1))); }
  }
}
const save = (file, text) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); };

// Each half is saved even when the other fails; a failure still marks the run as failed.
async function main(dir) {
  const parts = {
    async forecast() {
      const j = await get(API.grid), file = `${dir}/forecast/${day(j.fetched)}.json`;
      if (Date.now() / 1000 - j.fetched > 86400) throw new Error('the published forecast is more than a day old');
      if (existsSync(file)) return 'already saved';
      save(file, JSON.stringify(forecastAt(j, IDS.map(id => STATIONS.find(s => s.id === id)))));
      return file;
    },
    async reports() {
      const list = (await get(`https://aviationweather.gov/api/data/metar?ids=${IDS.join(',')}&format=json&hours=${HOURS_BACK}`))
        .map(o => ({ t: typeof o.obsTime === 'number' ? o.obsTime : Math.floor(Date.parse(o.obsTime) / 1000), raw: o.rawOb })).filter(r => r.raw && Number.isFinite(r.t));
      if (!list.length) throw new Error('no reports');
      for (const m of new Set(list.map(r => day(r.t).slice(0, 7)))) {
        const file = `${dir}/reports/${m}.txt`;
        save(file, mergeLines(existsSync(file) ? readFileSync(file, 'utf8') : '', list.filter(r => day(r.t).startsWith(m))));
      }
      return `${list.length} reports`;
    },
  };
  for (const k in parts) {
    try { console.log(`${k}: ${await parts[k]()}`); } catch (e) { console.error(`${k} failed: ${e.message}`); process.exitCode = 1; }
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv[2] || 'history');
