// A soldier going limp: Rapier's bodies (shared/physics.js) move the bones instead of the clip, and when the soldier
// sits up again the bones ease from how it lies into the clip. For show: every browser sees its own fall, while the
// server only knows that the soldier is down, where and which way. The falling body is led there (Physics.lead), because
// that is where bullets and helping hands meet it. Once it lies still it leaves the physics and keeps its pose.
import * as THREE from 'three';
import { LIE, groundAt } from '/shared/sim.js';
import { LEAD } from '/shared/physics.js';
import { clamp, wrapAngle } from '/fieldkit/core/math.js';

const RISE = 0.7, MOST = 8, FAR = 80, STILL = 0.12, NEAR = 18, MANY = 4, LONGEST = 5, FASTEST = 2.6, CLOSE = 14, OFF = 0.1;   // s to ease into the clip; bodies falling at once; m from the camera; m/s that counts as lying still (three times that far away); m within which a body in view falls in the careful world (shared/physics.js), and after how many of them only within half of that; s until it is made to; m/s it starts with at most; m within which it is solved with full care; m his hips may lie from where the server has them
const p1 = new THREE.Vector3(), p2 = new THREE.Vector3(), p3 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion();
const heading = (a, b) => Math.hypot(b.x - a.x, b.z - a.z) > 0.15 ? Math.atan2(b.x - a.x, b.z - a.z) : null;

// what the joints need of the skeleton at rest, once per model: each body's bone's own rotation
export function ragdollRig(data, scene) { const rest = {}; for (const b of data.bodies) rest[b.bone] = scene.getObjectByName(b.bone).quaternion.clone(); return { data, rest }; }

export class Ragdoll {
  // null if it shouldn't: too far away to matter, or too many already
  static start(view, s, eye) {
    const { physics: P } = view.A, rig = view.body.ragdoll; if (!P || !rig || P.falling + P.far.falling >= MOST) return null; const d = view.group.position.distanceTo(eye); if (d >= FAR && !(s.knockback && d < 400 && view.wasSeen !== false)) return null;
    return new Ragdoll(view, s, d < NEAR / 2 || d < NEAR && view.wasSeen !== false && P.falling < MANY ? P : P.far, rig, eye);
  }
  constructor(view, s, P, rig, eye) {   // from the pose on the screen
    this.view = view; this.P = P; this.t = 0; this.rising = false; this.w = 0; const B = view.bones, pose = {}, links = {}; view.group.updateMatrixWorld(true);
    const at = (o) => { const p = new THREE.Vector3(), q = new THREE.Quaternion(); o.matrixWorld.decompose(p, q, p3); return { p, q }; };
    for (const b of rig.data.bodies) { pose[b.bone] = at(B[b.bone]); links[b.bone] = { q: B[b.bone].parent.getWorldQuaternion(new THREE.Quaternion()), rest: rig.rest[b.bone] }; }
    // the bones that follow a body, and those between two bodies (collar bones, the middle of the spine), which stay as they are
    const own = new Set(rig.data.bodies.map((b) => B[b.bone])), between = new Set(); for (const o of own) if (o !== B.pelvis) for (let q = o.parent; q && !own.has(q); q = q.parent) between.add(q);
    this.driven = [...own, ...between].map((o) => ({ o, held: between.has(o), from: o.quaternion.clone(), clip: new THREE.Quaternion(), kept: false })); this.pelvis = B.pelvis; this.pelvisClip = new THREE.Vector3(); this.pelvisFrom = new THREE.Vector3();
    const way = this.way = s.yaw; this.to = { x: s.x + Math.sin(way) * LIE, z: s.z + Math.cos(way) * LIE }; this.calm = 0;
    const speed = Math.hypot(s.vx, s.vz), slow = Math.min(1, FASTEST / (speed || 1));   // (faster than he is led, and his legs would overtake him)
    const b = view.A.blown, near = b && performance.now() - b.at < 500 ? Math.max(0, 1 - Math.hypot(b.x - s.x, b.z - s.z) / b.reach) : 0;   // (a blast lifts him)
    // Keep the horizontal landing under Physics.lead. The close grenade arc rises about 2.5 m.
    const push = s.knockback || 0;
    this.freeFlight = push ? 0.28 : 0;
    const lift = s.launched ? 7.3 : push ? 2.8 : near * 4.2;
    const speedOut = push ? push * 2.9 : near * 2;
    const velocity = {
      x: (push ? 0 : s.vx * slow) + Math.sin(way) * speedOut,
      y: s.launched ? lift : (s.grounded ? 0 : s.vy) + lift,
      z: (push ? 0 : s.vz * slow) + Math.cos(way) * speedOut,
    };
    const impulse = push ? 3.2 : 1.6 + near * 3;
    const { parts } = P.ragdoll(rig.data, pose, links, velocity, { x: Math.sin(way) * impulse, y: 0, z: Math.cos(way) * impulse }, view.group.position.distanceTo(eye) < CLOSE);
    this.parts = parts; P.falling++;
    this.hips = new THREE.Vector3(); this.neck = new THREE.Vector3(); this.neckBone = B.neck_01;
    const by = new Map(this.driven.map((d) => [d.o, d]));
    for (const d of this.driven) { d.m = parts[d.o.name] || null; d.world = new THREE.Quaternion(); d.shownAs = d.from.clone(); if (d.held || d.o === B.pelvis) continue; d.via = []; let q = d.o.parent; for (; between.has(q); q = q.parent) d.via.unshift(by.get(q)); d.up = by.get(q); }   // (the file lists parents before children)
  }
  // before the mixer runs: give it back its own pose (it writes only what changed)
  restore() { for (const d of this.driven) if (d.kept) d.o.quaternion.copy(d.clip); if (this.driven[0].kept) this.pelvis.position.copy(this.pelvisClip); }
  // after it: false when done
  apply(s, dt, map, limp) {
    for (const d of this.driven) { d.clip.copy(d.o.quaternion); d.kept = true; } this.pelvisClip.copy(this.pelvis.position); this.t += dt; const { group } = this.view;
    if (!this.rising) {
      if (limp && (this.still || this.P.world) && this.follow(s, dt)) return true;
      if (!this.shown) { this.free(); return false; }
      this.rise(s, map);
    }
    this.w = Math.min(1, this.w + dt / RISE); if (this.w >= 1) return false;
    const k = this.w * this.w * (3 - 2 * this.w); group.updateMatrixWorld(true);
    // the hips ease over in the world, the rest each in its joint
    p1.lerpVectors(this.pelvisFrom, this.pelvis.getWorldPosition(p2), k); this.pelvis.position.copy(this.pelvis.parent.worldToLocal(p1));
    for (const d of this.driven) if (d.o === this.pelvis) { d.o.parent.getWorldQuaternion(q1); q2.copy(this.pelvisTurn).slerp(d.o.getWorldQuaternion(new THREE.Quaternion()), k); d.o.quaternion.copy(q1.invert().multiply(q2)); } else d.o.quaternion.slerpQuaternions(d.from, d.clip, k);
    return true;
  }
  follow(s, dt) {   // the bones go where the bodies are
    const P = this.P;
    if (!this.still) {
      const hips = this.parts.pelvis.body.translation(); if (!(Math.abs(hips.y - s.y) < (s.launched ? 6 : 4)) || !(Math.hypot(hips.x - this.to.x, hips.z - this.to.z) < 4)) return false;   // (fell through or flew off: never seen, but the clip takes over)
      if (this.t < LEAD.time) { if (this.t >= this.freeFlight) P.lead(this, this.to, this.way, dt); }
      else { if (Math.hypot(hips.x - this.to.x, hips.z - this.to.z) > OFF) P.lead(this, this.to, this.way, dt * 0.4); let fast = 0;   // (lightly held after that, or he rolls away down a slope)
        for (const m of Object.values(this.parts)) { const v = m.body.linvel(); fast = Math.max(fast, Math.hypot(v.x, v.y, v.z)); } this.calm = fast < (P.light ? STILL * 3 : STILL) ? this.calm + dt : 0; }
      for (const d of this.driven) if (d.m) d.at = P.read(d.m);
      if (this.calm > 0.25 || this.t > LONGEST) { this.still = true; this.free(); }
    }
    // each bone's own rotation is its body's, seen from the bone it hangs on; the bones between add theirs on the way
    for (const d of this.driven) {
      if (d.held) d.o.quaternion.copy(d.from);
      else {
        const at = d.at; d.world.copy(at.q); if (d.up) { q1.copy(d.up.world); for (const h of d.via) q1.multiply(h.from); } else { d.o.parent.updateWorldMatrix(true, false); d.o.parent.getWorldQuaternion(q1); this.hips.copy(at.p); d.o.position.copy(d.o.parent.worldToLocal(p1.copy(at.p))); }
        if (d.o === this.neckBone) this.neck.copy(at.p); d.o.quaternion.copy(q1.invert().multiply(d.world));
      }
      d.shownAs.copy(d.o.quaternion);
    }
    this.shown = true; return true;
  }
  // From limp to a clip. The clip is moved and turned to where the body lies, head to head, so it doesn't slide there.
  rise(s, map) {
    this.free(); this.rising = true; for (const d of this.driven) d.from.copy(d.shownAs); this.pelvisFrom.copy(this.hips); this.pelvisTurn = this.driven[0].world;
    const { group, bones, lie } = this.view; group.updateMatrixWorld(true); bones.pelvis.getWorldPosition(p1); bones.neck_01.getWorldPosition(p2);
    const a = heading(this.hips, this.neck), b = heading(p1, p2), turn = a === null || b === null ? 0 : wrapAngle(a - b), c = Math.cos(turn), n = Math.sin(turn), rx = p1.x - group.position.x, rz = p1.z - group.position.z;
    lie.yaw = turn; lie.x = this.hips.x - group.position.x - (rx * c + rz * n); lie.z = this.hips.z - group.position.z - (rz * c - rx * n);
    lie.y = clamp(groundAt(map, group.position.x + lie.x, group.position.z + lie.z, this.hips.y) - s.y, -1.5, 1.5); lie.k = 1;
    group.position.x += lie.x; group.position.y += lie.y; group.position.z += lie.z; group.rotation.y += turn; group.updateMatrixWorld(true);
  }
  free() { if (!this.parts) return; if (this.P.world) for (const m of Object.values(this.parts)) this.P.remove(m); this.parts = null; this.P.falling--; }
}
