import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankMap } from '../shared/terrain.js';
import { newSoldier, outfit, spawnSoldier, step, BTN, CMD, canTake, isDown } from '../shared/sim.js';
import { CLASSES } from '../shared/classes.js';
import { GUNS, damageAt, gunIn, gunOf, spreadOf } from '../shared/weapons.js';
import { RECON } from '../shared/strike.js';
import { C, readPlayers, readSelf, writePlace, writePlayer, writeSelf } from '../shared/protocol.js';
import { newCar, sit } from '../shared/car.js';
import { board } from '../shared/sky.js';
import { Orders } from '../public/js/controls.js';
import { Game } from '../server/game.js';
import { Reader, Writer } from '../fieldkit/wire/codec.js';
const flat = () => { const m = blankMap(1024); m.meta.course = null; m.meta.spawn = { x: 0, z: 0 }; return m; }, idle = { seq: 0, mx: 0, mz: 0, yaw: 0, pitch: 0, buttons: 0, cmd: 0 };
const dice = (n = 11) => () => { n = (n * 1103515245 + 12345) & 0x7fffffff; return n / 0x7fffffff; };
test('the table: every gun has its own place, fits in a byte, and says all that is asked of it', () => {
  for (const [k, c] of CLASSES.entries()) { const g = c.gun; assert.equal(GUNS[g.id], g, c.name); assert.ok(g.mag <= 255 && g.spare <= 255); for (const f of ['every', 'speed', 'drag', 'near', 'far', 'legs', 'aimed', 'hip', 'moving', 'heat']) assert.ok(Number.isFinite(g[f]), `${c.name} ${f}`); assert.ok(g.take && g.cross); const s = newSoldier(k); assert.equal(s.mag, g.mag); assert.equal(s.nades, c.nades); assert.equal(s.spare3, c.rockets); }
  assert.equal(new Set(CLASSES.map((c) => c.gun.id)).size, CLASSES.length); assert.equal(CLASSES.filter((c) => c.calls).length, 1);
});
test('each gun at its own pace: a magazine, then a reload that lasts as long as the table says', () => {
  const took = []; for (const [k, c] of CLASSES.entries()) { const m = flat(), s = Object.assign(newSoldier(k), { weapon: 1 }), at = []; let full = 0; for (let t = 0; t < 1400 && !full; t++) { step(m, s, { ...idle, buttons: BTN.AIM | (at.length < c.gun.mag && (!c.gun.once || t % 4 < 2) ? BTN.FIRE : 0), cmd: at.length === c.gun.mag && !s.act ? CMD.RELOAD : 0 }, (b) => { at.push(t); assert.equal(b.gun, c.gun.id); }); if (at.length === c.gun.mag && s.mag === c.gun.mag) full = t; }
    assert.equal(at.length, c.gun.mag, c.name); assert.ok(at[1] - at[0] >= c.gun.every && at[1] - at[0] <= c.gun.every + 3); took.push(full - at.at(-1)); assert.equal(s.spare, c.gun.spare - c.gun.mag); }
  assert.ok(took[1] < took[0] && took[2] > took[0] * 1.7, `${took}`);
});
test('no gun is best at every distance: in the time it takes to bring someone down', () => {
  const secs = (g, d) => (Math.ceil(100 / damageAt(g, d)) - 1) * g.every, best = (d) => CLASSES.map((c) => c.gun).sort((a, b) => secs(a, d) - secs(b, d))[0].name; assert.notEqual(best(10), 'Long rifle'); const s = { vx: 0, vz: 0, heat: 0 }, G = CLASSES.map((c) => c.gun); assert.ok(spreadOf(G[1], s, false) < spreadOf(G[0], s, false) && spreadOf(G[2], s, false) > spreadOf(G[0], s, false) * 2);
  assert.ok(spreadOf(G[2], { ...s, prone: true }, true) < spreadOf(G[0], s, true)); assert.ok(spreadOf(G[3], s, true) < spreadOf(G[0], s, true) / 3); assert.ok(damageAt(G[3], 300) > 2 * damageAt(G[0], 300));
});
test('only Recon has the binoculars; asking for them as another does nothing and the wheel goes past them', () => {
  for (const k of [0, 1, 2, 3]) { const s = Object.assign(newSoldier(k), { weapon: 1 }); assert.equal(canTake(s, RECON), k === 3); step(flat(), s, { ...idle, cmd: CMD.RECON }); assert.equal(s.act > 0, k === 3); const o = new Orders(Object.assign(newSoldier(k), { weapon: 1 })); o.turn(-1); assert.equal(o.want, [10, 4, 4, 10][k]); o.want = null; o.take(5); assert.equal(o.want, k === 3 ? 5 : null); }
});
test('the class is told with the drop, holds all through a life, and is seen by everyone', () => {
  const m = flat(), g = new Game({ hash: 'x', map: m }, { cars: false }), p = g.add('A', null), say = (w) => g.message(p, w.bytes()); say(writePlace(new Writer(32).u8(C.READY).str('x').u8(2), null)); assert.ok(p.alive); assert.equal(p.s.kit, 2); assert.equal(gunOf({ ...p.s, weapon: 1 }).name, 'Machine gun');
  for (const air of [0, 1, 3]) { p.s.air = air; p.s.flare = 1; p.s.call = 4; const w = new Writer(400); writeSelf(w, p); const o = readSelf(new Reader(w.bytes())).s; assert.deepEqual([o.air, o.kit, o.call], [air, 2, 4]); const v = new Writer(200).u8(1); writePlayer(v, p); const q = readPlayers(new Reader(v.bytes())).get(p.id); assert.deepEqual([q.air, q.kit, q.flare], [air, 2, 1]); } p.s.air = p.s.flare = 0;
  say(writePlace(new Writer(32).u8(C.READY).str('x').u8(1), null)); assert.equal(p.s.kit, 2, 'he is here already'); g.tick = 40; p.hurtAt = 39; say(writePlace(new Writer(8).u8(C.DROP).u8(1), null)); assert.equal(p.s.kit, 2, 'not in a fight'); g.tick = 2000; say(writePlace(new Writer(8).u8(C.DROP).u8(1), { x: 20, z: 20 })); assert.equal(p.s.kit, 1); assert.equal(p.s.mag, CLASSES[1].gun.mag); spawnSoldier(p.s, m); assert.equal(p.s.kit, 1); say(new Writer(16).u8(C.DROP)); assert.ok(p.s.kit < 4, 'cut short');
});
test('bots: four different classes in a squad, and they take what a person leaves', () => {
  const g = new Game({ hash: 'x', map: flat() }, { cars: false, battle: 16, luck: dice() }), B = g.battle; for (let t = 0; t < 120; t++) g.update(); const kits = (team, k) => [...B.squads.members({ team, squad: k })].map((p) => p.kit).sort().join(''); for (const t of [1, 2]) for (const k of [0, 1]) assert.equal(new Set(kits(t, k)).size, 4);
  const me = g.add('Me', null); me.kit = 3; B.enlist(me); g.spawn(me, null); for (let t = 0; t < 120; t++) g.update(); for (const q of B.squads.members(me)) if (q.bot) B.bots.wake(q, null); assert.equal(new Set(kits(me.team, me.squad)).size, 4, 'nobody else is Recon');
});
test('another class at once (testing): whatever he is doing, he ends with its full gear and its gun in his hands', () => {
  const luck = dice(5), seen = new Set(), ready = (s, k, what) => { assert.equal(s.kit, k); assert.equal(s.weapon, 1, what); assert.equal(s.act && s.act !== 0 && s.next, 0, what); assert.ok(gunOf(s) === CLASSES[k].gun, what); };
  for (let n = 0; n < 400; n++) {   // a few seconds of anything, a change in the middle of it, then nothing
    const m = flat(), s = newSoldier(n % 5); s.id = 1; spawnSoldier(s, m); let i = { ...idle, buttons: 0 };
    for (let t = 0, end = 60 + Math.floor(luck() * 240); t < end; t++) { if (t % 12 === 0) { const low = luck() < 0.4; i = { ...idle, mx: Math.round(luck() * 2 - 1), mz: Math.round(luck() * 2 - 1), buttons: (low ? BTN.CROUCH | (luck() < 0.6 ? BTN.PRONE : 0) : 0) | (luck() < 0.3 ? BTN.FIRE : 0) | (luck() < 0.3 ? BTN.AIM : 0) | (luck() < 0.15 ? BTN.JUMP : 0) }; } step(m, s, { ...i, cmd: t % 12 === 0 && luck() < 0.7 ? [CMD.HANDS + Math.floor(luck() * 6), CMD.RELOAD, CMD.GRENADE][Math.floor(luck() * 3)] : 0 }); }
    if (isDown(s)) continue; const k = (n >> 2) % 5, what = `act ${s.act} next ${s.next} weapon ${s.weapon} prone ${s.prone} kit ${s.kit} to ${k}`; seen.add(s.act); outfit(s, k); assert.deepEqual([s.mag, s.spare, s.mag3, s.spare3, s.nades], [CLASSES[k].gun.mag, CLASSES[k].gun.spare, gunIn(s, 3)?.mag || 0, CLASSES[k].rockets, CLASSES[k].nades]);
    const was = s.prone; for (let t = 0; t < 240; t++) step(m, s, { ...idle, buttons: was ? BTN.CROUCH | BTN.PRONE : 0 }); ready(s, k, what); step(m, s, { ...idle, buttons: was ? BTN.CROUCH | BTN.PRONE | BTN.FIRE : BTN.FIRE }); for (let t = 0; t < 40; t++) step(m, s, { ...idle, buttons: BTN.FIRE | (was ? BTN.CROUCH | BTN.PRONE : 0) }); assert.ok(s.mag < CLASSES[k].gun.mag, `it shoots: ${what}`);
  }
  assert.ok(seen.size > 12, `only ${seen.size} kinds of moment tried`);
  // in a car: he sits on, with nothing in his hands; in the plane: the same
  const m = flat(); m.cars = [newCar(m, 0, 0, 0)]; const s = newSoldier(3); s.id = 1; spawnSoldier(s, m); s.x = 3; sit(m, s, { car: 1, seat: 0 }); for (let t = 0; t < 30; t++) step(m, s, idle); outfit(s, 2); assert.equal(s.ride, 1); for (let t = 0; t < 60; t++) step(m, s, idle); assert.equal(s.ride, 1); assert.equal(s.mag, 100); assert.equal(s.weapon, 0);
  const p = newSoldier(0); p.id = 2; board(m, p, 0); assert.equal(p.helmet, true); outfit(p, 3); assert.equal(p.helmet, false); assert.equal(p.air, 1); assert.equal(p.weapon, 0); assert.equal(p.mag, 10);
});
