// Makes houses from the kit (houses.js) out of a seed: cottages, houses of two or three storeys and barns, one at a time or
// a village of them. Only whoever puts houses on a map runs this (the server's testing list; later the editor): what comes
// out is a list of blocks, and that is what a map keeps and everyone is sent. Never the seed.
import { mulberry32 } from '../fieldkit/core/math.js';
import { heightAt, waterAt } from './terrain.js';
import { treeAt } from './trees.js';
import { K, M, PLASTER, STONE, TURNS, WHOLE, WOOD, raise, snap, toWorld } from './houses.js';

// as many cells wide and deep, and storeys; back: how often there is a second way in; inner: how often a wall across
export const TYPES = {
  cottage: { w: [3, 4], d: 2, n: 1, back: 0.6, inner: 0.7, windows: 0.6 },
  house: { w: [3, 4], d: 2, n: 2, back: 0.6, inner: 0.5, windows: 0.65 },
  tall: { w: [3, 3], d: 2, n: 3, back: 0.5, inner: 0.2, windows: 0.7 },
  barn: { w: [3, 4], d: 4, n: 1, back: 1, inner: 0, windows: 0.15, gate: true },
};
export const OFTEN = ['cottage', 'cottage', 'cottage', 'house', 'house', 'house', 'tall', 'barn'];
const STEEP = 1.4, LIFT = 0.05, C = M.cell / 2, W = M.wall / 2;
const block = (k, i, j, f, s = 0, h = 0) => ({ k: K[k], i, j, f, s, st: WHOLE, h, m: 0 });
// the cell on the other side of side s
const beyond = (i, j, s) => [i + (s === 1) - (s === 3), j + (s === 0) - (s === 2)];

// The blocks of one house, without what depends on the land. fronts: the sides that may have the door, the best first
export function design(type, seed, fronts = [2, 0, 1, 3]) {
  const P = TYPES[type], r = mulberry32(seed), pick = (n) => Math.min(n - 1, Math.floor(r() * n)), w = P.w[0] + pick(P.w[1] - P.w[0] + 1), { d, n } = P, b = [], stair = new Map(), key = (i, j) => i + j * 16;
  // The stairs: against an outer wall, over two cells, the same place on every floor
  let up = null; if (n > 1) { const s = pick(4), wide = s & 1, spare = (wide ? w : d) - 2, at = pick(spare + 1), last = (wide ? w : d) - 1, cell = (k) => (s === 0 ? [0, at + k] : s === 1 ? [at + k, d - 1] : s === 2 ? [w - 1, last - at - k] : [last - at - k, 0]); up = { s, a: cell(0), z: cell(1) }; stair.set(key(...up.a), 'floor_open'); stair.set(key(...up.z), 'floor_landing'); }
  const out = []; for (let i = 0; i < w; i++) for (const s of [0, 2]) out.push([i, s ? 0 : d - 1, s]); for (let j = 0; j < d; j++) for (const s of [1, 3]) out.push([s === 1 ? w - 1 : 0, j, s]);
  // The ways in: the front on the first side that has room for it, a back door on another
  const free = (side) => out.filter(([i, j, s]) => s === side && !stair.has(key(i, j))), doors = new Map(), name = (i, j, s) => key(i, j) * 4 + s; let front = -1;
  for (const s of fronts) { const c = free(s); if (!c.length || (P.gate && !(s & 1))) continue; const middle = c.filter(([i, j]) => (s & 1 ? j > 0 && j < d - 1 : i > 0 && i < w - 1)), [i, j] = (middle.length ? middle : c)[pick((middle.length ? middle : c).length)]; doors.set(name(i, j, s), P.gate ? 'gate' : 'door'); front = s; break; }
  if (front < 0) for (const s of [0, 1, 2, 3]) { const c = free(s); if (c.length) { doors.set(name(...c[0]), 'door'); front = s; break; } }   // (always a way in)
  if (r() < P.back) { const s = (front + 2) & 3, c = free(s); if (c.length) { const [i, j] = c[pick(c.length)]; doors.set(name(i, j, s), 'door'); } }
  // A wall across, where it doesn't touch the stairs, with a doorway in it. No room is less than two cells wide: the camera needs them
  const inner = new Map(); for (let f = 0; f < n; f++) { if (r() >= P.inner) continue; const lines = []; for (let x = 1; x < w; x++) { let clear = true; for (let j = 0; j < d; j++) if (stair.has(key(x - 1, j)) || stair.has(key(x, j))) clear = false; if (clear && x > 1 && w - x > 1) lines.push(x); } if (lines.length) inner.set(f, [lines[pick(lines.length)], pick(d)]); }
  for (let f = 0; f < n; f++) {
    for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) { const hole = f > 0 && stair.get(key(i, j)); b.push(block(hole || 'floor', i, j, f, hole ? up.s : 0)); }
    if (up && f < n - 1) b.push(block('stairs', ...up.a, f, up.s)); if (up && f > 0) { b.push(block('rail', ...up.a, f, up.s)); if (f === n - 1) b.push(block('rail_end', ...up.a, f, up.s)); }
    let any = 0; for (const [i, j, s] of out) { const door = f === 0 && doors.get(name(i, j, s)), glass = r() < P.windows && !stair.has(key(i, j)); if (glass) any++; b.push(block(door || (glass ? 'window' : 'wall'), i, j, f, s), block('band', i, j, f + 1, s)); }
    for (const [i, j, q] of posts(w, d)) b.push(block('corner', i, j, f, q));
    const across = inner.get(f); if (across) { const [x, way] = across; for (let j = 0; j < d; j++) b.push(block(j === way ? 'inner_door' : 'inner_wall', x - 1, j, f, 1)); for (let z = 1; z < d; z++) b.push(block('corner', x - 1, z - 1, f, 0)); }
  }
  // the roof: its ridge along the house, as many rows on either side as the house is cells deep
  for (let i = 0; i < w; i++) { for (let row = 0; row < d; row++) b.push(block('roof', i, d - 1, n, 0, row), block('roof', i, 0, n, 2, row)); b.push(block('eaves', i, d - 1, n, 0), block('eaves', i, 0, n, 2), block('ridge', i, 0, n)); }
  for (const s of [1, 3]) for (let col = 0; col < 2 * d; col++) { const row = Math.min(col, 2 * d - 1 - col), i = s === 1 ? w - 1 : 0; for (let q = 0; q < row; q++) b.push(block('gable_fill', i, 0, n, s, col + q / 8)); b.push(block(col < d ? 'gable_l' : 'gable_r', i, 0, n, s, col + row / 8)); }
  return { type, w, d, n, front, doors: [...doors].map(([k, what]) => ({ i: (k >> 2) & 15, j: k >> 6, s: k & 3, what })), out, b };
}
// every place on the outline where two walls meet, as a cell and the quarter turn that takes its corner there
export function posts(w, d) { const out = [], at = (x, z) => out.push(x && z ? [x - 1, z - 1, 0] : z ? [0, z - 1, 3] : x ? [x - 1, 0, 1] : [0, 0, 2]); for (let x = 0; x <= w; x++) { at(x, 0); at(x, d); } for (let z = 1; z < d; z++) { at(0, z); at(w, z); } return out; }

// The land under a house: { y, low } or null if one can't stand there. room: how much further it has to be clear
export function site(map, x, z, t, w, d, room = 1.2) {
  const [c, s] = TURNS[t], hx = w * C + W, hz = d * C + W, edge = map.half - 24, spawn = map.meta.spawn, course = map.meta.course; let high = -1e9, low = 1e9; const reach = Math.sqrt(hx * hx + hz * hz) + room;
  if (Math.abs(x) + reach > edge || Math.abs(z) + reach > edge) return null; if (Math.abs(x - spawn.x) < reach + 6 && Math.abs(z - spawn.z) < reach + 6) return null; if (course && x > course.x - 14 - reach && x < course.x + 14 + reach && z > course.z - 12 - reach && z < course.z + 24 + reach) return null;
  const n = Math.ceil((hx + room) * 2), m = Math.ceil((hz + room) * 2);
  for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const a = (i / n * 2 - 1) * (hx + room), b = (j / m * 2 - 1) * (hz + room), X = x + a * c + b * s, Z = z - a * s + b * c, y = heightAt(map, X, Z), wet = waterAt(map, X, Z); if ((wet !== null && wet > y - 0.3) || treeAt(map, X, Z, 0.75)) return null; if (a >= -hx && a <= hx && b >= -hz && b <= hz) { if (y > high) high = y; if (y < low) low = y; } }
  return high - low > STEEP ? null : { y: high + LIFT, low };
}
// do two houses (x, z, t, w, d) come closer than `gap`? Looked at along the walls of both
// a flag's pole beside a house, not in it: where it goes if it would stand in one, or nearer than `gap` m to its walls
export const covers = (h, p, gap = 1.5) => { if (h.works) return false; const a = p.x - h.x, b = p.z - h.z, [c, s] = TURNS[h.t]; return Math.abs(a * c - b * s) < h.w * C + gap && Math.abs(a * s + b * c) < h.d * C + gap; };
export function beside(h, p, others = [], gap = 3) {
  if (!covers(h, p)) return p; const [c, s] = TURNS[h.t], dx = p.x - h.x, dz = p.z - h.z, a = dx * c - dz * s, b = dx * s + dz * c, A = h.w * C + gap, B = h.d * C + gap, to = [[A, b], [-A, b], [a, B], [a, -B]].map(([u, v]) => ({ ...p, x: Math.round((h.x + u * c + v * s) * 2) / 2, z: Math.round((h.z - u * s + v * c) * 2) / 2 })).sort((q, r) => Math.hypot(q.x - p.x, q.z - p.z) - Math.hypot(r.x - p.x, r.z - p.z));
  return to.find((q) => !others.some((o) => o !== h && covers(o, q))) || to[0];
}
export function apart(p, q, gap) {
  for (const o of [p, q]) for (const [ax, az] of [[TURNS[o.t][0], -TURNS[o.t][1]], [TURNS[o.t][1], TURNS[o.t][0]]]) { let far = Math.abs((p.x - q.x) * ax + (p.z - q.z) * az) - gap; for (const h of [p, q]) { const [c, s] = TURNS[h.t]; far -= (h.w * C + W) * Math.abs(c * ax - s * az) + (h.d * C + W) * Math.abs(s * ax + c * az); } if (far > 0) return true; } return false;
}
// the land round a house: how high it is at (x, z) of the house, and the middle of a side, e metres out
const about = (map, h) => { const [c, s] = TURNS[h.t], { w, d } = h; return { ground: (x, z) => heightAt(map, ...toWorld({ ...h, c, s }, x, z)), outward: (side, e) => (side === 0 ? [0, d * C + e] : side === 1 ? [w * C + e, 0] : side === 2 ? [0, -d * C - e] : [-w * C - e, 0]) }; };
// What depends on the land: its foundation, and the steps before its doors [{ i, j, s, what }]
function foot(map, h, doors) {
  const { w, d } = h, { ground, outward } = about(map, h), out = []; for (let i = 0; i < w; i++) for (const s of [0, 2]) out.push([i, s ? 0 : d - 1, s]); for (let j = 0; j < d; j++) for (const s of [1, 3]) out.push([s === 1 ? w - 1 : 0, j, s]);
  let low = 0; for (let a = 0; a <= w * 2; a++) for (const e of [-1, 1]) low = Math.max(low, h.y - ground((a / w - 1) * (w * C + W), e * (d * C + W))); for (let a = 0; a <= d * 2; a++) for (const e of [-1, 1]) low = Math.max(low, h.y - ground(e * (w * C + W), (a / d - 1) * (d * C + W)));
  for (const [i, j, side] of out) h.b.push(block('base', i, j, 0, side, low + 0.35)); for (const [i, j, q] of posts(w, d)) h.b.push(block('base_corner', i, j, 0, q, low + 0.35));
  for (const { i, j, s: side, what } of doors) { const v = side & 1 ? (j + 0.5) * M.cell - d * C : (i + 0.5) * M.cell - w * C, down = (e) => { const [ox, oz] = outward(side, e); return h.y - ground(side & 1 ? ox : v, side & 1 ? v : oz); }, len = what === 'gate' ? M.step.d * 1.5 : M.step.d, near = down(W + 0.35), far = down(W + len); if (near > M.step.drop || what === 'gate') h.b.push(block(what === 'gate' ? 'gatestep' : 'doorstep', i, j, 0, side, Math.max(0.1, far))); }
}
// A house that is there already, set down on the land as it is now (moved, turned, or the land changed). null: no room
const FEET = new Set([K.base, K.base_corner, K.doorstep, K.gatestep]);
export function reseat(map, o) {
  const at = site({ ...map, trees: null, meta: { ...map.meta, spawn: { x: 1e6, z: 1e6 } } }, o.x, o.z, o.t, o.w, o.d, 0.3); if (!at) return null; const h = snap({ x: o.x, z: o.z, y: at.y + 1 / 64, t: o.t, w: o.w, d: o.d, n: o.n, m: o.m, b: o.b.filter((b) => !FEET.has(b.k)).map((b) => ({ ...b })) });
  foot(map, h, h.b.filter((b) => b.f === 0 && (b.k === K.door || b.k === K.gate)).map(({ i, j, s, k }) => ({ i, j, s, what: k === K.gate ? 'gate' : 'door' }))); return h.b.length > 255 ? null : raise(snap(h));
}
// One house at a place, or null if there is no room. o: { type, seed, x, z, t (0..15), face: the side that should have the door, m: what it is built of (houses.js; as its kind and seed have it if left out) }
export function place(map, o, gap = 3) {
  const [c, s] = TURNS[o.t], first = design(o.type, o.seed), { w, d } = first, at = site(map, o.x, o.z, o.t, w, d); if (!at || (map.houses?.list || []).some((h) => !apart(h, { ...o, w, d }, gap))) return null; const h = snap({ x: o.x, z: o.z, y: at.y + 1 / 64, t: o.t, w, d, n: first.n, m: o.m ?? (o.type === 'barn' ? WOOD : o.seed & 8 ? STONE : PLASTER), b: [] });
  const { ground, outward } = about(map, h);
  // the door goes where it is asked for, or else where the land is highest: there the step is lowest
  const drop = [0, 1, 2, 3].map((side) => h.y - ground(...outward(side, 1.5))), fronts = [0, 1, 2, 3].sort((a, b) => drop[a] - drop[b] - (a === o.face ? 9 : 0) + (b === o.face ? 9 : 0)), plan = design(o.type, o.seed, fronts); h.b = plan.b;
  foot(map, h, plan.doors);
  return h.b.length > 255 ? null : raise(snap(h));
}
// A small village: houses along a lane through (x, z), their doors towards it. on(house): called for each as it is put down
export function village(map, x, z, t, seed, want = 11, ok = () => true) {
  const r = mulberry32(seed), put = [], before = map.houses?.list || [], types = ['house', 'cottage', 'barn', 'tall', 'house', 'cottage', 'cottage', 'house', 'cottage', 'house', 'barn', 'cottage'], world = { ...map, houses: { list: [...before] } }, [c, s] = TURNS[t]; let k = 0;
  // the lane runs along the way he looks; places beside it, nearest first, then a second row behind
  for (let row = 0; row < 3 && put.length < want; row++) for (let a = 0; a < 9 && put.length < want; a++) for (const back of [1, -1]) for (const side of [1, -1]) {
    if (put.length >= want || (a === 0 && back < 0)) continue; const type = types[k % types.length], face = side > 0 ? 2 : 0;
    for (let tries = 0; tries < 6; tries++) {   // (its front along the lane, a little out of line as it grew)
      const u = back * (a * 13 + (r() - 0.5) * 5), v = side * (4.5 + (type === 'barn' ? 6 : 3) + row * 13 + r() * 3 + tries * 0.8), turn = (t + (r() < 0.25 ? (r() < 0.5 ? 1 : 15) : 0)) % 16;
      // (along the lane is the house's x: a quarter turn from the way he looks)
      const o = { type, seed: Math.floor(r() * 4294967296), x: x + u * s + v * c, z: z + u * c - v * s, t: (turn + 12) % 16, face: side > 0 ? 0 : 2 }, h = place(world, o, 2.5); if (!h || !ok(h)) continue; put.push(h); world.houses.list.push(h); k++; break;
    }
  }
  return put;
}
