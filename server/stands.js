// What still stands of a house that pieces are gone from (server/ruins.js). Every piece of every block is a small box, and
// each knows what it touches: what is under it, what is over it and what is beside it, also in the blocks next to its own.
// From the ground up it is then asked of each: does anything carry it? Whatever nothing carries falls, so nothing can be
// left in the air, whichever way the house was hit. Worked out once for each house, the first time it is hit.
import { GONE, K, KINDS, POSTS, RISES, army, bit, gridOf, kindOf, outOf, partsOf, placed } from '../shared/houses.js';

// metres. span: how wide a gap it bridges, held on both sides. out: how far it reaches past what holds it on one side only
const HOLDS = { wall: [1.9, 0.5], boards: [2.9, 0.7], inner: [1.9, 0.5], gable: [1.6, 0.4], corner: [0, 0], band: [3.2, 0.3], floor: [9.5, 0.6], roof: [3.2, 0.6], eaves: [0, 0], ridge: [0, 0], stairs: [0, 0], rail: [0, 0], rail_end: [0, 0], rampart: [2.3, 0.8], vault: [0, 0], vault_end: [0, 0], hut_roof: [0, 0], hut_gable: [0, 0], deck: [3.2, 0.6], fence: [0, 0], ramp: [0, 0], pile: [0, 0], ...Object.fromEntries(KINDS.filter((k) => /^(deck_|post_|girder)/.test(k)).map((k) => [k, [0, 0]])), fender: [0, 0], mooring: [0, 0] };
const CAST = { floor: [13, 0.9], band: [9.5, 0.5] };   // the same in concrete, with iron in it
const EPS = 0.04, LEAST = 0.1, EDGE = 0.05, ASIDE = new Set(['stairs', 'rail', 'rail_end']), SQ = 1, OTHER = [1, 0, 3, 2];   // LEAST: two that share less than this along an edge only touch at a corner. ASIDE: what holds nothing beside it
const over = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0);

// The pieces of a house as nodes: { n: block, c: piece, or -1 for a whole block, box, under, side: [x+, x-, z+, z-], flat (floor), ground }
export function skeleton(h) {
  const all = [], cells = new Map();
  h.b.forEach((b, n) => {
    const k = kindOf(b), g = gridOf(b, h.m); if (!(k in HOLDS) || (b.f === 0 && k === 'floor')) return;
    const add = (c, parts) => { if (!parts.length) return; const o = { n, c, k: k === 'wall' && h.m === 2 && b.k !== K.gate ? 'boards' : k, x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9, z0: 1e9, z1: -1e9, under: [], on: [], side: [[], [], [], []], ground: false, i: all.length }; o.hold = (army(h.m) && CAST[o.k]) || HOLDS[o.k];
      for (const p of parts) { o.x0 = Math.min(o.x0, p.x0); o.x1 = Math.max(o.x1, p.x1); o.z0 = Math.min(o.z0, p.z0); o.z1 = Math.max(o.z1, p.z1); o.y0 = Math.min(o.y0, p.b0, p.b1); o.y1 = Math.max(o.y1, p.t0, p.t1); } if (c < 0 && k === 'floor') o.boxes = parts.map((p) => ({ x0: p.x0, x1: p.x1, z0: p.z0, z1: p.z1, y0: p.b0, y1: p.t0 })); if (b.k === K.gate) o.y0 = o.y1 - 0.3; o.ground = b.f === 0 && (o.y0 < 0.1 || h.works); all.push(o); };
    if (g) g.cells.forEach((p, c) => p && add(c, [placed(h, b, p)])); else add(-1, partsOf({ ...b, st: 0, m: 0 }, h.m).map((p) => placed(h, b, p)));
  });
  for (const o of all) for (let z = Math.floor((o.z0 - EPS) / SQ); z <= Math.floor((o.z1 + EPS) / SQ); z++) for (let y = Math.floor((o.y0 - EPS) / SQ); y <= Math.floor((o.y1 + EPS) / SQ); y++) for (let x = Math.floor((o.x0 - EPS) / SQ); x <= Math.floor((o.x1 + EPS) / SQ); x++) { const q = (x + 64) + (z + 64) * 128 + (y + 8) * 16384; if (cells.has(q)) cells.get(q).push(o); else cells.set(q, [o]); }
  const met = new Set(); for (const list of cells.values()) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { const a = list[i], b = list[j], q = a.i < b.i ? a.i * 65536 + b.i : b.i * 65536 + a.i; if (met.has(q)) continue; met.add(q); join(a, b); }
  for (const o of all) if (o.slabs && !o.under.length) for (const f of o.slabs) { o.under.push(f); f.on.push(o); }   // (unless it was built that way)
  all.sort((a, b) => a.y0 - b.y0); return all;
}
const FLOOR = (k) => k === 'floor', TOP = (k) => k === 'roof' || k === 'eaves' || k === 'ridge', FRAME = (k) => k === 'band' || k === 'corner';
function join(a, b) { for (const p of a.boxes || [a]) for (const q of b.boxes || [b]) if (touch(a, b, p, q)) return; }   // (a floor round the stairs is no plain box)
// do a and b touch where a is p and b is q? Then each is told of the other, as what is under it or beside it
function touch(a, b, p, q) {
  const x = over(p.x0, p.x1, q.x0, q.x1), y = over(p.y0, p.y1, q.y0, q.y1), z = over(p.z0, p.z1, q.z0, q.z1); if (x < -EPS || y < -EPS || z < -EPS) return false;
  const on = (hi, lo) => { hi.under.push(lo); lo.on.push(hi); return true; }, beside = () => { const d = x < z ? (p.x0 < q.x0 ? 0 : 1) : (p.z0 < q.z0 ? 2 : 3); a.side[d].push(b); b.side[OTHER[d]].push(a); return true; }, wide = Math.max(x, z), thin = Math.min(x, z);
  if (TOP(a.k) || TOP(b.k)) {   // a roof lies on what is lower than it: the row below, a beam, a gable
    if (TOP(a.k) !== TOP(b.k)) return thin >= EDGE && a.k !== 'eaves' && b.k !== 'eaves' && (TOP(a.k) ? on(a, b) : on(b, a)); if (wide < LEAST) return false; if (a.k === 'eaves' || b.k === 'eaves') return a.k !== b.k && (a.k === 'eaves' ? on(a, b) : on(b, a));
    const A = p.y0 + p.y1, B = q.y0 + q.y1; return Math.abs(A - B) < 0.2 ? beside() : A > B ? on(a, b) : on(b, a);
  }
  // a floor lies on the beams round it and on the walls under it
  if (FLOOR(a.k) !== FLOOR(b.k)) { const [f, o, F, O] = FLOOR(a.k) ? [a, b, p, q] : [b, a, q, p]; if (thin < EDGE) return false; if (FRAME(o.k) && O.y0 < F.y1 - EPS && O.y1 > F.y0 + EPS) return on(f, o); return O.y0 + O.y1 > F.y0 + F.y1 ? (o.k === 'corner' ? ((o.slabs ??= []).push(f), true) : on(o, f)) : on(f, o); }   // (a post stands on what is under it in the wall: on the edge of a floor alone it seems to hang)
  if ((y <= x && y <= z) || y < EPS) return thin >= EDGE && (p.y0 < q.y0 ? on(b, a) : on(a, b));
  return y >= LEAST && wide >= EDGE && !ASIDE.has(a.k) && !ASIDE.has(b.k) && beside();
}
const wide = (o, d) => (d < 2 ? o.x1 - o.x0 : o.z1 - o.z0);
// Which pieces fall: Map of block number => the bits of its pieces, or -1 for one that goes as a whole. here(n, c): is it still there?
export function falling(h, all) {
  if (h.works) return planks(h);
  const there = new Uint8Array(all.length), firm = new Uint8Array(all.length), out = new Map();   // firm: 2 carried, 1 only reaching out from something that is
  for (const o of all) { const b = h.b[o.n]; there[o.i] = o.c < 0 ? b.st !== GONE : !bit(gone(h, b), o.c); }
  // how far from the edge of o, that way, to what is carried: over pieces that hang together all the way
  const reach = (o, d, most) => { let far = 0, q = o; for (let k = 0; k < 64; k++) { let next = null; for (const s of q.side[d]) if (there[s.i]) { if (firm[s.i] === 2) return far; if (!next && s.k !== 'corner' && s.k === o.k) next = s; else if (!next && s.k === 'corner' && s.k !== o.k) next = s; } if (!next) return Infinity; far += wide(next, d); if (far > most) return Infinity; q = next; } return Infinity; };
  const carried = (o) => {
    if (o.ground) return true; const [span] = o.hold, under = o.under.filter((q) => there[q.i] && firm[q.i]); const b = h.b[o.n];
    if (o.c < 0 && (o.k === 'eaves' || o.k === 'ridge' || b.k === K.gate)) { if (b.k === K.gate) return reach(o, 0, 0.1) < 1 && reach(o, 1, 0.1) < 1 || reach(o, 2, 0.1) < 1 && reach(o, 3, 0.1) < 1; const L = o.x1 - o.x0; return [0, 1, 2].every((t) => under.some((q) => over(q.x0, q.x1, o.x0 + L * t / 3, o.x0 + L * (t + 1) / 3) > LEAST)); }   // (one long piece: held along all of it)
    if (under.some((q) => firm[q.i] === 2)) return true;
    if (!span) return false; for (const d of [0, 2]) { const a = reach(o, d, span), c = a <= span ? reach(o, d + 1, span) : Infinity; if (a + c + wide(o, d) <= span) return true; } return false;
  };
  for (let more = true, k = 0; more && k < 40; k++) { more = false; for (const o of all) if (there[o.i] && firm[o.i] < 2 && carried(o)) { firm[o.i] = 2; more = true; } }
  // what only reaches out from something carried, and what lies on that
  for (const o of all) { if (!there[o.i] || firm[o.i]) continue; const [, far] = o.hold; if (o.under.some((q) => there[q.i] && firm[q.i]) || (far && [0, 1, 2, 3].some((d) => o.side[d].some((q) => there[q.i] && firm[q.i] === 2 && wide(o, d) <= far)))) firm[o.i] = 1; }
  for (const o of all) if (there[o.i] && !firm[o.i]) out.set(o.n, o.c < 0 ? -1 : ((out.get(o.n) || 0) | (1 << o.c)) >>> 0); return out;
}
// A jetty, a bridge: planks lie on piles, and bear no further than two cells from a row that stands. What is fixed to them goes with them
function planks(h) {
  const out = new Map(), rows = new Map(), way = new Map(), on = (b) => b.st !== GONE, lies = (b) => b.k === K.deck || b.k === K.ramp || RISES[b.k] > 0; for (const b of h.b) { if (POSTS.has(b.k)) rows.set(b.j, rows.get(b.j) || on(b)); if (lies(b) && on(b)) way.set(b.i + b.j * 8, b); } if (!h.b.some(lies)) return out;
  const legs = h.b.some((b) => POSTS.has(b.k) && b.k !== K.pile), firm = new Map(), next = []; for (const [k, b] of way) if (rows.get(b.j) ?? ((!legs && b.j % 2 === 1) || b.j === 0 || b.j === h.d - 1)) { firm.set(k, 0); next.push(k); }
  for (const k of next) { const far = firm.get(k); if (far < 2) for (const q of [k - 8, k + 8, k & 7 ? k - 1 : -1, (k & 7) < 7 ? k + 1 : -1]) if (way.has(q) && !firm.has(q)) { firm.set(q, far + 1); next.push(q); } }
  h.b.forEach((b, n) => { if (!on(b) || POSTS.has(b.k) || firm.has(b.i + b.j * 8)) return; const g = gridOf(b, h.m); out.set(n, g ? (g.all & ~g.none & ~gone(h, b)) >>> 0 : -1); });
  loose(h, way, firm, rows, out, legs); return out;
}
// ...and of the planks that are left each hangs together with others all the way to where the deck lies on something: over a row of legs, or on the bank
function loose(h, way, firm, rows, out, legs) {
  const W = h.w * 4, D = h.d * 6, left = new Uint8Array(W * D), from = []; for (const [q, b] of way) { if (!firm.has(q)) continue; const g = gridOf(b, h.m), no = g ? gone(h, b) : 0; for (let z = 0; z < 6; z++) for (let x = 0; x < 4; x++) { if (g && bit(no, z * 4 + x)) continue; const k = (b.j * 6 + z) * W + b.i * 4 + x; left[k] = 1; const held = rows.get(b.j); if (firm.get(q) === 0 && (held ? z === 2 || z === 3 : b.j === 0 ? z < 2 : b.j === h.d - 1 ? z > 3 : !legs)) { left[k] = 2; from.push(k); } } }
  for (const k of from) for (const q of [k % W ? k - 1 : -1, k % W < W - 1 ? k + 1 : -1, k - W, k + W]) if (left[q] === 1) { left[q] = 2; from.push(q); }
  h.b.forEach((b, n) => { if (b.k !== K.deck || b.st === GONE || !firm.has(b.i + b.j * 8)) return; let m = 0; for (let z = 0; z < 6; z++) for (let x = 0; x < 4; x++) if (left[(b.j * 6 + z) * W + b.i * 4 + x] === 1) m = (m | 1 << (z * 4 + x)) >>> 0; if (m) out.set(n, m); });
}
// the pieces that are out of a block as it is now
export function gone(h, b) { return outOf(gridOf(b, h.m), b.st, b.m); }
