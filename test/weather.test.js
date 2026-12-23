import test from 'node:test';
import assert from 'node:assert/strict';
import { CYCLE, KINDS, hourAt, kindAt, moonAt, recent, spell, sunAt, weatherAt } from '../shared/weather.js';

test('the hours go round without a jump, and the sun or the moon is always up', () => {
  for (let t = 0, was = hourAt(0); t < CYCLE * 2; t += 2) { const h = hourAt(t), d = (h - was + 24) % 24; assert.ok(h >= 0 && h < 24 && d < 0.1, `${t}: ${was} to ${h}`); was = h; assert.ok(Math.max(sunAt(h)[1], moonAt(h)[1]) >= -1e-9, `dark at ${h}`); }
  assert.ok(sunAt(12)[1] > 0.6 && sunAt(0)[1] < 0 && moonAt(1)[1] > 0.5 && moonAt(12)[1] < 0);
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
