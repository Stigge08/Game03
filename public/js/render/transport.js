// The transport helicopter, drawn: a stand-in of grey blocks to the measures of shared/transport.js, until the workbench has a
// model of it. The hull with its doors, the hold one can stand in, the ramp, the lamps that say when to jump, the guns and the
// rotors. To the rest of the game it is a vehicle like the others (car.js, heli.js) and answers to the same calls.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { headingOf } from '/shared/heli.js';
import { toWorld } from '/shared/car.js';
import { HOLD, KIND, LIFTER, PIVOT, SAFE, floorAt, rampSlope } from '/shared/transport.js';
import { clamp, wrapAngle } from '/fieldkit/core/math.js';
import { HeliView } from './heli.js';
import { lit } from './light.js';
import { Q } from './quality.js';
import { seated } from './seats.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z), lerp = (a, b, t) => a + (b - a) * t, TAU = Math.PI * 2, F = HOLD.floor, TOP = F + HOLD.tall, D0 = HOLD.door - 0.65, D1 = HOLD.door + 0.65;
const join = (list) => { const g = mergeGeometries(list.map((q) => (q.index ? q.toNonIndexed() : q)).map((q) => { for (const k of Object.keys(q.attributes)) if (k !== 'position') q.deleteAttribute(k); return q; })); g.computeVertexNormals(); return g; };
// the hull's outline from below to the top, one side: [x, y]; and how it narrows towards the nose: [z, wide, low, high]
const LINE = [[0, 0.36], [1.05, 0.4], [1.42, 0.66], [1.5, F + 0.12], [1.5, 1.5], [1.5, TOP - 0.02], [1.32, 3.12], [0.95, 3.45], [0, 3.62]];
const NOSE = [[2.6, 1, 0.36, 3.62], [3.5, 0.97, 0.38, 3.5], [4.4, 0.84, 0.46, 3.02], [5.1, 0.6, 0.62, 2.25], [5.55, 0.2, 0.95, 1.55], [5.6, 0.001, 1.2, 1.3]], TAIL = [[HOLD.hinge, 1, 2.72, 3.62], [-4.6, 0.72, 2.76, 3.6], [-6.6, 0.32, 2.84, 3.5], [-9.6, 0.17, 3, 3.44], [-9.65, 0.001, 3.2, 3.25]];
const quad = (P, a, b, c, d) => P.push(...a, ...b, ...c, ...a, ...c, ...d), shape = (P) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); return g; };
const at = (k, i, [z, w, lo, hi]) => [LINE[i][0] * w * k, lo + (LINE[i][1] - 0.36) / 3.26 * (hi - lo), z];
// strips of skin between two rings, for the outline's points from i0 to i1, on both sides
function strips(P, A, B, i0, i1) { for (const k of [1, -1]) for (let i = i0; i < i1; i++) { const a = at(k, i, A), b = at(k, i + 1, A), c = at(k, i + 1, B), d = at(k, i, B); if (k > 0) quad(P, a, b, c, d); else quad(P, a, d, c, b); } }
function hull() {
  const P = [], W = [], ring = (z) => [z, 1, 0.36, 3.62], n = LINE.length - 1; for (const [a, b, door] of [[D1, 2.6], [D0, D1, true], [HOLD.hinge, D0]]) if (door) { strips(P, ring(b), ring(a), 0, 3); strips(P, ring(b), ring(a), 5, n); } else strips(P, ring(b), ring(a), 0, n);
  for (let i = 0; i < NOSE.length - 1; i++) { const [A, B] = [NOSE[i + 1], NOSE[i]]; if (i === 0) { strips(P, A, B, 0, 4); strips(W, A, B, 4, 5); strips(P, A, B, 5, n); } else if (i < 3) { strips(P, A, B, 0, 4); strips(W, A, B, 4, n); } else strips(P, A, B, 0, n); }
  for (let i = 0; i < TAIL.length - 1; i++) strips(P, TAIL[i], TAIL[i + 1], 0, n);
  const cheeks = []; for (const k of [1, -1]) for (const [x, s] of [[1.5, 1], [1.36, -1]]) { const a = [x * k, 0.5, HOLD.hinge], b = [x * k, 2.86, HOLD.hinge], c = [x * k * 0.93, 2.86, -4.9]; if (k * s > 0) cheeks.push(...a, ...b, ...c); else cheeks.push(...a, ...c, ...b); }   // (beside the ramp)
  const fin = [box(0.16, 2.1, 1.1, 0, 4.3, -9.1), box(2.6, 0.1, 0.8, 0.9, 4.9, -9.2)], top = [box(1.7, 0.62, 3.4, 0, 3.85, 0.1), box(0.9, 0.5, 1.6, 0.62, 3.95, 1.6), box(0.9, 0.5, 1.6, -0.62, 3.95, 1.6), box(0.36, 0.6, 0.5, 0, 4.35, 0)], under = [1, -1].map((k) => box(0.42, 0.62, 2.2, 1.58 * k, 0.78, -1.5));
  const wheels = [...LIFTER.gear.slice(0, 2), [0.18, 3.9], [-0.18, 3.9]].map(([x, z], i) => new THREE.CylinderGeometry(i < 2 ? 0.4 : 0.28, i < 2 ? 0.4 : 0.28, 0.24, 14).rotateZ(Math.PI / 2).translate(x, i < 2 ? 0.4 : 0.28, z)); return { skin: join([shape(P), shape(cheeks), ...fin, ...top, ...under]), glass: join([shape(W)]), wheels: join(wheels) };
}
function inside() {   // the lining: floor, walls with the doors left out, ceiling, the wall to the cockpit with its opening, folded seats, a rail overhead
  const L = [], long = HOLD.front + 0.25 - HOLD.hinge, mid = (HOLD.front + 0.25 + HOLD.hinge) / 2; L.push(box(2.74, 0.06, long, 0, F - 0.03, mid), box(2.74, 0.06, long, 0, TOP + 0.03, mid)); for (const k of [1, -1]) {
    for (const [a, b] of [[HOLD.hinge, D0], [D1, 2.6]]) L.push(box(0.06, HOLD.tall, b - a, 1.38 * k, F + HOLD.tall / 2, (a + b) / 2)); for (const z of [D0, D1]) L.push(box(0.16, HOLD.tall, 0.07, 1.42 * k, F + HOLD.tall / 2, z)); L.push(box(0.16, 0.12, 1.3, 1.42 * k, F + 0.06, HOLD.door)); for (let z = -2.6; z < D0 - 0.2; z += 0.62) L.push(box(0.09, 0.44, 0.5, 1.31 * k, F + 0.72, z + 0.2), box(0.07, HOLD.tall, 0.05, 1.33 * k, F + HOLD.tall / 2, z - 0.1)); L.push(box(0.035, 0.035, 4.6, 0.6 * k, TOP - 0.12, -0.3), box(0.8, HOLD.tall, 0.07, 0.97 * k, F + HOLD.tall / 2, 2.6)); }
  L.push(box(1.1, 0.3, 0.07, 0, TOP - 0.15, 2.6)); for (let z = -2.7; z < 2.4; z += 0.45) L.push(box(2.6, 0.012, 0.03, 0, F + 0.004, z)); L.push(box(0.6, 0.12, 0.55, 0.48, 1.02, 3.42), box(0.6, 0.7, 0.12, 0.48, 1.4, 3.16), box(0.6, 0.12, 0.55, -0.48, 1.02, 3.42), box(0.6, 0.7, 0.12, -0.48, 1.4, 3.16), box(1.9, 0.5, 0.3, 0, 1.36, 4.45), box(2.3, 0.06, 2, 0, F, 3.6)); return join(L);
}
const long = 2.55, plate = () => { const L = [box(2.62, 0.09, long, 0, -0.045, -long / 2)]; for (let z = 0.25; z < long; z += 0.34) L.push(box(2.4, 0.025, 0.05, 0, 0.01, -z)); return join(L); };
const gun = () => join([box(0.13, 0.16, 0.62, 0, 0, -0.05), new THREE.CylinderGeometry(0.022, 0.026, 0.8, 10).rotateX(Math.PI / 2).translate(0, 0.02, 0.62), new THREE.CylinderGeometry(0.034, 0.034, 0.12, 10).rotateX(Math.PI / 2).translate(0, 0.02, 1.0), box(0.16, 0.2, 0.26, 0.17, -0.05, 0.02), box(0.24, 0.03, 0.03, 0, 0.04, -0.4), box(0.03, 0.14, 0.03, 0.1, 0.0, -0.42), box(0.03, 0.14, 0.03, -0.1, 0.0, -0.42), box(0.012, 0.07, 0.012, 0, 0.11, 0.9)]), post = () => box(0.06, 0.42, 0.06, 0, -0.26, 0);
const coat = (color, roughness, metalness, tag, more = {}) => lit(new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more }), { tag, rim: tag === 'car' });
// poses, [ahead, up, left] as in seats.js: the pilot by the hold's own measures, the gunner on his own feet, from between them
const PILOT = { at: [3.5, 1.2, 0.48], pelvis: -16, spine: [-10, -8, -4, 0, 2], legs: { l: { heel: [4.12, 0.84, 0.66], up: 14 }, r: { heel: [4.12, 0.84, 0.3], up: 14 } }, hands: { r: { palm: [3.96, 1.34, 0.44], fingers: [0.5, 0.1, 1], thumb: [0, 1, 0], curl: [50, 90, 110] }, l: { palm: [3.72, 1.14, 0.8], fingers: [0.7, -0.2, -1], thumb: [0, 1, 0], curl: [50, 90, 110] } } };
const GUNNER = { at: [-0.08, 0.93, 0], pelvis: 4, spine: [4, 5, 5, 0, -6], shoulders: 14, legs: { l: { heel: [0.14, 0.09, 0.2], up: 0, yaw: 10 }, r: { heel: [-0.3, 0.09, -0.17], up: 0, yaw: 24 } }, hands: { r: { elbow: [-0.3, -1, -0.5], palm: [0.4, 1.14, -0.1], fingers: [0.9, 0.1, 0.35], thumb: [-0.1, 0.8, 0.6], curl: [60, 110, 140] }, l: { elbow: [-0.3, -1, 0.5], palm: [0.4, 1.14, 0.1], fingers: [0.9, 0.1, -0.35], thumb: [-0.1, 0.8, -0.6], curl: [60, 110, 140] } } }, BEHIND = 0.84;

export function loadTransport(soldier) {
  const none = new THREE.Group(), g = seated(soldier, none, 'gunner', GUNNER), outer = coat(0x6a7067, 0.68, 0.12, 'car', { side: THREE.DoubleSide }), inner = coat(0x767d73, 0.86, 0.04, 'hold'), dark = coat(0x2b2e2c, 0.6, 0.35, 'car'), burnt = coat(0x171513, 0.96, 0.1, 'car', { side: THREE.DoubleSide }), glass = coat(0x0d1417, 0.12, 0.4, 'pane', { transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false });
  const blade = join([0, 1, 2, 3, 4].map((k) => new THREE.BoxGeometry(0.42, 0.05, 6.9).translate(0, 0, 3.7).rotateY(k * TAU / 5))), small = join([0, 1, 2, 3].map((k) => new THREE.BoxGeometry(0.05, 1.25, 0.2).translate(0, 0.66, 0).rotateX(k * TAU / 4)));
  return { hull: hull(), inside: inside(), plate: plate(), gun: gun(), post: post(), blade, small, disc: new THREE.CircleGeometry(7.3, 48).rotateX(-Math.PI / 2), lamp: new THREE.SphereGeometry(0.075, 12, 8), outer, inner, dark, burnt, glass, poses: [seated(soldier, none, 'pilot', PILOT), g, g] };
}
const v1 = V(0, 0, 0), v2 = V(0, 0, 0), q1 = new THREE.Quaternion(), UP = V(0, 1, 0), RED = [6, 0.5, 0.25], GREEN = [0.4, 6, 1.1], OFF = [0.03, 0.03, 0.03];
export class TransportView {
  constructor(A, world) {
    this.kind = KIND; this.A = A; this.world = world; const g = (this.group = new THREE.Group()), add = (geo, m, cast = false, to = g) => { const o = new THREE.Mesh(geo, m); o.castShadow = cast; o.receiveShadow = true; to.add(o); return o; };
    this.skin = add(A.hull.skin, A.outer, true); this.wheels = add(A.hull.wheels, A.dark); this.room_ = add(A.inside, A.inner); this.pane = add(A.hull.glass, A.glass); this.pane.renderOrder = 4; this.ramp = add(A.plate, A.outer, true); this.ramp.position.set(0, F, HOLD.hinge);
    this.guns = [1, -1].map((k) => { const o = new THREE.Group(); o.position.set(PIVOT[0] * k, PIVOT[1], PIVOT[2]); const p = add(A.gun, A.dark, false, o); add(A.post, A.dark, false, o); g.add(o); return { o, p, k, yaw: k * Math.PI / 2, pitch: -0.25, kick: 0, tip: V(0, 0.02, 1.06) }; });
    this.blades = add(A.blade, A.dark); this.blades.position.y = LIFTER.hub; this.tail = add(A.small, A.dark); this.tail.position.set(0.2, 4.75, -9.25);
    this.discs = lit(new THREE.MeshStandardMaterial({ color: 0x0c0d0c, roughness: 1, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }), { tag: 'rotor' }); this.disc = add(A.disc, this.discs); this.disc.position.y = LIFTER.hub + 0.02; this.disc.renderOrder = 5; this.disc.receiveShadow = false;
    const lamp = () => new THREE.MeshBasicMaterial(); this.red = lamp(); this.green = lamp(); for (const k of [1, -1]) for (const [m, y] of [[this.red, 2.42], [this.green, 2.22]]) { const o = add(A.lamp, m); o.position.set(1.26 * k, y, HOLD.hinge + 0.16); o.receiveShadow = false; }
    this.lamps = [V(0.4, 0.5, 5.3), V(-0.4, 0.5, 5.3)].map((p) => { const o = new THREE.Object3D(); o.position.copy(p); g.add(o); return o; }); this.nav = [[[1.6, 1, -1], [1, 0.05, 0.03]], [[-1.6, 1, -1], [0.05, 0.9, 0.2]], [[0, 5.3, -9.5], [0.9, 0.95, 1]]]; this.speed = 0; this.blown = 0; this.high = 99; this.shut = false; this.burnt = false; this.go = false; world.motors.add(g);
  }
  mute() {} lead() {} hide(on) { this.shut = on; }
  update(c, dt, eye, off = null) {
    const g = this.group, [x, y, z] = toWorld(c, [0, 0, 0]); g.position.set(x + (off?.[0] || 0), y + (off?.[1] || 0), z + (off?.[2] || 0)); g.quaternion.set(c.qx, c.qy, c.qz, c.qw).normalize(); this.c = c; this.shown = c.hp; this.char((c.hp ?? 100) <= 0); this.speed = Math.hypot(c.vx, c.vz);
    const away = g.position.distanceTo(eye) * Q.soldiers, spin = this.burnt ? 0 : c.rev; for (const { o } of this.guns) o.visible = away < 90; this.room_.visible = away < 160; this.ramp.rotation.x = Math.atan(rampSlope(c));
    this.at = ((this.at || 0) + dt * spin * spin * 23) % TAU; this.blades.rotation.y = this.at; this.tail.rotation.x = this.at * 4; const blur = clamp((spin - 0.45) / 0.3, 0, 1); this.blades.visible = !this.burnt && blur < 1; this.disc.visible = !this.burnt && blur > 0; this.discs.opacity = 0.36 * blur;
    // the lamps by the ramp: lit while it is open or opening in the air. A little slow to change, so they don't flicker near the height
    const lit_ = !this.burnt && c.open && !c.down && away < 200; if (lit_) { const up = this.high = this.high ?? 99; if (up > SAFE + 1) this.go = true; else if (up < SAFE - 1) this.go = false; } this.red.color.setRGB(...(lit_ && !this.go ? RED : OFF)); this.green.color.setRGB(...(lit_ && this.go ? GREEN : OFF));
    for (const G of this.guns) { G.kick *= Math.exp(-dt * 24); const id = c.seats[G.k > 0 ? 1 : 2]; if (!id) { G.yaw += (G.k * Math.PI / 2 - G.yaw) * Math.min(1, dt * 3); G.pitch += (-0.25 - G.pitch) * Math.min(1, dt * 3); } G.o.rotation.y = G.yaw; G.p.rotation.x = -G.pitch; G.p.position.set(0, 0, -0.05 * G.kick); }
  }
  // who sits in it: a gunner turns his gun with his eyes, and stands behind it. G: his body, already put in the helicopter's place
  man(s, G) {
    const g = this.guns[s.seat - 1]; if (!g || this.burnt) return; g.yaw = wrapAngle(s.aimYaw - headingOf(this.c)); g.pitch = s.aimPitch; const S = Math.sin(g.yaw), C = Math.cos(g.yaw); g.o.rotation.y = g.yaw; g.p.rotation.x = -g.pitch;
    G.position.set(clamp(g.o.position.x - S * BEHIND, -0.95, 0.95), F, g.o.position.z - C * BEHIND).applyQuaternion(this.group.quaternion).add(this.group.position); G.quaternion.copy(this.group.quaternion).multiply(q1.setFromAxisAngle(UP, g.yaw));
  }
  // someone on his feet in the hold, and how far the camera can go back in it: as in the plane (plane.js)
  hold(o, x, z, yaw) { this.group.updateMatrixWorld(); o.position.set(x, floorAt(this.c, z), z).applyMatrix4(this.group.matrixWorld); o.quaternion.copy(this.group.quaternion).multiply(q1.setFromAxisAngle(UP, yaw - headingOf(this.c))); }
  room(from, dir, most) { const a = this.group.worldToLocal(from.clone()), b = this.group.worldToLocal(from.clone().add(dir)).sub(a), out = this.c.ramp > 0.5; let t = most; for (const [p, d, lo, hi] of [[a.x, b.x, -1.24, 1.24], [a.y, b.y, floorAt(this.c, Math.max(HOLD.edge, a.z)) + 0.2, TOP - 0.1], [a.z, b.z, out ? -40 : HOLD.hinge + 0.1, HOLD.front + 0.12]]) if (Math.abs(d) > 1e-4) t = Math.min(t, ((d > 0 ? hi : lo) - p) / d); return Math.max(0.2, t); }
  muzzle(slot, v, b) { if (this.burnt || !b) return null; let best = null, l = 9; for (const g of this.guns) { g.p.updateWorldMatrix(true, false); v1.copy(g.tip).applyMatrix4(g.p.matrixWorld); const d = v1.distanceTo(b); if (d < l) { l = d; best = g; v2.copy(v1); } } if (best) best.kick = 1; return best ? v.copy(v2) : v.set(b.x, b.y, b.z); }
  fired() {}   // (the gun nearest to the shot jumps, in muzzle)
  char(on) { if (on === this.burnt) return; this.burnt = on; const A = this.A; this.skin.material = this.ramp.material = this.room_.material = on ? A.burnt : A.outer; if (!on) this.room_.material = A.inner; this.pane.visible = !on; this.tail.visible = !on; }
  fire(dt) {
    const c = this.c, hp = c.hp ?? 100; if (hp >= 55 && !c.doom) return (this.hot = null); this.since = hp <= 0 ? (this.since || 0) + dt : 0; const f = (this.hot ??= { t: 0 }), p = v1.set(0, this.burnt ? 1.6 : 4.1, this.burnt ? 0.5 : -1.2).applyMatrix4(this.group.matrixWorld); f.x = p.x; f.y = p.y; f.z = p.z; f.t += dt; f.size = this.burnt ? 1.7 * Math.max(0, 1 - this.since / 70) : c.doom ? 0.8 : hp < 30 ? 0.4 : 0; return f;
  }
  effects(dt, eye) { HeliView.prototype.effects.call(this, dt, eye); }
  glare(S, eye) {
    if (this.burnt || !this.c.seats[0] || this.secret) return; const put = (p) => v1.set(...p).applyMatrix4(this.group.matrixWorld); this.nav.forEach(([p, c], i) => { const k = i === 2 ? ((performance.now() / 1100) % 1 < 0.12 ? 1.6 : 0) : 0.8; if (!k) return; const l = put(p).distanceTo(eye); S.puff(v1.x, v1.y, v1.z, 0.05 + l * 0.0014, c[0] * 2 * k, c[1] * 2 * k, c[2] * 2 * k); });
  }
  dispose() { this.world.motors.remove(this.group); this.discs.dispose(); this.red.dispose(); this.green.dispose(); }
}
