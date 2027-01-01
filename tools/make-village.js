// Puts the village on the official map and takes the old test ground off it:  node tools/make-village.js <out> [from]
// Written to maps/custom/<out>.g3map; it becomes official only by "Make official" in the editor. The houses are kept in the
// map as blocks, never as seeds, so finished blocks take the place of the grey ones and nothing moves.
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeMap, encodeMap } from '../shared/terrain.js';
import { plant } from '../shared/trees.js';
import { setHouses, PLASTER, STONE, WOOD } from '../shared/houses.js';
import { place } from '../shared/build.js';
import { MapStore, sharedMaps } from '../server/maps.js';

// The flags lie in a ring round the village, each with a house or two of its own; the bases behind them
export const BATTLE = { bases: [{ x: 91, z: 190 }, { x: 30, z: -230 }], flags: [{ x: 1, z: 118 }, { x: 121, z: 4 }, { x: -60, z: -8 }, { x: 74, z: -97 }, { x: -13, z: -142 }] };
// Roads: they meet at the square, and lead to the five flags and on to the bases
export const SQUARE = { x: 17, z: 0, r: 11 };
export const ROADS = [
  { w: 3.2, p: [[-60, -8], [-42, -1], [-22, 4], [-6, -3], [17, 0], [36, 8], [54, 10], [74, 9], [97, 3], [121, 4]] },   // C, the village, B
  { w: 2.8, p: [[17, 0], [20, -15], [32, -32], [49, -58], [74, -97], [62, -132], [42, -178], [30, -230]] },   // D and the red base
  { w: 2.4, p: [[17, 0], [12, 18], [13, 38], [9, 64], [4, 92], [1, 118], [22, 142], [54, 166], [91, 190]] },   // A, through the wood to the blue base
  { w: 2.4, p: [[32, -32], [24, -64], [6, -102], [-13, -142]] },   // E, by the lake
];
// type, seed, where, t: turns of 22.5 degrees, face: the side of its door, m: what it is built of
export const HOUSES = [
  ['tall', 11, 3, 15, 14, 2, STONE], ['house', 41, 28, 17, 2, 2, PLASTER], ['house', 23, 4, -14, 2, 0, PLASTER], ['house', 5, 32, -11, 14, 0, STONE],   // round the square
  ['cottage', 7, -16, -11, 1, 0, STONE], ['barn', 14, -24, 18, 15, 1, WOOD],   // towards C
  ['cottage', 3, 45, 19, 0, 2, PLASTER], ['barn', 9, 51, -4, 4, 3, WOOD], ['cottage', 55, 65, 25, 15, 2, WOOD],   // towards B
  ['cottage', 77, 16, -30, 2, 0, WOOD], ['house', 19, 43, -21, 2, 2, PLASTER],   // down towards D
  ['cottage', 31, 1, 33, 4, 0, STONE],   // up towards A
  ['house', 22, -9, 124, 13, 2, WOOD],   // A: in the wood
  ['house', 61, 124, 15, 15, 2, PLASTER], ['barn', 37, 135, -5, 3, 3, WOOD],   // B: a farm
  ['house', 91, -66, 3, 1, 2, STONE],   // C
  ['barn', 45, 86, -93, 5, 3, STONE], ['cottage', 8, 61, -98, 4, 0, PLASTER],   // D
  ['cottage', 17, -21, -136, 13, 2, WOOD],   // E: by the lake
];
// Woods kept clear round the flags, the bases and the square; and those thinned: x, z, radius, the share that stays
export const CLEAR = [[17, 0, 24], ...BATTLE.flags.map((f) => [f.x, f.z, 20]), ...BATTLE.bases.map((b) => [b.x, b.z, 26]), [6, 48, 14], [26, 30, 13]];
export const THIN = [[-117, 343, 150, 0.6], [13, 163, 130, 0.65], [393, 153, 150, 0.68], [423, -47, 130, 0.72]];
const flat = (o) => o.map((v) => Math.round(v * 100) / 100);
export function village(map) {
  const { meta } = map; meta.battle = BATTLE; meta.course = null; meta.spawn = { x: SQUARE.x, z: SQUARE.z };
  meta.roads = [[SQUARE.r, SQUARE.x, SQUARE.z, SQUARE.x, SQUARE.z], ...ROADS.map((r) => [r.w, ...r.p.flat()])]; meta.clear = CLEAR; if (THIN.length) meta.thin = THIN;
  const put = [], missing = [], bare = { ...map, trees: null }; for (const [type, seed, x, z, t, face, m] of HOUSES) { setHouses(bare, put); const h = place(bare, { type, seed, x, z, t, face, m }, 2.5); if (h) put.push(h); else missing.push([type, x, z]); }
  meta.clear = [...CLEAR, ...put.map((h) => flat([h.x, h.z, Math.hypot(h.w, h.d) * 1.5 + 2.6]))]; map.trees = plant(map); setHouses(map, put); return missing;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [out, from = 'valley'] = process.argv.slice(2), store = new MapStore(join(dirname(fileURLToPath(import.meta.url)), '..', 'maps'), undefined, sharedMaps(join(dirname(fileURLToPath(import.meta.url)), '..')));
  const map = decodeMap(store.read(from)), missing = village(map); if (missing.length) throw new Error(`no room for ${JSON.stringify(missing)}`);
  store.save(out, encodeMap(map)); console.log(`maps/custom/${out}.g3map: ${map.houses.list.length} houses, ${map.trees.n} trees`);
}
