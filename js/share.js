// The view in the address bar: hour, altitude, layers, open point or airfield, route. Copying the
// address (or the share button) opens the site for someone else exactly as it is here. The text
// format is pure and tested; reading and writing the address is at the bottom.
import { STATIONS, ALTS } from './config.js';
import { st } from './state.js';

export function encodeView(s) {
  const p = new URLSearchParams();
  if (s.idx > 0 && s.times?.[s.idx]) p.set('t', s.times[s.idx]);
  p.set('a', s.alt);
  p.set('l', [...s.on].map(id => s.opt?.[id] ? `${id}.${s.opt[id]}` : id).join('_'));
  if (s.point) p.set('p', s.point.k != null ? STATIONS[s.point.k].id : `${s.point.lat.toFixed(3)}_${s.point.lon.toFixed(3)}`);
  if (s.route?.pts.length) p.set('r', [s.route.alt, s.route.tas, ...s.route.pts.map(q => q[2] || `${q[0].toFixed(3)}~${q[1].toFixed(3)}`)].join('_'));
  if (s.route?.pts.length > 1 && s.route.alts) p.set('ra', s.route.pts.slice(1).map((_, k) => s.route.alts[k] ?? s.route.alt).join('_'));
  if (s.route?.pts.length && s.route.min) p.set('rm', s.route.min);
  return p.toString();
}

// Text -> { t, alt, layers, opt, point, route }; anything missing or wrong is left out.
export function decodeView(text, known) {
  const p = new URLSearchParams(String(text).replace(/^#/, '')), o = {};
  const inIsrael = (la, lo) => Number.isFinite(la) && Number.isFinite(lo) && la > 28 && la < 35 && lo > 31 && lo < 38;
  const place = q => {
    const k = STATIONS.findIndex(s => s.id === q);
    if (k >= 0) return { lat: STATIONS[k].lat, lon: STATIONS[k].lon, k };
    const [la, lo] = q.split(/[~_]/).map(Number);
    return inIsrael(la, lo) ? { lat: la, lon: lo, k: null } : null;
  };
  if (/^\d{9,11}$/.test(p.get('t') || '')) o.t = +p.get('t');
  if (/^\d$/.test(p.get('a') || '') && +p.get('a') < ALTS.length) o.alt = +p.get('a');
  if (p.has('l')) {
    o.layers = []; o.opt = {};
    p.get('l').split('_').forEach(x => { const [id, v] = x.split('.'); if (known.includes(id)) { o.layers.push(id); if (/^[a-z]+$/.test(v || '')) o.opt[id] = v; } });
  }
  if (p.get('p')) { const q = place(p.get('p')); if (q) o.point = q; }
  if (p.get('r')) {
    const [alt, tas, ...pts] = p.get('r').split('_'), P = pts.slice(0, 20).map(place).filter(Boolean);
    if (P.length && +alt >= 500 && +alt <= 40000 && +tas >= 50 && +tas <= 300) o.route = { alt: +alt, tas: +tas, pts: P.map(q => [q.lat, q.lon, q.k != null ? STATIONS[q.k].id : '']) };
    const ra = (p.get('ra') || '').split('_').map(Number);
    if (o.route && ra.length === P.length - 1 && ra.every(x => x >= 500 && x <= 40000)) o.route.alts = ra;
    if (o.route && /^[1-5]?\d$/.test(p.get('rm') || '')) o.route.min = +p.get('rm');
  }
  return o;
}

let timer = 0, ready = false;
export const linkNow = () => `${location.origin}${location.pathname}#${encodeView(st)}`;
export const startSync = () => { ready = true; };
// Keeps the address in step with the screen (without adding to the browser history).
export function syncAddress() {
  if (!ready) return;
  clearTimeout(timer);
  timer = setTimeout(() => { try { history.replaceState(null, '', `${location.pathname}${location.search}#${encodeView(st)}`); } catch (e) { /* not allowed here */ } }, 400);
}

// Phone share sheet when there is one, otherwise the clipboard. Returns 'shared' | 'copied' | 'failed'.
export async function send(data) {
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share(data); return 'shared'; } catch (e) { if (e.name === 'AbortError') return 'shared'; }
  }
  try { await navigator.clipboard.writeText([data.text, data.url].filter(Boolean).join('\n')); return 'copied'; } catch (e) { return 'failed'; }
}
