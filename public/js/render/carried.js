// What a soldier has on his body and uses up: hand grenades, smoke grenades, and on his left thigh what his class has (medpacks, ammo
// packs, breach packs, proximity bombs or the repair tool), with one flashlight on his gun and one on the left of his chest. Everyone sees how many he
// has left (the counts are in the snapshot, shared/protocol.js), and a hand takes each from where it hangs (soldier.js).
// The models and the places are the workbench's: a thing hangs with its root on its place, and a place has the size it is shown in.
import * as THREE from 'three';
import { classOf, gadgetOf } from '/shared/classes.js';
import { isPack } from '/shared/packs.js';
import { REPAIRS } from '/shared/repair.js';

const PLACES = ['socket_grenade_c', 'socket_smoke_l', 'socket_smoke_r', 'socket_pack_l', 'socket_pack_r', 'socket_charge_l', 'socket_charge_r', 'socket_repair', 'socket_flashlight_l'];
// where they are on one character, against the bones all of them share
// The lamp that always sits on the left of his chest, by the strap, clear of stock and launcher: how far out the clothes are there (measured
// on them, metres before the bone), until the characters bring a place of their own for it (`socket_flashlight_l`)
const CHEST = { rugged_operator: 0.188, iron_medic: 0.187, iron_support: 0.232, iron_recon: 0.222, iron_engineer: 0.186, rebel_assault: 0.213, rebel_medic: 0.2, rebel_support: 0.266, rebel_recon: 0.213, rebel_engineer: 0.2 };
export function spotsOf(scene, name) {
  const out = {}; if (CHEST[name]) out.socket_flashlight_l = { bone: 'spine_03', m: new THREE.Matrix4().makeTranslation(0.115, 0.275, CHEST[name] + 0.022) }; for (const n of PLACES) { const o = scene.getObjectByName(n); if (!o) continue; o.updateMatrix(); out[n] = { bone: o.parent.name, m: o.matrix.clone() }; } return out;
}
// What hangs on the thigh of a class: { pack: which kind, or 0; tool: the number its model has in his hands (soldier.js), at: places, the last to be used first }
export function thighOf(kit) {
  const s = { kit }, { tool } = classOf(s), gadget = gadgetOf(s); if (isPack(tool)) return { pack: tool, tool: 0, at: ['socket_pack_r', 'socket_pack_l'] };
  return gadget > 1 ? { pack: 0, tool: 3 + gadget, at: ['socket_charge_r', 'socket_charge_l'] } : tool === REPAIRS ? { pack: 0, tool, at: ['socket_repair'] } : { pack: 0, tool: 0, at: [] };
}

const m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), p1 = new THREE.Vector3(), p2 = new THREE.Vector3(), s1 = new THREE.Vector3(), s2 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion();
const still = (o, m) => { if (m) m.decompose(o.position, o.quaternion, o.scale); o.updateMatrix(); o.matrixAutoUpdate = false; return o; };
// All of it on one soldier. bones: his; A: the models (loadSoldierAssets)
export class Carried {
  constructor(bones, A) {
    this.A = A; this.spots = {}; for (const n of PLACES) { const g = new THREE.Group(); g.matrixAutoUpdate = false; this.spots[n] = g; } this.bones = bones; this.moves = []; this.thigh = []; this.held = null; this.count = 0;
    // in the order they are used up, from the last: the clip takes the one on the right of his vest
    const S = this.spots, [left, right] = A.weapons[4].pair.stowSockets, copy = (o, at) => { at.add(o); return o; }, nade = (at) => copy(A.weapons[4].scene.clone(true), at), can = (at) => copy(still(A.goods.smoke.scene.clone(true)), at);
    this.nades = [nade(bones[left]), nade(S.socket_grenade_c), nade(bones[right])]; this.smokes = [can(S.socket_smoke_r), can(S.socket_smoke_l)]; this.can = can(bones.socket_hand_r); this.can.visible = false;
    const lamp = () => still(A.goods.lamp.scene.clone(true)); this.lamp = lamp(); this.worn = lamp(); S.socket_flashlight_l.add(this.worn); this.beams = [this.lamp, this.worn].map((o) => o.getObjectByName('beam'));
  }
  // clothes: where the places are on them (spotsOf)
  wear(spots) { for (const n in this.spots) { const g = this.spots[n], P = spots[n]; if (!P) { g.removeFromParent(); continue; } g.matrix.copy(P.m); g.matrixWorldNeedsUpdate = true; if (g.parent !== this.bones[P.bone]) this.bones[P.bone].add(g); } }
  // what his class has on its thigh
  equip(kit) {
    for (const o of this.thigh) o.removeFromParent(); this.held?.removeFromParent(); this.held = null; this.moves = []; const { A } = this, T = (this.of = thighOf(kit)), model = T.pack ? A.goods[T.pack] : A.tools[T.tool];
    this.thigh = T.at.map((n) => { const o = still(model.scene.clone(true)); this.spots[n].add(o); return o; }); this.count = this.thigh.length;
    if (T.pack) { this.held = still(model.scene.clone(true), model.inHand); this.held.visible = false; this.bones.socket_hand_l.add(this.held); }
  }
  // how many of each are to be seen, and whether one is in his hand
  show(nades, smokes, thigh, can, held) {
    this.nades.forEach((o, i) => { o.visible = i < nades; }); this.smokes.forEach((o, i) => { o.visible = i < smokes; }); this.can.visible = can; this.count = Math.max(0, Math.min(this.thigh.length, thigh)); this.thigh.forEach((o, i) => { o.visible = i < this.count; }); if (this.held) this.held.visible = held;
  }
  // the one that has just gone from his thigh, or is about to come back there
  get next() { return this.thigh[Math.min(this.count, this.thigh.length - 1)]; }
  // One lamp is on the gun he holds (its node `flashlight`), or else on his class's gun; the other is always on his chest. True if it went to another gun
  light(at) { if (!at || this.lamp.parent === at) return false; at.add(this.lamp); return true; }
  // o is where it belongs now, but was at `from` (in the world) until now: place, turn and size go over in `secs`. group: he himself
  come(o, from, group, secs) { this.moves = this.moves.filter((q) => q.o !== o); this.moves.push({ o, from: group.matrixWorld.clone().invert().multiply(from), t: 0, secs, free: o.matrixAutoUpdate, rest: o.matrixAutoUpdate ? null : o.matrix.clone() }); }
  // after his bones have their places
  step(dt, group) {
    if (!this.moves.length) return; group.updateMatrixWorld(true);
    this.moves = this.moves.filter((q) => {
      const { o } = q; q.t += dt; if (q.rest) o.matrix.copy(q.rest); else o.updateMatrix(); if (q.t >= q.secs || !o.visible || !o.parent) { o.matrixAutoUpdate = q.free; o.matrixWorldNeedsUpdate = true; return false; }
      o.matrixAutoUpdate = false; const k = q.t / q.secs, e = k * k * (3 - 2 * k), P = o.parent.matrixWorld; m1.copy(group.matrixWorld).multiply(q.from).decompose(p1, q1, s1); m2.multiplyMatrices(P, o.matrix).decompose(p2, q2, s2);
      o.matrix.copy(P).invert().multiply(m1.compose(p1.lerp(p2, e), q1.slerp(q2, e), s1.lerp(s2, e))); o.updateMatrixWorld(true); return true;
    });
  }
}
