// Draws the vertical cross-section along the route (svg #xsv): clouds, icing, freezing level,
// terrain, storms and the planned flight path with its climb and descent.
import { ROUTE } from './config.js';
import { $, esc } from './util.js';

export function drawXS(P, names) {
  const svg = $('xsv'), Wd = Math.max(320, Math.round(svg.clientWidth || 1060)), Hd = innerWidth <= 700 ? 130 : 165, l = 50, r = 10, t = 8, b = 24, w = Wd - l - r, h = Hd - t - b;
  const top = Math.max(ROUTE.topFt, P.maxAlt + 3000), Y = f => t + h - Math.max(0, f) / top * h, X = d => l + d / P.dist * w;
  let s = `<defs><filter id="xsb"><feGaussianBlur stdDeviation="2.6"/></filter><pattern id="hz" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="var(--ice)" stroke-width="1.6"/></pattern><clipPath id="xsc"><rect x="${l}" y="${t}" width="${w}" height="${h}"/></clipPath></defs>`;
  const step = top > 20000 ? 5000 : 4000;
  for (let f = 0; f <= top; f += step) s += `<line x1="${l}" x2="${Wd - r}" y1="${Y(f)}" y2="${Y(f)}" stroke="var(--line)"/><text x="${l - 6}" y="${Y(f) + 3}" text-anchor="end">${f ? f.toLocaleString('en') : 'ים'}</text>`;
  s += '<g clip-path="url(#xsc)"><g filter="url(#xsb)">';
  const dw = w / P.samples.length + 1;
  P.samples.forEach(p => p.bins.forEach(([f0, f1, cc]) => {
    if (cc < 10) return;
    s += `<rect x="${(X(p.d) - dw / 2).toFixed(1)}" y="${Y(f1).toFixed(1)}" width="${dw.toFixed(1)}" height="${(Y(f0) - Y(f1) + 0.6).toFixed(1)}" fill="rgba(var(--cloud),${(Math.min(1, cc / 100) * 0.95).toFixed(2)})"/>`;
  }));
  s += '</g>';
  P.samples.forEach(p => p.ice.forEach(([f0, f1]) => { s += `<rect x="${(X(p.d) - dw / 2).toFixed(1)}" y="${Y(f1).toFixed(1)}" width="${dw.toFixed(1)}" height="${(Y(f0) - Y(f1)).toFixed(1)}" fill="url(#hz)" opacity=".75"/>`; }));
  let fz = '', pen = false;
  P.samples.forEach(p => { if (Number.isNaN(p.frz)) { pen = false; return; } fz += `${pen ? 'L' : 'M'}${X(p.d).toFixed(1)},${Y(p.frz).toFixed(1)}`; pen = true; });
  s += `<path d="${fz}" fill="none" stroke="var(--ice)" stroke-width="1.4" stroke-dasharray="4 3"/>`;
  s += `<path d="M${X(0)},${Y(0)}${P.terrain.map(([d, e]) => `L${X(d).toFixed(1)},${Y(e).toFixed(1)}`).join('')}L${X(P.dist)},${Y(0)}z" fill="var(--terr)"/>`;
  s += `<path d="${P.samples.map((p, k) => `${k ? 'L' : 'M'}${X(p.d).toFixed(1)},${Y(p.alt).toFixed(1)}`).join('')}" fill="none" stroke="var(--sel)" stroke-width="2" stroke-linejoin="round"/>`;
  let lastCb = -99;
  P.samples.filter(p => p.cb).forEach(p => { if (X(p.d) - lastCb < 34) return; lastCb = X(p.d); s += `<text x="${Math.max(l + 12, Math.min(Wd - r - 12, X(p.d)))}" y="${t + 12}" text-anchor="middle" style="fill:var(--ts);font-weight:600">CB</text>`; });
  s += '</g>';
  const last = [...P.samples].reverse().find(p => !Number.isNaN(p.frz));
  if (last) s += `<text x="${X(last.d) - 4}" y="${Y(last.frz) - 4}" text-anchor="end" style="fill:var(--ice)">0°</text>`;
  P.legs.forEach((d, k) => { s += `<line x1="${X(d)}" x2="${X(d)}" y1="${t}" y2="${t + h}" stroke="var(--line)"/><text x="${X(d)}" y="${Hd - 6}" text-anchor="${k === 0 ? 'start' : k === P.legs.length - 1 ? 'end' : 'middle'}" style="fill:var(--ink);font-weight:500">${esc(names[k])}</text>`; });
  svg.setAttribute('viewBox', `0 0 ${Wd} ${Hd}`);
  svg.innerHTML = s;
}

