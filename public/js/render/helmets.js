// Helmets shot off (server/combat.js says when): the character's own helmet, flying off his head, bouncing and lying
// there for a while. For show: where one ends differs from player to player. All of one kind together are one draw call,
// and one for their shadows.
import * as THREE from 'three';
import { joinSkins, simpler } from './join.js';
import { lit } from './light.js';

const MOST = 12, LIES = 45, SINKS = 2, FAR = 120, LONGEST = 8, STRAP = -0.05;   // how many at once; s until one goes, and how long that takes; m within which one is seen flying off; s until one is made to lie still; what hangs lower than this (m) is the chin strap, on which it can't stand
const rnd = (a, b) => a + Math.random() * (b - a), M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), NONE = new THREE.Matrix4().makeScale(0, 0, 0);

// What is loose of the character: its shape around its own middle, where that middle is on the head, and its hull to fall with
export function helmetOf(mesh, rig) {
  const g = joinSkins([mesh], rig); for (const k of Object.keys(g.attributes)) if (/^skin/.test(k)) g.deleteAttribute(k);
  g.applyMatrix4(rig.rest[rig.names.indexOf('head')]); g.computeBoundingBox(); const at = g.boundingBox.getCenter(new THREE.Vector3()); g.translate(-at.x, -at.y, -at.z);
  const low = simpler(g, 0.15, 0.03), p = g.attributes.position, hull = new Float32Array([...new Set(low.index.array)].filter((i) => p.getY(i) > STRAP).flatMap((i) => [p.getX(i), p.getY(i), p.getZ(i)])), material = mesh.material.clone(); material.userData = {}; lit(material, { rim: true });
  return { shape: g, material, at, hull };
}
export class Helmets {
  // A: loadSoldierAssets()
  constructor(world, A, sound) {
    this.world = world; this.A = A; this.sound = sound; this.list = []; this.next = 0;
    this.kinds = new Map(Object.values(A.bodies).filter((b) => b.helmet).map(({ helmet }) => { const o = new THREE.InstancedMesh(helmet.shape, helmet.material, MOST); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; for (let i = 0; i < MOST; i++) o.setMatrixAt(i, NONE); world.scene.add(o); return [helmet, o]; })); this.show(false);
  }
  show(on) { for (const [k, o] of this.kinds) o.visible = on || this.list.some((h) => h.kind === k); }   // on: all of them, to get ready
  clear() { for (const h of this.list) this.let(h); for (const h of this.list) this.kinds.get(h.kind).setMatrixAt(h.i, NONE); this.list = []; this.show(false); }
  let(h) { if (h.m && h.W === this.A.physics) h.W.remove(h.m); h.m = null; }
  // off the head of the one seen as view, who moves as s
  fly(view, s, eye) {
    const W = this.A.physics, head = view.bones.head, kind = view.body.helmet; if (!W || !kind || Math.hypot(s.x - eye.x, s.z - eye.z) > FAR) return; head.matrixWorld.decompose(P, Q, S); P.add(view.moved).add(S.copy(kind.at).applyQuaternion(Q));
    // which way the shot came from nobody is told: up and back from where he looks, never twice alike
    const a = s.aimYaw + Math.PI + rnd(-1.1, 1.1), k = rnd(1.4, 3), i = this.next++ % MOST, old = this.list.find((h) => h.i === i); if (old) { this.let(old); this.kinds.get(old.kind).setMatrixAt(i, NONE); this.list.splice(this.list.indexOf(old), 1); }
    W.trunks(P.x, P.z); W.walls(P.x, P.z); const m = W.loose(P, Q, { x: s.vx + Math.sin(a) * k, y: rnd(2.6, 4), z: s.vz + Math.cos(a) * k }, { x: rnd(-12, 12), y: rnd(-7, 7), z: rnd(-12, 12) }, { hull: kind.hull, mass: 1.4 });
    this.list.push({ kind, i, m, W, t: 0, vy: 3, hits: 0, calm: 0, p: P.clone(), q: Q.clone() }); this.show(false);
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
      const over = h.t > LIES + SINKS; if (over) this.let(h); const mesh = this.kinds.get(h.kind); mesh.setMatrixAt(h.i, over ? NONE : M.compose(P.copy(h.p).setY(h.p.y - Math.max(0, h.t - LIES) / SINKS * 0.3), h.q, ONE)); mesh.instanceMatrix.needsUpdate = true; return !over;
    }); this.show(false);
  }
}
