// Windows somebody went through or knocked in (shared/windows.js): what is left of the frame, and the burst of glass and wood as it goes.
// For looks only, as the panes are (panes.js): each browser sees who goes through and breaks it itself. Every piece's place is worked out
// from the time alone, after `piecePlace` in the workbench's window-break.ts. All frames together are one draw call, and so is each kind of
// piece; with none about, nothing is drawn.
import * as THREE from 'three';
import { AIR, SHADE } from './light.js';

const LIES = 6, GOES = 0.5, MOST = 4, NEVER = -1e9, Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), FLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);   // s a piece lies there, and shrinks away in; bursts at a time
const M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), R = new THREE.Quaternion(), T = new THREE.Vector3(), L = new THREE.Color(), smooth = THREE.MathUtils.smoothstep;
// p: a piece of window_break.json; t: s since it broke; out: broken from inside; floor: where it lands, from the block's foot
export function place(p, i, t, gravity, out, floor, to) {
  const rest = floor + 0.006 + 0.0004 * (i % 12), up = p.speed[1], down = (up + Math.sqrt(up * up + 2 * gravity * Math.max(0, p.at[1] - rest))) / gravity, s = Math.min(t, down);
  Q.setFromAxisAngle(T.fromArray(p.axis).normalize(), p.spin * s).multiply(R.setFromAxisAngle(Z, p.turn)); Q.slerp(R.setFromAxisAngle(Y, p.turn + i * 2.4).multiply(FLAT), smooth(t, down - 0.07, down)); const k = 1 - smooth(t, LIES, LIES + GOES);
  return to.compose(P.set(p.at[0] + p.speed[0] * s, Math.max(rest, p.at[1] + up * s - gravity / 2 * s * s), p.at[2] + (out ? -1 : 1) * p.speed[2] * s), Q, T.fromArray(p.size).multiplyScalar(k));
}
const VS = 'varying vec3 vPos, vN; void main(){ mat4 m = modelMatrix * instanceMatrix; vec4 w = m * vec4(position, 1.); vPos = w.xyz; vN = normalize(mat3(m) * normal); gl_Position = projectionMatrix * viewMatrix * w; }';
const FS = `precision highp sampler3D; varying vec3 vPos, vN;${AIR}
void main(){ vec3 V = normalize(cameraPosition - vPos), N = normalize(vN); if (dot(N, V) < 0.) N = -N; float rim = pow(1. - max(dot(N, V), 0.), 4.), sun = pow(max(dot(reflect(-V, N), lamp), 0.), 60.);
  gl_FragColor = vec4(airCol * (.5 + rim) + lampCol * sun * 2.5, min(.3 + rim * .6 + sun, 1.));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
export class Openings {
  constructor(group, kit) {
    this.group = group; this.list = kit.burst; this.live = []; this.now = 0; const open = kit.shape('window_open_whole', true), wood = kit.shape('wood_bit_whole'), glass = kit.shape('glass_bit_whole');
    this.kinds = [['wood_bit', wood, kit.near], ['glass_bit', glass, new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: { ...SHADE }, transparent: true, depthWrite: false, side: THREE.DoubleSide })]].map(([node, shape, mat], k) => { const pieces = this.list.pieces.map((p, i) => ({ p, i })).filter((o) => o.p.node === node); return { pieces, mesh: this.many(shape, mat, pieces.length * MOST, !k) }; });
    this.open = open; this.mat = kit.near; this.frames = this.many(open, kit.near, 16, true);
  }
  many(shape, mat, room, casts) { const m = new THREE.InstancedMesh(shape, mat, room); if (casts) m.setColorAt(0, L.setRGB(0, 0, 0)); m.count = 0; m.visible = false; m.frustumCulled = false; m.castShadow = m.receiveShadow = casts; if (!casts) m.renderOrder = 3; this.group.add(m); return m; }
  // the frames that are left: [the window's place, its house's look]
  put(list) {
    if (list.length > this.frames.instanceMatrix.count) { this.group.remove(this.frames); this.frames.dispose(); this.frames = this.many(this.open, this.mat, list.length + 16, true); } const F = this.frames;
    list.forEach(([at, m], i) => { F.setMatrixAt(i, at); F.setColorAt(i, L.setRGB(m, 0, 0)); }); F.count = list.length; F.visible = list.length > 0; F.instanceMatrix.needsUpdate = F.instanceColor.needsUpdate = true;
  }
  burst(at, m, out, floor) { if (this.live.length >= MOST) this.live.shift(); this.live.push({ at: at.clone(), m, out, floor, t: 0 }); }
  clear() { this.live.length = 0; }
  update(dt) {
    if (!this.live.length) { if (this.kinds[0].mesh.visible) for (const { mesh } of this.kinds) { mesh.count = 0; mesh.visible = false; } return; }
    for (const b of this.live) b.t += dt; this.live = this.live.filter((b) => b.t < LIES + GOES);
    for (const { pieces, mesh } of this.kinds) { let n = 0; for (const b of this.live) for (const { p, i } of pieces) { mesh.setMatrixAt(n, place(p, i, b.t, this.list.gravity, b.out, b.floor, M).premultiply(b.at)); if (mesh.instanceColor) mesh.setColorAt(n, L.setRGB(b.m, 0, 0)); n++; } mesh.count = n; mesh.visible = n > 0; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; }
  }
}
