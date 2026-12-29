// Controls around the map: toolbar and search, the layers panel (desktop), layer chips and the
// layer sheet (phone), and the altitude tape.
import { ALTS, STATIONS, PLACES, CLOUDMAP } from './config.js';
import { st, actions, saveLayers } from './state.js';
import { $, esc, cssVar, store } from './util.js';
import { ic } from './icons.js';
import { GROUPS, LAYERS, FILLS, setOpacity, radarState, altHe } from './layers.js';
import { SCALES } from './scales.js';

const anyAlt = () => [...st.on].some(id => LAYERS[id]?.alt);

// ---------- toolbar
export function renderTools() {
  const themeHe = { auto: 'אוטומטי', day: 'יום', night: 'לילה' }[st.theme];
  $('tools').innerHTML =
    `<label class="search">${ic('search')}<input id="q" type="search" placeholder="חיפוש שדה או מקום" autocomplete="off" aria-label="חיפוש שדה או מקום"><div class="qres" id="qres" hidden></div></label><div class="vsep"></div>` +
    `<button class="tb${st.route ? ' on' : ''}" id="tRoute" type="button" title="נתיב טיסה">${ic('route')}<span>נתיב טיסה</span></button>` +
    `<button class="tb${st.sheet === 'track' ? ' on' : ''}" id="tTrack" type="button" title="מעקב מטוס">${ic('plane')}<span>מעקב מטוס</span></button>` +
    `<button class="tb${st.sheet === 'brief' ? ' on' : ''}" id="tBrief" type="button" title="תדריך">${ic('brief')}<span>תדריך</span></button>` +
    `<button class="tb${st.sheet === 'fly' ? ' on' : ''}" id="tFly" type="button" title="מתי לטוס">${ic('fly')}<span>מתי לטוס</span></button>` +
    `<button class="tb${st.scene ? ' on' : ''}" id="tScene" type="button" title="תלת־ממד">${ic('cube')}<span>תלת־ממד</span></button><div class="vsep"></div>` +
    `<button class="tb${st.sheet === 'board' ? ' on' : ''}" id="tBoard" type="button" title="טבלת שדות">${ic('board')}<span>טבלת שדות</span></button>` +
    `<button class="tb${st.sheet === 'events' ? ' on' : ''}" id="tEvents" type="button" title="אזהרות ותופעות">${ic('events')}<span>אזהרות</span></button><div class="vsep"></div>` +
    `<button class="tb" id="tTheme" type="button" title="ערכת צבעים: ${themeHe}">${ic('theme')}<small>${themeHe}</small></button>` +
    `<button class="tb" id="tShare" type="button" title="שיתוף התצוגה הזאת">${ic('share')}</button>` +
    `<button class="tb" id="tGuide" type="button" title="מדריך למשתמש">${ic('guide')}</button>` +
    `<button class="tb" id="tInfo" type="button" title="מידע ומקורות">${ic('info')}</button>`;
  $('tRoute').onclick = () => actions.toggleRoute();
  $('tTrack').onclick = () => actions.openSheet(st.sheet === 'track' ? null : 'track');
  $('tBrief').onclick = () => actions.openSheet(st.sheet === 'brief' ? null : 'brief');
  $('tFly').onclick = () => actions.openSheet(st.sheet === 'fly' ? null : 'fly');
  $('tScene').onclick = () => actions.toggleScene();
  $('tShare').onclick = () => actions.share();
  $('tGuide').onclick = () => actions.startTour();
  $('tBoard').onclick = () => actions.openSheet(st.sheet === 'board' ? null : 'board');
  $('tEvents').onclick = () => actions.openSheet(st.sheet === 'events' ? null : 'events');
  $('tInfo').onclick = () => actions.openSheet(st.sheet === 'info' ? null : 'info');
  $('tTheme').onclick = () => actions.cycleTheme();
  initSearch($('q'), $('qres'));
}

// Search over airfields (name or ICAO) and places.
function initSearch(inp, res) {
  const items = [
    ...STATIONS.filter(s => s.id.startsWith('LL')).map((s, k) => ({ he: s.he, sub: s.id, lat: s.lat, lon: s.lon, k: STATIONS.indexOf(s) })),
    ...PLACES.map(([he, lat, lon]) => ({ he, sub: '', lat, lon, k: null })),
  ];
  let hits = [], sel = 0;
  const show = () => {
    const q = inp.value.trim().toLowerCase();
    hits = q ? items.filter(x => x.he.includes(q) || x.sub.toLowerCase().includes(q)).slice(0, 8) : [];
    sel = 0;
    res.hidden = !hits.length;
    res.innerHTML = hits.map((x, j) => `<div class="qi${j === sel ? ' on' : ''}" data-j="${j}">${esc(x.he)} <span class="code">${esc(x.sub)}</span></div>`).join('');
  };
  const go = x => { if (!x) return; inp.value = ''; res.hidden = true; inp.blur(); actions.openPoint(x.lat, x.lon, x.k, { fly: true }); };
  inp.oninput = show;
  inp.onkeydown = e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % Math.max(1, hits.length); res.querySelectorAll('.qi').forEach((el, j) => el.classList.toggle('on', j === sel)); e.preventDefault(); }
    else if (e.key === 'Enter') { go(hits[sel]); e.preventDefault(); }
    else if (e.key === 'Escape') { inp.value = ''; res.hidden = true; inp.blur(); }
  };
  res.onmousedown = e => { const el = e.target.closest('.qi'); if (el) { e.preventDefault(); go(hits[+el.dataset.j]); } };
  inp.onblur = () => setTimeout(() => { res.hidden = true; }, 150);
}

// ---------- layers
function legend(id) {
  const L = LAYERS[id];
  let h = '';
  if (L.opts) h += `<div class="seg" role="group">${L.opts.map(([v, t]) => `<button type="button" data-o="${v}" class="${(st.opt[id] || L.opts[0][0]) === v ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  const colr = id === 'clouds' ? st.opt.cloudColor || 'cover' : '';
  if (L.colors) h += `<div class="seg" role="group" aria-label="צבע העננים">${L.colors.map(([v, t]) => `<button type="button" data-c2="${v}" class="${colr === v ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  if (colr === 'cover') h += `<div class="lg">${CLOUDMAP.cover.map(([, , o]) => `<i style="background:rgba(${cssVar('--cloud')},${o})"></i>`).join('')}</div><div class="lgl">${CLOUDMAP.cover.map(([, he]) => `<span>${he}</span>`).join('')}</div>`;
  if (colr) h += '<div class="unit">מילוי מלא: עננים נמוכים, עד 6,500 רגל. קווים: בינוניים. נקודות: גבוהים, מ-20,000 רגל.</div>';
  const sc = L.scale ? SCALES[L.scale] : id === 'wind' && st.opt.wind === 'color' ? SCALES.wspd : colr === 'tops' ? SCALES.height : colr === 'base' ? SCALES.base : null;
  if (sc && sc.lg.length) h += `<div class="lg">${sc.lg.map(([c]) => `<i style="background:${c}"></i>`).join('')}</div><div class="lgl">${sc.lg.map(([, t]) => `<span class="lat">${t}</span>`).join('')}</div><div class="unit">${sc.unit}</div>`;
  if (L.note) h += `<div class="unit">${L.note}</div>`;
  if (id === 'radar') { const r = radarState(); if (r === 'error') h += '<div class="unit warn">שירות המכ"ם לא זמין כרגע</div>'; }
  if (L.fade) h += `<label class="op">עוצמה<input type="range" min="20" max="100" step="5" value="${Math.round((st.opacity[id] ?? 1) * 100)}" data-op="${id}" aria-label="עוצמת ${L.he}"></label>`;
  return h ? `<div class="sub" data-sub="${id}">${h}</div>` : '';
}

export function renderLayers() {
  $('layers').innerHTML = `<div class="lh">שכבות במפה</div>` + GROUPS.map(([g, ids]) =>
    `<div class="gh">${g}<span>${ids.filter(i => st.on.has(i)).length} מתוך ${ids.length}</span></div>` +
    ids.map(id => {
      const L = LAYERS[id], on = st.on.has(id);
      return `<div class="lr ${on ? 'on' : 'off'}" role="switch" aria-checked="${on}" tabindex="0" data-id="${id}">${ic(L.icon)}<span class="n">${L.he}${on && L.alt ? `<small>${altHe(st.alt)}</small>` : ''}</span><span class="sw"></span></div>` + (on ? legend(id) : '');
    }).join('')).join('');
  wireLayerControls($('layers'));
  renderChips();
  if ($('lsheet').classList.contains('open')) renderLSheet();
  renderTape();
  renderKey();
}

function wireLayerControls(root) {
  root.querySelectorAll('[data-id]').forEach(el => {
    const go = () => toggle(el.dataset.id);
    el.onclick = go;
    el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } };
  });
  root.querySelectorAll('[data-sub]').forEach(sub => {
    const id = sub.dataset.sub;
    sub.querySelectorAll('[data-o]').forEach(b => { b.onclick = () => { st.opt[id] = b.dataset.o; saveLayers(); renderLayers(); actions.drawMap(); }; });
    sub.querySelectorAll('[data-c2]').forEach(b => { b.onclick = () => { st.opt.cloudColor = b.dataset.c2; saveLayers(); renderLayers(); actions.drawMap(); }; });
    sub.querySelectorAll('[data-op]').forEach(r => {
      r.oninput = () => { st.opacity[id] = +r.value / 100; setOpacity(id, st.opacity[id]); };
      r.onchange = saveLayers;
    });
  });
}

export function toggle(id, on = !st.on.has(id)) {
  on ? st.on.add(id) : st.on.delete(id);
  saveLayers();
  renderLayers();
  actions.drawMap();
}

// ---------- phone: chips and layer sheet
const CHIP_IDS = ['clouds', 'wind', 'ts', 'precip', 'types', 'sigmet', 'fields', 'turb', 'ice', 'vis', 'temp'];
export function renderChips() {
  // Always in the same order, so a second tap in the same place undoes the first.
  const old = [...$('lchips').querySelectorAll('[data-c]')];
  if (old.length) { old.forEach(b => b.classList.toggle('on', st.on.has(b.dataset.c))); return; }
  $('lchips').innerHTML = `<button type="button" class="chip all" id="chipAll">${ic('layers')}כל השכבות</button>` +
    CHIP_IDS.map(id => `<button type="button" class="chip ${st.on.has(id) ? 'on' : ''}" data-c="${id}">${ic(LAYERS[id].icon)}${LAYERS[id].he}</button>`).join('');
  $('chipAll').onclick = () => { $('lsheet').classList.add('open'); renderLSheet(); actions.closeOthers('lsheet'); };
  $('lchips').querySelectorAll('[data-c]').forEach(b => { b.onclick = () => toggle(b.dataset.c); });
}

export function renderLSheet() {
  $('lsheet').innerHTML = `<div class="hd"><h3>שכבות במפה</h3><button type="button" class="x" id="lsx" aria-label="סגירה">×</button></div>` +
    GROUPS.map(([g, ids]) => `<div class="gh">${g}</div><div class="tiles">${ids.map(id => `<button type="button" class="tile ${st.on.has(id) ? 'on' : ''}" data-t="${id}">${ic(LAYERS[id].icon)}${LAYERS[id].he}</button>`).join('')}</div>` +
      ids.filter(id => st.on.has(id)).map(id => legend(id).replace('class="sub"', `class="sub m"`)).join('')).join('');
  $('lsx').onclick = () => $('lsheet').classList.remove('open');
  $('lsheet').querySelectorAll('[data-t]').forEach(b => { b.onclick = () => toggle(b.dataset.t); });
  wireLayerControls($('lsheet'));
}

// ---------- the key of the clouds, on the map, with the button that changes what the colours mean
export function renderKey() {
  const el = $('ckey'), c = st.opt.cloudColor || 'cover', on = st.on.has('clouds');
  el.hidden = !on;
  if (!on) return;
  const H = c === 'cover' ? CLOUDMAP.cover.map(([, he, o]) => [`rgba(${cssVar('--cloud')},${o})`, he]) : SCALES[c === 'tops' ? 'height' : 'base'].lg;
  el.innerHTML = `<div class="seg" role="group" aria-label="מה הצבע של העננים מראה">${LAYERS.clouds.colors.slice(0, 2).map(([v, he]) => `<button type="button" data-ck="${v}" class="${c === v ? 'on' : ''}" aria-pressed="${c === v}">${he}</button>`).join('')}</div>
    <div class="lg">${H.map(([col]) => `<i style="background:${col}"></i>`).join('')}</div><div class="lgl">${H.map(([, he]) => `<span>${he}</span>`).join('')}</div>
    <div class="ckf">${['נמוכים', 'בינוניים', 'גבוהים'].map((he, k) => `<span><i class="cf-${FILLS[k]}"></i>${he}</span>`).join('')}</div>`;
  el.querySelectorAll('[data-ck]').forEach(b => { b.onclick = () => { st.opt.cloudColor = b.dataset.ck; saveLayers(); renderLayers(); actions.drawMap(); }; });
}

// ---------- altitude tape
export function renderTape() {
  const a = st.alt, A = ALTS[a];
  const unit = A.ft >= 18000 ? '' : ' ft';
  $('tape').classList.toggle('idle', !anyAlt());
  $('tape').innerHTML = `<button type="button" class="tup" aria-label="גבוה יותר">▲</button>` +
    `<div class="rail" role="listbox" aria-label="גובה">${ALTS.map((x, k) => `<button type="button" class="st${k === a ? ' cur' : ''}" data-a="${k}" role="option" aria-selected="${k === a}">${x.he}</button>`).join('')}</div>` +
    `<button type="button" class="tdn" aria-label="נמוך יותר">▼</button>` +
    `<div class="read" id="tread"><span class="lat">${A.p ? A.he + unit : 'קרקע'}</span>${A.p ? `<small class="lat">${A.p}hPa</small>` : ''}</div>`;
  $('tape').querySelectorAll('[data-a]').forEach(b => { b.onclick = () => actions.setAlt(+b.dataset.a); });
  $('tape').querySelector('.tup').onclick = () => actions.setAlt(st.alt + 1);
  $('tape').querySelector('.tdn').onclick = () => actions.setAlt(st.alt - 1);
  requestAnimationFrame(() => {
    const s = $('tape').querySelector('.st.cur'), r = $('tread');
    if (s && r && getComputedStyle(s).visibility !== 'hidden') r.style.top = (s.offsetTop + s.offsetHeight / 2 - r.offsetHeight / 2) + 'px';
    else if (r) r.style.top = '';
  });
}

export { store };
