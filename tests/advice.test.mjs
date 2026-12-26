// Tests for the briefing, personal minimums, plain-Hebrew reports, shared links, merging of
// fresh reports, route advice and the 3D cloud volume.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rate, windows, LEVEL } from '../js/minima.js';
import { briefing, briefText } from '../js/brief.js';
import { reportHe, tafHe, wxHe } from '../js/plain.js';
import { parseMetar, mergeReports } from '../js/metar.js';
import { encodeView, decodeView } from '../js/share.js';
import { scanDepartures, scanAltitudes } from '../js/routecalc.js';
import { cloudVolume } from '../js/volume.js';
import { makeGrid } from '../js/grid.js';
import { GRID_LEVELS, STATIONS, PRESETS, GRIDX } from '../js/config.js';

const N = 12, T0 = Math.floor(Date.now() / 3600000) * 3600, times = Array.from({ length: N }, (_, i) => T0 + i * 3600);
const day = [{ rise: T0 - 90000, set: T0 + 900000 }];
const station = (id, over = {}) => {
  const base = { temperature_2m: 20, dew_point_2m: 5, wind_speed_10m: 6, wind_direction_10m: 30, wind_gusts_10m: 9, visibility: 20000, weather_code: 0, cape: 0, precipitation: 0, freezing_level_height: 3000, pressure_msl: 1015 };
  const h = {};
  for (const k in base) h[k] = times.map((_, i) => typeof over[k] === 'function' ? over[k](i) : over[k] ?? base[k]);
  return { ...STATIONS.find(s => s.id === id), elev: 40, h, sun: day, _times: times };
};
const M = PRESETS.vfr;

test('minimums: good hour, limit, close to the limit, night', () => {
  assert.equal(rate(station('LLBG'), 0, M).lv, LEVEL.ok);
  const w = rate(station('LLBG', { wind_speed_10m: 25 }), 0, M);
  assert.equal(w.lv, LEVEL.no); assert.match(w.why.join(), /רוח 25/);
  assert.equal(rate(station('LLBG', { visibility: 6000 }), 0, M).lv, LEVEL.edge);
  assert.equal(rate({ ...station('LLBG'), sun: [{ rise: 1, set: 2 }] }, 0, M).lv, LEVEL.night);
  assert.equal(rate(station('LLBG', { weather_code: 95 }), 0, M).lv, LEVEL.no);
});

test('minimums: a real report overrides the model', () => {
  const o = parseMetar('LLBG 261620Z 03005KT 2000 BR BKN004 14/13 Q1018');
  assert.equal(rate(station('LLBG'), 0, M, o).lv, LEVEL.no);
});

test('windows are runs of good hours', () => {
  const r = [0, 0, 2, 0, 0, 0, 1, 0].map(lv => ({ lv }));
  assert.deepEqual(windows(r), [{ start: 0, end: 1 }, { start: 3, end: 5 }]);
});

test('briefing: quiet day, and a storm reaches the headline', () => {
  const quiet = STATIONS.map(s => station(s.id));
  const a = briefing({ S: quiet, times, obs: null, min: M });
  assert.equal(a.tone, 'ok');
  const S = STATIONS.map(s => station(s.id, s.id === 'LLHA' ? { weather_code: i => i >= 4 ? 95 : 0 } : {}));
  const b = briefing({ S, times, obs: null, min: M });
  assert.match(b.headline, /סופות רעמים בצפון/); assert.equal(b.tone, 'bad');
  const txt = briefText(b);
  assert.ok(!/undefined|NaN|null|Infinity/.test(txt), txt);
  for (const l of txt.split('\n').filter(Boolean)) assert.match(l, /^[\u0590-\u05FF]/, l); // every line starts in Hebrew
});

test('reports in Hebrew', () => {
  assert.equal(wxHe('+TSRA'), 'סופת רעמים עם גשם בעוצמה חזקה');
  assert.equal(wxHe('-SHRA'), 'ממטרי גשם בעוצמה קלה');
  const t = reportHe(parseMetar('LLBG 261620Z 28012G24KT 6000 -SHRA FEW018 BKN035CB 14/09 Q1015'));
  assert.match(t, /12 קשר מכיוון 280°, משבים 24/); assert.match(t, /3,500 רגל \(CB\)/);
  const d = new Date(), dd = String(d.getUTCDate()).padStart(2, '0');
  const g = tafHe(`TAF LLBG ${dd}0500Z ${dd}06/${dd}18 27010KT 9999 FEW030 PROB30 TEMPO ${dd}08/${dd}10 4000 SHRA BECMG ${dd}10/${dd}12 32015G25KT`);
  assert.equal(g.length, 3);
  assert.match(g[1].kind, /סיכוי 30%/); assert.match(g[2].txt, /15 קשר מכיוון 320°/);
});

test('fresh reports join the published ones without duplicates', () => {
  const st = { LLBG: { metars: [{ raw: 'old', t: 100 }], taf: 'TAF' } };
  mergeReports(st, [{ id: 'LLBG', raw: 'old', t: 100 }, { id: 'LLBG', raw: 'new', t: 200 }, { id: 'LLER', raw: 'x', t: 5 }]);
  assert.equal(st.LLBG.metars.length, 2); assert.equal(st.LLBG.taf, 'TAF'); assert.equal(st.LLER.metars.length, 1);
});

test('SIGMET corners on the map are [lat, lon] pairs, as the scheduled job writes them', () => {
  const src = readFileSync(new URL('../js/layers.js', import.meta.url), 'utf8');
  assert.ok(!/s\.coords\.map\(c => \[c\.lat/.test(src));
});

test('a shared link opens the same view', () => {
  const s = { idx: 2, times, alt: 3, on: new Set(['clouds', 'wind']), opt: { wind: 'flow' }, point: { k: 3 }, route: { alt: 5000, tas: 110, pts: [[32.809, 35.043, 'LLHA'], [31.5, 34.9, '']] } };
  const o = decodeView('#' + encodeView(s), ['clouds', 'wind']);
  assert.equal(o.t, times[2]); assert.equal(o.alt, 3); assert.deepEqual(o.layers, ['clouds', 'wind']); assert.equal(o.opt.wind, 'flow');
  assert.equal(o.point.k, 3); assert.equal(o.route.pts[0][2], 'LLHA'); assert.deepEqual(o.route.pts[1], [31.5, 34.9, '']);
  assert.deepEqual(decodeView('#a=99&l=<b>&p=1_2&r=x_y&t=abc', ['clouds']), { layers: [], opt: {} });
});

const G = { lat0: GRIDX.lat0, lon0: GRIDX.lon0, step: GRIDX.step, ny: GRIDX.ny, nx: GRIDX.nx }, Q = G.ny * G.nx;
function grid(cloud) {
  const v = {}, put = (k, f) => { v[k] = Array.from({ length: N * Q }, (_, q) => f(Math.floor(q / Q))); };
  GRID_LEVELS.forEach(p => { put(`cloud_cover_${p}hPa`, h => cloud(p, h)); put(`temperature_${p}hPa`, () => (p > 600 ? 10 : -10)); put(`wind_speed_${p}hPa`, () => 10); put(`wind_direction_${p}hPa`, () => 360); });
  Object.entries({ cloud_cover_low: 0, cape: 0, precipitation: 0, weather_code: 0, visibility: 20000, temperature_2m: 20, dew_point_2m: 5, freezing_level_height: 4000 }).forEach(([k, x]) => put(k, () => x));
  return makeGrid({ G, t: times, elev: new Array(Q).fill(0), v }, times);
}

test('route advice: cloudy hours are marked, and the clear altitude wins', () => {
  const g = grid((p, h) => p === 850 && h < 5 ? 100 : 0), R = { alt: 5000, tas: 120, pts: [[32.8, 35.0, ''], [31.3, 34.8, '']] };
  const d = scanDepartures(R, g, () => 0);
  assert.equal(d[0].lv, 2); assert.equal(d[8].lv, 0);
  const a = scanAltitudes(R, g, 0, () => 0), best = a.find(x => x.best);
  assert.equal(best.lv, 0); assert.notEqual(best.alt, 5000);
});

test('route advice: a thunderstorm area on the way is never rated good', () => {
  const g = grid(() => 0), R = { alt: 5000, tas: 120, pts: [[32.8, 35.0, ''], [31.3, 34.8, '']] };
  const j = Math.round((32 - G.lat0) / G.step), i = Math.round((34.9 - G.lon0) / G.step);
  g.data.weather_code[j * G.nx + i] = 95;
  const d = scanDepartures(R, g, () => 0);
  assert.equal(d[0].lv, 2); assert.match(d[0].why.join(), /סופות/); assert.equal(d[5].lv, 0);
});

test('3D volume holds the cloud at its height', () => {
  const v = cloudVolume(grid(p => p === 700 ? 100 : 0), 0, 48, 12000), c = Math.floor(v.h / 2) * v.w + Math.floor(v.w / 2);
  const at = m => v.data[(Math.floor(m / 12000 * v.d) * v.h * v.w + c) * 2];
  assert.ok(at(3000) > 200); assert.equal(at(500), 0); assert.ok(at(9000) < 5);
});
