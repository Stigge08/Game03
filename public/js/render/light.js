// Light and air. Where the sun or moon stands and what colour everything takes from it at this hour and in this
// weather; how much of it, and of the open sky, reaches each place on the map; the clouds' shadows; wet surfaces; and
// the haze: thick in the valley and thin at the peaks, warm towards the sun. Everything that is drawn uses these, so it
// all stands in the same air.
import { gridGLSL, torchGLSL } from './beam-grid.js';
import * as THREE from 'three';
import { wraps } from './edge.js';
import { M } from '../../../shared/houses.js';
import { CELL } from '../../../shared/terrain.js';
import { moonAt, sunAt, inLook, weatherAt } from '../../../shared/weather.js';
import { matchWeatherAt } from '../../../shared/commander.js';
import { NOISE, RANDOM } from './noise.js';

export const CLOUDS = 1000, WIND = [0.83, 0.55];   // the clouds' height above the ground, and where the wind blows
const V3 = (...a) => ({ value: new THREE.Vector3(...a) }), V2 = (...a) => ({ value: new THREE.Vector2(...a) }), F = (v) => ({ value: v });
// Shared by every material, by reference: Air.update() sets them once a frame.
//   lamp      towards whatever lights the land: the sun, or at night the moon      lampCol, skyCol  its light, and the open sky's
//   airCol, glowCol, topCol  the sky at the horizon, towards the lamp and overhead  bright  how light it is altogether (1: a fair day)
//   lampAt    the lamp's height as an angle, and how far it is between the two directions the shade was worked out for
//   cloud     x: less is more clouds; yz: how far they have drifted                 blown   how far the wind has carried what it carries
//   woods: how much crown stands over a place (trees.js); shadowed: where real shadows are drawn (x, z, how far)
//   ash: where the ground burned (r: how black, g: how much it glows), see wildfire.js
//   murk: how much haze the sky itself is seen through
//   glowAt: the brightest fire, explosion or flare near by: where, how strong (w); emberCol: its colour
//   beamAt, beamDir: the nearest car's head lamps: where, how strong (w), which way
//   lampMap, lampSpan, lampOn: the light of lamps in and round the houses (lamps.js), where that picture lies, 0..1 whether they are lit
//   gale, rain, wet, night: 0..1; flakes: snow in the air, lying: snow on the ground; flash: light from lightning and guns
const bare = new THREE.DataTexture(new Uint8Array(4), 1, 1); bare.needsUpdate = true;
export const SHADE = {
  lampMap: F(bare), lampSpan: { value: new THREE.Vector4(0, 0, 0, 0) }, lampOn: F(0),
  ash: F(bare), ashSpan: V2(0, 1), woods: F(bare), woodsSpan: V2(0, 1), shadowed: V3(0, 0, 42),
  shade: F(null), shadeSpan: V2(0, 1), clock: F(0), lamp: V3(0.64, 0.5, 0.44), lampCol: V3(1.3, 1.08, 0.8), skyCol: V3(0.24, 0.33, 0.46), airCol: V3(0.47, 0.6, 0.76), glowCol: V3(1.25, 1.02, 0.74), topCol: V3(0.085, 0.235, 0.56),
  bright: V3(1, 1, 1), lampAt: V2(0.3, 0), cloud: V3(0.5, 0, 0), blown: V2(0, 0), gale: F(0.35), rain: F(0), wet: F(0), flakes: F(0), lying: F(0), murk: F(0), night: F(0), tropic: F(0), season: V3(0, 0, 0), flash: V3(0, 0, 0), torchAt: { value: new THREE.Vector4(0,0,0,0) }, torchDir: V3(0,0,1),
  beamOn: F(0), beamMap: F(null), beamCentre: V3(0,0,0),
  otherAt: { value: new THREE.Vector4(0,0,0,0) }, otherDir: V3(0,0,1), beamAt: { value: new THREE.Vector4(0, 0, 0, 0) }, glowAt: { value: new THREE.Vector4(0, 0, 0, 0) }, emberCol: V3(1, 0.5, 0.17), beamDir: V3(0, 0, 1), sunDir: V3(0, 1, 0), moonDir: V3(0, -1, 0), ...RANDOM,
};
export const AIR = `
#ifndef AIR_HERE
#define AIR_HERE
uniform vec3 lamp, lampCol, skyCol, airCol, glowCol, topCol, bright, cloud, flash, sunDir, moonDir; uniform vec4 beamAt, glowAt, torchAt, otherAt; uniform vec3 torchDir, otherDir; uniform vec3 beamDir, shadowed, emberCol; uniform vec2 lampAt, blown; uniform float clock, gale, rain, wet, flakes, lying, murk, night, tropic; uniform vec3 season;
uniform sampler2D lampMap; uniform vec4 lampSpan; uniform float lampOn;
// what lamps.js worked out for a place: (from houses, from floodlights, where that comes from), and how high the lamps hang there
bool lampSample(vec3 p, out vec4 s, out float up, out float street){ street = 0.; vec2 q = (p.xz - lampSpan.xy) * 2., m = lampSpan.zw; s = vec4(0.); up = 0.; if (q.x < 1. || q.y < 1. || q.x > m.x - 1. || q.y > m.y - 1.) return false; s = textureLod(lampMap, q / vec2(m.x * 2., m.y), 0.); bool stacked = s.b + s.a < .25; if (!stacked && s.r + s.g < .03) return false;
  #ifdef LAMPS_OVER
  up = 2.;   // (the land always lies under them)
  if (s.g > .03) street = texelFetch(lampMap, ivec2(q) + ivec2(int(m.x), 0), 0).b;
  #else
  vec4 h = texelFetch(lampMap, ivec2(q) + ivec2(int(m.x), 0), 0);
  up = h.r * 652.8 + h.g * 2.55 - 100. - p.y;
  if (stacked) {
    // The top of a slab belongs to the next floor, its underside to the one below.
    float level = floor((2.3 - up + .08) / ${M.storey.toFixed(2)});
    if (level > 0.) s.r = level < 2. ? h.b : h.a;
    up += level * ${M.storey.toFixed(2)};
    s.g = 0.;
  } else street = h.b;
  #endif
  return s.r + s.g >= .03; }   // (centimetres in two bytes)
bool lampAt4(vec3 p, out vec4 s, out float up){float unused; return lampSample(p,s,up,unused);}
const vec3 WARM = vec3(1., .78, .5), COOL = vec3(.86, .95, 1.);
float roomAt(vec3 p){ vec4 s; float up; return lampAt4(p, s, up) ? s.r * s.r * step(0., up) : 0.; }   // how brightly a room is lit, for its windows
// on a surface that looks towards n. Sampled a little off it, so that the two sides of a wall differ
vec3 lamps(vec3 p, vec3 n){
  vec4 s; float up,street; if (!lampSample(p + n * vec3(.42, 0., .42), s, up,street)) return vec3(0.); vec2 d = s.ba * 2. - 1.; vec3 from = vec3(d.x, sqrt(max(.04, 1. - dot(d, d))), d.y);
  float under = smoothstep(-.5, .15, up), room = mix(max(-n.y, 0.) * .3, .32 + .68 * max(n.y, 0.) + .22 * (1. - abs(n.y)), under);
  return (WARM * (s.r * s.r * room * 1.7) + mix(COOL, vec3(1.,.79,.52),street) * (s.g * s.g * (.12 + .88 * max(dot(n, from), 0.)) * smoothstep(-5., -.5, up) * 2.)) * lampOn; }
vec3 ember(vec3 p){ vec3 d = p - glowAt.xyz; return emberCol * glowAt.w / (1.6 + dot(d, d) * .22); }
${torchGLSL}
${gridGLSL}
vec3 beam(vec3 p){
  float light = beamOn > .0 ? nearbyBeams(p) : 0.;
  if (torchAt.w > .0) light += torch(p, torchAt, torchDir);
  if (otherAt.w > .0) light += torch(p, otherAt, otherDir);
  vec3 litByTorch = light * vec3(1., .96, .86);
  if (beamAt.w < .01) return litByTorch;
  vec3 d = p - beamAt.xyz; float l = max(length(d), .001); d /= l; float c = dot(d, beamDir); return litByTorch + vec3(1., .92, .76) * beamAt.w * (smoothstep(.8, .985, c) * .9 + smoothstep(.96, .995, c) * 1.6) * smoothstep(.3, 3., l) / (1. + l * l * .0035) * exp(-l * .012); }
#endif`;
// haze(colour, ray from the eye to the point, thickness); glow(direction): the air's own colour
export const HAZE = `${AIR}
#ifndef HAZE_HERE
#define HAZE_HERE
vec3 glow(vec3 d){ float s = max(dot(d, lamp), 0.); return mix(airCol, glowCol, pow(s, 9.) * .75 + s * s * .06) + flash * .16; }
vec3 haze(vec3 c, vec3 ray, float thick){
  float d = length(ray); vec3 v = ray / max(d, .01); float k = clamp(v.y * d / 120., -4., 8.), through = abs(k) < .01 ? d : d * (1. - exp(-k)) / k;
  vec3 left = exp(-thick * through * exp(-clamp(cameraPosition.y, -20., 400.) / 120.) * mix(vec3(.72, 1., 1.42), vec3(1.), clamp((thick - .0006) * 700., 0., .9))); return c * left + glow(v) * (1. - left);
}
#endif`;
// cloudAt: how much cloud stands over a place (the clouds themselves use it, so their shadows fit); lightAt: how much
// of the lamp's light and of the open sky's reaches one
export const SHADED = `${NOISE}${AIR}
#ifndef SHADE_HERE
#define SHADE_HERE
uniform sampler2D shade, woods; uniform vec2 shadeSpan, woodsSpan;
float cloudRaw(vec2 p){ p = (p + cloud.yz) * .00095; return vn(p) * .56 + vn(p * 2.3 + 11.) * .29 + vn(p * 5.3 + 3.) * .15; }
float cloudAt(vec2 p){ return smoothstep(cloud.x + .06, cloud.x + .26, cloudRaw(p)); }
float roadAt(vec2 p){ return 6. - 12. * textureLod(woods, (p + woodsSpan.x) * woodsSpan.y, 0.).g; }   // metres from the edge of the nearest road, less than 0 on it, 6: far from any
float woodsAt(vec2 p){ return textureLod(woods, (p + woodsSpan.x) * woodsSpan.y, 0.).r; }
// what the trees leave of it on the ground: less sky under them, and no sun behind them where real shadows end
vec2 underTrees(vec2 p, vec2 l){ float here = woodsAt(p); vec2 off = abs(p - shadowed.xy); float past = smoothstep(shadowed.z - 6., shadowed.z, max(off.x, off.y)); if (past > 0.) l.x *= 1. - .8 * max(woodsAt(p + lamp.xz / max(lamp.y, .25) * 5.), here * .8) * past; return vec2(l.x, l.y * (1. - .5 * here)); }
float cloudOver(vec2 p){ return cloudAt(p + lamp.xz / max(lamp.y, .2) * ${CLOUDS + 150}.); }
vec2 lightUnder(vec2 p, float cloudy){ vec4 s = textureLod(shade, (p + shadeSpan.x) * shadeSpan.y, 0.); return vec2(smoothstep(-.02, .02, lampAt.x - mix(s.r, s.b, lampAt.y)) * (1. - .82 * cloudy), s.g); }
vec2 lightAt(vec2 p){ return lightUnder(p, cloudOver(p)); }
#endif`;

// ---- three.js's own materials: haze instead of its fog, before the tones are mapped as with everything else ----
const C = THREE.ShaderChunk;
C.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vRay;\n#endif'; C.fog_vertex = '#ifdef USE_FOG\n vRay = transpose(mat3(viewMatrix)) * mvPosition.xyz;\n#endif';
C.fog_pars_fragment = `#ifdef USE_FOG\n uniform vec3 fogColor; uniform float fogDensity; varying vec3 vRay;\n${HAZE}\n#endif`; C.fog_fragment = '';
C.opaque_fragment += '\n#ifdef USE_FOG\n gl_FragColor.rgb = haze(gl_FragColor.rgb, vRay, fogDensity);\n#endif';
const swap = (s, a, b) => { const o = s.replace(a, b); if (o === s) throw new Error(`light.js: this version of three.js has no "${a.slice(0, 50)}"`); return o; };
const SUNLIT = swap(C.lights_fragment_begin, 'getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= lightHere.x;');
// The picture's tones: a film curve that keeps more colour in bright things than three.js's own, and the look of the
// whole game: a little cold in the shadows, a little warm in the light.
C.tonemapping_pars_fragment = swap(C.tonemapping_pars_fragment, 'vec3 CustomToneMapping( vec3 color ) { return color; }', `
vec3 film(vec3 x){ return clamp(x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14), 0., 1.); }
vec3 CustomToneMapping(vec3 c){
  c = max(c * toneMappingExposure, 0.); float l = max(dot(c, vec3(.2126, .7152, .0722)), 1e-5); vec3 each = film(c), whole = c * (film(vec3(l)).x / l), o = mix(each, min(whole, 1.), .4);
  float g = dot(o, vec3(.2126, .7152, .0722)); o = mix(vec3(g), o, 1.1); o *= mix(vec3(.94, .985, 1.07), vec3(1.025, 1., .965), smoothstep(.04, .6, g)); return clamp(o, 0., 1.);
}`);
// Makes a material take the baked shadows, the clouds', the rain and the flashes. The light is looked up per pixel for
// the land (fine), which has large triangles, and per corner for everything small, which costs far less. (The clouds' shadows
// are so soft that the land's corners do for them too.) rim: a thin
// light along the edges, so a soldier against the sun is not a black shape.
// lamps: its brightest colours are lamps and screens that shine when the house round them is lit, its reddest one the lights of a mast. ao: what darkens its corners in lamplight
export function lit(m, { fine = false, rim = false, own: soaked = false, lamps = false, ao = '1.', tag = '' } = {}) {
  if (m.userData.lit) return m; m.userData.lit = true; const own = m.onBeforeCompile, key = own.toString();
  m.onBeforeCompile = (s, r) => {
    own.call(m, s, r); Object.assign(s.uniforms, SHADE);
    if (fine) s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${SHADED}\nvarying float vCloudy;`).replace('#include <fog_vertex>', '#include <fog_vertex>\nvCloudy = cloudOver(cameraPosition.xz + vRay.xz);');
    else s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${SHADED}\nvarying vec2 vLight;`).replace('#include <fog_vertex>', '#include <fog_vertex>\nvLight = mix(lightAt(cameraPosition.xz + vRay.xz), vec2(1.), smoothstep(170., 230., cameraPosition.y + vRay.y));');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${fine ? `${SHADED}\nvarying float vCloudy;` : `${AIR}\nvarying vec2 vLight;`}`).replace('#include <lights_fragment_begin>', `vec2 lightHere = ${fine ? 'underTrees(cameraPosition.xz + vRay.xz, lightUnder(cameraPosition.xz + vRay.xz, vCloudy))' : 'vLight'};\n${SUNLIT}`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= lightHere.y; reflectedLight.indirectSpecular *= lightHere.y; reflectedLight.indirectDiffuse += diffuseColor.rgb * flash * lightHere.y; if (glowAt.w > .01) reflectedLight.directDiffuse += diffuseColor.rgb * ember(cameraPosition + vRay); if (beamAt.w + torchAt.w + otherAt.w + beamOn > .01) reflectedLight.directDiffuse += diffuseColor.rgb * beam(cameraPosition + vRay);
      if (lampOn > .01) { totalEmissiveRadiance += diffuseColor.rgb * lamps(cameraPosition + vRay, inverseTransformDirection(normal, viewMatrix)) * ${ao}; ${lamps ? 'if (vColor.g > .8 && vColor.b > .6) { vec4 s; float up; if (lampAt4(cameraPosition + vRay, s, up)) totalEmissiveRadiance += vColor.rgb * vColor.rgb * (vColor.r > .8 ? 2.8 : .7) * lampOn; } else if (vColor.r > .95 && vColor.g < .06) totalEmissiveRadiance += vec3(5., .25, .12) * lampOn * smoothstep(.1, .5, sin(clock * 2.6));' : ''} }
      ${rim ? 'reflectedLight.indirectDiffuse += (diffuseColor.rgb + .03) * glow(-geometryViewDir) * pow(1. - saturate(dot(normal, geometryViewDir)), 2.5) * (.35 + lightHere.x) * 1.1;' : ''}`);
    if (!soaked) s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor *= 1. - .5 * wet; diffuseColor.rgb *= 1. - .28 * wet;');
    if (rim) s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_fragment>', 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.8, .84, .9), flakes * .6 * smoothstep(.72, .99, dot(normal, viewMatrix[1].xyz)));\n#include <lights_physical_fragment>');   // (snow settles on shoulders and helmets)
  };
  m.customProgramCacheKey = () => `lit ${tag} ${lamps} ${ao} ${fine} ${rim} ${soaked} ${key}`; return m;
}

// ---- how high the land stands around each place: what hides the sun, and how much sky is open ----
// For every second point of the map. The land's outline as seen from there is needed only in the direction the lamp
// shines from. That direction is taken in steps, and what lies between two steps is mixed in the shader. The next step is
// worked out a few rows a frame, long before it is needed.
const SUNS = 40, MOONS = 24, UP = 5.5, DOWN = 20.5;
const place = (hour) => (hour >= UP && hour < DOWN ? ['sun', (hour - UP) / (DOWN - UP) * SUNS] : ['moon', ((hour - DOWN + 24) % 24) / (24 - DOWN + UP) * MOONS]);
const after = ([kind, i]) => (i + 1 <= (kind === 'sun' ? SUNS : MOONS) ? [kind, i + 1] : [kind === 'sun' ? 'moon' : 'sun', 0]);
const angle = (rise) => Math.atan(Math.max(0, rise)) / (Math.PI / 2);
export class Shade {
  setMap(map) {
    const { n, h, half } = map;
    const c = (this.c = (n + 1) >> 1), G = (this.G = new Float32Array(c * c)), sky = (this.sky = new Uint8Array(c * c)), S = CELL * 2, DIRS = Array.from({ length: 8 }, (_, i) => [Math.sin(i * Math.PI / 4) / S, Math.cos(i * Math.PI / 4) / S]), FAR = [6, 14, 30, 60, 120];
    for (let j = 0; j < c; j++) for (let i = 0; i < c; i++) G[j * c + i] = h[j * 2 * n + i * 2]; this.top = -1e9; for (const y of G) this.top = Math.max(this.top, y);
    for (let j = 0; j < c; j++) for (let i = 0; i < c; i++) { const y = G[j * c + i]; let open = 0; for (const [a, b] of DIRS) { let t = 0; for (const d of FAR) { const x = i + a * d, z = j + b * d; if (x < 0 || z < 0 || x >= c - 1 || z >= c - 1) break; t = Math.max(t, (this.at(x, z) - y) / d); } open += 1 - t / Math.hypot(1, t); } sky[j * c + i] = 255 * (0.25 + 0.75 * open / 8); }
    this.done = new Map(); this.job = null; this.now = ''; SHADE.shade.value?.dispose(); const t = (this.tex = new THREE.DataTexture(new Uint8Array(c * c * 4), c, c)); t.minFilter = t.magFilter = THREE.LinearFilter; wraps(t, map); SHADE.shade.value = t; SHADE.shadeSpan.value.set(half + CELL, 1 / (c * CELL * 2));
  }
  at(x, z) { const { c, G } = this, i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, k = j * c + i; return (G[k] * (1 - u) + G[k + 1] * u) * (1 - v) + (G[k + c] * (1 - u) + G[k + c + 1] * u) * v; }
  begin([kind, i]) { const d = kind === 'sun' ? sunAt(UP + i / SUNS * (DOWN - UP) + (i ? 0 : 1e-3)) : moonAt(DOWN + i / MOONS * (24 - DOWN + UP)), l = Math.hypot(d[0], d[2]) * CELL * 2; return { key: `${kind}${i}`, ux: d[0] / l, uz: d[2] / l, out: new Uint8Array(this.c * this.c), row: 0 }; }
  work(job, rows) {
    const { c, G, top } = this, to = Math.min(c, job.row + rows); for (; job.row < to; job.row++) for (let i = 0, j = job.row; i < c; i++) {
      const y = G[j * c + i]; let over = 0; for (let d = 6; d < 560; d *= 1.09) { if (y + d * over > top) break; const x = i + job.ux * d, z = j + job.uz * d; if (x < 0 || z < 0 || x >= c - 1 || z >= c - 1) break; const e = (this.at(x, z) - y) / d; if (e > over) over = e; } job.out[j * c + i] = 255 * angle(over);
    }
    if (job.row >= c) { this.done.set(job.key, job.out); return true; } return false;
  }
  need(p) { const k = `${p[0]}${p[1]}`; if (!this.done.has(k)) { const j = this.job?.key === k ? this.job : this.begin(p); this.work(j, this.c); if (this.job === j) this.job = null; } return this.done.get(k); }
  update(hour, y, rows = 2) {
    const [kind, f] = place(hour), i = Math.floor(f), a = [kind, i], b = after(a), key = `${kind}${i}`; SHADE.lampAt.value.set(Math.asin(Math.max(0, y)) / (Math.PI / 2), f - i);
    if (key !== this.now) {
      this.now = key; const A = this.need(a), B = this.need(b), D = this.tex.image.data, S = this.sky; for (let k = 0; k < S.length; k++) { D[k * 4] = A[k]; D[k * 4 + 1] = S[k]; D[k * 4 + 2] = B[k]; } this.tex.needsUpdate = true;
      let q = after(b); this.next = [q, after(q)]; const keep = new Set([key, `${b[0]}${b[1]}`, ...this.next.map((p) => `${p[0]}${p[1]}`)]); for (const k of this.done.keys()) if (!keep.has(k)) this.done.delete(k); if (this.job && !keep.has(this.job.key)) this.job = null;
    }
    if (!this.job) { const p = this.next.find((q) => !this.done.has(`${q[0]}${q[1]}`)); if (p) this.job = this.begin(p); } if (this.job && this.work(this.job, rows)) this.job = null;
  }
}

// ---- the hour and the weather as light and colour ----
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k), smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const LOOK = {   // lamp: sunlight as three.js takes it
  day:  { lamp: [4.5, 3.95, 3.1], sky: [0.24, 0.33, 0.46], air: [0.44, 0.59, 0.78], glow: [1.3, 1.08, 0.78], top: [0.055, 0.19, 0.52], bright: [1, 1, 1], amb: [1.02, 1.25, 1.55], land: [0.62, 0.56, 0.42] },
  low:  { lamp: [4.3, 2.05, 0.78], sky: [0.2, 0.2, 0.28], air: [0.6, 0.42, 0.36], glow: [2.1, 0.85, 0.26], top: [0.06, 0.11, 0.3], bright: [0.8, 0.6, 0.5], amb: [1.25, 1.15, 1.38], land: [0.68, 0.54, 0.42] },
  dusk: { lamp: [0.5, 0.2, 0.1], sky: [0.06, 0.075, 0.13], air: [0.17, 0.14, 0.19], glow: [0.75, 0.27, 0.12], top: [0.016, 0.03, 0.095], bright: [0.2, 0.18, 0.24], amb: [0.62, 0.66, 0.98], land: [0.26, 0.23, 0.24] },
  night: { lamp: [0.42, 0.56, 0.86], sky: [0.018, 0.028, 0.05], air: [0.017, 0.028, 0.052], glow: [0.055, 0.075, 0.11], top: [0.0035, 0.007, 0.02], bright: [0.06, 0.08, 0.12], amb: [0.21, 0.3, 0.5], land: [0.07, 0.085, 0.11] },
};
const blend = (a, b, k) => { const o = {}; for (const q in a) o[q] = mix(a[q], b[q], k); return o; };
// how each look of a map (meta.look) colours the light: the sun, the sky's light, the haze and the top of the sky
const TONES = {
  tropical: { lamp: [1.08, 1.05, 0.98], sky: [0.96, 1.06, 1.08], air: [0.86, 1.05, 1.1], top: [0.75, 1.12, 1.12] },   // (a stronger sun in a clearer, bluer sky)
  autumn: { lamp: [1.06, 0.97, 0.82], sky: [1, 0.98, 0.95], air: [1.08, 1, 0.9], top: [1, 0.98, 0.95] },
  northern: { lamp: [0.95, 0.96, 0.98], sky: [0.95, 1, 1.05], air: [0.95, 1, 1.04], top: [0.9, 0.98, 1.02] },
  winter: { lamp: [0.9, 0.9, 0.92], sky: [0.86, 0.92, 1], air: [0.97, 1, 1.04], top: [0.92, 1, 1.05] },
};
export class Air {
  constructor() { this.fix = {}; this.w = weatherAt(0); this.last = null; this.shift = new THREE.Vector2(); this.haze = 1; }
  // fix: { hour, kind } keeps the hour or the weather as it is, for the editor, tests and the test panel; null lets it go on
  set(fix) { this.fix = { ...this.fix, ...fix }; this.jump = true; }
  update(clock, time) {
    const sky = this.match?.sky, began = sky ? `${sky.seed} ${sky.since}` : ''; if (began !== this.began) { this.began = began; this.jump = true; }   // (a new battle: the whole sky is painted anew, or old clouds stand beside new ones)
    let w = matchWeatherAt(clock, this.match, this.fix); const hot = this.look === 'tropical', tone = TONES[this.look]; w = inLook(w, this.look); this.w = w; const dt = this.last === null ? 0 : Math.min(0.2, Math.max(0, time - this.last)); this.last = time;
    const sun = sunAt(w.hour), moon = moonAt(w.hour), y = sun[1], S = SHADE, day = y > 0;
    let L = y > 0.13 ? blend(LOOK.low, LOOK.day, smooth(0.13, 0.42, y)) : y > 0 ? blend(LOOK.dusk, LOOK.low, smooth(0, 0.13, y)) : blend(LOOK.night, LOOK.dusk, smooth(-0.2, 0, y));
    if (tone) { L = { ...L }; for (const k in tone) L[k] = L[k].map((v, i) => v * tone[k][i]); }
    // under thick clouds: grey, and darker in a storm
    const over = smooth(0.55, 0.95, w.cloud), grey = (c, g) => { const l = c[0] * 0.3 + c[1] * 0.5 + c[2] * 0.2; const e = l < 0.12 ? 0.3 : 0.07; return mix(c, [l * (1 - e), l, l * (1 + e * 1.4)], g); }, dim = 1 - 0.3 * over * (1 - w.snow * 0.6) - 0.36 * w.storm, thin = 1 - 0.42 * over * (1 - w.snow * 0.6) - 0.33 * w.storm;
    L = { lamp: L.lamp.map((v) => v * (1 - 0.72 * over)), sky: grey(L.sky, over * 0.8).map((v) => v * dim), air: grey(L.air, over * 0.85).map((v) => v * thin), glow: mix(L.glow, grey(L.air, 0.8), over * 0.9).map((v) => v * thin), top: mix(L.top, grey(L.air, 0.8), over * 0.8).map((v) => v * thin), bright: grey(L.bright, over * 0.7).map((v) => v * (1 - 0.35 * over)), amb: grey(L.amb, over * 0.7).map((v) => v * (dim + 0.5 * over)), land: L.land.map((v) => v * (dim + 0.3 * over)) };
    const lamp = day ? sun : moon, up = smooth(0, 0.06, lamp[1]); this.lampPower = L.lamp.map((v) => v * (day ? smooth(-0.005, 0.03, y) : up)); this.amb = L.amb; this.land = L.land;
    S.lamp.value.fromArray(lamp); S.sunDir.value.fromArray(sun); S.moonDir.value.fromArray(moon); S.lampCol.value.fromArray(this.lampPower).multiplyScalar(0.29); S.skyCol.value.fromArray(L.sky); S.airCol.value.fromArray(L.air); S.glowCol.value.fromArray(L.glow); S.topCol.value.fromArray(L.top); S.bright.value.fromArray(L.bright);
    S.night.value = 1 - smooth(-0.14, 0.02, y); S.gale.value = w.wind; S.rain.value = w.rain; S.wet.value = w.wet; S.flakes.value = w.snow; S.lying.value = w.lying; S.clock.value = time; this.haze = w.haze * (hot ? 0.75 : 1) * (1 + 0.9 * (1 - smooth(0.05, 0.4, day ? y : 0.4)));   // (thicker in the morning and the evening)
    const v = 5 + w.wind * 16; this.shift.x -= WIND[0] * v * dt; this.shift.y -= WIND[1] * v * dt; S.cloud.value.set(0.66 - 0.6 * w.cloud - 0.2 * w.storm * w.rain, this.shift.x, this.shift.y); S.blown.value.x += WIND[0] * (0.35 + w.wind * 1.6) * dt * 6; S.blown.value.y += WIND[1] * (0.35 + w.wind * 1.6) * dt * 6;
    return w;
  }
}
