// The battle tank, drawn: its four levels of detail on one skeleton, posed from its state (shared/tank.js): tracks that roll,
// road wheels that follow the ground, turret and gun, the commander's machine gun, hatches, the radar that can be shot off,
// aerials and loose gear, dust, exhaust and what it leaves on the ground. Follows the workbench's reference player (its
// workbench/src/vehicle/tank.ts). To the rest of the game it is a vehicle like the car's picture (car.js), with the same calls.
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { toWorld } from '/shared/car.js';
import { wrapAngle } from '/fieldkit/core/math.js';
import { CANNON, TANK, aimsAt } from '/shared/tank.js';
import { groundAt } from '/shared/sim.js';
import { waterAt } from '/shared/terrain.js';
import { json, models } from './load.js';
import { SHADE, lit } from './light.js';
import { Q } from './quality.js';
import { seated } from './seats.js';
import { SHADOW_ONLY } from './world.js';

const DIR = '/assets/vehicles/tank_generic/', NEXT = [13.5, 36, 95], SHADOW = 2, FARTHEST = 140, rad = Math.PI / 180, TAU = Math.PI * 2, NONE = 1e-4;
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), E = new THREE.Euler(), M = new THREE.Matrix4(), ONE = new THREE.Vector3(1, 1, 1);
const rnd = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = (t) => t * t * (3 - 2 * t);
// Standing in the hatch, both hands on the machine gun (seats.js; ahead, up, left)
const COMMANDER = { at: [-0.4, 2.05, -0.5], pelvis: -2, spine: [3, 5, 6, 0, -4], shoulders: 14, legs: { r: { heel: [-0.42, 1.2, -0.64], up: 0, yaw: 8 }, l: { heel: [-0.32, 1.2, -0.36], up: 0, yaw: 8 } }, hands: { r: { elbow: [-0.3, -1, -0.5], palm: [-0.02, 2.89, -0.555], fingers: [0.9, 0.1, 0.35], thumb: [-0.1, 0.8, 0.6], curl: [60, 110, 140] }, l: { elbow: [-0.3, -1, 0.5], palm: [-0.02, 2.89, -0.445], fingers: [0.9, 0.1, -0.35], thumb: [-0.1, 0.8, -0.6], curl: [60, 110, 140] } } };
const RING = [-0.5, -0.32], HATCHES = [['hatch_driver', Y, -105], ['hatch_loader', X, -100], ['hatch_commander', X, -92]];

export async function loadTank(renderer, soldier) {
  const m = await json(DIR + 'manifest.json'), L = models(renderer), lods = await Promise.all(m.files.lods.map((l) => L.loadAsync(DIR + l.file))); let burnt = null;
  for (const l of lods) l.scene.traverse((o) => { if (!o.isMesh) return; const q = o.material; q.side = THREE.FrontSide; if (q.map) q.map.anisotropy = 4; lit(q, { rim: true, tag: 'car' }); if (!burnt) { burnt = q.clone(); burnt.userData = {}; burnt.onBeforeCompile = () => {}; burnt.color.setRGB(0.085, 0.075, 0.068); burnt.roughness = 1; burnt.metalness = 0.1; lit(burnt, { rim: true, tag: 'car' }); } });
  return { m, burnt, lods: lods.map((l) => l.scene), poses: Array(3).fill(seated(soldier, lods[0].scene, 'commander', COMMANDER)) };   // (driver and gunner are never seen)
}
export class TankView {
  constructor(A, world) {
    this.kind = 2; this.A = A; this.world = world; const D = (this.def = A.m.vehicle), g = (this.group = clone(A.lods[0])), bones = (this.bones = {}); g.traverse((o) => { bones[o.name] ??= o; }); this.levels = [[], [], [], []]; this.shade = []; this.burnt = false;
    g.traverse((o) => { if (o.isMesh) this.levels[0].push(o); }); const home = this.levels[0][0].parent;
    const add = (from, material) => { const o = new THREE.SkinnedMesh(from.geometry, material || from.material); o.position.copy(from.position); o.quaternion.copy(from.quaternion); o.scale.copy(from.scale); if (from.morphTargetDictionary) { o.morphTargetDictionary = { ...from.morphTargetDictionary }; o.morphTargetInfluences = from.morphTargetInfluences.slice(); } home.add(o); o.bind(new THREE.Skeleton(from.skeleton.bones.map((b) => bones[b.name]), from.skeleton.boneInverses), from.bindMatrix); return o; };
    for (const l of [1, 2, 3]) A.lods[l].traverse((o) => { if (o.isSkinnedMesh) this.levels[l].push(add(o)); }); for (const o of this.levels[SHADOW].slice()) { const s = add(o, SHADOW_ONLY); s.castShadow = true; this.shade.push(s); }
    g.updateMatrixWorld(true); this.meshes = this.levels.flat(); this.paint = this.meshes.map((o) => o.material); for (const o of [...this.meshes, ...this.shade]) { o.receiveShadow = !this.shade.includes(o); o.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.8, 0), 6.7).applyMatrix4(o.matrixWorld.clone().invert()); o.frustumCulled = true; }
    // the shape key that rolls each track by one link, in the two levels that have them
    this.belts = D.tracks.map((t) => ({ t, d: 0, keys: this.levels.slice(0, 2).map((l) => l.filter((o) => o.morphTargetDictionary?.[t.roll] !== undefined).map((o) => [o.morphTargetInfluences, o.morphTargetDictionary[t.roll]])), go: t.wheels.map(() => 0) }));
    this.rest = new Map(); const at = (n) => g.worldToLocal(bones[n].getWorldPosition(new THREE.Vector3())), above = (n) => { let up = false; bones[n].traverseAncestors((a) => { up ||= a.name === 'turret'; }); return up; };
    this.swings = D.secondary.map((s) => ({ d: s, rests: s.bones.map((b) => this.of(b)), pitch: 0, roll: 0, vp: 0, vr: 0, at: at(s.bones[0]), top: above(s.bones[0]) }));
    this.lamps = [bones.light_head_l, bones.light_head_r]; this.doors = [0, 0, 0]; this.open = [0, 0, 0]; this.seats = null; this.quiet = 0; this.lod = -1; this.speed = 0; this.skid = 0; this.turning = 0; this.back = 0; this.mg = [0, 0]; this.dish = 0; this.laid = 0; this.next = 0; this.puffs = 0; this.shut = false; this.acc = new THREE.Vector3(); this.fires = [['socket_fire_engine', 1.35], ['hatch_commander', 0.75], ['hatch_driver', 0.45]].map(([n, full]) => ({ b: bones[n], full, size: 0, t: 0 })); world.motors.add(g);
  }
  of(n) { let r = this.rest.get(n); if (!r) { const bone = this.bones[n]; this.rest.set(n, (r = { bone, pos: bone.position.clone(), quat: bone.quaternion.clone() })); } return r; }
  turn(n, axis, a) { const r = this.of(n); r.bone.quaternion.copy(r.quat).multiply(q1.setFromAxisAngle(axis, a)); }
  mute() {} lead() {}
  hides(seat) { return seat < 2; }   // (inside: nothing of them is to be seen)
  // (while the picture is taken through the gunner's sight)
  hide(on) { if (on === this.shut) return; this.shut = on; this.lod = -1; }
  // The commander turns with his gun: s aims it, G is his picture, posed as if gun and turret pointed ahead
  man(s, G) {
    const c = this.c; if (!c || this.burnt) return; const [a, p] = aimsAt(c, s.aimYaw, s.aimPitch); this.mg[0] = wrapAngle(a - c.gy); this.mg[1] = p; this.held = 0.25; const C = this.group;
    v1.set(-RING[0], 0, -RING[1]).applyAxisAngle(Y, this.mg[0]); v1.x += RING[0]; v1.z += RING[1]; v1.applyAxisAngle(Y, c.gy).applyQuaternion(C.quaternion); G.position.copy(C.position).add(v1); G.quaternion.copy(C.quaternion).multiply(q1.setFromAxisAngle(Y, a));
  }
  // thrown up by a charge and down again: heard, and dust all round it
  lands(dt, x, y, z) {
    const high = y - groundAt(this.world.map, x, z, y + 0.5) > 0.5; if (high) { this.aired = (this.aired || 0) + dt; return; } if (!this.aired) return; const hard = this.aired > 0.25; this.aired = 0; if (!hard) return; this.fell = true; const F = this.world.fight; if (!F) return; F.sound?.clang(x, y, z, 1, false); F.sound?.landed(x, y, z);
    for (let i = 0; i < 26; i++) { const a = i / 26 * TAU, s = Math.sin(a), k = Math.cos(a), out = rnd(2, 5); F.bit({ x: x + s * 2.4, y: y + 0.2, z: z + k * 2.4, vx: s * out, vy: rnd(0.4, 1.4), vz: k * out, wind: F.wind(), life: rnd(1, 2.2), size: 0.6, grow: rnd(1, 2), c: [0.3, 0.26, 0.18], a: 0.4, drag: 1.6 }); }
  }
  update(c, dt, eye, off = null) {
    const g = this.group, [x, y, z] = toWorld(c, [0, 0, 0]); g.position.set(x + (off?.[0] || 0), y + (off?.[1] || 0), z + (off?.[2] || 0)); g.quaternion.set(c.qx, c.qy, c.qz, c.qw).normalize(); this.c = c; this.lands(dt, x, y, z);
    this.char((c.hp ?? 100) <= 0); const away = g.position.distanceTo(eye); let l = 0; while (l < NEXT.length && away * Q.soldiers > NEXT[l] * (l < this.lod ? 0.93 : 1)) l++; if (l !== this.lod) { this.lod = l; this.levels.forEach((q, i) => { for (const o of q) o.visible = i === l && !this.shut; }); } for (const o of this.shade) o.visible = away < FARTHEST;
    this.radar(!!c.radar && !this.burnt, dt, eye); const f = v2.set(0, 0, 1).applyQuaternion(g.quaternion), v = (this.speed = f.x * c.vx + f.y * c.vy + f.z * c.vz), h = Math.atan2(f.x, f.z); this.turning += ((this.was === undefined || !dt ? 0 : clamp(wrapAngle(h - this.was) / dt, -1.5, 1.5)) - this.turning) * Math.min(1, dt * 16); this.was = h; if (this.burnt) { this.speed = 0; this.belts.forEach((b) => { b.v = 0; }); return; }
    if (this.seats) for (const i of [0, 1, 2]) if (!c.seats[i] !== !this.seats[i]) this.doors[i] = i === 2 ? 0 : 1.6; this.seats = [...c.seats]; this.held = Math.max(0, (this.held || 0) - dt); if (!this.held) { const k = Math.exp(-dt * 3); this.mg[0] *= k; this.mg[1] *= k; }
    this.quiet = Math.abs(v) > 0.02 || Math.abs(this.turning) > 0.004 || this.back || c.seats.some(Boolean) || this.doors.some(Boolean) || this.open.some(Boolean) || !c.down ? 0 : this.quiet + dt; for (const b of this.belts) b.v = v - this.turning * 1.42 * b.t.side; if (this.quiet > 5 || (away > 420 && !this.back)) return;   // (standing empty: as it was)
    // the turret, the guns, the shot that throws the barrel back: 0.09 s back, 0.8 s home
    this.turn('turret', Y, c.gy); this.turn('gun', X, -c.gp); this.turn('mg_yaw', Y, this.mg[0]); this.turn('mg_pitch', X, clamp(-this.mg[1], -35 * rad, 10 * rad)); this.turn('sight_commander', Y, this.mg[0]); if (this.jolt) this.jolt *= Math.exp(-dt * 24);
    this.back = Math.max(0, this.back - dt / 0.89); const B = this.of('gun_barrel'); B.bone.position.copy(B.pos); if (this.back) B.bone.position.z -= this.def.gun.recoil * (this.back > 0.9 ? (1 - this.back) / 0.1 : (this.back / 0.9) ** 1.6);
    HATCHES.forEach(([n, axis, most], i) => { this.doors[i] = Math.max(0, this.doors[i] - dt); const to = i === 2 ? (c.seats[2] ? 1 : 0) : this.doors[i] > 0.6 ? 1 : 0; this.open[i] = clamp(this.open[i] + Math.sign(to - this.open[i]) * dt * 2.6, 0, 1); if (Math.abs(to - this.open[i]) < dt * 2.6) this.open[i] = to; this.turn(n, axis, most * rad * ease(this.open[i])); }); if (c.seats[0]) this.dish = (this.dish + dt * TAU * 12 / 60) % TAU; this.turn('radar_dish', Y, this.dish);
    this.run(c, dt, l); if (l < 2) this.swing(c, dt);
  }
  // tracks and wheels: how far each side has run turns all of it; each road wheel stands where the ground under it is
  run(c, dt, l) {
    const { armLength: L, armRise: R, bump, droop } = this.def.suspension, reach = Math.hypot(L, R), a0 = Math.asin(R / reach); for (const b of this.belts) {
      const T = b.t; b.d += b.v * dt; if (l > 2) continue; const links = b.d / T.pitch; for (const [on, k] of b.keys[l] || []) on[k] = links - Math.floor(links); this.turn(T.sprocket, X, (links / T.teeth % 1) * TAU); this.turn(T.idler, X, b.d / T.idlerRadius % TAU);
      T.wheels.forEach((w, i) => { if (l < 2) { const [x, y, z] = toWorld(c, [w.centre[0], 0, w.centre[2]]), to = clamp(groundAt(this.world.map, x, z, y + 0.4) - y, -droop, bump); b.go[i] += (to - b.go[i]) * Math.min(1, dt * 22); } else b.go[i] *= 0.9; const t = b.go[i], a = a0 - Math.asin((R - t) / reach); this.turn(w.arm, X, a); this.turn(w.wheel, X, b.d / w.radius % TAU - a); const r = this.of(w.track); r.bone.position.copy(r.pos); r.bone.position.y += t; });
    }
  }
  // aerials, boxes, flaps and shackles: thrown about by the hull and, on the turret, by its turning
  swing(c, dt) {
    if (!dt) return; const v = v1.set(c.vx, c.vy, c.vz); if (this.vel) this.acc.lerp(v2.copy(v).sub(this.vel).divideScalar(dt).clampLength(0, 40), Math.min(1, dt * 14)); this.vel = (this.vel || new THREE.Vector3()).copy(v); if (this.jolt > 0.05) this.acc.addScaledVector(v3.set(-Math.sin(c.gy), 0.5, -Math.cos(c.gy)).applyQuaternion(this.group.quaternion), this.jolt * 6);
    const f = v2.copy(this.acc); f.y += 9.81; f.applyQuaternion(q1.copy(this.group.quaternion).invert()); const tw = this.turning + (this.gy === undefined ? 0 : clamp(wrapAngle(c.gy - this.gy) / dt, -1, 1)), ta = clamp((tw - (this.tw || 0)) / dt, -4, 4); this.gy = c.gy; this.tw = tw; const s = Math.sin(c.gy), k = Math.cos(c.gy), top = { x: f.x * k - f.z * s, z: f.z * k + f.x * s }, buzz = Math.min(1, Math.abs(this.speed) / 8) * 1.3, w = SHADE.gale.value, now = SHADE.clock.value, n = Math.max(1, Math.ceil(dt * 200)), h = dt / n;
    const sum = new Map(); this.swings.forEach((S, i) => {
      const d = S.d, o = TAU * d.hz, lim = d.maxDeg * rad, side = (d.maxRollDeg ?? d.maxDeg) * rad, sg = d.kind === 'hang' ? 1 : -1; let ax = f.x, az = f.z; if (S.top) { ax = top.x + ta * S.at.z - tw * tw * S.at.x; az = top.z - ta * S.at.x - tw * tw * S.at.z; } ax += Math.sin(now * 61 + i * 1.7) * buzz; az += Math.sin(now * 53 + i * 2.3) * buzz; if (d.kind === 'whip') az -= this.speed * Math.abs(this.speed) * 0.012 + w * 1.2 * Math.sin(now * 3.1 + i);
      for (let j = 0; j < n; j++) { S.vp += (-o * o * S.pitch - 2 * d.damping * o * S.vp + sg * az / d.leverM) * h; S.vr += (-o * o * S.roll - 2 * d.damping * o * S.vr - sg * ax / d.leverM) * h; S.pitch += S.vp * h; S.roll += S.vr * h; if (Math.abs(S.pitch) > lim) { S.pitch = Math.sign(S.pitch) * lim; S.vp *= -0.2; } if (Math.abs(S.roll) > side) { S.roll = Math.sign(S.roll) * side; S.vr *= -0.2; } }
      S.rests.forEach((r, j) => { const a = sum.get(r) || [0, 0], q = d.weights?.[j] ?? 1; a[0] += S.pitch * q; a[1] += S.roll * q; sum.set(r, a); });
    }); for (const [r, [p, o]] of sum) if (!(this.flown && r.bone.name === 'radar')) r.bone.quaternion.setFromEuler(E.set(p, 0, o)).multiply(r.quat);
  }
  // the radar on its roof: shot off it flies, lands and lies for a while
  radar(on, dt, eye) {
    const r = this.of('radar'), b = r.bone, had = this.has; this.has = on; if (on) { if (this.flown) { this.flown = null; b.position.copy(r.pos); b.quaternion.copy(r.quat); } b.scale.setScalar(1); return; }
    if (had && this.group.position.distanceTo(eye) < 160) { b.updateWorldMatrix(true, false); const F = (this.flown = { p: new THREE.Vector3(), q: new THREE.Quaternion(), v: new THREE.Vector3(rnd(-3, 3) + this.c.vx, rnd(4, 6.5), rnd(-3, 3) + this.c.vz), w: new THREE.Vector3(rnd(-6, 6), rnd(-3, 3), rnd(-6, 6)), t: 0 }); b.matrixWorld.decompose(F.p, F.q, v3); }
    const F = this.flown; if (!F || F.t > 14) { this.flown = null; b.scale.setScalar(NONE); return; } F.t += dt; if (!F.still) {
      F.v.y -= 9.81 * dt; F.p.addScaledVector(F.v, dt); const a = F.w.length() * dt; if (a > 1e-5) F.q.premultiply(q1.setFromAxisAngle(v3.copy(F.w).normalize(), a)); const y = groundAt(this.world.map, F.p.x, F.p.z, F.p.y + 0.5) + 0.12; if (F.p.y < y) { F.p.y = y; const hit = -F.v.y; if (hit > 1.5) this.world.fight?.sound?.clang(F.p.x, y, F.p.z, Math.min(1, hit / 9), false); F.v.multiplyScalar(0.5); F.v.y = hit > 1.5 ? hit * 0.25 : 0; F.w.multiplyScalar(0.45); if (hit < 1.5) F.still = true; } }
    b.parent.updateWorldMatrix(true, false); M.copy(b.parent.matrixWorld).invert().multiply(new THREE.Matrix4().compose(F.p, F.q, ONE)).decompose(b.position, b.quaternion, v3);
  }
  // where a shot leaves it, for the flash, and what it does to the gun
  muzzle(slot, v) { return this.burnt ? null : this.bones[slot === CANNON ? 'socket_muzzle' : 'socket_mg_muzzle'].getWorldPosition(v); }
  fired(slot) { if (slot === CANNON) { this.back = 1; this.jolt = 1; } }
  // Burnt out: itself, blackened, its turret off its ring and the gun hanging (until there is a wreck of its own)
  char(on) {
    if (on === this.burnt) return; this.burnt = on; this.quiet = 0; this.meshes.forEach((o, i) => { o.material = on ? this.A.burnt : this.paint[i]; }); const T = this.of('turret'); T.bone.position.copy(T.pos); for (const f of this.fires) f.t = 0; if (!on) return;
    T.bone.position.x += 0.16; T.bone.position.y += 0.09; T.bone.quaternion.copy(T.quat).multiply(q1.setFromEuler(E.set(-0.035, (this.c.gy || 0) + 0.12, 0.085, 'YXZ'))); this.turn('gun', X, 7.5 * rad); this.turn('mg_pitch', X, -31 * rad); this.of('gun_barrel').bone.position.copy(this.of('gun_barrel').pos); HATCHES.forEach(([n, axis, most]) => this.turn(n, axis, most * rad));
  }
  // where it burns or smokes, by how much of it is left; null: nowhere
  fire(dt) {
    const c = this.c, hp = c.hp ?? 100; this.since = hp <= 0 ? (this.since || 0) + dt : 0; if (hp >= 55) return (this.hot = null); if (this.burnt) { this.group.updateMatrixWorld(); this.fires.forEach((f, i) => { f.b.getWorldPosition(v1); f.x = v1.x; f.y = v1.y - 0.15; f.z = v1.z; f.t += dt; f.size = f.full * Math.max(i ? 0.4 : 0.6, 1 - this.since / 70); }); this.hot = this.fires[0]; return this.fires; }
    const p = this.bones.socket_fire_engine.getWorldPosition(v1), f = (this.hot ??= { t: 0 }); f.x = p.x; f.y = p.y; f.z = p.z; f.t += dt; f.size = hp < 30 ? 0.7 : 0; return f;
  }
  // what the tracks throw up and leave behind, and the exhaust
  effects(dt, eye) {
    if (this.secret || !this.c) return; const c = this.c, W = this.world, F = W.fight, far = this.group.position.distanceTo(eye), [L, R] = this.belts, v = Math.max(Math.abs(L.v || 0), Math.abs(R.v || 0)); if (!F || far > 300 || this.burnt) return;
    if (c.seats[0] && far < 130) { const work = clamp((v - (this.pace || 0)) * 1.4, 0, 1) + clamp(v / 17, 0, 1) * 0.5; this.pace = (this.pace || 0) + (v - (this.pace || 0)) * Math.min(1, dt * 1.5); this.puffs += dt * (4 + 13 * work); while (this.puffs > 1) { this.puffs--; const p = this.bones.socket_exhaust.getWorldPosition(v1), b = v2.set(0, 0, -1).applyQuaternion(this.group.quaternion), s = 0.16 - 0.1 * Math.min(1, work); F.bit({ x: p.x + rnd(-0.3, 0.3), y: p.y, z: p.z + rnd(-0.1, 0.1), vx: b.x * 2.2 + c.vx * 0.6, vy: rnd(0.5, 1.2), vz: b.z * 2.2 + c.vz * 0.6, wind: F.wind(), life: rnd(0.7, 1.7), size: 0.13, grow: rnd(0.6, 1.2), c: [s, s, s], a: 0.09 + 0.24 * Math.min(1, work), drag: 1.5, lift: 0.4 }); } }
    if (v < 0.3) return; this.laid += v * dt; this.next -= dt * v; const mark = this.laid > 0.17, puff = this.next < 0; if (mark) this.laid = 0; if (puff) this.next = far < 90 ? 0.55 : 1.1; if (!mark && !puff) return; const wet = SHADE.wet.value > 0.35;
    for (const b of this.belts) {
      const back = b.v >= 0 ? -1 : 1; if (mark && far < 70) for (const e of [-0.17, 0.17]) { const [x, y, z] = toWorld(c, [b.t.side * 1.42 + e, 0, back * 2.2]); if (Math.abs(groundAt(W.map, x, z, y + 0.4) - y) < 0.3) W.land.tracks?.add(x, z, 0, 1, 1); } if (!puff || Math.abs(b.v) < 0.4) continue;
      const [x, y, z] = toWorld(c, [b.t.side * 1.42, 0.1, back * 3.05]), on = W.under(x, z), k = Math.abs(b.v); if (on === 'water') { const s = waterAt(W.map, x, z); if (k > 1) W.spray.splash(x, s, z, Math.min(1.9, 0.5 + k * 0.12), c.vx * 0.15, c.vz * 0.15); continue; }
      const [tone, most] = { grass: [[0.3, 0.26, 0.18], wet ? 0.02 : 0.2], sand: [[0.6, 0.52, 0.38], wet ? 0.1 : 0.42], snow: [[0.88, 0.92, 0.97], 0.5], rock: [[0.5, 0.47, 0.42], wet ? 0.05 : 0.32], mud: [[0.2, 0.16, 0.1], 0.1] }[on] || [[0.3, 0.26, 0.18], 0.14], a = most * clamp(k / 8, 0.12, 1), d = v2.set(0, 0, back).applyQuaternion(this.group.quaternion);
      F.bit({ x: x + rnd(-0.25, 0.25), y: y + 0.15, z: z + rnd(-0.25, 0.25), vx: c.vx * 0.3 + rnd(-0.6, 0.6), vy: rnd(0.4, 1.4), vz: c.vz * 0.3 + rnd(-0.6, 0.6), wind: F.wind(), life: rnd(1.1, 2.8), size: 0.32, grow: rnd(1, 2.1) * Math.min(1.4, 0.5 + k * 0.08), c: tone, a, drag: 1.5, lift: 0.3 });
      if (far < 60) for (let i = 0; i < (on === 'mud' || wet ? 4 : 2); i++) F.bit({ x: x + rnd(-0.3, 0.3), y: y + 0.15, z, vx: d.x * k * 0.35 + rnd(-0.7, 0.7), vy: rnd(0.8, 2.2) + k * 0.12, vz: d.z * k * 0.35 + rnd(-0.7, 0.7), life: rnd(0.5, 0.9), size: rnd(0.015, 0.05), c: on === 'snow' ? [0.9, 0.92, 0.96] : [0.13, 0.1, 0.06], a: 1, kind: 2, fall: 9.8, drag: 0.4 });
    }
  }
  // the head lamps, at night and with someone at the controls: a glare seen from ahead
  glare(S, eye) { if (this.burnt || this.secret || this.shut || !this.c.seats[0]) return; const night = SHADE.night.value; if (night < 0.15) return; const d = v2.set(0, 0, 1).applyQuaternion(this.group.quaternion); for (const b of this.lamps) { b.getWorldPosition(v1); const ex = eye.x - v1.x, ey = eye.y - v1.y, ez = eye.z - v1.z, l = Math.hypot(ex, ey, ez) || 1, k = Math.max(0, (ex * d.x + ey * d.y + ez * d.z) / l) ** 3 * night; if (k < 0.02) continue; S.puff(v1.x + d.x * 0.06, v1.y, v1.z + d.z * 0.06, 0.1, 6 * k, 5.4 * k, 4.4 * k); S.puff(v1.x + d.x * 0.1, v1.y, v1.z + d.z * 0.1, 0.38 + l * 0.013, 0.7 * k, 0.62 * k, 0.5 * k, 0, 0, 1); } }
  dispose() { this.world.motors.remove(this.group); }
}
