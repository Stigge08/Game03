// Poses there are no clips for yet: falling, hanging under a parachute, looking through binoculars, firing a flare, a
// kick. Each says which way some of the bones point; what isn't named stays as the clip under it has it.
// Directions are [left, up, ahead] of the body; a pose for the left side is mirrored for the right.
import * as THREE from 'three';

const both = (o) => { const out = {}; for (const [k, d] of Object.entries(o)) { if (!/^(upperarm|lowerarm|hand|thigh|calf|foot)$/.test(k)) { out[k] = d; continue; } out[`${k}_l`] = d; out[`${k}_r`] = [-d[0], d[1], d[2]]; } return out; };
export const POSES = {
  flat: both({ neck_01: [0, 0.8, -0.55], upperarm: [0.85, 0.42, -0.32], lowerarm: [0.3, 0.92, -0.25], hand: [0.2, 0.95, -0.1], thigh: [0.27, -0.95, -0.02], calf: [0.16, -0.72, -0.68], foot: [0.1, -0.75, -0.3] }),
  dive: both({ neck_01: [0, 0.93, -0.35], upperarm: [0.42, -0.86, -0.3], lowerarm: [0.3, -0.93, -0.2], hand: [0.2, -0.95, -0.15], thigh: [0.07, -1, 0.02], calf: [0.05, -0.98, -0.16], foot: [0.04, -0.95, 0.1] }),
  hang: both({ neck_01: [0, 0.98, 0.12], upperarm: [0.72, 0.5, 0.42], lowerarm: [-0.22, 0.96, 0.1], hand: [-0.1, 0.97, 0.1], thigh: [0.13, -0.93, 0.34], calf: [0.06, -0.97, -0.2], foot: [0.05, -0.5, 0.75] }),
  pull: both({ neck_01: [0, 0.98, 0.12], upperarm: [0.75, -0.3, 0.5], lowerarm: [-0.02, 0.9, 0.42], hand: [0, 0.95, 0.25], thigh: [0.13, -0.9, 0.42], calf: [0.06, -0.97, -0.2], foot: [0.05, -0.5, 0.75] }),
  // (one hand over the other, the rope between them and between the boots)
  rope: { ...both({ neck_01: [0, 0.95, 0.2], thigh: [0.16, -0.78, 0.6], calf: [-0.17, -0.95, -0.24], foot: [-0.1, -0.75, 0.6] }), upperarm_l: [0.12, 0.82, 0.42], lowerarm_l: [-0.52, 0.85, 0], hand_l: [-0.35, 0.9, 0.05], upperarm_r: [-0.12, -0.2, 0.9], lowerarm_r: [0.6, 0.78, -0.12], hand_r: [0.4, 0.9, 0] },
  // (hooking on to the bar over the door; and hanging there with his gun up: only the legs)
  hook: { neck_01: [0, 0.86, 0.4], upperarm_l: [0.1, 0.9, 0.42], lowerarm_l: [-0.1, 0.97, 0.2], hand_l: [0, 0.97, 0.2], upperarm_r: [-0.15, 0.75, 0.62], lowerarm_r: [0.16, 0.95, 0.2], hand_r: [0.1, 0.97, 0.2] },
  perch: { thigh_l: [0.14, -0.84, 0.5], calf_l: [-0.1, -0.97, -0.2], foot_l: [0, -0.6, 0.75], thigh_r: [-0.18, -0.92, 0.3], calf_r: [0.12, -0.93, -0.32], foot_r: [0, -0.75, 0.6] },
  limp: both({ neck_01: [0.15, 0.75, 0.62], upperarm: [0.3, -0.94, 0.12], lowerarm: [0.2, -0.95, 0.2], thigh: [0.1, -0.98, 0.12], calf: [0.05, -0.97, -0.2] }),
  glass: both({ upperarm: [0.42, -0.5, 0.72], lowerarm: [-0.5, 0.72, 0.48], hand: [-0.35, 0.6, 0.72] }),
  low: both({ upperarm: [0.28, -0.88, 0.36], lowerarm: [-0.42, 0.05, 0.9], hand: [-0.3, 0.1, 0.95] }),
  flare: { upperarm_r: [-0.3, 0.2, 0.93], lowerarm_r: [-0.02, 0.56, 0.83], hand_r: [0, 0.6, 0.8] },
  kick: { spine_01: [0, 0.96, -0.28], thigh_r: [-0.08, 0.12, 1], calf_r: [-0.04, 0.02, 1], foot_r: [0, 0.7, 0.7], upperarm_l: [0.8, -0.2, 0.4], lowerarm_l: [0.3, 0.4, 0.8], upperarm_r: [-0.8, -0.2, 0.3], lowerarm_r: [-0.3, 0.4, 0.8] },
};
const CHILD = { neck_01: 'head', spine_01: 'spine_02', upperarm: 'lowerarm', lowerarm: 'hand', hand: 'middle_01', thigh: 'calf', calf: 'foot', foot: 'ball' }, ORDER = ['spine_01', 'neck_01', 'upperarm', 'lowerarm', 'hand', 'thigh', 'calf', 'foot'];
const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), q = new THREE.Quaternion(), p = new THREE.Quaternion(), none = new THREE.Quaternion();
// mix: [[pose, weight], ...]; frame: which way the body faces (a quaternion); w: how much of it all; saved: gets what was changed
export function pose(bones, mix, frame, w, saved) {
  for (const n of ORDER) for (const side of n.includes('_') ? [''] : ['_l', '_r']) {
    const bone = bones[n + side], child = bones[CHILD[n] + side]; let sum = 0; d.set(0, 0, 0); for (const [name, k] of mix) { const v = POSES[name][n + side]; if (v && k > 0) { sum += k; d.x += v[0] * k; d.y += v[1] * k; d.z += v[2] * k; } } if (!bone || !child || sum < 0.01) continue;
    bone.updateWorldMatrix(true, false); child.updateWorldMatrix(false, false); a.setFromMatrixPosition(bone.matrixWorld); b.setFromMatrixPosition(child.matrixWorld).sub(a).normalize(); d.normalize().applyQuaternion(frame); q.setFromUnitVectors(b, d).slerp(none, 1 - w * Math.min(1, sum)); bone.parent.getWorldQuaternion(p); saved.push({ b: bone, q: bone.quaternion.clone() }); bone.quaternion.premultiply(q.premultiply(p.clone().invert()).multiply(p)); bone.updateMatrixWorld(true);
  }
}
