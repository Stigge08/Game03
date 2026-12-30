import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankMap, heightAt } from '../shared/terrain.js';
import { ID } from '../shared/clips.js';
import { BTN, CMD, knock, newSoldier, person, spawnSoldier, step } from '../shared/sim.js';
import { PRONE, eyeOf, fits, inGrass, roomToLie } from '../shared/prone.js';
import { shoulder, strike } from '../shared/bullets.js';
import { newCar } from '../shared/car.js';
import { readSelf, writeSelf } from '../shared/protocol.js';
import { Reader, Writer } from '../fieldkit/wire/codec.js';
import { Orders } from '../public/js/controls.js';

const LIE = BTN.CROUCH | BTN.PRONE, idle = { seq: 0, mx: 0, mz: 0, yaw: 0, pitch: 0, buttons: 0, cmd: 0, at: 0 };
const flat = (rise = 0) => { const m = blankMap(512), n = m.n; m.meta.course = null; m.meta.spawn = { x: 0, z: 0 }; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) m.h[j * n + i] = 60 + (j - (n >> 1)) * 2 * rise; return m; };
const man = (m, x = 0, z = 0) => { const s = newSoldier(); s.id = 1; spawnSoldier(s, m, [0, 0], { x, z }); s.weapon = 1; return s; }, run = (m, s, n, i = {}, shot) => { for (let t = 0; t < n; t++) step(m, s, { ...idle, ...i }, shot); return s; };
test('down by way of the crouch in under two seconds, and up again to it; with the pistol too', () => {
  const m = flat(), s = man(m); let n = 0; while (!(s.prone && !s.act) && n++ < 200) run(m, s, 1, { buttons: LIE }); assert.ok(n > 60 && n < 115, `${n} ticks down`); assert.ok(s.eye > 0.4); run(m, s, 60, { buttons: LIE }); assert.ok(Math.abs(s.eye - PRONE.eye) < 0.02);
  n = 0; while (s.prone && n++ < 200) run(m, s, 1, { buttons: BTN.CROUCH }); assert.ok(n > 60 && n < 95, `${n} ticks up`); assert.ok(s.crouch); run(m, s, 60, {}); assert.ok(!s.crouch); s.weapon = 2; run(m, s, 200, { buttons: LIE }); assert.ok(s.prone && s.weapon === 2);
  s.mag2 = 3; run(m, s, 5, { buttons: LIE, cmd: CMD.RELOAD }); assert.equal(s.act, ID.reload_prone_light); run(m, s, 200, { buttons: LIE }); assert.ok(s.mag2 > 3 && s.prone && !s.act); let n2 = 0; run(m, s, 60, { buttons: LIE | BTN.AIM }); run(m, s, 2, { buttons: LIE | BTN.AIM | BTN.FIRE }, () => n2++); assert.equal(n2, 1);
});
test('he crawls ahead, back and round to the side, and stops to shoot; every bullet begins on the line of the crosshair, above ground', () => {
  const m = flat(), s = run(m, man(m), 130, { buttons: LIE }), z = s.z; run(m, s, 120, { buttons: LIE, mz: 1 }); assert.ok(s.z - z > 1.2 && s.z - z < 1.7, `${s.z - z} m in 2 s`); run(m, s, 120, { buttons: LIE, mz: -1 }); assert.ok(Math.abs(s.z - z) < 0.3); assert.ok(Math.abs(s.yaw) < 0.05, 'feet first');
  run(m, s, 150, { buttons: LIE, mx: 1 }); assert.ok(s.x < -0.6, 'to the right'); const x = s.x, shots = []; run(m, s, 90, { buttons: LIE | BTN.FIRE | BTN.AIM, mz: 1 }, (b) => { const [a, , c] = shoulder(s), t = 5; shots.push(b); assert.ok(b.y > heightAt(m, b.x, b.z) + 0.2); assert.ok(Math.hypot(b.x - a, b.z - c) < 0.02); }); assert.ok(shots.length > 5, `${shots.length} shots`); assert.ok(Math.abs(s.x - x) < 0.2, 'crawled while shooting'); assert.ok(shots.every((b) => Math.abs(b.vx / b.vz) < 0.02), 'flies where he looks');
  s.mag = 0; run(m, s, 5, { buttons: LIE, cmd: CMD.RELOAD }); assert.equal(s.act, ID.reload_prone_medium); run(m, s, 165, { buttons: LIE }); assert.ok(s.mag > 0 && s.prone && !s.act);
});
test('there is no room to lie through a car, in a wall of rock, over an edge or on someone; the slope counts', () => {
  const m = flat(), s = man(m); assert.ok(roomToLie(m, s)); m.cars = [newCar(m, 0, 3.4, 0)]; assert.ok(!fits(m, s, 0, 0, 0)); const at = roomToLie(m, s); assert.ok(at && at.z < -0.2, 'draws back from it'); m.cars = [];
  m.people = () => [person(2, 1, { x: 0, y: 60, z: 0.7, yaw: 0, act: 0 }, false)]; assert.ok(!fits(m, s, 0, 0, 0)); m.people = () => [person(2, 1, { x: 1.2, y: 60, z: 0.7, yaw: 0, act: 0 }, false)]; assert.ok(fits(m, s, 0, 0, 0)); m.people = undefined;
  assert.ok(roomToLie(flat(0.5), man(flat(0.5)))); assert.equal(roomToLie(flat(0.7), man(flat(0.7))), null); const e = flat(), k = e.n >> 1; for (let i = 0; i < e.n; i++) for (let j = 0; j <= k; j++) e.h[j * e.n + i] = 57; const q = man(e, 0, 2.4); assert.ok(!fits(e, q, 0, 1.6, 0), 'over the edge');
  const c = flat(), a = run(c, man(c, 0, 0), 130, { buttons: LIE }); c.cars = [newCar(c, 0, 6, 0)]; run(c, a, 400, { buttons: LIE, mz: 1 }); assert.ok(a.z > 0.8 && a.z < 6 - 2.75 - 0.95, `crawled into the car: ${a.z}`);
});
test('uphill his eyes and his bullets keep clear of the ground; bullets meet him where he lies, along the slope', () => {
  for (const r of [-0.45, 0.45]) { const m = flat(r), s = run(m, man(m), 160, { buttons: LIE, pitch: Math.atan(r) }); assert.ok(s.prone); let n = 0; run(m, s, 60, { buttons: LIE | BTN.FIRE | BTN.AIM, pitch: Math.atan(r) }, (b) => { n++; for (let t = 0.2; t < 3; t += 0.2) assert.ok(b.y + b.vy / 700 * t > heightAt(m, b.x + b.vx / 700 * t, b.z + b.vz / 700 * t) + 0.1, 'into the ground'); }); assert.ok(n > 2, `${r}: ${n} shots`); }
  const m = flat(0.4), s = run(m, man(m), 160, { buttons: LIE }), hit = (d, up) => strike(s, -9, s.y + 0.4 * d + up, s.z + d, 9, s.y + 0.4 * d + up, s.z + d, m)?.part; assert.equal(hit(0.68, 0.5), 'head'); assert.equal(hit(0.2, 0.2), 'body'); assert.equal(hit(-0.7, 0.1), 'legs'); for (const d of [-0.6, 0, 0.7]) assert.equal(hit(d, 0.75), undefined);
  assert.ok(inGrass(flat(), 0, 0) && !inGrass(flat(0.7), 0, 0)); assert.ok(eyeOf(flat(0.5), Object.assign(man(flat(0.5)), { aimPitch: 0 })) > 0.6);
});
test('shot down he stays where he lay; both ends count alike', () => {
  const m = flat(), s = run(m, man(m), 160, { buttons: LIE }); const p = { lastSeq: 0, id: 1, alive: true, s, told: null }, w = new Writer(600); writeSelf(w, p); const t = Object.assign(newSoldier(), readSelf(new Reader(w.bytes())).s, { id: 1 }); assert.ok(t.prone);
  for (let i = 0; i < 90; i++) { const q = { buttons: LIE | (i > 60 ? BTN.FIRE : 0), mz: 1, yaw: i / 90 }; run(m, s, 1, q); run(m, t, 1, q); assert.ok(Math.abs(s.x - t.x) + Math.abs(s.z - t.z) + Math.abs(s.yaw - t.yaw) < 1e-4, `at ${i}`); }
  const h = { x: s.x, z: s.z }; knock(m, s, 2); assert.ok(!s.prone && Math.hypot(s.x + Math.sin(s.yaw) - h.x, s.z + Math.cos(s.yaw) - h.z) < 0.01, 'his hips stay');
});
test('the keys: C crouches at once, held it lies him down; Z; a grenade is thrown as he lies; using something gets him up first', () => {
  const m = flat(), s = man(m), o = new Orders(s), play = (n, h = {}) => { for (let i = 0; i < n; i++) { const q = o.input({ mx: 0, mz: 0, ...h }); o.sent(); step(m, s, { ...idle, ...q }); } };
  o.low(); play(1, { low: true }); assert.ok(s.crouch, 'at once'); play(5); assert.ok(o.crouch && !o.prone); o.low(); play(3, { low: true }); play(2); assert.ok(!o.crouch, 'stands up'); play(30); o.low(); play(40, { low: true }); assert.ok(o.prone); play(120); assert.ok(s.prone && !s.act);
  o.low(); play(2, { low: true }); assert.ok(!o.prone && o.crouch); play(100, { low: true }); assert.ok(s.crouch && !s.prone, 'one step at a time'); o.lie(); play(130); assert.ok(s.prone); o.take(2); play(60); assert.ok(s.prone && s.weapon === 2, `holds ${s.weapon}`); o.take(1); play(60); assert.ok(s.prone && s.weapon === 1); o.take(2); play(10); o.rise(); play(120); assert.ok(!s.prone && s.weapon === 2, 'up in the middle of it: it is in his hand'); o.take(1); play(120); o.lie(); play(200); assert.ok(s.prone && s.weapon === 1);
  const n = s.nades; o.cmd = CMD.GRENADE; play(120); assert.equal(s.nades, n - 1); assert.ok(s.prone && !s.act && s.weapon === 1); o.cmd = CMD.USE; play(120); assert.ok(!s.prone);
});

test('from prone, he changes to the pistol as he lies, and other slots wait for the crouch', () => {
  const m = flat();
  for (const slot of [1, 2, 3, 4, 5]) {
    const s = man(m), o = new Orders(s);
    s.kit = slot === 5 ? 3 : 4;   // (only Recon has the binoculars, and it has no launcher and no tool)
    const tick = () => {
      const input = o.input({ mx: 0, mz: 0 });
      o.sent();
      step(m, s, { ...idle, ...input });
    };
    o.lie();
    for (let i = 0; i < 160; i++) tick();
    assert.ok(s.prone && !s.act);
    o.take(slot);
    tick();
    if (slot === 1) { assert.ok(s.prone && !s.act && s.weapon === 1); continue; }
    if (slot === 2) { assert.equal(s.act, ID.draw_prone_light); for (let i = 0; i < 40; i++) tick(); assert.ok(s.prone && !s.act && s.weapon === 2); continue; }
    assert.equal(s.act, ID.prone_to_crouch);
    for (let i = 0; s.prone && i < 100; i++) {
      assert.equal(s.weapon, 1);
      assert.equal(s.next, 0);
      tick();
    }
    assert.ok(!s.prone && s.crouch);
    let ticks = 0;
    while (s.weapon !== slot && ticks < 120) { tick(); ticks++; }
    assert.equal(s.weapon, slot);
    assert.ok(s.crouch && !s.prone);
    if (slot === 3) assert.equal(ticks, 71);
  }
});
