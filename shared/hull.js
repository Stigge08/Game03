// The hull of a hangar ship as something solid. It is kept among the houses (houses.js) as one more house without blocks, so that
// whoever asks for floors, walls, roofs or what a bullet meets finds the ship as well. Nothing of it breaks, it is no part of
// `map.houses.list`, and nobody mends, builds or sends it: everyone works it out from `meta.ships`.
import { PARTS } from './ship-parts.js';

const CELL = 3, W = 17, D = 61;   // (the cells of houses.js, M.cell)
function made() {
  const block = { k: -1, ship: true, i: 0, j: 0, f: 0, s: 0, st: 0, h: 0, m: 0 }, at = (v, n) => Math.min(n + 1, Math.max(0, Math.floor(v / CELL + n / 2) + 1)); const solids = [], cols = Array.from({ length: (W + 2) * (D + 2) }, () => []);
  for (const [x0, x1, z0, z1, b0, b1, t0, t1, way, glass] of PARTS) { const p = { x0, x1, z0, z1, b0, b1, t0, t1, axis: way === 1 ? 'x' : way ? 'z' : undefined, flat: false, glass: !!glass, block, off: false }; solids.push(p); for (let j = at(z0, D); j <= at(z1, D); j++) for (let i = at(x0, W); i <= at(x1, W); i++) cols[j * (W + 2) + i].push(p); }
  return { solids, cols };
}
// The hull at [x, z, t, side], on water at height y. turns: TURNS of houses.js
// The water inside at the stern and the ramp up from it lie between two quays: how far these are from the middle, and as far in as they stand higher than the ramp.
// A boat or a transport keeps between them (against in car.js): their edges come in thin strips, which would push it in under them
export const BAY = { side: 7.6, to: -38, from: -92 };
// How high up a vehicle at (x, z) looks for the floor that carries it, given as `from`: in there always from over the quays, or one that ran up the ramp too fast would slip in under it
export function footing(map, x, z, from) {
  for (const h of map.houses?.hulls || []) { const u = x - h.x, v = z - h.z, a = u * h.c - v * h.s, b = u * h.s + v * h.c; if (Math.abs(a) < 14 && b < -28 && b > BAY.from && from < h.y + 3) return Math.max(from, h.y + 1.2); } return from;
}
export function hull([x, z, t, side], y, turns) {
 const [c, s] = turns[t], hx = W * CELL / 2 + CELL, hz = D * CELL / 2 + CELL; return { ship: true, side, x, y, z, t, c, s, m: 4, n: 0, w: W, d: D, nw: W + 2, nd: D + 2, hx, hz, r: Math.sqrt(hx * hx + hz * hz), top: 28.2, low: -4, b: [], made: [], flights: [], ...made(), wires: null, dark: true, seed: 0, again: 0 };
}
