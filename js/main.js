// App start-up: map, loading the forecast, grid and reports, the selected hour and altitude,
// map clicks, keyboard, auto refresh. render() redraws every part for the selected hour.
import { REFRESH_MS, OBS_REFRESH_MS, PLAY_MS, ALTS, STATIONS } from './config.js';
import { st, actions } from './state.js';
import { $, store, fHour, zh } from './util.js';
import { fetchForecast, fetchPoint, fetchModels } from './data.js';
import { fetchGridFile, decodeGridJSON, fetchGridDirect } from './grid.js';
import { fetchObs, ageTxt } from './metar.js';
import { initMap, getMap, drawBase, fitView, lineRenderer } from './basemap.js';
import { drawLayers } from './layers.js';
import { renderTools, renderLayers, renderTape } from './ui.js';
import { buildTimeline, markTimeline, initTimeline } from './timeline.js';
import { renderColumn } from './column.js';
import { renderSheet, refreshSheet } from './sheets.js';
import { toggleRoute, addPoint, renderRoute } from './route.js';
import { applyTheme, nextTheme } from './theme.js';
import { marksRequested, initMarks } from './marks.js';

const mobile = () => innerWidth <= 700;
let pin = null;

function showStatus(m) { const s = $('status'); s.textContent = m; s.hidden = false; }
function hideStatus() { $('status').hidden = true; }

function render() {
  if (!st.loaded) return;
  markTimeline();
  drawLayers();
  renderColumn();
  refreshSheet();
  if (st.route) renderRoute();
}

function setIdx(i) {
  if (!st.times.length) return;
  const j = Math.max(0, Math.min(st.times.length - 1, i));
  if (j === st.idx && st.loaded) return;
  st.idx = j;
  render();
}

function setAlt(a) {
  const b = Math.max(0, Math.min(ALTS.length - 1, a));
  if (b === st.alt) return;
  st.alt = b;
  store.set('alt', b);
  renderLayers();
  drawLayers();
}

// ---------- the sky column at a point
const pointCache = new Map();
async function openPoint(lat, lon, k = null, opts = {}) {
  if (k == null) {
    // Tap close to an airfield opens the airfield (it has reports and runways).
    const near = STATIONS.map((s, j) => [j, Math.hypot(s.lat - lat, (s.lon - lon) * 0.85)]).filter(([j]) => STATIONS[j].id.startsWith('LL')).sort((a, b) => a[1] - b[1])[0];
    if (near && near[1] < 0.035) k = near[0];
  }
  if (k != null) { lat = st.S[k]?.lat ?? STATIONS[k].lat; lon = st.S[k]?.lon ?? STATIONS[k].lon; }
  const key = lat.toFixed(2) + ',' + lon.toFixed(2);
  st.point = { lat, lon, k, s: k != null ? st.S[k] || null : pointCache.get(key) || null, models: null };
  st.sheet = null;
  renderSheet(); renderTools();
  showPin();
  if (opts.fly) getMap().flyTo([lat, lon], Math.max(getMap().getZoom(), 8.5), { duration: 0.6 });
  renderColumn();
  if (mobile()) $('lsheet').classList.remove('open');
  const P = st.point;
  if (!P.s && st.loaded) {
    try { P.s = await fetchPoint(lat, lon, st.times); pointCache.set(key, P.s); }
    catch (e) { console.warn('point', e); P.error = true; }
    if (st.point === P) renderColumn();
  }
  if (st.loaded) {
    const mk = 'm' + key;
    if (pointCache.has(mk)) P.models = pointCache.get(mk);
    else {
      P.models = { loading: true };
      if (st.point === P) renderColumn();
      try { P.models = { data: await fetchModels({ lat, lon }, st.times) }; pointCache.set(mk, P.models); }
      catch (e) { P.models = { error: true }; }
    }
    if (st.point === P) renderColumn();
  }
}

function closePoint() { st.point = null; showPin(); renderColumn(); renderTools(); }

function showPin() {
  if (pin) { pin.remove(); pin = null; }
  if (!st.point || st.point.k != null) return;
  pin = L.circleMarker([st.point.lat, st.point.lon], { renderer: lineRenderer(), radius: 6, color: getComputedStyle(document.documentElement).getPropertyValue('--sel'), weight: 2, fill: false, interactive: false }).addTo(getMap());
}

function openSheet(n) {
  st.sheet = n;
  if (n) { st.point = null; showPin(); renderColumn(); $('lsheet').classList.remove('open'); }
  renderSheet(); renderTools();
}

function closeOthers(keep) {
  if (keep !== 'col' && st.point) closePoint();
  if (keep !== 'sheet' && st.sheet) openSheet(null);
}

async function cycleTheme() { nextTheme(); await themeNow(true); }
async function themeNow(force = false) {
  if (applyTheme() || force) { await drawBase(st.shown); drawLayers(); renderLayers(); renderTools(); showPin(); if (st.route) renderRoute(); if (st.point) renderColumn(); }
}

function togglePlay() {
  const b = $('play');
  if (st.play) { clearInterval(st.play); st.play = null; b.textContent = '▶'; b.title = 'הפעלה (רווח)'; return; }
  b.textContent = '❚❚'; b.title = 'עצירה';
  st.play = setInterval(() => { if (st.idx >= st.times.length - 1) { togglePlay(); return; } setIdx(st.idx + 1); }, PLAY_MS);
}

Object.assign(actions, {
  setIdx, setAlt, render, openPoint, closePoint, openSheet, closeOthers, cycleTheme,
  drawMap: drawLayers,
  toggleRoute: () => { toggleRoute(); if (st.route) { st.point = null; showPin(); renderColumn(); openSheet(null); } renderTools(); },
});

// ---------- loading
let loading = null;
const load = () => loading || (loading = doLoad().finally(() => { loading = null; }));

async function doLoad() {
  const keep = st.times[st.idx];
  if (!st.loaded) showStatus('טוען נתוני מזג אוויר…');
  try {
    const gridFile = fetchGridFile();
    const { times, S } = await fetchForecast();
    const j = await gridFile;
    let grid = null;
    try { grid = j ? decodeGridJSON(j, times) : await fetchGridDirect(times); }
    catch (e) { console.warn('grid', e); }
    st.times = times; st.S = S; st.grid = grid; pointCache.clear();
    const ki = keep ? st.times.indexOf(keep) : -1;
    st.idx = ki >= 0 ? ki : 0;
    st.loaded = true; st.updated = new Date();
    if (st.point && st.point.k != null) st.point.s = st.S[st.point.k];
    else if (st.point) { const p = st.point; openPoint(p.lat, p.lon); }
    hideStatus();
    if (!grid) showStatus('שכבות המפה לא נטענו (רשת התחזית לא זמינה). השדות והדיווחים עובדים.');
    updateMeta();
    buildTimeline();
    await themeNow();
    render();
  } catch (e) {
    console.error(e);
    const blocked = /Failed to fetch|NetworkError|Load failed/i.test(e.message);
    if (!st.loaded) showStatus(blocked ? 'אין חיבור לשרתי מזג האוויר. בדקו את החיבור לאינטרנט.' : 'לא הצלחתי להביא נתונים: ' + e.message);
    updateMeta(true);
  }
}

function updateMeta(failed = false) {
  const parts = [];
  if (st.obs) {
    const old = Date.now() / 1000 - (st.obs.fetched || 0) > 3600;
    parts.push(`<span title="${old ? 'הדיווחים ישנים: הם לא מוצגים כמצב הנוכחי' : ''}"><i class="${old ? 'warn' : ''}"></i>דיווחים ${ageTxt(st.obs.fetched)}</span>`);
  }
  else if (st.obsErr) parts.push('<span><i class="warn"></i>דיווחים לא זמינים</span>');
  if (st.grid?.fetched) parts.push(`<span>תחזית מ-<span class="lat">${zh(Math.floor(st.grid.fetched / 3600) * 3600)}</span>${st.grid.source === 'direct' ? ' (רשת גסה)' : ''}</span>`);
  else if (st.updated) parts.push(`<span>תחזית ${fHour.format(st.updated)}</span>`);
  if (failed && st.loaded) parts.push('<span>הרענון נכשל</span>');
  $('meta').innerHTML = parts.join('');
}

async function loadObs() {
  try { st.obs = await fetchObs(); st.obsErr = false; }
  catch (e) { st.obsErr = true; }
  updateMeta();
  if (st.loaded) render();
}

// ---------- start
applyTheme();
const map = initMap();
if (!map) showStatus('ספריית המפה לא נטענה.');
else {
  fitView(mobile() ? { paddingTopLeft: [10, 60], paddingBottomRight: [10, 170] } : { paddingTopLeft: [30, 70], paddingBottomRight: [300, 110] });
  drawBase(st.shown);
  map.on('click', e => {
    if (st.route) { addPoint(e.latlng.lat, e.latlng.lng); return; }
    openPoint(e.latlng.lat, e.latlng.lng);
  });
  map.on('zoomend', () => { if (st.loaded) drawLayers(); });
}
renderTools();
renderLayers();
renderTape();
initTimeline();
$('prev').onclick = () => setIdx(st.idx - 1);
$('next').onclick = () => setIdx(st.idx + 1);
$('nowb').onclick = () => setIdx(0);
$('play').onclick = togglePlay;
$('mBoard').onclick = () => openSheet(st.sheet === 'board' ? null : 'board');
$('mEvents').onclick = () => openSheet(st.sheet === 'events' ? null : 'events');
$('mInfo').onclick = () => openSheet(st.sheet === 'info' ? null : 'info');

document.addEventListener('keydown', e => {
  if (e.target.closest('input, select, textarea, [contenteditable]') || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key;
  if (k === 'ArrowLeft') setIdx(st.idx - 1);
  else if (k === 'ArrowRight') setIdx(st.idx + 1);
  else if (k === 'ArrowUp') setAlt(st.alt + 1);
  else if (k === 'ArrowDown') setAlt(st.alt - 1);
  else if (k === ' ' && !e.target.closest('button, [role=button], [role=switch]')) togglePlay();
  else if (k === 'Home') setIdx(0);
  else if (k === 'Escape') { if (st.point) closePoint(); else if (st.sheet) openSheet(null); else if (st.route) actions.toggleRoute(); else $('lsheet').classList.remove('open'); }
  else return;
  e.preventDefault();
});

if (marksRequested()) initMarks();
loadObs();
load();
setInterval(load, REFRESH_MS);
setInterval(loadObs, OBS_REFRESH_MS);
setInterval(() => { updateMeta(); themeNow(); }, 60 * 1000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (st.updated && Date.now() - st.updated.getTime() >= REFRESH_MS) load();
  if (!st.obs || Date.now() / 1000 - (st.obs.fetched || 0) >= OBS_REFRESH_MS / 1000) loadObs();
  themeNow();
});

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
