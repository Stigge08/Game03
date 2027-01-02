// The land: a square grid of heights, a second grid of water levels (each lake and river has its own), and a spawn
// point. Maps are finished data: the generator runs once, in the editor or a script, and
// everyone then loads the same numbers. (JavaScript engines round Math.sin and friends differently, so the same seed
// can give different land in two browsers: never regenerate a map to share it.)
import { LOOKS } from './weather.js';
import { clamp, mulberry32 } from '../fieldkit/core/math.js';
import { packHouses, setHouses, unpackHouses } from './houses.js';
import { plant } from './trees.js';
import { KINDS, flood, raiseSea, shores } from './sea.js';

export const CELL = 2, Q = 50, DRY = -32768;   // metres between points; heights are stored in 1/50 m; no water here
export const SIZES = [512, 1024];              // the wire's positions reach 512 m from the middle
export const DEFAULTS = { size: 1024, seedLand: 1, seedMountains: 1, seedWater: 1, hills: 0.45, mountains: 0.6, peak: 170,
  lakes: 3, rivers: 2, kind: 'inland', seedSea: 1, sea: 0.6, islands: 5, long: 0, beach: 0.5,
  seedPlace: 1, base1: 0, base2: 0, flags: 6, villages: 2, seedWoods: 1, woods: 0.5, layout: 0 };   // (kind: sea.js; what follows it, to beach, counts only with a sea; from seedPlace on: lay.js)
const RANGE = { hills: [0, 1], mountains: [0, 1], peak: [40, 300], lakes: [0, 6], rivers: [0, 3],
  sea: [0.2, 0.9], islands: [2, 9], long: [0, 1], beach: [0, 1], base1: [0, 2],
  base2: [0, 2], flags: [3, 8], villages: [0, 4], woods: [0, 1], layout: [0, 1] };   // (layout 1: the flags lie close together in the middle, as on valley)

export function cleanParams(p = {}) {
  const o = { ...DEFAULTS };
  if (SIZES.includes(p.size)) o.size = p.size;
  for (const k of ['seedLand', 'seedMountains', 'seedWater', 'seedSea', 'seedPlace', 'seedWoods']) if (Number.isInteger(p[k])) o[k] = p[k] >>> 0;
  for (const [k, [lo, hi]] of Object.entries(RANGE)) if (Number.isFinite(p[k])) o[k] = clamp(p[k], lo, hi);
  if (KINDS.includes(p.kind)) o.kind = p.kind; o.islands = Math.round(o.islands); o.lakes = Math.round(o.lakes); o.rivers = Math.round(o.rivers); o.flags = Math.round(o.flags); o.base1 = Math.round(o.base1); o.base2 = Math.round(o.base2); o.villages = Math.round(o.villages); o.layout = Math.round(o.layout);
  return o;
}

// ---- noise ----
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
function noise2(seed) {   // gradient noise, about -1..1
  const rnd = mulberry32(seed), P = new Uint8Array(512), G = new Float32Array(512);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) P[i] = p[i & 255];
  for (let i = 0; i < 256; i++) { const a = i / 256 * Math.PI * 2; G[i * 2] = Math.cos(a); G[i * 2 + 1] = Math.sin(a); }
  return (x, y) => {
    const X = Math.floor(x), Y = Math.floor(y), fx = x - X, fy = y - Y, xi = X & 255, yi = Y & 255;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const g = (h, dx, dy) => G[h * 2] * dx + G[h * 2 + 1] * dy;
    const a = P[xi] + yi, b = P[xi + 1] + yi;
    return 1.5 * mix(mix(g(P[a], fx, fy), g(P[b], fx - 1, fy), u), mix(g(P[a + 1], fx, fy - 1), g(P[b + 1], fx - 1, fy - 1), u), v);
  };
}
function fbm(n, x, y, oct, gain = 0.5) { let s = 0, a = 1, t = 0; for (let i = 0; i < oct; i++) { s += a * n(x, y); t += a; a *= gain; x = x * 2.03 + 17.1; y = y * 2.03 - 9.7; } return s / t; }
function ridged(n, x, y, oct) { let s = 0, a = 1, t = 0, w = 1; for (let i = 0; i < oct; i++) { let v = 1 - Math.abs(n(x, y)); v *= v * w; s += a * v; t += a; w = clamp(v * 1.7, 0, 1); a *= 0.5; x = x * 2.07 + 5.3; y = y * 2.07 + 11.9; } return s / t; }

// ---- a map in memory ----
export function blankMap(size = 1024) {
  const n = size / CELL + 1;
  return { size, n, half: size / 2, h: new Float32Array(n * n), w: new Float32Array(n * n).fill(DRY), meta: { name: 'untitled', params: null, spawn: { x: 0, z: 0 }, course: null } };
}
export function heightAt(m, x, z) {   // on the drawn triangles exactly (render/terrain.js splits its cells the same way)
  const n = m.n, gx = clamp((x + m.half) / CELL, 0, n - 1.001), gz = clamp((z + m.half) / CELL, 0, n - 1.001);
  const i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j, k = j * n + i, h = m.h;
  const b = h[k + 1], c = h[k + n];
  if (fx + fz <= 1) { const a = h[k]; return a + (b - a) * fx + (c - a) * fz; }
  const d = h[k + n + 1]; return d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
}
// the water's surface over (x, z), or null: the mean of the levels known round it
export function waterAt(m, x, z) {
  const n = m.n, gx = clamp((x + m.half) / CELL, 0, n - 1.001), gz = clamp((z + m.half) / CELL, 0, n - 1.001);
  const i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j, k = j * n + i, w = m.w;
  let s = 0, t = 0;
  for (const [q, f] of [[k, (1 - fx) * (1 - fz)], [k + 1, fx * (1 - fz)], [k + n, (1 - fx) * fz], [k + n + 1, fx * fz]]) if (w[q] > DRY) { s += w[q] * f; t += f; }
  return t > 0.01 ? s / t : null;
}

// ---- the generator ----
export function generate(params, progress = () => {}) {
  const P = cleanParams(params), m = blankMap(P.size), { n, half, h } = m, S = P.size / 1024, sea = P.kind !== 'inland', tools = { noise2, fbm, ridged };
  progress('Raising the land');
  let clear = null; if (sea) clear = raiseSea(m, P, tools); else {
  const nl = noise2(P.seedLand), nm = noise2(P.seedMountains ^ 0x5bd1e995), nr = noise2(P.seedMountains ^ 0x1b873593);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = i * CELL - half, z = j * CELL - half;
    const wx = x + 40 * nl(x / 190 + 3, z / 190), wz = z + 40 * nl(x / 190, z / 190 + 7);
    const land = fbm(nl, wx / 260, wz / 260, 6, 0.45) * 46 * P.hills;
    // the mountains stand round the rim, reaching into the middle where the noise lets them
    const r = Math.max(Math.abs(x), Math.abs(z)) / half * 0.5 + Math.hypot(x, z) / half * 0.45;
    const mask = smooth(1.05 - 0.6 * P.mountains, 1.5 - 0.6 * P.mountains, r + 0.42 * fbm(nm, x / (330 * S), z / (330 * S), 3)) * smooth(0, 0.15, P.mountains);
    const peaks = mask > 0 ? ridged(nr, wx / (300 * S), wz / (300 * S), 7) : 0;
    h[j * n + i] = land * (1 - 0.5 * mask) + mask * P.peak * (0.18 + 0.95 * peaks);
  }
  }
  progress('Weathering the mountains');
  erode(m, P.seedMountains, Math.round(90000 * S * S));
  if (sea) { progress('Laying out the shores'); clear(); shores(m, P, tools); }
  progress('Filling lakes and rivers');
  const lakes = makeLakes(m, P), rivers = makeRivers(m, P, lakes);
  if (sea) { quantize(m); flood(m); }
  placeSpawn(m);
  m.meta.params = P; m.meta.made = { lakes: lakes.length, rivers };
  return quantize(m);
}

// Rain: each drop runs downhill, cuts where it's fast and leaves what it carries where it slows.
function erode(m, seed, drops) {
  const { n, h } = m, rnd = mulberry32(seed ^ 0x2545f491);
  const brush = []; let sum = 0;
  for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const w = Math.max(0, 2.5 - Math.hypot(a, b)); if (w) { brush.push([b * n + a, w]); sum += w; } }
  for (const b of brush) b[1] /= sum;
  for (let d = 0; d < drops; d++) {
    let x = 3 + rnd() * (n - 7), y = 3 + rnd() * (n - 7), dx = 0, dy = 0, v = 1, water = 1, load = 0;
    for (let s = 0; s < 44; s++) {
      const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, k = j * n + i;
      const a = h[k], b = h[k + 1], c = h[k + n], e = h[k + n + 1];
      const gx = (b - a) * (1 - fy) + (e - c) * fy, gy = (c - a) * (1 - fx) + (e - b) * fx, h0 = a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * (1 - fx) * fy + e * fx * fy;
      dx = dx * 0.08 - gx * 0.92; dy = dy * 0.08 - gy * 0.92;
      const l = Math.hypot(dx, dy); if (l < 1e-6) break; dx /= l; dy /= l;
      x += dx; y += dy;
      if (x < 3 || y < 3 || x > n - 4 || y > n - 4) break;
      const i1 = Math.floor(x), j1 = Math.floor(y), u = x - i1, w = y - j1, q = j1 * n + i1;
      const h1 = h[q] * (1 - u) * (1 - w) + h[q + 1] * u * (1 - w) + h[q + n] * (1 - u) * w + h[q + n + 1] * u * w, dh = h1 - h0;
      const cap = Math.max(-dh, 0.02) * v * water * 3;
      if (load > cap || dh > 0) {
        const drop = dh > 0 ? Math.min(dh, load) : (load - cap) * 0.3; load -= drop;
        h[k] += drop * (1 - fx) * (1 - fy); h[k + 1] += drop * fx * (1 - fy); h[k + n] += drop * (1 - fx) * fy; h[k + n + 1] += drop * fx * fy;
      } else { const cut = Math.min((cap - load) * 0.22, -dh); load += cut; for (const [o, f] of brush) h[k + o] -= cut * f; }
      v = Math.min(6, Math.sqrt(Math.max(0.01, v * v - dh * 0.5))); water *= 0.985;
    }
  }
}

// height statistics over a disc: [mean, deviation, 20th percentile]
function survey(m, x, z, r, inner = 0) {
  const v = []; const st = Math.max(CELL, r / 9);
  for (let b = -r; b <= r; b += st) for (let a = -r; a <= r; a += st) { const d = Math.hypot(a, b); if (d <= r && d >= inner) v.push(heightAt(m, x + a, z + b)); }
  v.sort((a, b) => a - b); const mean = v.reduce((a, b) => a + b, 0) / v.length;
  return [mean, Math.sqrt(v.reduce((s, q) => s + (q - mean) ** 2, 0) / v.length), v[Math.floor(v.length * 0.2)], v[0]];
}
function placeSpawn(m) {   // the flattest dry ground near the middle
  let best = { score: Infinity, x: 0, z: 0 }; const H = m.half - 40, sea = m.meta.sea;
  for (let z = -H; z <= H; z += 16) for (let x = -H; x <= H; x += 16) { const [mean, dev, , low] = survey(m, x, z, 14), score = dev * 6 + Math.hypot(x, z) * 0.02 + mean * 0.1; if ((!sea || low > 1.2) && score < best.score && waterAt(m, x, z) === null) best = { score, x: Math.round(x), z: Math.round(z) }; }
  m.meta.spawn = { x: best.x, z: best.z };
}
export function eachIn(m, x, z, r, fn) {
  const { n, half } = m, i0 = Math.max(0, Math.floor((x - r + half) / CELL)), i1 = Math.min(n - 1, Math.ceil((x + r + half) / CELL)), j0 = Math.max(0, Math.floor((z - r + half) / CELL)), j1 = Math.min(n - 1, Math.ceil((z + r + half) / CELL));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(j * n + i, i * CELL - half, j * CELL - half);
}

// Lakes go where the land is low and level. A lake's surface is flat and its shore is brought up to it all round, so
// nothing leaks, at whatever height the lake lies.
function makeLakes(m, P) {
  const rnd = mulberry32(P.seedWater), nz = noise2(P.seedWater ^ 0x7f4a7c15), out = [], S = P.size / 1024, sea = m.meta.sea;
  for (let k = 0; k < P.lakes; k++) {
    const r = (30 + rnd() * 45) * Math.sqrt(S) * (sea ? 0.6 : 1); let best = null;
    for (let t = 0; t < 90; t++) {
      const x = (rnd() * 2 - 1) * (m.half - r * 1.5 - 30), z = (rnd() * 2 - 1) * (m.half - r * 1.5 - 30);
      if (out.some((l) => Math.hypot(l.x - x, l.z - z) < (l.r + r) * 1.35 + 50)) continue;
      const [mean, dev, , low] = survey(m, x, z, r * (sea ? 1.7 : 1.2)), score = dev * 3 + mean * 0.35 + rnd() * 6;
      if (sea && low < 3.5) continue;   // (well inland)
      if (dev < 9 && (!best || score < best.score)) best = { x, z, r, score };
    }
    if (!best) continue;
    const L = { ...best, level: survey(m, best.x, best.z, r * 1.25, r * 0.85)[2], depth: 4 + r * 0.09, edge: rim(best, r, nz, k) };
    dig(m, L, 34); out.push(L);
  }
  return out;
}
const rim = (at, r, nz, k) => (x, z) => { const a = Math.atan2(z - at.z, x - at.x); return r * (1 + 0.3 * nz(Math.cos(a) * 1.3 + k * 9, Math.sin(a) * 1.3)); };
function dig(m, L, blend) {   // blend: over how many metres its shore goes over into the land
  eachIn(m, L.x, L.z, L.r * 1.5 + blend + 6, (q, x, z) => {
    const d = Math.hypot(x - L.x, z - L.z), R = L.edge(x, z);
    if (d < R) m.h[q] = L.level - 0.15 - L.depth * (1 - (d / R) ** 2) ** 1.2;
    else { const shore = L.level + 0.25 + (d - R) * 0.07; m.h[q] = mix(shore, m.h[q], smooth(4, blend, d - R)); if (m.h[q] < shore && d < R + 6) m.h[q] = shore; }
    if (d < R + CELL * 2) m.w[q] = L.level;
  });
}

// Rivers. Each begins in a small lake up on a mountain and runs downhill to a lower lake, from there to the next one, and so
// on until it gets to the sea or over the edge of the map. Nothing climbs: the way is the cheapest one over the land, where
// going up is very dear, and its surface lies below the banks on both sides. Where the land is steep it goes down in steps,
// pools with falls between them, and before it runs into other water it is as low as that.
const REACH = 34, CALM = 0.13;   // m to either side that a river may change; steeper than this it falls in steps
function makeRivers(m, P, lakes) {
  const rnd = mulberry32(P.seedWater ^ 0x3c6ef372), G = 8, gn = P.size / G + 1, sea = m.meta.sea, taken = new Uint8Array(gn * gn), beds = new Uint8Array(m.n * m.n), S = Math.sqrt(P.size / 1024);
  const at = (i, j) => [i * G - m.half, j * G - m.half], place = (q) => at(q % gn, Math.floor(q / gn)), near = (x, z) => Math.round((z + m.half) / G) * gn + Math.round((x + m.half) / G);
  const inLake = (l, x, z) => Math.hypot(x - l.x, z - l.z) < l.edge(x, z); let made = 0, top = 0; for (const h of m.h) top = Math.max(top, h);
  // the lake it comes from: as level a place as there is, well up on a mountain (or on the highest ground there is)
  const spring = (k) => {
    const nz = noise2(P.seedWater + 977 * (k + 1)), want = clamp(top * 0.42, 6, 75), r = (10 + rnd() * 6) * S; let best = null;
    for (let t = 0; t < 420; t++) {
      const lim = m.half - r - 60, x = (rnd() * 2 - 1) * lim, z = (rnd() * 2 - 1) * lim, y = heightAt(m, x, z), loose = t / 420; if (y < want * (0.55 - loose * 0.2) || y > want * (1.5 + loose * 0.4) || taken[near(x, z)]) continue;
      if (lakes.some((l) => Math.hypot(l.x - x, l.z - z) < (l.r + r) * 1.35 + (l.high ? 160 : 60) * S * S)) continue;
      const [, dev, , low] = survey(m, x, z, r * 1.5), score = dev * 1.6 + Math.abs(y - want) * 0.12 + rnd() * 3; if (low > want * (0.4 - loose * 0.2) && dev < 9 + loose * 9 && (!best || score < best.score)) best = { x, z, r, score };
    }
    if (!best) return null; const l = { ...best, high: true, level: survey(m, best.x, best.z, r * 1.2, r * 0.7)[2], depth: 2.5, edge: rim(best, r, nz, k) }; dig(m, l, 16); return l;
  };
  for (let k = 0; k < P.rivers; k++) {
    for (let t = 0; t < 5; t++) {   // (where there is no way down from it, it is filled in again and looked for elsewhere)
      const h = m.h.slice(), w = m.w.slice(); let from = spring(k * 5 + t); if (!from) continue; lakes.push(from); let legs = 0;
      for (; from && legs < 6; legs++) { const to = run(from, k * 7 + legs); if (to === null) break; from = to && !to.out ? to : null; }
      if (legs) { made += legs; break; } lakes.pop(); m.h.set(h); m.w.set(w);
    }
  }
  hem(m); return made;

  // one river, from a lake to the next water. Gives the lake it ends in, undefined for the sea or the edge, null if there is no way
  function run(from, n1) {
    const wander = noise2(P.seedWater + n1 * 101), { n } = m, start = near(from.x, from.z), lower = lakes.filter((l) => l !== from && !l.high && l.level < from.level - 1.5);
    const edge = (i, j) => (i === 0 || j === 0 || i === gn - 1 || j === gn - 1) && (!from.high || Math.hypot(at(i, j)[0] - from.x, at(i, j)[1] - from.z) > m.half * 0.8), into = (x, z) => lower.find((l) => Math.hypot(x - l.x, z - l.z) < l.r * 1.35 + 14);   // (any lower lake it comes near is where it ends: past one it would lie lower than its water)
    const isGoal = (q) => { const [x, z] = place(q); return !!into(x, z) || (sea ? heightAt(m, x, z) < sea.level - 1.1 : false) || edge(q % gn, Math.floor(q / gn)); };
    const blocked = (q) => { const [x, z] = place(q); return taken[q] || lakes.some((l) => l !== from && !lower.includes(l) && Math.hypot(x - l.x, z - l.z) < l.r * 1.35 + 30); };
    const path = cheapest(gn, start, isGoal, blocked, (a, b) => { const ha = Math.min(from.level, heightAt(m, ...place(a))), hb = heightAt(m, ...place(b)); return (1 + Math.max(0, hb - ha) * 7 + Math.max(0, hb - from.level) * 3 + Math.max(0, hb) * 0.012) * (1 + 2.2 * Math.max(0, 0.35 + wander((b % gn) / 11, Math.floor(b / gn) / 11))); });
    if (!path || path.length < 4) return null; const to = into(...place(path[path.length - 1])), low = to ? to.level : sea && heightAt(m, ...place(path[path.length - 1])) < sea.level ? sea.level : null;
    let pts = path.map(place); if (to) { const [x, z] = pts[pts.length - 1], d = Math.hypot(to.x - x, to.z - z), c = Math.ceil(d / G); for (let i = 1; i <= c; i++) pts.push([mix(x, to.x, i / c), mix(z, to.z, i / c)]); }
    for (let t = 0; t < 3; t++) { const o = [pts[0]]; for (let i = 0; i < pts.length - 1; i++) { const [a, b] = [pts[i], pts[i + 1]]; o.push([mix(a[0], b[0], 0.25), mix(a[1], b[1], 0.25)], [mix(a[0], b[0], 0.75), mix(a[1], b[1], 0.75)]); } o.push(pts[pts.length - 1]); pts = t < 2 ? o : o.filter((_, i) => i % 2 === 0 || i === o.length - 1); }
    pts = pts.map((p, i) => { const r = Math.min(9, i, pts.length - 1 - i); let x = 0, z = 0; for (let a = -r; a <= r; a++) { x += pts[i + a][0]; z += pts[i + a][1]; } return [x / (2 * r + 1), z / (2 * r + 1)]; });   // rounded bends
    const N = pts.length; let out = 0, end = N - 1; while (out < N - 1 && inLake(from, ...pts[out])) out++; if (low !== null) { end = out; while (end < N - 1 && !(to ? inLake(to, ...pts[end]) : heightAt(m, ...pts[end]) < low - 0.1)) end++; }
    if (!carve(m, pts, { out, end, low, lake: !!to, level: from.level, high: from.high, beds, rnd, most: 26, skip: (q, x, z) => lakes.some((o) => inLake(o, x, z)) || (sea && m.h[q] < sea.level - 0.6) })) return null;   // (no canyon through a mountain; out in the sea it has no banks)
    for (const [x, z] of pts) { const i = Math.round((x + m.half) / G), j = Math.round((z + m.half) / G); if (lakes.some((o) => Math.hypot(x - o.x, z - o.z) < o.r * 1.4 + 10)) continue; for (let b = -5; b <= 5; b++) for (let a = -5; a <= 5; a++) if (i + a >= 0 && j + b >= 0 && i + a < gn && j + b < gn) taken[(j + b) * gn + i + a] = 1; }
    from.out = true; return to;
  }
}
// The bed of a river along pts [[x, z], …], from index `out` to `end`, and its water. level: as high as it begins, low: the level of the water it
// ends in (null: none; lake: that is a lake). width: half of it, or it grows on its way. deep: of its middle in m, or by its width. most: m it may cut through the land; beds: the
// points that are some river's already; skip(k, x, z): what stays as it is. Gives false, with nothing changed, where the land is too high
export function carve(m, pts, { out, end, low, lake, level: top, high, width: W = 0, deep = 0, beds, rnd, most, skip }) {
  const { n } = m, N = pts.length, far = [0]; for (let i = 1; i < N; i++) far.push(far[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  // how high it can lie at most: under the lower of its banks, never rising, level where it leaves one water and gets to the next
  const cap = new Float64Array(N), wide = (i) => W || 2.6 + Math.min(3.6, far[i] / 170) + (high ? 0 : 1.2); let l = top;
  for (let i = 0; i < N; i++) {
    const [x, z] = pts[i], [ax, az] = pts[Math.max(0, i - 2)], [bx, bz] = pts[Math.min(N - 1, i + 2)], d = Math.hypot(bx - ax, bz - az) || 1, w = wide(i) + 3, u = (bz - az) / d * w, v = -(bx - ax) / d * w;
    if (i > out && far[i] - far[out] > 7) l = Math.min(l, heightAt(m, x, z) - 0.7, heightAt(m, x + u, z + v) - 0.45, heightAt(m, x - u, z - v) - 0.45); if (low !== null) l = i >= end || far[end] - far[i] < (lake ? 11 : 20) ? low : Math.max(l, low); cap[i] = l;
  }
  let cut = 0; for (let i = out; i < end; i++) cut = Math.max(cut, heightAt(m, ...pts[i]) - cap[i]); if (cut > most) return false;
  // steps: a pool as long as the land falls by one drop, lying as low as its lower end; then the fall, two metres long
  const level = cap.slice(), steep = new Float32Array(N), fall = new Uint8Array(N);
  for (let i = out; i < end;) {
    let j = i; while (j < end && far[j] - far[i] < 26) j++; if (j <= i || (cap[i] - cap[j]) / (far[j] - far[i]) < CALM) { i++; continue; }
    const drop = 2.5 + rnd() * 5.5; let e = i; while (e < end && (cap[i] - cap[e] < drop || far[e] - far[i] < 5)) e++; const y = cap[e], flat = far[e] - far[i];
    for (let q = i; q <= e; q++) { level[q] = Math.min(level[q], y + 0.02 * (far[e] - far[q])); steep[q] = 1; } if (flat > 0) fall[i] = 1; i = e + (e === i ? 1 : 0);
  }
  for (let i = 1; i < N; i++) level[i] = Math.min(level[i], level[i - 1]);
  for (let i = N - 1; i > out + 1; i--) level[i - 1] = Math.min(level[i - 1], level[i] + Math.max(0.05, (far[i] - far[i - 1]) * 2.4));   // (no fall so steep that its water would go through the rock)
  const drops = level.map((_, i) => level[Math.max(0, i - 2)] - level[Math.min(N - 1, i + 2)]), soft = steep.map((_, i) => { let a = 0, b = 0; for (let q = Math.max(0, i - 5); q <= Math.min(N - 1, i + 5); q++) { a += steep[q]; b++; } return a / b; });
  // carve: every point of the grid takes the nearest point of the river
  const D = new Map(); pts.forEach(([x, z], i) => eachIn(m, x, z, Math.max(REACH, W + 26), (q, gx, gz) => { const d = Math.hypot(gx - x, gz - z), e = D.get(q); if (!e || d < e[0]) D.set(q, [d, i]); }));
  for (const [q, [d, i]] of D) {
    const x = (q % n) * CELL - m.half, z = Math.floor(q / n) * CELL - m.half; if (skip(q, x, z)) continue;
    const mouth = low !== null ? smooth(26, 0, far[end] - far[i]) : 0, hw = wide(i) + 0.7 * soft[i] + mouth * 3, L = level[i]; let pool = 0; for (let b = 0; b < 4 && i - b >= 0; b++) if (fall[i - b]) pool = 1;   // (deep under a fall)
    if (beds[q] && d >= hw) continue;   // (two that run into the same lake: the banks of one never fill in the other)
    if (d < hw) m.h[q] = L - 0.3 - ((deep || 1 + hw * 0.16) + pool * 0.9 + Math.min(2.4, drops[i] * 0.3)) * (1 - (d / hw) ** 2);
    else { const bank = L + 0.3 + (d - hw) * mix(0.1, 0.5, soft[i]); m.h[q] = mix(bank, m.h[q], smooth(2, mix(24, 9, soft[i]), d - hw)); if (m.h[q] < bank && d < hw + 6) m.h[q] = L + 0.3 + (d - hw) * 0.05; }
    if (d < hw + CELL * 2) m.w[q] = L; else if (m.w[q] > m.h[q]) m.h[q] = m.w[q] + 0.2;
  }
  for (const [q, [d, i]] of D) if (d < wide(i) + 6) beds[q] = 1;
  return true;
}
// The water's level is known a little way in under its banks. Beside a fall it is the lower one there, or thin points of water stand up out of the edge
export function hem(m) {
  const { n, h, w } = m, level = w.slice(), known = Uint8Array.from(w, (v, k) => (v > h[k] ? 1 : 0));
  for (let ring = 1; ring < 4; ring++) for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
    const k = j * n + i; if (known[k] || w[k] <= DRY) continue; let low = Infinity; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const q = k + b * n + a; if (known[q] && known[q] <= ring) low = Math.min(low, level[q]); }
    if (low < Infinity) { level[k] = Math.min(w[k], low); known[k] = ring + 1; }
  }
  m.w.set(level);
}
export function cheapest(gn, start, isGoal, blocked, cost, links) {   // Dijkstra with a binary heap. links: Map of square => [[another one far off, cost], …] (a bridge)
  const dist = new Float64Array(gn * gn).fill(Infinity), prev = new Int32Array(gn * gn).fill(-1), done = new Uint8Array(gn * gn), heap = [[0, start]];
  const push = (e) => { let i = heap.push(e) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= e[0]) break; heap[i] = heap[p]; i = p; } heap[i] = e; };
  const pop = () => { const top = heap[0], e = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= e[0]) break; heap[i] = heap[c]; i = c; } heap[i] = e; } return top; };
  dist[start] = 0;
  while (heap.length) {
    const [, q] = pop(); if (done[q]) continue; done[q] = 1;
    if (isGoal(q)) { const o = []; for (let p = q; p >= 0; p = prev[p]) o.push(p); return o.reverse(); }
    for (const [t, c] of links?.get(q) || []) if (!done[t] && !blocked(t) && dist[q] + c < dist[t]) { dist[t] = dist[q] + c; prev[t] = q; push([dist[t], t]); }
    const i = q % gn, j = Math.floor(q / gn);
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      if ((!a && !b) || i + a < 0 || j + b < 0 || i + a >= gn || j + b >= gn) continue;
      const t = (j + b) * gn + i + a; if (done[t] || blocked(t)) continue;
      const d = dist[q] + cost(q, t) * (a && b ? 1.414 : 1); if (d < dist[t]) { dist[t] = d; prev[t] = q; push([d, t]); }
    }
  }
  return null;
}

// ---- sculpting ----
// One dab of a brush at (x, z). tool: raise | lower | smooth | flatten (to `target`).
export function dab(m, tool, x, z, r, strength, target = 0) {
  const { n } = m, src = tool === 'smooth' ? m.h.slice() : null;
  eachIn(m, x, z, r, (k, gx, gz) => {
    const f = 1 - smooth(0.15, 1, Math.hypot(gx - x, gz - z) / r); if (!f) return;
    if (tool === 'raise') m.h[k] += strength * f; else if (tool === 'lower') m.h[k] -= strength * f;
    else if (tool === 'flatten') m.h[k] = mix(m.h[k], target, Math.min(1, strength * f * 0.4));
    else { const i = k % n, j = Math.floor(k / n); if (i && j && i < n - 1 && j < n - 1) m.h[k] = mix(src[k], (src[k - 1] + src[k + 1] + src[k - n] + src[k + n]) / 4, Math.min(1, strength * f)); }
    m.h[k] = clamp(m.h[k], -600, 600);
  });
}

// ---- the file: 'G3M1', the header's length, the header (JSON), then heights and water levels as int16 ----
export function quantize(m) { for (const a of [m.h, m.w]) for (let i = 0; i < a.length; i++) if (a[i] > DRY) a[i] = Math.fround(clamp(Math.round(a[i] * Q), -32767, 32767) / Q); return m; }
export function encodeMap(m) {
  const head = new TextEncoder().encode(JSON.stringify({ size: m.size, ...m.meta, ...(m.houses ? { houses: btoa(String.fromCharCode(...packHouses(m.houses.list))) } : {}) })), N = m.n * m.n, out = new Uint8Array(8 + head.length + N * 4), dv = new DataView(out.buffer);
  out.set([71, 51, 77, 49]); dv.setUint32(4, head.length, true); out.set(head, 8);
  for (let a = 0, o = 8 + head.length; a < 2; a++) { const src = a ? m.w : m.h; for (let i = 0; i < N; i++, o += 2) dv.setInt16(o, src[i] <= DRY ? DRY : clamp(Math.round(src[i] * Q), -32767, 32767), true); }
  return out;
}
export function decodeMap(buf) {   // throws on anything that isn't a sound map (the server decodes what an editor sends)
  const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf), dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  if (u.length < 8 || u[0] !== 71 || u[1] !== 51 || u[2] !== 77 || u[3] !== 49) throw new Error('not a map file');
  const len = dv.getUint32(4, true); if (len > 65536 || 8 + len > u.length) throw new Error('bad map header');
  const head = JSON.parse(new TextDecoder().decode(u.subarray(8, 8 + len)));
  if (!SIZES.includes(head.size)) throw new Error('bad map size');
  const m = blankMap(head.size), N = m.n * m.n; if (u.length !== 8 + len + N * 4) throw new Error('map file has the wrong length');
  for (let a = 0, o = 8 + len; a < 2; a++) { const dst = a ? m.w : m.h; for (let i = 0; i < N; i++, o += 2) { const v = dv.getInt16(o, true); dst[i] = a && v === DRY ? DRY : v / Q; } }
  const point = (p) => { if (!p || ![p.x, p.z].every(Number.isFinite) || Math.max(Math.abs(p.x), Math.abs(p.z)) > m.half - 20) throw new Error('bad point in map'); return { x: p.x, z: p.z }; };
  m.meta = { name: String(head.name || 'untitled').slice(0, 40), params: head.params ? cleanParams(head.params) : null, spawn: point(head.spawn), course: null };
  // what a finished map may say of itself: where the flags and bases are (battle), roads [half width, x, z, x, z, …], and
  // where the woods are kept clear [x, z, radius] or thinned [x, z, radius, the share that stays] (trees.js)
  const rows = (l, ok, most = 200) => { if (!Array.isArray(l) || l.length > most || !l.every((o) => Array.isArray(o) && o.length <= 81 && o.every(Number.isFinite) && ok(o))) throw new Error('bad list in map'); return l; };
  if (head.battle) {
    const { bases, flags } = head.battle;
    if (bases?.length !== 2 || !(flags?.length >= 1 && flags.length <= 8)) throw new Error('bad battle in map');
    const flag = p => {
      if (p.group === undefined) return point(p);
      if (!Number.isInteger(p.group) || p.group < 1 || p.group > 8) throw new Error('bad flag group');
      return { ...point(p), group: p.group };
    };
    m.meta.battle = { bases: bases.map(point), flags: flags.map(flag) };
  }
  if (head.roads) m.meta.roads = rows(head.roads, (o) => o.length >= 5 && o.length & 1 && o[0] > 0); if (head.clear) m.meta.clear = rows(head.clear, (o) => o.length === 3, 900); if (head.thin) m.meta.thin = rows(head.thin, (o) => o.length === 4 && o[2] > 0);
  if (head.paths) m.meta.paths = rows(head.paths, (o) => o.length >= 5 && o.length & 1 && o[0] > 0);   // roads drawn by hand; they are the last ones in `roads` too (lay.js)
  if (head.forts) { m.meta.forts = rows(head.forts, (o) => o.length === 3 && Number.isInteger(o[2]) && o[2] >= 0 && o[2] < 16); for (const [x, z] of m.meta.forts) point({ x, z }); }   // military bases (fort.js)
  if (head.woods) { const [seed, share] = head.woods; if (!Number.isInteger(seed) || seed < 0 || seed > 100000 || !(share >= 0 && share <= 1)) throw new Error('bad woods in map'); m.meta.woods = [seed, share]; } if (head.laid) m.meta.laid = true;   // (laid: its roads were found by lay.js, and are found anew when something moves)
  if (head.grown) m.meta.grown = rows(head.grown, (o) => o.length === 4 && o[2] > 0 && o[3] >= 0 && o[3] <= 1, 400);   // trees planted or cleared by hand (trees.js)
  if (head.ready === true) m.meta.ready = true;   // whoever made it calls it ready; without it, it is work in progress (the editor's list)
  if (Object.hasOwn(LOOKS, head.look ?? '')) m.meta.look = head.look;   // northern, autumn, winter, tropical (weather.js)
  if (head.lamps) { m.meta.lamps = rows(head.lamps, (o) => o.length === 3 && Number.isInteger(o[2]) && o[2] >= 0 && o[2] < 16); if (m.meta.lamps.length > 60) throw new Error('too many streetlights in map'); }   // streetlights put there by hand (street.js)
  if (head.sea) { const { level, open } = head.sea; if (!Number.isFinite(level) || Math.abs(level) > 600 || !Number.isInteger(open) || open < 1 || open > 15) throw new Error('bad sea in map'); m.meta.sea = { level, open }; }
  // hangar ships that are a side's base: [x, z, turn, side]. (Without a side they are from the editor's first days, when they belonged to nobody: left out)
  if (head.ships) { const l = rows(head.ships, (o) => (o.length === 3 || (o.length === 4 && (o[3] === 1 || o[3] === 2))) && Number.isInteger(o[2]) && o[2] >= 0 && o[2] < 16).filter((o) => o.length === 4); for (const [x, z] of l) point({ x, z }); if (l.length > 2 || (l.length === 2 && l[0][3] === l[1][3])) throw new Error('bad ships in map'); if (l.length) m.meta.ships = l; }
  m.trees = plant(m); if (head.houses || m.meta.ships) setHouses(m, head.houses ? unpackHouses(Uint8Array.from(atob(String(head.houses)), (c) => c.charCodeAt(0))) : []); for (const h of m.houses?.list || []) if (h.b.some((b) => b.st || b.m)) h.built = h.b.map((b) => [b.st, b.m]); return m;   // (ruins that stand on a map from the start: ruins.js, mend)
}
