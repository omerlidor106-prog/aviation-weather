// App start-up, loading, time controls, keyboard shortcuts and auto refresh.
import { REFRESH_MS, OBS_REFRESH_MS, PLAY_MS } from './config.js';
import { st, actions } from './state.js';
import { $, esc, store, fLocal, fHour, zt } from './util.js';
import { fetchForecast, fetchModels } from './data.js';
import { fetchObs, ageTxt } from './metar.js';
import { snap } from './analysis.js';
import { initMap, hasMap, buildMap, renderBlobs, renderMarks, renderSigmetMap, panTo } from './map.js';
import { renderPanel } from './panel.js';
import { renderEvents } from './events.js';
import { renderBoard } from './board.js';
import { buildTimeline, markTimeline } from './timeline.js';
import { marksRequested, initMarks } from './marks.js';

function showStatus(m) { const s = $('status'); s.textContent = m; s.hidden = false; }
function hideStatus() { $('status').hidden = true; }

function render() {
  if (!st.loaded) return;
  const t = st.times[st.idx], d = new Date(t * 1000);
  const ref = st.S[st.sel ?? 0], night = ref && snap(ref, st.idx).night;
  $('tlabel').innerHTML = `${esc(fLocal.format(d))}${night ? ' <span class="moon" title="לילה">☾</span>' : ''}<small class="code">${zt(t)} · +${st.idx}h</small>`;
  renderBlobs(); renderMarks(); renderSigmetMap(); renderPanel(); renderBoard(); markTimeline();
}

function setIdx(i) {
  if (!st.times.length) return;
  st.idx = Math.max(0, Math.min(st.times.length - 1, i));
  $('slider').value = st.idx;
  render();
}

function select(k, opts = {}) {
  if (!st.S[k]) return;
  st.sel = k;
  store.set('selId', st.S[k].id);
  loadModels(st.S[k]);
  render();
  if (opts.pan) panTo(st.S[k].lat, st.S[k].lon);
  if (!opts.quiet && innerWidth < 980) scrollToPanel();
}

// Scrolls so the station name sits right under the sticky time bar.
function scrollToPanel() {
  const hd = $('panel').querySelector('.p-hd'), bar = document.querySelector('.timebar');
  if (!hd) return;
  const top = hd.getBoundingClientRect().top + scrollY - (bar ? bar.getBoundingClientRect().height : 0) - 8;
  scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
}

actions.setIdx = setIdx;
actions.select = select;
actions.render = render;

// Model comparison for one station, loaded when the station is selected.
async function loadModels(s) {
  const have = st.models[s.id];
  if (have && (have.loading || (have.t0 === st.times[0] && !have.error))) return;
  st.models[s.id] = { loading: true };
  try {
    const data = await fetchModels(s, st.times);
    st.models[s.id] = { data, t0: st.times[0] };
  } catch (e) {
    console.warn('models', e);
    st.models[s.id] = { error: true };
  }
  if (st.S[st.sel] && st.S[st.sel].id === s.id) renderPanel();
}

let loading = null;
function load() {
  if (!loading) loading = doLoad().finally(() => { loading = null; });
  return loading;
}

async function doLoad() {
  const keep = st.times[st.idx];
  if (!st.loaded) showStatus('טוען נתוני מזג אוויר…');
  $('reload').classList.add('busy');
  try {
    const { times, S, G } = await fetchForecast();
    st.times = times; st.S = S; st.G = G; st.models = {};
    const ki = keep ? st.times.indexOf(keep) : -1;
    st.idx = ki >= 0 ? ki : 0;
    $('slider').max = st.times.length - 1;
    $('slider').value = st.idx;
    st.loaded = true; st.updated = new Date();
    updateMeta();
    if (!hasMap()) initMap();
    if (!hasMap()) showStatus('ספריית המפה לא נטענה. בדוק חיבור לאינטרנט.');
    else { buildMap(); hideStatus(); }
    buildTimeline();
    if (st.sel != null) loadModels(st.S[st.sel]);
    render(); renderEvents();
  } catch (e) {
    console.error(e);
    const blocked = /Failed to fetch|NetworkError|Load failed/i.test(e.message);
    if (!st.loaded) $('meta').textContent = 'אין נתוני תחזית';
    if (!st.loaded) showStatus(blocked
      ? 'אין חיבור לשרתי מזג האוויר. בדוק חיבור לאינטרנט ולחץ על כפתור הרענון.'
      : 'לא הצלחתי להביא נתונים: ' + e.message + '. לחץ על כפתור הרענון כדי לנסות שוב.');
    else $('meta').textContent = 'הרענון נכשל, מוצגים נתונים מ-' + fHour.format(st.updated);
  } finally {
    $('reload').classList.remove('busy');
  }
}

function updateMeta() {
  if (!st.updated) { $('meta').textContent = 'אין נתוני תחזית'; return; }
  const obs = st.obs ? ` · דיווחים: ${ageTxt(st.obs.fetched)}` : st.obsErr ? ' · דיווחים: לא זמינים' : '';
  $('meta').textContent = `תחזית עודכנה ${fHour.format(st.updated)}${obs}`;
}

async function loadObs() {
  try { st.obs = await fetchObs(); st.obsErr = false; }
  catch (e) { st.obsErr = true; }
  updateMeta();
  if (st.loaded) { render(); renderEvents(); }
}

function refresh() { loadObs(); return load(); }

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
  if (st.play) { clearInterval(st.play); st.play = null; b.textContent = '▶'; b.title = 'הפעלה (רווח)'; b.classList.remove('on'); return; }
  b.textContent = '❚❚'; b.title = 'עצירה'; b.classList.add('on');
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

// Keyboard: arrows change the hour (the time strip runs left to right), space plays, Home = now.
document.addEventListener('keydown', e => {
  if (e.target.closest('input, select, textarea, [contenteditable]') || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'ArrowLeft') { setIdx(st.idx - 1); e.preventDefault(); }
  else if (e.key === 'ArrowRight') { setIdx(st.idx + 1); e.preventDefault(); }
  else if (e.key === ' ' && !e.target.closest('button, [role=button]')) { togglePlay(); e.preventDefault(); }
  else if (e.key === 'Home') { setIdx(0); e.preventDefault(); }
});

// Keep the station panel just under the sticky time bar.
const bar = document.querySelector('.timebar');
new ResizeObserver(() => document.documentElement.style.setProperty('--bar-h', bar.offsetHeight + 'px')).observe(bar);

// Map first, so tiles appear while data loads.
if (!initMap()) showStatus('ספריית המפה לא נטענה. בדוק חיבור לאינטרנט.');
const marking = marksRequested();
if (marking) initMarks();
const selId = store.get('selId', 'LLBG');
loadObs();
load().then(() => {
  const k = st.S.findIndex(s => s.id === selId);
  if (k >= 0) select(k, { quiet: true });
  else if (marking && st.S.length) select(0, { quiet: true });
});

// Refresh: forecast hourly, real reports every 10 minutes. Phones pause timers in the
// background, so also refresh when the page comes back into view and data is old.
setInterval(load, REFRESH_MS);
setInterval(loadObs, OBS_REFRESH_MS);
setInterval(updateMeta, 60 * 1000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (st.updated && Date.now() - st.updated.getTime() >= REFRESH_MS) load();
  if (!st.obs || Date.now() / 1000 - (st.obs.fetched || 0) >= OBS_REFRESH_MS / 1000) loadObs();
});

// Installable app (works offline with the last loaded page).
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
