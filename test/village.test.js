// The village on the official map (tools/make-village.js), and what a finished map may say of itself: flags, roads, clearings
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decodeMap, encodeMap } from '../shared/terrain.js';
import { offRoad } from '../shared/trees.js';
import { packHouses, toHouse, unpackHouses } from '../shared/houses.js';
import { Client } from '../public/js/net.js';
import { parked } from '../shared/car.js';
import { Nav } from '../server/nav.js';
import { BATTLE, HOUSES, ROADS, village } from '../tools/make-village.js';

const old = decodeMap(readFileSync(new URL('../maps/official/valley.g3map', import.meta.url))), missing = village(old), bytes = encodeMap(old), map = decodeMap(bytes), T = map.trees, list = map.houses.list;
const inside = (x, z, r) => list.some((h) => { const [u, v] = toHouse(h, x, z); return Math.abs(u) < h.w * 1.5 + r && Math.abs(v) < h.d * 1.5 + r; });
test('every house has room, and the file keeps them, the flags and the roads', () => {
  assert.deepEqual(missing, []); assert.equal(list.length, HOUSES.length); assert.deepEqual(map.meta.battle, BATTLE); assert.equal(map.meta.course, null); assert.deepEqual(map.meta.roads, old.meta.roads);
  assert.deepEqual([...encodeMap(map)].length, bytes.length); assert.deepEqual([T.n, T.x], [old.trees.n, old.trees.x], 'both ends plant the same woods');
});
test('no tree on a road or in a house, and none of the cars parked against one', () => {
  for (let k = 0; k < T.n; k++) { assert.ok(offRoad(map.meta.roads, T.x[k], T.z[k]) > 2, `a tree on the road at ${T.x[k]}, ${T.z[k]}`); assert.ok(!inside(T.x[k], T.z[k], 0.5), `a tree in a house at ${T.x[k]}, ${T.z[k]}`); }
  const cars = parked(map); assert.equal(cars.length, 4); for (const c of cars) assert.ok(!inside(c.x, c.z, 4));
});
test('the roads are open on foot and by car, and lead from every flag to every other', () => {
  for (const wheels of [false, true]) {
    const nav = new Nav(map, wheels), { flags, bases } = map.meta.battle, way = nav.field(17, 0);
    for (const { p } of ROADS) for (let i = 1; i < p.length; i++) for (let t = 0; t <= 1; t += 0.05) { const x = p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t, z = p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t; assert.ok(nav.open(x, z), `closed ${wheels ? 'for cars ' : ''}at ${x}, ${z}`); }
    for (const f of [...flags, ...bases]) assert.ok([0, 4, -4, 8, -8].some((d) => way[nav.at(f.x + d, f.z)] < 400), `no way to ${f.x}, ${f.z}`);
  }
});
test('every flag can be held from a house, and stands clear of its walls', () => {
  for (const f of map.meta.battle.flags) { assert.ok(list.some((h) => Math.hypot(h.x - f.x, h.z - f.z) < 13), `no house at ${f.x}, ${f.z}`); assert.ok(!inside(f.x, f.z, 3)); }
});
test('a map that says something senseless of itself is turned away', () => {
  const said = (meta) => encodeMap({ ...old, meta: { ...old.meta, ...meta } }); for (const bad of [{ roads: [[3, 1, 2]] }, { roads: [['a', 1, 2, 3, 4]] }, { clear: [[1, 2]] }, { thin: 'all' }, { thin: [[1, 2, 0, 1]] }, { battle: { bases: [{ x: 0, z: 0 }], flags: [{ x: 0, z: 0 }] } }, { battle: { bases: [{ x: 0, z: 0 }, { x: 9999, z: 0 }], flags: [{ x: 0, z: 0 }] } }]) assert.throws(() => decodeMap(said(bad)), JSON.stringify(bad));
});
test('the houses that are drawn are the ones that are hit', () => {
  const own = decodeMap(bytes), first = own.houses.list; let drawn = first; const c = new Client({ url: 'ws://nowhere', onHouses: () => { drawn = c.map.houses.list; } });   // (drawn: what the picture took, first from the map file)
  c.waits = true; c.built = unpackHouses(packHouses(list)); c.ready('x', own); assert.notEqual(own.houses.list, first); assert.equal(drawn, own.houses.list);
});
