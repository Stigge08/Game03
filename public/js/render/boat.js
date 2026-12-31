// The attack boat, drawn: its three levels of detail on one skeleton, posed from its state (shared/boat.js): turret and twin
// cannon, the gun on the roof with whoever stands at it, jets and their scoops, the wheel, door, radar and aerials; how it lies
// on the swell; its wake, bow wave and the water behind its jets; its lamps; and how it burns and goes down. To the rest of the
// game it is a vehicle like the car's picture (car.js), with the same calls.
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { toWorld } from '/shared/car.js';
import { wrapAngle } from '/fieldkit/core/math.js';
import { HATCH } from '/shared/tank.js';
import { BOAT, KIND, TWIN } from '/shared/boat.js';
import { DECK, onRoof } from '/shared/roofgun.js';
import { waterAt } from '/shared/terrain.js';
import { json, models } from './load.js';
import { SHADE, lit } from './light.js';
import { glass } from './car.js';
import { vehicle } from './detail.js';
import { Q } from './quality.js';
import { seated } from './seats.js';
import { SHADOW_ONLY } from './world.js';
import { Wreck, loadWreck } from './wreck.js';
import { Wake } from './wake.js';

// (also what the amphibious transport's picture is built on, amphib.js: kind, reach, lamps, wake and ring in A are its own)
const DIR = '/assets/vehicles/attack_boat_generic/', NEXT = [14, 42], rad = Math.PI / 180, TAU = Math.PI * 2, NONE = 1e-4, INSIDE = 70;   // INSIDE: m from which nobody sees the two in the cabin
const WRECK = { dir: '/assets/vehicles/attack_boat_generic_wreck/', next: [14, 42], reach: 7.6, mid: [0, 1, 0], fires: { engine_left: 1.3, engine_right: 1, cabin: 0.9, turret_well: 0.7, hit: 0.4 } };
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), q1 = new THREE.Quaternion(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), E = new THREE.Euler(), M = new THREE.Matrix4(), ONE = new THREE.Vector3(1, 1, 1);
const rnd = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// how its three sit and stand (seats.js; ahead, up, left): at the wheel, at the turret's yoke, in the ring on the roof
const feet = (left) => ({ r: { heel: [0.12, 1.42, left - 0.1], up: 14, out: 0.1 }, l: { heel: [0.12, 1.42, left + 0.1], up: 14, out: 0.1 } }), yoke = (side) => ({ palm: [-0.15, 2.09, -0.56 + side * 0.1], fingers: [0.75, 0.1, -side * 0.5], thumb: [0, 1, 0], curl: [55, 95, 110] });
const CREW = { driver: { pelvis: -10, spine: [-6, -3, 2, 2, 0], legs: feet(0.56), hands: { l: { wheel: 12 }, r: { wheel: 12 } } }, gunner: { pelvis: -10, spine: [-6, -3, 2, 2, 0], legs: feet(-0.56), hands: { l: yoke(1), r: yoke(-1) } },
  machine_gunner: { pelvis: -4, spine: [2, 6, 8, 3, 0], shoulders: 14, legs: { r: { heel: [-1.67, 1.58, -0.15], up: 0, yaw: 8 }, l: { heel: [-1.55, 1.58, 0.15], up: 0, yaw: 8 } }, hands: { r: { elbow: [-0.2, -1, -0.45], palm: [-1.285, 3.043, -0.066], fingers: [0.9, 0.1, 0.35], thumb: [-0.1, 0.8, 0.6], curl: [60, 110, 140] }, l: { elbow: [-0.2, -1, 0.45], palm: [-1.285, 3.043, 0.066], fingers: [0.9, 0.1, -0.35], thumb: [-0.1, 0.8, -0.6], curl: [60, 110, 140] } } } };

export async function loadBoat(renderer, soldier) {
  const m = await json(DIR + 'manifest.json'), L = models(renderer), [wreck, lods] = await Promise.all([loadWreck(renderer, WRECK), Promise.all(m.files.lods.map((l) => L.loadAsync(DIR + l.file)))]);
  const flat = { position: [0, 0, 0], quaternion: [0, 0, 0, 1] }; wreck.m = { ...wreck.m, wreck: { ...wreck.m.wreck, settle: { whole: flat, partsGone: flat } } };   // (how it lies is worked out: on the water, going down, or on the bottom)
  for (const l of lods) l.scene.traverse((o) => { if (!o.isMesh) return; const q = o.material; if (/glass/.test(q.name)) { glass(q); return; } q.side = THREE.FrontSide; if (q.map) q.map.anisotropy = 4; lit(q, { rim: true, tag: 'car' }); });
  return { m, wreck, lods: lods.map((l) => l.scene), poses: Object.entries(CREW).map(([n, P]) => seated(soldier, lods[0].scene, n, P)) };
}
export class BoatView {
  constructor(A, world, physics) {
    this.kind = A.kind ?? KIND; this.A = A; this.world = world; const D = (this.def = A.m.vehicle), g = (this.group = clone(A.lods[0])), bones = (this.bones = {}); g.traverse((o) => { bones[o.name] ??= o; }); this.levels = [[], [], []]; this.shade = []; this.burnt = false; this.wreck = new Wreck(A.wreck, world, physics);
    g.traverse((o) => { if (o.isMesh) this.levels[0].push(o); }); const home = this.levels[0][0].parent, seen = (o) => !/glass/.test(o.material.name);
    const add = (from, material) => { const o = new THREE.SkinnedMesh(from.geometry, material || from.material); o.position.copy(from.position); o.quaternion.copy(from.quaternion); o.scale.copy(from.scale); home.add(o); o.bind(new THREE.Skeleton(from.skeleton.bones.map((b) => bones[b.name]), from.skeleton.boneInverses), from.bindMatrix); return o; };
    for (const l of [1, 2]) A.lods[l].traverse((o) => { if (o.isSkinnedMesh) this.levels[l].push(add(o)); }); for (const o of this.levels[2].slice()) if (seen(o) && !/_int$/.test(o.material.name)) { const s = add(o, SHADOW_ONLY); s.castShadow = true; this.shade.push(s); }
    g.updateMatrixWorld(true); for (const o of [...this.levels.flat(), ...this.shade]) { o.receiveShadow = !this.shade.includes(o) && seen(o); if (!seen(o)) o.renderOrder = /_in$/.test(o.material.name) ? 3 : 4; o.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.3, 0.1), A.reach ?? 7.7).applyMatrix4(o.matrixWorld.clone().invert()); o.frustumCulled = true; }
    this.rest = new Map(); const at = (n) => g.worldToLocal(bones[n].getWorldPosition(new THREE.Vector3())); this.swings = D.secondary.map((s) => ({ d: s, rests: s.bones.map((b) => this.of(b)), pitch: 0, roll: 0, vp: 0, vr: 0, at: at(s.bones[0]) }));
    this.lamps = (A.lamps || ['light_search_l', 'light_search_r']).map((n) => bones[n]); this.doors = [0]; this.open = 0; this.seats = null; this.lod = -1; this.speed = 0; this.skid = 0; this.turning = 0; this.back = [0, 0]; this.side = 0; this.mg = [0, 0]; this.kick = 0; this.last = TWIN; this.scoop = 0; this.nozzle = 0; this.dish = 0; this.puffs = 0; this.jet = 0; this.bow = 0; this.shut = false; this.phase = Math.random() * 40; this.acc = new THREE.Vector3(); this.wake = new Wake(world, ...(A.wake || [])); world.motors.add(g);
  }
  of(n) { let r = this.rest.get(n); if (!r) { const bone = this.bones[n]; this.rest.set(n, (r = { bone, pos: bone.position.clone(), quat: bone.quaternion.clone() })); } return r; }
  turn(n, axis, a) { const r = this.of(n); r.bone.quaternion.copy(r.quat).multiply(q1.setFromAxisAngle(axis, a)); }
  mute() {} lead() {}
  hides(seat) { return seat < 2 && this.away > INSIDE; }
  hide(on) { if (on === this.shut) return; this.shut = on; this.lod = -1; }   // (while the picture is taken through the gunner's sight)
  // Whoever stands in the ring turns with his gun, as on the car's roof (car.js). The gun stays as he leaves it
  man(s, G) {
    const C = this.group; if (this.burnt || !this.c) return; const [a, p] = onRoof(this.c, s.aimYaw, s.aimPitch), b = this.of('mg_pitch'); this.mg = [a, p]; this.turn(this.A.ring || 'mg_ring', Y, a); this.turn('mg_pitch', X, -p); b.bone.position.copy(b.pos); b.bone.position.z -= 0.022 * this.kick;
    v1.set(0, 0, -DECK.ring[1]).applyAxisAngle(Y, a); v1.z += DECK.ring[1]; G.position.copy(C.position).add(v1.applyQuaternion(C.quaternion)); G.quaternion.copy(C.quaternion).multiply(q1.setFromAxisAngle(Y, a));
  }
  hand(q, v) { return this.bones[`hand_mg_${q}`].getWorldPosition(v); }
  // where a shot leaves it, for the flash; where the case falls out; what it does to the gun. The barrels take turns
  muzzle(slot, v, b) {
    if (this.burnt) return null; if (slot === HATCH) return this.bones.socket_mg_muzzle.getWorldPosition(v); const l = this.bones.socket_muzzle_l.getWorldPosition(v), r = this.bones.socket_muzzle_r.getWorldPosition(v2); this.side = b && l.distanceToSquared(b) > r.distanceToSquared(b) ? 1 : 0; return this.side ? v.copy(r) : l;
  }
  port(v) { if (this.last === HATCH) { const b = this.bones.mg_pitch; b.updateWorldMatrix(true, false); return b.localToWorld(v.set(-0.09, 0.03, 0.06)); } return this.bones[this.side ? 'socket_case_r' : 'socket_case_l'].getWorldPosition(v); }
  fired(slot) { this.last = slot; if (slot === HATCH) this.kick = 1; else { this.back[this.side] = 1; this.jolt = Math.min(1, (this.jolt || 0) + 0.35); } }
  // How it lies on the water: the swell is the picture's own, less of it at speed, and none for whoever is on board at a gun
  floats(c, eye, dt) {
    const g = this.group, w = waterAt(this.world.map, c.x, c.z), sea = this.world.map.meta.sea, big = sea && w !== null && Math.abs(w - sea.level) < 0.1 ? 1 : 0.45, near = clamp((g.position.distanceTo(eye) - 4) / 5, 0, 1), t = SHADE.clock.value + this.phase, to = w === null || this.burnt || !c.down || this.grounded ? 0 : big * near * (1 - 0.6 * clamp(Math.abs(this.speed) / 12, 0, 1)) * (0.8 + 0.5 * SHADE.gale.value);
    this.swell = (this.swell || 0) + (to - (this.swell || 0)) * Math.min(1, dt * 2); const k = this.swell; if (k < 0.01) return; g.position.y += k * (0.05 * Math.sin(t * 0.9) + 0.025 * Math.sin(t * 1.7 + 1)); g.quaternion.multiply(q1.setFromEuler(E.set(k * (0.011 * Math.sin(t * 0.8 + 2) + 0.005 * Math.sin(t * 1.9)), 0, k * (0.021 * Math.sin(t * 1.05) + 0.008 * Math.sin(t * 2.3 + 1)))));
  }
  // where it is, how it lies, and which of its models is drawn; false: burnt out, and all is done
  stand(c, dt, eye, off) {
    const g = this.group, [x, y, z] = toWorld(c, [0, 0, 0]); g.position.set(x + (off?.[0] || 0), y + (off?.[1] || 0), z + (off?.[2] || 0)); g.quaternion.set(c.qx, c.qy, c.qz, c.qw).normalize(); this.c = c; const f = v2.set(0, 0, 1).applyQuaternion(g.quaternion), v = (this.speed = f.x * c.vx + f.y * c.vy + f.z * c.vz), h = Math.atan2(f.x, f.z), level = Math.hypot(f.x, f.z) || 1; this.nose = { x: g.position.x, z: g.position.z, s: f.x / level, k: f.z / level }; this.kick *= Math.exp(-dt * 26);
    this.char((c.hp ?? 100) <= 0, eye); const away = (this.away = g.position.distanceTo(eye)); this.wet = waterAt(this.world.map, c.x, c.z); if (this.burnt) { this.speed = 0; this.wreck.update(g, dt, eye); this.wake.update(this.nose, 0, 0, false); return false; } this.floats(c, eye, dt);
    let l = 0; while (l < NEXT.length && away * Q.soldiers > NEXT[l] * (l < this.lod ? 0.93 : 1)) l++; l = vehicle(this, l, away); if (l !== this.lod) { this.lod = l; this.levels.forEach((q, i) => { for (const o of q) o.visible = i === l && !this.shut; }); } for (const o of this.shade) o.visible = away < 140;
    this.turning += ((this.was === undefined || !dt ? 0 : clamp(wrapAngle(h - this.was) / dt, -1.5, 1.5)) - this.turning) * Math.min(1, dt * 16); this.was = h; return true;
  }
  update(c, dt, eye, off = null) {
    if (!this.stand(c, dt, eye, off)) return; const { away, lod: l, speed: v } = this; this.radar(!!c.radar, dt, eye); if (this.seats) for (const i of [0, 1, 2]) if (!c.seats[i] !== !this.seats[i]) this.doors[0] = 1.5; this.seats = [...c.seats]; if (away > 420) return;
    // the turret and its two barrels: 0.03 s back, 0.11 s home; the empty roof gun swings to the front
    this.turn('turret', Y, c.gy); this.turn('gun', X, -c.gp); this.turn('sight_gunner', Y, 0); for (const [i, n] of [[0, 'barrel_l'], [1, 'barrel_r']]) { this.back[i] = Math.max(0, this.back[i] - dt / 0.14); const b = this.of(n), k = this.back[i]; b.bone.position.copy(b.pos); b.bone.position.z -= 0.12 * (k > 0.8 ? (1 - k) / 0.2 : (k / 0.8) ** 1.5); } if (this.jolt) this.jolt *= Math.exp(-dt * 14);
    if (!c.seats[2]) { const k = Math.exp(-dt * 3); this.mg[0] *= k; this.mg[1] *= k; this.turn('mg_ring', Y, this.mg[0]); this.turn('mg_pitch', X, -this.mg[1]); }
    // the jets turn, their scoops come down for going astern, and the wheel goes with them
    const astern = c.seats[0] && (c.hand || (v < -0.15 && c.steer !== undefined && v < (this.v0 ?? 0) + 0.02)) ? 1 : 0; this.v0 = v; this.scoop += clamp(astern - this.scoop, -dt * 2.2, dt * 2.2); this.nozzle += (clamp(c.steer || 0, -0.436, 0.436) - this.nozzle) * Math.min(1, dt * 14); for (const s of ['l', 'r']) { this.turn(`jet_${s}`, Y, -this.nozzle); this.turn(`jet_${s}_bucket`, X, -70 * rad * this.scoop); } this.turn('steering_wheel', Y, this.nozzle * 4.4);
    this.doors[0] = Math.max(0, this.doors[0] - dt); const to = this.doors[0] > 0.6 ? 1 : 0; this.open += clamp(to - this.open, -dt * 2.6, dt * 2.6); this.turn('door_rear', Y, -100 * rad * this.open * this.open * (3 - 2 * this.open)); if (c.seats[0]) this.dish = (this.dish + dt * TAU * 24 / 60) % TAU; this.turn('radar_dish', Y, this.dish); const rain = SHADE.wet.value > 0.5 && c.seats[0] ? 0.5 - 0.5 * Math.cos(SHADE.clock.value * 4.4) : 0; if (l < 2) [1, 2, 3].forEach((n) => this.turn(`wiper_${n}`, Y, (n === 2 ? -70 : 70) * rad * rain)); if (l < 2) this.swing(c, dt);
  }
  // the aerials and the radar on its frame: thrown about by how the hull goes
  swing(c, dt) {
    if (!dt) return; const v = v1.set(c.vx, c.vy, c.vz); if (this.vel) this.acc.lerp(v2.copy(v).sub(this.vel).divideScalar(dt).clampLength(0, 40), Math.min(1, dt * 14)); this.vel = (this.vel || new THREE.Vector3()).copy(v); const f = v2.copy(this.acc); f.y += 9.81; f.applyQuaternion(q1.copy(this.group.quaternion).invert()); if (this.jolt > 0.05) f.z -= this.jolt * 4;
    const now = SHADE.clock.value, w = SHADE.gale.value, buzz = c.seats[0] ? 0.35 + Math.min(1, Math.abs(this.speed) / 12) * 1.4 : 0, n = Math.max(1, Math.ceil(dt * 200)), h = dt / n, sum = new Map(); this.swings.forEach((S, i) => {
      const d = S.d, sg = d.kind === 'hang' ? -1 : 1, o = TAU * d.hz, lim = d.maxDeg * rad, tw = this.turning, ax = f.x - tw * tw * S.at.x + Math.sin(now * 61 + i * 1.7) * buzz; let az = f.z - tw * tw * S.at.z + Math.sin(now * 53 + i * 2.3) * buzz; if (d.kind === 'whip') az -= this.speed * Math.abs(this.speed) * 0.012 + w * 1.2 * Math.sin(now * 3.1 + i);
      for (let j = 0; j < n; j++) { S.vp += (-o * o * S.pitch - 2 * d.damping * o * S.vp - sg * az / d.leverM) * h; S.vr += (-o * o * S.roll - 2 * d.damping * o * S.vr + sg * ax / d.leverM) * h; S.pitch += S.vp * h; S.roll += S.vr * h; if (Math.abs(S.pitch) > lim) { S.pitch = Math.sign(S.pitch) * lim; S.vp *= -0.2; } if (Math.abs(S.roll) > lim) { S.roll = Math.sign(S.roll) * lim; S.vr *= -0.2; } }
      S.rests.forEach((r, j) => { const a = sum.get(r) || [0, 0], q = d.weights?.[j] ?? 1; a[0] += S.pitch * q; a[1] += S.roll * q; sum.set(r, a); });
    }); for (const [r, [p, o]] of sum) if (!(this.flown && r.bone.name === 'radar')) r.bone.quaternion.setFromEuler(E.set(p, 0, o)).multiply(r.quat);
  }
  // the radar on its frame: shot off it flies, and goes under with a splash
  radar(on, dt, eye) {
    const r = this.of('radar'), b = r.bone, had = this.has; this.has = on; if (on) { if (this.flown || b.scale.x < 1) { this.flown = null; b.position.copy(r.pos); b.quaternion.copy(r.quat); } b.scale.setScalar(1); return; }
    if (had && this.away < 160) { b.updateWorldMatrix(true, false); const F = (this.flown = { p: new THREE.Vector3(), q: new THREE.Quaternion(), v: new THREE.Vector3(rnd(-3, 3) + this.c.vx, rnd(4, 6.5), rnd(-3, 3) + this.c.vz), w: new THREE.Vector3(rnd(-6, 6), rnd(-3, 3), rnd(-6, 6)), t: 0 }); b.matrixWorld.decompose(F.p, F.q, v3); }
    const F = this.flown; if (!F || F.t > 6) { this.flown = null; b.scale.setScalar(NONE); return; } F.t += dt; F.v.y -= 9.81 * dt; F.p.addScaledVector(F.v, dt); const a = F.w.length() * dt; if (a > 1e-5) F.q.premultiply(q1.setFromAxisAngle(v3.copy(F.w).normalize(), a));
    const w = waterAt(this.world.map, F.p.x, F.p.z); if (!F.in && w !== null && F.p.y < w) { F.in = true; F.v.multiplyScalar(0.2); this.world.spray.splash(F.p.x, w, F.p.z, 1.1); } if (F.in) { F.v.y = Math.max(F.v.y, -1.4); F.w.multiplyScalar(1 - Math.min(1, dt * 2)); } else if (w === null && F.v.y < 0 && F.p.y < this.group.position.y + 0.2) F.t = 9;
    b.parent.updateWorldMatrix(true, false); M.copy(b.parent.matrixWorld).invert().multiply(new THREE.Matrix4().compose(F.p, F.q, ONE)).decompose(b.position, b.quaternion, v3);
  }
  char(on, eye) { const fresh = this.known; this.known = true; if (on === this.burnt) return; this.burnt = on; this.group.visible = !on; if (on) { this.wreck.show(this.group, !!fresh, eye); this.under = 0; } else { this.wreck.hide(); this.lod = -1; } }
  engine(v) { return this.bones.socket_fire_engine.getWorldPosition(v); }
  // where it burns or smokes, by how much of it is left. Whatever has gone under water is out
  fire(dt) {
    const c = this.c, hp = c.hp ?? 100; this.since = hp <= 0 ? (this.since || 0) + dt : 0; if (hp >= 55) return (this.hot = null); if (this.burnt) { const all = this.wreck.burning(this.since, dt).filter((f) => this.wet === null || f.y > this.wet - 0.1); this.hot = all[0] || null; return all.length ? all : null; }
    const p = this.engine(v1), f = (this.hot ??= { t: 0 }); f.x = p.x; f.y = p.y; f.z = p.z; f.t += dt; f.size = hp < 30 ? 0.7 : 0; return f;
  }
  // the water it throws about, and its exhaust
  effects(dt, eye) {
    const c = this.c; if (!c) return; if (this.secret) { this.wake.mesh.visible = false; return; } const W = this.world, F = W.fight, S = W.spray, far = this.away, w = this.wet; if (this.burnt) return this.sinks(c, dt, far); const v = this.speed, on = c.seats[0], fast = clamp(Math.abs(v) / (this.A.top || BOAT.top), 0, 1), pull = on ? clamp((Math.abs(v) - (this.pace || 0)) * 0.8, 0, 1) : 0; this.pace = (this.pace || 0) + (Math.abs(v) - (this.pace || 0)) * Math.min(1, dt * 1.2); const work = on ? Math.max(pull, fast * 0.8, Math.abs(this.nozzle) * 1.4) : 0; this.work = work;
    if (far < 400) this.wake.update(this.nose, v, clamp(fast * 1.15 + work * 0.35, 0, 1), w !== null && c.down && !this.grounded); else this.wake.mesh.visible = false; if (!F || far > 260) return; const { s, k } = this.nose, [wide, long] = this.A.wake || [1, 1], at = (l, d) => { l *= wide; d *= long; return [c.x + k * l + s * d, c.z - s * l + k * d]; };
    if (on && far < 130) { this.puffs += dt * (5 + 12 * work); while (this.puffs > 1) { this.puffs--; const e = Math.random() < 0.5 ? 'l' : 'r', p = this.bones[`socket_smoke_exhaust_${e}`].getWorldPosition(v1), o = e === 'l' ? 1 : -1, t = 0.24 - 0.12 * work; F.bit({ x: p.x, y: p.y, z: p.z, vx: k * o * 1.6 + c.vx * 0.5, vy: rnd(0.3, 0.8), vz: -s * o * 1.6 + c.vz * 0.5, wind: F.wind(), life: rnd(0.5, 1.3), size: 0.09, grow: rnd(0.5, 1), c: [t, t, t], a: 0.08 + 0.16 * work, drag: 1.6, lift: 0.4 }); } }
    if (w === null || !c.down || this.grounded) return;
    // behind the jets: water flung out astern, or forward under the hull while the scoops are down
    this.jet += dt * work * (far < 90 ? 150 : 40); const astern = this.scoop > 0.5; while (this.jet > 1) { this.jet--; const o = Math.random() < 0.5 ? 0.72 : -0.72, [x, z] = at(o, -7), out = (astern ? 2 : -1) * (3 + 7 * work) * rnd(0.6, 1), a = this.nozzle + rnd(-0.12, 0.12), dx = s * Math.cos(a) - k * Math.sin(a), dz = k * Math.cos(a) + s * Math.sin(a), up = rnd(0.6, 1.6 + 2.2 * work); S.add(x, w + 0.05, z, dx * out + c.vx * 0.55, up, dz * out + c.vz * 0.55, up / 4.9 + 0.1, rnd(0.008, 0.03), 0); if (Math.random() < 0.16) S.add(x + dx * out * 0.1, w + 0.15, z + dz * out * 0.1, dx * out * 0.4 + c.vx * 0.35, rnd(0.5, 1.2), dz * out * 0.4 + c.vz * 0.35, rnd(0.5, 1), 0.5 + 0.7 * work, 1); }
    // the bow wave: thrown out to both sides from where the hull meets the water, further aft the flatter it planes
    if (Math.abs(v) > 3) { this.bow += dt * (fast ** 1.4) * (far < 90 ? 330 : 80); const d0 = v > 0 ? 4.6 - 3.4 * clamp((v - 7) / 7, 0, 1) : -6.4, lean = clamp(this.turning * 2, -1, 1); while (this.bow > 1) { this.bow--; const o = Math.random() < 0.5 + lean * 0.3 ? 1 : -1, d = d0 + rnd(-1.6, 1.1), l = o * (d > 2 ? 1.75 - (d - 2) * 0.32 : 1.9), [x, z] = at(l, d), out = o * rnd(1.4, 2.6 + 3.4 * fast), up = rnd(0.7, 1.3 + 2.4 * fast); S.add(x, w + 0.05, z, k * out + c.vx * 0.6, up, -s * out + c.vz * 0.6, up / 4.9 + 0.1, rnd(0.008, 0.032), 0); if (Math.random() < 0.15) S.add(x, w + 0.2, z, k * out * 0.7 + c.vx * 0.5, rnd(0.4, 1.1), -s * out * 0.7 + c.vz * 0.5, rnd(0.5, 1), 0.45 + 0.85 * fast, 1); } }
    if (c.hit > 2 && far < 160) { const [x, z] = at(0, 4); S.splash(x, w, z, Math.min(1.8, c.hit * 0.3), c.vx * 0.3, c.vz * 0.3); }
  }
  // going down: air and steam break the surface over it
  sinks(c, dt, far) {
    if (this.wet === null || far > 200) return; const deep = this.wet - this.group.position.y; if (deep < 0.25) return; this.under += dt; if (this.under > 22) return; this.jet += dt * 34 * (1 - this.under / 22); const { s, k } = this.nose, S = this.world.spray; while (this.jet > 1) { this.jet--; const l = rnd(-1.6, 1.6), d = rnd(-6, 5), x = c.x + k * l + s * d, z = c.z - s * l + k * d, up = rnd(0.8, 2); S.add(x, this.wet + 0.02, z, rnd(-0.5, 0.5), up, rnd(-0.5, 0.5), up / 4.9 + 0.1, rnd(0.008, 0.03), 0); if (Math.random() < 0.2) S.add(x, this.wet + 0.15, z, rnd(-0.3, 0.3), rnd(0.4, 1.2), rnd(-0.3, 0.3), rnd(0.8, 1.4), rnd(0.5, 1.1), 1); if (Math.random() < 0.04) S.ring(x, z, 0.5); }
  }
  // its two searchlights ahead and the small lamps a boat carries at night: red to the left, green to the right, white on the mast and astern
  glare(S, eye) {
    if (this.burnt || this.secret || this.shut || !this.c?.seats[0]) return; const night = SHADE.night.value; if (night < 0.15) return; const d = v2.set(0, 0, 1).applyQuaternion(this.group.quaternion);
    this.lamps.forEach((b, i) => { if (this.c.brokenLights & (1 << i)) return; b.getWorldPosition(v1); const ex = eye.x - v1.x, ey = eye.y - v1.y, ez = eye.z - v1.z, l = Math.hypot(ex, ey, ez) || 1, k = Math.max(0, (ex * d.x + ey * d.y + ez * d.z) / l) ** 3 * night; if (k < 0.02) return; S.puff(v1.x + d.x * 0.06, v1.y, v1.z + d.z * 0.06, 0.1, 6 * k, 5.4 * k, 4.4 * k); S.puff(v1.x + d.x * 0.1, v1.y, v1.z + d.z * 0.1, 0.38 + l * 0.013, 0.7 * k, 0.62 * k, 0.5 * k, 0, 0, 1); });
    for (const [n, r, g, b] of this.A.marks || [['nav_l', 2.4, 0.12, 0.08], ['nav_r', 0.1, 2, 0.5], ['mast', 1.8, 1.7, 1.5], ['tail_l', 1.2, 1.1, 0.9], ['tail_r', 1.2, 1.1, 0.9]]) { const p = this.bones[`light_${n}`].getWorldPosition(v1), l = p.distanceTo(eye), ahead = ((eye.x - p.x) * d.x + (eye.z - p.z) * d.z) / (l || 1), k = night * (n[0] === 'n' ? clamp(ahead * 2 + 0.9, 0, 1) : n[0] === 't' ? clamp(-ahead * 2 + 0.4, 0, 1) : 1); if (k > 0.03) S.puff(p.x, p.y, p.z, 0.05 + l * 0.002, r * k, g * k, b * k); }
  }
  dispose() { this.wreck.hide(); this.wake.dispose(); this.world.motors.remove(this.group); }
}
