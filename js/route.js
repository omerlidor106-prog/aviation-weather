// Route tool: click points on the map (an airfield nearby is snapped to), then see a
// cross-section along the route, times at every point, an altitude for every leg, the limits of the
// aircraft and pilot (js/limits.js) with a go / no-go line, better hours and better altitudes.
// The departure hour is the one selected on the time bar, plus the minutes typed here.
import { ROUTE, CRAFT, BASEMAP, STATIONS } from './config.js';
import { st, actions } from './state.js';
import { $, esc, store, dayWord, hm as clock, spanHe } from './util.js';
import { getMap, lineRenderer } from './basemap.js';
import { routeProfile, scanDepartures, scanAltitudes, crosses } from './routecalc.js';
import { judge, readLimits, endsAt } from './limits.js';
import { drawXS } from './xsection.js';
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
    L.marker([p[0], p[1]], { interactive: false, pane: 'labels', icon: L.divIcon({ className: '', iconSize: [0, 0], html: `<div class="wp">${p[2] && st.on.has('fields') ? '' : esc(p[2] || String(k + 1))}</div>` }) }).addTo(layer);
  });
}

const T = i => st.times[i] ?? st.times[st.times.length - 1] + 3600;
const depTime = R => T(st.idx) + (R.min || 0) * 60;
const alti = v => Math.max(500, Math.min(ROUTE.topAlt, Math.round(+v / 100) * 100 || ROUTE.altFt));
const days = () => [...new Set(st.times.map(t => dayWord(t)))];

export function renderRoute() {
  const el = $('xs'), keep = el.scrollTop;
  el.classList.toggle('open', !!st.route);
  document.body.classList.toggle('routing', !!st.route);
  drawOnMap();
  if (!st.route) { el.innerHTML = ''; return; }
  const R = st.route, names = R.pts.map((p, k) => p[2] || `נקודה ${k + 1}`), ready = R.pts.length > 1 && st.grid;
  const P = ready ? routeProfile(R, st.grid, st.idx, ground) : null, t0 = st.times.length ? depTime(R) : 0;
  let h = `<div class="hd"><h3>${R.pts.length > 1 ? `נתיב: ${esc(names[0])} ← ${esc(names[names.length - 1])}` : 'נתיב טיסה'}</h3><button type="button" class="x" id="xsx" aria-label="סגירה">×</button></div>
    <div class="rctl">${st.times.length ? `<label>יציאה <select id="rday" aria-label="יום היציאה">${days().map(d => `<option${d === dayWord(t0) ? ' selected' : ''}>${esc(d)}</option>`).join('')}</select><input id="rdep" type="time" value="${clock(t0)}" aria-label="שעת היציאה"></label>
    ${P ? `<label>נחיתה <input id="rarr" type="time" value="${clock(t0 + P.minutes * 60)}" title="שינוי שעת הנחיתה מחשב את שעת היציאה"></label>` : ''}` : ''}
    <label>גובה שיוט <input id="ralt" type="number" min="500" max="${ROUTE.topAlt}" step="500" value="${R.alt}"> רגל</label>
    <label>מהירות אוויר <input id="rtas" type="number" min="50" max="300" step="5" value="${R.tas}"> קשר</label>
    <button type="button" class="btn" id="rundo"${R.pts.length ? '' : ' disabled'}>בטל נקודה אחרונה</button><button type="button" class="btn" id="rclear"${R.pts.length ? '' : ' disabled'}>נקה</button></div>`;
  if (!P) {
    h += `<div class="hint">${st.grid ? 'לחצו על המפה כדי להוסיף נקודות לנתיב. לחיצה ליד שדה תעופה מצמידה אליו.' : 'מחכה לנתוני התחזית…'}</div>`;
    el.innerHTML = h; wire(); return;
  }
  const J = judge(P, limits, extra(R)(st.idx, P));
  h += verdict(J);
  // The way: every point with its time, and between them the altitude of that leg.
  h += `<div class="legs">${names.map((nm, k) => `<span class="lp"><b class="lat">${esc(nm)}</b><small>${clock(t0 + P.etas[k] * 60)}</small></span>${k < names.length - 1 ? `<label class="la"><input type="number" min="500" max="${ROUTE.topAlt}" step="500" data-leg="${k}" value="${P.alts[k]}" aria-label="גובה בקטע ${k + 1}"><small>רגל</small></label>` : ''}`).join('')}</div>`;
  const dur = m => `${Math.floor(m / 60)}:${String(Math.floor(m % 60)).padStart(2, '0')}`;
  const wind = P.windKt >= 0 ? `<b>${Math.round(P.windKt)} קשר</b> גב` : `<b>${Math.round(-P.windKt)} קשר</b> נגדית`;
  h += `<div class="sum"><span>מרחק <b>${Math.round(P.dist)} מייל ימי</b></span><span>זמן טיסה <b>${dur(P.minutes)}</b></span><span>רוח ממוצעת ${wind}</span><span>בעננים <b>${Math.round(P.cloudMin)} דק'</b></span></div>`;
  h += limitsBox(J) + advice(R) + `<svg id="xsv" role="img" aria-label="חתך אנכי לאורך הנתיב"></svg>`;
  el.innerHTML = h;
  wire();
  drawXS(P, names);
  el.scrollTop = keep;
  const ac = el.querySelector('.altc'), cb = ac?.querySelector('.cur');
  if (cb) ac.scrollLeft += cb.getBoundingClientRect().left + cb.offsetWidth / 2 - ac.getBoundingClientRect().left - ac.clientWidth / 2;
  el.querySelectorAll('[data-dep]').forEach(b => { b.onclick = () => actions.setIdx(+b.dataset.dep); });
  el.querySelectorAll('[data-alt]').forEach(b => { b.onclick = () => { setAlts(+b.dataset.alt); actions.render(); }; });
}

const setAlts = a => { st.route.alt = a; st.route.alts = null; store.set('ralt', a); };

// ---------- the limits of the aircraft and pilot
let limits = readLimits(store.get('craft', null)), limitsOpen = false;
const CLS = ['ok', 'edge', 'no', 'nodata'], WORD = ['בתוך המגבלות', 'גבולי', 'חורג מהמגבלות', 'אין נתונים'];
const SAY = ['אפשר לטוס לפי המגבלות שסימנת', 'גבולי: כדאי לבדוק שוב לפני היציאה', 'לא מומלץ לטוס', 'אין מספיק נתונים להמלצה'];

const verdict = J => `<div class="verdict v-${CLS[J.lv]}" role="status"><b>${SAY[J.lv]}</b><span>${esc(J.why.join(', ') || 'כל המגבלות שנבדקו מתקיימות לפי התחזית')}</span></div>`;

function limitsBox(J) {
  const on = CRAFT.filter(c => limits[c[0]].on).length;
  return `<details class="craft" id="craft"${limitsOpen ? ' open' : ''}><summary>מגבלות המטוס והטייס <small>${on} מתוך ${CRAFT.length} פעילות</small></summary>
    <div class="cgrid">${CRAFT.map(([k, he, unit, lo, hi, step]) => {
      const l = limits[k], r = J.rows.find(x => x.k === k);
      return `<div class="cr${l.on ? ' on' : ''}"><button type="button" class="csw" role="switch" aria-checked="${l.on}" data-c="${k}" aria-label="${esc(he)}"><i></i></button>
        <div><span>${he}${l.v != null ? ` <input type="number" data-v="${k}" min="${lo}" max="${hi}" step="${step}" value="${l.v}"${l.on ? '' : ' disabled'} aria-label="${esc(he)}"> ${unit}` : ''}</span><small class="${r ? 'w-' + CLS[r.lv] : ''}">${r ? esc(r.txt) : l.on ? '' : 'לא נבדק'}</small></div></div>`;
    }).join('')}</div><p class="unit">הערכים ההתחלתיים הם דוגמה. צריך לקבוע אותם לפי ספר המטוס, הרישיון והכללים שחלים עליך. ההחלטה אם לטוס היא של הטייס.</p></details>`;
}

// What the limits need besides the route numbers: airfields at the ends, darkness, SIGMET areas.
const extra = R => (i, P, alt = null) => {
  const ref = st.S.find(s => s.id === 'LLBG') || st.S[0], a = T(i) + (R.min || 0) * 60, b = a + P.minutes * 60;
  const lo = alt ?? Math.min(...P.alts), hi = alt ?? P.maxAlt;
  let sigmet = 0;
  for (const s of st.obs?.sigmets || []) {
    if (s.coords.length > 2 && (!s.from || s.from < b) && (!s.to || s.to > a) && crosses(R.pts, s.coords)) sigmet = Math.max(sigmet, (s.base ?? 0) <= hi && (s.top ?? Infinity) >= lo ? 2 : 1);
  }
  return { ends: endsAt(st.S, R, i, P.minutes), night: !!(isNight(ref, a) || isNight(ref, b)), sigmet };
};

// ---------- when to leave and how high (kept until the route or the forecast changes)
const memo = {};
const once = (name, key, f) => memo[name]?.key === key ? memo[name].v : (memo[name] = { key, v: f() }).v;

function advice(R) {
  const g = st.grid, id = JSON.stringify([R.pts, R.tas, R.min, limits, g.fetched, st.updated?.getTime(), st.obs?.newest, st.obs?.sigmets?.length, !!elev]), ex = extra(R);
  const dep = once('dep', id + R.alt + JSON.stringify(R.alts), () => scanDepartures(R, g, ground, 36, limits, ex)), alts = once('alt', id + R.alt + '|' + st.idx, () => scanAltitudes(R, g, st.idx, ground, 36, limits, ex));
  const ref = st.S.find(s => s.id === 'LLBG') || st.S[0];
  // Recommended departures: the longest run of hours within all the limits.
  const win = windows(dep, 1).sort((a, b) => (b.end - b.start) - (a.end - a.start))[0];
  const best = alts.find(a => a.best), one = !R.alts?.some(a => a != null && a !== R.alt), off = (R.min || 0) * 60;
  return `<div class="dep"><div class="depl"><span>שעות יציאה</span><span>${win ? `החלון הארוך ביותר בתוך המגבלות: <b>${win.end > win.start ? spanHe(T(win.start) + off, T(win.end) + off) : `${dayWord(T(win.start))} ${clock(T(win.start) + off)}`}</b>` : 'אין ב-48 השעות שעת יציאה שעומדת בכל המגבלות בגובה הזה'}</span></div>
    <div class="depc">${dep.map((d, i) => `<button type="button" tabindex="-1" class="f-${CLS[d.lv]}${isNight(ref, T(i)) ? ' nt' : ''}${i === st.idx ? ' cur' : ''}" data-dep="${i}" title="${dayWord(T(i))} ${clock(T(i) + off)}: ${WORD[d.lv]}${d.why.length ? '. ' + esc(d.why.join(', ')) : ''}"></button>`).join('')}</div></div>
    <div class="altc"><span>השוואת גבהים לכל הנתיב</span>${alts.map(a => `<button type="button" class="${one && a.alt === R.alt ? 'cur' : ''}${a.best ? ' best' : ''}" data-alt="${a.alt}" title="${WORD[a.lv]}${a.why.length ? '. ' + esc(a.why.join(', ')) : ''}"><i class="f-${CLS[a.lv]}"></i><b>${a.alt.toLocaleString('en')}</b><small>${Math.floor(a.minutes / 60)}:${String(Math.floor(a.minutes % 60)).padStart(2, '0')}</small></button>`).join('')}${best && (!one || best.alt !== R.alt) ? `<span class="unit">${best.lv === 0 ? 'הגובה המומלץ' : 'הגובה העדיף, אבל לא בתוך כל המגבלות'}: ${best.alt.toLocaleString('en')} רגל</span>` : ''}</div>`;
}

// Moves the departure to unix time t (rounded to a minute, kept inside the forecast).
function departAt(t) {
  const n = st.times.length, x = Math.max(st.times[0], Math.min(st.times[n - 1] + 3540, Math.round(t / 60) * 60)), i = Math.min(n - 1, Math.floor((x - st.times[0]) / 3600));
  st.route.min = Math.round((x - st.times[i]) / 60);
  if (i === st.idx) actions.render(); else actions.setIdx(i);
}
// The forecast hour with this day word and "HH:MM", as unix time; null when outside the forecast.
function findTime(day, text) {
  const [h, m] = text.split(':').map(Number), i = st.times.findIndex(t => (day == null || dayWord(t) === day) && +clock(t).slice(0, 2) === h);
  return i < 0 || !Number.isFinite(m) ? null : st.times[i] + m * 60;
}

function wire() {
  const R = st.route, on = (id, f) => { const e = $(id); if (e) e.onchange = f; };
  $('xsx').onclick = () => actions.toggleRoute();
  on('ralt', () => { setAlts(alti($('ralt').value)); actions.render(); });
  on('rtas', () => { R.tas = Math.max(50, Math.min(300, +$('rtas').value || ROUTE.tasKt)); store.set('tas', R.tas); actions.render(); });
  const dep = () => { const t = findTime($('rday').value, $('rdep').value); departAt(t ?? ($('rday').value === dayWord(st.times[0]) ? st.times[0] : st.times[st.times.length - 1])); };
  on('rday', dep); on('rdep', dep);
  on('rarr', () => {
    // The next time the clock shows this after the earliest departure; the flight time depends on the
    // departure, so repeat until it settles.
    const now = depTime(R), P0 = routeProfile(R, st.grid, st.idx, ground, 36), [h, m] = $('rarr').value.split(':').map(Number);
    if (!Number.isFinite(h) || !Number.isFinite(m)) { renderRoute(); return; }
    const [ch, cm] = clock(now + P0.minutes * 60).split(':').map(Number);
    let arr = now + P0.minutes * 60 + ((h * 60 + m) - (ch * 60 + cm)) * 60, t = arr - P0.minutes * 60;
    if (t < st.times[0]) { arr += 86400; t += 86400; }
    for (let k = 0; k < 4; k++) {
      const i = Math.max(0, Math.min(st.times.length - 1, Math.floor((t - st.times[0]) / 3600)));
      t = arr - routeProfile({ ...R, min: Math.max(0, Math.round((t - st.times[i]) / 60)) }, st.grid, i, ground).minutes * 60;
    }
    departAt(t);
  });
  $('xs').querySelectorAll('[data-leg]').forEach(e => { e.onchange = () => { R.alts = R.pts.slice(1).map((_, k) => R.alts?.[k] ?? R.alt); R.alts[+e.dataset.leg] = alti(e.value); actions.render(); }; });
  $('xs').querySelectorAll('[data-c]').forEach(e => { e.onclick = () => { limits[e.dataset.c].on = !limits[e.dataset.c].on; saveLimits(`[data-c=${e.dataset.c}]`); }; });
  $('xs').querySelectorAll('[data-v]').forEach(e => { e.onchange = () => { if (e.value !== '') limits[e.dataset.v].v = +e.value; saveLimits(`[data-v=${e.dataset.v}]`); }; });
  if ($('craft')) $('craft').ontoggle = () => { limitsOpen = $('craft').open; };
  $('rundo').onclick = () => { R.pts.pop(); if (R.alts) R.alts.length = Math.max(0, R.pts.length - 1); actions.render(); };
  $('rclear').onclick = () => { R.pts = []; R.alts = null; actions.render(); };
}
function saveLimits(focus) { limits = readLimits(limits); store.set('craft', limits); renderRoute(); $('xs').querySelector(focus)?.focus(); }
