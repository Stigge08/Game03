import { Motor } from '../server/motor.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blankMap, decodeMap, heightAt } from '../shared/terrain.js';
import { BOX, CAR, CATCH, EXACT, SEATS, asTold, drive, heading, newCar, outside, parked, sit, skids, speedOf, toWorld, upright } from '../shared/car.js';
import { ID } from '../shared/clips.js';
import { CMD, BTN, newSoldier, spawnSoldier, step } from '../shared/sim.js';
import { toBreak, treeAt } from '../shared/trees.js';
import { meet } from '../shared/bullets.js';
import { readCars, readDown, readSelf, writeCars, writeDown, writeSelf } from '../shared/protocol.js';
import { Game } from '../server/game.js';
import { Reader, Writer } from '../fieldkit/wire/codec.js';

const flat = () => { const m = blankMap(1024); m.meta.course = null; m.meta.spawn = { x: 0, z: 0 }; return m; }, valley = decodeMap(readFileSync(new URL('./maps/valley.g3map', import.meta.url)));
const idle = { seq: 0, mx: 0, mz: 0, yaw: 0, pitch: 0, buttons: 0, cmd: 0 }, near = (a, b, e, what) => assert.ok(Math.abs(a - b) <= e, `${what}: ${a}, not ${b}`), go = (m, c, n, i) => { for (let t = 0; t < n; t++) drive(m, c, typeof i === 'function' ? i(t) : i); };
test('the car is the one in the assets', () => {
  const m = JSON.parse(readFileSync(new URL('../assets/vehicles/patrol_generic/manifest.json', import.meta.url))), v = m.vehicle, all = JSON.stringify(m);
  assert.equal(CAR.wheelbase, v.wheelbase); v.wheels.forEach((w, i) => { assert.deepEqual(CAR.wheels[i], w.centre); assert.equal(CAR.r, w.radius); }); assert.equal(CAR.bump, v.suspension.bump); assert.equal(CAR.droop, v.suspension.droop); near(CAR.steerMax * 180 / Math.PI, v.suspension.steerMaxDeg, 1e-6, 'steering');
  assert.ok(Math.abs(BOX.front - v.bounds.fwd[1]) < 0.02 && Math.abs(BOX.back - v.bounds.fwd[0]) < 0.02); assert.ok(all.includes(`${CAR.mass}`), 'its mass'); assert.equal(SEATS.length, 5);
});
test('it stands still, pulls away, turns the way it is steered, stops, and rests again', () => {
  const m = flat(), c = newCar(m, 0, -300, 0); go(m, c, 200, null); near(c.y, CAR.cog, 0.01, 'height at rest'); assert.ok(c.still >= 30); const x = c.x; go(m, c, 60, null); assert.equal(c.x, x);
  go(m, c, 480, { mx: 0, mz: 1 }); assert.ok(speedOf(c) > 15 && speedOf(c) < CAR.top, `${speedOf(c)} m/s after 8 s`); near(c.x, 0, 0.1, 'goes straight'); const z = c.z, v = speedOf(c); let n = 0; while (speedOf(c) > 0.5 && n++ < 600) drive(m, c, { mx: 0, mz: -1 }); assert.ok(c.z - z < v * v / 17 && c.z - z > v * v / 25, `stops in ${c.z - z} m from ${v}`);
  go(m, c, 200, null); assert.equal(speedOf(c), 0); go(m, c, 150, { mx: 0, mz: -1 }); assert.ok(speedOf(c) < -2, 'and backs up'); const a = newCar(m, 0, 0, 0), b = newCar(m, 0, 0, 0); go(m, a, 180, { mx: 1, mz: 0.6 }); go(m, b, 180, { mx: -1, mz: 0.6 }); near(a.x, -b.x, 0.05, 'the same to both sides'); const s = newSoldier(); step(m, s, { ...idle, mx: 1 }); for (let t = 0; t < 30; t++) step(m, s, { ...idle, mx: 1 }); assert.equal(Math.sign(a.x), Math.sign(s.x), 'right is right, walking or driving');
});
test('it turns sharply, brakes in a turn without spinning, slides on the handbrake and can be caught again', () => {
  const m = flat(), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), at = (v) => { const c = newCar(m, 0, 0, 0); c.vz = v; for (let i = 0; i < 4; i++) c[`o${i}`] = v / CAR.r; return c; }, slip = (c) => Math.abs(wrap(Math.atan2(c.vx, c.vz) - heading(c))) * 180 / Math.PI, keep = (c, v, more) => ({ mx: 1, mz: Math.max(-1, Math.min(1, (v - speedOf(c)) * 1.5)), ...more });
  for (const [v, r] of [[7, 6.5], [14, 22], [20, 45]]) { const c = at(v); let w = 0; for (let t = 0; t < 300; t++) { drive(m, c, keep(c, v)); if (t >= 240) w += Math.abs(c.wy) / 60; } assert.ok(Math.hypot(c.vx, c.vz) / w < r, `turns in ${Math.hypot(c.vx, c.vz) / w} m at ${v} m/s`); assert.ok(skids(c) < 0.3, 'an ordinary turn is no skid'); }
  for (const v of [14, 20, 28]) { const c = at(v); let most = 0; while (speedOf(c) > 2) { drive(m, c, { mx: 1, mz: -1 }); most = Math.max(most, slip(c)); } assert.ok(most < 35, `spins to ${most} degrees braking from ${v}`); }
  for (const v of [12, 16, 22]) { const c = at(v), free = at(v); let most = 0; for (let t = 0; t < 30; t++) { drive(m, c, { mx: 1, mz: 1, hand: true }); drive(m, free, { mx: 1, mz: 1 }); } const swung = Math.abs(heading(c)) * 180 / Math.PI; assert.ok(swung > Math.abs(heading(free)) * 180 / Math.PI + 8 && skids(c) > 0.5, `the handbrake swings it ${swung}`); let t = 0; for (; t < 180 && (slip(c) > 5 || Math.abs(c.wy) > 0.3); t++) { drive(m, c, { mx: 0, mz: 1 }); most = Math.max(most, slip(c)); } assert.ok(most < 75 && t < 180, `caught after ${t} ticks, ${most} degrees at most`); }
});
test('hard driving on level and sloping ground never puts it on its roof', () => {
  for (const g of [0, 0.35, 0.5]) { const m = flat(); for (let j = 0; j < m.n; j++) for (let i = 0; i < m.n; i++) m.h[j * m.n + i] = i * m.size / (m.n - 1) * g; for (const v of [10, 18, 28]) for (const P of [9999, 50, 28]) for (const hand of [false, true]) { const c = newCar(m, 0, -200, 0); c.vz = v; for (let t = 0; t < 420; t++) { drive(m, c, { mx: Math.floor(t / P) % 2 ? -1 : 1, mz: 1, hand: hand && t % 90 < 35 }); assert.ok(upright(c), `over at ${v} m/s, slope ${g}, ${P}, ${hand}`); } } }
});
const hill = (deg, foot = false) => { const m = flat(), g = Math.tan(deg * Math.PI / 180); for (let j = 0; j < m.n; j++) for (let i = 0; i < m.n; i++) m.h[j * m.n + i] = (foot ? Math.max(0, j * 2 - 512) : j * 2) * g; return m; };
test('it starts uphill from standstill: ahead, backwards and aslant, with wheels in the air, but not where a soldier can\'t walk', () => {
  const up = (m, yaw, mz, n = 240) => { const c = newCar(m, 1, 1, yaw); go(m, c, 60, null); const y = c.y; go(m, c, n, { mx: 0, mz }); assert.ok(upright(c)); return c.y - y; };
  for (const [yaw, mz] of [[0, 1], [Math.PI, -1], [Math.PI / 4, 1], [-Math.PI / 6, 1]]) for (const d of [15, 25, 35]) assert.ok(up(hill(d), yaw, mz) > 2, `${d} degrees, turned ${yaw}, ${mz}`); for (const [yaw, mz] of [[0, 1], [Math.PI, -1], [Math.PI / 4, 1]]) assert.ok(up(hill(50), yaw, mz) < 0.5, `crawls up 50 degrees, turned ${yaw}`);
  const m = hill(25); for (let j = 0; j < m.n; j++) for (let i = 0; i < m.n; i++) if (((i >> 1) + (j >> 1)) % 2) m.h[j * m.n + i] += 0.5; const c = newCar(m, 1, 1, 0); go(m, c, 60, null); const z = c.z; let hung = 0; for (let t = 0; t < 300; t++) { drive(m, c, { mx: 0, mz: 1 }); if (c.load.some((l) => l < 100)) hung++; } assert.ok(hung > 60 && c.z - z > 12, `${c.z - z} m, a wheel in the air for ${hung} ticks`);
});
test('a little quicker off the line, no faster in the end; it stays where it is left on a slope; a cliff stops it, on its wheels', () => {
  const m = flat(), c = newCar(m, 0, -480, 0); let t = 0, top = 0; while (speedOf(c) < 50 / 3.6 && t < 600) { drive(m, c, { mx: 0, mz: 1 }); t++; } assert.ok(t > 150 && t < 200, `50 km/h after ${t} ticks`); while (c.z < 460) { drive(m, c, { mx: 0, mz: 1 }); top = Math.max(top, speedOf(c)); } assert.ok(top > 28 && top < CAR.top, `${top} m/s`);
  for (const d of [15, 25, 35]) { const h = hill(d), a = newCar(h, 0, 0, 0); go(h, a, 200, { mx: 0, mz: 1 }); go(h, a, 480, { mx: 0, mz: 0 }); const z = a.z; go(h, a, 300, null); near(a.z, z, 0.1, `left on ${d} degrees`); }
  for (const v of [10, 20]) for (const d of [50, 60]) { const h = hill(d, true), a = newCar(h, 0, -6, 0); a.vz = v; let top = 0; for (let t = 0; t < 600; t++) { drive(h, a, { mx: 0, mz: 1 }); top = Math.max(top, a.y - CAR.cog); assert.ok(upright(a), `over at ${d} degrees, ${v} m/s`); } assert.ok(top < v * v / 19.6 + 2 && a.y - CAR.cog < 3, `up ${top} m, ends at ${a.y}`); }
});
test('rough land, woods and the edge: it never falls through, flies off or gets stuck in numbers', () => {
  const T = valley.trees; let over = 0; for (let k = 0; k < 24; k++) { const c = newCar(valley, 0, -40, k * 0.7); for (let i = 0; i < 900; i++) { drive(valley, c, { mx: Math.sin(i / 70 + k) * 0.8, mz: 1, hand: false }); assert.ok(EXACT.every((q) => Number.isFinite(c[q]))); assert.ok(c.y > heightAt(valley, c.x, c.z) - 0.4, 'under the ground'); assert.ok(Math.hypot(c.vx, c.vy, c.vz) < 45); } if (!upright(c)) over++; } valley.trees.down.clear(); assert.ok(over <= 3, `${over} of 24 on the roof`);
  let k = 0; while (Math.abs(heightAt(valley, T.x[k], T.z[k] - 15) - T.y[k]) > 1.5 || T.r[k] < 0.27) k++; const c = newCar(valley, T.x[k], T.z[k] - 14, 0); let hit = 0; for (let i = 0; i < 300; i++) { drive(valley, c, { mx: 0, mz: 1 }); hit = Math.max(hit, c.hit); } assert.ok(hit > 3, `met the tree at ${hit} m/s`); assert.ok(Math.hypot(c.x - T.x[k], c.z - T.z[k]) > 1, 'a tree inside the car');
  const edge = newCar(flat(), 480, 0, Math.PI / 2), m = flat(); go(m, edge, 900, { mx: 0, mz: 1 }); assert.ok(edge.x < 512);
});
test('a car takes a young tree with it and rolls on over the trunk; slowly, or at a big one, it stops; fifty tonnes would not', () => {
  const m = flat(), T = (m.trees = { n: 1, x: [0.4], y: [0], z: [0], scale: [0.75], turn: [0], kind: [0], r: [0.16], down: new Map(), w: 128, cells: new Map([[64 * 128 + 64, [0]], [63 * 128 + 64, [0]]]) }), at = (v, r) => { T.down.clear(); T.r[0] = r; const c = newCar(m, 0, -6, 0); c.vz = v; let up = 0, hit = 0; for (let t = 0; t < 150; t++) { drive(m, c, { mx: 0, mz: v < 3 ? 0.05 : 0.4 }); up = Math.max(up, Math.abs(c.y - CAR.cog)); hit = Math.max(hit, c.hit); } return { c, up, hit }; };
  const young = at(12, 0.16); assert.equal(T.down.size, 1); assert.ok(speedOf(young.c) > 6 && young.c.z > 8, `rolls on: ${speedOf(young.c)} m/s at ${young.c.z}`); assert.ok(young.up > 0.03, `feels the trunk: ${young.up}`); assert.ok(young.hit > 1); assert.ok(Math.sin(T.down.get(0) / 128 * Math.PI) > 0 && Math.cos(T.down.get(0) / 128 * Math.PI) > 0, 'falls ahead, to the side it was hit on');
  at(3, 0.16); assert.equal(T.down.size, 0); const big = at(12, 0.27); assert.equal(T.down.size, 0); assert.ok(big.c.z < -2, 'stopped'); assert.ok(50000 * 4 > toBreak(T, 0) * 0.99 || T.r[0] > 0.3); assert.ok([...valley.trees.r].filter((r) => 50000 * 3.5 > 6.6e6 * r ** 3).length / valley.trees.n > 0.95, 'a tank takes most of them');
  const w = new Writer(64); T.down.set(0, 200); writeDown(w, T); assert.deepEqual(readDown(new Reader(w.bytes())), new Map([[0, 200]])); assert.equal(treeAt(m, 0.4, 0, 0.3), false); T.down.clear(); assert.equal(treeAt(m, 0.4, 0, 0.3), true);
});
test('where they are parked is dry, level and free of trees', () => { const all = parked(valley); assert.equal(all.length, 4); for (const c of all) { assert.ok(upright(c)); go(valley, c, 300, null); assert.ok(Math.hypot(c.x - c.home.x, c.z - c.home.z) < 0.5, 'rolls away'); } });
function match(x = 10, z = 0) { const g = new Game({ hash: 'x', map: flat() }), m = g.current.map; m.cars.splice(0, 9, Object.assign(newCar(m, x, z, 0), { idle: 0, alone: 0 })); const add = (n, x, z) => { const p = g.add(n, null); g.spawn(p, { x, z }); p.s.x = x; p.s.z = z; p.safeTill = 0; return p; }, tick = (n, f = () => ({})) => { for (let t = 0; t < n; t++) { for (const p of g.players.values()) { if (p.s.ride && !p.s.seat) m.cars[0].idle = 0; step(m, p.s, { ...idle, ...f(p, t) }); } g.update(); } }; m.cars[0].box = asTold(m.cars[0]); return { g, m, c: m.cars[0], add, tick }; }
test('getting in, changing seats, driving off with company, getting out at speed and from the parked driver door', () => {
  const { c, add, tick } = match(), a = add('A', 11.7, 0.3), b = add('B', 8.2, 0.3); const use = (who) => tick(1, (p) => (p === who ? { cmd: CMD.USE } : {}));
  use(a); assert.equal(a.s.ride, 1); assert.equal(a.s.seat, 0); assert.equal(c.seats[0], a.id); assert.equal(a.s.act, ID.vehicle_enter_driver); assert.ok(outside(a.s) && a.s.x > c.x + 1.7, 'first beside the car'); use(b); assert.equal(b.s.seat, 1); assert.ok(outside(b.s) && b.s.x < c.x - 1.5, 'hops in from where he stands'); tick(100); assert.equal(b.s.act, 0); assert.equal(outside(b.s), null); tick(1, (p) => (p === b ? { cmd: CMD.SEAT } : {})); assert.equal(b.s.seat, 1, 'the wheel is taken'); tick(1, (p) => (p === b ? { cmd: CMD.SEAT + 4 } : {})); assert.equal(b.s.seat, 4); assert.equal(c.seats[1], 0); assert.equal(speedOf(c), 0); tick(40); assert.equal(a.s.act, 0); assert.equal(outside(a.s), null);
  tick(240, (p) => (p === a ? { mz: 1 } : { mz: -1 })); assert.ok(speedOf(c) > 9); assert.ok(Math.hypot(b.s.x - c.x, b.s.z - c.z) < 1.5, 'left behind'); const v = c.vz; use(b); assert.equal(b.s.ride, 0); assert.equal(c.seats[4], 0);
  assert.ok(!b.s.grounded); assert.ok(b.s.vz > v - 1, 'keeps the car’s momentum'); let n = 0; while (speedOf(c) > 1 && n++ < 400) tick(1, (p) => (p === a ? { mz: -1 } : {}));
  while (Math.abs(speedOf(c)) > 0.5) tick(1); use(a); assert.equal(a.s.ride, 1); assert.equal(a.s.act, ID.vehicle_exit_driver); tick(110); assert.equal(a.s.ride, 0); assert.equal(a.s.act, 0); assert.equal(c.seats[0], 0); assert.ok(Math.hypot(a.s.x - c.x, a.s.z - c.z) > 2); tick(30); assert.ok(Math.abs(a.s.y) < 0.05);
});
// a car rolling at v past (or away from) someone, all of one side
const rolls = (v, x, z, m = match(), more = {}) => { const { c, add } = m, s = add('S', c.x + x, c.z + z); s.s.vz = Math.min(v, 5); Object.assign(c, { vz: v, still: 0, ...more }); for (let i = 0; i < 4; i++) c[`o${i}`] = v / CAR.r; return { ...m, s }; };
test('a rolling car can be caught, from either side and from behind, and he goes with it, never through it', () => {
  for (const [v, x, z, side] of [[3, 2.4, 0, 1], [7.3, 2.6, -1, 1], [7.3, -2.6, 0.5, -1], [5, 0.3, -4, 1], [6, -1.2, -4.3, -1]]) {
    const { c, s, tick } = rolls(v, x, z); tick(1, () => ({ cmd: CMD.USE })); assert.equal(s.s.ride, 1, `at ${v} from ${x} ${z}`); assert.equal(s.s.seat, 0); let last = null, n = 0;
    while (s.s.act && n++ < 200) { const a = (s.s.x - c.x), d = s.s.z - c.z; if (outside(s.s)) { if (last) assert.ok(Math.hypot(a - last[0], d - last[1]) < 0.3, `jumps ${Math.hypot(a - last[0], d - last[1])}`); assert.ok(Math.abs(a) > BOX.side - 0.02 || d < BOX.back + 0.1, `through the car: ${a} ${d}`); assert.ok(!last || Math.sign(a) === side); last = [a, d]; } tick(1); }
    assert.ok(n > 60 && n < 110, `${n} ticks`); assert.ok(speedOf(c) > v * 0.6, `the car lost its speed: ${speedOf(c)}`); near(s.s.x, toWorld(c, SEATS[0].at)[0], 0.02, 'at the wheel'); tick(60, () => ({ mz: 1 })); assert.ok(speedOf(c) > v * 0.8, 'and drives');
  }
});
test('not one that goes too fast, comes at him, or is theirs; asked for a little early, he gets it as it passes', () => {
  for (const [v, x, z, more] of [[CATCH + 0.6, 2.2, 0], [6, 0, 4.2], [5, 2, 0, { hp: 0 }]]) { const { s, tick } = rolls(v, x, z, match(), more); tick(1, () => ({ cmd: CMD.USE })); assert.equal(s.s.ride, 0, `at ${v} from ${x} ${z}`); }
  const e = rolls(4, 2.2, 0); e.s.s.team = 1; e.c.seats[0] = 99; e.m.teamOf = (id) => (id === 99 ? 2 : 1); e.tick(1, () => ({ cmd: CMD.USE })); assert.equal(e.s.s.ride, 0, 'theirs');
  const p = rolls(6, 2.2, 4.5); p.s.s.vz = 0; p.tick(1, () => ({ cmd: CMD.USE })); assert.equal(p.s.s.ride, 0); let n = 0; while (!p.s.s.ride && n++ < 40) p.tick(1); assert.equal(p.s.s.ride, 1, 'as it passes'); const late = rolls(6, 2.2, 14); late.s.s.vz = 0; late.tick(1, () => ({ cmd: CMD.USE })); late.tick(150); assert.equal(late.s.s.ride, 0, 'long after');
});
test('he comes off a car that tips over under him, on his own side and unhurt; both ends count the hop alike', () => {
  const { c, s, tick } = rolls(6, 2.4, 0); tick(1, () => ({ cmd: CMD.USE })); tick(12); assert.equal(s.s.ride, 1); Object.assign(c, { qx: 0, qy: 0, qz: 0.9, qw: Math.sqrt(1 - 0.81), wz: 0 }); tick(2); assert.equal(s.s.ride, 0); assert.equal(c.seats[0], 0); assert.equal(s.s.hp, 100); assert.ok(s.s.x > c.x); assert.equal(s.s.act, 0);
  const q = rolls(6, 2.4, 0); q.tick(1, () => ({ cmd: CMD.USE })); q.tick(5); q.s.car = q.c; const w = new Writer(600); writeSelf(w, q.s); const o = readSelf(new Reader(w.bytes())), n = flat(); n.cars = [{ ...q.c, seats: [...q.c.seats], load: [...q.c.load] }]; Object.assign(n.cars[0], o.car); const t = Object.assign(newSoldier(), o.s, { id: q.s.id });
  for (let i = 0; i < 90; i++) { q.c.idle = 0; step(q.m, q.s.s, idle); step(n, t, idle); near(t.x, q.s.s.x, 1e-3, `x at ${i}`); near(t.z, q.s.s.z, 1e-3, `z at ${i}`); assert.equal(t.actT, q.s.s.actT); } assert.equal(t.act, 0);
});
test('the browser foresees the car exactly, from the numbers it is sent', () => {
  const { m, c, add, tick } = match(), a = add('A', 11.7, 0.3); tick(1, () => ({ cmd: CMD.USE })); tick(140); tick(100, () => ({ mz: 1, mx: 0.4 }));
  a.car = c; const w = new Writer(600); writeSelf(w, a); const o = readSelf(new Reader(w.bytes())), n = flat(); const w2 = new Writer(600); writeCars(w2, m.cars); n.cars = readCars(new Reader(w2.bytes())); near(n.cars[0].x, c.x, 0.02, 'as told'); near(heading(n.cars[0]), heading(c), 0.001, 'heading'); assert.deepEqual(n.cars[0].seats, c.seats);
  Object.assign(n.cars[0], o.car); const s = Object.assign(newSoldier(), o.s, { id: a.id }), press = (t) => ({ ...idle, mz: 1, mx: Math.sin(t / 9), buttons: t > 40 ? BTN.JUMP : 0 }); for (let t = 0; t < 60; t++) { m.cars[0].idle = 0; step(m, a.s, press(t)); step(n, s, press(t)); } for (const k of EXACT) near(n.cars[0][k], c[k], 1e-3, k); near(s.x, a.s.x, 1e-3, 'the driver');
});
test('it stops bullets and shoulders, and running someone over hurts', () => {
  const { m, c, add, tick } = match(0, 0), h = meet(m, -6, 0.9, 0.8, 6, 0.9, 0.8); assert.equal(h.what, 'metal'); near(h.x, -BOX.side, 0.12, 'at its side'); assert.equal(meet(m, -6, 4, 0, 6, 4, 0), null);
  const s = newSoldier(); spawnSoldier(s, m, [0, 0], { x: -5, z: 0.4 }); for (let t = 0; t < 200; t++) step(m, s, { ...idle, yaw: Math.PI / 2, mz: 1 }); assert.ok(s.x < -BOX.side - 0.2 || Math.abs(s.z) > 2.6, `walked in: ${s.x} ${s.z}`);
  const a = add('A', 1.75, 0.3), b = add('B', 0, 22); tick(1, (p) => (p === a ? { cmd: CMD.USE } : {})); assert.equal(a.s.ride, 1); tick(140); tick(260, (p) => (p === a ? { mz: 1 } : {})); assert.ok(b.s.hp < 100 || !b.alive, 'untouched'); assert.ok(c.z > 25);
  const [x, , z] = toWorld(c, SEATS[0].at); near(a.s.x, x, 0.05, 'the driver'); near(a.s.z, z, 0.6, 'the driver');
});

test('humans can take a bot’s seat by number or by cycling, but cannot take another human’s', () => {
  const { c, m, add } = match(), human = add('Human', 10, 0), other = add('Other', 10, 0), bot = add('Bot', 10, 0);
  bot.bot = {};
  sit(m, human.s, { car: 1, seat: 4 });
  sit(m, other.s, { car: 1, seat: 1 });
  sit(m, bot.s, { car: 1, seat: 0 });
  step(m, human.s, { ...idle, cmd: CMD.NEXT_SEAT });
  assert.deepEqual(c.seats, [human.id, other.id, 0, 0, bot.id]);
  assert.equal(bot.s.seat, 4);
  step(m, human.s, { ...idle, cmd: CMD.SEAT + 1 });
  assert.equal(human.s.seat, 0);
  step(m, bot.s, { ...idle, cmd: CMD.SEAT });
  assert.equal(bot.s.seat, 4);
  step(m, human.s, { ...idle, cmd: CMD.SEAT + 4 });
  assert.equal(bot.s.seat, 0);
  assert.equal(human.s.seat, 4);
  const w = new Writer(128);
  assert.equal(readCars(new Reader(writeCars(w, [c], m.isBot).bytes()))[0].botSeats, 1);
});

test('the driver can bail while reversing quickly and the car keeps rolling', () => {
  const { c, m, add } = match(), human = add('Human', 10, 0);
  sit(m, human.s, { car: 1, seat: 0 });
  c.vz = -12;
  step(m, human.s, { ...idle, cmd: CMD.USE });
  assert.equal(c.seats[0], 0);
  assert.equal(human.s.ride, 0);
  assert.equal(human.s.vz, -12);
  assert.equal(c.vz, -12);
  assert.ok(Math.abs(human.s.x - c.x) > BOX.side);
});

import { seatFor, seatsOf } from '../shared/car.js';
import { newTank } from '../shared/tank.js';
import { newHeli } from '../shared/heli.js';

test('boarding humans take the controls and bots move or exit when full', () => {
  for (const kind of [0,1,2,3]) for (const full of [false,true]) {
    const {m,add}=match();
    const c=m.cars[0]=kind===0 ? newCar(m,10,0,0) : kind===2 ? newTank(m,10,0,0) : newHeli(m,10,0,0,kind);
    const human=add('Human',12,kind===3 ? 6.2 : kind===1 ? 2 : 0), bot=add('Driver',10,0);
    bot.bot={};
    sit(m,bot.s,{car:1,seat:0});
    if (full) for(let k=1;k<seatsOf(c).length;k++) sit(m,add('Passenger'+k,10,0).s,{car:1,seat:k});
    const others=c.seats.slice(1);
    assert.deepEqual(seatFor(m,human.s),{car:1,seat:0},'kind '+kind);
    step(m,human.s,{...idle,cmd:CMD.USE});
    assert.equal(c.seats[0],human.id);
    assert.equal(human.s.ride,1);
    assert.equal(bot.s.ride,full ? 0 : 1);
    if(full) {
      assert.deepEqual(c.seats.slice(1),others);
      assert.ok(bot.bot.noCar>0);
      assert.equal(seatFor(m,add('Late',human.s.x,human.s.z).s),null);
    } else assert.equal(c.seats[bot.s.seat],bot.id);
  }
});

test('a human driver stays in control when a full car yields a passenger seat', () => {
  const {m,c,add}=match();
  const driver=add('Human',10,0), rider=add('Boarding',12,0);
  sit(m,driver.s,{car:1,seat:0});
  const bots=SEATS.slice(1).map((_,k)=>{
    const p=add('Passenger'+k,10,0);
    p.bot={};
    sit(m,p.s,{car:1,seat:k+1});
    return p;
  });
  const teammate=add('Another bot',12,0);
  teammate.bot={};
  assert.equal(seatFor(m,teammate.s),null);
  step(m,rider.s,{...idle,cmd:CMD.USE});
  assert.equal(c.seats[0],driver.id);
  assert.equal(c.seats[rider.s.seat],rider.id);
  assert.equal(bots.filter(p=>!p.s.ride).length,1);
});

test('drivers pass a parked car on clear ground, hold their line and brake when boxed in', () => {
  const map = blankMap(512);
  for (const make of [newCar, newTank]) {
    const c = make(map, 0, 0, 0), front = newCar(map, 0, 15, 0);
    map.cars = [c, front];
    const motor = new Motor({ current: { map } }, {}, () => 0.5);
    motor.map = map;
    motor.nav = { free: () => true };
    const state = {}, route = [0, 20];
    const pass = motor.traffic(c, state, route, 6);
    assert.ok(Math.abs(pass.w[0]) >= 5);
    c.x = pass.w[0];
    c.z = 14;
    assert.equal(motor.traffic(c, state, route, 6).w[0], c.x);
    c.z = 23;
    assert.equal(motor.traffic(c, state, route, 6).w, route);
    c.x = 0;
    c.z = 8;
    map.cars.push(newCar(map, -5, 15, 0), newCar(map, 5, 15, 0));
    assert.equal(motor.traffic(c, state, route, 6).limit, 0);
  }
});

test('a bot at road speed clears a parked car or stops short without shoving it', () => {
  for (const free of [true, false]) {
    const map = blankMap(512), c = newCar(map, 0, 0, 0), front = newCar(map, 0, 45, 0);
    map.cars = [c, front];
    const game = { current: { map }, players: new Map() };
    const battle = { squads: { guide: () => null }, bots: { engineers: { leaves: () => false } } };
    const motor = new Motor(game, battle, () => 0.5);
    motor.map = map;
    motor.ways = [1];
    motor.left = () => 100;
    motor.ahead = () => [0, c.z + 15];
    motor.nav = { free: () => free };
    const p = { s: { ride: 1, seat: 0 }, bot: { in: { since: 0, flag: 0, tries: 0, back: 0 } } };
    for (let t = 500; t < 1400 && c.z < 70; t++) {
      const i = motor.aboard(p, t);
      drive(map, c, { ...i, hand: !!(i.buttons & BTN.JUMP) });
      assert.equal(Math.hypot(front.vx, front.vz), 0);
    }
    if (free) assert.ok(c.z >= 70);
    else assert.ok(c.z > 30 && c.z < 39 && Math.abs(speedOf(c)) < 0.1);
  }
});

test('cars and tanks choose a stable flank off the road or keep the direct route', () => {
  const map = blankMap(512), flag = { x: 0, z: 80 }, direct = [0, 15];
  map.meta.roads = [[3, 0, 0, 0, 90]];
  map.cars = [newCar(map, 0, 0, 0), newTank(map, 0, 0, 0)];
  let roll = 0;
  const motor = new Motor({ current: { map } }, { flags: [flag], all: [flag] }, () => roll);
  motor.open();
  for (const c of map.cars) {
    roll = 0.2;
    assert.equal(motor.flank(c, { flag: 0 }, direct), direct);
    const state = { flag: 0 };
    roll = 0.6;
    const left = motor.flank(c, state, direct);
    assert.ok(left[0] < -20);
    roll = 0.9;
    assert.equal(motor.flank(c, state, direct), left);
    assert.ok(motor.flank(c, { flag: 0 }, direct)[0] > 20);
    assert.equal(motor.flank(c, { flag: 0, home: true }, direct), direct);
    state.tries = 1;
    assert.equal(motor.flank(c, state, direct), direct);
  }
  map.meta.roads.push([3, 30, 0, 30, 90]);
  assert.ok(motor.flank(map.cars[0], { flag: 0 }, direct)[0] < -20);
  motor.nav.free = () => false;
  assert.equal(motor.flank(map.cars[0], { flag: 0 }, direct), direct);
});
