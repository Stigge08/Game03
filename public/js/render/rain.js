// Rain and snow. Rain: streaks falling round the camera, slanted by the wind, and the little splashes where they land. The graphics
// chip works out where each one is from the time, so it costs two draw calls whatever falls, and none when it is dry.
import { Q } from './quality.js';
import * as THREE from 'three';
import { CELL } from '/shared/terrain.js';
import { HAZE, SHADE, WIND } from './light.js';
import { NOISE } from './noise.js';
import { SHELTER, Shelter } from './shelter.js';

const DROPS = 5200, HITS = 900, FLAKES = 4200, BOX = 26, HIGH = 15;
const DROP_VS = `attribute vec4 seed; uniform float time; varying vec2 vAt; varying float vA; varying vec3 vCol;${NOISE}${HAZE}${SHELTER}
void main(){
  vAt = position.xy; vA = 0.; gl_Position = vec4(2., 2., 2., 1.); if (seed.w > rain) return;
  float speed = 8.5 + seed.w * 3.; vec3 fall = vec3(vec2(${WIND[0]}, ${WIND[1]}) * gale * 5.5, -speed).xzy, box = vec3(${BOX}., ${HIGH}., ${BOX}.), p = seed.xyz * box + fall * time; p = mod(p - cameraPosition + box * .5, box) - box * .5; float d = length(p);
  vec3 q = p + cameraPosition; if (q.y - .25 < roofOver(q.xz)) return; vec4 v = viewMatrix * vec4(q, 1.); vec2 go = normalize((viewMatrix * vec4(fall, 0.)).xy + 1e-4); float w = max(.0016, d * .00052), l = .17 + .3 * rain * rain;
  v.xy += go * position.y * l + vec2(go.y, -go.x) * position.x * w; vA = (.1 + .3 * rain) * smoothstep(.6, 2., d) * (1. - smoothstep(${BOX / 2 - 5}., ${BOX / 2}., length(p.xz))) * min(1., .0032 / w + .2); vCol = airCol * 1.25 + glowCol * pow(max(dot(normalize(p), lamp), 0.), 6.) * .5 + bright * .12 + flash * 1.2; gl_Position = projectionMatrix * v;
}`;
const DROP_FS = `varying vec2 vAt; varying float vA; varying vec3 vCol; void main(){ if (vA < .003) discard; gl_FragColor = vec4(vCol, vA * (1. - vAt.x * vAt.x) * (1. - vAt.y * vAt.y));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
// snow: slow, turning as it falls
const FLAKE_VS = `attribute vec4 seed; uniform float time; varying vec2 vAt; varying float vA; varying vec3 vCol;${NOISE}${HAZE}${SHELTER}
void main(){
  vAt = position.xy; vA = 0.; gl_Position = vec4(2., 2., 2., 1.); vec3 box = vec3(${BOX}., ${HIGH}., ${BOX}.), fall = vec3(${WIND[0]} * (.5 + gale * 5.), -.9 - seed.w * .7, ${WIND[1]} * (.5 + gale * 5.)), p = seed.xyz * box + fall * time + vec3(sin(time * (.7 + seed.x) + seed.y * 40.), 0., cos(time * (.6 + seed.y) + seed.x * 40.)) * .35; p = mod(p - cameraPosition + box * .5, box) - box * .5; float d = length(p); if (p.y + cameraPosition.y < roofOver(p.xz + cameraPosition.xz)) return;
  vec4 v = viewMatrix * vec4(p + cameraPosition, 1.); float real = .006 + .008 * seed.x, w = max(real, d * .0011); vec2 go = (viewMatrix * vec4(fall, 0.)).xy; v.xy += position.xy * w + go * position.y * gale * .014; vA = min(1., real / w * 1.3) * smoothstep(.4, 1.5, d) * (1. - smoothstep(${BOX / 2 - 4}., ${BOX / 2}., length(p.xz))) * mix(.9, .75, gale); vCol = airCol * (1.1 + .25 * gale) + bright * (.3 + .25 * gale) + flash + glowCol * pow(max(dot(normalize(p), lamp), 0.), 6.) * .4; gl_Position = projectionMatrix * v;
}`;
const FLAKE_FS = `varying vec2 vAt; varying float vA; varying vec3 vCol; void main(){ float r = dot(vAt, vAt); if (r > 1.) discard; gl_FragColor = vec4(vCol, vA * (1. - r));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
// each splash: a crown that opens and falls, somewhere new every time
const HIT_VS = `attribute vec4 seed; uniform float time; uniform sampler2D land; uniform float reach; varying vec2 vAt; varying float vA; varying float vT; varying vec3 vCol;${NOISE}${HAZE}${SHELTER}
vec4 landAt(vec2 p){ vec2 g = (p + reach) / ${CELL}.; ivec2 i = ivec2(floor(g)); vec2 f = fract(g); vec4 a = texelFetch(land, i, 0), b = texelFetch(land, i + ivec2(1, 0), 0), c = texelFetch(land, i + ivec2(0, 1), 0), d = texelFetch(land, i + 1, 0); return f.x + f.y <= 1. ? a + (b - a) * f.x + (c - a) * f.y : d + (c - d) * (1. - f.x) + (b - d) * (1. - f.y); }
void main(){
  vAt = position.xy; vA = 0.; gl_Position = vec4(2., 2., 2., 1.); if (seed.w > rain) return;
  float n = time * (3.2 + seed.z) + seed.x * 9., t = fract(n), r = 14. * sqrt(h21(vec2(floor(n), seed.x * 91.))), a = 6.2832 * h21(vec2(seed.y * 57., floor(n) * .7)); vec2 p = cameraPosition.xz + vec2(sin(a), cos(a)) * r; if (max(abs(p.x), abs(p.y)) > reach - 3.) return;
  vec4 L = landAt(p); float y = max(L.x + max(0., -L.w), roofOver(p)); vec4 v = viewMatrix * vec4(p.x, y + .012, p.y, 1.); float s = .016 + .035 * t; v.xy += vec2(position.x * s, (position.y + .8) * s * 1.1 * (1. - t * .5)); vT = t; vA = .55 * (1. - t) * (1. - smoothstep(8., 14., r)); vCol = airCol * 1.3 + bright * .15 + flash; gl_Position = projectionMatrix * v;
}`;
const HIT_FS = `varying vec2 vAt; varying float vA; varying float vT; varying vec3 vCol; void main(){ float r = length(vAt * vec2(1., 1.)), ring = smoothstep(.34, .1, abs(r - mix(.3, .7, vT))); if (ring * vA < .01) discard; gl_FragColor = vec4(vCol, ring * vA);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
// rings on water where drops land: added to its waves (one ring a square, each at its own moment)
export const RAINED = `vec2 rainAt(vec2 p, float now, float d){ if (rain < .02 || d > 34.) return vec2(0.); vec2 g = vec2(0.); for (int k = 0; k < 2; k++) { vec2 q = p * (k == 0 ? 2.6 : 3.7) + float(k) * 7.3, i = floor(q); float s = h21(i * .37 + float(k)), n = now * 1.5 + s * 11., t = fract(n), h = h21(i * .71 + floor(n) * .13); if (h > .25 + rain * .6) continue; vec2 v = fract(q) - .5 - (vec2(h21(i + floor(n)), h) - .5) * .35; float l = length(v), e = (l - t * .42) * 16.; g += v / max(l, .02) * sin(e * 1.6) * exp(-e * e * .3) * (1. - t) * (1. - t); } return g * .22 * (1. - smoothstep(14., 34., d)); }`;

function drops(n, vs, fs, uniforms) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const s = new Float32Array(n * 4); for (let i = 0; i < n; i++) { s[i * 4] = Math.random(); s[i * 4 + 1] = Math.random(); s[i * 4 + 2] = Math.random(); s[i * 4 + 3] = (i + 0.5) / n; } g.setAttribute('seed', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = n;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide })); m.frustumCulled = false; m.renderOrder = 4; m.visible = false; return m;
}
export class Rain {
  hide(on) { if (on) this.fall.visible = this.hits.visible = false; }   // (his eye is under water)
  constructor(land) { this.shelter = new Shelter(); this.uniforms = { ...SHADE, ...this.shelter.uniforms, time: { value: 0 }, land: land.exact, reach: { value: 0 } }; this.fall = drops(DROPS, DROP_VS, DROP_FS, this.uniforms); this.hits = drops(HITS, HIT_VS, HIT_FS, this.uniforms); this.group = new THREE.Group(); this.flakes = drops(FLAKES, FLAKE_VS, FLAKE_FS, this.uniforms); this.group.add(this.fall, this.hits, this.flakes); }
  update(time, half) { const r = SHADE.rain.value; this.uniforms.time.value = time % 3600; this.uniforms.reach.value = half; this.fall.visible = this.hits.visible = r > 0.01; this.fall.geometry.instanceCount = Math.ceil(DROPS * r * Q.weather); this.hits.geometry.instanceCount = Math.ceil(HITS * r * Q.weather); const f = SHADE.flakes.value; this.flakes.visible = f > 0.01; this.flakes.geometry.instanceCount = Math.ceil(FLAKES * f * Q.weather); }   // (seed.w grows with the number: only those that fall are sent)
}
