// The guns of the military bases (shared/emplacement.js), in grey until the workbench has models of them: a foot, the gun that turns,
// and its lamp. All on the map are five draw calls. A gun that is destroyed hangs its barrel, blackened, and smokes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lit } from './light.js';
import { box, rod, tube } from './sentry.js';
import { AIR, KINDS, NOBODY, gunBullet, muzzleOf } from '/shared/emplacement.js';
import { lerpAngle } from '/fieldkit/core/math.js';

const MOST = 16, OLIVE = 0x4b5138, DARK = 0x23251f, STEEL = 0x55584f, LAMP = [[0, 0.16, -0.45], [0, 0.23, -0.8]], UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
let made = null; function make() {
  if (made) return made; const [A, T] = KINDS;
  // against helicopters: a tall mast to stand over the wall, and two barrels side by side. Against tanks: a low, heavy one, and a shield with a gap to see through
  const mast = [tube(0.42, 0.14, 0, 0.07, 0, DARK, 'y', 14), tube(0.2, A.tall - 0.35, 0, (A.tall - 0.35) / 2, 0, STEEL, 'y', 12), box(0.5, 0.1, 0.5, 0, A.tall - 0.32, 0, OLIVE), ...[0, 1, 2, 3].map((i) => rod([Math.sin(i * Math.PI / 2) * 0.55, 0.04, Math.cos(i * Math.PI / 2) * 0.55], [0, 1.3, 0], 0.045, OLIVE)), box(0.36, 0.5, 0.12, 0, 1.25, -0.26, DARK)];
  const twin = [box(0.62, 0.34, 0.9, 0, -0.04, -0.12, OLIVE), box(0.24, 0.42, 0.5, 0.46, -0.02, -0.1, DARK), box(0.24, 0.42, 0.5, -0.46, -0.02, -0.1, DARK)]; for (const x of [0.17, -0.17]) twin.push(tube(0.055, 1.1, x, 0, 0.8, DARK), tube(0.034, 1.5, x, 0, 1.9, STEEL), tube(0.06, 0.2, x, 0, A.long - 0.1, DARK));
  const foot = [tube(0.42, 0.12, 0, 0.06, 0, DARK, 'y', 14), tube(0.24, T.tall - 0.3, 0, (T.tall - 0.3) / 2, 0, OLIVE, 'y', 12), box(0.6, 0.12, 0.6, 0, T.tall - 0.26, 0, STEEL)];
  const heavy = [box(0.46, 0.4, 1.1, 0, 0, -0.35, OLIVE), tube(0.13, 0.8, 0, 0, 0.55, DARK, 'z', 14), tube(0.085, T.long - 1.15, 0, 0, 0.9 + (T.long - 1.15) / 2, STEEL, 'z', 14), tube(0.13, 0.32, 0, 0, T.long - 0.16, DARK, 'z', 14), box(0.5, 0.42, 0.05, 0.52, -0.02, 0.32, OLIVE), box(0.5, 0.42, 0.05, -0.52, -0.02, 0.32, OLIVE)];
  return (made = { feet: [mast, foot].map((l) => mergeGeometries(l)), heads: [twin, heavy].map((l) => mergeGeometries(l)), lamp: new THREE.SphereGeometry(0.045, 8, 6), material: lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.25 }), { rim: true }) });
}
const m1 = new THREE.Matrix4(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), p1 = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), C1 = new THREE.Color(), OURS = new THREE.Color(0.25, 0.75, 2.4), THEIRS = new THREE.Color(2.8, 0.3, 0.12), WHOLE = new THREE.Color(1, 1, 1), BURNT = new THREE.Color(0.16, 0.15, 0.14);
// one of them, for whoever draws shots (fight.js): where its barrel ends
class One {
  constructor() { this.crew = { kind: 2 }; this.group = { visible: true }; this.back = 0; this.yaw = 0; this.pitch = 0; this.side = 1; this.smoke = 0; }
  recoil() { this.back = 1; this.side = -this.side; }
  muzzle(v) { const [x, y, z] = muzzleOf(this.g, this.yaw, this.pitch), a = this.g.kind === AIR ? 0.17 * this.side : 0; return v.set(x + Math.cos(this.yaw) * a, y, z - Math.sin(this.yaw) * a); }
}
export class EmplacementView {
  constructor(scene) {
    const { feet, heads, lamp, material } = make(), of = (g, m, dyed) => { const o = new THREE.InstancedMesh(g, m, MOST); o.castShadow = o.receiveShadow = m === material; o.frustumCulled = false; o.count = 0; o.visible = false; if (dyed) o.setColorAt(0, WHOLE); scene.add(o); return o; };
    this.feet = feet.map((g) => of(g, material, true)); this.heads = heads.map((g) => of(g, material, true)); this.lamp = of(lamp, new THREE.MeshBasicMaterial(), true); this.all = [];
  }
  one(i) { return (this.all[i] ??= new One()); }
  // list: as the server tells it (map.guns); own: { man, yaw, pitch } while the player is at one: it points where he looks, at once; fight, hidden: as for the sentry guns
  update(list, dt, eye, { own = null, team = 0, fight, hidden }) {
    const n = [0, 0]; let lamps = 0; (list || []).forEach((g, i) => {
      const fresh = !this.all[i], o = this.one(i), mine = own?.man === i + 1, gone = g.hp <= 0; o.g = g; if (fresh || o.hp <= 0 && !gone) { o.yaw = g.yaw; o.pitch = g.pitch; o.shots = g.shots; } o.hp = g.hp;
      if (mine) { o.yaw = own.yaw; o.pitch = own.pitch; } else { const k = 1 - Math.exp(-dt * 16); o.yaw = lerpAngle(o.yaw, g.yaw, k); o.pitch += ((gone ? KINDS[g.kind].down * 1.6 - 0.12 : g.pitch) - o.pitch) * (gone ? 1 - Math.exp(-dt * 4) : k); }
      o.back *= Math.exp(-dt * (g.kind === AIR ? 28 : 7)); const shot = (g.shots - o.shots) & 255, hide = !!hidden?.(g); o.shots = g.shots; if (shot && shot < 5 && !mine) for (let j = shot; j > 0; j--) fight.shot(gunBullet(g, g.shots - j + 1 + i * 97), hide ? null : o, false, g.who || NOBODY);
      if (gone && !hide && Math.hypot(g.x - eye.x, g.z - eye.z) < 160 && (o.smoke -= dt) < 0) { o.smoke = 0.22; const s = 0.1 + Math.random() * 0.08, w = fight.wind(); fight.bit({ x: g.x + Math.random() * 0.4 - 0.2, y: g.y, z: g.z + Math.random() * 0.4 - 0.2, vx: w[0] * 0.5, vy: 1.1, vz: w[1] * 0.5, wind: w, life: 2.8, size: 0.3, grow: 1.5, c: [s, s, s], a: 0.4, drag: 1, lift: 0.4 }); }
      const k = n[g.kind]++, colour = gone ? BURNT : WHOLE; m1.compose(p1.set(g.x, g.y0, g.z), q1.setFromAxisAngle(UP, g.face), ONE); this.feet[g.kind].setMatrixAt(k, m1); this.feet[g.kind].setColorAt(k, colour);
      q1.setFromAxisAngle(UP, o.yaw).multiply(q2.setFromAxisAngle(X, -o.pitch)); p1.set(0, 0, -(g.kind === AIR ? 0.07 : 0.4) * o.back).applyQuaternion(q1); m1.compose(p1.set(g.x + p1.x, g.y + p1.y, g.z + p1.z), q1, ONE); this.heads[g.kind].setMatrixAt(k, m1); this.heads[g.kind].setColorAt(k, colour);
      if (!gone && !mine) { p1.set(...LAMP[g.kind]).applyQuaternion(q1); m1.compose(p1.set(g.x + p1.x, g.y + p1.y, g.z + p1.z), q1, ONE); this.lamp.setMatrixAt(lamps, m1); this.lamp.setColorAt(lamps++, C1.copy(team && g.team !== team ? THEIRS : OURS).multiplyScalar(g.up && performance.now() % 220 < 90 ? 0.1 : 1)); }
    });
    for (const [m, c] of [[this.feet[0], n[0]], [this.feet[1], n[1]], [this.heads[0], n[0]], [this.heads[1], n[1]], [this.lamp, lamps]]) { m.count = c; m.visible = c > 0; if (c) m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; }
  }
}
