// How heavy a map is to draw, worked out from what stands where: an estimate while one builds, within about a tenth. What counts is
// measured (the editor's Measure, npm run bench:map). The numbers were fitted to such tours of four maps: thousands of triangles in the
// heaviest picture of a fight at a place, by the trees and blocks of houses so near
import { heightAt, waterAt } from './terrain.js';
export const LIMIT = 1700000, GOOD = 0.9, TIGHT = 1.1;   // LIMIT: as in tools/bench/budgets.json; shares of it: below GOOD it is green, from TIGHT on red (an estimate may be a tenth off)
const W = { base: 1090, trees: [[40, 2.7], [110, 0.1], [260, 0.02]], blocks: [[35, 0.15]], fight: 1.06 }, S = 10;
export const colour = (share) => (share < GOOD ? 'green' : share < TIGHT ? 'yellow' : 'red');
// { share: of the limit at the heaviest place, x, z, trees and blocks there, spots: the heavy places, the heaviest first }
export function weigh(map) {
  const w = Math.ceil(map.size / S), T = map.trees, trees = new Float32Array((w + 1) ** 2), blocks = new Float32Array((w + 1) ** 2), at = (v) => Math.min(w - 1, Math.max(0, Math.floor((v + map.half) / S)));
  for (let k = 0; k < (T?.n || 0); k++) trees[(at(T.z[k]) + 1) * (w + 1) + at(T.x[k]) + 1]++; for (const h of map.houses?.list || []) blocks[(at(h.z) + 1) * (w + 1) + at(h.x) + 1] += h.b.length;
  for (const a of [trees, blocks]) for (let j = 1; j <= w; j++) for (let i = 1; i <= w; i++) a[j * (w + 1) + i] += a[(j - 1) * (w + 1) + i] + a[j * (w + 1) + i - 1] - a[(j - 1) * (w + 1) + i - 1];
  const sum = (a, i, j, r) => { const q = Math.round(r * 0.886 / S), i0 = Math.max(0, i - q), i1 = Math.min(w, i + q + 1), j0 = Math.max(0, j - q), j1 = Math.min(w, j + q + 1); return a[j1 * (w + 1) + i1] - a[j0 * (w + 1) + i1] - a[j1 * (w + 1) + i0] + a[j0 * (w + 1) + i0]; }, all = [];   // (a square as large as the circle)
  const B = map.meta.battle, spots0 = B ? [...B.flags, ...B.bases] : [];   // (only where people fight: within 260 m of a flag or base, and not up a mountain side)
  for (let j = 1; j < w - 1; j += 2) for (let i = 1; i < w - 1; i += 2) { const x = (i + 0.5) * S - map.half, z = (j + 0.5) * S - map.half, h = heightAt(map, x, z), u = waterAt(map, x, z); if (u !== null && u > h) continue; if (spots0.length && !spots0.some((p) => Math.hypot(p.x - x, p.z - z) < 260)) continue; if (Math.hypot(heightAt(map, x + 4, z) - heightAt(map, x - 4, z), heightAt(map, x, z + 4) - heightAt(map, x, z - 4)) > 4) continue; let v = W.base, was = 0; for (const [r, c] of W.trees) { const n = sum(trees, i, j, r); v += (n - was) * c; was = n; } was = 0; for (const [r, c] of W.blocks) { const n = sum(blocks, i, j, r); v += (n - was) * c; was = n; } all.push({ x, z, share: v * 1000 * W.fight / LIMIT, trees: sum(trees, i, j, 40), blocks: sum(blocks, i, j, 35) }); }
  all.sort((a, b) => b.share - a.share); const spots = []; for (const o of all) { if (spots.length > 7 || (spots.length && o.share < GOOD)) break; if (spots.every((q) => Math.hypot(q.x - o.x, q.z - o.z) > 90)) spots.push(o); } const top = spots[0] || { share: 0, x: 0, z: 0, trees: 0, blocks: 0 }; return { ...top, spots };
}
