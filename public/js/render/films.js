// Explosions, dust, water, fire and smoke as short films from the workbench (its docs/environment-contract.md, section 5):
// 64 pictures each, played on a card that turns to the camera. A film says how much light from each side gets through and
// how hot it is; sun, sky, haze and the glow of the fire are worked out here, so one film serves noon, storm and night.
// All cards together are two draw calls: flames lie over the smoke, the rest under it. One card does what dozens of puffs (sparks.js) did, and costs a fraction.
import * as THREE from 'three';
import { HAZE, SHADED } from './light.js';
import { NOISE, RANDOM } from './noise.js';
import { json, models } from './load.js';

// Each film has its number (`k`, which the shaders know it by). LIT: those with smoke, dust or water, in the order of their layers; GLOWS: those with
// heat. Flames alone (fire, fire_front, fire_tree) are drawn from their heat only
const LIT = ['explosion', 'fire', 'smoke_column', 'dust_ring', 'water_burst', 'smoke_wild'], GLOWS = ['explosion', 'fire', 'smoke_column', 'fire_front', 'fire_tree'];
const NAMES = [...LIT, 'fire_front', 'fire_tree'], FLAMES = new Set(['fire', 'fire_front', 'fire_tree']), SMALLEST = 5, MOST = 420, DIR = '/assets/effects/';   // (SMALLEST: the copies of a picture smaller than this run into their neighbours)
export const FILMS = { ready: false, of: {} };
const light = { value: null }, heat = { value: null };
let one = null;
// Where the browser can't take the packed textures, `ready` stays false and the puffs are used as before.
export const loadFilms = (renderer) => (one ??= (async () => {
  const L = models(renderer).ktx2Loader, all = await Promise.all(NAMES.map((n) => json(`${DIR}${n}/manifest.json`))), read = (k, list) => Promise.all(list.map((n) => L.loadAsync(`${DIR}${n}/${all[NAMES.indexOf(n)].files.textures[k]}`)));
  const [a, b] = await Promise.all([read('light', LIT), read('heat', GLOWS)]);
  for (const [to, list] of [[light, a], [heat, b]]) {
    if (list.some((t) => !t.isCompressedTexture || t.format !== list[0].format)) return;
    const mips = list[0].mipmaps.slice(0, SMALLEST).map((m, i) => { const data = new Uint8Array(m.data.byteLength * list.length); list.forEach((t, k) => { const d = t.mipmaps[i].data; data.set(new Uint8Array(d.buffer, d.byteOffset, d.byteLength), k * m.data.byteLength); }); return { data, width: m.width, height: m.height }; });
    const t = new THREE.CompressedArrayTexture(mips, mips[0].width, mips[0].height, list.length, list[0].format, list[0].type); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true; renderer.initTexture(t); to.value = t; for (const q of list) q.dispose();
  }
  all.forEach((m, k) => { FILMS.of[NAMES[k]] = { k, hot: GLOWS.includes(NAMES[k]), flame: FLAMES.has(NAMES[k]), tall: (m.flipbook.heightMetres || m.flipbook.sizeMetres) / m.flipbook.sizeMetres, ...m.flipbook }; }); FILMS.ready = true;
})().catch((e) => console.warn('films:', e)));

const VS = `attribute vec4 at, box, look, tint; uniform float thick; varying vec3 vUv; varying vec4 vLook; varying vec3 vSun, vSky, vAir, vLeft, vTint; varying float vHot; varying vec3 vLamp;${SHADED}${HAZE}
void main(){
  vec3 to = cameraPosition - at.xyz; float d = length(to); to /= d; vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]), up = normalize(mix(vec3(0., 1., 0.), camUp, smoothstep(.45, .9, abs(to.y)))), right = normalize(cross(up, to));
  bool flame = abs(look.x - 1.) < .5 || look.x > 5.5;
  vec2 c = position.xy * .5 + .5; vec2 uv = vec2(mix(box.x, box.z, c.x), mix(box.y, box.w, c.y)); float side = look.w < 0. ? -1. : 1., tall = abs(look.w);   // (some are drawn mirrored, so two never look alike)
  vec3 p = at.xyz + right * (uv.x - .5) * side * at.w + up * (.96 - uv.y) * at.w * tall + to * min(.12 * at.w, d * .3);
  // fire and its smoke lean with the wind, the more the higher up
  float high = max(.96 - uv.y, 0.), wild = flame || abs(look.x - 2.) < .5 || abs(look.x - 5.) < .5 ? 1. : 0.; p += vec3(.83, 0., .55) * wild * high * high * at.w * tall * (.12 + gale * (flame ? .5 : 1.1));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); vUv = vec3(uv, look.x); vLook = vec4(floor(look.y), fract(look.y), look.z * (flame ? smoothstep(.6, .6 + at.w * .8, d) : smoothstep(.4, .4 + at.w * .3, d)), side); vHot = max(tint.w, 0.); vTint = flame ? vec3(fract(at.xz * .37) * 40., look.w) : tint.rgb;
  vec2 l = lightAt(at.xz); vSun = lampCol * l.x; vSky = (skyCol + flash * .5) * l.y + ember(at.xyz + vec3(0., at.w * .35, 0.)) * .5; if (tint.w < 0.) vSky += vec3(1., .3, .06) * -tint.w * max(1. - high * 1.5, 0.) * (.06 + .94 * night); vLamp = vec3(dot(lamp, right) * side, dot(lamp, up), dot(lamp, to));
  vec3 ray = at.xyz + vec3(0., at.w * .4, 0.) - cameraPosition; vAir = haze(vec3(0.), ray, thick); vLeft = haze(vec3(1.), ray, thick) - vAir;
}`;
const FS = `precision highp sampler2DArray; uniform float clock;${NOISE}
uniform sampler2DArray films, heats; varying vec3 vUv; varying vec4 vLook; varying vec3 vSun, vSky, vAir, vLeft, vTint; varying float vHot; varying vec3 vLamp;
vec3 cell(float f){ return vec3((vec2(mod(f, 8.), floor(f / 8.)) + vUv.xy) / 8., vUv.z); }
vec3 shown(vec3 c){ gl_FragColor = vec4(max(c, 0.), 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  return gl_FragColor.rgb; }
vec3 glowing(float h){ return vec3(5. * pow(h, 1.3), 1.5 * pow(h, 2.), .3 * pow(h, 3.6)) * vHot * vLeft; }   // (deep orange, yellow where it is hottest)
void main(){
  vec3 A = cell(vLook.x), B = cell(mod(vLook.x + 1., 64.));
  float own = step(5.5, vUv.z); if (own > .5) { A.z -= 3.; B.z -= 3.; }   // (fire_front and fire_tree: the heat's layers 3 and 4)
  if (own > .5 || abs(vUv.z - 1.) < .5) {   // plain flames: their own thin smoke hardly shows, and many lie over one another
    float h = texture(heats, A).r; if (own > .5) h = mix(h, texture(heats, B).r, vLook.y); if (h < mix(.12, .05, own)) discard;   // (so little is torn away anyway: most of a card ends here)
    vec2 q = vUv.xy * vec2(13., 5.) + vTint.xy + vec2(0., clock * 2.4); float torn = vn(q) * .6 + vn(q * 2.7 + vec2(3., clock * 3.)) * .4;   // (torn by finer tongues than the film has, so a large one stays sharp and no two are alike)
    h = (h - torn * mix(.28, .16, own) * (1. - h * h) - (1. - vLook.z) * .7 - smoothstep(.78, .95, vUv.y) * torn * mix(.6, .35, own)) * 1.1; if (h < .02) discard; vec3 f = shown(glowing(h)); gl_FragColor = vec4(f, .7 * max(f.r, f.g)) * smoothstep(0., .3, vLook.z); return;   // (it dies by burning out, not by turning to glass)
  }
  vec4 l = mix(texture(films, A), texture(films, B), vLook.y); if (l.a < .004 && vHot <= 0.) discard;
  float below = min(l.r, l.g), mean = (l.r + l.g + l.b + below) * .25, lit = max(vLamp.x, 0.) * l.r + max(-vLamp.x, 0.) * l.g + max(vLamp.y, 0.) * l.b + max(-vLamp.y, 0.) * below + max(1. - abs(vLamp.x) - abs(vLamp.y), 0.) * mean;
  vec3 smoke = vTint * (vSun * lit * 1.25 + vSky * mix(mean, l.b, .4) * 1.5) / max(l.a, .004); vec3 s = shown(smoke * vLeft + vAir) * l.a; float a = l.a;
  if (vHot > 0.) { float h = max(mix(texture(heats, A).r, texture(heats, B).r, vLook.y) - .02, 0.) / .98; if (h > 0.) { vec3 f = shown(glowing(h)); float hide = .85 * max(f.r, f.g); s = s * (1. - hide) + f; a = 1. - (1. - a) * (1. - hide); } }
  gl_FragColor = vec4(s, a) * vLook.z;
}`;
const NONE = [0, 0, 0];
export class Films {
  constructor(uniforms, order) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 1, 0, 1, 1, 0, 1, -1, 0, -1, -1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = 0; for (const k of ['at', 'box', 'look', 'tint']) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: { ...RANDOM, ...uniforms, films: light, heats: heat }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })); this.mesh.frustumCulled = false; this.mesh.renderOrder = order; this.n = 0; this.mesh.visible = false;
  }
  // x, y, z: where it stands; size: how large the whole picture is (m); t: seconds into it; a: how much of it is seen;
  // tint: the smoke's colour, or its own; hot: how strongly it glows, below 0: no flames in it, but lit from below by so much; tall: stretched upwards, below 0 also mirrored
  card(name, x, y, z, size, t, a = 1, tint = null, hot = 1, tall = 1) {
    const f = FILMS.of[name], i = this.n; if (!f || i >= MOST || a <= 0) return; let q;
    if (f.loop) q = (t % f.duration) * f.frames / f.duration; else { if (t >= f.duration) return; if (f.frameStarts) { let k = 0; for (let s = 32; s; s >>= 1) if (k + s < f.frames && f.frameStarts[k + s] <= t) k += s; q = k + (t - f.frameStarts[k]) / ((f.frameStarts[k + 1] ?? f.duration) - f.frameStarts[k]); } else q = t * f.fps; q = Math.min(q, f.frames - 1.001); }
    const j = Math.floor(q), b = f.bounds[j], c = f.bounds[(j + 1) % f.frames], A = this.mesh.geometry.attributes, w = b[2] <= b[0], v = c[2] <= c[0]; if (w && v) return; this.n++; A.at.setXYZW(i, x, y, z, size);
    A.box.setXYZW(i, w ? c[0] : v ? b[0] : Math.min(b[0], c[0]), w ? c[1] : v ? b[1] : Math.min(b[1], c[1]), w ? c[2] : v ? b[2] : Math.max(b[2], c[2]), w ? c[3] : v ? b[3] : Math.max(b[3], c[3]));
    if (f.k === 1) { const B = A.box.array, o = i * 4, w = (B[o + 2] - B[o]) * 0.07; B[o] += w; B[o + 2] -= w; B[o + 1] += (B[o + 3] - B[o + 1]) * 0.07; }   // (the rim of a flame is always torn away: a smaller card costs less)
    const s = tint || f.smokeColourLinear || NONE; A.look.setXYZW(i, f.k, q, a, tall * f.tall); A.tint.setXYZW(i, s[0], s[1], s[2], (f.hot || hot < 0) && (hot < 0 || j < f.heatEndFrame) ? hot : 0);
  }
  end() { const g = this.mesh.geometry, n = this.n; g.instanceCount = n; this.mesh.visible = n > 0; if (n) for (const k in g.attributes) if (k !== 'position') { const q = g.attributes[k]; q.clearUpdateRanges(); q.addUpdateRange(0, n * 4); q.needsUpdate = true; } this.n = 0; }
}
