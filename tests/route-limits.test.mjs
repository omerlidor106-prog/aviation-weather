// Route altitudes, times and limits (js/limits.js, js/routecalc.js) and cloud areas (js/cloudareas.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { GRID_LEVELS, GRIDX } from '../js/config.js';
import { makeGrid } from '../js/grid.js';
import { routeProfile, scanAltitudes } from '../js/routecalc.js';
import { judge, readLimits, check } from '../js/limits.js';
import { pickCloud, cloudAreas, fillGaps, cloudStack, region, typicalRows } from '../js/cloudareas.js';
import { cubic } from '../js/contour.js';
import { encodeView, decodeView } from '../js/share.js';

const N = 12, times = Array.from({ length: N }, (_, i) => 1800000000 + i * 3600), G = { ...GRIDX }, Q = G.ny * G.nx;
function grid(cloud = () => 0, over = {}) {
  const v = {}, put = (k, f) => { v[k] = Array.from({ length: N * Q }, (_, q) => f(Math.floor(q / Q))); };
  GRID_LEVELS.forEach(p => { put(`cloud_cover_${p}hPa`, h => cloud(p, h)); put(`temperature_${p}hPa`, () => 10); put(`wind_speed_${p}hPa`, () => 0); put(`wind_direction_${p}hPa`, () => 360); });
  Object.entries({ cloud_cover_low: 0, cape: 0, precipitation: 0, weather_code: 0, visibility: 20000, temperature_2m: 20, dew_point_2m: 5, freezing_level_height: 4000, ...over }).forEach(([k, x]) => put(k, () => x));
  return makeGrid({ G, t: times, elev: new Array(Q).fill(0), v }, times);
}
const HA = [32.809, 35.043, 'LLHA'], MID = [32.0, 34.9, ''], BS = [31.287, 34.723, 'LLBS'], sea = () => 0;

test('a route climbs from an airfield, changes level by leg and descends to the airfield', () => {
  const P = routeProfile({ pts: [HA, MID, BS], tas: 120, alt: 6000, alts: [6000, 3000], min: 30 }, grid(), 0, sea);
  assert.equal(P.samples[0].alt, 0); assert.ok(P.samples[P.samples.length - 1].alt < 1);
  assert.equal(P.maxAlt, 6000); assert.deepEqual(P.alts, [6000, 3000]);
  assert.ok(P.samples.some(s => s.alt === 6000) && P.samples.some(s => s.alt === 3000));
  assert.equal(P.etas.length, 3); assert.ok(P.etas[1] > 0 && P.etas[1] < P.etas[2]); assert.equal(P.etas[2], P.minutes);
  assert.equal(P.clear, 3000);
});

test('minutes past the hour move the flight into the next forecast hour', () => {
  const g = grid((p, h) => p === 700 && h >= 1 ? 100 : 0), R = { pts: [[32.8, 34.9, ''], [32.3, 34.9, '']], tas: 120, alt: 10000 };
  assert.equal(routeProfile(R, g, 0, sea).cloudMin, 0);
  assert.ok(routeProfile({ ...R, min: 55 }, g, 0, sea).cloudMin > 5);
  assert.equal(routeProfile({ ...R, min: 55 }, g, N - 1, sea).beyond, true);
});

test('only limits that are switched on count', () => {
  const g = grid(p => p === 700 ? 100 : 0), P = routeProfile({ pts: [HA, BS], tas: 120, alt: 10000 }, g, 0, sea), L = readLimits(null);
  assert.equal(judge(P, L).lv, 2);
  L.vfr.on = false;
  assert.equal(judge(P, L).lv, 0);
  L.top.v = 8000;
  assert.equal(judge(P, L).lv, 2); assert.match(judge(P, L).why.join(), /10,000/);
  assert.equal(judge(P, L, { night: true }).rows.find(r => r.k === 'night').lv, 2);
});

test('limits at the airfields: worst end decides, close to the limit is marginal, no data is not good', () => {
  const P = routeProfile({ pts: [HA, BS], tas: 120, alt: 6000 }, grid(), 0, sea), L = readLimits({ wind: { on: true, v: 20 }, junk: 3 });
  const e = (wind, ceil, cross = 0) => ({ at: 'ביציאה', wind, ceil, cross, vis: 10000, known: true, ts: false });
  assert.equal(judge(P, L, { ends: [e(5, null), e(5, 5000)] }).lv, 0);
  assert.equal(judge(P, L, { ends: [e(5, null), e(18, 5000)] }).lv, 1);
  assert.equal(judge(P, L, { ends: [e(5, 900), e(5, 5000)] }).lv, 2);
  assert.equal(check(P, L, { ends: [e(5, null, 13)] }).find(r => r.k === 'xw').lv, 2);
  assert.equal(judge(routeProfile({ pts: [HA, BS], tas: 120, alt: 6000 }, grid(() => 0, { visibility: null }), 0, sea), L).lv, 1);
});

test('terrain above the route is never a go, and altitude advice ignores leg altitudes', () => {
  const R = { pts: [HA, MID, BS], tas: 120, alt: 3000, alts: [3000, 2000] }, hill = (la) => la > 31.9 && la < 32.1 ? 1200 : 0, L = readLimits({ clear: { on: false } });
  assert.equal(judge(routeProfile(R, grid(), 0, hill), L).lv, 2);
  const near = la => la > 32.7 && la < 32.75 ? 800 : 0;
  assert.equal(judge(routeProfile({ pts: [HA, BS], tas: 120, alt: 6000 }, grid(), 0, near), readLimits(null)).lv, 1);
  assert.ok(scanAltitudes(R, grid(), 0, hill).find(a => a.best).alt >= 5000);
});

test('shared link keeps leg altitudes and minutes', () => {
  const s = { idx: 0, times, alt: 2, on: new Set(), opt: {}, route: { alt: 5000, tas: 110, alts: [5000, 7000], min: 20, pts: [HA, MID, BS] } };
  const r = decodeView(encodeView(s), []).route;
  assert.deepEqual(r.alts, [5000, 7000]); assert.equal(r.min, 20);
  assert.equal(decodeView('r=5000_110_LLHA_LLBG&ra=1_2_3&rm=99', []).route.alts, undefined);
});

test('the cloud shown follows the view and the altitude', () => {
  const L = [{ b: 2500, t: 4000, ok: 5, type: 'SC' }, { b: 12000, t: 15000, ok: 7, type: 'AS' }];
  assert.equal(pickCloud(L, 'low').b, 2500); assert.equal(pickCloud(L, 'mid').type, 'AS'); assert.equal(pickCloud(L, 'high'), null);
  assert.equal(pickCloud(L, 'alt', 14000).b, 12000); assert.equal(pickCloud(L, 'alt', 8000), null);
  const a = pickCloud(L, 'all'); assert.equal(a.n, 2); assert.equal(a.t, 15000); assert.equal(a.type, 'AS');
});

test('every patch of cloud gets its own label, inside it', () => {
  const g = { lat0: 30, lon0: 34, step: 0.25, ny: 12, nx: 12 }, cover = new Float32Array(144), picks = new Array(144).fill(null);
  const put = (j0, i0, b) => { for (let j = j0; j < j0 + 3; j++) for (let i = i0; i < i0 + 3; i++) { cover[j * 12 + i] = 90; picks[j * 12 + i] = { b, t: b + 2000, ok: 7, type: 'SC', n: 1 }; } };
  put(1, 1, 3000); put(8, 8, 6000);
  const { labels, lines } = cloudAreas(g, cover, picks);
  assert.deepEqual(labels.map(l => l.b).sort(), [3000, 6000]); assert.ok(lines.length >= 2);
  const l = labels.find(x => x.b === 3000); assert.ok(l.lat > 30.2 && l.lat < 30.8 && l.lon > 34.2 && l.lon < 34.8); assert.equal(l.cov, 'BKN');
  assert.equal(cloudAreas(g, new Float32Array(144), picks.map(() => null)).labels.length, 0);
});

test('two layers over the same place are both kept, each in its own band', () => {
  const L = [{ b: 2500, t: 4000, ok: 5, type: 'SC' }, { b: 12000, t: 15000, ok: 7, type: 'AS' }];
  const a = cloudStack(L, 'all'); assert.deepEqual(a.bands.map(x => x?.type ?? null), ['SC', 'AS', null]); assert.deepEqual(a.rows.map(r => r.band), [0, 1]);
  const h = cloudStack(L, 'alt', 14000); assert.equal(h.bands[0], null); assert.equal(h.bands[1].b, 12000); assert.deepEqual(h.rows.map(r => r.off), [true, false]);
  assert.deepEqual(cloudStack(L, 'low').rows.map(r => r.type), ['SC']); assert.deepEqual(cloudStack([], 'all').rows, []);
  const T = typicalRows([a.rows, a.rows, a.rows.slice(0, 1)]); assert.deepEqual(T.map(r => [r.type, r.cov]), [['SC', 'BKN'], ['AS', 'BKN']]);
  assert.equal(typicalRows([a.rows, a.rows.slice(0, 1), a.rows.slice(0, 1)]).length, 1, 'a layer in a third of the points is left out');
});

test('areas are closed, also at the edge of the map, and meet both conditions', () => {
  const g = { lat0: 30, lon0: 34, step: 0.25, ny: 5, nx: 5 }, ramp = cubic(Float32Array.from({ length: 25 }, (_, q) => (q % 5) * 25), 5, 5, 4), up = cubic(Float32Array.from({ length: 25 }, (_, q) => Math.floor(q / 5) * 1000), 5, 5, 4);
  const [c, ...more] = region(g, [{ u: ramp, lo: 50 }, { u: up, lo: 1000, hi: 3000, scale: 50 }]);
  assert.equal(more.length, 0); assert.deepEqual(c[0], c[c.length - 1]);
  assert.ok(c.every(([la, lo]) => lo > 34.45 && la > 30.2 && la < 30.8));
  assert.equal(region(g, [{ u: ramp, lo: 200 }]).length, 0);
});

test('gaps fill from neighbours and smooth curves stay in range', () => {
  const f = fillGaps([NaN, 2, NaN, NaN], 2, 2); assert.ok(!f.some(Number.isNaN));
  assert.ok(cubic(new Float32Array([0, 100, 0, 100, 0, 100, 0, 100, 0]), 3, 3, 5).v.every(x => x >= 0 && x <= 100));
});
