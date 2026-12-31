import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blankMap } from '../shared/terrain.js';
import { asTold, carHit, drive, heading, newCar, seatFor, shellHit, sit, speedOf, toWorld } from '../shared/car.js';
import { ALONG, BOAT, EXACT, HULL, KIND, RADAR, SEATS, TURRET, TWIN, TWIN_GUN, floats, lowest, muzzle, newBoat, trunnion } from '../shared/boat.js';
import { angles, aimsAt, toHit } from '../shared/tank.js';
import { DECK } from '../shared/roofgun.js';
import { BTN, CMD, newSoldier, spawnSoldier, step } from '../shared/sim.js';
import { FLOATS, LINE } from '../shared/swim.js';
import { GUNS } from '../shared/weapons.js';
import { bulletOf, fly } from '../shared/bullets.js';
import { BOOM } from '../shared/blast.js';
import { readCars, readSelf, writeCars, writeSelf } from '../shared/protocol.js';
import { Reader, Writer } from '../fieldkit/wire/codec.js';
import { CELL_TREES } from './trees-at.js';
import { Game } from '../server/game.js';
import { harbour } from '../server/boats.js';

const RAD = Math.PI / 180, near = (a, b, e, what) => assert.ok(Math.abs(a - b) <= e, `${what}: ${a}, not ${b}`), idle = { seq: 0, mx: 0, mz: 0, yaw: 0, pitch: 0, buttons: 0, cmd: 0 };
// a sea 8 m deep; from x = 60 the ground rises, slowly (or as a quay, straight up), and is dry from about 127 on
const sea = (quay = false, size = 1024) => { const m = blankMap(size); m.meta.course = null; m.meta.spawn = { x: 200, z: 0 }; m.cars = []; for (let j = 0; j < m.n; j++) for (let i = 0; i < m.n; i++) { const x = i * 2 - m.half, k = j * m.n + i; m.h[k] = quay ? (x >= 100 ? 1.6 : -8) : Math.min(3, -8 + Math.max(0, x - 60) * 0.12); m.w[k] = 0; } return m; };
const go = (m, c, n, i, each) => { for (let t = 0; t < n; t++) { drive(m, c, i); each?.(t); } return c; }, put = (m, ...a) => { const c = newBoat(m, ...a); m.cars.push(c); return c; }, man = (id) => { const s = newSoldier(); s.id = id; return s; };

test('the boat is the one in the assets', () => {
  const v = JSON.parse(readFileSync(new URL('../assets/vehicles/attack_boat_generic/manifest.json', import.meta.url))).vehicle, t = v.tuning; near(BOAT.mass, t.massKg, 0, 'mass'); near(BOAT.cog, t.cogUp, 0, 'cog'); assert.ok(BOAT.top > t.waterTopSpeed * 1.5 && BOAT.turn / RAD > t.waterTurnDegPerS * 1.5, 'quicker than the workbench says, on purpose'); assert.ok(BOAT.slew > BOAT.turn * 1.5, 'its turret keeps up with its turning'); near(BOAT.lift / RAD, t.gunDegPerS, 1e-9, 'lift');
  near(lowest(0) / RAD, -4, 1e-6, 'over the bow'); near(lowest(-1) / RAD, -15, 1e-6, 'abeam'); assert.equal(GUNS[TWIN_GUN].name, 'Twin cannon'); assert.equal(DECK.pivot[2], -0.96);
});
test('it floats still, gets to its speed, leans into a turn, stops, and turns on the spot', () => {
  const m = sea(), c = put(m, -300, 0, Math.PI / 2); go(m, c, 200, null); near(c.y, BOAT.cog, 0.02, 'on the waterline'); assert.ok(c.still >= 30); go(m, c, 90, { mx: 0, mz: 1 }); assert.ok(angles(c).nose > 0.05, 'its bow rises'); go(m, c, 510, { mx: 0, mz: 1 }); near(speedOf(c), BOAT.top, 0.7, 'top'); near(c.z, 0, 0.01, 'straight');
  const h = heading(c); go(m, c, 90, { mx: 1, mz: 1 }); assert.ok(h - heading(c) > 0.4, 'right is right'); assert.ok(angles(c).lean > 0.1, 'and it leans right'); let n = 0; while (speedOf(c) > 0.3 && n++ < 900) drive(m, c, { mx: 0, mz: 0, hand: true }); assert.ok(n > 40 && n < 180, `stopped in ${n}`);
  go(m, c, 200, { mx: 0, mz: 0 }); const { x, z } = c, a = heading(c); go(m, c, 120, { mx: -1, mz: 0 }); assert.ok(heading(c) - a > 0.4, 'left'); near(Math.hypot(c.x - x, c.z - z), 0, 1.2, 'on the spot'); go(m, c, 300, { mx: 0, mz: -1 }); near(speedOf(c), -BOAT.back, 0.4, 'astern');
});
test('it runs up a beach and slides off again; a quay stops it', () => {
  const m = sea(), c = put(m, 40, 0, Math.PI / 2); go(m, c, 900, { mx: 0, mz: 1 }); assert.ok(c.x > 118 && c.x < 140, `aground at ${c.x}`); near(speedOf(c), 0, 0.1, 'still'); go(m, c, 700, { mx: 0, mz: -1 }); assert.ok(c.x < 110, `off again at ${c.x}`);
  const q = sea(true), d = put(q, 40, 0, Math.PI / 2); let hit = 0; go(q, d, 600, { mx: 0, mz: 1 }, () => { hit = Math.max(hit, d.hit); }); assert.ok(d.x < 95 && d.x > 89, `at ${d.x}`); assert.ok(hit > 6, `it struck with ${hit}`); assert.ok(floats(m, -100, 0, 0) && !floats(m, 118, 0, 0) && !floats(q, 99, 0, 0));
});
test('its turret goes by the bow, not over the stern, and holds its line as the boat turns', () => {
  const m = sea(), c = put(m, 0, 0, 0), s = man(1); sit(m, s, { car: 1, seat: 0 }); assert.equal(s.weapon, TWIN); const aim = (yaw, n = 300, more = {}) => { for (let t = 0; t < n; t++) step(m, s, { ...idle, yaw, ...more }); }; aim(2); near(c.gy, 2, 0.02, 'left'); let least = 9; for (let t = 0; t < 300; t++) { step(m, s, { ...idle, yaw: -2 }); least = Math.min(least, Math.abs(c.gy)); } near(c.gy, -2, 0.02, 'right'); assert.ok(least < 0.05, 'by way of the bow'); aim(Math.PI); near(Math.abs(c.gy), BOAT.round, 0.01, 'no further');
  aim(1); for (let t = 0; t < 80; t++) { step(m, s, { ...idle, yaw: 1, mx: 1 }); near(s.aimYaw, 1, 0.03, 'its line'); } assert.ok(Math.abs(heading(c)) > 0.5);
});
test('the barrels take turns, the rounds go where they are aimed, and it gets hot', () => {
  const m = sea(), c = put(m, 0, 0, 0), s = man(1), out = []; sit(m, s, { car: 1, seat: 0 }); const p = { x: 30, y: 1, z: 160 }, held = () => { const [yaw, pitch] = toHit(c, trunnion(c), p, GUNS[TWIN_GUN], BOAT.barrel); return { ...idle, yaw, pitch }; }; for (let t = 0; t < 240; t++) step(m, s, held()); for (let t = 0; t < 400; t++) step(m, s, { ...held(), buttons: BTN.FIRE }, (b) => out.push(b));
  assert.ok(out.length > 24 && out.length < 42, `${out.length} rounds`); const at = (b) => toWorld(c, [0, 0, 0]) && [b.x - c.x, b.z - c.z], [a, b] = out.map(at); near(Math.hypot(a[0] - b[0], a[1] - b[1]), 0.48, 0.02, 'apart'); let off = 0; for (const q of out) { while (q.z < p.z) { q.met = fly(m, q, 1 / 60); if (q.met) break; } off = Math.max(off, Math.hypot(q.x - p.x, q.y - p.y)); } assert.ok(off < 3.2, `${off} m off`);
});
test('bullets meet its hull, cabin and turret where they are, and its own rounds none of it', () => {
  const m = sea(), c = put(m, 0, 0, 0); c.gy = 1; c.box = asTold(c); const at = (x, y, z, dx, dy, dz) => carHit(m, x, y, z, dx, dy, dz); assert.equal(at(10, 0.5, 0, -20, 0, 0)?.of, c); assert.equal(at(10, 2.5, -1.5, -20, 0, 0)?.of, c); assert.equal(at(10, 2.5, 3, -20, 0, 0), null); assert.ok(at(3, 6, 2.75 + 2, 0, -5, 0), 'the barrels, turned'); assert.equal(at(0, 6, 6, 0, -4.2, 0), null, 'not where they were'); assert.ok(at(5, 3.6, -3.6, -10, 0, 0)?.radar); assert.ok(shellHit(m, 10, 0.5, 0, -20, 0, 0)); c.radar = 0; c.box = asTold(c); assert.equal(at(5, 3.6, -3.6, -10, 0, 0), null);
  const s = man(1); sit(m, s, { car: 1, seat: 2 }); for (const yaw of [0, 1.5, 3, -1.5]) { for (let t = 0; t < 3; t++) step(m, s, { ...idle, yaw }); const b = bulletOf(m, s, 1, true); near(Math.hypot(b.x - c.x, b.z - (c.z - 1.55)), 1.83, 0.05, 'round its ring'); assert.equal(carHit(m, b.x, b.y, b.z, b.vx, b.vy, b.vz), null); }
});
test('one gets in from the water and from a beach, and out into the water, also at speed', () => {
  const m = sea(), c = put(m, 0, 0, 0), s = man(1); Object.assign(s, { x: 3.4, z: -2, y: -LINE, swim: FLOATS, grounded: false }); assert.deepEqual(seatFor(m, s), { car: 1, seat: 0 }); step(m, s, { ...idle, cmd: CMD.USE }); assert.equal(s.ride, 1); assert.equal(s.swim, 0);
  for (let t = 0; t < 300; t++) step(m, s, { ...idle, mz: 1 }); assert.ok(speedOf(c) > 10); step(m, s, { ...idle, cmd: CMD.USE }); assert.equal(s.ride, 0); for (let t = 0; t < 60; t++) step(m, s, idle); assert.equal(s.swim, FLOATS, 'he swims'); assert.equal(c.seats[0], 0);
  const d = put(m, 118, 40, Math.PI / 2), q = man(2); go(m, d, 200, { mx: 0, mz: 1 }); d.vx = d.vz = 0; sit(m, q, { car: 2, seat: 1 }); step(m, q, { ...idle, cmd: CMD.USE }); assert.equal(q.ride, 0); for (let t = 0; t < 30; t++) step(m, q, idle); assert.ok(!q.swim && q.grounded, 'dry-shod, or nearly'); assert.ok(m.h.length && q.y > -1);
});
test('it travels: to its driver exactly, to all others nearly, beside a car and a helicopter’s kind', () => {
  const m = sea(), c = put(m, 0, 0, 1), s = man(3); m.cars.push(newCar(m, 200, 0, 0)); sit(m, s, { car: 1, seat: 0 }); for (let t = 0; t < 200; t++) step(m, s, { ...idle, mz: 1, mx: 0.4, yaw: 2 }); const w = new Writer(4096); writeSelf(w, { s, id: 3, alive: true, lastSeq: 1, car: c }); const got = readSelf(new Reader(w.bytes())); assert.equal(got.car.kind, KIND); for (const k of EXACT) assert.equal(got.car[k], c[k], k); assert.equal(got.s.weapon, TWIN);
  c.hp = 73; const v = new Writer(4096); writeCars(v, m.cars); const [o, car] = readCars(new Reader(v.bytes())); assert.equal(o.kind, KIND); assert.equal(o.hp, 73); near(o.gy, c.gy, 1e-3, 'turret'); near(o.x, c.x, 0.02, 'x'); assert.equal(o.seats[0], 3); assert.equal(o.radar, 1); assert.equal(car.kind, 0); assert.equal(car.hp, 100);
});
const dice = (n = 11) => () => { n = (n * 1103515245 + 12345) & 0x7fffffff; return n / 0x7fffffff; };
function field(seed = 11) {
  const map = sea(); map.meta.sea = { level: 0, open: 2 }; const flag = (x, z) => ({ x, z }); map.meta.battle = { bases: [{ x: 150, z: -300 }, { x: 150, z: 300 }], flags: [flag(145, 0), flag(300, 120), flag(300, -120), flag(400, 60), flag(400, -60)] }; map.trees = CELL_TREES(map, []); const g = new Game({ hash: 'x', map }, { battle: 2, luck: dice(seed) }), fleet = map.cars.filter((c) => c.kind === KIND); g.battle.fill = () => {}; map.cars.length = 0; g.garage.supply = () => {};
  const take = (p, team, x, z) => { p.team = p.s.team = team; g.battle.clean(p); if (!p.bot) g.spawn(p, null); else g.battle.bots.wake(p, null); Object.assign(p.s, { x, z, y: 3, air: 0, grounded: true }); p.safeTill = 0; return p; }, add = (c) => { c.idle = c.alone = 0; map.cars.push(c); g.garage.told(); return c; };
  return { g, map, fleet, add, sit: (p, c, seat) => sit(map, p.s, { car: map.cars.indexOf(c) + 1, seat }), person: (team, x, z) => take(g.add('Ada', null), team, x, z), bot: (team, x, z) => take(g.battle.bots.add(team), team, x, z), run: (s, each) => { for (let i = 0; i < s * 60; i++) { g.update(); if (each?.(i)) return true; } return false; } };
}
test('a map with a sea has a boat for either side, on the water by its base', () => { const { fleet, map } = field(); assert.equal(fleet.length, 2); fleet.forEach((c, k) => { assert.ok(floats(map, c.x, c.z, heading(c), 0.3)); assert.ok(Math.hypot(c.x - 150, c.z - [-300, 300][k]) < 90, `${c.x} ${c.z}`); }); const pond = sea(); for (let j = 0; j < pond.n; j++) for (let i = 0; i < pond.n; i++) if (Math.hypot(i * 2 - 512, j * 2 - 512) > 40) pond.h[j * pond.n + i] = 2; assert.equal(harbour(pond, { x: 60, z: 0 }), null, 'none on a pond'); });
test('blasts and bullets wear it down by what they are; then it burns, throws its crew out and goes to the bottom', () => {
  const { g, map, add, sit, person, run } = field(), c = add(newBoat(map, 0, 0, 0)), e = person(2, 200, 0), p = person(1, 210, 0); sit(e, c, 0); const [x, y, z] = toWorld(c, [2.1, 0.8, 0]); g.combat.blast(BOOM.rocket, x, y, z, p, true); assert.ok(c.hp > 55 && c.hp < 80, `a rocket leaves ${c.hp}`); assert.equal(e.s.hp, 100); assert.ok(Math.hypot(c.vx, c.vz) > 0.3, 'it is shoved');
  for (let k = 0; k < 4 && c.hp > 0; k++) g.combat.blast(BOOM.rocket, x, y, z, p, true); assert.equal(c.hp, 0); assert.equal(e.s.ride, 0); assert.ok(e.s.dead); run(4); assert.ok(c.y > -0.6, 'it still floats'); run(20); assert.ok(c.y < -4, `at ${c.y}`); assert.ok(run(30, () => c.hp === 100) || c.hp === 0); run(80); assert.equal(c.hp, 100); near(c.y, BOAT.cog, 0.1, 'afloat again at its place');
});
test('bots swim out to an empty boat, take it to the flag by the water and fight from it', () => {
  const { g, map, add, bot, run, person } = field(), c = add(newBoat(map, 100, 150, Math.PI)), a = bot(1, 134, 150), b = bot(1, 136, 156); assert.ok(run(70, () => c.seats[0] && c.seats[1]), `seats ${c.seats}, ${a.s.x} ${a.s.z} ${a.s.swim}`); assert.ok(run(60, () => Math.hypot(c.x - 145, c.z) < 75), `at ${c.x} ${c.z}`); const e = person(2, 142, 0); let shots = 0; const shoot = g.combat.shoot.bind(g.combat); g.combat.shoot = (p, q, k) => { if (p.s.weapon === TWIN) shots++; return shoot(p, q, k); }; run(40, () => { e.s.hp = 100; e.s.dead = false; e.alive = true; return shots > 10; }); assert.ok(shots > 10, `${shots} rounds`); assert.ok(c.hp > 90, `it is whole: ${c.hp}`);
});
test('two crews of bots fight each other on the water', () => {
  let done = 0; for (const seed of [3, 7]) { const { map, add, sit, bot, run } = field(seed), c = add(newBoat(map, 0, -60, 0)), d = add(newBoat(map, 0, 80, Math.PI)); for (const [q, t] of [[c, 1], [d, 2]]) for (let k = 0; k < 3; k++) sit(bot(t, 200, t * 9 + k), q, k); if (run(75, () => c.hp <= 0 || d.hp <= 0)) done++; } assert.ok(done >= 1, `${done} of 2`);
});
