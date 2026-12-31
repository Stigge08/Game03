// How a swimmer looks: which of the workbench's clips, where in it, and how he lies in the water. Worked out by everyone for himself from
// what he does (shared/swim.js) and how he moves; nothing of it is sent
import * as THREE from 'three';
import { CLIMBS, DIVES, FLOATS, RISES, UNDER, inClip } from '/shared/swim.js';

const REF = { swim_slow: 0.6, swim_fast: 1.2, dive_swim: 0.8 }, MOST = 2.2;   // m/s the strokes were made for; no faster than MOST times that, or he flails (sprinting he glides a little)
const E = new THREE.Euler(), Q = new THREE.Quaternion(), V = new THREE.Vector3();
// view.S: { id, t: seconds in it, fade, up: how his body points up or down, stroke: how many he has done }
export function swims(view, s, dt) {
  const was = view.S, S = (view.S ??= { x: s.x, y: s.y, z: s.z, v: 0, vy: 0, run: 0, up: 0, shot: 0, stroke: 0, fresh: s.swim === FLOATS && s.swimT < 20 && view.grounded !== false && Math.hypot(s.vx, s.vz) > 0.3, id: '' }), dur = (n) => view.clipLength(n), k = 1 - Math.exp(-dt * 7);
  if (dt > 0) { const v = Math.hypot(s.x - S.x, s.z - S.z) / dt, vy = (s.y - S.y) / dt; if (v < 12) S.v += (v - S.v) * k; if (Math.abs(vy) < 12) S.vy += (vy - S.vy) * k; } S.x = s.x; S.y = s.y; S.z = s.z; S.fade = was ? 0.28 : 0.2; let tilt = 0; const before = S.id;
  if (s.dead) { S.id = 'swim_shot'; S.t = S.shot += dt; S.t = Math.min(S.t, dur('swim_shot') - 0.01); S.fade = 0.2; }
  else if (s.swim === CLIMBS) { S.id = 'swim_climb'; S.t = inClip(s); }
  else if (s.swim === DIVES) { S.id = 'dive_down'; S.t = inClip(s); }
  else if (s.swim === RISES) { S.id = 'dive_up'; S.t = inClip(s); }
  else {
    const under = s.swim === UNDER, go = under ? Math.hypot(S.v, S.vy) : S.v, moves = go > (before === 'swim_idle' || before === 'dive_idle' ? 0.3 : 0.18); S.fresh &&= !under && s.swimT / 60 < 1.1;
    if (S.fresh) { S.id = 'swim_enter'; S.t = s.swimT / 60 + 0.2; }
    else { S.id = under ? (moves ? 'dive_swim' : 'dive_idle') : !moves ? 'swim_idle' : go > (before === 'swim_fast' ? 1 : 1.2) ? 'swim_fast' : 'swim_slow'; const L = dur(S.id), was = S.run; S.run += dt / L * (REF[S.id] ? Math.min(MOST, Math.max(0.6, go / REF[S.id])) : 1); if (Math.floor(S.run) !== Math.floor(was) && REF[S.id]) S.stroke++; S.t = (S.run % 1) * L; S.fade = 0.4; }
    if (under && moves) tilt = Math.max(-1.25, Math.min(1.25, Math.atan2(S.vy, Math.max(0.15, S.v))));
  }
  S.up += (tilt - S.up) * (1 - Math.exp(-dt * 5));
}
// under water his body points where he goes, turned about the middle of it, a metre over his feet
export function lean(group, S) { if (Math.abs(S.up) < 0.01) return; Q.setFromEuler(E.set(-S.up, 0, 0)); V.set(0, 1, 0).applyQuaternion(group.quaternion); group.position.add(V); group.quaternion.multiply(Q); V.set(0, 1, 0).applyQuaternion(group.quaternion); group.position.sub(V); }
