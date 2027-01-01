// Grass: blades standing on the land round the camera, made by the graphics chip. A patch is one cell of the map (2 m).
// Every patch has the same list of blades, turned and varied by where it is; one draw call per level of detail draws all
// the patches in view. Further out there are fewer, wider blades, so the ground stays as full, until they sink into the
// land, which is painted the same colour (both use NATURE).
// On a tropical map (meta.look) the blades are leaves (`leafy`): fewer and larger, FAN of them to a plant, of four kinds: taro with
// broad hearts on stalks, striped calathea, ferns, and a creeper close to the ground. Each leaf is a bent card; the fragment
// shader cuts its outline and draws its veins. All else (where it grows, wind, feet, cars, fire, distance) is the grass's.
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
vec3 meadow(float big, float mid){ vec3 c = mix(mix(vec3(.075, .118, .032), vec3(.052, .132, .024), tropic), mix(vec3(.165, .185, .062), vec3(.15, .225, .045), tropic), big * .7 + mid * .45 - .1); c = mix(c, mix(vec3(.15, .122, .045), vec3(.235, .175, .075), big * .7 + mid * .45 - .1), season.x * .88); c = mix(c, mix(mix(vec3(.092, .102, .036), vec3(.18, .158, .066), big * .7 + mid * .45 - .1), vec3(.15, .088, .085), smoothstep(.56, .74, mid) * .55), season.y); return mix(c, vec3(.25, .215, .105), smoothstep(.55, .8, big + mid * .25 - .08) * .6 * (1. - .6 * tropic)); }   // (tropic 1: lusher, and hardly any of it dry)
float grows(float y, float slope, float wet, float big, float mid){ float alt = y + (big - .5) * 46. + (mid - .5) * 14.; return (1. - smoothstep(56., 84., alt + 20. * season.y)) * (1. - smoothstep(.12, .2, slope + (mid - .5) * .12)) * smoothstep(.55, 1.2, wet + (mid - .5) * .9); }`;

// blades: how many of a patch's list are drawn, out to `to` metres; seg: pieces along a blade
const LEVELS = [{ to: 7, blades: 1400, seg: 3 }, { to: 15, blades: 560, seg: 2 }, { to: 32, blades: 170, seg: 1 }, { to: 70, blades: 40, seg: 1 }], END = LEVELS[LEVELS.length - 1].to, BENT = 8;
const FAN = 6, LEAVES = [{ to: 7, blades: 348, seg: 4 }, { to: 15, blades: 162, seg: 3 }, { to: 32, blades: 66, seg: 2 }, { to: 70, blades: 24, seg: 1 }];

function patch({ blades, seg }, stride, leafy) {   // (an even spread that stays even when only the first part of the list is used)
  const V = seg * 2 + (leafy ? 2 : 1), P = new Float32Array(blades * V * 3), R = new Float32Array(blades * V * 3), I = [];
  for (let b = 0; b < blades; b++) {
    const x = (0.5 + b * 0.7548776662) % 1, z = (0.5 + b * 0.5698402910) % 1;
    for (let v = 0; v < V; v++) { const k = b * V + v; P.set([v === V - 1 && !leafy ? 0 : v % 2 ? stride : -stride, Math.floor(v / 2) / seg, 0], k * 3); R.set([x, z, b * stride], k * 3); }
    for (let s = 0; s < seg; s++) { const k = b * V + s * 2; I.push(k, k + 1, k + 2); if (s < seg - 1 || leafy) I.push(k + 1, k + 3, k + 2); }
  }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(R, 3));   // (its place in the patch and its number; under this name, or Three.js shades it flat)
  g.setIndex(I); return g;
}
const GRASS = LEVELS;
const many = (LEVELS) => LEVELS.slice(0, -1).map((l, i) => `d < ${l.to.toFixed(1)} ? mix(${l.blades}., ${LEVELS[i + 1].blades}., smoothstep(${(i ? LEVELS[i - 1].to : l.to * 0.4).toFixed(1)}, ${l.to.toFixed(1)}, d)) : `).join('');
const place = (leafy, LEVELS = leafy ? LEAVES : GRASS) => `
  ivec2 at = ivec2(cell); float q = h21(cell * .37 + .5), b = normal.z, t = position.y; vec2 r = normal.xy; ${leafy ? `float own = b; b = floor(b / ${FAN}.) * ${FAN}.; r = fract(.5 + b * vec2(.125813, .0949734) + .16 * vec2(h21(vec2(b * .31 + q * 11., 2.7)), h21(vec2(b * .43 + q * 3., 8.1))));` : ''} r = q < .25 ? r : q < .5 ? vec2(r.y, 1. - r.x) : q < .75 ? 1. - r : vec2(1. - r.y, r.x);
  vec4 A = texelFetch(land, at, 0), B = texelFetch(land, at + ivec2(1, 0), 0), C = texelFetch(land, at + ivec2(0, 1), 0), D = texelFetch(land, at + 1, 0), L = r.x + r.y <= 1. ? A + (B - A) * r.x + (C - A) * r.y : D + (C - D) * (1. - r.x) + (B - D) * (1. - r.y);
  vec3 g = vec3((cell.x + r.x) * ${CELL}. - reach, L.x, (cell.y + r.y) * ${CELL}. - reach), up = normalize(vec3(L.y, sqrt(max(.01, 1. - L.y * L.y - L.z * L.z)), L.z));
  float s1 = h21(vec2(b * .0137 + q * 17., b * .0071 + q * 31.)), s2 = h21(vec2(b * .0113 + q * 5., b * .0191 + 3.)), s3 = h21(vec2(b * .0231 + 9., b * .0053 + q * 23.));
  float big = fb(g.xz * .021), mid = fb(g.xz * .19), tuft = vn(g.xz * 1.3), d = distance(cameraPosition.xz, g.xz) * nearer, amount = grows(g.y, 1. - up.y, L.w, big, mid);
  vec2 off = max(max(pad.xy - g.xz, g.xz - pad.zw), 0.); amount *= smoothstep(.1, .9, length(off)); float crowns = woodsAt(g.xz); amount *= 1. - .8 * smoothstep(.1, .6, crowns); amount *= smoothstep(-.35, 1.3, roadAt(g.xz) + (mid - .5) * 1.1);
  float n = ${many(LEVELS)}${LEVELS[LEVELS.length - 1].blades}., keep = clamp((n - b${leafy ? ` - ${FAN}.` : ''}) / (n * .15), 0., 1.) * step(s3, amount * 1.05);
  float tall = mix(.17, .42, smoothstep(.2, .8, tuft * .6 + mid * .5)) * (.6 + .75 * s1) * (.45 + .55 * amount) * keep * (1. - smoothstep(${(END * 0.6).toFixed(1)}, ${END.toFixed(1)}, d)) * smoothstep(.35, 1.1, distance(cameraPosition, g));
  float turn = s2 * 6.2832; vec2 lean = vec2(sin(turn), cos(turn)) * (.2 + .55 * s3), side = vec2(lean.y, -lean.x) / length(lean), see = normalize(cameraPosition.xz - g.xz + 1e-4); see = vec2(-see.y, see.x); side = normalize(mix(side, see * (dot(side, see) < 0. ? -1. : 1.), .45));
  float gust = vn(g.xz * .075 - blown * .16) * .7 + vn(g.xz * .31 - blown * .42) * .3; vec2 blow = vec2(.83, .55) * (.04 + gale * .3 + gust * gust * (.45 + gale * 1.9)) + side * sin(time * (2.6 + s1 * 2.4) + s2 * 25.) * (.035 + .1 * gale) * (.4 + gust);
  for (int i = 0; i < ${BENT}; i++) { vec2 v = g.xz - bent[i].xz; float l = length(v), p = (1. - smoothstep(.12, .55, l)) * (1. - smoothstep(.3, .8, abs(g.y - bent[i].y))); blow += v / max(l, .05) * p * 1.3; tall *= 1. - .6 * p; }
  for (int i = 0; i < 6; i++) tall *= smoothstep(.38, .78, distance(g.xz, burnt[i].xy) / burnt[i].z + .12 * sin(g.x * 9. + g.z * 7.));   // (burnt away)
  vec2 burn = ashAt(g.xz); float gone = smoothstep(.3, .62, burn.r + (mid - .5) * .5 + (s3 - .5) * .3); gone *= smoothstep(.02, .2, burn.r); tall *= 1. - (.72 + .28 * step(.3, s1)) * gone;
  for (int i = 0; i < 2; i++) { vec2 v = g.xz - under[i].xy, p = abs(vec2(v.x * under[i].w - v.y * under[i].z, v.x * under[i].z + v.y * under[i].w)); tall *= 1. - .78 * smoothstep(.3, -.1, max(p.x - 1., p.y - 2.6)); }   // (cars stand on it)
  float snowy = smoothstep(.15, .9, lying * (.6 + .7 * vn(g.xz * .7))); tall *= mix(1., step(.62, s3) * .85, snowy); if (max(abs(g.x - soft.x), abs(g.z - soft.y)) < 30.) tall *= 1. - .62 * smoothstep(.15, .8, pressed(g.xz).x); lean += blow; float far = length(lean); lean *= min(1., 1.25 / max(far, .01)); far = min(far, 1.25);
${leafy ? `  float leaf = h21(vec2(own * .173 + q * 7., own * .097 + 1.)), kin = vn(g.xz * .16 + 7.) * .62 + s2 * .38; kin = kin < .4 ? 0. : kin < .52 ? 1. : kin < .67 ? 2. : 3.;   // 0 taro, 1 calathea, 2 fern, 3 creeper
  float around = (own - b + leaf * .55) * ${(Math.PI * 2 / FAN).toFixed(4)} + s1 * 6.2832, up1, up2, out1, out2, len, wide; vec2 way = vec2(sin(around), cos(around));
  if (kin < .5) { len = .42 + .36 * s1; wide = .115; out1 = .14; up1 = .8; out2 = .78; up2 = .5 + .3 * leaf; } else if (kin < 1.5) { len = .3 + .16 * s1; wide = .058; out1 = .2; up1 = .62; out2 = .72; up2 = .5 + .35 * leaf; }
  else if (kin < 2.5) { len = .42 + .26 * s1; wide = .085; out1 = .24; up1 = .85; out2 = 1.02; up2 = .3 + .3 * leaf; } else { len = .17 + .1 * s1; wide = .062; out1 = .3; up1 = .5; out2 = .85; up2 = .2 + .4 * leaf; }
  float whole = clamp(tall * 4.2, 0., 1.), grown = (.72 + .38 * leaf) * mix(.75, 1.25, smoothstep(.2, .8, tuft)) * whole; len *= grown; wide *= grown * pow(${LEVELS[0].blades}. / n, .5);
  float kink = mix(1., .3, 1. - whole); vec2 swing = blow * (kin > 2.5 ? .12 : .3); float dip = min(length(swing), .8);
  vec3 one = vec3(way.x * out1, up1 * kink, way.y * out1) * len, two = vec3(way.x * out2 + swing.x, up2 * kink * (1. - .4 * dip), way.y * out2 + swing.y) * len, along = normalize(mix(one, two - one, t) + vec3(0., 1e-4, 0.));
  vec3 across = normalize(vec3(way.y, 0., -way.x) + vec3(0., (leaf - .5) * .5, 0.)), face = normalize(cross(along, across)); if (face.y < 0.) face = -face;
  vec3 placed = g + 2. * t * (1. - t) * one + t * t * two + across * position.x * wide; placed.y += abs(position.x) * wide * .22 * step(.001, tall) - .015; placed += up * dot(placed - g, vec3(-up.x, 0., -up.z)) * 0.;
  vec3 objectNormal = normalize(face + up * .55); vAcross = across; vLeaf = vec4(position.x / max(1., abs(position.x)), t, kin, d); vTone = vec2(s1, leaf);
` : `  float wide = max(.0065 * (.75 + .5 * s2) * pow(${LEVELS[0].blades}. / n, .62), d * .00055) * mix(1., .62, t) * step(.001, tall);
  float kin = h21(floor(g.xz * .16) * .31 + 2.), bloom = step(.962, fract(s1 * 61.7 + s2 * 13.1)) * smoothstep(.5, .62, vn(g.xz * .09 + 5.) * .7 + vn(g.xz * .6) * .3) * (1. - smoothstep(9., 14.5, d)) * (1. - snowy) * step(.3, amount); wide = mix(wide, max(t > .4 ? .011 + .007 * s3 : .0015, d * .0005), bloom); tall *= 1. + .25 * bloom; lean *= 1. - .5 * bloom;   // (some blades are flowers: a stalk with a small head, tilted so it shows from above too)
  float u = mix(t, t < .01 ? .84 * smoothstep(5., 7., d) : t < .4 ? .94 : t < .7 ? .97 : 1., bloom), nod = bloom * (t > .9 ? .03 : t > .4 ? .008 : 0.) * (.7 + .6 * s3) * step(.001, tall);
  vec3 placed = g + vec3(lean.x * u * u * tall - side.y * nod, tall * u * (1. - .28 * far * u) - .02, lean.y * u * u * tall + side.x * nod) + vec3(side.x, 0., side.y) * position.x * wide;
  placed.y -= .21 * snowy * smoothstep(6.5, 10., max(abs(g.x - soft.x), abs(g.z - soft.y)));   // (nearer, the snow itself is raised round them: tracks.js)
  vec3 objectNormal = normalize(up + vec3(side.x, 0., side.y) * position.x * .35 + vec3(lean.x, 0., lean.y) * .3 * t);
`}${leafy ? `  float fine = fb(g.xz * 1.7), flat_ = smoothstep(26., ${(END * 0.8).toFixed(1)}, d); vec3 col = kin < .5 ? mix(vec3(.034, .115, .03), vec3(.075, .19, .04), s2) : kin < 1.5 ? vec3(.032, .1, .042) : kin < 2.5 ? mix(vec3(.05, .15, .028), vec3(.1, .205, .035), s3) : mix(vec3(.06, .16, .035), vec3(.12, .225, .05), s2);
  col = mix(col * (.8 + .4 * fine), meadow(big, mid) * .9, flat_ * .75); vCol = mix(col * mix(.24, 1.12, smoothstep(0., .75, t)), col, flat_ * .8) * (1. - .22 * wet); vCol = mix(vCol, vec3(.018, .015, .012), smoothstep(.12, .5, burn.r + (mid - .5) * .4) * smoothstep(.02, .2, burn.r)); vUp = t;` : `  float fine = fb(g.xz * 1.7), flat_ = smoothstep(18., ${(END * 0.75).toFixed(1)}, d); vec3 col = meadow(big, mid) * (.78 + .45 * fine); col = mix(col, vec3(.27, .235, .11), step(.9, s1) * .55); col *= mix(vec3(1.12, 1., .8), vec3(.88, 1.02, 1.1), s2);
  if (bloom > .5 && t > .4) col = (kin < .38 ? vec3(.5, .49, .44) : kin < .66 ? vec3(.5, .37, .05) : kin < .86 ? vec3(.23, .15, .36) : vec3(.42, .075, .05)) * (.8 + .4 * s1);
  vCol = mix(col * mix(mix(.3, 1.5, t), 1.02, flat_ * .8), vec3(.78, .82, .88), snowy * (.18 + .62 * step(.45, s2)) * smoothstep(-.1, .8, t + flat_ * .5)); vCol *= 1. - .22 * wet; vCol = mix(vCol, vec3(.018, .015, .012), smoothstep(.12, .5, burn.r + (mid - .5) * .4) * smoothstep(.02, .2, burn.r)); vUp = t * (1. - snowy * .7);`}`;
// A leaf, in its fragments: x across it (-1 to 1), y from its root to its tip. Its outline, its veins, its two halves
const CUT = `
  float x = abs(vLeaf.x), y = vLeaf.y, k = vLeaf.z, afar = smoothstep(9., 20., vLeaf.w), half_, vein = 0., tone = 1.; vec3 ink = vCol;
  if (k < .5 || k > 2.5) { float from = k < .5 ? .36 : .12, h = clamp((y - from) / (1. - from), 0., 1.); half_ = y < from ? .055 : min(1., 2.3 * pow(h + .012, .42) * pow(1. - h, .78)); vein = y < from ? 0. : 1. - smoothstep(.0, .09, abs(fract(h * 6. - x * 1.5) - .5) * (.35 + x)); if (y < from) ink *= 1.5; tone = .84 + .3 * smoothstep(.1, .5, abs(fract(h * 6. - x * 1.5) - .5)); }
  else if (k < 1.5) { half_ = y < .1 ? .1 : pow(sin(3.1416 * pow((y - .1) / .9, .8)), .75); float s = abs(fract(y * 7. - x * .9) - .5); vein = (1. - smoothstep(.05, .16, s)) * smoothstep(.98, .6, x / max(half_, .01)); ink = mix(ink, vec3(.2, .3, .105), smoothstep(.2, .34, s) * smoothstep(.12, .3, x) * smoothstep(.95, .7, x / max(half_, .01)) * .62 * (1. - .5 * afar)); if (!gl_FrontFacing) ink = mix(ink, vec3(.1, .03, .05), .55 * (1. - afar)); }
  else { float e = min(1., 2.1 * pow(y + .01, .55) * pow(1. - y, .8)), f = abs(fract(y * 15. - x * 1.1) - .5), leaflet = step(f, .4 * (1. - .55 * x / max(e, .01))); half_ = mix(max(e * leaflet, .045), e * .62, afar); tone = 1.12 - .5 * smoothstep(.15, .42, f) * (1. - afar); }
  if (x > half_) discard; float rib = 1. - smoothstep(.02, .075, x); ink = mix(ink, ink * 1.75 + vec3(.012, .02, .006), max(rib * .8, vein * .42) * (1. - afar * .7)); ink *= tone * (1. - .25 * smoothstep(.72, 1., x / half_)) * (vLeaf.x < 0. ? .9 : 1.06);
  if (vTone.x > .95) ink = mix(ink, k > 1.5 ? vec3(.26, .24, .06) : vec3(.24, .055, .06), smoothstep(.45, 1., y) * (vTone.x > .97 ? .5 : .2)); if (vTone.y > .98) ink = mix(ink, vec3(.2, .13, .045), smoothstep(.55, .95, y + x * .2) * .8);
  diffuseColor.rgb = ink;`;   // (some turn red or yellow towards the tip, and an old one brown)
const LIGHT = THREE.ShaderChunk.lights_lambert_pars_fragment.replace('float dotNL = saturate( dot( geometryNormal, directLight.direction ) );', `
  float dotNL = saturate(dot(geometryNormal, directLight.direction)); dotNL += pow(saturate(dot(-geometryViewDir, directLight.direction)), 3.) * .7 * vUp + pow(saturate(dot(geometryNormal, normalize(directLight.direction + geometryViewDir))), 24.) * .35 * vUp;`);   // (sun through the blades, and a sheen on them)

function grassMaterial(uniforms, leafy) {
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), more = leafy ? 'varying vec4 vLeaf; varying vec2 vTone; varying vec3 vAcross;' : ''; m.customProgramCacheKey = () => (leafy ? 'leaves' : 'grass');
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform sampler2D land; uniform float time, reach, nearer; uniform vec4 pad; uniform vec3 bent[${BENT}]; uniform vec4 under[2]; uniform vec3 burnt[6]; attribute vec2 cell; varying vec3 vCol; varying float vUp;${more}${NOISE}${NATURE}${PRESSED}`)
      .replace('#include <beginnormal_vertex>', place(leafy)).replace('#include <begin_vertex>', 'vec3 transformed = placed;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vCol; varying float vUp;${more}`).replace('#include <color_fragment>', leafy ? CUT : 'diffuseColor.rgb = vCol;')
      .replace('#include <normal_fragment_begin>', leafy ? 'vec3 normal = normalize(normalize(vNormal) - normalize(mat3(viewMatrix) * vAcross) * vLeaf.x * .42), nonPerturbedNormal = normal;' : 'vec3 normal = normalize(vNormal), nonPerturbedNormal = normal;').replace('#include <lights_lambert_pars_fragment>', LIGHT);
  };
  return lit(m);
}

const box = new THREE.Box3(), frustum = new THREE.Frustum(), M = new THREE.Matrix4();
// A level's list of blades is drawn only as far as any blade of it stands at that distance (`many` above; the rest would be
// worked out just to vanish). So each level is split into rings, which share its blades and draw ever fewer of them.
const rings = (LEVELS) => LEVELS.flatMap((l, i) => { const next = LEVELS[i + 1], from = i ? LEVELS[i - 1].to : 0; if (!next) return [{ level: i, to: l.to, blades: l.blades }]; const a = i ? from : l.to * 0.4, at = (d) => { const t = Math.min(1, Math.max(0, (d - a) / (l.to - a))); return l.blades + (next.blades - l.blades) * t * t * (3 - 2 * t); }; return [0.25, 0.4, 0.52, 0.65, 0.77, 0.88, 1].map((k) => a + (l.to - a) * k).map((to, k, all) => ({ level: i, to, blades: Math.min(l.blades, Math.ceil(at(k ? all[k - 1] : from))) })); });

export class Grass {
  constructor(compact = false) {
    // At half density double blade width and space IDs to keep the shader fade in sync.
    this.stride = compact ? 2 : 1;
    this.group = new THREE.Group(); this.uniforms = { ...RANDOM, ...TRACKS, land: { value: null }, time: { value: 0 }, reach: { value: 0 }, nearer: { value: 1 }, pad: { value: new THREE.Vector4(1e6, 1e6, 1e6, 1e6) }, burnt: { value: Array.from({ length: 6 }, () => new THREE.Vector3(1e6, 0, 1)) }, under: { value: [new THREE.Vector4(1e6, 0, 0, 1), new THREE.Vector4(1e6, 0, 0, 1)] }, bent: { value: Array.from({ length: BENT }, () => new THREE.Vector3(0, -1e4, 0)) } };
    this.make(false);
  }
  // Made anew when a map with leaves follows one with grass, or the other way about
  make(leafy) {
    const { stride } = this, LEVELS = leafy ? LEAVES : GRASS, mat = grassMaterial(this.uniforms, leafy); for (const l of this.levels || []) { this.group.remove(l.mesh); l.mesh.geometry.dispose(); l.mesh.material.dispose(); } this.leafy = leafy;
    const lists = LEVELS.map((l) => patch({ blades: Math.ceil(l.blades / stride), seg: l.seg }, stride, leafy)); this.levels = rings(LEVELS).map((l) => { const own = lists[l.level], g = new THREE.InstancedBufferGeometry(), size = Math.ceil(Math.PI * (l.to / CELL + 2) ** 2), cell = new THREE.InstancedBufferAttribute(new Float32Array(size * 2), 2).setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', own.attributes.position); g.setAttribute('normal', own.attributes.normal); g.setIndex(own.index); g.setDrawRange(0, Math.ceil(l.blades / stride) * (LEVELS[l.level].seg * 2 - (leafy ? 0 : 1)) * 3); g.setAttribute('cell', cell); g.instanceCount = 0; const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.renderOrder = -3; this.group.add(mesh); return { to: l.to, size, cell, mesh, count: 0 }; });
  }
  // land: the Land with this map's normals and wetness
  setMap(map, land) {
    const { n, h, half } = map, G = (this.grows = new Uint8Array(n * n)), c = map.meta.course, leafy = map.meta.look === 'tropical'; this.map = map; if (leafy !== this.leafy) this.make(leafy);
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
