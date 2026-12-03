// Side panel for the selected station: METAR-style string, cloud profile, facts,
// upper winds, 48-hour flight-category strip and real METAR/TAF.
import { WIND_LEVELS, FT, API } from './config.js';
import { st, actions } from './state.js';
import { $, esc, pad, fLocal, fHour } from './util.js';
import { snap, levelsAt, icingAt, lclFt, metarString, windTxt } from './analysis.js';

let ro = null;

function upperWinds(s, i) {
  return WIND_LEVELS.map(p => {
    const gh = s.h[`geopotential_height_${p}hPa`]?.[i];
    if (gh == null || gh <= s.elev) return '';
    const fl = Math.round(gh * FT / 100);
    const tmp = s.h[`temperature_${p}hPa`]?.[i];
    return `<tr><td>${p} hPa</td><td class="code">${fl < 180 ? pad(fl * 100, 5).replace(/^0+/, '') + ' ft' : 'FL' + pad(fl, 3)}</td>` +
      `<td class="code">${windTxt(s.h[`wind_direction_${p}hPa`]?.[i] ?? null, s.h[`wind_speed_${p}hPa`]?.[i] ?? null, null)}</td>` +
      `<td class="code">${tmp != null ? Math.round(tmp) + '°' : '—'}</td></tr>`;
  }).join('');
}

function obsBlock(s) {
  if (!s.id.startsWith('LL')) return '<div class="sub">אין לנקודה הזו דיווח METAR.</div>';
  const ob = st.obs[s.id] || {};
  if (ob.metar || ob.taf) return `${ob.metar ? `<div class="metar">${esc(ob.metar)}</div>` : ''}${ob.taf ? `<div class="metar">${esc(ob.taf)}</div>` : ''}`;
  if (st.obsOK) return '<div class="sub">אין דיווח אחרון לתחנה הזו.</div>';
  return `<div class="sub">הדפדפן לא הצליח להביא דיווחים אמיתיים. אפשר לראות אותם ב-<a href="${esc(API.metarPage(s.id))}" target="_blank" rel="noopener">aviationweather.gov</a>.</div>`;
}

export function renderPanel() {
  const p = $('panel');
  if (st.sel == null || !st.loaded || !st.S[st.sel]) {
    p.innerHTML = '<p class="sub">בחר תחנה במפה כדי לראות פרופיל עננים, רוחות בגובה ודיווחים.</p>';
    return;
  }
  const s = st.S[st.sel], i = st.idx, x = snap(s, i), t = st.times[i];
  const lcl = lclFt(x.t, x.td), ice = icingAt(s, i), lv = levelsAt(s, i);
  const strip = st.times.map((tt, j) => {
    const c = snap(s, j).cat;
    return `<i class="c-${c.toLowerCase()} ${j === i ? 'cur' : ''}" data-j="${j}" title="${esc(fLocal.format(new Date(tt * 1000)))} · ${c}"></i>`;
  }).join('');
  p.innerHTML = `
  <h2>${esc(s.he)} <span class="code sub">${esc(s.id)}</span></h2>
  <div class="sub">גובה שטח ${Math.round(s.elev * FT)} ft · <span class="pill c-${x.cat.toLowerCase()}">${x.cat}</span></div>
  <div class="lbl">מחרוזת בסגנון METAR, מחושבת מהמודל</div>
  <div class="metar">${esc(metarString(s, i, t, x))}</div>
  <div class="lbl">פרופיל עננים, גובה מעל פני הים</div>
  <div class="fig" id="prof"><svg role="img" aria-label="פרופיל עננים אנכי"></svg></div>
  <div class="facts">
    <div><span>שכבות (בסיס–פסגה מעל הקרקע)</span><b class="code">${x.L.length ? x.L.map(l => `${l.cov} ${l.baseFt}–${l.topFt} ${l.type}`).join('<br>') : 'SKC'}</b></div>
    <div><span>ראות</span><b>${x.vis == null ? 'לא זמין' : x.vis >= 10000 ? '10 ק"מ ומעלה' : (x.vis / 1000).toFixed(1) + ' ק"מ'}</b></div>
    <div><span>רוח קרקע</span><b class="code">${windTxt(x.d, x.sp, x.g)}</b></div>
    <div><span>טמפרטורה / נקודת טל</span><b>${x.t != null ? Math.round(x.t) : '—'}° / ${x.td != null ? Math.round(x.td) : '—'}°</b></div>
    <div><span>גובה קיפאון</span><b class="code">${x.fz != null ? Math.round(x.fz * FT / 100) * 100 + ' ft' : '—'}</b></div>
    <div><span>בסיס ענן קונבקטיבי משוער</span><b class="code">${lcl != null ? lcl + ' ft AGL' : '—'}</b></div>
    <div><span>אי-יציבות (CAPE)</span><b>${x.cape != null ? Math.round(x.cape) + ' J/kg' : '—'}</b></div>
    <div><span>משקעים בשעה</span><b>${x.pr != null ? x.pr.toFixed(1) + ' מ"מ' : '—'}</b></div>
    <div><span>סיכון התקרחות בענן</span><b class="code">${ice || 'לא צפוי'}</b></div>
    <div><span>אבק</span><b>${x.dust != null ? Math.round(x.dust) + ' µg/m³' : 'לא זמין'}</b></div>
  </div>
  <div class="lbl">רוחות בגובה</div>
  <table><thead><tr><th>מפלס</th><th>גובה</th><th>רוח</th><th>טמפ'</th></tr></thead><tbody>${upperWinds(s, i)}</tbody></table>
  <div class="lbl">קטגוריית טיסה ב-48 השעות הקרובות</div>
  <div class="strip" id="strip">${strip}</div>
  <div class="strip-t"><span>${esc(fHour.format(new Date(st.times[0] * 1000)))}</span><span>+24h</span><span>+48h</span></div>
  <div class="lbl">דיווחים אמיתיים (METAR/TAF)</div>${obsBlock(s)}`;
  $('strip').onclick = e => { const j = e.target.dataset.j; if (j != null) actions.setIdx(+j); };
  const fig = $('prof'), svg = fig.querySelector('svg');
  if (ro) ro.disconnect();
  ro = new ResizeObserver(() => drawProfile(svg, s, lv, x, i));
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
  const wl = [[ef + 33, x.d, x.sp]].concat(WIND_LEVELS.map(p => [
    (s.h[`geopotential_height_${p}hPa`]?.[i] ?? NaN) * FT, s.h[`wind_direction_${p}hPa`]?.[i], s.h[`wind_speed_${p}hPa`]?.[i]]));
  wl.forEach(([a, d, sp]) => {
    if (a == null || isNaN(a) || a < ef || d == null || sp == null) return;
    const yy = y(a);
    o += `<g transform="translate(${wx - 46},${yy}) rotate(${(d + 180) % 360})"><path class="pf-arrow" d="M0 7V-7M0-7l-3.5 4M0-7l3.5 4"/></g><text class="pf-ws" x="${wx}" y="${yy + 4}" text-anchor="end">${Math.round(sp)}kt</text>`;
  });
  svg.innerHTML = o;
}
