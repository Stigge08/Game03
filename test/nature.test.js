import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanNature, decodeMap, encodeMap, generate, heightAt, waterAt } from '../shared/terrain.js';
import { SQUARE, STONES, junipers, square } from '../shared/nature.js';
import { plant, treeAt } from '../shared/trees.js';

const valley = () => decodeMap(readFileSync(new URL('../maps/official/valley.g3map', import.meta.url)));
const made = (p) => { const m = generate(p); m.trees = plant(m); return m; };
const all = (map) => { const o = { junipers: junipers(map), ferns: [], stones: [] }, w = map.size / SQUARE; for (let b = 0; b < w; b++) for (let a = 0; a < w; a++) { const q = square(map, a, b); o.ferns.push(q.ferns); o.stones.push(q.stones); } return o; };
const each = (lists, f) => { let n = 0; for (const l of [lists].flat()) for (let k = 0; k < l.n; k++, n++) f(l.x[k], l.y[k], l.z[k], l, k); return n; };
const MAPS = { valley, 'random, 1024 m, lakes and rivers': () => made({ size: 1024, seedLand: 11, seedMountains: 12, seedWater: 13, lakes: 6, rivers: 3 }), 'random, 512 m, dry': () => made({ size: 512, seedLand: 51, seedMountains: 52, seedWater: 53, lakes: 0, rivers: 0 }) };
for (const [name, make] of Object.entries(MAPS)) test(`plants and stones follow the land: ${name}`, () => {
  const map = make(), o = all(map), area = (map.size / 1024) ** 2, s = map.meta.spawn, wet = (x, z) => { const w = waterAt(map, x, z); return w === null ? -99 : w - heightAt(map, x, z); };
  const j = each(o.junipers, (x, y, z) => { assert.ok(wet(x, z) < -1.9, 'a juniper by the water'); assert.ok(!treeAt(map, x, z, 3), 'a juniper under a tree'); assert.ok(Math.hypot(x - s.x, z - s.z) > 39, 'a juniper at the spawn'); assert.ok(Math.abs(y - heightAt(map, x, z)) < 0.1); });
  const f = each(o.ferns, (x, y, z) => { assert.ok(wet(x, z) < 0, 'a fern in the water'); assert.ok(treeAt(map, x, z, 4.6), 'a fern out in the open'); assert.ok(!treeAt(map, x, z, 0.2), 'a fern in a trunk'); });
  const t = each(o.stones, (x, y, z, l, k) => { assert.ok(wet(x, z) < 0.5, 'a stone in deep water'); assert.ok(y < heightAt(map, x, z), 'a stone on top of the ground'); assert.ok(l.kind[k] < STONES && l.scale[k] < 1.6, 'too big to walk through'); });
  assert.ok(j > 150 * area && j < 6000 * area, `${j} junipers`); assert.ok(f > 1500 * area && f < 60000 * area, `${f} ferns`); assert.ok(t > 2000 * area && t < 60000 * area, `${t} stones`);
});
test('the same map gives the same every time; another seed gives others; the amounts take away or add without moving the rest', () => {
  const map = valley(), key = (l) => l.id.map((id, k) => `${id}:${l.x[k]},${l.z[k]},${l.scale[k]}`), at = [9, 20], one = () => { const q = square(map, ...at); return [key(junipers(map)), key(q.ferns), key(q.stones)]; }, a = one(); assert.ok(a[0].length && a[1].length + a[2].length); assert.deepEqual(one(), a);
  map.meta.nature.seed = 2; assert.notDeepEqual(one()[0], a[0]); map.meta.nature = cleanNature({ junipers: 0.5 }); const half = new Set(junipers(map).id), whole = new Set(a[0]); assert.ok(half.size < whole.size * 0.6 && half.size > whole.size * 0.4); assert.ok(key(junipers(map)).every((k) => whole.has(k)));
  map.meta.nature = cleanNature({ junipers: 0, ferns: 0, stones: 0 }); assert.deepEqual(one(), [[], [], []]);
});
test('seed and amounts are kept in the map’s file; a file without them gets the usual ones, and nonsense is put right', () => {
  const map = valley(); assert.deepEqual(map.meta.nature, cleanNature()); map.meta.nature = { seed: 77, junipers: 1.5, ferns: 0, stones: 0.2 }; assert.deepEqual(decodeMap(encodeMap(map)).meta.nature, map.meta.nature);
  assert.deepEqual(cleanNature({ seed: 'x', junipers: 99, ferns: -1, stones: NaN }), { seed: 1, junipers: 2, ferns: 0, stones: 1 });
});
