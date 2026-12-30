import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blankMap, decodeMap, heightAt } from '../shared/terrain.js';
import { alongOf, asTold, boxOf, drive, heading, newCar, seatFor, shove, sit, toWorld } from '../shared/car.js';
import { ALONG, EXACT, GLASS, HELI, NOSE, PLATES, PODS, SEATS, ahead, aloft, buffet, clear, fly, gunAim, newHeli, placeOn, rattle } from '../shared/heli.js';
import { BTN, CMD, newSoldier, spawnSoldier, step } from '../shared/sim.js';
import { carHit, shellHit } from '../shared/car.js';
import { plant } from '../shared/trees.js';
import { readCars, readSelf, writeCars, writeSelf } from '../shared/protocol.js';
import { lands } from '../public/js/helihud.js';
import { Orders } from '../public/js/controls.js';
import { Reader, Writer } from '../fieldkit/wire/codec.js';

const flat = () => { const m = blankMap(1024); m.meta.course = null; m.meta.spawn = { x: 0, z: 0 }; m.cars = []; return m; }, near = (a, b, e, what) => assert.ok(Math.abs(a - b) <= e, `${what}: ${a}, not ${b}`), stick = (o = {}) => ({ mx: 0, mz: 0, up: 0, yaw: 0, pitch: 0, ...o }), go = (m, c, n, i) => { let hit = 0; for (let t = 0; t < n; t++) { fly(m, c, i); hit = Math.max(hit, c.hit); } return hit; };
const level = (c) => 1 - 2 * (c.qx * c.qx + c.qz * c.qz), pitchOf = (c) => Math.asin(2 * (c.qy * c.qz - c.qx * c.qw));
test('the helicopter is the one in the assets', () => {
  const m = JSON.parse(readFileSync(new URL('../assets/vehicles/attack_heli_generic/manifest.json', import.meta.url))), v = m.vehicle; assert.equal(HELI.mass, v.tuning.massKg); assert.equal(HELI.cog, v.tuning.cogUp); assert.equal(HELI.disc, v.rotors[0].radius); HELI.gear.forEach(([x, z], i) => assert.deepEqual([x, z], [v.wheels[i].centre[0], v.wheels[i].centre[2]]));
  const boxes = (g) => v.collision.filter((b) => !!b.glass === g).map((b) => [...b.centre.map((c, i) => c - b.size[i] / 2), ...b.centre.map((c, i) => c + b.size[i] / 2)]); for (const [ours, theirs] of [[PLATES, boxes(false)], [GLASS, boxes(true)]]) { assert.equal(ours.length, theirs.length); ours.forEach((b, i) => b.forEach((q, k) => near(q, theirs[i][k], 0.011, 'box'))); }
});
test('it stands, takes off, flies where the pilot says, hovers when let go and lands softly', () => {
  const m = flat(), c = newHeli(m, 0, 0, 0), y0 = c.y; go(m, c, 600, null); assert.equal(c.y, y0); assert.equal(c.rev, 0); go(m, c, 90, stick({ up: 1 })); assert.ok(clear(m, c) < 0.1, 'not before the rotor turns'); go(m, c, 420, stick({ up: 1 })); assert.ok(clear(m, c) > 30, `${clear(m, c)} m up`);
  go(m, c, 480, stick({ mz: 1 })); near(c.vz, HELI.top, 2, 'top speed'); near(c.vx, 0, 0.1, 'straight'); assert.ok(pitchOf(c) < 0.02, 'its nose down'); go(m, c, 420, stick()); near(Math.hypot(c.vx, c.vy, c.vz), 0, 0.3, 'it stops'); assert.ok(level(c) > 0.998, 'and is level'); const [x, y, z] = [c.x, c.y, c.z]; go(m, c, 600, stick()); near(Math.hypot(c.x - x, c.y - y, c.z - z), 0, 0.6, 'and stays there');
  go(m, c, 240, stick({ mx: 1 })); assert.ok(c.vx < -HELI.side * 0.85, 'right is right'); go(m, c, 300, stick({ yaw: 2 })); near(heading(c), 2, 0.05, 'turns to where he looks'); go(m, c, 120, stick({ yaw: 2, pitch: -0.4 })); near(pitchOf(c), -HELI.dip[0], 0.03, 'hovering it noses down only a little'); near(Math.hypot(c.vx, c.vz), 0, 0.5, 'and stays'); go(m, c, 560, stick({ mz: 1, yaw: 2, pitch: -0.4 })); near(pitchOf(c), -0.44, 0.05, 'flying ahead it follows his eyes'); go(m, c, 420, stick({ yaw: 2 }));
  const hit = go(m, c, 1500, stick({ yaw: 2, up: -1 })); assert.ok(c.down && hit < 4.5, `lands at ${hit} m/s`); go(m, c, 900, null); assert.equal(c.rev, 0);
});
test('it does not leave the map or climb for ever, and lands by itself when the pilot is gone', () => {
  const m = flat(), c = aloft(m, newHeli(m, 440, 0, 0), 440, 60, 0, Math.PI / 2); go(m, c, 900, stick({ mz: 1, up: 1, yaw: Math.PI / 2 })); assert.ok(c.x < m.half - 20); assert.ok(clear(m, c) < HELI.high + 3); const hit = go(m, c, 4000, null); assert.ok(c.down && hit < 6, `at ${hit} m/s`);
});
test('shot down it spins and falls; that it strikes the ground is the end', () => { const m = flat(), c = aloft(m, newHeli(m, 0, 0, 0), 0, 62, 0, 0); c.doom = 1; let n = 0; while (c.hit < 6 && n++ < 900) fly(m, c, stick({ up: 1, mz: 1 })); assert.ok(n > 120 && n < 420, `${n / 60} s`); assert.ok(Math.abs(c.wy) > 2); });
test('a tree or a wall stops it', () => {
  const m = decodeMap(readFileSync(new URL('../maps/official/valley.g3map', import.meta.url))); m.cars = []; if (!m.trees) plant(m); const T = m.trees; let k = 0; while (T.r[k] < 0.2 || Math.abs(T.x[k]) > 350 || Math.abs(T.z[k]) > 350) k++; const c = aloft(m, newHeli(m, 0, 0, 0), T.x[k], T.y[k] + 7, T.z[k] - 30, 0); c.vz = 12; let most = 0; for (let t = 0; t < 240; t++) { fly(m, c, stick({ mz: 0.4 })); most = Math.max(most, c.hit); } assert.ok(most > 4, `${most}`);
  const h = m.houses?.list[0]; if (h) { const d = aloft(m, newHeli(m, 0, 0, 0), h.x, h.y + 3, h.z - 28, 0); T.down.clear(); let least = 99; for (let t = 0; t < 400; t++) { fly(m, d, stick({ mz: 0.3 })); least = Math.min(least, Math.hypot(d.x - h.x, d.z - h.z)); } assert.ok(least > 4, `${least} m from its middle`); }
});
test('both seats: the pilot first, change places, out on the ground, and out with a parachute high up', () => {
  const m = flat(), c = newHeli(m, 0, 0, 0); m.cars = [c]; const make = (id) => { const s = newSoldier(); spawnSoldier(s, m); s.id = id; s.x = 2; s.z = 2; s.weapon = 1; return s; }, a = make(1), b = make(2), idle = { seq: 0, mx: 0, mz: 0, yaw: 0, pitch: 0, buttons: 0, cmd: 0 }, use = { ...idle, cmd: CMD.USE }; assert.deepEqual(seatFor(m, a), { car: 1, seat: 0 });
  step(m, a, use); step(m, b, use); assert.deepEqual([a.ride, a.seat, a.weapon, b.ride, b.seat, b.weapon], [1, 0, PODS, 1, 1, NOSE]); step(m, a, use); assert.equal(a.ride, 0); assert.equal(a.air, 0); assert.ok(a.weapon === 0 && a.y < 0.2 + heightAt(m, a.x, a.z)); step(m, b, { ...idle, cmd: CMD.NEXT_SEAT }); assert.deepEqual([b.seat, b.weapon, c.seats[0], c.seats[1]], [0, PODS, 2, 0]);
  for (let t = 0; t < 700; t++) step(m, b, { ...idle, buttons: BTN.JUMP }); assert.ok(clear(m, c) > 40); step(m, b, use); assert.deepEqual([b.ride, b.air, c.seats[0]], [0, 2, 0]); for (let t = 0; t < 3000 && b.air; t++) step(m, b, idle); assert.ok(b.hp === 100 && b.grounded);
});
test('the gunner hits what he looks at, the rockets go where the nose points, and neither meets its own helicopter', () => {
  const m = flat(), c = aloft(m, newHeli(m, 0, 0, 0), 0, 40, 0, 0.4); m.cars = [c]; c.box = boxOf(c); const s = newSoldier(); s.id = 1; sit(m, s, { car: 1, seat: 1 }); const shots = [], idle = { seq: 0, mx: 0, mz: 0, yaw: 0, pitch: 0, buttons: BTN.FIRE, cmd: 0 };
  for (const yaw of [-1.2, 0.4, 2]) for (const pitch of [-0.8, 0, 0.15]) { s.cool = s.heat = 0; step(m, s, { ...idle, yaw, pitch }, (b) => shots.push(b)); const b = shots.at(-1), v = Math.hypot(b.vx, b.vy, b.vz); near(Math.atan2(b.vx, b.vz), yaw, 0.02, 'yaw'); near(Math.asin(b.vy / v), pitch, 0.02, 'pitch'); assert.equal(carHit(m, b.x, b.y, b.z, b.vx / 10, b.vy / 10, b.vz / 10), null); }
  assert.equal(shots.length, 9); const a = gunAim(c, 0.4 + 3, 1); near(a.gy, 100 * Math.PI / 180, 0.01, 'as far as it turns'); near(a.pitch, 12 * Math.PI / 180, 0.02, 'and up');
  step(m, s, { ...idle, buttons: 0, cmd: CMD.NEXT_SEAT }); let n = 0; for (let t = 0; t < 400; t++) step(m, s, { ...idle, yaw: 0.4 }, (b) => { n++; assert.equal(shellHit(m, b.x, b.y, b.z, b.vx / 10, b.vy / 10, b.vz / 10), null); near(Math.atan2(b.vx, b.vz), 0.4, 0.05, 'ahead'); }); assert.equal(n, HELI.pods); for (let t = 0; t < 480; t++) step(m, s, { ...idle, yaw: 0.4, buttons: 0 }); assert.equal(c.pods, HELI.pods);
  c.box = boxOf(c); const into = (y) => { const [x, Y, z] = toWorld(c, [5, y, 3]), [X, , Z] = toWorld(c, [-5, y, 3]); return [x, Y, z, X - x, 0, Z - z]; }; assert.ok(carHit(m, ...into(1.5))); assert.equal(carHit(m, ...into(2.4)), null, 'through the glass'); assert.ok(shellHit(m, ...into(2.4)));
});
test('what is told of it, and what its pilot gets, comes out as it went in', () => {
  const m = flat(), c = aloft(m, newHeli(m, 5, 7, 1), 5, 33, 7, 1); go(m, c, 50, stick({ mz: 1, yaw: 1.4 })); c.gy = 0.5; c.gp = -0.3; const car = newCar(m, 30, 0, 0), w = new Writer(2048); writeCars(w, [car, c]); const [q, r] = readCars(new Reader(w.done ? w.done() : w.bytes())); assert.equal(q.kind, 0); assert.equal(r.kind, 1); near(r.x, c.x, 0.02, 'x'); near(r.rev, c.rev, 0.01, 'rev'); near(r.gy, 0.5, 0.02, 'gun'); assert.equal(r.pods, c.pods); assert.deepEqual(Object.keys(asTold(c)), Object.keys(r.box)); near(r.box.y, asTold(c).y, 1e-6, 'the same box');
  const s = newSoldier(); s.id = 3; m.cars = [car, c]; sit(m, s, { car: 2, seat: 0 }); const v = new Writer(2048); writeSelf(v, { lastSeq: 1, id: 3, alive: true, s, car: c }); const o = readSelf(new Reader(v.done ? v.done() : v.bytes())); for (const k of EXACT) assert.equal(o.car[k], c[k], k); assert.equal(o.s.weapon, PODS); assert.equal(alongOf(c), ALONG); drive(m, r, null);
});

test('the hands remember the rifle, not the helicopter, and down is asked for with the crouch bit', () => {
  const m = flat(), c = newHeli(m, 0, 0, 0), s = Object.assign(newSoldier(), { id: 5, team: 1 }); m.cars = [c]; s.weapon = 1; const o = new Orders(s); o.want = null; o.input({ mx: 0, mz: 0 }); sit(m, s, { car: 1, seat: 0 }); assert.equal(s.weapon, PODS);
  const i = o.input({ mx: 0, mz: 0, sink: true }); assert.ok(i.buttons & BTN.CROUCH); assert.equal(o.held, 1); assert.deepEqual(o.arms, [1, 2]); s.ride = 0; s.weapon = 0; o.input({ mx: 0, mz: 0 }); assert.equal(o.want, 1, 'out again: the rifle');
  const at = (a) => { const [x, y, z] = toWorld(c, [a, 0, 1.5]); return Object.assign(newSoldier(), { id: 6, team: 1, x, y, z }); }; c.seats.fill(0); assert.ok(seatFor(m, at(2.4))); assert.equal(seatFor(m, at(4)), null);
});

test('the ring that shows where the rockets land glides over the ground, without steps', () => {
  const m = decodeMap(readFileSync(new URL('../maps/official/valley.g3map', import.meta.url))), c = aloft(m, newHeli(m, 94, 204, 0), 94, heightAt(m, 94, 204) + 45, 204, -2.7), out = {}; let was = null, before = 0, worst = 0, on = 0;
  for (let i = 0; i < 240; i++) { const n = -0.55 + i * 0.001, yaw = -2.7, a = Math.sin(yaw / 2), A = Math.cos(yaw / 2), b = Math.sin(-n / 2), B = Math.cos(n / 2); Object.assign(c, { qx: A * b, qy: a * B, qz: -a * b, qw: A * B }); lands(m, c, out, 1 / 60); const far = Math.hypot(out.x - c.x, out.z - c.z); if (out.hits) on++; if (was !== null && i > 20) worst = Math.max(worst, Math.abs(far - was - before)); before = was === null ? 0 : far - was; was = far; }
  assert.ok(on > 200); assert.ok(worst < 2, `a jump of ${worst.toFixed(1)} m`);
});

test('drawn between two ticks it is between them', () => {
  const m = flat(), c = aloft(m, newHeli(m, 0, 0, 0), 0, 60, 0, 0); for (let i = 0; i < 40; i++) fly(m, c, { mx: 0.4, mz: 1, up: 0.5, yaw: 1, pitch: -0.3 }); const half = ahead(c, 1 / 120), next = ahead(c, 1 / 60), was = { ...c }; fly(m, c, { mx: 0.4, mz: 1, up: 0.5, yaw: 1, pitch: -0.3 });
  for (const k of ['x', 'y', 'z', 'qx', 'qy', 'qz', 'qw']) { assert.ok(Math.abs(next[k] - c[k]) < 0.004, k); assert.ok(Math.abs(half[k] - (was[k] + c[k]) / 2) < 0.004, k); }
});

// what one hit does to a helicopter that hovers `up` m high, turned to yaw: the most it tips and turns (degrees), how far it drops, how hard it strikes something, and how it is `n` ticks later
const struck = (at, { kind = 1, up = 40, yaw = 0.7, push = 95000 * 0.12, n = 240, pilot = true } = {}) => {
  const m = flat(), c = aloft(m, newHeli(m, 0, 0, 0, kind), 0, up, 0, yaw), y0 = c.y, i = pilot ? stick({ yaw }) : null, high = (a) => placeOn(c, a)[1], o = { up: 0, side: 0, front: 0, turn: 0, drop: 0, hit: 0 }; shove(m, c, ...placeOn(c, at), push);
  for (let t = 0; t < n; t++) { fly(m, c, i); const side = high([2, 2, 0]) - high([-2, 2, 0]), front = high([0, 2, 2]) - high([0, 2, -2]), deg = (v) => Math.asin(v / 4) * 180 / Math.PI; if (Math.abs(side) > Math.abs(o.up)) o.up = side; o.side = Math.max(o.side, Math.abs(deg(side))); o.front = Math.max(o.front, Math.abs(deg(front))); o.turn = Math.max(o.turn, Math.abs(heading(c) - yaw) * 180 / Math.PI); o.drop = Math.max(o.drop, y0 - c.y); o.hit = Math.max(o.hit, c.hit); }
  return Object.assign(o, { c });
};
test('a rocket knocks it off its level, the struck side up, and it comes level again', () => {
  const left = struck([1.6, 1.8, 0.5]), right = struck([-1.6, 1.8, 0.5]), nose = struck([0, 1.6, 4.5]), tail = struck([0.8, 2, -5.5]), lift = struck([1.6, 1.8, 0.5], { kind: 3 });
  if (process.env.SHOW) for (const [k, q] of Object.entries({ left, right, nose, tail, lift, pod: struck([1.6, 1.8, 0.5], { push: 3600 }) })) console.log(k, ['side', 'front', 'turn', 'drop', 'hit'].map((w) => `${w} ${q[w].toFixed(1)}`).join(', '));
  assert.ok(left.up > 0 && right.up < 0, 'the struck side goes up'); for (const q of [left, right]) assert.ok(q.side > 12 && q.side < 35, `${q.side} degrees`); assert.ok(nose.front > 8 && tail.front > 8); assert.ok(tail.turn > 5, `${tail.turn} degrees off its line`);
  assert.ok(lift.side > 4 && lift.side < left.side * 0.7, 'the heavy one less'); for (const q of [left, right, nose, tail, lift]) { assert.ok(q.drop > 0.3 && q.drop < 3, `${q.drop} m`); assert.ok(level(q.c) > 0.998, 'level again'); near(heading(q.c), 0.7, 0.05, 'back on its line'); assert.equal(q.hit, 0); }
});
test('low over the ground or standing on it, one hit alone never ends it', () => {
  for (const kind of [1, 3]) for (const up of [2.3, 3, 4, 6, 9]) for (const at of [[1.6, 1.8, 0.5], [-1.6, 1.8, 0.5], [0, 1.6, 4.5], [0.8, 2, -5.5], [0, 5, 0], [0, 0.5, 0]]) { const q = struck(at, { kind, up }); assert.ok(q.hit < 4.6, `${kind}, ${up} m up, ${at}: ${q.hit} m/s`); }
  for (const kind of [1, 3]) { const m = flat(), c = newHeli(m, 0, 0, 0.7, kind), x = c.x, y = c.y; go(m, c, 60, null); shove(m, c, ...placeOn(c, [1.6, 1.8, 0.5]), 95000 * 0.12); let least = 1, hit = 0; for (let t = 0; t < 300; t++) { fly(m, c, null); least = Math.min(least, level(c)); hit = Math.max(hit, c.hit); } assert.ok(least < 0.9995, 'it rocks'); assert.ok(level(c) > 0.9999 && c.vx === 0 && c.wx === 0, 'and stands still again'); assert.ok(Math.abs(c.y - y) < 0.05 && Math.abs(c.x - x) < 1.5 && hit < 4.6, `${hit}`); }
});
test('heavy bullets shake it, and never tip it over', () => {
  const m = flat(), c = aloft(m, newHeli(m, 0, 0, 0), 0, 40, 0, 0); let most = 1; for (let t = 0; t < 300; t++) { if (t % 6 === 0) rattle(c, c.x + 1, c.z, 2.4); fly(m, c, stick()); most = Math.min(most, level(c)); } const deg = Math.acos(most) * 180 / Math.PI; assert.ok(deg > 1 && deg < 12, `${deg} degrees`);
  for (let t = 0; t < 40; t++) shove(m, c, c.x + 1, c.y, c.z, 95000 * 0.12); assert.ok([c.wx, c.wy, c.wz].every((v) => Math.abs(v) <= 7));
});
