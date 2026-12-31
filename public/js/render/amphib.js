// The amphibious transport, drawn: the attack boat's picture (boat.js: how it lies on the swell, its wake, jets, roof gun, lamps,
// aerials, how it burns and goes down) with what this one has beside that: four wheels on sprung carriers that steer and are pulled
// up for the water, the ramp in its bow with its two rams, the people in its well, and what its wheels throw up and leave behind.
import * as THREE from 'three';
import { toWorld } from '/shared/car.js';
import { groundAt } from '/shared/sim.js';
import { waterAt } from '/shared/terrain.js';
import { AMPHIB, KIND, SEATS, WELL, WHEELS } from '/shared/amphib.js';
import { json, models } from './load.js';
import { SHADE, lit } from './light.js';
import { glass, without } from './car.js';
import { BoatView } from './boat.js';
import { seated } from './seats.js';
import { loadWreck } from './wreck.js';

const DIR = '/assets/vehicles/amphib_transport_generic/', INSIDE = 70, rad = Math.PI / 180;   // INSIDE: m from which nobody sees the driver in his cab
const WRECK = { dir: '/assets/vehicles/amphib_transport_generic_wreck/', next: [12, 36], reach: 5.6, mid: [0, 1.2, 0], fires: { engine_left: 1.2, engine_right: 1, cab: 0.8, well: 0.8, hit: 0.4, tyre_front_left: 0.4 } };
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), v1 = new THREE.Vector3(), q1 = new THREE.Quaternion();
const rnd = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// How they sit and stand (seats.js; ahead, up, left), from the workbench's check of the seats. The eight in the well sit sideways:
// theirs are measured along the way they look, and `turn` lays the whole pose across the hull
const DRIVER = { pelvis: -20, spine: [-16, -12, -7, 0, 2], legs: { r: { heel: [-0.495, 1.463, 0.46], up: 32, out: 0.05, yaw: 0 }, l: { heel: [-0.63, 1.44, 0.7], up: 4, out: 0.15, yaw: 6 } }, hands: { l: { wheel: 20 }, r: { wheel: 20 } } };
const grip = (k) => ({ elbow: [-0.6, -0.85, 0.33 * k], palm: [-1.322, 3.045, 0.084 * k], fingers: [0.8, 0.25, -0.5 * k], thumb: [-0.2, 1, -0.1 * k], curl: [50, 100, 125] });
const GUNNER = { pelvis: -4, spine: [2, 6, 8, 3, 0], shoulders: 14, legs: { r: { heel: [-1.67, 1.58, -0.15], up: 0, yaw: 8 }, l: { heel: [-1.55, 1.58, 0.15], up: 0, yaw: 8 } }, hands: { r: grip(-1), l: grip(1) } };
// (no two of them sit quite alike: how they lean, where their feet and hands are)
function bench({ at: [x, up, z], face }, i) {
  const l = x > 0 ? z : -z, out = -Math.abs(x), a = Math.sin(i * 2.4), b = Math.cos(i * 1.7), thigh = (k) => ({ palm: [-0.37 + 0.03 * a * k, 1.59, l + 0.13 * k], fingers: [1, -0.12, -0.25 * k], thumb: [-0.2, 0, -k] });
  return { turn: face, at: [out, up, l], pelvis: -8 + 2 * a, spine: [-4 + 3 * b, b, 4 + 2 * a, 4 + 4 * a, 2 - 5 * b], legs: { l: { heel: [-0.27 + 0.05 * a, 0.85, l + 0.13 + 0.02 * b], up: 0, yaw: 6 + 4 * b }, r: { heel: [-0.27 - 0.05 * b, 0.85, l - 0.13 - 0.02 * a], up: 0, yaw: 6 - 4 * a } }, hands: { l: thigh(1), r: thigh(-1) } };
}
export async function loadAmphib(renderer, soldier) {
  const m = await json(DIR + 'manifest.json'), L = models(renderer), [wreck, lods] = await Promise.all([loadWreck(renderer, WRECK), Promise.all(m.files.lods.map((l) => L.loadAsync(DIR + l.file)))]);
  for (const l of lods) l.scene.traverse((o) => { if (!o.isMesh) return; const q = o.material; if (o.isSkinnedMesh) without(o.geometry, o.skeleton.bones.map((b) => /_flat$/.test(b.name))); if (/glass/.test(q.name)) { glass(q); return; } if (q.map) q.map.anisotropy = 4; lit(q, { rim: true, tag: 'car' }); });   // (its tyres never go flat; the backs of its thin plates are seen, so both sides are drawn)
  const car = lods[0].scene, poses = [seated(soldier, car, 'driver', DRIVER), seated(soldier, car, 'gunner', GUNNER), ...SEATS.slice(WELL).map((s, i) => { const P = bench(s, i); return { ...seated(soldier, car, 'passenger', P), turn: P.turn }; })];
  return { m, wreck, lods: lods.map((l) => l.scene), poses, kind: KIND, reach: 5.6, top: AMPHIB.water.top, wake: [0.87, 0.74], ring: 'turret', lamps: ['light_head_l', 'light_head_r'], marks: [['nav_l', 2.4, 0.12, 0.08], ['nav_r', 0.1, 2, 0.5], ['tail_l', 2, 0.09, 0.05], ['tail_r', 2, 0.09, 0.05]] };
}
// The floor of its well lies under the waterline. A lid nobody sees, over the well, keeps the water from being drawn in there: it only
// fills the depth, after all that is solid and before the water
let lid = null;
function lidOf([{ half, profile }]) {
  lid ??= new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, depthWrite: true }); const z = profile.map((p) => p[0]), y = Math.max(...profile.map((p) => p[1])) - 0.03, a = Math.min(...z), b = Math.max(...z) - 0.06, g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-half, y, a, half, y, a, half, y, b, -half, y, b], 3)); g.setIndex([0, 2, 1, 0, 3, 2]); const o = new THREE.Mesh(g, lid); o.renderOrder = 0.5; o.visible = false; return o;
}
const RAMP = { y: 0.79, z: 3.4, long: 1.66, shut: 47.5 * rad, most: 75.4 * rad };   // where it hinges, and how steep it stands when shut
export class AmphibView extends BoatView {
  constructor(A, world, physics) {
    super(A, world, physics); const D = this.def; this.spin = [0, 0, 0, 0]; this.travel = [0, 0, 0, 0]; this.touch = [true, true, true, true]; this.raised = 0; this.grounded = true; this.laid = 0; this.puff = 0; this.lid = lidOf(D.boat.dry); this.group.add(this.lid);
    this.links = D.links.map((l) => { const r = this.of(l.bone), target = this.bones[l.target]; return { r, target, dir: r.bone.parent.worldToLocal(target.getWorldPosition(new THREE.Vector3())).sub(r.pos).normalize() }; });
  }
  hides(seat) { return seat === 0 && this.away > INSIDE; }
  engine(v) { return v.set(0.5, 2.05, -3.3).applyMatrix4(this.group.matrixWorld); }
  update(c, dt, eye, off = null) {
    if (!this.stand(c, dt, eye, off)) { this.lid.visible = false; return; } const { away, lod: l, speed: v } = this, map = this.world.map, w = this.wet, foot = this.group.position.y; if (away > 420) return;
    // its wheels: each on the ground under it, or all pulled up once none of them touches
    let on = 0; WHEELS.forEach(([a, d], i) => { const [x, y, z] = toWorld(c, [a, 0, d]), gap = y - groundAt(map, x, z, y + 0.7); this.touch[i] = gap < 0.17; if (this.touch[i]) on++; const S = this.def.suspension; this.travel[i] += (clamp(-gap, -S.droop, S.bump) - this.travel[i]) * Math.min(1, dt * 22); });
    const was = this.grounded; this.grounded = w === null || w < foot + 0.3 || on > 2; this.raised = clamp(this.raised + (w !== null && !on && c.down && w > foot + 0.8 ? dt : -dt) / 1.4, 0, 1); const up = this.raised * this.raised * (3 - 2 * this.raised);
    if (was && !this.grounded && Math.abs(v) > 3 && away < 160 && !this.secret) for (const a of [-1.3, 1.3]) { const [x, , z] = toWorld(c, [a, 0, v > 0 ? 3.6 : -4.2]); this.world.spray.splash(x, w, z, Math.min(2, Math.abs(v) * 0.17), c.vx * 0.4, c.vz * 0.4); }
    const steer = c.steer || 0; this.def.wheels.forEach((q, i) => {
      const r = this.of(q.carrier); r.bone.position.y = r.pos.y + this.travel[i] * (1 - up) + this.def.suspension.retract * up; const at = this.touch[i] ? (c.hand && Math.abs(v) < 6 ? 0 : v) : (this.pace4 || 0) * (1 - up); this.spin[i] = (this.spin[i] + at / q.radius * dt) % (Math.PI * 2); this.turn(q.upright, Y, steer * q.steerSign); this.turn(q.wheel, X, this.spin[i]);
    }); this.pace4 = v;
    // the jets go with the wheels, and their scoops come down for going astern
    const astern = !this.grounded && c.seats[0] && (c.hand || (v < -0.15 && v < (this.v0 ?? 0) + 0.02)) ? 1 : 0; this.v0 = v; this.scoop += clamp(astern - this.scoop, -dt * 2.2, dt * 2.2); this.nozzle += (clamp(steer * 25 / 16, -0.436, 0.436) - this.nozzle) * Math.min(1, dt * 14); for (const s of ['l', 'r']) { this.turn(`jet_${s}`, Y, -this.nozzle); this.turn(`jet_${s}_bucket`, X, -70 * rad * this.scoop); } this.turn('steering_wheel', Y, steer * 5);
    this.lower(c, map); this.lid.visible = (c.ramp || 0) < 0.4 && w !== null && w > foot + 0.6;
    if (!c.seats[1]) { const k = Math.exp(-dt * 3); this.mg[0] *= k; this.mg[1] *= k; this.turn('turret', Y, this.mg[0]); this.turn('mg_pitch', X, -this.mg[1]); }
    if (l > 1) return; const rain = SHADE.wet.value > 0.5 && c.seats[0] ? 0.5 - 0.5 * Math.cos(SHADE.clock.value * 4.4) : 0; this.turn('wiper_l', Y, -70 * rad * rain); this.turn('wiper_r', Y, 70 * rad * rain); this.swing(c, dt);
  }
  // the ramp comes down until it lies on what is ahead of it; the rams point at each other
  lower(c, map) {
    const k = c.ramp || 0; let a = 0; if (k > 0.001) { const [x, y, z] = toWorld(c, [0, 0, RAMP.z + RAMP.long * 0.9]), g = groundAt(map, x, z, y + 1.2) - y, most = RAMP.shut - Math.asin(clamp((g + 0.02 - RAMP.y) / RAMP.long, -1, Math.sin(RAMP.shut))); a = Math.min(RAMP.most, Math.max(0.1, most)) * k * k * (3 - 2 * k); a = Math.min(a, RAMP.most); }
    this.turn('ramp', X, a); if (this.lod > 1 || a === this.lain) return; this.lain = a; this.group.updateMatrixWorld(true); for (const q of this.links) { q.r.bone.parent.worldToLocal(q.target.getWorldPosition(v1)).sub(q.r.pos).normalize(); q.r.bone.quaternion.copy(q1.setFromUnitVectors(q.dir, v1)).multiply(q.r.quat); }
  }
  // on land: tracks, dust and mud, and water thrown up where it wades
  effects(dt, eye) {
    super.effects(dt, eye); const c = this.c, W = this.world, F = W.fight, v = c ? Math.hypot(c.vx, c.vz) : 0, far = this.away; if (!c || this.secret || this.burnt || !F || v < 0.5 || far > 220) return; this.laid += v * dt; this.puff -= v * dt; const mark = this.laid > 0.16, puff = this.puff < 0; if (mark) this.laid = 0; if (puff) this.puff = 0.9; if (!mark && !puff) return;
    WHEELS.forEach(([a, d], i) => {
      if (!this.touch[i]) return; const [x, y, z] = toWorld(c, [a, 0, d]), on = W.under(x, z); if (mark && far < 60 && on !== 'water') for (const s of [-0.12, 0.12]) W.land.tracks?.add(x + Math.cos(this.was) * s, z - Math.sin(this.was) * s, 0, 1, 1); if (!puff) return;
      if (on === 'water') { if (v > 1.5) W.spray.splash(x, waterAt(W.map, x, z), z, Math.min(1.8, 0.4 + v * 0.1), c.vx * 0.15, c.vz * 0.15); return; } if (v < 2.5) return; const wet = SHADE.wet.value > 0.35, [tone, k] = { grass: [[0.3, 0.26, 0.18], wet ? 0 : 0.15], sand: [[0.6, 0.52, 0.38], wet ? 0.1 : 0.34], snow: [[0.88, 0.92, 0.97], 0.4], rock: [[0.5, 0.47, 0.42], wet ? 0.05 : 0.26], mud: [[0.2, 0.16, 0.1], 0.1] }[on] || [[0.3, 0.26, 0.18], 0.1], s = k * Math.min(1, v / 10) * (i < 2 ? 0.6 : 1);
      if (s > 0.01) F.bit({ x: x + rnd(-0.2, 0.2), y: y + 0.15, z: z + rnd(-0.2, 0.2), vx: c.vx * 0.25 + rnd(-0.5, 0.5), vy: rnd(0.4, 1.4), vz: c.vz * 0.25 + rnd(-0.5, 0.5), wind: F.wind(), life: rnd(1, 2.4), size: 0.24, grow: rnd(0.8, 1.7) * Math.min(1.4, 0.4 + v * 0.08), c: tone, a: s, drag: 1.6 });
      if (far < 50 && (on === 'mud' || wet)) for (let n = 0; n < 2; n++) F.bit({ x, y: y + 0.1, z, vx: -c.vx * 0.1 + rnd(-1, 1), vy: rnd(1, 3), vz: -c.vz * 0.1 + rnd(-1, 1), life: rnd(0.4, 0.8), size: rnd(0.012, 0.035), c: [0.1, 0.08, 0.05], a: 1, kind: 2, fall: 9.8, drag: 0.4 });
    });
  }
}
