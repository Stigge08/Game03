// The way about on board a hangar ship, for bots: from the boats, the aircraft hangar and every floor of the tower to the open deck.
// All ships are alike, so it is worked out once for a map, at its start, in squares of 1 m on every floor (it takes a moment: garage.js, launch).
import { MOVE, groundAt } from '../shared/sim.js';
import { pushOut, toHouse, toWorld } from '../shared/houses.js';
import { DECK } from '../shared/ships.js';

const X = 21, Z = 91, AROUND = [[1, 0], [0, 1], [-1, 0], [0, -1]], known = new WeakMap(), key = (i, j) => (j + Z) * 64 + i + X;
class Shipways {
  constructor(map, h) {
    this.nodes = []; this.at = new Map(); const g = (a, b, y) => groundAt(map, ...toWorld(h, a, b), h.y + y) - h.y, free = (a, b, y) => { const [x, z] = toWorld(h, a, b), [u, v] = pushOut(map, x, z, h.y + y + MOVE.step, h.y + y + 1.8, 0.26); return Math.abs(u - x) + Math.abs(v - z) < 1e-3; };
    const add = (i, j, y) => { const k = key(i, j), list = this.at.get(k) || []; let n = list.find((q) => Math.abs(q.y - y) < 0.5); if (!n) { n = { i, j, y, from: [], d: Infinity, to: null }; list.push(n); this.at.set(k, list); this.nodes.push(n); } return n; };
    for (let j = -Z; j <= Z; j++) for (let i = -X; i <= X; i++) for (let top = 32; top > 0.5;) { const y = g(i, j, top); if (y < 0.5) break; if (free(i, j, y)) add(i, j, y); top = y - MOVE.step - 0.6; }
    // from each square to the four beside it, on foot: no step too high, nothing in the way, no fall
    for (let k = 0; k < this.nodes.length; k++) { const n = this.nodes[k]; for (const [u, v] of AROUND) { let { y } = n, ok = true; for (let d = 0.125; ok && d <= 1; d += 0.125) { const a = n.i + u * d, b = n.j + v * d, to = g(a, b, y); ok = Math.abs(to - y) < 0.4 && free(a, b, to); y = to; } if (ok && Math.abs(n.i + u) <= X && Math.abs(n.j + v) <= Z) add(n.i + u, n.j + v, y).from.push(n); } }
    let ring = this.nodes.filter((n) => Math.abs(n.y - DECK) < 0.1 && n.i > 0 && Math.abs(n.j) < 80); for (const n of ring) n.d = 0;
    while (ring.length) { const more = []; for (const n of ring) for (const m of n.from) if (m.d === Infinity) { m.d = n.d + 1; m.to = n; more.push(m); } ring = more; }
  }
  // where he is, or null
  find(a, y, b) { let best = null, least = 1.7; for (let j = Math.round(b) - 1; j <= Math.round(b) + 1; j++) for (let i = Math.round(a) - 1; i <= Math.round(a) + 1; i++) for (const n of this.at.get(key(i, j)) || []) { const l = Math.hypot(n.i - a, n.j - b) + Math.abs(n.y - y) * 0.8; if (n.d < Infinity && l < least) { least = l; best = n; } } return best; }
  // a place to go now on the way to the open deck, on board; null: he is there, or knows no way
  next(a, y, b) { let n = this.find(a, y, b); if (!n?.to) return null; const u = n.to.i - n.i, v = n.to.j - n.j; n = n.to; if (n.to && n.to.i - n.i === u && n.to.j - n.j === v && Math.hypot(n.i - a, n.j - b) < 1.05) n = n.to; return [n.i, n.j]; }
}
export function shipways(map) { let w = known.get(map); if (!w) known.set(map, (w = new Shipways(map, map.houses.hulls[0]))); return w; }
// the same for a soldier on ship h, in the world
export function toDeck(map, h, s) { const [a, b] = toHouse(h, s.x, s.z), to = shipways(map).next(a, s.y - h.y, b); return to && toWorld(h, ...to); }
