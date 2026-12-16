// Side panel for the selected station: real reports first, then best runway, the model's
// picture for the selected hour (METAR-style string, facts, cloud profile, upper winds),
// model agreement and the 48-hour flight-category strip.
import { TABLE_LEVELS, FT, API, MODELS, THRESH } from './config.js';
import { st, actions } from './state.js';
import { $, esc, pad, fLocal, fHour } from './util.js';
import { snap, metarString, windTxt, lclFt, visHe, fl, agreement, covCode, oktas, wxCode } from './analysis.js';
import { tafLines, ageTxt, ageMin } from './metar.js';

let ro = null;
const pill = c => `<span class="pill c-${c.toLowerCase()}">${c}</span>`;
const obsWind = w => !w ? '—' : (w.dir == null ? 'VRB' : pad(w.dir, 3)) + pad(w.spd, 2) + (w.gust ? 'G' + pad(w.gust, 2) : '') + 'KT';
const ft = v => v == null ? '—' : v.toLocaleString('en-US') + ' ft';

function stationPicker(s) {
  return `<select id="stpick" class="stpick" aria-label="בחירת שדה">${st.S.map((o, k) =>
    `<option value="${k}" ${o.id === s.id ? 'selected' : ''}>${esc(o.he)} · ${esc(o.id)}</option>`).join('')}</select>`;
}

// Real METAR/TAF block, with the observation decoded and compared to the model's first hour.
function obsBlock(s) {
  if (!s.id.startsWith('LL')) return '<div class="sub">לנקודה הזו אין תחנת דיווח. התחזית למטה היא מהמודל בלבד.</div>';
  const o = st.obs && st.obs.stations[s.id];
  if (!st.obs) {
    if (!st.obsErr) return '<div class="sub">טוען דיווחים…</div>';
    return `<div class="sub">הדיווחים האמיתיים עדיין לא זמינים לאתר. אפשר לראות אותם ב-<a href="${esc(API.metarPage(s.id))}" target="_blank" rel="noopener">aviationweather.gov</a>.</div>`;
  }
  if (!o || (!o.latest && !o.taf)) return `<div class="sub">השדה הזה לא פרסם METAR ב-3 השעות האחרונות. <a href="${esc(API.metarPage(s.id))}" target="_blank" rel="noopener">לבדיקה באתר המקור</a>.</div>`;
  let h = '';
  const m = o.latest;
  if (m) {
    const age = ageMin(m.time || m.obsT), stale = age != null && age > 90;
    const model = snap(s, 0);
    h += `<div class="obs-hd">${pill(m.cat)}<span class="sub ${stale ? 'warn' : ''}">METAR ${esc(ageTxt(m.time || m.obsT))}${stale ? ' · ישן' : ''}</span></div>
      <div class="metar">${esc(m.raw)}</div>
      <div class="obs-dec">
        <span>רוח <b class="code">${obsWind(m.wind)}</b></span>
        <span>ראות <b>${visHe(m.visM)}</b></span>
        <span>תקרה <b class="code">${m.ceilFt != null ? ft(m.ceilFt) : m.cavok ? 'CAVOK' : 'אין'}</b></span>
        <span>טמפ' <b>${m.t ?? '—'}° / ${m.td ?? '—'}°</b></span>
        <span>QNH <b class="code">${m.qnh ?? '—'}</b></span>
      </div>
      <div class="sub cmp">המודל לשעה הזו: ${pill(model.cat)} רוח <span class="code">${windTxt(model.d, model.sp, model.g)}</span>${model.qnh ? `, <span class="code">Q${model.qnh}</span>` : ''}${m.cat !== model.cat ? ' · <b class="warn">המודל שונה מהמציאות, תן משקל לדיווח</b>' : ''}</div>`;
  }
  if (o.taf) h += `<div class="lbl">TAF</div><div class="metar taf">${tafLines(o.taf).map(esc).join('<br>')}</div>`;
  return h;
}

function runwayBlock(s, x) {
  if (!s.rwy.length) return '';
  const r = x.rwy;
  if (!r) return '';
  if (r.calm) return `<div class="rwy"><b>מסלולים ${esc(r.rwy)}</b><span class="sub">רוח חלשה, כל מסלול אפשרי</span></div>`;
  const warn = r.cross >= THRESH.xwindKt || (r.gustCross ?? 0) >= THRESH.xwindKt + 5 || (r.tail && -r.head > THRESH.tailwindKt);
  return `<div class="rwy ${warn ? 'warn-box' : ''}">
    <div><span class="sub">מסלול מיטבי</span><b class="code big">RWY ${esc(r.end)}</b></div>
    <div><span class="sub">${r.tail ? 'רוח גב' : 'רוח פנים'}</span><b class="code">${Math.abs(r.head)} kt</b></div>
    <div><span class="sub">רוח צד</span><b class="code">${r.cross} kt${r.gustCross != null ? ` <small>(משבים ${r.gustCross})</small>` : ''}</b></div>
  </div>`;
}

function upperWinds(s, i, x) {
  const lv = x.lv;
  return TABLE_LEVELS.map(p => {
    const k = lv.findIndex(l => l.p === p);
    if (k < 0) return '';
    const l = lv[k], f = Math.round(l.gh * FT / 100);
    // Shear to the next level up, kt per 1000 ft.
    let sh = '';
    const n = lv[k + 1];
    if (n && n.ws != null && l.ws != null) {
      const r = d => d * Math.PI / 180;
      const du = -n.ws * Math.sin(r(n.wd)) + l.ws * Math.sin(r(l.wd)), dv = -n.ws * Math.cos(r(n.wd)) + l.ws * Math.cos(r(l.wd));
      const v = Math.hypot(du, dv) / ((n.gh - l.gh) * FT / 1000);
      sh = `<span class="${v >= THRESH.turb.sevKtPer1000 ? 'bad' : v >= THRESH.turb.modKtPer1000 ? 'warn' : ''}">${v.toFixed(1)}</span>`;
    }
    return `<tr><td>${p}</td><td class="code">${f < 180 ? (f * 100).toLocaleString('en-US') + ' ft' : 'FL' + pad(f, 3)}</td>` +
      `<td class="code">${windTxt(l.wd, l.ws, null)}</td><td class="code">${l.t != null ? Math.round(l.t) + '°' : '—'}</td><td class="code">${sh}</td></tr>`;
  }).join('');
}

function factsBlock(s, x, t) {
  const lcl = lclFt(x.t, x.td);
  const sun = s.sun && s.sun.find(d => t >= d.rise - 43200 && t < d.set + 43200);
  const fact = (label, val, cls = '') => `<div class="${cls}"><span>${label}</span><b>${val}</b></div>`;
  return `<div class="facts">
    ${fact('שכבות (בסיס–פסגה מעל הקרקע)', `<span class="code">${x.L.length ? x.L.map(l => `${l.cov} ${l.baseFt}–${l.topFt} ${l.type}`).join('<br>') : 'SKC'}</span>`, 'wide')}
    ${fact('ראות', visHe(x.vis) + (x.vis == null ? '' : ''))}
    ${fact('רוח קרקע', `<span class="code">${windTxt(x.d, x.sp, x.g)}</span>`)}
    ${fact('טמפ\' / טל / לחות', `${x.t != null ? Math.round(x.t) : '—'}° / ${x.td != null ? Math.round(x.td) : '—'}° / ${x.rh != null ? Math.round(x.rh) + '%' : '—'}`)}
    ${fact('QNH', `<span class="code">${x.qnh ?? '—'}</span>`)}
    ${fact('גובה צפיפות', `<span class="code">${x.da ? ft(x.da.da) : '—'}</span>`, x.da && x.da.da - s.elev * FT > 2000 ? 'warn-box' : '')}
    ${fact('גובה קיפאון', `<span class="code">${x.fz != null ? ft(Math.round(x.fz * FT / 100) * 100) : '—'}</span>`)}
    ${fact('בסיס ענן קונבקטיבי משוער', `<span class="code">${lcl != null ? lcl + ' ft AGL' : '—'}</span>`)}
    ${fact('אי-יציבות (CAPE)', x.cape != null ? Math.round(x.cape) + ' J/kg' : '—', (x.cape ?? 0) >= 800 ? 'warn-box' : '')}
    ${fact('משקעים בשעה', x.pr != null ? x.pr.toFixed(1) + ' מ"מ' : '—')}
    ${fact('סיכון התקרחות בענן', `<span class="code">${x.ice || 'לא צפוי'}</span>`, x.ice ? 'warn-box' : '')}
    ${fact('מערבולות (מגזירת רוח)', x.shear.turb ? `<span class="code">${x.shear.turb.sev === 'SEV' ? 'חזקות' : 'בינוניות'} ${fl(x.shear.turb.from)}–${fl(x.shear.turb.to)}</span>` : 'לא צפויות', x.shear.turb ? 'warn-box' : '')}
    ${fact('גזירת רוח נמוכה', x.shear.llws ? `<span class="code">${x.shear.llws.kt} kt עד ${x.shear.llws.aglFt} ft</span>` : 'לא צפויה', x.shear.llws ? 'warn-box' : '')}
    ${fact('סיכון ערפל', x.fog ? 'קיים' : 'נמוך', x.fog ? 'warn-box' : '')}
    ${fact('אבק', x.dust != null ? Math.round(x.dust) + ' µg/m³' : 'לא זמין', (x.dust ?? 0) >= 300 ? 'warn-box' : '')}
    ${fact('זריחה / שקיעה', sun ? `<span class="code">${fHour.format(new Date(sun.rise * 1000))} / ${fHour.format(new Date(sun.set * 1000))}</span>` : '—')}
  </div>`;
}

// Agreement between ECMWF, GFS and ICON for this station.
function modelsBlock(s, i) {
  const m = st.models[s.id];
  if (!m || m.loading) return '<div class="sub">טוען השוואת מודלים…</div>';
  if (m.error) return '<div class="sub">השוואת המודלים לא נטענה. נסה שוב ברענון.</div>';
  const a = agreement(m.data, i);
  const lvl = { high: ['הסכמה גבוהה', 'ok'], mid: ['הסכמה חלקית', 'warn'], low: ['הסכמה נמוכה, התחזית לא ודאית', 'bad'] }[a.level];
  const rows = MODELS.map(md => {
    const h = m.data[md.id] || {};
    const v = k => h[k]?.[i];
    const cells = st.times.map((tt, j) => {
      const lo = h.cloud_cover_low?.[j], wc = h.weather_code?.[j] ?? 0, pr = h.precipitation?.[j] ?? 0;
      const b = lo == null ? 'na' : 'b' + Math.min(4, (o => o >= 8 ? 4 : o >= 5 ? 3 : o >= 3 ? 2 : o >= 1 ? 1 : 0)(oktas(lo)));
      return `<i class="${b} ${wc >= 95 ? 'ts' : pr >= 0.3 ? 'ra' : ''} ${j === i ? 'cur' : ''}" data-j="${j}"></i>`;
    }).join('');
    return { md, v, cells };
  });
  return `<div class="agree ${lvl[1]}">${lvl[0]}<small>פער עננות נמוכה ${a.cloudSpread != null ? Math.round(a.cloudSpread) + '%' : '—'} · פער משבים ${a.gustSpread != null ? Math.round(a.gustSpread) + ' kt' : '—'}${a.tsVotes ? ` · סופת רעמים ב-${a.tsVotes} מתוך ${a.n}` : ''}</small></div>
    <table class="mtab"><thead><tr><th>מודל</th><th>עננות נמוכה/בינונית</th><th>רוח</th><th>משקעים</th><th>ראות</th></tr></thead><tbody>
    ${rows.map(({ md, v }) => `<tr><td>${md.name}</td><td class="code">${v('cloud_cover_low') != null ? `${covCode(oktas(v('cloud_cover_low')))} ${Math.round(v('cloud_cover_low'))}% / ${Math.round(v('cloud_cover_mid') ?? 0)}%` : '—'}</td>` +
      `<td class="code">${windTxt(v('wind_direction_10m') ?? null, v('wind_speed_10m') ?? null, v('wind_gusts_10m') ?? null)}</td>` +
      `<td class="code">${v('precipitation') != null ? v('precipitation').toFixed(1) + (wxCode(v('weather_code'), v('precipitation')) ? ' ' + wxCode(v('weather_code'), v('precipitation')) : '') : '—'}</td>` +
      `<td class="code">${v('visibility') != null ? visHe(v('visibility')) : '—'}</td></tr>`).join('')}
    </tbody></table>
    <div class="lbl">עננות נמוכה לפי מודל, 48 שעות (אדום: סופת רעמים, כחול: גשם)</div>
    ${rows.map(({ md, cells }) => `<div class="mrow"><span>${md.name}</span><div class="mstrip" data-strip>${cells}</div></div>`).join('')}`;
}

export function renderPanel() {
  const p = $('panel');
  if (st.sel == null || !st.loaded || !st.S[st.sel]) {
    p.innerHTML = '<p class="sub">בחר שדה במפה או בלוח השדות כדי לראות דיווחים, מסלול מיטבי, פרופיל עננים, רוחות בגובה והשוואת מודלים.</p>';
    return;
  }
  const s = st.S[st.sel], i = st.idx, x = snap(s, i), t = st.times[i];
  const strip = st.times.map((tt, j) => {
    const c = snap(s, j);
    return `<i class="c-${c.cat.toLowerCase()} ${c.night ? 'night' : ''} ${j === i ? 'cur' : ''}" data-j="${j}" title="${esc(fLocal.format(new Date(tt * 1000)))} · ${c.cat}"></i>`;
  }).join('');
  p.innerHTML = `
  <div class="p-hd">${stationPicker(s)}${pill(x.cat)}</div>
  <div class="sub">גובה שטח ${Math.round(s.elev * FT)} ft · ${s.rwy.length ? 'מסלולים ' + s.rwy.map(r => r[0]).join(', ') : 'ללא מסלול'}</div>
  <h3 class="h-obs">דיווח אמיתי עכשיו</h3>
  ${obsBlock(s)}
  <h3 class="h-model">תחזית מודל · <span class="sub">${esc(fLocal.format(new Date(t * 1000)))}${x.night ? ' · לילה' : ''}</span></h3>
  ${runwayBlock(s, x)}
  <div class="metar model-metar">${esc(metarString(s, i, t, x))}</div>
  ${factsBlock(s, x, t)}
  <div class="lbl">פרופיל עננים, גובה מעל פני הים</div>
  <div class="fig" id="prof"><svg role="img" aria-label="פרופיל עננים אנכי"></svg></div>
  <div class="lbl">רוחות בגובה (גזירה בקשרים ל-1000 רגל עד המפלס הבא)</div>
  <table><thead><tr><th>hPa</th><th>גובה</th><th>רוח</th><th>טמפ'</th><th>גזירה</th></tr></thead><tbody>${upperWinds(s, i, x)}</tbody></table>
  <h3>השוואת מודלים</h3>
  ${modelsBlock(s, i)}
  <div class="lbl">קטגוריית טיסה לפי המודל, 48 שעות (מוצלל: לילה)</div>
  <div class="strip" id="strip" data-strip>${strip}</div>
  <div class="strip-t"><span>${esc(fHour.format(new Date(st.times[0] * 1000)))}</span><span>+24h</span><span>+48h</span></div>`;
  p.querySelectorAll('[data-strip]').forEach(el => { el.onclick = e => { const j = e.target.dataset.j; if (j != null) actions.setIdx(+j); }; });
  $('stpick').onchange = e => actions.select(+e.target.value, { quiet: true });
  const fig = $('prof'), svg = fig.querySelector('svg');
  if (ro) ro.disconnect();
  ro = new ResizeObserver(() => drawProfile(svg, s, x.lv, x, i));
  ro.observe(fig);
}

// Vertical cloud profile. Altitude axis is square-root scaled up to 40,000 ft AMSL.
function drawProfile(svg, s, lv, x, i) {
  const W = svg.clientWidth, H = svg.clientHeight;
  if (!W || !H) return;
  const MAX = 40000, top = 12, bot = H - 12, y = a => top + (bot - top) * (1 - Math.sqrt(Math.max(0, a) / MAX));
  const ax = 56, bw = Math.max(60, W * 0.30), lx = ax + bw + 10, wx = W - 8;
  let o = '';
  [1000, 3000, 5000, 10000, 18000, 25000, 35000].forEach(a => {
    const yy = y(a);
    o += `<line class="pf-grid" x1="${ax}" x2="${W}" y1="${yy}" y2="${yy}"/><text class="pf-ax" x="${ax - 6}" y="${yy + 4}" text-anchor="end">${a < 18000 ? (a / 1000) + 'k' : 'FL' + a / 100}</text>`;
  });
  const ef = s.elev * FT;
  o += `<rect class="pf-ground" x="${ax}" y="${y(ef)}" width="${W - ax}" height="${bot - y(ef) + 12}"/>`;
  // Turbulence band from wind shear.
  if (x.shear.turb) {
    const y1 = y(x.shear.turb.to * FT), y2 = y(x.shear.turb.from * FT);
    o += `<rect class="pf-turb ${x.shear.turb.sev === 'SEV' ? 'sev' : ''}" x="${ax}" y="${y1}" width="${W - ax}" height="${Math.max(2, y2 - y1)}"/><text class="pf-turbt" x="${ax + 4}" y="${y1 + 12}">TURB ${x.shear.turb.sev}</text>`;
  }
  lv.forEach((l, k) => {
    if (l.cc < 5) return;
    const a = l.gh * FT, up = k < lv.length - 1 ? lv[k + 1].gh * FT : a * 1.15, dn = k > 0 ? lv[k - 1].gh * FT : ef;
    const y1 = y((a + up) / 2), y2 = y((a + dn) / 2), w = bw * l.cc / 100;
    o += `<rect class="pf-cloud" x="${ax + 2}" y="${y1}" width="${w}" height="${Math.max(2, y2 - y1 - 1)}" rx="3" fill-opacity="${0.25 + 0.6 * l.cc / 100}"/>`;
  });
  let last = -99;
  x.L.forEach(l => {
    let yy = y(l.baseFt + ef) + 4;
    if (yy > last - 14 && last > 0) yy = last - 14;
    last = yy;
    o += `<text class="pf-lbl ${l.type === 'CB' ? 'cb' : ''}" x="${lx}" y="${yy}">${l.cov}${pad(l.baseFt / 100, 3)} ${l.type}</text>`;
  });
  if (x.fz != null) {
    const yy = y(x.fz * FT);
    o += `<line class="pf-fz" x1="${ax}" x2="${W}" y1="${yy}" y2="${yy}"/><text class="pf-fzt" x="${W - 70}" y="${yy - 4}" text-anchor="end">0°C</text>`;
  }
  const wl = [[ef + 33, x.d, x.sp]].concat(lv.filter(l => TABLE_LEVELS.includes(l.p)).map(l => [l.gh * FT, l.wd, l.ws]));
  wl.forEach(([a, d, sp]) => {
    if (a == null || isNaN(a) || a < ef || d == null || sp == null) return;
    const yy = y(a);
    o += `<g transform="translate(${wx - 46},${yy}) rotate(${(d + 180) % 360})"><path class="pf-arrow" d="M0 7V-7M0-7l-3.5 4M0-7l3.5 4"/></g><text class="pf-ws" x="${wx}" y="${yy + 4}" text-anchor="end">${Math.round(sp)}kt</text>`;
  });
  svg.innerHTML = o;
}

