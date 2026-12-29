// Following one aircraft on the map: the side sheet (source, details, the weather around it), the
// drawing, and the line of status and warnings that stays on screen while the sheet is closed.
// Sources: a tracking network through the relay, this phone's own GPS, a position typed by hand, or a
// made-up flight. What the positions mean is decided in js/aircraft.js. The registration is kept only
// on this device, and never in the address or in a shared link.
import { TRACK, STATIONS, FT } from './config.js';
import { st, actions } from './state.js';
import { $, esc, store, hm, pad } from './util.js';
import { getMap, lineRenderer } from './basemap.js';
import { loadElev, ground } from './route.js';
import { distNm } from './routecalc.js';
import { cleanId, readReply, addFix, accept, estimate, around, status, freshness, lastTime, DEMO, demoTrack } from './aircraft.js';
import { ageTxt } from './metar.js';
import { reportHe } from './plain.js';

const now = () => Date.now() / 1000, MODES = [['net', 'רשת מעקב'], ['phone', 'הטלפון הזה'], ['manual', 'הזנה ידנית']];
let layer = null, timer = 0, asked = 0, busy = false, watch = null, lock = null, follow = false, closed = null, run = 0, onPos = null;
let demo = 'live', demoStart = 0, spot = null, tab = store.get('trackTab', 'net'), typed = { id: store.get('trackId', ''), max: store.get('trackMax', TRACK.maxKt), alt: 3000, trk: '', gs: '', time: '' };

// ---------- start and stop
function begin(mode, more = {}) {
  end(false);
  st.track = { mode, T: {}, reply: null, err: '', maxKt: typed.max, ...more };
  closed = null; asked = 0;
  loadElev().then(tick).catch(() => {});
  timer = setInterval(tick, 2000);
  if (mode === 'phone') startPhone();
  if (st.sheet === 'track') openTrack(); else tick();
}
function end(draw = true) {
  run++; busy = false;
  clearInterval(timer);
  if (watch != null) { navigator.geolocation.clearWatch(watch); watch = null; }
  lock?.release?.().catch(() => {}); lock = null;
  st.track = null; follow = false;
  if (!draw) return;
  store.set('track', null);
  tick();
  if (st.sheet === 'track') openTrack();
}
// After a reload the last position comes back, with its real age.
export function resumeTrack() {
  const s = store.get('track', null);
  if (st.track || !s?.T?.good || now() - s.T.good.t > TRACK.keepS) return;
  begin(s.mode, { id: s.id, T: s.T, maxKt: s.maxKt });
}
const keep = () => { const { mode, id, T, maxKt } = st.track; if (mode !== 'demo') store.set('track', { mode, id, T, maxKt }); };
const take = fix => { st.track.T = addFix(st.track.T, fix, st.track.maxKt); keep(); };

// ---------- sources
async function ask() {
  const S = st.track, mine = run;
  if (busy || document.visibilityState !== 'visible' || Date.now() - asked < TRACK.pollMs) return;
  if (!TRACK.relay) { S.err = 'החיבור לרשת המעקב עוד לא הוגדר.'; return; }
  busy = true; asked = Date.now();
  try {
    const r = await fetch(`${TRACK.relay}?${S.id.hex ? 'hex=' + S.id.hex : 'reg=' + encodeURIComponent(S.id.reg)}`, { cache: 'no-store', signal: AbortSignal.timeout?.(12000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const a = readReply(await r.json(), now());
    if (mine !== run) return;
    S.reply = a.state; S.err = '';
    if (a.fix) take(a.fix);
  } catch (e) {
    if (mine !== run) return;
    S.err = 'רשת המעקב לא עונה כרגע. הניסיון נמשך.';
  } finally { if (mine === run) { busy = false; tick(); } }
}

function startPhone() {
  const S = st.track;
  if (!navigator.geolocation) { S.err = 'המכשיר הזה לא נותן מיקום.'; return; }
  onPos = p => {
    if (st.track !== S) return;
    const c = p.coords, n = x => typeof x === 'number' && Number.isFinite(x) ? x : null;
    S.err = '';
    take({ lat: c.latitude, lon: c.longitude, t: p.timestamp / 1000, alt: n(c.altitude) == null ? null : Math.round(c.altitude * FT), ground: false, gs: n(c.speed) == null ? null : c.speed * 1.944, trk: n(c.heading), vs: null, src: 'phone', poor: false, acc: c.accuracy });
    tick();
  };
  watch = navigator.geolocation.watchPosition(onPos, e => {
    if (st.track !== S) return;
    S.err = e.code === 1 ? 'אין הרשאה למיקום. צריך לאשר לאתר גישה למיקום בהגדרות הדפדפן.' : 'הטלפון לא מצליח לקבל מיקום כרגע.';
    tick();
  }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 30000 });
  wake();
}
// The phone gives positions only while the screen is on.
const wake = () => navigator.wakeLock?.request('screen').then(l => { if (st.track?.mode === 'phone') lock = l; else l.release(); }).catch(() => {});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && st.track) { if (st.track.mode === 'phone') wake(); tick(); } });

function pickOnMap() {
  const back = st.route; // a tap while the route tool is open is for the aircraft, not the route
  actions.openSheet(null);
  document.body.classList.add('picking');
  actions.toast('לחיצה על המפה קובעת איפה המטוס.');
  st.pick = (lat, lon) => {
    st.pick = null;
    document.body.classList.remove('picking');
    if (lat != null) spot = { lat, lon, name: 'נקודה במפה' };
    actions.openSheet('track');
    if (back) actions.render();
  };
}

// ---------- every two seconds, and on every redraw of the map
export function tick() {
  const S = st.track;
  if (S?.mode === 'net') ask();
  // Some phones say nothing while they stand still: ask again before the position looks old.
  if (S?.mode === 'phone' && watch != null && now() - (S.T.good?.t || 0) > 20 && Date.now() - asked > 20000) { asked = Date.now(); navigator.geolocation.getCurrentPosition(onPos, () => {}, { enableHighAccuracy: true, timeout: 15000 }); }
  if (S?.mode === 'demo') Object.assign(S, demoTrack(demo, now(), demoStart));
  draw(); bar(); body();
}

const routePts = () => st.route?.pts.length > 1 ? st.route.pts.map(p => [p[0], p[1]]) : null;
const guess = S => S.T.good && !S.T.suspect && (S.mode === 'manual' || freshness(S.T.good.t, now()) !== 'live') ? estimate(S.T.good, now(), routePts()) : null;
const name = S => S.mode === 'net' ? S.id.name : S.mode === 'phone' ? 'אני' : S.mode === 'demo' ? 'הדגמה' : 'המטוס';
const altTxt = f => f.ground ? 'על הקרקע' : f.alt == null ? 'גובה לא ידוע' : `${f.alt.toLocaleString('en')} רגל`;

function draw() {
  const map = getMap(), S = st.track;
  if (!map) return;
  if (!layer) layer = L.layerGroup().addTo(map);
  layer.clearLayers();
  if (!S?.T.good) return;
  const { good, suspect, trail = [] } = S.T, r = lineRenderer(), line = (p, o) => L.polyline(p, { renderer: r, interactive: false, color: 'var(--ac)', weight: 2, ...o }).addTo(layer);
  const mark = (f, cls, txt) => {
    const m = L.marker([f.lat, f.lon], { keyboard: false, pane: 'aircraft', icon: L.divIcon({ className: '', iconSize: [0, 0], html: `<div class="ac ${cls}"><svg viewBox="-12 -12 24 24" style="transform:rotate(${Math.round(f.trk ?? 0)}deg)"><path d="M0-10.5c1 0 1.6 1 1.6 2.6v4.4L10 1.6v2.3L1.6 1.3v4.6l2.6 1.9v1.8L0 8.4l-4.2 1.2V7.8l2.6-1.9V1.3L-10 3.9V1.6l8.4-5.1v-4.4c0-1.6.6-2.6 1.6-2.6z"/></svg><span dir="rtl">${txt}</span></div>` }) });
    m.on('click', e => { L.DomEvent.stop(e); if (st.pick) st.pick(f.lat, f.lon); else actions.openSheet('track'); });
    m.addTo(layer);
  };
  if (trail.length > 1) line(trail.map(p => [p[0], p[1]]), { opacity: 0.8 });
  const e = guess(S), f = S.mode === 'manual' ? 'live' : freshness(good.t, now());
  mark(good, f, `<b>${esc(name(S))}</b> ${altTxt(good)}${f === 'live' && S.mode !== 'manual' ? '' : `<small>מיקום מ-${hm(good.t)}</small>`}`);
  if (e) { line([[good.lat, good.lon], [e.lat, e.lon]], { dashArray: '3 6', weight: 1.6 }); mark(e, 'est', 'מיקום משוער'); }
  if (suspect) { line([[good.lat, good.lon], [suspect.lat, suspect.lon]], { dashArray: '2 7', color: 'var(--ifr)' }); mark(suspect, 'bad', '<b>מיקום חשוד</b>'); }
  if (follow) { const c = e || good; if (map.distance(map.getCenter(), [c.lat, c.lon]) > 300) map.panTo([c.lat, c.lon], { animate: false }); }
}

// The aircraft now: the estimated position when there is one.
function nowFix(S) { const g = S.T.good; return g && (guess(S) || g); }
function weather(S) {
  const f = nowFix(S), i = Math.floor((now() - st.times[0]) / 3600);
  if (!f || !st.grid || !(i >= 0) || i >= st.times.length) return null;
  return around(st.grid, i, f, routePts());
}
const stormTxt = s => s.nm ? `סופת רעמים חזויה בהמשך הדרך, בעוד ${s.nm} מייל ימי${s.min ? `, כ-${Math.round(s.min)} דקות` : ''}.` : 'המטוס באזור שבו חזויות סופות רעמים.';

// ---------- the line on the map, while the sheet is closed
function bar() {
  const el = $('tkbar'), S = st.track;
  if (!S || st.sheet === 'track') { el.hidden = true; return; }
  const s = status(S, now()), storm = s.lv < 2 && S.T.good ? weather(S)?.storm : null, k = s.lv === 2 ? s.k : storm ? 'storm' : s.k;
  const warn = s.lv === 2 || !!storm, small = closed === k;
  if (closed && closed !== k) closed = null;
  el.hidden = false;
  el.className = `pane tkbar${warn && !small ? ' warn' : ''}`;
  const text = s.lv === 2 ? s.text : storm ? stormTxt(storm) : s.text;
  const h = `<button type="button" class="tkt"><b>${esc(name(S))}</b> <span>${warn && small ? esc(s.lv === 2 ? { jump: 'מיקום חשוד', stale: 'מיקום ישן', nopos: 'אין מיקום', err: 'אין חיבור' }[s.k] : 'סופה בדרך') : esc(text)}</span></button>${warn && !small ? '<button type="button" class="btn tkx">הבנתי</button>' : ''}`;
  if (el.dataset.h === h) return;
  // Read out by screen readers only when the kind of message changes, not on every second counted.
  el.setAttribute('role', warn && el.dataset.k !== k ? 'alert' : 'group');
  el.dataset.h = h; el.dataset.k = k; el.innerHTML = h;
  el.querySelector('.tkt').onclick = () => actions.openSheet('track');
  if (el.querySelector('.tkx')) el.querySelector('.tkx').onclick = () => { closed = k; bar(); };
}

// ---------- the sheet: a form that stays put, and a live part (#tklive)
export function openTrack() {
  const el = $('track'), S = st.track;
  if (!el) return;
  const shown = S && S.mode !== 'demo' ? S.mode : tab, inp = (id, he, v, a) => `<label>${he}<input id="${id}" type="number" ${a} value="${v}"></label>`;
  const max = inp('tkmax', 'מהירות מרבית, קשר', typed.max, 'min="40" max="700" step="10" inputmode="numeric"');
  let h = `<div class="seg tkseg" role="group" aria-label="מאיפה המיקום">${MODES.map(([k, he]) => `<button type="button" data-tk="${k}" class="${shown === k ? 'on' : ''}" aria-pressed="${shown === k}">${he}</button>`).join('')}</div>`;
  if (shown === 'net') {
    h += `<form id="tkform" class="tkform"><label>סימן רישום<input id="tkid" class="code" dir="ltr" maxlength="10" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="4X-ABC" value="${esc(typed.id)}"></label>${max}<button class="btn pri">${S?.mode === 'net' ? 'עדכון' : 'התחלת מעקב'}</button></form>
      <p class="unit">${TRACK.relay ? 'סימן הרישום נשמר במכשיר הזה ונשלח רק לרשת המעקב.' : 'החיבור לרשת המעקב עוד לא הוגדר. בינתיים אפשר לראות בהדגמה איך זה ייראה.'}</p>`;
    if (S?.mode !== 'net') h += `<h4>הדגמה עם מטוס מומצא</h4><div class="chips2">${DEMO.map(([k, he]) => `<button type="button" class="chip${S?.mode === 'demo' && demo === k ? ' cur' : ''}" data-demo="${k}">${he}</button>`).join('')}</div>`;
  } else if (shown === 'phone') {
    h += `<p class="hint">המיקום של הטלפון הזה, למי שנמצא במטוס. מתעדכן רק כשהמסך דלוק והאתר פתוח. המיקום לא נשלח לאף אחד.</p>${S?.mode === 'phone' ? '' : '<button type="button" class="btn pri" id="tkphone">הצגת המיקום שלי</button>'}`;
  } else {
    const L0 = STATIONS.filter(s => s.id.startsWith('LL'));
    h += `<form id="tkman" class="tkform"><label class="w">איפה המטוס<select id="tkplace"><option value="">${spot && !spot.id ? `נקודה במפה ${spot.lat.toFixed(2)}, ${spot.lon.toFixed(2)}` : 'בחירה מהרשימה'}</option>${L0.map(s => `<option value="${s.id}"${spot?.id === s.id ? ' selected' : ''}>${esc(s.he)}</option>`).join('')}</select></label>
      <button type="button" class="btn" id="tkpick">בחירה במפה</button>
      <label>שעת הדיווח<input id="tktime" type="time" value="${typed.time || hm(now())}"></label>${inp('tkalt', 'גובה, רגל', typed.alt, 'min="0" max="45000" step="100" inputmode="numeric"')}
      ${inp('tktrk', 'כיוון, מעלות', typed.trk, 'min="0" max="360" inputmode="numeric"')}${inp('tkgs', 'מהירות, קשר', typed.gs, 'min="0" max="700" step="5" inputmode="numeric"')}
      <button class="btn pri w">${S?.mode === 'manual' ? 'עדכון המיקום' : 'הצגה על המפה'}</button></form><p class="unit" id="tkmsg">עם מהירות וכיוון, או מהירות ונתיב פתוח, המפה מראה גם איפה המטוס אמור להיות עכשיו.</p>`;
  }
  el.innerHTML = h + '<div id="tklive"></div>';
  wire(el);
  tick();
}

function wire(el) {
  const num = (id, lo, hi) => { const v = $(id).value; return v === '' || !Number.isFinite(+v) ? null : Math.max(lo, Math.min(hi, +v)); };
  el.querySelectorAll('[data-tk]').forEach(b => { b.onclick = () => { tab = b.dataset.tk; store.set('trackTab', tab); if (st.track && st.track.mode !== tab) end(); else openTrack(); }; });
  el.querySelectorAll('[data-demo]').forEach(b => { b.onclick = () => { const was = st.track?.mode === 'demo'; demo = b.dataset.demo; if (was) { closed = null; openTrack(); } else { demoStart = now(); begin('demo'); centre(); } }; });
  if ($('tkform')) $('tkform').onsubmit = e => {
    e.preventDefault();
    const id = cleanId($('tkid').value);
    typed.max = num('tkmax', 40, 700) ?? TRACK.maxKt; store.set('trackMax', typed.max);
    if (!id) { $('tkid').setAttribute('aria-invalid', 'true'); $('tkid').focus(); actions.toast('סימן הרישום לא נראה תקין. לדוגמה: 4X-ABC'); return; }
    typed.id = id.name; store.set('trackId', typed.id);
    const S = st.track;
    begin('net', { id, T: S?.mode === 'net' && S.id.name === id.name ? S.T : {} });
  };
  if ($('tkphone')) $('tkphone').onclick = () => begin('phone');
  if ($('tkman')) {
    const read = () => { typed.time = $('tktime').value; typed.alt = num('tkalt', 0, 45000) ?? ''; typed.trk = num('tktrk', 0, 360) ?? ''; typed.gs = num('tkgs', 0, 700) ?? ''; const s = STATIONS.find(x => x.id === $('tkplace').value); if (s) spot = { lat: s.lat, lon: s.lon, id: s.id }; else if (spot?.id) spot = null; };
    $('tkpick').onclick = () => { read(); pickOnMap(); };
    $('tkman').onsubmit = e => {
      e.preventDefault(); read();
      const t = lastTime(typed.time, now(), hm);
      if (!spot || t == null) { $('tkmsg').textContent = spot ? 'צריך לבחור שעה.' : 'צריך לבחור איפה המטוס: שדה מהרשימה או נקודה במפה.'; $('tkmsg').classList.add('warn'); return; }
      const old = st.track?.mode === 'manual' ? (st.track.T.trail || []).filter(p => p[2] < t) : [];
      const good = { lat: spot.lat, lon: spot.lon, t, alt: typed.alt === '' ? null : typed.alt, ground: false, gs: typed.gs === '' ? null : typed.gs, trk: typed.trk === '' ? null : typed.trk, vs: null, src: 'manual', poor: false };
      typed.time = '';
      begin('manual', { T: { good, suspect: null, trail: [...old, [good.lat, good.lon, t]] } });
      keep(); centre();
    };
  }
}
function centre() { const f = st.track && nowFix(st.track); if (f) getMap().panTo([f.lat, f.lon]); }

// The live part: status, numbers, the weather around the aircraft and the nearest real report.
function body() {
  const el = $('tklive'), S = st.track;
  if (!el) return;
  if (!S) { el.innerHTML = ''; el.dataset.h = ''; return; }
  const s = status(S, now()), g = S.T.good, e = guess(S), f = nowFix(S), w = weather(S);
  let h = `<div class="verdict v-${['ok', 'edge', 'no'][s.lv]}"><b>${esc(name(S))}</b><span>${esc(s.text)}</span></div>`;
  if (s.k === 'jump') h += '<div class="row tkb"><span class="unit">המיקום האמין האחרון נשאר על המפה, והחדש מסומן באדום.</span><button type="button" class="btn" data-a="ok">המיקום החדש נכון</button></div>';
  if (['nopos', 'none', 'stale', 'err'].includes(s.k) && S.mode === 'net') h += '<div class="tkb"><button type="button" class="btn" data-a="man">הזנת מיקום ידני</button></div>';
  if (g) {
    const el0 = ground(f.lat, f.lon) * FT, agl = f.alt == null || f.ground ? null : Math.max(0, f.alt - el0);
    h += `<div class="kv"><div>גובה<b>${altTxt(g)}</b></div><div>מהירות קרקע<b>${g.gs == null ? 'לא ידוע' : Math.round(g.gs) + ' קשר'}</b></div><div>כיוון<b>${g.trk == null ? 'לא ידוע' : pad(g.trk, 3) + '°'}</b></div><div>מעל הקרקע<b>${agl == null ? 'לא ידוע' : 'כ-' + (Math.round(agl / 100) * 100).toLocaleString('en') + ' רגל'}</b></div></div>`;
    if (S.mode === 'phone' && g.acc > 200) h += `<p class="unit warn">הטלפון לא בטוח במיקום: טעות אפשרית של ${Math.round(g.acc)} מטר.</p>`;
    h += `<h4>מזג האוויר סביב המטוס <span>תחזית לשעה הזאת${e ? ', במיקום המשוער' : s.lv ? ', במיקום האחרון' : ''}</span></h4>`;
    if (!w) h += '<p class="none">אין תחזית למיקום הזה.</p>';
    else {
      const ft = x => (Math.round(x / 100) * 100).toLocaleString('en'), rows = [], lay = l => `${ft(l.b)} עד ${ft(l.t)} רגל`;
      if (w.storm) rows.push(`<li class="bad">${stormTxt(w.storm)}</li>`);
      if (g.alt != null) rows.push(`<li>${w.layer ? `בתוך שכבת עננים, ${lay(w.layer)}` : 'מחוץ לעננים'}${w.below ? `. מתחת: עננים ${lay(w.below)}` : ''}${w.above ? `. מעל: עננים ${lay(w.above)}` : ''}.</li>`);
      if (w.ice) rows.push('<li class="bad">סיכון לקרח בגובה הזה.</li>');
      if (w.wind) { const hw = f.trk == null ? null : w.wind.kt * Math.cos((w.wind.dir - f.trk) * Math.PI / 180); rows.push(`<li>רוח בגובה הזה ${pad(Math.round(w.wind.dir / 10) * 10 || 360, 3)}° במהירות ${Math.round(w.wind.kt)} קשר${hw == null || Math.abs(hw) < 3 ? '' : `, ${hw > 0 ? 'נגדית' : 'גבית'} ${Math.round(Math.abs(hw))}`}${w.t == null ? '' : `. טמפרטורה ${Math.round(w.t)}°`}.</li>`); }
      if (!Number.isNaN(w.vis)) rows.push(`<li>ראות ליד הקרקע ${w.vis >= 10000 ? 'מעל 10 ק"מ' : `${(w.vis / 1000).toFixed(1)} ק"מ`}.</li>`);
      h += `<ul class="tkw">${rows.join('')}</ul>`;
    }
    const near = STATIONS.map(x => ({ x, o: st.obs?.stations?.[x.id]?.latest, d: distNm([x.lat, x.lon], [f.lat, f.lon]) })).filter(r => r.o && now() - (r.o.time || r.o.obsT || 0) < 5400).sort((a, b) => a.d - b.d)[0];
    h += near ? `<h4>הדיווח האמיתי הקרוב <span>${esc(near.x.he)}, ${Math.round(near.d)} מייל ימי, ${ageTxt(near.o.time || near.o.obsT)}</span></h4><p>${esc(reportHe(near.o))}</p>` : '<h4>הדיווח האמיתי הקרוב</h4><p class="none">אין דיווח מהשעה וחצי האחרונות.</p>';
    if (st.idx) h += '<p class="unit warn">המפה מציגה שעה אחרת. הכפתור "עכשיו" בסרגל הזמן מחזיר לשעה הנוכחית.</p>';
  }
  h += `<div class="tkb">${g ? `<button type="button" class="btn" data-a="centre">הצגה במרכז</button><button type="button" class="btn${follow ? ' pri' : ''}" data-a="follow" aria-pressed="${follow}">המפה עוקבת</button>` : ''}<button type="button" class="btn" data-a="stop">סיום המעקב</button></div>
    <p class="unit">להתמצאות בלבד. לא לניווט ולא לשמירת מרחק ממטוסים אחרים.${S.mode === 'net' ? ' מיקום: <a href="https://adsb.fi" target="_blank" rel="noopener">adsb.fi</a>, <a href="https://adsb.lol" target="_blank" rel="noopener">adsb.lol</a>.' : ''}</p>`;
  if (el.dataset.h === h) return;
  const at = el.contains(document.activeElement) ? document.activeElement.dataset.a : null;
  el.dataset.h = h; el.innerHTML = h;
  const act = { ok: () => { S.T = accept(S.T); if (S.mode !== 'demo') keep(); else demo = 'live'; openTrack(); }, man: () => { if (g) spot = { lat: g.lat, lon: g.lon }; tab = 'manual'; end(); }, centre, follow: () => { follow = !follow; tick(); }, stop: () => end() };
  el.querySelectorAll('[data-a]').forEach(b => { b.onclick = act[b.dataset.a]; });
  if (at) el.querySelector(`[data-a=${at}]`)?.focus();
}
