import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankMap } from '../shared/terrain.js';
import { CLASSES } from '../shared/classes.js';
import { GUNS } from '../shared/weapons.js';
import { fly } from '../shared/bullets.js';
import { BTN, newSoldier } from '../shared/sim.js';
import { FREE, RETICLES, Sway, dropAt, marks, reticle, scopeOf, slowing } from '../public/js/scope.js';
import { Controls } from '../public/js/controls.js';

const R = Math.PI / 180, long = CLASSES[3].gun;
test('every class’s gun has a sight the game can show, and what has none is aimed as before', () => {
  for (const c of CLASSES) { const q = c.gun.scope; assert.ok(q.zoom.length && q.zoom.every((z) => z > 3 && z < FREE), c.name); assert.ok(q.lift > 0 && (q.through || q.dist > 1)); assert.ok(RETICLES[q.reticle], c.name); assert.ok(!/NaN|undefined/.test(reticle(q, c.gun, q.zoom[0]))); }
  assert.deepEqual(scopeOf({ weapon: 2, kit: 3 }).zoom, [46]); assert.equal(CLASSES.filter((c) => c.gun.scope.through).length, 1);
});
test('the closer, the slower the view turns: about as far over the screen at every zoom', () => {
  const over = (fov) => (1 - slowing(fov).mouse) / Math.tan(fov / 2 * R); assert.ok(Math.abs(over(40) - over(7.5)) < 1e-9); assert.ok(Math.abs(slowing(46).mouse - 0.45) < 0.01, 'and over the shoulder as it always was'); for (const f of [7.5, 15, 46]) for (const v of Object.values(slowing(f, 1.1))) assert.ok(v > 0 && v < 1);
});
test('the marks in the glass are where the bullet lands', () => {
  const m = blankMap(1024); for (let i = 0; i < m.h.length; i++) m.h[i] = -60;
  for (const [d, y] of marks(long, 7.5)) { const a = Math.atan(y * 0.88 / 50 * Math.tan(3.75 * R)), b = { x: 0, y: 0, z: -400, vx: 0, vy: Math.sin(a) * long.speed, vz: Math.cos(a) * long.speed, t: 0, gone: 0, gun: long.id }; while (b.z < -400 + d) fly(m, b, 1 / 60); assert.ok(Math.abs(b.y) < 0.12, `${d} m: ${b.y.toFixed(2)} m off`); }
  assert.ok(marks(long, 7.5).length >= 3); assert.ok(marks(long, 15).length < marks(long, 7.5).length, 'too close together to read at the wider zoom'); assert.ok(dropAt(GUNS[2], 80) > dropAt(long, 80));
});
test('it sways, less lying down and hardly with his breath held, which lasts so long; and leaves the view where it was', () => {
  const q = long.scope, wide = (o, secs = 6, w = new Sway()) => { let y = 0, most = 0; for (let i = 0; i < secs * 60; i++) { y += w.step(1 / 60, q, { on: true, ...o })[0]; if (i > 60) most = Math.max(most, Math.abs(y)); } return most; };
  assert.ok(wide({}) > 0.08 * R && wide({}) < q.sway * R); assert.ok(wide({ rest: 0.25 }) < wide({}) / 3); assert.ok(wide({ hold: true }, 3.5) < wide({}) / 4);
  const w = new Sway(); let left = 0; for (let i = 0; i < 600; i++) { w.step(1 / 60, q, { on: true, hold: true }); if (w.held) left++; else break; } assert.ok(Math.abs(left / 60 - q.breath) < 0.1); assert.ok(w.spent); w.step(1 / 60, q, { on: true, hold: true }); assert.ok(!w.held, 'he has to get it back first'); for (let i = 0; i < 180; i++) w.step(1 / 60, q, { on: true }); w.step(1 / 60, q, { on: true, hold: true }); assert.ok(w.held);
  const v = new Sway(); let y = 0, p = 0; for (let i = 0; i < 900; i++) { const [a, b] = v.step(1 / 60, q, { on: i < 300 }); y += a; p += b; } assert.ok(Math.abs(y) < 1e-6 && Math.abs(p) < 1e-6);
  assert.ok(wide({}, 6, { step: (dt, _, o) => new Sway().step(dt, CLASSES[0].gun.scope, o) }) === 0);
});
test('the wheel zooms only while he aims with the long rifle; otherwise it changes weapon', () => {
  const tried = (kit, set) => { const said = [], s = Object.assign(newSoldier(kit), { weapon: 1, aim: true, buttons: BTN.AIM }, set), turned = []; Controls.prototype.do.call({ still: false, device: 'kbm', on: (...a) => said.push(a), orders: { s, turn: (d) => turned.push(d) } }, 'turn', -1); return [said, turned]; };
  assert.deepEqual(tried(3), [[['zoom', -1]], []]); for (const q of [tried(0), tried(3, { aim: false }), tried(3, { buttons: 0 }), tried(3, { weapon: 2 })]) assert.deepEqual(q, [[], [-1]]);
});
