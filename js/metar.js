// Real reports: fetching (the obs-data branch plus the newest METARs from an open service)
// and a METAR decoder that gives the same fields as the model analysis.
import { API, STATIONS } from './config.js';
import { getJSON } from './data.js';
import { flightCat } from './analysis.js';

const SM = 1609.34; // metres per statute mile

// Day/hour/minute "DDHHMMZ" -> unix seconds, choosing the month that puts it closest to now.
export function obsTime(dd, hh, mm) {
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
export const tafLines = raw => raw.replace(/\s+(?=(?:TEMPO|BECMG|PROB\d{2}|FM\d{6})\b)/g, '\n').replace(/(PROB\d{2})\n/g, '$1 ').split('\n');

const decorate = (stations) => {
  for (const id in stations) {
    const s = stations[id];
    s.metars = (s.metars || []).map(m => ({ ...parseMetar(m.raw), obsT: m.t ?? null }))
      .sort((a, b) => (b.time || b.obsT || 0) - (a.time || a.obsT || 0));
    s.latest = s.metars[0] || null;
  }
  return stations;
};

// Adds fresher raw reports ([{ id, raw, t }]) to the stations of the published file. Pure.
export function mergeReports(stations, fresh) {
  for (const { id, raw, t } of fresh) {
    if (!raw) continue;
    const s = stations[id] = stations[id] || { metars: [] };
    s.metars = s.metars || [];
    const tm = t ?? parseMetar(raw).time;
    if (!s.metars.some(m => (m.t ?? parseMetar(m.raw).time) === tm)) s.metars.push({ raw, t: tm });
  }
  return stations;
}

const known = new Set(STATIONS.map(s => s.id));
const fetchFresh = async () => {
  const j = await getJSON(API.iem, { cache: 'no-store', signal: AbortSignal.timeout?.(12000) });
  return (j.data || []).filter(d => d.raw && known.has(d.station)).map(d => ({ id: d.station, raw: d.raw, t: Math.floor(Date.parse(d.utc_valid) / 1000) || null }));
};

// Two sources together: the file published by the scheduled GitHub job (reports, TAF, SIGMET;
// it may be hours old) and the newest METARs read directly by the browser.
// Returns { fetched, newest, live, stations: { ICAO: { metars, latest, taf } }, sigmets, sigmetOK } or throws.
// fetched: when the TAF/SIGMET file was made. newest: time of the most recent METAR.
export async function fetchObs() {
  const bust = Math.floor(Date.now() / 300000);
  const [f, l] = await Promise.allSettled([getJSON(`${API.obs}?v=${bust}`, { cache: 'no-store' }), fetchFresh()]);
  const file = f.status === 'fulfilled' && f.value?.stations ? f.value : null, fresh = l.status === 'fulfilled' ? l.value : [];
  if (!file && !fresh.length) throw new Error('no reports');
  const stations = decorate(mergeReports(file ? file.stations : {}, fresh));
  const newest = Math.max(0, ...Object.values(stations).map(s => s.latest?.time || s.latest?.obsT || 0));
  // SIGMET corners come as [lat, lon] pairs.
  const sigmets = (file?.sigmets || []).map(s => ({ ...s, coords: (s.coords || []).map(c => Array.isArray(c) ? c : [c.lat, c.lon]) }));
  return { source: file ? 'github' : 'live', live: fresh.length > 0, fetched: file?.fetched ?? null, newest, stations, sigmets, sigmetOK: !!file?.sigmetOK };
}

// Minutes since a report time.
export const ageMin = t => t ? Math.max(0, Math.round((Date.now() / 1000 - t) / 60)) : null;
export const ageTxt = t => {
  const a = ageMin(t);
  if (a == null) return '';
  return a < 60 ? `לפני ${a} דק'` : `לפני ${Math.floor(a / 60)} ש' ${a % 60 ? (a % 60) + " דק'" : ''}`.trim();
};
