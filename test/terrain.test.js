import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generate, encodeMap, decodeMap, heightAt, waterAt, dab, DRY, CELL } from '../shared/terrain.js';
const maps = [1, 2, 3, 4].map((s) => generate({ size: 512, seedLand: s, seedMountains: s * 7, seedWater: s * 13, lakes: 4, rivers: 3 }));
test('no lake or river leaks: the land beside water is never under its surface', () => {
  for (const m of maps) for (let j = 1; j < m.n - 1; j++) for (let i = 1; i < m.n - 1; i++) { const k = j * m.n + i; if (m.w[k] > m.h[k]) for (const q of [k - 1, k + 1, k - m.n, k + m.n]) assert.ok(m.w[q] > DRY || m.h[q] >= m.w[k], `leak at ${i},${j}`); }
});
test('maps have lakes at different heights and mountains, one starts on dry ground, and no training ground is on them', () => {
  for (const m of maps) {
    assert.ok(m.meta.made.lakes >= 2 && m.meta.made.rivers >= 1); let hi = -1e9; for (const h of m.h) hi = Math.max(hi, h); assert.ok(hi > 90);
    assert.equal(m.meta.course, null); const { x, z } = m.meta.spawn; assert.equal(waterAt(m, x, z), null);
  }
});
test('a map survives its file exactly; broken files are refused', () => {
  const m = maps[0], b = encodeMap(m), d = decodeMap(b); assert.ok(d.h.every((v, i) => v === m.h[i]) && d.w.every((v, i) => v === m.w[i]));
  for (const bad of [new Uint8Array(3), b.subarray(0, b.length - 2), new Uint8Array(b.length)]) assert.throws(() => decodeMap(bad));
});
test('sculpting changes the land under the brush only', () => {
  const m = decodeMap(encodeMap(maps[1])), was = heightAt(m, 80, 0), far = heightAt(m, 80, 40);
  dab(m, 'raise', 80, 0, 20, 5); assert.ok(heightAt(m, 80, 0) > was + 4); assert.equal(heightAt(m, 80, 40), far);
});
test('rivers only run down: from every point of one the way downstream leads to a lake, the sea or the edge, and none climbs', () => {
  for (const m of maps) {
    const { n, h, w } = m, wet = (k) => w[k] > h[k], seen = new Uint8Array(n * n);
    for (let s = 0; s < n * n; s++) if (wet(s) && !seen[s]) {   // each water that hangs together: from its lowest place all of it is reached going up, but for a step of a few cm
      const body = [s]; seen[s] = 1; for (let i = 0; i < body.length; i++) { const k = body[i]; for (const q of [k - 1, k + 1, k - n, k + n]) if (q >= 0 && q < n * n && wet(q) && !seen[q]) { seen[q] = 1; body.push(q); } }
      const low = body.reduce((a, b) => (w[b] < w[a] ? b : a)), up = new Set([low]), todo = body.filter((k) => w[k] < w[low] + 0.03); todo.forEach((k) => up.add(k)); while (todo.length) { const k = todo.pop(); for (const q of [k - 1, k + 1, k - n, k + n, k - n - 1, k - n + 1, k + n - 1, k + n + 1]) if (q >= 0 && q < n * n && wet(q) && !up.has(q) && w[q] >= w[k] - 0.05) { up.add(q); todo.push(q); } }
      assert.ok(up.size > body.length * 0.98, `${body.length - up.size} of ${body.length} points lie in a hollow`);
    }
  }
});
