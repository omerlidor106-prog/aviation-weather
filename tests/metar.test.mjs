// Smoke tests for the METAR decoder and TAF line splitter in js/metar.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMetar, tafLines } from '../js/metar.js';

test('decodes a typical Ben Gurion METAR', () => {
  const o = parseMetar('LLBG 131250Z 27012G22KT 9999 FEW030 SCT045 22/12 Q1016 NOSIG');
  assert.deepEqual(o.wind, { dir: 270, spd: 12, gust: 22 });
  assert.equal(o.visM, 10000);
  assert.equal(o.clouds.length, 2);
  assert.equal(o.t, 22);
  assert.equal(o.td, 12);
  assert.equal(o.qnh, 1016);
  assert.equal(o.ceilFt, null);
  assert.equal(o.cat, 'VFR');
  assert.ok(o.time > 0);
});

test('low cloud, fog and minus temperatures give the right category', () => {
  const o = parseMetar('LLHA 130450Z VRB02KT 0800 FG BKN002 M01/M02 Q1020');
  assert.equal(o.wind.dir, null);
  assert.equal(o.visM, 800);
  assert.deepEqual(o.wx, ['FG']);
  assert.equal(o.ceilFt, 200);
  assert.equal(o.t, -1);
  assert.equal(o.cat, 'LIFR');
});

test('CAVOK and wind in metres per second', () => {
  const o = parseMetar('LLER 131200Z 18005MPS CAVOK 30/05 Q1010');
  assert.equal(o.cavok, true);
  assert.equal(o.visM, 10000);
  assert.equal(o.wind.spd, 10);
});

test('TAF is split into one line per change group', () => {
  const lines = tafLines('TAF LLBG 131100Z 1312/1418 27010KT 9999 FEW030 TEMPO 1314/1318 SHRA BECMG 1400/1402 VRB03KT');
  assert.equal(lines.length, 3);
  assert.match(lines[1], /^TEMPO/);
  assert.match(lines[2], /^BECMG/);
});
