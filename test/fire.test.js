import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankMap } from '../shared/terrain.js';
import { ASH, GRASS, HEAT, MOST_FIRE, WOOD, aged, bare, burning, fuel, midOf, plotOf } from '../shared/fire.js';
import { plant } from '../shared/trees.js';
import { newCar } from '../shared/car.js';
import { readFire, writeFire } from '../shared/protocol.js';
import { Reader, Writer } from '../fieldkit/wire/codec.js';
import { Game } from '../server/game.js';

const dryDay = { wet: 0, lying: 0, wind: 0.35 }, dice = (n = 7) => () => { n = (n * 1103515245 + 12345) & 0x7fffffff; return n / 0x7fffffff; };
// a match on flat grass, its weather held; run(seconds)
function match(weather = dryDay, trees = false) {
  const map = blankMap(1024); map.meta.course = null; map.meta.spawn = { x: 400, z: 400 }; if (trees) map.trees = plant(map); const g = new Game({ hash: 'x', map }, { cars: false }), f = g.fire; f.luck = dice(); Object.defineProperty(f, 'weather', { get: () => weather, set() {} });
  const add = (n, x, z) => { const p = g.add(n, null); g.spawn(p, { x, z }); Object.assign(p.s, { x, z, y: 0 }); p.safeTill = 0; return p; }; return { g, f, map, add, run: (s) => { for (let i = 0; i < s * 60; i++) g.update(); } };
}
test('dry grass catches; wet grass, snow, the course and what burns already do not', () => {
  const a = match(); assert.ok(a.f.kindle(50, 50, 5, null)); assert.ok(!a.f.kindle(50, 50, 5, null), 'twice');
  assert.ok(!match({ wet: 0.5, lying: 0, wind: 1 }).f.kindle(50, 50, 5, null)); assert.ok(!match({ wet: 0, lying: 0.8, wind: 1 }).f.kindle(50, 50, 5, null));
  const m = blankMap(1024); m.meta.course = { x: 0, y: 0, z: 0 }; assert.equal(fuel(m, plotOf(m, 0, 5)), 0); assert.equal(fuel(m, plotOf(m, 100, 5)), 1); assert.equal(fuel(m, plotOf(m, 9999, 5)), 0);
});
test('it runs with the wind, ends by itself, and the grass comes back', () => {
  const { f, map, run } = match(); f.kindle(0, 0, 6, null); let most = 0; for (let s = 0; s < 120; s++) { run(1); most = Math.max(most, map.fire.size); }
  const at = [...map.fire.keys()].map((c) => midOf(map, c)), ahead = Math.max(...at.map(([x, z]) => x * 0.83 + z * 0.55)), behind = -Math.min(...at.map(([x, z]) => x * 0.83 + z * 0.55)); assert.ok(most > 12 && most < MOST_FIRE, `${most} squares`); assert.ok(ahead > behind * 1.3, `${ahead} m with the wind, ${behind} against it`);
  for (const [c, t] of map.fire) assert.ok(aged(t, f.now) > GRASS, `${c} still burns`); run(ASH + 5); assert.equal(map.fire.size, 0); assert.equal(f.by.size, 0);
});
test('rain puts it out', () => { const sky = { ...dryDay }, { f, map, run } = match(sky); f.kindle(0, 0, 8, null); run(6); const n = map.fire.size; sky.wet = 0.9; run(6); assert.equal(map.fire.size, n); for (const c of map.fire.keys()) assert.ok(!burning(map, ...((m) => [m[0], 0, m[1]])(midOf(map, c)), f.now)); });
test('it hurts who stands in it, not beside, above or after it; the one who lit it is named; a car burns too', () => {
  const { g, f, map, add, run } = match(), a = add('a', 2, 2), b = add('b', 22, 2), by = add('c', -80, 0); f.light(plotOf(map, 2, 2), 0, by); assert.equal(map.fire.size, 1); const who = new Set(), harm = g.combat.harm; g.combat.harm = function (p, q, ...r) { who.add(q); return harm.call(this, p, q, ...r); }; const c = newCar(map, 2, 2, 0); map.cars = [c]; g.garage.update = () => {};
  run(3.6); assert.ok(a.s.hp <= 100 - HEAT * 4 && a.s.hp > 60, `${a.s.hp}`); assert.equal(b.s.hp, 100); assert.deepEqual([...who], [by]); assert.ok(c.hp < 100); assert.ok(!burning(map, 2, 3, 2, f.now), 'above it'); run(20); assert.equal(a.s.hp, 0, 'he stayed in it'); assert.ok(!burning(map, 2, 0, 2, f.now));
});
test('trees burn longer, and thin ones fall', () => {
  const { f, map, run } = match(dryDay, true), T = map.trees; assert.ok(T.n > 100); let thin = -1; for (let k = 0; k < T.n && thin < 0; k++) if (T.r[k] < 0.13) thin = k; const c = plotOf(map, T.x[thin], T.z[thin]); assert.equal(fuel(map, c), 2); f.light(c, 0, null); run(20); assert.ok(burning(map, ...((m) => [m[0], 0, m[1]])(midOf(map, c)), f.now)); assert.ok(!T.down.has(thin)); run(WOOD); assert.ok(T.down.has(thin), 'burned through');
});
test('over the wire', () => { const m = new Map([[65535, 65535], [3, 0]]), w = new Writer(64); writeFire(w, m); assert.deepEqual(readFire(new Reader(w.bytes())), m); assert.equal(aged(65530, 4), 10); assert.equal(aged(5, 4), 0); });
test('a rocket lights the grass it strikes, not one bursting high above it, nor in the benchmark', () => {
  const lit = (y, harmless) => { const { g, f, map } = match(); g.combat.harmless = harmless; f.luck = () => 0; g.combat.blast(0, 60, y, 60, null); return map.fire.size; }; assert.equal(lit(0.2, false), 1); assert.equal(lit(8, false), 0); assert.equal(lit(0.2, true), 0);
});
test('nobody is burnt on a road that leads through the fire', () => {
  const { f, map } = match(); map.meta.roads = [[1.2, 2, -40, 2, 40]]; f.light(plotOf(map, 2, 2), 0, null); const at = f.now + 5;
  assert.ok(bare(map, 2, 2)); assert.ok(!burning(map, 2, 0, 2, at)); assert.ok(!bare(map, 3.7, 2)); assert.ok(burning(map, 3.7, 0, 2, at));
});
