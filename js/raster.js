// Draws a gridded field as a smooth coloured image on the map (canvas -> Leaflet image overlay).
import { upsample, cubic } from './contour.js';

// values: row-major from the south-west; G: { lat0, lon0, step, ny, nx }; f: value -> [r,g,b,a] or null.
// Returns { url, bounds } for L.imageOverlay. k = pixels per grid step.
// With `second`, f gets (value, second value): colour by height, strength by cover.
export function rasterImage(values, G, f, k = 12, second = null) {
  const up = values.some(Number.isNaN) ? upsample : cubic, u = up(values, G.ny, G.nx, k), u2 = second && cubic(second, G.ny, G.nx, k), W = u.nx, H = u.ny;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d'), id = x.createImageData(W, H), d = id.data, fade = k * 1.6;
  for (let J = 0; J < H; J++) {
    const row = H - 1 - J; // north at the top of the image
    for (let I = 0; I < W; I++) {
      const col = f(u.v[J * W + I], u2 ? u2.v[J * W + I] : 0);
      if (!col) continue;
      const e = Math.min(1, (I + 1) / fade, (W - I) / fade, (J + 1) / fade, (H - J) / fade), p = (row * W + I) * 4;
      d[p] = col[0]; d[p + 1] = col[1]; d[p + 2] = col[2]; d[p + 3] = Math.max(0, Math.min(255, col[3] * 255 * e));
    }
  }
  x.putImageData(id, 0, 0);
  const half = 0;
  return { url: c.toDataURL(), bounds: [[G.lat0 - half, G.lon0 - half], [G.lat0 + (G.ny - 1) * G.step + half, G.lon0 + (G.nx - 1) * G.step + half]] };
}
