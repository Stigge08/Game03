// What a soldier has on his body and uses up: hand grenades, smoke grenades, medpacks and ammo packs. Everyone sees how many he
// has left (the counts are in the snapshot, shared/protocol.js), and a hand takes each from where it hangs (soldier.js, `arms`).
// The characters have sockets for two grenades so far. The other places are found here, on each outfit, by looking from outside
// where its clothes are; a character that brings a socket of that name is asked for it instead.
import * as THREE from 'three';
import { packModel, smokeModel } from './packs.js';

// at: [left, up] in m, standing with the feet at 0; from: 1 seen from in front, -1 from behind; wide: half of what it covers there; deep: how far its middle is from the clothes
const SPOTS = {
  socket_grenade_c: { bone: 'spine_01', at: [0.02, 1.13], from: 1, wide: 0.03, deep: 0.026 },
  socket_smoke_l: { bone: 'spine_01', at: [0.115, 1.115], from: 1, wide: 0.025, deep: 0.03 }, socket_smoke_r: { bone: 'spine_01', at: [-0.095, 1.115], from: 1, wide: 0.025, deep: 0.03 },
  socket_pack_l: { bone: 'pelvis', at: [0.125, 1.03], from: -1, wide: 0.08, deep: 0.062 }, socket_pack_r: { bone: 'pelvis', at: [-0.125, 1.03], from: -1, wide: 0.08, deep: 0.062 },
};
const OWN = [];   // places the characters bring that are used: none until the workbench's packs and cans are in, which they were made for
export const PACK_SIZE = 0.52;   // (a pack is so much smaller on him than unfolded on the ground, until there are models made for both)
// scene: the character standing as it was made; shape: its clothes; rest: the bones' inverses
export function spotsOf(scene, shape, rig) {
  scene.updateMatrixWorld(true); const bone = (n) => scene.getObjectByName(n), i = rig.names.indexOf('pelvis'), to = new THREE.Matrix4().multiplyMatrices(bone('pelvis').matrixWorld, rig.rest[i]), m = new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), out = {}; m.matrixWorld.copy(to); const ray = new THREE.Raycaster(), o = new THREE.Vector3(), d = new THREE.Vector3();
  for (const [name, S] of Object.entries(SPOTS)) {
    const own = OWN.includes(name) && bone(name); if (own) { out[name] = { bone: own.parent.name, m: own.matrix.clone() }; continue; }
    let z = -Infinity; for (const a of [-1, 0, 1]) for (const b of [-0.03, 0.03]) { ray.set(o.set(S.at[0] + a * S.wide, S.at[1] + b, S.from), d.set(0, 0, -S.from)); const hit = ray.intersectObject(m)[0]; if (hit) z = Math.max(z, hit.point.z * S.from); }
    if (z === -Infinity) z = 0.12; const at = new THREE.Matrix4().makeRotationY(S.from > 0 ? 0 : Math.PI).setPosition(S.at[0], S.at[1], (z + S.deep) * S.from); out[name] = { bone: S.bone, m: bone(S.bone).matrixWorld.clone().invert().multiply(at) };
  }
  return out;
}

const still = (o) => { o.updateMatrix(); o.matrixAutoUpdate = false; return o; };
// All of it on one soldier. bones: his; grenade: the model of the hand grenade; hands: the names of the sockets of his hands; at: where the grenades hang on their own sockets
export class Carried {
  constructor(bones, grenade, own) {
    this.spots = {}; for (const n in SPOTS) { const g = new THREE.Group(); g.matrixAutoUpdate = false; this.spots[n] = g; } this.bones = bones;
    const pack = (kind, at) => { const o = packModel(kind); o.scale.setScalar(PACK_SIZE); o.position.y = -0.1 * PACK_SIZE; at.add(still(o)); return o; }, S = this.spots, nade = (at) => { const o = grenade.clone(true); at?.add(o); return o; };
    // in the order they are used up, from the last
    const c = nade(S.socket_grenade_c); this.nades = [nade(bones[own[1]]), c, nade(bones[own[0]])]; this.smokes = ['socket_smoke_l', 'socket_smoke_r'].map((n) => { const o = smokeModel(); S[n].add(still(o)); return o; }); this.packs = [null, ...[1, 2].map((k) => ['socket_pack_r', 'socket_pack_l'].map((n) => pack(k, S[n])))];
    this.can = smokeModel(); bones.socket_hand_r.add(still(this.can)); this.can.visible = false; this.held = [null, ...[1, 2].map((k) => { const o = pack(k, bones.socket_hand_l); o.position.set(0, -0.13, 0.02); still(o); o.visible = false; return o; })];
  }
  // clothes: where the places are on them (spotsOf)
  wear(spots) { for (const n in this.spots) { const g = this.spots[n], { bone, m } = spots[n]; g.matrix.copy(m); g.matrixWorldNeedsUpdate = true; if (g.parent !== this.bones[bone]) this.bones[bone].add(g); } }
  // how many of each are to be seen, and what is in his hands; kind: which packs his class has
  show(nades, smokes, kind, packs, can, held) {
    this.nades.forEach((o, i) => { o.visible = i < nades; }); this.smokes.forEach((o, i) => { o.visible = i < smokes; }); for (const k of [1, 2]) { this.packs[k].forEach((o, i) => { o.visible = k === kind && i < packs; }); this.held[k].visible = held && k === kind; } this.can.visible = can;
  }
}
