// The military bases: how they are laid out, the copy of the map that has them, the ways in and out, and what their walls stand
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../server/game.js';
import { decodeMap, encodeMap, heightAt, waterAt } from '../shared/terrain.js';
import { CONCRETE, GONE, K, MOST_HOUSES, houseHit, spot, toWorld } from '../shared/houses.js';
import { FORT, build, fortsOf, fromFort, inside, things, yard } from '../shared/fort.js';
import { fuel, plotOf } from '../shared/fire.js';
import { BLASTS, BOOM } from '../shared/blast.js';
import { depotsOf } from '../shared/fuel.js';
import { MEDPACK, PACKS } from '../shared/packs.js';
import { drive, leave, newCar, sit, speedOf } from '../shared/car.js';
import { newSoldier } from '../shared/sim.js';
import { newTank } from '../shared/tank.js';
import { Nav } from '../server/nav.js';

const load = () => decodeMap(new Uint8Array(readFileSync(new URL('./maps/valley.g3map', import.meta.url))));
const wall = (map, f) => map.houses.list.find((h) => h.m === CONCRETE && h.b.some((b) => b.k === K.rampart) && inside(f, h.x, h.z));
const out = (g, d, side = 0) => [g.x + Math.sin(g.yaw) * d - Math.cos(g.yaw) * side, g.z + Math.cos(g.yaw) * d + Math.sin(g.yaw) * side];

test('two bases, about 600 m apart, on level dry land, and the map keeps them', () => {
  const map = load(), forts = fortsOf(map); assert.equal(forts.length, 2); const [a, b] = forts, d = Math.hypot(a.x - b.x, a.z - b.z); assert.ok(d > 570 && d < 640, `${d} m apart`); assert.ok(map.houses.list.length <= MOST_HOUSES);
  assert.deepEqual(decodeMap(encodeMap(map)).meta.forts, map.meta.forts);
  for (const f of forts) { const y = heightAt(map, f.x, f.z); for (let u = -FORT.halfX; u <= FORT.halfX; u += 6) for (let v = -FORT.halfX; v <= FORT.halfX; v += 6) { if (!inside(f, f.x + u, f.z + v)) continue; assert.ok(Math.abs(heightAt(map, f.x + u, f.z + v) - y) < 0.1, `level at ${u} ${v}`); const w = waterAt(map, f.x + u, f.z + v); assert.ok(w === null || w < y, `dry at ${u} ${v}`); } }
});
test('out by both gates and to every flag, on foot and driving, and about as far for both sides', () => {
  const map = load(), all = []; for (const car of [false, true]) { const nav = new Nav(map, car), fields = map.meta.battle.flags.map((q) => nav.field(q.x, q.z)); for (const f of fortsOf(map)) { const y = yard(f); for (const p of [...y.gates, ...y.cars, y.tank]) { let best = null; for (const w of fields) { let m = Infinity; for (const u of [-4, 0, 4]) for (const v of [-4, 0, 4]) m = Math.min(m, w[nav.at(p.x + u, p.z + v)]); assert.ok(m < 700, `${car ? 'driving' : 'on foot'} from ${p.x | 0}, ${p.z | 0}: ${m}`); best = Math.min(best ?? m, m); } if (p === y.gates[0]) all.push(best); } } }
  for (const k of [0, 2]) assert.ok(Math.abs(all[k] - all[k + 1]) < 60, `nearest flag: ${all}`);
});
test('a tank drives in through both gates, and the wall stops it unhurt', () => {
  const map = load(); map.cars = []; for (const f of fortsOf(map)) {
    for (const g of yard(f).gates) { const [x, z] = out(g, 20), c = newTank(map, x, z, g.yaw + Math.PI); map.cars = [c]; for (let n = 0; n < 600 && !inside(f, c.x, c.z, -14); n++) drive(map, c, { mx: 0, mz: 1 }); assert.ok(inside(f, c.x, c.z, -13), 'through the gate'); }
    const g = yard(f).gates[0], [x, z] = out(g, 24, -11), c = newTank(map, x, z, g.yaw + Math.PI); map.cars = [c]; for (let n = 0; n < 600; n++) drive(map, c, { mx: 0, mz: 1 }); assert.ok(!inside(f, c.x, c.z), 'not through the wall'); assert.ok(speedOf(c) < 0.5);
  }
});
test('a truck drives into the hangar', () => { const map = load(); for (const f of fortsOf(map)) { const p = yard(f).tank, [x, z] = out(p, 22), c = newCar(map, x, z, p.yaw + Math.PI); map.cars = [c]; for (let n = 0; n < 240; n++) drive(map, c, { mx: 0, mz: n < 90 ? 0.6 : 0 }); assert.ok(Math.hypot(c.x - p.x, c.z - p.z) < 20 && c.hp === 100); } });
test('a launcher hit clears the struck rampart piece from either side even on the strongest concrete', () => {
  const game = new Game({ hash: 'x', map: load() }, { battle: 0 });
  game.update();
  game.ruins.luck = () => 0.999;
  const { map } = game.current;
  for (const [i, f] of fortsOf(map).entries()) {
    const h = wall(map, f), p = h.solids[Math.floor(h.solids.length / 2)];
    const u = (p.x0 + p.x1) / 2 + 0.2, v = (p.z0 + p.z1) / 2, side = i ? -1 : 1;
    const [x, z] = toWorld(h, u, v - side);
    const [endX, endZ] = toWorld(h, u, v + side);
    const y = h.y + 1.5, trace = () => houseHit(map, x, y, z, endX - x, 0, endZ - z);
    assert.equal(trace()?.house === h, true);
    game.combat.bullets.push({ x, y, z, vx: (endX - x) * 80, vy: 0, vz: (endZ - z) * 80,
      gun: 3, t: 0, gone: 0, back: 0, by: { id: 100 } });
    game.combat.update();
    assert.ok(!trace(), 'the shot leaves an opening at the point of impact');
  }
});
test('explosives open a wall wide enough for a tank, and the rest of it stands', () => {
  const g = new Game({ hash: 'x', map: load() }, { battle: 0 }), { map } = g.current, f = fortsOf(map)[0], gate = yard(f).gates[0], [x, z] = out(gate, 0.4, -11), y = heightAt(map, x, z); g.update();
  const h = map.houses.list.filter((q) => q.b.some((b) => b.k === K.rampart)).reduce((a, q) => (Math.hypot(q.x - x, q.z - z) < Math.hypot(a.x - x, a.z - z) ? q : a)), before = h.b.length; assert.ok(wall(map, f));
  for (let n = 0; n < 12; n++) { g.combat.blast(BOOM.charge, ...[x, y + 1, z], null); for (let t = 0; t < 30; t++) g.update(); } const gone = h.b.filter((b) => b.st === GONE || b.m).length; assert.ok(gone > 0, 'it breaks'); assert.ok(h.b.filter((b) => b.st !== GONE).length > before / 2, 'most of it stands');
});
test('a tank gets through where three breach packs went off, and not after one', () => {
  for (const [n, through] of [[1, false], [3, true]]) {
    const g = new Game({ hash: 'x', map: load() }, { battle: 0 }), { map } = g.current, f = fortsOf(map)[0], q = yard(f).gates[0]; g.update(); for (let i = 0; i < n; i++) { const [x, z] = out(q, 0.6, 18 - (i % 3 - 1) * 1.6); g.combat.blast(BOOM.charge, x, heightAt(map, x, z) + 1, z, null); for (let k = 0; k < 20; k++) g.update(); } for (let k = 0; k < 200; k++) g.update();
    const [x, z] = out(q, 18, 18), c = newTank(map, x, z, q.yaw + Math.PI); map.cars = [c]; for (let k = 0; k < 600 && !inside(f, c.x, c.z, -6); k++) drive(map, c, { mx: 0, mz: 1 }); assert.equal(inside(f, c.x, c.z, -6), through, `${n} packs`);
  }
});
test('one drops in inside the barracks, and the vehicles stand in their places', () => {
  const g = new Game({ hash: 'x', map: load() }, { battle: 32 }); for (let n = 0; n < 120; n++) g.update(); const { map } = g.current, forts = fortsOf(map); for (const f of forts) assert.ok(map.cars.filter((c) => inside(f, c.x, c.z)).length >= 4, 'vehicles'); for (const c of map.cars) assert.ok(c.y - heightAt(map, c.x, c.z) < 3, `on the ground, not on a roof: ${c.y - heightAt(map, c.x, c.z)}`);
  // the first time in a battle by the beds, after that in the hangar; and never where the fuel would take him along
  const near = (list, s) => list.some((q) => Math.hypot(q.x - s.x, q.z - s.z) < 0.1), y = yard(forts[1]), p = { s: {} }; const a = g.battle.bunk(forts[1], p), b = g.battle.bunk(forts[1], p); assert.ok(a.indoors && near(y.wakes, a), 'wakes in the barracks'); assert.ok(b.indoors && near(y.drops, b), 'then the hangar'); g.battle.fresh(); assert.ok(near(y.wakes, g.battle.bunk(forts[1], p)), 'a new battle');
  for (const f of forts) for (const q of [...yard(f).wakes, ...yard(f).drops]) for (const d of depotsOf(map)) assert.ok(Math.hypot(d.x - q.x, d.z - q.z) > BLASTS[BOOM.fuel].reach - 1, 'away from the fuel');
});
test('bots find their way out of the barracks and the gates', () => {
  let n = 77; const luck = () => { n = (n * 16807) % 2147483647; return n / 2147483647; }, g = new Game({ hash: 'x', map: load() }, { battle: 32, luck }), forts = fortsOf(g.current.map); for (let k = 0; k < 60 * 45; k++) g.update();
  const all = [...g.players.values()].filter((p) => p.alive && !p.s.dead && p.s.hp > 0), still = all.filter((p) => forts.some((f) => inside(f, p.s.x, p.s.z))); assert.ok(still.length < all.length / 4, `${still.length} of ${all.length} still in the base after 45 s`);
});
test('one gets out of a car that stands in deep water', () => {
  const map = load(); let at = null; for (let z = -210; z < -140 && !at; z += 4) for (let x = -150; x < -50 && !at; x += 4) { const w = waterAt(map, x, z); if (w !== null && w - heightAt(map, x, z) > 2) at = [x, z]; } assert.ok(at);
  const c = newCar(map, ...at, 0), s = newSoldier(); map.cars = [c]; s.id = 1; sit(map, s, { car: 1, seat: 0 }); for (let n = 0; n < 120; n++) drive(map, c, null); assert.ok(leave(map, s), 'out'); assert.equal(s.ride, 0);
});
test('a tank is as fast on the paved middle as on grass, and nothing burns there', () => {
  const map = load(), f = fortsOf(map)[0], c = newTank(map, f.x + 6, f.z - 26, 0); map.cars = [c]; for (let n = 0; n < 240; n++) drive(map, c, { mx: 0, mz: 1 }); assert.ok(speedOf(c) > 7, `${speedOf(c)} m/s`); assert.ok(inside(f, c.x, c.z));
  for (const p of yard(f).pads) assert.equal(fuel(map, plotOf(map, p.x, p.z)), 0); assert.ok([70, 78, 86, 94].some((d) => fuel(map, plotOf(map, f.x - 30, f.z - d)) > 0), 'grass outside burns');
});
test('the kit’s blocks fit a house', () => { for (const h of build({ x: 0, z: 0, t: 3 }, 0)) assert.ok(h.b.length <= 255 && h.w <= 15 && h.d <= 15); });
test('a tank gets out of the hangar and through both gates, and no barrier stands on the roads', () => {
  const map = load(); for (const f of fortsOf(map)) for (const g of yard(f).gates) {
    const [x, z] = out(g, -14), c = newTank(map, x, z, g.yaw); map.cars = [c]; for (let n = 0; n < 900 && inside(f, c.x, c.z, 16); n++) drive(map, c, { mx: 0, mz: 1 }); assert.ok(!inside(f, c.x, c.z, 15), `out at ${g.x | 0}, ${g.z | 0}`); assert.equal(c.hp, 100);
    for (const t of things()) { if (t.k !== 'barrier') continue; const [a, b] = fromFort(f, t.x, t.z), dx = a - g.x, dz = b - g.z, along = dx * Math.sin(g.yaw) + dz * Math.cos(g.yaw), side = Math.abs(dx * Math.cos(g.yaw) - dz * Math.sin(g.yaw)); if (along > 0 && along < 20) assert.ok(side > 4.8, `a barrier ${side} m from the middle of the road`); }
  }
  for (const f of fortsOf(map)) { const p = yard(f).tank, c = newTank(map, p.x, p.z, p.yaw); map.cars = [c]; for (let n = 0; n < 420; n++) drive(map, c, { mx: 0, mz: n < 200 ? 1 : 0 }); assert.ok(Math.hypot(c.x - p.x, c.z - p.z) > 12, 'out of the hangar'); assert.equal(c.hp, 100); }
});
test('a base has packs of its own, for its side alone, back a minute after they are used up', () => {
  const g = new Game({ hash: 'x', map: load() }, { battle: 32 }); for (let n = 0; n < 90; n++) g.update(); const own = g.packs.own; assert.equal(own.length, 8); assert.ok(own.every((q) => g.packs.list.includes(q) && (q.team === 1 || q.team === 2) && fortsOf(g.current.map).some((f) => inside(f, q.x, q.z)))); assert.equal(own.filter((q) => q.team === 1).length, 4);
  const q = own.find((o) => o.kind === MEDPACK), p = [...g.players.values()].find((o) => o.team === q.team), foe = [...g.players.values()].find((o) => o.team !== q.team); assert.ok(g.packs.for(q, p)); assert.ok(!g.packs.for(q, foe)); q.left = 0; g.packs.update(); assert.ok(!g.packs.list.includes(q)); g.tick += 59 * 60; g.packs.update(); assert.ok(!g.packs.list.includes(q)); g.tick += 90; g.packs.update(); assert.ok(g.packs.list.includes(q)); assert.equal(q.left, PACKS[q.kind].holds);
  g.battle.begin(); assert.equal(g.packs.list.filter((o) => o.own).length, 8, 'and once each in the next battle');
});
test('what stands about is solid where it is drawn', () => {
  const map = load(); for (const f of fortsOf(map)) for (const o of things()) { const [x, z] = fromFort(f, o.x, o.z); let d = 99; for (const h of map.houses.list) if (Math.hypot(h.x - x, h.z - z) < 40) for (const b of h.b) if (b.k === K[o.k]) { const [u, , v] = spot(h, b), [a, c] = toWorld(h, u, v); d = Math.min(d, Math.hypot(a - x, c - z)); } assert.ok(d < 0.2, `${o.k} at ${o.x}, ${o.z}: ${d.toFixed(2)} m off`); }
});
