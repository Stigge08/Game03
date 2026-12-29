// The patrol car, drawn: its three levels of detail on one skeleton, posed from the car's state (wheels, springs,
// steering, whatever swings on it), its doors, lamps, dust and tracks. Follows the workbench's reference player
// (its workbench/src/vehicle/rig.ts); nothing here knows how it is driven (shared/car.js).
import { Q } from './quality.js';
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { BOX, CAR, SEATS, skids, toWorld } from '/shared/car.js';
import { heightAt, waterAt } from '/shared/terrain.js';
import { json, models } from './load.js';
import { SHADE, lit } from './light.js';
import { vehicle } from './detail.js';
import { NAMES, seated } from './seats.js';
import { SHADOW_ONLY } from './world.js';
import { Wreck, loadWreck } from './wreck.js';

const DIR = '/assets/vehicles/patrol_generic/', NEXT = [9, 30], rad = Math.PI / 180, X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), q1 = new THREE.Quaternion(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), rnd = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// glass: the sky in it, more the flatter one looks along it
export function glass(m) {
  m.transparent = true; m.depthWrite = false; m.roughness = 1; m.metalness = 0; lit(m, { tag: 'glass' }); const own = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = (s, r) => { own.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', '{ vec3 E = geometryViewDir, N = normal; float F = .05 + .95 * pow(1. - saturate(abs(dot(N, E))), 4.); vec3 R = transpose(mat3(viewMatrix)) * reflect(-E, N); vec3 sky = mix(glow(normalize(vec3(R.x, .02, R.z))), topCol, saturate(R.y * 1.4)) * mix(.25, 1., smoothstep(-.1, .15, R.y)); outgoingLight = mix(outgoingLight * .6, sky, F); diffuseColor.a = mix(diffuseColor.a, 1., F); }\n#include <opaque_fragment>'); };
  m.customProgramCacheKey = () => `glass ${key()}`;
}
export async function loadCar(renderer, soldier) {
  const m = await json(DIR + 'manifest.json'), L = models(renderer), wood = m.files.paintSchemes.find((p) => p.name === 'woodland').baseColor, [wreck, lods, ...paint] = await Promise.all([loadWreck(renderer), Promise.all(m.files.lods.map((l) => L.loadAsync(DIR + l.file))), ...Object.entries(wood).map(async ([k, f]) => { const t = await L.ktx2Loader.loadAsync(DIR + f); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; return [k, t]; })]);
  const green = Object.fromEntries(paint); for (const l of lods) l.scene.traverse((o) => { if (!o.isMesh) return; const q = o.material; if (/glass/.test(q.name)) glass(q); else { if (green[q.name]) q.map = green[q.name]; q.side = THREE.FrontSide; if (q.map) q.map.anisotropy = 4; lit(q, { rim: true, tag: 'car' }); } });
  return { m, wreck, lods: lods.map((l) => l.scene), poses: NAMES.map((n) => seated(soldier, lods[0].scene, n)) };
}
const DOORS = ['door_fl', 'door_fr', 'door_rl', 'door_rr'];
export class CarView {
  // physics: gives the physics world of now, for what flies off when it blows up (or nothing)
  constructor(A, world, physics = null) {
    this.A = A; this.world = world; this.def = A.m.vehicle; const g = (this.group = clone(A.lods[0])), bones = {}; g.traverse((o) => { bones[o.name] ??= o; }); this.bones = bones; this.levels = [[], [], []]; this.shade = []; this.burnt = false; this.wreck = new Wreck(A.wreck, world, physics);
    g.traverse((o) => { if (o.isMesh) this.levels[0].push(o); }); const add = (l, from, material) => { const o = new THREE.SkinnedMesh(from.geometry, material || from.material); o.position.copy(from.position); o.quaternion.copy(from.quaternion); o.scale.copy(from.scale); (this.levels[0][0].parent).add(o); o.bind(new THREE.Skeleton(from.skeleton.bones.map((b) => bones[b.name]), from.skeleton.boneInverses), from.bindMatrix); l.push(o); return o; };
    for (const l of [1, 2]) A.lods[l].traverse((o) => { if (o.isSkinnedMesh) add(this.levels[l], o); }); for (const o of this.levels[2].slice()) if (!/glass/.test(o.material.name)) add(this.shade, o, SHADOW_ONLY).castShadow = true;
    for (const l of this.levels) for (const o of l) { o.receiveShadow = !/glass/.test(o.material.name); if (!o.receiveShadow) o.renderOrder = /_in$/.test(o.material.name) ? 3 : 4; } g.updateMatrixWorld(true); for (const o of [...this.levels.flat(), ...this.shade]) { o.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, 0), 3.4).applyMatrix4(o.matrixWorld.clone().invert()); o.frustumCulled = true; }
    this.rest = new Map(); const at = (n) => bones[n].getWorldPosition(new THREE.Vector3()); this.links = this.def.links.map((l) => { const r = this.of(l.bone), target = bones[l.target], d = r.bone.parent.worldToLocal(at(l.target)).sub(r.pos); return { r, target, len: d.length(), dir: d.clone().normalize(), stretch: !!l.stretch }; });
    this.swings = this.def.secondary.map((s) => ({ def: s, rests: s.bones.map((b) => this.of(b)), pitch: 0, roll: 0, vp: 0, vr: 0, at: at(s.bones[0]) })); this.spin = [0, 0, 0, 0]; this.doors = [0, 0, 0, 0]; this.hush = [0, 0, 0, 0]; this.led = new Map(); this.open = [0, 0, 0, 0]; this.was = null; this.acc = new THREE.Vector3(); this.seats = null; this.next = 0; this.laid = 0; this.lod = -1; this.quiet = 0;
    this.lamps = ['light_head_l', 'light_head_r'].map((n) => bones[n]); world.motors.add(g);
  }
  lead(i, deg) { this.led.set(i, deg); }   // door i, held by whoever gets in or out: so far open
  mute(i) { if (i < 4) { this.hush[i] = 0.6; this.doors[i] = 0; } }   // his seat's door stays shut: he comes in by another
  of(n) { let r = this.rest.get(n); if (!r) { const bone = this.bones[n]; this.rest.set(n, (r = { bone, pos: bone.position.clone(), quat: bone.quaternion.clone() })); } return r; }
  kin(col, t) { const k = this.def.suspension.kinematics, n = k.travel.length, f = clamp((t - k.travel[0]) / (k.travel[n - 1] - k.travel[0]) * (n - 1), 0, n - 1), i = Math.min(n - 2, Math.floor(f)); return k[col][i] + (k[col][i + 1] - k[col][i]) * (f - i); }
  joint(n, deg) { const j = this.def.joints.find((q) => q.bone === n), r = this.of(n); r.bone.quaternion.copy(r.quat).multiply(q1.setFromAxisAngle(v1.fromArray(j.axis), (j.continuous ? deg : clamp(deg, j.minDeg, j.maxDeg)) * rad)); }
  // c: { x, y, z, qx.. (shared/car.js), vx.., steer, travel: 4, seats, hand }; off: a correction to its place, for the driver
  update(c, dt, eye, off = null) {
    const g = this.group, [x, y, z] = toWorld(c, [0, 0, 0]); g.position.set(x + (off?.[0] || 0), y + (off?.[1] || 0), z + (off?.[2] || 0)); g.quaternion.set(c.qx, c.qy, c.qz, c.qw).normalize(); this.c = c;
    this.char((c.hp ?? 100) <= 0, eye); if (this.burnt) { this.speed = 0; this.wreck.update(g, dt, eye); return; }
    const away = g.position.distanceTo(eye); let l = 0; while (l < NEXT.length && away * Q.soldiers > NEXT[l] * (l < this.lod ? 0.92 : 1)) l++; l = vehicle(this, l, away); if (l !== this.lod) { this.lod = l; this.levels.forEach((q, i) => { for (const o of q) o.visible = i === l; }); } for (const o of this.shade) o.visible = away < 90;
    v1.set(c.vx, c.vy, c.vz); const f = v2.set(0, 0, 1).applyQuaternion(g.quaternion).dot(v1); this.speed = f; const moving = v1.lengthSq() > 0.004;
    // someone gets in or out: his door swings open and shut
    if (this.seats) c.seats.forEach((id, i) => { if (i < 4 && !!id !== !!this.seats[i] && !(this.hush[i] > 0)) this.doors[i] = 1.1; if (id !== this.seats[i]) this.quiet = 0; }); this.seats = [...c.seats];
    for (let i = 0; i < 4; i++) this.hush[i] = Math.max(0, this.hush[i] - dt); for (const i of this.led.keys()) { this.hush[i] = 0.4; this.doors[i] = 0; this.quiet = 0; }   // (led: whoever gets in or out moves the door himself, soldier.js)
    this.quiet = moving || Math.abs(c.steer - (this.steer || 0)) > 1e-4 || this.doors.some(Boolean) || this.open.some(Boolean) ? 0 : this.quiet + dt; this.steer = c.steer; if (this.quiet > 6 || away > 260) return;   // (parked and at rest: as it was)
    const def = this.def.suspension; this.def.wheels.forEach((w, i) => {
      const t = clamp(c.travel[i], -def.droop, def.bump), u = this.of(w.upright), front = i < 2, ack = front && Math.abs(c.steer) > 1e-4 ? Math.atan(1 / (1 / Math.tan(c.steer) - w.centre[0] / CAR.wheelbase)) : 0; if (!(c.hand && !front)) this.spin[i] += f / w.radius * dt;
      u.bone.position.set(u.pos.x + w.side * this.kin('lateral', t), u.pos.y + t, u.pos.z); u.bone.quaternion.setFromAxisAngle(Z, w.side * this.kin('camberDeg', t) * rad).multiply(q1.setFromAxisAngle(Y, ack)); this.of(w.armLower).bone.quaternion.setFromAxisAngle(Z, w.side * this.kin('lowerDeg', t) * rad); this.of(w.armUpper).bone.quaternion.setFromAxisAngle(Z, w.side * this.kin('upperDeg', t) * rad); this.of(w.wheel).bone.quaternion.setFromAxisAngle(X, this.spin[i]);
    });
    const rack = this.of(def.steering.rack); rack.bone.position.x = rack.pos.x - def.steering.armM * Math.sin(c.steer); this.joint(def.steering.wheel, c.steer / rad * def.steering.wheelRatio);
    this.def.propshafts.forEach((p, i) => { const r = this.of(p.bone); r.bone.quaternion.copy(r.quat).multiply(q1.setFromAxisAngle(Y, (this.spin[i * 2] + this.spin[i * 2 + 1]) / 2 * p.ratio)); });
    this.doors = this.doors.map((t, i) => { if (!t) return 0; t = Math.max(0, t - dt); const k = Math.sin(Math.min(1, t / 1.1) * Math.PI); this.joint(DOORS[i], (i % 2 ? 1 : -1) * 62 * k); return t; }); this.open.forEach((was, i) => { const deg = (this.open[i] = this.led.get(i) ?? Math.max(0, was - 170 * dt)); if (deg || was) this.joint(DOORS[i], i % 2 ? deg : -deg); }); this.led.clear();   // (let go of half way in: it falls shut)
    if (l < 2) {
      if (l === 0) { g.updateMatrixWorld(true); for (const k of this.links) { k.r.bone.parent.worldToLocal(k.target.getWorldPosition(v1)).sub(k.r.pos); const len = v1.length(); k.r.bone.quaternion.copy(q1.setFromUnitVectors(k.dir, v1.divideScalar(len))).multiply(k.r.quat); if (k.stretch) k.r.bone.scale.y = len / k.len; } }
      this.swing(c, dt);
    }
  }
  swing(c, dt) {   // the aerial, the shackles, the load: driven by how the body is thrown about
    const v = v1.set(c.vx, c.vy, c.vz); if (this.was && dt > 0) this.acc.lerp(v2.copy(v).sub(this.was).divideScalar(dt).clampLength(0, 40), Math.min(1, dt * 14)); this.was = (this.was || new THREE.Vector3()).copy(v); const f = v2.copy(this.acc); f.y += 9.81; f.applyQuaternion(q1.copy(this.group.quaternion).invert());
    const w = SHADE.gale.value, n = Math.max(1, Math.ceil(dt * 200)), h = dt / n; for (const s of this.swings) {
      const d = s.def, o = 2 * Math.PI * d.hz, lim = d.maxDeg * rad, sg = d.kind === 'hang' ? 1 : -1, blow = d.kind === 'whip' ? (this.speed * Math.abs(this.speed) * 0.012 + w * 1.2 * Math.sin(SHADE.clock.value * 3.1)) : 0; for (let i = 0; i < n; i++) { s.vp += (-o * o * s.pitch - 2 * d.damping * o * s.vp + (sg * f.z - blow) / d.leverM) * h; s.vr += (-o * o * s.roll - 2 * d.damping * o * s.vr - sg * f.x / d.leverM) * h; s.pitch += s.vp * h; s.roll += s.vr * h; if (Math.abs(s.pitch) > lim) { s.pitch = Math.sign(s.pitch) * lim; s.vp *= -0.2; } if (Math.abs(s.roll) > lim) { s.roll = Math.sign(s.roll) * lim; s.vr *= -0.2; } }
    }
    const sum = new Map(); for (const s of this.swings) s.rests.forEach((r, i) => { const a = sum.get(r) || [0, 0], k = s.def.weights?.[i] ?? 1; a[0] += s.pitch * k; a[1] += s.roll * k; sum.set(r, a); }); for (const [r, [p, o]] of sum) r.bone.quaternion.setFromEuler(E.set(p, 0, o)).multiply(r.quat);
  }
  // burnt out: the wreck in its place (and new again)
  char(on, eye) { const fresh = this.known; this.known = true; if (on === this.burnt) return; this.burnt = on; this.group.visible = !on; this.quiet = 0; if (on) this.wreck.show(this.group, !!fresh, eye); else this.wreck.hide(); }
  // where it burns or smokes, by how much of it is left; null: nowhere
  fire(dt) {
    const c = this.c, hp = c.hp ?? 100; this.since = hp <= 0 ? (this.since || 0) + dt : 0; if (hp >= 55) return (this.hot = null); if (this.burnt) { const all = this.wreck.burning(this.since, dt); this.hot = all[0]; return all; }
    const [x, y, z] = toWorld(c, [0.1, 1.25, 1.7]), f = (this.hot ??= { t: 0 }); f.x = x; f.y = y; f.z = z; f.t += dt; f.size = hp < 30 ? 0.6 : 0; return f;
  }
  // what the wheels throw up and leave behind
  effects(dt, eye) {
    if (this.secret) return;   // (an enemy's, while the map is looked at)
    const c = this.c, W = this.world, F = W.fight, v = Math.hypot(c.vx, c.vz), far = this.group.position.distanceTo(eye); this.skid = v < 0.5 ? 0 : skids(c); const skid = this.skid, slide = skid > 0.15; if (!slide) this.torn = []; else this.on = W.under(c.x, c.z); if (v < 0.5 || far > 260 || !F) return; this.laid += v * dt; this.next -= dt * v * (1 + skid * 2.2);
    const mark = this.laid > 0.14, puff = this.next < 0; if (mark) this.laid = 0; if (puff) this.next = 0.8; if (!mark && !puff && !slide) return; const wide = 0.15 / v, side = Math.abs(this.speed) < v * 0.97;   // side: it goes sideways, so the front wheels tear the ground too
    CAR.wheels.forEach((w, i) => {
      const [x, , z] = toWorld(c, [w[0], 0, w[2]]), y = heightAt(W.map, x, z); if (toWorld(c, [w[0], 0, w[2]])[1] - y > 0.25) { this.torn[i] = null; return; } if (mark && far < 60) { W.land.tracks?.add(x, z, 0, 1, 0.8 + 0.2 * skid); if (slide) for (const s of [-wide, wide]) W.land.tracks?.add(x - c.vz * s, z + c.vx * s, 0, 1, 1); } const tears = slide && far < 120 && (side || i > 1); if (!tears) this.torn[i] = null; if (!puff && !tears) return;
      const on = W.under(x, z); if (tears) this.torn[i] = on === 'water' || on === 'snow' ? null : F.skids.lay(W.map, this.torn[i], x, z, c.vx, c.vz, Math.min(1, skid * 1.2) * (on === 'rock' ? 0.45 : 0.95)); if (!puff) return;
      if (on === 'water') { const s = waterAt(W.map, x, z); if (v > 2) W.spray.splash(x, s, z, Math.min(1.6, 0.4 + v * 0.08), c.vx * 0.1, c.vz * 0.1); return; } if (v < 3 && !slide) return; const wet = SHADE.wet.value > 0.35, k = { grass: [[0.3, 0.26, 0.18], wet ? 0 : 0.13 + skid * 0.12], sand: [[0.6, 0.52, 0.38], wet ? 0.1 : 0.34], snow: [[0.88, 0.92, 0.97], 0.4], rock: [[0.5, 0.47, 0.42], wet ? 0.05 : 0.26], mud: [[0.2, 0.16, 0.1], 0.1] }[on] || [[0.3, 0.26, 0.18], 0.1], a = k[1] * Math.min(1, v / 12 + skid * 0.5) * (1 + skid) * (i < 2 ? 0.5 : 1);
      if (a > 0.01) F.bit({ x: x + rnd(-0.1, 0.1), y: y + 0.12 + skid * 0.3, z: z + rnd(-0.1, 0.1), vx: c.vx * 0.25 + rnd(-0.4, 0.4), vy: rnd(0.4, 1.3) + skid * 0.5, vz: c.vz * 0.25 + rnd(-0.4, 0.4), wind: F.wind(), life: rnd(0.9, 2.2), size: 0.16 + skid * 0.14, lift: skid * 0.7, grow: rnd(0.7, 1.5 - skid * 0.4) * Math.min(1.4, 0.4 + v * 0.07), c: k[0], a, drag: 1.6 });
      if (far < 50 && (on === 'mud' || wet || slide)) for (let n = 0; n < 2; n++) F.bit({ x, y: y + 0.1, z, vx: -c.vx * 0.1 + rnd(-1, 1), vy: rnd(1, 3.2), vz: -c.vz * 0.1 + rnd(-1, 1), life: rnd(0.4, 0.8), size: rnd(0.01, 0.03), c: [0.1, 0.08, 0.05], a: 1, kind: 2, fall: 9.8, drag: 0.4 });
    });
  }
  // the head lamps, at night and with someone at the wheel: a glare seen from ahead
  glare(S, eye) { this.lit = this.c.seats[0] ? SHADE.night.value : 0; if (this.lit < 0.15) return; const d = v2.set(0, 0, 1).applyQuaternion(this.group.quaternion); for (let i = 0; i < this.lamps.length; i++) { if (this.c.brokenLights & (1 << i)) continue; this.lamps[i].getWorldPosition(v1); const ex = eye.x - v1.x, ey = eye.y - v1.y, ez = eye.z - v1.z, l = Math.hypot(ex, ey, ez) || 1, k = Math.max(0, (ex * d.x + ey * d.y + ez * d.z) / l) ** 3 * this.lit; if (k < 0.02) continue; S.puff(v1.x + d.x * 0.06, v1.y, v1.z + d.z * 0.06, 0.09, 6 * k, 5.4 * k, 4.4 * k); S.puff(v1.x + d.x * 0.1, v1.y, v1.z + d.z * 0.1, 0.35 + l * 0.012, 0.7 * k, 0.62 * k, 0.5 * k, 0, 0, 1); } }
  dispose() { this.wreck.hide(); this.world.motors.remove(this.group); }
}
const E = new THREE.Euler();
