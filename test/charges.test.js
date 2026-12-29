// Assault's breach packs and their detonator, and Recon's proximity bomb (shared/charges.js, server/charges.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { blankMap } from '../shared/terrain.js';
import { Game } from '../server/game.js';
import { BTN, CMD, outfit, step } from '../shared/sim.js';
import { ID } from '../shared/clips.js';
import { newCar, sit } from '../shared/car.js';
import { newTank } from '../shared/tank.js';
import { BOOM } from '../shared/blast.js';
import { BREACH, CHARGE, CHARGES, NEAR, carried, inOf, outOf, placeOf, readCharges, ready, writeCharges } from '../shared/charges.js';
import { STONE, toWorld } from '../shared/houses.js';
import { place } from '../shared/build.js';
import { readSelf, writeSelf } from '../shared/protocol.js';
import { Reader, Writer } from '../fieldkit/wire/codec.js';

const idle = { seq: 0, mx: 0, mz: 0, yaw: 0, pitch: 0, buttons: 0, cmd: 0 }, dice = (s = 7) => () => (s = (s * 16807) % 2147483647) / 2147483647, ASSAULT = 0, RECON = 3;
function match(...who) {
  const map = blankMap(256); map.h.fill(20); map.meta.course = null; map.meta.spawn = { x: 100, z: 100 }; map.cars = []; const g = new Game({ hash: 'x', map }, { cars: false, luck: dice() });
  const all = who.map(([team, kit, x, z]) => { const p = g.add('A', null); p.team = p.s.team = team; p.kit = kit; g.spawn(p, null); outfit(p.s, kit); Object.assign(p.s, { x, z, id: p.id, weapon: CHARGE }); p.safeTill = 0; return p; });
  const run = (n, inputs = []) => { for (let t = 0; t < n; t++) { g.update(); all.forEach((p, i) => { p.safeTill = 0; if (p.alive && !p.s.dead) step(map, p.s, { ...idle, ...(typeof inputs[i] === 'function' ? inputs[i](t) : inputs[i]) }, (b) => g.combat.shoot(p, b, 0)); }); } }; return { g, map, all, run };
}
const lay = (yaw = 0, pitch = 0) => (t) => ({ yaw, pitch, buttons: t === 1 ? BTN.FIRE : 0 }), blow = (yaw = 0) => (t) => ({ yaw, cmd: t === 0 ? CMD.TOOL : 0, buttons: t === 60 ? BTN.FIRE : 0 });

test('three packs, one press each; more come only from an ammo pack, and they are told and predicted alike', () => {
  const { g, all: [p], run } = match([1, ASSAULT, 0, 0]); assert.equal(carried(p.s, BREACH), 3); for (let i = 0; i < 4; i++) { p.s.x = i * 2; run(30, [lay()]); } assert.equal(g.charges.list.length, 3); assert.equal(carried(p.s, BREACH), 0); assert.equal(p.s.weapon, CHARGE, 'one press too many does nothing');
  run(30 * 60, []); assert.equal(carried(p.s, BREACH), 0, 'not with time'); g.packs.drop(p, { pack: 2, x: p.s.x, y: p.s.y, z: p.s.z }); run(5 * 60, []); assert.equal(carried(p.s, BREACH), 1); run(9 * 60, []); assert.equal(carried(p.s, BREACH), 3); assert.ok(p.s.laid === 0); p.s.laid = 2; g.spawn(p, null); assert.equal(p.s.laid, 0, 'a new life has all'); p.s.laid = 2; const w = new Writer(256); writeSelf(w, p); assert.equal(readSelf(new Reader(w.bytes())).s.laid, p.s.laid);
});
test('only the detonator sets breach packs off, all of his at once and nobody else’s', () => {
  const { g, map, all: [p, mate, foe], run } = match([1, ASSAULT, 0, 0], [1, ASSAULT, 30, 0], [2, ASSAULT, 0, 25]); run(50, [lay(), lay()]); p.s.x = 6; run(90, [lay()]); assert.equal(ready(map, p.s), 2); assert.equal(g.charges.list.length, 3);
  g.combat.blast(BOOM.grenade, 0, 20.2, 1.5, foe); run(120); const c = newTank(map, 0, -6, 0); map.cars.push(c); c.seats[0] = foe.id; foe.s.ride = 1; c.vz = 6; for (let i = 0; i < 90; i++) { c.z = -6 + i * 0.15; g.charges.update(); g.tick++; } assert.equal(g.charges.list.length, 3, 'neither a grenade nor a tank over it'); assert.equal(g.charges.shot(0, 21, 5, 0, 20, 1, foe), null, 'nor a bullet');
  c.x = 60; c.z = 60; foe.s.ride = 0; c.seats[0] = 0; p.s.z = -20; run(90, [blow()]); assert.equal(g.charges.list.length, 1); assert.equal(g.charges.list[0].by, mate); assert.equal(p.s.weapon, 4, 'the detonator stays in his hand');
});
test('it sticks to a vehicle and goes with it, and beneath a tank it is the end of it', () => {
  const { g, map, all: [p], run } = match([1, ASSAULT, 0, 0]), c = newCar(map, 0, 3.6, 0.4); map.cars.push(c); c.idle = c.alone = 0; run(80, [lay(0, -0.3)]); const q = g.charges.list[0]; assert.equal(q.on, c); const l = [q.lx, q.ly, q.lz]; c.x += 40; c.qy = 0.6; c.qw = 0.8; g.charges.update(); const [x, y, z] = inOf(c, q.x - c.x, q.y - c.y, q.z - c.z); [x, y, z].forEach((v, i) => assert.ok(Math.abs(v - l[i]) < 1e-6)); assert.ok(q.x > 35);
  const [r] = readCharges(new Reader(writeCharges(new Writer(64), [q], map.cars).bytes())), at = placeOf(r, c); assert.ok(Math.hypot(at.x - q.x, at.y - q.y, at.z - q.z) < 0.06); assert.equal(r.owner, p.id); assert.ok(r.armed); run(90, [blow()]); assert.equal(c.hp, 0);
  const b = match([1, ASSAULT, 0, 0]); b.run(80, [lay()]); const t = newTank(b.map, 0, 1, 0); b.map.cars.push(t); b.all[0].s.z = -20; b.run(90, [blow()]); assert.equal(t.hp, 0);
});
test('on a stone wall it stays until the wall goes, and opens it', () => {
  const { g, map, all: [p], run } = match([1, ASSAULT, 60, 60]), h = place(map, { type: 'cottage', m: STONE, seed: 5, x: 3.3, z: -4.1, t: 0 }); g.build([h]); let q = null; const [hx, hz] = toWorld(h, 0, 0); Object.assign(p.s, { x: hx - 0.4, z: hz + 7, y: h.y }); for (let i = 0; i < 40 && !q; i++) { p.s.z -= 0.25; p.s.laid = 0; p.s.weapon = CHARGE; p.s.next = 0; run(20, [(t) => ({ yaw: Math.PI, buttons: t === 1 ? BTN.FIRE : 0 })]); q = g.charges.list.find((o) => Math.abs(o.ny) < 0.3); }
  assert.ok(q, 'it sticks to the wall'); const y = q.y; assert.ok(y > h.y + 0.8); run(60); assert.equal(q.y, y); g.charges.list = [q]; const was = JSON.stringify(h.b); p.s.x += 25; run(80, [blow()]); assert.notEqual(JSON.stringify(h.b), was);
  const b = g.charges.put(p, { charge: BREACH, x: 50, y: 23, z: 50, nx: 1, ny: 0, nz: 0, yaw: 0, on: null }); run(30); assert.ok(b.y < 20.1 && b.ny === 1, 'with nothing behind it, it falls');
});
test('the proximity bomb: beeps first, whoever runs gets away, whoever stays does not; not for its own side', () => {
  const start = () => { const m = match([1, RECON, 0, 0], [2, ASSAULT, 0, 30], [1, ASSAULT, 0, 28]); m.run(160, [lay()]); m.all[0].s.z = -30; return m; };
  const { g, all: [p, foe, mate], run } = start(), q = g.charges.list[0]; assert.equal(q.kind, NEAR); mate.s.z = 3; run(200); assert.equal(q.lit, 0); mate.s.z = 60; foe.s.z = q.z + 2; run(5); assert.ok(q.lit > 80, 'it beeps'); assert.equal(foe.s.hp, 100); run(95); assert.ok(foe.s.hp <= 0); assert.equal(foe.hurtBy, p); assert.equal(g.charges.list.length, 0);
  const edge = start(), outer = edge.all[1];
  outer.s.z = edge.g.charges.list[0].z + 3.5;
  edge.run(100);
  assert.ok(outer.s.hp > 0 && outer.s.hp < 100, 'breach pack falloff at 3.5 m');
  const b = start(), o = b.all[1]; o.s.z = b.g.charges.list[0].z + 4; b.run(100, [{}, (t) => (t > 30 ? { mz: 1, buttons: BTN.SPRINT } : {})]); assert.equal(b.g.charges.list.length, 0); assert.ok(o.s.hp > 60, `${o.s.hp} left: half a second to understand, and he runs`);
});
test('the bomb sticks to no vehicle, wakes for those in one, and an enemy’s bullet sets it off', () => {
  const { g, map, all: [p, foe], run } = match([1, RECON, 0, 0], [2, ASSAULT, 0, 40]), c = newCar(map, 0, 3.6, 0); map.cars.push(c); run(160, [lay(0, -0.2)]); const q = g.charges.list[0]; assert.equal(q.on, null); assert.ok(q.ny > 0.9); assert.equal(q.lit, 0, 'an empty car is nobody'); sit(map, foe.s, { car: 1, seat: 0 }); run(4); assert.ok(q.lit > 0);
  const b = match([1, RECON, 0, 0], [2, ASSAULT, 0, 20], [1, ASSAULT, 5, 20]); b.run(160, [lay()]); const o = b.g.charges.list[0], line = [0, 21, 8, o.x, o.y, o.z - 0.02]; assert.equal(b.g.charges.shot(...line, b.all[2]), null); assert.equal(b.g.charges.shot(...line, b.all[1]), o); b.g.combat.blast(BOOM.grenade, o.x + 1, o.y + 0.2, o.z, b.all[1]); assert.ok(o.lit > 0); b.run(10); assert.equal(b.g.charges.list.length, 0);
});
test('they go when he takes another class, and with the time', () => {
  const { g, all: [p], run } = match([1, ASSAULT, 0, 0]); run(40, [lay()]); outfit(p.s, RECON); run(2); assert.equal(g.charges.list.length, 0); outfit(p.s, ASSAULT); p.s.laid = 0; p.s.weapon = CHARGE; p.s.next = 0; run(40, [lay()]); g.charges.list[0].from = -1e6; g.charges.list[0].till = 0; run(2); assert.equal(g.charges.list.length, 0); assert.deepEqual(outOf({ qx: 0, qy: 0, qz: 0, qw: 1 }, 1, 2, 3), [1, 2, 3]);
});
test('it counts when his hand puts it there, he crouches for the ground, and the next one may follow at once', () => {
  const { g, map, all: [p], run } = match([1, ASSAULT, 0, 0]); run(3, [lay()]); assert.equal(p.s.act, ID.stick_charge_ground); assert.equal(g.charges.list.length, 0); run(15); assert.ok(p.s.crouch); assert.equal(g.charges.list.length, 0); run(12); assert.equal(g.charges.list.length, 1); assert.equal(carried(p.s, BREACH), 2);
  run(30, [(t) => ({ buttons: t === 8 ? BTN.FIRE : 0 })]); run(20); assert.equal(g.charges.list.length, 2, 'before the first movement is over'); run(120); assert.ok(!p.s.crouch && !p.s.act);
  p.s.x = 10; run(3, [lay()]); outfit(p.s, RECON); run(60); assert.equal(g.charges.list.length, 0, 'called off with the class');
  outfit(p.s, ASSAULT); p.s.weapon = CHARGE; p.s.next = 0; run(80, [lay()]); assert.equal(ready(map, p.s), 1); run(62, [blow()]); assert.equal(p.s.act, ID.press_detonator); assert.equal(g.charges.list.length, 1); run(20); assert.equal(g.charges.list.length, 0, 'at the press of the button');
});
