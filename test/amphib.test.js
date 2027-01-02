// The amphibious transport (shared/amphib.js): driving, floating, over the beach both ways, its ramp, its seats, and its bytes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blankMap } from '../shared/terrain.js';
import { newSoldier, TICK_RATE } from '../shared/sim.js';
import { AMPHIB, EXACT, KIND, SEATS, WELL, WHEELS, newAmphib, wade } from '../shared/amphib.js';
import { carHit, change, drive, leave, seatFor, shove, sit } from '../shared/car.js';
import { angles } from '../shared/tank.js';
import { DECK, hasRing, sightLine } from '../shared/roofgun.js';
import { Reader, Writer } from '../fieldkit/wire/codec.js';
import { readCars, writeCars } from '../shared/protocol.js';

const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ''} ${a} is not ${b}`);
// flat at 0 behind z = 0, a beach of `slope` down to `deep`, and the sea at -0.5
const SEA = -0.5;
function shore(slope = 0.12, deep = -8, sea = SEA) {
  const m = blankMap(512); m.meta.course = null; m.cars = []; for (let j = 0; j < m.n; j++) for (let i = 0; i < m.n; i++) { const z = j * 2 - m.half, k = j * m.n + i; m.h[k] = Math.min(0, Math.max(deep, -Math.max(0, z) * slope)); m.w[k] = sea; } return m;
}
const go = (map, c, n, i) => { let t = 0; for (; t < n; t++) wade(map, c, typeof i === 'function' ? i(t) : { mx: 0, mz: 0, ...i }); return c; }, speed = (c) => Math.hypot(c.vx, c.vz);
const put = (map, z = -60, yaw = 0) => { const c = newAmphib(map, 0, z, yaw); map.cars = [c]; return c; };
const man = (id, x, z) => { const s = newSoldier(); s.id = id; s.x = x; s.z = z; return s; };

test('its measures are the model’s', () => {
  const m = JSON.parse(readFileSync(new URL('../assets/vehicles/amphib_transport_generic/manifest.json', import.meta.url))), text = JSON.stringify(m); assert.ok(text.includes('12000')); assert.equal(SEATS.length, 10); assert.equal(WHEELS.length, 4); assert.ok(hasRing({ kind: KIND }));
});
test('stands still where it is put, on land and on the water', () => {
  const map = shore(), c = put(map); const y = c.y; go(map, c, 300); near(c.y, y, 0.02); near(speed(c), 0, 0.01); assert.ok(c.still >= 30); near(c.y, AMPHIB.cog, 0.05);
  const w = put(map, 120); go(map, w, 400); near(w.y - AMPHIB.cog + AMPHIB.line, SEA, 0.08); near(angles(w).nose, 0, 0.03);
});
test('on land: up to 16 m/s, turns, brakes', () => {
  const map = shore(), c = put(map, -230); let far = 0; go(map, c, 360, { mz: 1 }); assert.ok(speed(c) > 11, `${speed(c)}`); go(map, c, 300, { mz: 1 }); assert.ok(speed(c) < 16.5); far = c.z; let n = 0; while (speed(c) > 0.3 && n < 300) { go(map, c, 1, { hand: true }); n++; } assert.ok(n < 150, `${n} ticks to stop`);
  const d = put(map, -120); go(map, d, 240, (t) => ({ mx: 1, mz: 0.4, hand: false })); assert.ok(Math.abs(angles(d).yaw) > 0.8, `${angles(d).yaw}`); assert.ok(Math.abs(angles(d).lean) < 0.2);
});
test('drives into the sea, floats and speeds up, and comes out again', () => {
  const map = shore(), c = put(map, -20); go(map, c, 900, { mz: 1 }); assert.ok(c.z > 60, `${c.z}`); near(c.y - AMPHIB.cog + AMPHIB.line, SEA, 0.25); assert.ok(speed(c) > 12 && speed(c) < 16, `${speed(c)}`); assert.equal(c.sea, 1);
  const back = put(map, 90, Math.PI); go(map, back, 1200, { mz: 1 }); assert.ok(back.z < 0, `${back.z}`); assert.equal(back.ramp, 0);
});
test('turns on the spot in the water', () => { const map = shore(), c = put(map, 120); go(map, c, 180, { mx: 1 }); assert.ok(Math.abs(angles(c).yaw) > 0.4, `${angles(c).yaw}`); near(speed(c), 0, 0.6); });
test('a beach as steep as one can walk it climbs; a wall it does not', () => {
  const map = shore(0.6), c = put(map, 40, Math.PI); go(map, c, 1200, { mz: 1 }); assert.ok(c.z < 0, `${c.z}`);
  const wall = shore(4, -9, -1.6), w = put(wall, 60, Math.PI); go(wall, w, 900, { mz: 1 }); assert.ok(w.z > 0.5, `${w.z}`);
});
test('the ramp: comes down by itself on a beach, his button, and goes up when it drives', () => {
  const map = shore(), c = put(map, 40, Math.PI); let t = 0; while (t++ < 1200 && c.ramp < 1) go(map, c, 1, c.z > 7 ? { mz: 0.35 } : {}); assert.equal(c.open, 1, `z ${c.z}`); assert.equal(c.ramp, 1);
  go(map, c, 200, { mz: -1 }); assert.equal(c.open, 0); assert.ok(c.ramp < 1);
  const d = put(map); go(map, d, 60); go(map, d, 1, { ramp: true }); go(map, d, 130); assert.equal(d.ramp, 1); go(map, d, 1, { ramp: true }); go(map, d, 130); assert.equal(d.ramp, 0);
});
test('its seats: in, about, and out ahead of the ramp', () => {
  const map = shore(), c = put(map); c.box; const all = []; for (let i = 1; i <= 10; i++) { const s = man(i, 2.4, -61); const at = seatFor(map, s); assert.ok(at, `${i}`); assert.equal(at.seat, i - 1); sit(map, s, at); all.push(s); }
  assert.equal(all[1].weapon, 9); assert.equal(all[5].weapon, 0); near(all[3].yaw, -Math.PI / 2, 0.01); near(all[7].yaw, Math.PI / 2, 0.01);
  go(map, c, 1, { ramp: true }); go(map, c, 120); const at = []; for (const s of all.slice(WELL)) { assert.ok(leave(map, s)); assert.ok(s.z > -60 + 4.6, `${s.z}`); at.push(s); } for (const a of at) for (const b of at) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.6);
  change(map, all[0], 3); assert.equal(all[0].seat, WELL); change(map, all[0], -1); assert.equal(all[0].seat, 0); change(map, all[0], 1); assert.equal(all[0].seat, 0);
});
test('over the side into deep water he swims, and climbs in again', () => { const map = shore(), c = put(map, 120), s = man(1, 0, 120); sit(map, s, { car: 1, seat: 4 }); leave(map, s); assert.ok(s.swim > 0); assert.ok(seatFor(map, s)); });
test('the driver’s browser has the same answer from what it is told', () => {
  const map = shore(), a = put(map, -10); a.seats[0] = 1; go(map, a, 200, { mz: 1, mx: 0.3 }); const b = { ...a, box: null }; for (const k of EXACT) b[k] = Math.fround(a[k]); drive(map, a, { mx: -0.5, mz: 1, hand: false }); map.cars = [b]; drive(map, b, { mx: -0.5, mz: 1, hand: false }); for (const k of EXACT) assert.equal(a[k], b[k], k);
});
test('its bytes, and those of someone who sits in it', () => {
  const map = shore(), c = put(map); c.seats[7] = 5; c.open = 1; c.ramp = 0.6; const w = new Writer(4096); writeCars(w, [c, c], (id) => id === 5); const [q, again] = readCars(new Reader(w.bytes())); assert.equal(q.kind, KIND); near(q.ramp, 0.6, 0.01); assert.equal(q.open, 1); assert.equal(q.seats[7], 5); assert.equal(q.botSeats, 128); near(again.x, c.x, 0.05); assert.equal(q.seats.length, 10);
});
test('bullets: the hull stops them, the well is open from above, and ahead when the ramp is down', () => {
  const map = shore(), c = put(map); const hit = (x, y, z, a, b, d) => carHit(map, x, y, z, a - x, b - y, d - z); assert.ok(hit(-5, 1.4, -60, 5, 1.4, -60)); const floor = hit(0, 9, -59, 0, 0, -59); assert.ok(floor && floor.y < 1); assert.ok(hit(0, 1.4, -50, 0, 1.4, -58)); c.ramp = 1; c.box.ramp = 1; assert.equal(hit(0, 1.4, -50, 0, 1.4, -58), null);
});
test('a blast shoves it and it settles; the gun on its roof', () => { const map = shore(), c = put(map); shove(map, c, 3, 0, -60, 60000); assert.ok(speed(c) > 0.5); go(map, c, 400); near(speed(c), 0, 0.02); near(angles(c).lean, 0, 0.03); const l = sightLine(c, 0, 0, 0); near(l[1], DECK.pivot[1] + DECK.over, 0.05); });
test('lost, it goes down', () => { const map = shore(), c = put(map, 120); c.hp = 0; go(map, c, 60 * 40, () => null); assert.ok(c.y < SEA - 4, `${c.y}`); });
// ---- in a battle ----  a sea between two shores, a base on either and flags on the far one
import { Game } from '../server/game.js';
import { Testing } from '../server/testing.js';
import { beach, Ferries } from '../server/ferries.js';
const dice = (n = 11) => () => { n = (n * 1103515245 + 12345) & 0x7fffffff; return n / 0x7fffffff; };
function straits(n) {
  const map = blankMap(1024); map.meta.course = null; map.cars = []; for (let j = 0; j < map.n; j++) for (let i = 0; i < map.n; i++) { const z = Math.abs(j * 2 - 512), k = j * map.n + i; map.h[k] = Math.min(2, Math.max(-6, (z - 90) * 0.12)); map.w[k] = 0; } map.meta.sea = { level: 0, open: 0 };
  map.meta.battle = { bases: [{ x: 0, z: -190 }, { x: 0, z: 190 }], flags: [{ x: 0, z: 150 }, { x: 90, z: 160 }, { x: -90, z: 160 }, { x: 40, z: 170 }, { x: -40, z: 170 }] }; const g = new Game({ hash: 'x', map }, { battle: 16, luck: dice(n) }); return { map, g, all: map.cars.filter((c) => c.kind === KIND), run: (s, f) => { for (let i = 0; i < s * 60; i++) { g.update(); if (f?.()) return true; } return false; } };
}
test('a map with a sea has one for either side, on dry ground by the shore, its bow to the water', () => {
  const { map, all } = straits(); assert.equal(all.length, 2); all.forEach((c, k) => { assert.equal(Math.sign(c.z), k ? 1 : -1); assert.ok(Math.abs(c.z) > 90 && Math.abs(c.z) < 150, `${c.z}`); near(Math.abs(angles(c).yaw), k ? Math.PI : 0, 1, 'to the water'); }); const b = beach(map, map.meta.battle.bases[0], [all[0]]); assert.ok(!b || Math.hypot(b.x - all[0].x, b.z - all[0].z) >= 14, 'not on top of the first');
});
// What else goes on in a battle decides whether a crossing comes off, so a few battles may be tried; in one of them it has to
test('bots fill it, take it over the water and let people out over the ramp', () => {
  const said = [], crosses = (seed) => { const { all, g, run } = straits(seed), c = all[0]; let sailed = false, ashore = 0, was = 0; g.add('Ada', null); const ok = run(120, () => { const n = c.seats.slice(WELL).filter(Boolean).length; if (Math.abs(c.z) < 60) sailed = true; if (c.z > 80 && c.hp > 0 && n < was) ashore += was - n; was = n; return ashore >= 2; }); said.push(`sailed ${sailed}, put ashore ${ashore}, at ${c.z}`); return ok && sailed; };
  assert.ok([11, 5, 23, 42, 77, 101].some(crosses), said.join('; '));
});
test('blown up it goes down in the water, stays where it was on land, and comes back', () => {
  const { map, all, g, run } = straits(), [a, b] = all, by = g.add('Ada', null); Object.assign(a, newAmphib(map, 0, 0, 0), { home: a.home }); g.garage.hurt(a, 200, by); g.garage.hurt(b, 200, by); assert.ok(!a.doom && !b.doom, 'it does not fall out of the sky'); const at = b.y; run(30); assert.ok(a.y < -3, `${a.y}`); near(b.y, at, 0.5, 'on land'); assert.ok(run(120, () => a.hp === 100 && b.hp === 100), 'back again');
});
test('it throws smoke ahead of it, once', () => { const { all, g, map } = straits(); assert.ok(g.screens.throw(all[0])); assert.ok(!g.screens.throw(all[0])); for (const q of map.smokes[0].clouds.flat()) if (typeof q === 'number') assert.ok(Number.isFinite(q)); });
test('every line of the testing list for it does what it says', () => {
  const { g, map, run } = straits(), t = new Testing(g), p = g.add('Ada', null); run(1); p.team = p.s.team = 1; g.spawn(p, null); Object.assign(p.s, { x: 0, z: -150, y: 2, air: 0, grounded: true }); g.battle.rest = 'away'; for (const q of [...g.battle.bots.all()]) g.battle.bots.leave(q);
  const ask = (o, seat) => { g.garage.out(p); Object.assign(p.s, { ride: 0, air: 0, swim: 0, hp: 100, dead: false }); for (const q of [...g.battle.bots.all()]) g.battle.bots.leave(q); map.cars.length = 2; const a = t.wader(p, o); assert.ok(a.ok, a.said); const c = map.cars.at(-1); assert.equal(c.kind, KIND); if (seat !== undefined) assert.equal(c.seats[seat], p.id); return c; };
  ask({ seat: 0 }, 0); assert.ok(ask({ seat: 0, crew: 7 }, 0).seats.filter(Boolean).length > 5); const c = ask({ seat: 1, crew: 4, driver: true }, 1); assert.ok(c.seats[0]); ask({ seat: WELL, crew: 5, driver: true }, WELL); assert.equal(ask({ ramp: true }).ramp, 1); assert.ok(ask({ swim: true }).sea); assert.ok(p.s.swim); assert.ok(seatFor(map, p.s), 'he can get in');
});

test('a returning amphibious transport reverses when rocking in place and the driver leaves if still wedged', () => {
  const map = shore(), c = put(map), I = { phase: 'back' };
  const ferry = new Ferries({ game: { current: { map } }, motor: { ahead: () => [0, 0] }, out: () => ({ left: true }) });
  ferry.way = () => ({});
  ferry.left = () => 60;
  const driveAt = t => ferry.helm({}, {}, c, I, t * TICK_RATE);
  driveAt(0);
  c.z += 1;
  driveAt(9);
  assert.equal(driveAt(10).mz, -1);
  c.z += 6;
  assert.ok(!driveAt(14).left);
  assert.ok(!driveAt(36).left);
  assert.ok(driveAt(50).left);
});
