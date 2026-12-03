// "Significant weather in the next 24 hours" list.
import { EVT } from './config.js';
import { st, actions } from './state.js';
import { $, esc, fDay, fHour, zh } from './util.js';
import { detectEvents } from './analysis.js';
import { panTo } from './map.js';

// Local time window (and Zulu below it) for hours start..end inclusive.
function timeLabel(i, end) {
  const a = new Date(st.times[i] * 1000), b = new Date((st.times[end] + 3600) * 1000), nextDay = fDay.format(a) !== fDay.format(b);
  return `${fDay.format(a)} <bdi dir="ltr">${fHour.format(a)}–${fHour.format(b)}</bdi>${nextDay ? ' (למחרת)' : ''}` +
    `<small><bdi dir="ltr">${zh(st.times[i])}–${zh(st.times[end] + 3600)}</bdi></small>`;
}

export function renderEvents() {
  const list = detectEvents(st.S, st.times.length);
  const cnt = {};
  list.forEach(e => { cnt[e.ty] = (cnt[e.ty] || 0) + 1; });
  $('chips').innerHTML = Object.keys(EVT).filter(t => cnt[t]).map(t => `<span class="chip"><span class="tag t-${t}">${EVT[t]}</span> ${cnt[t]}</span>`).join('');
  $('evlist').innerHTML = list.length
    ? list.map((e, j) => `<div class="ev" role="button" tabindex="0" data-j="${j}"><div class="t">${timeLabel(e.start, e.end)}</div>` +
      `<div>${esc(st.S[e.k].he)} <span class="code sub">${esc(st.S[e.k].id)}</span></div><div><span class="tag t-${e.ty}">${EVT[e.ty]}</span></div><div>${esc(e.txt)}</div></div>`).join('')
    : '<div class="none">לפי המודל אין תופעות משמעותיות בתחנות ב-24 השעות הקרובות.</div>';
  const go = el => {
    const e = list[+el.dataset.j];
    actions.setIdx(e.start);
    actions.select(e.k, true);
    panTo(st.S[e.k].lat, st.S[e.k].lon);
    scrollTo({ top: 0, behavior: 'smooth' });
  };
  $('evlist').querySelectorAll('.ev').forEach(el => {
    el.onclick = () => go(el);
    el.onkeydown = ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); go(el); } };
  });
}
