import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { decodeMap, heightAt, waterAt } from '../shared/terrain.js';
import { KINDS, plant, treeAt, trunkHit } from '../shared/trees.js';
import { MOVE, landing, newSoldier, spawnSoldier, step } from '../shared/sim.js';
import { meet } from '../shared/bullets.js';

const map = decodeMap(readFileSync(new URL('../maps/official/valley.g3map', import.meta.url))), T = map.trees, far = (k, p) => Math.hypot(T.x[k] - p.x, T.z[k] - p.z);
test('the trees are the ones in the assets', () => {
  const m = JSON.parse(readFileSync(new URL('../assets/trees/spruce/manifest.json', import.meta.url)));
  m.variants.forEach((v, i) => { assert.equal(KINDS[i].id, v.id); assert.equal(KINDS[i].tall, v.height); assert.equal(KINDS[i].trunk, v.collision[0].radius); });
});
test('woods stand on dry land, off the spawn and the course, and the same every time', () => {
  assert.ok(T.n > 3000 && T.n < 12000, `${T.n} trees`);
  for (let k = 0; k < T.n; k++) { const w = waterAt(map, T.x[k], T.z[k]); assert.ok(w === null || T.y[k] > w, 'a tree in the water'); assert.ok(far(k, map.meta.spawn) > 39, 'a tree at the spawn'); assert.ok(Math.abs(heightAt(map, T.x[k], T.z[k]) - T.y[k]) < 0.2); }
  const again = plant(map), sum = (t) => createHash('sha256').update(JSON.stringify([t.x, t.y, t.z, t.scale, t.turn, t.kind])).digest('hex'); assert.equal(sum(again), sum(T));
  // a change here moves the woods of everyone's maps: do it on purpose, and bump VERSION in protocol.js
  assert.equal(sum(T).slice(0, 12), 'dde6e0daf6cf');
});
test('nobody walks through a trunk, or lands in one', () => {
  let k = 0; while (T.scale[k] < 0.9 || Math.abs(heightAt(map, T.x[k], T.z[k] - 6) - T.y[k]) > 1) k++;
  const s = newSoldier(); spawnSoldier(s, map, [0, 0], { x: T.x[k] + 0.05, z: T.z[k] - 4 }); let nearest = 9;
  for (let i = 0; i < 240; i++) { step(map, s, { seq: i, mx: 0, mz: 1, yaw: 0, pitch: 0, buttons: 0, cmd: 0 }); nearest = Math.min(nearest, far(k, s)); }
  assert.ok(nearest > T.r[k] + MOVE.radius - 0.01, `came within ${nearest}`); assert.ok(s.z > T.z[k] + 1, 'he slides round it and goes on');
  for (let i = 0; i < T.n; i += 97) { const p = landing(map, T.x[i], T.z[i]); assert.ok(!treeAt(map, p.x, p.z, 0.6)); }
});
test('a trunk stops a bullet, on the side it came from', () => {
  for (let k = 0; k < T.n; k += 211) {
    const y = T.y[k] + 2, x = T.x[k], z = T.z[k] - 1.2, h = trunkHit(map, x, y, z, 0, 0, 3); assert.ok(h && h.what === 'wood' && h.nz < -0.9, `tree ${k}`); assert.ok(Math.abs(h.z - (T.z[k] - T.r[k])) < 0.06);
    assert.equal(trunkHit(map, T.x[k], T.y[k] + 30, z, 0, 0, 3), null);
  }
  // along a line through the woods, the nearest trunk of all is the one that's met
  for (let i = 0; i < 300; i++) { const a = i * 0.7, ax = Math.sin(i * 3.1) * 380, az = Math.cos(i * 1.7) * 380, y = heightAt(map, ax, az) + 3, dx = Math.sin(a) * 60, dz = Math.cos(a) * 60, h = trunkHit(map, ax, y, az, dx, 0, dz); let best = 2;
    for (let k = 0; k < T.n; k++) { const r = T.r[k] * (1 - 0.9 * Math.max(0, y - T.y[k]) / (KINDS[T.kind[k]].tall * T.scale[k])), rx = ax - T.x[k], rz = az - T.z[k], b = (rx * dx + rz * dz) / 3600, c = (rx * rx + rz * rz - r * r) / 3600; if (y < T.y[k] - 0.5 || r <= T.r[k] * 0.1 || b >= 0 || b * b < c || c < 0) continue; const t = -b - Math.sqrt(b * b - c); if (t >= 0 && t <= 1) best = Math.min(best, t); }
    assert.ok(h ? Math.abs(h.t - best) < 1e-9 : best === 2, `line ${i}: ${h?.t} ${best}`); }
  const k = 0, m = meet(map, T.x[k], T.y[k] + 2, T.z[k] - 1.2, T.x[k], T.y[k] + 2, T.z[k] + 1.2); assert.equal(m.what, 'wood');
});
