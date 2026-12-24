// A clip seen in a mirror, left for right: getting in by the doors on the right with the clip made for the driver's door.
// Worked out in the model's own space, since the two sides' bones don't have mirrored axes of their own.
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

const other = (n) => (/_l$/.test(n) ? n.slice(0, -1) + 'r' : /_r$/.test(n) ? n.slice(0, -1) + 'l' : n), flip = (q) => { q.y = -q.y; q.z = -q.z; return q; };
export function mirrored(scene, clip, from, to, fps = 30) {
  const top = clone(scene); top.updateMatrixWorld(true); const bones = []; top.traverse((o) => { if (o.isBone) bones.push(o); }); const by = new Map(bones.map((b) => [b.name, b]));
  const world = (b) => { const p = new THREE.Vector3(), q = new THREE.Quaternion(); b.matrixWorld.decompose(p, q, new THREE.Vector3()); return { p, q }; }, rest = new Map(bones.map((b) => [b.name, world(b)]));
  const turned = new Set(), moved = new Set(); for (const t of clip.tracks) { const i = t.name.lastIndexOf('.'), n = t.name.slice(0, i); if (!by.has(n)) continue; const set = t.name.endsWith('.quaternion') ? turned : t.name.endsWith('.position') ? moved : null; if (set) { set.add(n); if (by.has(other(n))) set.add(other(n)); } }
  for (const n of moved) if (n !== 'pelvis' && n !== 'root') moved.delete(n);
  const mixer = new THREE.AnimationMixer(top), act = mixer.clipAction(clip); act.play(); const times = [], q = new Map([...turned].map((n) => [n, []])), p = new Map([...moved].map((n) => [n, []]));
  const inv = new THREE.Quaternion(), m = new THREE.Matrix4(), at = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  for (let t = from; t <= to + 1e-6; t += 1 / fps) {
    act.time = Math.min(t, clip.duration - 1e-4); mixer.update(0); top.updateMatrixWorld(true); times.push(t); const now = new Map(bones.map((b) => [b.name, world(b)])), out = new Map();
    for (const b of bones) {   // (parents come before their children)
      const n = b.name, o = by.has(other(n)) ? other(n) : n, turn = flip(now.get(o).q.clone().multiply(inv.copy(rest.get(o).q).invert())).multiply(rest.get(n).q); const up = b.parent, P = out.get(up.name) || { q: world(up).q, m: up.matrixWorld };
      const local = P.q.clone().invert().multiply(turn).normalize(); if (moved.has(n)) { at.copy(now.get(o).p); at.x = -at.x; at.applyMatrix4(m.copy(P.m).invert()); } else at.copy(b.position);
      const M = new THREE.Matrix4().compose(at, turned.has(n) ? local : b.quaternion, one).premultiply(P.m); out.set(n, { q: turned.has(n) ? turn : P.q.clone().multiply(b.quaternion), m: M });
      if (turned.has(n)) { const a = q.get(n), l = a.length; if (l && a[l - 4] * local.x + a[l - 3] * local.y + a[l - 2] * local.z + a[l - 1] * local.w < 0) a.push(-local.x, -local.y, -local.z, -local.w); else a.push(local.x, local.y, local.z, local.w); }
      if (moved.has(n)) p.get(n).push(at.x, at.y, at.z);
    }
  }
  mixer.stopAllAction(); return new THREE.AnimationClip(`${clip.name}|mirrored`, clip.duration, [...[...q].map(([n, v]) => new THREE.QuaternionKeyframeTrack(`${n}.quaternion`, times, v)), ...[...p].map(([n, v]) => new THREE.VectorKeyframeTrack(`${n}.position`, times, v))]);
}
