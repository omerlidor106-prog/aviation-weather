// Route cross-section numbers, without DOM: samples along the route with cloud cover by height,
// icing bands, freezing level, terrain, wind component, time in cloud and flight time.
import { ROUTE, FT, THRESH } from './config.js';
import { column, sample } from './grid.js';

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

// R: { pts: [[lat, lon, name]], tas, alt }, g: grid, i0: start hour index, ground(lat, lon) -> m.
export function routeProfile(R, g, i0, ground) {
  const legs = [0], samples = [], terrain = [];
  for (let k = 1; k < R.pts.length; k++) legs.push(legs[k - 1] + distNm(R.pts[k - 1], R.pts[k]));
  const dist = legs[legs.length - 1], n = Math.max(60, Math.min(240, Math.round(dist / ROUTE.sampleNm)));
  let minutes = 0, cloudMin = 0, windSum = 0, clear = Infinity, iceAt = '';
  const binFt = 250, top = Math.max(ROUTE.topFt, R.alt + 3000);
  for (let q = 0; q <= n; q++) {
    const d = dist * q / n;
    let k = 1;
    while (k < legs.length - 1 && d > legs[k]) k++;
    const a = R.pts[k - 1], b = R.pts[k], f = legs[k] > legs[k - 1] ? (d - legs[k - 1]) / (legs[k] - legs[k - 1]) : 0;
    const lat = a[0] + (b[0] - a[0]) * f, lon = a[1] + (b[1] - a[1]) * f, crs = course(a, b);
    const i = Math.min(g.n - 1, i0 + Math.floor(minutes / 60));
    const c = column(g, i, lat, lon), gm = ground(lat, lon) * FT;
    terrain.push([d, gm]);
    clear = Math.min(clear, R.alt - gm);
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
    // At cruise altitude: wind along the track, cloud and icing.
    const ws = atFt(pts, R.alt, 'ws'), wd = atFt(pts, R.alt, 'wd');
    const tail = Number.isNaN(ws) ? 0 : -ws * Math.cos(rad(wd - crs));
    const bin = bins.find(([f0, f1]) => R.alt >= f0 && R.alt < f1);
    const inCloud = bin && bin[2] >= 60;
    if (q < n) {
      const seg = dist / n, gs = Math.max(30, R.tas + tail), m = seg / gs * 60;
      minutes += m; windSum += tail * m;
      if (inCloud) cloudMin += m;
      if (!iceAt && ice.some(([f0, f1]) => R.alt >= f0 && R.alt < f1)) iceAt = R.pts[k - 1][2] ? `אחרי ${R.pts[k - 1][2]}` : `ב-${Math.round(d)} nm`;
    }
    const cb = c.levels.some(L => L.cc >= 80) && (g.data.cape ? sampleCape(g, i, lat, lon) >= 800 : false);
    samples.push({ d, bins, ice, frz: c.frzFt, cb });
  }
  return { dist, legs, samples, terrain, minutes, cloudMin, windKt: minutes ? windSum / minutes : 0, clear, iceAt };
}

const sampleCape = (g, i, lat, lon) => sample(g, 'cape', i, lat, lon);
