// The "when to fly" side sheet: the pilot's own limits, and every airfield by hour coloured by
// whether the forecast meets them. A tap on an hour explains it and moves the time bar there.
import { PRESETS } from './config.js';
import { st, actions } from './state.js';
import { $, esc, store, dayWord, hm, spanHe } from './util.js';
import { rate, windows, LEVEL } from './minima.js';
import { ageMin } from './metar.js';

const FIELDS = [['ceil', 'תקרה, לפחות', 'רגל', 100, 10000, 100], ['vis', 'ראות, לפחות', 'מטר', 500, 10000, 500], ['wind', 'רוח, עד', 'קשר', 5, 60, 1], ['gust', 'משבים, עד', 'קשר', 5, 80, 1], ['xw', 'רוח צד, עד', 'קשר', 2, 40, 1]];
const CLS = ['ok', 'edge', 'no', 'night'], HE = ['עומד במינימום', 'קרוב למינימום', 'לא עומד במינימום', 'לילה'];
let picked = null, key = '', rows = [];

const same = p => Object.keys(p).every(k => k === 'he' || p[k] === st.min[k]);
const setMin = m => { st.min = m; store.set('min', m); renderFly(true); };

function compute() {
  rows = st.S.map((s, k) => {
    if (!s.rwy.length) return null;
    const o = st.obs?.stations?.[s.id]?.latest, fresh = o && ageMin(o.time || o.obsT) <= 90;
    return { k, s, r: st.times.map((_, i) => rate(s, i, st.min, i === 0 && fresh ? o : null)) };
  }).filter(Boolean);
}

function detail() {
  const el = $('flywhy');
  if (!el) return;
  const row = picked && rows.find(x => x.k === picked.k);
  if (!row) { el.innerHTML = '<span class="sub">לחיצה על משבצת מסבירה אותה ומעבירה את המפה לשעה הזאת.</span>'; return; }
  const r = row.r[picked.i], t = st.times[picked.i];
  el.innerHTML = `<span><b>${esc(row.s.he)}, ${dayWord(t)} ${hm(t)}</b>: ${HE[r.lv]}${r.why.length && r.lv !== LEVEL.night ? `. ${esc(r.why.join(', '))}` : ''}</span><button type="button" class="btn" id="flyopen">פתיחת השדה</button>`;
  $('flyopen').onclick = () => actions.openPoint(row.s.lat, row.s.lon, row.k, { fly: true });
}

const markHour = () => { const el = $('flycur'); if (el) el.style.left = (st.idx + 0.5) / st.times.length * 100 + '%'; };

export function renderFly(force = false) {
  const el = $('fly');
  if (!el) return;
  const k = [st.updated?.getTime(), st.obs?.newest].join('|');
  if (!force && k === key && el.innerHTML) { markHour(); return; }
  key = k;
  compute();
  const n = st.times.length, T = i => st.times[i] ?? st.times[n - 1] + 3600;
  const ticks = st.times.map((t, i) => { const h = +hm(t).slice(0, 2); return h === 0 ? `<span class="d" style="left:${i / n * 100}%">${esc(dayWord(t))}</span>` : h % 6 === 0 && i > 1 ? `<span style="left:${(i + 0.5) / n * 100}%">${String(h).padStart(2, '0')}</span>` : ''; }).join('');
  el.innerHTML = `<div class="chips2">${Object.entries(PRESETS).map(([id, p]) => `<button type="button" class="chip${same(p) ? ' cur' : ''}" data-p="${id}">${p.he}</button>`).join('')}</div>
    <div class="mins">${FIELDS.map(([f, he, u, a, b, s]) => `<label>${he}<span><input type="number" inputmode="numeric" data-f="${f}" min="${a}" max="${b}" step="${s}" value="${st.min[f]}"> ${u}</span></label>`).join('')}<label class="ck"><input type="checkbox" id="fnight"${st.min.night ? ' checked' : ''}> כולל טיסת לילה</label></div>
    <div class="fmx"><div class="fcol">${rows.map(r => `<div class="fh">${esc(r.s.he)}</div>`).join('')}</div>
      <div class="fgrid">${rows.map(r => `<div class="fr" data-k="${r.k}">${r.r.map((x, i) => `<i class="f-${CLS[x.lv]}" data-i="${i}" title="${esc(r.s.he)} ${hm(st.times[i])}: ${esc(x.why.join(', ') || HE[x.lv])}"></i>`).join('')}</div>`).join('')}<div class="ticks">${ticks}</div><div class="fcur" id="flycur"></div></div></div>
    <div class="flg">${HE.map((h, j) => `<span><i class="f-${CLS[j]}"></i>${h}</span>`).join('')}</div>
    <div class="flywhy" id="flywhy"></div>
    <h4>החלון הארוך ביותר בכל שדה</h4><div class="fwin">${rows.map(r => {
      const w = windows(r.r).sort((a, b) => (b.end - b.start) - (a.end - a.start))[0];
      return `<div><span>${esc(r.s.he)}</span><span class="${w ? '' : 'sub'}">${w ? spanHe(T(w.start), T(w.end + 1)) : 'אין חלון של שעתיים'}</span></div>`;
    }).join('')}</div><p class="unit">ההשוואה היא לתחזית המודל בלבד. ההחלטה אם לטוס היא של הטייס.</p>`;
  el.querySelectorAll('[data-p]').forEach(b => { b.onclick = () => { const { he, ...m } = PRESETS[b.dataset.p]; setMin(m); }; });
  el.querySelectorAll('[data-f]').forEach(inp => { inp.onchange = () => { const f = FIELDS.find(x => x[0] === inp.dataset.f), v = Math.round(+inp.value); setMin({ ...st.min, [f[0]]: Number.isFinite(v) && inp.value !== '' ? Math.max(f[3], Math.min(f[4], v)) : st.min[f[0]] }); }; });
  $('fnight').onchange = e => setMin({ ...st.min, night: e.target.checked });
  el.querySelector('.fgrid').onclick = e => {
    const c = e.target.closest('i[data-i]');
    if (!c) return;
    picked = { k: +c.parentNode.dataset.k, i: +c.dataset.i };
    actions.setIdx(picked.i); detail();
  };
  markHour(); detail();
}
