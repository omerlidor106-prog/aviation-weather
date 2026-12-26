// Personal minimums ("when to fly"): rates every hour at an airfield against the pilot's own
// limits and finds the flyable windows. Pure. The limits are the pilot's; this only compares.
import { EDGE } from './config.js';
import { snap, isConvective } from './analysis.js';

export const LEVEL = { ok: 0, edge: 1, no: 2, night: 3 };

// Rates hour i at airfield s. o: decoded real report for this hour, used instead of the model.
// Returns { lv, why: [text] }; why explains anything above "ok".
export function rate(s, i, m, o = null) {
  const x = snap(s, i), why = [];
  if (x.vis == null && x.sp == null && !x.lv.length) return { lv: LEVEL.no, why: ['אין נתונים'] };
  let lv = LEVEL.ok;
  const hit = (l, t) => { lv = Math.max(lv, l); why.push(t); };
  const ceil = o ? o.ceilFt : x.ceil, vis = o && o.visM != null ? o.visM : x.vis;
  const sp = o?.wind ? o.wind.spd : x.sp, g = o?.wind ? o.wind.gust ?? null : x.g;
  const low = (v, lim, t) => { if (v == null) return; if (v < lim) hit(LEVEL.no, t); else if (v < lim * EDGE.low) hit(LEVEL.edge, t); };
  const high = (v, lim, t) => { if (v == null) return; if (v > lim) hit(LEVEL.no, t); else if (v > lim * EDGE.high) hit(LEVEL.edge, t); };
  if (isConvective(x.wc, x.cape, x.pr) || o?.wx.some(w => w.includes('TS')) || o?.clouds.some(c => c.type === 'CB')) hit(LEVEL.no, 'סופות רעמים');
  low(ceil, m.ceil, ceil != null ? `תקרה ${ceil.toLocaleString('en')} רגל` : '');
  if (vis != null && vis < 10000) low(vis, m.vis, `ראות ${(vis / 1000).toFixed(1)} ק"מ`);
  high(sp, m.wind, `רוח ${Math.round(sp)} קשר`);
  high(g, m.gust, `משבים ${Math.round(g)} קשר`);
  if (!o && x.rwy && !x.rwy.calm) high(x.rwy.cross, m.xw, `רוח צד ${x.rwy.cross} קשר במסלול ${x.rwy.end}`);
  if (!o && x.fog && lv < LEVEL.edge) hit(LEVEL.edge, 'סיכון ערפל');
  if (x.night && !m.night) return { lv: LEVEL.night, why: ['לילה'] };
  return { lv, why };
}

// Runs of hours that meet the limits: [{ start, end }] (inclusive), at least minLen hours.
export function windows(row, minLen = 2) {
  const out = [];
  let a = null;
  row.forEach((r, i) => {
    if (r.lv === LEVEL.ok) { if (a == null) a = i; }
    else if (a != null) { if (i - a >= minLen) out.push({ start: a, end: i - 1 }); a = null; }
  });
  if (a != null && row.length - a >= minLen) out.push({ start: a, end: row.length - 1 });
  return out;
}
