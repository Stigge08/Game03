import { test } from 'node:test';
import { goesIn } from '../shared/windows.js';   // (over a sill, on his way through a window)
import assert from 'node:assert/strict';
import { blankMap } from '../shared/terrain.js';
import { BTN, collide, groundAt, newSoldier, step } from '../shared/sim.js';
import { drive, newCar } from '../shared/car.js';
import { meet } from '../shared/bullets.js';
import { K, KINDS, M, flightsBy, houseHit, packHouses, setHouses, snap, spot, toHouse, toWorld, topAt, unpackHouses } from '../shared/houses.js';
import { TYPES, apart, design, place, village } from '../shared/build.js';

const land = (slope = 0) => { const m = blankMap(256); for (let j = 0; j < m.n; j++) for (let i = 0; i < m.n; i++) m.h[j * m.n + i] = 20 + slope * (i - j * 0.5); m.meta.spawn = { x: 100, z: 100 }; return m; };
const put = (type, seed, slope = 0, t = seed & 15) => { const map = land(slope), h = place(map, { type, seed, x: 3.3, z: -4.1, t }); if (h) setHouses(map, [h]); return [map, h]; };

// Everywhere one can stand and get to on foot from outside, by the game's own walls and floors: a grid of small steps
function reach(map, h, from) {
  const D = 0.2, seen = new Map(), todo = [from], key = (x, y, z) => `${Math.round(x / D)},${Math.round(y / 0.5)},${Math.round(z / D)}`; seen.set(key(...from), from);
  while (todo.length) {
    const [a, y, b] = todo.pop(); for (const [da, db] of [[D, 0], [-D, 0], [0, D], [0, -D]]) {
      const u = a + da, v = b + db; if (Math.abs(u) > h.hx + 1 || Math.abs(v) > h.hz + 1) continue; const [x, z] = toWorld(h, u, v), [cx, cz] = collide(map, { y: h.y + y }, x, z, 1.86); if (Math.hypot(cx - x, cz - z) > 0.03) continue;
      const g = groundAt(map, x, z, h.y + y) - h.y; if (Math.abs(g - y) > 0.4) continue; const q = key(u, g, v); if (!seen.has(q)) { seen.set(q, [u, g, v]); todo.push([u, g, v]); }
    }
  }
  return [...seen.values()];
}
test('every house has a way in, and every room on every floor can be reached on foot', () => {
  let n = 0; for (const type of Object.keys(TYPES)) for (let seed = 1; seed <= 25; seed++) {
    const [map, h] = put(type, seed * 7919, seed % 3 ? 0.06 : 0); assert.ok(h, `${type} ${seed} has room`); n++;
    const start = [Math.round((h.hx + 0.5) * 5) / 5, 0, 0];   // (on the grid, or rounding would join two of its places)
    const [x, z] = toWorld(h, start[0], 0); start[1] = groundAt(map, x, z, h.y) - h.y; const been = reach(map, h, start);
    for (let f = 0; f < h.n; f++) for (let j = 0; j < h.d; j++) for (let i = 0; i < h.w; i++) { const X = (i + 0.5) * 3 - h.w * 1.5, Z = (j + 0.5) * 3 - h.d * 1.5; assert.ok(been.some(([a, y, b]) => Math.abs(y - f * M.storey) < 0.1 && Math.abs(a - X) < 1.4 && Math.abs(b - Z) < 1.4), `${type} ${seed}: floor ${f}, cell ${i},${j}`); }
  } assert.equal(n, 100);
});
test('up the stairs and down again, by the keys', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const [map, h] = put('tall', seed * 104729), f = h.flights[0], s = newSoldier(), go = (lx, lz, n, buttons = 0) => { for (let k = 0; k < n; k++) { const [x, z] = toWorld(h, f.cx + f.rx * lx + f.ux * lz, f.cz + f.rz * lx + f.uz * lz), dx = x - s.x, dz = z - s.z; if (Math.hypot(dx, dz) < 0.12) return true; step(map, s, { mx: 0, mz: 1, yaw: Math.atan2(dx, dz), pitch: 0, buttons, cmd: 0 }); assert.ok(s.grounded, 'on his feet all the way'); } return false; };
    const [x, z] = toWorld(h, f.cx + f.rx * 0.8 - f.ux * 1, f.cz + f.rz * 0.8 - f.uz * 1); Object.assign(s, { x, z, y: h.y });
    for (let storey = 0; storey < h.n - 1; storey++) { assert.ok(go(-0.7, -1, 300)); assert.ok(go(-0.7, 4.0, 900, BTN.SPRINT), 'up'); assert.ok(Math.abs(s.y - h.y - 3 * (storey + 1)) < 0.02, `on floor ${storey + 1}: ${s.y - h.y}`); assert.ok(go(0.8, 4.0, 300)); assert.ok(go(0.8, -1, 600)); }
    for (let storey = h.n - 1; storey > 0; storey--) { assert.ok(go(0.8, 4.0, 600)); assert.ok(go(-0.7, 4.0, 300)); assert.ok(go(-0.7, -1, 900), 'down'); assert.ok(Math.abs(s.y - h.y - 3 * (storey - 1)) < 0.02); assert.ok(go(0.8, -1, 300)); }
  }
});
test('nobody gets through a wall, whatever way he runs', () => {
  const [map, h] = put('house', 7919); let seed = 5; const luck = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const wallAt = (a, b, y) => h.solids.some((p) => !p.flat && a > p.x0 && a < p.x1 && b > p.z0 && b < p.z1 && Math.min(p.b0, p.b1) < y + 1.6 && Math.max(p.t0, p.t1) > y + 0.5 && !p.axis);
  for (let k = 0; k < 40; k++) { const s = newSoldier(), a = luck() * 6.28; Object.assign(s, { x: h.x + Math.sin(a) * 9, z: h.z + Math.cos(a) * 9, y: 20 }); s.y = groundAt(map, s.x, s.z, 30); let yaw = a + Math.PI; for (let t = 0; t < 500; t++) { if (t % 45 === 0 && t) yaw += (luck() - 0.5) * 3; step(map, s, { mx: 0, mz: 1, yaw, pitch: 0, buttons: BTN.SPRINT | (luck() < 0.03 ? BTN.JUMP : 0), cmd: 0 }); const [u, v] = toHouse(h, s.x, s.z); assert.ok(goesIn(s.act) || !wallAt(u, v, s.y - h.y), `inside a wall at ${u}, ${v}`); } }
});
test('bullets stop in walls and go through windows and doors', () => {
  const [map, h] = put('cottage', 15838); let through = 0, stopped = 0;
  for (const b of h.b) { const name = KINDS[b.k]; if (!['wall', 'window', 'door'].includes(name)) continue; const [cx, y, cz] = spot(h, b), [ux, uz] = [[0, 1], [1, 0], [0, -1], [-1, 0]][b.s], at = (e, up) => { const [x, z] = toWorld(h, cx + ux * (1.5 + e), cz + uz * (1.5 + e)); return [x, h.y + y + up, z]; };
    const m = meet(map, ...at(1, 1.6), ...at(-0.6, 1.6)); if (name === 'wall') { stopped++; assert.equal(m?.what, 'solid'); assert.ok(Math.abs(m.t * 1.6 - 0.85) < 0.01, 'at its face'); } else { through++; assert.equal(m, null, name); } }
  assert.ok(through > 1 && stopped > 1); const m = meet(map, h.x, h.y + 40, h.z, h.x, h.y, h.z); assert.ok(m && m.ny > 0.5 && m.y > h.y + 4, 'the roof stops what falls');
});
test('what a line meets is the same however it is asked', () => {   // the cells it is looked up by, against every part one by one
  const [map, h] = put('barn', 7919 * 3); let seed = 9; const luck = () => (seed = (seed * 16807) % 2147483647) / 2147483647 * 2 - 1, all = { houses: { list: [{ ...h, cols: h.cols.map(() => h.solids) }] } };
  let hits = 0; for (let k = 0; k < 4000; k++) { const a = [h.x + luck() * 14, h.y + 4 + luck() * 5, h.z + luck() * 14], d = [luck() * 24, luck() * 8, luck() * 24], p = houseHit(map, ...a, ...d), q = houseHit(all, ...a, ...d); assert.equal(p?.t, q?.t); if (p) hits++; } assert.ok(hits > 500);
});
test('a house is the same after the wire and the map file', () => {
  const list = Object.keys(TYPES).map((type, k) => { const map = land(0.05); return place(map, { type, seed: 99 + k, x: -20 + k * 3.7, z: 11, t: k * 3 }); }), back = unpackHouses(packHouses(list)); assert.equal(back.length, 4);
  back.forEach((o, k) => { assert.deepEqual(o.b, list[k].b); const map = land(), was = land(); setHouses(map, back); setHouses(was, list); assert.deepEqual(map.houses.list[k].solids, was.houses.list[k].solids); });
  assert.throws(() => unpackHouses(new Uint8Array([1, 2, 3]))); assert.throws(() => unpackHouses(packHouses(list).slice(0, -1)));
});
test('a village: ten houses or more, none in another', () => {
  for (const seed of [1, 2, 3]) { const map = land(0.02), list = village(map, 0, 0, seed * 3, seed); assert.ok(list.length >= 10, `${list.length} houses`); for (const a of list) for (const b of list) assert.ok(a === b || apart(a, b, 2), 'apart'); assert.ok(list.reduce((n, h) => n + h.b.length, 0) < 2000); for (const h of list) assert.ok(h.b.length <= 200, `${h.b.length} blocks`); }
});
test('a car stops at a wall, and drives into a barn through its gate', () => {
  const [map, h] = put('barn', 7919); map.cars = []; const g = h.b.find((b) => b.k === K.gate), [cx, , cz] = spot(h, g), [ux, uz] = [[0, 1], [1, 0], [0, -1], [-1, 0]][g.s], drive1 = (off, n) => { const [x, z] = toWorld(h, cx + ux * 13 + uz * off, cz + uz * 13 - ux * off), [a, b] = toWorld(h, cx + uz * off, cz - ux * off), c = newCar(map, x, z, Math.atan2(a - x, b - z)); map.cars = [c]; let deep = 9; for (let i = 0; i < n; i++) { drive(map, c, { mx: 0, mz: 0.45, hand: false }); const [u, v] = toHouse(h, c.x, c.z); deep = Math.min(deep, (u - cx) * ux + (v - cz) * uz); } return deep; };   // how far the middle of the car has come, out from the gate's cell
  assert.ok(drive1(0, 260) < -0.5, 'in through the gate'); assert.ok(drive1(3, 400) > 3.6, 'not through the wall beside it');
});
