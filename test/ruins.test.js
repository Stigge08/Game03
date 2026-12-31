import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankMap } from '../shared/terrain.js';
import { Game } from '../server/game.js';
import { BOOM } from '../shared/blast.js';
import { groundAt, newSoldier, spawnSoldier, step } from '../shared/sim.js';
import { meet } from '../shared/bullets.js';
import { mulberry32 } from '../fieldkit/core/math.js';
import { DAMAGED, GONE, K, KINDS, M, PLASTER, STONE, WHOLE, WOOD, bit, bits, change, gridOf, houseHit, kindOf, packHouses, piecesOf, quarter, raise, setHouses, spot, toHouse, toWorld, unpackHouses } from '../shared/houses.js';
import { TYPES, place } from '../shared/build.js';
import { Testing } from '../server/testing.js';
import { falling, skeleton } from '../server/stands.js';
import { Writer } from '../fieldkit/wire/codec.js';
import { C, VERSION, writePlace } from '../shared/protocol.js';

const WALLS = [K.wall, K.window], land = () => { const m = blankMap(256); m.h.fill(20); m.meta.spawn = { x: 100, z: 100 }; return m; };
// a match with one house and nobody in it but whoever is added
function put(type, seed, t = seed & 15, map = land()) { const h = place(map, { type, seed, x: 3.3, z: -4.1, t }), sent = [], game = new Game({ hash: 'x', map }, { cars: false, luck: () => 0.5 }); game.build([h]); const conn = { send: (m) => sent.push(m), bufferedAmount: 0 }; return { map, h: map.houses.list[0], game, sent, conn }; }
// a house of that material with a plain wall to hit
function panel(mat, r) { const map = land(), h = place(map, { type: 'house', seed: 5, x: 3.3, z: -4.1, t: 5, m: mat }), game = new Game({ hash: 'x', map }, { cars: false, luck: r }); game.build([h]); const n = h.b.findIndex((b) => b.f === 0 && b.k === K.wall); return { map, game, h: map.houses.list[0], n, b: h.b[n] }; }
const run = (game, n) => { for (let i = 0; i < n; i++) game.update(); };
// the middle of a wall, a little outside it, in the world
const before = (h, b, off = 0.3) => { const [x, y, z] = spot(h, b), [ux, uz] = [[0, 1], [1, 0], [0, -1], [-1, 0]][b.s], [X, Z] = toWorld(h, x + ux * (M.cell / 2 + off), z + uz * (M.cell / 2 + off)); return [X, h.y + y + 1.3, Z]; };
const soldier = (game, h, i, j, f) => { const p = game.add('A', null); p.s = Object.assign(newSoldier(), { id: p.id }); spawnSoldier(p.s, game.current.map, [0, 0]); game.combat.fresh(p); p.alive = true; p.safeTill = 0; const [x, z] = toWorld(h, (i + 0.5) * M.cell - h.w * M.cell / 2, (j + 0.5) * M.cell - h.d * M.cell / 2); Object.assign(p.s, { x, z, y: h.y + f * M.storey, grounded: true, act: 0 }); return p; };

const ROUNDS = Number(process.env.ROUNDS) || 60, loose = (h) => [...falling(h, skeleton(h)).keys()];
// Whatever is solid and does not hang together with the ground, by its place alone (nothing in common with stands.js but the
// boxes): two parts hang together when they share a side or an edge, not when they meet at a corner
function adrift(h) {
  const B = h.solids.filter((p) => p.block.f > 0 || !/^(floor|base|doorstep|gatestep)/.test(KINDS[p.block.k])).map((p) => ({ p, a: [p.x0, Math.min(p.b0, p.b1), p.z0], b: [p.x1, Math.max(p.t0, p.t1), p.z1] })), seen = new Set(B.filter((o) => o.a[1] < 0.1)), todo = [...seen];
  while (todo.length) { const o = todo.pop(); for (const q of B) { if (seen.has(q)) continue; const d = [0, 1, 2].map((i) => Math.min(o.b[i], q.b[i]) - Math.max(o.a[i], q.a[i])); if (d.every((v) => v > -0.06) && d.filter((v) => v > 0.05).length > 1) { seen.add(q); todo.push(q); } } }
  return B.filter((o) => !seen.has(o)).map((o) => `${KINDS[o.p.block.k]} f${o.p.block.f}`);
}
test('nothing falls in a house that is whole, of any kind', () => {
  let n = 0; for (const type of Object.keys(TYPES)) for (let seed = 1; seed < 40; seed++) { const h = place(land(), { type, seed, x: 3.3, z: -4.1, t: seed & 15 }); if (!h) continue; n++; assert.deepEqual(loose(h).map((k) => `${kindOf(h.b[k])} ${JSON.stringify(h.b[k])}`), [], `${type} ${seed}`); } assert.ok(n > 100);
});
test('a rocket opens a wall where it struck, more take the rest away, and one can walk in', () => {
  const { h, game, map } = put('house', 5), n = h.b.findIndex((b) => b.f === 0 && b.k === K.wall), b = h.b[n], g = gridOf(b, h.m), at = before(h, b), inside = before(h, b, -0.6), blocked = () => !!meet(map, ...at, ...inside), left = () => g.solid - bits(b.m);
  assert.ok(blocked()); game.combat.blast(BOOM.rocket, ...at, null); assert.equal(b.st, DAMAGED); assert.ok(!blocked()); assert.ok(left() > g.solid * 0.15 && left() < g.solid - 2, `${left()} of ${g.solid} left`); let was = left(); run(game, 120); assert.ok(left() < was, 'more falls out after it'); was = left(); game.combat.blast(BOOM.rocket, ...at, null); run(game, 120); assert.ok(left() <= was);
  const s = newSoldier(); spawnSoldier(s, map, [0, 0]); const out = before(h, b, 2.5), way = Math.atan2(inside[0] - out[0], inside[2] - out[2]); Object.assign(s, { x: out[0], z: out[2], y: groundAt(map, out[0], out[2], 1e4), act: 0 }); for (let i = 0; i < 260; i++) step(map, s, { seq: 0, mx: 0, mz: 1, yaw: way, pitch: 0, buttons: 0, cmd: 0 });
  const [u, w] = toHouse(h, s.x, s.z); assert.ok(Math.abs(u) < h.w * M.cell / 2 && Math.abs(w) < h.d * M.cell / 2);
});
test('twenty hits, twenty different holes, each where it was hit, in every material', () => {
  for (const mat of [PLASTER, STONE, WOOD]) { const seen = new Set(), sizes = [], r = mulberry32(5 + mat); for (let k = 0; k < 20; k++) {
    const { h, game, b, n } = panel(mat, r), [x, y, z] = before(h, b), [ux, uz] = [toWorld({ ...h, x: 0, z: 0 }, ...quarter(b.s, 1, 0))].flat(), a = (r() - 0.5) * 1.8, v = 0.3 + r() * 1.9; game.combat.blast(BOOM.rocket, x + ux * a, y - 1.3 + v, z + uz * a, null); const g = gridOf(b, mat); assert.ok(b.m, 'something broke'); seen.add(b.m); sizes.push(bits(b.m));
    let U = 0, V = 0; for (let c = 0; c < g.n; c++) if (bit(b.m, c)) { U += (g.xs[c % g.w] + g.xs[c % g.w + 1]) / 2; V += (g.ys[Math.floor(c / g.w)] + g.ys[Math.floor(c / g.w) + 1]) / 2; } const e = Math.hypot(U / bits(b.m) - a, V / bits(b.m) - v); if (b.st === DAMAGED) assert.ok(e < 0.85, `the hole is ${e} m off`); assert.ok(n >= 0); }
    assert.equal(seen.size, 20, `${seen.size} different in ${mat}: ${sizes}`); }
});
test('what is solid is what is drawn: each piece left stops a bullet, each one gone lets it through', () => {
  const r = mulberry32(9); for (let k = 0; k < 40; k++) { const { map, h, b, n } = panel(k % 3, r), g = gridOf(b, h.m); let m = Math.floor(r() * 2 ** 32) >>> 0 & g.all; m = (m & ~g.none) >>> 0; change(map, h, [[n, DAMAGED, m]]); for (let c = 0; c < g.n; c++) { const u = (g.xs[c % g.w] + g.xs[c % g.w + 1]) / 2, v = (g.ys[Math.floor(c / g.w)] + g.ys[Math.floor(c / g.w) + 1]) / 2, [x, , z] = spot(h, b), P = (d) => { const [p, q] = quarter(b.s, u, M.cell / 2 + d); const [X, Z] = toWorld(h, x + p, z + q); return [X, h.y + b.f * M.storey + v, Z]; }; assert.equal(!!houseHit(map, ...P(0.3), ...P(-0.5).map((q, i) => q - P(0.3)[i])), !bit(m | g.none, c)); } }
});
test('bullets break boards soon, stone slowly, and one shot nothing', () => {
  const need = [PLASTER, STONE, WOOD].map((mat) => { const { h, game, b } = panel(mat, mulberry32(3)), at = before(h, b, 0); let k = 0; while (!b.m && k < 400) { game.ruins.bullet(h, b, ...at, null); k++; } return k; }); assert.ok(need[2] > 8 && need[2] < 30, `${need}`); assert.ok(need[1] > need[0] && need[0] > need[2] && need[1] < 80, `${need}`);
});
test('one grenade does not open a stone wall', () => { const { h, game, b } = panel(STONE, mulberry32(3)); game.combat.blast(BOOM.grenade, ...before(h, b), null); assert.equal(b.st, WHOLE); });
test('houses broken at random, many times: when all is still nothing hangs in the air, and nothing lies loose', () => {
  const r = mulberry32(11), types = Object.keys(TYPES); let stood = 0; for (let k = 0; k < ROUNDS; k++) {
    const { h, game } = put(types[k % 4], 3 + k); h.m = Math.floor(k / 4) % 3; h.made.length = 0; change(game.current.map, h, []); game.ruins.luck = r; assert.deepEqual(adrift(h), [], 'whole');
    for (let i = 0, n = 1 + Math.floor(r() * 5); i < n; i++) { const [x, z] = toWorld(h, (r() - 0.5) * (h.w * M.cell + 1), (r() - 0.5) * (h.d * M.cell + 1)); game.combat.blast([BOOM.rocket, BOOM.rocket, BOOM.light, BOOM.grenade, BOOM.heavy][Math.floor(r() * 5)], x, h.y + r() * (h.n * 3 + 3), z, null); run(game, Math.floor(r() * 90)); }
    run(game, 420); assert.equal(game.ruins.parts.length, 0); assert.deepEqual(loose(h), []); assert.deepEqual(adrift(h), [], `${types[k % 4]} ${k}`); stood += !game.ruins.falls.has(h); }
  assert.ok(stood > ROUNDS * 0.2 && stood < ROUNDS, `${stood} still stood`);
});
test('a roof falls with the beam and the posts under it, row after row, and nothing hangs in the air', () => {
  const { h, game } = put('house', 5); for (const [n, b] of h.b.entries()) if ((kindOf(b) === 'band' && b.f === h.n && b.s === 0) || (kindOf(b) === 'corner' && b.f === h.n - 1 && spot(h, b)[2] > 0)) change(game.current.map, h, [[n, GONE, 0]]); game.ruins.due.set(h, 0); run(game, 240); const roof = h.b.filter((b) => kindOf(b) === 'roof' && b.s === 0); assert.ok(roof.reduce((n, b) => n + bits(b.m), 0) > roof.length * 9, 'more than half of that side came down'); assert.deepEqual(loose(h), []);
});
test('with half its walls gone a house comes down, and leaves rubble one stands on', () => {
  for (const type of ['cottage', 'house', 'tall', 'barn']) { const { h, game, map } = put(type, 9); game.ruins.give(h); run(game, 40); assert.ok(h.b.some((b) => b.f > 0 && b.st !== GONE), 'time to run'); run(game, 60);
    assert.ok(h.b.every((b) => b.f === 0 || b.st === GONE), type); assert.deepEqual(loose(h), []); const heap = h.b.find((b) => b.k === K.floor && b.f === 0 && b.st === GONE) || h.b.find((b) => b.k === K.floor && b.f === 0 && b.st); assert.ok(heap); const [x, , z] = spot(h, heap), [X, Z] = toWorld(h, x + (heap.s ? 0 : 0), z - 0.6); assert.ok(groundAt(map, X, Z, 1e3) > h.y + 0.4); }
});
test('rockets alone bring a cottage down in the end', () => { const { h, game } = put('cottage', 3); let shots = 0; const walls = h.b.filter((b) => b.f === 0 && kindOf(b) === 'wall'); for (let k = 0; k < 40 && !game.ruins.falls.has(h); k++) { const b = walls.filter((q) => q.st !== GONE).sort((p, q) => bits(p.m) - bits(q.m))[0]; if (!b) break; game.combat.blast(BOOM.rocket, ...before(h, b), null); shots++; run(game, 100); } assert.ok(game.ruins.falls.has(h)); assert.ok(shots >= 4 && shots <= 9, `${shots} rockets`); });
test('whoever stands on a floor that goes falls down; whoever is under the house is hurt and never inside the rubble', () => {
  const { h, game, map } = put('house', 5), n = h.b.findIndex((b) => b.k === K.floor && b.f === 1), b = h.b[n], p = soldier(game, h, b.i, b.j, 1); const go = (k) => { for (let i = 0; i < k; i++) { game.update(); step(map, p.s, { seq: 0, mx: 0, mz: 0, yaw: 0, pitch: 0, buttons: 0, cmd: 0 }); } };
  go(5); assert.ok(p.s.y > h.y + 2.9); change(map, h, [[n, GONE, 2 ** 30 - 1]]); go(90); assert.ok(Math.abs(p.s.y - h.y) < 0.1, `${p.s.y - h.y}`); p.s.hp = 100; game.ruins.give(h); go(70); assert.ok(p.s.hp < 40); assert.ok(p.s.y > h.y - 0.1); assert.ok(p.s.y >= groundAt(map, p.s.x, p.s.z, h.y + 1.3) - 0.3 || p.s.dead);
});
test('those who watch and those who come later have the same house as the server', () => {
  const { h, game, map } = put('house', 5), first = unpackHouses(packHouses(map.houses.list)), theirs = land(); setHouses(theirs, first); const got = []; game.breakMessage = (n, list) => (got.push([n, list.map((q) => [...q])]), new Uint8Array(1)); const b = h.b.find((q) => q.k === K.wall && q.f === 0); for (let i = 0; i < 3; i++) game.combat.blast(BOOM.heavy, ...before(h, b), null); run(game, 200);
  for (const [n, list] of got) change(theirs, theirs.houses.list[n], list); const state = (q) => q.b.map((o) => `${o.st}.${o.m}`).join(); assert.equal(state(theirs.houses.list[0]), state(h)); const later = raise(unpackHouses(packHouses(map.houses.list))[0]); assert.equal(state(later), state(h)); const shape = (q) => q.solids.map((p) => [p.x0, p.x1, p.z0, p.z1, p.b0, p.t0].map((v) => v.toFixed(4)).join()).join(';'); assert.equal(shape(later), shape(h)); assert.equal(shape(theirs.houses.list[0]), shape(h));
  assert.ok(game.ruins.mend(h)); assert.ok(h.b.every((q) => q.st === WHOLE)); assert.deepEqual(loose(h), []);
});
test('the testing list: the house looked at in another material, whole again and just as solid', () => {
  const { map, h, game } = put('house', 5), T = new Testing(game), boxes = h.solids.length, m = h.m; game.combat.blast(BOOM.rocket, ...before(h, h.b.find((b) => b.f === 0 && b.k === K.wall)), null); const seen = new Set([m]);
  for (let k = 0; k < 3; k++) { const old = map.houses.list[0], a = T.material(old), now = map.houses.list[0]; assert.ok(a.ok); assert.notEqual(now, old); assert.equal(map.houses.list.length, 1); assert.ok(now.b.every((b) => b.st === WHOLE && !b.m)); assert.equal(now.solids.length, boxes); seen.add(now.m); game.update(); } assert.equal(seen.size, 3); assert.equal(map.houses.list[0].m, m);
});
test('every block of every kind of house stands a blast right at it, and whoever joins afterwards comes in', () => {
  let steps = 0;   // (steps before the doors are only built where the land slopes)
  for (const type of Object.keys(TYPES)) for (const m of [PLASTER, STONE, WOOD]) { const { map, h, game } = put(type, 9, 9, sloping()); steps += h.b.some((b) => /step$/.test(KINDS[b.k])); h.m = m; h.made.length = 0; change(map, h, []); h.b.forEach((b, n) => { const p = piecesOf(h, b, WHOLE)[0]; if (!p) return; const [X, Z] = toWorld(h, (p.x0 + p.x1) / 2, (p.z0 + p.z1) / 2); game.combat.blast(BOOM.grenade, X, h.y + (p.t0 + p.t1) / 2 + 0.1, Z, null); if (n % 40 === 0) run(game, 5); }); run(game, 200); assert.ok(comes(game), type); }
  assert.ok(steps > 0);
});
const sloping = () => { const m = land(), w = Math.sqrt(m.h.length); for (let i = 0; i < m.h.length; i++) m.h[i] = 20 + (i % w) * 0.1; return m; };
const comes = (game) => { const h = {}, sent = [], conn = { open: true, bufferedAmount: 0, send: (m) => sent.push(m), on: (k, f) => { h[k] = f; }, close() {} }; game.connect(conn); h.message(new Writer(64).u8(C.HELLO).u8(VERSION).str('').str('Late').u8(0).u8(0).str('').bytes(), true); const p = [...game.players.values()].at(-1); h.message(writePlace(new Writer(32).u8(C.READY).str(game.current.hash).u8(0), null).bytes(), true); const n = sent.length; run(game, 12); assert.ok(p.alive); return sent.length > n; };
test('a fault in one part of the match does not keep anyone out, and what failed is not tried again for ever', () => {
  const { game } = put('house', 5), said = []; game.guarded = true; game.log = (...a) => said.push(a); let tries = 0; game.ruins.blast = () => { tries++; throw new Error('broken on purpose'); };
  game.combat.nades.push({ x: 3, y: 21, z: 8, vx: 0, vy: 0, vz: 0, t: 1e3, by: null }); game.garage.update = () => { throw new Error('and this one each tick'); }; run(game, 30); assert.equal(tries, 1); assert.equal(said.length, 2); assert.ok(comes(game));
});
