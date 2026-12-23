import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankMap } from '../shared/terrain.js';
import { newSoldier, step, BTN, CMD, isDown, knock, perish } from '../shared/sim.js';
import { SOLID } from '../shared/course.js';
import { bulletOf, fly, meet, strike } from '../shared/bullets.js';
import { GUNS, damageAt } from '../shared/weapons.js';
import { ID } from '../shared/clips.js';
import { Game } from '../server/game.js';
import { ticksBack } from '../server/combat.js';
import { quantizeInput, readInput, writeInput } from '../shared/protocol.js';
import { Reader, Writer } from '../fieldkit/wire/codec.js';
const flat = (course) => { const m = blankMap(1024); m.meta.course = course ? { x: 0, y: 0, z: 0 } : null; m.meta.spawn = { x: 0, z: 0 }; return m; }, idle = { seq: 0, mx: 0, mz: 0, yaw: 0, pitch: 0, buttons: 0, cmd: 0 };
const east = { vx: 800, vy: 0, vz: 0 }, armed = (o = {}) => Object.assign(newSoldier(), { weapon: 1 }, o);
test('the trigger: shots at the gun\'s pace, a magazine, then a reload by itself, and the browser counts the same', () => {
  const m = flat(), s = armed(), at = []; for (let t = 0; t < 180; t++) step(m, s, { ...idle, buttons: BTN.FIRE | BTN.AIM }, () => at.push(t));
  assert.equal(at.length, 30); assert.ok(at[0] <= 4, `first shot after ${at[0]} ticks`); assert.ok(at.slice(1).every((t, i) => t - at[i] === GUNS[1].every)); assert.equal(s.act, ID.reload_medium); for (let t = 0; t < 170; t++) step(m, s, idle); assert.equal(s.mag, 30); assert.equal(s.spare, 180);
  const a = armed(); for (let t = 0; t < 40; t++) step(m, a, { ...idle, buttons: BTN.SPRINT, mz: 1 }); let n = 0; for (let t = 0; t < 12; t++) step(m, a, { ...idle, mz: 1, buttons: BTN.FIRE }, () => n++); assert.ok(n >= 1, 'out of a sprint'); step(m, a, { ...idle, cmd: CMD.RELOAD }); assert.equal(a.act, ID.reload_medium);
});
test('a bullet goes where the crosshair points, falls with distance, and stops at land, water and walls', () => {
  const m = flat(true), s = armed({ x: -40, side: 0.66, aimYaw: 0.4 }), b = bulletOf(m, s, 1, true); b.vx = Math.sin(0.4) * 820; b.vz = Math.cos(0.4) * 820; b.vy = 0; const x0 = b.x, z0 = b.z, y0 = b.y; while (b.gone < 300) fly(m, b, 1 / 60);
  const side = (b.x - x0) * Math.cos(0.4) - (b.z - z0) * Math.sin(0.4), drop = y0 - b.y; assert.ok(Math.abs(side) < 0.01); assert.ok(drop > 0.6 && drop < 1.3, `fell ${drop} m in 300`);
  const land = meet(m, 100, 1.5, 100, 100, -1.5, 160); assert.equal(land.what, 'land'); assert.ok(Math.abs(land.z - 130) < 0.3 && land.ny === 1); const wall = meet(m, 1.5, 0.7, 3, 1.5, 0.7, 7); assert.equal(wall.what, 'solid'); assert.ok(Math.abs(wall.z - 5) < 1e-6 && wall.nz === -1); assert.equal(meet(m, 1.5, 1.2, 3, 1.5, 1.2, 7), null);
  m.w.fill(0.5); assert.equal(meet(m, 100, 1.5, 100, 100, -1.5, 160).what, 'water');
});
test('bodies: head, chest and legs where they are drawn; ducking and lying down matter', () => {
  const s = newSoldier(), shot = (y, x = 0, o = {}) => strike({ ...s, ...o }, x, y, -20, x, y, 20)?.part; assert.equal(shot(1.72, -0.17), 'head'); assert.equal(shot(1.25), 'body'); assert.equal(shot(0.5), 'legs'); assert.equal(shot(2.05), undefined); assert.equal(shot(1.25, 0.6), undefined);
  assert.equal(shot(1.55, 0, { crouch: true }), undefined); assert.equal(shot(1.25, -0.05, { crouch: true }), 'head'); assert.equal(shot(1, 0, { act: ID.downed, actT: 100 }), undefined); assert.equal(shot(0.25, 0, { act: ID.downed, actT: 100 }) !== undefined, true);
  assert.equal(damageAt(GUNS[1], 10), 27); assert.equal(damageAt(GUNS[1], 900), 17);
});
test('what an input carries survives the wire: a fine aim, and which moment was on the screen', () => {
  const i = quantizeInput({ seq: 7, mx: 0, mz: 1, yaw: 1.2345, pitch: -0.12345, buttons: 96, cmd: 0, see: 70000 }), w = new Writer(40); writeInput(w, i); const r = readInput(new Reader(w.bytes())); assert.deepEqual(r, i); assert.ok(Math.abs(i.pitch + 0.12345) < 3e-5);
  assert.equal(ticksBack(20000, (20000 * 4 - 26) & 65535), 6.5); assert.equal(ticksBack(20000, (20000 * 4 + 8) & 65535), 0); assert.equal(ticksBack(20000, 5), 28);
});
function match() {
  const g = new Game({ hash: 'x', map: flat() }), add = (n, x, z) => { const p = g.add(n, null); g.spawn(p, { x, z }); p.s.x = x; p.s.z = z; p.s.y = 0; p.safeTill = 0; p.s.weapon = 1; return p; };
  const tick = (n, f) => { for (let t = 0; t < n; t++) { for (const p of g.players.values()) step(g.current.map, p.s, { ...idle, ...f?.(p, t) }, (b) => g.combat.shoot(p, b, p.back || 0)); g.update(); } }; return { g, add, tick };
}
test('a fight: shot down, bleeding, helped up; shot again and killed; healing afterwards', () => {
  const { g, add, tick } = match(), a = add('A', 0, 0), b = add('B', 0, 30), c = add('C', 1.5, 31); const aim = (p) => (p === a ? { yaw: Math.atan2(b.s.x + 0.66 - 0, 30), pitch: -0.012, buttons: BTN.AIM | (b.s.hp > 0 ? BTN.FIRE : 0) } : { yaw: 0 });
  tick(60, aim); assert.equal(b.s.hp, 0); assert.ok(isDown(b.s) && !b.s.dead); assert.ok(b.blood > 90); assert.ok(b.events.n >= 4); assert.ok(a.events.n >= 4); tick(300); assert.ok(b.blood < 90); step(g.current.map, b.s, { ...idle, cmd: CMD.USE }); assert.ok(isDown(b.s), 'no getting up alone');
  tick(160, (p) => (p === c ? { buttons: BTN.USE } : {})); assert.equal(b.s.hp, 40); assert.ok(!isDown(b.s)); tick(900); assert.equal(b.s.hp, 100);
  b.safeTill = 0; g.combat.wound(b, a, GUNS[1], 10, { part: 'head', arm: 0 }, east); g.combat.wound(b, a, GUNS[1], 10, { part: 'head', arm: 0 }, east); assert.ok(b.s.dead, 'two in the head'); tick(400); assert.equal(b.s.act, ID.downed, 'the dead stay down');
});
test('giving up while down, and no harm just after dropping in', () => {
  const { g, add, tick } = match(), a = add('A', 0, 0), b = add('B', 0, 30); b.safeTill = g.tick + 100; for (let i = 0; i < 9; i++) g.combat.wound(b, a, GUNS[1], 10, { part: 'body', arm: 0 }, east); assert.equal(b.s.hp, 100); b.safeTill = 0;
  for (let i = 0; i < 4; i++) g.combat.wound(b, a, GUNS[1], 10, { part: 'body', arm: 0 }, east); assert.equal(b.s.hp, 0); assert.ok(!b.s.dead); tick(70, (p) => (p === b ? { buttons: BTN.USE } : {})); assert.ok(b.s.dead);
});
test('a late shooter still hits a runner where the screen showed him', () => {
  for (const back of [0, 12]) { const { g, add, tick } = match(), a = add('A', 0, 0), b = add('B', -20, 60); a.back = back; const log = []; let hits = 0; const was = g.combat.wound.bind(g.combat); g.combat.wound = (...x) => { hits++; was(...x); };
    tick(260, (p, t) => { if (p === b) { log.push([b.s.x, b.s.z]); return { mx: -1, yaw: 0 }; } const [x, z] = log[Math.max(0, log.length - 1 - back)] || [-20, 60], tof = 0.075; return { yaw: Math.atan2(x + 0.66 + b.s.vx * tof, z), pitch: -0.007, buttons: BTN.AIM | (t % 60 > 30 ? BTN.FIRE : 0) }; });
    assert.ok(hits > 3, `${hits} hits, seen ${back} ticks late`); }
});
test('he falls the way the shot carries him, not through a wall, and sits up where his hips lie', () => {
  const m = flat(true), s = newSoldier(); s.x = 100; s.z = 100; knock(m, s, 1); assert.ok(Math.abs(s.yaw - 1) < 1e-6); assert.ok(strike(s, 100 + Math.sin(1) * 1.8, 3, 100 + Math.cos(1) * 1.8, 100 + Math.sin(1) * 1.8, 0, 100 + Math.cos(1) * 1.8) === null, 'still up'); s.actT = 100; assert.equal(strike(s, 100 + Math.sin(1) * 1.8, 3, 100 + Math.cos(1) * 1.8, 100 + Math.sin(1) * 1.8, 0, 100 + Math.cos(1) * 1.8).part, 'head');
  for (let t = 0; t < 300; t++) step(m, s, idle); assert.equal(s.act, ID.downed_wave); assert.ok(Math.hypot(s.x - 100 - Math.sin(1), s.z - 100 - Math.cos(1)) < 0.01, 'at his hips'); assert.ok(Math.abs(Math.cos(s.yaw - 1) + 1) < 1e-6, 'facing his feet');
  perish(m, s); assert.ok(Math.hypot(s.x - 100, s.z - 100) < 0.01, 'lies back where he lay'); assert.ok(Math.abs(Math.cos(s.yaw - 1) - 1) < 1e-6);
  const f = SOLID.find((q) => !q.stairs && q.x0 === 0.5 && q.h0 === 1), w = newSoldier(); w.x = (f.x0 + f.x1) / 2; w.z = f.z0 - 0.5; knock(m, w, 0); assert.ok(Math.abs(w.yaw) > 0.5, `into the wall: ${w.yaw}`);
});
