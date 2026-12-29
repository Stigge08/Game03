// The tyres of the cars: what shoots them flat or off. How one then drives is in shared/car.js (TYRE), mending in repairs.js.
import { TYRE, setTyre, toWorld, tyre, CAR } from '../shared/car.js';
import { BLASTS, BOOM } from '../shared/blast.js';

// damage of a gun until a tyre is flat, and until its rubber comes off (a rifle: 3 hits, and 9 more)
const FLAT = 70, OFF = 290;
export function hitTyre(c, i, n) {
  if (c.kind || c.hp <= 0 || tyre(c, i) === TYRE.OFF) return false; const worn = (c.worn ??= [0, 0, 0, 0]), was = tyre(c, i); worn[i] += n;
  const to = worn[i] >= OFF ? TYRE.OFF : worn[i] >= FLAT ? TYRE.FLAT : was; if (to === was) return false; setTyre(c, i, to); return true;
}
// a blast at x, y, z: beside a wheel it takes the air, right at it the rubber
export function blastTyres(c, kind, x, y, z) {
  if (c.kind || c.hp <= 0) return; const { car, reach } = BLASTS[kind]; if (!car) return; const wide = kind === BOOM.fuel ? reach : car >= 40 ? 2.4 : 1.7;
  CAR.wheels.forEach((w, i) => { const q = toWorld(c, w), d = Math.max(0, Math.hypot(q[0] - x, q[1] - y, q[2] - z) - CAR.r); if (d < wide) hitTyre(c, i, d < wide * 0.35 ? OFF : FLAT); });
}
// back to four whole ones
export const newTyres = (c) => { c.tyres = 0; c.worn = null; };
