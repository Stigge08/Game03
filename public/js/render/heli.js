// The attack helicopter, drawn: its four levels of detail on one skeleton, posed from its state (shared/heli.js): the rotors,
// first as blades and then as a blur, the gun that follows the gunner's eyes, wheels, canopies, lamps, and the dust it blows up.
// Follows the workbench's reference player (its workbench/src/vehicle/fly.ts). To the rest of the game it is a vehicle like the
// car's picture (car.js) and answers to the same calls.
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { toWorld } from '/shared/car.js';
import { HELI, NOSE } from '/shared/heli.js';
import { groundAt } from '/shared/sim.js';
import { waterAt } from '/shared/terrain.js';
import { glass } from './car.js';
import { json, models } from './load.js';
import { SHADE, lit } from './light.js';
import { vehicle } from './detail.js';
import { Q } from './quality.js';
import { seated } from './seats.js';
import { SHADOW_ONLY } from './world.js';
import { Wreck, loadWreck } from './wreck.js';

const DIR = '/assets/vehicles/attack_heli_generic/', SHADOW = 2, rad = Math.PI / 180, TAU = Math.PI * 2, NONE = 1e-4;
const X = new THREE.Vector3(1, 0, 0), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), E = new THREE.Euler(), rnd = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), smooth = (v, a, b) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const swap = ([x, y, z]) => [z, y, x];   // (the package counts left, up, ahead; seats.js ahead, up, left)
// where the wreck burns, how large, and how its parts fly: heavy ones hardly, blades far
const WRECK = { dir: '/assets/vehicles/attack_heli_generic_wreck/', next: [17, 50], reach: 8.6, mid: [0, 2, -1.2], fires: { engine_left: 1.25, engine_right: 0.8, fuel: 0.75, cockpit: 0.6, tail_break: 0.4 } };

// how each kind of helicopter is drawn. next: from how far off each simpler model does; ball: one round all of it (x, y, z, how wide); farthest: to where it throws a shadow
const MADE = { dir: DIR, wreck: WRECK, next: [17, 50, 150], ball: [0, 2.1, -1, 8.7], farthest: 140 };
export const loadHeli = (renderer, soldier) => loadFlyer(renderer, MADE, (m, model) => ['pilot', 'gunner'].map((n) => seated(soldier, model, n, posed(m, model, n))));
// (the seat's pose as the package tells it)
function posed(m, model, name) {
  const { pose: p } = m.vehicle.seats.find((s) => s.name === name), at = (n) => { model.updateMatrixWorld(true); return swap(model.worldToLocal(model.getObjectByName(n).getWorldPosition(new THREE.Vector3())).toArray()); };
  const hand = (h) => ({ palm: at(h.node), fingers: swap(h.fingers), thumb: swap(h.thumb), curl: h.curlDeg }), leg = (f) => ({ heel: at(f.node), up: f.toesUpDeg }); return { pelvis: p.pelvisDeg, spine: p.spineDeg, shoulders: p.shouldersFwdDeg, legs: { r: leg(p.footR), l: leg(p.footL) }, hands: { r: hand(p.handR), l: hand(p.handL) } };
}
// (under a roof only some of the sky's light comes in)
const indoors = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= .55; reflectedLight.indirectSpecular *= .3;'); };
export async function loadFlyer(renderer, made, poses) {
  const m = await json(made.dir + 'manifest.json'), L = models(renderer), [wreck, lods] = await Promise.all([loadWreck(renderer, made.wreck), Promise.all(m.files.lods.map((l) => L.loadAsync(made.dir + l.file)))]);
  for (const l of lods) l.scene.traverse((o) => { if (!o.isMesh) return; const q = o.material; if (/blur/.test(q.name)) { q.depthWrite = false; q.transparent = true; q.side = THREE.DoubleSide; lit(q, { tag: 'rotor' }); } else if (/glass/.test(q.name)) { glass(q); if (!/_in$/.test(q.name)) q.opacity = 0.62; } else { const within = /_int$/.test(q.name); q.side = THREE.FrontSide; if (q.map) q.map.anisotropy = 4; if (within) q.onBeforeCompile = indoors; lit(q, { rim: !within, tag: within ? 'hold' : 'car' }); } });
  return { m, made, wreck, lods: lods.map((l) => l.scene), poses: poses(m, lods[0].scene) };
}
// what of it is painted metal, outside or in: its other materials are glass and the blur of the rotors
const solid = (o) => !/glass|blur/.test(o.material.name), outer = (o) => solid(o) && !/_int$/.test(o.material.name);
const DOORS = ['canopy_pilot', 'canopy_gunner'];
export class HeliView {
  constructor(A, world, physics = null) {
    this.kind = 1; this.A = A; this.world = world; const D = (this.def = A.m.vehicle), g = (this.group = clone(A.lods[0])), bones = (this.bones = {}); g.traverse((o) => { bones[o.name] ??= o; }); this.levels = [[], [], [], []]; this.shade = []; this.burnt = false; this.wreck = new Wreck(A.wreck, world, physics); this.discs = [];
    g.traverse((o) => { if (o.isMesh) this.levels[0].push(o); }); const home = this.levels[0][0].parent, add = (from, material) => { const o = new THREE.SkinnedMesh(from.geometry, material || from.material); o.position.copy(from.position); o.quaternion.copy(from.quaternion); o.scale.copy(from.scale); home.add(o); o.bind(new THREE.Skeleton(from.skeleton.bones.map((b) => bones[b.name]), from.skeleton.boneInverses), from.bindMatrix); return o; };
    for (const l of [1, 2, 3]) A.lods[l].traverse((o) => { if (o.isSkinnedMesh) this.levels[l].push(add(o)); }); for (const o of this.levels[SHADOW].slice()) if (outer(o)) { const s = add(o, SHADOW_ONLY); s.castShadow = true; this.shade.push(s); }
    for (const l of this.levels) for (const o of l) { const n = o.material.name; o.receiveShadow = solid(o); if (/blur/.test(n)) { this.disc ??= {}; const own = (this.disc[this.levels.indexOf(l)] = this.faded(o.material)); o.material = own; o.renderOrder = 5; this.discs.push(o); } else if (!o.receiveShadow) o.renderOrder = /_in$/.test(n) ? 3 : 4; }
    g.updateMatrixWorld(true); for (const o of [...this.levels.flat(), ...this.shade]) { o.boundingSphere = new THREE.Sphere(new THREE.Vector3(...A.made.ball), A.made.ball[3]).applyMatrix4(o.matrixWorld.clone().invert()); o.frustumCulled = true; }
    this.rest = new Map(); const at = (n) => bones[n].getWorldPosition(new THREE.Vector3()); this.links = D.links.map((l) => { const r = this.of(l.bone); return { r, target: bones[l.target], dir: r.bone.parent.worldToLocal(at(l.target)).sub(r.pos).normalize() }; });
    // (a blade's tip is raised about the level line square to it)
    this.rotors = D.rotors.map((r) => ({ d: r, axis: new THREE.Vector3(...r.axis), at: 0, blades: r.blades.map((n) => { const b = this.of(n); return { b, flat: new THREE.Vector3(0, 1, 0).applyQuaternion(b.quat).cross(new THREE.Vector3(...r.axis)).normalize() }; }) }));
    this.lamps = [bones.light_landing, bones.light_landing]; this.nav = [['light_nav_l', [1, 0.05, 0.03]], ['light_nav_r', [0.05, 0.9, 0.2]], ['light_nav_tail', [0.9, 0.95, 1]]].map(([n, c]) => ({ b: bones[n], c }));
    this.doors = [0, 0]; this.open = [0, 0]; this.roll = 0; this.kick = 0; this.seats = null; this.quiet = 0; this.lod = -1; this.speed = 0; this.skid = 0; this.blown = 0; this.high = 99; this.shut = false; world.motors.add(g);
  }
  faded(m) { const q = m.clone(); q.userData = {}; q.onBeforeCompile = () => {}; lit(q, { tag: 'rotor' }); return q; }   // (how solid the disc looks is each helicopter's own)
  of(n) { let r = this.rest.get(n); if (!r) { const bone = this.bones[n]; this.rest.set(n, (r = { bone, pos: bone.position.clone(), quat: bone.quaternion.clone() })); } return r; }
  joint(n, deg) { const j = this.def.joints.find((q) => q.bone === n), r = this.of(n); r.bone.quaternion.copy(r.quat).multiply(q1.setFromAxisAngle(v1.fromArray(j.axis), clamp(deg, j.minDeg, j.maxDeg) * rad)); }
  mute() {} lead() {}
  // (while the picture is taken from the sight under the nose: the gun and the nose itself would fill it)
  hide(on) { if (on === this.shut) return; this.shut = on; this.lod = -1; }
  update(c, dt, eye, off = null) {
    const g = this.group, [x, y, z] = toWorld(c, [0, 0, 0]); g.position.set(x + (off?.[0] || 0), y + (off?.[1] || 0), z + (off?.[2] || 0)); g.quaternion.set(c.qx, c.qy, c.qz, c.qw).normalize(); this.c = c; this.shown = c.hp;
    this.char((c.hp ?? 100) <= 0, eye); if (this.burnt) { this.speed = 0; this.high = 99; this.wreck.update(g, dt, eye); return; }
    const away = g.position.distanceTo(eye), NEXT = this.A.made.next; let l = 0; while (l < NEXT.length && away * Q.soldiers > NEXT[l] * (l < this.lod ? 0.93 : 1)) l++; l = vehicle(this, l, away); const spin = c.rev, blur = spin > 0.55; if (l !== this.lod) { this.lod = l; this.levels.forEach((q, i) => { for (const o of q) o.visible = i === l && !this.shut; }); } for (const o of this.discs) o.visible = !this.shut && blur && this.levels[l].includes(o); for (const o of this.shade) o.visible = away < this.A.made.farthest;
    this.speed = Math.hypot(c.vx, c.vz);
    this.quiet = spin > 0 || !c.down || this.busy(c) ? 0 : this.quiet + dt; if (this.quiet > 1) return;   // (standing with its rotor still)
    const f = v2.set(0, 0, 1).applyQuaternion(g.quaternion), ahead = f.x * c.vx + f.y * c.vy + f.z * c.vz, pull = clamp(0.35 + c.vy * 0.05, 0.2, 1); this.fade = clamp((spin - 0.55) / 0.3, 0, 1); if (this.disc[l]) this.disc[l].opacity = this.fade;
    // the rotors: blades that droop at rest and rise as they carry, above half speed the blurred disc
    for (const r of this.rotors) {
      const D = r.d; r.at = (r.at + dt * spin * spin * D.rpm / 60 * TAU) % TAU; const o = this.of(D.bone), bend = D.coneDeg === undefined ? 0 : -D.droopDeg + (D.coneDeg * pull + D.droopDeg) * spin * spin; o.bone.quaternion.copy(o.quat).multiply(q1.setFromAxisAngle(r.axis, r.at));
      for (const { b, flat } of r.blades) { b.bone.scale.setScalar(blur ? NONE : 1); if (bend && !blur) b.bone.quaternion.copy(q1.setFromAxisAngle(flat, bend * rad)).multiply(b.quat); } this.of(D.blur).bone.scale.setScalar(blur ? 1 : NONE);
      if (D.tilt) { const t = this.of(D.tilt), side = f.x * c.vz - f.z * c.vx; t.bone.quaternion.copy(t.quat).multiply(q1.setFromEuler(E.set(clamp(ahead * 0.002 + (c.wx || 0) * -0.12, -0.1, 0.1) * spin, 0, clamp(side * 0.004, -0.1, 0.1) * spin))); }
    }
    this.parts(c, dt, spin, ahead); if (l < 2 && this.links.length) { g.updateMatrixWorld(true); for (const k of this.links) { k.r.bone.parent.worldToLocal(k.target.getWorldPosition(v1)).sub(k.r.pos).normalize(); k.r.bone.quaternion.copy(q1.setFromUnitVectors(k.dir, v1)).multiply(k.r.quat); } }
  }
  // does something on it move though it stands? (a canopy opens for whoever gets in or out)
  busy(c) { if (this.seats) for (const i of [0, 1]) if (!c.seats[i] !== !this.seats[i] && c.down) this.doors[i] = 1.5; this.seats = [...c.seats]; return this.doors.some(Boolean) || c.seats[1]; }
  // what moves on it besides the rotors. ahead: its speed that way
  parts(c, dt, spin, ahead) {
    this.joint('gun_yaw', c.gy / rad); this.joint('sensor_yaw', c.gy / rad); this.joint('gun_pitch', -c.gp / rad); this.joint('sensor_pitch', -c.gp / rad); this.kick *= Math.exp(-dt * 22); const G = this.of('gun_barrel'); G.bone.position.copy(G.pos); G.bone.position.z -= 0.07 * this.kick;
    // the canopies, wheels and their legs: they hang in the air and carry it on the ground
    for (const i of [0, 1]) { this.doors[i] = Math.max(0, this.doors[i] - dt); const to = this.doors[i] > 0.75 ? 78 : 0; this.open[i] += clamp(to - this.open[i], -150 * dt, 190 * dt); this.joint(DOORS[i], this.open[i]); }
    this.hang = (this.hang ?? 0) + ((c.down ? 0.25 * (1 - spin) : -1) - (this.hang ?? 0)) * (1 - Math.exp(-dt * 7)); if (c.down) this.roll += ahead * dt / 0.4;
    for (const w of this.def.wheels) { this.joint(w.arm, this.hang * (this.hang > 0 ? 14.1 : 12.3)); const r = this.of(w.wheel); r.bone.quaternion.copy(r.quat).multiply(q1.setFromAxisAngle(X, this.roll * 0.4 / w.radius)); }
  }
  // where a shot leaves it, for the flash: the barrel's end, or the tube the rocket (b) comes out of. And what it does to the gun
  muzzle(slot, v, b) { if (this.burnt) return null; return slot === NOSE ? this.bones.socket_muzzle.getWorldPosition(v) : b ? v.set(b.x, b.y, b.z) : null; }
  fired(slot) { if (slot === NOSE) this.kick = 1; }
  char(on, eye) { const fresh = this.known; this.known = true; if (on === this.burnt) return; this.burnt = on; this.group.visible = !on; this.quiet = 0; if (on) this.wreck.show(this.group, !!fresh, eye); else { this.wreck.hide(); this.lod = -1; } }
  // where it burns or smokes. Shot down it trails fire and black smoke all the way to the ground
  fire(dt) {
    const c = this.c, hp = c.hp ?? 100; this.since = hp <= 0 ? (this.since || 0) + dt : 0; if (this.burnt) { const all = this.wreck.burning(this.since, dt); this.hot = all[0]; return all; } if (hp >= 55 && !c.doom) return (this.hot = null);
    const n = c.doom ? 'socket_smoke_tail' : 'socket_smoke_engine_l', p = this.bones[n].getWorldPosition(v1), f = (this.hot ??= { t: 0 }); f.x = p.x; f.y = p.y; f.z = p.z; f.t += dt; f.size = c.doom ? 0.55 : hp < 30 ? 0.35 : 0;
    const F = this.world.fight; if (F && (c.doom || hp < 30) && (this.trail = (this.trail || 0) - dt) < 0) { this.trail = c.doom ? 0.03 : 0.07; const s = rnd(0.03, 0.08); F.bit({ x: p.x + rnd(-0.3, 0.3), y: p.y + rnd(-0.2, 0.3), z: p.z + rnd(-0.3, 0.3), vx: c.vx * 0.2, vy: rnd(0.2, 1), vz: c.vz * 0.2, wind: F.wind(), life: rnd(2, c.doom ? 4.5 : 2.6), size: 0.5, grow: rnd(1, c.doom ? 2.4 : 1.3), c: [s, s, s], a: c.doom ? 0.65 : 0.35, thick: 1, drag: 0.8, lift: 0.3 }); } return f;
  }
  // the wind of its rotor on what is under it: dust, snow, leaves of water, in a ring that runs outwards
  effects(dt, eye) {
    const c = this.c, W = this.world, F = W.fight, p = this.group.position; if (this.burnt || c.rev < 0.45) { this.high = 99; return; } const w = waterAt(W.map, p.x, p.z), floor = Math.max(groundAt(W.map, p.x, p.z, p.y + 1), w ?? -1e9); this.high = p.y - floor; if (this.secret || !F) return;
    const k = c.rev * (1 - smooth(this.high, 3, 17)), far = p.distanceTo(eye); if (k < 0.03 || far > 280) return; this.blown = Math.min(3, this.blown + dt * (far < 90 ? 46 : 22) * k); const damp = SHADE.wet.value > 0.35;
    while (this.blown > 1) {
      this.blown--; const a = rnd(0, TAU), r = rnd(3.5, 7.5) + this.high * 0.3, s = Math.sin(a), q = Math.cos(a), x = p.x + s * r, z = p.z + q * r, on = W.under(x, z), out = rnd(6, 13) * k; if (on === 'water') { const h = waterAt(W.map, x, z); if (Math.random() < 0.3) W.spray.splash(x, h, z, 0.35 + 0.5 * k, s * out * 0.4, q * out * 0.4); F.bit({ x, y: h + 0.15, z, vx: s * out, vy: 0.5, vz: q * out, life: rnd(0.7, 1.3), size: 0.35, grow: 1.5, c: [0.8, 0.84, 0.88], a: 0.16 * k, drag: 1.4 }); continue; }
      const [c3, most] = { grass: [[0.36, 0.31, 0.21], damp ? 0.02 : 0.17], sand: [[0.6, 0.52, 0.38], damp ? 0.08 : 0.4], snow: [[0.9, 0.93, 0.97], 0.5], rock: [[0.5, 0.47, 0.42], damp ? 0.03 : 0.2], mud: [[0.24, 0.19, 0.12], 0.06] }[on] || [[0.36, 0.31, 0.21], 0.12], y = groundAt(W.map, x, z, p.y + 1);
      F.bit({ x, y: y + 0.25, z, vx: s * out - q * 1.6, vy: rnd(0.2, 1.1), vz: q * out + s * 1.6, wind: F.wind(), life: rnd(1, 2.3), size: rnd(0.4, 0.8), grow: rnd(1.4, 2.8), c: c3, a: most * k, drag: 1.3, lift: 0.5 });
      if (far < 60 && Math.random() < 0.35) F.bit({ x, y: y + 0.1, z, vx: s * out * 1.2, vy: rnd(0.6, 2.6), vz: q * out * 1.2, life: rnd(0.5, 1.1), size: rnd(0.012, 0.03), c: on === 'snow' ? [0.9, 0.92, 0.96] : [0.24, 0.25, 0.1], a: 1, kind: 2, fall: 6, drag: 1.1 });
    }
  }
  // the lamp under its nose at night, and the small ones that say where its sides are: they blink with the tail's
  glare(S, eye) {
    if (this.burnt || !this.c.seats[0] || this.shut) return; const night = SHADE.night.value, blink = (SHADE.clock.value * 0.9) % 1 < 0.12 ? 1 : 0; if (this.secret) return;
    for (const { b, c } of this.nav) { const k = (b.name === 'light_nav_tail' ? blink * 1.6 : 0.8) * (0.35 + night); if (!k) continue; b.getWorldPosition(v1); const l = v1.distanceTo(eye); S.puff(v1.x, v1.y, v1.z, 0.05 + l * 0.0014, c[0] * 4 * k, c[1] * 4 * k, c[2] * 4 * k); if (night > 0.2) S.puff(v1.x, v1.y, v1.z, 0.25 + l * 0.006, c[0] * 0.5 * k, c[1] * 0.5 * k, c[2] * 0.5 * k, 0, 0, 1); }
    if (this.c.brokenLights || night < 0.15) return; const d = v2.set(0, 0, 1).applyQuaternion(this.group.quaternion); this.lamps[0].getWorldPosition(v1); const ex = eye.x - v1.x, ey = eye.y - v1.y, ez = eye.z - v1.z, l = Math.hypot(ex, ey, ez) || 1, k = Math.max(0, (ex * d.x + ey * d.y + ez * d.z) / l) ** 3 * night; if (k > 0.02) { S.puff(v1.x + d.x * 0.06, v1.y, v1.z + d.z * 0.06, 0.12, 7 * k, 6.6 * k, 6 * k); S.puff(v1.x + d.x * 0.1, v1.y, v1.z + d.z * 0.1, 0.4 + l * 0.014, 0.8 * k, 0.75 * k, 0.66 * k, 0, 0, 1); }
  }
  dispose() { this.wreck.hide(); this.world.motors.remove(this.group); for (const o of this.discs) o.material.dispose(); }
}
