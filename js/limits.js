// Aircraft and pilot limits for a route: compares a computed route (js/routecalc.js) with every
// limit that is switched on. Pure. The limits are the pilot's own; this only compares.
import { CRAFT, EDGE, FT, THRESH } from './config.js';
import { snap, isConvective } from './analysis.js';

export const defaultLimits = () => Object.fromEntries(CRAFT.map(([k, , , , , , v, on]) => [k, { on, v }]));
// Stored limits over the defaults; anything unknown or broken is ignored.
export function readLimits(saved) {
  const L = defaultLimits();
  CRAFT.forEach(([k, , , lo, hi]) => { const s = saved?.[k]; if (!s) return; L[k].on = !!s.on; if (L[k].v != null && Number.isFinite(+s.v)) L[k].v = Math.max(lo, Math.min(hi, +s.v)); });
  return L;
}

// Forecast at the airfields at the two ends (only real airfields, not free points).
export function endsAt(S, R, i0, minutes) {
  const n = R.pts.length, H = i => i0 + Math.floor(((R.min || 0) + i) / 60);
  return [[R.pts[0], H(0), 'ביציאה'], [R.pts[n - 1], H(minutes), 'בנחיתה']].map(([p, i, at]) => {
    const s = p[2] && S.find(x => x.id === p[2]);
    if (!s || i >= s._times.length) return null;
    const x = snap(s, i);
    return { at, ceil: x.ceil, vis: x.vis, wind: Math.max(x.sp ?? 0, x.g ?? 0), cross: x.rwy && !x.rwy.calm ? Math.max(x.rwy.cross, x.rwy.gustCross ?? 0) : 0, known: x.sp != null, ts: isConvective(x.wc, x.cape, x.pr) };
  }).filter(Boolean);
}

const num = x => Math.round(x).toLocaleString('en'), km = v => v >= 10000 ? '10+ ק"מ' : `${(v / 1000).toFixed(1)} ק"מ`;

// One row per limit: { k, lv: 0 within, 1 close, 2 outside, 3 not known, txt }.
// P: routeProfile(); extra: { ends, night, sigmet: 0 none | 1 crossed at another height | 2 crossed }.
export function check(P, L = defaultLimits(), { ends = [], night = false, sigmet = 0 } = {}) {
  const rows = [], add = (k, lv, txt) => { if (L[k].on) rows.push({ k, lv, txt }); };
  const least = (v, lim) => v < lim ? 2 : v < lim * EDGE.low ? 1 : 0, most = (v, lim) => v > lim ? 2 : v > lim * EDGE.high ? 1 : 0;
  const worst = (key, pick) => ends.filter(e => e[key] != null).reduce((a, b) => !a || pick(b[key], a[key]) ? b : a, null);
  const share = P.minutes ? P.cloudMin / P.minutes : 0, cm = Math.max(1, Math.round(P.cloudMin));
  add('vfr', share > 0.25 ? 2 : P.cloudMin >= 1 ? 1 : 0, P.cloudMin >= 1 ? `${cm} דק' בענן` : 'הדרך מחוץ לעננים');
  add('ice', P.iceAt ? 2 : 0, P.iceAt ? `קרח אפשרי ${P.iceAt}` : 'לא צפוי קרח בגובה הטיסה');
  const storm = P.cb || ends.some(e => e.ts);
  add('ts', storm || sigmet === 2 ? 2 : sigmet ? 1 : 0, storm ? 'סופות רעמים בדרך' : sigmet ? 'הנתיב חוצה אזור SIGMET' : 'לא צפויות בדרך');
  const T = THRESH.turb;
  add('turb', P.vws >= T.modKtPer1000 ? 2 : P.vws >= T.modKtPer1000 * EDGE.high ? 1 : 0, P.vws >= T.modKtPer1000 ? 'מערבולות אפשריות בגובה הטיסה' : P.vws >= T.modKtPer1000 * EDGE.high ? 'גזירת רוח קרובה לסף המערבולות' : 'לא צפויות לפי גזירת הרוח');
  add('night', night ? 2 : 0, night ? 'חלק מהטיסה בלילה' : 'כל הטיסה באור יום');
  const v0 = Math.min(P.visMin, ...ends.map(e => e.vis ?? Infinity));
  add('vis', v0 === Infinity ? 3 : v0 >= 10000 ? 0 : least(v0, L.vis.v), v0 === Infinity ? 'אין נתון ראות' : `ראות ${km(v0)}`);
  if (ends.length) {
    const c = worst('ceil', (a, b) => a < b), w = worst('wind', (a, b) => a > b), x = worst('cross', (a, b) => a > b);
    add('ceil', c ? least(c.ceil, L.ceil.v) : 0, c ? `תקרה ${num(c.ceil)} רגל ${c.at}` : 'אין תקרה ביציאה ובנחיתה');
    add('wind', !w.known ? 3 : most(w.wind, L.wind.v), w.known ? `רוח ${num(w.wind)} קשר ${w.at}` : 'אין נתון רוח');
    add('xw', !x.known ? 3 : most(x.cross, L.xw.v), x.known ? `רוח צד ${num(x.cross)} קשר ${x.at}` : 'אין נתון רוח');
  } else ['ceil', 'wind', 'xw'].forEach(k => add(k, 3, 'נבדק רק בשדה תעופה, ואין כזה בקצות הנתיב'));
  const low = least(P.clear, L.clear.v);
  add('clear', Math.max(low, P.climbHit ? 1 : 0), P.climbHit && low < 2 ? 'קרקע גבוהה בזמן הטיפוס או ההנמכה, צריך לעקוף' : P.clear === Infinity ? 'אין קטע שיוט' : P.clear < 0 ? 'הנתיב פוגע בקרקע' : `מרווח ${num(P.clear)} רגל`);
  add('top', P.maxAlt > L.top.v ? 2 : 0, `גובה מתוכנן ${num(P.maxAlt)} רגל`);
  add('oxy', P.maxAlt > L.oxy.v ? 2 : 0, `גובה מתוכנן ${num(P.maxAlt)} רגל`);
  add('fuel', most(P.minutes / 60, L.fuel.v), `זמן טיסה ${Math.floor(P.minutes / 60)}:${String(Math.floor(P.minutes % 60)).padStart(2, '0')}`);
  // Never a clean "go" into the ground, whatever is switched off.
  if (P.clear < 0 && !L.clear.on) rows.push({ k: 'clear', lv: 2, txt: 'הנתיב פוגע בקרקע' });
  return rows;
}

// The verdict: 0 good, 1 marginal, 2 bad, 3 no data; with the reasons.
export function judge(P, L, extra) {
  if (P.missing > 0.3) return { lv: 3, why: ['אין תחזית לרוב הנתיב'], rows: [] };
  const rows = check(P, L, extra), bad = rows.filter(r => r.lv === 1 || r.lv === 2).sort((a, b) => b.lv - a.lv);
  const why = bad.map(r => r.txt);
  let lv = bad[0]?.lv ?? 0;
  if (P.beyond) { lv = Math.max(lv, 1); why.push('סוף הטיסה אחרי סוף התחזית'); }
  // Part of the route without a forecast, or no visibility at all, can not count as good.
  if (!lv && (P.missing > 0.02 || rows.some(r => r.k === 'vis' && r.lv === 3))) { lv = 1; why.push('חסרים נתונים בחלק מהנתיב'); }
  return { lv, why, rows };
}
