// Makes the Ocean map, laid out for Breakthrough:  node tools/make-ocean.js <out>
// Written to maps/custom/<out>.g3map; it becomes official only by "Make official" in the editor. A long island between two hangar
// ships. The attack comes from the ship at -z: over the beach to A, on both sides of the mountain or through the canyon in it to B
// and C, then to D and E, with the defenders' ship beyond. What stands at the flags is made of the pieces of a military base (fort.js).
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodeMap, generate, heightAt, waterAt } from '../shared/terrain.js';
import { landAt, setDown } from '../shared/lay.js';
import { flood } from '../shared/sea.js';
import { shipFits } from '../shared/ships.js';
import { CONCRETE, K, M, DAMAGED, GONE, PLASTER, PROPS, STONE, WHOLE, WOOD, looseAt, raise, setHouses, snap, toHouse } from '../shared/houses.js';
import { plant } from '../shared/trees.js';
import { place } from '../shared/build.js';
import { buildings } from '../shared/fort.js';
import { modesOf } from '../shared/modes.js';
import { MapStore, sharedMaps } from '../server/maps.js';

const LAND = { kind: 'island', size: 1024, seedLand: 17, seedMountains: 119, seedWater: 221, seedSea: 527, sea: 0.86, long: 0.8, mountains: 0.6, hills: 0.5, peak: 110, beach: 0.6, lakes: 0, rivers: 0, seedPlace: 17, base1: 2, base2: 2, flags: 5, villages: 1, seedWoods: 17, woods: 0.4 };
const SHIPS = [[40, -400, 4], [-60, 415, 12]];
// How it is meant to play: the flags of one sector lie 115 to 145 m from those of the next, and three ways lead to each: along either
// coast, where a boat or a car helps, and the short one through the canyon, on foot and dangerous. On every way there is cover each 15 m.
// A over the beach, B and C on either side of the mountain, D and E behind it
export const FLAGS = [{ x: 4, z: -150 }, { x: -82, z: -44 }, { x: 68, z: -48 }, { x: -108, z: 84 }, { x: 40, z: 92 }];
const LEVEL = [[6, -154, 20, 11], [-84, -38, 22, 13], [70, -46, 22, 18], [-108, 86, 26, 18], [42, 94, 22, 17]];   // the ground made level at a flag: x, z, how far, how high
// the canyon: x, z, how high its floor lies. Straight in the middle
const CANYON = [[14, -84, 21], [-2, -62, 22.5], [2, -40, 24], [-14, -20, 26], [-14, 28, 26], [-6, 46, 25], [-14, 66, 23], [2, 90, 20]], FLOOR = 8;
const TRENCHES = [[[-6, -183], [10, -188], [26, -185], [44, -178]], [[12, -186], [18, -170], [14, -158]], [[6, -132], [16, -116], [13, -98]], [[22, 72], [38, 66], [56, 72]], [[40, 68], [42, 82]], [[-130, 60], [-112, 56], [-94, 60]], [[-100, -72], [-82, -76], [-64, -72]]];
// the ways, with cover beside them: every so many metres, [x, z, x, z, …]
const WAYS = [
  [12, 20, -218, 8, -178], [12, -28, -212, -12, -172], [12, 52, -206, 28, -170],   // from the water up to A
  [15, -14, -132, -36, -104, -58, -76], [15, 26, -130, 44, -100, 58, -76], [13, 8, -128, 12, -106, 14, -88],   // from A: to B, to C, to the canyon
  [12, 14, -84, -2, -62, 2, -40, -10, -24], [12, -10, 32, -6, 46, -14, 66, 2, 90],   // in the canyon, on both sides
  [15, -92, -20, -108, 6, -118, 34, -114, 60], [15, 70, -22, 66, 8, 66, 36, 56, 66],   // along the mountain: B to D, C to E
  [14, 4, 92, 22, 94], [14, -6, 96, -34, 112, -62, 106, -84, 94], [15, -92, 106, -62, 134, -30, 144, 4, 132, 30, 114],   // from the canyon to E and D, and from one to the other
  [16, -58, -196, -64, -164, -70, -130, -84, -96, -96, -70], [16, 70, -186, 92, -150, 104, -110, 100, -70, 88, -50], [17, 104, -30, 112, 10, 104, 50, 80, 84, 60, 94],   // the beaches
  [15, -84, 120, -70, 160, -56, 200, -52, 240], [15, 46, 116, 28, 150, 4, 180, -24, 214, -46, 244],   // the defenders' ways up from their shore
];
const smooth = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

function carve(map) {   // walls in steps, as layers of rock leave them; what is higher than they reach stays as it was
  const { n, half, h } = map, src = h.slice(); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = i * 2 - half, z = j * 2 - half; let best = 1e9, y = 0; if (Math.abs(x) > 90 || Math.abs(z) > 140) continue;
    for (let k = 0; k + 1 < CANYON.length; k++) { const [a, b, p] = CANYON[k], [c, d, q] = CANYON[k + 1], l = (c - a) ** 2 + (d - b) ** 2, t = Math.min(1, Math.max(0, ((x - a) * (c - a) + (z - b) * (d - b)) / l)), e = Math.hypot(x - a - (c - a) * t, z - b - (d - b) * t); if (e < best) { best = e; y = p + (q - p) * t; } }
    const wild = Math.sin(x * 0.31 + z * 0.11) * 0.9 + Math.sin(z * 0.23 - x * 0.17 + 2) * 1.1 + Math.sin(x * 0.07 + z * 0.61) * 0.5, off = Math.max(0, best - FLOOR - wild), step = 13 + 2 * wild, layer = Math.floor(off / 7.5), rest = off - layer * 7.5, wall = layer * step + Math.min(1, rest / 5) * (step - 1.2) + Math.max(0, rest - 5) * 0.48 + Math.max(0, off - 10) * 2.6;
    h[j * n + i] = Math.min(src[j * n + i], y + wall);
  }
}
function level(map) { const { n, half, h } = map; for (const [x, z, r, y] of LEVEL) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const d = Math.hypot(i * 2 - half - x, j * 2 - half - z) - r; if (d < 20) h[j * n + i] += (y - h[j * n + i]) * (1 - smooth(d / 20)); } }
function dig(map) {   // deep enough to crouch in unseen, with what was dug out as a low bank along either side
  const { n, half, h } = map, near = new Float32Array(n * n).fill(99); for (const T of TRENCHES) for (let k = 0; k + 1 < T.length; k++) { const [a, b] = T[k], [c, d] = T[k + 1], l = (c - a) ** 2 + (d - b) ** 2; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i * 2 - half, z = j * 2 - half; if (Math.abs(x - a) > 60 || Math.abs(z - b) > 60) continue; const t = Math.min(1, Math.max(0, ((x - a) * (c - a) + (z - b) * (d - b)) / l)); near[j * n + i] = Math.min(near[j * n + i], Math.hypot(x - a - (c - a) * t, z - b - (d - b) * t)); } }
  for (let k = 0; k < near.length; k++) if (near[k] < 7) h[k] += near[k] < 3.4 ? -1.35 * (1 - smooth((near[k] - 1.3) / 2.1)) : 0.4 * smooth((near[k] - 3.4) / 1) * (1 - smooth((near[k] - 4.6) / 2.4));
}
// earth filled in under whatever stands on a slope, falling away gently from its walls
function footing(map) {
  const { n, half, h } = map; for (const b of map.houses.list) { if (b.w > 6) continue; const X = b.w * C / 2 + 0.8, Z = b.d * C / 2 + 0.8, r = Math.hypot(X, Z) + 6, at = (v) => Math.min(n - 1, Math.max(0, Math.round((v + half) / 2)));
    for (let j = at(b.z - r); j <= at(b.z + r); j++) for (let i = at(b.x - r); i <= at(b.x + r); i++) { const [u, v] = toHouse(b, i * 2 - half, j * 2 - half), off = Math.hypot(Math.max(0, Math.abs(u) - X - 1.4), Math.max(0, Math.abs(v) - Z - 1.4)), k = j * n + i; h[k] = Math.max(h[k], Math.min(b.y - 0.04 - off * 0.6, h[k] + 5)); } }
}

// ---- what stands at the flags ----
const C = M.cell, block = (k, i, j, f = 0, s = 0, h = 0) => ({ k: K[k], i, j, f, s, st: WHOLE, h, m: 0 }), copy = (name) => { const { w, d, n, m, b } = buildings().find((o) => o.name === name); return { w, d, n, m, b: b.map((q) => ({ ...q })) }; };
const put = (map, o, x, z, t) => raise(snap({ ...o, x, z, y: heightAt(map, x, z) + 0.0625, t }));
// loose things in one square of 12 cells round (0, 0): [kind, x, z, quarter turns]
const things = (list) => ({ w: 12, d: 12, n: 1, m: CONCRETE, b: list.map(([k, x, z, q = 0]) => { const i = Math.floor(x / C + 6), j = Math.floor(z / C + 6); return block(k, i, j, 0, q, looseAt(x - (i - 5.5) * C, z - (j - 5.5) * C)); }) });
const bags = (...l) => things(l.map((q) => ['bags', ...q]));
// What the war has left of a house of the village's kit: its walls broken off at anything from knee to roof, high at the corners. gaps: ['ijs'] where one walks in
const COLS = 6, ROWS = 5, broken = (k, i, j, s, seed, low, high) => { const r = (n) => { const v = Math.sin(seed * 91.7 + i * 37.1 + j * 17.3 + s * 53.9 + n * 7.7) * 43758.5; return v - Math.floor(v); }; let m = 0; for (let c = 0; c < COLS; c++) { const end = Math.abs(c - 2.5) / 2.5, up = Math.min(ROWS, Math.max(2, Math.round(low + (high - low) * (end * 0.5 + r(c >> 1) * 0.6 + r(c + 9) * 0.25 - 0.15)))); for (let y = up; y < ROWS; y++) m |= 1 << (y * COLS + c); } return { ...block(k, i, j, 0, s), m: m >>> 0, st: m ? DAMAGED : WHOLE }; };
function ruin(w, d, seed, gaps, m = STONE, low = 2, high = 5) {
  const b = []; for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) b.push({ ...block('floor', i, j), st: (i * 3 + j * 5 + seed) % 4 === 0 ? GONE : (i + j + seed) % 3 === 0 ? DAMAGED : WHOLE });
  for (let i = 0; i < w; i++) for (const s of [0, 2]) wallOf(i, s ? 0 : d - 1, s); for (let j = 0; j < d; j++) for (const s of [1, 3]) wallOf(s === 1 ? w - 1 : 0, j, s);
  function wallOf(i, j, s) { if (!gaps.includes(`${i}${j}${s}`)) b.push(broken((i * 5 + j * 3 + s + seed) % 3 ? 'wall' : 'window', i, j, s, seed, low, high)); b.push(block('base', i, j, 0, s, 1)); } return { w, d, n: 1, m, b };
}
// a corner of a wall that is left standing: cover to kneel and to stand behind
const stub = (seed, m = STONE, low = 2) => ({ w: 2, d: 1, n: 1, m, b: [broken('wall', 0, 0, 0, seed, low, 4), broken('wall', 1, 0, 0, seed + 3, Math.max(3, low), 5), broken('wall', 1, 0, 1, seed + 5, low, 5), block('base', 0, 0, 0, 0, 1), block('base', 1, 0, 0, 0, 1), block('base', 1, 0, 0, 1, 1)] });
function outposts(map) {
  const at = (x, z, t, o) => put(map, o, x, z, t);
  return [
    // The flags stand among houses (HOUSES); here are the sandbags round each, and what is left of others
    at(4, -150, 0, bags([-4, -9], [8, -10], [-10, 1, 1], [12, 1, 1], [2.5, 4.5])), at(-3, -142, 15, stub(61, STONE, 4)), at(10, -142, 1, stub(64, PLASTER, 4)), at(-3, -129, 0, ruin(3, 2, 31, ['102', '110'], STONE, 3, 6)), at(20, -128, 1, stub(67, STONE, 4)),   // (and against whoever shoots down from the slope behind it)
    at(6, -172, 0, ruin(4, 2, 3, ['102', '210', '003'])),
    at(-82, -44, 0, bags([-7, -8], [6, -9], [10, -1, 1], [-11, 2, 1], [1, 8], [-6, 9])), at(-88, -66, 1, ruin(3, 2, 8, ['102', '110'], PLASTER)),
    at(70, -46, 0, bags([-3, -9.5], [0, 8], [12, -2, 1], [-10, 2, 1], [8, 8.5], [-9, -7])), at(66, -72, 15, ruin(3, 2, 5, ['102', '010', '211'])),
    at(40, 92, 0, bags([-6, -8], [7, -9], [0, 9], [-10, 1, 1], [11, 3, 1], [8, 10], [-8, 10])), at(56, 78, 2, ruin(3, 2, 11, ['002', '110'], PLASTER)), at(8, 78, 4, ruin(3, 2, 14, ['102', '110'])),
    at(-108, 84, 0, bags([-4, -6], [6, -4, 1], [3, 7], [-7, 4, 1], [1, -11])),
    // in the canyon: a farm that was there, its walls to go through or round
    at(-14, 6, 0, ruin(3, 3, 21, ['102', '110', '021', '203', '003'])), at(-1, -52, 1, ruin(2, 2, 24, ['002', '110', '101', '013'])), at(-9, 48, 15, ruin(2, 2, 27, ['102', '010', '001', '013'])),
    // on the beach: an old sea wall in pieces, and sandbags, to run between
    ...[[-76, -188], [-60, -206], [-44, -200], [-30, -212], [0, -222], [18, -214], [34, -212], [50, -205]].map(([x, z], i) => at(x, z, i & 1 ? (i * 3) % 4 : 14 + i % 3 & 15, i & 1 ? stub(i + 40) : spread([['bags', 0, -0.6], ['bags', 2.3, 1.2, 1]]))),
  ];
}
// something to hide behind, in a square of 3 cells: some of it low, some high enough to stand behind
const COVER = [
  [['bags', 0, -0.6], ['bags', 2.3, 1.2, 1]], null, [['bags', -1.4, 0], ['bags', 1.6, 1.8]], null, [['bags', 0, 0.8, 1], ['bags', -1.9, -0.9]], [['bags', 0, 0], ['bags', 0.2, 2.9]], null,
];   // (null: the corner of a wall)
const spread = (list) => ({ w: 3, d: 3, n: 1, m: CONCRETE, b: list.map(([k, x, z, q = 0]) => { const i = Math.min(2, Math.max(0, Math.floor(x / C + 1.5))), j = Math.min(2, Math.max(0, Math.floor(z / C + 1.5))); return block(k, i, j, 0, q, looseAt(x - (i - 1) * C, z - (j - 1) * C)); }) });
function covers(map, taken) {
  const out = [], free = (x, z, r) => [...taken, ...out].every((h) => { const [a, b] = toHouse(h, x, z); return Math.abs(a) > h.w * C / 2 + r || Math.abs(b) > h.d * C / 2 + r; }); let k = 0;
  for (const [every, ...p] of WAYS) { let left = every * 0.5; for (let i = 0; i + 3 < p.length; i += 2) { const [a, b, c, d] = p.slice(i, i + 4), l = Math.hypot(c - a, d - b), u = (c - a) / l, v = (d - b) / l; for (; left < l; left += every, k++) {
    const narrow = every < 13, side = k & 1 ? 1 : -1; let best = null; for (const e of narrow ? [5, 4.4] : [4.5, 6.5, 3, 8.5]) for (const s of [side, -side]) { const x = a + u * left + v * e * s, z = b + v * left - u * e * s; if (!free(x, z, narrow ? 3 : 4.5)) continue; let lo = 1e9, hi = -1e9; for (let q = 0; q < 8; q++) { const y = heightAt(map, x + Math.sin(q * Math.PI / 4) * 2.6, z + Math.cos(q * Math.PI / 4) * 2.6); lo = Math.min(lo, y); hi = Math.max(hi, y); } const wet = waterAt(map, x, z); if (wet !== null && wet > lo) continue; if (hi - lo < (best?.v ?? 1.5)) best = { x, z, v: hi - lo, y: (lo * 2 + hi) / 3 }; }
    if (!best) continue; const kinds = [0, 1, 2, 3, 4, 6, 5], t = ((Math.round(Math.atan2(u, v) / (Math.PI / 8)) + (k % 3) - 1) % 16 + 16) % 16; out.push(raise(snap({ ...(COVER[kinds[k % kinds.length]] ? spread(COVER[kinds[k % kinds.length]]) : stub(k, k % 4 === 1 ? PLASTER : STONE)), x: best.x, z: best.z, y: best.y, t }))); } left -= l; } }
  return out;
}
// type, seed, x, z, t, side of its door, built of: D is a village; a few houses stand along the ways
const HOUSES = [
  ['tall', 21, -16, -166, 15, 2, STONE], ['barn', 33, 30, -164, 2, 3, WOOD], ['house', 18, 24, -140, 1, 3, PLASTER], ['cottage', 9, -18, -142, 13, 1, STONE],
  ['tall', 35, -96, -22, 0, 2, PLASTER], ['house', 47, -76, -20, 15, 2, STONE], ['barn', 52, -108, -46, 0, 1, WOOD], ['cottage', 63, -58, -34, 12, 2, PLASTER], ['house', 71, -64, -62, 3, 0, STONE],
  ['barn', 82, 94, -54, 15, 3, WOOD], ['house', 93, 48, -66, 2, 0, PLASTER], ['cottage', 44, 46, -42, 12, 0, STONE], ['tall', 57, 78, -22, 1, 2, STONE], ['cottage', 66, 60, -20, 15, 2, WOOD],
  ['tall', 74, 22, 86, 12, 0, STONE], ['house', 85, 64, 98, 4, 0, PLASTER], ['barn', 96, 46, 118, 15, 1, WOOD], ['house', 27, 22, 108, 13, 0, STONE],
  ['tall', 11, -120, 70, 2, 0, STONE], ['house', 41, -94, 70, 15, 0, PLASTER], ['cottage', 7, -130, 86, 4, 1, WOOD], ['house', 23, -88, 86, 12, 1, PLASTER], ['barn', 14, -90, 104, 13, 1, WOOD], ['house', 61, -118, 102, 1, 2, PLASTER], ['cottage', 3, -104, 112, 0, 2, STONE], ['cottage', 31, -134, 104, 3, 1, PLASTER],
  ['cottage', 55, -28, -112, 1, 2, WOOD], ['house', 62, 40, -112, 15, 2, PLASTER], ['cottage', 8, 58, 14, 4, 1, PLASTER], ['cottage', 77, -120, 20, 12, 1, WOOD], ['house', 13, -104, 36, 13, 1, PLASTER], ['cottage', 17, -14, 140, 2, 0, WOOD], ['barn', 45, -44, 168, 15, 2, WOOD], ['house', 91, -8, 186, 0, 0, PLASTER], ['cottage', 29, -56, 142, 1, 0, STONE],
];
export function ocean(log = () => {}) {
  const map = generate(LAND, log); carve(map); level(map); dig(map); flood(map); map.meta.name = 'ocean'; map.meta.look = 'tropical'; const bare = map.h.slice(), missing = []; map.meta.woods = [LAND.seedWoods, LAND.woods];
  const ships = SHIPS.map(([x, z, t], i) => { for (let r = 0; r < 60; r += 2) { const Z = z + (i ? r : -r); for (const q of [[x, Z, t], [x, z - (Z - z), t]]) if (shipFits(map, q)) return q; } throw new Error(`no water for ship ${i + 1}`); });
  const bases = []; for (const s of ships) { const l = landAt(map, s, bases[0], FLAGS); if (!l) throw new Error('no landing place'); bases.push({ ...l, t: 0, walls: false, ship: s }); }
  const houses = (m) => { const list = outposts(m), world = { ...m, trees: null, houses: null }, firm = () => list.filter((h) => !h.b.every((b) => PROPS.has(b.k))); setHouses(world, firm()); /* (between loose things a house finds room) */ for (const [type, seed, x, z, t, face, of] of HOUSES) { let h = null; for (const [a, b] of [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3], [6, 0], [-6, 0], [0, 6], [0, -6], [5, 5], [-5, 5], [5, -5], [-5, -5], [9, 0], [-9, 0], [0, 9], [0, -9]]) { h = place(world, { type, seed, x: x + a, z: z + b, t, face, m: of }, 2.5); if (h) break; } if (h) { list.push(h); setHouses(world, firm()); } else missing.push(`${type} at ${x}, ${z}`); } list.push(...covers(m, list)); log(`${list.length} houses and heaps`); return list; };
  setDown(map, bare, { bases, flags: FLAGS, houses }); for (let k = 0; k + 1 < CANYON.length; k++) { const [a, b] = CANYON[k], [c, d] = CANYON[k + 1]; for (const t of [0, 0.5]) map.meta.clear.push([Math.round(a + (c - a) * t), Math.round(b + (d - b) * t), 13]); } for (const [x, z, r] of [[-10, -192, 14], [12, -200, 18], [36, -192, 16], [14, -108, 12], [40, 68, 14]]) map.meta.clear.push([x, z, r]);   // the canyon's floor, and what is seen from the trenches
  footing(map); map.trees = plant(map); return { map, missing };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [out = 'ocean'] = process.argv.slice(2), store = new MapStore(join(dirname(fileURLToPath(import.meta.url)), '..', 'maps'), undefined, sharedMaps(join(dirname(fileURLToPath(import.meta.url)), '..'))), { map, missing } = ocean((t) => /heaps/.test(t) && console.log(t)); map.meta.name = out; store.save(out, encodeMap(map));
  console.log(`maps/custom/${out}.g3map: ${map.houses.list.length} houses, ${map.trees.n} trees, ships ${JSON.stringify(map.meta.ships)}, landing ${JSON.stringify(map.meta.battle.bases)}`); for (const q of modesOf(map)) console.log(q.name, q.ready ? 'ready' : q.lacks.map((l) => l.text).join('; ')); if (missing.length) console.log('no room for', missing.join(', '));
}
