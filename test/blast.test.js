import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankMap } from '../shared/terrain.js';
import { BTN, CMD, newSoldier, step } from '../shared/sim.js';
import { BLASTS, BOOM, FUSE, caught, fades, grenadeOf, toss } from '../shared/blast.js';
import { GUNS, NADES } from '../shared/weapons.js';
import { asTold, newCar } from '../shared/car.js';
import { EV, readEvent, readSelf, writeBlast, writeSelf, writeThrown } from '../shared/protocol.js';
import { Reader, Writer } from '../fieldkit/wire/codec.js';
import { Game } from '../server/game.js';

const flat = (course) => { const m = blankMap(1024); m.meta.course = course ? { x: 0, y: 0, z: 0 } : null; m.meta.spawn = { x: 0, z: 0 }; return m; }, idle = { seq: 0, mx: 0, mz: 0, yaw: 0, pitch: 0, buttons: 0, cmd: 0 };
const match = () => { const g = new Game({ hash: 'x', map: flat() }), m = g.current.map; g.fire.luck = () => 1; m.cars.length = 0; const add = (n, x, z, w = 1) => { const p = g.add(n, null); g.spawn(p, { x, z }); p.s.x = x; p.s.z = z; p.s.y = 0; p.safeTill = 0; p.s.weapon = w; return p; };
  const events = []; const tick = (n, f = () => ({})) => { for (let t = 0; t < n; t++) { for (const p of g.players.values()) step(m, p.s, { ...idle, ...f(p, t) }, (b) => g.combat.shoot(p, b, 0)); const blast = g.combat.blast; g.combat.blast = function (...a) { events.push(a); return blast.apply(this, a); }; g.update(); delete g.combat.blast; } }; return { g, m, add, tick, events }; };
test('the pistol: a shot for each press, also one made a little early; fifteen, then a reload', () => {
  const m = flat(), s = Object.assign(newSoldier(), { weapon: 2 }), at = []; for (let t = 0; t < 60; t++) step(m, s, { ...idle, buttons: BTN.AIM | BTN.FIRE }, () => at.push(t)); assert.equal(at.length, 1, 'held down it fires once');
  for (let t = 0; t < 14 * 14; t++) step(m, s, { ...idle, buttons: BTN.AIM | (t % 14 < 5 ? 0 : BTN.FIRE) }, () => at.push(t)); assert.equal(at.length, 15); assert.equal(s.mag2, 0); assert.equal(s.mag, 30, 'the rifle keeps its own'); step(m, s, { ...idle }); for (let t = 0; t < 200; t++) step(m, s, { ...idle, buttons: t < 3 ? BTN.FIRE | BTN.AIM : 0 }); assert.equal(s.mag2, 15); assert.equal(s.spare2, 45);
});
test('the launcher: one rocket, then a loaded tube comes out by itself, until there are none', () => {
  const m = flat(), s = Object.assign(newSoldier(), { weapon: 3 }), out = []; for (let t = 0; t < 1800; t++) step(m, s, { ...idle, buttons: BTN.AIM | (t % 20 < 10 ? BTN.FIRE : 0) }, (b) => out.push([t, b.gun])); assert.equal(out.length, 1 + GUNS[3].spare); assert.ok(out[1][0] - out[0][0] > 120 && out[1][0] - out[0][0] < 260, `${out[1][0] - out[0][0]} ticks between rockets`); assert.equal(s.weapon, 3); assert.equal(s.mag3 + s.spare3, 0);
});
test('a grenade leaves the hand, bounces, rolls to rest and does not go through walls or land', () => {
  const m = flat(true), s = Object.assign(newSoldier(), { x: 60, weapon: 1 }); let g = null; for (let t = 0; t < 200; t++) step(m, s, { ...idle, cmd: t ? 0 : CMD.GRENADE }, (b) => { g = b; g.at = t; }); assert.ok(g?.nade); assert.equal(s.nades, NADES - 1); assert.equal(s.weapon, 1, 'the rifle comes back'); assert.ok(g.at < 100, `out of the hand after ${g.at} ticks`);
  let rang = 0; for (let t = 0; t < FUSE * 60; t++) { toss(m, g, 1 / 60); if (g.rang > 1) rang++; assert.ok(g.y > 0.02, 'in the ground'); } assert.ok(rang > 1 && g.z > 14 && g.z < 40, `${rang} bounces, ${g.z} m`); assert.ok(Math.hypot(g.vx, g.vy, g.vz) < 1.5);
  const w = grenadeOf(m, Object.assign(newSoldier(), { x: 1.5, z: 3, y: 0, aimPitch: -0.7 })); for (let t = 0; t < 180; t++) toss(m, w, 1 / 60); assert.ok(w.z < 5, `through the wall: ${w.z}`);
});
test('a blast hurts less further off, behind cover and lying flat', () => {
  const m = flat(true), B = BLASTS[BOOM.grenade], s = (o) => Object.assign(newSoldier(), o); assert.equal(fades(B, 1), 1); assert.equal(fades(B, B.reach), 0);
  const near = caught(m, B, 60, 0.1, 0, s({ x: 62 })), far = caught(m, B, 60, 0.1, 0, s({ x: 65 })); assert.ok(near > far && far > 0); assert.ok(caught(m, B, 1.5, 0.1, 4.7, s({ x: 1.5, z: 5.9, crouch: true })) < caught(m, B, 60, 0.1, 0, s({ x: 61.2, crouch: true })) * 0.3, 'the wall');
});
test('rocket and grenade in a match: they go off where they land, once, hurt whoever is there, the thrower too', () => {
  const { add, tick, events } = match(), a = add('A', 0, 0, 3), b = add('B', 0.2, 40), c = add('C', 30, 40); tick(80, (p, t) => (p === a ? { buttons: BTN.AIM | (t > 30 && t < 40 ? BTN.FIRE : 0), yaw: 0.02, pitch: -0.012 } : {})); assert.equal(events.length, 1); assert.equal(events[0][0], BOOM.rocket); assert.equal(b.s.hp, 0, 'a rocket at his feet'); assert.equal(c.s.hp, 100); assert.equal(a.s.hp, 100);
  a.s.nades = 1; tick(420, (p) => (p === a ? { cmd: CMD.GRENADE, pitch: -1.4, mz: p.s.nades ? 0 : 1, buttons: BTN.WALK } : {})); assert.equal(events.length, 2); assert.equal(events[1][0], BOOM.grenade); assert.ok(a.s.hp < 40, `his own grenade: ${a.s.hp}`);
});
test('a car is hurt, burns, blows up with those inside, and another stands ready later', () => {
  const { m, add, tick, events } = match(), c = newCar(m, 0, 30, 0); Object.assign(c, { idle: 0, alone: 0 }); c.box = asTold(c); m.cars.push(c); const a = add('A', 0, 0, 3), b = add('B', 1.7, 30.3); tick(1, (p) => (p === b ? { cmd: CMD.USE } : {})); assert.equal(b.s.ride, 1);
  const shoot = () => tick(260, (p, t) => (p === a ? { buttons: BTN.AIM | (t > 200 && t < 210 ? BTN.FIRE : 0), yaw: 0.018, pitch: -0.02 } : {})); shoot(); assert.ok(c.hp > 20 && c.hp < 60, `after one rocket: ${c.hp}`); assert.ok(b.s.hp > 40, `inside: ${b.s.hp}`); assert.ok(c.y < 1.5, 'back on the ground'); shoot();
  assert.equal(c.hp, 0); assert.equal(b.s.ride, 0); assert.ok(b.s.hp === 0 || b.s.dead); assert.deepEqual(events.map((e) => e[0]), [0, 0, 2]); tick(41 * 60); assert.equal(c.hp, 100); assert.ok(Math.hypot(c.x - c.home.x, c.z - c.home.z) < 1);
});
test('a blast fells thin trees beside it, and thick ones only right at the trunk', () => {
  const { g, m } = match(), T = (m.trees = { n: 2, x: [2, -2], y: [0, 0], z: [0, 0], scale: [0.7, 1], turn: [0, 0], kind: [0, 0], r: [0.14, 0.28], down: new Map(), w: 128, cells: new Map([[64 * 128 + 64, [0]], [64 * 128 + 63, [1]], [63 * 128 + 64, [0]], [63 * 128 + 63, [1]]]) }); g.combat.blast(BOOM.rocket, 0, 0.3, 0, null); assert.deepEqual([...T.down.keys()], [0]); assert.ok(Math.sin(T.down.get(0) / 128 * Math.PI) > 0.9, 'away from it');
});
test('what is told of it survives the wire', () => {
  const w = new Writer(200); writeThrown(w, 3, { x: 1.5, y: 2, z: -3, vx: 4, vy: 5, vz: -16 }); writeBlast(w, 2, 7, 10, 1, -20); const r = new Reader(w.bytes()); assert.deepEqual(readEvent(r), { type: EV.THROWN, id: 3, x: 1.5, y: 2, z: -3, vx: 4, vy: 5, vz: -16 }); assert.deepEqual(readEvent(r), { type: EV.BLAST, kind: 2, by: 7, x: 10, y: 1, z: -20 });
  const s = Object.assign(newSoldier(), { mag2: 3, spare2: 44, mag3: 0, spare3: 2, nades: 1, pull: 9 }), v = new Writer(300); writeSelf(v, { id: 1, s, lastSeq: 1, alive: true }); const o = readSelf(new Reader(v.bytes())).s; for (const k of ['mag2', 'spare2', 'mag3', 'spare3', 'nades', 'pull']) assert.equal(o[k], s[k]);
});
