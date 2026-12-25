import { SAY } from '../shared/squad.js';
import { Talk } from '../public/js/controls.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankMap } from '../shared/terrain.js';
import { newSoldier, step, BTN, CMD } from '../shared/sim.js';
import { Controls, Orders, WheelSteps, HELP, SLOTS, helpFor, holding, onMac } from '../public/js/controls.js';
const map = blankMap(512), play = (o, s, n, held = {}) => { for (let t = 0; t < n; t++) { step(map, s, { seq: 0, yaw: 0, pitch: 0, ...o.input({ mx: 0, mz: 0, ...held }) }); o.sent(); } };
test('weapons: what was asked for last ends up in the hands, however fast the wheel turned', () => {
  const s = newSoldier(3), o = new Orders(s); o.reset(); play(o, s, 60); assert.equal(s.weapon, 1); assert.equal(o.want, null);
  o.turn(1); play(o, s, 3); o.turn(1); play(o, s, 20); assert.equal(holding(s), 5, 'past the launcher he has not'); play(o, s, 160); assert.equal(s.weapon, 5);
  o.last(); play(o, s, 160); assert.equal(s.weapon, 1); o.last(); play(o, s, 160); assert.equal(s.weapon, 5); o.turn(-1); o.turn(-1); o.turn(-1); play(o, s, 160); assert.equal(s.weapon, 5, 'round past the first');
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
  const s = newSoldier(), said = [], c = { orders: new Orders(s), still: false, on: (n) => said.push(n) }; Controls.prototype.do.call(c, 'order'); s.ride = 1; Controls.prototype.do.call(c, 'order'); assert.deepEqual(said, ['order', 'order']); assert.equal(c.orders.cmd, 0); assert.ok(helpFor('pad').some(([w, k]) => w.includes('squad') && k[0] === 'RB'));
});
test('Ctrl: crouched while it is held, standing when it is let go, and never lying', () => {
  const ctrl = { duck: true }, make = () => { const s = newSoldier(), o = new Orders(s); o.reset(); play(o, s, 60); return [s, o]; };
  { const [s, o] = make(); play(o, s, 200, ctrl); assert.ok(s.crouch && !s.prone, 'however long'); play(o, s, 60); assert.ok(!s.crouch); }
  { const [s, o] = make(); o.low(); play(o, s, 30); play(o, s, 60, ctrl); play(o, s, 60); assert.ok(s.crouch, 'C asked for it, so he stays down'); o.low(); play(o, s, 60); assert.ok(!s.crouch); }
  { const [s, o] = make(); play(o, s, 30, ctrl); o.low(); play(o, s, 30, ctrl); play(o, s, 60); assert.ok(s.crouch, 'C pressed while Ctrl is held counts too'); }
  { const [s, o] = make(); o.lie(); play(o, s, 200); assert.ok(s.prone); play(o, s, 200, ctrl); assert.ok(s.crouch && !s.prone, 'up to a crouch'); play(o, s, 60); assert.ok(!s.crouch, 'and up when let go'); }
  { const [s, o] = make(); o.lie(); play(o, s, 200); play(o, s, 5, ctrl); play(o, s, 200); assert.ok(!s.crouch && !s.prone, 'a tap while lying gets him all the way up'); }
  { const [s, o] = make(); play(o, s, 30, ctrl); o.lie(); play(o, s, 200, ctrl); assert.ok(s.prone, 'Z lies him down, Ctrl held or not'); play(o, s, 60); assert.ok(s.prone); }
  { const [s, o] = make(); play(o, s, 60, { mz: 1, sprint: true }); play(o, s, 90, { mz: 1, sprint: true, duck: true }); assert.ok(s.crouch && Math.hypot(s.vx, s.vz) < 1.2, 'Ctrl wins over sprinting'); play(o, s, 90, { mz: 1, sprint: true }); assert.ok(!s.crouch && Math.hypot(s.vx, s.vz) > 4, 'and he sprints on'); }
  { const [s, o] = make(); let top = 0; play(o, s, 60, ctrl); for (let i = 0; i < 90; i++) { play(o, s, 1, { jump: true, duck: i < 45 }); top = Math.max(top, s.y); } assert.ok(!s.crouch); assert.equal(top, 0, 'no jump, not even as Ctrl is let go'); play(o, s, 2); play(o, s, 12, { jump: true }); assert.ok(!s.grounded || s.y > 0 || s.act, 'the next press jumps'); }
  { const [s, o] = make(); s.ride = 1; assert.ok(!(o.input({ mx: 0, mz: 0, duck: true }).buttons & BTN.CROUCH), 'not in a car'); }
});
test('Ctrl let go under something low: he stands up once he is out', () => {
  const low = blankMap(512); low.meta.course = { x: 0, y: 0, z: 0 }; const s = Object.assign(newSoldier(), { x: 4.5, z: 14.54 }), o = new Orders(s), go = (n, held = {}) => { for (let t = 0; t < n; t++) { step(low, s, { seq: 0, yaw: 0, pitch: 0, ...o.input({ mx: 0, mz: 0, ...held }) }); o.sent(); } }; o.reset(); go(60, { duck: true }); assert.ok(s.crouch);
  go(60); assert.ok(s.crouch, 'under the bar at 1.35 m'); go(200, { mz: 1 }); assert.ok(!s.crouch && s.z > 15, `${s.z}`);
});
test('Ctrl reaches the soldier only where the page may have it, and is let go with the focus', () => {
  const held = (mac, locksKeys, keys) => { const s = newSoldier(), c = Object.assign(Object.create(Controls.prototype), { mac, locksKeys, still: false, orders: new Orders(s), talk: new Talk(), preferences: { kbm: {} }, wasHeld: {}, latches: {}, held: {}, keys: new Set(keys), pad: {}, finger: {}, touch: {}, gp: {}, mouse: {}, yaw: 0, pitch: 0 }); return [c, () => !!(c.tick().buttons & BTN.CROUCH)]; };
  assert.ok(held(true, false, ['ControlLeft'])[1]()); assert.ok(held(false, true, ['ControlRight'])[1]()); assert.ok(!held(false, false, ['ControlLeft'])[1]()); const [c, low] = held(true, false, ['ControlLeft']); assert.ok(low()); c.keys.clear(); assert.ok(!low(), 'as the page does when it loses the focus'); c.keys.add('ControlLeft'); assert.ok(low()); c.still = true; assert.ok(!low(), 'and with a menu up');
});
test('Ctrl is safe where it crouches, and the other keys go on while it is held', () => {
  const make = (mac, locksKeys) => { const did = [], c = Object.assign(Object.create(Controls.prototype), { enabled: true, mac, locksKeys, do: (...a) => did.push(a[0]) }); return [did, (code, ctrlKey, more) => { let stopped = false; c.keyDown({ code, ctrlKey, preventDefault: () => { stopped = true; }, ...more }); return stopped; }]; };
  for (const [mac, locks] of [[true, false], [false, true]]) { const [did, key] = make(mac, locks); key('ControlLeft', true); key('ControlLeft', true, { repeat: true }); assert.deepEqual(did, []); assert.ok(key('KeyR', true)); assert.deepEqual(did, ['cmd']); assert.ok(key('KeyW', true)); }
  const [did, key] = make(false, false); key('ControlLeft', true); assert.ok(!key('KeyR', true)); assert.deepEqual(did, [], 'a page that Ctrl+W could close'); key('KeyC', false); assert.deepEqual(did, ['crouch']);
  const says = (ctrl) => helpFor('kbm', 'xbox', ctrl).find((r) => r[0] === 'Crouch while held')?.[1]; assert.deepEqual([says(''), says('on'), says('full')], [undefined, ['Ctrl'], ['Ctrl, in full screen']]); assert.ok(onMac({ platform: 'MacIntel' })); assert.ok(!onMac({ platform: 'Win32' }));
});
test('a tap of the squad key is about a flag; held, turning picks the answer and letting go says it', () => {
  const t = new Talk(), hold = (n) => { for (let i = 0; i < n; i++) assert.equal(t.tick(true), null); }; assert.equal(t.tick(false), null); hold(5); assert.ok(!t.open); assert.equal(t.tick(false), SAY.POINT); assert.equal(t.tick(false), null);
  hold(20); assert.equal(t.pick, 0); assert.equal(t.tick(false), SAY.YES); hold(20); t.look(3); assert.equal(t.pick, 1); assert.equal(t.tick(false), SAY.NO); hold(20); t.look(3); t.look(-0.2); assert.equal(t.pick, 0, 'a little back is enough'); t.drop(); assert.equal(t.tick(false), null, 'a menu came up');
});

test('aim and sprint hold and toggle independently for a gamepad and a touch screen', () => {
  const make = (device, isTouch) => Object.assign(Object.create(Controls.prototype), {
    device, isTouch, orders: new Orders(newSoldier()), talk: new Talk(), keys: new Set(),
    pad: {}, finger: {}, touch: {}, gp: {}, mouse: {}, latches: {}, held: {}, wasHeld: {},
    preferences: { pad: { aim: true, sprint: false }, touch: { aim: false, sprint: true } },
  });
  const pad = make('pad', false);
  pad.tick();
  Object.assign(pad.pad, { aim: true, sprint: true });
  assert.equal(pad.tick().buttons & (BTN.AIM | BTN.SPRINT), BTN.AIM | BTN.SPRINT);
  Object.assign(pad.pad, { aim: false, sprint: false });
  assert.equal(pad.tick().buttons & (BTN.AIM | BTN.SPRINT), BTN.AIM);
  pad.pad.aim = true;
  assert.equal(pad.tick().buttons & BTN.AIM, 0);

  const mobile = make('kbm', true);
  mobile.tick();
  Object.assign(mobile.finger, { aim: true, sprint: true });
  assert.equal(mobile.tick().buttons & (BTN.AIM | BTN.SPRINT), BTN.AIM | BTN.SPRINT);
  Object.assign(mobile.finger, { aim: false, sprint: false });
  assert.equal(mobile.tick().buttons & (BTN.AIM | BTN.SPRINT), BTN.SPRINT);
  mobile.still = true;
  mobile.tick();
  mobile.still = false;
  assert.equal(mobile.tick().buttons & BTN.SPRINT, 0);
});
