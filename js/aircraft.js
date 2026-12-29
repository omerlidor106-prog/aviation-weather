// Following one aircraft: reads a record of the tracking networks, tells how old a position is, spots
// jumps no aircraft can make, estimates a position between reports, and finds the forecast around it.
// Pure, no DOM. A fix: { lat, lon, t (unix s), alt (ft or null), ground, gs (kt), trk (deg), vs, src, poor }.
import { TRACK, THRESH, FT } from './config.js';
import { distNm, course, stormNear } from './routecalc.js';
import { column, gridPoints, sample } from './grid.js';
import { layersMsl } from './cloudareas.js';

const num = x => typeof x === 'number' && Number.isFinite(x) ? x : null;
const rad = d => d * Math.PI / 180;

// "4xabc" -> "4X-ABC"; a six-digit transponder address stays as it is. null when it is neither.
export function cleanId(text) {
  const s = String(text || '').toUpperCase().replace(/[\s_]/g, '');
  if (/^[0-9A-F]{6}$/.test(s)) return { hex: s.toLowerCase(), name: s };
  const reg = s.replace(/^4X-?(?=[A-Z0-9])/, '4X-');
  return /^[A-Z0-9][A-Z0-9-]{2,9}$/.test(reg) ? { reg, name: reg } : null;
}

// Answer of the relay ({ now, ac: [...] }, the format shared by the open networks) ->
// { state: 'ok' | 'nopos' | 'none', fix, seen }. nopos: heard, but no position in what it sends.
export function readReply(j, now) {
  const list = (j?.ac || j?.aircraft || []).filter(Boolean);
  if (!list.length) return { state: 'none', fix: null, seen: null };
  const t0 = num(j.now) == null ? now : j.now > 1e11 ? j.now / 1000 : j.now;
  const age = a => num(a.lat) != null ? num(a.seen_pos) ?? num(a.seen) ?? 0 : Infinity;
  const a = list.reduce((x, y) => age(y) < age(x) ? y : x), seen = num(a.seen) == null ? null : t0 - a.seen;
  const p = num(a.lat) != null && num(a.lon) != null ? a : a.lastPosition;
  if (num(p?.lat) == null || num(p?.lon) == null || Math.abs(p.lat) > 90 || Math.abs(p.lon) > 180) return { state: 'nopos', fix: null, seen };
  const ground = a.alt_baro === 'ground', type = String(a.type || '');
  const fix = { lat: p.lat, lon: p.lon, t: t0 - (num(p.seen_pos) ?? num(a.seen) ?? 0), alt: ground ? null : num(a.alt_baro) ?? num(a.alt_geom), ground, gs: num(a.gs), trk: num(a.track), vs: num(a.baro_rate),
    // mlat: worked out by the receivers from timing, so GPS trouble in the aircraft does not move it.
    src: type.includes('mlat') ? 'mlat' : 'adsb', poor: type.startsWith('adsb') && (a.nic === 0 || a.gpsOkBefore != null) };
  return { state: p === a ? 'ok' : 'nopos', fix, seen, name: a.r || (a.flight || '').trim() || '' };
}

export const freshness = (t, now) => now - t <= TRACK.lateS ? 'live' : now - t <= TRACK.staleS ? 'late' : 'stale';

// Speed needed to get from one fix to the next, kt.
export const neededKt = (a, b) => distNm([a.lat, a.lon], [b.lat, b.lon]) / Math.max(1, Math.abs(b.t - a.t)) * 3600;
const possible = (a, b, maxKt) => distNm([a.lat, a.lon], [b.lat, b.lon]) < TRACK.jumpNm || neededKt(a, b) <= maxKt * TRACK.jumpFactor;

// Adds a fix to the track { good, suspect, trail }. A jump becomes the suspect position and the last
// trusted one stays. It clears only when the position comes back, or by accept(): time alone never
// makes a jump trusted.
export function addFix(T, fix, maxKt = TRACK.maxKt) {
  const { good, suspect, trail = [] } = T;
  if (good && fix.t <= good.t || suspect && fix.t <= suspect.t) return T;
  const trust = () => ({ good: fix, suspect: null, trail: [...trail, [fix.lat, fix.lon, fix.t]].slice(-TRACK.trail) });
  if (!good) return trust();
  if (!possible(good, fix, maxKt)) return { good, suspect: fix, trail };
  if (suspect) {
    const e = estimate(good, fix.t) || good, back = distNm([e.lat, e.lon], [fix.lat, fix.lon]) < distNm([suspect.lat, suspect.lon], [fix.lat, fix.lon]);
    if (!back) return { good, suspect: fix, trail };
  }
  return trust();
}
// The person checked and says the new position is right: the trail starts again from there.
export const accept = T => T.suspect ? { good: T.suspect, suspect: null, trail: [[T.suspect.lat, T.suspect.lon, T.suspect.t]] } : T;

// Point nm away on a course.
export function ahead(lat, lon, trk, nm) {
  const d = nm / 3440.065, a = rad(lat), b = rad(trk);
  const y = Math.asin(Math.sin(a) * Math.cos(d) + Math.cos(a) * Math.sin(d) * Math.cos(b));
  return [y / Math.PI * 180, lon + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(a), Math.cos(d) - Math.sin(a) * Math.sin(y)) / Math.PI * 180];
}

// The way on from a position: along the route when the aircraft is near it (6 nm) and pts are given,
// otherwise straight on its course. Returns nm -> { p: [lat, lon], trk, end } or null without a course.
export function wayOn(fix, pts = null) {
  if (pts?.length > 1) {
    let best = null;
    for (let k = 1; k < pts.length; k++) for (let q = 0; q <= 50; q++) {
      const p = [0, 1].map(c => pts[k - 1][c] + (pts[k][c] - pts[k - 1][c]) * q / 50), d = distNm(p, [fix.lat, fix.lon]);
      // On the return leg of a route the two directions share the same points: the course decides.
      const off = fix.trk == null ? 0 : Math.abs((course(pts[k - 1], pts[k]) - fix.trk + 540) % 360 - 180) / 60;
      if (d <= 6 && off < 1.6 && (!best || d + off < best.s)) best = { s: d + off, k, p };
    }
    if (best) return nm => {
      let from = best.p, left = nm;
      for (let k = best.k; k < pts.length; k++) {
        const d = distNm(from, pts[k]);
        if (left <= d) return { p: d ? [0, 1].map(c => from[c] + (pts[k][c] - from[c]) * left / d) : from, trk: d ? course(from, pts[k]) : fix.trk ?? 0, end: false };
        left -= d; from = pts[k];
      }
      return { p: from.slice(0, 2), trk: fix.trk ?? 0, end: true };
    };
  }
  return fix.trk == null ? null : nm => ({ p: ahead(fix.lat, fix.lon, fix.trk, nm), trk: fix.trk, end: false });
}

// Where the aircraft should be at `now` if it kept going. null when that can not be told.
export function estimate(fix, now, pts = null) {
  const s = now - fix.t;
  if (s < 0 || s > TRACK.estimateMaxS || !(fix.gs > 0)) return null;
  const at = wayOn(fix, pts)?.(fix.gs * s / 3600);
  return at && { ...fix, lat: at.p[0], lon: at.p[1], trk: at.trk, t: now, end: at.end };
}

// The forecast at the aircraft: cloud, wind and temperature at its height, the cloud below and above,
// and the first storm area ahead. null outside the grid. ground: the surface there, feet.
export function around(g, i, fix, pts = null) {
  const ws0 = sample(g, 'wind_speed_10m', i, fix.lat, fix.lon);
  if (Number.isNaN(ws0)) return null;
  const c = column(g, i, fix.lat, fix.lon), alt = fix.alt, out = { cc: null, wind: null, t: null, ice: false, below: null, above: null, vis: sample(g, 'visibility', i, fix.lat, fix.lon), storm: null };
  if (alt != null) {
    const at = key => {
      const L = c.levels.filter(l => !Number.isNaN(l[key])), k = L.findIndex(l => l.ft >= alt);
      if (!L.length) return null;
      if (k === 0) return key === 't' && !Number.isNaN(c.t2) ? L[0].t + (L[0].ft - alt) * 0.00198 : L[0][key];
      if (k < 0) return L[L.length - 1][key];
      const f = (alt - L[k - 1].ft) / (L[k].ft - L[k - 1].ft);
      if (key !== 'wd') return L[k - 1][key] + (L[k][key] - L[k - 1][key]) * f;
      return (L[k - 1].wd + ((L[k].wd - L[k - 1].wd + 540) % 360 - 180) * f + 360) % 360;
    };
    out.t = at('t');
    if (at('ws') != null) out.wind = { dir: at('wd'), kt: at('ws') };
    const P = gridPoints(g), q = P.reduce((a, b) => Math.hypot(b.lat - fix.lat, b.lon - fix.lon) < Math.hypot(a.lat - fix.lat, a.lon - fix.lon) ? b : a);
    const L = layersMsl(q, i), inside = L.find(l => alt >= l.b && alt <= l.t);
    out.cc = inside ? inside.ok : 0; out.layer = inside || null;
    out.below = L.filter(l => l.t < alt).sort((a, b) => b.t - a.t)[0] || null;
    out.above = L.filter(l => l.b > alt).sort((a, b) => a.b - b.b)[0] || null;
    out.ice = !!inside && inside.ok >= THRESH.ceilingOktas && out.t != null && out.t <= THRESH.icing.tMax && out.t >= THRESH.icing.tMin;
    out.groundFt = q.elev * FT;
  }
  const way = wayOn(fix, pts);
  if (stormNear(g, i, fix.lat, fix.lon)) out.storm = { nm: 0, min: 0 };
  else if (way) for (let nm = 4; nm <= TRACK.aheadNm; nm += 4) {
    const a = way(nm), min = fix.gs > 30 ? nm / fix.gs * 60 : null, h = Math.min(g.n - 1, i + Math.floor((min || 0) / 60));
    if (a.end) break;
    if (stormNear(g, h, a.p[0], a.p[1])) { out.storm = { nm, min }; break; }
  }
  return out;
}

// "HH:MM" on the clock -> the last time it showed that. clock: unix -> "HH:MM" (Israel time).
export function lastTime(text, now, clock) {
  const m = s => { const [h, x] = String(s).split(':').map(Number); return h * 60 + x; }, a = m(text);
  if (!Number.isFinite(a)) return null;
  const back = (m(clock(now)) - a + 1440) % 1440;
  return back > 1435 ? now : Math.min(now, Math.floor(now / 60) * 60 - back * 60);
}

// The one thing to say about the tracking now: { k, lv (0 fine, 1 notice, 2 warning), text }.
// S: { mode, T, reply ('ok' | 'nopos' | 'none' | null), err }.
export function status(S, now) {
  const { good, suspect } = S.T, ago = t => { const x = Math.max(0, now - t); return x < 90 ? `${Math.round(x)} שניות` : x < 5400 ? `${Math.round(x / 60)} דקות` : `${Math.floor(x / 3600)}:${String(Math.floor(x / 60) % 60).padStart(2, '0')} שעות`; };
  if (suspect) return { k: 'jump', lv: 2, text: `המיקום קפץ ${Math.round(distNm([good.lat, good.lon], [suspect.lat, suspect.lon]))} מייל ימי, מהר יותר ממה שהמטוס יכול לטוס. ייתכן שזה שיבוש GPS. כדאי לבדוק מול הטייס או הפיקוח.` };
  const nopos = 'המשיב נקלט, אבל לא מתקבל ממנו מיקום.';
  if (!good) {
    if (S.err) return { k: 'err', lv: 2, text: S.err };
    if (S.reply === 'nopos') return { k: 'nopos', lv: 2, text: `${nopos} אפשר להזין מיקום ידני.` };
    if (S.reply === 'none') return { k: 'none', lv: 1, text: 'המטוס לא נקלט כרגע. ייתכן שהוא על הקרקע, נמוך מדי לקליטה, או שהמשיב שלו לא משדר מיקום. אפשר להזין מיקום ידני.' };
    return { k: 'wait', lv: 0, text: S.mode === 'manual' ? 'צריך לבחור מיקום ולעדכן.' : 'מחכה למיקום הראשון…' };
  }
  const why = S.err ? ` ${S.err}` : S.reply === 'nopos' ? ` ${nopos}` : '';
  if (S.mode === 'manual') return now - good.t > TRACK.manualS ? { k: 'stale', lv: 2, text: `המיקום הידני הוא מלפני ${ago(good.t)}. כדאי לעדכן אותו.` } : { k: 'manual', lv: 0, text: `מיקום ידני מלפני ${ago(good.t)}.` };
  const f = freshness(good.t, now);
  if (f === 'stale') return { k: 'stale', lv: 2, text: `אין עדכון כבר ${ago(good.t)}. הנתונים כבר לא רלוונטיים, ועל המפה נשאר המיקום האחרון.${why}` };
  if (f === 'late') return { k: 'late', lv: 1, text: `אין קליטה. המיקום האחרון הוא מלפני ${ago(good.t)}.${why}` };
  if (good.poor) return { k: 'poor', lv: 1, text: `עודכן לפני ${ago(good.t)}. המטוס מדווח שה-GPS שלו לא אמין.` };
  return { k: 'live', lv: 0, text: now - good.t < 5 ? 'מתעדכן עכשיו.' : `עודכן לפני ${ago(good.t)}.` };
}

// ---------- a made-up flight, to see how the screen behaves before a real source is connected
// kind: live | late | stale | jump | nopos. Returns the same { T, reply } a real flight would give.
export const DEMO = [['live', 'טיסה רגילה'], ['late', 'אין קליטה'], ['stale', 'נתונים ישנים'], ['jump', 'קפיצת מיקום'], ['nopos', 'משיב בלי מיקום']];
export function demoTrack(kind, now, start) {
  if (kind === 'nopos') return { T: {}, reply: 'nopos' };
  const A = [32.809, 35.043], B = [31.287, 34.723], kt = 115, trk = course(A, B), end = now - ({ late: 120, stale: 420 }[kind] || 3);
  let T = {};
  for (let t = start - 1200; t <= end; t = t < end ? Math.min(end, t + 20) : end + 1) {
    const s = t - start + 1200, p = ahead(A[0], A[1], trk, Math.min(distNm(A, B), kt * s / 3600));
    T = addFix(T, { lat: p[0], lon: p[1], t, alt: Math.round(Math.min(6500, 500 + s * 10) / 25) * 25, ground: false, gs: kt, trk, vs: null, src: 'adsb', poor: false });
  }
  if (kind === 'jump') T = addFix(T, { ...T.good, lat: 33.821, lon: 35.488, t: T.good.t + 10 });
  return { T, reply: 'ok' };
}
