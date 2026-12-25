// The helmet: the first hit in the head takes it and nothing else, the next one kills. Recon has none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankMap } from '../shared/terrain.js';
import { outfit, isDown, revive } from '../shared/sim.js';
import { CLASSES } from '../shared/classes.js';
import { GUNS } from '../shared/weapons.js';
import { EV, readEvent, readPlayers, readSelf, writePlayer, writeSelf } from '../shared/protocol.js';
import { loadPhysics, Physics } from '../shared/physics.js';
import { Game } from '../server/game.js';
import { Reader, Writer } from '../fieldkit/wire/codec.js';
const flat = () => { const m = blankMap(1024); m.meta.course = null; m.meta.spawn = { x: 0, z: 0 }; return m; }, HEAD = { part: 'head', arm: 0 }, BODY = { part: 'body', arm: 0 }, way = { vx: 100, vy: 0, vz: 0 };
function match() { const g = new Game({ hash: 'x', map: flat() }), add = (n, kit) => { const p = g.add(n, null); p.kit = kit; g.spawn(p, { x: p.id * 5, z: 0 }); p.safeTill = 0; return p; }; return { g, add, hit: (p, by, gun, part = HEAD, far = 10) => g.combat.wound(p, by, GUNS[gun], far, part, way) }; }
test('the first in the head takes the helmet and does no damage, whatever the gun and however far; the next kills', () => {
  for (const c of CLASSES.filter((q) => q.helmet)) for (const gun of [2, ...CLASSES.map((q) => q.gun.id)]) for (const far of [5, 400]) {
    const { add, hit } = match(), a = add('A', 0), b = add('B', CLASSES.indexOf(c)); assert.equal(b.s.helmet, true); hit(b, a, gun, HEAD, far); assert.deepEqual([b.s.hp, b.s.helmet, b.s.dead], [100, false, false], `${c.name}, gun ${gun}`); assert.equal(b.hurtBy, a, 'he knows who it was');
    hit(b, a, gun, HEAD, far); assert.ok(b.s.dead, `${c.name}, gun ${gun} at ${far} m`);
  }
});
test('Recon has none: the first hit in the head kills', () => {
  for (const gun of [2, ...CLASSES.map((q) => q.gun.id)]) { const { add, hit } = match(), a = add('A', 0), b = add('B', 3); assert.equal(b.s.helmet, false); hit(b, a, gun, HEAD, 400); assert.ok(b.s.dead); }
});
test('hits elsewhere leave the helmet; a new life brings it back, being helped up does not', () => {
  const { g, add, hit } = match(), a = add('A', 0), b = add('B', 1); hit(b, a, 1, BODY); assert.equal(b.s.helmet, true); assert.ok(b.s.hp < 100); hit(b, a, 1); const left = b.s.hp; assert.equal(b.s.helmet, false); while (b.s.hp) hit(b, a, 1, BODY); assert.ok(left && isDown(b.s) && !b.s.dead);
  revive(g.current.map, b.s, 40); assert.equal(b.s.helmet, false, 'helped up'); hit(b, a, 2); assert.ok(b.s.dead); g.spawn(b, null); assert.equal(b.s.helmet, true, 'a new life'); b.kit = 3; g.spawn(b, null); assert.equal(b.s.helmet, false, 'as Recon'); b.kit = 0; g.spawn(b, { plane: true }); assert.equal(b.s.helmet, true, 'from the plane');
});
test('lying shot down: the helmet still takes the first, and the next is the end', () => {
  const { add, hit } = match(), a = add('A', 0), b = add('B', 0); while (b.s.hp) hit(b, a, 1, BODY); const { blood } = b; hit(b, a, 1); assert.deepEqual([b.blood, b.s.helmet, b.s.dead], [blood, false, false]); hit(b, a, 1); assert.ok(b.s.dead);
});
test('a mate\'s helmet: a person shoots it off, and that is all it ever does; a bot\'s stray shot and a rocket do nothing', () => {
  const { g, add } = match(), a = add('A', 0), b = add('B', 0), c = add('C', 3), told = []; for (const p of [a, b, c]) { p.team = 1; p.s.y = 0; } a.s.x = 0; a.s.z = 0; b.s.x = 0; b.s.z = 10; c.s.x = 30; c.s.z = 10; a.events.push = () => new Writer(8); const w = b.events.push.bind(b.events); b.events.push = () => { told.push(1); return w(); };
  const fire = (p, x, y, gun = 1) => { g.combat.shoot(p, { x, y, z: 3, vx: 0, vy: 0, vz: 600, gun, gone: 0, t: 0 }, 0); for (let i = 0; i < 4; i++) g.update(); }, part = (y, x = -0.27) => { fire(a, x, y); return [b.s.hp, b.s.helmet]; };
  assert.deepEqual(part(1.2, 0), [100, true], 'in the body: through'); a.bot = {}; assert.deepEqual(part(1.7), [100, true], 'by a bot'); a.bot = null; fire(a, -0.27, 1.7, 3); assert.equal(b.s.helmet, true, 'a rocket'); g.combat.nades = []; b.s.hp = 100; a.s.hp = 100; const at = b.hurtAt; assert.deepEqual(part(1.7), [100, false], 'off'); assert.equal(b.hurtAt, at, 'no attack'); for (let i = 0; i < 5; i++) assert.deepEqual(part(1.7), [100, false], 'never more'); assert.ok(!b.s.dead);
  fire(a, 29.73, 1.7); assert.deepEqual([c.s.hp, c.s.dead], [100, false], 'nor a Recon'); assert.deepEqual([a.score, a.kills], [0, 0]); b.team = 2; b.s.helmet = true; fire(a, -0.27, 1.7); fire(a, -0.27, 1.7); assert.ok(b.s.dead, 'an enemy it does kill');
});
test('the benchmark\'s harmless fight takes nobody\'s helmet', () => { const { g, add, hit } = match(), a = add('A', 0), b = add('B', 0); g.combat.harmless = true; hit(b, a, 1); hit(b, a, 1); assert.deepEqual([b.s.helmet, b.s.hp], [true, 100]); });
test('it is told to everyone, and to himself, beside all else in those bytes', () => {
  const { add } = match(), p = add('A', 0); for (const kit of [0, 1, 2, 3]) for (const helmet of [true, false]) for (const air of [0, 3]) { outfit(p.s, kit); Object.assign(p.s, { helmet, air, weapon: 5, flare: 1, prone: true, crouch: true, dead: false }); const w = new Writer(400); writeSelf(w, p); const o = readSelf(new Reader(w.bytes())).s, v = new Writer(200).u8(1); writePlayer(v, p); const q = readPlayers(new Reader(v.bytes())).get(p.id); for (const r of [o, q]) assert.deepEqual([r.helmet, r.kit, r.air, r.prone, r.crouch, r.dead], [helmet, kit, air, true, true, false]); assert.equal(q.flare, 1); }
});
test('who hit it hears that it was the helmet', () => { const e = readEvent(new Reader(new Writer(8).u8(EV.HIT).u8(4).u8(129).bytes())); assert.deepEqual([e.id, e.flags, e.n], [4, 129, 0]); });
test('a helmet falls as its own shape and lies on the ground', async () => {
  await loadPhysics(); const P = new Physics(flat()), hull = new Float32Array([-0.1, -0.1, -0.13, 0.1, -0.1, -0.13, -0.1, -0.1, 0.13, 0.1, -0.1, 0.13, -0.06, 0.1, -0.08, 0.06, 0.1, -0.08, -0.06, 0.1, 0.08, 0.06, 0.1, 0.08]), g = P.ground(0, 0), m = P.loose({ x: 0, y: g + 1.7, z: 0 }, { x: 0, y: 0, z: 0, w: 1 }, { x: 1, y: 3, z: 2 }, { x: 9, y: 2, z: -8 }, { hull, mass: 1.4 }); for (let i = 0; i < 480; i++) P.step(1 / 60); const { p } = P.read(m), v = m.body.linvel(); assert.ok(p.y - g > 0.05 && p.y - g < 0.16, `${p.y - g}`); assert.ok(Math.hypot(v.x, v.y, v.z) < 0.05); P.free();
});
