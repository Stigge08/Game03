// Puts the two military bases on the map, further apart than the old ones:  node tools/make-bases.js <out> [from]
// Written to maps/custom/<out>.g3map; it becomes official only by "Make official" in the editor. The land under them is levelled,
// roads lead from the old places to their gates; flags, houses, water and everything else stay as they are.
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeMap, encodeMap, quantize } from '../shared/terrain.js';
import { ford, level } from '../shared/lay.js';
import { FORT, build, yard } from '../shared/fort.js';
import { raise, setHouses, snap } from '../shared/houses.js';
import { plant } from '../shared/trees.js';
import { MapStore, sharedMaps } from '../server/maps.js';

// Where: 600 m apart, equally far from the flags on foot and by car, and as little earth to move as there is on this map
export const FORTS = [{ x: 160, z: 240, t: 0 }, { x: -80, z: -326, t: 8 }];
export function bases(map) {
  const { meta } = map, old = meta.battle.bases, list = map.houses.list, told = [], roads = [];
  for (const f of FORTS) { told.push({ ...f, ...level(map, f) }); }
  meta.forts = FORTS.map((f) => [f.x, f.z, f.t]); meta.battle = { ...meta.battle, bases: FORTS.map(({ x, z }) => ({ x, z })) };
  FORTS.forEach((f, i) => { const { gates } = yard(f), from = old[i]; for (const g of gates) { const o = [g.x + Math.sin(g.yaw) * 16, g.z + Math.cos(g.yaw) * 16], n = [g.x - Math.sin(g.yaw) * 14, g.z - Math.cos(g.yaw) * 14]; roads.push([2.8, from.x, from.z, ...o, g.x, g.z, ...n].map((v) => Math.round(v * 10) / 10)); } });
  for (const r of roads) ford(map, r.slice(1)); quantize(map); meta.roads = [...meta.roads, ...roads]; meta.clear = [...meta.clear, ...FORTS.map((f) => [f.x, f.z, FORT.clear])]; map.trees = plant(map); setHouses(map, [...list, ...FORTS.flatMap((f, i) => build(f, told[i].y).map((h) => raise(snap(h))))]); return told;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [out, from = 'valley-old'] = process.argv.slice(2), store = new MapStore(join(dirname(fileURLToPath(import.meta.url)), '..', 'maps'), undefined, sharedMaps(join(dirname(fileURLToPath(import.meta.url)), '..'))), map = decodeMap(store.read(from)), told = bases(map); store.save(out, encodeMap(map));
  console.log(`maps/custom/${out}.g3map: ${map.houses.list.length} houses, ${map.trees.n} trees`); for (const f of told) console.log(`base at ${f.x}, ${f.z}: level at ${f.y} m, at most ${f.dug} m of earth moved, ${f.wet} wet places left alone`);
}
