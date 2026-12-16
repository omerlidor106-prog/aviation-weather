// Real reports: fetching (from the obs-data branch, or aviationweather.gov directly)
// and a METAR decoder that gives the same fields as the model analysis.
import { API, STATIONS } from './config.js';
import { getJSON } from './data.js';
import { flightCat } from './analysis.js';

const SM = 1609.34; // metres per statute mile

// Day/hour/minute "DDHHMMZ" -> unix seconds, choosing the month that puts it closest to now.
function obsTime(dd, hh, mm) {
  const now = new Date();
  let best = null;
  for (const dm of [-1, 0, 1]) {
    const t = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + dm, +dd, +hh, +mm) / 1000;
    if (best == null || Math.abs(t - now / 1000) < Math.abs(best - now / 1000)) best = t;
  }
  return best;
}

// Decodes the main groups of a METAR. Unknown groups are skipped.
export function parseMetar(raw) {
  const o = { raw, wind: null, visM: null, wx: [], clouds: [], vvFt: null, ceilFt: null, t: null, td: null, qnh: null, time: null, cavok: false };
  const body = raw.split(/\s(?:RMK|TEMPO|BECMG|NOSIG)\b/)[0];
  for (const g of body.trim().split(/\s+/)) {
    let m;
    if ((m = g.match(/^(\d{2})(\d{2})(\d{2})Z$/))) o.time = obsTime(m[1], m[2], m[3]);
    else if ((m = g.match(/^(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?(KT|MPS)$/))) {
      const f = m[4] === 'MPS' ? 1.944 : 1;
      o.wind = { dir: m[1] === 'VRB' ? null : +m[1], spd: Math.round(+m[2] * f), gust: m[3] ? Math.round(+m[3] * f) : null };
    }
    else if (g === 'CAVOK') { o.cavok = true; o.visM = 10000; }
    else if ((m = g.match(/^(\d{4})(?:NDV)?$/)) && o.visM == null) o.visM = +m[1] === 9999 ? 10000 : +m[1];
    else if ((m = g.match(/^(?:(\d+) )?(\d+)?(?:\/(\d+))?SM$/))) o.visM = Math.round(((+m[2] || 0) / (m[3] ? +m[3] : 1)) * SM);
    else if ((m = g.match(/^(FEW|SCT|BKN|OVC)(\d{3})(CB|TCU)?$/))) o.clouds.push({ cov: m[1], baseFt: +m[2] * 100, type: m[3] || '' });
    else if ((m = g.match(/^VV(\d{3})$/))) o.vvFt = +m[1] * 100;
    else if ((m = g.match(/^(M?\d{2})\/(M?\d{2})?$/))) { o.t = +m[1].replace('M', '-'); o.td = m[2] ? +m[2].replace('M', '-') : null; }
    else if ((m = g.match(/^Q(\d{4})$/))) o.qnh = +m[1];
    else if ((m = g.match(/^A(\d{4})$/))) o.qnh = Math.round(+m[1] / 100 * 33.8639);
    else if (/^(\+|-|VC)?(MI|BC|PR|DR|BL|SH|TS|FZ)?(DZ|RA|SN|SG|PL|GR|GS|UP|BR|FG|FU|VA|DU|SA|HZ|PO|SQ|FC|SS|DS)+$/.test(g) || /^(\+|-)?TS$/.test(g)) o.wx.push(g);
  }
  const c = o.clouds.find(l => l.cov === 'BKN' || l.cov === 'OVC');
  o.ceilFt = o.vvFt != null ? o.vvFt : c ? c.baseFt : null;
  o.cat = flightCat(o.ceilFt, o.visM);
  return o;
}

// TAF decoded only enough to show it with one line per change group.
export const tafLines = raw => raw.replace(/\s+(?=(?:TEMPO|BECMG|PROB\d{2}|FM\d{6})\b)/g, '\n').split('\n');

const decorate = (stations) => {
  for (const id in stations) {
    const s = stations[id];
    s.metars = (s.metars || []).map(m => ({ ...parseMetar(m.raw), obsT: m.t ?? null }))
      .sort((a, b) => (b.time || b.obsT || 0) - (a.time || a.obsT || 0));
    s.latest = s.metars[0] || null;
  }
  return stations;
};

// Returns { source, fetched, stations: { ICAO: { metars, latest, taf } }, sigmets } or throws.
export async function fetchObs() {
  // 1. The copy published by the scheduled GitHub job (readable by browsers).
  try {
    const bust = Math.floor(Date.now() / 300000);
    const j = await getJSON(`${API.obs}?v=${bust}`, { cache: 'no-store' });
    if (j && j.stations) return { source: 'github', fetched: j.fetched, stations: decorate(j.stations), sigmets: j.sigmets || [], sigmetOK: !!j.sigmetOK };
  } catch (e) { /* not published yet, or offline */ }
  // 2. aviationweather.gov directly (works only if the browser allows it).
  const ids = STATIONS.filter(s => s.id.startsWith('LL')).map(s => s.id).join(',');
  const [m, t] = await Promise.all([
    getJSON(`${API.metar}?ids=${ids}&format=json&hours=3`),
    getJSON(`${API.taf}?ids=${ids}&format=json`).catch(() => []),
  ]);
  const stations = {};
  const at = id => (stations[id] = stations[id] || { metars: [] });
  (Array.isArray(m) ? m : []).forEach(o => { if (o && o.icaoId && o.rawOb) at(o.icaoId).metars.push({ raw: o.rawOb, t: o.obsTime }); });
  (Array.isArray(t) ? t : []).forEach(o => { if (o && o.icaoId && o.rawTAF) at(o.icaoId).taf = o.rawTAF; });
  return { source: 'direct', fetched: Math.floor(Date.now() / 1000), stations: decorate(stations), sigmets: [], sigmetOK: false };
}

// Minutes since a report time.
export const ageMin = t => t ? Math.max(0, Math.round((Date.now() / 1000 - t) / 60)) : null;
export const ageTxt = t => {
  const a = ageMin(t);
  if (a == null) return '';
  return a < 60 ? `לפני ${a} דק'` : `לפני ${Math.floor(a / 60)} ש' ${a % 60 ? (a % 60) + " דק'" : ''}`.trim();
};
