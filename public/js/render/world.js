import { BeamGrid } from './beam-grid.js';
import { isDown } from '/shared/sim.js';
// The scene round the map: sky, sun, land and water. Shared by the game and the editor.
import * as THREE from 'three';
import { CELL, DRY, heightAt, waterAt } from '/shared/terrain.js';
import { SAND } from '/shared/sea.js';
import { topAt as floorAt } from '/shared/houses.js';
import { Houses, clearing } from './houses.js';
import { beyond, fortsOf, onAsphalt } from '/shared/fort.js';
import { Ruins } from './ruins.js';
import { Grass, NATURE } from './grass.js';
import { Q } from './quality.js';
import { Wildfires } from './wildfire.js';
import { Flags } from './flags.js';
import { Trees } from './trees.js';
import { Air, HAZE, SHADE, SHADED, Shade, lit } from './light.js';
import { NOISE, RANDOM } from './noise.js';
import { ROCK, STONE } from './rock.js';
import { Clouds, DOME, SKY, makeSky } from './sky.js';
import { RING_GLSL, Spray } from './spray.js';
import { RAINED, Rain } from './rain.js';
import { Sparks } from './sparks.js';
import { Front } from './front.js';
import { Life } from './life.js';
import { farAt, farMountains } from './far.js';
import { edgeAt, seaward, wraps } from './edge.js';
import { PRESSED, TRACKS, Tracks, softGround } from './tracks.js';
const GREY = new THREE.Vector3();

// a mesh with this material is drawn into shadows and nowhere else
export const SHADOW_ONLY = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, visible: false });
const LAND_SHADE = new THREE.MeshBasicMaterial({ visible: false }), NOTHING = new THREE.Scene();
export function makeRenderer(canvas, { antialias = true } = {}) {
  const r = new THREE.WebGLRenderer({ canvas, antialias, powerPreference: 'high-performance' }); canvas.style.background = '#000';   // (what is behind the page's picture shows through the fine edges of leaves)

  r.toneMapping = THREE.CustomToneMapping; r.toneMappingExposure = 0.8; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
  const shadows = r.shadowMap.render; r.shadowMap.render = (lights, scene, camera) => { SHADOW_ONLY.visible = LAND_SHADE.visible = true; try { shadows.call(r.shadowMap, lights, Q.off.shadows ? NOTHING : scene, camera); } finally { SHADOW_ONLY.visible = LAND_SHADE.visible = false; } }; return r;
}

// Crags: what the 2 m between the map's points leave out on steep rock: ribs, gullies and ledges, 0 deep in a crack to 1 on
// a rib. push: how far they stand out where it is too steep to walk (never near by: soldiers would stand inside them)
const CRAGS = `
float rib(vec2 q){ return 1. - abs(vn(q) * 2. - 1.); }
float cragSide(vec2 q, float d){ q += (vec2(vn(q * .021), vn(q * .021 + 40.)) - .5) * 26.; float c = texture(layers, q * vec2(.034, .013) / 32.).g; if (d < 700.) c += (rib(q * vec2(.55, .4)) - .5) * .13 * (1. - smoothstep(350., 700., d)); if (d < 160.) c += (rib(q * vec2(1.7, 1.3) + 3.) - .5) * .09 * (1. - smoothstep(70., 160., d)); return c + .06; }
float cragAt(vec3 p, vec3 n, float d){ vec2 w = n.xz * n.xz; w *= w; w = max(w / (w.x + w.y + 1e-6) - .15, 0.); w /= w.x + w.y; return (w.x > 0. ? cragSide(p.zy, d) * w.x : 0.) + (w.y > 0. ? cragSide(p.xy + 70., d) * w.y : 0.); }
vec3 cragPush(vec3 p, vec3 n){ float s = 1. - n.y, d = distance(p.xz, cameraPosition.xz), k = smoothstep(.4, .62, s) * smoothstep(40., 160., d); if (k <= 0.) return vec3(0.); vec2 w = n.xz * n.xz; w /= w.x + w.y + 1e-6; vec2 a = p.zy, b = p.xy + 70.; return normalize(vec3(n.x, .1, n.z)) * (rib(a * vec2(.034, .013)) * w.x + rib(b * vec2(.034, .013)) * w.y + .4 * (rib(a * vec2(.083, .036) + 5.) * w.x + rib(b * vec2(.083, .036) + 5.) * w.y)) * k * 5.; }`;

// ---- land: tiles of 128 m, each at four levels of detail, with skirts hiding the joins ----
const ROAD = 0.55, TILE = 64, LODS = [1, 2, 4, 8], FAR = [150, 300, 520];
// soft: { exact, reach } for the fine piece of land that snow and mud are shaped in (tracks.js)
function landMaterial(cover, soft = null) {   // cover: 1 where grass stands on it, and it is darker under the blades

  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, cover, RANDOM, ROCK, DOME, TRACKS, soft || {});
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float moist; varying float vWet; varying vec3 vW; varying vec3 vN;' + (soft ? '' : NOISE + CRAGS)).replace('#include <begin_vertex>', '#include <begin_vertex>\nvWet = moist; vN = normal; transformed += cragPush(transformed, normal); vW = transformed;');
    if (soft) s.vertexShader = s.vertexShader.replace('attribute float moist;', `uniform sampler2D exact; uniform float reach; varying float vDeep;${NOISE}${PRESSED}${SOFT}`).replace('#include <beginnormal_vertex>', `
      vec2 q = clamp(position.xz + origin, vec2(3. - reach), vec2(reach - 3.)), c = (q + reach) / ${CELL}.; ivec2 i = ivec2(floor(c)); vec2 f = fract(c); vec4 A = texelFetch(exact, i, 0), B = texelFetch(exact, i + ivec2(1, 0), 0), C = texelFetch(exact, i + ivec2(0, 1), 0), D = texelFetch(exact, i + 1, 0), G = f.x + f.y <= 1. ? A + (B - A) * f.x + (C - A) * f.y : D + (C - D) * (1. - f.x) + (B - D) * (1. - f.y);
      vec3 objectNormal = normalize(vec3(G.y, sqrt(max(.01, 1. - G.y * G.y - G.z * G.z)), G.z)); vWet = G.w; vN = objectNormal; vec2 s2 = softAt(q, G.x, 1. - objectNormal.y, G.w), e2 = pressed(q); float fall = 1. - smoothstep(6.5, 10., max(abs(q.x - soft.x), abs(q.y - soft.y))); vDeep = (s2.x + s2.y) * fall; float bump = (vn(q * 1.3) - .5) * .05 * s2.x / .17;
      vW = vec3(q.x, G.x + (vDeep > .004 ? (vDeep + bump * fall) * (1. - e2.x) + e2.y * min(vDeep * .5, .05) + .006 : -.12), q.y);`).replace(/#include <begin_vertex>[^#]*/, 'vec3 transformed = vW;\n');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vWet; varying vec3 vW; varying vec3 vN; uniform sampler2D atFeet; uniform float cover, nearer; uniform vec4 pad; float pool; vec2 trod, sinks; ${soft ? 'varying float vDeep;' : ''}float crag, coals, stony; vec3 bend, form; ${NOISE}${STONE}${NATURE}${SKY}${RAINED}${PRESSED}${SOFT}${CRAGS}`)
      .replace('#include <color_fragment>', `
      vec3 N0 = normalize(vN); float slope = 1. - N0.y, big = fb(vW.xz * .021), mid = fb(vW.xz * .19), fine = fb(vW.xz * 1.7), grit = vn(vW.xz * 9.), craggy = smoothstep(.13, .3, slope); crag = craggy > 0. ? mix(.5, cragAt(vW, N0, length(vViewPosition)), craggy) : .5; float by = length(vViewPosition), grain = 1., straw = 0.; if (by < 26. && lying < .8) { vec2 L = texture(atFeet, vW.xz * .25).rg; straw = L.g; grain = 1. + (L.r * 2. - 1.) * (1. - smoothstep(9., 26., by)); }   // (grains and small stones, near by)
      float off = roadAt(vW.xz); vec3 grass = meadow(big, mid) * (.72 + .38 * fine + .2 * grit); float under = cover * grows(vW.y, slope, vWet, big, mid) * smoothstep(.1, .9, length(max(max(pad.xy - vW.xz, vW.xz - pad.zw), 0.))) * smoothstep(-.35, 1.3, off + (mid - .5) * 1.1) * (1. - smoothstep(8., 52., distance(cameraPosition.xz, vW.xz) * nearer)); grass *= mix(1., .42 + .16 * tropic, under);
      float crowns = woodsAt(vW.xz), litter = smoothstep(.12, .75, crowns + (mid - .5) * .5 + (fine - .5) * .3); under *= 1. - .8 * smoothstep(.1, .6, crowns); if (litter > 0.) grass = mix(grass, mix(vec3(.052, .036, .02), vec3(.115, .078, .042), fine * .6 + grit * .4) * grain * mix(vec3(1.), vec3(2.1, 1.45, .55), season.x), litter * .85);   // (needles under the spruces)
      float close = under * (1. - smoothstep(5., 22., length(vViewPosition)));
      if (close > .01 && lying < .8) {
        grass = mix(grass, mix(vec3(.026, .024, .012), mix(vec3(.075, .095, .028), vec3(.15, .125, .062), vn(vW.xz * 6.)), smoothstep(.08, .5, straw)) * (.55 + .7 * fine) * mix(vec3(1.), vec3(.62, .8, .5), tropic) * mix(vec3(1.), vec3(1.5, 1., .6), season.x), close * mix(.85, .6, tropic));
      }   // (old leaves and soil between the blades)
      vec2 burn = ashAt(vW.xz); float charred = burn.r + (mid - .5) * .5 + (fine - .5) * .3, ashy = smoothstep(.22, .55, charred) * smoothstep(.02, .2, burn.r);
      if (ashy > 0.) {   // (burnt: black at first, grey with ash once it is cold; a thin line of embers where it eats on, and a few that glow on behind it)
        float cold = 1. - burn.g, flecks = smoothstep(.5, .95, fine * .45 + vn(vW.xz * 17.) * .35 + mid * .3); grass = mix(grass, mix(vec3(.012, .011, .01), vec3(.1, .097, .092), flecks * (.3 + .55 * cold)) * grain, ashy * .95);
        float line = smoothstep(.2, .34, charred) * (1. - smoothstep(.4, .62, charred)) * smoothstep(.35, .7, grit * .7 + fine * .4), last = smoothstep(.7, .92, vn(vW.xz * 21.) * .62 + fine * .42);
        coals = burn.g * (line * .9 + last * .8) * (.6 + .4 * sin(clock * 2.3 + fine * 40.)) * smoothstep(-.3, .5, off);
      }
      vec3 rock = vec3(.2), tint = vec3(1.), dx = dFdx(vW), dy = dFdy(vW); bend = vec3(0.); form = vec3(1., 1., .5); if (slope > .17) { stone(vW, N0, dx, dy, by, tint, form, bend); float band = vn(vec2(vW.y * .55 + fb(vW.xz * .06) * 7., vW.x * .02)), side = fb(vec2(vW.x + vW.z, vW.y * 1.6) * .33);
      rock = mix(vec3(.17, .16, .15), vec3(.36, .34, .31), band * .35 + side * .3 + crag * .35) * tint; rock = mix(rock, rock * vec3(1.16, .98, .78), smoothstep(.45, .75, big * .6 + band * .4)); rock = mix(rock, rock * vec3(.72, .8, .62), smoothstep(.5, .8, mid) * .6); rock *= mix(.42, 1.22, smoothstep(.2, .72, crag)); }   // (rust in some bands, lichen in patches, dark in the cracks)
      vec3 scree = vec3(.29, .265, .23) * (.7 + .5 * grit * fine + .2 * mid) * grain * mix(vec3(1.), tint, smoothstep(.17, .3, slope) * .8), sand = mix(vec3(.36, .31, .22), vec3(.6, .53, .4), tropic) * (.75 + .3 * fine + .12 * grit) * grain, snow = vec3(.8, .83, .88) * (.9 + .07 * fine + .05 * grit) * mix(1., .78 + .14 * mid, season.z);
      float alt = vW.y + (big - .5) * 46. + (mid - .5) * 14.;
      vec3 col = mix(grass, scree, smoothstep(62., 98., alt + 26. * season.y)); col = mix(col, scree, smoothstep(.13, .24, slope + (mid - .5) * .12 - (.5 - crag) * .22)); stony = smoothstep(.22, .36, slope + (form.b - .5) * .16 + (crag - .5) * .3); col = mix(col, rock, stony);
      col = mix(col, snow, smoothstep(98., 130., alt + 34. * season.y + (.5 - crag) * 46.) * (1. - smoothstep(.3, .52, slope + (mid - .5) * .12 + (crag - .5) * .55)));
      float steep = smoothstep(.12, .3, slope + (fine - .5) * .1), shore = mix(vWet + (mid - .5) * .9, 4., steep); col = mix(sand, col, smoothstep(.35, 1.1, shore));
      // a road: packed gravel, two tracks worn by wheels, some grass left between them and a worn verge
      if (off < 3.) { float rim = off + (mid - .5) * .9 + (fine - .5) * .7, way = 1. - smoothstep(-.45, .4, rim), track = smoothstep(.75, .15, abs(off + 1.55 + (mid - .5) * .3)), middle = smoothstep(-2.1, -2.6, off) * smoothstep(-3.6, -3.1, off) * smoothstep(.4, .62, fine * .6 + mid * .4);
        vec3 gravel = vec3(.285, .25, .195) * (.7 + .34 * fine + .2 * grit) * grain * (.9 + .25 * big); gravel = mix(gravel, vec3(.2, .172, .13) * (.8 + .25 * fine) * mix(1., grain, .5), track * .75); gravel = mix(gravel, grass, middle * .6);
        col = mix(col, mix(col, gravel, .3), (1. - smoothstep(.2, 1.7, rim)) * (1. - way)); col = mix(col, gravel, way * (1. - smoothstep(.3, .5, slope))); }
      float damp = (1. - smoothstep(.12, .5, vWet + (fine - .5) * .2)) * (1. - steep); col *= mix(1., .45, damp);
      // snow on the ground, and what feet have done to it and to mud
      float white = snowAt(vW.xz, vW.y, slope, vWet); if (season.z > .5) white *= 1. - (1. - smoothstep(-.7, .6, off + (mid - .5) * .9 + (fine - .5) * .7)) * mix(.5, .86, smoothstep(.75, .15, abs(off + 1.55 + (mid - .5) * .3)));   // (where winter never ends the roads are driven clear, or nobody would see them)
      sinks = softOf(white, slope, vWet); float prints = 1. - smoothstep(22., 30., distance(vW.xz, cameraPosition.xz)); trod = prints > 0. && sinks.x + sinks.y > .002 ? pressed(vW.xz) * prints : vec2(0.); col = mix(col, snow, white);
      float mud = smoothstep(.004, .03, sinks.y) * (1. - smoothstep(.02, .1, sinks.x)); col = mix(col, vec3(.095, .07, .045) * (.7 + .5 * fine), mud * smoothstep(.1, .7, trod.x) * mix(.85, .3, (1. - wet) * smoothstep(.2, .6, vWet))); col = mix(col, col * vec3(.42, .52, .7), smoothstep(.02, .1, sinks.x) * smoothstep(.05, 1., trod.x) * .85);
      // after rain: darker, and water standing in the hollows of flat ground
      pool = wet > .01 ? smoothstep(.02, .1, max(wet * .42 - 1. + fb(vW.xz * .16 + 7.) * 1.05 + (fine - .5) * .13, (trod.x - .6) * wet * .5)) * (1. - white) * (1. - smoothstep(.012, .05, slope)) * (1. - under * .8) * (1. - smoothstep(90., 150., length(vViewPosition))) : 0.; col *= 1. - wet * mix(.42, .06, smoothstep(.4, .7, col.b)) * (1. - damp * .6) - pool * .25;
      diffuseColor.rgb = col;`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(1., form.g, stony), .62, wet);')
      .replace('#include <opaque_fragment>', `outgoingLight += vec3(1.5, .3, .035) * coals * (.13 + .45 * night);
      if (pool > .01) { vec3 V = normalize(vRay); vec2 g = rainAt(vW.xz, clock, length(vRay)) + (vec2(vn(vW.xz * 6. + blown * 2.), vn(vW.xz * 6. - blown * 2. + 9.)) - .5) * .03 * gale; vec3 R = reflect(V, normalize(vec3(-g.x, 1., -g.y))); R.y = abs(R.y); float F = .03 + .97 * pow(1. - saturate(-V.y), 5.); outgoingLight = mix(outgoingLight, outgoingLight * (1. - F) + skyAt(R) * mix(.4, 1., smoothstep(0., .3, R.y)) * F, pool); }
      #include <opaque_fragment>`)
      .replace('#include <normal_fragment_maps>', `
      { vec3 vp = -vViewPosition, sx = dFdx(vp), sy = dFdy(vp), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1), h = crag * 7. * smoothstep(45., 110., length(vViewPosition)); vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); float lim = length(g) / max(abs(det), 1e-9); normal = normalize(normal - g / max(abs(det), 1e-9) * min(1., 1.5 / max(lim, 1e-3))); normal = normalize(normal + mat3(viewMatrix) * bend * stony); }
      { float k = 1. - smoothstep(12., 60., length(vViewPosition)); if (k > .01) { vec2 lean = texture(atFeet, vW.xz * (3.1 / 128.)).ba * 2. - 1.; normal = normalize(normal - k * .5 * mix(1., .35, smoothstep(.05, .15, sinks.x)) * mat3(viewMatrix) * vec3(lean.x, 0., lean.y)); }
        float away = distance(vW.xz, cameraPosition.xz); if (away < 30. && sinks.x + sinks.y > .002) { float e2 = max(.035, away * .004), near2 = 1. - smoothstep(18., 30., away); vec2 x1 = pressed(vW.xz + vec2(e2, 0.)), x0 = pressed(vW.xz - vec2(e2, 0.)), z1 = pressed(vW.xz + vec2(0., e2)), z0 = pressed(vW.xz - vec2(0., e2)); vec2 r2 = vec2((x1.y - x0.y) * .5 - (x1.x - x0.x), (z1.y - z0.y) * .5 - (z1.x - z0.x)) * (sinks.x + sinks.y * 1.4) / (2. * e2); normal = normalize(normal - mat3(viewMatrix) * vec3(r2.x, 0., r2.y) * near2); } }`);
  };
  m.defines = { ...m.defines, LAMPS_OVER: '' }; return lit(m, { fine: true, own: true, tag: soft ? 'soft' : 'land' });
}
// how deep the ground gives way: x snow, y mud (metres); snowAt: how white it is
const SOFT = `
float snowAt(vec2 p, float y, float slope, float w){ y += 34. * season.y; if (y < 84. && lying < .01) return 0.; float n = vn(p * .31) * .6 + vn(p * 1.9) * .4; return max(smoothstep(104., 128., y + (n - .5) * 40.) * (1. - smoothstep(.3, .5, slope)), smoothstep(0., .35, lying * 1.5 - .1 - n * .5) * (1. - smoothstep(.2, .42, slope + (n - .5) * .16)) * smoothstep(.02, .22, w)); }
vec2 softOf(float s, float slope, float w){ float flat_ = 1. - smoothstep(.06, .2, slope); return vec2(s * .17 * (1. - smoothstep(.2, .4, slope)), max(wet * .05, .045 * (1. - smoothstep(.65, 1.15, w))) * flat_ * (1. - s) * smoothstep(-.35, -.1, w) * smoothstep(0., .03, abs(w))); }   // (exactly 0: under a floor or asphalt, where it is firm)
vec2 softAt(vec2 p, float y, float slope, float w){ return softOf(snowAt(p, y, slope, w), slope, w); }`;
export class Land {
  constructor(map, compact = false) { this.compact = compact; this.shadows = new Shade(); this.reach = { value: map.half }; this.group = new THREE.Group(); this.cast = new LandCast(); this.exact = { value: null }; this.coarse = { value: null }; this.span = { value: new THREE.Vector2() }; this.cover = { cover: { value: 0 }, nearer: { value: 1 }, pad: { value: new THREE.Vector4(1e6, 1e6, 1e6, 1e6) } }; this.mat = landMaterial(this.cover); this.setMap(map); }
  setMap(map) {
    this.clear(); this.map = map; this.cast.at = ''; this.reach.value = map.half; this.tracks?.clear(); const n = map.n; this.N = new Float32Array(n * n * 3); this.wet = new Float32Array(n * n); this.near = new Float32Array(n * n); this.shade(0, 0, n - 1, n - 1);
    this.index = LODS.map((s) => tileIndex(TILE / s)); this.tiles = [];
    for (let j = 0; j < n - 1; j += TILE) for (let i = 0; i < n - 1; i += TILE) this.tiles.push({ i, j, x: (i + TILE / 2) * CELL - map.half, z: (j + TILE / 2) * CELL - map.half, lod: -1, mesh: null, geo: [], wet: this.hasWater(i, j) });   // (rivers are narrow: land beside water stays detailed)
    this.far = patches(farLand(map, this.compact), map.half * 0.52, this.bare ? this.plain : this.mat);
    if (this.far.length) this.group.add(...this.far);   // (none with sea all round)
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
    // a beach is sand as high as it reaches (SAND in shared/sea.js), not only at the water's edge
    const sea = this.map.meta.sea; if (sea) for (let j = Math.max(0, j0); j <= Math.min(n - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(n - 1, i1); i++) { const k = j * n + i, up = h[k] - sea.level; if (up > -1 && up < 4) this.wet[k] = Math.min(this.wet[k], 0.4 + Math.max(0, up - 0.4) * 0.22 + 3 * Math.max(0, up - SAND)); }
    // the yard of a military base is trodden ground, bare and sandy like a shore, with a little grass left here and there
    for (const f of fortsOf(this.map)) for (let j = Math.max(0, j0); j <= Math.min(n - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(n - 1, i1); i++) { const x = i * CELL - this.map.half, z = j * CELL - this.map.half, off = beyond(f, x, z), k = j * n + i; if (off > 2.5) continue; const bare = ROAD + 0.35 * Math.max(0, Math.sin(x * 0.31 + z * 0.17) * Math.sin(z * 0.27 - x * 0.11)); if (off <= 0 && this.map.meta.sea) this.wet[k] = bare; else if (this.wet[k] > bare) this.wet[k] = bare + (this.wet[k] - bare) * Math.max(0, off / 2.5) ** 2; }
  }
  // other houses stand on it than before
  built() { const e = this.exact.value, E = e.image.data; for (let k = 0; k < this.wet.length; k++) E[k * 4 + 3] = this.wet[k]; clearing(this.map, this.wet, E); this.paved(E); e.needsUpdate = true; }
  // the asphalt of the bases is as bare as the floor of a house
  paved(E) {
    const { n, half } = this.map; for (const f of fortsOf(this.map)) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = i * CELL - half, z = j * CELL - half; if (Math.abs(x - f.x) < 90 && Math.abs(z - f.z) < 90 && onAsphalt(f, x, z, 1)) E[(j * n + i) * 4 + 3] = 0;
    }
  }
  // the map for shaders: height, normal x and z, height over water. `exact` has every point; `coarse` every second one,
  // smoothed between, and goes on past the edges mirrored as the far land does (uv = (place + span.x) * span.y)
  textures() {
    const { n, h, half } = this.map, c = (n + 1) >> 1, E = new Float32Array(n * n * 4), C = new Uint16Array(c * c * 4), H = THREE.DataUtils.toHalfFloat;
    for (let k = 0; k < n * n; k++) { E[k * 4] = h[k]; E[k * 4 + 1] = this.N[k * 3]; E[k * 4 + 2] = this.N[k * 3 + 2]; E[k * 4 + 3] = this.wet[k]; } clearing(this.map, this.wet, E); this.paved(E);
    for (let j = 0; j < c; j++) for (let i = 0; i < c; i++) for (let q = 0; q < 4; q++) C[(j * c + i) * 4 + q] = H(E[(j * 2 * n + i * 2) * 4 + q]);
    this.shadows.setMap(this.map); const e = new THREE.DataTexture(E, n, n, THREE.RGBAFormat, THREE.FloatType), s = new THREE.DataTexture(C, c, c, THREE.RGBAFormat, THREE.HalfFloatType); s.minFilter = s.magFilter = THREE.LinearFilter; wraps(s, this.map); e.needsUpdate = s.needsUpdate = true;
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
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('moist', new THREE.BufferAttribute(A, 1)); g.setIndex(this.index[l]); g.computeBoundingSphere(); return (t.geo[l] = g);
  }
  // who: 0 the picture's own camera, 1 the second one of split screen. Each remembers how fine it had every tile
  update(eye, who = 0) {
    const above = eye.y - heightAt(this.map, eye.x, eye.z);
    let built = 0;
    for (const t of this.tiles) {
      const d = Math.hypot(Math.max(0, Math.abs(eye.x - t.x) - 64), Math.max(0, Math.abs(eye.z - t.z) - 64), above); let l = 0; const most = t.wet ? 1 : 3; while (l < most && d > (this.compact ? MOBILE_FAR : FAR)[l] * (t.had?.[who] <= l ? 1.08 : 1)) l++;
      if (t.mesh && !t.geo[l] && built >= 2) continue; (t.had ||= [])[who] = l; if (l === t.lod) continue; if (!t.geo[l]) built++;   // (a few new ones a frame: no hitch)
      if (!t.mesh) { t.mesh = new THREE.Mesh(this.geometry(t, l), this.bare ? this.plain : this.mat); t.mesh.receiveShadow = true; this.group.add(t.mesh); } else t.mesh.geometry = this.geometry(t, l);
      t.lod = l;
    }
  }
  changed(x, z, r) {   // the land was sculpted here
    this.cast.at = '';
    const { half, n } = this.map, c = (v) => Math.round((v + half) / CELL), g = Math.ceil(r / CELL) + 6; this.shade(c(x) - g, c(z) - g, c(x) + g, c(z) + g);
    for (const t of this.tiles) if (t.i <= c(x) + g && t.i + TILE >= c(x) - g && t.j <= c(z) + g && t.j + TILE >= c(z) - g) { t.geo.forEach((q) => q?.dispose()); t.geo = []; if (t.mesh) t.mesh.geometry = this.geometry(t, t.lod); }
  }
  // one colour in place of all its detail, or back again (testing only)
  async prepare(renderer, camera, scene) {   // its shader made in the background, so the first time doesn't stop the game
    if (this.plain) return; const m = lit(new THREE.MeshLambertMaterial({ color: 0x4d5a2a }), { tag: 'plain' }), both = new THREE.Group(); for (const shade of [true, false]) { const o = new THREE.Mesh((this.far[0] || this.cast.mesh).geometry, m); o.receiveShadow = shade; both.add(o); } await renderer.compileAsync(both, camera, scene); this.plain = m;
  }
  strip(on) { this.bare = on; const m = on ? this.plain : this.mat; for (const o of this.group.children) o.material = m; }
  soften() { this.tracks = new Tracks(); this.soft = softGround(landMaterial(this.cover, { exact: this.exact, reach: this.reach })); }
  // the soft ground round `focus`: only where there is some. (Mud under grass is not raised, only shaded: nobody sees the difference)
  tread(camera, focus, bodies) {
    if (!this.tracks) return; if (!Q.prints || Q.off.prints || Q.off.land) { if (this.tracks.count) this.tracks.clear(); this.soft.visible = false; TRACKS.soft.value.w = 0; return; } const m = this.map, y = heightAt(m, focus.x, focus.z), i = Math.round((focus.x + m.half) / CELL), j = Math.round((focus.z + m.half) / CELL); let damp = SHADE.lying.value > 0.02 || y > 78; for (let b = -6; b <= 6 && !damp; b += 2) for (let a = -6; a <= 6 && !damp; a += 2) if (this.wet[(j + b) * m.n + i + a] < 1.15) damp = true;
    const { x, y: z } = this.soft.place(focus); this.tracks.update(camera.position, bodies); this.soft.visible = damp; TRACKS.soft.value.set(focus.x, focus.z, 11, damp ? 1 : 0); if (damp) this.soft.cull(camera, x, z, (a, b) => heightAt(m, a, b), SHADE.lying.value > 0.1 || y > 78);
  }
  clear() { for (const t of this.tiles || []) t.geo.forEach((q) => q?.dispose()); for (const o of this.far || []) o.geometry.dispose(); this.group.clear(); }
}
// The land's own shadow. It is cast by one piece of it, as fine as the land near by, no larger than the shadow map needs: what the map
// reaches, and further towards the sun (from 24 m on the baked shade has it as well). Whole tiles took seven times the triangles
const TOWARDS = 60, STEP = 4;
class LandCast {
  constructor() { this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), LAND_SHADE); this.mesh.castShadow = true; this.mesh.frustumCulled = false; this.at = ''; }
  update(map, x, z, reach, sun) {
    const l = Math.hypot(sun.x, sun.z) || 1, cell = (v) => Math.floor((v + map.half) / CELL / STEP) * STEP, end = (v) => Math.ceil((v + map.half) / CELL / STEP) * STEP, on = (v) => Math.min(map.n - 1, Math.max(0, v)), far = (v) => Math.ceil(Math.abs(v) / l * TOWARDS / 8) * 8 * Math.sign(v), a = far(sun.x), b = far(sun.z), R = reach + 4;
    const i0 = on(cell(x - R + Math.min(0, a))), i1 = on(end(x + R + Math.max(0, a))), j0 = on(cell(z - R + Math.min(0, b))), j1 = on(end(z + R + Math.max(0, b))), key = [i0, i1, j0, j1].join(); if (key === this.at) return; this.at = key;
    const w = i1 - i0 + 1, d = j1 - j0 + 1, n = w * d, g = this.mesh.geometry; if (w < 2 || d < 2) { g.setDrawRange(0, 0); return; }
    if (!(g.attributes.position?.count >= n)) { g.dispose(); this.mesh.geometry = new THREE.BufferGeometry(); this.mesh.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array((n + 1500) * 3), 3).setUsage(THREE.DynamicDrawUsage)); this.mesh.geometry.setIndex(new THREE.BufferAttribute(new Uint16Array((n + 1500) * 6), 1).setUsage(THREE.DynamicDrawUsage)); this.size = ''; }
    const { position } = this.mesh.geometry.attributes, P = position.array; let o = 0; for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { P[o++] = i * CELL - map.half; P[o++] = map.h[j * map.n + i]; P[o++] = j * CELL - map.half; } position.clearUpdateRanges(); position.addUpdateRange(0, o); position.needsUpdate = true;
    if (this.size !== `${w},${d}`) { this.size = `${w},${d}`; const { index } = this.mesh.geometry, I = index.array; let q = 0; for (let j = 0; j < d - 1; j++) for (let i = 0; i < w - 1; i++) { const k = j * w + i; I[q++] = k; I[q++] = k + w; I[q++] = k + 1; I[q++] = k + 1; I[q++] = k + w; I[q++] = k + w + 1; } index.clearUpdateRanges(); index.addUpdateRange(0, q); index.needsUpdate = true; this.mesh.geometry.setDrawRange(0, q); }
  }
}
function tileIndex(c) { const W = c + 3, I = []; for (let b = 0; b < W - 1; b++) for (let a = 0; a < W - 1; a++) { const k = b * W + a; I.push(k, k + W, k + 1, k + 1, k + W, k + W + 1); } return new THREE.BufferAttribute(new Uint16Array(I), 1); }
// the land carries on past the edge, mirrored and coarse, so the map has no visible end
const MOBILE_FAR = [80, 175, 340];
function farLand(map, compact) {
  const deep = map.meta.sea ? map.meta.sea.level - 6 : null;   // (nobody sees the bed out there)
  const S = compact ? 24 : 16, H = map.half, E = H * 2.6, c = Math.round(E * 2 / S), P = [], A = [], I = [];
  for (let j = 0; j <= c; j++) for (let i = 0; i <= c; i++) { const x = i * S - E, z = j * S - E, out = Math.max(Math.abs(x), Math.abs(z)) - H; P.push(x, edgeAt(map, x, z) - (out < 0 ? 7 : out < 1 ? 0.6 : 0), z); A.push(4); }
  for (let j = 0; j < c; j++) for (let i = 0; i < c; i++) { const x = (i + 0.5) * S - E, z = (j + 0.5) * S - E; if (Math.abs(x) < H - S && Math.abs(z) < H - S) continue; const k = j * (c + 1) + i; if (deep !== null && [k, k + 1, k + c + 1, k + c + 2].every((q) => P[q * 3 + 1] < deep)) continue; I.push(k, k + c + 1, k + 1, k + 1, k + c + 1, k + c + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('moist', new THREE.Float32BufferAttribute(A, 1)); g.setIndex(I); g.computeVertexNormals(); return g;
}

// Group the existing pairs of triangles by location. Shared vertex buffers
// preserve the normals at every seam. Bounds include all four corners.
function patches(geometry, size, material) {
  const pos = geometry.attributes.position, indices = geometry.index.array;
  const bins = new Map(), point = new THREE.Vector3();
  for (let i = 0; i < indices.length; i += 6) {
    const k = indices[i], key = Math.floor(pos.getX(k) / size) + 1024 * Math.floor(pos.getZ(k) / size);
    let bin = bins.get(key);
    if (!bin) bins.set(key, bin = { box: new THREE.Box3(), list: [] });
    for (let j = i; j < i + 6; j++) {
      bin.list.push(indices[j]);
      bin.box.expandByPoint(point.fromBufferAttribute(pos, indices[j]));
    }
  }
  return Array.from(bins.values(), ({ box, list }) => {
    const g = new THREE.BufferGeometry();
    for (const [name, attr] of Object.entries(geometry.attributes)) g.setAttribute(name, attr);
    g.setIndex(list);
    g.boundingBox = box;
    g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    const mesh = new THREE.Mesh(g, material);
    mesh.matrixAutoUpdate = false;
    return mesh;
  });
}

// ---- water at each lake's and river's own height ----
// It mirrors the sky and the mountains, which it finds by stepping along the reflected ray over a small copy of the
// map's heights: far cheaper than drawing the scene twice. Where a river runs down a cliff it breaks up and turns white.
const WATER_VS = `attribute float depth; attribute vec2 flow; attribute float fall; varying float vD; varying float vFall; varying vec2 vF; varying vec3 vW;
void main(){ vD = depth; vF = flow; vFall = fall; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const WATER_FS = `uniform float time, thick, sunk; uniform vec2 ocean; uniform vec3 sun; uniform highp sampler2D coarse; uniform vec2 span; varying float vD; varying float vFall; varying vec2 vF; varying vec3 vW;${NOISE}${HAZE}${SHADED}${NATURE}${SKY}${RING_GLSL}${RAINED}
float fine0(vec2 p){ return vn(p * 1.7 + time * .15) * .55 + vn(p * 4.3 - time * .2) * .45; }
vec2 grad(vec2 p){ float e = .12, a = fb(p); return vec2(fb(p + vec2(e, 0.)) - a, fb(p + vec2(0., e)) - a) / e; }
vec4 landAt(vec2 p){ vec4 L = textureLod(coarse, (p + span.x) * span.y, 0.); L.x += 13. * smoothstep(.15, .6, woodsAt(p)); return L; }   // (a wood counts as higher ground, and is dark green below)
// what a ray from the water meets: the land's colour, and how surely (0: only sky)
vec4 mirrored(vec3 o, vec3 d, float sea){   // (sea: longer steps, since waves break the picture up anyway, and an end where only sea can follow)
  float grow = mix(1.25, 1.55, sea), t = 2.5, was = 0., close = 1., a = 1.; vec4 L; bool hit = false; float best = 2.5;
  for (int i = 0; i < 26; i++) { vec3 p = o + d * t; if (p.y > 230. || (sea > .5 && t > 700.)) break; L = landAt(p.xz); if (p.y < L.x) { hit = true; break; } float c = (p.y - L.x) / t; if (c < close) { close = c; best = t; } was = t; t *= grow; }
  if (!hit) { a = 1. - smoothstep(0., .035, close); if (a <= 0.) return vec4(0.); t = best; }   // (a near miss counts a little, so outlines are soft)
  else for (int i = 0; i < 5; i++) { float m = (was + t) * .5; vec3 p = o + d * m; if (p.y < landAt(p.xz).x) t = m; else was = m; }
  vec3 p = o + d * t; L = landAt(p.xz); vec3 n = normalize(vec3(L.y, sqrt(max(.02, 1. - L.y * L.y - L.z * L.z)), L.z)); float slope = 1. - n.y, big = fbNear(p.xz * .021), alt = p.y + (big - .5) * 46.;
  vec3 c = mix(meadow(big, .5), vec3(.29, .265, .23), max(smoothstep(62., 98., alt + 26. * season.y), smoothstep(.13, .24, slope))); c = mix(c, vec3(.27, .255, .235), smoothstep(.22, .36, slope)); c = mix(c, vec3(.86, .89, .94), smoothstep(104., 128., alt + 34. * season.y) * (1. - smoothstep(.3, .52, slope)));
  c = mix(mix(vec3(.36, .31, .22), vec3(.6, .53, .4), tropic), c, max(smoothstep(.35, 1.1, L.w), smoothstep(.15, .35, slope)));
  c = mix(c, mix(vec3(.03, .052, .026), vec3(.11, .07, .022), season.x), smoothstep(.1, .4, woodsAt(p.xz))); c = mix(c, vec3(.84, .87, .92), smoothstep(.2, .6, lying) * (1. - smoothstep(.2, .42, slope))); vec2 l = lightAt(p.xz); c *= lampCol * max(dot(n, sun), 0.) * l.x + (skyCol + flash * .5) * l.y; return vec4(haze(c, p - o, thick), a);
}
void main(){
  // seen from below: the sky through a round window overhead, broken by the ripples, and beyond it the dark water mirrored
  if (!gl_FrontFacing) {
    if (sunk < .5) discard;   // (the back of a waterfall, from outside)
    vec3 L = normalize(vW - cameraPosition); vec2 b = grad(vW.xz * .8 + time * vec2(.22, .13)) * .16 + grad(vW.xz * 2.3 - time * vec2(.3, .2)) * .07 + ringAt(vW.xz, time) * .8; vec3 n = normalize(vec3(-b.x, 1., -b.y)); float c = dot(L, n), open = smoothstep(.6, .74, c);
    vec3 r = normalize(vec3(L.x * 1.33 + n.x * .4, max(.08, sqrt(max(0., 1. - 1.77 * (1. - c * c)))), L.z * 1.33 + n.z * .4)), deep = vec3(.018, .062, .06) * bright * (.35 + .65 * lightAt(vW.xz).x), up = mix(deep * 1.7, skyAt(r) * vec3(.62, .86, .82), open); up += lampCol * pow(max(dot(r, sun), 0.), 90.) * open * .8;
    gl_FragColor = vec4(haze(up, vW - cameraPosition, thick), 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    return;
  }
  float sea = ocean.x * (1. - smoothstep(.03, .5, abs(vW.y - ocean.y))); vec3 V = cameraPosition - vW; float dist = length(V); V /= dist; float sp = length(vF); vec2 dir = sp > .01 ? vF / sp : vec2(0.); float white = smoothstep(.12, .55, vFall);
  // ripples: carried along with the flow, in two layers that take turns so the pattern never stretches
  vec2 drift = sp > .01 ? vF * (1.6 + white * 2.5) : vec2(.22, .13); float t0 = fract(time * .35), t1 = fract(time * .35 + .5), k = abs(t0 * 2. - 1.);
  vec2 g = mix(grad(vW.xz * .55 - drift * t0 * 1.6), grad(vW.xz * .55 - drift * t1 * 1.6 + 5.3), k) * (.07 + .16 * min(sp, 1.)) + grad(vW.xz * 1.9 + time * vec2(.35, -.22)) * .03 + grad(vW.xz * 5.3 - time * vec2(.5, .31)) * .012 * (1. - smoothstep(8., 40., dist)); g *= 1. / (1. + dist * .025);
  // the open sea: long swell under the ripples, which one sees much further off, and shorter waves across it
  if (sea > .5) { vec2 far = vec2(1.) / (1. + dist * vec2(.0025, .007)); g += grad(vW.xz * .034 + time * vec2(.045, .02)) * .05 * far.x + grad(vW.xz * .13 - time * vec2(.09, -.13)) * .045 * far.y; }
  g *= .7 + gale * .9; g += ringAt(vW.xz, time) + rainAt(vW.xz, time, dist);
  vec3 N = normalize(vec3(dir.x * vFall - g.x, 1., dir.y * vFall - g.y)), R = reflect(-V, N); R.y = abs(R.y) + .002; R.y += sea * .16 * (1. - R.y); R = normalize(R);   // (far out one sees the sides of the waves that lean this way: they show the sky higher up)
  float nv = dot(N, V), F = .02 + .98 * pow(1. - mix(max(nv, 0.), .5 * (nv + sqrt(nv * nv + .035)), sea), 5.); F = mix(F, F * .35, white);
  vec3 sky = skyAt(R); if (sea > .5) sky = mix(sky, mix(airCol, topCol, .5), .7 * smoothstep(120., 1400., dist));   // (so many waves in one point of the picture: no single cloud shows in them)
  if (white < .95 && (sea < .5 || dist < 300.)) { vec4 m = mirrored(vW + vec3(0., .05, 0.), R, sea); sky = mix(sky, m.rgb, m.a * (1. - sea * smoothstep(170., 300., dist))); }
  float path = max(vD, 0.) / max(.3, V.y); vec2 light = lightAt(vW.xz); vec3 body = mix(mix(vec3(.085, .135, .095), mix(vec3(.05, .2, .19), vec3(.06, .42, .4), tropic), sea), mix(vec3(.010, .042, .05), mix(vec3(.007, .045, .075), vec3(.004, .075, .13), tropic), sea), 1. - exp(-path * mix(.55, .2 - .1 * tropic, sea))) * (.45 + .55 * light.x) * bright;
  vec3 col = mix(body, sky, F) + lampCol * .85 * pow(max(dot(normalize(R + vec3(grad(vW.xz * 7. + time * .6), 0.).xzy * .05), sun), 0.), 900.) * 6. * (1. - white) * light.x;
  // foam: streaks where it runs fast, a broken edge that laps at a still shore
  float nearby = 1. - smoothstep(60., 260., dist), s = 0., fine = .5;
  if (sp > .3) { s = 0.; fine = 0.; for (int i = 0; i < 5; i++) { vec2 q = vW.xz * 2.3 + dir * float(i) * mix(.4, .62, white), u = q * 2.7; s += mix(vn(q - drift * t0 * 5.), vn(q - drift * t1 * 5. + 9.), k) * .2; fine += mix(vn(u - drift * t0 * 13.), vn(u - drift * t1 * 13. + 5.), k) * .2; } }
  float streak = s * .55 + fine * .45, run = smoothstep(.02, .3, vFall), fast = smoothstep(.57, .72, streak + run * .1 - vD * .02) * run, lap = vD + (fb(vW.xz * 1.6 + time * .12) - .5) * .16, edge = (1. - smoothstep(.0, .11, lap)) * .4 + smoothstep(.6, 1., sin(lap * 26. + time * 1.1 + fb(vW.xz * .5) * 9.)) * (1. - smoothstep(.05, .32, lap)) * .22 * nearby;
  if (sea > .5 && vD < 1.6) edge = max(edge, smoothstep(.72, 1., sin(vD * 5. + time * .8 + fb(vW.xz * .06) * 7.)) * smoothstep(.35, .62, fine0(vW.xz)) * (1. - smoothstep(.5, 1.5, vD)) * .75 * nearby);   // (surf, rolling in over the shallows)
  float foam = clamp(max(mix(fast * .6, .72 + .5 * (streak - .3), white), edge), 0., .97); vec3 froth = mix(vec3(.74, .8, .82), mix(vec3(.36, .47, .53), vec3(.86, .9, .92), smoothstep(.34, .62, streak)), white) * (.42 + .55 * max(dot(normalize(vec3(dir.x * vFall, 1., dir.y * vFall)), sun), 0.) * light.x) * (bright + flash * .4); col = mix(col, froth, foam);
  float a = mix(1. - exp(-path * mix(1.15, .5, sea)), 1., F); a = max(a, foam) * smoothstep(0., mix(.05, .55, white), vD + (streak - .5) * white * .9);
  gl_FragColor = vec4(haze(col, vW - cameraPosition, thick), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
function farSea(map) {
  const H = map.half, E = H * 2.5, S = 16, B = 128, y = map.meta.sea.level, way = seaward(map), P = [], D = [], I = [], deep = (x, z) => y - edgeAt(map, x, z);
  const quad = (x0, z0, x1, z1, d) => { const k = P.length / 3; P.push(x0, y, z0, x1, y, z0, x0, y, z1, x1, y, z1); D.push(...d); I.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); };
  for (let z = -E; z < E; z += B) for (let x = -E; x < E; x += B) {
    if (x >= -H && x < H && z >= -H && z < H) continue; let low = 99, high = -99; for (let b = 0; b <= B; b += S) for (let a = 0; a <= B; a += S) { const d = deep(x + a, z + b); low = Math.min(low, d); high = Math.max(high, d); }
    if (high < 0) continue; if (low > 6) { quad(x, z, x + B, z + B, [14, 14, 14, 14]); continue; }
    for (let b = 0; b < B; b += S) for (let a = 0; a < B; a += S) { const d = [deep(x + a, z + b), deep(x + a + S, z + b), deep(x + a, z + b + S), deep(x + a + S, z + b + S)]; if (d.some((v) => v > 0)) quad(x + a, z + b, x + a + S, z + b + S, d); }
  }
  // (on a coast not on the landward side, where the far mountains stand)
  const lines = [-9000, -4500, -2600, -E, -640, 0, 640, E, 2600, 4500, 9000]; for (let j = 0; j < lines.length - 1; j++) for (let i = 0; i < lines.length - 1; i++) { const [x0, x1, z0, z1] = [lines[i], lines[i + 1], lines[j], lines[j + 1]], x = (x0 + x1) / 2, z = (z0 + z1) / 2; if (Math.max(Math.abs(x), Math.abs(z)) < E || (way[0] || way[1]) && x * way[0] + z * way[1] < -0.35 * Math.hypot(x, z)) continue; quad(x0, z0, x1, z1, [14, 14, 14, 14]); }
  const N = P.length / 3, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('depth', new THREE.Float32BufferAttribute(D, 1)); g.setAttribute('flow', new THREE.Float32BufferAttribute(new Float32Array(N * 2), 2)); g.setAttribute('fall', new THREE.Float32BufferAttribute(new Float32Array(N), 1)); g.setIndex(I); return g;
}
export class Water {
  constructor(map, land) { this.land = land; this.mat = new THREE.ShaderMaterial({ vertexShader: WATER_VS, fragmentShader: WATER_FS, transparent: true, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false, uniforms: { ...SHADE, ...DOME, sunk: { value: 0 }, ocean: { value: new THREE.Vector2() },   // (is there a sea, and how high it lies: lakes and rivers on the same map stay as they are)
     coarse: land.coarse, span: land.span, rings: { value: Array.from({ length: 12 }, () => new THREE.Vector4(0, 0, -99, 0)) }, ringing: { value: 0 }, time: { value: 0 }, sun: SHADE.lamp, thick: { value: 0.001 } } }); this.mesh = new THREE.Group(); this.setMap(map); }
  setMap(map) {
    this.land.textures(); this.falls = []; const { n, h, w, half } = map, id = new Int32Array(n * n).fill(-1), P = [], D = [], F = [], S = [], I = [];
    const lv = (i, j) => (i < 0 || j < 0 || i >= n || j >= n ? DRY : w[j * n + i]);
    const vert = (i, j) => {
      const k = j * n + i; if (id[k] >= 0) return id[k]; const y = w[k]; let gx = 0, gz = 0;
      for (const s of [3, 6]) { const a = lv(i - s, j), b = lv(i + s, j), c = lv(i, j - s), d = lv(i, j + s); gx += ((a > DRY ? a : y) - (b > DRY ? b : y)) / s; gz += ((c > DRY ? c : y) - (d > DRY ? d : y)) / s; }
      const l = Math.hypot(gx, gz), sp = l < 0.004 ? 0 : Math.min(1.3, 0.35 + l * 5); P.push(i * CELL - half, y, j * CELL - half); D.push(y - h[k]); F.push(l ? gx / l * sp : 0, l ? gz / l * sp : 0); S.push(Math.min(2, l / 8)); if (l > 1) this.falls.push({ x: i * CELL - half, y, z: j * CELL - half, dx: gx / l, dz: gz / l, fall: l / 8, depth: y - h[k] }); return (id[k] = P.length / 3 - 1);
    };
    // open water over deep ground is flat and one colour: one square for sixteen times sixteen
    const sea = map.meta.sea, B = 16, wide = Math.ceil((n - 1) / B), big = new Uint8Array(wide * wide); if (sea) for (let v = 0; v < wide; v++) for (let u = 0; u < wide; u++) {
      let deep = (u + 1) * B < n && (v + 1) * B < n; for (let b = 0; b <= B && deep; b++) for (let a = 0; a <= B; a++) { const k = (v * B + b) * n + u * B + a; if (w[k] !== sea.level || h[k] > sea.level - 6) { deep = false; break; } }
      if (deep) { big[v * wide + u] = 1; const a = vert(u * B, v * B), b = vert((u + 1) * B, v * B), c = vert(u * B, (v + 1) * B), d = vert((u + 1) * B, (v + 1) * B); I.push(a, c, b, b, c, d); }
    }
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      if (sea && big[Math.floor(j / B) * wide + Math.floor(i / B)]) continue;
      // Reject dry cells before allocating corner lists.
      if (this.land.compact && w[j * n + i] <= DRY) continue;
      const q = [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]]; if (q.some(([a, b]) => w[b * n + a] <= DRY) || q.every(([a, b]) => w[b * n + a] < h[b * n + a])) continue; const [a, b, c, d] = q.map((v) => vert(...v)); I.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('depth', new THREE.Float32BufferAttribute(D, 1)); g.setAttribute('flow', new THREE.Float32BufferAttribute(F, 2)); g.setAttribute('fall', new THREE.Float32BufferAttribute(S, 1)); g.setIndex(I); for (const o of this.mesh.children) o.geometry.dispose();
    this.mesh.clear();
    for (const o of patches(g, 128, this.mat)) { o.renderOrder = 1; this.mesh.add(o); }
    // the open sea beyond the edge: fine squares where it meets the mirrored shore, large ones out to the horizon
    this.mat.uniforms.ocean.value.set(sea ? 1 : 0, sea?.level || 0); if (sea) { const o = new THREE.Mesh(farSea(map), this.mat); o.renderOrder = 1; o.frustumCulled = false; this.mesh.add(o); }
    this.mesh.visible = this.mesh.children.length > 0;
  }
}

const lampOrigin = new THREE.Vector3(), lampAxis = new THREE.Vector3();
const B1 = new THREE.Vector3(), B2 = new THREE.Vector3();
export class World {
  constructor(map, { shadow = 2048, reach = 42, grass = true, cloudTile, compact = false } = {}) {
    this.people = new THREE.Group(); this.motors = new THREE.Group(); this.without = new Set();   // (soldiers and cars, each in a group of their own)
    this.scene = new THREE.Scene(); this.scene.add(this.people, this.motors); this.scene.fog = new THREE.FogExp2(0xffffff, 0.00055); this.thick = 0.00055; this.reach = reach; this.air = new Air(); this.clouds = new Clouds(cloudTile); this.jumped = true;
    // These are identity containers. Rebuilding either matrix forces every skeleton
    // below it to update and undoes SoldierView.glide on frames between poses.
    if (compact) this.scene.matrixAutoUpdate = this.people.matrixAutoUpdate = false;
    this.houses = new Houses(this.scene); this.houses.shatter = (at, w) => this.fight?.glass(at, w); this.ruins = new Ruins(this); this.wild = new Wildfires(this); this.sun = new THREE.DirectionalLight(0xffffff, 1); this.sun.castShadow = true; this.sun.shadow.mapSize.set(shadow, shadow); this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.04; Object.assign(this.sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 260 });
    this.sky = makeSky(); this.far = farMountains(compact); this.scene.add(this.far); this.open = new THREE.HemisphereLight(0xffffff, 0xffffff, 1); this.scene.add(this.sun, this.sun.target, this.open, this.sky);
    this.land = new Land(map, compact); this.water = new Water(map, this.land); this.scene.add(this.land.group, this.land.cast.mesh, this.water.mesh); this.spray = new Spray(this.water); this.scene.add(this.spray.group); this.rain = new Rain(this.land); this.sparks = new Sparks(); this.scene.add(this.rain.group, this.sparks.group); this.grass = grass ? new Grass(compact) : null; if (grass) { this.scene.add(this.grass.group); this.land.cover.cover.value = 1; this.land.cover.pad = this.grass.uniforms.pad; this.land.cover.nearer = this.grass.uniforms.nearer; this.land.soften(); this.scene.add(this.land.soft); this.front = new Front(this.sparks, (x, z) => (Math.hypot(x, z) > 1400 ? Math.max(this.far.lowered(x, z, farAt(x, z)), (this.map || map).meta.sea ? 0 : -1e9) : edgeAt(this.map || map, x, z))); this.life = new Life(this.sparks); this.scene.add(this.front.group, this.life.mesh); } this.setMap(map, true); this.air.update(0, 0);
  }
  // what the map looks like: colours of ground, trees and light (meta.look). season: x autumn, y northern, z winter
  look(look) { this.air.look = look; SHADE.tropic.value = look === 'tropical' ? 1 : 0; SHADE.season.value.set(...['autumn', 'northern', 'winter'].map((q) => (q === look ? 1 : 0))); }
  setMap(map, first) { this.look(map.meta.look); this.wild.setMap(map); this.life?.setMap(map); this.fight?.clear(); this.far.open(seaward(map)); if (!first) { this.land.setMap(map); this.water.setMap(map); } this.map = map; this.houses.set(map); this.ruins.clear(); this.ruins.first(); this.spray.setMap(map); this.grass?.setMap(map, this.land); this.trees?.setMap(map); }
  // houses were put up or taken away
  built(some = false) { this.houses.set(this.map, some); this.ruins.clear(); this.ruins.first(); this.land.built(); }
  // blocks of a house were broken (net.js, onBroke)
  broke(o) { this.ruins.waits.push(o); }   // (drawn in turn, Ruins.update: two houses that fall at once would stop the picture)
  // the woods (trees.js, loadTrees): added when their models are here
  addTrees(A, antialias = true) { this.trees = new Trees(A, SHADOW_ONLY, antialias); this.scene.add(this.trees.group); this.trees.setMap(this.map); }
  // the trees run down (shared/trees.js): they crack, fall and throw up what lies there
  // second: the other camera of split screen, or null. What is made only once for both pictures goes by whoever is nearer to it
  nearer(eye, p) { const e = this.second?.position; return e && (e.x - p.x) ** 2 + (e.z - p.z) ** 2 < (eye.x - p.x) ** 2 + (eye.z - p.z) ** 2 ? e : eye; }
  timber(down, dt, eye) {
    this.trees?.timber(down, dt, { crack: (x, y, z, r) => { this.sound?.snap(x, y, z, r); this.chips(x, y, z, eye, 14, 2.6); }, thud: (x, y, z, r, at) => { this.sound?.thud(x, y, z, r); for (const [a, b, c] of at) { this.chips(a, b + 0.3, c, eye, 5, 1.6); this.dust(a, b + 0.3, c, eye); } } });
  }
  // the battle's flags; team: ours
  raise(battle, team, dt) { if (battle || this.flags) (this.flags ??= new Flags(this.scene)).update(battle?.flags || [], team, this.map, dt); }
  // what burns (shared/fire.js); now: the match's clock
  burn(fire, now, dt, eye, camera) { this.wild.update(Q.off.wildfire ? null : fire, now, dt, eye, camera); }
  // the real shadows: how many points across, and how many metres round the soldier
  shadows([points, reach]) {
    const s = this.sun.shadow; if (s.mapSize.x === points && this.reach === reach) return; this.reach = reach; Object.assign(s.camera, { left: -reach, right: reach, top: reach, bottom: -reach }); s.camera.updateProjectionMatrix();
    if (s.mapSize.x !== points) { s.mapSize.set(points, points); s.map?.dispose(); s.map = null; }
  }
  // parts switched off in the graphics panel (Q.off) leave the scene altogether, so they cost neither chip anything
  parts() {
    const all = { grass: [this.grass?.group], trees: [this.trees?.group], houses: [this.houses.group, this.ruins.mesh, this.ruins.slabs.mesh], soldiers: [this.people], cars: [this.motors], water: [this.water.mesh, this.spray.group], sky: [this.sky], films: [this.sparks.group], life: [this.life?.mesh], weather: [this.rain.group, this.front?.group] };
    for (const k in all) if (!!Q.off[k] !== this.without.has(k)) { if (Q.off[k]) this.without.add(k); else this.without.delete(k); for (const o of all[k]) if (o) { if (Q.off[k]) this.scene.remove(o); else this.scene.add(o); } }
    if (Q.off.weather) { SHADE.flash.value.set(0, 0, 0); for (const g of DOME.guns.value) g.set(0, 0, 1, 0); }
    // plain ground: the land in one colour, lit as ever
    if (!!Q.off.land !== !!this.land.bare) this.land.strip(Q.off.land);
  }
  chips(x, y, z, eye, n, v) { eye = this.nearer(eye, { x, z }); const F = this.fight, r = (a, b) => a + Math.random() * (b - a); if (!F || Math.hypot(x - eye.x, z - eye.z) > 110) return; for (let i = 0; i < n; i++) F.bit({ x: x + r(-0.4, 0.4), y: y + r(-0.2, 0.4), z: z + r(-0.4, 0.4), vx: r(-v, v), vy: r(0.5, v * 1.3), vz: r(-v, v), life: r(0.8, 2.2), size: r(0.015, 0.045), c: i % 3 ? [0.05, 0.08, 0.03] : [0.34, 0.24, 0.13], a: 1, kind: 2, fall: i % 3 ? 3 : 9.8, drag: i % 3 ? 2 : 0.4 }); }
  dust(x, y, z, eye) { eye = this.nearer(eye, { x, z }); const F = this.fight, r = (a, b) => a + Math.random() * (b - a), white = SHADE.lying.value > 0.3; if (!F || Math.hypot(x - eye.x, z - eye.z) > 200) return; for (let i = 0; i < 2; i++) F.bit({ x: x + r(-0.8, 0.8), y, z: z + r(-0.8, 0.8), vx: r(-1.6, 1.6), vy: r(0.3, 1), vz: r(-1.6, 1.6), wind: F.wind(), life: r(1.2, 2.6), size: 0.5, grow: r(0.8, 1.6), c: white ? [0.88, 0.92, 0.97] : [0.32, 0.29, 0.2], a: white ? 0.35 : SHADE.wet.value > 0.35 ? 0.05 : 0.16, drag: 1.8 }); }
  // the cars (car.js): drawn where client.cars() has them; own: which one is ours to drive, off: the correction to its place
  park(views, list, own, off, dt, eye, second = -1, secondOff = null) {
    list.forEach((c, i) => { const v = views[i]; if (!v) return; const e = this.nearer(eye, c); v.update(c, dt, e, i === own ? off : i === second ? secondOff : null); v.effects(dt, e); }); const F = this.fight; if (F) { const hot = views.flatMap((v) => v.c && v.fire(dt)).filter(Boolean); F.blasts.wrecks = hot.filter((f) => f.size > 0); for (const f of hot) if (f.size) F.blasts.flame(f, dt, this.nearer(eye, f)); else F.blasts.fume(f, dt, this.nearer(eye, f)); } this.grass?.park(list, eye); this.cars = views;
    let best = null, d = 130; for (const v of views) if (v.c?.seats[0] && v.c.brokenLights !== 3 && SHADE.night.value > 0.15) { const l = v.group.position.distanceTo(eye); if (l < d) { d = l; best = v; } } const B = SHADE.beamAt.value; if (!best) { B.w = 0; return; } const broken = best.c.brokenLights;
    best.lamps[broken === 1 ? 1 : 0].getWorldPosition(B1);
    if (!broken) { best.lamps[1].getWorldPosition(B2); B1.add(B2).multiplyScalar(0.5); }
    SHADE.beamDir.value.set(0, best.kind & 1 ? -0.45 : -0.035, 1).applyQuaternion(best.group.quaternion).normalize(); if (best.kind === 4) B1.addScaledVector(SHADE.beamDir.value, 9.5);   // (a boat's hang over its cabin: from there on, or they would light its own deck)
    B.set(B1.x, B1.y, B1.z, (broken ? 1.2 : 2.4) * (best.kind === 4 ? 2.5 : 1) * SHADE.night.value);   // (searchlights reach across the water)
  }
  // Keep the two closest-detail beams sharp. All other nearby lights share
  // a volume, with lens glare visible out to 100 m.
  flashlights(bodies, eye, focus, camera) {
    this.beams ??= new BeamGrid(SHADE);
    this.beams.begin(eye,camera);
    SHADE.torchAt.value.w = SHADE.otherAt.value.w = 0;
    if (SHADE.sunDir.value.y > 0) return;
    let nearest = 40;
    for (const s of bodies) {
      if (s.lightOff || s.lightBroken || s.dead || s.hp === 0 || isDown(s) || s.air || s.ride || !Number.isFinite(s.aimYaw)) continue;
      if (Math.abs(s.x-eye.x) > 101 || Math.abs(s.z-eye.z) > 101) continue;
      const view = this.soldierView?.(s);
      if (!view) continue;
      view.flashlight(lampOrigin, lampAxis);
      const { x, y, z } = lampOrigin, { x: dx, y: dy, z: dz } = lampAxis;
      const d = Math.hypot(eye.x-x, eye.y-y, eye.z-z) || .01;
      if (d > 100) continue;
      const k = Math.max(0, ((eye.x-x)*dx + (eye.y-y)*dy + (eye.z-z)*dz) / d) ** 4;
      if (k > .02) {
        this.sparks.puff(x,y,z,.075,6*k,5.8*k,5*k);
        this.sparks.puff(x,y,z,.24+d*.008,.7*k,.67*k,.58*k,0,0,1);
      }
      const own = s === focus;
      if (!own) {
        if (d>=40) continue;
        const at=SHADE.otherAt.value, dir=SHADE.otherDir.value;
        if (d>=nearest) {
          this.beams.add(lampOrigin,lampAxis,1.1*Math.min(1,(40-d)/5));
          continue;
        }
        if (at.w) this.beams.add(at,dir);
        nearest=d;
      }
      (own ? SHADE.torchAt : SHADE.otherAt).value.set(x,y,z,own ? 1.5 : 1.1*Math.min(1,(40-d)/5));
      (own ? SHADE.torchDir : SHADE.otherDir).value.set(dx,dy,dz);
    }
  }
  // bodies: who stands in the grass. time: this page's own, for what moves; clock: the match's, for the hour and the weather
  update(camera, focus, time, bodies = [focus], clock = time) {
    const { map } = this, w = this.air.update(clock, time); if (this.air.jump) { this.air.jump = false; this.jumped = true; } this.land.shadows.update(w.hour, SHADE.lamp.value.y, this.land.compact ? 1 : 2); this.shroud(camera.position, true);
    const off = Q.off; if (!off.water) this.spray.update(time, bodies, camera.position, this.second?.position);
    this.now = time; this.stood = bodies; if (!off.grass) this.grass?.update(camera, time, bodies);
    if (!off.weather) this.rain.update(time, this.map.half); this.land.tread(camera, focus, bodies); this.sparks.begin(); this.flashlights(bodies, camera.position, focus, camera); if (this.front && !this.sunk) { if (!off.weather) this.front.update(clock, camera.position, w, this.scene.fog.density); if (!off.life) this.life.update(time, 0, camera.position, bodies, w); } this.sparks.mark(); this.glow(camera.position); this.lamplight?.street.project(this.map, this.lamplight.streets, camera.position, bodies); this.sparks.end(this.scene.fog.density);
    this.land.update(camera.position); this.water.mat.uniforms.time.value = time;
    this.sun.color.setRGB(...this.air.lampPower); this.open.color.setRGB(...this.air.amb); this.open.groundColor.setRGB(...this.air.land);
    const s = this.reach * 2 / this.sun.shadow.mapSize.x * 4, x = Math.round(focus.x / s) * s, z = Math.round(focus.z / s) * s, y = Math.round(focus.y / s) * s;   // (moved in whole steps: still shadows don't crawl)
    this.sun.target.position.set(x, y, z); this.sun.position.set(x, y, z).addScaledVector(SHADE.lamp.value, 130); SHADE.shadowed.value.set(x, z, off.shadows ? 0 : this.reach); this.land.cast.mesh.visible = !off.land; if (!off.land && !off.shadows) this.land.cast.update(map, x, z, this.reach, SHADE.lamp.value); if (!off.trees) this.trees?.update(camera, this.sun.target.position, off.shadows ? -1e6 : this.reach, SHADE.lamp.value, this.second); if (!off.houses) this.houses.update(camera, this.sun.target.position, off.shadows ? -1e6 : this.reach);
  }
  // what burns, smokes and shines, as it is seen from one camera: how much smoke there is room for, how large a far light is drawn,
  // which lamps shine this way
  glow(eye, who = 0) { const S = this.sparks; this.fight?.draw(S, eye, who); for (const v of this.cars || []) v.c && !v.secret && v.glare(S, eye); this.lamplight?.glares(S, eye); }
  // Split screen, between its two pictures: what `update` chose for the first camera is chosen again for the second one. The shadows
  // are drawn by then (one map, round the first player), so nothing is picked only for its shadow. The next `update` puts it all back
  again(camera) {
    this.hookMark?.show(1, camera.position);
    const off = Q.off, at = this.sun.target.position; this.shroud(camera.position); if (!off.land) this.land.update(camera.position, 1);
    this.sparks.back(); this.glow(camera.position, 1); this.sparks.end(this.scene.fog.density);
    if (!off.grass) this.grass?.update(camera, this.now, this.stood); if (!off.trees) this.trees?.update(camera, at, -1e6, SHADE.lamp.value); if (!off.houses) this.houses.update(camera, at, -1e6, 1);
  }
  // The air as seen from here: the weather's haze, and inside a smoke screen a mist so thick that nothing shows a few metres
  // off. Only numbers the shaders read anyway, so it costs nothing, and puffs left out close to the eye are not missed.
  shroud(eye, anew) {
    const S = SHADE, N = this.clean ||= { air: new THREE.Vector3(), glow: new THREE.Vector3() }; if (anew) { N.air.copy(S.airCol.value); N.glow.copy(S.glowCol.value); N.thick = this.thick * this.air.haze; N.murk = Math.max(0, N.thick * 120 - 0.09) * 0.8; }
    const k = Q.off.films ? 0 : this.fight?.within(eye) || 0, L = S.bright.value; let d = N.thick + 0.14 * k * k * Math.exp(Math.max(-20, eye.y) / 120);
    S.airCol.value.copy(N.air); S.glowCol.value.copy(N.glow); if (k) { S.airCol.value.lerp(GREY.copy(L).multiplyScalar(0.56), Math.min(1, k * 3)); S.glowCol.value.lerp(GREY.multiplyScalar(1.12), Math.min(1, k * 3)); }
    S.murk.value = N.murk + 3 * k * k; const w = Q.off.water ? null : waterAt(this.map, eye.x, eye.z), sunk = w !== null && w > eye.y;   // (his eye is under water: green and dim, the darker the deeper, and nothing shows far off)
    if (sunk) { const m = Math.exp(-(w - eye.y) * 0.13), day = 0.3 + 0.7 * m; S.airCol.value.set(0.026 * L.x, 0.092 * L.y, 0.086 * L.z).multiplyScalar(day); S.glowCol.value.set(0.05 * L.x, 0.15 * L.y, 0.13 * L.z).multiplyScalar(day); S.murk.value = 6; d = 0.13 * Math.exp(Math.max(-20, eye.y) / 120); } this.rain.hide((this.sunk = sunk)); this.water.mat.uniforms.sunk.value = sunk ? 1 : 0; if (this.front && !Q.off.weather) this.front.group.visible = !sunk;
    this.scene.fog.density = this.water.mat.uniforms.thick.value = this.far.thick.value = this.sparks.uniforms.thick.value = d;
  }
  // a foot came down (soldier.js)
  step(x, z, dir, side, speed, s) { if (this.map.houses && s) { const h = heightAt(this.map, x, z), f = floorAt(this.map, x, z, s.y + 0.3, h); if (f > h) return this.onStep?.(x, z, speed, 'rock', s, f); } const t = this.land.tracks; if (!t) return; if (Q.prints && !Q.off.prints && !Q.off.land) t.add(x, z, dir, 0, 1); const on = this.under(x, z); this.life.kick(x, heightAt(this.map, x, z), z, speed, on); this.onStep?.(x, z, speed, on, s); }
  under(x, z) { const m = this.map, y = heightAt(m, x, z), w = waterAt(m, x, z), k = Math.round((z + m.half) / CELL) * m.n + Math.round((x + m.half) / CELL); if (w !== null && w > y + 0.03) return 'water'; if (this.land.wet[k] < 0.7) return 'sand'; if (SHADE.lying.value > 0.35 || y > 116) return 'snow'; return this.land.N[k * 3 + 1] < 0.8 || y > 80 ? 'rock' : SHADE.wet.value > 0.4 ? 'mud' : 'grass'; }
  get nightNow() { return SHADE.night.value; }
  prepareFrame(renderer, camera) { this.beams?.render(renderer); if (!Q.off.sky) { this.clouds.update(renderer, this.jumped); this.jumped = false; } if (!Q.off.weather) this.rain.shelter.update(renderer, camera, this.houses, SHADE.rain.value > 0.01 || SHADE.flakes.value > 0.01); }
  render(renderer, camera) { this.prepareFrame(renderer, camera); renderer.render(this.scene, camera); }
}
