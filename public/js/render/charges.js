// The breach packs and proximity bombs that lie about (shared/charges.js), made in code until the workbench has models of
// them. All on the map are three draw calls: the packs, the bombs, and the lamp on each. One on a vehicle is drawn where the
// vehicle is drawn. The beeping is counted down here, from what the server says is left.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lit } from './light.js';
import { box, rod, tube } from './sentry.js';
import { BREACH, inOf, outOf, placeOf } from '/shared/charges.js';

const MOST = 40, CANVAS = 0x5a5a3c, CANVAS2 = 0x474a31, STRAP = 0x25271f, DARK = 0x1c1e1b, STEEL = 0x5b5e55, RED = 0x7d1f16, SAND = 0x8b7c58, OURS = new THREE.Color(0.25, 0.75, 2.4), THEIRS = new THREE.Color(2.8, 0.3, 0.12), C1 = new THREE.Color();
let made = null; function make() {
  if (made) return made; const pack = [], bomb = [];
  // the breach pack, lying on its back: y is out from the wall, z up along it. Three blocks in canvas, two straps, the fuse box with its wires
  pack.push(box(0.27, 0.018, 0.37, 0, 0.009, 0, CANVAS2)); for (const x of [-0.083, 0, 0.083]) pack.push(box(0.074, 0.05, 0.33, x, 0.042, 0, CANVAS), box(0.06, 0.012, 0.31, x, 0.07, 0, SAND));
  for (const z of [-0.105, 0.105]) pack.push(box(0.285, 0.008, 0.032, 0, 0.079, z, STRAP), box(0.01, 0.075, 0.032, -0.138, 0.042, z, STRAP), box(0.01, 0.075, 0.032, 0.138, 0.042, z, STRAP), box(0.034, 0.012, 0.042, 0.083, 0.084, z, STEEL));
  pack.push(box(0.092, 0.034, 0.12, 0, 0.094, 0, DARK), box(0.07, 0.006, 0.04, 0, 0.113, -0.028, STEEL), rod([0.036, 0.1, 0.05], [0.036, 0.112, 0.2], 0.0035, DARK));
  for (const [x, c] of [[-0.03, RED], [-0.012, SAND]]) pack.push(rod([x, 0.108, 0.055], [x - 0.02, 0.1, 0.1], 0.0035, c), rod([x - 0.02, 0.1, 0.1], [x - 0.05, 0.078, 0.145], 0.0035, c));
  // the proximity bomb: a flat round case on three feet, its ribs, and the eye that turns
  bomb.push(tube(0.125, 0.034, 0, 0.032, 0, CANVAS2, 'y', 20), tube(0.125, 0.016, 0, 0.057, 0, CANVAS, 'y', 20, 0.098), tube(0.129, 0.008, 0, 0.03, 0, STRAP, 'y', 20), tube(0.05, 0.022, 0, 0.074, 0, DARK, 'y', 14, 0.042), tube(0.03, 0.014, 0, 0.09, 0, 0x0c1518, 'y', 12, 0.02));
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, s = Math.sin(a), c = Math.cos(a); bomb.push(rod([s * 0.055, 0.066, c * 0.055], [s * 0.108, 0.058, c * 0.108], 0.005, STRAP)); } for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3 + 0.4, s = Math.sin(a), c = Math.cos(a); bomb.push(rod([s * 0.1, 0.03, c * 0.1], [s * 0.165, 0.003, c * 0.165], 0.007, STEEL)); }
  return (made = { pack: mergeGeometries(pack), bomb: mergeGeometries(bomb), lamp: new THREE.SphereGeometry(0.011, 8, 6), material: lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.08 }), { rim: true }) });
}
// the detonator in his hands (packs.js): a grip with its lever, a guard over the button, an aerial
export const trigger = () => mergeGeometries([box(0.05, 0.15, 0.036, 0, 0, 0, DARK), box(0.056, 0.05, 0.044, 0, 0.055, 0, CANVAS2), box(0.012, 0.1, 0.026, 0, -0.012, 0.034, STEEL), box(0.03, 0.02, 0.012, 0, 0.062, 0.026, RED), box(0.04, 0.008, 0.03, 0, 0.084, 0.008, STEEL), rod([0.018, 0.07, -0.008], [0.03, 0.27, -0.02], 0.003, DARK), tube(0.007, 0.012, 0.03, 0.272, -0.02, STEEL, 'y', 8)]);
export const inHand = () => [make().pack, make().bomb].map((g) => g.clone().rotateX(0.35).translate(0, 0.02, 0));
const m1 = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), P = new THREE.Vector3(), S = new THREE.Vector3(), LAMP = { pack: [0.026, 0.116, 0.034], bomb: [0.068, 0.07, 0.03] };
// out from what it lies on is up; along a wall its top is up, on the ground it points the way he looked. Into m1, X, Y, Z
function lay(at, yaw, c) { Y.set(at.nx, at.ny, at.nz); if (Math.abs(at.ny) < 0.7) Z.set(0, 1, 0); else if (c) Z.set(...outOf(c, 0, 0, 1)); else Z.set(Math.sin(yaw), 0, Math.cos(yaw)); Z.addScaledVector(Y, -Z.dot(Y)).normalize(); X.crossVectors(Y, Z); m1.makeBasis(X, Y, Z); }
export class ChargeView {
  constructor(scene) {
    const { pack, bomb, lamp, material } = make(), of = (g, m) => { const o = new THREE.InstancedMesh(g, m, MOST); o.castShadow = o.receiveShadow = m === material; o.frustumCulled = false; o.count = 0; o.visible = false; scene.add(o); return o; };
    this.pack = of(pack, material); this.bomb = of(bomb, material); this.lamp = of(lamp, new THREE.MeshBasicMaterial()); this.lamp.setColorAt(0, OURS); this.all = new Map(); this.spot = null;
    const see = new THREE.MeshBasicMaterial({ color: 0x9fd0ff, transparent: true, opacity: 0.32, depthWrite: false, toneMapped: false }); this.ghosts = { pack: new THREE.Mesh(pack, see), bomb: new THREE.Mesh(bomb, see) }; for (const o of Object.values(this.ghosts)) { o.visible = false; o.frustumCulled = false; o.renderOrder = 5; scene.add(o); }
  }
  // where the one in his hands would go (chargeOf), shown before he does it, or null. cars: as drawn, solid: as they are met
  aim(at, cars, solid) {
    this.spot = at; for (const k of ['pack', 'bomb']) this.ghosts[k].visible = false; if (!at) return; const c = at.on && cars[solid.indexOf(at.on)], o = this.ghosts[at.charge === BREACH ? 'pack' : 'bomb']; let q = at;
    if (c) { const a = inOf(at.on, at.x - at.on.x, at.y - at.on.y, at.z - at.on.z), n = inOf(at.on, at.nx, at.ny, at.nz); q = placeOf({ lx: a[0], ly: a[1], lz: a[2], lnx: n[0], lny: n[1], lnz: n[2] }, c); } lay(q, at.yaw, c); m1.setPosition(q.x, q.y, q.z); o.matrixAutoUpdate = false; o.matrix.copy(m1); o.matrixWorldNeedsUpdate = true; o.visible = true;
  }
  // list: as the server tells it; cars: as they are drawn; own: our own number; ours(q); hidden(q): not while the map is looked at
  update(list, cars, dt, eye, { own, ours, sound, hidden }) {
    const here = new Set(), n = { pack: 0, bomb: 0, lamp: 0 }; for (const q of list) {
      const c = q.car ? cars[q.car - 1] : null; if (q.car && !c) continue; here.add(q.id); const at = placeOf(q, c); let o = this.all.get(q.id); if (!o) { this.all.set(q.id, (o = { t: 0, beep: 0, left: 0, flash: 0, y: at.y })); if (q.owner !== own && Math.hypot(at.x - eye.x, at.z - eye.z) < 35) sound.stick(at.x, at.y, at.z, false); }
      o.t += dt; o.at = at; o.q = q; o.flash = Math.max(0, o.flash - dt); o.y = c || Math.abs(o.y - at.y) < 0.02 || at.y > o.y ? at.y : Math.max(at.y, o.y - (o.v = (o.v || 0) + 9.8 * dt) * dt); if (o.y === at.y) o.v = 0;
      if (q.lit) { o.left = o.left ? Math.min(o.left - dt, q.lit / 60 + 0.05) : q.lit / 60; if ((o.beep -= dt) <= 0) { const k = 1 - Math.max(0, Math.min(1, o.left / 1.5)); o.beep = 0.24 - 0.17 * k; o.flash = 0.06; sound.beep(at.x, at.y + 0.1, at.z, k); } } else { o.left = 0; o.beep = 0; }
      if (hidden(q) || n.lamp >= MOST) continue; const what = q.kind === BREACH ? 'pack' : 'bomb', k = Math.min(1, o.t / 0.12);
      lay(at, q.yaw, c); P.set(at.x, o.y, at.z).addScaledVector(Y, 0.05 * (1 - k)); m1.setPosition(P); this[what].setMatrixAt(n[what]++, m1);
      const [a, b, d] = LAMP[what], on = q.lit ? o.flash > 0 : q.armed ? (o.t * 0.8 + q.id * 0.37) % 1 < 0.12 : (o.t * 6) % 1 < 0.5; P.addScaledVector(X, a).addScaledVector(Y, b).addScaledVector(Z, d); m1.scale(S.setScalar(q.lit && on ? 2.6 : 1)).setPosition(P); this.lamp.setMatrixAt(n.lamp, m1); this.lamp.setColorAt(n.lamp++, C1.copy(ours(q) ? OURS : THEIRS).multiplyScalar(on ? (q.lit ? 2.5 : 1.2) : 0.06));
    }
    for (const id of this.all.keys()) if (!here.has(id)) this.all.delete(id); for (const k of ['pack', 'bomb', 'lamp']) { const m = this[k]; m.count = n[k]; m.visible = n[k] > 0; if (n[k]) m.instanceMatrix.needsUpdate = true; } if (n.lamp) this.lamp.instanceColor.needsUpdate = true;
  }
  // one of theirs that beeps close to him
  near(s, ours) { for (const o of this.all.values()) if (o.q?.lit && !ours(o.q) && Math.hypot(o.at.x - s.x, o.at.z - s.z) < 8 && Math.abs(o.at.y - s.y) < 4) return true; return false; }
  // where ours lie, for the small map
  marks(ours) { return [...this.all.values()].filter((o) => o.at && ours(o.q)).map((o) => ({ x: o.at.x, z: o.at.z })); }
}
