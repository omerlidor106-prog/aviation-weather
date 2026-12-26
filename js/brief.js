// The written briefing: turns the forecast, the real reports and the pilot's minimums into short
// Hebrew sentences, by region. Rules only (no AI service), so every sentence can be traced to a
// number on the site. Pure: returns { headline, tone, sections: [{ h, lines }] }.
import { REGIONS, EVT, FT } from './config.js';
import { snap, detectEvents, levelsAt } from './analysis.js';
import { rate, windows } from './minima.js';
import { reportHe } from './plain.js';
import { hm, dayWord, spanHe } from './util.js';

const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' ו' + a[a.length - 1];
// Most important first, for the headline.
const RANK = ['ts', 'vis', 'fog', 'ceil', 'dust', 'llws', 'wind', 'xwind', 'rain', 'turb', 'ice'];
const HEAD = { ts: 'סופות רעמים', vis: 'ראות נמוכה', fog: 'סיכון ערפל', ceil: 'תקרה נמוכה', dust: 'אבק', llws: 'גזירת רוח נמוכה', wind: 'רוח חזקה', xwind: 'רוח צד', rain: 'משקעים חזקים', turb: 'מערבולות', ice: 'התקרחות בענן' };

// Events of one region merged by type: overall window, worst text, fields touched.
export function regionEvents(events, S, ids) {
  const by = {};
  for (const e of events) {
    if (!ids.includes(S[e.k].id)) continue;
    const m = by[e.ty] || (by[e.ty] = { ty: e.ty, start: e.start, end: e.end, v: -Infinity, txt: '', fields: new Set() });
    m.start = Math.min(m.start, e.start); m.end = Math.max(m.end, e.end); m.fields.add(S[e.k].he);
    if (e.v > m.v) { m.v = e.v; m.txt = e.txt; }
  }
  return Object.values(by).sort((a, b) => RANK.indexOf(a.ty) - RANK.indexOf(b.ty));
}

// Cloud and wind over a region during hours [a, b).
function regionSky(S, ids, a, b) {
  const F = S.filter(s => ids.includes(s.id));
  let base = Infinity, ok = 0, g = 0, sp = 0, tMin = Infinity, tMax = -Infinity;
  for (const s of F) for (let i = a; i < b; i++) {
    const x = snap(s, i);
    x.L.forEach(l => { if (l.ok >= 3 && l.baseFt < 10000) base = Math.min(base, l.baseFt); });
    ok = Math.max(ok, ...x.L.filter(l => l.baseFt < 10000).map(l => l.ok), 0);
    g = Math.max(g, x.g ?? 0); sp = Math.max(sp, x.sp ?? 0);
    if (x.t != null) { tMin = Math.min(tMin, x.t); tMax = Math.max(tMax, x.t); }
  }
  const sky = ok >= 8 ? 'מעונן' : ok >= 5 ? 'עננות שבורה לפרקים' : ok >= 3 ? 'מעונן חלקית' : ok >= 1 ? 'מעט עננים' : 'בלי עננים נמוכים';
  return `${sky}${base < Infinity ? `, הבסיס הנמוך ביותר כ-${base.toLocaleString('en')} רגל מעל הקרקע` : ''}. רוח עד ${Math.round(sp)} קשר${g - sp >= 8 ? `, משבים עד ${Math.round(g)}` : ''}${tMax > -Infinity ? `. טמפרטורה ${Math.round(tMin)}° עד ${Math.round(tMax)}°` : ''}.`;
}

export function briefing({ S, times, obs, min, now = Date.now() / 1000, hours = 24 }) {
  const n = Math.min(hours, times.length), T = i => times[i] ?? times[times.length - 1] + 3600, sections = [];
  const events = detectEvents(S, times.length), end = e => T(e + 1);
  // Headline: the most important thing in the next 24 hours, and where.
  const all = REGIONS.map(r => ({ r, ev: regionEvents(events, S, r.ids) }));
  let headline = 'לא צפויות תופעות משמעותיות ביממה הקרובה', tone = 'ok';
  for (const ty of RANK) {
    const w = all.filter(a => a.ev.some(e => e.ty === ty));
    if (!w.length) continue;
    const st = Math.min(...w.map(a => a.ev.find(e => e.ty === ty).start));
    headline = `${HEAD[ty]} ב${list(w.map(a => a.r.he.replace(/^ה/, '')))}${st === 0 ? ', כבר עכשיו' : `, החל מ${dayWord(T(st), now)} ב-${hm(T(st))}`}`;
    tone = ['ts', 'vis', 'fog', 'ceil', 'llws'].includes(ty) ? 'bad' : 'warn';
    break;
  }
  // Now, from real reports.
  const rep = [];
  for (const s of S) {
    const o = obs?.stations?.[s.id]?.latest, t = o && (o.time || o.obsT);
    if (o && t && now - t < 5400) rep.push(`${s.he} (${hm(t)}): ${reportHe(o)}.`);
  }
  sections.push({ h: 'המצב עכשיו, לפי דיווחים', lines: rep.length ? rep : ['אין כרגע דיווחים טריים מהשדות.'] });
  // SIGMET.
  const age = obs?.fetched ? (now - obs.fetched) / 3600 : null, act = (obs?.sigmets || []).filter(s => !s.to || s.to > now);
  sections.push({ h: 'אזהרות SIGMET', lines: act.length ? act.map(s => `אזהרה בתוקף${s.to ? ` עד ${dayWord(s.to, now)} ${hm(s.to)}` : ''}: ${s.raw}`)
    : [obs?.sigmetOK ? `לא היו אזהרות פעילות בבדיקה האחרונה${age >= 1 ? `, לפני ${Math.round(age)} שעות. כדאי לבדוק שוב לפני טיסה` : ''}.` : 'רשימת האזהרות לא זמינה כרגע.'] });
  // By region.
  for (const { r, ev } of all) sections.push({ h: `אזור ${r.he}`, lines: [regionSky(S, r.ids, 0, n),
    ...ev.map(e => `${EVT[e.ty]} ב${list([...e.fields].slice(0, 4))}, ${spanHe(T(e.start), end(e.end), now)}: ${e.txt}.`)] });
  // Winds aloft and freezing level over the centre.
  const c = S.find(s => s.id === 'LLBG') || S[0], up = [];
  for (const i of [0, 12]) {
    if (i >= times.length) continue;
    const lv = levelsAt(c, i).filter(l => l.ws != null), near = ft => lv.reduce((a, l) => !a || Math.abs(l.gh * FT - ft) < Math.abs(a.gh * FT - ft) ? l : a, null);
    const w = [2000, 5000, 10000, 18000].map(ft => [ft, near(ft)]).filter(([ft, l]) => l && Math.abs(l.gh * FT - ft) < ft * 0.35);
    const fz = snap(c, i).fz;
    if (w.length) up.push(`${dayWord(T(i), now)} ב-${hm(T(i))}: ${w.map(([ft, l]) => `ב-${ft.toLocaleString('en')} רגל ${Math.round(l.ws)} קשר מכיוון ${String(Math.round(l.wd / 10) * 10 % 360 || 360).padStart(3, '0')}°`).join(', ')}${fz != null ? `. מפלס האפס ${(Math.round(fz * FT / 500) * 500).toLocaleString('en')} רגל` : ''}.`);
  }
  if (up.length) sections.push({ h: 'רוח בגובה מעל מרכז הארץ', lines: up });
  // Windows for the pilot's own minimums.
  if (min) {
    const lines = REGIONS.map(r => {
      const parts = S.filter(s => r.ids.includes(s.id) && s.rwy.length).map(s => {
        const w = windows(times.map((_, i) => rate(s, i, min))).sort((a, b) => (b.end - b.start) - (a.end - a.start))[0];
        return w ? `${s.he} ${spanHe(T(w.start), T(w.end + 1), now)}` : `${s.he} אין חלון`;
      });
      return `אזור ${r.he}: ${parts.join('; ')}.`;
    });
    sections.push({ h: 'החלון הארוך ביותר לפי המינימום שלך, ב-48 שעות', lines });
  }
  return { headline, tone, sections };
}

// The briefing as plain text, for sending in a message.
export const briefText = (b, link = '') => [`תדריך מזג אוויר לטיסה, ${hm(Date.now() / 1000)}`, `בקצרה: ${b.headline}.`, '',
  ...b.sections.flatMap(s => [`${s.h}:`, ...s.lines, '']), 'המידע אוטומטי ואינו תחליף לתדריך רשמי.', link && `קישור: ${link}`].filter(x => x !== false).join('\n').trim();
