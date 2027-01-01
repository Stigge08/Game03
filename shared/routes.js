// Can they all get where they are to go? People on foot, cars and tanks from their base to every flag, boats from where they lie to the water by
// the flags, helicopters off their pads and down somewhere near each flag. By the very squares the bots find their way in (nav.js), so what is open here is
// open in the match. Where there is no way it says where the shortest one is stopped, and by what. Only the editor asks (check-worker.js), and tests
import { FORT, beyond, fortAt, fortsOf, yard } from './fort.js';
import { harbour, jetties, waters } from './harbour.js';
import { Nav, SQUARE } from './nav.js';
import { inOrder, letter } from './battle.js';
import { berth, shipBy } from './ships.js';
import { heightAt, waterAt } from './terrain.js';
import { near } from './trees.js';
import { housesAt, toHouse } from './houses.js';

export const WHO = ['foot', 'car', 'tank', 'boat', 'heli'], NAMES = { foot: 'On foot', car: 'Cars', tank: 'Tanks', boat: 'Boats', heli: 'Helicopters' };
const LARGE = 500;   // squares of water: less is a pond or a stream, and no boat is meant to get there
const SHUT = 90, SWIM = 50, BY_WATER = 110;   // SHUT: what a blocked square costs when the shortest blocked way is looked for; SWIM: m of water on a way on foot that are worth a word; BY_WATER: a flag so near to open water is one for boats
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), flagAt = (map, f) => `flag ${letter(inOrder(map.meta.battle.flags, ...map.meta.battle.bases).indexOf(f))}`;

// the nearest square to p that is open, within r m
// how many squares hang together with each
function bodies({ n, cost }) { const of = new Int32Array(n * n); for (let s = 0; s < of.length; s++) { if (!cost[s] || of[s]) continue; const all = [s]; of[s] = 1; for (const k of all) { const i = k % n; for (const q of [i ? k - 1 : -1, i < n - 1 ? k + 1 : -1, k - n, k + n]) if (q >= 0 && q < of.length && cost[q] && !of[q]) { of[q] = 1; all.push(q); } } for (const k of all) of[k] = all.length; } return of; }
function openBy(nav, p, r, land = false, ok = null) { const k0 = nav.at(p.x, p.z), { n } = nav; if (k0 < 0) return -1; if ((land ? nav.cost[k0] > 0 : nav.cost[k0]) && (!ok || ok(k0))) return k0; const R = Math.ceil(r / SQUARE), i0 = k0 % n, j0 = (k0 - i0) / n; let best = -1, low = Infinity; for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) { const i = i0 + a, j = j0 + b, d = Math.hypot(a, b) * SQUARE; if (i < 0 || j < 0 || i >= n || j >= n || d > r || d >= low) continue; const k = j * n + i; if ((land ? nav.cost[k] > 0 : nav.cost[k]) && (!ok || ok(k))) { low = d; best = k; } } return best; }
// The way from one place to another: { ok, line: [[x, z], …], length, swims (m), block: { x, z, why } where it is stopped }
export function wayFrom(nav, a, b, slack = 12) {
  const s = openBy(nav, a, slack), g = openBy(nav, b, slack + 8), { n, cost, y } = nav, N = n * n; if (nav.at(a.x, a.z) < 0 || nav.at(b.x, b.z) < 0) return { ok: false, line: [], length: 0, swims: 0, block: { ...a, why: 'it is off the map' } };
  const from = s < 0 ? nav.at(a.x, a.z) : s, to = g < 0 ? nav.at(b.x, b.z) : g, d = new Float32Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), heap = [[0, from]]; d[from] = 0;
  const push = (e) => { let i = heap.push(e) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= e[0]) break; heap[i] = heap[p]; i = p; } heap[i] = e; }, pop = () => { const top = heap[0], e = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= e[0]) break; heap[i] = heap[c]; i = c; } heap[i] = e; } return top; };
  while (heap.length) {
    const [v, k] = pop(); if (v > d[k]) continue; if (k === to) break; const i = k % n, j = (k - i) / n;
    for (let q = 0; q < 8; q++) { const u = [1, 0, -1, 0, 1, -1, -1, 1][q], w = [0, 1, 0, -1, 1, 1, -1, -1][q], e = i + u, f = j + w; if (e < 0 || f < 0 || e >= n || f >= n) continue; const m = f * n + e, l = q > 3 ? SQUARE * Math.SQRT2 : SQUARE, t = Math.fround(v + l * (stopped(nav, k, m, q) ? SHUT : (Math.abs(cost[m]) + Math.abs(cost[k]) || 1) / 2)); if (t < d[m]) { d[m] = t; prev[m] = k; push([t, m]); } }
  }
  const all = []; for (let k = to; k >= 0; k = prev[k]) all.push(k); all.reverse(); let block = null, length = 0, swims = 0; const bad = []; for (let c = 1; c < all.length; c++) { const k = all[c - 1], m = all[c], l = Math.hypot(m % n - k % n, Math.floor(m / n) - Math.floor(k / n)) * SQUARE; length += l; if (cost[m] < 0) swims += l; if (stopped(nav, k, m, -1)) bad.push(m); }
  if (bad.length) { const k = bad.find((k) => !cost[k]) ?? bad[0], [x, z] = nav.mid(k); block = { x, z, why: reason(nav, k) }; } return { ok: !bad.length, line: all.map((k) => nav.mid(k)), length: Math.round(length), swims: Math.round(swims), block, bad: bad.map((k) => nav.mid(k)) };
}
function stopped(nav, k, m, q) {   // the same questions as `flood` in nav.js asks
  const { n, cost, y } = nav; if (!cost[m] || !cost[k]) return true; const a = m % n, b = Math.floor(m / n), i = k % n, j = Math.floor(k / n), slant = a !== i && b !== j; if (slant && !nav.slants(i, j, a, b)) return true; if (Math.abs(y[m] - y[k]) > (slant ? SQUARE * Math.SQRT2 : SQUARE) * (cost[m] < 0 && cost[k] < 0 ? 0.3 : 0.95)) return true;
  if (cost[m] < 0 === cost[k] < 0) return false; const w = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]].findIndex(([u, v]) => u === a - i && v === b - j); return !nav.wades(k, m, w);
}
function reason(nav, k) {
  const { map } = nav, [x, z] = nav.mid(k), h = heightAt(map, x, z), w = waterAt(map, x, z), deep = w === null ? 0 : w - h, g = Math.hypot(heightAt(map, x + 2, z) - heightAt(map, x - 2, z), heightAt(map, x, z + 2) - heightAt(map, x, z - 2)) / 4;
  if (nav.kind === 'boat') return deep < 1.1 ? (w === null || deep <= 0 ? 'land is in the way' : 'the water is too shallow') : 'there is no room between what stands there'; if (Math.max(Math.abs(x), Math.abs(z)) > map.half - 16) return 'it is too close to the edge of the map'; if (deep > 0.45) return `the water is too deep (${deep.toFixed(1)} m)`; if (g > 0.5) return `it is too steep (${Math.round(Math.atan(g) * 57.3)}°)`; if (map.houses && housesAt(map, x, z)?.some((h) => { if (h.works) return false; const [a, b] = toHouse(h, x, z); return Math.abs(a) < h.w * 2 + 2.6 && Math.abs(b) < h.d * 2 + 2.6; })) return fortsOf(map).some((f) => beyond(f, x, z) < 6) ? 'the wall of a base is in the way' : 'a building is in the way'; if (near(map, x, z, 4).some((i) => Math.hypot(map.trees.x[i] - x, map.trees.z[i] - z) < 3)) return 'the trees stand too close'; return 'there is a step too high';
}
// a level place for a helicopter within r m of p: { x, z } or null
export function landsBy(map, p, r = 60) {
  const ok = (x, z) => { if (Math.max(Math.abs(x), Math.abs(z)) > map.half - 30) return false; let lo = Infinity, hi = -Infinity; for (let i = 0; i <= 8; i++) { const a = i * 0.7854, q = i === 8 ? 0 : 5, u = x + Math.sin(a) * q, v = z + Math.cos(a) * q, h = heightAt(map, u, v), w = waterAt(map, u, v); if (w !== null && w > h + 0.3) return false; lo = Math.min(lo, h); hi = Math.max(hi, h); } return hi - lo < 2.4 && !(map.trees && near(map, x, z, 9).some((i) => Math.hypot(map.trees.x[i] - x, map.trees.z[i] - z) < 8)) && !(map.houses?.list || []).some((h) => far(h, { x, z }) < h.r + 7 && h.y + h.top > lo + 1); };
  for (let d = 0; d <= r; d += 6) for (let i = 0, n = Math.max(1, Math.round(d * 0.9)); i < n; i++) { const a = i / n * Math.PI * 2, x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d; if (ok(x, z)) return { x, z }; } return null;
}

// All of it: [{ who, side, to, ok, line, length, swims, block, bad, text }]; text is what the editor says of it. none: kinds there are none of on this map
export function routes(map, say = () => {}) {
  const B = map.meta.battle, out = [], none = []; if (!B) return { out, none: WHO.slice() }; const trees = map.trees || { n: 0 }, starts = B.bases.map((b) => { const f = fortAt(map, b), y = f && yard(f), g = y?.gates[0], ship = shipBy(map, b); return { b, f, y, ship, foot: y ? y.hangar : b, car: y ? (y.cars[0] || g) : b, tank: y ? y.tank : b }; });
  const go = (who, side, nav, from, to, name, slack) => { const q = wayFrom(nav, from, to, slack), L = map.meta.sea?.level; if (!q.ok && who !== 'boat' && L !== undefined && q.bad.filter(([x, z]) => Math.abs((waterAt(map, x, z) ?? 1e9) - L) < 0.1).length > q.bad.length / 2) return out.push({ who, side, to: name, ...q, ok: true, poor: true, apart: true, bad: [], block: null, text: `${NAMES[who]}: ${name} lies over the sea from side ${side}. Boats and helicopters get there` });   // (islands: nothing is wrong with the map)
    out.push({ who, side, to: name, ...q, text: q.ok ? (q.swims > SWIM ? `${NAMES[who]}: side ${side} has to swim ${q.swims} m to ${name}` : '') : `${NAMES[who]}: side ${side} can’t get to ${name}, ${q.block.why}${who === 'boat' && /shallow/.test(q.block.why) ? '. Draw over that place with the River tool to dig it deeper' : ''}`, poor: q.ok && q.swims > SWIM }); };
  for (const who of ['foot', 'car', 'tank']) { say(NAMES[who]); const nav = new Nav(who === 'tank' ? { ...map, trees: { ...trees, n: 0, grid: undefined } } : map, who !== 'foot'); if (who === 'tank') nav.map = map; nav.kind = who; starts.forEach((s, i) => { for (const f of B.flags) go(who, i + 1, nav, s[who], f, flagAt(map, f), who === 'foot' ? 12 : 20); }); }
  say(NAMES.boat); const sea = waters(map), places = []; sea.kind = 'boat'; const docks = jetties(map, B.bases); starts.forEach((s, i) => { const own = s.ship ? [berth(s.ship, 'place_boat_1')] : docks[i].length ? docks[i].slice(0, 2) : map.meta.sea ? [harbour(map, s.b, places)] : []; for (const p of own) if (p) places.push({ ...p, side: i + 1 }); });
  if (!places.length) none.push('boat'); const wide = bodies(sea); for (const p of places) for (const f of B.flags) { const k = openBy(sea, f, BY_WATER, false, (q) => wide[q] >= LARGE); if (k < 0) continue; const [x, z] = sea.mid(k); go('boat', p.side, sea, p, { x, z }, `the water by ${flagAt(map, f)}`, 24); }
  say(NAMES.heli); starts.forEach((s, i) => { if (!s.y) return; for (const p of s.y.pads) { const hit = (map.houses?.list || []).find((h) => far(h, p) < h.r + 4 && beyond(s.f, h.x, h.z) > FORT.flat), tree = near(map, p.x, p.z, 10).find((t) => Math.hypot(trees.x[t] - p.x, trees.z[t] - p.z) < 7); if (hit || tree !== undefined) out.push({ who: 'heli', side: i + 1, to: 'the air', ok: false, line: [], length: 0, swims: 0, bad: [[p.x, p.z]], block: { x: p.x, z: p.z, why: hit ? 'a building stands by its pad' : 'a tree stands by its pad' }, text: `${NAMES.heli}: side ${i + 1} can’t take off, ${hit ? 'a building' : 'a tree'} stands by its pad` }); } });
  for (const f of B.flags) { const at = landsBy(map, f); out.push({ who: 'heli', side: 0, to: flagAt(map, f), ok: !!at, line: [], length: 0, swims: 0, bad: at ? [] : [[f.x, f.z]], block: at ? null : { x: f.x, z: f.z, why: 'there is no level, open place within 60 m' }, text: at ? '' : `${NAMES.heli}: no place to land within 60 m of ${flagAt(map, f)}` }); }
  return { out, none };
}

// Is it about as far to the nearest flag for both sides? { who: [m, m] } for the kinds where it isn't; out: what `routes` gave
export const UNEVEN = 60;
export function uneven(out) { const bad = {}; for (const who of ['foot', 'car']) { const near = [1, 2].map((side) => Math.min(...out.filter((q) => q.who === who && q.side === side && q.ok).map((q) => q.length))); if (near.every(Number.isFinite) && Math.abs(near[0] - near[1]) >= UNEVEN) bad[who] = near; } return bad; }
