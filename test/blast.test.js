import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankMap } from '../shared/terrain.js';
import { BTN, CMD, newSoldier, step } from '../shared/sim.js';
import { BLASTS, BOOM, FUSE, caught, fades, grenadeOf, toss } from '../shared/blast.js';
import { GUNS } from '../shared/weapons.js';
import { ID } from '../shared/clips.js';
import { asTold, carHit, newCar, shellHit, toWorld } from '../shared/car.js';
import { bulletOf, fly, lost } from '../shared/bullets.js';
import { readPlayers, writePlayer, EV, readEvent, readSelf, writeBlast, writeSelf, writeThrown } from '../shared/protocol.js';
import { Reader, Writer } from '../fieldkit/wire/codec.js';
import { Game } from '../server/game.js';

const flat = (course) => { const m = blankMap(1024); m.meta.course = course ? { x: 0, y: 0, z: 0 } : null; m.meta.spawn = { x: 0, z: 0 }; return m; }, idle = { seq: 0, mx: 0, mz: 0, yaw: 0, pitch: 0, buttons: 0, cmd: 0 };
const match = () => { const g = new Game({ hash: 'x', map: flat() }), m = g.current.map; g.fire.luck = () => 1; m.cars.length = 0; const add = (n, x, z, w = 1) => { const p = g.add(n, null); p.kit = w === 3 ? 2 : 0; g.spawn(p, { x, z }); p.s.x = x; p.s.z = z; p.s.y = 0; p.safeTill = 0; p.s.weapon = w; return p; };
  const events = []; const tick = (n, f = () => ({})) => { for (let t = 0; t < n; t++) { for (const p of g.players.values()) step(m, p.s, { ...idle, ...f(p, t) }, (b) => g.combat.shoot(p, b, 0)); const blast = g.combat.blast; g.combat.blast = function (...a) { events.push(a); return blast.apply(this, a); }; g.update(); delete g.combat.blast; } }; return { g, m, add, tick, events }; };
test('the pistol: a shot for each press, also one made a little early; fifteen, then a reload', () => {
  const m = flat(), s = Object.assign(newSoldier(), { weapon: 2 }), at = []; for (let t = 0; t < 60; t++) step(m, s, { ...idle, buttons: BTN.AIM | BTN.FIRE }, () => at.push(t)); assert.equal(at.length, 1, 'held down it fires once');
  for (let t = 0; t < 14 * 14; t++) step(m, s, { ...idle, buttons: BTN.AIM | (t % 14 < 5 ? 0 : BTN.FIRE) }, () => at.push(t)); assert.equal(at.length, 15); assert.equal(s.mag2, 0); assert.equal(s.mag, 30, 'the rifle keeps its own'); step(m, s, { ...idle }); for (let t = 0; t < 200; t++) step(m, s, { ...idle, buttons: t < 3 ? BTN.FIRE | BTN.AIM : 0 }); assert.equal(s.mag2, 15); assert.equal(s.spare2, 45);
});
test('the rocket launcher: one rocket, then it is loaded again by itself, until there are none', () => {
  const m = flat(), s = Object.assign(newSoldier(2), { weapon: 3 }), out = []; for (let t = 0; t < 2400; t++) step(m, s, { ...idle, buttons: BTN.AIM | (t % 20 < 10 ? BTN.FIRE : 0) }, (b) => out.push([t, b.gun])); assert.equal(out.length, 1 + GUNS[3].spare); assert.ok(out[1][0] - out[0][0] > 120 && out[1][0] - out[0][0] < 330, `${out[1][0] - out[0][0]} ticks between rockets`); assert.equal(s.weapon, 3); assert.equal(s.mag3 + s.spare3, 0);
});
test('the grenade launcher: three shells, loaded one by one, and a shot breaks the loading off', () => {
  const m = flat(), s = Object.assign(newSoldier(0), { weapon: 3 }), out = [], run = (n, f = () => 0) => { for (let t = 0; t < n; t++) step(m, s, { ...idle, buttons: f(t) }, () => out.push(t)); }, tap = (t) => BTN.AIM | (t % 60 < 5 && t % 60 > 0 && t > 20 ? BTN.FIRE : 0);
  assert.deepEqual([s.mag3, s.spare3], [3, 3]); run(190, tap); assert.equal(out.length, 3, 'pumped, not loaded, in between'); assert.equal(s.mag3, 0); const seen = [], loads = []; for (let t = 0; t < 400 && !(t > 60 && !s.act); t++) { step(m, s, idle); if (s.act !== seen.at(-1)) seen.push(s.act); if (s.mag3 !== loads.at(-1)?.[1]) loads.push([t, s.mag3]); } assert.deepEqual(seen.filter(Boolean), [ID.reload_shell_start, ID.reload_shell_load, ID.reload_shell_end]); assert.deepEqual(loads.map((l) => l[1]), [0, 1, 2, 3]); assert.deepEqual([s.mag3, s.spare3], [3, 0]);
  Object.assign(s, { mag3: 0, spare3: 3 }); out.length = 0; run(110, (t) => BTN.AIM | (t > 60 && t < 65 ? BTN.FIRE : 0)); run(110, () => BTN.AIM); assert.equal(out.length, 1, 'the shot he asked for'); assert.ok(s.mag3 < 2 && s.spare3 >= 1, `${s.mag3} ${s.spare3}`);
});
test('both launchers fire and load lying down', () => {
  for (const kit of [0, 2]) { const m = flat(), s = Object.assign(newSoldier(kit), { weapon: 3 }), L = BTN.CROUCH | BTN.PRONE; let n = 0; const acts = new Set(); for (let t = 0; t < 2100; t++) { step(m, s, { ...idle, buttons: L | (t > 200 ? BTN.AIM | (t % 20 < 6 ? BTN.FIRE : 0) : 0) }, () => n++); if (t > 160) { assert.ok(s.prone, `${kit} at ${t}`); acts.add(s.act); } } assert.equal(s.weapon, 3); assert.equal(n, kit ? 1 + GUNS[3].spare : 6, `kit ${kit}`); assert.ok(acts.has(kit ? ID.reload_prone_heavy : ID.reload_prone_shell_load)); }
});
test('a grenade leaves the hand, bounces, rolls to rest and does not go through walls or land', () => {
  const m = flat(true), s = Object.assign(newSoldier(), { x: 60, weapon: 1 }); let g = null; for (let t = 0; t < 200; t++) step(m, s, { ...idle, cmd: t ? 0 : CMD.GRENADE }, (b) => { g = b; g.at = t; }); assert.ok(g?.nade); assert.equal(s.nades, 2); assert.equal(s.weapon, 1, 'the rifle comes back'); assert.ok(g.at < 100, `out of the hand after ${g.at} ticks`);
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
  const shoot = () => tick(320, (p, t) => (p === a ? { buttons: BTN.AIM | (t > 260 && t < 270 ? BTN.FIRE : 0), yaw: 0.018, pitch: -0.02 } : {})); shoot(); assert.ok(c.hp > 20 && c.hp < 60, `after one rocket: ${c.hp}`); assert.ok(b.s.hp > 40, `inside: ${b.s.hp}`); assert.ok(c.y < 1.5, 'back on the ground'); shoot();
  assert.equal(c.hp, 0); assert.equal(b.s.ride, 0); assert.ok(b.s.hp === 0 || b.s.dead); assert.deepEqual(events.map((e) => e[0]), [0, 0, 2]); tick(41 * 60); assert.equal(c.hp, 100); assert.ok(Math.hypot(c.x - c.home.x, c.z - c.home.z) < 1);
});
// a car at the middle, turned by `yaw` and driving at `v`, and what a rocket from (x, z) aimed at (tx, ty, tz) meets
const lone = (yaw = 0, v = 0) => { const m = flat(), c = newCar(m, 0, 0, yaw); c.vx = Math.sin(yaw) * v; c.vz = Math.cos(yaw) * v; c.box = asTold(c); m.cars = [c]; return { m, c }; };
const rocketAt = (m, x, y, z, tx, ty, tz, weapon = 3) => { const l = Math.hypot(tx - x, tz - z), s = Object.assign(newSoldier(weapon === 3 ? 2 : 0), { x, y, z, weapon, eye: 1.6, side: 0 }); s.aimYaw = Math.atan2(tx - x, tz - z); s.aimPitch = Math.atan2(ty - y - 1.6 + 0.5 * 9.81 * GUNS[weapon].falls * (l / GUNS[weapon].speed) ** 2, l);   // (it falls a little on the way)
  const b = bulletOf(m, s, 1, true), v = GUNS[weapon].speed; b.vx = Math.sin(s.aimYaw) * Math.cos(s.aimPitch) * v; b.vz = Math.cos(s.aimYaw) * Math.cos(s.aimPitch) * v; b.vy = Math.sin(s.aimPitch) * v; return b; };
const goes = (m, b, move) => { for (let met = b.met; ; met = fly(m, b, 1 / 60)) { if (met) return met; if (lost(m, b)) return null; move?.(); } };
test('a rocket bursts on the windows as on the doors, from every side; a bullet goes in', () => {
  for (const yaw of [0, 0.7, 2.1]) for (let i = 0; i < 16; i++) for (const [h, w] of [[0.8, 0], [1.25, 0.3], [1.5, 0], [1.6, -0.3], [1.8, 0]]) for (const far of [6, 23, 70]) {
    const { m, c } = lone(yaw), a = i / 16 * Math.PI * 2, [tx, , tz] = toWorld(c, [0, 0, -0.4]), x = tx + Math.sin(a) * far, z = tz + Math.cos(a) * far, met = goes(m, rocketAt(m, x, 0, z, tx + Math.cos(a) * w, h, tz - Math.sin(a) * w)); assert.ok(met?.car === c, `yaw ${yaw}, from ${i}/16, ${far} m, at ${h}`); assert.ok(Math.hypot(met.x - x, met.z - z) < far, 'on the near side'); }
  const { m, c } = lone(); assert.equal(carHit(m, 6, 1.55, -0.6, -12, 0, 0), null); assert.ok(shellHit(m, 6, 1.55, -0.6, -12, 0, 0)?.car === c); assert.ok(shellHit(m, 0, 5, -0.4, 0, -5, 0).y > 2.2, 'the ring, from above'); assert.ok(shellHit(m, 0.8, 5, -0.4, 0, -5, 0).y > 1.95, 'the roof');
  assert.equal(shellHit(m, 3, 1.9, 2, -6, 0, 0), null, 'over the bonnet'); assert.equal(shellHit(m, 3, 2.6, 0, -6, 0, 0), null, 'over the roof');
});
test('a rocket meets a car that drives at it, away from it and across, and leaves along the side of one he stands beside', () => {
  for (const v of [-30, 12, 30]) for (const [x, z] of [[0, 40], [0, -40], [40, 0], [25, 25]]) for (let k = 0; k < 12; k++) {
    let T = 0; for (let n = 0; n < 6; n++) T = Math.hypot(x, z - v * T) / GUNS[3].speed; const { m, c } = lone(0, v), b = rocketAt(m, x, 0, z, 0, 1.5, v * T + (k - 6) * 0.1), met = goes(m, b, () => { c.z += v / 60; c.box = asTold(c); }); assert.ok(met?.car === c, `${v} m/s from ${x}, ${z}`); assert.ok(Math.hypot(met.x - c.x, met.z - c.z) < 3.1); }
  const { m } = lone(), s = Object.assign(newSoldier(), { x: 1.6, z: -1, weapon: 3, eye: 1.6, side: 0.66 }), b = bulletOf(m, s, 1, true); assert.equal(b.met, null); assert.notEqual(goes(m, b)?.what, 'metal', 'straight ahead'); const q = bulletOf(m, Object.assign(s, { aimYaw: -Math.PI / 2 }), 1, true); assert.equal(goes(m, q).what, 'metal', 'into the car');
});
test('a grenade bounces off the windows and stays outside; on a car that drives it is carried or struck away', () => {
  const inside = (c, g) => { const b = c.box, r = b.r, o = [g.x - b.x, g.y - b.y, g.z - b.z], q = [0, 3, 6].map((i) => r[i] * o[0] + r[i + 1] * o[1] + r[i + 2] * o[2]); return Math.abs(q[0]) < 0.85 && q[1] > -0.4 && q[1] < 1 && q[2] > -1.2 && q[2] < 0.3; };
  for (let i = 0; i < 24; i++) for (const pitch of [-0.25, -0.16, 0, 0.5]) for (const v of [0, 14]) { const { m, c } = lone(0.4, v), a = i / 24 * Math.PI * 2, s = Object.assign(newSoldier(), { x: Math.sin(a) * 5, z: Math.cos(a) * 5, aimYaw: a + Math.PI, aimPitch: pitch }), g = grenadeOf(m, s); for (let t = 0; t < FUSE * 60; t++) { c.x += c.vx / 60; c.z += c.vz / 60; c.box = asTold(c); toss(m, g, 1 / 60); assert.ok(!inside(c, g), `inside, thrown from ${i}/24 at ${v} m/s, tick ${t}`); assert.ok(g.y > 0.02 && Number.isFinite(g.x)); assert.ok(Math.hypot(g.vx, g.vy, g.vz) < 45); } }
  const { m, c } = lone(0, 0), g = { nade: true, x: 0.8, y: 2.6, z: -0.4, vx: 0, vy: 0, vz: 0, t: 0, still: false, rang: 0 }; for (let t = 0; t < 90; t++) toss(m, g, 1 / 60); assert.ok(g.y > 2 && g.y < 2.2, `on the roof: ${g.y}`); for (let t = 0; t < 60; t++) { c.vz = Math.min(8, c.vz + 0.1); c.z += c.vz / 60; c.box = asTold(c); toss(m, g, 1 / 60); } assert.ok(g.z > 1, 'carried along');
});
test('a rocket through where the window is hurts the car as one on the door does', () => {
  for (const [x, z] of [[0, 30], [0, -30], [30, 0], [-21, 21]]) { const { g, m, add } = match(), c = newCar(m, 0, 0, 0); Object.assign(c, { idle: 0, alone: 0 }); c.box = asTold(c); m.cars.push(c); const a = add('A', x, z, 3); g.combat.shoot(a, rocketAt(m, x, 0, z, 0, 1.55, -0.4), 0); for (let t = 0; t < 40; t++) g.update(); assert.equal(c.hp, 42, `from ${x}, ${z}`); }
});
test('a blast fells thin trees beside it, and thick ones only right at the trunk', () => {
  const { g, m } = match(), T = (m.trees = { n: 2, x: [2, -2], y: [0, 0], z: [0, 0], scale: [0.7, 1], turn: [0, 0], kind: [0, 0], r: [0.14, 0.28], down: new Map(), w: 128, cells: new Map([[64 * 128 + 64, [0]], [64 * 128 + 63, [1]], [63 * 128 + 64, [0]], [63 * 128 + 63, [1]]]) }); g.combat.blast(BOOM.rocket, 0, 0.3, 0, null); assert.deepEqual([...T.down.keys()], [0]); assert.ok(Math.sin(T.down.get(0) / 128 * Math.PI) > 0.9, 'away from it');
});
test('what is told of it survives the wire', () => {
  const w = new Writer(200); writeThrown(w, 3, { x: 1.5, y: 2, z: -3, vx: 4, vy: 5, vz: -16, smoke: false }); writeBlast(w, 2, 7, 10, 1, -20); const r = new Reader(w.bytes()); assert.deepEqual(readEvent(r), { type: EV.THROWN, id: 3, x: 1.5, y: 2, z: -3, vx: 4, vy: 5, vz: -16, smoke: false }); assert.deepEqual(readEvent(r), { type: EV.BLAST, kind: 2, by: 7, x: 10, y: 1, z: -20 });
  const s = Object.assign(newSoldier(), { mag2: 3, spare2: 44, mag3: 0, spare3: 2, nades: 1, pull: 9 }), v = new Writer(300); writeSelf(v, { id: 1, s, lastSeq: 1, alive: true }); const o = readSelf(new Reader(v.bytes())).s; for (const k of ['mag2', 'spare2', 'mag3', 'spare3', 'nades', 'pull']) assert.equal(o[k], s[k]);
});
test('either launcher fells the tree it hits', () => {
  for (const kit of [0, 1, 2]) {
    const { g, m } = match(); m.trees = { n: 1, x: [0], y: [0], z: [30], scale: [0.9], turn: [0], kind: [0], r: [0.2], down: new Map(), w: 128, cells: new Map([[67 * 128 + 64, [0]], [67 * 128 + 63, [0]]]) };
    const s = Object.assign(newSoldier(kit), { weapon: 3 }), p = g.add('x', null); let shot = null; for (let t = 0; t < 90 && !shot; t++) step(m, s, { ...idle, buttons: BTN.AIM | (t > 60 ? BTN.FIRE : 0) }, (b) => { shot = b; }); assert.ok(shot, 'fired');
    g.combat.shoot(p, Object.assign(shot, { x: 0, y: 1.5, z: 20, vx: 0, vy: 0, vz: GUNS[shot.gun].speed }), 0); for (let t = 0; t < 60; t++) g.combat.update(); assert.equal(m.trees.down.size, 1, `class ${kit}, gun ${shot.gun}`);
  }
});
test('what a blast struck: the ground, a trunk, a car, or nothing', async () => {
  const { struck } = await import('../shared/bullets.js'), { newCar, drive } = await import('../shared/car.js'), { blankMap } = await import('../shared/terrain.js'), { plant } = await import('../shared/trees.js'); void plant;
  const map = blankMap(512), c = newCar(map, 20, 20, 0); map.cars = [c]; for (let i = 0; i < 60; i++) drive(map, c, null); const g = c.box.y; assert.equal(struck(map, 60, 0.1 + (await import('../shared/terrain.js')).heightAt(map, 60, 60), 60).what, 'land');
  const h = (await import('../shared/terrain.js')).heightAt(map, 60, 60); assert.equal(struck(map, 60, h + 1.2, 60), null); const m = struck(map, 21.3, g, 20); assert.equal(m.what, 'metal'); assert.ok(m.nx > 0.8, `faces ${m.nx}`);
});

test('both grenade types launch only close downs and replicate the fall to self and observers', () => {
  for (const kind of [BOOM.grenade,BOOM.launched]) {
    const {g,add} = match(), close = add('close',1,0), distant = add('far',4,0), wounded = add('wounded',-4,0);
    wounded.s.hp = 5;
    g.combat.blast(kind,0,.1,0,null);
    assert.equal(close.s.launched,true);
    assert.equal(close.s.hp,0);
    assert.equal(distant.s.launched,false);
    assert.ok(distant.s.hp>0);
    assert.equal(wounded.s.hp,0);
    assert.equal(wounded.s.launched,false);
    const w = new Writer().u8(1);
    writePlayer(w,close);
    assert.equal(readPlayers(new Reader(w.bytes())).get(close.id).launched,true);
    const self = new Writer();
    writeSelf(self,close);
    assert.equal(readSelf(new Reader(self.bytes())).s.launched,true);
  }
});
test('grenade and pack variants have identical payloads within each pair', () => {
  for (const [a,b] of [[BOOM.grenade,BOOM.launched],[BOOM.charge,BOOM.near]]) {
    assert.deepEqual({...BLASTS[a],name:''},{...BLASTS[b],name:''});
  }
});
