import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blankMap, decodeMap, heightAt } from '../shared/terrain.js';
import { GUNS } from '../shared/weapons.js';
import { lands, toHit } from '../public/js/tankhud.js';
import { asTold, boxOf, carHit, drive, heading, newCar, seatFor, shellHit, sit, speedOf, toWorld, upright } from '../shared/car.js';
import { CANNON, EXACT, HATCH, OFF, SEATS, TANK, LID, angles, hatchAim, muzzle, newTank, onHull, weak, aimsAt, breech } from '../shared/tank.js';
import { aloft, newHeli } from '../shared/heli.js';
import { BTN, CMD, newSoldier, spawnSoldier, step } from '../shared/sim.js';
import { BOOM } from '../shared/blast.js';
import { fly } from '../shared/bullets.js';
import { near as treesNear, plant } from '../shared/trees.js';
import { WOOD, army } from '../shared/houses.js';
import { trespass } from '../shared/battle.js';
import { readCars, readSelf, writeCars, writeSelf } from '../shared/protocol.js';
import { Reader, Writer } from '../fieldkit/wire/codec.js';
import { Game } from '../server/game.js';

const RAD = Math.PI / 180, near = (a, b, e, what) => assert.ok(Math.abs(a - b) <= e, `${what}: ${a}, not ${b}`);
const flat = () => { const m = blankMap(1024); m.meta.course = null; m.meta.spawn = { x: 0, z: 0 }; m.cars = []; return m; }, valley = () => { const m = decodeMap(readFileSync(new URL('../maps/official/valley.g3map', import.meta.url))); m.cars = []; if (!m.trees) plant(m); return m; };
const go = (m, c, n, i, each) => { for (let t = 0; t < n; t++) { drive(m, c, i); each?.(t); } return c; }, idle = { seq: 0, mx: 0, mz: 0, yaw: 0, pitch: 0, buttons: 0, cmd: 0 };
const man = (id, team = 0) => { const s = newSoldier(); s.id = id; s.team = team; return s; };

test('the tank is the one in the assets', () => {
  const m = JSON.parse(readFileSync(new URL('../assets/vehicles/tank_generic/manifest.json', import.meta.url))), v = m.vehicle; assert.equal(TANK.mass, v.tuning.massKg); assert.equal(TANK.cog, v.tuning.cogUp);
});
test('it stands still, is slow to start, reaches its speed, stops and turns on the spot', () => {
  const m = flat(), c = newTank(m, 0, 0, 0), y0 = c.y; go(m, c, 300, null); near(c.y, y0, 0.02, 'height'); assert.ok(c.still >= 30); go(m, c, 60, { mx: 0, mz: 1 }); assert.ok(speedOf(c) > 1.5 && speedOf(c) < 4, `after a second ${speedOf(c)}`); go(m, c, 900, { mx: 0, mz: 1 }); near(speedOf(c), TANK.top, 2.5, 'top'); near(c.x, 0, 0.01, 'straight');
  let n = 0; while (speedOf(c) > 0.05 && n++ < 900) drive(m, c, { mx: 0, mz: -1 }); assert.ok(n > 60 && n < 200, `braked in ${n}`); go(m, c, 90, { mx: 0, mz: 0 }); const x = c.x, z = c.z, h = heading(c); go(m, c, 90, { mx: 1, mz: 0 }); assert.ok(h - heading(c) > 0.6, 'right is right'); near(Math.hypot(c.x - x, c.z - z), 0, 0.1, 'on the spot');
  go(m, c, 400, { mx: 0, mz: -1 }); near(speedOf(c), -TANK.back, 1, 'backwards');
});
test('on the valley it drives without leaping or going mad, and climbs what a car cannot', () => {
  const m = valley(); for (const [x, z, yaw] of [[60, 60, 0], [0, 118, 2], [121, 4, 4], [-60, -8, 1]]) { const c = newTank(m, x, z, yaw); let worst = 0; go(m, c, 1500, { mx: 0.15, mz: 1 }, () => { const P = angles(c); worst = Math.max(worst, Math.abs(P.nose), Math.abs(P.lean)); assert.ok(upright(c) && c.y - TANK.cog > heightAt(m, c.x, c.z) - 1.2, `sunk at ${c.x} ${c.z}`); }); assert.ok(worst < 1.05, `leans ${worst}`); }
  const hill = (deg) => { const q = flat(), k = Math.tan(deg * RAD); for (let j = 0; j < q.n; j++) for (let i = 0; i < q.n; i++) q.h[j * q.n + i] = j * 2 * k; return q; }; for (const deg of [20, 35, 43]) { const q = hill(deg), c = newTank(q, 0, 0, 0); go(q, c, 240, null); near(c.z, 0, 0.3, `parked on ${deg} degrees`); go(q, c, 420, { mx: 0, mz: 1 }); assert.ok(c.z > 6, `${deg} degrees: ${c.z} m`); } const q = hill(56), c = newTank(q, 0, 0, 0); go(q, c, 420, { mx: 0, mz: 1 }); assert.ok(c.z < 3, `nor up a wall: ${c.z}`);
});
test('trees fall before it, and a car gives way', () => {
  const m = valley(), T = m.trees; let k = 0; while (T.r[k] < 0.24 || Math.abs(T.x[k]) > 350 || Math.abs(T.z[k]) > 350) k++; const c = newTank(m, T.x[k], T.z[k] - 13, 0); T.down.clear(); go(m, c, 400, { mx: 0, mz: 1 }); assert.ok(T.down.has(k), `a trunk of ${T.r[k]} stands at ${c.z - T.z[k]}`);
  const f = flat(), t = newTank(f, 0, 0, 0), car = newCar(f, 0, 9, Math.PI / 2); f.cars = [t, car]; go(f, t, 240, { mx: 0, mz: 1 }, () => { drive(f, car, null); car.box = boxOf(car); }); assert.ok(car.z > 12 && speedOf(t) > 2, `car at ${car.z}, tank ${speedOf(t)} m/s`);
});
test('three seats; the driver has the gun until there is a gunner', () => {
  const m = flat(), c = newTank(m, 0, 0, 0); m.cars = [c]; const [a, b, d] = [1, 2, 3].map((id) => { const s = man(id); spawnSoldier(s, m); s.x = 2.6; s.z = 1; s.weapon = 1; return s; }), use = { ...idle, cmd: CMD.USE }; assert.equal(seatFor(m, a)?.seat, 0);
  step(m, a, use); const shots = []; for (let t = 0; t < 400; t++) step(m, a, { ...idle, yaw: 1, buttons: BTN.FIRE }, (q) => shots.push(q)); assert.equal(shots.length, 2, 'one shot each four seconds'); near(Math.atan2(shots[1].vx, shots[1].vz), 1, 0.02, 'where he looks'); near(c.gy, 1, 0.1, 'turret');
  step(m, b, use); step(m, d, use); assert.deepEqual([a.seat, b.seat, d.seat, b.weapon, d.weapon], [0, 1, 2, CANNON, HATCH]); const n = shots.length; c.load = 0; for (let t = 0; t < 300; t++) { step(m, a, { ...idle, yaw: -1, buttons: BTN.FIRE }, (q) => shots.push(q)); step(m, b, { ...idle, yaw: 2 }); } assert.equal(shots.length, n, 'the driver no longer'); near(b.aimYaw, 2, 0.02, 'the gunner aims');
  c.load = 200; for (let t = 0; t < 30; t++) step(m, b, { ...idle, yaw: 2, buttons: BTN.FIRE }, (q) => shots.push(q)); const mg = []; for (let t = 0; t < 30; t++) step(m, d, { ...idle, yaw: 1, pitch: 0.1, buttons: BTN.FIRE }, (q) => mg.push(q)); assert.equal(mg.length, 5); near(Math.atan2(mg[0].vx, mg[0].vz), 1, 0.03, 'the machine gun'); step(m, d, use); assert.equal(d.ride, 0); assert.ok(Math.abs(d.x) > 1.9 || Math.abs(d.z) > 3.8, 'out beside it');
});
test('the turret turns slowly, holds its line, and can only be lowered so far', () => {
  const m = flat(), c = newTank(m, 0, 0, 0); m.cars = [c]; const s = man(1); sit(m, s, { car: 1, seat: 0 }); for (let t = 0; t < 60; t++) step(m, s, { ...idle, yaw: 2 }); near(c.gy, 40 * RAD, 0.03, 'a second'); for (let t = 0; t < 200; t++) step(m, s, { ...idle, yaw: 2, pitch: -0.6 }); near(c.gp, -8 * RAD, 0.02, 'down'); for (let t = 0; t < 120; t++) step(m, s, { ...idle, yaw: 2, mx: 1 }); near(s.aimYaw, 2, 0.01, 'the hull turned, the gun did not'); for (let t = 0; t < 400; t++) step(m, s, { ...idle, yaw: heading(c) + Math.PI, pitch: -0.6 }); near(c.gp, -4 * RAD, 0.02, 'over its back');
  // the shell doesn't meet its own tank
  for (const yaw of [0, 1.5, 3]) { for (let t = 0; t < 500; t++) step(m, s, { ...idle, yaw }); c.box = boxOf(c); const [x, y, z, a, p] = muzzle(c, s), v = 30; assert.equal(shellHit(m, x, y, z, Math.sin(a) * Math.cos(p) * v, Math.sin(p) * v, Math.cos(a) * Math.cos(p) * v), null); }
});
test('bullets and rockets meet hull, turret and gun as they stand', () => {
  const m = flat(), c = newTank(m, 10, 5, 0.7); m.cars = [c]; c.gy = Math.PI / 2; c.box = boxOf(c); const line = (a, b) => { const p = toWorld(c, a), q = toWorld(c, b); return [...p, q[0] - p[0], q[1] - p[1], q[2] - p[2]]; };
  for (const f of [carHit, shellHit]) { assert.ok(f(m, ...line([6, 1, 0], [-6, 1, 0])), 'the hull'); assert.ok(f(m, ...line([4, 5, 0], [4, 1.7, 0])), 'the barrel, turned left'); assert.equal(f(m, ...line([0, 5, 4], [0, 1.8, 4])), null, 'and not ahead'); const n = f(m, ...line([0.5, 2.1, 6], [0.5, 2.1, -6])); assert.ok(n); const [X, , Z] = toWorld(c, [0, 0, 1]), [x, , z] = toWorld(c, [0, 0, 0]); near(n.nx * (X - x) + n.nz * (Z - z), 1, 0.01, 'the side it came in by'); }
  assert.ok(carHit(m, ...line([-6, 3, -0.46], [6, 3, -0.46]))?.radar, 'the radar'); c.radar = 0; c.box = boxOf(c); assert.equal(carHit(m, ...line([-6, 3, -0.46], [6, 3, -0.46])), null);
});
test('told and predicted it comes out as it went in', () => {
  const m = flat(), c = newTank(m, 5, 7, 1); go(m, c, 90, { mx: 0.4, mz: 1 }); c.gy = -2.5; c.gp = 0.2; c.load = 100; const w = new Writer(1024); writeCars(w, [newCar(m, 30, 0, 0), c]); const r = readCars(new Reader(w.bytes()))[1]; assert.equal(r.kind, 2); near(r.gy, -2.5, 0.001, 'turret'); near(r.load, 100, 2, 'reload'); assert.equal(r.radar, 1);
  const s = man(3); m.cars = [c]; sit(m, s, { car: 1, seat: 0 }); const v = new Writer(2048); writeSelf(v, { lastSeq: 1, id: 3, alive: true, s, car: c }); const o = readSelf(new Reader(v.bytes())); for (const k of EXACT) assert.equal(o.car[k], Math.fround(c[k]), k);
});

const treeNear = (m, x, z) => [...treesNear(m, x, z, 2)].some((i) => Math.hypot(m.trees.x[i] - x, m.trees.z[i] - z) < 3);
const match = (map = flat(), more = {}) => { const g = new Game({ map, bytes: new Uint8Array(), hash: 'x' }, { cars: false, ...more }); map.cars = []; return g; };
test('bullets do nothing, rockets take several, from behind fewer, and what goes off beneath it is the end', () => {
  const g = match(), m = g.current.map, shot = (kind, at, straight = true) => { const c = newTank(m, 0, 0, 0); m.cars = [c]; c.box = boxOf(c); let n = 0; while (c.hp > 0 && n < 99) { g.combat.blast(kind, ...onHull(c, at), null, straight); n++; } return n; };
  assert.equal(shot(BOOM.rocket, [0, 1, 3.6]), 5); assert.ok(shot(BOOM.rocket, [0, 1, -3.6]) <= 3); assert.ok(shot(BOOM.grenade, [2, 0.4, 0]) > 20); assert.ok(shot(BOOM.launched, [0, 1, 3.6]) > 20); assert.equal(shot(BOOM.shell, [0, 1, 3.6]), 4); assert.equal(shot(BOOM.charge, [0.4, 0.1, 1], false), 1); assert.ok(shot(BOOM.charge, [0, 1, 3.6]) > 1);
  const c = newTank(m, 0, 0, 0); assert.equal(weak(c, 0, 0.1, 0), 3); assert.equal(weak(c, 0, 1, 4), 1);
});
test('hit, it rocks and slides away; a charge beneath throws it up, and it comes down whole', () => {
  const g = match(), m = g.current.map, hit = (kind, at, straight, hp = 100) => { const c = newTank(m, 0, 0, 0); c.hp = hp; m.cars = [c]; c.box = boxOf(c); const y = c.y, o = { c, up: 0, nose: 0, lean: 0 }; g.combat.blast(kind, ...onHull(c, at), null, straight); o.hp = c.hp; for (let t = 0; t < 180; t++) { g.tick++; g.garage.tank(c, m); const a = angles(c); if (Math.abs(a.nose) > Math.abs(o.nose)) o.nose = a.nose; if (Math.abs(a.lean) > Math.abs(o.lean)) o.lean = a.lean; o.up = Math.max(o.up, c.y - y); } return o; };
  const a = hit(BOOM.rocket, [0, 1, 3.6], true); assert.ok(a.nose > 3 * RAD && a.nose < 12 * RAD, `nose ${a.nose}`); assert.ok(a.c.z < -0.15, `slid ${a.c.z}`); const b = hit(BOOM.rocket, [0, 1, -3.6], true); assert.ok(b.nose < -3 * RAD && b.c.z > 0.15); const d = hit(BOOM.shell, [1.9, 1, 0], true); assert.ok(d.lean > 3 * RAD && d.c.x < -0.1, `lean ${d.lean}, slid ${d.c.x}`);
  assert.ok(Math.abs(hit(BOOM.grenade, [0, 1, 3.6], true).nose) < 2 * RAD); const e = hit(BOOM.charge, [0.4, 0.1, 2], false); assert.equal(e.hp, 0); assert.ok(e.up > 0.9 && e.up < 2.2, `${e.up} m up`); assert.ok(e.c.down && Math.abs(angles(e.c).nose) < 0.03, 'stands again');
  const f = hit(BOOM.charge, [0.4, 0.1, 2], false, 1000); assert.equal(f.c.hp, f.hp, 'landing takes nothing more');
});
test('one shell is the end of a car or a helicopter, and throws them, also one that stands there', () => {
  const g = match(), m = g.current.map, hit = (c, at) => { m.cars = [c]; c.put = true; c.box = boxOf(c); const y = c.y; let up = 0; g.combat.blast(BOOM.shell, ...toWorld(c, at), null, true); assert.equal(c.hp, 0); for (let t = 0; t < 400; t++) { g.tick++; g.garage.update(); up = Math.max(up, c.y - y); } return { c, up, y }; };
  const a = hit(newCar(m, 0, 0, 0), [1, 1, 0.5]); assert.ok(a.up > 2 && a.up < 7, `car ${a.up} m up`); assert.ok(a.c.x < -2, 'away from it'); const b = hit(newHeli(m, 0, 0, 0), [1, 1.5, 0]); assert.ok(b.up > 2 && b.up < 7, `helicopter ${b.up} m up`); assert.ok(b.c.down && b.c.y - b.y < 1.2, 'lies on the ground');
  const c = newHeli(m, 0, 0, 0); aloft(m, c, 0, 30, 0, 0); hit(c, [1, 1.5, 0]); assert.ok(c.down, 'fell');
});
test('the machine gun in the hatch stops at the open lid, on either side, also as the turret turns', () => {
  const c = newTank(flat(), 0, 0, 0.7), off = (yaw) => Math.atan2(Math.sin(hatchAim(c, yaw, 0)[0] - 0.7 - c.gy), Math.cos(hatchAim(c, yaw, 0)[0] - 0.7 - c.gy)); for (const gy of [0, 1.5, -2.8]) { c.gy = gy; near(off(0.7 + gy + 1), 1, 1e-3, 'free'); near(off(0.7 + gy + 2.6), LID, 1e-3, 'left'); near(off(0.7 + gy - 2.6), -LID, 1e-3, 'right'); }
});
test('it levels a wooden house, slowly', () => {
  const m = valley(), g = match(m), H = m.houses.list.find((h) => h.n === 1 && h.m === WOOD && h.w * h.d <= 6), before = JSON.stringify(H.b.map((b) => b.m)), yaw = Math.atan2(H.s, H.c), back = H.d * 1.5 + 9; let c = null;
  c = newTank(m, H.x - Math.sin(yaw) * back, H.z - Math.cos(yaw) * back, yaw); m.cars = [c]; c.seats[0] = 1; c.idle = 0; let least = 99, fell = 0, far = 0; const x0 = c.x, z0 = c.z;
  for (let t = 0; t < 1500; t++) { c.idle = 0; drive(m, c, { mx: 0, mz: 1 }); g.tick++; const d = Math.hypot(c.x - x0, c.z - z0); if (d > back - 4 && d < back + 4) least = Math.min(least, speedOf(c)); g.garage.tank(c, m); g.ruins.update(); far = Math.max(far, d); if (g.ruins.falls.has(H)) fell = 1; if (d > back * 2 + 4) break; }
  assert.notEqual(JSON.stringify(H.b.map((b) => b.m)), before); assert.ok(far > back * 2, `stuck after ${far} m of ${back * 2}`); assert.ok(least < 3, `through at ${least} m/s`); assert.ok(c.hp > 70, `${c.hp} left`); assert.ok(fell, 'the house comes down');
});
test('stone and plaster stop it, whole or turning; the wall takes some damage, far from all, and the tank none', () => {
  const m = valley(), g = match(m); let tried = 0; for (const H of m.houses.list.filter((h) => h.m !== WOOD && !army(h.m))) {
    const yaw = Math.atan2(H.s, H.c), back = H.d * 1.5 + 14, c = newTank(m, H.x - Math.sin(yaw) * back, H.z - Math.cos(yaw) * back, yaw), left = () => H.b.filter((b) => b.st !== 2).length, was = left(), before = JSON.stringify(H.b.map((b) => [b.st, b.m])); if (treeNear(m, c.x, c.z) || m.houses.list.some((h) => h !== H && Math.hypot(h.x - c.x, h.z - c.z) < h.r + 4)) continue;   // (a tree there, or a neighbour)
    m.cars = [c]; c.seats[0] = 1; c.vx = Math.sin(yaw) * 11; c.vz = Math.cos(yaw) * 11; let far = -99;
    for (let t = 0; t < 400; t++) { c.idle = 0; drive(m, c, { mx: t > 250 ? 1 : 0, mz: t < 250 ? 1 : 0 }); g.tick++; g.garage.tank(c, m); g.ruins.update(); far = Math.max(far, c.x * Math.sin(yaw) + c.z * Math.cos(yaw) - (H.x * Math.sin(yaw) + H.z * Math.cos(yaw))); }
    if (Math.abs((c.x - H.x) * Math.cos(yaw) - (c.z - H.z) * Math.sin(yaw)) > H.w * 1.5) continue; tried++; assert.ok(far < -(H.d * 1.5) - 2.2, `went in: ${far}`); assert.ok(left() > was * 0.8, `${left()} of ${was} left`); assert.ok(!g.ruins.falls.has(H)); assert.equal(c.hp, 100); if (tried === 1) assert.notEqual(JSON.stringify(H.b.map((b) => [b.st, b.m])), before, 'damaged');
    const at = [c.x, c.z]; for (let t = 0; t < 180; t++) { c.idle = 0; drive(m, c, { mx: 0, mz: -1 }); g.garage.tank(c, m); } assert.ok(Math.hypot(c.x - at[0], c.z - at[1]) > 3, 'gets away again');
  } assert.ok(tried >= 3, `${tried} houses`);
});
test('the enemy base is closed to it', () => { const bases = [{ x: 0, z: 0 }, { x: 0, z: 300 }]; assert.ok(trespass(bases, 1, { x: 0, z: 260 })); assert.ok(!trespass(bases, 2, { x: 0, z: 260 })); assert.ok(!trespass(bases, 1, { x: 0, z: 200 })); assert.ok(!trespass(bases, 0, { x: 0, z: 300 })); });
void fly; void SEATS;
test('aimed at a place, the shell comes down there, also from a tank that drives, and the mark says so', () => {
  const m = flat(), c = newTank(m, 0, 0, 0.4); m.cars = [c]; for (const [vx, vz] of [[0, 0], [9, -6]]) for (const p of [{ x: 60, y: 1, z: 30 }, { x: -120, y: 9, z: 200 }]) {
    c.vx = vx; c.vz = vz; c.vy = 0; const s = { weapon: CANNON }; for (let i = 0; i < 4; i++) { [s.aimYaw, s.aimPitch] = toHit(c, breech(c), p); [c.gy, c.gp] = aimsAt(c, s.aimYaw, s.aimPitch); } const [x, y, z, yaw, pitch] = muzzle(c, s), v = GUNS[14].speed, k = Math.cos(pitch) * v, b = { x, y, z, vx: Math.sin(yaw) * k + vx, vy: Math.sin(pitch) * v, vz: Math.cos(yaw) * k + vz };
    let least = 99; for (let t = 0; t < 200; t++) { for (let i = 0; i < 8; i++) { b.vy -= 9.81 * GUNS[14].falls / 480; b.x += b.vx / 480; b.y += b.vy / 480; b.z += b.vz / 480; least = Math.min(least, Math.hypot(b.x - p.x, b.y - p.y, b.z - p.z)); } } assert.ok(least < 1.2, `missed by ${least}`);
    const at = lands(m, c, s, Math.hypot(p.x, p.y - 2, p.z)); const way = (q) => { const l = Math.hypot(q.x - x, q.y - y, q.z - z); return [(q.x - x) / l, (q.y - y) / l, (q.z - z) / l]; }, [A, B] = [way(at), way(p)]; assert.ok(Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]) < 0.01, 'the mark, as one sees it');
  }
});

test('burnt out its turret lies across the hull with the gun beside it, and bullets and shells meet it there, for the server and the browsers alike', () => {
  const m = flat(), c = newTank(m, 0, 0, 0); m.cars = [c]; const read = (n) => JSON.parse(readFileSync(new URL(`../assets/vehicles/${n}/manifest.json`, import.meta.url))), w = read('tank_generic_wreck'); assert.equal(w.wreck.of, read('tank_generic').id); for (const n of ['engine', 'turret_ring', 'ammunition', 'driver_hatch', 'hit']) assert.ok(w.wreck.effects.some((e) => e.name === n), n);
  const foot = c.y - TANK.cog, gun = [Math.sin(OFF) * 3.5, foot + 1.2, Math.cos(OFF) * 3.5], down = (hit, x, z) => hit(m, x, foot + 6, z, 0, -6, 0); for (const hit of [carHit, shellHit]) {
    c.hp = 100; c.box = boxOf(c); assert.equal(down(hit, gun[0], gun[2]), null); near(down(hit, 0, 5).y, foot + 2.12, 0.02, 'the gun ahead');
    c.hp = 0; for (const box of [boxOf(c), asTold(c)]) { c.box = box; near(down(hit, gun[0], gun[2]).y, foot + 1.38, 0.03, 'the gun beside it'); assert.equal(down(hit, 0, 5), null); near(down(hit, 0, 0).y, foot + 2.5, 0.03, 'the turret'); near(down(hit, 0, 3).y, foot + 1.58, 0.03, 'the hull'); }
  }
});
