import { SAY } from '../shared/squad.js';
import { ACTIONS, Bindings, keyName, padName, padOf } from '../public/js/bindings.js';
import { Talk } from '../public/js/controls.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankMap } from '../shared/terrain.js';
import { newSoldier, step, BTN, CMD } from '../shared/sim.js';
import { reading } from '../public/js/height.js';
import { PODS } from '../shared/heli.js';
import { BREACH, carried } from '../shared/charges.js';
import { Controls, Orders, WheelSteps, SLOTS, helpFor, holding, onMac } from '../public/js/controls.js';
const map = blankMap(512), play = (o, s, n, held = {}) => { for (let t = 0; t < n; t++) { step(map, s, { seq: 0, yaw: 0, pitch: 0, ...o.input({ mx: 0, mz: 0, ...held }) }); o.sent(); } };
test('weapons: what was asked for last ends up in the hands, however fast the wheel turned', () => {
  const s = newSoldier(3), o = new Orders(s); o.reset(); play(o, s, 60); assert.equal(s.weapon, 1); assert.equal(o.want, null);
  o.turn(1); play(o, s, 3); o.turn(1); play(o, s, 20); assert.equal(holding(s), 5, 'past the launcher he has not'); play(o, s, 160); assert.equal(s.weapon, 5);
  o.last(); play(o, s, 160); assert.equal(s.weapon, 1); o.last(); play(o, s, 160); assert.equal(s.weapon, 5); o.turn(-1); o.turn(-1); o.turn(-1); o.turn(-1); play(o, s, 160); assert.equal(s.weapon, 5, 'round past the first');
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
  assert.ok(helpFor('pad', 'ps').some(([w, k]) => w === 'Reload' && k[0] === '\u25a1')); assert.ok(helpFor('kbm').some(([w, k]) => w.startsWith('Use') && k[0] === 'E')); const map = new Bindings(), pads = helpFor('pad').flatMap((r) => r[1]); for (const q of SLOTS) assert.ok(pads.includes(padName(padOf(map, q.act))), q.name);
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
  { const [s, o] = make(); play(o, s, 60, { mz: 1, sprint: true }); play(o, s, 90, { mz: 1, sprint: true, duck: true }); assert.ok(s.crouch && Math.hypot(s.vx, s.vz) < 1.4, 'Ctrl wins over sprinting'); play(o, s, 90, { mz: 1, sprint: true }); assert.ok(!s.crouch && Math.hypot(s.vx, s.vz) > 4, 'and he sprints on'); }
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

// ---- the player's own keys (bindings.js) ----
test('every action has a key of its own and every gamepad button one action, and what is kept comes back the same', () => {
  const b = new Bindings(), all = ACTIONS.flatMap((a) => b.keys[a.id].filter(Boolean)), pads = Object.values(b.pad); assert.equal(new Set(all).size, all.length); assert.equal(new Set(pads).size, pads.length); assert.equal(b.text(), null); assert.ok(ACTIONS.every((a) => b.keys[a.id][0]), 'none without a key');
  b.setKey('reload', 0, 'KeyT'); b.setPad('jump', 1); const c = new Bindings(b.text()); assert.deepEqual([c.keys, c.pad], [b.keys, b.pad]); assert.equal(c.of('KeyT'), 'reload'); c.reset('keys'); assert.equal(c.of('KeyT'), 'weather'); assert.equal(c.pad.jump, 1, 'the gamepad is left alone'); c.reset('pad'); assert.ok(!c.changed);
});
test('a key that is taken changes places with the one it replaces, and nothing is on two', () => {
  const b = new Bindings(); assert.deepEqual(b.setKey('reload', 0, 'KeyT'), { ok: true, from: 'weather', got: 'KeyR' }); assert.equal(b.of('KeyR'), 'weather'); assert.deepEqual(b.setKey('jump', 1, 'KeyG'), { ok: true, from: 'grenade', got: null }); assert.deepEqual(b.keys.grenade, [null, null]); assert.equal(b.of('KeyG'), 'jump');
  assert.deepEqual(b.setKey('forward', 1, 'KeyW'), { ok: true }); assert.deepEqual(b.keys.forward, ['ArrowUp', 'KeyW']); assert.deepEqual(b.setPad('fire', 0), { ok: true, from: 'jump', got: 7 }); assert.equal(b.pad.jump, 7); b.clear('binoculars', 0); assert.deepEqual(b.keys.binoculars, ['KeyB', null]);
  let n = 1; const r = () => (n = (n * 16807) % 2147483647) / 2147483647, codes = [...'ABCDEFGH'].map((c) => `Key${c}`).concat('Mouse0', 'Mouse2', 'WheelUp', 'ControlLeft', 'Space'); for (let i = 0; i < 2000; i++) { b.setKey(ACTIONS[Math.floor(r() * ACTIONS.length)].id, r() < 0.5 ? 0 : 1, codes[Math.floor(r() * codes.length)]); b.setPad(['jump', 'fire', 'use', 'map'][Math.floor(r() * 4)], Math.floor(r() * 16)); const l = ACTIONS.flatMap((a) => b.keys[a.id].filter(Boolean)), p = Object.values(b.pad); assert.equal(new Set(l).size, l.length); assert.equal(new Set(p).size, 15); assert.ok(!['ControlLeft'].some((k) => b.of(k) && b.of(k) !== 'duck')); }
});
test('keys the browser needs are refused, and what is kept but makes no sense is left out', () => {
  const b = new Bindings(); for (const k of ['Escape', 'F5', 'MetaLeft', 'ControlLeft']) assert.ok(!b.setKey('reload', 0, k).ok, k); assert.ok(b.setKey('duck', 0, 'KeyV').ok); assert.ok(!b.setPad('jump', 9).ok, 'Menu stays the menu');
  for (const bad of ['', 'x', 'null', '[]', '{"keys":5,"pad":{"jump":9}}', '{"keys":{"reload":["Escape",7],"jump":["KeyW","KeyW"],"nothing":["KeyA"]},"pad":{"fire":0,"aim":0,"jump":"a"}}']) { const c = new Bindings(bad), p = Object.values(c.pad), l = ACTIONS.flatMap((a) => c.keys[a.id].filter(Boolean)); assert.equal(new Set(p).size, 15, bad); assert.equal(new Set(l).size, l.length, bad); }
});
test('the soldier, the help and the hints follow the player\u2019s own keys', () => {
  const map = new Bindings(), did = [], s = newSoldier(), c = Object.assign(Object.create(Controls.prototype), { map, enabled: true, mac: true, locked: true, device: 'kbm', orders: new Orders(s), talk: new Talk(), wheelSteps: new WheelSteps(), pulse: 0, preferences: { kbm: {}, pad: {} }, wasHeld: {}, latches: {}, held: {}, keys: new Set(), pad: {}, finger: {}, touch: {}, gp: {}, mouse: {}, do: (...a) => did.push(a.join(' ')) }), hold = (k) => { c.keys = new Set([k]); return c.tick(); };
  map.setKey('forward', 0, 'KeyI'); map.setKey('fire', 0, 'KeyU'); map.setKey('grenade', 0, 'Mouse3'); map.setKey('jump', 0, 'WheelUp'); c.tick(); assert.equal(hold('KeyI').mz, 1); assert.equal(hold('KeyW').mz, 0); assert.ok(hold('KeyU').buttons & BTN.FIRE); c.keys.clear(); c.mouse.l = true; assert.ok(!(c.tick().buttons & BTN.FIRE)); c.mouse.l = false;
  c.buttonDown({ button: 3 }); assert.deepEqual(did, [`cmd ${CMD.GRENADE}`]); assert.ok(c.keys.has('Mouse3')); c.unlocked(); assert.ok(!c.keys.has('Mouse3')); c.wheel(-100); assert.ok(c.tick().buttons & BTN.JUMP, 'a turn of the wheel jumps once'); for (let i = 0; i < 5; i++) c.tick(); assert.ok(!(c.tick().buttons & BTN.JUMP));
  assert.equal(c.cap('forward'), 'I'); assert.deepEqual(helpFor('kbm', 'xbox', '', map).find((r) => r[0] === 'Move')[1], ['I', 'A', 'S', 'D']); map.clear('reload', 0); assert.equal(c.cap('reload'), 'no key'); assert.equal(keyName('Semicolon'), ';');
  did.length = 0; map.setPad('grenade', 0); let now = [], old = []; const pad = (...on) => { old = now; now = on; c.padGame({}, (i) => now.includes(i), (i) => now.includes(i) && !old.includes(i)); }; pad(); did.length = 0; pad(0); pad(0, map.pad.tool); pad(0); pad(); assert.deepEqual(did, ['take 0'], 'held with another button it is no grenade'); pad(0); pad(); assert.deepEqual(did, ['take 0', `cmd ${CMD.GRENADE}`]);
});
test('on a gamepad one button goes between the two weapons used last, one takes the tool or the binoculars out and away or throws a pack, and the cross down puts the sentry gun down', () => {
  const make = (kit) => { const map = new Bindings(), s = newSoldier(kit), o = new Orders(s), zooms = [], c = Object.assign(Object.create(Controls.prototype), { map, enabled: true, still: false, device: 'pad', orders: o, on: (n) => zooms.push(n), latches: {}, pad: {}, talk: new Talk(), preferences: { pad: {} } }); let old = [];
    const poll = (...on) => { c.padGame({}, (i) => on.includes(i), (i) => on.includes(i) && !old.includes(i)); old = on; }; poll(); o.reset(); play(o, s, 150); return { s, o, c, map, zooms, press: (b, n = 150) => { poll(b); poll(); play(o, s, n); return s.weapon; } }; };
  const Y = 3, RS = 11, DOWN = 13, LEFT = 14, UP = 12, RIGHT = 15;
  for (const [kit, gear] of [[0, 4], [1, 4], [2, 4], [3, 5], [4, 4]]) {
    const p = make(kit); assert.equal(p.s.weapon, 1); assert.equal(p.press(Y), 2, 'the pistol at first'); assert.equal(p.press(Y), 1); if (kit === 0) assert.deepEqual([p.press(DOWN), p.press(DOWN), p.press(DOWN), p.press(Y)], [10, 1, 10, 1], 'the pack, away, the pack; and Y to the gun'); else if (kit === 3) assert.deepEqual([p.press(DOWN), p.press(DOWN)], [10, 1], 'the bomb, and away'); else assert.equal(p.press(DOWN, 1), 1, 'nothing changes hands'); assert.equal(p.s.wait > 0, kit === 4, 'the sentry gun, for the Engineer alone');
    if (kit === 1 || kit === 2) { p.press(RS); assert.equal(p.s.packs, 1, 'a pack is thrown'); assert.equal(p.s.weapon, 1, 'and the gun stays in his hand'); } else { assert.equal(p.press(RS), gear); assert.equal(p.press(RS), 1, 'and away again'); } if (kit !== 3) { assert.equal(p.press(RIGHT), 3); assert.equal(p.press(Y), 1); assert.equal(p.press(Y), 3, 'the launcher was used last, not the pistol'); }
    else { p.press(UP); p.press(LEFT); } const [a, b] = p.o.arms; p.press(RS); const swaps = kit === 1 || kit === 2; assert.equal(p.press(Y), !swaps ? a : b, 'from the pack to the weapon before it'); assert.equal(p.press(Y), !swaps ? b : a, 'a pack is no weapon');
    p.press(LEFT); p.press(Y, 1); p.press(Y); assert.equal(p.s.weapon, 1, 'pressed twice at once'); p.s.ride = 1; p.c.padGame({}, () => false, () => false); p.c.do('swap'); assert.equal(p.o.cmd, CMD.NEXT_SEAT); p.o.cmd = 0; p.c.do('gear'); assert.equal(p.o.cmd, 0);
  }
  for (const aim of [false, true]) { const q = make(3); q.press(RS); assert.equal(q.s.call, 1); const push = (b) => { q.s.aim = aim; q.press(b, 2); assert.equal(q.o.want ?? q.s.weapon, 5, 'no weapon taken'); return q.s.call; };
    assert.deepEqual([DOWN, DOWN, DOWN, DOWN, UP, LEFT, RIGHT].map(push), [2, 3, 4, 1, 4, 3, 4], `the cross chooses what to call in, aiming: ${aim}`); assert.equal(push(2), 4, 'X does not'); q.s.aim = false; assert.equal(q.press(Y), 1); assert.equal(q.press(UP), 2, 'and weapons again'); }
  { const q = make(3); q.press(RS, 3); q.press(DOWN, 200); assert.equal(q.s.weapon, 5, 'pressed while they come up'); assert.equal(q.s.call, 2); }
  const p = make(3); p.s.aim = true; p.s.buttons = BTN.AIM; p.c.do('swap'); assert.deepEqual(p.zooms, ['zoom']); assert.equal(p.o.want, null); assert.equal(padOf(p.map, 'binoculars'), RS); p.map.setPad('tool', DOWN); assert.equal(padOf(p.map, 'binoculars'), DOWN); assert.equal(p.map.pad.gadget, RS, 'they change places');
});

test('with a breach pack in hand the aim button changes to the detonator and back, once a press, and never aims', () => {
  for (const device of ['kbm', 'pad', 'touch']) for (const toggles of [false, true]) {
    const s = newSoldier(0), o = new Orders(s), c = Object.assign(Object.create(Controls.prototype), { device, isTouch: device === 'touch', enabled: true, locked: true, still: false, orders: o, talk: new Talk(), keys: new Set(), pad: {}, finger: {}, touch: {}, gp: {}, mouse: {}, latches: {}, held: {}, wasHeld: {}, preferences: { kbm: { aim: toggles }, pad: { aim: toggles }, touch: { aim: toggles } }, yaw: 0, pitch: 0 });
    const aim = (on) => { c.mouse.r = on && device === 'kbm'; c.pad.aim = on && device === 'pad'; c.finger.aim = on && device === 'touch'; const b = c.tick().buttons & BTN.AIM; play(o, s, 100); return b; }, press = () => { assert.equal(aim(true), 0, 'he does not aim'); assert.equal(aim(true), 0); aim(false); return s.weapon; };
    o.reset(); play(o, s, 150); aim(false); o.gadget(); play(o, s, 150); assert.equal(s.weapon, 10); assert.deepEqual([press(), press(), press()], [4, 10, 4], device);
    s.laid = 3; assert.equal(carried(s, BREACH), 0); assert.equal(press(), 4, 'no pack left: the detonator stays'); s.laid = 0; o.gadget(); play(o, s, 150); assert.equal(s.weapon, 1, 'and away'); assert.ok(aim(true), 'the rifle aims as ever'); assert.equal(s.weapon, 1);
  }
});
test('after the last breach pack his hands stay empty until he takes the detonator, and with nothing left out there his last weapon comes back; after the last bomb at once', () => {
  const go = (kit, first) => { const s = newSoldier(kit), o = new Orders(s); let lying = 0; const run = (n) => { for (let i = 0; i < n; i++) { const q = o.input({ mx: 0, mz: 0, lying }); step(map, s, { seq: 0, yaw: 0, pitch: 0, ...q }); o.sent(); } }; o.reset(); run(150); if (first !== 1) { o.take(first); run(200); } o.gadget(); run(150); assert.equal(s.weapon, 10); return { s, o, run, out: (n) => { lying = n; } }; };
  for (const first of [1, 2]) {
    const a = go(0, first); a.s.laid = 2; a.out(2); a.run(60); assert.equal(a.s.weapon, 10, 'one left'); a.s.laid = 3; a.s.cool = 18; a.out(3); a.run(200); assert.equal(a.s.weapon, 10, 'not by itself'); a.o.flip(); a.run(5); assert.equal(a.s.weapon, 4); a.run(200); assert.equal(a.s.weapon, 4, 'as long as they lie there'); a.out(0); a.run(20); assert.equal(a.s.weapon, 4); a.run(200); assert.equal(a.s.weapon, first);
    a.o.gadget(); a.run(100); assert.equal(a.s.weapon, first, 'nothing to take out'); a.out(1); a.run(1); a.o.gadget(); a.run(100); assert.equal(a.s.weapon, 4); a.s.laid = 2; a.out(0); a.run(200); assert.equal(a.s.weapon, 4, 'one carried: it stays');
    const b = go(3, first); b.s.laid = 2; b.s.cool = 18; b.run(200); assert.equal(b.s.weapon, first); b.o.gadget(); b.run(100); assert.equal(b.s.weapon, first);
  }
});
test('both helicopters answer to the same keys, triggers and sticks, with rockets or without', () => {
  const pilot = (device, weapon, more) => { const s = newSoldier(); Object.assign(s, { ride: 1, seat: 0, weapon }); return Object.assign(Object.create(Controls.prototype), { device, isTouch: false, orders: new Orders(s), talk: new Talk(), keys: new Set(), pad: {}, finger: {}, touch: {}, gp: {}, mouse: {}, latches: {}, held: {}, wasHeld: {}, preferences: { pad: {}, touch: {} }, pilots: true, yaw: 0, pitch: 0, ...more }).tick(); };
  const UD = BTN.JUMP | BTN.CROUCH; for (const weapon of [PODS, 0]) {
    assert.equal(pilot('kbm', weapon, { keys: new Set(['KeyC']) }).buttons & UD, BTN.CROUCH, 'C: down'); assert.equal(pilot('kbm', weapon, { keys: new Set(['Space']) }).buttons & UD, BTN.JUMP, 'space: up');
    const a = pilot('pad', weapon, { pad: { fire: true }, gp: { mx: 0.5, mz: 0.8 } }); assert.equal(a.buttons & UD, BTN.JUMP); assert.equal(a.mx, 0.5); assert.equal(a.mz, 0.8, 'the triggers are up and down, not the gas'); assert.equal(pilot('pad', weapon, { pad: { aim: true } }).buttons & UD, BTN.CROUCH);
  }
});
test('the height meter: whole metres, level when nearly still, and red when it comes down too hard', () => {
  assert.deepEqual(reading(41.6, 0.2), { metres: 42, climb: 0, danger: false }); assert.equal(reading(-0.1, 0).metres, 0); assert.equal(reading(100, -8).danger, false); assert.equal(reading(12, -8).danger, true); assert.equal(reading(3, -2).danger, false); assert.equal(reading(50, 0.45).climb, 1);
});

test('lying down, a pack and a grenade are thrown as he lies; with the rocket launcher in his hands he gets up first', () => {
  const s = { ...newSoldier(1), kit: 1, weapon: 1, packs: 2, prone: true, crouch: true }, o = new Orders(s); o.prone = o.crouch = true; o.held = 1; o.want = null;
  o.cmd = CMD.DROP_PACK; const i = o.input({ mx: 0, mz: 0 }); assert.equal(i.cmd, CMD.DROP_PACK); assert.ok(i.buttons & BTN.PRONE);
  for (const cmd of [CMD.GRENADE, CMD.SMOKE]) { o.cmd = cmd; const j = o.input({ mx: 0, mz: 0 }); assert.equal(j.cmd, cmd); assert.ok(j.buttons & BTN.PRONE); }
  s.kit = 2; s.weapon = 3; for (const cmd of [CMD.DROP_PACK, CMD.GRENADE]) { o.prone = true; o.cmd = cmd; const j = o.input({ mx: 0, mz: 0 }); assert.equal(j.cmd, 0); assert.ok(!(j.buttons & BTN.PRONE)); }
});
