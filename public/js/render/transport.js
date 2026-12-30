// The transport helicopter, drawn: the workbench's model in four levels of detail, posed from its state (shared/transport.js). It
// is the attack helicopter's picture (heli.js) with two large rotors, side doors that slide, a ramp, the lamps that say when to
// jump, the guns in the windows and a hold one can walk about in.
import * as THREE from 'three';
import { headingOf } from '/shared/heli.js';
import { END, HOLD, HUNG, KIND, below, PIVOT, RISES, ROPE, ROPES, SAFE, SIDE, STEP, floorAt, onRope, rampSlope, slidOpen } from '/shared/transport.js';
import { groundAt } from '/shared/sim.js';
import { lit } from './light.js';
import { clamp, wrapAngle } from '/fieldkit/core/math.js';
import { HeliView, loadFlyer } from './heli.js';
import { seated } from './seats.js';

const DIR = '/assets/vehicles/transport_heli_generic/', F = HOLD.floor, TOP = F + HOLD.tall, rad = Math.PI / 180, SLIDE = 2.42, REST = Math.atan(RISES);
// where the wreck burns and how large; next: from how far off each simpler model does; ball: a ball round all of it
const WRECK = { dir: '/assets/vehicles/transport_heli_generic_wreck/', next: [22, 60], reach: 13, mid: [0, 2.6, -1.8], fires: { hold: 1.35, fuel: 0.95, cockpit: 0.7, front_rotor: 0.45, tail_break: 0.6 } };
const MADE = { dir: DIR, wreck: WRECK, next: [20, 60, 160], ball: [0, 3, -1.4, 13.8], farthest: 170 };
// The workbench's own seat check (vehicle.json, "seating"), as seats.js reads it: [ahead, up, left]. The gunner's from the point on
// the floor under his gun, ahead being where it points, since he turns round it with the gun
const PILOT = { at: [6.2, 1.5, 0.48], pelvis: -17, spine: [-13, -8, -4, 2, 2], shoulders: 12, legs: { r: { heel: [6.93, 1, 0.38], up: 28, out: 0.1 }, l: { heel: [6.93, 1, 0.58], up: 28, out: 0.1 } }, hands: { r: { palm: [6.553, 1.63, 0.442], fingers: [1, 0, 0.25], thumb: [-0.1, 1, 0], curl: [60, 105, 130] }, l: { palm: [6.27, 1.425, 0.77], fingers: [1, -0.25, 0], thumb: [0, 0, -1], curl: [62, 105, 115] } } };
const GRIP = [-0.375, 0.005, 0.067], GUNNER = { at: [-0.8, 0.58, 0], pelvis: -4, spine: [0, 4, 8, 6, 2], shoulders: 10, legs: { l: { heel: [-0.62, 0, 0.14], up: 0 }, r: { heel: [-1.06, 0, -0.16], up: 0, yaw: 20 } }, hands: { l: { palm: [GRIP[0], PIVOT[1] - F + GRIP[1], GRIP[2]], fingers: [1, 0.7, -0.25], thumb: [-0.7, 1, 0], curl: [60, 105, 130] }, r: { palm: [GRIP[0], PIVOT[1] - F + GRIP[1], -GRIP[2]], fingers: [1, 0.7, 0.25], thumb: [-0.7, 1, 0], curl: [60, 105, 130] } } };

export async function loadTransport(renderer, soldier) { const g = new THREE.Group(), gunner = seated(soldier, g, 'gunner', GUNNER); return loadFlyer(renderer, MADE, () => [seated(soldier, g, 'pilot', PILOT), gunner, gunner]); }
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), q1 = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0), UP = new THREE.Vector3(0, 1, 0), RED = [1, 0.06, 0.03], GREEN = [0.06, 1, 0.2];
// The ropes, made in code until there is a model: straight while somebody is on one, thrown out and hauled in, in a loose coil where
// one lies on the ground. All four of a helicopter are one draw call
const LINKS = 26, COIL = 9, FULL = END + HUNG + 0.5; let twist = null;
const cord = () => (twist ??= { g: new THREE.CylinderGeometry(1, 1, 1, 6, 1, true).translate(0, 0.5, 0), m: lit(new THREE.MeshStandardMaterial({ color: 0x3f3a2c, roughness: 0.95 }), { rim: true }) });
const m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), s1 = new THREE.Vector3(), q2 = new THREE.Quaternion();
export class TransportView extends HeliView {
  constructor(A, world, physics = null) {
    super(A, world, physics); this.kind = KIND; this.go = false; this.out = [0, 0, 0, 0]; this.ropes = new THREE.InstancedMesh(cord().g, cord().m, 4 * (LINKS + COIL)); this.ropes.count = 0; this.ropes.visible = false; this.ropes.frustumCulled = false; this.ropes.castShadow = true; this.group.add(this.ropes); this.ear = new THREE.Vector3(); this.guns = ['l', 'r'].map((n, i) => ({ n, k: i ? -1 : 1, yaw: (i ? -1 : 1) * Math.PI / 2, pitch: -0.25, kick: 0 }));
  }
  hide() {}
  line(c, dt, eye) {
    const R = this.ropes; let n = 0; if (!c.hung && !this.out.some(Boolean)) { R.visible = false; return; } this.group.updateMatrixWorld(true); m2.copy(this.group.matrixWorld).invert(); const map = this.world.map;
    const link = (a, b, r) => { s1.set(r, v2.copy(b).sub(a).length() + r * 0.5, r); R.setMatrixAt(n++, m1.compose(a, q2.setFromUnitVectors(UP, v2.normalize()), s1).premultiply(m2)); }, a = new THREE.Vector3(), b = new THREE.Vector3();
    ROPES.forEach(([x, , z], k) => {
      const on = (c.hung || 0) >> k & 1; let L = (this.out[k] = clamp(this.out[k] + (on ? 26 : -11) * dt, 0, FULL)); if (!L) return; const top = onRope(c, x, z, 0), end = onRope(c, x, z, L), low = groundAt(map, end[0], end[2], end[1] + 3) + 0.03, lies = end[1] < low; if (lies) L *= clamp((top[1] - low) / (top[1] - end[1]), 0, 1);
      const free = on ? 0.05 : 0.3, t = performance.now() / 1000, at = (o, j) => { const f = j / LINKS, p = onRope(c, x, z, L * f), w = free * f * f; return o.set(p[0] + Math.sin(t * 2.1 + f * 5 + k) * w, p[1], p[2] + Math.cos(t * 1.7 + f * 4 + k * 2) * w); };
      at(a, 0); for (let j = 1; j <= LINKS; j++) { at(b, j); link(a, b, Math.max(0.019, a.distanceTo(eye) * 0.0006)); a.copy(b); }
      if (lies) for (let j = 1; j <= COIL; j++) { const r = 0.12 + j * 0.03, u = j * 1.25 + k; b.set(end[0] + Math.cos(u) * r, low + 0.01 * (j & 1), end[2] + Math.sin(u) * r); link(a, b, 0.019); a.copy(b); }
    });
    R.count = n; R.visible = n > 0; R.instanceMatrix.needsUpdate = true;
  }
  update(c, dt, eye, off) { super.update(c, dt, eye, off); if (this.burnt) this.ropes.visible = false; else this.line(c, dt, eye); }
  dispose() { super.dispose(); this.ropes.dispose(); }
  busy(c) { return c.hung || this.out.some(Boolean) || c.seats[1] || c.seats[2] || c.ramp !== this.was?.ramp || c.slid !== this.was?.slid || this.guns.some((g) => g.kick > 0.01); }
  // what moves on it besides the rotors
  parts(c, dt, spin, ahead) {
    this.was = { ramp: c.ramp, slid: c.slid }; this.of('ramp').bone.quaternion.copy(this.of('ramp').quat).multiply(q1.setFromAxisAngle(X, Math.atan(rampSlope(c)) - REST));
    for (const n of ['door_l', 'door_r']) { const d = this.of(n), k = c.slid * c.slid * (3 - 2 * c.slid); d.bone.position.copy(d.pos); d.bone.position.z -= SLIDE * k; }
    for (const g of this.guns) { g.kick *= Math.exp(-dt * 24); if (!c.seats[g.k > 0 ? 1 : 2]) { const e = Math.min(1, dt * 3); g.yaw += (g.k * Math.PI / 2 - g.yaw) * e; g.pitch += (-0.25 - g.pitch) * e; } this.point(g); }
    this.hang = (this.hang ?? 0) + ((c.down ? 0.25 * (1 - spin) : -1) - (this.hang ?? 0)) * (1 - Math.exp(-dt * 7)); if (c.down) this.roll += ahead * dt; const G = this.def.gear, h = this.hang * (this.hang > 0 ? G.bump : G.droop);
    for (const w of this.def.wheels) { const a = this.of(w.arm), r = this.of(w.wheel); if (w.caster) { a.bone.position.copy(a.pos); a.bone.position.y += h; } else a.bone.quaternion.copy(a.quat).multiply(q1.setFromAxisAngle(X, Math.asin(h / Math.abs(w.centre[2] - this.arm(w.arm))))); r.bone.quaternion.copy(r.quat).multiply(q1.setFromAxisAngle(X, this.roll / w.radius)); }
  }
  arm(n) { return (this.arms ??= {})[n] ??= this.group.worldToLocal(this.bones[n].getWorldPosition(new THREE.Vector3())).z; }   // (how far ahead its leg is hinged)
  point(g) { this.joint(`gun_${g.n}_yaw`, wrapAngle(g.yaw - g.k * Math.PI / 2) / rad); this.joint(`gun_${g.n}_pitch`, g.k * g.pitch / rad); const b = this.of(`gun_${g.n}_pitch`); b.bone.position.copy(b.pos); b.bone.position.x -= g.k * 0.035 * g.kick; }
  // who sits in it: a gunner turns his gun with his eyes, and half kneels behind it. G: his body, already put in the helicopter's place
  man(s, G) {
    const g = this.guns[s.seat - 1]; if (!g || this.burnt) return; g.yaw = wrapAngle(s.aimYaw - headingOf(this.c)); g.pitch = s.aimPitch; this.point(g);
    G.position.set(PIVOT[0] * g.k, F, PIVOT[2]).applyQuaternion(this.group.quaternion).add(this.group.position); G.quaternion.copy(this.group.quaternion).multiply(q1.setFromAxisAngle(UP, g.yaw));
  }
  // where a gunner's hand goes: the grips, however the gun is tipped
  hand(q, v, seat) { const g = this.guns[seat - 1], b = this.bones[`gun_${g.n}_pitch`]; b.updateWorldMatrix(true, false); return b.localToWorld(v.set(GRIP[0] * g.k, GRIP[1], (q === 'l' ? -1 : 1) * g.k * GRIP[2])); }
  // someone on his feet in the hold, and how far the camera can go back in it: as in the plane (plane.js)
  hold(o, x, z, yaw, hang = 0, armed = 0) {
    if (hang > 0) { const [X, Y, Z] = onRope(this.c, x, z, below({ hang })), [a, b, d] = onRope(this.c, x, z, 0); q2.setFromUnitVectors(UP, v1.set(a - X, b - Y, d - Z).normalize()); o.quaternion.setFromAxisAngle(UP, yaw).premultiply(q2); o.position.set(X, Y, Z).add(v2.set(-0.24 * armed, 0, -0.21 + 0.09 * armed).applyQuaternion(o.quaternion)); return; }   // (the rope goes down before his chest; with his gun up, past his left side)
    this.group.updateMatrixWorld(); o.position.set(x, floorAt(this.c, z), z).applyMatrix4(this.group.matrixWorld); o.quaternion.copy(this.group.quaternion).multiply(q1.setFromAxisAngle(UP, yaw - headingOf(this.c))); }
  // does a line from a along b go out by an open side door (or begin on its sill)
  by(a, b) { if (!slidOpen(this.c)) return false; const k = Math.abs(a.x) > 1.24 ? 0 : Math.abs(b.x) < 0.05 ? 9 : (Math.sign(b.x) * 1.35 - a.x) / b.x, z = a.z + b.z * k, y = a.y + b.y * k; return z > SIDE.from + 0.15 && z < SIDE.to - 0.15 && y < HOLD.floor + 1.85; }
  room(from, dir, most) { const a = this.group.worldToLocal(from.clone()), b = this.group.worldToLocal(from.clone().add(dir)).sub(a), out = this.c.ramp > 0.5, W = this.by(a, b) ? 6 : 1.24; let t = most; for (const [p, d, lo, hi] of [[a.x, b.x, -W, W], [a.y, b.y, floorAt(this.c, Math.max(HOLD.edge, a.z)) + 0.2, TOP - 0.1], [a.z, b.z, out ? -40 : HOLD.hinge + 0.1, HOLD.front + 0.1]]) if (Math.abs(d) > 1e-4) t = Math.min(t, ((d > 0 ? hi : lo) - p) / d); return Math.max(0.2, t); }
  // (the gun nearest to the shot jumps)
  muzzle(slot, v, b) { if (this.burnt || !b) return null; let best = null, l = 9; for (const g of this.guns) { const p = this.bones[`socket_muzzle_${g.n}`].getWorldPosition(v1), d = p.distanceTo(b); if (d < l) { l = d; best = g; v2.copy(p); } } if (best) best.kick = 1; return best ? v.copy(v2) : v.set(b.x, b.y, b.z); }
  fired() {}
  // the lamps by the ramp and the side doors, lit in the air while there is a way out: green when one can go, by the same rule as
  // in the hold (walk in transport.js). A little slow to change, so they don't flicker near the height
  glare(S, eye) {
    super.glare(S, eye); const c = this.c; if (this.burnt || this.secret || c.down || !(c.open || c.sides)) return; const far = this.group.position.distanceTo(eye); if (far > 160) return; const up = this.high; if (up > SAFE + 1) this.go = true; else if (up < SAFE - 1) this.go = false; const go = this.go || up < STEP, rope = go || up <= ROPE + 1;   // (green at the side doors, too, where the ropes reach the ground)
    for (const [shines, name, on] of [[c.open, 'light_ramp_', go], [c.sides, 'light_side_', rope, '_l'], [c.sides, 'light_side_', rope, '_r']].map(([a, m, o, q = '']) => [a, m + (o ? 'green' : 'red') + q, o])) { if (!shines) continue; const [r, g, b] = on ? GREEN : RED; this.bones[name].getWorldPosition(v1); const l = v1.distanceTo(eye); S.puff(v1.x, v1.y, v1.z, 0.05 + l * 0.0012, r * 6, g * 6, b * 6); S.puff(v1.x, v1.y, v1.z, 0.18 + l * 0.004, r * 0.7, g * 0.7, b * 0.7, 0, 0, 1); }
  }
}
