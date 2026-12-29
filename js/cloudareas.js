// Cloud areas for the map: which cloud layer the chosen view is about at each grid point, the
// outline around every patch of cloud, and where inside it to write its heights. Pure, no DOM.
// All heights are feet above sea level.
import { FT, THRESH, CLOUDMAP as M } from './config.js';
import { contours, cubic, smooth, chainLen } from './contour.js';
import { pointClouds } from './grid.js';
import { oktas, covCode } from './analysis.js';

// Cloud layers at one grid point, lowest first: [{ b, t, ok, type }].
export function layersMsl(s, i) {
  const c = pointClouds(s, i), el = s.elev * FT, out = c.x.L.map(l => ({ b: l.baseFt + el, t: l.topFt + el, ok: l.ok, type: l.type }));
  if (c.low) {
    const cape = s.h.cape?.[i] ?? 0, b = c.low + el, lowOk = oktas(s.h.cloud_cover_low?.[i]);
    out.unshift({ b, t: Math.max(b + 1000, Math.min(b + 3000, (out[0]?.b ?? Infinity) - 500)), ok: lowOk, type: c.low < 1500 && lowOk >= 6 ? 'ST' : cape >= THRESH.cu.capeMin ? 'CU' : 'SC' });
  }
  return out;
}

// The cloud the view shows. view: alt (at altFt) | low | mid | high | all.
// Several layers in a band become one with the lowest base and highest top (n says how many).
export function pickCloud(L, view, altFt = 0) {
  let S;
  if (view === 'alt') {
    const gap = l => Math.max(0, l.b - altFt, altFt - l.t);
    S = L.filter(l => gap(l) <= M.nearFt).sort((a, b) => gap(a) - gap(b)).slice(0, 1);
  } else {
    const [lo, hi] = { low: [0, THRESH.lowMaxFt], mid: [THRESH.lowMaxFt, THRESH.midMaxFt], high: [THRESH.midMaxFt, Infinity], all: [0, Infinity] }[view];
    S = L.filter(l => l.t > lo && l.b < hi);
  }
  if (!S.length) return null;
  const main = S.reduce((a, b) => b.ok > a.ok ? b : a), cb = S.find(l => l.type === 'CB' || l.type === 'TCU');
  return { b: Math.min(...S.map(l => l.b)), t: Math.max(...S.map(l => l.t)), ok: main.ok, type: (cb || main).type, n: S.length };
}

// Clouds are drawn by the height of their base: 0 low, 1 middle, 2 high. Each has its own filling, so
// two layers over the same place are both seen.
export const bandOf = l => l.b < THRESH.lowMaxFt ? 0 : l.b < THRESH.midMaxFt ? 1 : 2;

// What to draw at one grid point: [low, middle, high], each null or { b, t, ok, type, n }, plus the
// rows for the label (every separate layer, lowest first; `off`: not the layer at the chosen altitude).
export function cloudStack(L, view, altFt = 0) {
  const out = [null, null, null];
  let rows;
  if (view === 'alt') {
    const p = pickCloud(L, 'alt', altFt);
    if (p) out[bandOf(p)] = p;
    rows = p ? L.map(l => ({ ...l, off: l.b !== p.b })) : [];
  } else {
    const at = ['low', 'mid', 'high'].indexOf(view);
    if (at >= 0) out[at] = pickCloud(L, view);
    else for (const k of [0, 1, 2]) out[k] = pickCloud(L.filter(l => bandOf(l) === k), 'all');
    rows = at < 0 ? L : L.filter(l => out[at] && l.b >= out[at].b && l.t <= out[at].t);
  }
  return { bands: out, rows: rows.map(l => ({ ...l, band: bandOf(l) })) };
}

// Closed outlines of the places where every condition holds. conds: [{ u: smoothed field, lo, hi }].
// Not smoothed again: neighbouring areas must share exactly the same edge, without gaps.
export function region(G, conds, k = 4) {
  const { ny, nx } = conds[0].u, f = new Float32Array(ny * nx).fill(Infinity);
  for (const { u, lo, hi = Infinity, scale = 1 } of conds) for (let q = 0; q < f.length; q++) f[q] = Math.min(f[q], (u.v[q] - lo) / scale, (hi - u.v[q]) / scale);
  return contours(f, ny, nx, { lat0: G.lat0, lon0: G.lon0, step: G.step / k }, 0, -1).filter(c => c.length > 3);
}

// Label rows of a group of grid points: layers found in at least half of them, typical values.
export function typicalRows(lists) {
  const by = {};
  lists.forEach(rows => { const n = [0, 0, 0]; rows.forEach(r => { const key = `${r.band}${n[r.band]++}`; (by[key] = by[key] || []).push(r); }); });
  return Object.keys(by).sort().filter(k => by[k].length * 2 >= lists.length).map(k => {
    const a = by[k], b = median(a.map(r => r.b)), type = mode(a.map(r => r.type));
    return { band: +k[0], b, t: Math.max(b + 500, median(a.map(r => r.t))), type, cov: covCode(Math.max(2, median(a.map(r => r.ok)))), off: a.filter(r => r.off).length * 2 > a.length };
  });
}

// Fills missing values from their neighbours, so colours run to the edge of a patch.
export function fillGaps(v, ny, nx) {
  let a = Float32Array.from(v);
  for (let pass = 0; pass < ny + nx && a.some(Number.isNaN); pass++) {
    const b = Float32Array.from(a);
    let any = false;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      if (!Number.isNaN(a[j * nx + i])) continue;
      let s = 0, n = 0;
      for (let y = Math.max(0, j - 1); y <= Math.min(ny - 1, j + 1); y++) for (let x = Math.max(0, i - 1); x <= Math.min(nx - 1, i + 1); x++) { const q = a[y * nx + x]; if (!Number.isNaN(q)) { s += q; n++; } }
      if (n) { b[j * nx + i] = s / n; any = true; }
    }
    a = b;
    if (!any) break;
  }
  return a;
}

const median = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const mode = a => { const c = {}; a.forEach(x => { c[x] = (c[x] || 0) + 1; }); return Object.keys(c).sort((x, y) => c[y] - c[x])[0]; };

// cover: % per grid point; picks: pickCloud() per grid point (or null); spacing: degrees between
// labels in one large patch. Returns { lines: [[lat, lon]...], labels: [{ lat, lon, r (distance to the edge, degrees), b, t, cov, type, n, size }] }.
export function cloudAreas(G, cover, picks, spacing = 1.2) {
  const k = 4, u = cubic(cover, G.ny, G.nx, k), W = u.nx, H = u.ny, step = G.step / k, N = W * H;
  const inside = q => u.v[q] >= M.minCover, comp = new Int32Array(N).fill(-1), sizes = [];
  // Distance (in cells) from every inside cell to the edge of its patch: two chamfer passes.
  const D = new Float32Array(N);
  for (let q = 0; q < N; q++) D[q] = inside(q) ? 1e6 : 0;
  const at = (j, i) => j < 0 || i < 0 || j >= H || i >= W ? 1 : D[j * W + i];
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const q = j * W + i; if (D[q]) D[q] = Math.min(D[q], at(j - 1, i) + 1, at(j, i - 1) + 1, at(j - 1, i - 1) + 1.4, at(j - 1, i + 1) + 1.4); }
  for (let j = H - 1; j >= 0; j--) for (let i = W - 1; i >= 0; i--) { const q = j * W + i; if (D[q]) D[q] = Math.min(D[q], at(j + 1, i) + 1, at(j, i + 1) + 1, at(j + 1, i + 1) + 1.4, at(j + 1, i - 1) + 1.4); }
  // Connected patches.
  const cells = [];
  for (let q0 = 0; q0 < N; q0++) {
    if (comp[q0] >= 0 || !inside(q0)) continue;
    const id = sizes.length, list = [q0];
    comp[q0] = id;
    for (let h = 0; h < list.length; h++) {
      const q = list[h], j = Math.floor(q / W), i = q % W;
      for (const [y, x] of [[j - 1, i], [j + 1, i], [j, i - 1], [j, i + 1]]) { const p = y * W + x; if (y >= 0 && x >= 0 && y < H && x < W && comp[p] < 0 && inside(p)) { comp[p] = id; list.push(p); } }
    }
    sizes.push(list.length * step * step); cells.push(list);
  }
  const labels = [];
  cells.forEach((list, id) => {
    if (sizes[id] < M.minArea) return;
    // Label spots: the deepest point first, then other deep points far enough from the ones chosen.
    const spots = [], far = spacing / step;
    for (let n = 0; n < M.maxLabels; n++) {
      let best = -1, bs = 0;
      for (const q of list) {
        const j = Math.floor(q / W), i = q % W, near = Math.min(Infinity, ...spots.map(s => Math.hypot(s.j - j, s.i - i)));
        if (near < far) continue;
        const sc = Math.min(D[q], near === Infinity ? 1e9 : near / 2);
        if (sc > bs) { bs = sc; best = q; }
      }
      if (best < 0 || (spots.length && bs < 1.5)) break;
      spots.push({ j: Math.floor(best / W), i: best % W, r: D[best] * step, m: [] });
    }
    // Each grid point of the patch belongs to its nearest spot; the label gives the typical values there.
    picks.forEach((p, q) => {
      const j = Math.floor(q / G.nx) * k, i = (q % G.nx) * k;
      if (p && comp[j * W + i] === id) spots.reduce((a, b) => Math.hypot(b.j - j, b.i - i) < Math.hypot(a.j - j, a.i - i) ? b : a).m.push({ p, c: cover[q] });
    });
    const mine = [];
    for (const s of spots) {
      if (!s.m.length) {
        // A patch between grid points: use the nearest point that has a cloud.
        let bd = 3 * k;
        picks.forEach((p, q) => { const d = Math.hypot(Math.floor(q / G.nx) * k - s.j, (q % G.nx) * k - s.i); if (p && d < bd) { bd = d; s.m = [{ p, c: cover[q] }]; } });
        if (!s.m.length) continue;
      }
      const l = { lat: G.lat0 + s.j * step, lon: G.lon0 + s.i * step, r: s.r, b: median(s.m.map(x => x.p.b)), t: median(s.m.map(x => x.p.t)), type: mode(s.m.map(x => x.p.type)),
        cov: covCode(Math.max(2, oktas(median(s.m.map(x => x.c))))), n: median(s.m.map(x => x.p.n)), size: sizes[id], rows: typicalRows(s.m.map(x => x.p.rows || [])) };
      l.t = Math.max(l.t, l.b + 500);
      // A second label that says the same thing nearby adds nothing.
      if (mine.some(o => Math.abs(o.b - l.b) <= 500 && Math.abs(o.t - l.t) <= 1000 && o.type === l.type && o.cov === l.cov && o.rows.map(r => r.band + r.type + r.cov).join() === l.rows.map(r => r.band + r.type + r.cov).join() && Math.hypot(o.lat - l.lat, o.lon - l.lon) < spacing * 1.8)) continue;
      mine.push(l);
    }
    labels.push(...mine);
  });
  const lines = contours(u.v, H, W, { lat0: G.lat0, lon0: G.lon0, step }, M.minCover).filter(c => chainLen(c) > 0.35).map(c => smooth(c, 1));
  return { lines, labels: labels.sort((a, b) => b.size - a.size) };
}
