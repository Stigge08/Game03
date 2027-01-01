// The transport helicopter: flying it, its places, the hold one walks about in, the ramp, the guns at the doors and jumping.
import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { BTN, CMD, newSoldier, step } from '../shared/sim.js';
import { blankMap, heightAt } from '../shared/terrain.js';
import { aloft, clear, headingOf, HELI, newHeli, placeOn, slump } from '../shared/heli.js';
import { boxOf, carHit, change, drive, seatFor, seatsOf, shellHit, sit } from '../shared/car.js';
import { CHUTE, CREW, HOLD, KIND, LIFTER, PIVOT, PLACES, SAFE, SEATS, SIDE, END, HOOK, OUT, SWUNG, swing, below, dangles, hooks, ROPES, onRope, ropeOf, takeRope, under, atHand, floorAt, isOpen, muzzle, ROPE, SHUTS, slidOpen } from '../shared/transport.js';
import { strike } from '../shared/bullets.js';
import { AIR } from '../shared/sky.js';
import { Reader, Writer } from '../fieldkit/wire/codec.js';
import { readCars, readPlayers, writeCars, writePlayer } from '../shared/protocol.js';

const field = () => { const map = blankMap(1024); map.meta.course = null; map.meta.spawn = { x: 0, z: 0 }; map.cars = []; return map; }, idle = { mx: 0, mz: 0, yaw: 0, pitch: 0, buttons: 0, cmd: 0 };
const put = (map, up = 0, yaw = 0) => { const c = newHeli(map, 0, 0, yaw, KIND); if (up) { const y = c.y; aloft(map, c, 0, y + up, 0, yaw); } map.cars.push(c); return c; }, man = (map, seat, id = 1) => { const s = newSoldier(); s.id = id; sit(map, s, { car: map.cars.length, seat }); return s; };
const run = (map, s, n, i = {}) => { for (let k = 0; k < n; k++) { step(map, s, { ...idle, ...i, cmd: k ? 0 : i.cmd || 0 }); map.cars.forEach((c) => { if (!c.seats[0]) drive(map, c, c.hold ? { ...idle, up: 0, yaw: 0 } : null); c.box = boxOf(c); }); } };

test('it stands on its wheels, takes off, flies and lands again', () => {
  const map = field(), c = put(map), s = man(map, 0); assert.ok(Math.abs(clear(map, c)) < 0.05 && c.down); run(map, s, 60 * 12, { buttons: BTN.JUMP }); assert.ok(clear(map, c) > 40, `${clear(map, c)}`); assert.ok(!c.down);
  run(map, s, 60 * 10, { mz: 1 }); const v = Math.hypot(c.vx, c.vz); assert.ok(v > 30 && v < LIFTER.top + 1, `${v}`); run(map, s, 60 * 8); assert.ok(Math.hypot(c.vx, c.vz) < 0.5, 'hands off it hovers'); run(map, s, 60 * 25, { buttons: BTN.CROUCH }); assert.ok(c.down && c.hp === 100 && c.hit < 3);
});
test('people walk about in the hold, and are where the floor is however it flies', () => {
  const map = field(), c = put(map, 60, 0.7); c.hold = true; const s = man(map, CREW); assert.ok(s.hold); run(map, s, 90, { mz: 1, yaw: 0 }); run(map, s, 60, { mz: 1, yaw: 0 }); assert.ok(Math.abs(s.oz - HOLD.front) < 0.01, `${s.oz}`); run(map, s, 60, { mx: 1, yaw: 0 }); assert.ok(Math.abs(s.ox + HOLD.wide) < 0.3, `${s.ox}`);
  const [x, y, z] = placeOn(c, [s.ox, floorAt(c, s.oz), s.oz]); assert.ok(Math.hypot(s.x - x, s.y - y, s.z - z) < 1e-3); assert.equal(s.weapon, 0);
  const a = newSoldier(), b = newSoldier(); a.id = 5; b.id = 6; const m2 = field(), d = put(m2, 60, 2.6); sit(m2, a, { car: 1, seat: CREW }); sit(m2, b, { car: 1, seat: CREW + 2 }); d.seats[CREW + 2] = 6; b.ox = a.ox; b.oz = a.oz; for (let n = 0; n < 50; n++) { step(m2, a, { ...idle, mz: 1, mx: 0.4, yaw: 1 }); d.qy = Math.fround(d.qy * 0.99); step(m2, b, { ...idle, mz: 1, mx: 0.4, yaw: 1 }); } assert.equal(a.ox, b.ox); assert.equal(a.oz, b.oz);
});
test('shut, the ramp keeps them in; the pilot opens it, and the red light holds them back', () => {
  const map = field(), c = put(map, 60), p = man(map, 0, 9), s = man(map, CREW), back = { mz: 1, yaw: Math.PI }; run(map, s, 300, back); assert.ok(s.oz >= HOLD.hinge, `${s.oz}`); assert.equal(c.ramp, 0); run(map, p, 1, { cmd: CMD.GADGET }); assert.equal(c.open, 1); run(map, p, 120); assert.ok(isOpen(c) && Math.abs(floorAt(c, HOLD.edge) - HOLD.floor) < 0.01, 'level with the floor in the air');
  run(map, s, 200, back); assert.ok(s.ride && Math.abs(s.oz - HOLD.edge - 0.3) < 0.02, `${s.oz}`); run(map, p, 1, { cmd: CMD.GADGET }); run(map, p, 120); assert.equal(c.ramp, 0);
});
const jump = (up, by = {}) => { const map = field(), c = put(map, up); c.hold = true; c.open = c.ramp = 1; const s = man(map, CREW); s.oz = -6; run(map, s, 120, { mz: 1, yaw: Math.PI, ...by }); let chute = s.air === AIR.CHUTE; for (let n = 0; n < 60 * 40 && s.air; n++) { step(map, s, { ...idle }); chute ||= s.air === AIR.CHUTE; } return { s, c, chute }; };
test('from high enough he has a parachute, by the green light; too low he has none', () => {
  const far = jump(SAFE + 8); assert.ok(!far.s.ride && far.chute && !far.s.fell, 'green'); const stay = jump(60); assert.ok(stay.s.ride, 'the red light holds him'); const low = jump(60, { buttons: BTN.JUMP }); assert.ok(!low.s.ride && !low.chute && low.s.fell > 25, `${low.s.fell}`); const near = jump(CHUTE - 4, { buttons: BTN.JUMP }); assert.ok(!near.chute); const hop = jump(2); assert.ok(!hop.s.ride && !hop.s.fell && !hop.s.air, 'a hop from a low hover');
  const six = jump(6, { buttons: BTN.JUMP }); assert.ok(six.s.fell > 8 && six.s.fell < 15.6, `hurt, not dead: ${six.s.fell}`);
});
test('the same rule for the attack helicopter: out from 80 m with a parachute, never between that and the ground', () => {
  const at = (up) => { const map = field(), c = newHeli(map, 0, 0, 0); aloft(map, c, 0, c.y + up, 0, 0); map.cars.push(c); const s = man(map, 0); run(map, s, 1, { cmd: CMD.USE }); return s; };
  const high = at(CHUTE + 1); assert.ok(!high.ride && high.air === AIR.FALL && !high.ey); for (const up of [CHUTE - 2, 40, 10]) assert.ok(at(up).ride, `stays in at ${up} m`);
});
test('up the ramp on foot, and down again', () => {
  const map = field(), c = put(map, 0, 0.4), s = newSoldier(); s.id = 1; const [x, , z] = placeOn(c, [0.2, 0, HOLD.edge - 3]); s.x = x; s.z = z; s.y = 0; s.y = c.y - LIFTER.cog; for (let n = 0; n < 150 && !s.ride; n++) step(map, s, { ...idle, mz: 1, yaw: 0.4 }); assert.equal(s.ride, 1); assert.equal(s.seat, CREW); assert.ok(s.hold && s.oz < HOLD.hinge, 'he comes in by its edge');
  run(map, s, 280, { mz: 1 }); assert.ok(s.oz > 0); run(map, s, 460, { mz: 1, yaw: Math.PI }); assert.ok(!s.ride && !s.air && s.grounded && !s.hold, 'and is out again'); assert.ok(!c.seats.some(Boolean)); assert.ok(s.y - (c.y - LIFTER.cog) < 0.2);
});
test('E in the hold takes the seat or gun at hand, or works the ramp; from a gun it leads back', () => {
  const map = field(), c = put(map, 50); c.hold = true; const s = man(map, CREW); Object.assign(s, { ox: 0.9, oz: HOLD.gun }); assert.equal(atHand(c, s), 1); run(map, s, 1, { cmd: CMD.USE }); assert.equal(s.seat, 1); assert.ok(!s.hold); run(map, s, 1, { cmd: CMD.USE }); assert.ok(s.hold && Math.abs(s.oz - HOLD.gun) < 0.1); Object.assign(s, { ox: 0, oz: HOLD.front }); run(map, s, 1, { cmd: CMD.USE }); assert.equal(s.seat, 0); run(map, s, 1, { cmd: CMD.USE }); assert.ok(s.hold);
  Object.assign(s, { ox: 0, oz: -4.6 }); run(map, s, 1, { cmd: CMD.USE }); assert.equal(c.open, 1); const go = []; for (let n = 0; n < 4; n++) { run(map, s, 1, { cmd: CMD.NEXT_SEAT }); go.push(Math.min(s.seat, CREW)); } assert.deepEqual(go, [0, 1, 2, 3]);
});
test('the guns are taken and left only from inside, on the ground too', () => {
  const map = field(), c = put(map); for (const k of [1, 2]) { const s = man(map, k); run(map, s, 1, { cmd: CMD.USE }); assert.ok(s.ride && s.hold && s.seat >= CREW, 'back in the hold'); assert.ok(!s.air); run(map, s, 60); assert.ok(s.hold, 'and stays there'); run(map, s, 1, { cmd: CMD.USE }); assert.equal(s.seat, k, 'and to the gun again'); c.seats.fill(0); }
  for (const x of [2.3, -2.3]) { const s = newSoldier(); s.id = 78; const [X, , Z] = placeOn(c, [x, 0, HOLD.gun]); s.x = X; s.z = Z; s.y = c.y - LIFTER.cog; assert.ok(![1, 2].includes(seatFor(map, s)?.seat), 'not by the side door'); }
  const out = newSoldier(); out.id = 79; const [X, , Z] = placeOn(c, [0, 0, HOLD.edge - 0.6]); out.x = X; out.z = Z; out.y = c.y - LIFTER.cog; assert.ok(seatFor(map, out).seat >= CREW, 'in by the back');
});
test('full is full: ten places, one each', () => {
  const map = field(), c = put(map); const all = seatsOf(c).map((_, k) => man(map, k, k + 1)); assert.equal(all.length, CREW + PLACES); assert.equal(new Set(c.seats).size, 10); const s = newSoldier(); s.id = 77; const [x, , z] = placeOn(c, [2.2, 0, 6.2]); s.x = x; s.z = z; s.y = c.y - LIFTER.cog; assert.equal(seatFor(map, s), null); c.seats[0] = 0; assert.equal(seatFor(map, s).seat, 0); change(map, all[4], 0); assert.equal(c.seats[0], 5); assert.equal(c.seats[4], 0);
});
test('the guns fire out of their own door, never through the helicopter', () => {
  const map = field(), c = put(map, 40, 1.1); c.hold = true; c.box = boxOf(c); for (const seat of [1, 2]) for (const yaw of [0, 1, 2, 3, 4, 5]) for (const pitch of [-1.2, 0, 0.9]) { const s = man(map, seat); let b = null; step(map, s, { ...idle, yaw, pitch, buttons: BTN.FIRE }, (q) => { b = q; }); assert.ok(b, 'a shot'); const side = (b.x - c.x) * Math.cos(headingOf(c)) - (b.z - c.z) * Math.sin(headingOf(c)); assert.ok(seat === 1 ? side > 1.4 : side < -1.4, `${side}`); assert.equal(carHit(map, b.x, b.y, b.z, b.vx * 0.1, b.vy * 0.1, b.vz * 0.1), null, `${seat} ${yaw} ${pitch}`); const m = muzzle(c, s); assert.ok(Math.hypot(b.x - m[0], b.y - m[1], b.z - m[2]) < 1e-3); c.seats[seat] = 0; }
});
test('bullets come in by the open doors and stop at its sides; a rocket meets it', () => {
  const map = field(), c = put(map, 30); c.box = boxOf(c); const at = (a, b, d) => placeOn(c, [a, b, d]), shot = (f, p, q) => { const a = at(...p), b = at(...q); return f(map, ...a, b[0] - a[0], b[1] - a[1], b[2] - a[2]); }; assert.equal(shot(carHit, [9, 2, HOLD.gun], [0.6, 2, HOLD.gun]), null, 'by the door'); assert.ok(shot(carHit, [9, 1.8, -1], [0, 1.8, -1]), 'its side'); assert.ok(shot(shellHit, [9, 1.8, -1], [0, 1.8, -1])); assert.ok(shot(carHit, [0, 1.8, -10.5], [0, 1.8, 0]), 'the ramp is shut'); c.ramp = 1; c.box = boxOf(c); assert.equal(shot(carHit, [0, 1.8, -10.5], [0, 1.8, 0]), null, 'and now it is down');
});
test('what is told of it comes out as it went in', () => {
  const map = field(), c = put(map, 30, 0.5); c.ramp = 0.6; c.open = 1; const s = man(map, CREW + 6, 200); s.ox = 0.5; s.oz = -1.25; const r = readCars(new Reader(writeCars(new Writer(256), [c], (id) => id === 200).bytes()))[0]; assert.equal(r.kind, KIND); assert.deepEqual(r.seats, c.seats); assert.equal(r.botSeats, 1 << 9); assert.ok(Math.abs(r.ramp - 0.6) < 0.01 && r.open === 1);
  c.slid = 0.5; c.sides = 1; const d = readCars(new Reader(writeCars(new Writer(256), [c]).bytes()))[0]; assert.ok(Math.abs(d.slid - 0.5) < 0.01 && d.sides === 1 && r.sides === 0);
  const w = new Writer(256).u8(1); writePlayer(w, { id: 200, s, alive: true, team: 1, name: 'x' }); const q = readPlayers(new Reader(w.bytes())).get(200); assert.ok(q.hold && q.seat === CREW + 6 && Math.abs(q.ox - 0.5) < 0.02 && Math.abs(q.oz + 1.25) < 0.02);
});
test('its measures are those of the model', () => {
  const m = JSON.parse(readFileSync(new URL('../assets/vehicles/transport_heli_generic/manifest.json', import.meta.url))), v = m.vehicle, near = (a, b) => assert.ok(Math.abs(a - b) < 0.02, `${a} ${b}`); assert.equal(LIFTER.mass, v.tuning.massKg); assert.equal(LIFTER.cog, v.tuning.cogUp); assert.equal(LIFTER.disc, v.rotors[0].radius); LIFTER.gear.forEach(([x, z], i) => assert.deepEqual([x, z], [v.wheels[i].centre[0], v.wheels[i].centre[2]]));
  const door = v.collision.find((q) => q.name === 'door_l'); near(SIDE.mid, door.centre[2]); near(PIVOT[2], v.collision.find((q) => q.name === 'wall_gun_l').centre[2]); assert.equal(SEATS.length, 10);
});
test('the ramp opens by itself on landing, shuts at take-off, opens at 95 m and shuts below 80', () => {
  const map = field(), c = put(map), s = man(map, 0), up = { buttons: BTN.JUMP }, down = { buttons: BTN.CROUCH }, till = (i, f) => { for (let n = 0; n < 60 * 60 && !f(); n++) run(map, s, 1, i); assert.ok(f()); }; assert.ok(c.open && c.ramp === 1);
  till(up, () => !c.down); run(map, s, 110, up); assert.ok(!c.open && c.ramp === 0, 'shut at take-off'); till(up, () => clear(map, c) > SAFE - 3); assert.equal(c.open, 0); till(up, () => clear(map, c) > SAFE); run(map, s, 110); assert.ok(c.open && isOpen(c), 'the green light');
  till(down, () => clear(map, c) < CHUTE + 3); assert.equal(c.open, 1, 'and stays until 80'); till(down, () => clear(map, c) < CHUTE - 1); assert.equal(c.open, 0); run(map, s, 1, { cmd: CMD.GADGET }); assert.equal(c.open, 1, 'the pilot has his way'); run(map, s, 200); assert.ok(isOpen(c), 'and it stays so'); run(map, s, 1, { cmd: CMD.GADGET }); assert.equal(c.open, 0);
  till(down, () => c.down); run(map, s, 110); assert.ok(c.open && c.ramp === 1, 'down again'); assert.ok(c.sides && slidOpen(c), 'the side doors too');
});
test('everybody but the pilot opens the side doors; shut they keep everybody in, open they let out low down and by the green light', () => {
  const walkOut = (up, by = {}, k = 1) => { const map = field(), c = put(map, up); c.hold = up > 0; const p = man(map, 0, 9), s = man(map, CREW); Object.assign(s, { ox: 0, oz: SIDE.mid }); c.sides = c.slid = 0; run(map, p, 1, { cmd: CMD.DOORS }); assert.equal(c.sides, 0); run(map, s, 60, { mz: 1, yaw: k * Math.PI / 2 }); assert.ok(s.hold && Math.abs(s.ox) <= HOLD.wide + 1e-3, 'shut'); if (up) Object.assign(c, { hold: true, open: 0, ramp: 0 }); run(map, s, 1, { cmd: CMD.DOORS }); assert.equal(c.sides, 1); run(map, p, 100); assert.ok(slidOpen(c)); run(map, s, 90, { mz: 1, yaw: k * Math.PI / 2, ...by }); return { map, c, s }; };
  for (const k of [1, -1]) { const { c, s } = walkOut(0, {}, k); assert.ok(!s.ride && s.grounded && !s.air, 'out on the ground'); assert.ok(!c.seats.includes(1)); const side = (s.x - c.x) * Math.cos(headingOf(c)) - (s.z - c.z) * Math.sin(headingOf(c)); assert.ok(side * k > 1.8, `${side}`); }
  const red = walkOut(50); assert.ok(!red.s.ride && red.s.air && red.s.ey === 1, 'by the red light nothing holds him, and he has no parachute'); for (let n = 0; n < 600 && red.s.air; n++) step(red.map, red.s, { ...idle }); assert.ok(red.s.fell > 25, `${red.s.fell}`); const green = walkOut(SAFE + 10); assert.ok(!green.s.ride && green.s.air && !green.s.ey, 'with a parachute');
});
test('in by an open side door, on either side, and not by a shut one', () => {
  for (const k of [1, -1]) { const map = field(), c = put(map, 0, 0.6), s = newSoldier(); s.id = 5; const [x, , z] = placeOn(c, [k * 2.2, 0, 1.4]); Object.assign(s, { x, z, y: c.y - LIFTER.cog }); c.sides = c.slid = 0; assert.equal(seatFor(map, s), null); c.sides = c.slid = 1; const at = seatFor(map, s); assert.ok(at.seat >= CREW); sit(map, s, at); assert.ok(s.hold && s.ox * k > 0.8 && Math.abs(s.oz - 1.4) < 0.1, 'he stands inside that door'); }
});
test('bullets fly through the side doors only while they are open, and a wreck has none', () => {
  const map = field(), c = put(map, 30), shot = () => { c.box = boxOf(c); const a = placeOn(c, [9, 2, SIDE.mid]), b = placeOn(c, [0, 2, SIDE.mid]); return carHit(map, ...a, b[0] - a[0], b[1] - a[1], b[2] - a[2]); }; assert.ok(shot()); c.sides = c.slid = 1; assert.equal(shot(), null); c.slid = 0; c.hp = 0; assert.equal(shot(), null);
});
test('a wreck tips onto the slope it came down on, and rests on it', () => {
  for (const kind of [0, KIND]) {
    const map = field(); for (let z = 0; z < map.n; z++) for (let x = 0; x < map.n; x++) map.h[z * map.n + x] = x * 0.6;
    const c = newHeli(map, 0, 0, 0.7, kind || undefined); aloft(map, c, 0, heightAt(map, 0, 0) + 4, 0, 0.7); c.y -= 1.9; c.down = 1;
    let n = 0; while (!slump(map, c) && n++ < 300); assert.ok(n < 200, `still after ${n}`);
    for (const [x, y, z] of (kind ? LIFTER : HELI).gear.map(([a, d]) => placeOn(c, [a, 0, d]))) assert.ok(Math.abs(y - heightAt(map, x, z)) < 0.06, `${kind}: ${y - heightAt(map, x, z)} over the ground`);
  }
});
test('the side doors open on landing and shut above the height of the ropes; opened up there they shut again, and coming down they open', () => {
  const map = field(), c = put(map), s = man(map, 0), up = { buttons: BTN.JUMP }, till = (f) => { for (let n = 0; n < 3600 && !f(); n++) run(map, s, 1, up); assert.ok(f()); }; assert.ok(c.sides && slidOpen(c), 'parked');
  till(() => clear(map, c) > 8); run(map, s, 60, {}); assert.ok(c.sides && !c.open && clear(map, c) < ROPE, 'low they stay open'); till(() => clear(map, c) > ROPE + 2); assert.equal(c.sides, 0); run(map, s, 100); assert.equal(c.slid, 0);
  const g = man(map, 1, 2), hands = (cmd) => step(map, g, { ...idle, cmd }); run(map, s, 1, { cmd: CMD.DOORS }); assert.equal(c.sides, 0, 'not the pilot'); hands(CMD.DOORS); run(map, s, 110); assert.ok(slidOpen(c), 'a gunner opens them by the red light'); run(map, s, 60 * SHUTS); assert.equal(c.sides, 0, 'and they shut again'); hands(CMD.DOORS); run(map, s, 30); hands(CMD.DOORS); assert.equal(c.sides, 0, 'or he does it');
  hands(CMD.GADGET); assert.equal(c.open, 1, 'the ramp is theirs too'); hands(CMD.GADGET); const down = { buttons: BTN.CROUCH }; for (let n = 0; n < 1200 && clear(map, c) > ROPE - 3; n++) run(map, s, 1, down); run(map, s, 110); assert.ok(clear(map, c) > 2 && slidOpen(c), 'down where the ropes reach they open'); run(map, s, 60 * SHUTS); assert.ok(c.sides, 'and stay so'); hands(CMD.DOORS); run(map, s, 300); assert.equal(c.sides, 0, 'unless somebody shuts them');
  till(() => clear(map, c) > SAFE + 2); hands(CMD.DOORS); run(map, s, 60 * SHUTS + 60); assert.ok(c.sides, 'high up, by the green light, they stay too');
});
test('walking or jumping towards an open side door brings him in, and no other way does', () => {
  const go = (k, by = {}, { open = 1, turn = 0, hang = 0, hill = 0 } = {}) => { const map = field(); for (let z = 0; z < map.n; z++) for (let x = 0; x < map.n; x++) map.h[z * map.n + x] += x * 2 * hill; const c = put(map, 0, 0.6), s = newSoldier(); s.id = 5; if (hang) { aloft(map, c, 0, c.y + hang, 0, 0.6); c.hold = true; } c.sides = c.slid = open; c.box = boxOf(c); const [x, , z] = placeOn(c, [k * 3.4, 0, 1.25]); Object.assign(s, { x, z, y: heightAt(map, x, z), grounded: true }); let low = 9, high = 0, was = s.y;
    for (let n = 0; n < 110 && !(s.hold && Math.abs(s.ox) < 0.5); n++) { step(map, s, { ...idle, mz: 1, yaw: s.hold ? -k * Math.PI / 2 : 0.6 - k * Math.PI / 2 + turn, ...by }); high = Math.max(high, s.y - was); was = s.y; } return { s, c, high }; };
  for (const k of [1, -1]) { const { s, high } = go(k); assert.ok(s.hold && s.seat >= CREW, 'walking'); assert.ok(high < 0.16, `up ${high} m in a tick`); assert.ok(go(k, { buttons: BTN.JUMP }).s.hold, 'jumping'); assert.ok(!go(k, {}, { open: 0 }).s.ride, 'shut'); assert.ok(!go(k, {}, { turn: Math.PI / 2 }).s.ride, 'past it'); assert.ok(go(k, { buttons: BTN.JUMP }, { hang: 0.5 }).s.hold, 'while it hangs low'); for (const hill of [0.12, 0.25, -0.12, -0.25]) assert.ok(go(k, {}, { hill }).s.hold, `on a slope of ${hill}, side ${k}`); }
});

// ---- the ropes ----
const hung = (c, men) => { c.hung = men.reduce((m, s) => (s.ride && s.hang > 0 ? m | 1 << ropeOf(s) : m), 0); };
const low = (up, n = 1) => { const map = field(), c = put(map, up, 0.6); c.hold = true; c.sides = c.slid = 1; const men = Array.from({ length: n }, (_, k) => man(map, CREW + k, k + 1)); return { map, c, men }; };
const together = (map, c, men, ticks, by, each) => { for (let k = 0; k < ticks; k++) { men.forEach((s, n) => step(map, s, { ...idle, ...by(s, n, k) })); hung(c, men); if (c.hold) drive(map, c, c.fly || { ...idle, up: 0 }); each?.(k); } };
test('out by a side door low down he takes a rope, slides to the ground and stands there unhurt', () => {
  const { map, c, men: [s] } = low(15); s.oz = SIDE.mid; let slid = 0; for (let k = 0; k < 60 * 8 && s.ride; k++) { together(map, c, [s], 1, () => ({ mz: 1, yaw: Math.PI / 2 })); if (s.hang > 0) slid++; }
  const hop = low(ROPE - 1), h = hop.men[0]; h.oz = SIDE.mid; together(hop.map, hop.c, [h], 60, (_, n, k) => ({ mz: 1, yaw: Math.PI / 2, buttons: BTN.SPRINT | (k % 2 ? BTN.JUMP : 0) })); assert.ok(h.ride && h.hang > 0, 'running and jumping out in the green is a rope too');
  assert.ok(!s.ride && !s.air && s.grounded && s.hp === 100 && !s.hang, `ride ${s.ride} air ${s.air} hang ${s.hang}`); assert.ok(Math.abs(s.y - heightAt(map, s.x, s.z)) < 0.1); assert.ok(slid > 150 && slid < 270, `${slid} ticks`); assert.ok(!c.hung && !c.seats[CREW]);
});
test('four go down at once, each on a rope of his own; the fifth waits', () => {
  const { map, c, men } = low(18, 5); men.forEach((s, n) => { s.oz = SIDE.mid; s.ox = n < 3 ? 0.9 : -0.9; }); men[4].ox = 0.9;
  together(map, c, men, 90, (s, n) => ({ mz: 1, yaw: (n === 2 || n === 3 ? -1 : 1) * Math.PI / 2 })); const on = men.filter((s) => s.hang > 0); assert.equal(on.length, 4); assert.equal(new Set(on.map(ropeOf)).size, 4); assert.equal(c.hung, 15); const last = men.find((s) => !(s.hang > 0)); assert.ok(last.ride && last.hold);
  together(map, c, men, 60 * 9, (s, n) => (s === last ? { mz: 1, yaw: Math.sign(s.ox) * Math.PI / 2 } : {})); assert.ok(men.every((s) => !s.ride && s.hp === 100), 'all down');
});
test('where the rope ends he hangs until he lets go; nobody climbs, and he cannot let go before', () => {
  const { map, c, men: [s] } = low(18); s.oz = SIDE.mid; s.ox = 1; const { mag } = s; assert.equal(atHand(c, s, clear(map, c)), 'rope'); together(map, c, [s], 1, () => ({ cmd: CMD.USE })); assert.ok(s.hang > 0, 'E takes one too'); c.y += 7;   // (the pilot rises)
  together(map, c, [s], 80, () => ({})); assert.ok(hooks(s), 'a second and a half to hook on'); together(map, c, [s], 60, (_, n, k) => ({ buttons: BTN.FIRE | (k % 10 === 5 ? BTN.JUMP : 0) })); assert.ok(s.ride && s.hang > 1 && !s.weapon && s.mag === mag, 'no letting go half way, and no shooting'); together(map, c, [s], 600, () => ({ mz: -1 })); assert.ok(s.ride && Math.abs(s.hang - END) < 0.06, `${s.hang}`); const gap = under(map, c, s); assert.ok(gap > 2 && gap < 5, `${gap}`);
  const shots = []; for (let k = 0; k < 150; k++) step(map, s, { ...idle, yaw: 1, buttons: BTN.FIRE | BTN.AIM }, (b) => shots.push(b)); assert.ok(shots.length > 5 && s.weapon === 1 && s.mag < mag && s.ride, `hanging there he has his gun: ${shots.length}`); assert.ok(Math.hypot(shots[0].x - s.x, shots[0].y - s.y - s.eye, shots[0].z - s.z) < 1);
  s.mag = 0; for (let k = 0; k < 300; k++) step(map, s, { ...idle, cmd: k ? 0 : CMD.RELOAD }); assert.equal(s.mag, mag, 'loads it'); for (let k = 0; k < 240; k++) step(map, s, { ...idle, cmd: k ? 0 : CMD.LIGHT }); assert.equal(s.weapon, 2, 'and takes the pistol');
  together(map, c, [s], 1, () => ({ buttons: BTN.JUMP })); assert.ok(!s.ride && s.air === AIR.FALL); for (let k = 0; k < 200 && s.air; k++) step(map, s, { ...idle }); assert.ok(!s.air && s.grounded);
});
test('the pilot flies off: they hang on, the doors stay open, and high up letting go opens a parachute', () => {
  const { map, c, men: [s] } = low(19); s.oz = SIDE.mid; s.ox = 1; c.band = 1; together(map, c, [s], 60, () => ({ mz: 1, yaw: Math.PI / 2 })); assert.ok(s.hang > 0); c.fly = { ...idle, up: 1, mz: 0.6 }; const at = []; together(map, c, [s], 60 * 16, () => ({}), () => at.push(Math.hypot(s.x - c.x, s.z - c.z)));
  assert.ok(clear(map, c) > CHUTE + 30, `${clear(map, c)}`); assert.ok(s.hang > END - 0.1 && c.sides && slidOpen(c)); assert.ok(Math.max(...at) > 5, 'he trails behind'); together(map, c, [s], 1, () => ({ buttons: BTN.JUMP })); let chute = false; for (let k = 0; k < 60 * 60 && s.air; k++) { step(map, s, { ...idle }); chute ||= s.air === AIR.CHUTE; } assert.ok(chute && !s.air);
});
test('shut doors, the ground, or a helicopter up high: no rope', () => {
  for (const [up, slid] of [[15, 0], [ROPE + 2, 1], [40, 1], [2, 1]]) { const { map, c, men: [s] } = low(up); c.sides = c.slid = slid; s.oz = SIDE.mid; s.ox = 1; assert.notEqual(atHand(c, s, clear(map, c)), 'rope'); together(map, c, [s], 40, () => ({ mz: 1, yaw: Math.PI / 2 })); assert.ok(!(s.hang > 0), `${up}`); }
});
test('on a rope he is where all see him, and can be shot there', () => {
  const { map, c, men: [s] } = low(19); s.oz = SIDE.mid; s.ox = 1; together(map, c, [s], 170, () => ({ mz: 1, yaw: Math.PI / 2 })); assert.ok(s.hang > 2); const [x, y, z] = onRope(c, s.ox, s.oz, below(s)); assert.ok(Math.abs(s.y - y) < 1e-3); assert.ok(Math.hypot(s.x - x, s.z - z) < 0.8, 'just behind the rope');
  assert.ok(strike(s, s.x - 20, s.y + 1.1, s.z, s.x + 20, s.y + 1.1, s.z)); assert.ok(Math.abs(s.x - c.x) + Math.abs(s.z - c.z) > 1);
  const w = new Writer(256).u8(1); writePlayer(w, { id: 1, s, alive: true, team: 1, name: 'x' }); const q = readPlayers(new Reader(w.bytes())).get(1); assert.ok(q.hold && Math.abs(q.y - s.hang) < 0.05 && Math.abs(q.ox - s.ox) < 0.02, `${q.y}`);
  assert.equal(readCars(new Reader(writeCars(new Writer(256), [c]).bytes()))[0].hung, c.hung); assert.ok(c.hung);
});
test('hanging at the end of the rope he comes down with the helicopter, and stands there with his gun in his hands', () => {
  const { map, c, men: [s] } = low(19); s.oz = SIDE.mid; s.ox = 1; together(map, c, [s], 1, () => ({ cmd: CMD.USE })); c.y += 8; together(map, c, [s], 420, () => ({})); assert.ok(dangles(s)); together(map, c, [s], 120, () => ({ buttons: BTN.AIM })); assert.equal(s.weapon, 1);
  for (let k = 0; k < 200 && s.ride; k++) { c.y -= 0.05; together(map, c, [s], 1, () => ({})); } assert.ok(!s.ride && s.grounded && !s.air && s.weapon === 1 && s.hp === 100);
});
test('however it rises and sinks, whoever is on a rope keeps his place under it', () => {
  const { map, c, men: [s] } = low(17); s.oz = SIDE.mid; s.ox = 1; together(map, c, [s], 1, () => ({ cmd: CMD.USE })); let t = 0, was = 0; for (; t < 130 && s.ride; t++) { c.fly = { ...idle, up: Math.sin(t / 20) }; together(map, c, [s], 1, () => ({})); if (!s.ride) break; const [x, y, z] = onRope(c, s.ox, s.oz, below(s)); assert.ok(Math.abs(s.y - y) < 0.12 && Math.hypot(s.x - x, s.z - z) < 1.3, `${t}`); assert.ok(s.hang >= was, 'never up again'); was = s.hang; } assert.ok(t > 100);
});

test('hooking on, the match moves him as the clip does', () => {
  const clip = JSON.parse(readFileSync(new URL('../assets/animations/male_operator/manifest.json', import.meta.url))).clips.find((c) => c.name === 'rappel_hook'), keys = clip.rootPath.keys; assert.ok(Math.abs(keys.at(-1)[0] - SWUNG) < 0.04 && OUT.at(-1)[0] === SWUNG);
  for (const [t, out, , up, turn] of keys) { const [o, u, r] = swing(t); assert.ok(Math.abs(o - out) < 0.04 && Math.abs(u - up) < 0.04, `${t}`); assert.ok(Math.abs(r - turn) < 6, `${t}: ${r} ${turn}`); }
});
