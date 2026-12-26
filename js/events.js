// Active SIGMETs for the Tel Aviv FIR, and "significant weather in the next 24 hours"
// with filter chips (tap a chip to hide or show that type).
import { EVT, API } from './config.js';
import { st, actions } from './state.js';
import { $, esc, fDay, fHour, fLocal, zh, store } from './util.js';
import { detectEvents } from './analysis.js';
import { ageTxt } from './metar.js';

// Local time window (and Zulu below it) for hours start..end inclusive.
function timeLabel(i, end) {
  const a = new Date(st.times[i] * 1000), b = new Date((st.times[end] + 3600) * 1000), nextDay = fDay.format(a) !== fDay.format(b);
  return `${fDay.format(a)} <bdi dir="ltr">${fHour.format(a)}–${fHour.format(b)}</bdi>${nextDay ? ' (למחרת)' : ''}` +
    `<small><bdi dir="ltr">${zh(st.times[i])}–${zh(st.times[end] + 3600)}</bdi></small>`;
}

const HAZ = { TS: 'סופות רעמים', TURB: 'מערבולות', ICE: 'התקרחות', MTW: 'גלי הרים', VA: 'אפר געשי', TC: 'סופה טרופית', DS: 'סופת אבק', SS: 'סופת חול', IFR: 'תנאי מכשירים', MTN: 'הסתרת הרים' };

function renderSigmets() {
  const el = $('sigmets');
  if (!st.obs || st.obs.source !== 'github') {
    el.innerHTML = `<div class="sig none-sig">SIGMET: <a href="${API.sigmetPage}" target="_blank" rel="noopener">לבדיקה באתר aviationweather.gov</a></div>`;
    return;
  }
  const now = Date.now() / 1000;
  const act = (st.obs.sigmets || []).filter(s => !s.to || s.to > now);
  if (!act.length) {
    el.innerHTML = `<div class="sig none-sig">${st.obs.sigmetOK ? `לא היה SIGMET פעיל ב-FIR תל אביב (LLLL) בבדיקה האחרונה, ${ageTxt(st.obs.fetched)}. <a href="${API.sigmetPage}" target="_blank" rel="noopener">בדיקה עכשיו</a>` : 'רשימת ה-SIGMET לא נטענה בעדכון האחרון.'}</div>`;
    return;
  }
  el.innerHTML = act.map(s => `<div class="sig"><b>SIGMET · ${esc(HAZ[s.hazard] || s.hazard || '')}</b>
    <span class="sub">${s.from ? esc(fLocal.format(new Date(s.from * 1000))) : ''}${s.to ? ' – ' + esc(fLocal.format(new Date(s.to * 1000))) : ''}${s.base != null || s.top != null ? ` · <span class="code">${s.base != null ? 'FL' + Math.round(s.base / 100) : 'SFC'}–${s.top != null ? 'FL' + Math.round(s.top / 100) : ''}</span>` : ''}</span>
    <div class="metar">${esc(s.raw)}</div></div>`).join('');
}

export function renderEvents() {
  renderSigmets();
  const all = detectEvents(st.S, st.times.length);
  const off = new Set(st.evOff);
  const list = all.filter(e => !off.has(e.ty));
  const cnt = {};
  all.forEach(e => { cnt[e.ty] = (cnt[e.ty] || 0) + 1; });
  $('chips').innerHTML = Object.keys(EVT).filter(t => cnt[t]).map(t =>
    `<button type="button" class="chip ${off.has(t) ? 'off' : ''}" data-t="${t}" aria-pressed="${!off.has(t)}"><span class="tag t-${t}">${EVT[t]}</span> ${cnt[t]}</button>`).join('');
  $('chips').querySelectorAll('.chip').forEach(b => {
    b.onclick = () => {
      const t = b.dataset.t, s = new Set(st.evOff);
      s.has(t) ? s.delete(t) : s.add(t);
      st.evOff = [...s];
      store.set('evOff', st.evOff);
      renderEvents();
    };
  });
  $('evlist').innerHTML = list.length
    ? list.map((e, j) => `<div class="ev" role="button" tabindex="0" data-j="${j}"><div class="t">${timeLabel(e.start, e.end)}</div>` +
      `<div>${esc(st.S[e.k].he)} <span class="code sub">${esc(st.S[e.k].id)}</span></div><div><span class="tag t-${e.ty}">${EVT[e.ty]}</span></div><div>${esc(e.txt)}</div></div>`).join('')
    : `<div class="none">${all.length ? 'כל הסוגים מוסתרים. לחץ על תגית כדי להציג אותה.' : 'לפי המודל אין תופעות משמעותיות בתחנות ב-24 השעות הקרובות.'}</div>`;
  const go = el => {
    const e = list[+el.dataset.j];
    const s = st.S[e.k];
    actions.setIdx(e.start);
    actions.openPoint(s.lat, s.lon, e.k, { fly: true });
  };
  $('evlist').querySelectorAll('.ev').forEach(el => {
    el.onclick = () => go(el);
    el.onkeydown = ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); go(el); } };
  });
}
