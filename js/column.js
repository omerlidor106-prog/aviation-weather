// "The sky above a point": tap anywhere on the map (or an airfield) to open it. Shows the real
// report and TAF at airfields, ceiling, visibility, wind, freezing level, every cloud layer
// (type, cover, base and top) and a 48-hour height-time chart of the column. It opens small, with the
// main values and the layers only, so the map stays in view; a button shows the rest.
import { FT, MODELS } from './config.js';
import { st, actions } from './state.js';
import { $, esc, pad, fHour, fDay } from './util.js';
import { snap, levelsAt, isConvective, visHe, windTxt, agreement } from './analysis.js';
import { tafLines, ageTxt, ageMin } from './metar.js';
import { reportHe, tafHe } from './plain.js';
import { barb } from './layers.js';

const COV = { FEW: 'מעט', SCT: 'מפוזר', BKN: 'שבור', OVC: 'מעונן' };
const fmt = f => f >= 18000 ? 'FL' + pad(f / 100, 3) : Math.round(f).toLocaleString('en');
const LY = f => Math.log1p(Math.max(0, f) / 1500) / Math.log1p(40000 / 1500) * 100;

export function renderColumn() {
  const el = $('col'), P = st.point;
  const full = st.pointFull;
  el.classList.toggle('open', !!P); el.classList.toggle('peek', !full);
  if (!P) { el.innerHTML = ''; return; }
  const s = P.s, i = st.idx;
  const title = P.k != null ? `השמיים מעל ${esc(st.S[P.k].he)} <span class="code sub">${esc(st.S[P.k].id)}</span>` : 'השמיים מעל הנקודה';
  const more = `<button type="button" class="btn more" id="colMore" aria-expanded="${full}">${full ? 'תצוגה מצומצמת' : 'כל הפרטים'}</button>`;
  let h = `<div class="hd"><h3>${title}</h3><button type="button" class="x" id="colx" aria-label="סגירה">×</button></div>` +
    `<div class="loc"><span class="lat">${P.lat.toFixed(2)}°N ${P.lon.toFixed(2)}°E</span>${s ? ` · גובה הקרקע <span class="lat">${Math.round(s.elev * FT).toLocaleString('en')} ft</span>` : ''}</div>`;
  if (!s) { el.innerHTML = h + `<div class="loading">${P.error ? 'לא הצלחתי להביא תחזית לנקודה. נסו שוב.' : 'טוען תחזית מלאה לנקודה…'}</div>`; wire(); return; }
  const x = snap(s, i), id = P.k != null ? st.S[P.k].id : null, ob = id && st.obs?.stations?.[id];
  // Real report and TAF.
  if (!full) { /* only in the full pane */ } else if (ob && (ob.latest || ob.taf)) {
    h += '<div class="obs">';
    if (ob.latest) h += `<span class="k">נמדד ${esc(ageTxt(ob.latest.time || ob.latest.obsT))}</span><span class="code lat">${esc(ob.latest.raw)}</span><span class="k">במילים</span><span>${esc(reportHe(ob.latest))}</span>`;
    if (ob.taf) h += `<span class="k">תחזית שדה</span><span class="code lat taf">${tafLines(ob.taf).map(esc).join('<br>')}</span><span class="k">במילים</span><span class="tafhe">${tafHe(ob.taf).map(g => `<span><b>${esc(g.kind)}</b> <small>${esc(g.when)}</small> ${esc(g.txt)}</span>`).join('')}</span>`;
    h += '</div>';
  } else if (id && id.startsWith('LL')) h += `<div class="obs"><span class="k">דיווח</span><span class="sub">אין דיווח זמין לשדה הזה כרגע</span></div>`;
  // Key values.
  const r = x.rwy, wind = r && !r.calm ? `<span class="lat">${r.cross} kt</span><small>רוח צד במסלול ${esc(r.end)}${r.tail ? ', רוח גב' : ''}</small>` : `<span class="lat">${windTxt(x.d, x.sp, x.g)}</span>`;
  // Ceiling and visibility from the real report when it is for this hour.
  const obsNow = ob?.latest && ageMin(ob.latest.time || ob.latest.obsT) <= 90 && Math.abs(st.times[i] - Date.now() / 1000) < 3600;
  const ceil = obsNow ? ob.latest.ceilFt : x.ceil, vis = obsNow && ob.latest.visM != null ? ob.latest.visM : x.vis, src = obsNow ? '<small>נמדד</small>' : '<small>מודל</small>';
  h += `<div class="kv">
    <div>תקרה<b><span class="lat">${ceil != null ? ceil.toLocaleString('en') + ' ft' : 'אין'}</span>${src}</b></div>
    <div>ראות<b>${visHe(vis)}${src}</b></div>
    <div>${r && !r.calm ? 'מסלול מיטבי' : 'רוח'}<b>${wind}</b></div>
    <div>מפלס האפס<b class="lat">${x.fz != null ? fmt(Math.round(x.fz * FT / 100) * 100) + (x.fz * FT < 18000 ? ' ft' : '') : '—'}</b></div>
  </div>`;
  // Cloud layers.
  const rows = [];
  if (obsNow) ob.latest.clouds.forEach(c => rows.push({ type: c.type || '', cov: c.cov, b: c.baseFt, t: null, src: 'נמדד בדיווח' }));
  x.L.forEach(l => rows.push({ type: l.type, cov: l.cov, b: l.baseFt, t: l.topFt, src: 'מודל' }));
  h += `<h4>שכבות עננים ב-${esc(fHour.format(new Date(st.times[i] * 1000)))}<span>בסיס – צמרות, רגל מעל הקרקע</span></h4>`;
  const shown = full ? rows : rows.slice(0, 3);
  h += rows.length ? `<table class="cl">${shown.map(l => `<tr><td><span class="ct${l.type === 'CB' || l.type === 'TCU' ? ' cb' : ''}">${esc(l.type || l.cov)}</span></td>
      <td>${COV[l.cov] || esc(l.cov)}<div class="k">${l.src}</div></td>
      <td><span class="bar"><i style="left:${LY(l.b)}%;width:${l.t ? Math.max(2, LY(l.t) - LY(l.b)) : 2}%"></i></span></td>
      <td class="rng">${fmt(l.b)}${l.t ? ' – ' + fmt(l.t) : ''}</td></tr>`).join('')}</table>`
    : '<div class="none">אין שכבות עננים משמעותיות לפי המודל.</div>';
  if (rows.length > shown.length) h += `<div class="none">ועוד ${rows.length - shown.length === 1 ? 'שכבה אחת' : `<span class="lat">${rows.length - shown.length}</span> שכבות`}</div>`;
  const extra = [];
  if (x.ice) extra.push(`<span style="color:var(--ice)">קרח אפשרי <b class="lat">${esc(x.ice)}</b></span>`);
  if (x.shear.turb) extra.push(`<span style="color:var(--turb)">מערבולות ${x.shear.turb.sev === 'SEV' ? 'חזקות' : 'בינוניות'}</span>`);
  if (x.shear.llws) extra.push(`<span>גזירת רוח נמוכה <b class="lat">${x.shear.llws.kt} kt</b></span>`);
  if (isConvective(x.wc, x.cape, x.pr)) extra.push(`<span style="color:var(--ts)">סופות רעמים, CAPE <b class="lat">${Math.round(x.cape ?? 0)}</b></span>`);
  if (extra.length) h += `<div class="flags">${extra.join('')}</div>`;
  if (!full) { el.innerHTML = h + more; wire(); return; }
  // Model agreement (airfields and points alike, loaded on open).
  const m = P.models;
  if (m && m.data) {
    const a = agreement(m.data, i), he = { high: 'גבוהה', mid: 'בינונית', low: 'נמוכה' }[a.level];
    h += `<div class="agree a-${a.level}">הסכמה בין ${MODELS.map(x => x.name).join(', ')}: <b>${he}</b>${a.cloudSpread != null ? ` · פער בעננים נמוכים <span class="lat">${Math.round(a.cloudSpread)}%</span>` : ''}${a.gustSpread != null ? ` · פער במשבים <span class="lat">${Math.round(a.gustSpread)} kt</span>` : ''}</div>`;
  } else if (m && m.loading) h += '<div class="agree">משווה בין המודלים…</div>';
  h += `<h4>48 השעות הקרובות<span>גובה מול זמן, רגל מעל הקרקע</span></h4><svg class="mg" id="mg" viewBox="0 0 488 210" role="img" aria-label="עננים, מפלס האפס ורוח לאורך 48 שעות"></svg>
    <div class="mgl"><span><i></i>מפלס האפס</span><span><i class="y"></i>סופות רעמים</span><span>חצי רוח כל 6 שעות</span></div>`;
  el.innerHTML = h + more;
  meteogram(s);
  wire();
}

function wire() {
  $('colx').onclick = () => actions.closePoint();
  if ($('colMore')) $('colMore').onclick = () => { st.pointFull = !st.pointFull; renderColumn(); $('col').scrollTop = 0; $('colMore').focus({ preventScroll: true }); actions.keepInSight(); };
}

// Height-time chart of the column: cloud cover per level, freezing level, wind barbs, CB marks.
function meteogram(s) {
  const svg = $('mg'), Wd = 488, Hd = 210, l = 44, r = 8, t = 6, b = 22, w = Wd - l - r, h = Hd - t - b, n = st.times.length, TOP = 34000;
  const Y = ft => t + h - Math.log1p(Math.max(0, ft) / 1500) / Math.log1p(TOP / 1500) * h, X = j => l + j / n * w;
  let o = `<defs><filter id="mgb"><feGaussianBlur stdDeviation="1.4"/></filter><clipPath id="mgc"><rect x="${l}" y="${t}" width="${w}" height="${h}"/></clipPath></defs>`;
  [0, 2000, 5000, 10000, 18000, 30000].forEach(f => { o += `<line x1="${l}" x2="${Wd - r}" y1="${Y(f)}" y2="${Y(f)}" stroke="var(--line)"/><text x="${l - 6}" y="${Y(f) + 3}" text-anchor="end">${f === 0 ? 'קרקע' : fmt(f)}</text>`; });
  o += '<g clip-path="url(#mgc)"><g filter="url(#mgb)">';
  const fz = [];
  for (let j = 0; j < n; j++) {
    const lv = levelsAt(s, j);
    let prev = 0;
    lv.forEach((L, k) => {
      const top = L.agl * FT, nxt = lv[k + 1] ? lv[k + 1].agl * FT : top * 1.15, y0 = (prev + top) / 2, y1 = (top + nxt) / 2;
      prev = top;
      if (L.cc < 8) return;
      o += `<rect x="${X(j).toFixed(1)}" y="${Y(y1).toFixed(1)}" width="${(w / n + 0.6).toFixed(1)}" height="${(Y(y0) - Y(y1) + 0.6).toFixed(1)}" fill="rgba(var(--cloud),${(Math.min(1, L.cc / 100) * 0.9).toFixed(2)})"/>`;
    });
    const f = s.h.freezing_level_height?.[j];
    if (f != null) fz.push(`${fz.length ? 'L' : 'M'}${(X(j) + w / n / 2).toFixed(1)},${Y(f * FT - s.elev * FT).toFixed(1)}`);
  }
  o += '</g>';
  if (fz.length) o += `<path d="${fz.join('')}" fill="none" stroke="var(--ice)" stroke-width="1.4" stroke-dasharray="4 3"/>`;
  for (let j = 0; j < n; j++) if (isConvective(s.h.weather_code?.[j], s.h.cape?.[j], s.h.precipitation?.[j])) o += `<rect x="${X(j)}" y="${t + h - 3}" width="${w / n}" height="3" fill="var(--ts)"/>`;
  // Wind barbs every 6 hours at four heights.
  for (let j = 3; j < n; j += 6) {
    const lv = levelsAt(s, j);
    [2000, 5000, 10000, 18000].forEach(ft => {
      const L = lv.reduce((a, c) => Math.abs(c.agl * FT - ft) < Math.abs(a.agl * FT - ft) ? c : a, lv[0] || { agl: -1e9 });
      if (!L || L.ws == null || Math.abs(L.agl * FT - ft) > ft * 0.4) return;
      o += `<g transform="translate(${X(j + 0.5)},${Y(L.agl * FT)}) scale(.55)">${barb(L.wd, L.ws, 'var(--ink)', 40).replace(/<svg[^>]*>|<\/svg>/g, '')}</g>`;
    });
  }
  o += '</g>';
  o += `<line x1="${X(st.idx + 0.5)}" x2="${X(st.idx + 0.5)}" y1="${t}" y2="${t + h}" stroke="var(--sel)" stroke-width="1.2"/>`;
  st.times.forEach((tt, j) => {
    const d = new Date(tt * 1000), hh = +fHour.format(d).slice(0, 2);
    if (hh === 0) o += `<text x="${X(j)}" y="${Hd - 6}">${esc(fDay.format(d))}</text>`;
    else if (hh === 12) o += `<text x="${X(j)}" y="${Hd - 6}" text-anchor="middle">12</text>`;
  });
  svg.innerHTML = o;
}

