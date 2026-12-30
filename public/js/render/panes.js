// The glass in the windows: panes one can see through from both sides, that mirror the sky, and break when a bullet, a rocket or
// a blast meets them, with shards left in the frame. All panes near by are one draw call. For looks only: each browser breaks
// them from the shots and blasts it draws anyway, and nothing in the match asks whether a pane is whole. Further off (houses.js,
// SHELL) nothing inside is drawn, and a whole window is a dark pane in the house's own mesh.
import * as THREE from 'three';
import { AIR, SHADE } from './light.js';

// in the block's own space, as the workbench made it: from the middle out, from the sill up, and the bars between the four
export const PANE = { x: 0.535, in: 0.045, y0: 1.065, y1: 2.185, bar: 1.815, z: -0.01 };
const { x: X, y0: Y0, y1: Y1, bar: BAR, z: Z } = PANE, f = (v) => v.toFixed(4), MOST = 640;
const VS = `attribute vec2 state; varying vec2 vAt; varying vec3 vPos, vOut, vSide; varying vec2 vState;
void main(){ vAt = position.xy; vState = state; vec4 w = instanceMatrix * vec4(position, 1.); vPos = w.xyz; vOut = instanceMatrix[2].xyz; vSide = instanceMatrix[0].xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const FS = `precision highp sampler3D; uniform sampler3D tNoise; varying vec2 vAt; varying vec3 vPos, vOut, vSide; varying vec2 vState;${AIR}
float hash(float n){ return fract(sin(n * 12.9898) * 43758.5453); }
float spikes(float s, float seed){ float i = floor(s * 13.), k = fract(s * 13.), a = hash(i + seed), b = hash(i + 1. + seed); return .11 * mix(a * a, b * b, k); }   // how far shards reach in from an edge
void main(){
  bool right = vAt.x > 0., top = vAt.y > ${f(BAR)}; float nr = (right ? 1. : 0.) + (top ? 2. : 0.), seed = vState.y * 57. + nr * 7.3;
  vec2 lo = vec2(right ? ${f(PANE.in)} : ${f(-X)}, top ? ${f(BAR)} : ${f(Y0)}), hi = vec2(right ? ${f(X)} : ${f(-PANE.in)}, top ? ${f(Y1)} : ${f(BAR)}), a = vAt - lo, b = hi - vAt; float edge = min(min(a.x, a.y), min(b.x, b.y)), rim = 0.;
  bool knocked = vState.x > 15.5; if (knocked && !top) discard;   // (somebody came through: bars and all, windows.js)
  if (knocked) { float left = max(spikes(vAt.y, seed) - (right ? b.x : a.x), spikes(vAt.x, seed + 71.) - b.y); if (left < 0.) discard; rim = 1. - smoothstep(.002, .007, left); }   // (only what sits in the frame itself)
  else if (mod(floor(vState.x / exp2(nr) + .01), 2.) > .5) { float left = max(max(spikes(vAt.y, seed) - a.x, spikes(vAt.y, seed + 31.) - b.x), max(spikes(vAt.x, seed + 53.) * 1.3 - a.y, spikes(vAt.x, seed + 71.) - b.y)); if (left < 0.) discard; rim = 1. - smoothstep(.002, .007, left); }
  // old glass: every pane hangs a little differently and is not quite flat, so what it mirrors breaks at the bars and swims as one passes
  vec3 q = vec3(vAt * .16 + seed * .37, .5); vec2 wave = vec2(texture(tNoise, q).r, texture(tNoise, q + .43).r) - .5, tilt = (vec2(hash(seed), hash(seed + 5.)) - .5) * .05 + wave * .09;
  vec3 ray = vPos - cameraPosition; float d = length(ray); ray /= d; bool within = dot(ray, vOut) > 0.; vec3 N = normalize(vOut * (within ? -1. : 1.) + vSide * tilt.x + vec3(0., tilt.y, 0.)), r = reflect(ray, N);
  float mirror = (.14 + .86 * pow(1. - clamp(-dot(ray, N), 0., 1.), 5.)) * (within ? .12 : 1.);   // (a dark room mirrors in it from within)
  float white = smoothstep(.46, .66, texture(tNoise, vec3(r.xz / (max(r.y, 0.) + .25) * .11, .2)).r), wood = .05 + .13 * texture(tNoise, vec3(normalize(r.xz + 1e-4) * .9, .7)).r;
  vec3 sky = mix(mix(airCol, topCol, clamp(r.y * 1.5, 0., 1.)), airCol * 1.25 + bright * .2, white * .7), far = mix(airCol * vec3(.16, .22, .13), sky, smoothstep(wood, wood + .025, r.y));
  float s = max(dot(r, lamp), 0.); far += lampCol * (pow(s, 900.) * 30. + pow(s, 60.) * .5) * (within ? 0. : 1.);
  // dirt: in the corners, in runs, and a thin film all over that catches the light
  float spot = texture(tNoise, vec3(vAt * .55, seed)).r, run = texture(tNoise, vec3(vAt.x * 2.6 + seed, vAt.y * .12, .3)).r, dirt = .06 + .34 * exp(-edge * 26.) * (.4 + spot) + .13 * smoothstep(.5, .75, spot) + .10 * smoothstep(.55, .8, run);
  vec3 film = vec3(.55, .54, .48) * (airCol * .62 + lampCol * abs(dot(vOut, lamp)) * .16) + ember(vPos) * .3 + beam(vPos) * .2 + flash * .3;
  float room = lampOn > .01 ? roomAt(vPos - vOut * 1.1 - vec3(0., .6, 0.)) * lampOn : 0., dark = within ? .05 : .10 + .78 * smoothstep(10., 58., d);   // from outside a room is darker the further off
  mirror = max(mirror, rim * .5); float all = mirror + dirt + dark; vec3 c = (far * mirror + film * dirt + (vec3(.010, .014, .013) + WARM * room * .9) * dark + WARM * room * dirt * .3 + rim * airCol * .35) / all; gl_FragColor = vec4(c, min(all, 1.));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
export class Panes {
  constructor(group, noise) {
    const g = new THREE.PlaneGeometry(X * 2, Y1 - Y0).translate(0, (Y0 + Y1) / 2, Z); g.setAttribute('state', (this.state = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 2), 2)));
    this.mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: { ...SHADE, tNoise: { value: noise } }, transparent: true, depthWrite: false, side: THREE.DoubleSide }), MOST); this.mesh.count = 0; this.mesh.visible = false; this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; group.add(this.mesh); this.key = '';
  }
  // the windows to draw now
  put(list) {
    const n = Math.min(MOST, list.length), M = this.mesh.instanceMatrix; for (let i = 0; i < n; i++) { list[i].at.toArray(M.array, i * 16); this.state.array[i * 2] = list[i].broken; this.state.array[i * 2 + 1] = list[i].seed; } this.mesh.count = n; this.mesh.visible = n > 0; for (const [a, k] of [[M, 16], [this.state, 2]]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * k); a.needsUpdate = true; }
  }
}
const A = new THREE.Vector3(), B = new THREE.Vector3();
// A window of a house: at its place in the world. n: its block
export function windowOf(n, at) { const e = at.elements; return { n, at, back: at.clone().invert(), broken: 0, there: true, seed: Math.abs(Math.sin(e[12] * 12.99 + e[13] * 37.7 + e[14] * 78.23)), mid: new THREE.Vector3(0, (Y0 + Y1) / 2, Z).applyMatrix4(at) }; }
// which of its four panes the way from a to b goes through, or -1
export function through(w, ax, ay, az, bx, by, bz) {
  A.set(ax, ay, az).applyMatrix4(w.back); B.set(bx, by, bz).applyMatrix4(w.back); const p = A.z - Z, q = B.z - Z; if (p * q > 0 || p === q) return -1; const t = p / (p - q), x = A.x + (B.x - A.x) * t, y = A.y + (B.y - A.y) * t; return Math.abs(x) > X || Math.abs(x) < PANE.in || y < Y0 || y > Y1 ? -1 : (x > 0 ? 1 : 0) + (y > BAR ? 2 : 0);
}
// the middle of pane k of a window, in the world
export const middle = (w, k, to = new THREE.Vector3()) => to.set((k & 1 ? 1 : -1) * (X + PANE.in) / 2, k & 2 ? (BAR + Y1) / 2 : (Y0 + BAR) / 2, Z).applyMatrix4(w.at);
