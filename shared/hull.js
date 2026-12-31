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
export function hull([x, z, t, side], y, turns) {
 const [c, s] = turns[t], hx = W * CELL / 2 + CELL, hz = D * CELL / 2 + CELL; return { ship: true, side, x, y, z, t, c, s, m: 4, n: 0, w: W, d: D, nw: W + 2, nd: D + 2, hx, hz, r: Math.sqrt(hx * hx + hz * hz), top: 28.2, low: -4, b: [], made: [], flights: [], ...made(), wires: null, dark: true, seed: 0, again: 0 };
}
