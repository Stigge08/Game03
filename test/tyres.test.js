import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blankMap } from '../shared/terrain.js';
import { CAR, TYRE, boxOf, carHit, drive, heading, newCar, setTyre, sit, speedOf, toWorld, tyre, upright } from '../shared/car.js';
import { BTN, newSoldier, spawnSoldier, step } from '../shared/sim.js';
import { BOOM } from '../shared/blast.js';
import { AT } from '../shared/repair.js';
import { readCars, readSelf, writeCars, writeSelf } from '../shared/protocol.js';
import { Reader, Writer } from '../fieldkit/wire/codec.js';
import { blastTyres, hitTyre, newTyres } from '../server/tyres.js';
import { Game } from '../server/game.js';

const flat = () => { const m = blankMap(1024); m.meta.course = null; m.cars = []; return m; }, go = (m, c, n, i) => { for (let k = 0; k < n; k++) drive(m, c, i); return c; }, idle = { seq: 0, mx: 0, mz: 0, yaw: 0, pitch: 0, buttons: 0, cmd: 0 };
const worn = (...t) => { const m = flat(), c = newCar(m, 0, -300, 0); m.cars = [c]; t.forEach((q, i) => setTyre(c, i, q)); return { m, c }; };

test('the measures are the model’s', () => { const { wheels } = JSON.parse(readFileSync(new URL('../assets/vehicles/patrol_generic/manifest.json', import.meta.url))).vehicle; for (const w of wheels) assert.deepEqual(TYRE.r, [w.radius, w.flatRadius, w.rimRadius]); });
test('the car sinks at that corner, pulls to its side, and still drives', () => {
  const { m, c } = worn(TYRE.FLAT); go(m, c, 120, null); assert.ok(toWorld(c, [1, 0, 0])[1] < toWorld(c, [-1, 0, 0])[1] - 0.03, 'leans left'); go(m, c, 600, { mx: 0, mz: 1 }); assert.ok(c.x > 3, `pulls to the left: ${c.x}`); assert.ok(speedOf(c) > 18 && upright(c));
  const four = worn(2, 2, 2, 2); go(four.m, four.c, 600, { mx: 0, mz: 1 }); const v = speedOf(four.c); assert.ok(v > 10 && v < 20, `on its rims ${v}`); go(four.m, four.c, 90, { mx: 1, mz: 0.5 }); assert.ok(heading(four.c) < -0.2, 'and steers');
});
test('new tyres lift it without a leap', () => { const { m, c } = worn(2, 2, 2, 2); go(m, c, 200, null); for (let i = 0; i < 4; i++) setTyre(c, i, 0); let top = 0; for (let k = 0; k < 200; k++) { drive(m, c, null); top = Math.max(top, c.y); } assert.ok(top < CAR.cog + 0.15, `${top}`); assert.ok(Math.abs(c.y - CAR.cog) < 0.03); });
test('bullets meet the wheels: three make one flat, more take it off, the others stay whole', () => {
  const { m, c } = worn(); c.box = boxOf(c); const at = toWorld(c, [CAR.wheels[0][0] + 5, 0.3, 1.65]), hit = carHit(m, ...at, -9, 0, 0); assert.equal(hit?.wheel, 0); assert.equal(carHit(m, ...toWorld(c, [6, 0.2, 0]), -5, 0, 0), null, 'beneath, between the wheels'); let n = 0; while (!tyre(c, 0)) { hitTyre(c, 0, 26); n++; } assert.equal(n, 3); while (tyre(c, 0) < TYRE.OFF && n < 99) { hitTyre(c, 0, 26); n++; } assert.ok(n > 8 && n < 15, `${n} hits`); assert.equal(c.tyres, TYRE.OFF);
  c.box = boxOf(c); assert.equal(carHit(m, ...toWorld(c, [6, 0.88, 1.65 + 0.3]), -5.2, 0, 0)?.wheel, undefined, 'no rubber there any more');
});
test('a grenade by a wheel flattens that one; a new car has four whole', () => { const { c } = worn(), [x, y, z] = toWorld(c, [2.2, 0.2, 1.65]); blastTyres(c, BOOM.grenade, x, y, z); assert.deepEqual([0, 1, 2, 3].map((i) => tyre(c, i) > 0), [true, false, false, false]); newTyres(c); assert.equal(c.tyres, 0); });
test('told, and predicted as the server drives it', () => {
  const { m, c } = worn(1, 0, 2, 0); go(m, c, 90, { mx: 0.2, mz: 1 }); const w = new Writer(1024); writeCars(w, [c]); assert.equal(readCars(new Reader(w.bytes()))[0].tyres, c.tyres); const s = newSoldier(); s.id = 1; spawnSoldier(s, m); sit(m, s, { car: 1, seat: 0 }); s.act = 0; const v = new Writer(2048); writeSelf(v, { lastSeq: 1, id: 1, alive: true, s, car: c }); const o = readSelf(new Reader(v.bytes())), n = flat(), q = newCar(n, 0, 0, 0); n.cars = [q]; Object.assign(q, o.car); assert.equal(q.tyres, c.tyres);
  for (let k = 0; k < 120; k++) { drive(m, c, { mx: 0.3, mz: 1 }); drive(n, q, { mx: 0.3, mz: 1 }); } assert.equal(q.x, c.x); assert.equal(q.z, c.z);
});
test('the Engineer changes the tyre he holds the tool on', () => {
  const map = flat(); map.meta.spawn = { x: 0, z: 0 }; const g = new Game({ hash: 'x', map }, { cars: false }), m = g.current.map, p = g.add('A', null), c = newCar(m, 0, 0, 0); m.cars = [c]; p.kit = 4; g.spawn(p, { x: 0, z: 0 }); setTyre(c, 0, TYRE.FLAT); setTyre(c, 1, TYRE.FLAT); go(m, c, 90, null); c.box = boxOf(c); const [x, , z] = toWorld(c, [2.4, 0, 1.65]); Object.assign(p.s, { x, z, y: 0, weapon: 4, act: 0, next: 0, ride: 0, air: 0 });
  const at = toWorld(c, CAR.wheels[0]), look = { yaw: Math.atan2(at[0] - x, at[2] - z), pitch: -0.55 }; let done = 0; for (let k = 0; k < 400 && tyre(c, 0); k++) { step(m, p.s, { ...idle, ...look, buttons: BTN.FIRE | BTN.AIM }, (b) => g.combat.shoot(p, b, 0)); g.tick++; g.repairs.update(); if (p.fix?.what === AT.TYRE) done = k; } assert.ok(done > 0, 'at the tyre'); assert.deepEqual([tyre(c, 0), tyre(c, 1)], [0, TYRE.FLAT]);
});
