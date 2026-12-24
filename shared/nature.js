// What lies and grows between the trees: ferns in their shade, junipers on open slopes, stones along the water, in scree,
// in gullies and under cliffs. These are rules, not places: they follow from the land of any map, from its own seed and its
// amount of each kind (map.meta.nature, see terrain.js), as the woods do (trees.js). The same for everyone and nothing sent,
// so only sums that every engine rounds alike. Nobody bumps into these: they are for the eye, so only browsers ask for them.
// They come in patches with bare ground between. Ferns and stones are asked for square by square, when someone comes near.
// Each thing has an `id` that stays its own while the map's seed does, whatever the amounts: a map file can later name
// one to leave out or move. Drawing (public/js/render/nature.js) takes these lists as they are.
import { hash2, valueNoise } from '../fieldkit/core/math.js';
import { heightAt, waterAt } from './terrain.js';
import { near, open, smooth, treeAt } from './trees.js';

export const SQUARE = 16, STONES = 3;
const seedOf = (map) => (9203 + Math.imul(map.meta.nature?.seed ?? 1, 64)) | 0, much = (map, kind) => map.meta.nature?.[kind] ?? 1;
// how the ground runs at a place: [slope along x, along z, how steep (0 level .. 1 upright, as the ground's shader has it)]
function lie(map, x, z, r = 1) { const a = (heightAt(map, x + r, z) - heightAt(map, x - r, z)) / (2 * r), b = (heightAt(map, x, z + r) - heightAt(map, x, z - r)) / (2 * r); return [a, b, 1 - 1 / Math.sqrt(1 + a * a + b * b)]; }
// how far above the nearest water, looking r metres round; 99 where there is none
function over(map, x, z, y, r) { let o = 99; for (const [a, b] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) { const w = waterAt(map, x + a, z + b); if (w !== null) o = Math.min(o, y - w); } return o; }
const patch = (x, z, size, seed) => valueNoise(x / size + 40, z / size + 40, seed) * 0.7 + valueNoise(x / size * 2.7 + 40, z / size * 2.7 + 40, seed + 1) * 0.3;
const list = () => ({ n: 0, x: [], y: [], z: [], scale: [], turn: [], gx: [], gz: [], kind: [], luck: [], id: [] });
function put(l, x, y, z, scale, turn, gx, gz, kind, luck, id) { l.id.push(id); l.x.push(x); l.y.push(y); l.z.push(z); l.scale.push(scale); l.turn.push(turn); l.gx.push(gx); l.gz.push(gz); l.kind.push(kind); l.luck.push(luck); l.n++; }
const spot = (map, i, step, a) => i * step - map.half + (0.08 + a * 0.84) * step;

export function junipers(map) {
  const S = 3, n = Math.floor(map.size / S), out = list(), SEED = seedOf(map), amount = much(map, 'junipers');
  for (let j = 2; j < n - 2; j++) for (let i = 2; i < n - 2; i++) {
    const X = i * S - map.half, Z = j * S - map.half, p = patch(X, Z, 46, SEED), many = smooth(0.56, 0.74, p); if (hash2(i, j, SEED + 2) > (many * 0.34 + 0.0012) * amount) continue;
    const x = spot(map, i, S, hash2(i, j, SEED + 3)), z = spot(map, j, S, hash2(i, j, SEED + 4)), y = heightAt(map, x, z); if (y > 88 || open(map, x, z)) continue;
    const [gx, gz, steep] = lie(map, x, z, 1.5); if (steep > 0.17 || hash2(i, j, SEED + 5) > 0.3 + smooth(0.004, 0.035, steep) || over(map, x, z, y, 6) < 2 || treeAt(map, x, z, 3.2)) continue;   // (dry, and more of it on a slope)
    const size = hash2(i, j, SEED + 6); put(out, x, y - 0.05, z, 0.5 + 0.75 * size * (0.6 + 0.4 * many), hash2(i, j, SEED + 7), gx, gz, 0, hash2(i, j, SEED + 8), j * n + i);
  }
  return out;
}
// the ferns and stones of one square: a, b count squares from the map's corner
export function square(map, a, b) {
  const ferns = list(), stones = list(), X = a * SQUARE - map.half, Z = b * SQUARE - map.half, SEED = seedOf(map), fern = much(map, 'ferns') * 0.42, stone = much(map, 'stones') * 0.3; if (a < 0 || b < 0 || X >= map.half || Z >= map.half) return { ferns, stones };
  let wood = false; for (const _ of near(map, X + SQUARE / 2, Z + SQUARE / 2, SQUARE / 2 + 4)) { wood = true; break; }
  if (wood && fern) { const S = 1, n = SQUARE / S; for (let v = 0; v < n; v++) for (let u = 0; u < n; u++) {
    const i = a * n + u, j = b * n + v, x = spot(map, i, S, hash2(i, j, SEED + 10)), z = spot(map, j, S, hash2(i, j, SEED + 11)), many = smooth(0.5, 0.68, patch(x, z, 15, SEED + 12)); if (hash2(i, j, SEED + 14) > many * fern) continue;
    let d = 99; for (const k of near(map, x, z, 4.5)) { const p = x - map.trees.x[k], q = z - map.trees.z[k]; d = Math.min(d, p * p + q * q); } if (d < 0.35 || d > 18 || open(map, x, z)) continue;   // (in the shade of a tree, not in its trunk)
    const y = heightAt(map, x, z), [gx, gz, steep] = lie(map, x, z); if (y > 70 || steep > 0.22 || over(map, x, z, y, 3) < 0.5) continue;
    put(ferns, x, y - 0.03, z, 0.6 + 0.7 * hash2(i, j, SEED + 15) * (0.5 + 0.5 * many), hash2(i, j, SEED + 16), gx, gz, 0, hash2(i, j, SEED + 17), j * 4096 + i);
  } }
  const S = 0.8, n = SQUARE / S; for (let v = 0; v < n; v++) for (let u = 0; u < n; u++) {
    const i = a * n + u, j = b * n + v, luck = hash2(i, j, SEED + 20); if (luck > stone) continue;
    const x = spot(map, i, S, hash2(i, j, SEED + 21)), z = spot(map, j, S, hash2(i, j, SEED + 22)), many = smooth(0.4, 0.72, patch(x, z, 11, SEED + 23)); if (luck > many * stone) continue;
    const y = heightAt(map, x, z), [gx, gz, steep] = lie(map, x, z), up = over(map, x, z, y, 3); let most = 0;
    if (up < 1.3) most = smooth(-0.45, -0.1, up) * (1 - smooth(0.7, 1.3, up)) * (1 - smooth(0.2, 0.35, steep)) * 0.75;   // along the water, some of them in it
    else { most = smooth(0.12, 0.18, steep) * (1 - smooth(0.26, 0.36, steep)) * 0.6; if (steep < 0.2) { const g = Math.sqrt(gx * gx + gz * gz) + 1e-6, above = lie(map, x + gx / g * 5, z + gz / g * 5)[2]; most = Math.max(most, smooth(0.24, 0.38, above) * 0.85); } most = Math.max(most, smooth(72, 88, y) * (1 - smooth(0.24, 0.34, steep)) * 0.3); const low = (heightAt(map, x + 5, z) + heightAt(map, x - 5, z) + heightAt(map, x, z + 5) + heightAt(map, x, z - 5)) / 4 - y; most = Math.max(most, smooth(0.45, 1.3, low) * (1 - smooth(0.2, 0.32, steep)) * 0.7); }   // scree, what fell from a cliff, the bare ground high up, and gullies, where it all ends
    if (luck > many * most * stone || open(map, x, z) || treeAt(map, x, z, 0.3)) continue;
    const big = hash2(i, j, SEED + 24), scale = 0.6 + 0.5 * hash2(i, j, SEED + 25) + 0.45 * big * big * big * big, kind = Math.floor(hash2(i, j, SEED + 26) * STONES), tip = (hash2(i, j, SEED + 27) - 0.5) * 0.3, tap = (hash2(i, j, SEED + 28) - 0.5) * 0.3;
    const r = 0.3 * scale; let foot = 0; for (const [p, q] of [[r, 0], [-r, 0], [0, r], [0, -r]]) foot = Math.min(foot, heightAt(map, x + p, z + q) - y - p * gx - q * gz);   // (where the ground falls away faster than it leans, it sits deeper)
    put(stones, x, y + foot - (0.02 + 0.05 * hash2(i, j, SEED + 29) + 0.25 * steep + 0.22 * (Math.abs(tip) + Math.abs(tap))) * scale, z, scale, hash2(i, j, SEED + 30), gx * 0.9 + tip, gz * 0.9 + tap, kind, hash2(i, j, SEED + 31), j * 4096 + i);
  }
  return { ferns, stones };
}
