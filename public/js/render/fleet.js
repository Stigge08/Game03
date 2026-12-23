// The war in the sky: hundreds of aircraft high up, their trails, and tracers climbing from everywhere round the horizon.
// The graphics chip works out where each one is from the match's clock, so it is five draw calls however many there are,
// and everyone sees the same ones. How many: Front.level.
import * as THREE from 'three';
import { hash } from '/shared/weather.js';
import { CLOUDS, HAZE, SHADE } from './light.js';
import { NOISE } from './noise.js';

const FIGHTERS = 420, BOMBERS = 180, SHOTS = 16, GUNS = 130, LONG = 9600, WRAP = 7200, LINE = 0.7;
const r = (id, k) => hash(id * 23 + k * 6101 + 11);
function shape(quads) { const P = []; for (const [a, b, c, d] of quads) P.push(...a, ...b, ...c, ...a, ...c, ...d); const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); return g; }
const both = (q) => [q, q.map(([x, y, z]) => [-x, y, z]).reverse()];
function body(rings) { const o = []; for (let i = 0; i < rings.length - 1; i++) { const at = ([z, w, h], k) => { const a = k / 6 * Math.PI * 2; return [Math.sin(a) * w, Math.cos(a) * h, z]; }; for (let k = 0; k < 6; k++) o.push([at(rings[i], k), at(rings[i], k + 1), at(rings[i + 1], k + 1), at(rings[i + 1], k)]); } return o; }
const fighter = () => shape([...body([[8.5, 0.05, 0.05], [4.5, 0.75, 0.8], [0, 1.15, 0.95], [-7.2, 0.9, 0.6]]), ...both([[0.8, 0, 3], [5.6, 0, -3.6], [5.6, 0, -4.8], [0.8, 0, -5]]), ...both([[0.8, 0, -5.2], [3.2, 0, -7.6], [3.2, 0, -8.3], [0.8, 0, -7.4]]), ...both([[0.8, 0.5, -4.4], [1.4, 3.1, -7], [1.4, 3.1, -7.8], [0.8, 0.5, -7.2]])]);
const bomber = () => shape([...body([[21, 0.1, 0.1], [18, 1.6, 1.7], [10, 2.2, 2.3], [-10, 2.1, 2.2], [-22, 0.5, 0.7]]), ...both([[2, 0.6, 7], [24, 1.6, -5], [24, 1.6, -7.5], [2, 0.6, -1]]), ...both([[0.5, 0.6, -17], [8.5, 0.8, -21], [8.5, 0.8, -23], [0.5, 0.6, -21]]), [[0, 1, -15], [0, 8, -21], [0, 8, -23.5], [0, 0.6, -21.5]], ...[7, 14].flatMap((x) => both([[x - 1, -0.2, 5.5 - x * 0.5], [x + 1, -0.2, 5.5 - x * 0.5], [x + 1, -0.2, 0.5 - x * 0.5], [x - 1, -0.2, 0.5 - x * 0.5]]))]);
// where one is: way: heading, sideways place, height, start; kind: speed, round (0: straight on; otherwise the radius it circles at); slot: its place in the formation
const FLY = `
attribute vec4 way; attribute vec4 slot; attribute vec2 kind; uniform float now, thick;
void fly(out vec3 p, out vec3 f, out vec3 up, out float seen){
  float s = mod(way.w * ${LONG}. + now * kind.x, ${LONG}.) - ${LONG / 2}.; vec2 d = vec2(sin(way.x), cos(way.x)), q = vec2(d.y, -d.x); seen = smoothstep(${LONG / 2}., ${LONG / 2 - 700}., abs(s));
  if (kind.y > 0.) { float a = way.w * 6.2832 + now * kind.x / kind.y + slot.z / kind.y; vec2 m = vec2(sin(way.x), cos(way.x)) * way.y; float R = kind.y + slot.x; p = vec3(m.x + sin(a) * R, way.z + sin(a * 1.7 + slot.w * 6.) * 90. + slot.y, m.y + cos(a) * R); f = normalize(vec3(cos(a), cos(a * 1.7 + slot.w * 6.) * .22, -sin(a))); up = normalize(vec3(-sin(a) * 1.3, 1., -cos(a) * 1.3)); seen = 1.; }
  else { vec2 g = d * (s + slot.z) + q * (way.y + slot.x); p = vec3(g.x, way.z + slot.y + sin(now * .3 + slot.w * 20.) * 3., g.y); f = vec3(d.x, 0., d.y); up = normalize(vec3(q.x, 0., q.y) * sin(now * .23 + slot.w * 9.) * .12 + vec3(0., 1., 0.)); }
}`;
const PLANE_VS = `${NOISE}${HAZE}${FLY} varying vec3 vCol; varying float vSeen;
void main(){ vec3 p, f, up; float seen; fly(p, f, up, seen); vec3 side = normalize(cross(up, f)); up = cross(f, side); vec3 w = p + (side * position.x + up * position.y + f * position.z) * seen, n = side * normal.x + up * normal.y + f * normal.z, ray = w - cameraPosition;
  if (dot(n, ray) > 0.) n = -n; vCol = haze(vec3(.16, .17, .18) * (lampCol * 1.1 * max(dot(n, lamp), 0.) + skyCol * (1.1 + .5 * n.y)) + flash * .1, ray, thick * .6); vSeen = seen; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`;
const PLANE_FS = `varying vec3 vCol; varying float vSeen; void main(){ if (vSeen < .02) discard; gl_FragColor = vec4(vCol, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
// a trail: white and widening by day, by night the engines' glow; both turned towards the eye
const FLAT = `
vec4 turned(vec3 a, vec3 b, float y, float x, float w){ vec4 A = viewMatrix * vec4(a, 1.), B = viewMatrix * vec4(b, 1.), v = mix(A, B, y); vec2 go = B.xy / max(.1, -B.z) - A.xy / max(.1, -A.z); float l = length(go); go = l > 1e-7 ? go / l : vec2(0., 1.); v.xy += vec2(go.y, -go.x) * x * w; return projectionMatrix * v; }`;
const TRAIL_VS = `${NOISE}${HAZE}${FLY}${FLAT} varying vec2 vAt; varying vec4 vCol; varying float vNear;
void main(){ vec3 p, f, up; float seen; fly(p, f, up, seen); float big = slot.w > 2. ? 1. : 0., L = (kind.y > 0. ? 60. : big > .5 ? 950. : 260.) * seen; vec3 a = p - f * (big > .5 ? 19. : 8.), b = a - f * L; float d = distance(cameraPosition, p), w = max(mix(1.2, big > .5 ? 13. : 5., position.y), d * .0006);
  vec3 air = haze(vec3(0.), p - cameraPosition, thick * .6), left = haze(vec3(1.), p - cameraPosition, thick * .6) - air; vCol = vec4((lampCol * .5 + skyCol * .9) * left + air, (big > .5 ? .5 : .2) * (kind.y > 0. ? .6 : 1.)); vNear = night; vAt = position.xy; gl_Position = turned(a, b, position.y, position.x, w); }`;
const TRAIL_FS = `varying vec2 vAt; varying vec4 vCol; varying float vNear; void main(){ float x = 1. - vAt.x * vAt.x, a = x * vCol.a * (1. - vAt.y) * smoothstep(0., .04, vAt.y), g = x * exp(-vAt.y * 26.) * (.25 + 2.2 * vNear); gl_FragColor = vec4(vCol.rgb, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a + vec3(1., .55, .25) * g, a); }`;
// a shot: gun: where it stands and when it starts; one gun fires SHOTS in a row, somewhere new each time. Counted in whole numbers, so all computers agree
const SHOT_VS = `${NOISE}${HAZE}${FLAT} attribute vec4 gun; attribute vec4 rate; uniform float now, thick; varying vec2 vAt; varying vec3 vCol; varying float vDay;
float h(uint n){ n = (n ^ 61u) ^ (n >> 16); n *= 9u; n ^= n >> 4; n *= 668265261u; n ^= n >> 15; return float(n & 65535u) / 65535.; }
void main(){
  vAt = position.xy; vCol = vec3(0.); vDay = 0.; gl_Position = vec4(2., 2., 2., 1.); float n = now / rate.x + gun.w, c = floor(n), a = (n - c) * rate.x - rate.y * rate.z; if (a < 0. || a > 5.) return; uint id = uint(rate.w) * 7919u + uint(c) * 104729u; if (h(id) > .72) return;
  float az = h(id + 1u) * 6.2832 + rate.y * .006 + (h(id + 9u + uint(rate.y)) - .5) * .025, el = gun.y > 420. ? (h(id + 2u) - .5) * .5 : .35 + h(id + 2u) * .95, v = 430.; vec3 d = vec3(sin(az) * cos(el), sin(el), cos(az) * cos(el));
  vec3 p = gun.xyz + d * v * a - vec3(0., 4. * a * a, 0.), q = p - normalize(d * v - vec3(0., 8. * a, 0.)) * 34. * min(1., a * 12.); float dist = distance(cameraPosition, p), w = max(.35, dist * .00062); vec3 left = haze(vec3(1.), p - cameraPosition, thick * .7) - haze(vec3(0.), p - cameraPosition, thick * .7);
  vCol = (h(id + 3u) > .5 ? vec3(1.6, .5, .18) : vec3(.35, 1.5, .4)) * (1. - a / 5.) * (.75 + 2. * night) * left; vDay = (1. - night) * (1. - a / 5.) * left.y; gl_Position = turned(q, p, position.y, position.x, w); }`;
const SHOT_FS = `varying vec2 vAt; varying vec3 vCol; varying float vDay; void main(){ float x = 1. - vAt.x * vAt.x; gl_FragColor = vec4(vCol * x * x * vAt.y, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.a = min(.8, x * x * vAt.y * vDay); }`;
const strip = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };

export class Fleet {
  constructor(ground) {
    this.group = new THREE.Group(); this.uniforms = { ...SHADE, now: { value: 0 }, thick: { value: 0 } }; this.parts = [];
    const add = (g, vs, fs, n, group, attrs, over) => { for (const [k, a, z] of attrs) g.setAttribute(k, new THREE.InstancedBufferAttribute(a, z)); const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, uniforms: this.uniforms, side: THREE.DoubleSide, ...(over ? { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } : {}) })); m.frustumCulled = false; m.renderOrder = over ? 2 : 0; this.group.add(m); this.parts.push({ m, n, group }); };
    for (const [n, geo, big] of [[FIGHTERS, fighter(), false], [BOMBERS, bomber(), true]]) {
      const way = new Float32Array(n * 4), slot = new Float32Array(n * 4), kind = new Float32Array(n * 2); let i = 0, f = big ? 5000 : 0;
      while (i < n) {   // formations: bombers in wedges of up to twelve, fighters in fours, and some that circle each other
        f++; const fight = !big && r(f, 1) > 0.62, size = fight ? 5 + Math.floor(r(f, 2) * 5) : big ? 6 + Math.floor(r(f, 2) * 7) : 4, side = r(f, 3) > 0.35 ? 0 : Math.PI, a = LINE + Math.PI / 2 * (r(f, 4) > 0.5 ? 1 : 0) + side + (r(f, 5) - 0.5) * 0.5, speed = big ? 95 + r(f, 6) * 30 : 170 + r(f, 6) * 90;
        for (let k = 0; k < size && i < n; k++, i++) {
          const row = Math.floor((k + 1) / 2), s = k % 2 ? 1 : -1, loose = (q) => r(f * 40 + k, q) - 0.5; way.set(fight ? [r(f, 7) * 6.283, 1100 + r(f, 8) * 2300, 520 + r(f, 9) * 260, r(f, 10)] : [a, (r(f, 7) - 0.5) * 6400, (big ? 800 : 640) + r(f, 8) * (CLOUDS - 60 - (big ? 800 : 640)), r(f, 10)], i * 4);
          slot.set(fight ? [loose(11) * 260, loose(12) * 160, k * 170 + loose(13) * 120, r(f + k, 14)] : big ? [s * row * 62 + loose(11) * 8, loose(12) * 14, -row * 46 + loose(13) * 10, 3 + r(f + k, 14)] : [s * row * 30, loose(12) * 6, -row * 26, r(f + k, 14)], i * 4); kind.set([fight ? speed * (k % 2 ? 1 : 0.96) : speed, fight ? 230 + r(f, 15) * 240 : 0], i * 2);
        }
      }
      const attrs = [['way', way, 4], ['slot', slot, 4], ['kind', kind, 2]]; add(geo, PLANE_VS, PLANE_FS, n, 1, attrs, false); add(strip(), TRAIL_VS, TRAIL_FS, n, 1, attrs, true);
    }
    const N = GUNS * SHOTS, gun = new Float32Array(N * 4), rate = new Float32Array(N * 4); for (let g = 0; g < GUNS; g++) { const air = r(g, 20) > 0.76, a = air || r(g, 21) > 0.6 ? r(g, 22) * 6.283 : LINE + (r(g, 22) - 0.5) * 2.4, d = 1350 + r(g, 23) ** 1.4 * 2500, x = Math.sin(a) * d, z = Math.cos(a) * d, y = air ? 560 + r(g, 24) * 300 : Math.min(410, Math.max(0, ground(x, z)) + 5), every = 6 + Math.floor(r(g, 25) * 7), gap = 0.07 + r(g, 26) * 0.09; for (let k = 0; k < SHOTS; k++) { gun.set([x, y, z, r(g, 27)], (g * SHOTS + k) * 4); rate.set([every, k, gap, g + 1], (g * SHOTS + k) * 4); } }
    add(strip(), SHOT_VS, SHOT_FS, N, SHOTS, [['gun', gun, 4], ['rate', rate, 4]], true);
  }
  update(t, level, thick) { this.uniforms.now.value = t % WRAP; this.uniforms.thick.value = thick; this.group.visible = level > 0.001; for (const p of this.parts) p.m.geometry.instanceCount = Math.round(p.n * level / p.group) * p.group; }
}
