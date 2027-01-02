// Which modes a map is ready for (shared/modes.js), and that what is missing can be added
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decodeMap, encodeMap, generate } from '../shared/terrain.js';
import { arrange, thingsOf } from '../shared/lay.js';
import { badFlag, modesOf, readyFor } from '../shared/modes.js';
import { draw } from '../server/matches.js';

const make = (kind, s, more = {}) => { const m = generate({ kind, seedLand: s, seedMountains: s * 7, seedWater: s * 13, seedSea: s * 31, seedPlace: s, seedWoods: s, sea: 0.65, ...more }), bare = m.h.slice(); arrange(m, m.meta.params); return { m, bare }; };
const lacks = (m, mode) => modesOf(m)[mode].lacks.map((l) => l.fix);

test('the official map and new ones are ready for every mode, with either kind of base', () => {
  assert.deepEqual(readyFor(decodeMap(new Uint8Array(readFileSync(new URL('./maps/valley.g3map', import.meta.url))))), [0, 1]);
  for (const m of [make('inland', 8).m, make('island', 10, { base1: 2, base2: 1 }).m, make('island', 10, { base1: 2, base2: 2 }).m]) assert.deepEqual(readyFor(m), [0, 1], JSON.stringify(modesOf(m)));
});
test('what is missing is said, and added without moving the rest', () => {
  const { m, bare } = make('island', 10, { base1: 1, base2: 2 }), T = thingsOf(m), P = m.meta.params;
  assert.deepEqual(readyFor({ ...m, meta: { ...m.meta, battle: undefined, forts: undefined, ships: undefined } }), []);
  const poor = decodeMap(encodeMap(m)); delete poor.meta.ships; poor.meta.battle.flags.length = 2; assert.deepEqual(lacks(poor, 0), ['base2', 'flags']);
  const Q = thingsOf(poor); arrange(poor, { ...P, flags: 5, seedPlace: 77 }, { bases: [Q.bases[0], null], flags: Q.flags, more: 5, houses: Q.houses, woods: m.meta.woods }, bare.slice());
  assert.deepEqual(readyFor(poor), [0, 1], JSON.stringify(modesOf(poor))); const N = thingsOf(poor); assert.deepEqual(N.bases[0], T.bases[0]); assert.equal(N.flags.length, 5); for (const f of Q.flags) assert.ok(N.flags.some((q) => q.x === f.x && q.z === f.z), 'the flags that were there stay');
});
test('flags that stand badly count for nothing, and Breakthrough wants them one after the other', () => {
  const { m } = make('island', 10, { base1: 1, base2: 1 }), { bases, flags } = m.meta.battle; flags[1] = { x: flags[0].x + 4, z: flags[0].z }; assert.match(badFlag(m, flags, 1), /another flag/); flags[1] = { x: bases[0].x + 5, z: bases[0].z }; assert.match(badFlag(m, flags, 1), /base/); flags[1] = { x: 480, z: 480 }; assert.match(badFlag(m, flags, 1), /water/); assert.deepEqual(readyFor(m), []);
  const v = decodeMap(new Uint8Array(readFileSync(new URL('./maps/valley.g3map', import.meta.url)))), [a, b] = v.meta.battle.bases, l = Math.hypot(b.x - a.x, b.z - a.z), n = [-(b.z - a.z) / l, (b.x - a.x) / l]; v.meta.battle.flags = [-1, 0, 1].map((k) => ({ x: (a.x + b.x) / 2 + n[0] * k * 60, z: (a.z + b.z) / 2 + n[1] * k * 60 })); assert.deepEqual(lacks(v, 1).filter((f) => f === 'line'), ['line']); assert.ok(!lacks(v, 0).includes('line'));
});
test('only what is ready is drawn', () => {
  const modes = (m) => ({ a: [0], b: [], c: [0, 1] })[m], seen = new Set(); for (let k = 0; k < 40; k++) { const q = draw(['a', 'b', 'c'], [], () => k / 40, modes); seen.add(q.map + q.mode); } assert.deepEqual([...seen].sort(), ['a0', 'c0', 'c1']); assert.equal(draw(['b'], [], () => 0, modes), undefined);
});

test('editor groups survive saving, and two flag sectors cannot start Breakthrough', () => {
  const { m } = make('inland', 8);
  const flags = m.meta.battle.flags;
  assert.deepEqual(flags.map(f => f.group), [1, 1, 2, 2, 3, 3]);
  const saved = decodeMap(encodeMap(m));
  assert.deepEqual(saved.meta.battle.flags, flags);
  for (const f of saved.meta.battle.flags) if (f.group === 3) f.group = 2;
  assert.deepEqual(lacks(saved, 1), ['line']);
  assert.deepEqual(lacks(saved, 0), []);
});
