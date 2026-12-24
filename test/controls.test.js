import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankMap } from '../shared/terrain.js';
import { newSoldier, step, BTN, CMD } from '../shared/sim.js';
import { Controls, Orders, WheelSteps, HELP, SLOTS, helpFor, holding } from '../public/js/controls.js';
const map = blankMap(512), play = (o, s, n, held = {}) => { for (let t = 0; t < n; t++) { step(map, s, { seq: 0, yaw: 0, pitch: 0, ...o.input({ mx: 0, mz: 0, ...held }) }); o.sent(); } };
test('weapons: what was asked for last ends up in the hands, however fast the wheel turned', () => {
  const s = newSoldier(3), o = new Orders(s); o.reset(); play(o, s, 60); assert.equal(s.weapon, 1); assert.equal(o.want, null);
  o.turn(1); play(o, s, 3); o.turn(1); play(o, s, 20); assert.equal(holding(s), 3); play(o, s, 160); assert.equal(s.weapon, 3);
  o.last(); play(o, s, 160); assert.equal(s.weapon, 1); o.last(); play(o, s, 160); assert.equal(s.weapon, 3); o.turn(-1); o.turn(-1); o.turn(-1); play(o, s, 160); assert.equal(s.weapon, 5, 'round past the first');
  o.take(1); play(o, s, 60); o.cmd = CMD.GRENADE; play(o, s, 30); o.take(2); play(o, s, 260); assert.equal(s.weapon, 2, 'chosen during a throw'); o.take(0); play(o, s, 60); assert.equal(s.weapon, 0);
});
test('a choice made in the air waits for the ground', () => { const s = newSoldier(), o = new Orders(s); play(o, s, 1, { jump: true }); play(o, s, 15); assert.ok(!s.grounded); o.take(2); play(o, s, 200); assert.equal(s.weapon, 2); });
test('jump stands a crouching soldier up without jumping; sprinting forward stands up too', () => {
  const s = newSoldier(), o = new Orders(s); o.crouch = true; play(o, s, 60); assert.ok(s.crouch); let top = 0; for (let i = 0; i < 40; i++) { play(o, s, 1, { jump: true }); top = Math.max(top, s.y); } assert.ok(!s.crouch); assert.equal(top, 0);
  play(o, s, 1); assert.ok(o.input({ mx: 0, mz: 0, jump: true }).buttons & BTN.JUMP); o.crouch = true; o.input({ mx: 0, mz: -1, sprint: true }); assert.ok(o.crouch); o.input({ mx: 0, mz: 1, sprint: true }); assert.ok(!o.crouch);
});
test('the wheel: a notch is a step at once, a trackpad glide only a few', () => {
  for (const notch of [4, 100, -120]) { const w = new WheelSteps(); let n = 0; for (let t = 0; t < 5; t++) n += w.turn(notch, t * 300); assert.equal(n, 5 * Math.sign(notch)); }
  const w = new WheelSteps(); let n = 0; for (let t = 0; t < 60; t++) n += w.turn(12 * (1 - t / 60), t * 16); assert.ok(n >= 2 && n <= 5, `${n} steps`);
});
test('the help names a button for every slot, in the words of the pad in use', () => {
  assert.ok(helpFor('pad', 'ps').some(([w, k]) => w === 'Reload' && k[0] === '\u25a1')); assert.ok(helpFor('kbm').some(([w, k]) => w.startsWith('Use') && k[0] === 'E')); const pads = HELP.flatMap((r) => r[2] || []); for (const q of SLOTS) assert.ok(pads.includes(q.pad), q.name);
});
test('with the binoculars in hand, reload and the wheel choose what a flare calls in', () => {
  const s = newSoldier(3), o = new Orders(s), c = { orders: o, still: false, on() {} }, ask = (...a) => { Controls.prototype.do.apply(c, a); play(o, s, 2); }; o.take(5); play(o, s, 60); assert.equal(s.weapon, 5); assert.equal(s.call, 1);
  ask('cmd', CMD.RELOAD); assert.equal(s.call, 2); s.aim = true; ask('turn', -1); s.aim = true; ask('turn', -1); assert.equal(s.call, 4, 'round past the first'); s.aim = true; ask('take', 3); assert.equal(s.call, 3); assert.equal(s.weapon, 5);
  s.aim = false; Controls.prototype.do.call(c, 'take', 1); play(o, s, 120); assert.equal(s.weapon, 1, 'not looking through: the numbers are weapons again');
});
test('sending the squad is asked of the page, on foot as in a car', () => {
  const s = newSoldier(), said = [], c = { orders: new Orders(s), still: false, on: (n) => said.push(n) }; Controls.prototype.do.call(c, 'order'); s.ride = 1; Controls.prototype.do.call(c, 'order'); assert.deepEqual(said, ['order', 'order']); assert.equal(c.orders.cmd, 0); assert.ok(helpFor('pad').some(([w, k]) => w.includes('squad') && k[0] === 'RS'));
});
