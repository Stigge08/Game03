import { advanceFall } from './falling.js';
// The woods, drawn: every tree stands where shared/trees.js planted it. Near ones are models at three levels of detail,
// one draw call for all of a kind; further off each is a flat card that turns to the eye and shows one of eight pictures
// of the tree. Between two levels a tree melts from one into the other, dot by dot, so nothing pops. All the cards of the
// map lie on the graphics chip once and for all, and it works out itself which to show. What woods do to the ground
// (needles in place of grass, and shade beyond the reach of the real shadows) is in SHADE.woods, see light.js.
// The leaf, bark and card shaders follow the workbench's reference (its workbench/src/env.ts).
import { aground } from '../../../shared/roads.js';
import * as THREE from 'three';
import { heightAt } from '/shared/terrain.js';
import { KINDS, fellTo } from '/shared/trees.js';
import { edgeAt, mirrors, wraps } from './edge.js';
import { json, models } from './load.js';
import { Q } from './quality.js';
import { SHADE, lit } from './light.js';
import { NOISE, RANDOM } from './noise.js';

const DIR = '/assets/trees/spruce/';
// how far each level is drawn, at the normal view (metres); BAND: over how many it melts into the next; ROOM: how many at most of a kind
export const FAR = [15, 38, 78], BAND = [3, 6, 12]; const ROOM = [90, 260, 900], SHADE_ROOM = 420, OUT = 520;

const COMMON = `attribute vec4 tree, look, fall; uniform vec3 eye; uniform float zoom; uniform vec4 span; varying vec2 vMelt; varying vec3 vTree;
vec3 turned(vec3 v){ return vec3(v.x * look.y + v.z * look.x, v.y, v.z * look.y - v.x * look.x); }
// tipped over (fall: which way, how far, how steep the ground runs that way): it snaps above the root and hangs on to the stump
vec3 tipped(vec3 v, float bend){ if (fall.z == 0.) return v; float a = fall.z * bend, on = dot(v.xz, fall.xy); return vec3(v.x, 0., v.z) + vec3(fall.x, 0., fall.y) * (on * cos(a) + v.y * sin(a) - on) + vec3(0., v.y * cos(a) - on * sin(a), 0.); }
void melt(){ float d = length(vec3(tree.x, tree.y + 4. * tree.w, tree.z) - eye) * zoom; vMelt = clamp((span.xz - d) / max(span.yw, .001), 0., 1.); if (span.x <= 0.) vMelt.x = 0.; if (fall.z != 0. && span.z > 70.) vMelt.y = 1.; vTree = look.zww; }`;
// (branches under a lying trunk are pressed flat on the ground)
const PLACE = 'vec3 transformed = turned(position) * tree.w; if (fall.z != 0.) { vec3 hinge = vec3(0., .4 * tree.w, 0.); transformed = tipped(transformed - hinge, smoothstep(.1, .7, position.y)) + hinge; float ground = dot(transformed.xz, fall.xy) * fall.w + .03; if (position.y > .7 && transformed.y < ground) transformed.y = ground + .06 * fract(position.x * 7.3 + position.z * 3.1); } transformed += tree.xyz;';
const SWAY = `
  { vec2 at = tree.xz; float gust = vn(at * .021 - blown * .11) * .75 + vn(at * .09 - blown * .3) * .25, push = (.05 + gale * .35 + gust * gust * (.12 + gale * 1.3)) * (1. - min(1., abs(fall.z))), ph = _wind.a * 6.283 + look.w * 6.283, slow = sin(clock * (1.1 + .5 * look.w) + look.w * 40. + at.x * .1);
    transformed.xz += vec2(.83, .55) * _wind.r * _wind.r * tree.w * push * (.62 + .3 * slow); transformed.y += _wind.g * (.018 + .11 * push) * sin(clock * (1.5 + gale) + ph); transformed += _wind.b * (.004 + .02 * push) * sin(clock * 6.1 + ph * 3. + position.zxy * 5.); }`;
// a dot of the picture belongs to one of the two levels that a melting tree is drawn in
const MELT = `{ float dots = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); if (dots >= vMelt.y || dots < vMelt.x) discard; }`;
const EDGE = 'diffuseColor.a = clamp((diffuseColor.a - .5) / clamp(fwidth(diffuseColor.a), .001, .15) + .5, 0., 1.); if (diffuseColor.a < .05) discard;';
// On a single-sample canvas, use the midpoint of the same coverage ramp.
const edgeOf = (m) => m.alphaToCoverage ? EDGE : 'if (diffuseColor.a < .5) discard;';
const TINT = 'diffuseColor.rgb *= mix(vec3(.8, .92, .88), vec3(1.2, 1.08, .8), max(vTree.x, 0.)) * (.86 + .28 * vTree.y); diffuseColor.rgb *= mix(vec3(1.), vec3(.86, .88, .95), season.y); diffuseColor.rgb = mix(diffuseColor.rgb, dot(diffuseColor.rgb, vec3(.3, .6, .1)) * mix(vec3(3.6, 2., .34), vec3(3.3, 1.15, .22), fract(vTree.y * 7.3)), season.x * smoothstep(.36, .44, vTree.y) * (1. - max(-vTree.x, 0.)));';   // (autumn: more than half of them turn gold or rust, as larches do)
// burnt (look.z under 0: how much): black, and most needles gone
const BURNT = 'if (vTree.x < 0.) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.011, .01, .0095), -vTree.x);';
// (eaten away in patches with ragged edges, which glow while it burns: between 0 and 1)
const BARE = (uv, n, out) => `if (vTree.x < 0.) { float gone = -vTree.x * ${out}, left = patchy(${uv} * ${n} + vTree.y * 9.) * .65 + patchy(${uv} * ${n} * 2.7) * .35; if (left < gone) discard;
  totalEmissiveRadiance += vec3(.8, .11, .006) * (1. - smoothstep(0., .07, left - gone)) * smoothstep(0., .1, -vTree.x) * (1. - smoothstep(.9, 1., -vTree.x)); }`;
const PATCHY = `float dice(vec2 p){ return fract(sin(dot(p, vec2(12.99, 78.23))) * 4375.5); }
float patchy(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(dice(i), dice(i + vec2(1., 0.)), f.x), mix(dice(i + vec2(0., 1.)), dice(i + 1.), f.x), f.y); }`;
const SNOW = 'float white = smoothstep(-.1, .75, dot(normal, viewMatrix[1].xyz)) * smoothstep(.05, .6, lying) * (.6 + .4 * fract(vTree.y * 5.)) * smoothstep(.004, .05, diffuseColor.g); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.36, .41, .56), white * .8);\n#include <lights_lambert_fragment>';
const THROUGH = 'float through = pow(clamp(dot(geometryViewDir, -directionalLights[0].direction) * .5 + .5, 0., 1.), 5.); reflectedLight.directDiffuse += directionalLights[0].color * lightHere.x * diffuseColor.rgb * vec3(.9, 1.05, .6) * through * .1;';

// gives: needles right before the camera give way
export function dress(m, uniforms, span, leaves, gives = true) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, RANDOM, uniforms, { span: { value: span } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 _wind;${NOISE}\n${COMMON}`).replace('#include <beginnormal_vertex>', 'vec3 objectNormal = tipped(turned(normal), smoothstep(.1, .7, position.y));').replace('#include <begin_vertex>', `${PLACE} melt();${SWAY}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vMelt; varying vec3 vTree; uniform vec3 eye;${PATCHY}`)
      .replace('#include <alphatest_fragment>', leaves ? `${MELT}\n${edgeOf(m)} ${gives ? 'if (vViewPosition.z < 4.2) { float dots = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); if (dots > smoothstep(3.3, 4.2, vViewPosition.z)) discard; }' : ''} ${BARE('vMapUv', 'vec2(44., 14.)', '.72')}` : MELT);   // (needles right before the camera give way)
    s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n${leaves ? TINT : ''} ${BURNT}`);
    if (leaves) s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'gl_FragColor = vec4(outgoingLight, diffuseColor.a);\n#ifdef USE_FOG\n gl_FragColor.rgb = haze(gl_FragColor.rgb, vRay, fogDensity);\n#endif')
      .replace('#include <normal_fragment_begin>', m.normalMap ? 'float faceDirection = 1.; vec3 normal = normalize(vNormal); mat3 tbn = getTangentFrame(-vViewPosition, normal, vNormalMapUv); vec3 nonPerturbedNormal = normal;' : 'float faceDirection = 1.; vec3 normal = normalize(vNormal), nonPerturbedNormal = normal;')   // (the crown's normals point outwards on both sides of a card)
      .replace('#include <lights_lambert_fragment>', SNOW)
      // beyond the real shadows a crown keeps part of the sun off itself, as the cards do
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${THROUGH}\nreflectedLight.indirectDiffuse *= vec3(2.2, 2.1, 1.4); { vec2 off = abs(vRay.xz + cameraPosition.xz - shadowed.xy); reflectedLight.directDiffuse *= mix(1., mix(.25, .85, vColor.r), smoothstep(shadowed.z - 6., shadowed.z, max(off.x, off.y))); }`);
  };
  m.customProgramCacheKey = () => `tree ${leaves} ${!!m.normalMap} ${gives}`; return lit(m);
}
export function dressCard(m, uniforms, span) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms, { span: { value: span } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${COMMON}`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>\nmelt(); vec2 to = normalize(cameraPosition.xz - tree.xz + 1e-4); vec2 own = vec2(to.x * look.y - to.y * look.x, to.x * look.x + to.y * look.y); float face = mod(floor(atan(own.x, own.y) / .78539816 + .5), 8.) / 8.; vMapUv.x += face; vNormalMapUv.x += face; vAoMapUv.x += face;`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(to.x, 0., to.y);').replace('#include <begin_vertex>', `vec3 transformed = vec3(position.x * to.y, position.y, -position.x * to.x) * tree.w * step(.001, 1. - vMelt.x) + tree.xyz; { float k = position.y / 18.; transformed.xz += vec2(.83, .55) * k * k * gale * (.35 + .2 * sin(clock * 1.2 + look.w * 40.)); }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vMelt; varying vec3 vTree;${PATCHY}`)
      .replace('#include <alphatest_fragment>', `${MELT}\n${edgeOf(m)}\nfloat crown = texture2D(aoMap, vAoMapUv).r; diffuseColor.rgb *= crown; ${BARE('vec2(vMapUv.x * 8., vMapUv.y)', 'vec2(80., 170.)', 'mix(.45, 1.02, abs(fract(vMapUv.x * 8.) - .5) * 2.4)')}`).replace('#include <color_fragment>', `#include <color_fragment>\n${TINT} ${BURNT}`).replace('#include <lights_lambert_fragment>', SNOW)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>').replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\nreflectedLight.directDiffuse *= mix(.25, .85, crown); reflectedLight.indirectDiffuse *= vec3(3.2, 3.05, 2.05);\n${THROUGH}`)
      .replace('#include <opaque_fragment>', 'gl_FragColor = vec4(outgoingLight, diffuseColor.a);\n#ifdef USE_FOG\n gl_FragColor.rgb = haze(gl_FragColor.rgb, vRay, fogDensity);\n#endif');
  };
  m.customProgramCacheKey = () => 'tree card'; return lit(m);
}
export function shadowOf(leaves, map, uniforms) {
  const m = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, map: leaves ? map : null, alphaTest: leaves ? 0.5 : 0 });
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, RANDOM, uniforms, { span: { value: new THREE.Vector4() } }); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 _wind; uniform vec2 blown; uniform float clock, gale;${NOISE}\n${COMMON}`).replace('#include <begin_vertex>', `${PLACE}${SWAY}`); Object.assign(s.uniforms, { blown: SHADE.blown, clock: SHADE.clock, gale: SHADE.gale }); };
  m.customProgramCacheKey = () => `tree shadow ${leaves}`; return m;
}

let one = null;
// Beside the woods, in the same picture (the land has no room for another): how far each metre is from the edge of the nearest
// road, 6 m either way. A distance lies evenly between two points, so a road drawn from it has a smooth edge at any slant
function ways(map, W, n, C) {
  const H = map.half, R = 6; for (const r of aground(map.meta.roads, map.houses?.list)) for (let s = 1; s + 3 < r.length; s += 2) {
    const [ax, az, bx, bz] = r.slice(s, s + 4), dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz, m = r[0] + R, at = (v) => Math.min(n - 1, Math.max(0, Math.round((v + H) / C)));
    for (let j = at(Math.min(az, bz) - m); j <= at(Math.max(az, bz) + m); j++) for (let i = at(Math.min(ax, bx) - m); i <= at(Math.max(ax, bx) + m); i++) { const x = i * C - H - ax, z = j * C - H - az, t = l ? Math.min(1, Math.max(0, (x * dx + z * dz) / l)) : 0, off = Math.hypot(x - dx * t, z - dz * t) - r[0], v = 255 * (0.5 - off / (2 * R)), q = (j * n + i) * 2 + 1; if (v > W[q]) W[q] = Math.min(255, v); }
  }
}
export const loadTrees = (renderer) => (one ??= readTrees(renderer));
async function readTrees(renderer) {
  const m = await json(DIR + 'manifest.json'), g = await models(renderer).loadAsync(DIR + m.files.model), parts = (name) => { const o = []; g.scene.getObjectByName(name).traverse((q) => { if (q.isMesh) o.push(q); }); return o; };
  return { m, kinds: m.variants.map((v) => ({ lods: v.lods.map((l) => parts(l.node)), card: parts(v.impostor.node)[0] })) };
}
const frustum = new THREE.Frustum(), aside = new THREE.Frustum(), M = new THREE.Matrix4(), ball = new THREE.Sphere(), shadeBox = new THREE.Box3();
export function many(geometry, tree, look, count = 0, fall = null) { const g = new THREE.InstancedBufferGeometry(); g.index = geometry.index; for (const k in geometry.attributes) g.setAttribute(k, geometry.attributes[k]); g.setAttribute('tree', tree); g.setAttribute('look', look); if (fall) g.setAttribute('fall', fall); g.instanceCount = count; return g; }
export class Trees {
  constructor(A, shadowOnly, antialias = true) {
    this.A = A; this.group = new THREE.Group(); this.uniforms = { eye: { value: new THREE.Vector3() }, zoom: { value: 1 } }; const U = this.uniforms, mats = new Map(), list = (room) => ({ n: 0, room, tree: new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(THREE.DynamicDrawUsage), look: new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(THREE.DynamicDrawUsage), fall: new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(THREE.DynamicDrawUsage), meshes: [] });
    const material = (src, level) => { const k = `${src.name}${level}`; if (mats.has(k)) return mats.get(k); const leaves = src.name.endsWith('_leaves'), m = level || leaves ? new THREE.MeshLambertMaterial({ map: src.map, normalMap: level ? null : src.normalMap, normalScale: src.normalScale }) : src.clone(); m.vertexColors = true; m.alphaTest = 0; m.transparent = false; if (leaves) { m.alphaToCoverage = antialias; m.side = THREE.DoubleSide; } if (m.map) m.map.anisotropy = 4; dress(m, U, new THREE.Vector4(level ? FAR[level - 1] : 0, level ? BAND[level - 1] : 1, FAR[level], BAND[level]), leaves); mats.set(k, m); return m; };
    const shade = new Map(), dark = (src) => { if (!shade.has(src.name)) shade.set(src.name, shadowOf(src.name.endsWith('_leaves'), src.map, U)); return shade.get(src.name); };
    this.kinds = A.kinds.map((q) => {
      const lods = q.lods.map((parts, l) => { const to = list(ROOM[l]); to.meshes = parts.map((p) => { const o = new THREE.Mesh(many(p.geometry, to.tree, to.look, 0, to.fall), material(p.material, l)); o.receiveShadow = l < 2; o.frustumCulled = false; o.renderOrder = -12 + l * 2 + (p.material.name.endsWith('_leaves') ? 1 : 0); this.group.add(o); return o; }); return to; });   // (before the land and the grass, nearest first: what they hide is then never worked out)
      const cast = list(SHADE_ROOM); cast.meshes = q.lods[2].map((p) => { const o = new THREE.Mesh(many(p.geometry, cast.tree, cast.look, 0, cast.fall), shadowOnly); o.customDepthMaterial = dark(p.material); o.castShadow = true; o.frustumCulled = false; this.group.add(o); return o; }); return { lods, cast, card: q.card };
    });
    const c = A.kinds[0].card.material, card = new THREE.MeshLambertMaterial({ map: c.map, normalMap: c.normalMap, normalScale: c.normalScale, aoMap: c.aoMap, alphaToCoverage: antialias }); dressCard(card, U, new THREE.Vector4(FAR[2], BAND[2], 1e6, 1)); this.cards = this.kinds.map((k) => { const o = new THREE.Mesh(new THREE.BufferGeometry(), card); o.frustumCulled = false; o.renderOrder = -5; this.group.add(o); return o; });
  }
  setMap(map) {
    const T = (this.T = map.trees || { n: 0, x: [], y: [], z: [], scale: [], turn: [], kind: [] }), H = map.half, far = KINDS.map(() => ({ tree: [], look: [] })); this.map = map; this.falls = new Map(); this.burnt = new Map(); this.slot = []; this.sin = T.turn.map((t) => Math.sin(t * Math.PI * 2)); this.cos = T.turn.map((t) => Math.cos(t * Math.PI * 2));
    const add = (k, x, y, z) => { const f = far[T.kind[k]]; f.tree.push(x, y, z, T.scale[k]); f.look.push(this.sin[k], this.cos[k], T.turn[k] * 7.13 % 1, T.turn[k] * 31.7 % 1); };
    // the land goes on past the edge, mirrored (world.js, farLand): so do the woods
    const S = 16, E = H * 2.6, high = (i, j) => { const x = i * S - E, z = j * S - E; return edgeAt(map, x, z); };
    for (let k = 0; k < T.n; k++) { const x = T.x[k], z = T.z[k]; this.slot[k] = far[T.kind[k]].tree.length + 3; add(k, x, T.y[k], z); for (const X of [x, 2 * H - x, -2 * H - x]) for (const Z of [z, 2 * H - z, -2 * H - z]) { if ((X === x && Z === z) || Math.max(Math.abs(X), Math.abs(Z)) > H + OUT || (X !== x && !mirrors(map, X > 0 ? 1 : 2)) || (Z !== z && !mirrors(map, Z > 0 ? 4 : 8))) continue; const i = Math.floor((X + E) / S), j = Math.floor((Z + E) / S), u = (X + E) / S - i, v = (Z + E) / S - j; add(k, X, (high(i, j) * (1 - u) + high(i + 1, j) * u) * (1 - v) + (high(i, j + 1) * (1 - u) + high(i + 1, j + 1) * u) * v - 0.6, Z); } }
    this.cards.forEach((o, i) => { o.geometry.dispose(); o.geometry = many(this.kinds[i].card.geometry, new THREE.InstancedBufferAttribute(new Float32Array(far[i].tree), 4), new THREE.InstancedBufferAttribute(new Float32Array(far[i].look), 4), far[i].tree.length / 4); o.visible = far[i].tree.length > 0; });
    // squares of trees, to find the near ones
    this.S = 16; this.w = Math.ceil(map.size / this.S); this.near = new Map(); for (let k = 0; k < T.n; k++) { const q = Math.floor((T.z[k] + H) / this.S) * this.w + Math.floor((T.x[k] + H) / this.S); if (!this.near.has(q)) this.near.set(q, []); this.near.get(q).push(k); }
    // what stands over the ground: 1 under the middle of a wood
    const C = 1, n = map.size / C + 1, W = new Uint8Array(n * n * 2); ways(map, W, n, C); for (let k = 0; k < T.n; k++) { const R = KINDS[T.kind[k]].crown * T.scale[k] * 1.35, x = (T.x[k] + H) / C, z = (T.z[k] + H) / C, r = R / C; for (let j = Math.max(0, Math.ceil(z - r)); j <= Math.min(n - 1, z + r); j++) for (let i = Math.max(0, Math.ceil(x - r)); i <= Math.min(n - 1, x + r); i++) { const d = Math.hypot(i - x, j - z) / r; if (d < 1) { const q = (j * n + i) * 2; W[q] = Math.min(255, W[q] + 235 * (1 - d * d)); } } }
    if (SHADE.woods.value !== this.none) SHADE.woods.value?.dispose(); const t = new THREE.DataTexture(W, n, n, THREE.RGFormat); t.minFilter = t.magFilter = THREE.LinearFilter; wraps(t, map); t.unpackAlignment = 1; t.needsUpdate = true; SHADE.woods.value = t; SHADE.woodsSpan.value.set(H + C / 2, 1 / (n * C));
  }
  // down: the trees that lie (tree -> which way). on: { crack(x, y, z, r), thud(x, y, z, r, points) }: what is heard and thrown up
  timber(down, dt, on) {
    const T = this.T, card = (k, w) => { const a = this.cards[T.kind[k]].geometry.attributes.tree; a.array[this.slot[k]] = w; a.addUpdateRange(this.slot[k], 1); a.needsUpdate = true; }, old = this.begun !== this.map; if (!T.n || !down) return; this.begun = this.map;
    for (const k of this.falls.keys()) if (!down.has(k)) { this.falls.delete(k); card(k, T.scale[k]); }
    for (const [k, b] of down) if (!this.falls.has(k)) {
      const a = fellTo(b), sin = Math.sin(a), cos = Math.cos(a), tall = KINDS[T.kind[k]].tall * T.scale[k], L = tall * 0.7, slope = Math.max(-0.9, Math.min(0.9, (heightAt(this.map, T.x[k] + sin * L, T.z[k] + cos * L) - T.y[k]) / L)), end = Math.PI / 2 - Math.atan(slope) + 0.4 * T.scale[k] / L - 0.03;
      this.falls.set(k, { sin, cos, slope, end, tall, a: old ? end : 0.02, v: old ? 0 : 0.5, still: old }); card(k, 0); if (!old) on?.crack(T.x[k], T.y[k] + 0.5, T.z[k], T.r[k]);
    }
    for (const [k, f] of this.falls) if (!f.still && advanceFall(f,dt)) {
      const at = []; for (let q = 0.15; q < 1; q += 0.12) at.push([T.x[k] + f.sin * f.tall * q, T.y[k] + f.slope * f.tall * q, T.z[k] + f.cos * f.tall * q]); on?.thud(T.x[k] + f.sin * f.tall / 2, T.y[k], T.z[k] + f.cos * f.tall / 2, T.r[k], at); }
  }
  // burned so much (0..1)
  char(k, c) { c = c < 0.02 ? 0 : Math.round(c * 50) / 50; if ((this.burnt.get(k) || 0) === c) return; if (c) this.burnt.set(k, c); else this.burnt.delete(k); const a = this.cards[this.T.kind[k]].geometry.attributes.look, at = this.slot[k] - 1; a.array[at] = this.hue(k); a.addUpdateRange(at, 1); a.needsUpdate = true; }
  hue(k) { return this.burnt.size && this.burnt.has(k) ? -this.burnt.get(k) : this.T.turn[k] * 7.13 % 1; }
  put(l, k) { if (l.n >= l.room) return; const T = this.T, o = l.n++ * 4, a = l.tree.array, b = l.look.array; a[o] = T.x[k]; a[o + 1] = T.y[k]; a[o + 2] = T.z[k]; a[o + 3] = T.scale[k]; b[o] = this.sin[k]; b[o + 1] = this.cos[k]; b[o + 2] = this.hue(k); b[o + 3] = T.turn[k] * 31.7 % 1; const f = this.falls.size ? this.falls.get(k) : null, c = l.fall.array; if (f) { c[o] = f.sin; c[o + 1] = f.cos; c[o + 2] = f.a; c[o + 3] = f.slope; } else if (c[o + 2]) c[o + 2] = 0; }
  // focus, reach: where the real shadows fall, and how far; lamp: towards the light
  // second: another camera that sees the same shadows (split screen)
  update(camera, focus, reach, lamp, second = null) {
    const { T, map, S, w } = this, e = camera.position, zoom = Math.tan(camera.fov * Math.PI / 360) / Math.tan(31 * Math.PI / 180) * Q.trees, R = FAR[2] / zoom + 8; this.uniforms.eye.value.copy(e); this.uniforms.zoom.value = zoom;
    camera.updateMatrixWorld(); frustum.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); if (second) { second.updateMatrixWorld(); aside.setFromProjectionMatrix(M.multiplyMatrices(second.projectionMatrix, second.matrixWorldInverse)); } for (const q of this.kinds) { for (const l of q.lods) l.n = 0; q.cast.n = 0; }
    const seen = (this.seen ??= []); seen.length = 0; const c = (v) => Math.min(w - 1, Math.max(0, Math.floor((v + map.half) / S))), long = Math.min(60, 20 / Math.max(0.15, lamp.y)), lx = -lamp.x * long, lz = -lamp.z * long;
    for (let j = c(e.z - R), j1 = c(e.z + R); j <= j1; j++) for (let i = c(e.x - R), i1 = c(e.x + R); i <= i1; i++) for (const k of this.near.get(j * w + i) || []) {
      if (this.falls.size && this.falls.has(k)) continue;
      const x = T.x[k], y = T.y[k], z = T.z[k], s = T.scale[k], q = this.kinds[T.kind[k]], tall = KINDS[T.kind[k]].tall * s, d = Math.sqrt((x - e.x) ** 2 + (y + 4 * s - e.y) ** 2 + (z - e.z) ** 2) * zoom;
      // its shadow, if any of it falls where shadows are drawn and in view
      if (lamp.y > 0.02) { const X0 = Math.min(x, x + lx) - 3, X1 = Math.max(x, x + lx) + 3, Z0 = Math.min(z, z + lz) - 3, Z1 = Math.max(z, z + lz) + 3; if (X1 > focus.x - reach && X0 < focus.x + reach && Z1 > focus.z - reach && Z0 < focus.z + reach) { shadeBox.min.set(X0, Math.min(y, y + tall - long * lamp.y) - 3, Z0); shadeBox.max.set(X1, y + tall + 1, Z1); if (frustum.intersectsBox(shadeBox) || second && aside.intersectsBox(shadeBox)) this.put(q.cast, k); } }
      if (d > FAR[2]) continue; ball.center.set(x, y + tall / 2, z); ball.radius = tall / 2 + 1; if (!frustum.intersectsSphere(ball)) continue;
      seen.push([d, k, q]);
    }
    for (const [k, f] of this.falls) {   // those that lie, or are on the way down: models as far as they are seen at all
      const x = T.x[k], z = T.z[k], q = this.kinds[T.kind[k]], d = Math.hypot(x - e.x, T.y[k] - e.y, z - e.z) * zoom, L = f.tall; if (lamp.y > 0.02 && Math.max(Math.abs(x - focus.x), Math.abs(z - focus.z)) < reach + L) this.put(q.cast, k);
      if (d > 320) continue; ball.center.set(x + f.sin * L * 0.35, T.y[k] + L * 0.3, z + f.cos * L * 0.35); ball.radius = L * 0.75; if (frustum.intersectsSphere(ball)) seen.push([d, k, q]);
    }
    seen.sort((a, b) => a[0] - b[0]); for (const [d, k, q] of seen) for (let l = 0; l < 3; l++) if ((d <= FAR[l] || (l === 2 && this.falls.has(k))) && (!l || d > FAR[l - 1] - BAND[l - 1])) this.put(q.lods[l], k);
    for (const q of this.kinds) for (const l of [...q.lods, q.cast]) { for (const m of l.meshes) { m.geometry.instanceCount = l.n; m.visible = l.n > 0; } if (l.n) for (const a of [l.tree, l.look, l.fall]) { a.clearUpdateRanges(); a.addUpdateRange(0, l.n * 4); a.needsUpdate = true; } }
  }
}
