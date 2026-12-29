// How a soldier sits in the car, worked out once for each seat: hips on the seat's point, heels and hands reaching for
// the pedals, the wheel, the thighs. The angles and the method are the workbench's seat check (vehicle.json, "seating",
// and seat_check.py); they stand in until there are clips for getting in, sitting and getting out.
import * as THREE from 'three';

const SEATING = {
  driver: { pelvis: -20, spine: [-16, -12, -7, 0, 2], legs: { r: { heel: [0.655, 0.62, 0.4], up: 32, out: 0.05, yaw: 0 }, l: { heel: [0.52, 0.62, 0.64], up: 4, out: 0.15, yaw: 6 } }, hands: { l: { wheel: 20 }, r: { wheel: 20 } } },
  passenger: { pelvis: -20, spine: [-16, -12, -7, 0, 2], legs: { r: { heel: [0.5, 0.62, -0.64], up: 4, out: 0.15 }, l: { heel: [0.46, 0.62, -0.38], up: 2, out: 0.12 } }, hands: { r: { palm: [0.2, 1.12, -0.62], fingers: [1, -0.12, 0.25], thumb: [-0.2, 0, 1] }, l: { palm: [0.18, 1.12, -0.39], fingers: [1, -0.12, -0.25], thumb: [-0.2, 0, -1] } } },
  rear_l: { pelvis: -16, spine: [-13, -9, -4, 2, 2], legs: { l: { heel: [-0.54, 0.62, 0.76], up: 2, out: 0.25, yaw: 10 }, r: { heel: [-0.54, 0.62, 0.46], up: 2, out: 0.25, yaw: 6 } }, hands: { l: { palm: [-0.58, 1.12, 0.72], fingers: [1, -0.12, -0.25], thumb: [-0.2, 0, -1] }, r: { palm: [-0.58, 1.12, 0.48], fingers: [1, -0.12, 0.25], thumb: [-0.2, 0, 1] } } },
  gunner: { pelvis: -4, spine: [2, 6, 8, 3, 0], shoulders: 14, legs: { r: { heel: [-0.54, 0.67, -0.15], up: 0, yaw: 8 }, l: { heel: [-0.42, 0.67, 0.15], up: 0, yaw: 8 } }, hands: { r: { elbow: [-0.2, -1, -0.45], palm: [-0.155, 2.133, -0.066], fingers: [0.9, 0.1, 0.35], thumb: [-0.1, 0.8, 0.6], curl: [60, 110, 140] }, l: { elbow: [-0.2, -1, 0.45], palm: [-0.155, 2.133, 0.066], fingers: [0.9, 0.1, -0.35], thumb: [-0.1, 0.8, -0.6], curl: [60, 110, 140] } } },
};
const swap = ([f, u, l]) => [f, u, -l], flip = (o) => ({ ...o, legs: { l: { ...o.legs.r, heel: swap(o.legs.r.heel) }, r: { ...o.legs.l, heel: swap(o.legs.l.heel) } }, hands: Object.fromEntries([['l', 'r'], ['r', 'l']].map(([a, b]) => [a, { palm: swap(o.hands[b].palm), fingers: swap(o.hands[b].fingers), thumb: swap(o.hands[b].thumb) }])) });
SEATING.rear_r = flip(SEATING.rear_l);
export const NAMES = ['driver', 'passenger', 'rear_l', 'rear_r', 'gunner'];
const V = (x, y, z) => new THREE.Vector3(x, y, z), W = (f, u, l) => V(l, u, f), Q = () => new THREE.Quaternion(), rad = Math.PI / 180, pitch = (d) => Q().setFromAxisAngle(V(1, 0, 0), d * rad), yaw = (d) => Q().setFromAxisAngle(V(0, 1, 0), d * rad);
const frame = (d, n) => { d = d.clone().normalize(); n = n.clone().addScaledVector(d, -n.dot(d)).normalize(); return new THREE.Matrix4().makeBasis(d, n, d.clone().cross(n)); }, swing = (d0, n0, d1, n1) => Q().setFromRotationMatrix(frame(d1, n1).multiply(frame(d0, n0).invert()));

// soldier: the model as it was made; car: likewise (for the seats' points and the steering wheel). Gives, for a seat,
// (P: its angles and what it reaches for, if it isn't one of the car's)
// { pelvis: where, bones: [[name, its own rotation]] } in the car's axes from its root
export function seated(soldier, car, name, P = SEATING[name]) {
  const rest = {}, was = {}, order = [], turn = {}, at = {}, up = {}; soldier.updateMatrixWorld(true); car.updateMatrixWorld(true);
  soldier.getObjectByName('root').traverse((o) => { if (!o.isBone && o.name !== 'root') return; order.push(o); rest[o.name] = o.getWorldPosition(V()); was[o.name] = o.getWorldQuaternion(Q()); up[o.name] = o.parent.name; });
  const point = (n) => car.worldToLocal(car.getObjectByName(n).getWorldPosition(V())), place = (n) => { const p = up[n]; if (n === 'root') { at[n] ??= rest[n].clone(); turn[n] ??= Q(); return; } if (!at[p]) place(p); at[n] ??= rest[n].clone().sub(rest[p]).applyQuaternion(turn[p]).add(at[p]); turn[n] ??= turn[p].clone(); }, R = (a, b) => rest[b].clone().sub(rest[a]);
  const limb = (top, mid, end, target, pole, restPole) => {   // two bones reach: the end to the target, the joint bends towards pole
    place(top); const a = at[top], l1 = R(top, mid).length(), l2 = R(mid, end).length(), d = target.clone().sub(a), dist = Math.min(d.length(), (l1 + l2) * 0.999); d.normalize(); const p = pole.clone().addScaledVector(d, -pole.dot(d)).normalize(), c = (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist);
    const joint = a.clone().addScaledVector(d, l1 * c).addScaledVector(p, l1 * Math.sqrt(Math.max(0, 1 - c * c))), tip = a.clone().addScaledVector(d, dist), n0 = R(top, end).cross(restPole), n1 = d.clone().cross(p); turn[top] = swing(R(top, mid), n0, joint.clone().sub(a), n1); at[mid] = joint; turn[mid] = swing(R(mid, end), n0, tip.clone().sub(joint), n1); at[end] = tip;
  };
  const grip = (s, palm, fingers, thumb, curl, pole) => {
    const k = s === 'l' ? 1 : -1, q = swing(R(`hand_${s}`, `middle_01_${s}`), R(`pinky_01_${s}`, `index_01_${s}`), fingers, thumb); limb(`upperarm_${s}`, `lowerarm_${s}`, `hand_${s}`, palm.clone().sub(R(`hand_${s}`, `socket_hand_${s}`).applyQuaternion(q)), pole || W(-0.2, -1, k * 0.55), W(-1, -0.35, 0)); turn[`hand_${s}`] = q;
    const f = fingers.clone().normalize(), t = thumb.clone().addScaledVector(f, -thumb.dot(f)).normalize(), ax = f.clone().cross(f.clone().cross(t).multiplyScalar(k)), bend = (a) => Q().setFromAxisAngle(ax, a * rad).multiply(q); for (const g of ['index', 'middle', 'ring', 'pinky']) curl.forEach((a, i) => { turn[`${g}_0${i + 1}_${s}`] = bend(a); }); [0.12, 0.3, 0.5].forEach((a, i) => { turn[`thumb_0${i + 1}_${s}`] = bend(a * curl[0]); });
  };
  place('root'); turn.pelvis = pitch(P.pelvis); at.pelvis = (P.at ? W(...P.at) : point(`seat_${name}`)).sub(rest.thigh_l.clone().add(rest.thigh_r).multiplyScalar(0.5).sub(rest.pelvis).applyQuaternion(turn.pelvis)); ['spine_01', 'spine_02', 'spine_03', 'neck_01', 'head'].forEach((b, i) => { turn[b] = pitch(P.spine[i]); place(b); });
  for (const [s, k] of [['l', 1], ['r', -1]]) {
    place(`clavicle_${s}`); turn[`clavicle_${s}`] = yaw(-k * (P.shoulders ?? 8)).multiply(turn.spine_03); const L = P.legs[s], q = yaw(k * (L.yaw ?? 6)).multiply(pitch(-L.up)); limb(`thigh_${s}`, `calf_${s}`, `foot_${s}`, W(...L.heel).sub(W(-0.045, -rest[`foot_${s}`].y, 0).applyQuaternion(q)), W(1, 0.6, k * (L.out ?? 0.12)), W(1, 0, 0)); turn[`foot_${s}`] = q;
    const h = P.hands[s]; if (h.wheel === undefined) { grip(s, W(...h.palm), W(...h.fingers), W(...h.thumb), h.curl || [18, 30, 38], h.elbow && W(...h.elbow)); continue; }
    const wheel = car.getObjectByName('steering_wheel'), axis = V(0, 1, 0).applyQuaternion(wheel.getWorldQuaternion(Q())); if (axis.y < 0) axis.negate(); const a = h.wheel * rad, X = V(1, 0, 0), rim = X.clone().cross(axis); if (rim.y < 0) rim.negate();   // (hands near ten and two, the fingers round the rim)
    const out = X.clone().multiplyScalar(k * Math.cos(a)).addScaledVector(rim, Math.sin(a)); grip(s, point('steering_wheel').addScaledVector(out, 0.202).addScaledVector(axis, 0.012), axis.clone().multiplyScalar(-0.8).addScaledVector(out, -0.45).addScaledVector(rim, 0.15), rim.clone().multiplyScalar(Math.cos(a)).addScaledVector(X, -k * Math.sin(a)), [62, 118, 150]);
  }
  for (const { name: n } of order) {   // the helpers between two bones, and the lower arm's twist
    const m = n.match(/^helper_(deltoid|elbow|knee|glute)_([lr])$/), t = n.match(/^lowerarm_twist_\d+_([lr])$/); if (m) { const [a, b] = { deltoid: ['clavicle', 'upperarm'], elbow: ['upperarm', 'lowerarm'], knee: ['thigh', 'calf'], glute: ['pelvis', 'thigh'] }[m[1]]; turn[n] = turn[a === 'pelvis' ? a : `${a}_${m[2]}`].clone().slerp(turn[`${b}_${m[2]}`], 0.5); }
    else if (t) { const rel = turn[`lowerarm_${t[1]}`].clone().invert().multiply(turn[`hand_${t[1]}`]), ax = R(`lowerarm_${t[1]}`, `hand_${t[1]}`).normalize(); let w = 2 * Math.atan2(rel.x * ax.x + rel.y * ax.y + rel.z * ax.z, rel.w); w = ((w + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; turn[n] = turn[`lowerarm_${t[1]}`].clone().multiply(Q().setFromAxisAngle(ax, w / 2)); }
    place(n);
  }
  const whole = (n) => turn[n].clone().multiply(was[n]), root = whole('root').invert(); return { pelvis: at.pelvis.clone().sub(at.root).applyQuaternion(root), bones: order.filter((o) => o.name !== 'root').map((o) => [o.name, whole(up[o.name]).invert().multiply(whole(o.name))]) };
}
