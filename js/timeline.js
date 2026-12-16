// The time bar: worst flight category over the airfields for each hour, night bars, day and
// hour ticks, the slider and the selected-hour readout. Time runs left to right.
import { st, actions } from './state.js';
import { $, esc, fHour, fDay, zh } from './util.js';
import { overview, isNight } from './analysis.js';

export function buildTimeline() {
  if (!st.loaded) return;
  const n = st.times.length, ov = overview(st.S, n), ref = st.S.find(s => s.id === 'LLBG') || st.S[0];
  const pc = j => (j / n * 100).toFixed(3) + '%';
  $('ovstrip').innerHTML = ov.map((o, j) => `<i class="c-${o.cat.toLowerCase()}${o.ts ? ' ts' : ''}" title="${o.cat}${o.ts ? ' · סופות רעמים' : ''}"></i>`).join('');
  // Night bars: runs of night hours.
  let nb = '', start = null;
  st.times.forEach((t, j) => {
    const night = isNight(ref, t + 1800);
    if (night && start == null) start = j;
    if ((!night || j === n - 1) && start != null) { const end = night ? n : j; nb += `<div class="nightbar" style="left:${pc(start)};width:${pc(end - start)}"></div>`; start = null; }
  });
  $('nights').innerHTML = nb;
  $('ovticks').innerHTML = st.times.map((t, j) => {
    const d = new Date(t * 1000), h = +fHour.format(d).slice(0, 2);
    if (h === 0) return `<span class="d" style="left:${pc(j)}">${esc(fDay.format(d))}</span>`;
    return h % 6 === 0 && j > 1 ? `<span style="left:${pc(j + 0.5)}">${String(h).padStart(2, '0')}</span>` : '';
  }).join('');
  $('slider').max = n - 1;
  markTimeline();
}

export function markTimeline() {
  if (!st.loaded) return;
  const n = st.times.length, t = st.times[st.idx], d = new Date(t * 1000);
  $('thumb').style.left = ((st.idx + 0.5) / n * 100) + '%';
  $('slider').value = st.idx;
  const rel = st.idx === 0 ? 'עכשיו' : `בעוד ${st.idx} ${st.idx === 1 ? 'שעה' : 'שעות'}`;
  $('tlabel').innerHTML = `<b>${esc(fDay.format(d))} ${esc(fHour.format(d))}</b><span>${rel}, <span class="lat">${zh(t)}</span></span>`;
}

export function initTimeline() {
  $('slider').addEventListener('input', e => actions.setIdx(+e.target.value));
}
