// Puts on a map what makes it a battlefield: a base for either side, flags, roads, villages, woods. A base is a military base on
// land or a hangar ship out at sea; a ship's side has a landing place on the shore as well, where its roads begin. The editor and tools/make-map.js run this, never the game: what comes out is kept in the map (meta).
// `bare` is the land as it was before any of it, so that a base can be moved and leaves no level field behind.
import { mulberry32 } from '../fieldkit/core/math.js';
import { CELL, Q, cheapest, heightAt, quantize, waterAt } from './terrain.js';
import { FORT, beyond, build, fortsOf, fromFort, yard } from './fort.js';
import { M, MOST_HOUSES, TURNS, army, raise, setHouses, snap, toHouse } from './houses.js';
import { covers, place, reseat as settle, village } from './build.js';
import { aisle, deckAt, endsOf, partsOfBridge, rework, workOf } from './works.js';
import { aground, even, pointsOf } from './roads.js';
import { offRoad, plant } from './trees.js';
import { depth, isSea, shipFits } from './ships.js';
export { SHIP, shipFits } from './ships.js';

const reseat = (map, h) => (h.works ? rework(map, h) : settle(map, h));
const G = 8, WADE = 2.6, WIDE = 2.7;   // squares roads are looked for in; how deep a river may be where a road crosses it; half a road's width
const smooth = (k) => { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k); }, far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), r1 = (v) => Math.round(v * 10) / 10 + 0;

// ---- the land under a base and a road ----
// Plan the earthwork without touching the map. Include the doorstep and the corners of terrain triangles.
// A group dragged together shares a terrace. Blend into the surroundings but leave nearby foundations alone.
export function housePad(map, sites, others = []) {
  const { n, half, h } = map, cells = new Map(), blend = 12;
  let top = -Infinity, lo = Infinity, hi = -Infinity;
  for (const b of sites) {
    const [c, s] = TURNS[b.t], w = b.w * M.cell / 2, d = b.d * M.cell / 2;
    const radius = Math.hypot(w + 5, d + 5) + blend;
    const start = v => Math.max(0, Math.floor((v + half - radius) / CELL));
    const end = v => Math.min(n - 1, (v + half + radius) / CELL);
    for (let j = start(b.z); j <= end(b.z); j++) for (let i = start(b.x); i <= end(b.x); i++) {
      const x = i * CELL - half, z = j * CELL - half, a = x - b.x, e = z - b.z;
      const gap = Math.hypot(Math.max(0, Math.abs(a * c - e * s) - w), Math.max(0, Math.abs(a * s + e * c) - d));
      const k = j * n + i;
      if (gap >= 5 + blend || cells.get(k) <= gap) continue;
      cells.set(k, gap);
      if (gap > 5) continue;
      top = Math.max(top, waterAt(map, x, z) ?? -Infinity);
      lo = Math.min(lo, h[k]);
      hi = Math.max(hi, h[k]);
    }
  }
  const y = Math.ceil(Math.max((lo + hi) / 2, top + 0.6) * Q) / Q;
  const forts = fortsOf(map);
  for (const [k, gap] of cells) {
    const x = k % n * CELL - half, z = Math.floor(k / n) * CELL - half;
    let mix = 1 - smooth((gap - 5) / blend);
    for (const f of forts) mix = Math.min(mix, smooth((beyond(f, x, z) - FORT.flat) / 5));
    for (const o of others) {
      if (Math.abs(x - o.x) > o.r + 8 || Math.abs(z - o.z) > o.r + 8) continue;
      const [u, v] = toHouse(o, x, z);
      const dist = Math.max(Math.abs(u) - o.w * M.cell / 2, Math.abs(v) - o.d * M.cell / 2);
      mix = Math.min(mix, smooth((dist - 2) / 5));
    }
    cells.set(k, Math.fround(Math.round((h[k] + (y - h[k]) * mix) * Q) / Q));
  }
  return cells;
}

// level under a base: the height in the middle between its highest and lowest place, but over the water beside it
export function level(map, f) {
  const off = (x, z) => beyond(f, x, z) - FORT.flat, R = 120, { n, half } = map;
  const start = v => Math.max(0, Math.floor((v - R + half) / CELL));
  const end = v => Math.min(n - 1, Math.ceil((v + R + half) / CELL));
  const i0 = start(f.x), i1 = end(f.x), j0 = start(f.z), j1 = end(f.z);
  let wet = 0, top = -Infinity, lo = Infinity, hi = -Infinity;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const x = i * CELL - half, z = j * CELL - half;
    if (off(x, z) > 0) continue;
    const h = map.h[j * n + i], w = waterAt(map, x, z);
    lo = Math.min(lo, h);
    hi = Math.max(hi, h);
    if (w !== null) top = Math.max(top, w);
  }
  const y = Math.max(Math.round((lo + hi) * 2) / 4, Math.ceil((top + 0.4) * 4) / 4);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const x = i * CELL - half, z = j * CELL - half, d = off(x, z), k = j * n + i;
    if (d >= FORT.blend) continue;
    const w = waterAt(map, x, z);
    if (d > 0 && w !== null && w > map.h[k] - 0.2) wet++;
    map.h[k] += (y - map.h[k]) * (1 - smooth(d / FORT.blend));
  }
  return { y, dug: Math.round(Math.max(hi - y, y - lo) * 100) / 100, wet };
}
// The river before the southern base of valley has no crossing: where a road meets water it is made shallow, so wide (m, to either side) and so deep
const FORD = { wide: 17, soft: 20, deep: 0.3, bank: 10 };
// along a road [x, z, x, z, ...] : the river's bed raised until one can drive through, and its banks made gentle
export function ford(map, p, F = FORD, over = []) {   // over: the bridges, under which nothing is filled up
  const { n, half } = map, src = map.h.slice(), was = { ...map, h: src }, R = F.wide + F.soft, seg = [], close = new Map(); for (let k = 0; k + 3 < p.length; k += 2) seg.push(p.slice(k, k + 4));
  for (const [a, b, c, d] of seg) { const l = (c - a) ** 2 + (d - b) ** 2 || 1, i0 = Math.max(0, Math.floor((Math.min(a, c) - R + half) / CELL)), i1 = Math.min(n - 1, Math.ceil((Math.max(a, c) + R + half) / CELL)), j0 = Math.max(0, Math.floor((Math.min(b, d) - R + half) / CELL)), j1 = Math.min(n - 1, Math.ceil((Math.max(b, d) + R + half) / CELL)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = i * CELL - half, z = j * CELL - half, t = Math.min(1, Math.max(0, ((x - a) * (c - a) + (z - b) * (d - b)) / l)), e = Math.hypot(x - a - (c - a) * t, z - b - (d - b) * t), k = j * n + i; if (e <= R && !(over.length && deckAt(over, x, z, 1) !== null) && !(close.get(k) <= e)) close.set(k, e); } }
  let count = 0; const bed = []; for (const [k, off] of close) { const x = (k % n) * CELL - half, z = Math.floor(k / n) * CELL - half, w = waterAt(was, x, z); if (w === null || w <= src[k]) continue; bed.push([x, z, w]); const f = 1 - smooth((off - F.wide) / F.soft), to = w - F.deep; if (src[k] < to) { map.h[k] = src[k] + (to - src[k]) * f; count++; } }
  if (bed.length) for (const [k, off] of close) { const x = (k % n) * CELL - half, z = Math.floor(k / n) * CELL - half, w = waterAt(was, x, z); if (w !== null && w > src[k]) continue; let d = Infinity, y = 0; for (const [a, b, q] of bed) { const e = Math.hypot(x - a, z - b); if (e < d) { d = e; y = q; } } if (d > F.bank) continue; const most = y + 0.05 + d * 0.22, least = y + 0.05, f = 1 - smooth((off - F.wide) / F.soft), v = Math.min(most, Math.max(least, src[k])); map.h[k] = src[k] + (v - src[k]) * f; }
  return count;
}
// Treat all roads as one surface. Sample the untouched ground at metre intervals, then blend samples
// continuously along each road and through junctions. No cell inherits a single station's height.
export function gradeRoads(map, houses = map.houses?.list || [], forts = fortsOf(map)) {
  const { n, half, h } = map, over = houses.filter(q => q.works && q.w === 2);
  const roads = aground(map.meta.roads, over);
  if (!roads.length) return;
  const sum = new Float64Array(h.length), weight = new Float64Array(h.length), edge = new Float32Array(h.length).fill(Infinity);
  const xx = new Float32Array(h.length), xz = new Float32Array(h.length);
  const keys = [], shoulder = 16;
  for (const road of roads) {
    const radius = road[0] + shoulder;
    const samples = even(pointsOf(road), 1);
    for (let t = 0; t < samples.length; t++) {
      const [x, z] = samples[t], a = samples[Math.max(0, t - 2)], b = samples[Math.min(t + 2, samples.length - 1)];
      const dx = b[0] - a[0], dz = b[1] - a[1], length2 = dx * dx + dz * dz || 1;
      const y = deckAt(over, x, z, 1) ?? heightAt(map, x, z);
      const x0 = Math.max(0, Math.ceil((x + half - radius) / CELL)), x1 = Math.min(n - 1, (x + half + radius) / CELL);
      const z0 = Math.max(0, Math.ceil((z + half - radius) / CELL)), z1 = Math.min(n - 1, (z + half + radius) / CELL);
      for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
        const d2 = (i * CELL - half - x) ** 2 + (j * CELL - half - z) ** 2;
        if (d2 >= radius * radius) continue;
        const k = j * n + i, w = (1 - d2 / (radius * radius)) ** 6;
        if (!weight[k]) keys.push(k);
        weight[k] += w;
        sum[k] += y * w;
        xx[k] += w * dx * dx / length2;
        xz[k] += w * dx * dz / length2;
        edge[k] = Math.min(edge[k], Math.sqrt(d2) - road[0]);
      }
    }
  }
  const active = [], blend = new Float32Array(h.length);
  const buildings = houses.filter(q => !q.works && !ofFort(map, q)).map(q => q.solids ? q : raise(q));
  for (const k of keys) {
    const x = k % n * CELL - half, z = Math.floor(k / n) * CELL - half;
    if (forts.some(f => beyond(f, x, z) < FORT.flat) || deckAt(over, x, z, 0.5) !== null) continue;
    const w = waterAt(map, x, z);
    if (w !== null && h[k] <= w) continue;
    let mix = 1 - smooth((edge[k] - 2) / (shoulder - 2));
    for (const b of buildings) {
      if (Math.abs(x - b.x) > b.r + 6 || Math.abs(z - b.z) > b.r + 6) continue;
      const [u, v] = toHouse(b, x, z);
      let gap = Math.max(Math.abs(u) - b.w * 1.5, Math.abs(v) - b.d * 1.5);
      if (army(b.m) && gap < 6) {
        gap = Infinity;
        for (const p of b.solids) gap = Math.min(gap, Math.max(p.x0 - u, u - p.x1, p.z0 - v, v - p.z1));
      }
      mix = Math.min(mix, smooth((gap - 1) / 5));
    }
    if (!mix) continue;
    blend[k] = mix;
    sum[k] /= weight[k];
    xx[k] /= weight[k];
    xz[k] /= weight[k];
    if (edge[k] <= 4) active.push(k);
  }
  // Spread sharp rises into the approaches. Hold the level of water crossings and fixed structures.
  const steps = [1, n, n - 1, n + 1], limit = 0.26 * CELL;
  const left = [], right = [], rise = [];
  active.sort((a, b) => a - b);
  for (const k of active) for (const step of steps) for (const j of [k - step, k + step]) {
    if (!(edge[j] <= 4) || (blend[j] && j < k) || Math.abs(k % n - j % n) > 1) continue;
    if (!blend[j]) sum[j] = h[j];
    left.push(k);
    right.push(j);
    // The projected road direction allows a climb along the road but much less slope across it.
    const u = j % n - k % n, v = (j - k - u) / n;
    const along = Math.sqrt(Math.max(0, xx[k] * u * u + 2 * xz[k] * u * v + (1 - xx[k]) * v * v));
    rise.push(limit * (0.85 * along + 0.15 * Math.hypot(u, v)));
  }
  for (let pass = 0; pass < 100; pass++) {
    let worst = 0;
    for (let i = 0; i < left.length; i++) {
      const k = left[i], j = right[i], delta = sum[j] - sum[k], excess = Math.abs(delta) - rise[i];
      if (excess <= 0) continue;
      const move = Math.sign(delta) * excess * 0.8;
      sum[k] += move;
      if (blend[j]) sum[j] -= move;
      worst = Math.max(worst, excess);
    }
    if (worst < 0.005) break;
  }
  const temp = new Float32Array(h.length);
  for (let pass = 0; pass < 8; pass++) {
    for (const k of active) {
      let v = 2 * sum[k], w = 2;
      for (const j of [k - 1, k + 1, k - n, k + n]) {
        if (!(edge[j] <= 4) || Math.abs(k % n - j % n) > 1) continue;
        v += blend[j] ? sum[j] : h[j];
        w++;
      }
      temp[k] = v / w;
    }
    for (const k of active) sum[k] = temp[k];
  }
  // Join cuttings and embankments to the original hillside without a lip where the grade limit ends.
  for (const k of keys) if (blend[k]) sum[k] = h[k] + (sum[k] - h[k]) * blend[k];
  for (let pass = 0; pass < 12; pass++) {
    for (const k of keys) if (blend[k] && edge[k] > 1) {
      let v = 0, w = 0;
      for (const j of [k - 1, k + 1, k - n, k + n]) {
        if (j < 0 || j >= h.length || Math.abs(k % n - j % n) > 1) continue;
        v += blend[j] ? sum[j] : h[j];
        w++;
      }
      temp[k] = sum[k] + (v / w - sum[k]) * 0.8 * blend[k] * smooth((edge[k] - 1) / 3);
    }
    for (const k of keys) if (blend[k] && edge[k] > 1) sum[k] = temp[k];
  }
  for (const k of keys) if (blend[k]) {
    const x = k % n * CELL - half, z = Math.floor(k / n) * CELL - half, w = waterAt(map, x, z);
    h[k] = w === null ? sum[k] : Math.max(sum[k], Math.min(h[k], w + 0.3));
  }
}

// Earth that lies beside a bridge where the land and the river bed are lower on either side of it: what a road that once ran past it was banked up on, or
// filled the river with. It is taken away from `h` (heights like map.h), down to a slope between the ground under the deck and 16 m off. Gives how many points
export function clearBy(map, h = map.h) {
  const done = new Set(), list = map.houses?.list || [], src = { ...map, h: h.slice() }, FAR = 16; let count = 0; list.forEach((b, i) => { if (done.has(i) || workOf(b) !== 'bridge') return; const all = partsOfBridge(list, i); all.forEach((k) => done.add(k)); const [p, q] = endsOf(all.map((k) => list[k])), l = Math.hypot(q.x - p.x, q.z - p.z), u = (q.x - p.x) / l, v = (q.z - p.z) / l, R = l / 2 + FAR, X = (p.x + q.x) / 2, Z = (p.z + q.z) / 2, at = (s, o) => heightAt(src, p.x + u * s - v * o, p.z + v * s + u * o);
    for (let j = Math.max(0, Math.floor((Z - R + map.half) / CELL)); j <= Math.min(map.n - 1, (Z + R + map.half) / CELL); j++) for (let c = Math.max(0, Math.floor((X - R + map.half) / CELL)); c <= Math.min(map.n - 1, (X + R + map.half) / CELL); c++) {
      const x = c * CELL - map.half, z = j * CELL - map.half, s = (x - p.x) * u + (z - p.z) * v, o = (z - p.z) * u - (x - p.x) * v, k = j * map.n + c; if (s < 1 || s > l - 1 || Math.abs(o) < 1.5 || Math.abs(o) >= FAR) continue; const t = Math.abs(o) / FAR, to = at(s, 0) * (1 - t) + at(s, Math.sign(o) * FAR) * t, w = waterAt(src, x, z); if (h[k] - to > (w !== null && w > to + 0.5 && h[k] > w - 1.1 ? 0.3 : 1.2)) { h[k] = to; count++; } } }); return count;
}

// ---- where things may stand ----
// The land in squares of G: how high, how steep, how deep the water; and which places one can walk between (part)
function look(map) {
  const n = map.size / G + 1, at = (i) => i * G - map.half, L = { n, y: new Float32Array(n * n), steep: new Float32Array(n * n), deep: new Float32Array(n * n), part: new Int32Array(n * n).fill(-1), size: [], of: (x, z) => Math.min(n - 1, Math.max(0, Math.round((z + map.half) / G))) * n + Math.min(n - 1, Math.max(0, Math.round((x + map.half) / G))) };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = at(i), z = at(j), k = j * n + i; L.y[k] = heightAt(map, x, z); L.steep[k] = Math.hypot(heightAt(map, x + 3, z) - heightAt(map, x - 3, z), heightAt(map, x, z + 3) - heightAt(map, x, z - 3)) / 6; L.deep[k] = depth(map, x, z); }
  const can = (k) => L.deep[k] < 1.2 && L.steep[k] < 0.8; for (let s = 0; s < n * n; s++) if (L.part[s] < 0 && can(s)) { const q = [s], id = L.size.length; L.part[s] = id; for (let a = 0; a < q.length; a++) { const k = q[a], i = k % n; for (const o of [i ? k - 1 : -1, i < n - 1 ? k + 1 : -1, k - n, k + n]) if (o >= 0 && o < n * n && L.part[o] < 0 && can(o)) { L.part[o] = id; q.push(o); } } L.size.push(q.length); }
  return L;
}
const around = (map, x, z, r) => { let lo = Infinity, hi = -Infinity, wet = false; for (const [q, m] of [[0, 1], [r * 0.5, 8], [r, 12]]) for (let i = 0; i < m; i++) { const a = i / m * Math.PI * 2, X = x + Math.sin(a) * q, Z = z + Math.cos(a) * q, h = heightAt(map, X, Z); lo = Math.min(lo, h); hi = Math.max(hi, h); if (depth(map, X, Z) > 0) wet = true; } return { rough: hi - lo, wet }; };
// how much earth a base there would move (m up or down), Infinity where it can't stand
export function earth(map, f) {   // (a little shallow water is filled up)
  let wet = 0, all = 0;
  if (Math.max(Math.abs(f.x), Math.abs(f.z)) > map.half - 90) return Infinity; let lo = Infinity, hi = -Infinity;
  for (let b = -66; b <= 66; b += 6) for (let a = -72; a <= 72; a += 6) { const [x, z] = fromFort(f, a, b); if (beyond(f, x, z) > FORT.flat) continue; const h = heightAt(map, x, z); const d = depth(map, x, z); all++; if (d > 2.5) return Infinity; if (d > 0) wet++; lo = Math.min(lo, h); hi = Math.max(hi, h); } return wet > all * 0.14 ? Infinity : (hi - lo) / 2 + wet / all * 30;
}
const DIG = 11;   // m of earth at most
// every place where a base with walls could stand, with the turn that needs the least digging; clear of the flags that stay
function sites(map, rnd, flags) {
  const H = map.half - 90, all = []; for (let z = -H; z <= H; z += 16) for (let x = -H; x <= H; x += 16) { if (flags.some((f) => far(f, { x, z }) < 100)) continue; const { rough, wet } = around(map, x, z, 40); if (!wet && rough < DIG * 2.2) all.push({ x: Math.round(x), z: Math.round(z), rough: rough + rnd() * 3 }); }
  // the best few of every part of the map
  const cells = new Map(); for (const p of all) { const k = `${Math.floor(p.x / 110)},${Math.floor(p.z / 110)}`; cells.set(k, [...(cells.get(k) || []), p].sort((a, b) => a.rough - b.rough).slice(0, 3)); }
  return [...cells.values()].flat().flatMap((p) => { let best = null; for (let t = 0; t < 16; t += 2) { const dig = earth(map, { ...p, t }); if (dig < DIG && (!best || dig < best.dig)) best = { ...p, t, dig }; } return best ? [best] : []; });
}
// its gates towards o, where that costs little earth
function facing(map, p, o) { const d = far(p, o) || 1; let best = p, low = Infinity; for (let t = 0; t < 16; t++) { const dig = earth(map, { ...p, t }), [gx, gz] = fromFort({ x: 0, z: 0, t }, -0.35, -1), v = dig * 1.5 - (gx * (o.x - p.x) + gz * (o.z - p.z)) / d * 8; if (dig < DIG && v < low) { low = v; best = { x: p.x, z: p.z, t }; } } return { x: best.x, z: best.z, t: best.t, walls: true }; }
// how hard the ground is to cross from one to the other (0: open and level all the way)
const between = (L, a, b) => { let v = 0; for (let i = 1; i < 16; i++) { const k = L.of(a.x + (b.x - a.x) * i / 16, a.z + (b.z - a.z) * i / 16); v += Math.min(1, L.steep[k]) + (L.deep[k] > 1.2 ? 1 : L.deep[k] > 0 ? 0.3 : 0) + Math.max(0, L.y[k] - Math.max(L.y[L.of(a.x, a.z)], L.y[L.of(b.x, b.z)]) - 8) * 0.06; } return v / 15; };
function findBases(map, L, rnd, flags, close) {
  const good = sites(map, rnd, flags), want = Math.min(600, map.size * 0.6); let pair = null, low = Infinity;
  for (const a of good) for (const b of good) { if (a === b) continue; const d = far(a, b); if (d < Math.max(330, map.size * 0.4)) continue; const v = (a.dig + b.dig) * 2 + Math.abs(d - want) * 0.06 + (L.part[L.of(a.x, a.z)] === L.part[L.of(b.x, b.z)] ? 0 : close ? 60 : 26) + (close ? between(L, a, b) * 50 : 0) + rnd() * 9; if (v < low) { low = v; pair = [a, b]; } }
  return pair && pair.map((p, i) => facing(map, p, pair[1 - i]));
}
// one alone: well away from the other side's (o), or with a ship to come against it, out towards a shore
function findBase(map, L, rnd, flags, o, mid) {
  const want = Math.min(600, map.size * 0.6), part = o && L.part[L.of(o.x, o.z)]; let best = null, low = Infinity; for (const p of sites(map, rnd, flags)) { const d = o ? far(p, o) : 0; if (o && d < Math.max(330, map.size * 0.4)) continue; const v = p.dig * 2 + (o ? Math.abs(d - want) * 0.06 + (L.part[L.of(p.x, p.z)] === part ? 0 : 26) : -far(p, mid) * 0.05) + rnd() * 9; if (v < low) { low = v; best = p; } } return best && facing(map, best, o || mid);
}
// where there is no room for bases with walls: two places far apart where one can simply drop in
function findCamps(map, rnd) {
  const H = map.half - 40, all = []; for (let z = -H; z <= H; z += 16) for (let x = -H; x <= H; x += 16) { const { rough, wet } = around(map, x, z, 14); if (!wet) all.push({ x: Math.round(x), z: Math.round(z), rough }); } all.sort((a, b) => a.rough - b.rough); const some = all.slice(0, 160), want = Math.min(520, map.size * 0.6); let pair = null, low = Infinity;
  for (const a of some) for (const b of some) { const v = (a.rough + b.rough) * 2 + Math.abs(far(a, b) - want) * 0.08 + rnd() * 4; if (a !== b && far(a, b) > 90 && v < low) { low = v; pair = [a, b]; } } return pair && pair.map(({ x, z }) => ({ x, z, t: 0, walls: false }));
}
// have: flags that stay; the rest are put where the line between the bases has none yet
function findFlags(map, L, bases, count, rnd, houses, have = [], close = false) {
  const [a, b] = bases, d = far(a, b), u = [(b.x - a.x) / d, (b.z - a.z) / d], out = [...have], H = map.half - 44, home = (p) => Math.max(p.walls ? 100 : 0, Math.min(150, d * 0.27)), side = rnd() < 0.5 ? 1 : -1, spots = []; const mine = new Set(bases.map((p) => L.part[L.of(p.x, p.z)]));
  for (let z = -H; z <= H; z += 12) for (let x = -H; x <= H; x += 12) { if (bases.some((p) => far(p, { x, z }) < home(p))) continue; const k = L.of(x, z); if (L.steep[k] > 0.4 || L.deep[k] > 0 || L.part[k] < 0 || L.size[L.part[k]] < 60) continue; const { rough, wet } = around(map, x, z, 12); if (wet || rough > 8 || houses.some((h) => far(h, { x, z }) < h.r + 3)) continue; spots.push({ x: Math.round(x), z: Math.round(z), v: rough * 2.2 + (mine.has(L.part[k]) ? 0 : 16) + Math.max(0, L.y[k] - 30) * 0.4 + rnd() * 6 }); }
  if (!have.length) {
    // Place both objectives across the attack axis at roughly the same depth.
    const pairs = count > 6 ? 4 : 3;
    const depth = p => (p.x - a.x) * u[0] + (p.z - a.z) * u[1];
    const across = p => (p.z - a.z) * u[0] - (p.x - a.x) * u[1];
    const pool = spots.map(p => ({ ...p, depth: depth(p), across: across(p) }));
    const span = Math.max(100, d * (close ? 0.36 : 0.5));
    let last = -Infinity;
    for (let group = 1; group <= pairs; group++) {
      const centre = d / 2 + span * ((group - 1) / (pairs - 1) - 0.5);
      const available = pool.filter(p => p.depth >= last + 25 && out.every(q => far(p, q) >= 46));
      const score = p => p.v + Math.abs(p.depth - centre) * 0.8 + Math.abs(p.across) * 0.13;
      available.sort((p, q) => score(p) - score(q));
      let best, low = Infinity;
      for (const p of available.slice(0, 60)) for (const q of available) {
        const gap = Math.abs(p.across - q.across), offset = Math.abs(p.depth - q.depth);
        if (gap < 55 || offset > Math.min(28, gap / 4)) continue;
        const value = score(p) + score(q) + offset + Math.abs(gap - (close ? 80 : 130)) * 0.25;
        if (value < low) { low = value; best = [p, q]; }
      }
      if (!best) break;
      last = (best[0].depth + best[1].depth) / 2;
      for (const { x, z } of best) out.push({ x, z, group });
    }
    return out;
  }
  const taken = new Set(), slot = (i) => (count === 1 ? 0.5 : close ? 0.32 + 0.36 * i / (count - 1) : 0.25 + 0.5 * i / (count - 1)); for (const f of have) { const v = ((f.x - a.x) * u[0] + (f.z - a.z) * u[1]) / d; let at = -1; for (let i = 0; i < count; i++) if (!taken.has(i) && (at < 0 || Math.abs(slot(i) - v) < Math.abs(slot(at) - v))) at = i; taken.add(at); }
  for (let i = 0; i < count; i++) {
    if (taken.has(i)) continue; const t = slot(i), off = (i === (count - 1) / 2 && !close ? 0 : i % 2 ? 1 : -1) * side * (close ? 0.07 + rnd() * 0.06 : 0.2 + rnd() * 0.12) * d, X = a.x + u[0] * t * d - u[1] * off, Z = a.z + u[1] * t * d + u[0] * off; let best = null, low = Infinity;
    for (const apart of close ? [74, 56] : [Math.max(66, d * 0.17), 50]) { for (const p of spots) { if (out.some((q) => far(p, q) < apart)) continue; const v = p.v + Math.hypot(p.x - X, p.z - Z) * 0.16 + Math.abs(far(p, a) / d - t) * 12; if (v < low) { low = v; best = p; } } if (best) break; } if (best) out.push({ x: best.x, z: best.z });
  }
  return out.sort((p, q) => far(p, a) - far(p, b) - far(q, a) + far(q, b));
}
// The shore: level places by the sea where people can come ashore, on land large enough to fight on
function shores(map, L) {
  const out = [], H = map.half - 40; if (!map.meta.sea) return out; for (let z = -H; z <= H; z += 12) for (let x = -H; x <= H; x += 12) { const k = L.of(x, z); if (L.deep[k] > 0 || L.steep[k] > 0.35 || L.part[k] < 0 || L.size[L.part[k]] < 100) continue; const { rough, wet } = around(map, x, z, 11); if (wet || rough > 7) continue; let sea = false; for (let a = 0; a < 12 && !sea; a++) { const X = x + Math.sin(a * 0.5236) * 44, Z = z + Math.cos(a * 0.5236) * 44; sea = isSea(map, X, Z) && depth(map, X, Z) > 0; } if (sea) out.push({ x: Math.round(x), z: Math.round(z), part: L.part[k], size: L.size[L.part[k]] }); }
  return out;
}
const landing = (list, s, away) => { let best = null, low = Infinity; for (const p of list) { if (away.some((o) => far(o, p) < 170)) continue; const v = far(p, s) - Math.min(60, p.size * 0.03); if (v < low) { low = v; best = p; } } return best; };
// the landing place of a ship: the nearest good shore, clear of the other base and the flags
export function landAt(map, [x, z], other, flags = []) { const land = map, l = shores(land, look(land)).filter((p) => !flags.some((f) => far(f, p) < 40)), p = landing(l, { x, z }, other ? [other] : []) || landing(l, { x, z }, []); return p && { x: p.x, z: p.z }; }
// Ships for `count` sides, broadside to the land: two on either side of it, one across from the base (o) there is
function findShips(map, L, mid, count, o, flags, rnd) {
  if (!map.meta.sea) return null; const all = [], H = map.half - 26, coast = shores(map, L).filter((p) => !flags.some((f) => far(f, p) < 40)), away = o ? [o] : [];
  for (let z = -H; z <= H; z += 18) for (let x = -H; x <= H; x += 18) for (let t = 0; t < 8; t++) { const d = Math.hypot(x - mid.x, z - mid.z) || 1, along = Math.abs(TURNS[t][1] * (x - mid.x) + TURNS[t][0] * (z - mid.z)) / d; if (along < 0.45 && d > 150 && (!o || far(o, { x, z }) > 260) && shipFits(map, [x, z, t])) all.push({ x: Math.round(x), z: Math.round(z), t, d, v: along * 40 + rnd() * 30 - (o ? Math.min(600, far(o, { x, z })) * 0.2 : 0) }); }
  const some = all.sort((a, b) => a.v - b.v).slice(0, 260).flatMap((s) => { const at = landing(coast, s, away); return at ? [{ ...s, at, v: s.v + far(s, at) * 0.25 }] : []; }), whole = ({ x, z, t, at }) => ({ x: at.x, z: at.z, t: 0, walls: false, ship: [x, z, t] });
  if (count === 1) { const s = some.sort((a, b) => a.v - b.v)[0]; return s ? [whole(s)] : null; } let pair = null, low = Infinity;
  for (const a of some) for (const b of some) { const v = a.v + b.v + Math.abs(a.d - b.d) * 0.5 - far(a, b) * 0.35 - far(a.at, b.at) * 0.1 + (a.at.part === b.at.part ? 0 : 20); if (far(a, b) > 300 && far(a.at, b.at) > 200 && v < low) { low = v; pair = [a, b]; } } return pair && pair.map(whole);
}

// ---- roads ----
// from place to place along the gentlest ground; a road that is there already is dear to nobody
// spans: the bridges. A road goes on one at its one end and off at the other, never in under it while there is another way; with a bridge about, rivers
// are waded through only where it would be a very long way round
const LEAD = 7;   // m straight on beyond its ends
function spansOf(L, map, houses) {
  const done = new Set(), out = []; houses.forEach((h, i) => { if (done.has(i) || workOf(h) !== 'bridge') return; const all = partsOfBridge(houses, i); all.forEach((k) => done.add(k)); const [a, b] = endsOf(all.map((k) => houses[k])), l = Math.hypot(b.x - a.x, b.z - a.z), u = (b.x - a.x) / l, v = (b.z - a.z) / l, by = (p, e) => { const q = { x: p.x + u * e * LEAD, z: p.z + v * e * LEAD }; let best = -1, low = Infinity; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const k = L.of(q.x + i * G, q.z + j * G), x = (k % L.n) * G - map.half, z = Math.floor(k / L.n) * G - map.half, out = ((x - p.x) * u + (z - p.z) * v) * e, d = Math.hypot(x - q.x, z - q.z) + (out < 2 ? 40 : 0) + L.steep[k] * 6 + (L.deep[k] > 0 ? 60 : 0); if (d < low) { low = d; best = k; } } return { k: best, q: [q.x, q.z] }; };
    out.push({ a, b, l, u, v, from: by(a, -1), to: by(b, 1) }); }); return out;
}
const beneath = (spans, x, z) => spans.some(({ a, l, u, v }) => { const s = (x - a.x) * u + (z - a.z) * v; return s > 1 && s < l - 1 && Math.abs((z - a.z) * u - (x - a.x) * v) < 6; });
function route(map, L, a, b, forts, used, spans = []) {
  const links = new Map(); for (const s of spans) for (const [p, q] of [[s.from, s.to], [s.to, s.from]]) { if (!links.has(p.k)) links.set(p.k, []); links.get(p.k).push([q.k, (s.l + 2 * LEAD) / G * 0.6 * (used.has(s) ? 0.35 : 1)]); }
  const { n } = L, at = (k) => [(k % n) * G - map.half, Math.floor(k / n) * G - map.half], goal = L.of(b.x, b.z), start = L.of(a.x, a.z), shut = (k) => { const [x, z] = at(k); return k !== goal && (L.deep[k] > WADE || (L.deep[k] > 0.4 && isSea(map, x, z)) || L.steep[k] > 1.1 || forts.some((f) => beyond(f, x, z) < 10) || Math.max(Math.abs(x), Math.abs(z)) > map.half - 24); };
  const path = cheapest(n, start, (k) => k === goal, shut, (p, q) => { const [x, z] = at(p), [u, v] = at(q), X = (x + u) / 2, Z = (z + v) / 2, w = Math.max(depth(map, X, Z), L.deep[q]), up = Math.abs(L.y[q] - L.y[p]) / G; if (w > WADE || (w > 0.6 && isSea(map, X, Z))) return 1e6; return (1 + up * 7 + L.steep[q] * 3 + (w > 0 ? (9 + w * 6) * (spans.length ? 3 : 1) : 0) + (beneath(spans, u, v) || beneath(spans, X, Z) ? 25 : 0)) * (used.has(q) ? 0.35 : 1); }, links);
  if (!path) return null; const crossed = (i) => { const p = path[i - 1], q = path[i]; return Math.abs(p % n - q % n) > 1 || Math.abs(Math.floor(p / n) - Math.floor(q / n)) > 1 ? spans.find((s) => (s.from.k === p && s.to.k === q) || (s.to.k === p && s.from.k === q)) : null; }; for (let i = 1; i < path.length; i++) { const [x, z] = at(path[i - 1]), [u, v] = at(path[i]); if (!crossed(i) && isSea(map, (x + u) / 2, (z + v) / 2) && depth(map, (x + u) / 2, (z + v) / 2) > 0.6) return null; }
  for (const k of path) used.add(k); const out = [[a.x, a.z]]; let skip = false;   // (the third number: it stays exactly there)
  for (let i = 1; i < path.length; i++) { const s = crossed(i); if (s) { used.add(s); if (out.length > 1) out.pop(); const ends = [s.from.q, [s.a.x, s.a.z], [s.b.x, s.b.z], s.to.q].map((o) => [...o, 1]); out.push(...(s.from.k === path[i - 1] ? ends : ends.reverse())); skip = true; continue; } if (i === path.length - 1) out.push([b.x, b.z]); else if (!skip || !crossed(i + 1)) out.push(at(path[i])); skip = false; } return out;
}
function rounded(map, p, pins) {   // long even bends in place of the squares it was looked for in, and no more points than they need. pins: so many at the end stay where they are
  const even = [p[0].slice(0, 2)], firm = [!!p[0][2]]; let fixed = 0; p.forEach((b, i) => { if (!i) return; const a = p[i - 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.max(1, Math.round(l / 4)); for (let k = 1; k <= m; k++) { even.push([a[0] + (b[0] - a[0]) * k / m, a[1] + (b[1] - a[1]) * k / m]); firm.push(!!b[2] && (!!a[2] || k === m)); } if (i >= p.length - pins) fixed += m; });
  let q = even; const last = even.length - 1 - fixed, wet = even.map(([x, z]) => depth(map, x, z)); for (let round = 0; round < 3; round++) q = q.map((o, i) => { let r = Math.min(4, i, last - i); for (let k = 0; k < r; k++) if (firm[i - k] || firm[i + k]) r = k; if (r < 1) return o; let x = 0, z = 0; for (let k = -r; k <= r; k++) { x += q[i + k][0]; z += q[i + k][1]; } x /= 2 * r + 1; z /= 2 * r + 1; return depth(map, x, z) > Math.max(0.3, wet[i]) ? o : [x, z]; }); p = q;
  const thin = (l) => { if (l.length < 3) return l; const [a, b] = [l[0], l[l.length - 1]], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; let at = 0, most = 0.22; for (let i = 1; i < l.length - 1; i++) { const e = d < 1.5 ? Math.hypot(l[i][0] - a[0], l[i][1] - a[1]) : Math.abs((l[i][0] - a[0]) * (b[1] - a[1]) - (l[i][1] - a[1]) * (b[0] - a[0])) / d; if (e > most) { most = e; at = i; } } return at ? [...thin(l.slice(0, at + 1)).slice(0, -1), ...thin(l.slice(at))] : [a, b]; }; return thin(p);
}
export function findRoads(map, bases, flags, forts, houses = []) {
  const L = look(map), spans = spansOf(L, map, houses);
  for (const h of houses) if (!h.works) for (let b = -8; b <= 8; b += 4) for (let a = -8; a <= 8; a += 4) L.steep[L.of(h.x + a, h.z + b)] = Math.max(1, L.steep[L.of(h.x + a, h.z + b)]);   // (round the houses that stand there already)
  const standing = forts.filter(Boolean), used = new Set(), ends = [], out = [], add = (p, more = []) => { const l = rounded(map, [...p, ...more], more.length ? more.length + 1 : 0); for (let i = 0; i < l.length - 1; i += 39) out.push([WIDE, ...l.slice(i, i + 40).flat().map(r1)]); };
  // from every gate a road, those of a base that has no walls from the middle of it
  bases.forEach((b, i) => { const f = forts[i]; if (!f) return ends.push([{ x: b.x, z: b.z, tail: [] }]); ends.push(yard(f).gates.map((g) => ({ x: g.x + Math.sin(g.yaw) * 16, z: g.z + Math.cos(g.yaw) * 16, tail: [[g.x, g.z], [g.x - Math.sin(g.yaw) * 14, g.z - Math.cos(g.yaw) * 14]] }))); });
  // the flags hang together by the shortest way
  const links = [], left = flags.slice(1), tree = flags.slice(0, 1); while (left.length && tree.length) { let best = null, low = Infinity; for (const a of tree) for (const b of left) if (far(a, b) < low) { low = far(a, b); best = [a, b]; } links.push(best); tree.push(best[1]); left.splice(left.indexOf(best[1]), 1); }
  for (const [a, b] of links) { const p = route(map, L, a, b, standing, used, spans); if (p) add(p); }
  for (const gates of ends) gates.forEach((g, k) => { const near = [...flags].sort((p, q) => far(p, g) - far(q, g)), o = k && far(near[1] || near[0], g) < far(near[0], g) * 1.6 ? [near[1], near[0]] : near; for (const f of o.filter(Boolean).slice(0, 3)) { const p = route(map, L, f, g, standing, used, spans); if (p) { add(p, g.tail); break; } } });
  return out;
}

// ---- villages ----
// which way the road beside a place runs, in sixteenths of a turn
export function laneBy(roads, f) { let best = 0, low = Infinity; for (const q of roads) for (let i = 1; i + 3 < q.length; i += 2) { const d = Math.hypot((q[i] + q[i + 2]) / 2 - f.x, (q[i + 1] + q[i + 3]) / 2 - f.z); if (d < low) { low = d; best = Math.atan2(q[i + 2] - q[i], q[i + 3] - q[i + 1]); } } return ((Math.round(best * 8 / Math.PI) % 16) + 16) % 16; }
const SOME = ['house', 'cottage', 'barn', 'cottage', 'house'];
function findHouses(map, flags, roads, forts, count, rnd) {
  if (!count) return []; const bare = { ...map, trees: null, houses: null }, put = [], mid = { x: flags.reduce((n, f) => n + f.x, 0) / flags.length, z: flags.reduce((n, f) => n + f.z, 0) / flags.length };
  const ok = (h) => offRoad(roads, h.x, h.z) > Math.min(h.w, h.d) * 2 + 1 && !flags.some((f) => covers(h, f, 3.5)) && !forts.some((f) => beyond(f, h.x, h.z) < FORT.flat + h.r) && [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [1, 0], [-1, 0], [0, 0]].every(([a, b]) => offRoad(roads, h.x + a * h.w * 2 * h.c + b * h.d * 2 * h.s, h.z - a * h.w * 2 * h.s + b * h.d * 2 * h.c) > 1.1);
  const lane = (f) => laneBy(roads, f);
  const by = flags.map((f) => ({ f, v: far(f, mid) * 0.05 + around(map, f.x, f.z, 34).rough + rnd() * 5 })).sort((a, b) => a.v - b.v);
  by.forEach(({ f }, i) => { const want = i < count ? [12, 8, 7, 6][i] ?? 5 : 0; setHouses(bare, put); if (want) { put.push(...village(bare, f.x, f.z, lane(f), Math.floor(rnd() * 4294967296), want, ok)); return; }
    let left = 1 + Math.round(rnd()); for (let t = 0; t < 40 && left; t++) { const a = rnd() * Math.PI * 2, d = 13 + rnd() * 16, o = { type: SOME[Math.floor(rnd() * 5)], seed: Math.floor(rnd() * 4294967296), x: f.x + Math.sin(a) * d, z: f.z + Math.cos(a) * d, t: Math.floor(rnd() * 16) }, h = place(bare, o, 3); if (h && ok(h)) { put.push(h); setHouses(bare, put); left--; } } });
  return put;
}

// ---- all of it ----
// is it one of the buildings of a base? Concrete that stands anywhere else (the outposts of tools/make-ocean.js) is a house like any other
const ofFort = (map, h) => army(h.m) && fortsOf(map).some((f) => beyond(f, h.x, h.z) < 4);
// What stands on a map now: { bases, flags, houses (without the bases' own), roads (null: found by themselves) }. A base is
// { x, z, t, walls } and with a hangar ship also ship: [x, z, t], and then x, z is its landing place
export function thingsOf(map) {
  const { battle, ships } = map.meta, forts = fortsOf(map); return { bases: battle ? battle.bases.map((b, i) => { const f = forts.find((f) => far(f, b) < 6), s = ships?.find((s) => s[3] === i + 1); return { ...b, t: f?.t ?? 0, walls: !!f, ...(s ? { ship: s.slice(0, 3) } : {}) }; }) : null, flags: battle ? battle.flags.map((f) => ({ ...f })) : null, houses: (map.houses?.list || []).filter((h) => !ofFort(map, h)), lamps: (map.meta.lamps || []).map(([x, z, t]) => ({ x, z, t })), roads: map.meta.laid ? null : map.meta.roads?.slice(0, map.meta.roads.length - (map.meta.paths?.length || 0)) || null, paths: (map.meta.paths || []).map((p) => p.slice()) };
}
// Puts them on the land `bare` (heights): the ground is made ready, roads are found (roads null) or left as they are, houses set
// down on the ground as it is now. What has no room any more is left out: gives how many houses were.
// T.paths: roads drawn by hand, kept as they are; T.found: what is left of the found ones, if some were taken away.
// T.stay: the roads stay where they are, found or not (the editor finds them anew when asked, `Remap roads`). T.was: the heights the
// houses stand on now, if the land was changed since
export function setDown(map, bare, T) {
  const was = T.was || map.h.slice();
  map.h.set(bare);
  const { meta } = map, own = T.bases.map(({ x, z, t, walls }) => (walls ? { x, z, t } : null));
  const forts = own.filter(Boolean), ships = T.bases.flatMap((b, i) => (b.ship ? [[...b.ship, i + 1]] : []));
  const base = forts.map((f) => level(map, f));
  meta.battle = { bases: T.bases.map(({ x, z }) => ({ x, z })), flags: T.flags.map(({ x, z, group }) => group ? { x, z, group } : { x, z }) };
  if (forts.length) meta.forts = forts.map((f) => [f.x, f.z, f.t]); else delete meta.forts; if (T.lamps?.length) meta.lamps = T.lamps.map(({ x, z, t }) => [x, z, t]); else delete meta.lamps; if (ships.length) meta.ships = ships; else delete meta.ships;
  const over = Array.isArray(T.houses) ? T.houses.filter((h) => h.works && h.w === 2) : [], paths = T.paths || [], found = meta.roads?.slice(0, meta.roads.length - (meta.paths?.length || 0)); if (paths.length) meta.paths = paths; else delete meta.paths;
  if (T.roads) {
    meta.roads = T.roads;
    delete meta.laid;
  } else if (T.stay && meta.laid && found) meta.roads = T.found || found;
  else {
    meta.laid = true;
    meta.roads = findRoads(map, T.bases, T.flags, own, Array.isArray(T.houses) ? T.houses : []);
  }
  if (paths.length) meta.roads = [...meta.roads, ...paths];
  const low = aground(T.roads ? paths : meta.roads, over);
  for (const r of low) ford(map, r.slice(1), { wide: 5, soft: 8, deep: 0.35, bank: 8 }, over);
  // Buildings are seated after grading here, just as on first generation. Only bridges are fixed.
  gradeRoads(map, over, forts);
  quantize(map); map.trees = null; map.houses = null; const middle = T.flags.reduce((a, f) => (!a || far(f, { x: 0, z: 0 }) < far(a, { x: 0, z: 0 }) ? f : a), null) || T.bases[0]; meta.spawn = { x: middle.x, z: middle.z };
  const make = typeof T.houses === 'function' ? T.houses(map, meta.roads, forts) : T.houses.map((h) => (h.solids && !h.works && same(map, was, h) ? h : reseat(map, h))), yards = forts.flatMap((f, i) => build(f, base[i].y).map((h) => raise(snap(h)))), houses = make.filter((h) => h && !forts.some((f) => beyond(f, h.x, h.z) < (h.works ? 1 : 6 + h.r))).slice(0, MOST_HOUSES - yards.length);
  clearings(map, T, houses); map.trees = plant(map); setHouses(map, [...houses, ...yards]); return make.length - houses.length;
}
// is the ground round a house as it was? Then it stays as it stands
function same(map, was, h) { const r = h.r + 3, c = (v) => Math.min(map.n - 1, Math.max(0, v)), i0 = c(Math.floor((h.x - r + map.half) / CELL)), i1 = c(Math.ceil((h.x + r + map.half) / CELL)), j1 = c(Math.ceil((h.z + r + map.half) / CELL)); for (let j = c(Math.floor((h.z - r + map.half) / CELL)); j <= j1; j++) for (let i = i0; i <= i1; i++) if (Math.abs(map.h[j * map.n + i] - was[j * map.n + i]) > 0.001) return false; return true; }
function clearings({ meta }, T, houses) {
  meta.clear = [...T.flags.map((f) => [f.x, f.z, 20]), ...T.bases.map((b) => [b.x, b.z, b.walls ? FORT.clear : 26]), ...houses.flatMap((h) => (h.works ? aisle(h) : [[h.x, h.z, Math.hypot(h.w, h.d) * 1.5 + 2.6].map((v) => Math.round(v * 100) / 100)]))];
}
// Only houses, streetlights or flags are others: the land, the roads and everything else stay as they are
export function furnish(map, T) {
  const { meta } = map;
  if (T.lamps?.length) meta.lamps = T.lamps.map(({ x, z, t }) => [x, z, t]); else delete meta.lamps;
  if (T.flags) meta.battle = { ...meta.battle, flags: T.flags.map(({ x, z, group }) => group ? { x, z, group } : { x, z }) };
  if (T.houses === undefined) return 0;
  const yards = map.houses?.list.filter((h) => ofFort(map, h)) || [], houses = T.houses.slice(0, MOST_HOUSES - yards.length); clearings(map, T, houses); map.trees = plant(map); setHouses(map, [...houses, ...yards]); return T.houses.length - houses.length;
}
// Finds places for everything on a map without any, or for what `keep` doesn't hold: { bases (null for one that is to be found),
// flags, houses }; more: flags are added to those that stay until there are so many. P: seedPlace, base1 and base2 (0 whatever has room, a base on land first, 1 on land, 2 a hangar ship), layout (1: the flags close together in the middle), flags (how many), villages (how
// many; 0: no houses at all), seedWoods, woods. One kind of base is as good as the other: where the wanted one has no room, it is
// the other. Gives what is missing, as words.
export function arrange(map, P, keep = {}, bare = map.h.slice()) {
  map.h.set(bare); map.houses = null; const rnd = mulberry32(P.seedPlace ^ 0x5bd1e995), L = look(map), dry = (p, r) => Math.max(Math.abs(p.x), Math.abs(p.z)) < map.half - 24 && !around(map, p.x, p.z, r).wet, held = (keep.houses || []), missing = [], stays = (b) => !!b && (b.walls ? earth(map, b) < DIG * 1.6 : dry(b, 8)) && (!b.ship || shipFits(map, b.ship));
  const old = (keep.flags || []).filter((f) => dry(f, 5)), bases = findSides(map, L, rnd, [P.base1, P.base2, !!P.layout], [0, 1].map((i) => (stays(keep.bases?.[i]) ? keep.bases[i] : null)), old, missing); if (!bases) return ['land to stand on'];
  let flags = old; if (!flags.length || flags.length < (keep.flags?.length || 0)) flags = findFlags(map, L, bases, P.flags, rnd, held, [], !!P.layout); else if (keep.more > flags.length) { flags = findFlags(map, L, bases, keep.more, rnd, held, flags, !!P.layout); if (flags.length < keep.more) missing.push(`room for ${keep.more} flags`); } if (!flags.length) return ['places for flags']; if (flags.length < P.flags && !keep.flags) missing.push(`room for ${P.flags} flags`); const first = Math.floor(rnd() * 4294967296);
  if (!('woods' in keep)) { map.meta.woods = [P.seedWoods % 100000, P.woods]; delete map.meta.grown; } else if (keep.woods) map.meta.woods = keep.woods; else delete map.meta.woods;
  if (keep.grown) map.meta.grown = keep.grown;
  setDown(map, bare, { bases, flags, lamps: keep.lamps, paths: keep.paths, roads: keep.roads || null, houses: keep.houses || ((m, roads, forts) => findHouses(m, flags, roads, forts, P.villages, mulberry32(first))) }); return missing;
}
function findSides(map, L, rnd, [one, two, near], have, flags, missing) {
  const wish = [one, two];
  const main = L.size.indexOf(Math.max(...L.size)), mid = { x: 0, z: 0 }; let n = 0; for (let k = 0; k < L.part.length; k++) if (L.part[k] === main) { mid.x += (k % L.n) * G - map.half; mid.z += Math.floor(k / L.n) * G - map.half; n++; } if (n) { mid.x /= n; mid.z /= n; }
  rnd(); rnd(); const ship = wish.map((w) => w === 2), put = [...have], find = (i, sea) => { const o = put[1 - i], b = sea ? findShips(map, L, mid, 1, o, flags, rnd)?.[0] : findBase(map, L, rnd, flags, o, mid); if (b) put[i] = b; return !!b; };
  if (!put[0] && !put[1] && ship[0] === ship[1]) { const pair = ship[0] ? findShips(map, L, mid, 2, null, flags, rnd) : findBases(map, L, rnd, flags, near); if (pair) { put[0] = pair[0]; put[1] = pair[1]; } }
  // first those on land, since the sea leaves more to choose from; and where there is no room, the other kind
  for (const sea of [false, true]) for (const i of [0, 1]) if (!put[i] && ship[i] === sea) find(i, sea); for (const i of [0, 1]) if (!put[i] && (wish[i] || !map.meta.sea) && find(i, !ship[i]) && wish[i]) missing.push(ship[i] ? `water deep enough for a hangar ship on side ${i + 1}: it has a base on land` : `room for a base on land on side ${i + 1}: it has a hangar ship`);
  if (put[0] && put[1]) return put; const camps = findCamps(map, rnd); if (!camps) return null; missing.push(map.meta.sea ? 'room for a base on land or a hangar ship for both sides' : 'room for bases with walls');
  if ((!put[0] && !put[1]) || (!have[0] && !have[1])) return camps; const i = put[0] ? 1 : 0, o = put[1 - i]; put[i] = camps.sort((a, b) => far(b, o) - far(a, o))[0]; return put;
}
