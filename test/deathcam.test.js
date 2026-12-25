// The death camera's path, without a page: the enemy who did it, round them, into their view, and back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEATHCAM, DeathCam } from '../public/js/deathcam.js';
const own = { x: 0, y: 1.2, z: -3, yaw: 0, pitch: -0.1, fov: 62 }, enemy = (o) => ({ x: 0, y: 0, z: 60, aimYaw: Math.PI, aimPitch: 0, eye: 1.58, aim: false, low: false, gone: false, car: null, ...o }), open = (x, y, z, dx, dy, dz, d) => d, flat = () => 0.3, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// runs n seconds at 60 pictures a second; the longest way and turn between two pictures
function run(c, secs, foe, { free = open, floor = flat, each } = {}) { let was = null, far = 0, turn = 0, v = null; for (let i = 0; i < secs * 60; i++) { v = c.update(1 / 60, own, typeof foe === 'function' ? foe(i / 60) : foe, free, floor); each?.(v, i / 60); const p = v || own; for (const k of ['x', 'y', 'z', 'yaw', 'pitch', 'fov']) assert.ok(Number.isFinite(p[k]), k); if (was) { far = Math.max(far, Math.hypot(p.x - was.x, p.y - was.y, p.z - was.z)); turn = Math.max(turn, Math.abs(wrap(p.yaw - was.yaw)), Math.abs(p.pitch - was.pitch)); } was = { ...p }; } return { v, far, turn }; }
test('he sees himself fall first, then it goes there, round them and ends over their shoulder, smoothly', () => {
  const c = new DeathCam(), seen = new Set(), sides = []; c.start(7); const all = run(c, 0.8, enemy()); assert.equal(all.v, null); assert.ok(c.on && !c.away);
  const { v, far, turn } = run(c, 9, enemy(), { each: (q) => { seen.add(c.phase); if (c.phase === 'round') sides.push(Math.atan2(q.x, q.z - 60)); } }); assert.deepEqual([...seen], ['wait', 'fly', 'round', 'into', 'stay']); assert.ok(far < 1.7, `${far} m at once`); assert.ok(turn < 0.09, `${turn} rad at once`);
  let round = 0; for (let i = 1; i < sides.length; i++) round += Math.abs(wrap(sides[i] - sides[i - 1])); assert.ok(round > 2.9, `round: ${round}`); assert.ok(Math.abs(wrap(sides[0] - Math.PI)) < 0.1, 'it comes from his side'); assert.ok(v.z > 62.5 && Math.abs(wrap(v.yaw - Math.PI)) < 0.01, 'behind them, looking as they do'); assert.ok(Math.abs(v.y - 1.58) < 0.05);
});
test('smooth from anywhere, near and far, up and down, however they stand, and never under the ground', () => {
  for (const [x, z, y] of [[2, 1, 0], [-8, -14, 3], [150, 90, 30], [-300, 40, -20], [0.5, -3, 0]]) for (const aimYaw of [0, 1.5, 3, -2]) for (const block of [0, 1]) { const c = new DeathCam(); c.start(3); const g = (a, b) => y * Math.min(1, Math.hypot(a, b + 3) / (Math.hypot(x, z + 3) || 1)) + 0.3, { far, turn } = run(c, 10, enemy({ x, y, z, aimYaw }), { floor: g, free: block ? (a, b, q, dx, dy, dz, d) => (d > 8 ? 5 : d) : open, each: (v) => v && assert.ok(v.y >= g(v.x, v.z) - 1e-6) }); assert.ok(far < 7.5 && turn < 0.2, `${[x, z, y, aimYaw, block]}: ${far} m, ${turn} rad`); }
});
test('they turn and walk meanwhile: it stays with them', () => { const c = new DeathCam(); c.start(3); const at = (t) => enemy({ x: t * 5, aimYaw: t * 1.4 }), { v, turn } = run(c, 12, at); assert.ok(Math.hypot(v.x - 60, v.z - 60) < 4.2); assert.ok(turn < 0.12, `${turn}`); });
test('the key takes him back smoothly, and once more to the enemy; not while he is still falling', () => {
  const c = new DeathCam(); c.start(5); run(c, 0.3, enemy()); c.press(); assert.ok(c.on, 'too early: a jump he was about to make'); run(c, 7, enemy()); c.press(); const { v, far } = run(c, DEATHCAM.back + 0.1, enemy()); assert.equal(v, null); assert.equal(c.on, false); assert.ok(far < 4.5, `${far}`); c.press(); run(c, 0.2, enemy()); assert.ok(c.away, 'there again'); c.stop(); assert.equal(c.update(0.016, own, enemy(), open, flat), null); c.press(); assert.equal(c.on, false, 'over');
});
test('an enemy who falls, leaves or drops in elsewhere: back to himself, and no key to see them again', () => {
  for (const [foe, secs] of [[(t) => enemy({ gone: t > 1, low: t > 1 }), DEATHCAM.mourn + 1 + DEATHCAM.back + 0.2], [(t) => (t > 1 ? null : enemy()), 2], [(t) => enemy({ x: t > 1 ? 200 : 0 }), 2]]) { const c = new DeathCam(); c.start(5); run(c, 5, enemy()); assert.ok(c.watching); const { v } = run(c, secs, foe); assert.equal(v, null); c.press(); assert.equal(c.on, false); }
  const c = new DeathCam(); c.start(5); run(c, 3, enemy({ gone: true })); assert.ok(!c.on, 'dead before it began: it never leaves'); c.start(0); assert.ok(!c.on, 'nobody did it');
});
test('never through a house: over it where that is possible, or a cut', () => {
  const box = (top) => (a, b) => { for (let i = 0; i <= 40; i++) { const k = i / 40, x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k, z = a.z + (b.z - a.z) * k; if (Math.abs(x) < 5 && z > 25 && z < 35 && y < top) return true; } return false; };
  for (const top of [6, 14]) { const c = new DeathCam(), wall = box(top); c.start(4); let was = own, flew = 0; for (let i = 0; i < 600; i++) { const v = c.update(1 / 60, own, enemy(), open, flat, wall); if (v) { assert.ok(!wall(was, v), `${top} m high, at ${v.z}`); was = v; flew += c.phase === 'fly'; } } assert.ok(flew > 40); assert.ok(!c.cut); }
  const c = new DeathCam(); c.start(4); let cuts = 0; for (let i = 0; i < 600; i++) { const v = c.update(1 / 60, own, enemy(), open, flat, box(1e9)); cuts += !!c.cut; c.cut = false; assert.notEqual(c.phase, 'fly'); if (v) assert.ok(v.z > 50); } assert.equal(cuts, 1); c.press(); assert.equal(c.update(1 / 60, own, enemy(), open, flat, box(1e9)), null, 'and back at once');
});
test('they get into a car, and out again: no jump', () => { const c = new DeathCam(); c.start(3); const at = (t) => enemy(t > 8 && t < 11 ? { car: { x: 1.2, y: 0, z: 60, yaw: Math.PI } } : {}), { far, turn } = run(c, 14, at); assert.ok(far < 1.7 && turn < 0.1, `${far} m, ${turn} rad`); });
test('in a car it stays behind the car; before a wall it comes closer; with less movement it goes straight there', () => {
  const c = new DeathCam(), foe = enemy({ car: { x: 0, y: 0, z: 60, yaw: 0 } }); c.start(2); let { v } = run(c, 10, foe); assert.ok(v.z < 53.5 && Math.abs(v.yaw) < 0.01 && v.y > 1.9); const w = new DeathCam(); w.start(2); ({ v } = run(w, 10, enemy(), { free: () => 1 })); assert.ok(Math.hypot(v.x, v.z - 60) < 1.1); const q = new DeathCam(); q.start(2, true); ({ v } = run(q, 1.2, enemy())); assert.equal(q.phase, 'stay'); assert.ok(v.z > 62);
});
