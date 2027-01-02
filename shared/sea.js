// The sea: coasts, islands and archipelagos. Only the generator (terrain.js) and the editor run this, once for each map; what
// comes out is heights and water levels as everywhere else. A map with a sea says so in `meta.sea`: { level, open }, where
// open tells at which sides of the map the sea goes on for ever (OPEN). All other sides go on as land, mirrored (world.js).
import { clamp, mulberry32 } from '../fieldkit/core/math.js';

export const LAND_NAMES = { inland: 'Inland', coast: 'Coast', island: 'One island', islands: 'Archipelago' };
export const KINDS = Object.keys(LAND_NAMES), [, , SINGLE_ISLAND] = KINDS;
export const OPEN = { east: 1, west: 2, south: 4, north: 8 };   // (+x, -x, +z, -z)
export const SAND = 2.7;   // m over the sea: as high as a beach reaches (its sand in world.js, no trees on it in trees.js)
const DRY = -32768, CELL = 2, DEEP = 16;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
export const isOpen = (sea, x, z) => !!sea && !!((x > 0 ? sea.open & 1 : sea.open & 2) || (z > 0 ? sea.open & 4 : sea.open & 8));

// Where the land is: metres in from the shore, below 0 out at sea (roughly; the shore is measured anew after the weathering)
function outline(m, P, { noise2, fbm }) {
  const { n, half } = m, S = P.size / 1024, rnd = mulberry32(P.seedSea ^ 0x51ab3c77), a = noise2(P.seedSea ^ 0x2f6b1d), b = noise2(P.seedSea ^ 0x7c03e5), one = new Float32Array(n * n), two = new Float32Array(n * n).fill(-1e6);
  let open = 15, spots = null, dir = null; const wide = P.kind === SINGLE_ISLAND ? 1 + 0.45 * P.long : 1;   // (one island may be long, from -z to +z: the way a fight goes in Breakthrough)
  if (P.kind === 'coast') { const k = Math.floor(rnd() * 4); open = 1 << k; dir = [[1, 0], [-1, 0], [0, 1], [0, -1]][k]; }
  else if (P.kind === SINGLE_ISLAND) spots = [[(rnd() - 0.5) * 0.16 * half, (rnd() - 0.5) * 0.16 * half, 0.6 * half]];
  else {   // the first two are the largest and lie across from each other: that is where bases go; the others where there is most room
    const t = rnd() * Math.PI * 2, far = 0.52 * half; spots = [0, 1].map((k) => { const q = t + k * Math.PI + (rnd() - 0.5) * 0.5; return [Math.cos(q) * far, Math.sin(q) * far, 0.3 * half]; });
    while (spots.length < P.islands) { let best = null; for (let k = 0; k < 40; k++) { const x = (rnd() * 2 - 1) * 0.7 * half, z = (rnd() * 2 - 1) * 0.7 * half, room = Math.min(...spots.map((s) => Math.hypot(s[0] - x, s[1] - z) - s[2])); if (!best || room > best[3]) best = [x, z, 0, room]; } best[2] = (0.09 + 0.13 * rnd()) * half; spots.push(best); }
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = i * CELL - half, z = j * CELL - half, k = j * n + i, u = x + 70 * S * a(x / (210 * S), z / (210 * S)), v = z + 70 * S * a(x / (210 * S) + 9, z / (210 * S) + 4), rough = 26 * fbm(b, x / 95, z / 95, 4);
    if (dir) one[k] = -(u * dir[0] + v * dir[1]) + 130 * S * fbm(b, x / (420 * S) + 3, z / (420 * S), 2) + rough;
    else { let p = -1e6, q = -1e6; for (const [sx, sz, r] of spots) { const d = r - Math.hypot((u - sx) * wide, (v - sz) / wide); if (d > p) { q = p; p = d; } else if (d > q) q = d; } one[k] = p + rough; if (spots.length > 1) two[k] = q + rough; }
  }
  // the shore is moved until as much is sea as was asked for. Between two islands a channel always stays, and so does the sea at the open sides
  const at = (k, o) => { const x = (k % n) * CELL - half, z = Math.floor(k / n) * CELL - half, rim = (dir ? half - x * dir[0] - z * dir[1] : half - Math.sqrt(Math.sqrt(x ** 4 + z ** 4))) - 0.1 * half - 34 * S * (1 + 1.6 * a(x / (150 * S) + 20, z / (150 * S))); return Math.min(one[k] + o, (one[k] - two[k]) * 0.55 - 30, rim); };
  let lo = -half, hi = half; for (let t = 0; t < 14; t++) { const o = (lo + hi) / 2; let wet = 0, all = 0; for (let k = 0; k < n * n; k += 37) { all++; if (at(k, o) < 0) wet++; } if (wet / all > P.sea) lo = o; else hi = o; }
  const f = new Float32Array(n * n); let most = 1; for (let k = 0; k < f.length; k++) { f[k] = at(k, lo); most = Math.max(most, f[k]); }
  return { f, most, open };
}

// the land as it is before the weather gets at it
export function raiseSea(m, P, tools) {
  const { noise2, fbm, ridged } = tools, { n, half, h } = m, S = P.size / 1024, { f, most, open } = outline(m, P, tools), nl = noise2(P.seedLand), nm = noise2(P.seedMountains ^ 0x5bd1e995), nr = noise2(P.seedMountains ^ 0x1b873593);
  m.meta.sea = { level: 0, open }; const bed = (d) => -1 - (DEEP - 1) * smooth(0, 170, -d);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = i * CELL - half, z = j * CELL - half, k = j * n + i, d = f[k], wx = x + 40 * nl(x / 190 + 3, z / 190), wz = z + 40 * nl(x / 190, z / 190 + 7), roll = fbm(nl, wx / 230, wz / 230, 6, 0.45);
    if (d < 0) { h[k] = bed(d) - 3 * roll * smooth(30, 150, -d); continue; }
    // on a coast the mountains stand round the rim as inland; an island has them where it is widest
    const r = P.kind === 'coast' ? Math.max(Math.abs(x), Math.abs(z)) / half * 0.5 + Math.hypot(x, z) / half * 0.45 : 1.25 * d / most;
    const mask = smooth(1.05 - 0.6 * P.mountains, 1.5 - 0.6 * P.mountains, r + 0.42 * fbm(nm, x / (330 * S), z / (330 * S), 3)) * smooth(0, 0.15, P.mountains) * smooth(15, P.kind === 'coast' ? 220 : 150, d), peaks = mask > 0 ? ridged(nr, wx / (300 * S), wz / (300 * S), 7) : 0;
    h[k] = 2.5 + 7 * smooth(10, 150, d) + (0.55 + roll) * 44 * P.hills * smooth(8, 130, d) * (1 - 0.5 * mask) + mask * P.peak * Math.min(1, 0.35 + most / 300) * (0.18 + 0.95 * peaks); if (h[k] < 2) h[k] = 2;
  }
  return () => { for (let k = 0; k < f.length; k++) if (f[k] < 0) h[k] = Math.min(h[k], 0.7 * bed(f[k])); };   // (what the weather washes down must not close the channels)
}

// how far every point is from the nearest one where `is` holds, in metres (Felzenszwalb and Huttenlocher: rows, then columns)
export function distances(n, is) {
  const FAR = 1e9, D = new Float64Array(n * n), g = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1); for (let k = 0; k < D.length; k++) D[k] = is(k) ? 0 : FAR;
  const line = (o, st) => {
    for (let q = 0; q < n; q++) g[q] = D[o + q * st]; let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
    for (let q = 1; q < n; q++) { let s; for (;;) { const p = v[k]; s = (g[q] + q * q - g[p] - p * p) / (2 * (q - p)); if (s > z[k]) break; k--; } v[++k] = q; z[k] = s; z[k + 1] = Infinity; }
    k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; D[o + q * st] = (q - v[k]) ** 2 + g[v[k]]; }
  };
  for (let j = 0; j < n; j++) line(j * n, 1); for (let i = 0; i < n; i++) line(i, n); return D.map((d) => Math.sqrt(d) * CELL);
}

// the shore: beaches here, low cliffs there, and shallows before both
export function shores(m, P, { noise2, fbm }) {
  const { n, half, h } = m, wet = reaches(m), land = distances(n, (k) => wet[k]), out = distances(n, (k) => !wet[k]), nb = noise2(P.seedSea ^ 0x19e377);
  for (let k = 0; k < h.length; k++) {
    const x = (k % n) * CELL - half, z = Math.floor(k / n) * CELL - half, q = fbm(nb, x / 210, z / 210, 3), soft = P.beach ? smooth(-0.16, 0.14, q + (P.beach - 0.5) * 0.7 + 0.05) : 0, W = (10 + 46 * P.beach) * (0.7 + 0.6 * soft);
    if (wet[k]) { const d = out[k]; h[k] = Math.min(-0.06, mix(mix(-0.12 * d, -0.042 * d, soft), h[k], smooth(mix(4, 25, soft), mix(30, 110, soft), d))); }
    else { const d = land[k], sand = SAND * Math.pow(d / W, 1.15), rock = Math.max(h[k], 1) + 5 * smooth(1, 9, d) * (1 - smooth(20, 90, d)); h[k] = Math.max(0.06, mix(rock, d < W * 0.7 ? sand : mix(sand, Math.max(h[k], SAND * 0.9), smooth(W * 0.7, W * 1.9, d)), soft)); }
  }
}
// which points the sea gets to: all that lie under its surface and hang together with an open side
export function reaches(m) {
  const { n, h } = m, { level, open } = m.meta.sea, wet = new Uint8Array(n * n), todo = [], go = (k) => { if (!wet[k] && h[k] < level) { wet[k] = 1; todo.push(k); } };
  for (let q = 0; q < n; q++) { if (open & 1) go(q * n + n - 1); if (open & 2) go(q * n); if (open & 4) go((n - 1) * n + q); if (open & 8) go(q); }
  while (todo.length) { const k = todo.pop(), i = k % n; if (i) go(k - 1); if (i < n - 1) go(k + 1); if (k >= n) go(k - n); if (k < n * n - n) go(k + n); }
  return wet;
}
// The sea let in, anew after every change to the land: a harbour dug at the shore fills, an island raised comes out dry
export function flood(m) {
  if (!m.meta.sea) return m; const { n, w } = m, { level } = m.meta.sea, wet = reaches(m); for (let k = 0; k < w.length; k++) if (w[k] === level) w[k] = DRY;
  for (let k = 0; k < w.length; k++) if (wet[k]) { const i = k % n, j = (k - i) / n; for (let b = Math.max(0, j - 2); b <= Math.min(n - 1, j + 2); b++) for (let a = Math.max(0, i - 2); a <= Math.min(n - 1, i + 2); a++) if (w[b * n + a] < level) w[b * n + a] = level; }
  return m;
}
