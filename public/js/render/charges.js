// The breach packs and proximity bombs that lie about (shared/charges.js), with the workbench's models. Each kind is a draw call near by and
// one further off, and the lamps on all of them one more. One on a vehicle is drawn where the vehicle is drawn. The beeping is counted
// down here, from what the server says is left. One just put down goes to its place from the hand that held it (letGo, soldier.js).
import * as THREE from 'three';
import { letGo } from './soldier.js';
import { BREACH, inOf, outOf, placeOf } from '/shared/charges.js';

const MOST = 40, NEAR = 14, OURS = new THREE.Color(0.25, 0.75, 2.4), THEIRS = new THREE.Color(2.8, 0.3, 0.12), C1 = new THREE.Color();   // (NEAR: metres from where on the simpler shape is drawn)
const m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), P = new THREE.Vector3(), S = new THREE.Vector3(), P2 = new THREE.Vector3(), Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1);
// How one lies, into m1, X, Y, Z: its back (y) out from what it hangs on. On a wall the handle of the pack points to the right of whoever put
// it there and a little up; on the ground each lies as the hand lets go of it (`placed` of the two clips)
const GROUND = { pack: 150 * Math.PI / 180, bomb: -Math.PI / 6 };
function lay(at, yaw, c, what) {
  Y.set(at.nx, at.ny, at.nz); if (Math.abs(at.ny) < 0.7) { Z.set(Y.z, 0, -Y.x).normalize().multiplyScalar(0.984); Z.y = 0.178; } else if (c) Z.set(...outOf(c, 0, 0, 1)); else Z.set(Math.sin(yaw + GROUND[what]), 0, Math.cos(yaw + GROUND[what])); Z.addScaledVector(Y, -Z.dot(Y)).normalize(); X.crossVectors(Y, Z); m1.makeBasis(X, Y, Z);
}
export class ChargeView {
  constructor(scene, tools) {
    const lamp = new THREE.SphereGeometry(0.011, 8, 6), of = (g, m) => { const o = new THREE.InstancedMesh(g, m, MOST); o.castShadow = o.receiveShadow = g !== lamp; o.frustumCulled = false; o.count = 0; o.visible = false; scene.add(o); return o; };
    this.at = {}; const shape = {}; for (const [k, kind] of [['pack', 5], ['bomb', 6]]) { const { mesh, lods, lamp: at } = tools[kind], on = (g) => g.clone().applyMatrix4(mesh.matrixWorld), g = shape[k] = on(lods[0]); this[k] = of(g, mesh.material); this[k + 'Far'] = of(on(lods[2]), mesh.material); this.at[k] = at.clone().add(new THREE.Vector3(0, 0.004, 0)); } const { pack, bomb } = shape; this.flying = []; this.lamp = of(lamp, new THREE.MeshBasicMaterial()); this.lamp.setColorAt(0, OURS); this.all = new Map(); this.spot = null;
    const see = new THREE.MeshBasicMaterial({ color: 0x9fd0ff, transparent: true, opacity: 0.32, depthWrite: false, toneMapped: false }); this.ghosts = { pack: new THREE.Mesh(pack, see), bomb: new THREE.Mesh(bomb, see) }; for (const o of Object.values(this.ghosts)) { o.visible = false; o.frustumCulled = false; o.renderOrder = 5; scene.add(o); }
  }
  // where the one in his hands would go (chargeOf), shown before he does it, or null. cars: as drawn, solid: as they are met
  aim(at, cars, solid) {
    this.spot = at; for (const k of ['pack', 'bomb']) this.ghosts[k].visible = false; if (!at) return; const c = at.on && cars[solid.indexOf(at.on)], o = this.ghosts[at.charge === BREACH ? 'pack' : 'bomb']; let q = at;
    if (c) { const a = inOf(at.on, at.x - at.on.x, at.y - at.on.y, at.z - at.on.z), n = inOf(at.on, at.nx, at.ny, at.nz); q = placeOf({ lx: a[0], ly: a[1], lz: a[2], lnx: n[0], lny: n[1], lnz: n[2] }, c); } lay(q, at.yaw, c, at.charge === BREACH ? 'pack' : 'bomb'); m1.setPosition(q.x, q.y, q.z); o.matrixAutoUpdate = false; o.matrix.copy(m1); o.matrixWorldNeedsUpdate = true; o.visible = true;
  }
  // his own, let go of here before the server tells of it: on its way until then. b: as `press` hands it out
  let(b) { this.flying.push({ b, at: performance.now() }); }
  // where it is, t seconds after it left the hand at `from`: into m1
  come(from, t) { P2.setFromMatrixPosition(m1); Q2.setFromRotationMatrix(m1); P.setFromMatrixPosition(from); const far = P.distanceTo(P2), k = Math.min(1, t / (0.14 + 0.09 * far)); if (k >= 1) return 1; const e = k * (2 - k); P.lerp(P2, e); P.y += far * 0.12 * 4 * k * (1 - k); m1.compose(P, Q1.setFromRotationMatrix(from).slerp(Q2, e), ONE); return k; }
  // list: as the server tells it; cars: as they are drawn; own: our own number; ours(q); hidden(q): not while the map is looked at
  update(list, cars, dt, eye, { own, ours, sound, hidden }) {
    const here = new Set(), n = { pack: 0, bomb: 0, packFar: 0, bombFar: 0, lamp: 0 }, now = performance.now(), hand = (x, y, z) => { let best = -1, d = 4; letGo.forEach((l, i) => { const e = l.m.elements, r = Math.hypot(e[12] - x, e[13] - y, e[14] - z); if (now - l.at < 900 && r < d) { d = r; best = i; } }); return best < 0 ? null : letGo.splice(best, 1)[0]; };
    const draw = (what, m) => { const e = m.elements, k = Math.hypot(e[12] - eye.x, e[13] - eye.y, e[14] - eye.z) < NEAR ? what : what + 'Far'; this[k].setMatrixAt(n[k]++, m); }; for (const q of list) {
      const c = q.car ? cars[q.car - 1] : null; if (q.car && !c) continue; here.add(q.id); const at = placeOf(q, c); let o = this.all.get(q.id); if (!o) { this.all.set(q.id, (o = { t: 0, late: 0, from: null, beep: 0, left: 0, flash: 0, y: at.y })); if (q.owner !== own && Math.hypot(at.x - eye.x, at.z - eye.z) < 35) sound.stick(at.x, at.y, at.z, false); const i = q.owner === own ? this.flying.findIndex((f) => f.b.charge === q.kind) : -1; if (i >= 0) { const f = this.flying.splice(i, 1)[0]; o.from = f.from; o.t = (now - f.at) / 1000; o.late = 1; } }
      if (!o.from && o.late < 0.3) { o.late += dt; o.from = hand(at.x, at.y, at.z); if (o.from) { o.t = 0; o.late = 1; } else if (o.fresh ??= o.t < 0.1) { if (o.late < 0.3) continue; } }   // (the server may tell of it before we see him let go: it waits a moment for that)
      o.t += dt; o.at = at; o.q = q; o.flash = Math.max(0, o.flash - dt); o.y = c || Math.abs(o.y - at.y) < 0.02 || at.y > o.y ? at.y : Math.max(at.y, o.y - (o.v = (o.v || 0) + 9.8 * dt) * dt); if (o.y === at.y) o.v = 0;
      if (q.lit) { o.left = o.left ? Math.min(o.left - dt, q.lit / 60 + 0.05) : q.lit / 60; if ((o.beep -= dt) <= 0) { const k = 1 - Math.max(0, Math.min(1, o.left / 1.5)); o.beep = 0.24 - 0.17 * k; o.flash = 0.06; sound.beep(at.x, at.y + 0.1, at.z, k); } } else { o.left = 0; o.beep = 0; }
      if (hidden(q) || n.lamp >= MOST) continue; const what = q.kind === BREACH ? 'pack' : 'bomb';
      lay(at, q.yaw, c, what); m1.setPosition(at.x, o.y, at.z); if (o.from && this.come(o.from.m, o.t) >= 1) o.from = null; draw(what, m1); P.setFromMatrixPosition(m1); m1.extractBasis(X, Y, Z);
      const { x: a, y: b, z: d } = this.at[what], on = q.lit ? o.flash > 0 : q.armed ? (o.t * 0.8 + q.id * 0.37) % 1 < 0.12 : (o.t * 6) % 1 < 0.5; P.addScaledVector(X, a).addScaledVector(Y, b).addScaledVector(Z, d); m1.scale(S.setScalar(q.lit && on ? 2.6 : 1)).setPosition(P); this.lamp.setMatrixAt(n.lamp, m1); this.lamp.setColorAt(n.lamp++, C1.copy(ours(q) ? OURS : THEIRS).multiplyScalar(on ? (q.lit ? 2.5 : 1.2) : 0.06));
    }
    for (const id of this.all.keys()) if (!here.has(id)) this.all.delete(id); this.flying = this.flying.filter((f) => { f.from ??= hand(f.b.x, f.b.y, f.b.z); if (now - f.at > 700) return false; if (f.from) { const what = f.b.charge === BREACH ? 'pack' : 'bomb'; lay(f.b, f.b.yaw, f.b.on, what); m1.setPosition(f.b.x, f.b.y, f.b.z); this.come(f.from.m, (now - f.at) / 1000); if (n.lamp < MOST) draw(what, m1); } return true; }); for (const k of ['pack', 'bomb', 'packFar', 'bombFar', 'lamp']) { const m = this[k]; m.count = n[k]; m.visible = n[k] > 0; if (n[k]) m.instanceMatrix.needsUpdate = true; } if (n.lamp) this.lamp.instanceColor.needsUpdate = true;
  }
  // one of theirs that beeps close to him
  near(s, ours) { for (const o of this.all.values()) if (o.q?.lit && !ours(o.q) && Math.hypot(o.at.x - s.x, o.at.z - s.z) < 8 && Math.abs(o.at.y - s.y) < 4) return true; return false; }
  // where ours lie, for the small map
  marks(ours) { return [...this.all.values()].filter((o) => o.at && ours(o.q)).map((o) => ({ x: o.at.x, z: o.at.z })); }
}
