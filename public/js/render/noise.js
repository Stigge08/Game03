// Noise for shaders. The random numbers lie in a texture: one look-up a time instead of four sums.
import * as THREE from 'three';
const RAND = 256;
function randoms() { let s = 1234567; const v = new Uint16Array(RAND * RAND); for (let i = 0; i < v.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; v[i] = THREE.DataUtils.toHalfFloat(((s ^ (s >>> 15)) >>> 0) / 4294967296); } const t = new THREE.DataTexture(v, RAND, RAND, THREE.RedFormat, THREE.HalfFloatType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; }
// Worked out once, before the game starts, for one look-up where there were three to six; and as they have smaller copies
// of themselves (mips), what is too fine to be seen far away fades out there, and costs less.
// Packed two and two, as a material may use no more than 16 textures and the ground is close to that.
//   layers: r fb, three layers of noise in one, repeating every 64 steps
//           g the ribs, gullies and ledges of cliffs, three sizes in one, repeating every 32 of the largest
//   atFeet: rg the ground at your feet, 4 m across: r grains and small stones (half: none), g straw and old leaves
//           ba how the small bumps of bare ground lean (x, z), repeating every 128 steps of 1 / 3.1 m
const SIZE = 1024;
const HALF = Uint16Array.from({ length: 8193 }, (_, i) => THREE.DataUtils.toHalfFloat(i / 8192)), half = (x) => HALF[Math.round(x * 8192)];   // (0 to 1: looked up, ten times as fast)
function grid(cells, seed) { let s = seed; const v = new Float32Array(cells * cells); for (let i = 0; i < v.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; v[i] = ((s ^ (s >>> 15)) >>> 0) / 4294967296; } return v; }
// adds noise with so many cells across the picture; off: moved by so many cells, so the layers' cells don't line up
function add(to, cells, k, off, seed, rows = cells, shape = null) {   // rows: cells the other way; shape: what to make of each number
  const v = grid(Math.max(cells, rows), seed), at = new Int32Array(SIZE), next = new Int32Array(SIZE), f = new Float32Array(SIZE), down = new Int32Array(SIZE), under = new Int32Array(SIZE), g2 = new Float32Array(SIZE), W = Math.max(cells, rows); for (let i = 0; i < SIZE; i++) { const y = i * rows / SIZE + off, b = Math.floor(y), u = y - b; down[i] = b % rows; under[i] = (b + 1) % rows; g2[i] = u * u * (3 - 2 * u); }
  for (let i = 0; i < SIZE; i++) { const x = i * cells / SIZE + off, a = Math.floor(x), u = x - a; at[i] = a % cells; next[i] = (a + 1) % cells; f[i] = u * u * (3 - 2 * u); }
  for (let j = 0, o = 0; j < SIZE; j++) { const a = down[j] * W, b = under[j] * W, g = g2[j]; for (let i = 0; i < SIZE; i++, o++) { const l = at[i], r = next[i], u = f[i], p = v[a + l] + (v[a + r] - v[a + l]) * u, q = v[b + l] + (v[b + r] - v[b + l]) * u; const n = p + (q - p) * g; to[o] += (shape ? shape(n) : n) * k; } }
}
function texture(data, ch, type, write) {   // data: numbers, ch a point; its smaller copies are made here too: not every phone can make them of half floats
  const list = []; for (let n = SIZE, d = data; ; n >>= 1) { const out = new type(d.length); for (let i = 0; i < d.length; i++) out[i] = write(d[i]); list.push({ data: out, width: n, height: n }); if (n === 1) break; const h = n >> 1, e = new Float32Array(h * h * ch); for (let j = 0; j < h; j++) for (let i = 0; i < h; i++) for (let c = 0; c < ch; c++) { const o = (j * 2 * n + i * 2) * ch + c; e[(j * h + i) * ch + c] = (d[o] + d[o + ch] + d[o + n * ch] + d[o + n * ch + ch]) / 4; } d = e; }
  const t = new THREE.DataTexture(list[0].data, SIZE, SIZE, ch === 2 ? THREE.RGFormat : THREE.RGBAFormat, type === Uint8Array ? THREE.UnsignedByteType : THREE.HalfFloatType); t.mipmaps = list; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; return t;
}
function layers() { const v = new Float32Array(SIZE * SIZE); add(v, 64, 0.55, 0, 11); add(v, 128, 0.28, 0.37, 23); add(v, 256, 0.17, 0.71, 47); return v; }
function dents() {
  const v = new Float32Array(SIZE * SIZE), o = new Float32Array(SIZE * SIZE * 2), e = Math.round(0.14 * 3.1 / 128 * SIZE), M = SIZE - 1; add(v, 128, 1, 0, 71); add(v, 330, 0.5, 0.37, 97);
  for (let j = 0, k = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++, k++) { o[k * 2] = v[j * SIZE + ((i + e) & M)] - v[k]; o[k * 2 + 1] = v[((j + e) & M) * SIZE + i] - v[k]; } return o.map((x) => x * 0.5 + 0.5);
}
function crags() { const v = new Float32Array(SIZE * SIZE), rib = (n) => 1 - Math.abs(n * 2 - 1); add(v, 32, 0.44, 0, 131, 32, rib); add(v, 78, 0.27, 0.37, 151, 88, rib); add(v, 198, 0.17, 0.71, 173, 290, rib); return v; }
function litter() {
  const o = new Float32Array(SIZE * SIZE * 2), g = [188, 512, 92].map((c, i) => { const v = new Float32Array(SIZE * SIZE); add(v, c, 1, 0.37 * i, 191 + i); return v; }), up = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, M = SIZE - 1;
  for (let k = 0; k < SIZE * SIZE; k++) o[k * 2] = 0.5 + ((g[0][k] - 0.5) * 0.34 + (g[1][k] - 0.5) * 0.4 - up(0.74, 0.9, g[2][k]) * 0.3 + up(0.8, 0.93, g[0][k]) * 0.3) * 0.5;
  let s = 99; const r = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return ((s ^ (s >>> 15)) >>> 0) / 4294967296; };
  for (let n = 0; n < 15000; n++) {   // (one straw after the other, bent a little, 4 to 12 cm long)
    const x = r() * SIZE, y = r() * SIZE, a = r() * 6.283, bow = (r() - 0.5) * 0.9, l = 10 + r() * 21, w = 0.8 + r() * 0.9, v = 0.35 + r() * 0.65;
    for (let t = 0, px = x, py = y; t < l; t++) { const c = a + bow * t / l; px += Math.cos(c); py += Math.sin(c); const fade = v * Math.min(1, 4 * (1 - t / l)); for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) { const i = Math.round(px) + p, j = Math.round(py) + q, d = Math.hypot(i - px, j - py), k = ((j & M) * SIZE + (i & M)) * 2 + 1; o[k] = Math.max(o[k], fade * Math.max(0, 1 - d / (w + 0.5))); } }
  }
  return o;
}
function pack(a, b, type, write) { const k = a.length / SIZE / SIZE, o = new Float32Array(a.length * 2); for (let i = 0, n = SIZE * SIZE; i < n; i++) for (let c = 0; c < k; c++) { o[(i * 2) * k + c] = a[i * k + c]; o[(i * 2 + 1) * k + c] = b[i * k + c]; } return texture(o, k * 2, type, write); }
export const RANDOM = { randoms: { value: randoms() }, layers: { value: pack(layers(), crags(), Uint16Array, half) }, atFeet: { value: pack(litter(), dents(), Uint8Array, (x) => Math.round(Math.min(1, Math.max(0, x)) * 255)) } };   // (goes with NOISE: add it to the uniforms)
export const NOISE = `
#ifndef NOISE_HERE
#define NOISE_HERE
uniform highp sampler2D randoms, layers;
float h21(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return textureLod(randoms, (i + f + .5) / 256., 0.).r; }
// layered noise. fbNear: always at its finest, for places that jump from one pixel to the next (what a mirror shows)
float fb(vec2 p){ return texture(layers, p / 64.).r; }
float fbNear(vec2 p){ return textureLod(layers, p / 64., 0.).r; }
#endif`;
