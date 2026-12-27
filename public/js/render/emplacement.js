// The guns of the military bases (shared/emplacement.js). Against tanks: the workbench's model (guns.js), and its wreck once it is destroyed.
// Against helicopters: in grey until its model is approved: a foot, the gun that turns, its lamp, and a dome that turns with it, open where the barrels go up. Destroyed it hangs its barrel, blackened, and smokes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Battery } from './guns.js';
import { lit } from './light.js';
import { box, dyed, rod, tube } from './sentry.js';
import { AIR, KINDS, NOBODY, gunBullet, muzzleOf } from '/shared/emplacement.js';
import { lerpAngle } from '/fieldkit/core/math.js';

const MOST = 16, OLIVE = 0x4b5138, DARK = 0x23251f, STEEL = 0x55584f, BLACK = 0x101210, LAMP = [[0, 0.32, 2.9], [0, 0.23, -0.8]], UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
let made = null; function make() {
  if (made) return made; const [A] = KINDS;
  // against helicopters: a round concrete foot to stand over the wall, and two dark barrels side by side in a dome (radius R, on a rail at EAVE)
  const EAVE = 2.05, R = 3.25, SLIT = 0.5;
  const mast = [tube(3.75, 0.25, 0, 0.125, 0, 0x7d7a70, 'y', 32), tube(3.55, 1.65, 0, 1, 0, 0x9d998c, 'y', 32), tube(3.7, 0.2, 0, 1.92, 0, 0x7d7a70, 'y', 32), tube(0.3, A.tall - 0.4, 0, (A.tall - 0.4) / 2, 0, DARK, 'y', 12)];
  // (the dome's shell, front at +z: a half ball without a strip from the rail over the top, and its ribs, which bend over it)
  const shell = [], at = (yaw, up, r = R) => [Math.sin(yaw) * Math.cos(up) * r, EAVE + Math.sin(up) * r, Math.cos(yaw) * Math.cos(up) * r]; { const p = [], idx = [], N = 36, V = 9, half = Math.asin(SLIT / R); for (let j = 0; j <= V; j++) for (let i = 0; i <= N; i++) { const up = j / V * Math.PI / 2, gap = Math.min(Math.PI * 0.49, Math.asin(Math.min(1, SLIT / Math.max(SLIT, Math.cos(up) * R)))), yaw = gap + i / N * (Math.PI * 2 - gap * 2), q = at(yaw, up); if (i === 0 || i === N) q[0] = Math.sign(half) * (i ? -1 : 1) * Math.min(SLIT, Math.abs(q[0]) || SLIT); p.push(...q); if (i && j) { const k = j * (N + 1) + i; idx.push(k, k - 1, k - N - 1, k - 1, k - N - 2, k - N - 1); } } const n = p.length / 3, g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); g.setIndex(idx); g.computeVertexNormals(); const back = g.clone(); back.setIndex(idx.map((_, k) => idx[k - k % 3 + [0, 2, 1][k % 3]])); const nb = back.attributes.normal.array; for (let k = 0; k < nb.length; k++) nb[k] *= -1; shell.push(dyed(g, OLIVE), dyed(back, 0x2c3022)); }
  for (let i = 0; i < 7; i++) { const yaw = Math.PI / 7 * (i + 0.5) + Math.PI / 7 * i * 0.86; for (let j = 0; j < 6; j++) shell.push(rod(at(yaw, j / 6.4 * Math.PI / 2, R + 0.02), at(yaw, (j + 1) / 6.4 * Math.PI / 2, R + 0.02), 0.05, 0x3a402a)); } for (const x of [-SLIT, SLIT]) { let a = null; for (let j = 0; j <= 9; j++) { const u = j / 9 * Math.PI / 2, r = Math.sqrt(R * R - SLIT * SLIT) + 0.03, b = [x, EAVE + Math.sin(u) * r, Math.cos(u) * r]; if (a) shell.push(rod(a, b, 0.08, 0x3a402a)); a = b; } } shell.push(tube(R + 0.1, 0.16, 0, EAVE + 0.02, 0, 0x3a402a, 'y', 32));
  const twin = [box(0.8, 0.6, 1.6, 0, -0.04, -0.1, BLACK)]; for (const x of [0.2, -0.2]) twin.push(tube(0.15, 2.6, x, 0, 1.9, BLACK), tube(0.11, 1.6, x, 0, A.long - 0.8, BLACK), tube(0.165, 0.42, x, 0, A.long - 0.21, BLACK));
  return (made = { foot: mergeGeometries(mast), head: mergeGeometries(twin), shell: mergeGeometries(shell), lamp: new THREE.SphereGeometry(0.035, 8, 6), material: lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.25 }), { rim: true }) });
}
const m1 = new THREE.Matrix4(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), p1 = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), NONE = new THREE.Vector3(0, 0, 0), C1 = new THREE.Color(), OURS = new THREE.Color(0.25, 0.75, 2.4), THEIRS = new THREE.Color(2.8, 0.3, 0.12), WHOLE = new THREE.Color(1, 1, 1), BURNT = new THREE.Color(0.16, 0.15, 0.14);
// one of them, for whoever draws shots (fight.js): where its barrel ends
class One {
  constructor() { this.crew = { kind: 2 }; this.group = { visible: true }; this.back = 0; this.yaw = 0; this.pitch = 0; this.side = 1; this.smoke = 0; }
  recoil() { this.back = 1; this.side = -this.side; }
  muzzle(v) { const [x, y, z] = muzzleOf(this.g, this.yaw, this.pitch), a = this.g.kind === AIR ? 0.2 * this.side : 0; return v.set(x + Math.cos(this.yaw) * a, y, z - Math.sin(this.yaw) * a); }
}
export class EmplacementView {
  // guns: from loadGuns
  constructor(scene, guns) {
    const { foot, head, shell, lamp, material } = make(), of = (g, m, dyed) => { const o = new THREE.InstancedMesh(g, m, MOST); o.castShadow = o.receiveShadow = m === material; o.frustumCulled = false; o.count = 0; o.visible = false; if (dyed) o.setColorAt(0, WHOLE); scene.add(o); return o; };
    const { whole, wreck, at } = guns.tank; this.at = at; this.whole = new Battery(scene, whole, MOST); this.wreck = new Battery(scene, wreck, MOST); this.foot = of(foot, material, true); this.head = of(head, material, true); this.shell = of(shell, material, true); this.lamp = of(lamp, new THREE.MeshBasicMaterial(), true); this.all = [];
  }
  one(i) { return (this.all[i] ??= new One()); }
  // list: as the server tells it (map.guns); own: { man, yaw, pitch } while the player is at one: it points where he looks, at once; fight, hidden: as for the sentry guns
  update(list, dt, eye, { own = null, team = 0, fight, hidden, zoom = 1 }) {
    let n = 0, lamps = 0; this.whole.begin(); this.wreck.begin(); (list || []).forEach((g, i) => {
      const fresh = !this.all[i], o = this.one(i), mine = own?.man === i + 1, gone = g.hp <= 0; o.g = g; if (fresh || o.hp <= 0 && !gone) { o.yaw = g.yaw; o.pitch = g.pitch; o.shots = g.shots; } o.hp = g.hp;
      if (mine) { o.yaw = own.yaw; o.pitch = own.pitch; } else { const k = 1 - Math.exp(-dt * 16); o.yaw = lerpAngle(o.yaw, g.yaw, k); o.pitch += ((gone ? (g.kind === AIR ? KINDS[AIR].down * 1.6 - 0.12 : -0.14) : g.pitch) - o.pitch) * (gone ? 1 - Math.exp(-dt * 4) : k); }
      o.back *= Math.exp(-dt * (g.kind === AIR ? 28 : 7)); const shot = (g.shots - o.shots) & 255, hide = !!hidden?.(g); o.shots = g.shots; if (shot && shot < 5 && !mine) for (let j = shot; j > 0; j--) fight.shot(gunBullet(g, g.shots - j + 1 + i * 97), hide ? null : o, false, g.who || NOBODY);
      if (gone && !hide && Math.hypot(g.x - eye.x, g.z - eye.z) < 160 && (o.smoke -= dt) < 0) { o.smoke = 0.22; const s = 0.1 + Math.random() * 0.08, w = fight.wind(); fight.bit({ x: g.x + Math.random() * 0.4 - 0.2, y: g.y, z: g.z + Math.random() * 0.4 - 0.2, vx: w[0] * 0.5, vy: 1.1, vz: w[1] * 0.5, wind: w, life: 2.8, size: 0.3, grow: 1.5, c: [s, s, s], a: 0.4, drag: 1, lift: 0.4 }); }
      if (g.kind === AIR) {
        const k = n++, colour = gone ? BURNT : WHOLE, all = [this.foot, this.head, this.shell]; for (const m of all) m.setColorAt(k, colour); this.foot.setMatrixAt(k, m1.compose(p1.set(g.x, g.y0, g.z), q1.setFromAxisAngle(UP, g.face), ONE)); this.shell.setMatrixAt(k, m1.compose(p1.set(g.x, g.y0, g.z), q1.setFromAxisAngle(UP, o.yaw), mine ? NONE : ONE));
        q1.multiply(q2.setFromAxisAngle(X, -o.pitch)); p1.set(0, 0, -0.07 * o.back).applyQuaternion(q1); this.head.setMatrixAt(k, m1.compose(p1.set(g.x + p1.x, g.y + p1.y, g.z + p1.z), q1, ONE));
      } else {   // (the simplest model has lost half its barrel: only where nobody can tell)
        const far = Math.hypot(g.x - eye.x, g.z - eye.z) / zoom, lod = far < 9 ? 0 : far < 140 ? 1 : 2, B = gone ? this.wreck : this.whole; B.put(lod, 'still', m1.compose(p1.set(g.x, g.y0, g.z), q1.setFromAxisAngle(UP, g.face), ONE)); q1.setFromAxisAngle(UP, o.yaw); B.put(lod, 'turn', m1.compose(p1.set(g.x, g.y0 + this.at.turn[1], g.z), q1, ONE));
        q1.multiply(q2.setFromAxisAngle(X, -o.pitch)); p1.set(0, 0, -0.2 * o.back).applyQuaternion(q1); B.put(lod, 'tilt', m1.compose(p1.set(g.x + p1.x, g.y + p1.y, g.z + p1.z), q1, ONE));
      }
      if (!gone && !mine) { p1.set(...LAMP[g.kind]).applyQuaternion(q1); m1.compose(p1.set(g.x + p1.x, g.y + p1.y, g.z + p1.z), q1, ONE); this.lamp.setMatrixAt(lamps, m1); this.lamp.setColorAt(lamps++, C1.copy(team && g.team !== team ? THEIRS : OURS).multiplyScalar(g.up && performance.now() % 220 < 90 ? 0.1 : 1)); }
    });
    this.whole.end(); this.wreck.end(); for (const [m, c] of [[this.foot, n], [this.head, n], [this.shell, n], [this.lamp, lamps]]) { m.count = c; m.visible = c > 0; if (c) m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; }
  }
}
