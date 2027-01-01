// What a map may look like (meta.look), and what people draw on it by hand in the editor: roads and trees
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blankMap, decodeMap, encodeMap } from '../shared/terrain.js';
import { KINDS, LOOKS, weatherOn } from '../shared/weather.js';
import { PAINTS, bend, draw, erase, nearest, paint, pointsOf } from '../shared/roads.js';
import { plant } from '../shared/trees.js';

const w = (kind, more) => ({ ...KINDS[kind], wet: 0.5, lying: 0, hour: 12, ...more }), on = (look, q) => weatherOn({ meta: { look } }, q);
test('each look goes with a map into its file, and one nobody knows is left out', () => {
  for (const look of [...Object.keys(LOOKS), 'pink', 'toString', undefined]) { const m = blankMap(512); if (look) m.meta.look = look; assert.equal(decodeMap(encodeMap(m)).meta.look, Object.hasOwn(LOOKS, look ?? '') ? look : undefined); }
});
test('in winter snow always lies and no rain falls; in autumn no snow; a green map keeps its weather', () => {
  for (const kind of Object.keys(KINDS)) { const a = on('winter', w(kind)); assert.ok(a.lying >= 0.9 && !a.rain && !a.wet, kind); const b = on('autumn', w(kind)); assert.ok(!b.snow && !b.lying, kind); const c = on('northern', w(kind)); for (const q of [a, b, c]) for (const k in q) assert.ok(Number.isFinite(q[k]), `${kind} ${k}`); assert.ok(c.cloud <= 1); }
  assert.ok(on('winter', w('rain')).snow > 0.3, 'what would be rain is snow'); const q = w('rain'); assert.equal(on(undefined, q), q);
});
test('a road drawn by hand starts at the road beside it, and can be bent and taken away again', () => {
  const old = [[2.7, -100, 0, 100, 0]], line = []; for (let z = 4; z < 90; z += 3) line.push([10, z]); const made = draw(line, old); assert.ok(Array.isArray(made) && made.length, `${made}`); const first = pointsOf(made[0])[0]; assert.ok(Math.abs(first[1]) < 0.5, `begins at ${first}`);
  const roads = [...old, ...made], [i, parts] = bend(roads, 10, 50, 24, 50, 30); assert.equal(i, 1); assert.ok(nearest(parts, 24, 50).d < 5, `${nearest(parts, 24, 50).d} m off`); assert.deepEqual(roads[1], made[0], 'what was there is not touched');
  const left = erase(roads, 10, 50, 12), l = left.roads || left; assert.ok(nearest(l, 10, 50).d > 8 && nearest(l, 10, 10).d < 1, 'only what is under the brush goes');
});
test('trees painted by hand stand there, and those cleared are gone, the same for everyone', () => {
  const m = decodeMap(new Uint8Array(readFileSync(new URL('../maps/official/valley.g3map', import.meta.url)))), count = (T, x, z, r) => { let c = 0; for (let i = 0; i < T.n; i++) if (Math.hypot(T.x[i] - x, T.z[i] - z) < r) c++; return c; }, T0 = plant(m); let at = null;
  for (let i = 0; i < T0.n && !at; i++) if (count(T0, T0.x[i], T0.z[i], 20) > 12) at = [T0.x[i], T0.z[i]]; m.meta.grown = paint([], ...at, 20, 0); assert.ok(count(plant(m), ...at, 16) === 0, 'cleared');
  m.meta.grown = paint(m.meta.grown, ...at, 20, 1); const A = plant(m), B = plant(decodeMap(encodeMap(m))); assert.ok(count(A, ...at, 16) > 3, 'planted'); assert.equal(A.n, B.n); assert.deepEqual([...A.x.slice(0, A.n)], [...B.x.slice(0, B.n)]);
  for (let i = 0; i < PAINTS + 50; i++) m.meta.grown = paint(m.meta.grown, (i % 30) * 15 - 220, Math.floor(i / 30) * 15 - 200, 6, i & 1) || m.meta.grown; assert.ok(m.meta.grown.length <= PAINTS); decodeMap(encodeMap(m));
});
