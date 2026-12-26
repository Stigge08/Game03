// The Engineer: the sentry gun he puts down (server/sentries.js), and mending vehicles and houses (server/repairs.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { blankMap } from '../shared/terrain.js';
import { Game } from '../server/game.js';
import { BTN, CMD, outfit, step } from '../shared/sim.js';
import { newCar } from '../shared/car.js';
import { BOOM } from '../shared/blast.js';
import { bulletOf, meet } from '../shared/bullets.js';
import { SENTRY, readSentries, writeSentries } from '../shared/sentry.js';
import { AT, missing, standing } from '../shared/repair.js';
import { K, M, WHOLE, kindOf, spot, toWorld } from '../shared/houses.js';
import { place } from '../shared/build.js';
import { falling, skeleton } from '../server/stands.js';
import { EV, readEvent, readSelf, writeSelf } from '../shared/protocol.js';
import { Orders } from '../public/js/controls.js';
import { Reader, Writer } from '../fieldkit/wire/codec.js';

const idle = { seq: 0, mx: 0, mz: 0, yaw: 0, pitch: 0, buttons: 0, cmd: 0 }, dice = (s = 7) => () => (s = (s * 16807) % 2147483647) / 2147483647, ENGINEER = 4;
function match(house, ...who) {
  const map = blankMap(256); map.h.fill(house ? 20 : 0); map.meta.course = null; map.meta.spawn = house ? { x: 100, z: 100 } : { x: 0, z: 0 }; const g = new Game({ hash: 'x', map }, { cars: false, luck: dice() }); if (house) { const h = place(map, { type: house, seed: 5, x: 3.3, z: -4.1, t: 5 }); assert.ok(h); g.build([h]); }
  const all = who.map(([team, kit, x, z]) => { const p = g.add('A', null); p.team = p.s.team = team; p.kit = kit; g.spawn(p, null); outfit(p.s, kit); Object.assign(p.s, { x, z }); p.safeTill = 0; return p; });
  const run = (n, inputs = []) => { for (let t = 0; t < n; t++) { g.update(); all.forEach((p, i) => { if (p.alive && !p.s.dead) step(map, p.s, { ...idle, ...(typeof inputs[i] === 'function' ? inputs[i](t) : inputs[i]) }, (b) => g.combat.shoot(p, b, 0)); }); } }; return { g, map, all, run, h: map.houses?.list[0] };
}
const down = (t) => ({ cmd: t === 0 ? CMD.GADGET : 0 }), work = (yaw, pitch = 0) => (t) => ({ yaw, pitch, cmd: t === 0 ? CMD.TOOL : 0, buttons: t > 60 ? BTN.FIRE : 0 });

test('the sentry gun: one press, a step ahead, one at a time, and only for an Engineer', () => {
  const { g, all: [p, q], run } = match(null, [1, ENGINEER, 0, 0], [1, 0, 20, 0]); run(1, [down, down]); assert.equal(g.sentries.list.length, 1); const a = g.sentries.list[0]; assert.equal(a.by, p); assert.ok(Math.abs(a.z - 1.4) < 0.01); assert.equal(q.s.wait, 0); assert.ok(p.s.wait > 0);
  run(5, [down]); assert.equal(g.sentries.list[0], a, 'not before the wait is over'); p.s.wait = 0; p.s.x = 9; run(2, [down]); assert.equal(g.sentries.list.length, 1); assert.notEqual(g.sentries.list[0], a); assert.equal(a.alive, false);
  run(SENTRY.lasts * 60 + 5); assert.equal(g.sentries.list.length, 0, 'it folds up');
});
test('it shoots whoever of the other side comes near on foot, not its own, not through a house, and its owner gets the hit', () => {
  const { g, all: [p, foe, mate], run } = match(null, [1, ENGINEER, 0, 0], [2, 0, 6, 24], [1, 0, 2, 12]); run(1, [down]); let t = 0; while (foe.s.hp > 0 && t++ < 900) run(1); assert.ok(foe.s.hp <= 0, 'he goes down'); assert.ok(t > 60 && t < 500, `after ${t} ticks: time to get away`); assert.equal(mate.s.hp, 100); assert.ok(mate.s.helmet); assert.equal(p.s.hp, 100); assert.equal(foe.hurtBy, p); assert.ok(Math.abs(foe.hurtFrom.z - 1.4) < 0.1, 'he is shown the gun, not its owner');
  const far = match(null, [1, ENGINEER, 0, 0], [2, 0, 0, SENTRY.reach + 6]); far.run(1, [down]); far.run(400); assert.equal(far.all[1].s.hp, 100); const car = match(null, [1, ENGINEER, 0, 0], [2, 0, 3, 14]); car.run(1, [down]); const c = newCar(car.map, 3, 14, 0); car.map.cars.push(c); car.g.sentries.list[0].till = 1e9; assert.equal(car.g.sentries.foe(car.g.sentries.list[0], { ...car.all[1], s: { ...car.all[1].s, ride: 1 } }), 0, 'nobody in a vehicle');
});
test('whoever it brings down is told that it was the sentry gun', () => {
  const { g, all: [p, foe], run } = match(null, [1, ENGINEER, 0, 0], [2, 0, 6, 24]), said = [], push = g.events.push.bind(g.events); g.events.push = (...a) => { const w = push(...a); said.push(w); return w; }; const falls = () => { const l = []; for (const w of said.splice(0)) { const e = readEvent(new Reader(w.bytes())); if (e.type === EV.FELL) l.push(e); } return l; };
  run(1, [down]); let seen = []; for (let t = 0; t < 900 && !seen.length; t++) { run(1); seen = falls(); } assert.equal(seen[0].id, foe.id); assert.equal(seen[0].by, p.id); assert.ok(seen[0].flags & 64);
});
test('it can be shot to pieces, blown up and run over, but not by its own side; one stands before it and does not walk through', () => {
  const { g, map, all: [p, foe, mate], run } = match(null, [1, ENGINEER, 0, 0], [2, 0, 0, 12], [1, 0, 0, 8]); run(1, [down]); const a = g.sentries.list[0]; a.locked = true; const shoot = (by) => { by.s.weapon = 1; Object.assign(by.s, { aimYaw: Math.PI, aimPitch: -0.07, eye: 1.5, side: 0, heat: 0, y: 0 }); const b = bulletOf(map, by.s, by.s.shots++, true); assert.equal(b.met, null); g.combat.shoot(by, b, 0); for (let i = 0; i < 4; i++) g.combat.update(); };
  mate.s.x = 0; assert.equal(meet(map, 0, 0.6, 8, 0, 0.6, 0).sentry, a); for (let i = 0; i < 12; i++) shoot(mate); assert.equal(a.hp, SENTRY.hp); mate.s.x = 30; let n = 0; while (a.alive && n++ < 40) shoot(foe); assert.ok(n > 5 && n < 14, `${n} rounds`); g.sentries.update(); assert.equal(map.sentries.length, 0);
  p.s.wait = 0; run(2, [down]); const b = g.sentries.list[0]; run(90, [{ mz: 1 }]); assert.ok(p.s.z < b.z || Math.abs(p.s.x - b.x) > 0.5); g.combat.blast(BOOM.grenade, b.x + 1, 0.3, b.z, foe); assert.equal(b.alive, false);
});
test('sentries on the wire, and what the tool is at', () => {
  const { g, all: [p], run } = match(null, [2, ENGINEER, 0, 0]); run(1, [down]); const a = g.sentries.list[0]; a.pitch = -0.4; a.yaw = -1; a.low = true; const [b] = readSentries(new Reader(writeSentries(new Writer(64), [a]).bytes())); assert.equal(b.by, p.id); assert.equal(b.team, 2); assert.ok(b.low && !b.up); assert.ok(Math.abs(b.pitch + 0.4) < 0.01 && Math.abs(Math.sin(b.yaw) - Math.sin(-1)) < 0.001); assert.equal(b.hp, 100);
  for (const m of [null, { what: AT.PIECE, done: 57, h: 3, n: 200, c: -1 }]) { p.mends = m; assert.deepEqual(readSelf((() => { const w = new Writer(256); writeSelf(w, p); return new Reader(w.bytes()); })()).mends, m); }
});
test('a vehicle is mended by holding the tool on it, by nobody else, and a wreck stays one', () => {
  const { g, map, all: [p, q], run } = match(null, [1, ENGINEER, 0, 0], [1, 1, 40, 0]), c = newCar(map, 0, 4.4, 0); map.cars.push(c); c.idle = c.alone = 0; c.hp = 40; run(360, [work(0, -0.25)]); assert.equal(p.fix.what, AT.CAR); assert.deepEqual([g.repairs.told(p).h, g.repairs.told(p).done], [0, c.hp]); assert.ok(c.hp > 60 && c.hp < 80, `${c.hp}`); run(700, [{ yaw: 0, pitch: -0.25, buttons: BTN.FIRE }]); assert.equal(c.hp, 100); assert.equal(p.fix.what, AT.WHOLE); c.hp = 0; c.wreckedAt = 1e9; run(60, [{ yaw: 0, pitch: -0.25, buttons: BTN.FIRE }]); assert.equal(c.hp, 0); assert.equal(p.fix.what, AT.WRECK); assert.ok(!q.fix);
});
test('a hole in a wall is closed piece by piece from what still stands, and nothing put back falls out again', () => {
  const { g, h, all: [p], run } = match('house', [1, ENGINEER, 60, 60]), n = h.b.findIndex((b) => b.f === 0 && b.k === K.wall), b = h.b[n], [x, y, z] = spot(h, b), [ux, uz] = [[0, 1], [1, 0], [0, -1], [-1, 0]][b.s], out = (d) => toWorld(h, x + ux * (M.cell / 2 + d), z + uz * (M.cell / 2 + d)), at = out(0.3);
  g.combat.blast(BOOM.rocket, at[0], h.y + y + 1.2, at[1], null); run(200); const holes = () => h.b.reduce((k, _, i) => k + missing(h, i).length, 0), had = missing(h, n).length, all = holes(); assert.ok(had > 3); const stood = standing(h, n); assert.ok(stood > 0 && stood < 0.95); assert.ok(standing(h, n, 50) > stood, 'the piece on its way counts'); const [px, pz] = out(1.9), yaw = Math.atan2(at[0] - px, at[1] - pz); Object.assign(p.s, { x: px, z: pz, y: h.y }); let least = holes();
  for (let i = 0; i < 80 && missing(h, n).length; i++) { run(100, [i ? { yaw: yaw + Math.sin(i * 1.7) * 0.6, pitch: Math.sin(i) * 0.45, buttons: BTN.FIRE } : work(yaw)]); assert.ok(holes() <= least, 'never more holes than before'); least = holes(); assert.equal(falling(h, skeleton(h)).size, 0); if (i === 2) assert.ok(missing(h, n).length >= had - 5, 'slowly'); }
  assert.equal(missing(h, n).length, 0); assert.equal(standing(h, n), 1); assert.equal(b.st, WHOLE); assert.equal(b.m, 0); assert.ok(holes() < all);
});
test('a house that has come down stays down', () => {
  const { g, h, all: [p], run } = match('cottage', [1, ENGINEER, 60, 60]); g.ruins.give(h); run(120); const n = h.b.findIndex((b) => b.f === 0 && kindOf(b) === 'wall' && b.st), [x, , z] = spot(h, h.b[n]), [ux, uz] = [[0, 1], [1, 0], [0, -1], [-1, 0]][h.b[n].s], [px, pz] = toWorld(h, x + ux * 3.2, z + uz * 3.2), [ax, az] = toWorld(h, x, z); Object.assign(p.s, { x: px, z: pz, y: 0 });
  const was = JSON.stringify(h.b); run(400, [work(Math.atan2(ax - px, az - pz), -0.2)]); assert.equal(p.fix.what, AT.FALLEN); assert.equal(JSON.stringify(h.b), was);
});
test('the key asks for it, and brings nobody without one anything', () => { const { all: [p, q] } = match(null, [1, ENGINEER, 0, 0], [1, 1, 9, 0]); const o = new Orders(p.s), r = new Orders(q.s); o.gadget(); r.gadget(); assert.equal(o.cmd, CMD.GADGET); assert.equal(r.cmd, 0); });
