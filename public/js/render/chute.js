// Parachutes: a square canopy of nine cells on its lines, over whoever hangs under one. It fills, breathes, leans into a
// turn, and falls together behind him when he has landed.
import * as THREE from 'three';
import { lit } from './light.js';

const CELLS = 9, WIDE = 8.4, DEEP = 3.3, HIGH = 5.6, v1 = new THREE.Vector3(), q1 = new THREE.Quaternion(), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// a point of the canopy: u across (-1..1), v from front (0) to back (1), up: the top skin
function cloth(u, v, up) { const a = u * 0.92, R = WIDE / 1.84, cell = Math.abs(Math.sin((u + 1) / 2 * CELLS * Math.PI)), full = 0.17 + 0.33 * Math.sin(Math.PI * Math.min(1, v * 0.86 + 0.14)) ** 0.8, h = up ? full * (0.55 + 0.45 * Math.sqrt(cell)) : -0.06 * Math.sqrt(cell); return [Math.sin(a) * (R + h), HIGH - R + Math.cos(a) * (R + h) + (0.5 - v) * 0.28, (0.42 - v) * DEEP * (1 - 0.12 * u * u)]; }
function canopy() {
  const P = [], C = [], I = [], U = CELLS * 6, W = 9; for (const up of [1, 0]) { const o = P.length / 3; for (let i = 0; i <= U; i++) for (let k = 0; k <= W; k++) { P.push(...cloth(i / U * 2 - 1, k / W, up)); const c = Math.floor(Math.min(CELLS - 1, i / 6)), seam = i % 6 === 0 ? 0.72 : 1, mark = c === 0 || c === CELLS - 1 || c === 4 ? 1 : 0; C.push(seam * (up ? 1 : 0.8), mark, up); } for (let i = 0; i < U; i++) for (let k = 0; k < W; k++) { const a = o + i * (W + 1) + k, b = a + W + 1; I.push(...(up ? [a, a + 1, b, a + 1, b + 1, b] : [a, b, a + 1, a + 1, b, b + 1])); } }
  for (const i of [0, U]) for (let k = 0; k < W; k++) { const a = i * (W + 1) + k, b = (U + 1) * (W + 1) + a; I.push(...(i ? [a, a + 1, b, a + 1, b + 1, b] : [a, b, a + 1, a + 1, b, b + 1])); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('part', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}
function lines() {   // from both shoulders, by way of the slider, to every second seam
  const P = []; for (let i = 0; i <= CELLS; i++) { const u = i / CELLS * 2 - 1, k = u < 0 ? -1 : 1; for (const v of [0.04, 0.36, 0.7, 0.97]) { const [x, y, z] = cloth(u, v, 0), s = [k * 0.42, 1.5, (0.42 - v) * 0.5]; P.push(...s, x, y, z); } } for (const k of [-1, 1]) for (const z of [-0.12, 0.12]) P.push(k * 0.17, 0, 0, k * 0.42, 1.5, z);
  P.push(-0.42, 1.5, 0.2, 0.42, 1.5, 0.2, 0.42, 1.5, 0.2, 0.42, 1.5, -0.25, 0.42, 1.5, -0.25, -0.42, 1.5, -0.25, -0.42, 1.5, -0.25, -0.42, 1.5, 0.2); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); return g;
}
export class Chutes {
  constructor(scene) {
    this.scene = scene; this.cloth = canopy(); this.cords = lines(); this.cord = new THREE.LineBasicMaterial({ color: 0x2b2c28, transparent: true, opacity: 0.75 }); this.list = new Map(); this.falling = []; this.time = 0; this.wake = { value: 0 };
    this.sorts = [[0x59604a, 0x3f4636], [0x59604a, 0x3f4636], [0xb49a72, 0x8c6f4b]].map(([a, b], i) => { const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.9 }), one = new THREE.Color(a), two = new THREE.Color(b); m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { one: { value: one }, two: { value: two }, beat: this.wake }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 part; varying vec3 vPart; uniform float beat;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPart = part; transformed += normal * (sin(beat * 9. + position.x * 2.3 + position.z * 3.) * .022 + sin(beat * 17. + position.z * 7.) * .012) * (.4 + .6 * smoothstep(.2, -1.6, position.z));');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPart; uniform vec3 one, two;').replace('#include <color_fragment>', 'diffuseColor.rgb = mix(one, two, step(.5, vPart.y)) * vPart.x;').replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse += diffuseColor.rgb * lampCol * lightHere.x * (.25 + .75 * max(lamp.y, 0.)) * (gl_FrontFacing ? .08 : 1.5);   // (the sun shines through it)'); }; return lit(m, { tag: `chute${i ? '' : 0}` }); });
    const warm = this.make(1); warm.g.visible = false;   // (one is there from the start, so its shader is ready)
  }
  make(team) { const g = new THREE.Group(), c = new THREE.Mesh(this.cloth, this.sorts[team || 1]), l = new THREE.LineSegments(this.cords, this.cord); c.castShadow = true; g.add(c, l); this.scene.add(g); return { g, c, l, team, t: 0, lean: 0, up: 0 }; }
  // only that side's are seen; 0: everyone's
  only(team) { for (const q of [...this.list.values(), ...this.falling]) q.g.visible = !team || q.team === team; }
  // under: those who hang now, [{ id, team, at: shoulders (Vector3), yaw, turn, fast, dead }]
  update(under, dt, ground) {
    this.time += dt; this.wake.value = this.time; const here = new Set(); for (const u of under) {
      here.add(u.id); let q = this.list.get(u.id); if (!q) this.list.set(u.id, (q = this.make(u.team))); q.t += dt; const k = clamp((q.t - 0.25) / 1.1, 0, 1), open = k * k * (3 - 2 * k), over = 1 + 0.12 * Math.sin(Math.min(1, k) * Math.PI) * (k < 1 ? 1 : 0); q.lean += (clamp(u.turn, -1, 1) * 0.42 - q.lean) * (1 - Math.exp(-dt * 3)); q.g.position.copy(u.at); q.g.rotation.set(-0.06 + u.fast * 0.12 + Math.sin(this.time * 1.3 + u.id) * 0.025, u.yaw, -q.lean + Math.sin(this.time * 0.9 + u.id * 2) * 0.03, 'YXZ'); q.c.scale.set(0.08 + 0.92 * open * over, 0.7 + 0.3 * open, 0.12 + 0.88 * open); q.l.scale.copy(q.c.scale).setX(0.2 + 0.8 * open); q.up = 0.25 + 0.75 * clamp(q.t / 0.45, 0, 1); q.c.scale.y *= q.up; q.l.scale.y = q.c.scale.y; q.vx = Math.sin(u.yaw); q.vz = Math.cos(u.yaw);
    }
    for (const [id, q] of this.list) if (!here.has(id)) { this.list.delete(id); this.falling.push(q); q.t = 0; q.x = q.g.position.x; q.z = q.g.position.z; }
    // it comes down in front of him, flat, and is gone after a while
    this.falling = this.falling.filter((q) => { q.t += dt; const k = clamp(q.t / 1.7, 0, 1), e = 1 - (1 - k) ** 2; q.g.position.x = q.x + q.vx * e * 2.4; q.g.position.z = q.z + q.vz * e * 2.4; const y = ground(q.g.position.x, q.g.position.z); q.g.position.y += (y - q.g.position.y) * (1 - Math.exp(-dt * 6)); q.g.rotation.x = -0.06 + e * 0.75; q.c.scale.set(1 - 0.35 * e, Math.max(0.04, 1 - e * 0.96), 1 - 0.2 * e); q.l.visible = k < 0.5; q.l.scale.copy(q.c.scale); if (q.t > 6) q.g.position.y -= (q.t - 6) * 0.4; if (q.t < 7.5) return true; this.scene.remove(q.g); return false; });
  }
  clear() { for (const q of [...this.list.values(), ...this.falling]) this.scene.remove(q.g); this.list.clear(); this.falling = []; }
}
