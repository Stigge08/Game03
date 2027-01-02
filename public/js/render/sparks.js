// Everything that glows, smokes or streaks through the air: smoke, flashes, tracers, beams, lightning, insects. Whoever
// owns one asks for it again every frame (puff, streak); all of them together are two draw calls. With a = 0 a
// colour is light that is added to what is behind; otherwise it is the thing's own colour, and a is how much it hides.
import { Q } from './quality.js';
import * as THREE from 'three';
import { HAZE, SHADE } from './light.js';
import { FILMS, Films } from './films.js';

// Clouds, ready made: the noise of smoke and fire is worked out once into a small picture that repeats, because puffs lie
// over one another by the dozen and each would work it out again for every dot. r: coarse to fine together, g: another
export const CLOUDS = (() => {
  const N = 256, d = new Uint8Array(N * N * 4), layer = (seed) => { const out = new Float32Array(N * N); let sum = 0; for (const [cells, w] of [[4, 0.5], [9, 0.3], [21, 0.14], [45, 0.06]]) { const v = Float32Array.from({ length: cells * cells }, (_, i) => { const s = Math.sin(i * 127.1 + seed * 311.7 + cells * 74.7) * 43758.5453; return s - Math.floor(s); }); sum += w;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const X = x / N * cells, Y = y / N * cells, i = Math.floor(X), j = Math.floor(Y), a = X - i, b = Y - j, u = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b), at = (p, q) => v[(q % cells) * cells + p % cells]; out[y * N + x] += w * ((at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - t) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * t); } } return out.map((q) => q / sum); };
  const a = layer(1), b = layer(2); for (let i = 0; i < N * N; i++) { d[i * 4] = a[i] * 255; d[i * 4 + 1] = b[i] * 255; d[i * 4 + 3] = 255; } const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
})();

const PUFFS = 2400, STREAKS = 620, GLINTS = 32;
// (light is dimmed before the picture's tones are made, a thing's own colour after)
const OUT = `
  gl_FragColor = vec4(vCol.a > 0. ? vCol.rgb * shade : vCol.rgb * a, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  if (vCol.a > 0.) gl_FragColor = vec4(gl_FragColor.rgb, 1.) * (vCol.a * a); else gl_FragColor.a = 0.;`;
// kind: 0 a light, with a bright middle unless seed is 1; 1 smoke; 2 a small hard dot; 3 to 4 a ball of fire, by how hot it still is; seed: which smoke
// 4 to 5 a tongue of flame, by how strong: it stands on its place, kind.z times as high as it is wide, and leans by col.xz
const PUFF_VS = `attribute vec4 at, col; attribute vec3 kind; uniform float thick; varying vec2 vAt; varying vec4 vCol; varying vec3 vKind; varying vec3 vTop; varying float vFar;${HAZE}
void main(){
  vAt = position.xy; vKind = kind; vec4 v = viewMatrix * vec4(at.xyz, 1.); float w = max(at.w, -v.z * (kind.x > 1.5 && kind.x < 3. ? .0009 : .0004)), s = kind.z, small = min(1., at.w / w); if (kind.x >= 4.) { float up = position.y * .5 + .5; v = viewMatrix * vec4(at.xyz + vec3(col.x, 0., col.z) * up * up * w * s + vec3(0., up * w * s, 0.), 1.); v.x += position.x * w; } else v.xy += mat2(cos(s), sin(s), -sin(s), cos(s)) * position.xy * w;
  gl_Position = projectionMatrix * v; vec3 left = haze(vec3(1.), at.xyz - cameraPosition, thick) - haze(vec3(0.), at.xyz - cameraPosition, thick), air = haze(vec3(0.), at.xyz - cameraPosition, thick); vCol = vec4(col.rgb * left + (col.a > 0. ? air : vec3(0.)), col.a); vFar = small * small * (kind.x > .5 && (kind.x < 1.5 || kind.x >= 3.) ? smoothstep(.5, 1.2 + min(at.w, 1.) * 2., -v.z) : 1.); vTop = lamp;
}`;
const PUFF_FS = `varying vec2 vAt; varying vec4 vCol; varying vec3 vKind; varying float vFar; uniform float clock; uniform sampler2D clouds;
void main(){
  float r = dot(vAt, vAt), a, shade = 1.;
  if (vKind.x >= 4.) {
    float up = vAt.y * .5 + .5, u = vAt.x, hot = vKind.x - 4., go = clock * (.85 + .4 * vKind.y), s = vKind.y * 17., sway = (texture2D(clouds, vec2(s, up * .22 - go * .5)).g - .5) * 1.1 * up; u += sway;
    float n = texture2D(clouds, vec2(u * .2 + s, up * .2 * vKind.z * .6 - go * .42)).r * .55 + texture2D(clouds, vec2(u * .42 + s * 1.7, up * .4 * vKind.z * .6 - go * .8)).g * .45, foot = up - .16 * vAt.x * vAt.x - (n - .5) * .3, h = (1. - u * u * (1.1 + 1.8 * up)) * .72 - up * .78 + (n - .5) * (2.1 + 2.4 * up) - (1. - hot) * .95; a = smoothstep(0., .42, h) * smoothstep(1., .6, abs(vAt.x)) * smoothstep(-.02, .24, foot) * smoothstep(1., .8, up) * vFar; if (a < .004) discard;
    vec3 c = mix(vec3(.9, .1, .01), vec3(2.4, .42, .035), smoothstep(.05, .45, h)); c = mix(c, vec3(4.6, 1.35, .2), smoothstep(.4, .95, h)); c = mix(c, vec3(8., 4.4, 1.6), smoothstep(.95, 1.4, h)); gl_FragColor = vec4(c, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor = vec4(gl_FragColor.rgb, .6) * a; return;
  }
  if (r > 1.) discard;
  if (vKind.x < .5) a = pow(1. - r, 3.) * .6 + exp(-r * 26.) * (1. - vKind.y); else if (vKind.x < 1.5) { float f = texture2D(clouds, vAt * .42 + vKind.y * vec2(7.3, 3.7) + clock * .004).r; a = smoothstep(0., .6, (1. - r) * 1.1 + (f - .5) * 1.7 - .12) * smoothstep(1., .7, r); shade = .62 + .75 * f; } else if (vKind.x >= 3.) {
    float hot = vKind.x - 3., f = texture2D(clouds, vAt * .36 + vKind.y * vec2(5.1, 9.7) - vec2(0., clock * .12)).r * .6 + texture2D(clouds, vAt * .6 + vKind.y * vec2(3.3, 1.9) + clock * .1).g * .4, h = (1. - r) * .95 + (f - .5) * 1.5 - (1. - hot) * .85; a = smoothstep(-.02, .3, h) * smoothstep(1., .7, r);
    vec3 c = mix(vec3(.05, .035, .03), vec3(1.5, .24, .02), smoothstep(.02, .3, h)); c = mix(c, vec3(4.4, 1.7, .3), smoothstep(.25, .6, h)); c = mix(c, vec3(9., 6.2, 3.), smoothstep(.55, 1.05, h)); a *= vFar; gl_FragColor = vec4(c, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor = vec4(gl_FragColor.rgb, 1.) * a; return;
  } else a = smoothstep(1., .3, r);
  a *= vFar;${OUT}
}`;
const STREAK_VS = `attribute vec3 from, to; attribute vec4 col; attribute vec3 wide; uniform float thick; varying vec2 vAt; varying vec4 vCol; varying float vFade; varying float vThin;${HAZE}
void main(){
  vec3 p = position.y < .5 ? from : to; vec4 a = viewMatrix * vec4(from, 1.), b = viewMatrix * vec4(to, 1.), v = position.y < .5 ? a : b; vec2 go = b.xy / max(.1, -b.z) - a.xy / max(.1, -a.z); float l = length(go); go = l > 1e-6 ? go / l : vec2(0., 1.);
  float want = position.y < .5 ? wide.x : wide.y, w = max(want, -v.z * .0007); v.xy += vec2(go.y, -go.x) * position.x * w; gl_Position = projectionMatrix * v; vAt = position.xy; vFade = wide.z;
  vec3 air = haze(vec3(0.), p - cameraPosition, thick), left = haze(vec3(1.), p - cameraPosition, thick) - air; vCol = vec4(col.rgb * left + (col.a > 0. ? air : vec3(0.)), col.a); vThin = min(1., want / w);
}`;
const STREAK_FS = `varying vec2 vAt; varying vec4 vCol; varying float vFade; varying float vThin;
void main(){ float x = 1. - vAt.x * vAt.x, shade = 1., a = x * x * vThin * (vFade > 1.5 ? pow(1. - vAt.y, 1.6) : vFade > .5 ? vAt.y : 1.);${OUT}
}`;
// Sun on glass: a pin-sharp point with thin rays, the long ones across, and no ball of light round it (that is a torch)
const GLINT_FS = `varying vec2 vAt; varying vec4 vCol;
void main(){
  float x = abs(vAt.x), y = abs(vAt.y), u = abs(vAt.x + vAt.y) * .7, v = abs(vAt.x - vAt.y) * .7, shade = 1., out1 = smoothstep(1., .7, length(vAt));
  float a = (pow(1. - x, 2.5) * exp(-y * (13. + 30. * x)) + .6 * pow(1. - y, 5.) * exp(-x * (15. + 40. * y)) + .22 * exp(-min(u, v) * 26. - max(u, v) * 7.)) * .5 + exp(-dot(vAt, vAt) * 170.) * 1.5; a *= out1;${OUT}
}`;
function mesh(n, corners, attrs, vs, fs, uniforms) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = 0; for (const [k, z] of attrs) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(n * z), z).setUsage(THREE.DynamicDrawUsage));
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })); m.frustumCulled = false; m.renderOrder = 5; return m;   // (after the glass of cars)
}
export class Sparks {
  constructor() {
    this.uniforms = { ...SHADE, thick: { value: 0 }, clouds: { value: CLOUDS } }; this.group = new THREE.Group();
    this.p = mesh(PUFFS, [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], [['at', 4], ['col', 4], ['kind', 3]], PUFF_VS, PUFF_FS, this.uniforms); this.s = mesh(STREAKS, [-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], [['from', 3], ['to', 3], ['col', 4], ['wide', 3]], STREAK_VS, STREAK_FS, this.uniforms); this.films = new Films(this.uniforms, 4.5); this.flames = new Films(this.uniforms, 5.5); this.g = mesh(GLINTS, [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], [['at', 4], ['col', 4], ['kind', 3]], PUFF_VS, GLINT_FS, this.uniforms); this.g.renderOrder = 4; this.group.add(this.g, this.p, this.s, this.films.mesh, this.flames.mesh); this.n = 0; this.m = 0; this.k = 0;
  }
  begin() { this.n = this.m = this.k = this.films.n = this.flames.n = 0; }
  // what is there by now stays for the second picture of split screen: `back` takes away only what came after it
  mark() { this.kept = [this.n, this.m, this.k, this.films.n, this.flames.n]; }
  back() { [this.n, this.m, this.k, this.films.n, this.flames.n] = this.kept; }
  puff(x, y, z, size, r, g, b, a = 0, kind = 0, seed = 0, spin = 0) { const i = this.n; if (i >= PUFFS) return; this.n++; const A = this.p.geometry.attributes; A.at.setXYZW(i, x, y, z, size); A.col.setXYZW(i, r, g, b, a); A.kind.setXYZ(i, kind, seed, spin); }
  // a light under all smoke, so that any smoke in front hides it (the glint of a scope, fight.js)
  shine(x, y, z, size, r, g, b, spin = 0) { const i = this.k; if (i >= GLINTS) return; this.k++; const A = this.g.geometry.attributes; A.at.setXYZW(i, x, y, z, size); A.col.setXYZW(i, r, g, b, 0); A.kind.setXYZ(i, 0, 0, spin); }
  // fade: 0 even along its length, 1 brightest at the far end (a tracer), 2 brightest at the near one (a beam)
  streak(x, y, z, u, v, w, wa, wb, r, g, b, a = 0, fade = 0) { const i = this.m; if (i >= STREAKS) return; this.m++; const A = this.s.geometry.attributes; A.from.setXYZ(i, x, y, z); A.to.setXYZ(i, u, v, w); A.col.setXYZW(i, r, g, b, a); A.wide.setXYZ(i, wa, wb, fade); }
  card(name, ...a) { (FILMS.of[name]?.flame ? this.flames : this.films).card(name, ...a); }   // (films.js)
  end(thick) { if (Q.off.films) this.n = this.m = this.films.n = this.flames.n = 0; this.uniforms.thick.value = thick; this.films.end(); this.flames.end(); for (const [m, n] of [[this.g, this.k], [this.p, this.n], [this.s, this.m]]) { m.geometry.instanceCount = n; m.visible = n > 0; if (n) for (const k in m.geometry.attributes) { const q = m.geometry.attributes[k]; if (k !== 'position') { q.clearUpdateRanges(); q.addUpdateRange(0, n * q.itemSize); q.needsUpdate = true; } } } }
}
