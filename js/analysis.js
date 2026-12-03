// Pure weather analysis: cloud layers, coverage, cloud type, ceiling, flight category,
// icing, wind/visibility strings, METAR-style string and significant events.
import { LEVELS, FT, THRESH as T, EVT } from './config.js';
import { pad, zt } from './util.js';

export const oktas = c => c == null ? 0 : Math.round(c / T.oktaPct);
export const covCode = o => o >= 8 ? 'OVC' : o >= 5 ? 'BKN' : o >= 3 ? 'SCT' : o >= 1 ? 'FEW' : 'SKC';

// Pressure levels above the station, with height above ground (m).
export function levelsAt(s, i) {
  const out = [];
  for (const p of LEVELS) {
    const gh = s.h[`geopotential_height_${p}hPa`]?.[i], cc = s.h[`cloud_cover_${p}hPa`]?.[i], t = s.h[`temperature_${p}hPa`]?.[i];
    if (gh == null || cc == null || gh <= s.elev + T.levelClearanceM) continue;
    out.push({ p, gh, agl: gh - s.elev, cc, t });
  }
  return out;
}

// Thunderstorm / CB conditions at one hour.
export const isConvective = (wc, cape, pr) =>
  (wc ?? 0) >= T.cb.wcMin || ((cape ?? 0) >= T.cb.capeMin && (pr ?? 0) >= T.cb.precipMin);

const isTowering = (wc, cape, pr) =>
  ((wc ?? 0) >= T.tcu.wcMin && (wc ?? 0) <= T.tcu.wcMax) || ((cape ?? 0) >= T.tcu.capeMin && (pr ?? 0) >= T.tcu.precipMin);

// Cloud layers (base/top AGL, coverage, estimated type), lowest first.
export function layersAt(s, i) {
  const lv = levelsAt(s, i), layers = [];
  let cur = null, prev = 0;
  for (const l of lv) {
    const o = oktas(l.cc);
    if (o >= 1) {
      if (!cur) cur = { base: prev + (l.agl - prev) / 2, top: l.agl, ok: o, n: 1, p0: l.p };
      else { cur.top = l.agl; cur.ok = Math.max(cur.ok, o); cur.n++; }
    } else if (cur) { layers.push(cur); cur = null; }
    prev = l.agl;
  }
  if (cur) layers.push(cur);
  const wc = s.h.weather_code?.[i] ?? 0, cape = s.h.cape?.[i] ?? 0, pr = s.h.precipitation?.[i] ?? 0;
  const conv = isConvective(wc, cape, pr), tcu = !conv && isTowering(wc, cape, pr);
  let convDone = false;
  layers.forEach(l => {
    l.baseFt = Math.max(100, Math.round(l.base * FT / 100) * 100);
    l.topFt = Math.round(l.top * FT / 100) * 100;
    l.cov = covCode(l.ok);
    const bf = l.baseFt;
    if ((conv || tcu) && !convDone && bf < T.cb.maxBaseFt) { l.type = conv ? 'CB' : 'TCU'; convDone = true; }
    else if (bf < T.lowMaxFt) l.type = (bf < T.st.maxBaseFt && l.ok >= T.st.minOktas && l.n <= T.st.maxLevels && cape < T.st.capeMax) ? 'ST' : (cape >= T.cu.capeMin ? 'CU' : 'SC');
    else if (bf < T.midMaxFt) l.type = l.ok >= T.thickOktas ? 'AS' : 'AC';
    else l.type = l.ok >= T.thickOktas ? 'CS' : 'CI';
  });
  return layers.slice(0, T.maxLayers);
}

export const ceilingOf = layers => { const c = layers.find(l => l.ok >= T.ceilingOktas); return c ? c.baseFt : null; };

export function flightCat(ceil, vis) {
  if (vis == null && ceil == null) return 'VFR';
  const v = vis == null ? 99999 : vis, c = T.cat;
  if ((ceil != null && ceil < c.lifrCeil) || v < c.lifrVis) return 'LIFR';
  if ((ceil != null && ceil < c.ifrCeil) || v < c.ifrVis) return 'IFR';
  if ((ceil != null && ceil <= c.mvfrCeil) || v < c.mvfrVis) return 'MVFR';
  return 'VFR';
}

export function windTxt(d, s, g) {
  if (s == null || d == null) return '/////KT';
  if (s < 1) return '00000KT';
  return pad(Math.round(d / 10) * 10 % 360 || 360, 3) + pad(s, 2) + (g != null && g - s >= T.gustDeltaKt ? 'G' + pad(g, 2) : '') + 'KT';
}
export const hasGust = (s, g) => g != null && s != null && g - s >= T.gustDeltaKt;

export function wxCode(wc, pr) {
  if (wc == null) return '';
  if (wc >= 96) return 'TSGR';
  if (wc >= 95) return pr >= 4 ? '+TSRA' : 'TSRA';
  if (wc >= 85) return 'SHSN';
  if (wc >= 80) return wc === 82 ? '+SHRA' : 'SHRA';
  if (wc >= 71 && wc <= 77) return 'SN';
  if (wc >= 61 && wc <= 67) return wc >= 65 ? '+RA' : wc >= 63 ? 'RA' : '-RA';
  if (wc >= 51 && wc <= 57) return 'DZ';
  if (wc === 45 || wc === 48) return 'FG';
  return '';
}

export const visTxt = v => v == null ? '////' : v >= 10000 ? '9999' : pad(Math.floor(v / 100) * 100, 4);
export const tTxt = t => t == null ? '//' : (t < 0 ? 'M' : '') + pad(Math.abs(t), 2);

// Everything the UI needs for one station at one hour.
export function snap(s, i) {
  const layers = layersAt(s, i), vis = s.h.visibility?.[i] ?? null, ceil = ceilingOf(layers);
  return {
    L: layers, vis, ceil, cat: flightCat(ceil, vis),
    d: s.h.wind_direction_10m?.[i] ?? null, sp: s.h.wind_speed_10m?.[i] ?? null, g: s.h.wind_gusts_10m?.[i] ?? null,
    wc: s.h.weather_code?.[i] ?? null, pr: s.h.precipitation?.[i] ?? null, cape: s.h.cape?.[i] ?? null,
    t: s.h.temperature_2m?.[i] ?? null, td: s.h.dew_point_2m?.[i] ?? null,
    fz: s.h.freezing_level_height?.[i] ?? null, dust: s.dust ? s.dust[i] : null,
  };
}

const fl = h => 'FL' + pad(Math.round(h * FT / 1000) * 10, 3);
// Icing risk: cloudy levels at or below 500 hPa with temperature 0 to -15 °C, as an FL range.
export function icingAt(s, i) {
  const c = T.icing;
  const hits = levelsAt(s, i).filter(l => l.p >= c.minHpa && l.cc >= c.minCover && l.t != null && l.t <= c.tMax && l.t >= c.tMin);
  if (!hits.length) return null;
  return fl(hits[0].gh) + '–' + fl(hits[hits.length - 1].gh);
}

// Estimated convective cloud base, ft AGL.
export const lclFt = (t, td) => (t != null && td != null) ? Math.round((t - td) * T.lclFtPerC / 100) * 100 : null;

export function metarString(s, i, t, x = snap(s, i)) {
  const layers = x.L.length ? x.L.map(l => l.cov + pad(l.baseFt / 100, 3) + (l.type === 'CB' || l.type === 'TCU' ? l.type : '')).join(' ') : 'SKC';
  return `${s.id} ${zt(t)} ${windTxt(x.d, x.sp, x.g)} ${visTxt(x.vis)} ${wxCode(x.wc, x.pr)} ${layers} ${tTxt(x.t)}/${tTxt(x.td)}`.replace(/\s+/g, ' ');
}

// Significant events in the first `hours` hours. Consecutive hours of one type at one station
// are merged into a window; sorted by start time, then by type order.
export function detectEvents(S, nTimes) {
  const E = T.events, n = Math.min(E.hours, nTimes), list = [], order = Object.keys(EVT);
  S.forEach((s, k) => {
    const open = {};
    const flush = ty => { if (open[ty]) { list.push(open[ty]); delete open[ty]; } };
    for (let i = 0; i < n; i++) {
      const x = snap(s, i), hit = {};
      if (isConvective(x.wc, x.cape, x.pr)) hit.ts = { v: x.cape ?? 0, txt: v => `CAPE עד ${Math.round(v)} J/kg${(x.wc ?? 0) >= E.hailWc ? ' · ברד אפשרי' : ''}` };
      if (x.ceil != null && x.ceil < E.ceilFt) hit.ceil = { v: -x.ceil, txt: v => `תקרה עד ${-v} ft` };
      if (x.vis != null && x.vis < E.visM) hit.vis = { v: -x.vis, txt: v => `ראות עד ${(-v / 1000).toFixed(1)} ק"מ` };
      if ((x.g ?? 0) >= E.gustKt || (x.sp ?? 0) >= E.windKt) hit.wind = { v: Math.max(x.g ?? 0, x.sp ?? 0), txt: v => `משבים עד ${Math.round(v)} kt` };
      const snow = (x.wc >= 71 && x.wc <= 77) || x.wc === 85 || x.wc === 86;
      if ((x.pr ?? 0) >= E.precipMm || snow) hit.rain = { v: x.pr ?? 0, txt: v => snow ? 'שלג' : `עד ${v.toFixed(1)} מ"מ בשעה` };
      const ic = icingAt(s, i);
      if (ic) hit.ice = { v: 1, txt: () => `בענן, ${ic}` };
      if ((x.dust ?? 0) >= E.dust) hit.dust = { v: x.dust, txt: v => `ריכוז עד ${Math.round(v)} µg/m³` };
      for (const ty of order) {
        if (hit[ty]) {
          if (open[ty]) {
            open[ty].end = i;
            if (hit[ty].v > open[ty].v) { open[ty].v = hit[ty].v; open[ty].txt = hit[ty].txt(hit[ty].v); }
          } else open[ty] = { k, ty, start: i, end: i, v: hit[ty].v, txt: hit[ty].txt(hit[ty].v) };
        } else flush(ty);
      }
    }
    Object.keys(open).forEach(flush);
  });
  list.sort((a, b) => a.start - b.start || order.indexOf(a.ty) - order.indexOf(b.ty));
  return list;
}
