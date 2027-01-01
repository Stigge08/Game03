// What is built of planks out in the open: a jetty with a place for a boat, a bridge, a fence. Each is a house as houses.js knows them,
// of blocks of its own (deck, pile, fender, ramp, mooring, fence), so it is solid, breaks, is sent, drawn and mended as they are. Only the
// editor and the map tools put them down; the match asks `moorings`, `onDeck` and `isWork`.
import { heightAt, waterAt } from './terrain.js';
import { K, KINDS, M, GONE, RISES, TURNS, WHOLE, WOOD, WORKS, housesAt, raise, snap, toHouse, toWorld } from './houses.js';

const C = M.cell / 2, CELL = M.cell, UP = 1.1, LONG = 15, SPAN = 15;   // UP: m a jetty lies over the water; LONG, SPAN: cells at most
const block = (k, i, j, s = 0, h = 0) => ({ k: K[k], i, j, f: 0, s, st: WHOLE, h, m: 0 });
const lies = (b) => b.k === K.deck || b.k === K.ramp || RISES[b.k] > 0;
export const isWork = (h) => h.works ?? (h.b.length > 0 && WORKS.has(h.b[0].k));
export const workOf = (h) => (!isWork(h) ? null : h.b.some((b) => b.k === K.mooring) ? 'jetty' : h.b.some(lies) ? 'bridge' : 'fence');
// The deck under (x, z), within `more` m of its edge: how high it lies, or null. Where its planks are gone there is none
export const onDeck = (map, x, z, more = 0) => deckAt(housesAt(map, x, z), x, z, more);
export function deckAt(houses, x, z, more = 0) {
  for (const h of houses) { if (!h.works) continue; const [a, b] = toHouse(h, x, z); for (const q of h.b) { if (q.st === GONE || !lies(q)) continue; const u = a - (q.i + 0.5) * CELL + h.w * C, v = b - (q.j + 0.5) * CELL + h.d * C; if (Math.abs(u) > C + more || Math.abs(v) > C + more) continue; const k = Math.min(1, Math.max(0, 0.5 + (q.s === 0 ? v : -v) / CELL)); return q.k === K.ramp ? h.y - q.h * k : h.y + q.f * M.storey + q.h + RISES[q.k] * k; } } return null;
}
// Where a boat lies at each jetty: beside its far end, its bow to the open water. { x, z, yaw, h }
export function moorings(map) {
  const out = []; for (const h of map.houses?.list || []) { if (!h.works) continue; const q = h.b.find((b) => b.k === K.mooring); if (!q) continue; const side = q.s === 1 ? 1 : -1, [x, z] = toWorld(h, side * (h.w * C + 2.9), h.d * C - 4.5); out.push({ x, z, yaw: h.t * Math.PI / 8, h }); } return out;
}

// ---- as blocks ----
// jetty: d cells out from the shore, piles down to drop(j) m under the deck; side: where the boat lies (1 or 3)
export function jettyBlocks(d, drop, side, ramp = 0) {
  const b = []; for (let j = 0; j < d; j++) for (const i of [0, 1]) {
    const s = i ? 1 : 3, low = drop(j); b.push(ramp && !j ? block('ramp', i, j, 2, ramp) : block('deck', i, j)); if (low > 0.5 && (j & 1 || j === d - 1)) b.push(block('pile', i, j, s, low)); if (low > 1.2) b.push(block('fender', i, j, s)); if (j === d - 1) { b.push(block('fender', i, j, 0)); if (low > 0.5) b.push(block('pile', i, j, 0, low)); }
  } for (const j of [d - 1, d - 3]) b.push(block('mooring', side === 1 ? 1 : 0, j, side)); return b;
}
export function bridgeBlocks(d, drop, ends = [0, 0]) {
  const b = []; for (let j = 0; j < d; j++) for (const i of [0, 1]) {
    const s = i ? 1 : 3, low = drop(j), ramp = j === 0 ? ends[0] : j === d - 1 ? ends[1] : 0; b.push(ramp ? block('ramp', i, j, j ? 0 : 2, ramp) : block('deck', i, j)); if (ramp) continue; b.push(block('fence', i, j, s)); if (low > 0.5 && j & 1) b.push(block('pile', i, j, s, Math.min(7.9, low)));
  } return b;
}
// One that climbs, or is so long that it is made of several: H, how high it is at each joint over `base` (steps of half a metre, one metre a cell at most);
// legs: the rows that stand on the ground, drop(j): how far down that is. Between rows further apart than two it has beams along its sides
export function viaductBlocks(H, legs, drop) {
  const b = [], rows = [...legs].sort((p, q) => p - q), gap = (j) => { const k = rows.findIndex((r) => r >= j); return k > 0 && rows[k] - rows[k - 1] > 2; }, put = (k, i, j, s, y) => { const f = Math.floor(y / M.storey + 1e-6); b.push({ ...block(k, i, j, s, y - f * M.storey), f }); }; for (let j = 0; j < H.length - 1; j++) for (const i of [0, 1]) {
    const up = H[j + 1] - H[j], y = Math.min(H[j], H[j + 1]), s = i ? 1 : 3, low = drop(j); if (up) put(`deck_${Math.abs(up) > 0.7 ? 'climb' : 'rise'}_${(i === 1) === (up > 0) ? 'r' : 'l'}`, i, j, up > 0 ? 0 : 2, y); else { put('deck', i, j, 0, y); put('fence', i, j, s, y); if (gap(j)) put('girder', i, j, s, y); }
    if (legs.has(j)) put(low < 6 ? 'post_6' : low < 14 ? 'post_14' : 'post_24', i, j, s, y);
  } return b;
}
const made = (x, z, y, t, w, d, b, n = 1) => { if (b.length > 255) return null; return raise(snap({ x, z, y, t, w, d, n, m: WOOD, b })); };
// one on no land at all, for its card in the editor
export const sampleOf = (what) => (what === 'jetty' ? made(0, 0, 1.6, 0, 2, 7, jettyBlocks(7, (j) => 0.6 + j * 0.4, 1)) : what === 'bridge' ? made(0, 0, 2, 0, 2, 7, bridgeBlocks(7, () => 2.4, [0.9, 0.9])) : made(0, 0, 0, 0, 5, 1, [0, 1, 2, 3, 4].map((i) => block('fence', i, 0, 0, 0))));

// ---- on the land ----
const wet = (map, x, z) => { const w = waterAt(map, x, z); return w !== null && w > heightAt(map, x, z); }, depth = (map, x, z) => { const w = waterAt(map, x, z); return w === null ? -1 : w - heightAt(map, x, z); };
const inside = (map, h) => { for (const u of [-1, 1]) for (const v of [-1, 1]) { const [x, z] = toWorld(h, u * h.w * C, v * h.d * C); if (Math.max(Math.abs(x), Math.abs(z)) > map.half - 24) return false; } return true; };
// Which one: 'jetty', 'bridge' or 'fence' by (x, z), pointing the way t. A house, or why not
export function work(map, what, x, z, t, was = 0) { const h = what === 'jetty' ? jetty(map, x, z, t) : what === 'bridge' ? bridge(map, x, z, t, was) : fence(map, x, z, t); return typeof h === 'string' ? h : !h || !inside(map, h) ? 'It is too close to the edge of the map.' : h; }
// A jetty begins where the land by (x, z) is as high as its deck, and goes out until a boat can float beside its end
function jetty(map, x, z, t) {
  const [c, s] = TURNS[t], at = (d) => [x + s * d, z + c * d]; let edge = null; for (let d = 0; d <= 26 && edge === null; d += 0.5) for (const e of [d, -d]) if (wet(map, ...at(e)) && !wet(map, ...at(e - 0.5))) { edge = e; break; }
  if (edge === null) return 'A jetty needs a shore: point at the water’s edge.'; for (let lo = edge - 0.5, hi = edge, k = 0; k < 8; k++) { const m = (lo + hi) / 2; if (wet(map, ...at(m))) edge = hi = m; else lo = m; }
  const level = waterAt(map, ...at(edge + 0.1)) ?? waterAt(map, ...at(edge)); if (level === null) return 'A jetty needs a shore: point at the water’s edge.'; let back = 0, y = level + UP; while (back < 9 && heightAt(map, ...at(edge - back)) < y - 0.1) back += 0.25; const bank = heightAt(map, ...at(edge - back)); let ramp = 0; if (bank < y - 0.1) { ramp = Math.min(1, y - bank); back = 9; } else for (let q = 1; q < 6; q++) if (heightAt(map, ...at(edge - back - q)) > y + 2.6) return 'The shore is too steep there.';
  const start = edge - back - 0.6, side = [1.6, -1.6].map((u) => heightAt(map, at(start)[0] + c * u, at(start)[1] - s * u)); if (Math.max(...side) > y + 1.6) return 'The shore is too steep there.'; let d = 0;
  for (let n = 4; n <= LONG && !d; n++) { const end = start + n * CELL; for (const q of [1, -1]) { let least = 9; for (const out of [1.2, 2.9, 4.8]) for (const along of [-10, -7, -3.5, 0, 2]) { const [a, b] = at(end + along), u = q * (3 + out); least = Math.min(least, depth(map, a + c * u, b - s * u)); } if (least > 1.25) { d = n * q; break; } } } if (!d) return 'The water is too shallow for a boat within 45 m of the shore. Lower the bed, or try another place.';
  const n = Math.abs(d), mid = start + n * CELL / 2, [X, Z] = at(mid); return made(X, Z, y, t, 2, n, jettyBlocks(n, (j) => { let low = 0; for (const u of [-2.8, 2.8]) { const [a, b] = at(start + (j + 0.5) * CELL); low = Math.max(low, y - heightAt(map, a + c * u, b - s * u) + 0.4); } return Math.min(7.9, low); }, d > 0 ? 1 : 3, ramp));
}
// does the land go on from the end of a bridge at d, as high as `y`, so that one can drive on? Otherwise it ends at a wall or half way down a gully
const onwards = (across, d, y, way) => Math.abs(across(d + way * 2) - y) < 0.9 && Math.abs(across(d + way * 5) - y) < 2.6;
// A bridge lies over whatever is low by (x, z), from bank to bank along t, a little over the higher one, with a ramp where the other is lower
function bridge(map, x, z, t, was) {   // (was: so many cells long it is already, and stays if it can)
  const [c, s] = TURNS[t], at = (d) => [x + s * d, z + c * d], h = (d) => heightAt(map, ...at(d)), across = (d) => Math.max(...[-2.4, 0, 2.4].map((u) => { const [a, b] = at(d); return heightAt(map, a + c * u, b - s * u); })); let water = -Infinity; for (let d = -22; d <= 22; d += 1) if (wet(map, ...at(d))) water = Math.max(water, waterAt(map, ...at(d)));
  let best = null, low1 = Infinity, more = 0; for (let n = was || 3, k = 0; k <= SPAN - 2 && n <= SPAN && more < 3 && !(best && best.n === was); n = was && k < 1 ? 3 : n + 1, k++, more += best ? 1 : 0) for (const off of n === was && !k ? [0] : [0, 1.5, -1.5, 3, -3, 4.5, -4.5, 6, -6, 9, -9]) {
    const a = off - n * C, b = off + n * C, A = across(a + 0.3), B = across(b - 0.3); if (wet(map, ...at(a)) || wet(map, ...at(b)) || !onwards(across, a, A, -1) || !onwards(across, b, B, 1)) continue; let low = Infinity, top = -Infinity; for (let d = a + CELL; d <= b - CELL; d += 0.75) { low = Math.min(low, h(d)); top = Math.max(top, across(d)); } const y = Math.max(A, B, water + 0.8, top + 0.1) + 0.06; if (y - Math.min(A, B) > 1.25 || y - low < 1.2 || y - low > 7.3 || (water > -Infinity && water < low)) continue; const v = 2 * y - A - B + n * 0.12 + Math.abs(off) * 0.02; if (v < low1) { low1 = v; best = { y, n, mid: off, ends: [y - A, y - B] }; }
  } if (!best || boatsBy(map, x, z, t, best.mid - best.n * C, best.n).length) { const l = viaduct(map, x, z, t, was); return typeof l === 'string' ? l : l.length === 1 ? l[0] : 'It gets longer than 45 m: hold the button on one bank and drag to the other.'; }
  const { y, n, mid, ends } = best, [X, Z] = at(mid); return made(X, Z, y, t, 2, n, bridgeBlocks(n, (j) => y - h(mid - n * C + (j + 0.5) * CELL) + 0.5, ends.map((v) => (v > 0.2 ? Math.min(1.3, v + 0.06) : 0))));
}
// Where the banks are not as high as each other, the land rises between them, boats have to get under it or it is long: from one bank up, level, and
// down again if it has to, as gently as it can (half a metre in three, or one). PASS: m from the water to its underside, so that a boat with somebody
// at the gun on its roof gets through; over such water its legs stand 12 m apart, the middle of the channel between two of them
const DEEP = 23, PASS = 3.6, BEAM = 0.6, LONGEST = 70, PART = 14;   // BEAM: its planks and the beam under them; LONGEST: cells; PART: cells of each of its parts
// the stretches of water under a line along t from `a` on where a boat floats, in m along it: [[from, to], …]
function boatsBy(map, x, z, t, a, n) {
  const [c, s] = TURNS[t], deep = (d) => [-2.4, 0, 2.4].every((u) => depth(map, x + s * d + c * u, z + c * d - s * u) > 1.1), out = []; let from = null; for (let d = a; d <= a + n * CELL + 0.1; d += 1) { if (deep(d)) from ??= d; else if (from !== null) { if (d - from >= 7) out.push([from, d - 1]); from = null; } } return out;
}
// one from `a` on, n cells long: { n, a, y (of its first joint), H, legs, clear, over, up }, or why not ('deep', 'high', '')
function span(map, x, z, t, a, n, seen) {
  const [c, s] = TURNS[t], at = (d) => [x + s * d, z + c * d], side = (d, f, u) => f(...[-u, 0, u].map((u) => { const [p, q] = at(d); return heightAt(map, p + c * u, q - s * u); })), b = a + n * CELL; if (wet(map, ...at(a)) || wet(map, ...at(b))) return '';
  const across = (d) => side(d, Math.max, 2.4), A = across(a + 0.3), B = across(b - 0.3); if (!onwards(across, a, A, -1) || !onwards(across, b, B, 1)) return '';
  const end = Math.floor((B - A) / 0.5) * 0.5; if (Math.abs(end) > n) return 'high'; const need = (d) => { const k = Math.round(d * 4); if (!seen.has(k)) { const w = [-2.4, 0, 2.4].map((u) => { const [p, q] = at(d); return wet(map, p + c * u, q - s * u) ? waterAt(map, p + c * u, q - s * u) + 0.8 : -Infinity; }); seen.set(k, Math.max(side(d, Math.max, 2.9) + 0.12, ...w)); } return seen.get(k); };
  const boats = boatsBy(map, x, z, t, a, n), R = []; for (let j = 0; j <= n; j++) { let v = -Infinity; for (const o of [-1.5, -0.75, 0, 0.75, 1.5]) { const d = a + j * CELL + o; if (d >= a + CELL && d <= b - CELL) v = Math.max(v, need(d)); } for (const [p, q] of boats) { const d = a + j * CELL; if (d > p + 1 - CELL && d < q - 1 + CELL) v = Math.max(v, waterAt(map, ...at((p + q) / 2)) + PASS + BEAM); } R.push(v - A - 0.06); }
  const high = Math.max(0, end, Math.ceil(Math.max(...R) * 2) / 2); for (const up of [0.5, 1]) {
    const H = R.map((_, j) => Math.min(high, j * up, end + (n - j) * up)); if (H[0] !== 0 || H[n] !== end || H.some((v, j) => v < R[j] - 1e-6)) continue;
    let clear = 0, over = 0; for (let j = 0; j < n; j++) { const d = A + 0.06 + (H[j] + H[j + 1]) / 2 - side(a + (j + 0.5) * CELL, Math.min, 2.8); clear = Math.max(clear, d); over += d; } if (clear > DEEP) return 'deep'; return { n, a, y: A + 0.06, H, clear, over, up, boats: boats.length, mids: boats.map(([p, q]) => ((p + q) / 2 - a) / CELL), legs: legsOf(n, boats.map(([p, q]) => [(p - a) / CELL, (q - a) / CELL])) };
  } return 'high';
}
function legsOf(n, boats) {
  const L = new Set(); for (const [p, q] of boats) { const mid = Math.round((p + q) / 2 - 0.5); for (const way of [-1, 1]) for (let j = mid + 2 * way; ; j += 4 * way) { if (j > 0 && j < n - 1) L.add(j); if (way > 0 ? j + 0.5 > q : j + 0.5 < p) break; } } if (!L.size) { for (let j = 1; j < n; j += 2) L.add(j); return L; }
  const free = (j) => j > 0 && j < n - 1 && !boats.some(([p, q]) => j + 1.2 > p && j - 0.2 < q); for (let j = 1; j < n - 1; j++) if (free(j) && !L.has(j - 1) && !L.has(j + 1)) L.add(j); return L;
}
// as it stands on the land: cut in parts where it has legs, so that each stands by itself (n 2: one that was drawn, which stays where it is, or a part of it)
function standing(map, x, z, t, q, n = 1) {
  const [c, s] = TURNS[t], legs = new Set(q.legs), cuts = [0], at = (d) => [x + s * d, z + c * d]; while (q.n - cuts.at(-1) > 15) { const from = cuts.at(-1); let best = from + PART; for (let j = from + PART; j > from + 7; j--) if ((legs.has(j - 1) || legs.has(j)) && q.n - j > 2 && [j - 1, j].every((e) => legs.has(e) || q.mids.every((m) => Math.abs(e + 0.5 - m) > 1.9))) { best = j; break; }   // (never with more legs in the middle of the channel)
    legs.add(best - 1); legs.add(best); cuts.push(best); } cuts.push(q.n); const out = [];
  for (let k = 1; k < cuts.length; k++) { const from = cuts[k - 1], d = cuts[k] - from, H = q.H.slice(from, cuts[k] + 1), low = Math.min(...H), up = H.map((v) => v - low), y = q.y + low, mid = q.a + (from + d / 2) * CELL, [X, Z] = at(mid), drop = (j) => { const e = q.a + (from + j + 0.5) * CELL, [p, r] = at(e); return y + Math.min(up[j], up[j + 1]) - Math.min(...[-2.8, 0, 2.8].map((u) => heightAt(map, p + c * u, r - s * u))) + 0.5; };
    const h = made(X, Z, y, t, 2, d, viaductBlocks(up, new Set([...legs].filter((j) => j >= from && j < cuts[k]).map((j) => j - from)), drop), n); if (!h) return 'It would be too large there.'; out.push(h); } out.boats = q.boats > 0; return out;
}
const WHY = { deep: `It is too deep there: a bridge stands on legs of at most ${DEEP} m.`, high: 'It would be too steep there: it climbs 1 m in 3 at most, and boats have to get under it. Begin further back from the edge.', '': 'A bridge begins and ends on dry ground that goes on as high, with something low between. Try another place, or turn it.' };
const worse = (a, b) => (a === 'deep' || b === 'deep' ? 'deep' : a || b);
function viaduct(map, x, z, t, was) {
  let best = null, least = Infinity, why = ''; const seen = new Map(); for (const only of was ? [was, 0] : [0]) { if (best) break; for (let n = only || 3; n <= (only || SPAN); n++) for (let off = only ? 0 : -18; off <= (only ? 0 : 18); off += 1.5) {
    const q = span(map, x, z, t, off - n * C, n, seen); if (typeof q === 'string') { why = worse(why, q); continue; } if (q.clear < 1) continue; const v = n * 0.5 + q.over * 0.08 + q.up * 3 + Math.abs(off) * 0.08; if (v < least) { least = v; best = q; } } }
  return best ? standing(map, x, z, t, best) : WHY[why];
}
// The bridge somebody drew, from `a` to `b` ({ x, z }): a list of houses, one for each of its parts, or why not. It goes in one of the sixteen directions, the one
// that comes nearest, and begins further back by itself where it has to climb over boats
export function bridgeFrom(map, a, b) {
  const l = Math.hypot(b.x - a.x, b.z - a.z), yaw = Math.atan2(b.x - a.x, b.z - a.z) / (Math.PI / 8), near = Math.round(yaw), next = near + (yaw > near ? 1 : -1), x = (a.x + b.x) / 2, z = (a.z + b.z) / 2; if (l > LONGEST * CELL) return `At most ${LONGEST * CELL} m.`; let why = '';
  for (const turn of [near, next]) { const t = ((turn % 16) + 16) % 16, [c, s] = TURNS[t], seen = new Map(), want = [(a.x - x) * s + (a.z - z) * c, (b.x - x) * s + (b.z - z) * c], n0 = Math.max(3, Math.round(l / CELL)); let best = null, least = Infinity;
    for (let n = Math.max(3, n0 - 4); n <= Math.min(LONGEST, n0 + 14); n++) for (let o = -12; o <= 12; o += 1.5) { const from = (want[0] + want[1]) / 2 - n * C + o, far = Math.abs(from - want[0]) + Math.abs(from + n * CELL - want[1]); if (far > 45 || far * 0.2 >= least) continue; const q = span(map, x, z, t, from, n, seen); if (typeof q === 'string') { why = worse(why, q); continue; } const v = far * 0.2 + q.up * 3 + (q.clear < 1 ? 4 : 0); if (v < least) { least = v; best = q; } }
    if (best) { const h = standing(map, x, z, t, best, 2); return typeof h === 'string' || h.every((q) => inside(map, q)) ? h : 'It is too close to the edge of the map.'; } } return WHY[why];
}
// the parts of the bridge that house i of the list belongs to, in order: their numbers; only i itself for anything else
export function partsOfBridge(list, i) {
  const h = list[i]; if (!h?.works || h.n < 2) return [i]; const all = []; list.forEach((o, k) => { if (o.works && o.n > 1 && o.t === h.t) { const [u, v] = toHouse(h, o.x, o.z); if (Math.abs(u) < 0.2) all.push([v, o.d * C, k]); } }); all.sort((p, q) => p[0] - q[0]); const at = all.findIndex((q) => q[2] === i), joins = (p, q) => Math.abs(q[0] - p[0] - p[1] - q[1]) < 0.3; let a = at, b = at; while (a > 0 && joins(all[a - 1], all[a])) a--; while (b < all.length - 1 && joins(all[b], all[b + 1])) b++; return all.slice(a, b + 1).map((q) => q[2]);
}
// where a bridge of those parts begins and ends
export const endsOf = (parts) => [[parts[0], -1], [parts.at(-1), 1]].map(([h, e]) => { const [x, z] = toWorld(h.c === undefined ? { ...h, c: TURNS[h.t][0], s: TURNS[h.t][1] } : h, 0, e * h.d * C); return { x, z }; });
// a part of a longer one stays where it is when the land changes; only its legs get as long as they have to be
function relegs(map, h) {
  let same = true; const c = TURNS[h.t][0], s = TURNS[h.t][1], b = h.b.map((q) => { if (!/^post_/.test(KINDS[q.k])) return q; const [x, z] = toWorld({ ...h, c, s }, 0, (q.j + 0.5) * CELL - h.d * C), low = h.y + q.f * M.storey + q.h - Math.min(...[-2.8, 0, 2.8].map((u) => heightAt(map, x + c * u, z - s * u))) + 0.5, k = K[low < 6 ? 'post_6' : low < 14 ? 'post_14' : 'post_24']; if (k === q.k) return q; same = false; return { ...q, k }; }); return same && h.solids ? h : raise({ x: h.x, z: h.z, y: h.y, t: h.t, w: h.w, d: h.d, n: h.n, m: h.m, b });
}
// 15 m of fence, each length of it on the ground where it stands
function fence(map, x, z, t) {
  const [c, s] = TURNS[t], up = []; for (let i = 0; i < 5; i++) { const u = (i - 2) * CELL, a = x + u * c, b = z - u * s; if (wet(map, a, b)) return 'A fence needs dry ground.'; up.push(Math.min(heightAt(map, a - c * 1.3, b + s * 1.3), heightAt(map, a + c * 1.3, b - s * 1.3)) * 0.5 + heightAt(map, a, b) * 0.5); } const y = Math.min(...up); if (Math.max(...up) - y > 7.5) return 'It is too steep there.';
  return made(x, z, y, t, 5, 1, up.map((v, i) => block('fence', i, 0, 0, v - y)));
}
// the same one set down anew, on the land as it is now: null where there is no room for it any more
export function rework(map, h) { if (h.n > 1) return relegs(map, h); const q = work(map, workOf(h), h.x, h.z, h.t, h.d); return typeof q === 'string' ? null : Math.abs(q.x - h.x) + Math.abs(q.z - h.z) + Math.abs(q.y - h.y) < 0.4 && q.d === h.d && h.solids ? h : q; }
// circles free of trees along it: [x, z, r]
export const aisle = (h) => { const out = [], along = h.w > h.d, n = Math.max(h.w, h.d); for (let k = 0; k <= n; k += Math.max(2, n / 4)) { const v = k * CELL - n * C, [x, z] = toWorld(h, along ? v : 0, along ? 0 : v); out.push([x, z, along ? 3.6 : 7.5].map((q) => Math.round(q * 100) / 100)); } return out; };
