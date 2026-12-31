import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Steps, keyOf, spread, stepTo } from '../public/js/spawns.js';

test('a push goes to the next place that way', () => {
  const P = [{ x: 0, y: 0 }, { x: 100, y: 10 }, { x: 60, y: 90 }, { x: 300, y: 0 }, { x: -50, y: -200 }], go = (i, x, y) => stepTo(P.map((p, k) => (k === i ? { x: NaN, y: 0 } : p)), P[i], x, y);
  assert.equal(go(0, 1, 0), 1); assert.equal(go(1, 1, 0), 3); assert.equal(go(0, 0, 1), 2); assert.equal(go(0, 0, -1), 4); assert.equal(go(3, 1, 0), -1, 'nothing there: he stays'); assert.equal(go(3, -1, 0), 1); assert.equal(stepTo(P, P[0], 0, 0), -1);
});
test('every place is reached with the four ways of the cross, however they lie', () => {
  let n = 7; const luck = () => (n = (n * 16807) % 2147483647) / 2147483647; for (let k = 0; k < 400; k++) { const P = Array.from({ length: 2 + Math.floor(luck() * 9) }, () => ({ x: luck() * 700, y: luck() * 700 })), seen = new Set([0]), ring = [0];
    while (ring.length) { const i = ring.pop(); for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const j = stepTo(P.map((p, q) => (q === i ? { x: NaN, y: 0 } : p)), P[i], x, y); if (j >= 0 && !seen.has(j)) { seen.add(j); ring.push(j); } } } assert.equal(seen.size, P.length, `${seen.size} of ${P.length}`); }
});
test('mates never lie over a place, nor over each other', () => {
  const at = spread([{ x: 0, y: 0 }], [{ x: 0, y: 0, id: 3 }, { x: 2, y: 1, id: 4 }, { x: -1, y: 0, id: 9 }, { x: 200, y: 0, id: 5 }]); assert.deepEqual([at[3].x, at[3].y], [200, 0], 'whoever is clear stays'); at.forEach((p, i) => { assert.ok(Math.hypot(p.x, p.y) > 25); for (const q of at.slice(i + 1)) assert.ok(Math.hypot(p.x - q.x, p.y - q.y) > 15); });
});
test('held, it goes on at an easy pace; a new push counts at once', () => {
  const s = new Steps(); assert.deepEqual(s.read(0, 1, 0.016), [0, 1]); let n = 0; for (let t = 0; t < 1; t += 0.01) if (s.read(0, 1, 0.01)) n++; assert.ok(n >= 3 && n <= 4, `${n}`); assert.equal(s.read(0, 0, 0.01), null); assert.ok(s.read(1, 0, 0.01)); assert.equal(keyOf({ mate: 3, x: 1, z: 2 }), 'm3'); assert.equal(keyOf({ x: 1, z: 2 }), '1,2'); assert.equal(keyOf(null), '');
});
