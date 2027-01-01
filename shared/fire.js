// Fire in the grass and the woods. The land is cut into squares; the server decides which burn and since when, and sends
// only that (map.fire: square -> the second of the match it caught, 16 bits). How far along each is, what is ash by now
// and where it hurts follows from it, for the server and every browser alike.
import { heightAt, waterAt } from './terrain.js';
import { fortsOf, inside } from './fort.js';
import { M, army, housesAt, toHouse } from './houses.js';
import { nearest } from './roads.js';

export const PLOT = 4, MOST_FIRE = 220;                                       // metres; squares on fire or in ash at once
export const GRASS = 14, WOOD = 42, ASH = 300, GREEN = 60, HEAT = 5;          // seconds: how long each burns, until the grass is back, how long that takes; HEAT: hurt every half second
export const plotOf = (map, x, z) => { const w = map.size / PLOT, i = Math.floor((x + map.half) / PLOT), j = Math.floor((z + map.half) / PLOT); return i < 0 || j < 0 || i >= w || j >= w ? -1 : j * w + i; };
export const midOf = (map, c) => { const w = map.size / PLOT; return [(c % w + 0.5) * PLOT - map.half, (Math.floor(c / w) + 0.5) * PLOT - map.half]; };
// the trees rooted in each square, those that lie too
export function rooted(map, c) {
  const T = map.trees; if (!T) return []; if (!T.plots) { T.plots = new Map(); for (let k = 0; k < T.n; k++) { const q = plotOf(map, T.x[k], T.z[k]); if (T.plots.has(q)) T.plots.get(q).push(k); else T.plots.set(q, [k]); } } return T.plots.get(c) || [];
}
// what there is to burn: 0 nothing (water, wet banks, rock, the bare heights, the course), 1 grass, 2 trees
// (concrete doesn't burn: the paved middle of a military base, its halls)
const paved = (map, x, z) => fortsOf(map).some((f) => inside(f, x, z)) || housesAt(map, x, z).some((h) => { if (!army(h.m)) return false; const [u, v] = toHouse(h, x, z); return Math.abs(u) < h.w * M.cell / 2 && Math.abs(v) < h.d * M.cell / 2; });
export function fuel(map, c) {
  if (c < 0) return 0; const known = (map.fuel ??= new Uint8Array((map.size / PLOT) ** 2)); if (known[c]) return known[c] - 1; if (paved(map, ...midOf(map, c))) { known[c] = 1; return 0; }
  const [x, z] = midOf(map, c), y = heightAt(map, x, z), k = map.meta.course; let n = rooted(map, c).length ? 2 : 1;
  const gx = (heightAt(map, x + 2, z) - heightAt(map, x - 2, z)) / 4, gz = (heightAt(map, x, z + 2) - heightAt(map, x, z - 2)) / 4; if (n === 1 && (y > 80 || gx * gx + gz * gz > 0.36)) n = 0;
  for (const [a, b] of [[0, 0], [2, 2], [-2, 2], [2, -2], [-2, -2]]) { const w = waterAt(map, x + a, z + b); if (w !== null && heightAt(map, x + a, z + b) < w + 0.6) n = 0; }
  if (k && x > k.x - 10 && x < k.x + 12 && z > k.z - 6 && z < k.z + 24) n = 0; known[c] = n + 1; return n;
}
// nothing burns on a road or under the floor of a house, though the square round it does: no flames there, and no harm
export function bare(map, x, z) {
  const road = map.meta.roads?.length ? nearest(map.meta.roads, x, z) : null; if (road && road.d < map.meta.roads[road.r][0]) return true;
  return housesAt(map, x, z).some((h) => { const [u, v] = toHouse(h, x, z); return Math.abs(u) < h.w * M.cell / 2 && Math.abs(v) < h.d * M.cell / 2; });
}
export const lasts = (map, c) => (fuel(map, c) === 2 ? WOOD : GRASS);
export const aged = (from, now) => { const d = (((now - from) % 65536) + 65536) % 65536; return d > 65000 ? 0 : d; };   // seconds since it caught
// is it hot enough at (x, z) to hurt? Not above it, and not once it only glows
export function burning(map, x, y, z, now) { if (!map.fire?.size) return false; const c = plotOf(map, x, z), from = map.fire.get(c); if (from === undefined) return false; const t = aged(from, now); return t >= 1 && t < lasts(map, c) - 1 && y - heightAt(map, x, z) < 1.3 && !bare(map, x, z); }
