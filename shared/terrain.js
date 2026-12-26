// The land: a square grid of heights, a second grid of water levels (each lake and river has its own), a spawn point
// and where the test course stands. Maps are finished data: the generator runs once, in the editor or a script, and
// everyone then loads the same numbers. (JavaScript engines round Math.sin and friends differently, so the same seed
// can give different land in two browsers: never regenerate a map to share it.)
import { clamp, mulberry32 } from '../fieldkit/core/math.js';
import { PAD } from './course.js';
import { packHouses, setHouses, unpackHouses } from './houses.js';
import { plant } from './trees.js';

export const CELL = 2, Q = 50, DRY = -32768;   // metres between points; heights are stored in 1/50 m; no water here
export const SIZES = [512, 1024];              // the wire's positions reach 512 m from the middle
export const DEFAULTS = { size: 1024, seedLand: 1, seedMountains: 1, seedWater: 1, hills: 0.45, mountains: 0.6, peak: 170, lakes: 3, rivers: 2 };
const RANGE = { hills: [0, 1], mountains: [0, 1], peak: [40, 300], lakes: [0, 6], rivers: [0, 3] };

export function cleanParams(p = {}) {
  const o = { ...DEFAULTS };
  if (SIZES.includes(p.size)) o.size = p.size;
  for (const k of ['seedLand', 'seedMountains', 'seedWater']) if (Number.isInteger(p[k])) o[k] = p[k] >>> 0;
  for (const [k, [lo, hi]] of Object.entries(RANGE)) if (Number.isFinite(p[k])) o[k] = clamp(p[k], lo, hi);
  o.lakes = Math.round(o.lakes); o.rivers = Math.round(o.rivers);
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
  const P = cleanParams(params), m = blankMap(P.size), { n, half, h } = m, S = P.size / 1024;
  progress('Raising the land');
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
  progress('Weathering the mountains');
  erode(m, P.seedMountains, Math.round(90000 * S * S));
  placeCourse(m);
  progress('Filling lakes and rivers');
  const lakes = makeLakes(m, P), rivers = makeRivers(m, P, lakes);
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
  return [mean, Math.sqrt(v.reduce((s, q) => s + (q - mean) ** 2, 0) / v.length), v[Math.floor(v.length * 0.2)]];
}
function placeCourse(m) {   // the flattest ground near the middle, levelled
  let best = null;
  for (let z = -160; z <= 160; z += 16) for (let x = -160; x <= 160; x += 16) { const [mean, dev] = survey(m, x, z, 24), score = dev + Math.hypot(x, z) * 0.012; if (!best || score < best.score) best = { x, z, y: mean, score }; }
  m.meta.course = { x: best.x, y: Math.round(best.y * Q) / Q, z: best.z };
  levelCourse(m);
}
export function levelCourse(m) {
  const c = m.meta.course; if (!c) return;
  eachIn(m, c.x, c.z, 45, (k, x, z) => {
    const d = Math.hypot(Math.max(c.x + PAD.x0 - CELL - x, x - c.x - PAD.x1 - CELL, 0), Math.max(c.z + PAD.z0 - CELL - z, z - c.z - PAD.z1 - CELL, 0));
    m.h[k] = mix(c.y, m.h[k], smooth(0, 16, d)); if (d < 8) m.w[k] = DRY;
  });
}
function placeSpawn(m) { const c = m.meta.course; m.meta.spawn = c ? { x: c.x, z: c.z - 5 } : { x: 0, z: 0 }; }
function eachIn(m, x, z, r, fn) {
  const { n, half } = m, i0 = Math.max(0, Math.floor((x - r + half) / CELL)), i1 = Math.min(n - 1, Math.ceil((x + r + half) / CELL)), j0 = Math.max(0, Math.floor((z - r + half) / CELL)), j1 = Math.min(n - 1, Math.ceil((z + r + half) / CELL));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(j * n + i, i * CELL - half, j * CELL - half);
}

// Lakes go where the land is low and level. A lake's surface is flat and its shore is brought up to it all round, so
// nothing leaks, at whatever height the lake lies.
function makeLakes(m, P) {
  const rnd = mulberry32(P.seedWater), nz = noise2(P.seedWater ^ 0x7f4a7c15), out = [], S = P.size / 1024, c = m.meta.course;
  for (let k = 0; k < P.lakes; k++) {
    const r = (30 + rnd() * 45) * Math.sqrt(S); let best = null;
    for (let t = 0; t < 90; t++) {
      const x = (rnd() * 2 - 1) * (m.half - r * 1.5 - 30), z = (rnd() * 2 - 1) * (m.half - r * 1.5 - 30);
      if (Math.hypot(x - c.x, z - c.z - 5) < r * 1.35 + 50 || out.some((l) => Math.hypot(l.x - x, l.z - z) < (l.r + r) * 1.35 + 50)) continue;
      const [mean, dev] = survey(m, x, z, r * 1.2), score = dev * 3 + mean * 0.35 + rnd() * 6;
      if (dev < 9 && (!best || score < best.score)) best = { x, z, r, score };
    }
    if (!best) continue;
    const L = { ...best, level: survey(m, best.x, best.z, r * 1.25, r * 0.85)[2], depth: 4 + r * 0.09, edge: (x, z) => { const a = Math.atan2(z - best.z, x - best.x); return r * (1 + 0.3 * nz(Math.cos(a) * 1.3 + k * 9, Math.sin(a) * 1.3)); } };
    eachIn(m, L.x, L.z, r * 1.5 + 40, (q, x, z) => {
      const d = Math.hypot(x - L.x, z - L.z), R = L.edge(x, z);
      if (d < R) m.h[q] = L.level - 0.15 - L.depth * (1 - (d / R) ** 2) ** 1.2;
      else m.h[q] = mix(L.level + 0.25 + (d - R) * 0.07, m.h[q], smooth(4, 34, d - R));
      if (d < R + CELL * 2) m.w[q] = L.level;
    });
    out.push(L);
  }
  return out;
}

// Rivers: from high ground down to a lake, and from a lake out over the edge. The course is the cheapest way over the
// land (climbing is dear); the surface along it never rises, so where the land does, the river has cut a gorge.
function makeRivers(m, P, lakes) {
  const rnd = mulberry32(P.seedWater ^ 0x3c6ef372), G = 8, gn = P.size / G + 1, c = m.meta.course, taken = new Uint8Array(gn * gn);
  const at = (i, j) => [i * G - m.half, j * G - m.half], near = (x, z) => Math.round((z + m.half) / G) * gn + Math.round((x + m.half) / G);
  const inLake = (l, x, z) => Math.hypot(x - l.x, z - l.z) < l.edge(x, z);
  let made = 0;
  for (let k = 0; k < P.rivers; k++) {
    const wander = noise2(P.seedWater + k * 101), down = k % 2 === 1 && lakes.length > 0, from = down ? lakes[(k >> 1) % lakes.length] : null, to = !down && lakes.length ? lakes[(k >> 1) % lakes.length] : null;
    let start;
    if (from) start = near(from.x, from.z);
    else { let best = -1e9; for (let t = 0; t < 40; t++) { const a = rnd() * Math.PI * 2, x = Math.cos(a) * m.half * 0.86, z = Math.sin(a) * m.half * 0.86, s = -Math.abs(heightAt(m, x, z) - 45) + rnd() * 12; if (s > best && !taken[near(x, z)]) { best = s; start = near(x, z); } } }
    const edge = (i, j) => i === 0 || j === 0 || i === gn - 1 || j === gn - 1, sx = start % gn, sj = Math.floor(start / gn);
    const isGoal = (q) => { const i = q % gn, j = Math.floor(q / gn); return to ? q === near(to.x, to.z) : edge(i, j) && (from || Math.hypot(i - sx, j - sj) > gn * 0.7); };
    const blocked = (q) => { const [x, z] = at(q % gn, Math.floor(q / gn)); return taken[q] || (Math.abs(x - c.x) < 42 && Math.abs(z - c.z - 5) < 46) || lakes.some((l) => l !== from && l !== to && Math.hypot(x - l.x, z - l.z) < l.r * 1.35 + 30); };
    const path = cheapest(gn, start, isGoal, blocked, (a, b) => { const ha = heightAt(m, ...at(a % gn, Math.floor(a / gn))), hb = heightAt(m, ...at(b % gn, Math.floor(b / gn))); return (1 + Math.max(0, hb - ha) * 1.6 + Math.max(0, hb) * 0.012) * (1 + 2.6 * Math.max(0, 0.35 + wander((b % gn) / 11, Math.floor(b / gn) / 11))); });
    if (!path) continue;
    let pts = path.map((q) => at(q % gn, Math.floor(q / gn)));
    for (let t = 0; t < 3; t++) { const o = [pts[0]]; for (let i = 0; i < pts.length - 1; i++) { const [a, b] = [pts[i], pts[i + 1]]; o.push([mix(a[0], b[0], 0.25), mix(a[1], b[1], 0.25)], [mix(a[0], b[0], 0.75), mix(a[1], b[1], 0.75)]); } o.push(pts[pts.length - 1]); pts = t < 2 ? o : o.filter((_, i) => i % 2 === 0 || i === o.length - 1); }
    pts = pts.map((p, i) => { const r = Math.min(9, i, pts.length - 1 - i); let x = 0, z = 0; for (let a = -r; a <= r; a++) { x += pts[i + a][0]; z += pts[i + a][1]; } return [x / (2 * r + 1), z / (2 * r + 1)]; });   // rounded bends
    // the surface along it
    let lvl = from ? from.level : heightAt(m, ...pts[0]) - 1; const raw = pts.map(([x, z]) => {
      if (from && inLake(from, x, z)) return from.level;
      lvl = Math.min(lvl, heightAt(m, x, z) - 0.9); if (to) lvl = Math.max(lvl, to.level); return lvl;
    });
    const level = raw.map((_, i) => { let s = 0, t = 0; for (let a = -6; a <= 6; a++) { s += raw[clamp(i + a, 0, raw.length - 1)]; t++; } return s / t; });
    // carve: every point of the grid takes the nearest point of the river
    const { n } = m, D = new Map();
    pts.forEach(([x, z], i) => eachIn(m, x, z, 34, (q, gx, gz) => { const d = Math.hypot(gx - x, gz - z), e = D.get(q); if (!e || d < e[0]) D.set(q, [d, i]); }));
    for (const [q, [d, i]] of D) {
      const x = (q % n) * CELL - m.half, z = Math.floor(q / n) * CELL - m.half;
      if (lakes.some((l) => inLake(l, x, z))) continue;
      const hw = 4 + 3.5 * i / pts.length, L = level[i];
      if (d < hw) m.h[q] = L - 0.3 - (1 + hw * 0.16) * (1 - (d / hw) ** 2);
      else { const bank = L + 0.3 + (d - hw) * 0.1; m.h[q] = mix(bank, m.h[q], smooth(2, 26, d - hw)); if (m.h[q] < bank && d < hw + 6) m.h[q] = bank; }
      if (d < hw + CELL * 2) m.w[q] = L; else if (m.w[q] > m.h[q]) m.h[q] = m.w[q] + 0.2;
    }
    for (const [x, z] of pts) { const i = Math.round((x + m.half) / G), j = Math.round((z + m.half) / G); if (lakes.some((l) => Math.hypot(x - l.x, z - l.z) < l.r * 1.4 + 10)) continue; for (let b = -5; b <= 5; b++) for (let a = -5; a <= 5; a++) if (i + a >= 0 && j + b >= 0 && i + a < gn && j + b < gn) taken[(j + b) * gn + i + a] = 1; }
    made++;
  }
  return made;
}
function cheapest(gn, start, isGoal, blocked, cost) {   // Dijkstra with a binary heap
  const dist = new Float64Array(gn * gn).fill(Infinity), prev = new Int32Array(gn * gn).fill(-1), done = new Uint8Array(gn * gn), heap = [[0, start]];
  const push = (e) => { let i = heap.push(e) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= e[0]) break; heap[i] = heap[p]; i = p; } heap[i] = e; };
  const pop = () => { const top = heap[0], e = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= e[0]) break; heap[i] = heap[c]; i = c; } heap[i] = e; } return top; };
  dist[start] = 0;
  while (heap.length) {
    const [, q] = pop(); if (done[q]) continue; done[q] = 1;
    if (isGoal(q)) { const o = []; for (let p = q; p >= 0; p = prev[p]) o.push(p); return o.reverse(); }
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
// One dab of a brush at (x, z). tool: raise | lower | smooth | flatten (to `target`). The course's pad stays level.
export function dab(m, tool, x, z, r, strength, target = 0) {
  const { n } = m, src = tool === 'smooth' ? m.h.slice() : null;
  eachIn(m, x, z, r, (k, gx, gz) => {
    const f = 1 - smooth(0.15, 1, Math.hypot(gx - x, gz - z) / r); if (!f) return;
    if (tool === 'raise') m.h[k] += strength * f; else if (tool === 'lower') m.h[k] -= strength * f;
    else if (tool === 'flatten') m.h[k] = mix(m.h[k], target, Math.min(1, strength * f * 0.4));
    else { const i = k % n, j = Math.floor(k / n); if (i && j && i < n - 1 && j < n - 1) m.h[k] = mix(src[k], (src[k - 1] + src[k + 1] + src[k - n] + src[k + n]) / 4, Math.min(1, strength * f)); }
    m.h[k] = clamp(m.h[k], -600, 600);
  });
  levelCourse(m);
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
  const point = (p, y) => { if (!p || ![p.x, p.z, ...(y ? [p.y] : [])].every(Number.isFinite) || Math.max(Math.abs(p.x), Math.abs(p.z)) > m.half - 20) throw new Error('bad point in map'); return y ? { x: p.x, y: p.y, z: p.z } : { x: p.x, z: p.z }; };
  m.meta = { name: String(head.name || 'untitled').slice(0, 40), params: head.params ? cleanParams(head.params) : null, spawn: point(head.spawn), course: head.course ? point(head.course, true) : null };
  // what a finished map may say of itself: where the flags and bases are (battle), roads [half width, x, z, x, z, …], and
  // where the woods are kept clear [x, z, radius] or thinned [x, z, radius, the share that stays] (trees.js)
  const rows = (l, ok) => { if (!Array.isArray(l) || l.length > 200 || !l.every((o) => Array.isArray(o) && o.length <= 81 && o.every(Number.isFinite) && ok(o))) throw new Error('bad list in map'); return l; };
  if (head.battle) { const { bases, flags } = head.battle; if (bases?.length !== 2 || !(flags?.length >= 1 && flags.length <= 8)) throw new Error('bad battle in map'); m.meta.battle = { bases: bases.map((p) => point(p)), flags: flags.map((p) => point(p)) }; }
  if (head.roads) m.meta.roads = rows(head.roads, (o) => o.length >= 5 && o.length & 1 && o[0] > 0); if (head.clear) m.meta.clear = rows(head.clear, (o) => o.length === 3); if (head.thin) m.meta.thin = rows(head.thin, (o) => o.length === 4 && o[2] > 0);
  if (head.forts) { m.meta.forts = rows(head.forts, (o) => o.length === 3 && Number.isInteger(o[2]) && o[2] >= 0 && o[2] < 16); for (const [x, z] of m.meta.forts) point({ x, z }); }   // military bases (fort.js)
  m.trees = plant(m); if (head.houses) setHouses(m, unpackHouses(Uint8Array.from(atob(String(head.houses)), (c) => c.charCodeAt(0)))); return m;
}
