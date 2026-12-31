// The foam a boat leaves on the water: the strip its jets have churned up, wider and thinner the older it is, with the two
// waves of its bow along the edges, and the collar of foam round its hull. One flat mesh for each boat, one draw call, only
// while there is any. For show: nothing in the match reads it.
import * as THREE from 'three';
import { waterAt } from '/shared/terrain.js';
import { HAZE, SHADE, SHADED } from './light.js';
import { NOISE } from './noise.js';

const PIECES = 64, STEP = 2, LASTS = 10, ACROSS = 5;   // how many pieces, m between two, s until one is gone
const VS = `attribute vec4 a, b; uniform float time; varying vec4 vB; varying vec3 vW; varying vec2 vK;
void main(){ vec3 p = position; float age = time - b.w; if (b.z < .5) p.xz += a.xy * a.z * (1.7 + min(age, ${LASTS}.) * .85 * b.x); vB = vec4(a.zw, b.x, b.z); vK = vec2(age, b.y); vW = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`;
const FS = `uniform float time, thick; uniform vec3 sun; varying vec4 vB; varying vec3 vW; varying vec2 vK;${NOISE}${HAZE}${SHADED}
void main(){
  float k, age = vK.x; if (vB.w < .5) {   // behind it: across it (-1 to 1), how hard it was driven
    float u = abs(vB.x), w = 1.7 + age * .85; k = exp(-pow(u * w / (1. + age * .22), 2.)) * exp(-age * .3) * 1.05 + smoothstep(.62, .84, u) * (1. - smoothstep(.86, 1., u)) * exp(-age * .42) * .8; k *= vB.z * smoothstep(${LASTS}., ${LASTS - 4}., age);
  } else {   // round the hull: m to its left, m ahead
    float v = vB.z, tip = mix(5.7, 2.6, smoothstep(.35, .95, v)), z = vB.y, side = 1.9 * (1. - pow(clamp((z - tip + 4.6) / 4.6, 0., 1.), 2.)), d = z > -6.4 ? abs(vB.x) - side : length(vec2(max(abs(vB.x) - 1.9, 0.), z + 6.4)); d = max(d, z - tip);
    k = (.45 + .75 * v) * smoothstep(.28 + 1.1 * v * smoothstep(tip, -4., z), 0., d) * smoothstep(-.5, -.1, d);
  }
  if (k < .02) discard; float dist = length(vW - cameraPosition), n = vn(vW.xz * 1.15 + time * .05) * .42 + vn(vW.xz * 3.1 - time * .08) * .34 + vn(vW.xz * 8.3) * .24;
  float a = smoothstep(.86 - k * .62, 1.12 - k * .5, n + .12 * k) * min(1., k * 1.6); a = mix(a, k * .5, smoothstep(60., 200., dist)); if (a < .012) discard;
  vec2 light = lightAt(vW.xz); vec3 c = vec3(.7, .77, .8) * (.35 * light.y + .75 * light.x * max(lamp.y, .15) + .12) * bright + flash * .4; gl_FragColor = vec4(haze(c, vW - cameraPosition, thick), a * .92);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
let mat = null;
export class Wake {
  // wide, long: the hull against the attack boat's, which the shader's numbers are
  constructor(world, wide = 1, long = 1) {
    this.world = world; this.wide = wide; this.long = long; const u = world.water.mat.uniforms, n = 4 + (PIECES + 1) * ACROSS, g = new THREE.BufferGeometry(), I = [0, 1, 2, 0, 2, 3];
    mat ??= new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, uniforms: { ...SHADE, time: u.time, thick: u.thick, sun: u.sun } }); this.time = u.time;
    for (let i = 0; i < PIECES; i++) for (let j = 0; j < ACROSS - 1; j++) { const p = 4 + i * ACROSS + j; I.push(p, p + ACROSS, p + 1, p + 1, p + ACROSS, p + ACROSS + 1); }
    for (const [k, z] of [['position', 3], ['a', 4], ['b', 4]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * z), z).setUsage(THREE.DynamicDrawUsage)); g.setIndex(I); this.g = g; this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1.5; this.mesh.visible = false; world.scene.add(this.mesh); this.path = [];
  }
  // hull: { x, z, s, k } its middle and which way it points; v: m/s; hard: 0 to 1, how much its jets churn; afloat: is it on the water?
  update({ x, z, s, k }, v, hard, afloat) {
    const now = this.time.value, P = this.path, map = this.world.map, X = x - s * 6.6 * this.long, Z = z - k * 6.6 * this.long, w = afloat ? waterAt(map, X, Z) : null, head = { x: X, y: w ?? 0, z: Z, rx: k, rz: -s, t: now, on: w === null ? 0 : hard, l: 0 }, last = P[1];
    if (P[0] && (now < P[0].t || Math.hypot(P[0].x - X, P[0].z - Z) > 8)) P.length = 0; if (!last || Math.hypot(last.x - X, last.z - Z) > STEP) { P.unshift(head); if (P.length === 1) P.unshift({ ...head }); } else P[0] = head; while (P.length > 1 && (P.length > PIECES + 1 || now - P[P.length - 1].t > LASTS)) P.pop();
    const y = afloat ? waterAt(map, x, z) : null, rest = y === null ? 0 : 1; if (!rest && !P.some((p) => p.on > 0.02)) { this.mesh.visible = false; return; } this.mesh.visible = true;
    const { position: A, a, b } = this.g.attributes, fast = Math.min(1, Math.abs(v) / 13); [[-3.6, -8.6], [3.6, -8.6], [3.6, 8], [-3.6, 8]].forEach(([l, d], i) => { const L = l * this.wide, D = d * this.long; A.setXYZ(i, x + k * L + s * D, (y ?? 0) + 0.02, z - s * L + k * D); a.setXYZW(i, 0, 0, l, d); b.setXYZW(i, rest ? fast : 0, 0, rest ? 1 : 0, now); });
    let q = 4; for (let i = 0; i <= PIECES; i++) { const p = P[Math.min(i, P.length - 1)]; for (let j = 0; j < ACROSS; j++, q++) { A.setXYZ(q, p.x, p.y + 0.025, p.z); a.setXYZW(q, p.rx, p.rz, j / (ACROSS - 1) * 2 - 1, 0); b.setXYZW(q, p.on, 0, 0, p.t); } }
    this.g.setDrawRange(rest ? 0 : 6, 6 + (P.length - 1) * (ACROSS - 1) * 6 - (rest ? 0 : 6)); for (const t of [A, a, b]) t.needsUpdate = true;
  }
  dispose() { this.world.scene.remove(this.mesh); this.g.dispose(); }
}
