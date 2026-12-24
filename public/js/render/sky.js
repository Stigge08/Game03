// The sky. Real clouds, with a thickness the light goes through, are too slow to draw for every point of the screen. So
// they are painted onto a round map of the whole sky, a small tile a frame, and the last two finished maps are mixed:
// the sky, the water and the puddles only look it up. Each map is slid along with the wind while it is shown.
import * as THREE from 'three';
import { AIR, CLOUDS, HAZE, SHADE, SHADED } from './light.js';
import { RANDOM } from './noise.js';

const GUNS = 4;   // how many far flashes may light the sky at once
export const DOME = { domeA: { value: null }, domeB: { value: null }, domeMix: { value: 0 }, slid: { value: new THREE.Vector4() }, guns: { value: Array.from({ length: GUNS }, () => new THREE.Vector4(0, 0, 1, 0)) } };
// skyAt: what is seen in a direction. The sun itself, the moon and the stars only for the sky (they are too small for water)
export const SKY = `${HAZE}
uniform sampler2D domeA, domeB; uniform float domeMix; uniform vec4 slid; uniform vec4 guns[${GUNS}];
vec4 domeOf(sampler2D m, vec3 d, vec2 off){ vec3 q = normalize(vec3(d.xz / max(d.y, .012) + off, 1.).xzy); return texture2D(m, q.xz / (1. + q.y) * .5 + .5); }
vec4 cloudsAt(vec3 d){ if (d.y < .004) return vec4(0.); vec4 c = mix(domeOf(domeA, d, slid.xy), domeOf(domeB, d, slid.zw), domeMix); return c * smoothstep(.004, .05, d.y); }
vec3 airAt(vec3 d){ float y = max(d.y, 0.), s = max(dot(d, lamp), 0.); return mix(glow(d), topCol, 1. - exp(-y * 3.6)) + glowCol * (pow(s, 90.) * .35 + pow(s, 8.) * .09) * (1. - night * .6); }
vec3 gunsAt(vec3 d, float a){ vec3 c = vec3(0.); for (int i = 0; i < ${GUNS}; i++) { float p = guns[i].w; if (p > 0.) c += vec3(1., .62, .3) * p * exp(-pow(length(d.xz - guns[i].xz) * 5., 2.)) * exp(-max(d.y, 0.) * 6.) * (.25 + .9 * a); } return c; }
float veil(vec3 d){ return 1. - exp(-murk / max(d.y + .03, .03)); }
vec3 skyAt(vec3 d){ vec4 c = cloudsAt(d); return mix(airAt(d) * (1. - c.a) + c.rgb + gunsAt(d, c.a) + flash * c.a * .5, glow(d), veil(d)); }`;

const SIZE = 1536, TILE = 128, SIDE = SIZE / TILE, STEPS = 36;
function volume() {   // lumps of cloud: rounded cells at three sizes, which repeat
  const N = 48, out = new Uint8Array(N * N * N); let s = 77; const rnd = () => (s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296, layers = [[4, 0.6], [8, 0.27], [16, 0.13]].map(([f, w]) => ({ f, w, p: Float32Array.from({ length: f ** 3 * 3 }, rnd) }));
  for (let z = 0, o = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, o++) {
    let v = 0; for (const { f, w, p } of layers) { const a = x / N * f, b = y / N * f, c = z / N * f, i = a | 0, j = b | 0, k = c | 0; let m = 9; for (let dk = -1; dk < 2; dk++) for (let dj = -1; dj < 2; dj++) for (let di = -1; di < 2; di++) { const q = (((k + dk + f) % f) * f * f + ((j + dj + f) % f) * f + (i + di + f) % f) * 3, e = i + di + p[q] - a, g = j + dj + p[q + 1] - b, h = k + dk + p[q + 2] - c, l = e * e + g * g + h * h; if (l < m) m = l; } v += w * (1 - Math.min(1, Math.sqrt(m))); }
    out[o] = 255 * v;
  }
  const t = new THREE.Data3DTexture(out, N, N, N); t.format = THREE.RedFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}
const PAINT = `precision highp sampler3D; uniform sampler3D lumps; varying vec2 vUv;${SHADED}${HAZE}
float thickAt(vec3 p, bool fine){
  float h = (p.y - ${CLOUDS}.) / mix(560., 1000., rain); if (h < 0. || h > 1.) return 0.; float c = (cloudRaw(p.xz) - cloud.x - .3 * h * h - .04 * h) * 3.6 * smoothstep(0., .1, h); if (c <= .02) return 0.; c = min(c, 1.);
  vec3 q = p + vec3(cloud.y, 0., cloud.z); float n = texture(lumps, q * .0011).r * .6 + texture(lumps, q * .0037 + .3).r * .27 + (fine ? texture(lumps, q * .0125 + .7).r : .5) * .13, e = clamp(1.18 - n * 1.35, 0., .97) * .92; return clamp((c - e) / (1. - e), 0., 1.) * mix(.5, 1.15, h);
}
void main(){
  vec2 s = vUv * 2. - 1.; float r = dot(s, s); gl_FragColor = vec4(0.); if (r > 1.) return; vec3 d = vec3(s.x * 2., 1. - r, s.y * 2.) / (1. + r); d.y = max(d.y, .012);
  float t0 = ${CLOUDS}. / d.y, t1 = (${CLOUDS}. + mix(560., 1000., rain)) / d.y; if (t0 > 42000.) return; t1 = min(t1, t0 + 5200.); float dt = (t1 - t0) / ${STEPS}., t = t0 + dt * h21(gl_FragCoord.xy * .173), through = 1., sum = 0., far = 0.; vec3 c = vec3(0.);
  float mu = dot(d, lamp), g = .62, phase = mix(.75, (1. - g * g) / pow(1. + g * g - 2. * g * mu, 1.5) * .5, .42); vec3 sunny = lampCol * 1.05, open = skyCol * 1.7 + airCol * .28;
  for (int i = 0; i < ${STEPS}; i++, t += dt) {
    vec3 p = d * t; float k = thickAt(p, true); if (k <= .003) continue;
    float inside = 0.; for (int j = 1; j <= 4; j++) { float a = float(j * j) * 26.; inside += thickAt(p + lamp * a, false) * float(2 * j - 1) * 26.; }
    float beer = max(exp(-inside * .021), exp(-inside * .0055) * .32), powder = 1. - .55 * exp(-k * 5.), h = (p.y - ${CLOUDS}.) / 600.; float a = 1. - exp(-k * dt * .017);
    c += through * a * (sunny * beer * powder * phase + open * mix(.42, 1., clamp(h, 0., 1.)) * (1. - .45 * rain)); far += through * a * t; sum += through * a; through *= 1. - a; if (through < .02) break;
  }
  float over = 1. - smoothstep(.05, .18, cloud.x); if (over > .01) { vec3 q = (d * t0 + vec3(cloud.y, 0., cloud.z)); float n = texture(lumps, q * .00023 + .2).r * .5 + texture(lumps, q * .0008 + .6).r * .32 + texture(lumps, q * .0027).r * .18; c *= mix(1., mix(.42, 1.5, smoothstep(.36, .68, n)), over * (.55 + .45 * rain)); }   // (a closed cover: lumps and torn edges on its underside)
  if (sum > .001) { float k = 1. - exp(-pow(far / sum / 15000., 1.4)); c = mix(c, (glow(d) - flash * .16) * sum, k); }
  gl_FragColor = vec4(c, sum);
}`;
export class Clouds {
  constructor(tile = TILE) {
    this.tileSize = tile;
    const size = SIDE * tile;
    const u = { ...SHADE, lumps: { value: volume() } }; this.mat = new THREE.ShaderMaterial({ uniforms: u, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: PAINT });
    this.scene = new THREE.Scene(); const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); q.frustumCulled = false; this.scene.add(q); this.camera = new THREE.Camera();
    this.maps = [0, 1, 2].map(() => { const t = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false }); t.scissorTest = true; return { t, at: new THREE.Vector2() }; }); this.tile = 0; this.full = true;
    // the tiles from the horizon in: all are done in turn; those outside the circle are left out
    this.tiles = []; for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) if (Math.hypot(Math.max(0, Math.abs(i + 0.5 - SIDE / 2) - 0.5), Math.max(0, Math.abs(j + 0.5 - SIDE / 2) - 0.5)) < SIDE / 2) this.tiles.push([i, j]);
  }
  // paints the next tile; all of them when there is nothing to show yet or the weather jumped
  update(renderer, all = false) {
    const tile = this.tileSize, M = this.maps, S = SHADE.cloud.value, was = renderer.getRenderTarget(), paint = () => { if (this.tile === 0) M[2].at.set(S.y, S.z); const [i, j] = this.tiles[this.tile]; M[2].t.scissor.set(i * tile, j * tile, tile, tile); renderer.setRenderTarget(M[2].t); renderer.render(this.scene, this.camera); if (++this.tile === this.tiles.length) { this.tile = 0; M.push(M.shift()); } };
    if (all || this.full) { this.full = false; this.tile = 0; for (let k = 0; k < this.tiles.length * 2; k++) paint(); } else paint();
    renderer.setRenderTarget(was); const D = DOME; D.domeA.value = M[0].t.texture; D.domeB.value = M[1].t.texture; D.domeMix.value = this.tile / this.tiles.length; D.slid.value.set((S.y - M[0].at.x) / CLOUDS, (S.z - M[0].at.y) / CLOUDS, (S.y - M[1].at.x) / CLOUDS, (S.z - M[1].at.y) / CLOUDS);
  }
}

export function makeSky() {
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { ...SHADE, ...DOME, ...RANDOM }, vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position.z = gl_Position.w * .99999; }',
    fragmentShader: `varying vec3 vP;${SHADED}${SKY}
    float h31(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
    void main(){
      vec3 d = normalize(vP), c = airAt(d); vec4 k = cloudsAt(d);
      c += vec3(1., .84, .62) * smoothstep(.99985, .99993, dot(d, sunDir)) * 26. * smoothstep(-.02, .02, sunDir.y) + glowCol * pow(max(dot(d, sunDir), 0.), 1400.) * 1.6 * (1. - night);
      if (night > .01) {
        vec3 n = normalize(cross(vec3(.3, .2, .93), vec3(1., .1, 0.))); float band = exp(-pow(dot(d, n) * 3.2, 2.)); vec2 q = vec2(atan(d.z, d.x) * 3., d.y * 5.); float dust = fbNear(q * 1.3 + 4.) * fbNear(q * 3.7);
        c += (vec3(.035, .04, .06) * band * smoothstep(.12, .5, dust) * 1.4) * night * smoothstep(0., .25, d.y);
        for (int i = 0; i < 2; i++) { vec3 g = d * (i == 0 ? 95. : 210.), id = floor(g); float s = h31(id + float(i) * 17.), on = step(i == 0 ? .988 : .972 - band * .03, s); vec3 at = vec3(h31(id + 3.), h31(id + 7.), h31(id + 11.)) * .6 + .2; float l = length(g - id - at) / (i == 0 ? 95. : 210.);
          c += on * mix(vec3(1., .82, .66), vec3(.7, .84, 1.), h31(id + 23.)) * smoothstep(.00125, .0002, l) * (i == 0 ? .3 + 1.6 * pow(h31(id + 5.), 5.) : .22) * night * (.75 + .25 * sin(clock * (2. + s * 5.) + s * 90.)) * smoothstep(.0, .22, d.y); }
        float m = dot(d, moonDir); if (m > .9995) { vec3 u = normalize(cross(moonDir, vec3(0., 1., 0.))), v = cross(u, moonDir); vec2 p = vec2(dot(d, u), dot(d, v)) / .0195; float r = dot(p, p); if (r < 1.) { vec3 b = vec3(p, sqrt(1. - r)); float seas = fbNear(p * 1.7 + 9.) * .6 + fbNear(p * 4. + 2.) * .4; c = mix(c, vec3(.92, .95, 1.) * (.5 + .75 * smoothstep(.62, .38, seas)) * (.05 + .95 * smoothstep(-.1, .5, dot(b, normalize(vec3(.55, .25, .75))))), night * smoothstep(1., .9, r)); } }
        c += vec3(.35, .45, .65) * (pow(max(m, 0.), 900.) * .22 + pow(max(m, 0.), 60.) * .035) * night;
      }
      if (wet > .05 && lamp.y > .02) { float a = dot(d, -lamp), w = (a - .743) / .028; if (w > -.4 && w < 1.4) c += clamp(vec3(1.2 - abs(w) * 2.6, 1. - abs(w - .45) * 3., 1. - abs(w - .9) * 2.6), 0., 1.) * .13 * wet * (1. - night) * lampCol * (1. - .7 * rain) * smoothstep(0., .1, d.y); }   // (a rainbow, facing away from the sun)
      gl_FragColor = vec4(mix(c * (1. - k.a) + k.rgb + gunsAt(d, k.a) + flash * k.a * .5, glow(d), veil(d)), 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` });
  const s = new THREE.Mesh(new THREE.IcosahedronGeometry(10, 4), m); s.frustumCulled = false; s.renderOrder = -1; return s;
}
