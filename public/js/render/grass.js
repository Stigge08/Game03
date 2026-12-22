// Grass: blades standing on the land round the camera, made by the graphics chip. A patch is one cell of the map (2 m).
// Every patch has the same list of blades, turned and varied by where it is; one draw call per level of detail draws all
// the patches in view. Further out there are fewer, wider blades, so the ground stays as full, until they sink into the
// land, which is painted the same colour (both use NATURE).
import * as THREE from 'three';
import { CELL } from '/shared/terrain.js';
import { PAD } from '/shared/course.js';

// noise, and what the land is like at a place. Shared by the land's material and the grass's: they must agree.
// The random numbers lie in a texture: one look-up a time instead of four sums, which halves the cost of the land.
const RAND = 256;
function randoms() { let s = 1234567; const v = new Uint16Array(RAND * RAND); for (let i = 0; i < v.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; v[i] = THREE.DataUtils.toHalfFloat(((s ^ (s >>> 15)) >>> 0) / 4294967296); } const t = new THREE.DataTexture(v, RAND, RAND, THREE.RedFormat, THREE.HalfFloatType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; }
export const RANDOM = { randoms: { value: randoms() } };   // (goes with NOISE: add it to the uniforms)
export const NOISE = `
uniform highp sampler2D randoms;
float h21(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return textureLod(randoms, (i + f + .5) / 256., 0.).r; }
float fb(vec2 p){ return vn(p) * .55 + vn(p * 2.13 + 7.) * .28 + vn(p * 4.41 + 3.) * .17; }`;
export const NATURE = `
vec3 meadow(float big, float mid){ vec3 c = mix(vec3(.075, .118, .032), vec3(.165, .185, .062), big * .7 + mid * .45 - .1); return mix(c, vec3(.25, .215, .105), smoothstep(.55, .8, big + mid * .25 - .08) * .6); }
float grows(float y, float slope, float wet, float big, float mid){ float alt = y + (big - .5) * 46. + (mid - .5) * 14.; return (1. - smoothstep(56., 84., alt)) * (1. - smoothstep(.12, .2, slope + (mid - .5) * .12)) * smoothstep(.55, 1.2, wet + (mid - .5) * .9); }`;

// blades: how many of a patch's list are drawn, out to `to` metres; seg: pieces along a blade
const LEVELS = [{ to: 7, blades: 1400, seg: 3 }, { to: 15, blades: 560, seg: 2 }, { to: 32, blades: 170, seg: 1 }, { to: 70, blades: 40, seg: 1 }], END = LEVELS[LEVELS.length - 1].to, BENT = 8;

function patch({ blades, seg }) {   // (an even spread that stays even when only the first part of the list is used)
  const V = seg * 2 + 1, P = new Float32Array(blades * V * 3), R = new Float32Array(blades * V * 3), I = [];
  for (let b = 0; b < blades; b++) {
    const x = (0.5 + b * 0.7548776662) % 1, z = (0.5 + b * 0.5698402910) % 1;
    for (let v = 0; v < V; v++) { const k = b * V + v; P.set([v === V - 1 ? 0 : v % 2 ? 1 : -1, Math.floor(v / 2) / seg, 0], k * 3); R.set([x, z, b], k * 3); }
    for (let s = 0; s < seg; s++) { const k = b * V + s * 2; I.push(k, k + 1, k + 2); if (s < seg - 1) I.push(k + 1, k + 3, k + 2); }
  }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(R, 3));   // (its place in the patch and its number; under this name, or Three.js shades it flat)
  g.setIndex(I); return g;
}
const many = LEVELS.slice(0, -1).map((l, i) => `d < ${l.to.toFixed(1)} ? mix(${l.blades}., ${LEVELS[i + 1].blades}., smoothstep(${(i ? LEVELS[i - 1].to : l.to * 0.4).toFixed(1)}, ${l.to.toFixed(1)}, d)) : `).join('');
const PLACE = `
  ivec2 at = ivec2(cell); float q = h21(cell * .37 + .5), b = normal.z, t = position.y; vec2 r = normal.xy; r = q < .25 ? r : q < .5 ? vec2(r.y, 1. - r.x) : q < .75 ? 1. - r : vec2(1. - r.y, r.x);
  vec4 A = texelFetch(land, at, 0), B = texelFetch(land, at + ivec2(1, 0), 0), C = texelFetch(land, at + ivec2(0, 1), 0), D = texelFetch(land, at + 1, 0), L = r.x + r.y <= 1. ? A + (B - A) * r.x + (C - A) * r.y : D + (C - D) * (1. - r.x) + (B - D) * (1. - r.y);
  vec3 g = vec3((cell.x + r.x) * ${CELL}. - reach, L.x, (cell.y + r.y) * ${CELL}. - reach), up = normalize(vec3(L.y, sqrt(max(.01, 1. - L.y * L.y - L.z * L.z)), L.z));
  float s1 = h21(vec2(b * .0137 + q * 17., b * .0071 + q * 31.)), s2 = h21(vec2(b * .0113 + q * 5., b * .0191 + 3.)), s3 = h21(vec2(b * .0231 + 9., b * .0053 + q * 23.));
  float big = fb(g.xz * .021), mid = fb(g.xz * .19), tuft = vn(g.xz * 1.3), d = distance(cameraPosition.xz, g.xz), amount = grows(g.y, 1. - up.y, L.w, big, mid);
  vec2 off = max(max(pad.xy - g.xz, g.xz - pad.zw), 0.); amount *= smoothstep(.1, .9, length(off));
  float n = ${many}${LEVELS[LEVELS.length - 1].blades}., keep = clamp((n - b) / (n * .15), 0., 1.) * step(s3, amount * 1.05);
  float tall = mix(.17, .42, smoothstep(.2, .8, tuft * .6 + mid * .5)) * (.6 + .75 * s1) * (.45 + .55 * amount) * keep * (1. - smoothstep(${(END * 0.6).toFixed(1)}, ${END.toFixed(1)}, d)) * smoothstep(.35, 1.1, distance(cameraPosition, g));
  float turn = s2 * 6.2832; vec2 lean = vec2(sin(turn), cos(turn)) * (.2 + .55 * s3), side = vec2(lean.y, -lean.x) / length(lean), see = normalize(cameraPosition.xz - g.xz + 1e-4); see = vec2(-see.y, see.x); side = normalize(mix(side, see * (dot(side, see) < 0. ? -1. : 1.), .45));
  float gust = vn(g.xz * .075 - vec2(.83, .55) * time * .5) * .7 + vn(g.xz * .31 - vec2(.83, .55) * time * 1.3) * .3; vec2 blow = vec2(.83, .55) * (.08 + gust * gust * 1.1) + side * sin(time * (2.6 + s1 * 2.4) + s2 * 25.) * .07 * (.4 + gust);
  for (int i = 0; i < ${BENT}; i++) { vec2 v = g.xz - bent[i].xz; float l = length(v), p = (1. - smoothstep(.12, .55, l)) * (1. - smoothstep(.3, .8, abs(g.y - bent[i].y))); blow += v / max(l, .05) * p * 1.3; tall *= 1. - .6 * p; }
  lean += blow; float far = length(lean); lean *= min(1., 1.25 / max(far, .01)); far = min(far, 1.25);
  float wide = max(.0065 * (.75 + .5 * s2) * pow(${LEVELS[0].blades}. / n, .62), d * .00055) * mix(1., .62, t) * step(.001, tall);
  vec3 placed = g + vec3(lean.x * t * t * tall, tall * t * (1. - .28 * far * t) - .02, lean.y * t * t * tall) + vec3(side.x, 0., side.y) * position.x * wide;
  vec3 objectNormal = normalize(up + vec3(side.x, 0., side.y) * position.x * .35 + vec3(lean.x, 0., lean.y) * .3 * t);
  float fine = fb(g.xz * 1.7), flat_ = smoothstep(18., ${(END * 0.75).toFixed(1)}, d); vec3 col = meadow(big, mid) * (.78 + .45 * fine); col = mix(col, vec3(.27, .235, .11), step(.9, s1) * .55); col *= mix(vec3(1.12, 1., .8), vec3(.88, 1.02, 1.1), s2);
  vCol = col * mix(mix(.3, 1.5, t), 1.02, flat_ * .8); vUp = t;`;
const LIGHT = THREE.ShaderChunk.lights_lambert_pars_fragment.replace('float dotNL = saturate( dot( geometryNormal, directLight.direction ) );', `
  float dotNL = saturate(dot(geometryNormal, directLight.direction)); dotNL += pow(saturate(dot(-geometryViewDir, directLight.direction)), 3.) * .7 * vUp + pow(saturate(dot(geometryNormal, normalize(directLight.direction + geometryViewDir))), 24.) * .35 * vUp;`);   // (sun through the blades, and a sheen on them)

function grassMaterial(uniforms) {
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform sampler2D land; uniform float time, reach; uniform vec4 pad; uniform vec3 bent[${BENT}]; attribute vec2 cell; varying vec3 vCol; varying float vUp;${NOISE}${NATURE}`)
      .replace('#include <beginnormal_vertex>', PLACE).replace('#include <begin_vertex>', 'vec3 transformed = placed;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCol; varying float vUp;').replace('#include <color_fragment>', 'diffuseColor.rgb = vCol;')
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal), nonPerturbedNormal = normal;').replace('#include <lights_lambert_pars_fragment>', LIGHT);
  };
  return m;
}

const box = new THREE.Box3(), frustum = new THREE.Frustum(), M = new THREE.Matrix4();
export class Grass {
  constructor() {
    this.group = new THREE.Group(); this.uniforms = { ...RANDOM, land: { value: null }, time: { value: 0 }, reach: { value: 0 }, pad: { value: new THREE.Vector4(1e6, 1e6, 1e6, 1e6) }, bent: { value: Array.from({ length: BENT }, () => new THREE.Vector3(0, -1e4, 0)) } }; const mat = grassMaterial(this.uniforms); 
    this.levels = LEVELS.map((l) => { const g = patch(l), size = Math.ceil(Math.PI * (l.to / CELL + 2) ** 2), cell = new THREE.InstancedBufferAttribute(new Float32Array(size * 2), 2).setUsage(THREE.DynamicDrawUsage); g.setAttribute('cell', cell); g.instanceCount = 0; const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.receiveShadow = true; this.group.add(mesh); return { to: l.to, size, cell, mesh, count: 0 }; });
  }
  // land: the Land with this map's normals and wetness
  setMap(map, land) {
    const { n, h, half } = map, T = new Float32Array(n * n * 4), G = (this.grows = new Uint8Array(n * n)), c = map.meta.course; this.map = map;
    for (let k = 0; k < n * n; k++) { T[k * 4] = h[k]; T[k * 4 + 1] = land.N[k * 3]; T[k * 4 + 2] = land.N[k * 3 + 2]; T[k * 4 + 3] = land.wet[k]; G[k] = land.N[k * 3 + 1] > 0.72 && land.wet[k] > 0 && h[k] < 116 ? 1 : 0; }
    const t = new THREE.DataTexture(T, n, n, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; this.uniforms.land.value?.dispose(); this.uniforms.land.value = t; this.uniforms.reach.value = half;
    if (c) this.uniforms.pad.value.set(c.x + PAD.x0, c.z + PAD.z0, c.x + PAD.x1, c.z + PAD.z1); else this.uniforms.pad.value.set(1e6, 1e6, 1e6, 1e6);
  }
  // bodies: [{ x, y, z }] whoever stands in it; the nearest few press it down
  update(camera, time, bodies) {
    const { n, h, half } = this.map, e = camera.position, G = this.grows, L = this.levels; this.uniforms.time.value = time;
    const near = bodies.map((p) => ({ p, d: (p.x - e.x) ** 2 + (p.z - e.z) ** 2 })).sort((a, b) => a.d - b.d); this.uniforms.bent.value.forEach((v, i) => { const p = near[i]?.p; if (p) v.set(p.x, p.y, p.z); else v.set(0, -1e4, 0); });
    camera.updateMatrixWorld(); frustum.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); for (const l of L) l.count = 0;
    const lo = (v) => Math.max(0, Math.floor((v - END + half) / CELL)), hi = (v) => Math.min(n - 2, Math.floor((v + END + half) / CELL));
    for (let j = lo(e.z), j1 = hi(e.z); j <= j1; j++) for (let i = lo(e.x), i1 = hi(e.x); i <= i1; i++) {
      const k = j * n + i; if (!(G[k] | G[k + 1] | G[k + n] | G[k + n + 1])) continue;
      const x = i * CELL - half, z = j * CELL - half, dx = Math.max(x - e.x, 0, e.x - x - CELL), dz = Math.max(z - e.z, 0, e.z - z - CELL), d = Math.sqrt(dx * dx + dz * dz); if (d >= END) continue;
      const a = h[k], b = h[k + 1], c = h[k + n], f = h[k + n + 1]; box.min.set(x - 0.4, Math.min(a, b, c, f), z - 0.4); box.max.set(x + CELL + 0.4, Math.max(a, b, c, f) + 0.6, z + CELL + 0.4); if (!frustum.intersectsBox(box)) continue;
      let q = 0; while (d >= L[q].to) q++; const l = L[q]; if (l.count < l.size) { l.cell.array[l.count * 2] = i; l.cell.array[l.count++ * 2 + 1] = j; }
    }
    for (const l of L) { l.mesh.geometry.instanceCount = l.count; l.mesh.visible = l.count > 0; if (l.count) { l.cell.clearUpdateRanges(); l.cell.addUpdateRange(0, l.count * 2); l.cell.needsUpdate = true; } }
  }
}
