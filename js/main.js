// App start-up: map, loading the forecast, grid and reports, the selected hour and altitude,
// map clicks, keyboard, auto refresh. render() redraws every part for the selected hour.
import { REFRESH_MS, OBS_REFRESH_MS, PLAY_MS, ALTS, STATIONS } from './config.js';
import { st, actions, mergeOldLayers } from './state.js';
import { $, store, fHour, zh } from './util.js';
import { fetchForecast, fetchPoint, fetchModels } from './data.js';
import { fetchGridFile, decodeGridJSON, fetchGridDirect } from './grid.js';
import { fetchObs, ageTxt } from './metar.js';
import { initMap, getMap, drawBase, fitView, lineRenderer } from './basemap.js';
import { drawLayers, redrawTypes, LAYERS } from './layers.js';
import { renderTools, renderLayers, renderTape } from './ui.js';
import { buildTimeline, markTimeline, initTimeline } from './timeline.js';
import { renderColumn } from './column.js';
import { renderSheet, refreshSheet } from './sheets.js';
import { toggleRoute, addPoint, renderRoute, openRoute } from './route.js';
import { decodeView, syncAddress, startSync, linkNow, send } from './share.js';
import { applyTheme, nextTheme } from './theme.js';
import { ic } from './icons.js';
import { startTour, tourOpen, offerTour } from './tour.js';
import { resumeTrack, tick as trackTick } from './tracker.js';
import { marksRequested, initMarks } from './marks.js';

const mobile = () => innerWidth <= 700;
let pin = null, scene = null; // scene: the 3D module, loaded when first opened
const linked = decodeView(location.hash, [...Object.keys(LAYERS), 'base', 'tops']); // what a shared link asks for

const linkedView = location.hash.length > 1;
const NO_GRID = 'שכבות המפה לא נטענו (רשת התחזית לא זמינה). השדות והדיווחים עובדים.';
function showStatus(m) { const s = $('status'); s.textContent = m; s.hidden = false; }
function hideStatus() { $('status').hidden = true; }

function render() {
  if (!st.loaded) return;
  markTimeline();
  drawLayers();
  renderColumn();
  refreshSheet();
  if (st.route) renderRoute();
  if (st.scene) scene?.updateScene();
  trackTick();
  syncAddress();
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
  if (st.scene) scene?.updateScene();
  syncAddress();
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
  if (opts.full != null) st.pointFull = opts.full;
  renderSheet(); renderTools();
  showPin();
  if (opts.fly) getMap().flyTo([lat, lon], Math.max(getMap().getZoom(), 8.5), { duration: 0.6 });
  renderColumn();
  syncAddress();
  if (mobile()) $('lsheet').classList.remove('open');
  if (opts.fly) getMap().once('moveend', keepInSight); else keepInSight();
  const P = st.point;
  if (!P.s && st.loaded) {
    try { P.s = await fetchPoint(lat, lon, st.times); pointCache.set(key, P.s); }
    catch (e) { console.warn('point', e); P.error = true; }
    if (st.point === P) { renderColumn(); keepInSight(); }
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

// The pane must not cover the point it is about: if it does, the map slides just enough.
function keepInSight() {
  if (!st.point) return;
  const map = getMap(), p = map.latLngToContainerPoint([st.point.lat, st.point.lon]), r = $('col').getBoundingClientRect(), top = mobile() ? 90 : 84;
  if (mobile()) { if (p.y > r.top - 28 || p.y < top) map.panBy([0, p.y - (top + r.top) / 2]); }
  else if (p.x < r.right + 24 && p.y > r.top - 24 && p.y < r.bottom + 24) map.panBy([p.x - r.right - 110, 0]);
}

function closePoint() { st.pointFull = false; st.point = null; showPin(); renderColumn(); renderTools(); syncAddress(); }

function showPin() {
  if (pin) { pin.remove(); pin = null; }
  if (!st.point) return;
  pin = L.circleMarker([st.point.lat, st.point.lon], { renderer: lineRenderer(), radius: st.point.k != null ? 14 : 8, color: getComputedStyle(document.documentElement).getPropertyValue('--sel'), weight: 2.5, fill: false, interactive: false }).addTo(getMap());
}

function openSheet(n) {
  st.sheet = n;
  if (n) { st.point = null; showPin(); renderColumn(); $('lsheet').classList.remove('open'); }
  renderSheet(); renderTools(); trackTick();
}

function closeOthers(keep) {
  if (keep !== 'col' && st.point) closePoint();
  if (keep !== 'sheet' && st.sheet) openSheet(null);
}

async function cycleTheme() { nextTheme(); await themeNow(true); }
async function themeNow(force = false) {
  if (applyTheme() || force) { await drawBase(st.shown); drawLayers(); renderLayers(); renderTools(); showPin(); if (st.route) renderRoute(); trackTick(); if (st.point) renderColumn(); if (st.scene) scene?.updateScene(); }
}

function togglePlay() {
  const b = $('play');
  if (st.play) { clearInterval(st.play); st.play = null; b.textContent = '▶'; b.title = 'הפעלה (רווח)'; return; }
  b.textContent = '❚❚'; b.title = 'עצירה';
  st.play = setInterval(() => { if (st.idx >= st.times.length - 1) { togglePlay(); return; } setIdx(st.idx + 1); }, PLAY_MS);
}

// ---------- 3D view and sharing
let note = 0;
function toast(m) { showStatus(m); clearTimeout(note); note = setTimeout(() => { hideStatus(); if (st.loaded && !st.grid) showStatus(NO_GRID); }, 3500); }

async function toggleScene() {
  const on = !st.scene;
  if (on && !st.grid) { toast('התלת־ממד צריך את רשת התחזית, והיא לא נטענה.'); return; }
  st.scene = on;
  document.body.classList.toggle('in3d', on);
  $('scene').hidden = !on;
  if (on) {
    if (st.route) actions.toggleRoute();
    if (st.sheet) openSheet(null);
    if (!scene) showStatus('בונה את התלת־ממד…');
    try { scene = scene || await import('./scene3d.js'); await scene.openScene(); hideStatus(); }
    catch (e) { console.warn('3d', e); st.scene = false; document.body.classList.remove('in3d'); $('scene').hidden = true; toast('המכשיר או הדפדפן הזה לא מציגים את התלת־ממד.'); }
  }
  renderTools();
}

async function share() {
  if (st.sheet === 'more') openSheet(null);
  const r = await send({ title: 'מזג אוויר לטיסה', url: linkNow() });
  if (r !== 'shared') toast(r === 'copied' ? 'הקישור לתצוגה הזאת הועתק. אפשר להדביק אותו בהודעה.' : 'לא הצלחתי להעתיק. אפשר להעתיק את הכתובת משורת הכתובת של הדפדפן.');
}

Object.assign(actions, {
  toggleScene, share, startTour, toast,
  // A tap on the map or on an airfield: a route point while the route tool is open.
  mapClick: (lat, lon, k = null) => { if (st.pick) st.pick(lat, lon); else if (st.route) { addPoint(lat, lon); syncAddress(); } else openPoint(lat, lon, k); },
  setIdx, setAlt, render, renderLayers, keepInSight, openPoint, closePoint, openSheet, closeOthers, cycleTheme,
  drawMap: () => { drawLayers(); syncAddress(); },
  toggleRoute: () => { if (!st.route && st.scene) toggleScene(); toggleRoute(); syncAddress(); if (st.route) { st.point = null; showPin(); renderColumn(); openSheet(null); } renderTools(); },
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
    if (!st.loaded && linked.t) st.idx = Math.max(0, st.times.indexOf(linked.t));
    st.loaded = true; st.updated = new Date();
    if (st.point && st.point.k != null) st.point.s = st.S[st.point.k];
    else if (st.point) { const p = st.point; openPoint(p.lat, p.lon); }
    hideStatus();
    if (!grid) showStatus(NO_GRID);
    updateMeta();
    buildTimeline();
    await themeNow();
    render();
    openLinked();
    resumeTrack();
    if (!linkedView && !marksRequested()) offerTour();
  } catch (e) {
    console.error(e);
    const blocked = /Failed to fetch|NetworkError|Load failed/i.test(e.message);
    if (!st.loaded) showStatus(blocked ? 'אין חיבור לשרתי מזג האוויר. בדקו את החיבור לאינטרנט.' : 'לא הצלחתי להביא נתונים: ' + e.message);
    updateMeta(true);
  }
}

// Opens the point and route of a shared link, once.
function openLinked() {
  const { point: p, route: r } = linked;
  linked.point = linked.route = null;
  startSync();
  if (r) openRoute(r).then(renderTools); // the route view and the point view share the same place
  else if (p) openPoint(p.lat, p.lon, p.k);
}

function updateMeta(failed = false) {
  const parts = [];
  if (st.obs) {
    const old = Date.now() / 1000 - st.obs.newest > 5400;
    parts.push(`<span title="${old ? 'הדיווחים ישנים: הם לא מוצגים כמצב הנוכחי' : ''}"><i class="${old ? 'warn' : ''}"></i>דיווחים ${ageTxt(st.obs.newest)}</span>`);
  }
  else if (st.obsErr) parts.push('<span><i class="warn"></i>דיווחים לא זמינים</span>');
  if (st.grid?.fetched) parts.push(`<span>תחזית מ-<span class="lat">${zh(Math.floor(st.grid.fetched / 3600) * 3600)}</span>${st.grid.source === 'direct' ? ' (רשת גסה)' : ''}</span>`);
  else if (st.updated) parts.push(`<span>תחזית ${fHour.format(st.updated)}</span>`);
  if (failed && st.loaded) parts.push('<span>הרענון נכשל</span>');
  $('meta').innerHTML = parts.join('');
}

let obsAt = 0; // when the reports were last asked for
async function loadObs() {
  obsAt = Date.now();
  try { st.obs = await fetchObs(); st.obsErr = false; }
  catch (e) { st.obsErr = true; }
  updateMeta();
  if (st.loaded) render();
}

// ---------- start
if (linked.alt != null) st.alt = linked.alt;
if (linked.layers) { st.on = new Set(linked.layers); Object.assign(st.opt, linked.opt); mergeOldLayers(); }
applyTheme();
const map = initMap();
if (!map) showStatus('ספריית המפה לא נטענה.');
else {
  fitView(mobile() ? { paddingTopLeft: [10, 60], paddingBottomRight: [10, 170] } : { paddingTopLeft: [30, 70], paddingBottomRight: [300, 110] });
  drawBase(st.shown);
  map.on('click', e => {
    actions.mapClick(e.latlng.lat, e.latlng.lng);
  });
  map.on('zoomend', () => { if (st.loaded) drawLayers(); });
  map.on('moveend', () => { if (st.loaded) redrawTypes(); });
}
renderTools();
renderLayers();
renderTape();
initTimeline();
$('prev').onclick = () => setIdx(st.idx - 1);
$('next').onclick = () => setIdx(st.idx + 1);
$('nowb').onclick = () => setIdx(0);
$('play').onclick = togglePlay;
$('mBrief').onclick = () => openSheet(st.sheet === 'brief' ? null : 'brief');
$('mRoute').onclick = () => actions.toggleRoute();
$('mMore').onclick = () => openSheet(st.sheet === 'more' ? null : 'more');
[['mBrief', 'brief'], ['mRoute', 'route'], ['mMore', 'more']].forEach(([id, k]) => { $(id).innerHTML = ic(k); });

document.addEventListener('keydown', e => {
  if (e.target.closest('input, select, textarea, [contenteditable]') || e.ctrlKey || e.metaKey || e.altKey) return;
  if (tourOpen()) return; // the tour has its own keys
  const k = e.key;
  if (k === 'ArrowLeft') setIdx(st.idx - 1);
  else if (k === 'ArrowRight') setIdx(st.idx + 1);
  else if (k === 'ArrowUp') setAlt(st.alt + 1);
  else if (k === 'ArrowDown') setAlt(st.alt - 1);
  else if (k === ' ' && !e.target.closest('button, [role=button], [role=switch]')) togglePlay();
  else if (k === 'Home') setIdx(0);
  else if (k === 'Escape') { if (st.pick) st.pick(null); else if (st.point) closePoint(); else if (st.sheet) openSheet(null); else if (st.route) actions.toggleRoute(); else if (st.scene) toggleScene(); else $('lsheet').classList.remove('open'); }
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
  if (Date.now() - obsAt >= OBS_REFRESH_MS) loadObs();
  themeNow();
});

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
