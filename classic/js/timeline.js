// 48-hour overview strip under the time slider: worst flight category over all stations
// for each hour, night shading and thunderstorm marks. Tapping a cell selects that hour.
import { st, actions } from './state.js';
import { $, esc, fLocal, fHour } from './util.js';
import { overview, isNight } from './analysis.js';

let ov = [];

export function buildTimeline() {
  if (!st.loaded) return;
  ov = overview(st.S, st.times.length);
  const ref = st.S.find(s => s.id === 'LLBG') || st.S[0];
  $('ovstrip').innerHTML = st.times.map((t, j) => {
    const local = new Date(t * 1000), h = +fHour.format(local).slice(0, 2);
    return `<i class="c-${ov[j].cat.toLowerCase()} ${isNight(ref, t) ? 'night' : ''} ${ov[j].ts ? 'ts' : ''} ${h === 0 ? 'day0' : ''}" data-j="${j}" title="${esc(fLocal.format(local))} · הגרוע ביותר: ${ov[j].cat}${ov[j].ts ? ' · סופות רעמים' : ''}"></i>`;
  }).join('');
  $('ovticks').innerHTML = st.times.map((t, j) => {
    const h = +fHour.format(new Date(t * 1000)).slice(0, 2);
    return h % 6 === 0 ? `<span style="--j:${j}">${String(h).padStart(2, '0')}</span>` : '';
  }).join('');
  $('ovstrip').style.setProperty('--n', st.times.length);
  $('ovticks').style.setProperty('--n', st.times.length);
  $('ovstrip').onclick = e => { const j = e.target.dataset.j; if (j != null) actions.setIdx(+j); };
  markTimeline();
}

export function markTimeline() {
  $('ovstrip').querySelectorAll('i').forEach((el, j) => el.classList.toggle('cur', j === st.idx));
}
