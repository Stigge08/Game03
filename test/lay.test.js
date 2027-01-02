// Bases, flags, villages, roads and ships' places put on new land (shared/lay.js), and moved afterwards
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankMap, CELL, quantize, decodeMap, encodeMap, generate, heightAt, waterAt } from '../shared/terrain.js';
import { arrange, gradeRoads, housePad, level, setDown, shipFits, thingsOf } from '../shared/lay.js';
import { beyond, fortsOf } from '../shared/fort.js';
import { design, place, reseat } from '../shared/build.js';
import { army } from '../shared/houses.js';
import { streetLayout } from '../shared/street.js';
import { offRoad } from '../shared/trees.js';

const wet = (m, p) => { const w = waterAt(m, p.x, p.z); return w !== null && w > heightAt(m, p.x, p.z); }, far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const make = (kind, s, size = 1024, more = {}) => { const m = generate({ kind, size, seedLand: s, seedMountains: s * 7, seedWater: s * 13, seedSea: s * 31, seedPlace: s, seedWoods: s, sea: kind === 'coast' ? 0.45 : 0.65, ...more }), bare = m.h.slice(); return { m, bare, missing: arrange(m, m.meta.params) }; };
const all = [make('inland', 8), make('coast', 9), make('island', 10), make('islands', 19), make('inland', 6, 512)];

test('every kind of land gets two bases, its flags, roads and houses, all on dry ground', () => {
  for (const { m, missing } of all) {
    const { battle, forts, roads, ships, params } = m.meta, name = `${params.kind} ${m.size}`;
    assert.equal(battle.flags.length, 6, name);
    assert.ok(far(...battle.bases) > m.size * 0.38, name);
    if (m.size === 1024) { assert.deepEqual(missing, [], name); assert.equal((forts?.length || 0) + (ships?.length || 0), 2, `${name}: a base or a ship for either side`); }
    const [a, b] = battle.bases;
    for (const group of [1, 2, 3]) {
      const pair = battle.flags.filter(f => f.group === group);
      assert.equal(pair.length, 2);
      const [p, q] = pair;
      const offset = ((p.x - q.x) * (a.x - b.x) + (p.z - q.z) * (a.z - b.z)) / far(a, b);
      assert.ok(Math.abs(offset) <= 28.01);
    }
    for (const p of [...battle.bases, ...battle.flags]) assert.ok(!wet(m, p), `${name}: ${p.x}, ${p.z} is under water`);
    for (const f of fortsOf(m)) { const y = heightAt(m, f.x, f.z); for (let a = 0; a < 16; a++) assert.ok(Math.abs(heightAt(m, f.x + Math.sin(a) * 38, f.z + Math.cos(a) * 38) - y) < 0.1, `${name}: a base on a slope`); for (const q of battle.flags) assert.ok(beyond(f, q.x, q.z) > 14); }
    const houses = m.houses.list.filter((h) => !army(h.m)); assert.ok(houses.length > 8 && m.houses.list.length <= 120, `${name}: ${houses.length} houses`); for (const h of houses) { assert.ok(!wet(m, h)); assert.ok(offRoad(roads, h.x, h.z) > 2, `${name}: a road through a house`); }
    assert.ok(roads.length > (params.kind === 'islands' ? 0 : 2) && roads.every((r) => r.length <= 81)); if (params.kind === 'inland') assert.ok(!ships); for (const s of ships || []) assert.ok(shipFits(m, s));
  }
});
test('the file brings back the very same map, and one can drive or walk along its roads', () => {
  for (const { m } of all) {
    const d = decodeMap(encodeMap(m)); for (const k of ['battle', 'forts', 'roads', 'ships', 'woods', 'laid', 'clear', 'lamps']) assert.deepEqual(d.meta[k], m.meta[k], k); assert.equal(d.trees.n, m.trees.n); assert.equal(d.houses.list.length, m.houses.list.length);
    let steep = 0, n = 0; for (const r of m.meta.roads) for (let i = 1; i + 3 < r.length; i += 2) { const l = Math.hypot(r[i + 2] - r[i], r[i + 3] - r[i + 1]); if (l < 1) continue; n++; const a = { x: r[i], z: r[i + 1] }, b = { x: r[i + 2], z: r[i + 3] }; if (Math.abs(heightAt(m, a.x, a.z) - heightAt(m, b.x, b.z)) / l > 0.7) steep++; const w = waterAt(m, a.x, a.z); assert.ok(w === null || w - heightAt(m, a.x, a.z) < 1.3, `a road ${w - heightAt(m, a.x, a.z)} m under water`); } assert.ok(steep <= n * 0.03, `${steep} of ${n} pieces are too steep`);
  }
});
test('a base that is moved leaves the land behind it as it was, and what is kept stays', () => {
  const { m, bare } = make('inland', 8), T = thingsOf(m), old = T.bases[0], before = thingsOf(m); let to = null; for (const [a, b] of [[20, 0], [-20, 0], [0, 20], [0, -20]]) to ||= { ...old, x: old.x + a, z: old.z + b }; setDown(m, bare, { ...T, bases: [to, T.bases[1]] });
  assert.deepEqual(m.meta.battle.bases[0], { x: to.x, z: to.z }); let other = 0; const free = (x, z) => fortsOf(m).every((f) => beyond(f, x, z) > 45) && offRoad(m.meta.roads, x, z) > 30; for (let k = 0; k < m.h.length; k++) { const x = (k % m.n) * 2 - m.half, z = Math.floor(k / m.n) * 2 - m.half; if (Math.abs(m.h[k] - bare[k]) > 0.03 && free(x, z)) other++; } assert.equal(other, 0, `${other} points of the land were left changed`);
  const keep = { bases: before.bases, houses: before.houses }; arrange(m, { ...m.meta.params, seedPlace: 77 }, keep, bare); assert.deepEqual(m.meta.battle.bases, before.bases.map(({ x, z }) => ({ x, z }))); assert.ok(thingsOf(m).houses.length >= before.houses.length - 4);
});
test('either kind of base will do, for each side by itself', () => {
  for (const [base1, base2] of [[1, 1], [1, 2], [2, 1], [2, 2]]) {
    const { m, missing } = make('island', 10, 1024, { base1, base2 }), T = thingsOf(m); assert.deepEqual(missing, []); [base1, base2].forEach((want, i) => { const b = T.bases[i]; assert.equal(b.walls, want === 1); assert.equal(!!b.ship, want === 2); if (b.ship) { assert.ok(shipFits(m, b.ship)); assert.ok(!wet(m, b), 'its landing place is dry'); assert.ok(far(b, { x: b.ship[0], z: b.ship[1] }) < 330); } });
    assert.deepEqual(thingsOf(decodeMap(encodeMap(m))).bases, T.bases);
  }
  const { m, missing } = make('inland', 8, 1024, { base1: 2 }); assert.ok(thingsOf(m).bases.every((b) => b.walls)); assert.equal(missing.length, 1);   // (no sea: the other kind, and it says so)
});
test('streetlights put there by hand stay, and only where one can stand', () => {
  const { m, bare } = make('inland', 8), T = thingsOf(m), all = streetLayout(m), l = all.find((f) => f.px % 1 !== 0), t = 4; let at = null; for (let k = 0; k < 400 && !at; k++) { const x = Math.round(l.px + (k % 20) * 2 - 20), z = Math.round(l.pz + Math.floor(k / 20) * 2 - 20); if (streetLayout(m, [x, z, t]).length) at = { x, z, t }; }
  assert.ok(at); setDown(m, bare, { ...T, lamps: [at] }); const d = decodeMap(encodeMap(m)); assert.deepEqual(d.meta.lamps, [[at.x, at.z, t]]); assert.ok(streetLayout(d).some((f) => f.px === at.x && f.pz === at.z)); const r = m.meta.roads[0]; assert.equal(streetLayout(m, [r[1], r[2], 0]).length, 0, 'not on a road');
});

test('a base that moves with the roads kept: roads, flags and the houses on untouched ground stay as they are', () => {
  const m = generate({ kind: 'inland', seedLand: 8, seedMountains: 56, seedWater: 104, seedSea: 248, seedPlace: 8, seedWoods: 8, villages: 3 }), bare = m.h.slice(); arrange(m, m.meta.params);
  const T = thingsOf(m), roads = JSON.stringify(m.meta.roads), old = new Set(T.houses), was = { h: m.h.slice(), forts: m.meta.forts || [] };
  setDown(m, bare, { ...T, bases: T.bases.map((b, i) => (i ? b : { ...b, x: b.x + 6 })), stay: true, was: was.h });
  const now = thingsOf(m); assert.equal(JSON.stringify(m.meta.roads), roads); assert.equal(now.flags.length, T.flags.length);
  assert.ok(now.houses.filter((h) => old.has(h)).length > T.houses.length / 2, 'most houses were made anew');
});

test('grading keeps a climb, levels the lanes and blends a crossing from either road order', () => {
  const m = blankMap(512);
  for (let k = 0; k < m.h.length; k++) {
    const x = k % m.n * CELL - m.half, z = Math.floor(k / m.n) * CELL - m.half;
    m.h[k] = 50 + x * 0.18 + z * 0.25 + (k % 2 ? 1 : -1);
  }
  const raw = m.h.slice();
  m.meta.roads = [[3, -95, 0, 95, 0], [3, 0, -95, 0, 95]];
  gradeRoads(m);
  quantize(m);
  const y = x => heightAt(m, x, 0);
  assert.ok(y(70) - y(-70) > 20);
  for (let x = -70; x <= 70; x++) {
    assert.ok(Math.abs(y(x + 1) + y(x - 1) - 2 * y(x)) < 0.1);
    if (Math.abs(x) > 25) assert.ok(Math.abs(heightAt(m, x, 2) - heightAt(m, x, -2)) < 0.2);
  }
  assert.equal(m.h[0], raw[0]);
  const first = m.h.slice();
  m.h.set(raw);
  m.meta.roads.reverse();
  gradeRoads(m);
  quantize(m);
  assert.deepEqual(m.h, first);
});

test('rotated house on a mountainside can move to deep water without moving the water or changing terrain during preview', () => {
  const m = blankMap(512);
  for (let i = 0; i < m.h.length; i++) m.h[i] = (i % m.n * CELL - m.half) * 0.8;
  m.w.fill(3);
  const site = { type: 'barn', seed: 8, x: 90, z: 15, t: 3 };
  assert.equal(place(m, site), null);
  const before = m.h.slice(), pad = housePad(m, [{ ...site, ...design(site.type, site.seed) }]);
  assert.deepEqual(m.h, before);
  for (const [k, y] of pad) m.h[k] = y;
  const h = place(m, site);
  assert.ok(h);
  const next = { ...h, x: -84, t: 7 };
  for (const [k, y] of housePad(m, [next])) m.h[k] = y;
  const moved = reseat(m, next);
  assert.ok(moved);
  assert.equal(waterAt(m, next.x, next.z), 3);
  assert.ok(heightAt(m, next.x, next.z) > 3.5);
  assert.equal(heightAt(m, next.x - 4, next.z + 4), heightAt(m, next.x + 4, next.z - 4));
  assert.equal(heightAt(m, -120, 0), -96);
});

test('offshore fort has dry level ground and an underwater slope around its perimeter', () => {
  const m = blankMap(512), f = { x: 0, z: 0, t: 2 };
  m.h.fill(-20);
  m.w.fill(4);
  const { y } = level(m, f);
  assert.ok(y > 4.3);
  for (let x = -100; x <= 100; x += CELL) for (let z = -100; z <= 100; z += CELL) {
    if (beyond(f, x, z) <= 0) assert.equal(heightAt(m, x, z), y);
  }
  assert.ok(m.h.some(v => v < 4 && v > -20));
  assert.equal(heightAt(m, 130, 0), -20);
});
