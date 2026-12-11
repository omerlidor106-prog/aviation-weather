// Fetches real METAR, TAF and international SIGMET for Israel from aviationweather.gov
// and writes obs.json. Run by .github/workflows/obs.yml every 15 minutes; the site reads
// the file from the obs-data branch (browsers cannot read aviationweather.gov directly).
import { writeFileSync } from 'node:fs';

const IDS = ['LLBG', 'LLER', 'LLHA', 'LLIB', 'LLKS', 'LLHS', 'LLBS', 'LLNV', 'LLMZ', 'LLRM', 'LLOV'];
const BASE = 'https://aviationweather.gov/api/data';
const HEAD = { 'User-Agent': 'aviation-weather-israel (static site data job)' };

async function get(path) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(`${BASE}/${path}`, { headers: HEAD });
      if (r.status === 204) return [];
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) {
      if (i === 2) throw e;
      await new Promise(res => setTimeout(res, 3000 * (i + 1)));
    }
  }
}

// Times may come as unix seconds or ISO strings.
const sec = v => (v == null ? null : typeof v === 'number' ? v : Math.floor(Date.parse(v) / 1000) || null);

const out = { fetched: Math.floor(Date.now() / 1000), stations: {}, sigmets: [], sigmetOK: false };
const at = id => (out.stations[id] = out.stations[id] || { metars: [] });

const ids = IDS.join(',');
const [metars, tafs, sigs] = await Promise.allSettled([
  get(`metar?ids=${ids}&format=json&hours=3`),
  get(`taf?ids=${ids}&format=json`),
  get('isigmet?format=json'),
]);

if (metars.status === 'fulfilled') {
  for (const o of metars.value || []) if (o?.icaoId && o.rawOb) at(o.icaoId).metars.push({ raw: o.rawOb, t: sec(o.obsTime) });
} else console.error('METAR failed:', metars.reason?.message);

if (tafs.status === 'fulfilled') {
  for (const o of tafs.value || []) if (o?.icaoId && o.rawTAF) at(o.icaoId).taf = o.rawTAF;
} else console.error('TAF failed:', tafs.reason?.message);

if (sigs.status === 'fulfilled') {
  out.sigmetOK = true;
  for (const s of sigs.value || []) {
    if (!s || (s.firId !== 'LLLL' && !/\bLLLL\b/.test(s.rawSigmet || ''))) continue;
    const coords = Array.isArray(s.coords) ? s.coords.map(c => [+c.lat, +c.lon]).filter(c => c.every(Number.isFinite)) : [];
    out.sigmets.push({
      raw: s.rawSigmet || '', hazard: s.hazard || '', qualifier: s.qualifier || '',
      from: sec(s.validTimeFrom), to: sec(s.validTimeTo),
      base: s.base ?? null, top: s.top ?? null, coords,
    });
  }
} else console.error('SIGMET failed:', sigs.reason?.message);

if (metars.status !== 'fulfilled' && tafs.status !== 'fulfilled') { console.error('No data, keeping the previous file.'); process.exit(1); }
writeFileSync('obs.json', JSON.stringify(out));
console.log(`stations ${Object.keys(out.stations).length}, sigmets ${out.sigmets.length}`);
