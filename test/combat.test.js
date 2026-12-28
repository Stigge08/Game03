import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankMap } from '../shared/terrain.js';
import { newSoldier, step, BTN, CMD, isDown, knock, perish, revive } from '../shared/sim.js';
import { SOLID } from '../shared/course.js';
import { bulletOf, fly, meet, strike } from '../shared/bullets.js';
import { GUNS, damageAt } from '../shared/weapons.js';
import { ID } from '../shared/clips.js';
import { newCar } from '../shared/car.js';
import { Game } from '../server/game.js';
import { ticksBack } from '../server/combat.js';
import { readPlayers, writePlayer, writeSelf, readSelf, quantizeInput, readInput, writeInput } from '../shared/protocol.js';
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
  const { g, add, tick } = match(), a = add('A', 0, 0), b = add('B', 0, 30), c = add('C', 1.5, 31); c.s.kit = 1; const aim = (p) => (p === a ? { yaw: Math.atan2(b.s.x + 0.66 - 0, 30), pitch: -0.012, buttons: BTN.AIM | (b.s.hp > 0 ? BTN.FIRE : 0) } : { yaw: 0 });
  tick(60, aim); assert.equal(b.s.hp, 0); assert.ok(isDown(b.s) && !b.s.dead); assert.ok(b.blood > 90); assert.ok(b.events.n >= 4); assert.ok(a.events.n >= 4); tick(300); assert.ok(b.blood < 90); step(g.current.map, b.s, { ...idle, cmd: CMD.USE }); assert.ok(isDown(b.s), 'no getting up alone');
  tick(160, (p) => (p === c ? { buttons: BTN.USE } : {})); assert.equal(b.s.hp, 40); assert.ok(!isDown(b.s)); tick(900); assert.equal(b.s.hp, 100);
  b.safeTill = 0; g.combat.wound(b, a, GUNS[1], 10, { part: 'head', arm: 0 }, east); g.combat.wound(b, a, GUNS[1], 10, { part: 'head', arm: 0 }, east); assert.ok(b.s.dead, 'two in the head: the helmet, then the head'); tick(400); assert.equal(b.s.act, ID.downed, 'the dead stay down');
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
test('helping up: he walks to the side of the hips while his weapon goes away, kneels, and has it back afterwards; as fast as before', () => {
  for (const [x, z] of [[1.4, 31], [-1.2, 30.4], [0.2, 32.9], [0.3, 28.6]]) { const { g, add, tick } = match(), b = add('B', 0, 30), c = add('C', x, z); c.s.kit = 1; knock(g.current.map, b.s, 0); b.blood = 100; b.downAt = g.tick; const acts = []; let when = 0, slid = 0, px = c.s.x, pz = c.s.z;
    tick(300, (p, t) => { if (p !== c) return {}; if (acts.at(-1) !== c.s.act) acts.push(c.s.act); if (b.s.hp && !when) when = t; if (c.s.act >= ID.revive_other_enter && c.s.actT > 10) slid += Math.hypot(c.s.x - px, c.s.z - pz); px = c.s.x; pz = c.s.z; if (c.s.act === ID.revive_other_loop) { assert.ok(Math.abs(Math.hypot(c.s.x - 0, c.s.z - 31) - 0.7) < 0.05, `${c.s.x} ${c.s.z}`); assert.ok(Math.cos(c.s.yaw - Math.atan2(-c.s.x, 31 - c.s.z)) > 0.99); } return { buttons: when ? 0 : BTN.USE }; });
    assert.ok(when >= 149 && when <= 152, `up after ${when} ticks`); const order = [ID.stow_medium, ID.revive_other_enter, ID.revive_other_loop, ID.revive_other_exit, ID.draw_medium].map((a) => acts.indexOf(a)); assert.ok(order.every((q, i) => q >= 0 && (!i || q > order[i - 1])), `${acts}`); assert.ok(slid < 0.21, `slid ${slid}`); assert.equal(c.s.weapon, 1); assert.equal(c.s.aid, 0); }
});
test('letting go, being shot down and the other dying half way all end it cleanly, whenever they come', () => {
  for (let at = 5; at < 145; at += 9) for (const how of ['let go', 'shot', 'gone']) { const { g, add, tick } = match(), b = add('B', 0, 30), c = add('C', 1.4, 31), d = add('D', 60, 60); c.s.kit = 1; d.s.kit = 1; knock(g.current.map, b.s, 0); b.blood = 100; b.downAt = g.tick; tick(at, (p) => (p === c ? { buttons: BTN.USE } : {})); assert.ok(c.s.aid);
    if (how === 'gone') g.combat.die(b); if (how === 'shot') { c.s.hp = 1; g.combat.harm(c, d, 50, 0); assert.equal(c.s.aid, 0); assert.ok(isDown(c.s)); tick(300, (p) => (p === d ? {} : {})); Object.assign(d.s, { x: c.s.x + 1, z: c.s.z }); tick(330, (p) => (p === d && c.s.hp === 0 ? { buttons: BTN.USE } : {})); assert.equal(c.s.hp > 0, true); }
    let n = 0; while (n < 200 && !(c.s.weapon === 1 && !c.s.act)) { tick(1, (p) => (p === c && how === 'gone' ? { buttons: BTN.USE } : {})); n++; } assert.ok(n < 170, `${how} at ${at}: ${n}, weapon ${c.s.weapon}, act ${c.s.act}`); assert.ok(Number.isFinite(c.s.x)); }
});
test('who wants to run is on his feet soon after letting go; with something in the way he helps all the same, and two take a side each', () => {
  { const { g, add, tick } = match(), b = add('B', 0, 30), c = add('C', 1.4, 31); c.s.kit = 1; knock(g.current.map, b.s, 0); b.blood = 100; tick(120, (p) => (p === c ? { buttons: BTN.USE } : {})); assert.equal(c.s.act, ID.revive_other_loop); let n = 0; const z = c.s.z; while (Math.hypot(c.s.vx, c.s.vz) < 2 && n < 100) { tick(1, (p) => (p === c ? { mz: 1 } : {})); n++; } assert.ok(n < 48, `${n} ticks`); assert.ok(c.s.z > z); }
  { const { g, add, tick } = match(), m = g.current.map; m.cars = [newCar(m, 1.7, 31, 0), newCar(m, -1.7, 31, 0)]; g.garage.told?.(); const b = add('B', 0, 30), c = add('C', 0, 29.4); c.s.kit = 1; knock(m, b.s, 0); Object.assign(b.s, { x: 0, z: 30, yaw: 0 }); b.blood = 100; tick(190, (p) => (p === c && !b.s.hp ? { buttons: BTN.USE } : {})); assert.equal(b.s.hp, 40, 'between two cars'); }
  { const { g, add, tick } = match(), b = add('B', 0, 30), c = add('C', 1.2, 31), d = add('D', 1.3, 30.2); c.s.kit = 1; d.s.kit = 1; knock(g.current.map, b.s, 0); b.blood = 100; tick(60, (p) => (p === c ? { buttons: BTN.USE } : {})); tick(80, (p) => (p !== b ? { buttons: BTN.USE } : {})); assert.ok(d.s.act === ID.revive_other_enter || d.s.act === ID.revive_other_loop); assert.ok(Math.hypot(c.s.x - d.s.x, c.s.z - d.s.z) > 0.6); }
});
test('a body on an elbow and one kneeling are met where they are drawn', () => {
  const s = newSoldier(), side = (y, z, o) => strike({ ...s, ...o }, -20, y, z, 20, y, z)?.part; const wave = { act: ID.downed_wave, actT: 20 }, knee = { act: ID.revive_other_loop, actT: 20 };
  assert.equal(side(0.6, -0.63, wave), 'head'); assert.equal(side(0.28, -0.25, wave), 'body'); assert.equal(side(0.14, 0.8, wave), 'legs'); assert.equal(side(0.9, -0.4, wave), undefined); assert.equal(side(1.05, 0.5, knee), 'head'); assert.equal(side(0.7, 0.15, knee), 'body'); assert.equal(side(1.4, 0.2, knee), undefined);
});
test('helped up he gets up from where he sat: he may go once a knee is under him, has his weapon back, and the helper gives him room', () => {
  for (const busy of [false, true]) { const { g, add, tick } = match(), b = add('B', 0, 30), c = add('C', 1.4, 31); c.s.kit = 1; knock(g.current.map, b.s, 0); b.blood = 100; b.downAt = g.tick; let n = 0; while (!b.s.hp && n++ < 300) tick(1, (p) => (p === c ? { buttons: BTN.USE } : {})); assert.equal(b.s.act, ID.downed_get_up); const x = b.s.x, z = b.s.z, yaw = b.s.yaw;
    tick(48, (p) => (p === b && busy ? { mz: 1, buttons: BTN.FIRE } : {})); assert.equal(b.s.act, ID.downed_get_up, 'not yet'); assert.ok(Math.hypot(b.s.x - x, b.s.z - z) < 0.01 && b.s.yaw === yaw && b.s.shots === 0); assert.ok(Math.hypot(c.s.x - x, c.s.z - z) > 0.88, 'half a step back');
    let gone = 48; while (b.s.act === ID.downed_get_up) { tick(1, (p) => (p === b && busy ? { mz: 1 } : {})); gone++; } assert.ok(busy ? gone < 56 : gone > 98 && gone < 106, `${gone} ticks`); tick(70, () => ({})); assert.equal(b.s.weapon, 1); assert.ok(b.s.hp >= 40); }
});
test('shot while he gets up he goes down again, and he is met where he is drawn', () => {
  const { g, add, tick } = match(), b = add('B', 0, 30), d = add('D', 20, 30); knock(g.current.map, b.s, 0); revive(g.current.map, b.s, 40); tick(33); const s = { ...b.s, x: 0, y: 0, z: 0, yaw: 0 }; assert.equal(strike(s, 20, 1, 0.21, -20, 1, 0.21)?.part, 'head'); assert.equal(strike(s, 20, 1.6, 0.1, -20, 1.6, 0.1), null, 'not standing yet');
  b.safeTill = 0; g.combat.harm(b, d, 90, 0); assert.ok(isDown(b.s)); tick(400); assert.equal(b.s.act, ID.downed_wave);
});
test('a medic has him up in 2.5 s, everyone else in 7.5; the bar follows, he doesn’t bleed meanwhile, and two at it each count for themselves', () => {
  for (const kit of [0, 1, 2, 3]) { const { g, add, tick } = match(), b = add('B', 0, 30), c = add('C', 1.4, 31), need = kit === 1 ? 150 : 450; c.s.kit = kit; knock(g.current.map, b.s, 0); b.blood = 40; b.downAt = g.tick; let when = 0, half = 0; tick(480, (p, t) => { if (p !== c) return {}; if (b.s.hp && !when) when = t; if (t === need / 2) half = c.helped; return { buttons: when ? 0 : BTN.USE }; }); assert.ok(Math.abs(when - need) < 3, `${kit}: ${when}`); assert.ok(Math.abs(half - 50) < 2, `half way ${half}`); assert.ok(b.s.hp >= 40); assert.equal(c.s.aid, 0); }
  const { g, add, tick } = match(), b = add('B', 0, 30), c = add('C', 1.4, 31), d = add('D', -1.4, 31); d.s.kit = 1; knock(g.current.map, b.s, 0); b.blood = 100; b.downAt = g.tick; tick(120, (p) => (p === c ? { buttons: BTN.USE } : {})); assert.equal(b.helped, c.helped); let when = 0, least = 100; tick(200, (p, t) => { if (!when && b.s.hp) when = t; if (!when) least = Math.min(least, b.helped); return p === b || when ? {} : { buttons: BTN.USE }; }); assert.ok(when > 140 && when < 155, `${when}`); assert.ok(least >= 26, `the bar never goes back: ${least}`);
});

test('long rifle throws lethal hits along the bullet, including immediate kills, on both snapshots', () => {
  for (const part of ['body', 'head']) {
    const { g, add } = match(), a = add('A', -50, 0), b = add('B', 0, 0);
    b.s.vx = -5;
    b.s.helmet = true;
    const hit = () => g.combat.wound(b, a, GUNS[8], 50, { part, arm: 0 }, { ...east, kit: 3 });
    hit();
    assert.equal(b.s.x, 0);
    assert.ok(b.s.hp > 0);
    hit();
    assert.equal(b.s.dead, part === 'head');
    assert.equal(b.s.hp, 0);
    assert.ok(Math.abs(b.s.x - 2.2) < 0.001);
    assert.ok(Math.abs(b.s.z) < 1e-6);
    const w = new Writer().u8(1), self = new Writer();
    writePlayer(w, b); writeSelf(self, b);
    for (const state of [readPlayers(new Reader(w.bytes())).get(b.id), readSelf(new Reader(self.bytes())).s]) {
      assert.equal(state.knockback, 2.2);
      assert.equal(state.launched, false);
    }
    const at = b.s.x;
    hit();
    assert.equal(b.s.x, at);
  }
});
test('rifle throw stops short of an intervening vehicle and ordinary guns keep their normal fall', () => {
  const { g, add } = match(), a = add('A', -20, 0), b = add('B', 0, 0);
  const map = g.current.map;
  map.cars = [newCar(map, 3, 0, 0)];
  b.s.hp = 1;
  g.combat.wound(b, a, GUNS[8], 20, { part: 'body', arm: 0 }, east);
  assert.ok(b.s.x < 1);
  const c = add('C', 0, 20);
  c.s.hp = 1;
  g.combat.wound(c, a, GUNS[1], 20, { part: 'body', arm: 0 }, east);
  assert.equal(c.s.x, 0);
  assert.equal(c.s.knockback, 0);
});

test('forward run and sprint reach the new speeds on level ground', () => {
  for (const [buttons, speed] of [[0, 3.92], [BTN.SPRINT, 5.87]]) {
    const s = armed(), map = flat();
    for (let t = 0; t < 120; t++) step(map, s, { ...idle, buttons, mz: 1 });
    assert.ok(Math.abs(s.vz - speed) < 0.01, String(s.vz));
  }
});
