// Ferns, junipers and loose stones, drawn: they stand where shared/nature.js puts them. Plants are dressed as the woods are
// (trees.js); stones in the stone of the cliffs (rock.js), by where they lie in the world. Near ones are full models, further
// off simpler ones; one melts into the next dot by dot and the last into nothing, so nothing pops.
// All stones of a level are one draw call whatever their shape: the shapes lie in a texture, and each stone says which is its own.
import * as THREE from 'three';
import { SQUARE, junipers, square } from '/shared/nature.js';
import { json, models } from './load.js';
import { SHADE, lit } from './light.js';
import { simpler, simplifierReady } from './join.js';
import { NOISE, RANDOM } from './noise.js';
import { ROCK, STONE } from './rock.js';
import { dress, many, shadowOf } from './trees.js';

const ROCKS = '/assets/rocks/valley/', PLANTS = '/assets/plants/valley/', SHAPES = ['stone_a', 'stone_b', 'stone_c'];
// how far each level is drawn at the normal view (m) and over how many it melts into the next. A stone's own go with its size (reachOf)
const FERN = { far: [7.5, 38], band: [2, 12], room: [220, 1600] }, JUNIPER = { far: [16, 48, 140], band: [3, 8, 40], room: [70, 260, 700] }, PEBBLE = { far: [3.6, 11, 34], band: [1, 2.5, 11], room: [120, 400, 1100] };
const reachOf = (scale) => Math.min(1.5, Math.max(0.7, scale)), PAST = 58, DARK = 11, SPARE = 14;   // PAST: how far off a square is still wanted; DARK: how far stones throw shadows (they shrink to nothing over the last 3 m); SPARE: metres kept clear round flags and bases

let one = null;
export const loadNature = (renderer) => (one ??= (async () => {
  const [r, p] = await Promise.all([ROCKS, PLANTS].map((d) => json(d + 'manifest.json'))), [R, P] = await Promise.all([[ROCKS, r], [PLANTS, p]].map(([d, m]) => models(renderer).loadAsync(d + m.files.model)));
  const mesh = (g, name) => { let o = null; g.scene.getObjectByName(name).traverse((q) => { if (q.isMesh) o ??= q; }); return o; }, of = (m, id) => m.variants.find((v) => v.id === id), plant = (id) => { const v = of(p, id); return { lods: v.lods.map((l) => mesh(P, l.node)), shade: v.shadow ? mesh(P, v.shadow.node) : null, tall: v.height, wide: v.radius }; };
  await simplifierReady; const own = [0, 1].map((l) => SHAPES.map((id) => mesh(R, of(r, id).lods[l].node).geometry)); return { fern: plant('fern_a'), juniper: plant('juniper_a'), stones: [...own, own[1].map((g) => simpler(plain(g), 36 / (g.index.count / 3), 0, true))].map(shapes) };   // (the third, for far off and for shadows, is made here: rough, but a hand's breadth on the screen)
})());
// with its normals as ordinary numbers, as simpler() wants them
function plain(g) { const n = g.attributes.normal, N = new Float32Array(n.count * 3), o = new THREE.BufferGeometry(); for (let i = 0; i < n.count; i++) N.set([n.getX(i), n.getY(i), n.getZ(i)], i * 3); for (const k in g.attributes) o.setAttribute(k, g.attributes[k]); o.setAttribute('normal', new THREE.BufferAttribute(N, 3)); o.setIndex(g.index); return o; }
// several shapes in one texture: two points of it for each corner (place and shade, normal). The shorter ones are filled up with nothing
function shapes(list) {
  const most = Math.max(...list.map((g) => g.index.count)), W = 1024, H = Math.ceil(most * list.length * 2 / W), D = new Float32Array(W * H * 4); let o = 0;
  for (const g of list) { const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color; for (let i = 0; i < most; i++, o += 8) { const k = g.index.getX(Math.min(i, g.index.count - 1)); D.set([p.getX(k), p.getY(k), p.getZ(k), c.getX(k), n.getX(k), n.getY(k), n.getZ(k), 0], o); } }
  const t = new THREE.DataTexture(D, W, H, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return { map: t, corners: most };
}
const STONE_AT = `uniform highp sampler2D shape; uniform float corners, zoom; uniform vec3 eye; uniform vec4 span; attribute vec4 tree, look, fall; varying vec2 vMelt; varying float vShade;
vec3 lain(vec3 v){ v = vec3(v.x * look.y + v.z * look.x, v.y, v.z * look.y - v.x * look.x); vec3 n = normalize(vec3(-fall.x, 1., -fall.y)), a = vec3(n.z, 0., -n.x); return v * n.y + cross(a, v) + a * dot(a, v) / (1. + n.y); }
vec4 corner(int part){ int k = (int(look.z) * int(corners) + gl_VertexID) * 2 + part; return texelFetch(shape, ivec2(k & 1023, k >> 10), 0); }`;   // (lain: turned, then tipped over so that its top points along n)
// the cliffs' rock, 2.4 times as fine and without their long cracks, which look like holes in something so small; on the one plane that a face looks along
const GRAIN = `void grain(vec3 p, vec3 n, vec3 dx, vec3 dy, out vec3 tint, out vec3 form, out vec3 bend){
  vec3 a = abs(n); int i = a.x > a.y && a.x > a.z ? 0 : a.y > a.z ? 1 : 2; vec2 u = onPlane(p * 2.4, i), x = onPlane(dx * 2.4, i), y = onPlane(dy * 2.4, i); form = textureGrad(rockForm, u, x, y).rgb; tint = textureGrad(rockColor, u, x, y).rgb / rockMean * (.6 + .4 * form.r); bend = offPlane(leaning(u, x, y), i) * .8; }`;
const LAY = 'vec4 own = corner(0); vec3 transformed = lain(own.xyz * vec3(1., fall.z, 1.)) * tree.w + tree.xyz;';
const MELT = '{ float dots = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); if (dots >= vMelt.y || dots < vMelt.x) discard; }';
// far: seen from so far off that one look at the stone's colour does
function stone(S, U, span, far) {
  const m = far ? new THREE.MeshLambertMaterial() : new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), mine = { shape: { value: S.map }, corners: { value: S.corners }, span: { value: span } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, RANDOM, ROCK, U, mine);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${STONE_AT} varying vec3 vW, vN;`).replace('#include <beginnormal_vertex>', 'vec3 objectNormal = lain(corner(1).xyz); vN = objectNormal;')
      .replace('#include <begin_vertex>', `${LAY} vW = transformed; vShade = own.w; float d = distance(tree.xyz, eye) * zoom / clamp(tree.w, .7, 1.5); vMelt = clamp((span.xz - d) / max(span.yw, .001), 0., 1.); if (span.x <= 0.) vMelt.x = 0.;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vMelt; varying float vShade; varying vec3 vW, vN; vec3 form, bend;${NOISE}${STONE}${far ? '' : GRAIN}`).replace('#include <alphatest_fragment>', MELT)
      .replace('#include <color_fragment>', `vec3 N0 = normalize(vN), tint; float big = fb(vW.xz * .021), mid = fb(vW.xz * .19), band = vn(vec2(vW.y * .55 + fb(vW.xz * .06) * 7., vW.x * .02)), side = fb(vec2(vW.x + vW.z, vW.y * 1.6) * .33);
      ${far ? 'vec3 a = abs(N0); tint = texture(rockColor, onPlane(vW * 2.4, a.x > a.y && a.x > a.z ? 0 : a.y > a.z ? 1 : 2)).rgb / rockMean * .92; form = vec3(1.); bend = vec3(0.);' : 'grain(vW, N0, dFdx(vW), dFdy(vW), tint, form, bend);'}
      vec3 rock = mix(vec3(.17, .16, .15), vec3(.36, .34, .31), band * .35 + side * .3 + .2) * tint; rock = mix(rock, rock * vec3(1.16, .98, .78), smoothstep(.45, .75, big * .6 + band * .4)); rock = mix(rock, rock * vec3(.72, .8, .62), smoothstep(.5, .8, mid) * .6);
      float white = smoothstep(.35, .75, N0.y + (form.b - .5) * .3) * smoothstep(.1, .6, lying); diffuseColor.rgb = mix(rock, vec3(.76, .8, .87), white);`)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= .5 + .5 * form.r * vShade; reflectedLight.indirectDiffuse *= vShade;');
    if (!far) s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = form.g;\n#include <roughnessmap_fragment>'.replace('\n#include <roughnessmap_fragment>', ' roughnessFactor *= 1. - .5 * wet; diffuseColor.rgb *= 1. - .34 * wet;')).replace('#include <normal_fragment_maps>', 'normal = normalize(normal + mat3(viewMatrix) * bend);');
    else s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', 'diffuseColor.rgb *= 1. - .34 * wet;');
  };
  m.customProgramCacheKey = () => `stones ${far}`; return lit(m, { own: true, tag: `stones ${far}` });
}
function stoneShade(S) { const m = new THREE.MeshDepthMaterial(); m.onBeforeCompile = (s) => { Object.assign(s.uniforms, { shape: { value: S.map }, corners: { value: S.corners } }); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${STONE_AT}`).replace('#include <begin_vertex>', LAY); }; m.customProgramCacheKey = () => 'stones dark'; return m; }

const frustum = new THREE.Frustum(), M = new THREE.Matrix4(), ball = new THREE.Sphere();
const list = (room) => { const a = () => new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(THREE.DynamicDrawUsage); return { n: 0, room, tree: a(), look: a(), fall: a(), mesh: null }; };
export class Nature {
  // sight: how many times as far as in the game everything is drawn (the editor looks from high up)
  constructor(A, shadowOnly, sight = 1) {
    this.sight = sight;
    this.A = A; this.group = new THREE.Group(); const eye = { value: new THREE.Vector3() }, own = () => ({ eye, zoom: { value: 1 } }), [UF, UJ, US] = (this.uniforms = [own(), own(), own()]), span = (K, l) => new THREE.Vector4(l ? K.far[l - 1] : 0, l ? K.band[l - 1] : 1, K.far[l], K.band[l]);
    const add = (geometry, material, room, order, dark = null) => { const to = list(Math.round(room * sight * sight)), o = (to.mesh = new THREE.Mesh(many(geometry, to.tree, to.look, 0, to.fall), material)); o.frustumCulled = false; o.renderOrder = order; if (dark) { o.customDepthMaterial = dark; o.castShadow = true; } else o.receiveShadow = true; this.group.add(o); return to; };
    const leaves = (src, l, K, gives) => { const m = new THREE.MeshLambertMaterial({ map: src.map, normalMap: l ? null : src.normalMap, normalScale: src.normalScale, vertexColors: true, alphaToCoverage: true, side: THREE.DoubleSide }); m.map.anisotropy = 4; if (K === FERN) m.color.setRGB(0.86, 0.74, 0.8); return dress(m, K === FERN ? UF : UJ, span(K, l), true, gives, K === FERN ? 'fern' : true); };
    this.fern = { K: FERN, lods: A.fern.lods.map((p, l) => add(p.geometry, leaves(p.material, l, FERN, false), FERN.room[l], -7.5 + l * 0.1)) };
    this.juniper = { K: JUNIPER, lods: A.juniper.lods.map((p, l) => add(p.geometry, leaves(p.material, l, JUNIPER, true), JUNIPER.room[l], -8 + l * 0.1)), cast: add(A.juniper.shade.geometry, shadowOnly, 60, 0, shadowOf(true, A.juniper.shade.material.map, UJ, true)) };
    const empty = (S) => new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(S.corners * 3), 3));   // (only its length counts: the corners come from the texture)
    this.stone = { K: PEBBLE, lods: A.stones.map((S, l) => add(empty(S), stone(S, US, span(PEBBLE, l), l > 0), PEBBLE.room[l], -8.5 + l * 0.1)), cast: add(empty(A.stones[2]), shadowOnly, 240, 0, stoneShade(A.stones[2])) };
    this.all = [...this.fern.lods, ...this.juniper.lods, this.juniper.cast, ...this.stone.lods, this.stone.cast]; this.keep = [];
  }
  setMap(map) { this.map = map; const A = map.meta.nature || {}; this.thick = [A.ferns, A.junipers, A.stones].map((v) => Math.sqrt(Math.max(1, v ?? 1)));   // (more of a kind than the rules have: each is seen less far, for the same work)
    this.told = ''; this.gone = null; this.from = null; this.squares = new Map(); this.keep = []; const J = (this.J = junipers(map)); this.turns(J); this.S = 32; this.w = Math.ceil(map.size / this.S); this.near = new Map(); for (let k = 0; k < J.n; k++) { const q = Math.floor((J.z[k] + map.half) / this.S) * this.w + Math.floor((J.x[k] + map.half) / this.S); if (!this.near.has(q)) this.near.set(q, []); this.near.get(q).push(k); } }
  turns(l) { l.sin = l.turn.map((t) => Math.sin(t * Math.PI * 2)); l.cos = l.turn.map((t) => Math.cos(t * Math.PI * 2)); return l; }
  // places: [{ x, z }] flags, bases and where cars stand: nothing taller than a stone there
  clear(places) { if (this.told && places === this.asked) return; this.asked = places; const t = places.map((p) => `${Math.round(p.x)},${Math.round(p.z)}`).join(' '); if (t === this.told) return; this.told = t; this.keep = places.map((p) => ({ x: p.x, z: p.z })); this.gone = new Set(); const J = this.J; for (let k = 0; k < J.n; k++) if (this.keep.some((p) => (p.x - J.x[k]) ** 2 + (p.z - J.z[k]) ** 2 < SPARE * SPARE)) this.gone.add(k); }
  put(l, T, k, z, w, size = T.scale[k]) { if (l.n >= l.room) return; const o = l.n++ * 4, a = l.tree.array, b = l.look.array, c = l.fall.array; a[o] = T.x[k]; a[o + 1] = T.y[k]; a[o + 2] = T.z[k]; a[o + 3] = size; b[o] = T.sin[k]; b[o + 1] = T.cos[k]; b[o + 2] = z; b[o + 3] = T.luck[k]; c[o] = T.gx[k]; c[o + 1] = T.gz[k]; c[o + 2] = w; }
  // the squares round the eye, nearest first; those not worked out yet within a time limit (all at once when nothing is near: someone just landed)
  round(e) {
    const { map } = this, R = Math.ceil(PAST * this.sight / SQUARE), a = Math.floor((e.x + map.half) / SQUARE), b = Math.floor((e.z + map.half) / SQUARE), w = Math.ceil(map.size / SQUARE); if (this.from !== b * 4096 + a || this.waits || this.fromMap !== map) {
      const l = []; for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) if (a + u >= 0 && b + v >= 0 && a + u < w && b + v < w) l.push([Math.max(0, Math.abs(u) - 0.5) ** 2 + Math.max(0, Math.abs(v) - 0.5) ** 2, a + u, b + v]); l.sort((p, q) => p[0] - q[0]);
      this.waits = false; this.here = []; const t = performance.now(), most = this.squares.has(b * w + a) ? 0.6 : 4; for (const [, i, j] of l) { const k = j * w + i; let q = this.squares.get(k); if (!q) { if (performance.now() - t > most) { this.waits = true; break; } q = square(map, i, j); this.turns(q.ferns); this.turns(q.stones); q.x = (i + 0.5) * SQUARE - map.half; q.z = (j + 0.5) * SQUARE - map.half; q.y = q.ferns.n ? q.ferns.y[0] : q.stones.n ? q.stones.y[0] : 0; this.squares.set(k, q); } if (q.ferns.n || q.stones.n) this.here.push(q); }
      if (this.squares.size > 600 * this.sight * this.sight) for (const [k] of this.squares) { if (Math.max(Math.abs(k % w - a), Math.abs(Math.floor(k / w) - b)) > R + 2) this.squares.delete(k); if (this.squares.size < 300 * this.sight * this.sight) break; } this.from = b * 4096 + a; this.fromMap = map;
    } return this.here;
  }
  update(camera, focus, reach, lamp) {
    const e = camera.position, zoom = Math.tan(camera.fov * Math.PI / 360) / Math.tan(31 * Math.PI / 180) / this.sight, [UF, UJ, US] = this.uniforms; UF.eye.value.copy(e); const zf = (UF.zoom.value = zoom * this.thick[0]), zj = (UJ.zoom.value = zoom * this.thick[1]), zs = (US.zoom.value = zoom * this.thick[2]); for (const l of this.all) l.n = 0;
    camera.updateMatrixWorld(); frustum.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); const up = lamp.y > 0.05, { fern, juniper, stone } = this;
    for (const q of this.round(e)) {
      ball.center.set(q.x, q.y, q.z); ball.radius = 20; const seen = frustum.intersectsSphere(ball), close = up && Math.abs(q.x - e.x) < DARK + 8 && Math.abs(q.z - e.z) < DARK + 8; if (!seen && !close) continue; const F = q.ferns, S = q.stones;
      if (seen) for (let k = 0; k < F.n; k++) { const d = Math.sqrt((F.x[k] - e.x) ** 2 + (F.y[k] + 0.4 * F.scale[k] - e.y) ** 2 + (F.z[k] - e.z) ** 2) * zf; if (d > FERN.far[1]) continue; ball.center.set(F.x[k], F.y[k] + 0.3, F.z[k]); ball.radius = 1.2; if (!frustum.intersectsSphere(ball)) continue; for (let l = 0; l < 2; l++) if (d <= FERN.far[l] && (!l || d > FERN.far[0] - FERN.band[0])) this.put(fern.lods[l], F, k, F.luck[k] * 7.13 % 1, 0); }
      for (let k = 0; k < S.n; k++) {
        const far = Math.sqrt((S.x[k] - e.x) ** 2 + (S.y[k] - e.y) ** 2 + (S.z[k] - e.z) ** 2), d = far * zs / reachOf(S.scale[k]), high = 0.75 + S.luck[k] * 0.5; if (close && far < DARK && S.scale[k] > 0.8) this.put(stone.cast, S, k, S.kind[k], high, S.scale[k] * Math.min(1, (DARK - far) / 3)); if (!seen || d > PEBBLE.far[2]) continue;
        ball.center.set(S.x[k], S.y[k], S.z[k]); ball.radius = 0.55 * S.scale[k]; if (!frustum.intersectsSphere(ball)) continue; for (let l = 0; l < 3; l++) if (d <= PEBBLE.far[l] && (!l || d > PEBBLE.far[l - 1] - PEBBLE.band[l - 1])) this.put(stone.lods[l], S, k, S.kind[k], high);
      }
    }
    const J = this.J, H = this.map.half, R = JUNIPER.far[2] / zj, c = (x) => Math.min(this.w - 1, Math.max(0, Math.floor((x + H) / this.S))), long = Math.min(8, 1.6 / Math.max(0.2, lamp.y));
    for (let j = c(e.z - R), j1 = c(e.z + R); j <= j1; j++) for (let i = c(e.x - R), i1 = c(e.x + R); i <= i1; i++) for (const k of this.near.get(j * this.w + i) || []) {
      if (this.gone?.has(k)) continue; const x = J.x[k], y = J.y[k], z = J.z[k], s = J.scale[k], d = Math.sqrt((x - e.x) ** 2 + (y + 0.4 * s - e.y) ** 2 + (z - e.z) ** 2) * zj; if (d > JUNIPER.far[2]) continue;
      ball.center.set(x, y + 0.6 * s, z); ball.radius = 2 * s + long; const near = frustum.intersectsSphere(ball); if (!near) continue; if (up && Math.max(Math.abs(x - focus.x), Math.abs(z - focus.z)) < reach) this.put(juniper.cast, J, k, 0, 0); ball.radius = 2 * s; if (!frustum.intersectsSphere(ball)) continue;
      for (let l = 0; l < 3; l++) if (d <= JUNIPER.far[l] && (!l || d > JUNIPER.far[l - 1] - JUNIPER.band[l - 1])) this.put(juniper.lods[l], J, k, J.luck[k] * 7.13 % 1, 0);
    }
    for (const l of this.all) { l.mesh.geometry.instanceCount = l.n; l.mesh.visible = l.n > 0; if (l.n) for (const a of [l.tree, l.look, l.fall]) { a.clearUpdateRanges(); a.addUpdateRange(0, l.n * 4); a.needsUpdate = true; } }
  }
  get counts() { const o = {}, tri = (l) => l.n * ((l.mesh.geometry.index?.count ?? l.mesh.geometry.attributes.position.count) / 3); for (const [n, k] of [['fern', this.fern], ['juniper', this.juniper], ['stone', this.stone]]) o[n] = [...k.lods, ...(k.cast ? [k.cast] : [])].map((l) => [l.n, tri(l)]); o.triangles = this.all.reduce((s, l) => s + tri(l), 0); o.draws = this.all.filter((l) => l.n).length; return o; }
}
