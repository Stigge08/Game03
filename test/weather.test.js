import { AUTO_TIME, ENV_FADE, WEATHER, matchWeatherAt } from '../shared/commander.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { DAYS, KINDS, hourAt, kindAt, lagFor, moonAt, recent, spell, sunAt, weatherAt } from '../shared/weather.js';

test('the hours go round without a jump, and the sun or the moon is always up', () => {
  for (const n of DAYS) for (let t = 0, was = hourAt(0, n); t < n * 120; t += 2) { const h = hourAt(t, n), d = (h - was + 24) % 24; assert.ok(h >= 0 && h < 24 && d < 0.1, `${t}: ${was} to ${h}`); was = h; assert.ok(Math.max(sunAt(h)[1], moonAt(h)[1]) >= -1e-9, `dark at ${h}`); }
  assert.ok(sunAt(12)[1] > 0.6 && sunAt(0)[1] < 0 && moonAt(1)[1] > 0.5 && moonAt(12)[1] < 0);
});
test('a day takes as long as was chosen, begins at nine, and a new length goes on from the same hour', () => {
  for (const n of DAYS) { assert.ok(Math.abs(hourAt(0, n) - 9) < 1e-9); assert.ok(Math.abs(hourAt(n * 60 + 100, n) - hourAt(100, n)) < 1e-6); let light = 0; for (let t = 0; t < n * 60; t++) if (sunAt(hourAt(t, n))[1] > 0) light++; assert.ok(Math.abs(light / n / 60 - 0.7) < 0.01); }
  for (const t of [0, 333, 5000, 86400]) for (const a of DAYS) for (const b of DAYS) { const lag = lagFor(t, a, 77, b); assert.ok(Math.abs(hourAt(t, b, lag) - hourAt(t, a, 77)) < 1e-6, `${t}: ${a} to ${b}`); }
});
test('the weather changes slowly, stays within its limits and only rains from clouds', () => {
  const seen = new Set(); let was = kindAt(0);
  for (let t = 0; t < 8 * 3600; t++) { const k = kindAt(t); seen.add(spell(Math.floor(t / 240))); assert.ok(Math.abs(k.cloud - was.cloud) < 0.05 && Math.abs(k.rain - was.rain) < 0.06, `a jump at ${t}`); if (k.rain > 0.01 || k.snow > 0.01) assert.ok(k.cloud > 0.6); was = k; }
  assert.equal(seen.size, Object.keys(KINDS).length); assert.deepEqual(weatherAt(1234.5), weatherAt(1234.5));
  let wet = false; for (let t = 0; t < 8 * 3600; t += 10) { const w = weatherAt(t); if (w.rain === 0 && w.wet > 0.2) wet = true; } assert.ok(wet, 'the ground stays wet for a while after rain');
});
test('far-off events are the same whenever you look, and each is found once while it lasts', () => {
  const all = (t, l) => { const o = []; recent(t, 5, 0.5, l, 3, (id, at) => o.push([id, at])); return o; };
  const long = all(1000, 900); assert.ok(long.length > 60 && long.length < 120); assert.equal(new Set(long.map((e) => e[0])).size, long.length);
  for (const [id, at] of long) assert.ok(all(at + 0.1, 1).some((e) => e[0] === id));
});

test('match weather and time blend across midnight and can be retargeted mid-fade', () => {
  const at = 100;
  const from = matchWeatherAt(at, { weather: WEATHER.indexOf('clear'), minute: 23 * 60 });
  const state = { at, from, weather: WEATHER.indexOf('rain'), minute: 60 };
  assert.deepEqual(matchWeatherAt(at, state), from);
  const mid = matchWeatherAt(at + ENV_FADE / 2, state);
  assert.equal(mid.hour, 0);
  assert.equal(mid.rain, 0.3);
  assert.equal(mid.wet, 0.5);

  const changedAt = at + ENV_FADE / 2;
  const redirected = { at: changedAt, from: mid, weather: 0, minute: AUTO_TIME };
  assert.deepEqual(matchWeatherAt(changedAt, redirected), mid);
  assert.deepEqual(matchWeatherAt(changedAt + ENV_FADE, redirected), weatherAt(changedAt + ENV_FADE));
});
