// Animated wind: particles carried by the wind field of the selected hour and altitude, drawn on
// a canvas between the weather images and the labels. Stops while the map moves, the tab is
// hidden, or the layer is off; with "reduce motion" it draws still streamlines instead.
import { getMap } from './basemap.js';
import { cssVar } from './util.js';

const CELL = 10, LIFE = 90, DEG = Math.PI / 180;
let cv = null, cx, F = null, W = 0, H = 0, u, v, cols = 0, parts = [], raf = 0, moving = false;
const still = matchMedia('(prefers-reduced-motion: reduce)');

function ensure() {
  if (cv) return;
  const map = getMap();
  map.createPane('flow').style.zIndex = 350;
  cv = L.DomUtil.create('canvas', 'flow leaflet-zoom-hide', map.getPane('flow'));
  cv.style.pointerEvents = 'none';
  cx = cv.getContext('2d');
  map.on('movestart zoomstart', () => { moving = true; cancelAnimationFrame(raf); cx.clearRect(0, 0, W, H); });
  map.on('moveend zoomend resize', () => { moving = false; if (F) begin(); });
  document.addEventListener('visibilitychange', () => { if (F && !document.hidden && !moving) begin(); });
}

// Wind (px per frame) on a coarse screen lattice; NaN outside the grid.
function lattice() {
  const map = getMap(), { G, sp, dr } = F;
  cols = Math.ceil(W / CELL) + 1;
  const rows = Math.ceil(H / CELL) + 1;
  u = new Float32Array(cols * rows).fill(NaN); v = new Float32Array(cols * rows).fill(NaN);
  const U = new Float32Array(sp.length), V = new Float32Array(sp.length);
  for (let q = 0; q < sp.length; q++) { U[q] = -sp[q] * Math.sin(dr[q] * DEG); V[q] = -sp[q] * Math.cos(dr[q] * DEG); }
  const lat = [], lon = [];
  for (let j = 0; j < rows; j++) lat.push(map.containerPointToLatLng([0, j * CELL]).lat);
  for (let i = 0; i < cols; i++) lon.push(map.containerPointToLatLng([i * CELL, 0]).lng);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const y = (lat[j] - G.lat0) / G.step, x = (lon[i] - G.lon0) / G.step;
    if (y < 0 || x < 0 || y > G.ny - 1 || x > G.nx - 1) continue;
    const a = Math.min(G.ny - 2, Math.floor(y)), b = Math.min(G.nx - 2, Math.floor(x)), fy = y - a, fx = x - b, p = a * G.nx + b;
    const m = A => (A[p] * (1 - fx) + A[p + 1] * fx) * (1 - fy) + (A[p + G.nx] * (1 - fx) + A[p + G.nx + 1] * fx) * fy;
    // Speed on screen grows slower than the wind, so light wind still moves and jets stay readable.
    const U0 = m(U), V0 = m(V), s = Math.hypot(U0, V0), k = s > 0 ? Math.min(3.2, 0.25 + Math.sqrt(s) * 0.26) / s : 0;
    u[j * cols + i] = U0 * k; v[j * cols + i] = -V0 * k;
  }
}

const at = (x, y) => Math.round(y / CELL) * cols + Math.round(x / CELL);
function born(p) {
  for (let k = 0; k < 8; k++) { p.x = Math.random() * W; p.y = Math.random() * H; if (!Number.isNaN(u[at(p.x, p.y)])) break; }
  p.age = Math.floor(Math.random() * LIFE);
  return p;
}

function step() {
  cx.beginPath();
  for (const p of parts) {
    const q = at(p.x, p.y), du = u[q], dv = v[q];
    if (p.age++ > LIFE || !(du === du) || p.x < 0 || p.y < 0 || p.x > W || p.y > H) { born(p); p.age = 0; continue; }
    cx.moveTo(p.x, p.y);
    p.x += du; p.y += dv;
    cx.lineTo(p.x, p.y);
  }
  cx.stroke();
}

function begin() {
  cancelAnimationFrame(raf);
  const map = getMap(), size = map.getSize(), dpr = Math.min(2, devicePixelRatio || 1);
  W = size.x; H = size.y;
  cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
  L.DomUtil.setPosition(cv, map.containerPointToLayerPoint([0, 0]));
  cx.setTransform(dpr, 0, 0, dpr, 0, 0);
  cx.lineWidth = 1.1; cx.lineCap = 'round'; cx.strokeStyle = cssVar('--flow');
  lattice();
  parts = Array.from({ length: Math.min(2600, Math.round(W * H / 700)) }, () => born({}));
  if (still.matches) { parts.length = Math.round(parts.length / 5); parts.forEach(p => { p.age = 0; }); for (let k = 0; k < 28; k++) step(); return; }
  let last = 0;
  const loop = t => {
    if (!F || moving || document.hidden) return;
    raf = requestAnimationFrame(loop);
    if (t - last < 30) return;
    last = t;
    cx.globalCompositeOperation = 'destination-in'; cx.fillStyle = 'rgba(0,0,0,.93)'; cx.fillRect(0, 0, W, H);
    cx.globalCompositeOperation = 'source-over';
    step();
  };
  raf = requestAnimationFrame(loop);
}

// Same field, colours and view: keep going. Otherwise restart with the new field.
export function startFlow(G, sp, dr) {
  ensure();
  const theme = document.documentElement.dataset.t;
  if (F && F.sp === sp && F.theme === theme) return;
  const running = !!F && F.theme === theme;
  F = { G, sp, dr, theme };
  if (moving) return;
  if (running && !still.matches) lattice(); // keep the particles, only the wind changes
  else begin();
}
export function stopFlow() {
  if (!F) return;
  F = null; cancelAnimationFrame(raf); cx.clearRect(0, 0, W, H);
}
