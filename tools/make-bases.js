// Puts the two military bases on the map, further apart than the old ones:  node tools/make-bases.js <out> [from]
// Written to maps/custom/<out>.g3map; it becomes official only by "Make official" in the editor. The land under them is levelled,
// roads lead from the old places to their gates; flags, houses, water and everything else stay as they are.
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CELL, decodeMap, encodeMap, heightAt, quantize, waterAt } from '../shared/terrain.js';
import { FORT, beyond, build, yard } from '../shared/fort.js';
import { raise, setHouses, snap } from '../shared/houses.js';
import { plant } from '../shared/trees.js';
import { MapStore } from '../server/maps.js';

// Where: 600 m apart, equally far from the flags on foot and by car, and as little earth to move as there is on this map
export const FORTS = [{ x: 160, z: 240, t: 0 }, { x: -80, z: -326, t: 8 }];
// The river before the southern one has no crossing: where the roads from its gates meet it, it is made shallow, so wide (m, to either side) and so deep
const FORD = { wide: 17, soft: 20, deep: 0.3, bank: 10 };
const smooth = (k) => { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k); };
// the land level under one: the height in the middle between its highest and lowest place, but over the water beside it
export function level(map, f) {
  const off = (x, z) => beyond(f, x, z) - FORT.flat, all = []; let wet = 0, top = -Infinity;
  for (let j = 0; j < map.n; j++) for (let i = 0; i < map.n; i++) { const x = i * CELL - map.half, z = j * CELL - map.half; if (off(x, z) > 0) continue; const h = map.h[j * map.n + i], w = waterAt(map, x, z); all.push(h); if (w !== null && w > h - 0.2) top = Math.max(top, w); } let lo = Infinity, hi = -Infinity; for (const v of all) { lo = Math.min(lo, v); hi = Math.max(hi, v); } const y = Math.max(Math.round((lo + hi) * 2) / 4, Math.ceil((top + 0.4) * 4) / 4);
  for (let j = 0; j < map.n; j++) for (let i = 0; i < map.n; i++) { const x = i * CELL - map.half, z = j * CELL - map.half, d = off(x, z), k = j * map.n + i; if (d >= FORT.blend) continue; const w = waterAt(map, x, z); if (d > 0 && w !== null && w > map.h[k] - 0.2) { wet++; continue; } map.h[k] += (y - map.h[k]) * (1 - smooth(d / FORT.blend)); }
  return { y, dug: Math.round(Math.max(hi - y, y - lo) * 100) / 100, wet };
}
// along a road [x, z, x, z, ...] : the river's bed raised until one can drive through, and its banks made gentle
export function ford(map, p) {
  const { n, half } = map, src = map.h.slice(), seg = []; for (let k = 0; k + 3 < p.length; k += 2) seg.push(p.slice(k, k + 4)); const near = (x, z) => Math.min(...seg.map(([a, b, c, d]) => { const l = (c - a) ** 2 + (d - b) ** 2 || 1, t = Math.min(1, Math.max(0, ((x - a) * (c - a) + (z - b) * (d - b)) / l)); return Math.hypot(x - a - (c - a) * t, z - b - (d - b) * t); })); let count = 0; const bed = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i * CELL - half, z = j * CELL - half, k = j * n + i, off = near(x, z); if (off > FORD.wide + FORD.soft) continue; const w = waterAt({ ...map, h: src }, x, z); if (w === null || w <= src[k]) continue; bed.push([x, z, w]); const f = 1 - smooth((off - FORD.wide) / FORD.soft), to = w - FORD.deep; if (src[k] < to) { map.h[k] = src[k] + (to - src[k]) * f; count++; } }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i * CELL - half, z = j * CELL - half, k = j * n + i, off = near(x, z); if (off > FORD.wide + FORD.soft) continue; const w = waterAt({ ...map, h: src }, x, z); if (w !== null && w > src[k]) continue; let d = Infinity, y = 0; for (const [a, b, q] of bed) { const e = Math.hypot(x - a, z - b); if (e < d) { d = e; y = q; } } if (d > FORD.bank) continue; const most = y + 0.05 + d * 0.22, least = y + 0.05, f = 1 - smooth((off - FORD.wide) / FORD.soft), v = Math.min(most, Math.max(least, src[k])); map.h[k] = src[k] + (v - src[k]) * f; }
  return count;
}
export function bases(map) {
  const { meta } = map, old = meta.battle.bases, list = map.houses.list, told = [], roads = [];
  for (const f of FORTS) { told.push({ ...f, ...level(map, f) }); }
  meta.forts = FORTS.map((f) => [f.x, f.z, f.t]); meta.battle = { ...meta.battle, bases: FORTS.map(({ x, z }) => ({ x, z })) };
  FORTS.forEach((f, i) => { const { gates } = yard(f), from = old[i]; for (const g of gates) { const o = [g.x + Math.sin(g.yaw) * 16, g.z + Math.cos(g.yaw) * 16], n = [g.x - Math.sin(g.yaw) * 14, g.z - Math.cos(g.yaw) * 14]; roads.push([2.8, from.x, from.z, ...o, g.x, g.z, ...n].map((v) => Math.round(v * 10) / 10)); } });
  for (const r of roads) ford(map, r.slice(1)); quantize(map); meta.roads = [...meta.roads, ...roads]; meta.clear = [...meta.clear, ...FORTS.map((f) => [f.x, f.z, FORT.clear])]; map.trees = plant(map); setHouses(map, [...list, ...FORTS.flatMap((f, i) => build(f, told[i].y).map((h) => raise(snap(h))))]); return told;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [out, from = 'valley-old'] = process.argv.slice(2), store = new MapStore(join(dirname(fileURLToPath(import.meta.url)), '..', 'maps')), map = decodeMap(store.read(from)), told = bases(map); store.save(out, encodeMap(map));
  console.log(`maps/custom/${out}.g3map: ${map.houses.list.length} houses, ${map.trees.n} trees`); for (const f of told) console.log(`base at ${f.x}, ${f.z}: level at ${f.y} m, at most ${f.dug} m of earth moved, ${f.wet} wet places left alone`);
}
