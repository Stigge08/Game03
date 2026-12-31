import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generate, encodeMap, decodeMap, heightAt, waterAt, dab, quantize, DRY } from '../shared/terrain.js';
import { SAND, distances, flood, reaches } from '../shared/sea.js';
const make = (kind, s, o = {}) => generate({ size: 512, kind, seedSea: s, seedLand: s + 1, seedMountains: s * 3, seedWater: s * 5, ...o }), wet = (m) => m.w.reduce((n, w, k) => n + (w > m.h[k] ? 1 : 0), 0) / m.w.length;
const maps = [make('coast', 1), make('coast', 2, { sea: 0.4 }), make('island', 3), make('islands', 4), make('islands', 5, { islands: 8, sea: 0.75 })];
test('about as much is sea as was asked for, and nothing leaks', () => {
  for (const m of maps) {
    assert.ok(Math.abs(wet(m) - m.meta.params.sea) < 0.12, `${m.meta.params.kind}: ${wet(m)} for ${m.meta.params.sea}`);
    for (let j = 1; j < m.n - 1; j++) for (let i = 1; i < m.n - 1; i++) { const k = j * m.n + i; if (m.w[k] > m.h[k]) for (const q of [k - 1, k + 1, k - m.n, k + m.n]) assert.ok(m.w[q] > DRY || m.h[q] >= m.w[k], `leak at ${i},${j}`); }
  }
});
test('at its open sides a map is sea from corner to corner; a coast has one, islands four', () => {
  for (const m of maps) { const { open } = m.meta.sea, n = m.n; assert.equal([1, 2, 4, 8].filter((b) => open & b).length, m.meta.params.kind === 'coast' ? 1 : 4); for (const [b, at] of [[1, (q) => q * n + n - 1], [2, (q) => q * n], [4, (q) => (n - 1) * n + q], [8, (q) => q]]) if (open & b) for (let q = 0; q < n; q++) assert.ok(m.h[at(q)] < -1, `land at the edge: ${m.h[at(q)]}`); }
});
test('an archipelago is more than one island: from the first one cannot walk to all the land', () => {
  const m = maps[3], seen = new Uint8Array(m.h.length), parts = []; for (let k = 0; k < seen.length; k++) if (!seen[k] && m.h[k] > 0) { let c = 0; const l = [k]; seen[k] = 1; while (l.length) { const q = l.pop(); c++; for (const p of [q - 1, q + 1, q - m.n, q + m.n]) if (p >= 0 && p < seen.length && !seen[p] && m.h[p] > 0) { seen[p] = 1; l.push(p); } } if (c > 200) parts.push(c); }
  assert.ok(parts.length >= 3, `${parts}`);
});
test('one starts on dry land, no tree stands on a beach or in the water, and the file keeps the sea', () => {
  for (const m of maps) {
    const { x, z } = m.meta.spawn, d = decodeMap(encodeMap(m)); assert.ok(heightAt(m, x, z) > 0.5 && waterAt(m, x, z) === null); assert.equal(m.meta.course, null);
    assert.deepEqual(d.meta.sea, m.meta.sea); assert.ok(d.h.every((v, i) => v === m.h[i]) && d.w.every((v, i) => v === m.w[i])); for (let k = 0; k < d.trees.n; k++) assert.ok(heightAt(d, d.trees.x[k], d.trees.z[k]) >= SAND);
  }
});
test('a harbour dug at the shore fills with sea, a pit inland stays dry, and an island raised comes out of it', () => {
  const m = decodeMap(encodeMap(maps[2])), { n } = m, land = distances(n, ((w) => (k) => w[k])(reaches(m))); let shore = -1, inland = 0; for (let k = 0; k < land.length; k++) { if (land[k] === 20 && shore < 0) shore = k; if (land[k] > land[inland]) inland = k; }
  const at = (k) => [(k % n) * 2 - m.half, Math.floor(k / n) * 2 - m.half], [a, b] = at(shore), [c, d] = at(inland); for (let t = 0; t < 12; t++) dab(m, 'lower', a, b, 26, 2); for (let t = 0; t < 90; t++) dab(m, 'lower', c, d, 14, 2); flood(quantize(m));
  assert.equal(waterAt(m, a, b), 0); assert.ok(heightAt(m, a, b) < 0); assert.ok(heightAt(m, c, d) < 0 && waterAt(m, c, d) !== 0);
  const e = 240; for (let t = 0; t < 30; t++) dab(m, 'raise', e, e, 14, 2); flood(quantize(m)); assert.ok(heightAt(m, e, e) > 5); assert.equal(reaches(m)[Math.round((e + m.half) / 2) * n + Math.round((e + m.half) / 2)], 0);
});
test('a file with nonsense for a sea is refused', () => { const m = decodeMap(encodeMap(maps[0])); for (const sea of [{ level: 0, open: 0 }, { level: 0, open: 16 }, { level: 'x', open: 1 }]) { m.meta.sea = sea; assert.throws(() => decodeMap(encodeMap(m))); } });
