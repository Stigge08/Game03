import test from 'node:test';
import assert from 'node:assert/strict';
import { CELL, DRY, blankMap, dab, heightAt, quantize, waterAt } from '../shared/terrain.js';
import { Nav } from '../shared/nav.js';
import { Lake, fill, lake, levelAt, newLevel, river, settle, shift } from '../shared/water.js';

const land = (f) => { const m = blankMap(512), { n, half } = m; for (let k = 0; k < m.h.length; k++) m.h[k] = f((k % n) * CELL - half, Math.floor(k / n) * CELL - half); return m; }, flat = () => land(() => 5), wet = (m) => { let c = 0; for (let k = 0; k < m.h.length; k++) if (m.w[k] > m.h[k]) c++; return c; };
// no water stands beside land that is lower than it
function leaks(m) { const { n, h, w } = m; let c = 0; for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const k = j * n + i; if (w[k] > h[k]) for (const q of [k - 1, k + 1, k - n, k + n]) if (!(w[q] > h[q]) && h[q] < w[k] - 0.02) c++; } return c; }

test('a lake is painted, made larger, and digging beside it fills', () => {
  const m = flat(), L = newLevel(m, 0, 0, 20); assert.ok(L < 5 && L > 4); lake(m, 0, 0, 20, L); const one = wet(m); assert.ok(one > 200); assert.equal(leaks(m), 0); for (let x = 0; x <= 40; x += 8) lake(m, x, 0, 20, levelAt(m, x - 8, 0)); const two = wet(m); assert.ok(two > one * 1.6); assert.equal(leaks(m), 0);
  const was = m.h.slice(); for (let i = 0; i < 12; i++) dab(m, 'lower', 0, 24, 14, 0.5); assert.ok(settle(m, was) > 20); assert.ok(wet(m) > two + 20); assert.equal(leaks(m), 0); assert.ok(Math.abs(waterAt(m, 0, 24) - L) < 0.03);
});
test('a hollow away from water stays dry, and a lake does not run out over low land', () => {
  const m = land((x) => (x > 20 ? -10 : 5)); let was = m.h.slice(); for (let i = 0; i < 12; i++) dab(m, 'lower', -150, 0, 12, 0.5); assert.equal(settle(m, was), 0); assert.equal(wet(m), 0);
  lake(m, -20, 0, 14, 4.6); was = m.h.slice(); for (let i = 0; i < 10; i++) dab(m, 'lower', 4, 0, 26, 0.5); settle(m, was); assert.equal(leaks(m), 0); assert.equal(levelAt(m, 60, 0), null); assert.ok(wet(m) < 1500);
});
test('a lake goes up and down and comes back', () => {
  const m = land((x, z) => Math.hypot(x, z) / 10); lake(m, 0, 0, 20, 1.5); quantize(m); const was = { h: m.h.slice(), w: m.w.slice() }, one = wet(m);
  const up = shift(m, was, 0, 0, 2); assert.equal(up.why, ''); assert.ok(wet(m) > one * 1.5); assert.equal(leaks(m), 0); shift(m, was, 0, 0, -1); assert.ok(wet(m) < one); assert.equal(leaks(m), 0); let far = 0; for (let k = 0; k < m.w.length; k++) if (m.w[k] > DRY && !(m.w[k] > m.h[k])) far++; assert.ok(far < 900);
  shift(m, was, 0, 0, 0); assert.deepEqual(m.h, was.h); assert.match(shift(m, was, 0, 0, 24).why, /too low/); assert.deepEqual(m.w, was.w);
  const f = flat(); lake(f, 0, 0, 20, 4.6); const q = shift(f, { h: f.h.slice(), w: f.w.slice() }, 0, 0, 3); assert.ok(q.banked); assert.equal(leaks(f), 0); assert.ok(wet(f) < 900);
});
test('a river runs down from either end, joins water and never climbs', () => {
  for (const turn of [false, true]) {
    const m = land((x) => 30 - (x + 256) * 0.06); lake(m, 150, 0, 25, newLevel(m, 150, 0, 25)); const end = levelAt(m, 150, 0), line = [[-180, -40], [-60, 30], [40, -20], [150, 0]]; if (turn) line.reverse(); assert.equal(river(m, line), ''); quantize(m);
    let last = Infinity; for (const x of [-170, -120, -60, 0, 60, 110, 150]) { const z = -40 + 0, y = levelAt(m, x, x < -60 ? (x + 180) / 120 * 70 - 40 : x < 40 ? 30 - (x + 60) / 2 : -20 + (x - 40) / 110 * 20, 12); assert.ok(y !== null, `water at ${x}`); assert.ok(y <= last + 0.03); last = y; } assert.ok(Math.abs(last - end) < 0.05); assert.equal(leaks(m), 0);
  }
});
test('a river made longer up the hill, one that ends on land, and one that can not be', () => {
  const m = land((x) => 30 - (x + 256) * 0.06); assert.equal(river(m, [[-60, 0], [100, 10]]), ''); const one = wet(m); assert.equal(river(m, [[-60, 0], [-200, -30]]), ''); assert.ok(wet(m) > one + 150); assert.ok(levelAt(m, -190, -28, 8) > levelAt(m, 0, 4, 8));
  const wall = land((x) => (Math.abs(x) < 20 ? 80 : 10)), h = wall.h.slice(); assert.match(river(wall, [[-120, 0], [120, 0]]), /too high/); assert.deepEqual(wall.h, h);
});
test('water is filled up with earth', () => { const m = flat(); lake(m, 0, 0, 24, 4.6); const one = wet(m); fill(m, 20, 0, 14); assert.ok(wet(m) < one * 0.85); assert.equal(leaks(m), 0); assert.ok(heightAt(m, 18, 0) > 4.6); fill(m, 0, 0, 40); assert.equal(wet(m), 0); for (const v of m.w) assert.ok(v <= DRY); });
test('a lake beside other water leaves it alone', () => { const m = flat(); lake(m, 60, 0, 20, 1); const one = wet(m); for (let x = 0; x <= 40; x += 6) lake(m, x, 0, 20, 4.6); assert.equal(leaks(m), 0); assert.ok(wet(m) > one + 250); assert.ok(Math.abs(levelAt(m, 62, 0) - 1) < 0.03); });
test('a river is as wide and as deep as it was drawn', () => {
  for (const [half, deep] of [[5, 1.5], [15, 4], [40, 7]]) { const m = land((x) => 30 - (x + 256) * 0.04); assert.equal(river(m, [[-170, 0], [170, 0]], half, 3, deep), ''); quantize(m); let wide = 0, most = 0, n = 0; for (let x = -60; x <= 60; x += 20) { let w = 0; for (let z = -120; z <= 120; z++) { const y = waterAt(m, x, z), h = heightAt(m, x, z); if (y !== null && y > h) { w++; most = Math.max(most, y - h); } } wide += w; n++; } assert.ok(Math.abs(wide / n - half * 2) < 4 + half * 0.15, `${wide / n} m wide for ${half * 2}`); assert.ok(most > deep * 0.8 && most < deep + 1.8, `${most} m deep for ${deep}`); }
});
test('a river from lake to lake is a way for a boat from end to end, also aslant and narrow, with no bar where it runs in', () => {
  for (const [a, b] of [[[-180, -60], [180, 60]], [[-170, -150], [170, 150]], [[-180, 0], [180, 0]]]) { const m = flat(); lake(m, ...a, 50, 4.5); lake(m, ...b, 50, 4.2); assert.equal(river(m, [a.map((v) => v * 0.78), b.map((v) => v * 0.78)], 7, 1, 2.8), ''); quantize(m); assert.equal(leaks(m), 0); const nav = new Nav(m, false, true), d = nav.field(...a)[nav.at(...b)]; assert.ok(d < 1e4, `no way from ${a} to ${b}`); }
  const m = flat(); lake(m, 0, 0, 40, 4.5); const was = m.h.slice(); assert.equal(river(m, [[-30, 0], [30, 0]], 7, 1, 9), ''); assert.ok(heightAt(m, 24, 0) < -3, 'drawn in water it is dug deeper there'); assert.ok(m.h.every((h, k) => h <= was[k]));
});
test('a lake painted over a river takes the river in, from any end and across', () => {
  for (const [name, pts] of Object.entries({ down: [-50, -35, -20, -5, 10, 25, 40].map((x) => [x, 0]), up: [40, 25, 10, -5, -20, -35, -50].map((x) => [x, 0]), across: [-45, -30, -15, 0, 15, 30].map((z) => [0, z]) })) {
    const m = land((x) => 30 - (x + 256) * 0.05); assert.equal(river(m, [[-200, 0], [200, 0]], 6, 1, 2), ''); quantize(m); const far = levelAt(m, -150, 0), end = levelAt(m, 150, 0), L = new Lake(m, ...pts[0], 24, 3); for (const p of pts) L.dab(...p); L.done(); quantize(m); assert.ok(L.ran, name); assert.equal(leaks(m), 0, `${name} leaks`);
    for (const [x, z] of pts) for (const [a, b] of [[0, 0], [12, 0], [-12, 0], [0, 12], [0, -12]]) { const y = waterAt(m, x + a, z + b); assert.ok(Math.abs(y - L.level) < 0.03 && heightAt(m, x + a, z + b) < y - 0.3, `${name}: at ${x + a} ${z + b} the water is at ${y}, the lake at ${L.level}`); }
    let was = Infinity; for (let x = -190; x < 180; x += 2) { const y = levelAt(m, x, 0, 5); assert.ok(y !== null && y < was + 0.06, `${name}: it climbs at ${x}: ${was} to ${y}`); was = Math.min(was, y); } assert.ok(Math.abs(levelAt(m, -150, 0) - far) < 0.03 && Math.abs(levelAt(m, 150, 0) - end) < 0.03, 'further off the river is as it was');
  }
});
test('a lake made larger beside another lake still leaves that one alone', () => { const m = flat(); lake(m, 60, 0, 20, 1); const L = new Lake(m, 0, 0, 20); for (let x = 0; x <= 40; x += 6) L.dab(x, 0); L.done(); assert.equal(leaks(m), 0); assert.ok(Math.abs(levelAt(m, 62, 0) - 1) < 0.03 && L.level > 4); });
