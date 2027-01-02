// A base always has a car to take (server/garage.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankMap } from '../shared/terrain.js';
import { Game } from '../server/game.js';
import { OWN } from '../server/garage.js';
import { newCar, stand, upright } from '../shared/car.js';

const field = () => {
  const map = blankMap(1024), at = (x, z) => ({ x, z }); map.meta.course = null; map.meta.spawn = at(0, 0); map.meta.battle = { bases: [at(-300, 0), at(300, 0)], flags: [at(0, 200), at(0, 0), at(0, -200)] }; map.meta.roads = [[3, -300, 0, 0, 0, 300, 0]];
  let a = 31; const luck = () => { a = (a * 16807) % 2147483647; return a / 2147483647; }, g = new Game({ hash: 'x', map }, { battle: 2, luck }), G = g.garage; g.battle.fill = () => {}; for (const p of [...g.players.values()]) g.players.delete(p.id);
  const person = (team, x, z, yaw = 0) => { const p = g.add('Ada', null); p.team = p.s.team = team; p.squad = 0; g.battle.clean(p); g.spawn(p, null); Object.assign(p.s, { x, z, y: 0, yaw, aimYaw: yaw }); return p; };
  return { map, g, G, person, run: (s, each) => { for (let i = 0; i < s * 60; i++) { g.update(); each?.(); } } };
}, away = (map, c, x, z) => { stand(map, c, x, z, 0); c.alone = 0; };
const cars = (map) => map.cars.filter((c) => !c.kind);   // (the helicopters have tests of their own, heli.test.js)
test('the cars begin at the bases, two at each, beside the road and turned to drive out', () => {
  const { map, G } = field(); assert.equal(cars(map).length, 4); for (const b of G.bases) { assert.equal(G.waiting(b), 2); assert.ok(b.spots.length >= 3); for (const p of b.spots) { assert.ok(Math.abs(p.z) > 3 && Math.abs(p.z) < 25, `${p.z} m from the road`); assert.ok(Math.sign(Math.sin(p.yaw)) === -Math.sign(b.x), 'towards the flags'); } }
});
test('a base has a car again within 15 s of a wreck, and the wreck lies on for its time', () => {
  const { map, G, run } = field(), b = G.bases[0], mine = map.cars.filter((c) => G.at(b, c)); for (const c of mine) G.hurt(c, 200); assert.equal(G.waiting(b), 0); const places = mine.map((c) => [c.x, c.z]);
  run(15); assert.equal(G.waiting(b), 1); assert.ok(mine.every((c) => c.hp <= 0), 'still lying there'); assert.equal(cars(map).length, 5); const c = map.cars.find((q) => G.at(b, q) && q.hp > 0); for (const [x, z] of places) assert.ok(Math.hypot(c.x - x, c.z - z) > 5, 'not in the wreck'); assert.ok(upright(c));
  run(90); assert.ok(mine.every((q) => q.hp > 0), 'and the wrecks are cars again'); assert.ok(cars(map).length <= OWN);
});
test('driven off: the one that stood empty the longest comes back, but not from where somebody is', () => {
  const { map, G, person, run } = field(), b = G.bases[0], [p, q] = map.cars.filter((c) => G.at(b, c)), near = person(2, 52, 300); away(map, p, 50, 300); away(map, q, -80, -300); p.alone = 9999; q.alone = 5000; near.s.aimYaw = 0;
  run(15); assert.equal(G.waiting(b), 1); assert.ok(G.at(b, q)); assert.ok(!G.at(b, p), 'somebody stands by it'); assert.equal(cars(map).length, 4);
});
test('no more than the map may have, and none behind those put down for testing', () => {
  const { map, G, run } = field(), all = () => { for (const c of map.cars) { c.hp = 100; c.seats[0] = 999; c.alone = 0; } }; for (const c of map.cars) away(map, c, (map.cars.indexOf(c) - 2) * 40, 350); all(); run(120, () => { for (const c of map.cars) if (G.bases.some((b) => G.at(b, c))) { away(map, c, map.cars.indexOf(c) * 30 - 100, 380); } all(); }); assert.equal(cars(map).length, OWN);
  const t = field(), c = newCar(t.map, 0, 300, 0); c.put = true; c.alone = c.idle = 0; t.map.cars.push(c); for (const q of t.map.cars) if (q !== c) { away(t.map, q, t.map.cars.indexOf(q) * 40, -350); } t.run(16, () => { for (const q of t.map.cars) q.alone = 0; }); assert.equal(t.map.cars.at(-1), c); assert.equal(cars(t.map).length, 5);
});
test('none appears on top of anyone, and bots leave the last one to the people on their side', () => {
  const { map, G, person, run } = field(), b = G.bases[0], own = map.cars.filter((c) => G.at(b, c)); for (const p of b.spots) person(1, p.x + 1, p.z); for (const c of own) away(map, c, map.cars.indexOf(c) * 50, 400); run(30); assert.equal(G.waiting(b), 0, 'somebody stands in every place');
  const t = field(), B = t.G.bases[0], [x, y] = t.map.cars.filter((c) => t.G.at(B, c)); assert.equal(t.G.saved(x, 1), false); t.person(1, 0, 400); assert.equal(t.G.saved(x, 1), false, 'there are two'); away(t.map, y, 0, 0); assert.equal(t.G.saved(x, 1), true); assert.equal(t.G.saved(x, 2), false);
});

test('a destroyed HQ cannot supply forward vehicles, surviving aircraft remain usable and defender supply continues', async () => {
  const { IMPACT } = await import('../shared/last-resort.js');
  const { map, g, G } = field();
  const first = G.bases[0], second = G.bases[1];
  g.battle.push = { side: 1, resort: { phase: IMPACT } };
  const c = map.cars.find(v => v.kind && v.supplyTeam === 1);
  assert.ok(c);
  const hp = c.hp;
  assert.equal(G.home(c), false);
  assert.equal(c.hp, hp);
  G.forward(1, { x: -110, z: 0 }, [{ x: -110, z: 0, yaw: 0 }]);
  for (const q of cars(map)) q.hp = 0;
  g.tick = 100000;
  first.since = second.since = 1;
  G.supply();
  assert.equal(G.waiting(first), 0);
  assert.ok(G.waiting(second) > 0);
});
