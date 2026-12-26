// Tests for the map grid (decoding, fields), contour lines and the route cross-section numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeGridJSON, field, sample, column, stdHeightM, gridPoints, pointClouds } from '../js/grid.js';
import { contours, upsample, isClosed, scallop, smooth } from '../js/contour.js';
import { layersAt } from '../js/analysis.js';
import { distNm, course, routeProfile } from '../js/routecalc.js';
import { GRID_LEVELS, GRID_SURFACE } from '../js/config.js';

// A small 4×3 grid, 3 hours, with simple values.
function tiny() {
  const ny = 4, nx = 3, N = ny * nx, t = [3600, 7200, 10800], v = {};
  const vars = [...GRID_SURFACE];
  GRID_LEVELS.forEach(p => vars.push(`cloud_cover_${p}hPa`, `temperature_${p}hPa`, `wind_speed_${p}hPa`, `wind_direction_${p}hPa`));
  vars.forEach(k => { v[k] = new Array(t.length * N).fill(0); });
  for (let h = 0; h < t.length; h++) for (let q = 0; q < N; q++) {
    v.temperature_2m[h * N + q] = 200;            // 20.0 °C in tenths
    v.dew_point_2m[h * N + q] = 150;              // 15.0 °C
    v.pressure_msl[h * N + q] = 10100 + q * 10;   // 1010.0 + q hPa
    v.visibility[h * N + q] = 20000;
    v.freezing_level_height[h * N + q] = 2500;
    v['cloud_cover_850hPa'][h * N + q] = q === 4 ? 100 : 0;
    GRID_LEVELS.forEach((p, k) => { v[`temperature_${p}hPa`][h * N + q] = 150 - k * 100; v[`wind_speed_${p}hPa`][h * N + q] = 10 + k * 10; v[`wind_direction_${p}hPa`][h * N + q] = 270; });
    v.wind_speed_10m[h * N + q] = 5; v.wind_direction_10m[h * N + q] = 270;
  }
  return { fetched: 0, lat0: 31, lon0: 34, step: 0.5, ny, nx, levels: GRID_LEVELS, tenths: Object.keys(v).filter(k => /^temperature|^dew_point|^precipitation|^pressure_msl/.test(k)), t, elev: new Array(N).fill(0), v };
}

test('grid decoding: tenths, alignment to the shown hours, missing hours', () => {
  const g = decodeGridJSON(tiny(), [7200, 10800, 14400]);
  assert.equal(g.n, 3);
  assert.equal(field(g, 'temp', 0, 0)[0], 20);
  assert.ok(Math.abs(field(g, 'mslp', 0)[3] - 1013) < 1e-3);
  assert.ok(Number.isNaN(field(g, 'temp', 2, 0)[0]), 'hour not in the file is empty');
});

test('bilinear sample and column', () => {
  const g = decodeGridJSON(tiny(), [3600]);
  assert.ok(Math.abs(sample(g, 'pressure_msl', 0, 31, 34.25) - 1010.5) < 1e-3);
  assert.ok(Number.isNaN(sample(g, 'pressure_msl', 0, 40, 34)));
  const c = column(g, 0, 31.5, 34.5);
  assert.equal(c.levels.length, GRID_LEVELS.length);
  assert.equal(c.levels[1].cc, 100);
  assert.ok(Math.abs(c.frzFt - 2500 * 3.28084) < 1);
});

test('standard heights of pressure levels', () => {
  assert.ok(Math.abs(stdHeightM(850) - 1457) < 5);
  assert.ok(Math.abs(stdHeightM(500) - 5574) < 10);
});

test('grid points work with the airfield analysis', () => {
  const g = decodeGridJSON(tiny(), [3600]), P = gridPoints(g);
  const c = pointClouds(P[4], 0);
  assert.ok(c.x.L.length >= 1, 'the 850 hPa cloud is a layer');
  assert.ok(c.base > 2000 && c.base < 6000);
  assert.equal(field(g, 'turb', 0, 0).every(Number.isNaN), true, 'no turbulence at the surface');
  assert.ok(field(g, 'turb', 0, 2)[0] > 0);
});

test('contours: a closed ring around a peak, joined into one chain', () => {
  const n = 7, v = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) v[j * n + i] = 10 - Math.hypot(j - 3, i - 3);
  const ch = contours(v, n, n, { lat0: 0, lon0: 0, step: 1 }, 8);
  assert.equal(ch.length, 1);
  assert.ok(isClosed(ch[0]));
  const r = Math.hypot(ch[0][0][0] - 3, ch[0][0][1] - 3);
  assert.ok(r > 1.5 && r < 2.5);
  assert.ok(isClosed(smooth(ch[0])));
  assert.ok(scallop(ch[0], 0.3).length > ch[0].length);
  const u = upsample(v, n, n, 2);
  assert.equal(u.nx, 13);
  assert.equal(u.v[6 * 13 + 6], v[3 * n + 3]);
});

test('contours of an area touching the edge close with padding', () => {
  const v = new Float32Array([1, 1, 0, 1, 1, 0, 0, 0, 0]);
  assert.equal(contours(v, 3, 3, { lat0: 0, lon0: 0, step: 1 }, 0.5).every(isClosed), false);
  assert.ok(contours(v, 3, 3, { lat0: 0, lon0: 0, step: 1 }, 0.5, 0).every(isClosed));
});

test('route: distance, course and profile', () => {
  assert.ok(Math.abs(distNm([32, 34.8], [33, 34.8]) - 60) < 0.2);
  assert.ok(Math.abs(course([32, 34.8], [33, 34.8])) < 0.5);
  assert.ok(Math.abs(course([32, 34.8], [32, 35.8]) - 90) < 1);
  const g = decodeGridJSON(tiny(), [3600, 7200, 10800]);
  // Due east at 5,000 ft with a west wind (tailwind).
  const P = routeProfile({ pts: [[31.5, 34.1, 'A'], [31.5, 34.9, 'B']], tas: 100, alt: 5000 }, g, 0, () => 0);
  assert.ok(P.windKt > 15, 'tailwind');
  assert.ok(P.minutes < P.dist / 100 * 60, 'faster than still air');
  assert.ok(P.cloudMin > 0, 'passes the 850 hPa cloud');
  assert.equal(P.legs.length, 2);
});

test('cloud at the lowest grid level takes its base from the dew point spread, not halfway to the ground', () => {
  const s = { elev: 0, h: { geopotential_height_925hPa: [762], cloud_cover_925hPa: [80], temperature_925hPa: [12], temperature_2m: [20], dew_point_2m: [15] } };
  assert.equal(layersAt(s, 0)[0].baseFt, 2000);
  s.h.dew_point_2m = [2];
  assert.equal(layersAt(s, 0)[0].baseFt, 2500, 'never above the cloudy level');
});
