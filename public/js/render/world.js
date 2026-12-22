// The scene round the map: sky, sun, land, water and the test course. Shared by the game and the editor.
import * as THREE from 'three';
import { CELL, DRY, heightAt } from '/shared/terrain.js';
import { DRAWN, LABELS } from '/shared/course.js';
import { Grass, NATURE } from './grass.js';
import { HAZE, SHADE, SHADED, SUN, bakeShade, lit } from './light.js';
import { NOISE, RANDOM } from './noise.js';
import { RING_GLSL, Spray } from './spray.js';

// a mesh with this material is drawn into shadows and nowhere else
export const SHADOW_ONLY = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, visible: false });
export function makeRenderer(canvas) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.12; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
  const shadows = r.shadowMap.render; r.shadowMap.render = (...a) => { SHADOW_ONLY.visible = true; try { shadows.apply(r.shadowMap, a); } finally { SHADOW_ONLY.visible = false; } }; return r;
}

// ---- land: tiles of 128 m, each at four levels of detail, with skirts hiding the joins ----
const TILE = 64, LODS = [1, 2, 4, 8], FAR = [150, 300, 520];
function landMaterial(cover) {   // cover: 1 where grass stands on it, and it is darker under the blades

  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, cover, RANDOM);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float wet; varying float vWet; varying vec3 vW; varying vec3 vN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWet = wet; vW = (modelMatrix * vec4(position, 1.)).xyz; vN = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vWet; varying vec3 vW; varying vec3 vN; uniform float cover; uniform vec4 pad;${NOISE}${NATURE}`)
      .replace('#include <color_fragment>', `
      vec3 N0 = normalize(vN); float slope = 1. - N0.y, big = fb(vW.xz * .021), mid = fb(vW.xz * .19), fine = fb(vW.xz * 1.7), grit = vn(vW.xz * 9.);
      vec3 grass = meadow(big, mid) * (.72 + .38 * fine + .2 * grit); float under = cover * grows(vW.y, slope, vWet, big, mid) * smoothstep(.1, .9, length(max(max(pad.xy - vW.xz, vW.xz - pad.zw), 0.))) * (1. - smoothstep(8., 52., distance(cameraPosition.xz, vW.xz))); grass *= mix(1., .42, under);
      float close = under * (1. - smoothstep(5., 22., length(vViewPosition)));
      if (close > .01) {
        vec2 p = vW.xz + (vec2(vn(vW.xz * 2.7), vn(vW.xz * 2.7 + 31.)) - .5) * .9; float a = vn(vec2(dot(p, vec2(.8, .6)) * 110., dot(p, vec2(-.6, .8)) * 17.)), b = vn(vec2(dot(p, vec2(-.31, .95)) * 120., dot(p, vec2(.95, .31)) * 19.) + 40.), c = vn(vec2(dot(p, vec2(.99, -.14)) * 100., dot(p, vec2(.14, .99)) * 15.) + 80.), straw = max(a, max(b * vn(p * 9.) * 1.5, c * vn(p * 7. + 9.) * 1.5));
        grass = mix(grass, mix(vec3(.026, .024, .012), mix(vec3(.075, .095, .028), vec3(.15, .125, .062), vn(p * 6.)), smoothstep(.35, 1., straw)) * (.55 + .7 * fine), close * .85);
      }   // (old leaves and soil between the blades)
      float band = vn(vec2(vW.y * .55 + fb(vW.xz * .06) * 7., vW.x * .02)), side = fb(vec2(vW.x + vW.z, vW.y * 1.6) * .33);
      vec3 rock = mix(vec3(.17, .16, .15), vec3(.36, .34, .31), band * .5 + side * .5) * (.75 + .4 * fine);
      vec3 scree = vec3(.29, .265, .23) * (.7 + .5 * grit * fine + .2 * mid), sand = vec3(.36, .31, .22) * (.75 + .3 * fine + .12 * grit), snow = vec3(.86, .89, .94) * (.94 + .06 * fine);
      float alt = vW.y + (big - .5) * 46. + (mid - .5) * 14.;
      vec3 col = mix(grass, scree, smoothstep(62., 98., alt)); col = mix(col, scree, smoothstep(.13, .24, slope + (mid - .5) * .12)); col = mix(col, rock, smoothstep(.22, .36, slope + (fine - .5) * .1));
      col = mix(col, snow, smoothstep(104., 128., alt) * (1. - smoothstep(.3, .52, slope + (mid - .5) * .15)));
      float steep = smoothstep(.12, .3, slope + (fine - .5) * .1), shore = mix(vWet + (mid - .5) * .9, 4., steep); col = mix(sand, col, smoothstep(.35, 1.1, shore)); float damp = (1. - smoothstep(.12, .5, vWet + (fine - .5) * .2)) * (1. - steep); col *= mix(1., .45, damp);
      diffuseColor.rgb = col;`)
      .replace('#include <normal_fragment_maps>', `
      { float e = .14, k = .5 * (1. - smoothstep(12., 60., length(vViewPosition))); if (k > 0.01) { float a = vn(vW.xz * 3.1) + .5 * vn(vW.xz * 8.), b = vn((vW.xz + vec2(e, 0.)) * 3.1) + .5 * vn((vW.xz + vec2(e, 0.)) * 8.), c = vn((vW.xz + vec2(0., e)) * 3.1) + .5 * vn((vW.xz + vec2(0., e)) * 8.); normal = normalize(normal - k * mat3(viewMatrix) * vec3(b - a, 0., c - a)); } }`);
  };
  return lit(m, true);
}
export class Land {
  constructor(map) { this.group = new THREE.Group(); this.exact = { value: null }; this.coarse = { value: null }; this.span = { value: new THREE.Vector2() }; this.cover = { cover: { value: 0 }, pad: { value: new THREE.Vector4(1e6, 1e6, 1e6, 1e6) } }; this.mat = landMaterial(this.cover); this.setMap(map); }
  setMap(map) {
    this.clear(); this.map = map; const n = map.n; this.N = new Float32Array(n * n * 3); this.wet = new Float32Array(n * n); this.near = new Float32Array(n * n); this.shade(0, 0, n - 1, n - 1);
    this.index = LODS.map((s) => tileIndex(TILE / s)); this.tiles = [];
    for (let j = 0; j < n - 1; j += TILE) for (let i = 0; i < n - 1; i += TILE) this.tiles.push({ i, j, x: (i + TILE / 2) * CELL - map.half, z: (j + TILE / 2) * CELL - map.half, lod: -1, mesh: null, geo: [], wet: this.hasWater(i, j) });   // (rivers are narrow: land beside water stays detailed)
    this.far = new THREE.Mesh(farLand(map), this.mat); this.far.receiveShadow = false; this.group.add(this.far);
  }
  // normals, and how far each point stands above the nearest water
  shade(i0, j0, i1, j1) {
    const { n, h, w } = this.map, R = 3;
    for (let j = Math.max(0, j0); j <= Math.min(n - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(n - 1, i1); i++) {
      const k = j * n + i, a = h[j * n + Math.max(0, i - 1)], b = h[j * n + Math.min(n - 1, i + 1)], c = h[Math.max(0, j - 1) * n + i], d = h[Math.min(n - 1, j + 1) * n + i], x = (a - b) / (2 * CELL), z = (c - d) / (2 * CELL), l = Math.hypot(x, 1, z);
      this.N[k * 3] = x / l; this.N[k * 3 + 1] = 1 / l; this.N[k * 3 + 2] = z / l;
      let best = 99, far = 99; for (let q = -R; q <= R; q++) for (let p = -R; p <= R; p++) { const u = i + p, v = j + q; if (u < 0 || v < 0 || u >= n || v >= n) continue; const lv = w[v * n + u]; if (lv > DRY) { const e = h[k] - lv + Math.max(0, Math.hypot(p, q) - 1) * 0.12; if (Math.abs(e) < Math.abs(best)) best = e; far = Math.min(far, p * p + q * q); } }
      const f = Math.min(1, Math.max(0, (Math.sqrt(far) - 1.8) / 1.8)); best = Math.max(-3, Math.min(4, best)); this.near[k] = best + (4 - best) * f * f * (3 - 2 * f);
    }
    // a steep river's height jumps from point to point: smoothed there, or its bank has teeth (a calm shore stays exact)
    for (let j = Math.max(0, j0); j <= Math.min(n - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(n - 1, i1); i++) {
      let sum = 0, c = 0, lo = 99, hi = -99; for (let v = Math.max(0, j - 2); v <= Math.min(n - 1, j + 2); v++) for (let u = Math.max(0, i - 2); u <= Math.min(n - 1, i + 2); u++) { const e = this.near[v * n + u], g = 9 - (u - i) ** 2 - (v - j) ** 2; sum += e * g; c += g; lo = Math.min(lo, e); hi = Math.max(hi, e); }
      const k = j * n + i, t = Math.min(1, Math.max(0, (hi - lo - 1.5) / 2)); this.wet[k] = this.near[k] + (sum / c - this.near[k]) * t;
    }
  }
  // the map for shaders: height, normal x and z, height over water. `exact` has every point; `coarse` every second one,
  // smoothed between, and goes on past the edges mirrored as the far land does (uv = (place + span.x) * span.y)
  textures() {
    const { n, h, half } = this.map, c = (n + 1) >> 1, E = new Float32Array(n * n * 4), C = new Uint16Array(c * c * 4), H = THREE.DataUtils.toHalfFloat;
    for (let k = 0; k < n * n; k++) { E[k * 4] = h[k]; E[k * 4 + 1] = this.N[k * 3]; E[k * 4 + 2] = this.N[k * 3 + 2]; E[k * 4 + 3] = this.wet[k]; }
    for (let j = 0; j < c; j++) for (let i = 0; i < c; i++) for (let q = 0; q < 4; q++) C[(j * c + i) * 4 + q] = H(E[(j * 2 * n + i * 2) * 4 + q]);
    bakeShade(this.map); const e = new THREE.DataTexture(E, n, n, THREE.RGBAFormat, THREE.FloatType), s = new THREE.DataTexture(C, c, c, THREE.RGBAFormat, THREE.HalfFloatType); s.minFilter = s.magFilter = THREE.LinearFilter; s.wrapS = s.wrapT = THREE.MirroredRepeatWrapping; e.needsUpdate = s.needsUpdate = true;
    this.exact.value?.dispose(); this.coarse.value?.dispose(); this.exact.value = e; this.coarse.value = s; this.span.value.set(half + CELL, 1 / (c * CELL * 2));
  }
  hasWater(i, j) { const { n, h, w } = this.map; for (let b = j; b <= j + TILE; b++) for (let a = i; a <= i + TILE; a++) if (w[b * n + a] > h[b * n + a]) return true; return false; }
  // a coarse tile's point near water lies under it, or narrow rivers would vanish beneath the simplified land
  bed(i, j, s) {
    const { n, h, w } = this.map, r = Math.ceil(s * 0.75); let y = h[j * n + i];
    for (let b = Math.max(0, j - r); b <= Math.min(n - 1, j + r); b++) for (let a = Math.max(0, i - r); a <= Math.min(n - 1, i + r); a++) { const k = b * n + a; if (w[k] > h[k] && w[k] - 0.6 < y) y = w[k] - 0.6; }
    return y;
  }
  geometry(t, l) {
    if (t.geo[l]) return t.geo[l]; const s = LODS[l], c = TILE / s, W = c + 3, P = new Float32Array(W * W * 3), N = new Float32Array(W * W * 3), A = new Float32Array(W * W), { n, h, half } = this.map; let o = 0;
    for (let b = -1; b <= c + 1; b++) for (let a = -1; a <= c + 1; a++, o++) { const e = a < 0 || b < 0 || a > c || b > c, i = t.i + Math.min(c, Math.max(0, a)) * s, j = t.j + Math.min(c, Math.max(0, b)) * s, k = j * n + i; P[o * 3] = i * CELL - half; P[o * 3 + 1] = (l ? this.bed(i, j, s) : h[k]) - (e ? 4 + s * 4 : 0); P[o * 3 + 2] = j * CELL - half; N.set(this.N.subarray(k * 3, k * 3 + 3), o * 3); A[o] = this.wet[k]; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('wet', new THREE.BufferAttribute(A, 1)); g.setIndex(this.index[l]); g.computeBoundingSphere(); return (t.geo[l] = g);
  }
  update(eye) {
    let built = 0;
    for (const t of this.tiles) {
      const d = Math.hypot(Math.max(0, Math.abs(eye.x - t.x) - 64), Math.max(0, Math.abs(eye.z - t.z) - 64), eye.y - heightAt(this.map, eye.x, eye.z)); let l = 0; const most = t.wet ? 1 : 3; while (l < most && d > FAR[l] * (t.lod >= 0 && t.lod <= l ? 1.08 : 1)) l++;
      if (l === t.lod || (t.mesh && !t.geo[l] && built >= 2)) continue; if (!t.geo[l]) built++;   // (a few new ones a frame: no hitch)
      if (!t.mesh) { t.mesh = new THREE.Mesh(this.geometry(t, l), this.mat); t.mesh.receiveShadow = true; this.group.add(t.mesh); } else t.mesh.geometry = this.geometry(t, l);
      t.lod = l; t.mesh.castShadow = l === 0;
    }
  }
  changed(x, z, r) {   // the land was sculpted here
    const { half, n } = this.map, c = (v) => Math.round((v + half) / CELL), g = Math.ceil(r / CELL) + 6; this.shade(c(x) - g, c(z) - g, c(x) + g, c(z) + g);
    for (const t of this.tiles) if (t.i <= c(x) + g && t.i + TILE >= c(x) - g && t.j <= c(z) + g && t.j + TILE >= c(z) - g) { t.geo.forEach((q) => q?.dispose()); t.geo = []; if (t.mesh) t.mesh.geometry = this.geometry(t, t.lod); }
  }
  clear() { for (const t of this.tiles || []) t.geo.forEach((q) => q?.dispose()); this.far?.geometry.dispose(); this.group.clear(); }
}
function tileIndex(c) { const W = c + 3, I = []; for (let b = 0; b < W - 1; b++) for (let a = 0; a < W - 1; a++) { const k = b * W + a; I.push(k, k + W, k + 1, k + 1, k + W, k + W + 1); } return new THREE.BufferAttribute(new Uint16Array(I), 1); }
// the land carries on past the edge, mirrored and coarse, so the map has no visible end
function farLand(map) {
  const S = 16, H = map.half, E = H * 2.6, c = Math.round(E * 2 / S), P = [], A = [], I = [], fold = (v) => { v = Math.abs(((v + H) % (4 * H) + 4 * H) % (4 * H)); return (v > 2 * H ? 4 * H - v : v) - H; };
  for (let j = 0; j <= c; j++) for (let i = 0; i <= c; i++) { const x = i * S - E, z = j * S - E, out = Math.max(Math.abs(x), Math.abs(z)) - H; P.push(x, heightAt(map, fold(x), fold(z)) * (1 + Math.max(0, out) / H * 0.25) - (out < 0 ? 7 : out < 1 ? 0.6 : 0), z); A.push(4); }
  for (let j = 0; j < c; j++) for (let i = 0; i < c; i++) { const x = (i + 0.5) * S - E, z = (j + 0.5) * S - E; if (Math.abs(x) < H - S && Math.abs(z) < H - S) continue; const k = j * (c + 1) + i; I.push(k, k + c + 1, k + 1, k + 1, k + c + 1, k + c + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('wet', new THREE.Float32BufferAttribute(A, 1)); g.setIndex(I); g.computeVertexNormals(); return g;
}

// ---- sky: also what water mirrors ----
const SKY = `
vec3 skyAt(vec3 d, vec3 sun, float time){
  float y = max(d.y, 0.), s = max(dot(d, sun), 0.); vec3 c = mix(glow(d), vec3(.085, .235, .56), 1. - exp(-y * 3.4)) + vec3(1., .8, .54) * (pow(s, 60.) * .3 + pow(s, 7.) * .1);
  if (d.y > .015) { vec2 p = d.xz / (d.y + .12) * 1.5 + time * .004; float q = fb(p) * .65 + fb(p * 2.7 + 4.) * .35, k = smoothstep(.5, .74, q) * smoothstep(.015, .2, d.y); c = mix(c, mix(vec3(.98, .97, .95), vec3(.66, .71, .78), smoothstep(.6, .95, q)) * (.92 + .3 * pow(s, 6.)), k * .85); }
  return c;
}`;
// ---- water: one mesh over every wet cell, at each lake's and river's own height ----
// It mirrors the sky and the mountains, which it finds by stepping along the reflected ray over a small copy of the
// map's heights: far cheaper than drawing the scene twice. Where a river runs down a cliff it breaks up and turns white.
const WATER_VS = `attribute float depth; attribute vec2 flow; attribute float fall; varying float vD; varying float vFall; varying vec2 vF; varying vec3 vW;
void main(){ vD = depth; vF = flow; vFall = fall; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const WATER_FS = `uniform float time, thick; uniform vec3 sun; uniform highp sampler2D coarse; uniform vec2 span; varying float vD; varying float vFall; varying vec2 vF; varying vec3 vW;${NOISE}${NATURE}${HAZE}${SHADED}${SKY}${RING_GLSL}
vec2 grad(vec2 p){ float e = .12, a = fb(p); return vec2(fb(p + vec2(e, 0.)) - a, fb(p + vec2(0., e)) - a) / e; }
vec4 landAt(vec2 p){ return textureLod(coarse, (p + span.x) * span.y, 0.); }
// what a ray from the water meets: the land's colour, and how surely (0: only sky)
vec4 mirrored(vec3 o, vec3 d){
  float t = 2.5, was = 0., close = 1., a = 1.; vec4 L; bool hit = false; float best = 2.5;
  for (int i = 0; i < 26; i++) { vec3 p = o + d * t; if (p.y > 230.) break; L = landAt(p.xz); if (p.y < L.x) { hit = true; break; } float c = (p.y - L.x) / t; if (c < close) { close = c; best = t; } was = t; t *= 1.25; }
  if (!hit) { a = 1. - smoothstep(0., .035, close); if (a <= 0.) return vec4(0.); t = best; }   // (a near miss counts a little, so outlines are soft)
  else for (int i = 0; i < 5; i++) { float m = (was + t) * .5; vec3 p = o + d * m; if (p.y < landAt(p.xz).x) t = m; else was = m; }
  vec3 p = o + d * t; L = landAt(p.xz); vec3 n = normalize(vec3(L.y, sqrt(max(.02, 1. - L.y * L.y - L.z * L.z)), L.z)); float slope = 1. - n.y, big = fb(p.xz * .021), alt = p.y + (big - .5) * 46.;
  vec3 c = mix(meadow(big, .5), vec3(.29, .265, .23), max(smoothstep(62., 98., alt), smoothstep(.13, .24, slope))); c = mix(c, vec3(.27, .255, .235), smoothstep(.22, .36, slope)); c = mix(c, vec3(.86, .89, .94), smoothstep(104., 128., alt) * (1. - smoothstep(.3, .52, slope)));
  c = mix(vec3(.36, .31, .22), c, max(smoothstep(.35, 1.1, L.w), smoothstep(.15, .35, slope)));
  vec2 l = lightAt(p.xz); c *= vec3(1.3, 1.08, .8) * max(dot(n, sun), 0.) * l.x + vec3(.24, .33, .46) * l.y; return vec4(haze(c, p - o, thick), a);
}
void main(){
  vec3 V = cameraPosition - vW; float dist = length(V); V /= dist; float sp = length(vF); vec2 dir = sp > .01 ? vF / sp : vec2(0.); float white = smoothstep(.12, .55, vFall);
  // ripples: carried along with the flow, in two layers that take turns so the pattern never stretches
  vec2 drift = sp > .01 ? vF * (1.6 + white * 2.5) : vec2(.22, .13); float t0 = fract(time * .35), t1 = fract(time * .35 + .5), k = abs(t0 * 2. - 1.);
  vec2 g = mix(grad(vW.xz * .55 - drift * t0 * 1.6), grad(vW.xz * .55 - drift * t1 * 1.6 + 5.3), k) * (.07 + .16 * min(sp, 1.)) + grad(vW.xz * 1.9 + time * vec2(.35, -.22)) * .03 + grad(vW.xz * 5.3 - time * vec2(.5, .31)) * .012 * (1. - smoothstep(8., 40., dist)); g *= 1. / (1. + dist * .025);
  g += ringAt(vW.xz, time);
  vec3 N = normalize(vec3(dir.x * vFall - g.x, 1., dir.y * vFall - g.y)), R = reflect(-V, N); R.y = abs(R.y) + .002; R = normalize(R);
  float F = .02 + .98 * pow(1. - max(dot(N, V), 0.), 5.); F = mix(F, F * .35, white);
  vec3 sky = skyAt(R, sun, time); if (white < .95) { vec4 m = mirrored(vW + vec3(0., .05, 0.), R); sky = mix(sky, m.rgb, m.a); }
  float path = max(vD, 0.) / max(.3, V.y); vec2 light = lightAt(vW.xz); vec3 body = mix(vec3(.085, .135, .095), vec3(.010, .042, .05), 1. - exp(-path * .55)) * (.45 + .55 * light.x);
  vec3 col = mix(body, sky, F) + vec3(1., .93, .8) * pow(max(dot(normalize(R + vec3(grad(vW.xz * 7. + time * .6), 0.).xzy * .05), sun), 0.), 900.) * 6. * (1. - white) * light.x;
  // foam: streaks where it runs fast, a broken edge that laps at a still shore
  float nearby = 1. - smoothstep(60., 260., dist), s = 0., fine = .5;
  if (sp > .3) { s = 0.; fine = 0.; for (int i = 0; i < 5; i++) { vec2 q = vW.xz * 2.3 + dir * float(i) * mix(.4, .62, white), u = q * 2.7; s += mix(vn(q - drift * t0 * 5.), vn(q - drift * t1 * 5. + 9.), k) * .2; fine += mix(vn(u - drift * t0 * 13.), vn(u - drift * t1 * 13. + 5.), k) * .2; } }
  float streak = s * .55 + fine * .45, run = smoothstep(.02, .3, vFall), fast = smoothstep(.57, .72, streak + run * .1 - vD * .02) * run, lap = vD + (fb(vW.xz * 1.6 + time * .12) - .5) * .16, edge = (1. - smoothstep(.0, .11, lap)) * .4 + smoothstep(.6, 1., sin(lap * 26. + time * 1.1 + fb(vW.xz * .5) * 9.)) * (1. - smoothstep(.05, .32, lap)) * .22 * nearby;
  float foam = clamp(max(mix(fast * .6, .72 + .5 * (streak - .3), white), edge), 0., .97); vec3 froth = mix(vec3(.74, .8, .82), mix(vec3(.36, .47, .53), vec3(.86, .9, .92), smoothstep(.34, .62, streak)), white) * (.42 + .55 * max(dot(normalize(vec3(dir.x * vFall, 1., dir.y * vFall)), sun), 0.) * light.x); col = mix(col, froth, foam);
  float a = mix(1. - exp(-path * 1.15), 1., F); a = max(a, foam) * smoothstep(0., mix(.05, .55, white), vD + (streak - .5) * white * .9);
  gl_FragColor = vec4(haze(col, vW - cameraPosition, thick), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
export class Water {
  constructor(map, land) { this.land = land; this.mat = new THREE.ShaderMaterial({ vertexShader: WATER_VS, fragmentShader: WATER_FS, transparent: true, depthWrite: false, uniforms: { ...SHADE, coarse: land.coarse, span: land.span, rings: { value: Array.from({ length: 12 }, () => new THREE.Vector4(0, 0, -99, 0)) }, ringing: { value: 0 }, time: { value: 0 }, sun: { value: SUN }, thick: { value: 0.001 } } }); this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.setMap(map); }
  setMap(map) {
    this.land.textures(); this.falls = []; const { n, h, w, half } = map, id = new Int32Array(n * n).fill(-1), P = [], D = [], F = [], S = [], I = [];
    const lv = (i, j) => (i < 0 || j < 0 || i >= n || j >= n ? DRY : w[j * n + i]);
    const vert = (i, j) => {
      const k = j * n + i; if (id[k] >= 0) return id[k]; const y = w[k]; let gx = 0, gz = 0;
      for (const s of [3, 6]) { const a = lv(i - s, j), b = lv(i + s, j), c = lv(i, j - s), d = lv(i, j + s); gx += ((a > DRY ? a : y) - (b > DRY ? b : y)) / s; gz += ((c > DRY ? c : y) - (d > DRY ? d : y)) / s; }
      const l = Math.hypot(gx, gz), sp = l < 0.004 ? 0 : Math.min(1.3, 0.35 + l * 5); P.push(i * CELL - half, y, j * CELL - half); D.push(y - h[k]); F.push(l ? gx / l * sp : 0, l ? gz / l * sp : 0); S.push(Math.min(2, l / 8)); if (l > 1) this.falls.push({ x: i * CELL - half, y, z: j * CELL - half, dx: gx / l, dz: gz / l, fall: l / 8, depth: y - h[k] }); return (id[k] = P.length / 3 - 1);
    };
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const q = [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]]; if (q.some(([a, b]) => w[b * n + a] <= DRY) || q.every(([a, b]) => w[b * n + a] < h[b * n + a])) continue; const [a, b, c, d] = q.map((v) => vert(...v)); I.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('depth', new THREE.Float32BufferAttribute(D, 1)); g.setAttribute('flow', new THREE.Float32BufferAttribute(F, 2)); g.setAttribute('fall', new THREE.Float32BufferAttribute(S, 1)); g.setIndex(I); this.mesh.geometry.dispose(); this.mesh.geometry = g; this.mesh.visible = I.length > 0;
  }
}

function makeSky() {
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { ...RANDOM, sun: { value: SUN }, time: { value: 0 } }, vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position.z = gl_Position.w * .99999; }',
    fragmentShader: `uniform vec3 sun; uniform float time; varying vec3 vP;${NOISE}${HAZE}${SKY}
    void main(){ vec3 d = normalize(vP), c = skyAt(d, sun, time) + vec3(1., .82, .58) * pow(max(dot(d, sun), 0.), 1600.) * 14.;
      gl_FragColor = vec4(c, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` });
  const s = new THREE.Mesh(new THREE.IcosahedronGeometry(10, 4), m); s.frustumCulled = false; s.renderOrder = -1; return s;
}

// ---- the test course ----
function makeCourse(c) {
  const g = new THREE.Group(); g.position.set(c.x, c.y, c.z);
  const mat = { low: 0xb08a4e, stairs: 0x8f9499, bar: 0xb8503f, other: 0x9c968a }, mats = Object.fromEntries(Object.entries(mat).map(([k, v]) => [k, lit(new THREE.MeshStandardMaterial({ color: v, roughness: 0.85 }), true)]));
  for (const f of DRAWN) {
    const geo = new THREE.BoxGeometry(f.w, 1, f.d), p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) < 0 ? f.y0 - (f.y0 ? 0 : 0.3) : p.getZ(i) < 0 ? f.h0 : f.h1); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, /vault|mantle/.test(f.name) ? mats.low : /stair/.test(f.name) ? mats.stairs : /clear/.test(f.name) ? mats.bar : mats.other); m.position.set(f.x, 0, f.z + f.d / 2); m.castShadow = m.receiveShadow = true; g.add(m);
    if (/clear/.test(f.name)) for (const s of [-1, 1]) { const q = new THREE.Mesh(new THREE.BoxGeometry(0.08, f.h0, 0.08), mats.bar); q.position.set(f.x + s * f.w / 2, f.h0 / 2, f.z + f.d / 2); q.castShadow = true; g.add(q); }
  }
  for (const [text, x, z] of LABELS) {
    const c2 = document.createElement('canvas'); c2.width = 512; c2.height = 64; const q = c2.getContext('2d'); q.font = '600 34px system-ui'; q.textAlign = 'center'; q.fillStyle = 'rgba(16,20,18,.72)'; const w = q.measureText(text).width + 40; q.fillRect(256 - w / 2, 4, w, 54); q.fillStyle = '#f4efe2'; q.fillText(text, 256, 43);
    const t = new THREE.CanvasTexture(c2); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true })); s.scale.set(2.8, 0.35, 1); s.position.set(x, 2.3, z); g.add(s);
  }
  return g;
}

export class World {
  constructor(map, { shadow = 2048, reach = 42, grass = true } = {}) {
    this.scene = new THREE.Scene(); this.scene.fog = new THREE.FogExp2(0xffffff, 0.00055); this.reach = reach;
    this.sun = new THREE.DirectionalLight(0xffe6c0, 4.3); this.sun.castShadow = true; this.sun.shadow.mapSize.set(shadow, shadow); this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.04; Object.assign(this.sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 260 });
    this.sky = makeSky(); this.scene.add(this.sun, this.sun.target, new THREE.HemisphereLight(0xa9caf5, 0x6f6650, 1.55), this.sky);
    this.land = new Land(map); this.water = new Water(map, this.land); this.scene.add(this.land.group, this.water.mesh); this.spray = new Spray(this.water); this.scene.add(this.spray.group); this.grass = grass ? new Grass() : null; if (grass) { this.scene.add(this.grass.group); this.land.cover.cover.value = 1; this.land.cover.pad = this.grass.uniforms.pad; } this.setMap(map, true);
  }
  setMap(map, first) { if (!first) { this.land.setMap(map); this.water.setMap(map); } this.map = map; this.spray.setMap(map); this.grass?.setMap(map, this.land); if (this.course) this.scene.remove(this.course); this.course = map.meta.course ? makeCourse(map.meta.course) : null; if (this.course) this.scene.add(this.course); }
  // bodies: who stands in the grass
  update(camera, focus, time, bodies = [focus]) {
    this.spray.update(time, bodies, camera.position);
    this.grass?.update(camera, time, bodies);
    this.land.update(camera.position); this.water.mat.uniforms.thick.value = this.scene.fog.density; this.water.mat.uniforms.time.value = this.sky.material.uniforms.time.value = SHADE.clock.value = time;
    const s = this.reach * 2 / this.sun.shadow.mapSize.x * 4, x = Math.round(focus.x / s) * s, z = Math.round(focus.z / s) * s, y = Math.round(focus.y / s) * s;   // (moved in whole steps: still shadows don't crawl)
    this.sun.target.position.set(x, y, z); this.sun.position.set(x, y, z).addScaledVector(SUN, 130);
  }
}
