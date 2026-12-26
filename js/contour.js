// Lines and areas from a gridded field: smoothing (bilinear upsampling), contour lines by
// marching squares joined into chains, and the scalloped outline used on significant-weather
// charts. Pure functions, coordinates in [lat, lon].

// Upsample a ny×nx field k times with bilinear interpolation. NaN stays NaN.
export function upsample(v, ny, nx, k) {
  const NY = (ny - 1) * k + 1, NX = (nx - 1) * k + 1, out = new Float32Array(NY * NX);
  for (let J = 0; J < NY; J++) {
    const y = J / k, j = Math.min(ny - 2, Math.floor(y)), fy = y - j;
    for (let I = 0; I < NX; I++) {
      const x = I / k, i = Math.min(nx - 2, Math.floor(x)), fx = x - i;
      const a = v[j * nx + i], b = v[j * nx + i + 1], c = v[(j + 1) * nx + i], d = v[(j + 1) * nx + i + 1];
      out[J * NX + I] = (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
    }
  }
  return { v: out, ny: NY, nx: NX };
}

// The same with a smooth curve through the points (Catmull-Rom), kept inside the range of the
// values around it. Missing values count as 0. No corners or straight cell edges in the result.
export function cubic(v, ny, nx, k) {
  const NY = (ny - 1) * k + 1, NX = (nx - 1) * k + 1, out = new Float32Array(NY * NX);
  const g = (j, i) => { const y = v[Math.max(0, Math.min(ny - 1, j)) * nx + Math.max(0, Math.min(nx - 1, i))]; return Number.isNaN(y) ? 0 : y; };
  const cr = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  let lo = Infinity, hi = -Infinity;
  for (const x of v) { const y = Number.isNaN(x) ? 0 : x; lo = Math.min(lo, y); hi = Math.max(hi, y); }
  for (let J = 0; J < NY; J++) for (let I = 0; I < NX; I++) {
    const j = Math.floor(J / k), i = Math.floor(I / k), fy = J / k - j, fx = I / k - i;
    const r = d => cr(g(j + d, i - 1), g(j + d, i), g(j + d, i + 1), g(j + d, i + 2), fx);
    out[J * NX + I] = Math.max(lo, Math.min(hi, fy ? cr(r(-1), r(0), r(1), r(2), fy) : r(0)));
  }
  return { v: out, ny: NY, nx: NX };
}

// Contour lines of `level` on a field (row-major from the south-west, grid spacing `step`
// degrees from lat0/lon0). Returns chains: arrays of [lat, lon]; closed chains repeat the first point.
// With pad, the field is surrounded by `pad` so areas touching the edge close.
export function contours(v, ny, nx, geo, level, pad = null) {
  let G = { lat0: geo.lat0, lon0: geo.lon0, step: geo.step };
  if (pad != null) {
    const P = new Float32Array((ny + 2) * (nx + 2)).fill(pad);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) P[(j + 1) * (nx + 2) + i + 1] = v[j * nx + i];
    v = P; ny += 2; nx += 2; G = { lat0: geo.lat0 - geo.step, lon0: geo.lon0 - geo.step, step: geo.step };
  }
  level += Math.abs(level) * 1e-7 + 1e-9; // keep corners from landing exactly on the line
  const segs = [];
  const at = (j, i) => v[j * nx + i];
  // Point on the edge between two corners, as fractional grid coordinates [y, x].
  const lerp = (y0, x0, a, y1, x1, b) => { const t = (level - a) / (b - a); return [y0 + (y1 - y0) * t, x0 + (x1 - x0) * t]; };
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = at(j, i), b = at(j, i + 1), c = at(j + 1, i + 1), d = at(j + 1, i);
    if (Number.isNaN(a + b + c + d)) continue;
    const code = (a >= level ? 1 : 0) | (b >= level ? 2 : 0) | (c >= level ? 4 : 0) | (d >= level ? 8 : 0);
    if (code === 0 || code === 15) continue;
    const S = () => lerp(j, i, a, j, i + 1, b), E = () => lerp(j, i + 1, b, j + 1, i + 1, c),
      N = () => lerp(j + 1, i + 1, c, j + 1, i, d), W = () => lerp(j + 1, i, d, j, i, a);
    const mid = (a + b + c + d) / 4 >= level;
    switch (code) {
      case 1: case 14: segs.push([W(), S()]); break;
      case 2: case 13: segs.push([S(), E()]); break;
      case 3: case 12: segs.push([W(), E()]); break;
      case 4: case 11: segs.push([E(), N()]); break;
      case 6: case 9: segs.push([S(), N()]); break;
      case 7: case 8: segs.push([W(), N()]); break;
      case 5: if (mid) { segs.push([W(), N()], [S(), E()]); } else { segs.push([W(), S()], [E(), N()]); } break;
      case 10: if (mid) { segs.push([W(), S()], [E(), N()]); } else { segs.push([S(), E()], [W(), N()]); } break;
    }
  }
  return join(segs).map(ch => ch.map(([y, x]) => [G.lat0 + y * G.step, G.lon0 + x * G.step]));
}

// Joins segments that share end points into chains.
function join(segs) {
  const key = p => Math.round(p[0] * 1e5) + ',' + Math.round(p[1] * 1e5);
  const ends = new Map(), used = new Uint8Array(segs.length);
  segs.forEach((s, n) => { for (const p of s) { const k = key(p); (ends.get(k) || ends.set(k, []).get(k)).push(n); } });
  const next = (p, self) => (ends.get(key(p)) || []).find(n => n !== self && !used[n]);
  const chains = [];
  segs.forEach((s, n) => {
    if (used[n]) return;
    used[n] = 1;
    const ch = [s[0], s[1]];
    for (const dir of [1, 0]) {
      for (;;) {
        const tip = dir ? ch[ch.length - 1] : ch[0], m = next(tip, -1);
        if (m == null) break;
        used[m] = 1;
        const t = segs[m], other = key(t[0]) === key(tip) ? t[1] : t[0];
        dir ? ch.push(other) : ch.unshift(other);
      }
    }
    chains.push(ch);
  });
  return chains;
}

// Length of a chain in degrees (rough, for choosing where to put labels and skipping specks).
export const chainLen = ch => ch.reduce((s, p, k) => k ? s + Math.hypot(p[0] - ch[k - 1][0], (p[1] - ch[k - 1][1]) * 0.85) : 0, 0);
export const isClosed = ch => ch.length > 3 && Math.hypot(ch[0][0] - ch[ch.length - 1][0], ch[0][1] - ch[ch.length - 1][1]) < 1e-6;

// Significant-weather chart outline: small outward bumps along a closed chain. r = bump size (degrees).
export function scallop(ch, r) {
  const pts = isClosed(ch) ? ch.slice(0, -1) : ch;
  // Signed area tells which side is outside.
  let A = 0;
  pts.forEach((p, k) => { const q = pts[(k + 1) % pts.length]; A += p[1] * q[0] - q[1] * p[0]; });
  const sgn = A > 0 ? -1 : 1, out = [];
  for (let k = 0; k < pts.length; k++) {
    const a = pts[k], b = pts[(k + 1) % pts.length], dl = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!dl) continue;
    const n = Math.max(1, Math.round(dl / r)), ny = sgn * (b[1] - a[1]) / dl, nx = -sgn * (b[0] - a[0]) / dl;
    for (let q = 0; q < n; q++) {
      const p0 = [a[0] + (b[0] - a[0]) * q / n, a[1] + (b[1] - a[1]) * q / n], p1 = [a[0] + (b[0] - a[0]) * (q + 1) / n, a[1] + (b[1] - a[1]) * (q + 1) / n];
      const m = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2], rr = dl / n / 2;
      for (let s = 0; s <= 6; s++) {
        const ang = Math.PI * s / 6, c = Math.cos(ang), sn = Math.sin(ang);
        out.push([m[0] + (p0[0] - m[0]) * c + ny * rr * sn * .9, m[1] + (p0[1] - m[1]) * c + nx * rr * sn * .9]);
      }
    }
  }
  return out;
}

// Chaikin smoothing for a chain (keeps closed chains closed).
export function smooth(ch, it = 2) {
  let p = ch;
  const closed = isClosed(ch);
  for (let n = 0; n < it; n++) {
    const q = closed ? [] : [p[0]];
    for (let k = 0; k < p.length - 1; k++) {
      const a = p[k], b = p[k + 1];
      q.push([a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]);
    }
    if (closed) q.push(q[0]); else q.push(p[p.length - 1]);
    p = q;
  }
  return p;
}
