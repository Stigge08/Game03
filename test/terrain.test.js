import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generate, encodeMap, decodeMap, heightAt, waterAt, dab, DRY, CELL } from '../shared/terrain.js';
const maps = [1, 2, 3, 4].map((s) => generate({ size: 512, seedLand: s, seedMountains: s * 7, seedWater: s * 13, lakes: 4, rivers: 3 }));
test('no lake or river leaks: the land beside water is never under its surface', () => {
  for (const m of maps) for (let j = 1; j < m.n - 1; j++) for (let i = 1; i < m.n - 1; i++) { const k = j * m.n + i; if (m.w[k] > m.h[k]) for (const q of [k - 1, k + 1, k - m.n, k + m.n]) assert.ok(m.w[q] > DRY || m.h[q] >= m.w[k], `leak at ${i},${j}`); }
});
test('maps have lakes at different heights, mountains, and a level dry course', () => {
  for (const m of maps) {
    assert.ok(m.meta.made.lakes >= 2 && m.meta.made.rivers >= 1); let hi = -1e9; for (const h of m.h) hi = Math.max(hi, h); assert.ok(hi > 90);
    const c = m.meta.course; for (let z = -6; z <= 17; z += 1) for (let x = -9; x <= 8; x += 1) { assert.ok(Math.abs(heightAt(m, c.x + x, c.z + z) - c.y) < 0.03); assert.equal(waterAt(m, c.x + x, c.z + z), null); }
  }
});
test('a map survives its file exactly; broken files are refused', () => {
  const m = maps[0], b = encodeMap(m), d = decodeMap(b); assert.ok(d.h.every((v, i) => v === m.h[i]) && d.w.every((v, i) => v === m.w[i])); assert.deepEqual(d.meta.course, m.meta.course);
  for (const bad of [new Uint8Array(3), b.subarray(0, b.length - 2), new Uint8Array(b.length)]) assert.throws(() => decodeMap(bad));
});
test('sculpting changes the land under the brush only, and never the course', () => {
  const m = decodeMap(encodeMap(maps[1])), c = m.meta.course, was = heightAt(m, c.x + 80, c.z), far = heightAt(m, c.x + 80, c.z + 40);
  dab(m, 'raise', c.x + 80, c.z, 20, 5); assert.ok(heightAt(m, c.x + 80, c.z) > was + 4); assert.equal(heightAt(m, c.x + 80, c.z + 40), far);
  dab(m, 'raise', c.x, c.z, 20, 5); assert.ok(Math.abs(heightAt(m, c.x, c.z) - c.y) < 0.03);
});
