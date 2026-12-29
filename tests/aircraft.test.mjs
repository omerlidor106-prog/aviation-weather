// Following an aircraft (js/aircraft.js): reading replies, age, jumps, estimates, weather around it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanId, readReply, freshness, addFix, accept, estimate, wayOn, around, demoTrack, status, lastTime, ahead } from '../js/aircraft.js';
import { relay } from '../relay/api/aircraft.js';
import { distNm } from '../js/routecalc.js';
import { makeGrid } from '../js/grid.js';
import { GRID_LEVELS, GRIDX, TRACK } from '../js/config.js';

const now = 1800000000, F = (lat, lon, t, o = {}) => ({ lat, lon, t, alt: 5000, gs: 110, trk: 180, ...o });

test('registration and transponder address', () => {
  assert.equal(cleanId(' 4xabc ').reg, '4X-ABC'); assert.equal(cleanId('4X-ABC').reg, '4X-ABC');
  assert.equal(cleanId('738A1B').hex, '738a1b'); assert.equal(cleanId('N123AB').reg, 'N123AB');
  assert.equal(cleanId('a'), null); assert.equal(cleanId('4X/../x'), null);
});

test('replies: position, heard without a position, not heard', () => {
  const r = readReply({ now: now * 1000, ac: [{ r: '4X-ABC', type: 'adsb_icao', lat: 32, lon: 34.9, seen_pos: 4, alt_baro: 4500, gs: 101, track: 190 }] }, 0);
  assert.equal(r.state, 'ok'); assert.equal(r.fix.t, now - 4); assert.equal(r.fix.alt, 4500); assert.equal(r.fix.poor, false);
  assert.equal(readReply({ now, ac: [{ type: 'mode_s', alt_baro: 3000, seen: 1 }] }, now).state, 'nopos');
  const l = readReply({ now, ac: [{ type: 'mode_s', seen: 1, lastPosition: { lat: 32, lon: 35, seen_pos: 200 } }] }, now);
  assert.equal(l.state, 'nopos'); assert.equal(l.fix.t, now - 200);
  assert.equal(readReply({ ac: [] }, now).state, 'none'); assert.equal(readReply(null, now).state, 'none');
  assert.equal(readReply({ now, ac: [{ lat: 32, lon: 35, seen_pos: 0, alt_baro: 'ground' }] }, now).fix.ground, true);
  assert.equal(readReply({ now, ac: [{ lat: 32, lon: 35, seen_pos: 50 }, { lat: 33, lon: 35, seen_pos: 2 }] }, now).fix.lat, 33, 'the newest of two networks');
});

test('age of a position', () => {
  assert.equal(freshness(now - 60, now), 'live'); assert.equal(freshness(now - 61, now), 'late'); assert.equal(freshness(now - 301, now), 'stale');
});

test('a jump keeps the trusted position, never becomes trusted by waiting, and clears on return', () => {
  let T = addFix({}, F(32.5, 35, now));
  T = addFix(T, F(32.495, 35, now + 10)); assert.equal(T.trail.length, 2);
  T = addFix(T, F(33.8, 35.5, now + 20)); assert.equal(T.good.t, now + 10); assert.equal(T.suspect.lat, 33.8);
  T = addFix(T, F(33.8, 35.51, now + 7200)); assert.ok(T.suspect); assert.equal(T.good.t, now + 10);
  const same = addFix(T, F(33.8, 35.5, now + 30)); assert.equal(same, T, 'old reports are ignored');
  let U = addFix(addFix(addFix({}, F(32.5, 35, now)), F(33.8, 35.5, now + 20)), F(32.48, 35, now + 40));
  assert.equal(U.suspect, null); assert.equal(U.good.lat, 32.48);
  const A = accept(T); assert.equal(A.good.lat, 33.8); assert.equal(A.suspect, null); assert.equal(A.trail.length, 1);
});

test('a small jump is caught too, and a gap in reception is not a jump', () => {
  const T = addFix({}, F(32.5, 35, now));
  assert.ok(addFix(T, F(32.55, 35, now + 10)).suspect, '3 nm in 10 seconds');
  assert.equal(addFix(T, F(32.2, 35, now + 600)).suspect, null, '18 nm in 10 minutes');
  assert.ok(addFix(T, F(32.2, 35, now + 600), 60).suspect, 'too fast for a slow aircraft');
});

test('estimated position: straight on, along the route, and only while it makes sense', () => {
  const e = estimate(F(32.5, 35, now), now + 1800);
  assert.ok(Math.abs(distNm([32.5, 35], [e.lat, e.lon]) - 55) < 0.2); assert.ok(e.lat < 32.5);
  assert.equal(estimate(F(32.5, 35, now, { gs: null }), now + 60), null);
  assert.equal(estimate(F(32.5, 35, now), now + TRACK.estimateMaxS + 1), null);
  const pts = [[32.5, 35], [32.0, 35], [32.0, 34.5]], r = estimate(F(32.5, 35, now), now + 60 * 60 * 40 / 110, pts);
  assert.ok(Math.abs(r.lat - 32) < 0.01 && r.lon < 35 && r.lon > 34.7, 'turned at the corner'); assert.ok(Math.abs(r.trk - 270) < 2);
  assert.equal(estimate(F(32.5, 35, now), now + 7200, pts).end, true);
  // There and back over the same line: the course says which way.
  const back = wayOn(F(32.2, 35, now, { trk: 0 }), [[32.5, 35], [32.0, 35], [32.5, 35]])(6); assert.ok(back.p[0] > 32.2);
  assert.ok(Math.abs(distNm([32, 35], ahead(32, 35, 77, 30)) - 30) < 0.01);
});

test('weather around the aircraft and a storm ahead', () => {
  const N = 3, times = [0, 1, 2].map(i => now + i * 3600), G = { ...GRIDX }, Q = G.ny * G.nx, v = {}, put = (k, f) => { v[k] = Array.from({ length: N * Q }, (_, q) => f(q % Q)); };
  GRID_LEVELS.forEach(p => { put(`cloud_cover_${p}hPa`, () => p === 700 ? 90 : 0); put(`temperature_${p}hPa`, () => p > 600 ? 5 : -10); put(`wind_speed_${p}hPa`, () => 20); put(`wind_direction_${p}hPa`, () => 270); });
  Object.entries({ cloud_cover_low: 0, cape: 0, precipitation: 0, visibility: 9000, temperature_2m: 20, dew_point_2m: 5, freezing_level_height: 3000, wind_speed_10m: 5, wind_direction_10m: 270 }).forEach(([k, x]) => put(k, () => x));
  put('weather_code', q => G.lat0 + Math.floor(q / G.nx) * G.step === 31.5 ? 95 : 0);
  const g = makeGrid({ G, t: times, elev: new Array(Q).fill(0), v }, times);
  const a = around(g, 0, F(32.3, 35, now));
  assert.equal(a.cc, 0); assert.ok(a.above.b > 5000); assert.equal(Math.round(a.wind.kt), 20); assert.equal(Math.round(a.wind.dir), 270);
  assert.ok(a.storm.nm > 20 && a.storm.nm < 40 && a.storm.min > 10);
  assert.ok(around(g, 0, F(32.3, 35, now, { alt: 9000 })).cc >= 5);
  assert.equal(around(g, 0, F(32.3, 35, now, { trk: 0 })).storm, null);
  assert.equal(around(g, 0, F(50, 10, now)), null);
});

test('what to say about the tracking', () => {
  for (const [k, want] of [['live', 'live'], ['late', 'late'], ['stale', 'stale'], ['jump', 'jump'], ['nopos', 'nopos']]) assert.equal(status({ mode: 'net', ...demoTrack(k, now, now - 60) }, now).k, want);
  assert.equal(status({ mode: 'net', T: {}, reply: 'none' }, now).k, 'none');
  assert.equal(status({ mode: 'net', T: {}, err: 'x' }, now).k, 'err');
  const M = t => status({ mode: 'manual', T: { good: F(32, 35, t) } }, now).k;
  assert.equal(M(now - 600), 'manual'); assert.equal(M(now - TRACK.manualS - 1), 'stale');
});

test('a clock time typed by hand is the last time the clock showed it', () => {
  const clock = t => new Date(t * 1000).toISOString().slice(11, 16), n = Date.UTC(2026, 0, 5, 0, 10, 30) / 1000;
  assert.equal(lastTime('00:05', n, clock), n - 330); assert.equal(lastTime('23:50', n, clock), n - 30 - 20 * 60);
  assert.equal(lastTime('00:12', n, clock), n); assert.equal(lastTime('', n, clock), null);
});

test('the relay: only a valid aircraft, only our sites, falls back to the second network', async () => {
  const ask = (q, origin = 'http://localhost:8000') => new Request(`https://r.example/api/aircraft?${q}`, { headers: { origin } }), calls = [];
  const net = f => async u => { calls.push(u); return f(u); };
  const ok = ac => new Response(JSON.stringify({ now: 5000, ac }));
  let r = await relay(ask('reg=4X-ABC'), net(() => ok([{ lat: 32, lon: 35, seen_pos: 1, flight: 'X', extra: 1 }])), 1e6);
  assert.equal(r.status, 200); assert.equal(calls.length, 1); assert.equal(r.headers.get('access-control-allow-origin'), 'http://localhost:8000');
  assert.equal((await r.json()).ac[0].extra, undefined);
  calls.length = 0;
  r = await relay(ask('hex=738a1b'), net(u => u.includes('adsb.fi') ? new Response('', { status: 503 }) : ok([{ lat: 32, lon: 35 }])), 2e6);
  assert.equal(calls.length, 2); assert.equal((await r.json()).ac.length, 1);
  r = await relay(ask('hex=738a1b'), net(() => new Response('', { status: 503 })), 3e6); assert.equal(r.status, 502);
  calls.length = 0;
  for (const q of ['', 'reg=../x', 'reg=4X-ABC/..', 'hex=zz']) assert.equal((await relay(ask(q), net(() => ok([])), 4e6)).status, 400);
  assert.equal((await relay(ask('reg=4X-ABC', 'https://evil.example'), net(() => ok([])), 5e6)).status, 403);
  assert.equal(calls.length, 0);
});
