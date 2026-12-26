// Pure weather analysis: cloud layers, coverage, cloud type, ceiling, flight category, icing,
// turbulence and wind shear, runway wind components, density altitude, night, METAR-style
// string, model agreement and significant events.
import { LEVELS, FT, THRESH as T, EVT, CATS } from './config.js';
import { pad, zt } from './util.js';

export const oktas = c => c == null ? 0 : Math.round(c / T.oktaPct);
export const covCode = o => o >= 8 ? 'OVC' : o >= 5 ? 'BKN' : o >= 3 ? 'SCT' : o >= 1 ? 'FEW' : 'SKC';
const rad = d => d * Math.PI / 180;
// Wind (from direction, speed) -> vector components.
const uv = (d, s) => [-s * Math.sin(rad(d)), -s * Math.cos(rad(d))];

// Pressure levels above the station, with height above ground (m) and wind.
export function levelsAt(s, i) {
  const out = [];
  for (const p of LEVELS) {
    const gh = s.h[`geopotential_height_${p}hPa`]?.[i], cc = s.h[`cloud_cover_${p}hPa`]?.[i], t = s.h[`temperature_${p}hPa`]?.[i];
    if (gh == null || cc == null || gh <= s.elev + T.levelClearanceM) continue;
    out.push({ p, gh, agl: gh - s.elev, cc, t, ws: s.h[`wind_speed_${p}hPa`]?.[i] ?? null, wd: s.h[`wind_direction_${p}hPa`]?.[i] ?? null });
  }
  return out;
}

// Thunderstorm / CB conditions at one hour.
export const isConvective = (wc, cape, pr) =>
  (wc ?? 0) >= T.cb.wcMin || ((cape ?? 0) >= T.cb.capeMin && (pr ?? 0) >= T.cb.precipMin);

const isTowering = (wc, cape, pr) =>
  ((wc ?? 0) >= T.tcu.wcMin && (wc ?? 0) <= T.tcu.wcMax) || ((cape ?? 0) >= T.tcu.capeMin && (pr ?? 0) >= T.tcu.precipMin);

// Cloud layers (base/top AGL, coverage, estimated type), lowest first.
export function layersAt(s, i, lv = levelsAt(s, i)) {
  const layers = [];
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
  // Cloud already at the lowest level, and that level is high (the map grid): halfway to the ground is
  // a poor guess. The spread of temperature and dew point is closer to what airfields report.
  if (layers.length && layers[0].p0 === lv[0].p && lv[0].agl > T.firstLevelM) {
    const l = lclFt(s.h.temperature_2m?.[i], s.h.dew_point_2m?.[i]);
    if (l != null) layers[0].base = Math.min(lv[0].agl, Math.max(60, l / FT));
  }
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
export const catRank = c => Math.max(0, CATS.indexOf(c));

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
export const visHe = v => v == null ? 'לא זמין' : v >= 10000 ? '10+ ק"מ' : (v / 1000).toFixed(v < 5000 ? 1 : 0) + ' ק"מ';

// Is unix time t at night at this station (between sunset and sunrise)? null if unknown.
export function isNight(s, t) {
  if (!s.sun || !s.sun.length) return null;
  for (const d of s.sun) if (t >= d.rise && t < d.set) return false;
  return true;
}

// Best runway end for a wind: least crosswind, avoiding tailwind. null without runways or wind.
export function bestRunway(s, d, sp, g) {
  if (!s.rwy || !s.rwy.length || sp == null) return null;
  if (d == null || sp < 3) return { calm: true, rwy: s.rwy.map(r => r[0]).join(', ') };
  let best = null;
  for (const [name, h] of s.rwy) {
    const [a, b] = name.split('/');
    for (const [end, hdg] of [[a, h], [b, (h + 180) % 360]]) {
      const ang = rad(d - hdg), head = sp * Math.cos(ang), cross = Math.abs(sp * Math.sin(ang));
      const gx = g != null && g > sp ? Math.abs(g * Math.sin(ang)) : null;
      const score = cross + (head < 0 ? 20 - head * 2 : -0.1 * head);
      if (!best || score < best.score) best = { end, rwy: name, head: Math.round(head), cross: Math.round(cross), gustCross: gx != null ? Math.round(gx) : null, score };
    }
  }
  best.tail = best.head < 0;
  return best;
}

// Pressure altitude and density altitude (ft) from QNH and temperature at the station.
export function densityAlt(elevM, qnh, t) {
  if (qnh == null || t == null) return null;
  const pa = elevM * FT + (1013.25 - qnh) * 27;
  const isa = 15 - 1.98 * pa / 1000;
  return { pa: Math.round(pa / 10) * 10, da: Math.round((pa + 118.8 * (t - isa)) / 10) * 10 };
}

// Turbulence from vertical wind shear between pressure levels, and low-level wind shear.
export function shearAt(s, i, lv = levelsAt(s, i), x = null) {
  const pts = lv.filter(l => l.ws != null && l.wd != null);
  let turb = null;
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1], b = pts[k];
    if (a.agl * FT < T.turb.minAglFt) continue;
    const [ua, va] = uv(a.wd, a.ws), [ub, vb] = uv(b.wd, b.ws);
    const kft = (b.gh - a.gh) * FT / 1000;
    if (kft <= 0) continue;
    const vws = Math.hypot(ub - ua, vb - va) / kft;
    if (!turb || vws > turb.vws) turb = { vws, from: a.gh, to: b.gh };
  }
  if (turb) turb.sev = turb.vws >= T.turb.sevKtPer1000 ? 'SEV' : turb.vws >= T.turb.modKtPer1000 ? 'MOD' : null;
  let llws = null;
  const d = x ? x.d : s.h.wind_direction_10m?.[i], sp = x ? x.sp : s.h.wind_speed_10m?.[i];
  if (d != null && sp != null) {
    const [u0, v0] = uv(d, sp);
    for (const l of pts) {
      if (l.agl * FT > T.llws.maxAglFt) break;
      const [u1, v1] = uv(l.wd, l.ws), diff = Math.hypot(u1 - u0, v1 - v0);
      if (!llws || diff > llws.kt) llws = { kt: Math.round(diff), aglFt: Math.round(l.agl * FT / 100) * 100, ws: Math.round(l.ws), wd: l.wd };
    }
  }
  return { turb: turb && turb.sev ? turb : null, maxVws: turb ? turb.vws : null, llws: llws && llws.kt >= T.llws.kt ? llws : null };
}

export const fl = h => 'FL' + pad(Math.round(h * FT / 1000) * 10, 3);
// Icing risk: cloudy levels at or below 500 hPa with temperature 0 to -15 °C, as an FL range.
export function icingAt(s, i, lv = levelsAt(s, i)) {
  const c = T.icing;
  const hits = lv.filter(l => l.p >= c.minHpa && l.cc >= c.minCover && l.t != null && l.t <= c.tMax && l.t >= c.tMin);
  if (!hits.length) return null;
  return fl(hits[0].gh) + '–' + fl(hits[hits.length - 1].gh);
}

// Estimated convective cloud base, ft AGL.
export const lclFt = (t, td) => (t != null && td != null) ? Math.round((t - td) * T.lclFtPerC / 100) * 100 : null;

// Everything the UI needs for one station at one hour (cached per station and hour).
export function snap(s, i) {
  const c = s._c || (s._c = []);
  if (c[i]) return c[i];
  const lv = levelsAt(s, i), layers = layersAt(s, i, lv), vis = s.h.visibility?.[i] ?? null, ceil = ceilingOf(layers);
  const v = k => s.h[k]?.[i] ?? null;
  const x = {
    lv, L: layers, vis, ceil, cat: flightCat(ceil, vis),
    d: v('wind_direction_10m'), sp: v('wind_speed_10m'), g: v('wind_gusts_10m'),
    wc: v('weather_code'), pr: v('precipitation'), cape: v('cape'),
    t: v('temperature_2m'), td: v('dew_point_2m'), rh: v('relative_humidity_2m'),
    fz: v('freezing_level_height'), dust: s.dust ? s.dust[i] : null,
    qnh: v('pressure_msl') != null ? Math.floor(v('pressure_msl')) : null,
  };
  x.night = isNight(s, s._times ? s._times[i] : 0);
  x.rwy = bestRunway(s, x.d, x.sp, x.g);
  x.shear = shearAt(s, i, lv, x);
  x.ice = icingAt(s, i, lv);
  x.da = densityAlt(s.elev, x.qnh, x.t);
  x.fog = x.night && x.t != null && x.td != null && x.t - x.td <= T.fogSpreadC && (x.sp ?? 99) <= 6 && !(x.pr > 0.2);
  return (c[i] = x);
}

export function metarString(s, i, t, x = snap(s, i)) {
  const layers = x.L.length ? x.L.map(l => l.cov + pad(l.baseFt / 100, 3) + (l.type === 'CB' || l.type === 'TCU' ? l.type : '')).join(' ') : 'SKC';
  return `${s.id} ${zt(t)} ${windTxt(x.d, x.sp, x.g)} ${visTxt(x.vis)} ${wxCode(x.wc, x.pr)} ${layers} ${tTxt(x.t)}/${tTxt(x.td)}${x.qnh ? ' Q' + x.qnh : ''}`.replace(/\s+/g, ' ');
}

// Worst flight category and thunderstorm flag across all stations at each hour.
export function overview(S, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    let worst = 0, ts = false;
    S.forEach(s => { const x = snap(s, i); worst = Math.max(worst, catRank(x.cat)); ts = ts || isConvective(x.wc, x.cape, x.pr); });
    out.push({ cat: CATS[worst], ts });
  }
  return out;
}

// How well the models agree at hour i: { level: 'high'|'mid'|'low', cloudSpread, gustSpread }.
export function agreement(models, i) {
  const ids = Object.keys(models);
  const vals = k => ids.map(m => models[m][k]?.[i]).filter(v => v != null);
  const spread = a => a.length > 1 ? Math.max(...a) - Math.min(...a) : null;
  const cloud = spread(vals('cloud_cover_low')), gust = spread(vals('wind_gusts_10m'));
  const tsVotes = ids.filter(m => (models[m].weather_code?.[i] ?? 0) >= 95).length;
  const rainVotes = ids.filter(m => (models[m].precipitation?.[i] ?? 0) >= 0.3).length;
  const A = T.agree;
  let level = 'high';
  if ((cloud != null && cloud > A.cloudHigh) || (gust != null && gust > A.gustHigh) || (tsVotes && tsVotes < ids.length)) level = 'mid';
  if ((cloud != null && cloud > A.cloudLow) || (gust != null && gust > A.gustLow)) level = 'low';
  return { level, cloudSpread: cloud, gustSpread: gust, tsVotes, rainVotes, n: ids.length };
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
      if (x.fog && !(x.vis != null && x.vis < E.visM)) hit.fog = { v: -(x.t - x.td), txt: () => 'טמפ\' קרובה לנקודת הטל, רוח חלשה, לילה' };
      if ((x.g ?? 0) >= E.gustKt || (x.sp ?? 0) >= E.windKt) hit.wind = { v: Math.max(x.g ?? 0, x.sp ?? 0), txt: v => `משבים עד ${Math.round(v)} kt` };
      if (x.rwy && !x.rwy.calm && (x.rwy.cross >= T.xwindKt || (x.rwy.gustCross ?? 0) >= T.xwindKt + 5 || (x.rwy.tail && -x.rwy.head > T.tailwindKt)))
        hit.xwind = { v: Math.max(x.rwy.cross, x.rwy.gustCross ?? 0), txt: v => `עד ${Math.round(v)} kt במסלול המיטבי` };
      if (x.shear.turb) hit.turb = { v: x.shear.turb.vws, txt: v => `${x.shear.turb.sev === 'SEV' ? 'חזקות' : 'בינוניות'}, גזירה ${v.toFixed(0)} kt/1000ft, ${fl(x.shear.turb.from)}–${fl(x.shear.turb.to)}` };
      if (x.shear.llws) hit.llws = { v: x.shear.llws.kt, txt: v => `${Math.round(v)} kt עד ${x.shear.llws.aglFt} ft` };
      const snow = (x.wc >= 71 && x.wc <= 77) || x.wc === 85 || x.wc === 86;
      if ((x.pr ?? 0) >= E.precipMm || snow) hit.rain = { v: x.pr ?? 0, txt: v => snow ? 'שלג' : `עד ${v.toFixed(1)} מ"מ בשעה` };
      if (x.ice) hit.ice = { v: 1, txt: () => `בענן, ${x.ice}` };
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
