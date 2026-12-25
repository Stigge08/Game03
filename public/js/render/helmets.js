// Helmets shot off (server/combat.js says when): the character's own helmet, flying off his head, bouncing and lying
// there for a while. For show: where one ends differs from player to player. All of them together are one draw call, and
// one for their shadows.
import * as THREE from 'three';
import { joinSkins, simpler } from './join.js';
import { lit } from './light.js';

const MOST = 12, LIES = 45, SINKS = 2, FAR = 120, LONGEST = 8, STRAP = -0.05;   // how many at once; s until one goes, and how long that takes; m within which one is seen flying off; s until one is made to lie still; what hangs lower than this (m) is the chin strap, on which it can't stand
const rnd = (a, b) => a + Math.random() * (b - a), M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), NONE = new THREE.Matrix4().makeScale(0, 0, 0), GREEN = new THREE.Color(1, 1, 1);

// What is loose of the character: its shape around its own middle, where that middle is on the head, and its hull to fall with
export function helmetOf(mesh, rig) {
  const g = joinSkins([mesh], rig); for (const k of Object.keys(g.attributes)) if (/^skin/.test(k)) g.deleteAttribute(k);
  g.applyMatrix4(rig.rest[rig.names.indexOf('head')]); g.computeBoundingBox(); const at = g.boundingBox.getCenter(new THREE.Vector3()); g.translate(-at.x, -at.y, -at.z);
  const low = simpler(g, 0.15, 0.03), p = g.attributes.position, hull = new Float32Array([...new Set(low.index.array)].filter((i) => p.getY(i) > STRAP).flatMap((i) => [p.getX(i), p.getY(i), p.getZ(i)])), material = mesh.material.clone(); material.userData = {}; lit(material, { rim: true });
  return { shape: g, material, at, hull };
}
export class Helmets {
  // A: loadSoldierAssets(); sand: what turns the green clothes into the other side's
  constructor(world, A, sand, sound) {
    this.world = world; this.A = A; this.sand = sand; this.sound = sound; this.list = []; this.next = 0;
    const o = (this.mesh = new THREE.InstancedMesh(A.helmet.shape, A.helmet.material, MOST)); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; o.visible = false; for (let i = 0; i < MOST; i++) { o.setMatrixAt(i, NONE); o.setColorAt(i, GREEN); } world.scene.add(o);
  }
  clear() { for (const h of this.list) this.let(h); this.list = []; this.mesh.visible = false; }
  let(h) { if (h.m && h.W === this.A.physics) h.W.remove(h.m); h.m = null; }
  // off the head of the one seen as view, who moves as s
  fly(view, s, eye) {
    const W = this.A.physics, head = view.bones.head; if (!W || Math.hypot(s.x - eye.x, s.z - eye.z) > FAR) return; head.matrixWorld.decompose(P, Q, S); P.add(view.moved).add(S.copy(this.A.helmet.at).applyQuaternion(Q));
    // which way the shot came from nobody is told: up and back from where he looks, never twice alike
    const a = s.aimYaw + Math.PI + rnd(-1.1, 1.1), k = rnd(1.4, 3), i = this.next++ % MOST, old = this.list.find((h) => h.i === i); if (old) { this.let(old); this.list.splice(this.list.indexOf(old), 1); }
    W.trunks(P.x, P.z); W.walls(P.x, P.z); const m = W.loose(P, Q, { x: s.vx + Math.sin(a) * k, y: rnd(2.6, 4), z: s.vz + Math.cos(a) * k }, { x: rnd(-12, 12), y: rnd(-7, 7), z: rnd(-12, 12) }, { hull: this.A.helmet.hull, mass: 1.4 });
    this.list.push({ i, m, W, t: 0, vy: 3, hits: 0, calm: 0, p: P.clone(), q: Q.clone() }); this.mesh.setColorAt(i, view.side === 2 ? this.sand : GREEN); this.mesh.instanceColor.needsUpdate = true; this.mesh.visible = true;
    const F = this.world.fight; if (F) for (let n = 0; n < 7; n++) F.bit({ kind: 3, x: P.x, y: P.y, z: P.z, vx: rnd(-5, 5), vy: rnd(0, 5), vz: rnd(-5, 5), life: rnd(0.08, 0.2), size: 0.006, c: [6, 3.6, 1.4], a: 0, fall: 9.8, drag: 2 });
  }
  update(dt) {
    if (!this.list.length) return; const W = this.A.physics;
    this.list = this.list.filter((h) => {
      h.t += dt; if (h.m && h.W !== W) h.m = null;   // (another map)
      if (h.m) {
        const o = W.read(h.m), v = h.m.body.linvel(), w = h.m.body.angvel(), hit = v.y - h.vy; h.vy = v.y; h.p.copy(o.p); h.q.copy(o.q); if (hit > 1.2 && h.t > 0.1 && h.hits < 3) { h.hits++; this.sound?.helmetLands(h.p.x, h.p.y, h.p.z, Math.min(1, hit / 6)); }
        h.calm = Math.hypot(v.x, v.y, v.z) < 0.05 && Math.hypot(w.x, w.y, w.z) < 0.15 ? h.calm + dt : 0; if (h.calm > 0.4 || h.t > LONGEST) this.let(h);
      } else if (h.t < LIES) return true;
      const over = h.t > LIES + SINKS; if (over) this.let(h); this.mesh.setMatrixAt(h.i, over ? NONE : M.compose(P.copy(h.p).setY(h.p.y - Math.max(0, h.t - LIES) / SINKS * 0.3), h.q, ONE)); this.mesh.instanceMatrix.needsUpdate = true; return !over;
    }); if (!this.list.length) this.mesh.visible = false;
  }
}
