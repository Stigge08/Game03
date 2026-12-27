// A vehicle burnt out, the patrol car, the helicopter or the tank: a model of its own (the workbench's docs/asset-contract.md, section 10) that takes the car's
// place in the frame it blows up. Its bonnet, doors and two wheels fly off, and what is left sinks onto its rims and burns.
// For show: where a door lands differs from player to player, and nothing in the match reads it. The car's place, and what
// one bumps into, stay the server's (shared/car.js).
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { json, models } from './load.js';
import { lit } from './light.js';
import { SHADOW_ONLY } from './world.js';

const FAR = 160, LONGEST = 14;   // m within which parts fly off; s until one is made to lie still
const rnd = (a, b) => a + Math.random() * (b - a), ease = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), V = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), NONE = new THREE.Quaternion();
// where it burns: how large, by the places the model names. Only the largest has a column of smoke
const CAR = { dir: '/assets/vehicles/patrol_generic_wreck/', next: [9, 30], reach: 3.4, mid: [0, 1.1, 0], fires: { engine: 1.05, cab: 0.55, tyre_front_left: 0.42, tyre_rear_right: 0.42 } };

// of: which wreck, from how far off each simpler model does, how far it reaches round its middle
export async function loadWreck(renderer, of = CAR) {
  const DIR = of.dir;
  const m = await json(DIR + 'manifest.json'), L = models(renderer), lods = await Promise.all(m.files.lods.map((l) => L.loadAsync(DIR + l.file)));
  for (const l of lods) l.scene.traverse((o) => { if (o.isMesh) { if (o.material.map) o.material.map.anisotropy = 4; lit(o.material, { rim: true, tag: 'car' }); } }); return { m, of, lods: lods.map((l) => l.scene) };
}
export class Wreck {
  constructor(A, world, physics) {
    this.world = world; this.physics = physics; this.def = A.m.wreck; this.size = A.of; const g = (this.group = clone(A.lods[0])), bones = {}; g.traverse((o) => { bones[o.name] ??= o; }); this.bones = bones; this.levels = [[], [], []]; g.traverse((o) => { if (o.isMesh) this.levels[0].push(o); }); const home = this.levels[0][0].parent;
    const add = (from, material) => { const o = new THREE.SkinnedMesh(from.geometry, material || from.material); o.position.copy(from.position); o.quaternion.copy(from.quaternion); o.scale.copy(from.scale); home.add(o); o.bind(new THREE.Skeleton(from.skeleton.bones.map((b) => bones[b.name]), from.skeleton.boneInverses), from.bindMatrix); return o; };
    for (const l of [1, 2]) A.lods[l].traverse((o) => { if (o.isSkinnedMesh) this.levels[l].push(add(o)); }); this.shade = this.levels[2].map((o) => { const s = add(o, SHADOW_ONLY); s.castShadow = true; return s; });
    g.updateMatrixWorld(true); this.meshes = [...this.levels.flat(), ...this.shade]; for (const o of this.meshes) { o.receiveShadow = !this.shade.includes(o); o.userData.back = o.matrixWorld.clone().invert(); o.boundingSphere = new THREE.Sphere(); } this.reach(A.of.reach);
    this.rest = this.def.loose.filter((d) => !A.of.stays?.includes(d.bone)).map((d) => { const b = bones[d.bone]; return { d, b, pos: b.position.clone(), quat: b.quaternion.clone() }; }); this.poses = Object.fromEntries(Object.entries(this.def.settle).map(([k, s]) => [k, { p: new THREE.Vector3(...s.position), q: new THREE.Quaternion(...s.quaternion) }]));
    this.parts = []; this.on = false; this.t = 0; this.lod = -1; this.fires = Object.entries(A.of.fires).map(([name, size]) => ({ at: this.def.effects.find((e) => e.name === name).at, full: size, size: 0, t: 0 }));
  }
  reach(r) { for (const o of this.meshes) o.boundingSphere.set(P.set(...this.size.mid), r).applyMatrix4(o.userData.back); this.wide = r; }
  // car: the car's own picture, whose place it takes. fresh: it blew up just now, before our eyes
  show(car, fresh, eye) {
    this.on = true; this.t = fresh ? 0 : 9; this.lod = -1; this.world.motors.add(this.group); this.group.position.copy(car.position); this.group.quaternion.copy(car.quaternion); for (const f of this.fires) f.t = 0;
    if (fresh && this.physics?.() && car.position.distanceTo(eye) < FAR) this.burst();
  }
  hide() { if (!this.on) return; this.on = false; this.world.motors.remove(this.group); const W = this.physics?.(); for (const p of this.parts) if (p.m && p.W === W) W.remove(p.m); this.parts = []; for (const r of this.rest) { r.b.position.copy(r.pos); r.b.quaternion.copy(r.quat); } this.reach(this.size.reach); }
  burst() {
    const W = this.physics(), g = this.group; g.updateMatrixWorld(true); W.trunks(g.position.x, g.position.z, 14);
    for (const { d, b } of this.rest) {
      b.matrixWorld.decompose(P, Q, S); const { centre: c, size, yawDeg } = d.box, wheel = d.bone.startsWith('wheel'), hood = d.bone === 'hood', out = V.set(...c).applyQuaternion(g.quaternion).add(P).sub(g.position); out.y = 0; out.normalize();
      const plate = d.bone.startsWith('plate'), heavy = d.massKg > 200 && !plate, blade = d.bone.startsWith('blade'), k = heavy ? rnd(1, 2.4) : plate ? rnd(2.5, 5) : blade ? rnd(9, 15) : hood ? rnd(0.5, 2.5) : wheel ? rnd(5, 8.5) : rnd(4, 7.5), up = heavy ? rnd(1.5, 3) : plate ? rnd(3, 5.5) : blade ? rnd(5, 9) : hood ? rnd(10, 13) : wheel ? rnd(3, 5.5) : rnd(4.5, 8), spin = heavy ? 0.7 : wheel || plate ? 3 : 7;
      const flat = size.indexOf(Math.min(...size)), thin = wheel ? size : size.map((v, i) => (i === flat ? Math.max(v * 0.45, Math.min(v, 0.07)) : v));   // (a bent panel's box is thick enough to stand on its edge)
      const m = W.loose(P, Q, { x: out.x * k + rnd(-1, 1), y: up, z: out.z * k + rnd(-1, 1) }, { x: rnd(-spin, spin), y: rnd(-spin, spin), z: rnd(-spin, spin) }, { centre: c, size: thin, yaw: yawDeg * Math.PI / 180, mass: d.massKg, round: wheel });
      this.parts.push({ b, m, W, face: new THREE.Vector3(flat === 0 ? 1 : 0, flat === 1 ? 1 : 0, 0), c: new THREE.Vector3(...c), p: P.clone(), q: Q.clone(), t: 0, vy: up, hits: 0, trail: 0, smoke: rnd(0.7, 1.9) });
    }
    this.reach(this.size.reach + 5);
  }
  fly(dt) {
    const W = this.physics(), F = this.world.fight; let far = this.size.reach;
    for (const p of this.parts) {
      p.t += dt; if (p.m && p.W !== W) p.m = null;   // (another map)
      if (p.m) {
        const o = W.read(p.m), v = p.m.body.linvel(), w = p.m.body.angvel(); p.p.copy(o.p); p.q.copy(o.q); V.copy(p.c).applyQuaternion(p.q).add(p.p); const hit = v.y - p.vy; p.vy = v.y;
        if (hit > 2.2 && p.t > 0.15 && p.hits < 3) { p.hits++; F?.sound?.clang(V.x, V.y, V.z, Math.min(1, hit / 9), p.m.round); if (F) for (let i = 0; i < 4; i++) F.bit({ x: V.x + rnd(-0.3, 0.3), y: V.y, z: V.z + rnd(-0.3, 0.3), vx: rnd(-1, 1), vy: rnd(0.3, 1), vz: rnd(-1, 1), wind: F.wind(), life: rnd(0.6, 1.3), size: 0.2, grow: rnd(0.4, 0.8), c: [0.3, 0.26, 0.18], a: 0.35, drag: 2 }); }
        if (F && p.t < p.smoke && (p.trail -= dt) < 0) { p.trail = 0.045; const s = rnd(0.05, 0.1); F.bit({ x: V.x, y: V.y, z: V.z, vx: v.x * 0.15, vy: 0.4, vz: v.z * 0.15, wind: F.wind(), life: rnd(0.8, 1.6), size: 0.14, grow: rnd(0.3, 0.6), c: [s, s, s], a: 0.5, drag: 1 }); }
        if (p.t > LONGEST - 5) { p.m.body.setAngularDamping(5); p.m.body.setLinearDamping(2.5); } const still = Math.hypot(v.x, v.y, v.z) < 0.08 && Math.hypot(w.x, w.y, w.z) < 0.15; p.calm = still ? (p.calm || 0) + dt : 0;
        if (p.calm > 0.1 && !p.nudged && Math.abs(V.copy(p.face).applyQuaternion(p.q).y) < 0.45) { p.nudged = true; p.calm = 0; const n = V.clone().setY(0).normalize(); p.m.body.setAngvel({ x: n.z * 2.4, y: 0, z: -n.x * 2.4 }, true); }   // (left standing on its edge or its tread: it tips over)
        if (p.calm > 0.4 || p.t > LONGEST) { W.remove(p.m); p.m = null; }
      }
      p.b.parent.updateWorldMatrix(true, false); M.copy(p.b.parent.matrixWorld).invert().multiply(new THREE.Matrix4().compose(p.p, p.q, ONE)).decompose(p.b.position, p.b.quaternion, S); far = Math.max(far, p.p.distanceTo(this.group.position) + 2);
    }
    if (far > this.wide || far < this.wide - 3) this.reach(far + 1);
  }
  // car: where the car stands now (it is thrown up by the blast and comes down again)
  update(car, dt, eye) {
    this.t += dt; const g = this.group, s = this.poses[this.parts.length ? 'partsGone' : 'whole'], up = V.set(0, 1, 0).applyQuaternion(car.quaternion).y, NEXT = this.size.next, k = ease((this.t - 0.12) / 0.7) * ease((up - 0.3) / 0.4);   // (on its side or its roof it lies as it lies)
    g.quaternion.copy(car.quaternion).multiply(Q.copy(NONE).slerp(s.q, k)); g.position.copy(s.p).multiplyScalar(k).applyQuaternion(car.quaternion).add(car.position);
    const away = g.position.distanceTo(eye); let l = 0; while (l < NEXT.length && away > NEXT[l] * (l < this.lod ? 0.92 : 1)) l++; if (l !== this.lod) { this.lod = l; this.levels.forEach((q, i) => { for (const o of q) o.visible = i === l; }); } for (const o of this.shade) o.visible = away < 90;
    if (this.parts.length) this.fly(dt);
  }
  // its fires, in the world. since: how long it has burned (s)
  burning(since, dt) { this.group.updateMatrixWorld(); return this.fires.map((f, i) => { P.set(...f.at).applyMatrix4(this.group.matrixWorld); f.x = P.x; f.y = P.y - (i ? 0.1 : 0.25); f.z = P.z; f.t += dt; f.size = f.full * Math.max(i ? 0.5 : 0.6, 1 - since / 60); return f; }); }
}
