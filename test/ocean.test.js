// The Ocean map as its tool makes it, and what a tropical map says of itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ocean } from '../tools/make-ocean.js';
import { decodeMap, encodeMap, heightAt } from '../shared/terrain.js';
import { M, PROPS, toHouse, toWorld } from '../shared/houses.js';
import { modesOf } from '../shared/modes.js';
import { berth, shipAt } from '../shared/ships.js';
import { afloat, newAmphib } from '../shared/amphib.js';
import { newBoat } from '../shared/boat.js';
import { drive } from '../shared/car.js';
import { Game } from '../server/game.js';
import { KINDS, warmed, weatherOn } from '../shared/weather.js';

test('the Ocean map: room for everything, both modes ready, nothing hangs in the air, and the file keeps it', () => {
  const { map, missing } = ocean(); assert.deepEqual(missing, []); assert.ok(modesOf(map).every((m) => m.ready));
  for (const h of map.houses.list) if (!h.b.every((b) => PROPS.has(b.k))) for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const [x, z] = toWorld(h, a * (h.w * M.cell / 2 - 0.1), b * (h.d * M.cell / 2 - 0.1)); assert.ok(h.y - heightAt(map, x, z) < 0.3, `a house at ${h.x}, ${h.z} hangs ${(h.y - heightAt(map, x, z)).toFixed(2)} m`); }
  const again = decodeMap(encodeMap(map)); assert.equal(again.meta.look, 'tropical'); assert.equal(again.houses.list.length, map.houses.list.length); assert.equal(again.trees.n, map.trees.n);
});
test('where it is tropical no snow falls or lies: it rains', () => {
  const w = { ...KINDS.blizzard, wet: 0, lying: 0.8, hour: 12 }, t = weatherOn({ meta: { look: 'tropical' } }, w); assert.equal(t.snow, 0); assert.equal(t.lying, 0); assert.ok(t.rain > 0.5 && t.wet >= 0.8 && t.haze <= 6);
  assert.equal(weatherOn({ meta: {} }, w), w); const clear = { ...KINDS.clear, wet: 0, lying: 0, hour: 12 }; assert.deepEqual(warmed(clear), clear);
});
test('the attackers get ashore dry: a transport drives out of the ship, and few of them swim', () => {
  const map = decodeMap(encodeMap(ocean().map)), h = map.houses.hulls[0], p = berth(h, 'place_transport_1'), c = newAmphib(map, p.x, p.z, p.yaw, p.y); map.cars = [c];
  for (let i = 0; i < 20 * 60; i++) drive(map, c, { mz: 0.7, mx: 0, buttons: 0, yaw: 0, pitch: 0 });
  assert.ok(afloat(map, c)); assert.equal(shipAt(map, c.x, c.z), null, 'it is still in the ship');
  let n = 3; const luck = () => (n = (n * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, g = new Game({ hash: 'x', map: decodeMap(encodeMap(ocean().map)) }, { battle: 32, luck }), b = g.battle; g.update(); b.start(1, 1);
  const swam = new Set(); let since = 0; for (let i = 0; i < 420 * 60 && since < 90 * 60 && b.push.round === 1 && b.push.sector < 3; i++) { g.update(); if (b.push.sector < 2) continue; since++; for (const q of g.players.values()) if (q.alive && q.team === b.push.side && q.s.swim && !shipAt(g.current.map, q.s.x, q.s.z) && Math.hypot(q.s.x - h.x, q.s.z - h.z) > 90) swam.add(q.id); }
  assert.ok(since > 0, 'the ship never fell'); assert.ok(swam.size <= 4, `${swam.size} swam over`);
});
test('until A is taken: no cars or tank for the attackers, and what they lost on their ship is soon there again; after it they have both', () => {
  let n = 5; const luck = () => (n = (n * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, map = decodeMap(encodeMap(ocean().map)), g = new Game({ hash: 'x', map }, { battle: 32, luck }), b = g.battle; g.update(); b.start(1, 1); const G = g.garage, B = b.push.home, h = map.houses.hulls[0], near = () => map.cars.filter((c) => (!c.kind || c.kind === 2) && Math.hypot(c.home.x - B.x, c.home.z - B.z) < 160).length;
  assert.equal(near(), 0); assert.ok(map.cars.some((c) => c.kind === 2)); for (const c of map.cars.filter((o) => G.soon(o))) { c.seats.fill(0); assert.ok(G.home(c), `kind ${c.kind} has no room to come back`); assert.equal(shipAt(map, c.x, c.z), h); }
  assert.ok(map.cars.filter((o) => G.soon(o)).length >= 5); b.push.sector = 3; G.supply(); assert.equal(near(), 2); assert.ok(map.cars.length <= 15);
});
test('nothing slips in under the quays or the floor of a ship: a boat and a transport driven wildly in there', () => {
  const map = decodeMap(encodeMap(ocean().map)), h = map.houses.hulls[0]; let s = 1; const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let t = 0; t < 45; t++) { const p = berth(h, ['place_boat_1', 'place_transport_1', 'place_transport_2'][t % 3]), c = t % 3 ? newAmphib(map, p.x, p.z, p.yaw, p.y) : newBoat(map, p.x, p.z, p.yaw); map.cars = [c]; let mz = 0, mx = 0, i = 0; for (; i < 1200; i++) { if (i % 50 === 0) { mz = rnd() < 0.6 ? 1 : -1; mx = rnd() * 2 - 1; } drive(map, c, { mz, mx, buttons: 0 }); if (toHouse(h, c.x, c.z)[1] < -92) break; }
    const [, z] = toHouse(h, c.x, c.z); if (i === 1200 && z > -44) assert.ok(c.y - h.y > 1.3, `under the floor at ${z}: ${c.y - h.y}`); }
});
test('a ruin is still a ruin after everything was mended', () => {
  const { map } = ocean(), g = new Game({ hash: 'x', map: decodeMap(encodeMap(map)) }, {}), list = g.current.map.houses.list, k = list.findIndex((h) => h.built), h = list[k]; assert.ok(h, 'no ruin on the map');
  const was = h.b.map((b) => [b.st, b.m]); g.ruins.mend(h); assert.deepEqual(h.b.map((b) => [b.st, b.m]), was);
});
