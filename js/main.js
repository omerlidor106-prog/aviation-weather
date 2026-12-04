// App start-up, loading, time controls and auto refresh.
import { REFRESH_MS, PLAY_MS } from './config.js';
import { st, actions } from './state.js';
import { $, esc, store, fLocal, fHour, zt } from './util.js';
import { fetchForecast, fetchObs } from './data.js';
import { initMap, hasMap, buildMap, renderBlobs, renderMarks } from './map.js';
import { renderPanel } from './panel.js';
import { renderEvents } from './events.js';
import { marksRequested, initMarks } from './marks.js';

function showStatus(m) { const s = $('status'); s.textContent = m; s.hidden = false; }
function hideStatus() { $('status').hidden = true; }

function render() {
  if (!st.loaded) return;
  const t = st.times[st.idx], d = new Date(t * 1000);
  $('tlabel').innerHTML = `${esc(fLocal.format(d))}<small class="code">${zt(t)} · +${st.idx}h</small>`;
  renderBlobs(); renderMarks(); renderPanel();
}

function setIdx(i) {
  if (!st.times.length) return;
  st.idx = Math.max(0, Math.min(st.times.length - 1, i));
  $('slider').value = st.idx;
  render();
}

function select(k, quiet) {
  if (!st.S[k]) return;
  st.sel = k;
  store.set('selId', st.S[k].id);
  renderMarks(); renderPanel();
  if (!quiet && innerWidth < 980) scrollToPanel();
}

// Scrolls so the station name sits right under the sticky time bar.
function scrollToPanel() {
  const h2 = $('panel').querySelector('h2'), bar = document.querySelector('.timebar');
  if (!h2) return;
  const top = h2.getBoundingClientRect().top + scrollY - (bar ? bar.getBoundingClientRect().height : 0) - 8;
  scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
}

actions.setIdx = setIdx;
actions.select = select;

let loading = null;
function load() {
  if (!loading) loading = doLoad().finally(() => { loading = null; });
  return loading;
}

async function doLoad() {
  const keep = st.times[st.idx];
  showStatus('טוען נתוני מזג אוויר…');
  try {
    const { times, S, G } = await fetchForecast();
    st.times = times; st.S = S; st.G = G;
    const ki = keep ? st.times.indexOf(keep) : -1;
    st.idx = ki >= 0 ? ki : 0;
    $('slider').max = st.times.length - 1;
    $('slider').value = st.idx;
    st.loaded = true; st.updated = new Date();
    $('meta').textContent = `עודכן ${fHour.format(st.updated)} · רענון הבא בעוד שעה · ${st.times.length} שעות תחזית`;
    if (!hasMap()) initMap();
    if (!hasMap()) showStatus('ספריית המפה לא נטענה. בדוק חיבור לאינטרנט.');
    else { buildMap(); hideStatus(); }
    render(); renderEvents();
    if (!st.obsTried) loadObs();
  } catch (e) {
    console.error(e);
    const blocked = /Failed to fetch|NetworkError|Load failed/i.test(e.message);
    showStatus(blocked
      ? 'הדפדפן או החלון שבו הקובץ פתוח חוסם פנייה לשרתי מזג האוויר. מתצוגה מקדימה (למשל בתוך אפליקציית Claude) זה לא יעבוד. יש לפתוח את הקובץ בדפדפן רגיל, כמו Chrome במחשב, או מכתובת אינטרנט.'
      : 'לא הצלחתי להביא נתונים: ' + e.message + '. בדוק חיבור לאינטרנט ולחץ "רענון עכשיו".');
  }
}

async function loadObs() {
  st.obsTried = true;
  try { st.obs = await fetchObs(); st.obsOK = true; }
  catch (e) { st.obsOK = false; }
  renderPanel();
}

function refresh() { st.obsTried = false; return load(); }

function setMode(m) {
  st.mode = m;
  store.set('mode', m);
  document.querySelectorAll('.mapctl button[data-m]').forEach(b => b.classList.toggle('on', b.dataset.m === m));
  document.querySelectorAll('.legend [data-for]').forEach(e => { e.hidden = e.dataset.for !== (m === 'all' ? 'all' : 'one'); });
  $('legend-bands').dataset.m = m;
  if (st.loaded) renderBlobs();
}

function setLabels(on) {
  st.labels = on;
  store.set('labels', on);
  $('labels').classList.toggle('on', on);
  $('labels').setAttribute('aria-pressed', on);
  renderMarks();
}

function togglePlay() {
  const b = $('play');
  if (st.play) { clearInterval(st.play); st.play = null; b.textContent = 'הפעלה'; b.classList.remove('on'); return; }
  b.textContent = 'עצירה'; b.classList.add('on');
  st.play = setInterval(() => { if (st.idx >= st.times.length - 1) { togglePlay(); return; } setIdx(st.idx + 1); }, PLAY_MS);
}

$('slider').addEventListener('input', e => setIdx(+e.target.value));
$('prev').onclick = () => setIdx(st.idx - 1);
$('next').onclick = () => setIdx(st.idx + 1);
$('nowb').onclick = () => setIdx(0);
$('play').onclick = togglePlay;
$('reload').onclick = refresh;
document.querySelectorAll('.mapctl button[data-m]').forEach(b => { b.onclick = () => setMode(b.dataset.m); });
$('labels').onclick = () => setLabels(!st.labels);
setMode(st.mode);
setLabels(st.labels);

// Map first, so tiles appear while data loads.
if (!initMap()) showStatus('ספריית המפה לא נטענה. בדוק חיבור לאינטרנט.');
const selId = store.get('selId', null);
const marking = marksRequested();
if (marking) initMarks();
load().then(() => {
  if (selId) { const k = st.S.findIndex(s => s.id === selId); if (k >= 0) select(k, true); }
  // In marking mode, open a station so the panel's parts are visible too.
  if (marking && st.sel == null) { const k = st.S.findIndex(s => s.id === 'LLBG'); if (k >= 0) select(k, true); }
});

// Hourly refresh. Phones pause timers in the background, so also refresh when the page
// comes back into view and the data is more than an hour old.
setInterval(refresh, REFRESH_MS);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && st.updated && Date.now() - st.updated.getTime() >= REFRESH_MS) refresh();
});
