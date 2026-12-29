// Route cross-section numbers, without DOM: samples along the route with cloud cover by height,
// icing bands, freezing level, terrain, wind component, time in cloud and flight time.
import { ROUTE, FT, THRESH } from './config.js';
import { column, sample } from './grid.js';
import { isConvective } from './analysis.js';
import { judge } from './limits.js';

const isField = p => /^[A-Z]{4}$/.test(p[2] || '');
// Planned altitude of leg k (the first leg is 0): its own, or the one for the whole route.
export const legAlt = (R, k) => R.alts?.[k] ?? R.alt;

const R_NM = 3440.065, rad = d => d * Math.PI / 180;
export function distNm(a, b) {
  const dl = rad(b[0] - a[0]), dn = rad(b[1] - a[1]);
  const x = Math.sin(dl / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dn / 2) ** 2;
  return 2 * R_NM * Math.asin(Math.sqrt(x));
}
export function course(a, b) {
  const y = Math.sin(rad(b[1] - a[1])) * Math.cos(rad(b[0])), x = Math.cos(rad(a[0])) * Math.sin(rad(b[0])) - Math.sin(rad(a[0])) * Math.cos(rad(b[0])) * Math.cos(rad(b[1] - a[1]));
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

// Value at height ft (AMSL) from points [{ft, v}] sorted by height (linear, clamped to the ends).
function atFt(pts, ft, key) {
  const p = pts.filter(q => !Number.isNaN(q[key]));
  if (!p.length) return NaN;
  if (ft <= p[0].ft) return p[0][key];
  for (let k = 1; k < p.length; k++) if (ft <= p[k].ft) { const a = p[k - 1], b = p[k], t = (ft - a.ft) / (b.ft - a.ft); return a[key] + (b[key] - a[key]) * t; }
  return p[p.length - 1][key];
}

// R: { pts: [[lat, lon, name]], tas, alt, alts: [altitude of each leg, or empty], min: minutes past
// the hour at departure }, g: grid, i0: start hour index, ground(lat, lon) -> m.
// The flight climbs from an airfield at the start, changes level after each point, and descends
// to an airfield at the end (ROUTE.climbFpm).
// n: number of samples (few are enough when only the totals matter).
export function routeProfile(R, g, i0, ground, count = 0) {
  const legs = [0], samples = [], terrain = [];
  for (let k = 1; k < R.pts.length; k++) legs.push(legs[k - 1] + distNm(R.pts[k - 1], R.pts[k]));
  const dist = legs[legs.length - 1], n = count || Math.max(60, Math.min(240, Math.round(dist / ROUTE.sampleNm)));
  let minutes = 0, cloudMin = 0, windSum = 0, clear = Infinity, iceAt = '', cbMin = 0, visMin = Infinity, missing = 0, vws = 0, beyond = false, climbHit = false;
  const etas = [0], alts = R.pts.slice(1).map((_, k) => legAlt(R, k)), maxAlt = Math.max(...alts), last = R.pts.length - 1;
  const slope = ROUTE.climbFpm * 60 / R.tas, g0 = ground(R.pts[0][0], R.pts[0][1]) * FT, g1 = ground(R.pts[last][0], R.pts[last][1]) * FT;
  let level = isField(R.pts[0]) ? g0 : alts[0];
  const binFt = 250, top = Math.max(ROUTE.topFt, maxAlt + 3000);
  for (let q = 0; q <= n; q++) {
    const d = dist * q / n;
    let k = 1;
    while (k < legs.length - 1 && d > legs[k]) k++;
    const a = R.pts[k - 1], b = R.pts[k], f = legs[k] > legs[k - 1] ? (d - legs[k - 1]) / (legs[k] - legs[k - 1]) : 0;
    const lat = a[0] + (b[0] - a[0]) * f, lon = a[1] + (b[1] - a[1]) * f, crs = course(a, b);
    const i = Math.min(g.n - 1, i0 + Math.floor(((R.min || 0) + minutes) / 60));
    if (i0 + ((R.min || 0) + minutes) / 60 >= g.n) beyond = true;
    const c = column(g, i, lat, lon), gm = ground(lat, lon) * FT;
    terrain.push([d, gm]);
    const want = alts[k - 1], stepFt = q ? slope * dist / n : 0;
    level = level < want ? Math.min(want, level + stepFt) : Math.max(want, level - stepFt);
    const down = isField(R.pts[last]) ? g1 + slope * (dist - d) : Infinity, alt = Math.min(level, down);
    // Clearance counts in cruise; near an airfield the climb or descent may need to go around high ground.
    if (Math.abs(alt - want) < 1) clear = Math.min(clear, alt - gm);
    else if (d > 3 && dist - d > 3 && alt < gm) climbHit = true;
    // Profile points: low cloud from the convective base up to the first level, then the levels.
    const pts = c.levels.map(L => ({ ft: L.ft, cc: L.cc, t: L.t, ws: L.ws, wd: L.wd }));
    const lcl = !Number.isNaN(c.t2) && !Number.isNaN(c.td2) ? Math.max(200, (c.t2 - c.td2) * THRESH.lclFtPerC) + gm : null;
    const bins = [], ice = [];
    for (let f0 = 0; f0 < top; f0 += binFt) {
      const mid = f0 + binFt / 2;
      if (mid < gm) continue;
      // Below the lowest grid level only low cloud from its estimated base counts.
      const firstFt = pts[0]?.ft ?? 2500;
      const cc = mid < firstFt ? (lcl != null && mid >= lcl && !Number.isNaN(c.low) ? c.low : 0) : atFt(pts, mid, 'cc');
      const t = atFt(pts, mid, 't');
      if (!Number.isNaN(cc)) bins.push([f0, f0 + binFt, cc]);
      if (cc >= THRESH.icing.minCover && t <= THRESH.icing.tMax && t >= THRESH.icing.tMin) ice.push([f0, f0 + binFt]);
    }
    // At the altitude of the flight here: wind along the track, cloud and icing.
    const ws = atFt(pts, alt, 'ws'), wd = atFt(pts, alt, 'wd');
    const tail = Number.isNaN(ws) ? 0 : -ws * Math.cos(rad(wd - crs));
    const bin = bins.find(([f0, f1]) => alt >= f0 && alt < f1);
    const inCloud = bin && bin[2] >= 60;
    const W = pts.filter(p => !Number.isNaN(p.ws) && !Number.isNaN(p.wd)), hi = W.findIndex(p => p.ft > alt);
    if (hi > 0) {
      const uv = p => [p.ws * Math.sin(rad(p.wd)), p.ws * Math.cos(rad(p.wd))], [u0, v0] = uv(W[hi - 1]), [u1, v1] = uv(W[hi]);
      vws = Math.max(vws, Math.hypot(u1 - u0, v1 - v0) / ((W[hi].ft - W[hi - 1].ft) / 1000));
    }
    while (etas.length < legs.length - 1 && d >= legs[etas.length]) etas.push(minutes);
    if (q < n) {
      const seg = dist / n, gs = Math.max(30, R.tas + tail), m = seg / gs * 60;
      minutes += m; windSum += tail * m;
      if (inCloud) cloudMin += m;
      if (!c.levels.some(L => !Number.isNaN(L.cc))) missing++;
      const vis = sample(g, 'visibility', i, lat, lon);
      if (!Number.isNaN(vis)) visMin = Math.min(visMin, vis);
      if (!iceAt && ice.some(([f0, f1]) => alt >= f0 && alt < f1)) iceAt = R.pts[k - 1][2] ? `אחרי ${R.pts[k - 1][2]}` : `ב-${Math.round(d)} nm`;
    }
    const cb = stormNear(g, i, lat, lon);
    if (cb && q < n) cbMin++;
    samples.push({ d, bins, ice, frz: c.frzFt, cb, alt });
  }
  etas.push(minutes);
  return { dist, legs, samples, terrain, minutes, cloudMin, windKt: minutes ? windSum / minutes : 0, clear, iceAt, cb: cbMin > 0, visMin, missing: missing / n, vws, beyond, climbHit, etas, alts, maxAlt };
}

// A thunderstorm at any of the four grid points around a position (same rule as the map's CB areas).
export function stormNear(g, i, lat, lon) {
  const { lat0, lon0, step, ny, nx } = g.G, y = Math.floor((lat - lat0) / step), x = Math.floor((lon - lon0) / step);
  if (y < 0 || x < 0 || y > ny - 2 || x > nx - 2) return false;
  const at = (k, q) => g.data[k]?.[i * g.N + q];
  return [y * nx + x, y * nx + x + 1, (y + 1) * nx + x, (y + 1) * nx + x + 1].some(q => isConvective(at('weather_code', q), at('cape', q), at('precipitation', q)));
}

// Does the route (sampled) enter a polygon of [lat, lon] corners?
export function crosses(pts, poly) {
  const inside = (la, lo) => { let c = false; for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) { const [y1, x1] = poly[a], [y2, x2] = poly[b]; if ((y1 > la) !== (y2 > la) && lo < (x2 - x1) * (la - y1) / (y2 - y1) + x1) c = !c; } return c; };
  for (let k = 1; k < pts.length; k++) for (let q = 0; q <= 60; q++) if (inside(pts[k - 1][0] + (pts[k][0] - pts[k - 1][0]) * q / 60, pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * q / 60)) return true;
  return false;
}

// Every departure hour: [{ lv, why, minutes }].
export const scanDepartures = (R, g, ground, count = 36, L = undefined, extra = () => ({})) =>
  Array.from({ length: g.n }, (_, i) => { const P = routeProfile(R, g, i, ground, count); return { ...judge(P, L, extra(i, P)), minutes: P.minutes }; });

// Every cruise altitude at one hour, with the recommended one marked: the best rating, then the
// least time in cloud, then the shortest flight.
export function scanAltitudes(R, g, i0, ground, count = 36, L = undefined, extra = () => ({})) {
  const out = [];
  for (let alt = 2000; alt <= Math.max(14000, Math.round(R.alt / 1000) * 1000); alt += 1000) {
    const P = routeProfile({ ...R, alt, alts: null }, g, i0, ground, count);
    out.push({ alt, ...judge(P, L, extra(i0, P, alt)), minutes: P.minutes, windKt: P.windKt, cloudMin: P.cloudMin, ice: !!P.iceAt, clear: P.clear });
  }
  const best = out.filter(o => o.lv < 3).sort((a, b) => a.lv - b.lv || Math.round(a.cloudMin) - Math.round(b.cloudMin) || a.minutes - b.minutes)[0];
  if (best) best.best = true;
  return out;
}
