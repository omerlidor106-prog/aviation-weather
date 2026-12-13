// Smoke tests for the pure weather logic in js/analysis.js (no browser, no network).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  oktas, covCode, flightCat, windTxt, wxCode, visTxt, tTxt, bestRunway,
  densityAlt, lclFt, isConvective, layersAt, ceilingOf, agreement, snap, metarString,
} from '../js/analysis.js';

test('cloud cover turns into oktas and METAR cover codes', () => {
  assert.equal(oktas(null), 0);
  assert.equal(oktas(100), 8);
  assert.deepEqual([0, 1, 3, 5, 8].map(covCode), ['SKC', 'FEW', 'SCT', 'BKN', 'OVC']);
});

test('flight category follows ceiling and visibility limits', () => {
  assert.equal(flightCat(null, null), 'VFR');
  assert.equal(flightCat(5000, 10000), 'VFR');
  assert.equal(flightCat(2500, 10000), 'MVFR');
  assert.equal(flightCat(800, 10000), 'IFR');
  assert.equal(flightCat(300, 10000), 'LIFR');
  assert.equal(flightCat(null, 1000), 'LIFR');
});

test('wind, weather, visibility and temperature strings look like a METAR', () => {
  assert.equal(windTxt(null, 5), '/////KT');
  assert.equal(windTxt(270, 0.5), '00000KT');
  assert.equal(windTxt(273, 12), '27012KT');
  assert.equal(windTxt(273, 12, 25), '27012G25KT');
  assert.equal(windTxt(2, 8), '36008KT');
  assert.equal(wxCode(95, 5), '+TSRA');
  assert.equal(wxCode(45, 0), 'FG');
  assert.equal(wxCode(0, 0), '');
  assert.equal(visTxt(12000), '9999');
  assert.equal(visTxt(4350), '4300');
  assert.equal(tTxt(-3), 'M03');
  assert.equal(tTxt(null), '//');
});

test('best runway picks the end facing the wind', () => {
  const s = { rwy: [['08/26', 80]] };
  const r = bestRunway(s, 260, 15, null);
  assert.equal(r.end, '26');
  assert.equal(r.tail, false);
  assert.ok(r.head > 0 && r.cross <= 1);
  assert.equal(bestRunway(s, 260, 2, null).calm, true);
  assert.equal(bestRunway({ rwy: [] }, 260, 15, null), null);
});

test('density altitude, cloud base and thunderstorm checks', () => {
  assert.deepEqual(densityAlt(0, 1013.25, 15), { pa: 0, da: 0 });
  assert.ok(densityAlt(0, 1013.25, 35).da > 2000);
  assert.equal(densityAlt(0, null, 15), null);
  assert.equal(lclFt(25, 15), 4000);
  assert.equal(isConvective(95, 0, 0), true);
  assert.equal(isConvective(0, 1000, 1), true);
  assert.equal(isConvective(0, 100, 0), false);
});

// A made-up station with one cloud layer at 850 hPa (about 1500 m).
function station(cc850) {
  const h = { weather_code: [0], cape: [0], precipitation: [0], visibility: [20000],
    wind_speed_10m: [10], wind_direction_10m: [260], wind_gusts_10m: [14],
    temperature_2m: [20], dew_point_2m: [10], pressure_msl: [1015.4] };
  const lv = { 1000: [110, 0], 925: [760, 0], 850: [1500, cc850], 700: [3100, 0], 500: [5800, 0] };
  for (const [p, [gh, cc]] of Object.entries(lv)) {
    h[`geopotential_height_${p}hPa`] = [gh];
    h[`cloud_cover_${p}hPa`] = [cc];
    h[`temperature_${p}hPa`] = [10];
  }
  return { id: 'LLBG', elev: 40, rwy: [['08/26', 80]], h };
}

test('cloud layers, ceiling and the model METAR string', () => {
  const s = station(80);
  const L = layersAt(s, 0);
  assert.equal(L.length, 1);
  assert.equal(L[0].cov, 'BKN');
  assert.equal(ceilingOf(L), L[0].baseFt);
  const x = snap(s, 0);
  assert.equal(x.cat, 'VFR');
  assert.equal(x.rwy.end, '26');
  const m = metarString(s, 0, Date.UTC(2026, 0, 5, 12) / 1000);
  assert.match(m, /^LLBG \d{6}Z 26010KT 9999 BKN\d{3} 20\/10 Q1015$/);
  assert.equal(layersAt(station(0), 0).length, 0);
});

test('model agreement drops when the models disagree', () => {
  const same = { a: { cloud_cover_low: [10] }, b: { cloud_cover_low: [15] } };
  const apart = { a: { cloud_cover_low: [0] }, b: { cloud_cover_low: [90] } };
  assert.equal(agreement(same, 0).level, 'high');
  assert.equal(agreement(apart, 0).level, 'low');
});
