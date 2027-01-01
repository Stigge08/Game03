// Where the trees stand, worked out from the finished land: the server and every browser plant the same woods, so nothing
// about them is sent. Only sums that every JavaScript engine rounds alike are used here (no sin, cos or hypot). A soldier
// walks round the trunks, bullets stop in them, and whoever falls among them lies against them.
import { clamp, hash2, valueNoise } from '../fieldkit/core/math.js';
import { heightAt, waterAt } from './terrain.js';
import { SAND } from './sea.js';

// the spruces of assets/trees/spruce (its manifest: height, the trunk's radius, the crown's); test/trees.test.js compares
export const KINDS = [{ id: 'a', tall: 17.55, trunk: 0.224, crown: 3.2 }, { id: 'b', tall: 13.06, trunk: 0.167, crown: 2.64 }, { id: 'c', tall: 20.55, trunk: 0.258, crown: 2.91 }];
const STEP = 5, SEED = 7411, CELL = 8;   // one place for a tree every STEP metres; CELL: the squares they are found by
const smooth = (a, b, v) => { const t = v <= a ? 0 : v >= b ? 1 : (v - a) / (b - a); return t * t * (3 - 2 * t); };
// how far a place is from the edge of the nearest road (metres, less than 0 on it). roads: [half width, x, z, x, z, …]
export function offRoad(roads, x, z) {
  let near = Infinity; for (const q of roads || []) for (let i = 1; i + 3 < q.length; i += 2) { const ax = q[i], az = q[i + 1], dx = q[i + 2] - ax, dz = q[i + 3] - az, l = dx * dx + dz * dz, t = l ? Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l)) : 0, u = x - ax - dx * t, v = z - az - dz * t, d = Math.sqrt(u * u + v * v) - q[0]; if (d < near) near = d; } return near;
}
// the share of the trees that stays at a place (map.meta.thin): from the middle of a thinned wood out to its full thickness
function stays(map, x, z) { let k = 1; for (const [a, b, r, share] of map.meta.thin || []) { const d = ((x - a) * (x - a) + (z - b) * (z - b)) / (r * r); if (d < 1) k = Math.min(k, share + (1 - share) * smooth(0.6, 1, d)); } return k; }
// trees planted or cleared by hand (map.meta.grown, painted in the editor: roads.js), the latest on top
function grown(map, x, z, k) { for (const [a, b, r, share] of map.meta.grown) { const d = ((x - a) * (x - a) + (z - b) * (z - b)) / (r * r); if (d < 1) k = share + (k - share) * smooth(0.7, 1, d); } return k; }
// ground kept open. A map that says itself where (map.meta.clear) is taken at its word, and its roads are free; otherwise
// round the spawn, the course, and the lane the practice soldiers stand in
function open(map, x, z) {
  if (map.meta.clear) return map.meta.clear.some(([a, b, r]) => (x - a) * (x - a) + (z - b) * (z - b) < r * r) || offRoad(map.meta.roads, x, z) < 2.5;
  const s = map.meta.spawn, c = map.meta.course, dx = x - s.x, dz = z - s.z; if (dx * dx + dz * dz < 1600 || (dx > -38 && dx < 38 && dz > 0 && dz < 100)) return true;
  return !!c && x > c.x - 24 && x < c.x + 24 && z > c.z - 16 && z < c.z + 34;
}
export function plant(map) {
  const n = Math.floor(map.size / STEP), [seed, share] = map.meta.woods || [0, 0.5], W = SEED + seed * 16, from = 0.5 + (0.5 - share) * 0.16, T = { n: 0, x: [], y: [], z: [], scale: [], turn: [], kind: [], r: [], down: new Map() };
  for (let j = 2; j < n - 2; j++) for (let i = 2; i < n - 2; i++) {
    const X = i * STEP - map.half, Z = j * STEP - map.half, big = valueNoise(X / 170 + 40, Z / 170 + 40, W) * 0.6 + valueNoise(X / 61 + 40, Z / 61 + 40, W + 1) * 0.28 + valueNoise(X / 23 + 40, Z / 23 + 40, W + 2) * 0.12, own = share ? smooth(from, from + 0.12, big) : 0, wood = map.meta.grown ? grown(map, X, Z, own) : own, luck = hash2(i, j, SEED + 3);
    if (luck > wood * 0.9 + (wood < own * 0.5 ? 0 : 0.006) || !(share || wood)) continue;
    const x = Math.round((X + (0.5 + (hash2(i, j, SEED + 4) - 0.5) * 0.76) * STEP) * 32) / 32, z = Math.round((Z + (0.5 + (hash2(i, j, SEED + 5) - 0.5) * 0.76) * STEP) * 32) / 32, y = heightAt(map, x, z);
    const high = smooth(56, 90, y + (big - 0.5) * 60), gx = (heightAt(map, x + 1.5, z) - heightAt(map, x - 1.5, z)) / 3, gz = (heightAt(map, x, z + 1.5) - heightAt(map, x, z - 1.5)) / 3, steep = gx * gx + gz * gz;
    if (hash2(i, j, SEED + 6) < Math.max(high * 1.08, smooth(0.35, 0.95, steep)) || open(map, x, z) || (map.meta.sea && y < map.meta.sea.level + SAND) || (map.meta.thin && hash2(i, j, SEED + 10) > stays(map, x, z))) continue;   // (thinner towards the tree line and on steep ground)
    let dry = true; for (const [a, b] of [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]]) { const w = waterAt(map, x + a, z + b); if (w !== null && y < w + 0.7) dry = false; } if (!dry) continue;
    const kind = Math.floor(hash2(i, j, SEED + 7) * 3), scale = Math.fround((0.66 + 0.5 * hash2(i, j, SEED + 8)) * (0.8 + 0.2 * wood) * (1 - 0.38 * high));   // (smaller at the edge of a wood and high up)
    T.x.push(x); T.y.push(Math.fround(y - 0.12 * Math.sqrt(steep))); T.z.push(z); T.scale.push(scale); T.turn.push(hash2(i, j, SEED + 9)); T.kind.push(kind); T.r.push(KINDS[kind].trunk * scale); T.n++;
  }
  // which of them reach into each square
  const w = Math.ceil(map.size / CELL), lists = new Map(), at = (v) => Math.min(w - 1, Math.max(0, Math.floor((v + map.half) / CELL)));
  for (let k = 0; k < T.n; k++) for (let b = at(T.z[k] - T.r[k]); b <= at(T.z[k] + T.r[k]); b++) for (let a = at(T.x[k] - T.r[k]); a <= at(T.x[k] + T.r[k]); a++) { const q = b * w + a; if (lists.has(q)) lists.get(q).push(k); else lists.set(q, [k]); }
  T.cells = lists; T.w = w; return T;
}
// ---- felled ----  T.down: which trees lie, and which way each fell (tree: 0..255 of a turn, as it is sent).
// What it takes to break a trunk goes with the third power of how thick it is: a car's weight at 30 km/h takes a young
// tree (0.16 m), at 50 km/h a middling one, and stops dead at a big one. Fifty tonnes need a walking pace for nearly all.
export const MOST_DOWN = 250; const TOUGH = 6.6e6;
export const toBreak = (T, k) => TOUGH * T.r[k] * T.r[k] * T.r[k];   // kg m/s, straight on
// hit with so much (kg m/s) towards (dx, dz): does it fall?
export function fell(map, k, push, dx, dz) { const T = map.trees; if (push < toBreak(T, k) || T.down.size >= MOST_DOWN) return false; T.down.set(k, Math.round(Math.atan2(dx, dz) / Math.PI * 128 + 256) & 255); return true; }
export const fellTo = (b) => b / 128 * Math.PI;
// the trunks lying round a place, for wheels to roll over: [x, z, sin, cos, radius, length]
export function lying(map, x, z, r) { const T = map.trees, out = []; if (T?.down.size) for (const [k, b] of T.down) { const L = KINDS[T.kind[k]].tall * T.scale[k] * 0.6, X = T.x[k], Z = T.z[k], m = r + L; if ((X - x) ** 2 + (Z - z) ** 2 < m * m) out.push([X, Z, Math.sin(fellTo(b)), Math.cos(fellTo(b)), T.r[k], L]); } return out; }
// how much higher the ground is at (x, z) for a trunk lying there
export function over(logs, x, z) { let h = 0; for (const [X, Z, s, c, r, L] of logs) { const a = x - X, b = z - Z, on = a * s + b * c; if (on < 0.35 || on > L) continue; const off = Math.abs(a * c - b * s), w = r * (1 - 0.6 * on / L); if (off < w) h = Math.max(h, 1.7 * Math.sqrt(w * w - off * off)); } return h; }
const NONE = [];
// every trunk within r metres of a place (roughly: whole squares)
export function* near(map, x, z, r) {
  const T = map.trees; if (!T) return; const at = (v) => Math.min(T.w - 1, Math.max(0, Math.floor((v + map.half) / CELL))), i1 = at(x + r), j1 = at(z + r);
  for (let j = at(z - r); j <= j1; j++) for (let i = at(x - r); i <= i1; i++) for (const k of T.cells.get(j * T.w + i) || NONE) if (!T.down.has(k)) yield k;
}
// a standing circle of radius R, moved out of the trunks
export function around(map, x, z, R) {
  const T = map.trees; if (!T) return [x, z];
  for (const k of near(map, x, z, R)) { const dx = x - T.x[k], dz = z - T.z[k], m = T.r[k] + R, d2 = dx * dx + dz * dz; if (d2 >= m * m) continue; const d = Math.sqrt(d2); if (d < 1e-4) x = T.x[k] + m; else { x = T.x[k] + dx / d * m; z = T.z[k] + dz / d * m; } }
  return [x, z];
}
export function treeAt(map, x, z, r) { const T = map.trees; if (!T) return false; for (const k of near(map, x, z, r)) { const dx = x - T.x[k], dz = z - T.z[k], m = T.r[k] + r; if (dx * dx + dz * dz < m * m) return true; } return false; }
// the first trunk on the way from a along d: { t (0..1), x, y, z, nx, ny, nz, what } or null
export function trunkHit(map, ax, ay, az, dx, dy, dz) {
  const T = map.trees, l2 = dx * dx + dz * dz; if (!T || l2 < 1e-9) return null; let best = null;
  const gx = (ax + map.half) / CELL, gz = (az + map.half) / CELL, sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1, ex = dx ? Math.abs(CELL / dx) : 1e9, ez = dz ? Math.abs(CELL / dz) : 1e9;
  let i = Math.floor(gx), j = Math.floor(gz), tx = dx ? (dx > 0 ? i + 1 - gx : gx - i) * ex : 1e9, tz = dz ? (dz > 0 ? j + 1 - gz : gz - j) * ez : 1e9;
  for (let from = 0; from <= 1 && !(best && best.t < from);) {   // from square to square along the way
    if (i >= 0 && j >= 0 && i < T.w && j < T.w) for (const k of T.cells.get(j * T.w + i) || NONE) {
      if (T.down.has(k)) continue; const rx = ax - T.x[k], rz = az - T.z[k], b = rx * dx + rz * dz, tall = KINDS[T.kind[k]].tall * T.scale[k]; if (b >= 0) continue;
      const c = -b / l2, off = (rx + dx * c) ** 2 + (rz + dz * c) ** 2, up = ay + dy * c - T.y[k], r = T.r[k] * (1 - 0.9 * Math.max(0, up) / tall); if (up < -0.5 || up > tall || off >= r * r) continue;   // (thinner towards the top)
      const t = c - Math.sqrt((r * r - off) / l2); if (t < 0 || t > 1 || (best && t >= best.t)) continue; const x = ax + dx * t, z = az + dz * t, nx = (x - T.x[k]) / r, nz = (z - T.z[k]) / r; best = { t, x, y: ay + dy * t, z, nx, ny: 0, nz, what: 'wood' };
    }
    if (tx < tz) { from = tx; tx += ex; i += sx; } else { from = tz; tz += ez; j += sz; }
  }
  return best;
}
// How much of someone shows between the branches, 0 to 1. Measured from the models at the height of a body: kinds a and b
// are green to the ground and hide all that is within a metre of the trunk, less and less out to 2.4 m; c is a bare trunk.
// From s to q, d metres apart, at the heights y0 and y1. Bots see by it, and the aim help of gamepads.
export function branches(map, s, q, d, y0, y1) {
  const T = map.trees; if (!T || d < 2) return 1; const u = (q.x - s.x) / d, v = (q.z - s.z) / d, met = new Set(); let show = 1;
  for (let l = 3; l < d + 3 && show >= 0.3; l += 6) for (const k of near(map, s.x + u * l, s.z + v * l, 4.5)) {
    if (met.has(k)) continue; met.add(k); const x = T.x[k] - s.x, z = T.z[k] - s.z, on = x * u + z * v; if (on < 2.2 || on > d + 0.3) continue; const size = T.scale[k], off = Math.abs(x * v - z * u) / size, up = y0 + (y1 - y0) * on / d - T.y[k]; if (off > 2.4 || up > KINDS[T.kind[k]].tall * size * 0.6) continue;
    show *= 1 - (T.kind[k] === 2 ? (off < 0.7 ? 0.12 : 0) : 0.95 * clamp((2.4 - off) / 1.4, 0, 1));
  } return show;
}
