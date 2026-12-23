// The transport plane: it crosses the map, turns outside it and comes back on another line, for as long as the match
// runs. Where it is follows from the match's clock (ticks) alone, so everyone sees the same one and it is never sent.
import { clamp, wrapAngle } from '../fieldkit/core/math.js';
import { hash } from './weather.js';

export const HIGH = 440, SPEED = 48, TURN = 18, SHOVE = 2.5;   // metres up (its floor), m/s over the map, seconds to come round; so many before the end whoever is still aboard gets a boot in the back
// inside, in metres from its middle: ahead is +z, left is +x. wide: how far to either side one can walk; front: the wall
// behind the pilots; hinge: where the ramp begins; edge: where it ends
export const CABIN = { wide: 1.15, front: 5.4, hinge: -4.4, edge: -7.3, drop: 0.17 };
const line = (k, half) => {   // one pass: its heading, and how far to the right of the map's middle it lies
  const yaw = 0.9 + k * (Math.PI + 0.34) + (hash(k * 97 + 5) - 0.5) * 0.3, right = half * (0.12 + 0.2 * hash(k * 131 + 9)), s = Math.sin(yaw), c = Math.cos(yaw); return { s, c, ox: -c * right, oz: s * right };
};
// { k: which pass, u: seconds into it, x, y, z, yaw, bank, vx, vz; wait: seconds until the green light (0: it is on, or
// over), left: seconds until everyone has to be out (below 0: too late for this pass) }
export function planeAt(tick, half) {
  const L = half + 110, pass = L * 2 / SPEED, all = pass + TURN, t = Math.max(0, tick / 60), k = Math.floor(t / all), u = t - k * all, a = line(k, half), on = (L - half + 60) / SPEED, off = (L + half - 130) / SPEED, o = { k, u, y: HIGH, wait: u < on ? on - u : u < off ? 0 : all - u + on, left: off - u, green: u >= on && u < off };
  if (u <= pass) { const d = u * SPEED - L; return Object.assign(o, { x: a.s * d + a.ox, z: a.c * d + a.oz, vx: a.s * SPEED, vz: a.c * SPEED, yaw: wrapAngle(Math.atan2(a.s, a.c)), bank: 0 }); }
  const b = line(k + 1, half), w = (u - pass) / TURN, w2 = w * w, w3 = w2 * w, m = SPEED * TURN, h = [2 * w3 - 3 * w2 + 1, w3 - 2 * w2 + w, 3 * w2 - 2 * w3, w3 - w2], g = [6 * w2 - 6 * w, 3 * w2 - 4 * w + 1, 6 * w - 6 * w2, 3 * w2 - 2 * w], e = [12 * w - 6, 6 * w - 4, 6 - 12 * w, 6 * w - 2];
  const mix = (q, p) => { const from = p === 'x' ? a.s * L + a.ox : a.c * L + a.oz, to = p === 'x' ? -b.s * L + b.ox : -b.c * L + b.oz; return q[0] * from + q[1] * m * (p === 'x' ? a.s : a.c) + q[2] * to + q[3] * m * (p === 'x' ? b.s : b.c); };
  const vx = mix(g, 'x') / TURN, vz = mix(g, 'z') / TURN, ax = mix(e, 'x') / TURN / TURN, az = mix(e, 'z') / TURN / TURN, v = Math.hypot(vx, vz) || 1, turn = (ax * vz - az * vx) / (v * v);
  return Object.assign(o, { x: mix(h, 'x'), z: mix(h, 'z'), vx, vz, yaw: Math.atan2(vx, vz), bank: clamp(turn * 2.6, -0.45, 0.45) * Math.min(1, 5 * w, 5 * (1 - w)) });
}
// where someone stands who has just come aboard: two rows, facing each other
export const standAt = (n) => [n % 2 ? 0.85 : -0.85, 4.4 - Math.floor((n % 16) / 2) * 1.05];
export const floorAt = (z) => (z < CABIN.hinge ? (z - CABIN.hinge) * CABIN.drop : 0);
// from the cabin to the world (bank left out: it only shows)
export function outside(P, x, z) { const s = Math.sin(P.yaw), c = Math.cos(P.yaw); return { x: P.x + c * x + s * z, y: P.y + floorAt(z), z: P.z - s * x + c * z }; }
