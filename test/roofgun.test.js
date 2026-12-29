import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blankMap } from '../shared/terrain.js';
import { boxOf, carHit, newCar, sit, toWorld } from '../shared/car.js';
import { ROOF, SEAT, muzzle, onRoof, roofAim, sightLine } from '../shared/roofgun.js';
import { HATCH } from '../shared/tank.js';
import { strike } from '../shared/bullets.js';
import { BTN, CMD, newSoldier, spawnSoldier, step } from '../shared/sim.js';
import { readSelf, writeSelf } from '../shared/protocol.js';
import { Reader, Writer } from '../fieldkit/wire/codec.js';
import { Game } from '../server/game.js';

const RAD = Math.PI / 180, near = (a, b, e, what) => assert.ok(Math.abs(a - b) <= e, `${what}: ${a}, not ${b}`), idle = { seq: 0, mx: 0, mz: 0, yaw: 0, pitch: 0, buttons: 0, cmd: 0 };
const flat = () => { const m = blankMap(1024); m.meta.course = null; m.meta.spawn = { x: 0, z: 0 }; m.cars = []; return m; }, man = (id) => { const s = newSoldier(); s.id = id; return s; };
const manned = (yaw = 0) => { const m = flat(), c = newCar(m, 0, 0, yaw), s = man(1); m.cars = [c]; spawnSoldier(s, m); sit(m, s, { car: 1, seat: SEAT }); c.box = boxOf(c); return { m, c, s }; };

test('the gun is the one in the assets', () => {
  const b = readFileSync(new URL('../assets/vehicles/patrol_generic/patrol_generic_lod0.glb', import.meta.url)), j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12))), up = new Map(); j.nodes.forEach((n, i) => { for (const k of n.children || []) up.set(k, i); });
  const at = (name) => { let i = j.nodes.findIndex((n) => n.name === name), p = [0, 0, 0]; for (; i !== undefined; i = up.get(i)) { const { translation: t = [0, 0, 0], rotation: [x, y, z, w] = [0, 0, 0, 1] } = j.nodes[i], [a, d, e] = p, u = 2 * (y * e - z * d), v = 2 * (z * a - x * e), q = 2 * (x * d - y * a); p = [a + w * u + y * q - z * v + t[0], d + w * v + z * u - x * q + t[1], e + w * q + x * v - y * u + t[2]]; } return p; };
  const o = at('root'), is = (name, to) => at(name).forEach((v, i) => { if (to[i] !== null) near(v - o[i], to[i], 0.012, `${name} ${i}`); }); is('turret', [ROOF.ring[0], null, ROOF.ring[1]]); is('mg_pitch', ROOF.pivot); is('socket_mg_muzzle', ROOF.muzzle);
  const { joints } = JSON.parse(readFileSync(new URL('../assets/vehicles/patrol_generic/manifest.json', import.meta.url))).vehicle, p = joints.find((q) => q.bone === 'mg_pitch'); near(-p.minDeg * RAD, ROOF.up, 1e-6, 'up'); near(p.maxDeg * RAD, ROOF.down, 1e-6, 'down');
});
test('it turns all round, and tips only so far, on a slope too', () => {
  const { c } = manned(0.6); for (const a of [-3, -1, 0.5, 2.9]) { const [y, p] = roofAim(c, a, 0.1); near(Math.sin(y - a), 0, 0.01, 'round'); near(p, 0.1, 0.01, 'level'); near(roofAim(c, a, 1.2)[1], 25 * RAD, 0.01, 'up'); near(roofAim(c, a, -1.2)[1], -10 * RAD, 0.01, 'down'); }
  c.qx = Math.sin(0.15); c.qy = 0; c.qz = 0; c.qw = Math.cos(0.15); near(onRoof(c, 0, 0)[1], 17.2 * RAD, 0.02, 'nose down: tipped up against the car'); near(roofAim(c, 0, -1)[1], -27.2 * RAD, 0.02, 'and reaches lower in the world');
});
test('a bullet starts on the line of the sights, clear of the car, wherever it points', () => {
  const { m, c, s } = manned(0.4); for (let a = -3; a < 3.2; a += 0.4) for (const p of [-0.17, 0, 0.4]) {
    s.aimYaw = a; s.aimPitch = p; const [x, y, z, Y, P] = muzzle(c, s), k = Math.cos(P), d = [Math.sin(Y) * k, Math.sin(P), Math.cos(Y) * k], e = sightLine(c, a, p, ROOF.eye), t = (x - e[0]) * d[0] + (y - e[1]) * d[1] + (z - e[2]) * d[2]; near(Math.hypot(x - e[0] - d[0] * t, y - e[1] - d[1] * t, z - e[2] - d[2] * t), 0, 1e-6, 'off the line');
    assert.equal(carHit(m, x, y, z, d[0] * 9, d[1] * 9, d[2] * 9), null, `it hits its own car at ${a}, ${p}`);
  }
});
test('he fires it, it gets hot and cools, and he stands behind it', () => {
  const { m, c, s } = manned(), shots = [], fire = { ...idle, yaw: 2, buttons: BTN.FIRE }; for (let i = 0; i < 90 && s.act; i++) step(m, s, idle); assert.equal(s.weapon, HATCH); for (let t = 0; t < 30; t++) step(m, s, fire, (b) => shots.push(b)); assert.equal(shots.length, 5); near(Math.atan2(shots[0].vx, shots[0].vz), 2, 0.03, 'where he looks');
  const [x, , z] = toWorld(c, [0, 0, ROOF.ring[1]]); near(Math.atan2(x - s.x, z - s.z), 2, 0.02, 'behind the gun'); near(Math.hypot(x - s.x, z - s.z), 0.13, 0.01, 'in the ring'); let n = 0; while (!s.up && n++ < 2000) step(m, s, fire); assert.ok(n < 1200, 'it gets too hot'); const was = s.shots; step(m, s, fire); assert.equal(s.shots, was); n = 0; while (s.up && n++ < 2000) step(m, s, idle); assert.ok(n > 60 && n < 600, `cool after ${n}`);
  step(m, s, { ...idle, cmd: CMD.SEAT + 1 }); assert.deepEqual([s.seat, s.weapon, s.heat], [1, 0, 0]); step(m, s, { ...idle, buttons: BTN.FIRE }, () => assert.fail('a passenger has no gun')); step(m, s, { ...idle, cmd: CMD.SEAT + 4 }); assert.equal(s.weapon, HATCH); step(m, s, { ...idle, cmd: CMD.USE }); assert.deepEqual([s.ride, s.weapon], [0, 0]);
});
test('what he sends is played again just as the server had it', () => {
  const { m, c, s } = manned(1); step(m, s, { ...idle, yaw: 0.3, pitch: 0.2, buttons: BTN.FIRE }); const w = new Writer(2048); writeSelf(w, { lastSeq: 1, id: 1, alive: true, s, car: c }); const o = readSelf(new Reader(w.bytes())), q = { ...o.s, id: 1 }; assert.equal(q.weapon, HATCH);
  for (let t = 0; t < 40; t++) { const i = { ...idle, yaw: 0.3 + t * 0.05, pitch: 0.1, buttons: BTN.FIRE }; step(m, s, i); step(m, q, i); } for (const k of ['heat', 'cool', 'shots', 'up', 'weapon', 'seat']) assert.equal(q[k], s[k], k); near(q.x, s.x, 0.01, 'x');
});
test('the gunner can be shot, from the side over the roof', () => {
  const { m, s } = manned(); for (let i = 0; i < 90 && s.act; i++) step(m, s, idle); step(m, s, idle); const y = s.y + 1.25; assert.equal(carHit(m, s.x + 8, y, s.z, -7.6, 0, 0), null, 'nothing in the way'); assert.ok(strike(s, s.x + 8, y, s.z, s.x - 8, y, s.z, m), 'head or chest');
});
test('a bot at the gun shoots at whom he sees, and hits', () => {
  const m = flat(); m.meta.battle = { bases: [{ x: 0, z: -300 }, { x: 0, z: 300 }], flags: [{ x: 200, z: 0 }] }; const g = new Game({ hash: 'x', map: m }, { cars: false, battle: 4 }); for (let t = 0; t < 61; t++) g.update(); const all = [...g.players.values()], p = all.find((q) => q.team === 1), foe = all.find((q) => q.team === 2); for (const q of all) q.alive = q === p || q === foe;
  const map = g.current.map, c = newCar(map, 0, 0, 0); map.cars = [c]; for (const [q, x, z] of [[p, 0, 0], [foe, 25, 25]]) { spawnSoldier(q.s, map); q.s.x = x; q.s.z = z; q.s.hp = 100; q.safeTill = 0; } p.s.weapon = 0; sit(map, p.s, { car: 1, seat: SEAT }); p.s.act = p.s.actT = 0; const seen = []; const shoot = g.combat.shoot.bind(g.combat); g.combat.shoot = (a, b, k) => { if (a === p) seen.push(b); shoot(a, b, k); };
  for (let t = 0; t < 110; t++) { c.box = boxOf(c); step(map, p.s, g.battle.bots.motor.aboard(p, t), (b) => g.combat.shoot(p, b, 0)); g.tick++; } assert.ok(seen.length > 4, `${seen.length} shots`); near(Math.atan2(seen.at(-1).vx, seen.at(-1).vz), Math.PI / 4, 0.12, 'at him');
});
