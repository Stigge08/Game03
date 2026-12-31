// Grass: blades standing on the land round the camera, made by the graphics chip. A patch is one cell of the map (2 m).
// Every patch has the same list of blades, turned and varied by where it is; one draw call per level of detail draws all
// the patches in view. Further out there are fewer, wider blades, so the ground stays as full, until they sink into the
// land, which is painted the same colour (both use NATURE).
import * as THREE from 'three';
import { CELL } from '/shared/terrain.js';
import { PAD } from '/shared/course.js';
import { heading } from '/shared/car.js';
import { lit } from './light.js';
import { NOISE, RANDOM } from './noise.js';
import { PRESSED, TRACKS } from './tracks.js';
import { Q } from './quality.js';

// what the land is like at a place. Shared by the land's material, the grass's and the water's mirror: they must agree.
export const NATURE = `
uniform sampler2D ash; uniform vec2 ashSpan; vec2 ashAt(vec2 p){ return textureLod(ash, (p + ashSpan.x) * ashSpan.y, 0.).rg; }
vec3 meadow(float big, float mid){ vec3 c = mix(vec3(.075, .118, .032), vec3(.165, .185, .062), big * .7 + mid * .45 - .1); return mix(c, vec3(.25, .215, .105), smoothstep(.55, .8, big + mid * .25 - .08) * .6); }
float grows(float y, float slope, float wet, float big, float mid){ float alt = y + (big - .5) * 46. + (mid - .5) * 14.; return (1. - smoothstep(56., 84., alt)) * (1. - smoothstep(.12, .2, slope + (mid - .5) * .12)) * smoothstep(.55, 1.2, wet + (mid - .5) * .9); }`;

// blades: how many of a patch's list are drawn, out to `to` metres; seg: pieces along a blade
const LEVELS = [{ to: 7, blades: 1400, seg: 3 }, { to: 15, blades: 560, seg: 2 }, { to: 32, blades: 170, seg: 1 }, { to: 70, blades: 40, seg: 1 }], END = LEVELS[LEVELS.length - 1].to, BENT = 8;

function patch({ blades, seg }, stride) {   // (an even spread that stays even when only the first part of the list is used)
  const V = seg * 2 + 1, P = new Float32Array(blades * V * 3), R = new Float32Array(blades * V * 3), I = [];
  for (let b = 0; b < blades; b++) {
    const x = (0.5 + b * 0.7548776662) % 1, z = (0.5 + b * 0.5698402910) % 1;
    for (let v = 0; v < V; v++) { const k = b * V + v; P.set([v === V - 1 ? 0 : v % 2 ? stride : -stride, Math.floor(v / 2) / seg, 0], k * 3); R.set([x, z, b * stride], k * 3); }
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
  float big = fb(g.xz * .021), mid = fb(g.xz * .19), tuft = vn(g.xz * 1.3), d = distance(cameraPosition.xz, g.xz) * nearer, amount = grows(g.y, 1. - up.y, L.w, big, mid);
  vec2 off = max(max(pad.xy - g.xz, g.xz - pad.zw), 0.); amount *= smoothstep(.1, .9, length(off)); float crowns = woodsAt(g.xz); amount *= 1. - .8 * smoothstep(.1, .6, crowns); amount *= smoothstep(-.35, 1.3, roadAt(g.xz) + (mid - .5) * 1.1);
  float n = ${many}${LEVELS[LEVELS.length - 1].blades}., keep = clamp((n - b) / (n * .15), 0., 1.) * step(s3, amount * 1.05);
  float tall = mix(.17, .42, smoothstep(.2, .8, tuft * .6 + mid * .5)) * (.6 + .75 * s1) * (.45 + .55 * amount) * keep * (1. - smoothstep(${(END * 0.6).toFixed(1)}, ${END.toFixed(1)}, d)) * smoothstep(.35, 1.1, distance(cameraPosition, g));
  float turn = s2 * 6.2832; vec2 lean = vec2(sin(turn), cos(turn)) * (.2 + .55 * s3), side = vec2(lean.y, -lean.x) / length(lean), see = normalize(cameraPosition.xz - g.xz + 1e-4); see = vec2(-see.y, see.x); side = normalize(mix(side, see * (dot(side, see) < 0. ? -1. : 1.), .45));
  float gust = vn(g.xz * .075 - blown * .16) * .7 + vn(g.xz * .31 - blown * .42) * .3; vec2 blow = vec2(.83, .55) * (.04 + gale * .3 + gust * gust * (.45 + gale * 1.9)) + side * sin(time * (2.6 + s1 * 2.4) + s2 * 25.) * (.035 + .1 * gale) * (.4 + gust);
  for (int i = 0; i < ${BENT}; i++) { vec2 v = g.xz - bent[i].xz; float l = length(v), p = (1. - smoothstep(.12, .55, l)) * (1. - smoothstep(.3, .8, abs(g.y - bent[i].y))); blow += v / max(l, .05) * p * 1.3; tall *= 1. - .6 * p; }
  for (int i = 0; i < 6; i++) tall *= smoothstep(.38, .78, distance(g.xz, burnt[i].xy) / burnt[i].z + .12 * sin(g.x * 9. + g.z * 7.));   // (burnt away)
  vec2 burn = ashAt(g.xz); float gone = smoothstep(.3, .62, burn.r + (mid - .5) * .5 + (s3 - .5) * .3); gone *= smoothstep(.02, .2, burn.r); tall *= 1. - (.72 + .28 * step(.3, s1)) * gone;
  for (int i = 0; i < 2; i++) { vec2 v = g.xz - under[i].xy, p = abs(vec2(v.x * under[i].w - v.y * under[i].z, v.x * under[i].z + v.y * under[i].w)); tall *= 1. - .78 * smoothstep(.3, -.1, max(p.x - 1., p.y - 2.6)); }   // (cars stand on it)
  float snowy = smoothstep(.15, .9, lying * (.6 + .7 * vn(g.xz * .7))); tall *= mix(1., step(.62, s3) * .85, snowy); if (max(abs(g.x - soft.x), abs(g.z - soft.y)) < 30.) tall *= 1. - .62 * smoothstep(.15, .8, pressed(g.xz).x); lean += blow; float far = length(lean); lean *= min(1., 1.25 / max(far, .01)); far = min(far, 1.25);
  float wide = max(.0065 * (.75 + .5 * s2) * pow(${LEVELS[0].blades}. / n, .62), d * .00055) * mix(1., .62, t) * step(.001, tall);
  float kin = h21(floor(g.xz * .16) * .31 + 2.), bloom = step(.962, fract(s1 * 61.7 + s2 * 13.1)) * smoothstep(.5, .62, vn(g.xz * .09 + 5.) * .7 + vn(g.xz * .6) * .3) * (1. - smoothstep(9., 14.5, d)) * (1. - snowy) * step(.3, amount); wide = mix(wide, max(t > .4 ? .011 + .007 * s3 : .0015, d * .0005), bloom); tall *= 1. + .25 * bloom; lean *= 1. - .5 * bloom;   // (some blades are flowers: a stalk with a small head, tilted so it shows from above too)
  float u = mix(t, t < .01 ? .84 * smoothstep(5., 7., d) : t < .4 ? .94 : t < .7 ? .97 : 1., bloom), nod = bloom * (t > .9 ? .03 : t > .4 ? .008 : 0.) * (.7 + .6 * s3) * step(.001, tall);
  vec3 placed = g + vec3(lean.x * u * u * tall - side.y * nod, tall * u * (1. - .28 * far * u) - .02, lean.y * u * u * tall + side.x * nod) + vec3(side.x, 0., side.y) * position.x * wide;
  placed.y -= .21 * snowy * smoothstep(6.5, 10., max(abs(g.x - soft.x), abs(g.z - soft.y)));   // (nearer, the snow itself is raised round them: tracks.js)
  vec3 objectNormal = normalize(up + vec3(side.x, 0., side.y) * position.x * .35 + vec3(lean.x, 0., lean.y) * .3 * t);
  float fine = fb(g.xz * 1.7), flat_ = smoothstep(18., ${(END * 0.75).toFixed(1)}, d); vec3 col = meadow(big, mid) * (.78 + .45 * fine); col = mix(col, vec3(.27, .235, .11), step(.9, s1) * .55); col *= mix(vec3(1.12, 1., .8), vec3(.88, 1.02, 1.1), s2);
  if (bloom > .5 && t > .4) col = (kin < .38 ? vec3(.5, .49, .44) : kin < .66 ? vec3(.5, .37, .05) : kin < .86 ? vec3(.23, .15, .36) : vec3(.42, .075, .05)) * (.8 + .4 * s1);
  vCol = mix(col * mix(mix(.3, 1.5, t), 1.02, flat_ * .8), vec3(.78, .82, .88), snowy * (.18 + .62 * step(.45, s2)) * smoothstep(-.1, .8, t + flat_ * .5)); vCol *= 1. - .22 * wet; vCol = mix(vCol, vec3(.018, .015, .012), smoothstep(.12, .5, burn.r + (mid - .5) * .4) * smoothstep(.02, .2, burn.r)); vUp = t * (1. - snowy * .7);`;
const LIGHT = THREE.ShaderChunk.lights_lambert_pars_fragment.replace('float dotNL = saturate( dot( geometryNormal, directLight.direction ) );', `
  float dotNL = saturate(dot(geometryNormal, directLight.direction)); dotNL += pow(saturate(dot(-geometryViewDir, directLight.direction)), 3.) * .7 * vUp + pow(saturate(dot(geometryNormal, normalize(directLight.direction + geometryViewDir))), 24.) * .35 * vUp;`);   // (sun through the blades, and a sheen on them)

function grassMaterial(uniforms) {
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform sampler2D land; uniform float time, reach, nearer; uniform vec4 pad; uniform vec3 bent[${BENT}]; uniform vec4 under[2]; uniform vec3 burnt[6]; attribute vec2 cell; varying vec3 vCol; varying float vUp;${NOISE}${NATURE}${PRESSED}`)
      .replace('#include <beginnormal_vertex>', PLACE).replace('#include <begin_vertex>', 'vec3 transformed = placed;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCol; varying float vUp;').replace('#include <color_fragment>', 'diffuseColor.rgb = vCol;')
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal), nonPerturbedNormal = normal;').replace('#include <lights_lambert_pars_fragment>', LIGHT);
  };
  return lit(m);
}

const box = new THREE.Box3(), frustum = new THREE.Frustum(), M = new THREE.Matrix4();
// A level's list of blades is drawn only as far as any blade of it stands at that distance (`many` above; the rest would be
// worked out just to vanish). So each level is split into rings, which share its blades and draw ever fewer of them.
const RINGS = LEVELS.flatMap((l, i) => { const next = LEVELS[i + 1], from = i ? LEVELS[i - 1].to : 0; if (!next) return [{ level: i, to: l.to, blades: l.blades }]; const a = i ? from : l.to * 0.4, at = (d) => { const t = Math.min(1, Math.max(0, (d - a) / (l.to - a))); return l.blades + (next.blades - l.blades) * t * t * (3 - 2 * t); }; return [0.25, 0.4, 0.52, 0.65, 0.77, 0.88, 1].map((k) => a + (l.to - a) * k).map((to, k, all) => ({ level: i, to, blades: Math.min(l.blades, Math.ceil(at(k ? all[k - 1] : from))) })); });
export class Grass {
  constructor(compact = false) {
    // At half density double blade width and space IDs to keep the shader fade in sync.
    const stride = compact ? 2 : 1;
    this.group = new THREE.Group(); this.uniforms = { ...RANDOM, ...TRACKS, land: { value: null }, time: { value: 0 }, reach: { value: 0 }, nearer: { value: 1 }, pad: { value: new THREE.Vector4(1e6, 1e6, 1e6, 1e6) }, burnt: { value: Array.from({ length: 6 }, () => new THREE.Vector3(1e6, 0, 1)) }, under: { value: [new THREE.Vector4(1e6, 0, 0, 1), new THREE.Vector4(1e6, 0, 0, 1)] }, bent: { value: Array.from({ length: BENT }, () => new THREE.Vector3(0, -1e4, 0)) } }; const mat = grassMaterial(this.uniforms);
    const lists = LEVELS.map((l) => patch({ blades: Math.ceil(l.blades / stride), seg: l.seg }, stride)); this.levels = RINGS.map((l) => { const own = lists[l.level], g = new THREE.InstancedBufferGeometry(), size = Math.ceil(Math.PI * (l.to / CELL + 2) ** 2), cell = new THREE.InstancedBufferAttribute(new Float32Array(size * 2), 2).setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', own.attributes.position); g.setAttribute('normal', own.attributes.normal); g.setIndex(own.index); g.setDrawRange(0, Math.ceil(l.blades / stride) * (LEVELS[l.level].seg * 2 - 1) * 3); g.setAttribute('cell', cell); g.instanceCount = 0; const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.renderOrder = -3; this.group.add(mesh); return { to: l.to, size, cell, mesh, count: 0 }; });
  }
  // land: the Land with this map's normals and wetness
  setMap(map, land) {
    const { n, h, half } = map, G = (this.grows = new Uint8Array(n * n)), c = map.meta.course; this.map = map;
    for (let k = 0; k < n * n; k++) { G[k] = land.N[k * 3 + 1] > 0.72 && land.wet[k] > 0 && h[k] < 116 ? 1 : 0; }
    this.uniforms.land.value = land.exact.value; this.uniforms.reach.value = half;
    if (c) this.uniforms.pad.value.set(c.x + PAD.x0, c.z + PAD.z0, c.x + PAD.x1, c.z + PAD.z1); else this.uniforms.pad.value.set(1e6, 1e6, 1e6, 1e6);
  }
  // cars: the two nearest press it flat, and so do things put down to look at (this.laid, props.js)
  park(cars, e) { const l = [...cars.filter((c) => !c.kind || c.down), ...(this.laid || [])].sort((a, b) => Math.hypot(a.x - e.x, a.z - e.z) - Math.hypot(b.x - e.x, b.z - e.z)); this.uniforms.under.value.forEach((v, i) => { const c = l[i]; if (c) { const h = c.turn ?? heading(c); v.set(c.x, c.z, Math.sin(h), Math.cos(h)); } else v.set(1e6, 0, 0, 1); }); }
  // bodies: [{ x, y, z }] whoever stands in it; the nearest few press it down, and so do the packs that lie about (this.packs)
  update(camera, time, bodies) {
    const { n, h, half } = this.map, e = camera.position, G = this.grows, L = this.levels, near1 = (this.uniforms.nearer.value = Q.grass), R = END / near1; this.uniforms.time.value = time;   // (nearer: every distance counts as so much longer)
    const near = [...bodies, ...(this.packs || [])].flatMap((p) => (p.prone ? [-0.6, 0, 0.6].map((k) => ({ x: p.x + Math.sin(p.yaw) * k, y: p.y, z: p.z + Math.cos(p.yaw) * k })) : [p])).map((p) => ({ p, d: (p.x - e.x) ** 2 + (p.z - e.z) ** 2 })).sort((a, b) => a.d - b.d); this.uniforms.bent.value.forEach((v, i) => { const p = near[i]?.p; if (p) v.set(p.x, p.y, p.z); else v.set(0, -1e4, 0); });
    camera.updateMatrixWorld(); frustum.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); for (const l of L) l.count = 0;
    // Use the live texture so adding or removing a house takes effect immediately.
    // Four dry corners give zero growth even at the largest noise offset (+.45).
    const land = this.uniforms.land.value.image.data;
    const lo = (v) => Math.max(0, Math.floor((v - R + half) / CELL)), hi = (v) => Math.min(n - 2, Math.floor((v + R + half) / CELL));
    for (let j = lo(e.z), j1 = hi(e.z); j <= j1; j++) for (let i = lo(e.x), i1 = hi(e.x); i <= i1; i++) {
      const k = j * n + i; if (!(G[k] | G[k + 1] | G[k + n] | G[k + n + 1])) continue;
      const w = k * 4 + 3, next = w + n * 4;
      if (!land[w] && !land[w + 4] && !land[next] && !land[next + 4]) continue;
      const x = i * CELL - half, z = j * CELL - half, dx = Math.max(x - e.x, 0, e.x - x - CELL), dz = Math.max(z - e.z, 0, e.z - z - CELL), d = Math.sqrt(dx * dx + dz * dz) * near1; if (d >= END) continue;
      const a = h[k], b = h[k + 1], c = h[k + n], f = h[k + n + 1]; box.min.set(x - 0.4, Math.min(a, b, c, f), z - 0.4); box.max.set(x + CELL + 0.4, Math.max(a, b, c, f) + 0.6, z + CELL + 0.4); if (!frustum.intersectsBox(box)) continue;
      let q = 0; while (d >= L[q].to) q++; const l = L[q]; if (l.count < l.size) { l.cell.array[l.count * 2] = i; l.cell.array[l.count++ * 2 + 1] = j; }
    }
    for (const l of L) { l.mesh.geometry.instanceCount = l.count; l.mesh.visible = l.count > 0; if (l.count) { l.cell.clearUpdateRanges(); l.cell.addUpdateRange(0, l.count * 2); l.cell.needsUpdate = true; } }
  }
}
