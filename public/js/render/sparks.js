// Everything that glows, smokes or streaks through the air: smoke, flashes, tracers, beams, lightning, insects. Whoever
// owns one asks for it again every frame (puff, streak); all of them together are two draw calls. With a = 0 a
// colour is light that is added to what is behind; otherwise it is the thing's own colour, and a is how much it hides.
import * as THREE from 'three';
import { HAZE, SHADE } from './light.js';
import { NOISE } from './noise.js';

const PUFFS = 1700, STREAKS = 620;
// (light is dimmed before the picture's tones are made, a thing's own colour after)
const OUT = `
  gl_FragColor = vec4(vCol.a > 0. ? vCol.rgb * shade : vCol.rgb * a, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  if (vCol.a > 0.) gl_FragColor = vec4(gl_FragColor.rgb, 1.) * (vCol.a * a); else gl_FragColor.a = 0.;`;
// kind: 0 a light, with a bright middle unless seed is 1; 1 smoke; 2 a small hard dot; seed: which smoke
const PUFF_VS = `attribute vec4 at, col; attribute vec3 kind; uniform float thick; varying vec2 vAt; varying vec4 vCol; varying vec3 vKind; varying vec3 vTop; varying float vFar;${HAZE}
void main(){
  vAt = position.xy; vKind = kind; vec4 v = viewMatrix * vec4(at.xyz, 1.); float w = max(at.w, -v.z * (kind.x > 1.5 ? .0009 : .0004)), s = kind.z, small = min(1., at.w / w); v.xy += mat2(cos(s), sin(s), -sin(s), cos(s)) * position.xy * w;
  gl_Position = projectionMatrix * v; vec3 left = haze(vec3(1.), at.xyz - cameraPosition, thick) - haze(vec3(0.), at.xyz - cameraPosition, thick), air = haze(vec3(0.), at.xyz - cameraPosition, thick); vCol = vec4(col.rgb * left + (col.a > 0. ? air : vec3(0.)), col.a); vFar = small * small; vTop = lamp;
}`;
const PUFF_FS = `varying vec2 vAt; varying vec4 vCol; varying vec3 vKind; varying float vFar; uniform float clock;${NOISE}
void main(){
  float r = dot(vAt, vAt), a, shade = 1.; if (r > 1.) discard;
  if (vKind.x < .5) a = pow(1. - r, 3.) * .6 + exp(-r * 26.) * (1. - vKind.y); else if (vKind.x < 1.5) { float f = vn(vAt * 1.7 + vKind.y * 37.) * .5 + vn(vAt * 3.9 - vKind.y * 19. + clock * .05) * .3 + vn(vAt * 8.7 + vKind.y * 11.) * .2; a = (1. - r) * smoothstep(.25, .6, f + (1. - r) * .25); shade = .62 + .75 * f; } else a = smoothstep(1., .3, r);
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
function mesh(n, corners, attrs, vs, fs, uniforms) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = 0; for (const [k, z] of attrs) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(n * z), z).setUsage(THREE.DynamicDrawUsage));
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })); m.frustumCulled = false; m.renderOrder = 3; return m;
}
export class Sparks {
  constructor() {
    this.uniforms = { ...SHADE, thick: { value: 0 } }; this.group = new THREE.Group();
    this.p = mesh(PUFFS, [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], [['at', 4], ['col', 4], ['kind', 3]], PUFF_VS, PUFF_FS, this.uniforms); this.s = mesh(STREAKS, [-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], [['from', 3], ['to', 3], ['col', 4], ['wide', 3]], STREAK_VS, STREAK_FS, this.uniforms); this.group.add(this.p, this.s); this.n = 0; this.m = 0;
  }
  begin() { this.n = this.m = 0; }
  puff(x, y, z, size, r, g, b, a = 0, kind = 0, seed = 0, spin = 0) { const i = this.n; if (i >= PUFFS) return; this.n++; const A = this.p.geometry.attributes; A.at.setXYZW(i, x, y, z, size); A.col.setXYZW(i, r, g, b, a); A.kind.setXYZ(i, kind, seed, spin); }
  // fade: 0 even along its length, 1 brightest at the far end (a tracer), 2 brightest at the near one (a beam)
  streak(x, y, z, u, v, w, wa, wb, r, g, b, a = 0, fade = 0) { const i = this.m; if (i >= STREAKS) return; this.m++; const A = this.s.geometry.attributes; A.from.setXYZ(i, x, y, z); A.to.setXYZ(i, u, v, w); A.col.setXYZW(i, r, g, b, a); A.wide.setXYZ(i, wa, wb, fade); }
  end(thick) { this.uniforms.thick.value = thick; for (const [m, n] of [[this.p, this.n], [this.s, this.m]]) { m.geometry.instanceCount = n; m.visible = n > 0; if (n) for (const k in m.geometry.attributes) { const q = m.geometry.attributes[k]; if (k !== 'position') { q.clearUpdateRanges(); q.addUpdateRange(0, n * q.itemSize); q.needsUpdate = true; } } } }
}
