// Route tool: click points on the map (an airfield nearby is snapped to), then see a
// cross-section along the route at the chosen altitude and speed: terrain, clouds, freezing
// level, icing, wind on the way, time in cloud and flight time. The hour advances with the
// flight, starting from the hour selected on the time bar.
import { ROUTE, BASEMAP, STATIONS } from './config.js';
import { st, actions } from './state.js';
import { $, esc, store, dayWord, hm as clock, spanHe } from './util.js';
import { getMap, lineRenderer } from './basemap.js';
import { routeProfile, scanDepartures, scanAltitudes, crosses } from './routecalc.js';
import { windows } from './minima.js';
import { isNight } from './analysis.js';

let elev = null, layer = null;

export async function loadElev() {
  if (elev) return elev;
  const b = await fetch('assets/elev.bin').then(r => r.arrayBuffer());
  return (elev = new Int16Array(b));
}

// Ground height (m) at a point, from the site's own elevation grid.
export function ground(lat, lon) {
  const E = BASEMAP.elev;
  if (!elev) return 0;
  const y = (lat - E.lat0) / E.step, x = (lon - E.lon0) / E.step;
  if (y < 0 || x < 0 || y >= E.ny - 1 || x >= E.nx - 1) return 0;
  const j = Math.floor(y), i = Math.floor(x), fy = y - j, fx = x - i, v = (a, b) => elev[a * E.nx + b];
  return Math.max(0, (v(j, i) * (1 - fx) + v(j, i + 1) * fx) * (1 - fy) + (v(j + 1, i) * (1 - fx) + v(j + 1, i + 1) * fx) * fy);
}

export function toggleRoute() {
  if (st.route) { st.route = null; layer && layer.clearLayers(); renderRoute(); return; }
  st.route = { pts: [], tas: store.get('tas', ROUTE.tasKt), alt: store.get('ralt', ROUTE.altFt) };
  loadElev().then(renderRoute);
  renderRoute();
}

// Opens a route that came with a shared link.
export async function openRoute(R) { st.route = R; await loadElev(); renderRoute(); }

// Adds a point (snapped to an airfield within ~5 km).
export function addPoint(lat, lon) {
  const near = STATIONS.filter(s => s.id.startsWith('LL')).map(s => [s, Math.hypot(s.lat - lat, (s.lon - lon) * 0.85)]).sort((a, b) => a[1] - b[1])[0];
  if (near && near[1] < 0.05) st.route.pts.push([near[0].lat, near[0].lon, near[0].id]);
  else st.route.pts.push([lat, lon, '']);
  renderRoute();
}

function drawOnMap() {
  const map = getMap();
  if (!layer) layer = L.layerGroup().addTo(map);
  layer.clearLayers();
  if (!st.route) return;
  const P = st.route.pts, sel = getComputedStyle(document.documentElement).getPropertyValue('--sel').trim();
  if (P.length > 1) L.polyline(P.map(p => [p[0], p[1]]), { renderer: lineRenderer(), color: sel, weight: 3, opacity: 0.9, interactive: false }).addTo(layer);
  P.forEach((p, k) => {
    L.circleMarker([p[0], p[1]], { renderer: lineRenderer(), radius: 4.5, color: sel, weight: 2, fillColor: 'var(--surface)', fillOpacity: 1, interactive: false }).addTo(layer);
    L.marker([p[0], p[1]], { interactive: false, pane: 'labels', icon: L.divIcon({ className: '', iconSize: [0, 0], html: `<div class="wp">${esc(p[2] || String(k + 1))}</div>` }) }).addTo(layer);
  });
}

export function renderRoute() {
  const el = $('xs');
  el.classList.toggle('open', !!st.route);
  document.body.classList.toggle('routing', !!st.route);
  drawOnMap();
  if (!st.route) { el.innerHTML = ''; return; }
  const R = st.route, names = R.pts.map((p, k) => p[2] || `נקודה ${k + 1}`);
  let h = `<div class="hd"><h3>${R.pts.length > 1 ? `חתך לאורך הנתיב: ${esc(names[0])} ← ${esc(names[names.length - 1])}` : 'נתיב טיסה'}</h3><button type="button" class="x" id="xsx" aria-label="סגירה">×</button></div>
    <div class="rctl"><label>גובה שיוט <input id="ralt" type="number" min="500" max="${ROUTE.topFt}" step="500" value="${R.alt}"> ft</label>
    <label>מהירות אוויר <input id="rtas" type="number" min="50" max="300" step="5" value="${R.tas}"> kt</label>
    <button type="button" class="btn" id="rundo"${R.pts.length ? '' : ' disabled'}>בטל נקודה אחרונה</button><button type="button" class="btn" id="rclear"${R.pts.length ? '' : ' disabled'}>נקה</button></div>`;
  if (R.pts.length < 2 || !st.grid) {
    h += `<div class="hint">${st.grid ? 'לחצו על המפה כדי להוסיף נקודות לנתיב. לחיצה ליד שדה תעופה מצמידה אליו.' : 'מחכה לנתוני התחזית…'}</div>`;
    el.innerHTML = h; wire(); return;
  }
  const P = routeProfile(R, st.grid, st.idx, ground);
  const hm = m => `${Math.floor(m / 60)}:${String(Math.round(m % 60)).padStart(2, '0')}`;
  const wind = P.windKt >= 0 ? `<b class="lat">${Math.round(P.windKt)} kt</b> גב` : `<b class="lat">${Math.round(-P.windKt)} kt</b> נגדית`;
  h += `<div class="sum"><span>מרחק <b class="lat">${Math.round(P.dist)} nm</b></span><span>זמן טיסה <b>${hm(P.minutes)}</b></span><span>רוח ממוצעת ${wind}</span>
    <span>בעננים <b>${Math.round(P.cloudMin)} דק'</b></span>${P.iceAt ? `<span style="color:var(--ice)">קרח אפשרי <b style="color:inherit">${esc(P.iceAt)}</b></span>` : ''}
    <span${P.clear < 1000 ? ' style="color:var(--ifr)"' : ''}>מרווח מהקרקע <b class="lat">${Math.round(P.clear).toLocaleString('en')} ft</b></span></div>`;
  h += advice(R);
  h += `<svg id="xsv" role="img" aria-label="חתך אנכי לאורך הנתיב"></svg>`;
  el.innerHTML = h;
  wire();
  drawXS(P, R, names);
  const ac = el.querySelector('.altc'), cb = ac?.querySelector('.cur');
  if (cb) ac.scrollLeft += cb.getBoundingClientRect().left + cb.offsetWidth / 2 - ac.getBoundingClientRect().left - ac.clientWidth / 2;
  el.querySelectorAll('[data-dep]').forEach(b => { b.onclick = () => actions.setIdx(+b.dataset.dep); });
  el.querySelectorAll('[data-alt]').forEach(b => { b.onclick = () => { st.route.alt = +b.dataset.alt; store.set('ralt', st.route.alt); actions.render(); }; });
}

// ---------- when to leave and how high (kept until the route or the forecast changes)
const memo = {};
const once = (name, key, f) => memo[name]?.key === key ? memo[name].v : (memo[name] = { key, v: f() }).v;
const CLS = ['ok', 'edge', 'no', 'nodata'], WORD = ['מתאים לטיסת ראייה', 'גבולי', 'לא מתאים', 'אין נתונים'];

function advice(R) {
  const g = st.grid, id = JSON.stringify([R.pts, R.tas, g.fetched, st.updated?.getTime(), !!elev]);
  const dep = once('dep', id + R.alt, () => scanDepartures(R, g, ground)), alts = once('alt', id + R.alt + '|' + st.idx, () => scanAltitudes(R, g, st.idx, ground));
  const ref = st.S.find(s => s.id === 'LLBG') || st.S[0], n = dep.length, T = i => st.times[i] ?? st.times[st.times.length - 1] + 3600;
  // Recommended departures: the longest daylight run that is good all along the route.
  const win = windows(dep.map((d, i) => ({ lv: isNight(ref, T(i)) || isNight(ref, T(i) + d.minutes * 60) ? 3 : d.lv }))).sort((a, b) => (b.end - b.start) - (a.end - a.start))[0];
  const cur = dep[st.idx], now = cur ? `<b class="w-${CLS[cur.lv]}">${WORD[cur.lv]}</b>${cur.why.length ? ` (${esc(cur.why.join(', '))})` : ''}` : '';
  const best = alts.find(a => a.best), t0 = T(st.idx), t1 = t0 + (cur?.minutes || 0) * 60;
  const sig = (st.obs?.sigmets || []).some(s => s.coords.length > 2 && (!s.from || s.from < t1) && (!s.to || s.to > t0) && crosses(R.pts, s.coords));
  return `<div class="dep"><div class="depl"><span>יציאה ${dayWord(T(st.idx))} ב-${clock(T(st.idx))}: ${now}${isNight(ref, t0) ? ', טיסת לילה' : ''}</span>${sig ? '<span><b class="w-no">הנתיב חוצה אזור SIGMET בתוקף</b></span>' : ''}<span>${win ? `יציאה מומלצת באור יום: <b>${spanHe(T(win.start), T(win.end + 1))}</b>` : 'אין ב-48 השעות חלון יום מתאים לכל הנתיב בגובה הזה'}</span></div>
    <div class="depc">${dep.map((d, i) => `<button type="button" tabindex="-1" class="f-${CLS[d.lv]}${isNight(ref, T(i)) ? ' nt' : ''}${i === st.idx ? ' cur' : ''}" data-dep="${i}" title="${dayWord(T(i))} ${clock(T(i))}: ${WORD[d.lv]}${d.why.length ? '. ' + esc(d.why.join(', ')) : ''}"></button>`).join('')}</div></div>
    <div class="altc"><span>השוואת גבהים</span>${alts.map(a => `<button type="button" class="${a.alt === R.alt ? 'cur' : ''}${a.best ? ' best' : ''}" data-alt="${a.alt}" title="${WORD[a.lv]}${a.why.length ? '. ' + esc(a.why.join(', ')) : ''}"><i class="f-${CLS[a.lv]}"></i><b>${a.alt.toLocaleString('en')}</b><small>${Math.floor(a.minutes / 60)}:${String(Math.floor(a.minutes % 60)).padStart(2, '0')}</small></button>`).join('')}${best && best.alt !== R.alt ? `<span class="unit">המסגרת מסמנת את הגובה המומלץ: ${best.alt.toLocaleString('en')} רגל</span>` : ''}</div>`;
}

function wire() {
  $('xsx').onclick = () => toggleRoute();
  const upd = () => {
    st.route.alt = Math.max(500, Math.min(ROUTE.topFt, +$('ralt').value || ROUTE.altFt));
    st.route.tas = Math.max(50, Math.min(300, +$('rtas').value || ROUTE.tasKt));
    store.set('tas', st.route.tas); store.set('ralt', st.route.alt);
    renderRoute();
  };
  $('ralt').onchange = upd; $('rtas').onchange = upd;
  $('rundo').onclick = () => { st.route.pts.pop(); renderRoute(); };
  $('rclear').onclick = () => { st.route.pts = []; renderRoute(); };
}

function drawXS(P, R, names) {
  const svg = $('xsv'), Wd = Math.max(320, Math.round(svg.clientWidth || 1060)), Hd = innerWidth <= 700 ? 130 : 165, l = 50, r = 10, t = 8, b = 24, w = Wd - l - r, h = Hd - t - b;
  const top = Math.max(ROUTE.topFt, R.alt + 3000), Y = f => t + h - Math.max(0, f) / top * h, X = d => l + d / P.dist * w;
  let s = `<defs><filter id="xsb"><feGaussianBlur stdDeviation="2.6"/></filter><pattern id="hz" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="var(--ice)" stroke-width="1.6"/></pattern><clipPath id="xsc"><rect x="${l}" y="${t}" width="${w}" height="${h}"/></clipPath></defs>`;
  const step = top > 20000 ? 5000 : 4000;
  for (let f = 0; f <= top; f += step) s += `<line x1="${l}" x2="${Wd - r}" y1="${Y(f)}" y2="${Y(f)}" stroke="var(--line)"/><text x="${l - 6}" y="${Y(f) + 3}" text-anchor="end">${f ? f.toLocaleString('en') : 'ים'}</text>`;
  s += '<g clip-path="url(#xsc)"><g filter="url(#xsb)">';
  const dw = w / P.samples.length + 1;
  P.samples.forEach(p => p.bins.forEach(([f0, f1, cc]) => {
    if (cc < 10) return;
    s += `<rect x="${(X(p.d) - dw / 2).toFixed(1)}" y="${Y(f1).toFixed(1)}" width="${dw.toFixed(1)}" height="${(Y(f0) - Y(f1) + 0.6).toFixed(1)}" fill="rgba(var(--cloud),${(Math.min(1, cc / 100) * 0.95).toFixed(2)})"/>`;
  }));
  s += '</g>';
  P.samples.forEach(p => p.ice.forEach(([f0, f1]) => { s += `<rect x="${(X(p.d) - dw / 2).toFixed(1)}" y="${Y(f1).toFixed(1)}" width="${dw.toFixed(1)}" height="${(Y(f0) - Y(f1)).toFixed(1)}" fill="url(#hz)" opacity=".75"/>`; }));
  let fz = '', pen = false;
  P.samples.forEach(p => { if (Number.isNaN(p.frz)) { pen = false; return; } fz += `${pen ? 'L' : 'M'}${X(p.d).toFixed(1)},${Y(p.frz).toFixed(1)}`; pen = true; });
  s += `<path d="${fz}" fill="none" stroke="var(--ice)" stroke-width="1.4" stroke-dasharray="4 3"/>`;
  s += `<path d="M${X(0)},${Y(0)}${P.terrain.map(([d, e]) => `L${X(d).toFixed(1)},${Y(e).toFixed(1)}`).join('')}L${X(P.dist)},${Y(0)}z" fill="var(--terr)"/>`;
  s += `<line x1="${X(0)}" x2="${X(P.dist)}" y1="${Y(R.alt)}" y2="${Y(R.alt)}" stroke="var(--sel)" stroke-width="2"/>`;
  let lastCb = -99;
  P.samples.filter(p => p.cb).forEach(p => { if (X(p.d) - lastCb < 34) return; lastCb = X(p.d); s += `<text x="${Math.max(l + 12, Math.min(Wd - r - 12, X(p.d)))}" y="${t + 12}" text-anchor="middle" style="fill:var(--ts);font-weight:600">CB</text>`; });
  s += '</g>';
  const last = [...P.samples].reverse().find(p => !Number.isNaN(p.frz));
  if (last) s += `<text x="${X(last.d) - 4}" y="${Y(last.frz) - 4}" text-anchor="end" style="fill:var(--ice)">0°</text>`;
  P.legs.forEach((d, k) => { s += `<line x1="${X(d)}" x2="${X(d)}" y1="${t}" y2="${t + h}" stroke="var(--line)"/><text x="${X(d)}" y="${Hd - 6}" text-anchor="${k === 0 ? 'start' : k === P.legs.length - 1 ? 'end' : 'middle'}" style="fill:var(--ink);font-weight:500">${esc(names[k])}</text>`; });
  svg.setAttribute('viewBox', `0 0 ${Wd} ${Hd}`);
  svg.innerHTML = s;
}

