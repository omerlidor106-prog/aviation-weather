// The 3D cloud volume: cloud cover from the forecast grid stacked by height, as bytes ready for
// a 3D texture. Pure, no DOM, so it can be tested.
import { FT, THRESH } from './config.js';
import { raw, stdHeightM, cloudLevels } from './grid.js';
import { cubic } from './contour.js';

const up = 3; // points added between grid points

const refine = (v, ny, nx) => cubic(v, ny, nx, up);

// Returns { data, w, h, d }: two bytes per cell (cloud cover, thunderstorm), x to the east,
// y to the north, z up from sea level to topM.
export function cloudVolume(g, i, nz, topM) {
  const { ny, nx } = g.G, conv = new Float32Array(g.N), low = new Float32Array(g.N), lcl = new Float32Array(g.N);
  const wc = raw(g, 'weather_code', i), cape = raw(g, 'cape', i), pr = raw(g, 'precipitation', i), cl = raw(g, 'cloud_cover_low', i);
  const t2 = raw(g, 'temperature_2m', i), td = raw(g, 'dew_point_2m', i);
  for (let q = 0; q < g.N; q++) {
    conv[q] = (wc?.[q] >= THRESH.cb.wcMin || (cape?.[q] >= THRESH.cb.capeMin && pr?.[q] >= THRESH.cb.precipMin)) ? 100 : 0;
    low[q] = cl?.[q] ?? 0;
    const s = t2 && td ? t2[q] - td[q] : NaN;
    lcl[q] = (Number.isNaN(s) ? 450 : Math.max(60, s * THRESH.lclFtPerC / FT)) + g.elev[q];
  }
  const levels = cloudLevels(g).map(p => ({ m: stdHeightM(p), c: raw(g, `cloud_cover_${p}hPa`, i) })).filter(l => l.c).map(l => ({ m: l.m, ...refine(l.c, ny, nx) }));
  const C = refine(conv, ny, nx), Lo = refine(low, ny, nx), w = C.nx, h = C.ny, data = new Uint8Array(w * h * nz * 2);
  // Cloud base is a height, not a percentage: plain bilinear is enough.
  const baseAt = (J, I) => { const y = Math.min(ny - 1.001, J / up), x = Math.min(nx - 1.001, I / up), a = Math.floor(y), b = Math.floor(x), fy = y - a, fx = x - b, p = a * nx + b; return (lcl[p] * (1 - fx) + lcl[p + 1] * fx) * (1 - fy) + (lcl[p + nx] * (1 - fx) + lcl[p + nx + 1] * fx) * fy; };
  for (let z = 0; z < nz; z++) {
    const m = (z + 0.5) / nz * topM;
    let k = 0;
    while (k < levels.length && levels[k].m < m) k++;
    const A = levels[k - 1], B = levels[k];
    for (let J = 0; J < h; J++) for (let I = 0; I < w; I++) {
      const q = J * w + I;
      let c;
      if (!A) c = m >= baseAt(J, I) ? Lo.v[q] : 0;               // below the lowest level: low cloud from its base
      else if (!B) c = A.v[q] * Math.max(0, 1 - (m - A.m) / 1200); // fades out above the highest level
      else { const t = (m - A.m) / (B.m - A.m); c = A.v[q] * (1 - t) + B.v[q] * t; }
      const o = (z * h * w + q) * 2;
      data[o] = Math.round(c * 2.55); data[o + 1] = Math.round(C.v[q] * 2.55);
    }
  }
  return { data, w, h, d: nz };
}
