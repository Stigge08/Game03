// A map seen from straight above as a small picture, without the graphics chip: the editor's six to choose from are drawn by this in
// the worker that makes them. Gives RGBA, size times size
import { heightAt, waterAt } from '/shared/terrain.js';
import { SAND } from '/shared/sea.js';
const LOOK = { northern: [[96, 100, 66], [120, 108, 82], [42, 56, 38], 70], autumn: [[158, 128, 62], [172, 140, 84], [168, 96, 34], 105], winter: [[222, 228, 234], [232, 236, 240], [74, 92, 84], 105], tropical: [[74, 138, 52], [110, 142, 70], [28, 78, 30], 400] };   // low land, high land, trees, where snow begins
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), lim = (v) => Math.min(1, Math.max(0, v)), LOW = [104, 128, 66], HIGH = [126, 124, 84], ROCK = [128, 122, 112], SNOW = [236, 240, 244], BEACH = [206, 190, 146], WATER = [62, 112, 130], DEEP = [26, 62, 92], SIDE = [[86, 168, 255], [255, 96, 84]];
export function sketch(map, size = 192) {
  const px = new Uint8ClampedArray(size * size * 4), step = map.size / size, at = (v) => (v + 0.5) * step - map.half, to = (v) => (v + map.half) / step, sea = map.meta.sea, [low, high, wood, cold] = LOOK[map.meta.look] || [LOW, HIGH, [38, 62, 34], 105];
  const put = (x, y, c, a = 1) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= size || y >= size) return; const o = (y * size + x) * 4; for (let i = 0; i < 3; i++) px[o + i] += (c[i] - px[o + i]) * a; }, disc = (x, y, r, c, a = 1) => { for (let b = -Math.ceil(r); b <= r; b++) for (let d = -Math.ceil(r); d <= r; d++) { const l = Math.hypot(d, b); if (l <= r + 0.5) put(x + d, y + b, c, a * lim(r + 0.5 - l)); } };
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = at(i), z = at(j), h = heightAt(map, x, z), w = waterAt(map, x, z), gx = heightAt(map, x + 4, z) - heightAt(map, x - 4, z), gz = heightAt(map, x, z + 4) - heightAt(map, x, z - 4), steep = Math.hypot(gx, gz) / 8; let c;
    if (w !== null && w > h) c = mix(WATER, DEEP, lim((w - h) / 9)); else { c = mix(mix(low, high, lim(h / 60)), ROCK, lim((steep - 0.5) * 3)); c = mix(c, SNOW, lim((h - cold) / 25) * lim(1.5 - steep)); if (sea && h - sea.level < SAND) c = BEACH; const k = lim(0.5 + (gx + gz) * 0.055) * 0.75 + 0.6; c = c.map((v) => v * k); }
    const o = (j * size + i) * 4; px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = 255;
  }
  const T = map.trees; if (T) for (let i = 0; i < T.n; i++) put(to(T.x[i]), to(T.z[i]), wood, 0.5);
  for (const r of map.meta.roads || []) for (let i = 1; i + 3 < r.length; i += 2) { const l = Math.hypot(r[i + 2] - r[i], r[i + 3] - r[i + 1]), n = Math.max(1, Math.ceil(l / step)); for (let k = 0; k <= n; k++) put(to(r[i] + (r[i + 2] - r[i]) * k / n), to(r[i + 1] + (r[i + 3] - r[i + 1]) * k / n), [214, 190, 142], 0.85); }
  for (const h of map.houses?.list || []) disc(to(h.x), to(h.z), 1, [236, 228, 214]);
  const B = map.meta.battle; if (B) { B.bases.forEach((b, i) => { disc(to(b.x), to(b.z), size * 0.042, [12, 16, 16]); disc(to(b.x), to(b.z), size * 0.032, SIDE[i]); }); for (const f of B.flags) { disc(to(f.x), to(f.z), size * 0.029, [12, 16, 16]); disc(to(f.x), to(f.z), size * 0.02, [255, 180, 60]); } }
  return px;
}
