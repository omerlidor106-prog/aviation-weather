// The daily archive of forecasts and reports (tools/archive-day.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { forecastAt, mergeLines, IDS } from '../tools/archive-day.mjs';
import { STATIONS } from '../js/config.js';

test('forecast archive takes the nearest grid point for every hour', () => {
  const j = { fetched: 5, lat0: 31, lon0: 34, step: 0.5, ny: 2, nx: 3, t: [0, 3600], tenths: ['a'], elev: [0, 1, 2, 3, 4, 5], v: { a: [0, 1, 2, 3, 4, 5, 10, 11, 12, 13, 14, null] } };
  const o = forecastAt(j, [{ id: 'X', lat: 31.4, lon: 34.6 }, { id: 'Y', lat: 40, lon: 40 }]);
  assert.deepEqual(o.stations.X, { lat: 31.5, lon: 34.5, elev: 4, v: { a: [4, 14] } });
  assert.deepEqual(o.stations.Y.v.a, [5, null]); assert.deepEqual(o.tenths, ['a']);
  assert.ok(IDS.every(id => STATIONS.some(s => s.id === id)));
});

test('reports are kept once, in order of time, and old ones stay', () => {
  const a = mergeLines('', [{ t: 200, raw: 'METAR B' }, { t: 100, raw: 'METAR  A ' }]);
  assert.equal(a, '100 METAR A\n200 METAR B\n');
  assert.equal(mergeLines(a, [{ t: 200, raw: 'METAR B' }, { t: 300, raw: 'METAR C' }]), a + '300 METAR C\n');
});
