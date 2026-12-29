// The transport helicopter: it flies by the attack helicopter's code (heli.js) with numbers of its own. A pilot, a machine gun
// at the door on either side, and a hold in which people walk about while it flies, with a ramp at the back to board by and
// to jump from. Until the workbench has a model of it, its measures are these and its picture is made of grey blocks.
import { clamp, wrapAngle } from '../fieldkit/core/math.js';
import { CMD, BTN } from './sim.js';
import { clear, headingOf, placeOn } from './heli.js';
import { HATCH } from './tank.js';

export const KIND = 3;
const DT = 1 / 60;
// as HELI in heli.js: heavier, slower to get going and to turn, and it noses down less, so that people can stand in it
export const LIFTER = { mass: 13500, cog: 2.1, top: 38, back: 11, side: 12, climb: 9, sink: 8, gain: 6.2, turn: 0.95, high: 190, disc: 7.6, hub: 4.75, gear: [[1.5, -1.5], [-1.5, -1.5], [0, 3.9]], pods: 0, reload: 1, spin: 220, dip: [0.06, 0.34], rise: [0.05, 0.24], runs: [5, 28] };
// Inside, from its root (on the ground between its wheels): ahead is +z, left is +x. floor: how high it lies; wide: how far to either
// side one can walk; front: the wall behind the pilot; hinge, edge: where the ramp begins and ends; tall: the ceiling over the floor
export const HOLD = { floor: 0.72, wide: 1.1, front: 2.35, hinge: -2.9, edge: -5.3, tall: 2.05, door: 1.35 };
export const CREW = 3, PLACES = 7;   // seats 0 to 2 are the pilot's and the gunners'; from CREW on, places for people on their feet
const place = (i) => ({ name: 'hold', at: [i % 2 ? -0.75 : 0.75, HOLD.floor + 0.5, 0.6 - Math.floor(i / 2) * 0.95], door: [0, HOLD.edge - 1] });
export const SEATS = [{ name: 'pilot', at: [0.48, 1.5, 3.55], door: [2.1, 3.6] }, { name: 'left gun', at: [0.62, 1.3, HOLD.door], door: [2.3, HOLD.door] }, { name: 'right gun', at: [-0.62, 1.3, HOLD.door], door: [-2.3, HOLD.door] }, ...Array.from({ length: PLACES }, (_, i) => place(i))];
export const isHold = (c, seat) => c.kind === KIND && seat >= CREW;
export const slotAt = (seat) => (seat === 1 || seat === 2 ? HATCH : 0);
// The same for both helicopters. Parachutes need CHUTE m of air; the lamp by the ramp is green from SAFE on, with some metres to spare for hills. Under STEP a
// jump is only a hop; between, nobody has a parachute, and how hard he lands decides
export const CHUTE = 80, SAFE = 95, STEP = 3.2;
export const green = (map, c) => clear(map, c) >= SAFE;

// ---- the ramp ----  c.open: is it to be open; c.ramp: how far it is, 0 shut to 1 down
const DROPS = (HOLD.floor - 0.04) / (HOLD.hinge - HOLD.edge), RISES = 0.95;   // how it lies, down and shut: metres up for each metre back
export const rampSlope = (c) => RISES + (-DROPS - RISES) * c.ramp;
export const isOpen = (c) => c.ramp > 0.92;
export const moveRamp = (c) => { c.ramp = clamp(c.ramp + (c.open ? DT : -DT) / 1.7, 0, 1); };
export const floorAt = (c, z) => HOLD.floor + (z < HOLD.hinge ? (HOLD.hinge - z) * rampSlope(c) : 0);

// ---- in the hold ----
// where he stands in the world: ox, oz are his place in it, ex which way he faces against its nose
export const standing = (c, s) => placeOn(c, [s.ox, floorAt(c, s.oz), s.oz]);
// a tick on his feet. yaw: where he looks, against the helicopter's nose, so that both ends move him alike however it turns.
// true: he has gone over the edge of the ramp
export function walk(map, c, s, input, yaw) {
  const sn = Math.sin(yaw), cs = Math.cos(yaw), l = Math.max(1, Math.hypot(input.mx, input.mz)), v = input.buttons & BTN.SPRINT ? 4.4 : 2.3, x = (sn * input.mz - cs * input.mx) / l * v, z = (cs * input.mz + sn * input.mx) / l * v;
  s.ey += (x - s.ey) * 0.18; s.ez += (z - s.ez) * 0.18; const wide = HOLD.wide - (s.oz > 1.9 ? 0.25 : 0), open = isOpen(c); s.ox = clamp(s.ox + s.ey * DT, -wide, wide); let to = Math.min(HOLD.front, s.oz + s.ez * DT);
  // (on the ground, or low, he walks off it; higher up only with the green light, or if he jumps)
  const stop = open ? HOLD.edge + 0.3 : HOLD.hinge + 0.35, free = open && (clear(map, c) < STEP || green(map, c) || input.buttons & BTN.JUMP); if (to < stop && !free) to = s.oz < stop ? Math.min(stop, s.oz + 4 * DT) : stop; s.oz = to;
  if (Math.hypot(s.ey, s.ez) > 0.3) s.ex = wrapAngle(s.ex + clamp(wrapAngle(Math.atan2(s.ey, s.ez) - s.ex), -0.16, 0.16)); return open && s.oz < HOLD.edge;
}
// what E does for someone in the hold: the seat it takes him to, 'ramp', or null
export function atHand(c, s) {
  if (s.oz > 1.75 && Math.abs(s.ox) < 0.95 && !c.seats[0]) return 0; if (Math.abs(s.oz - HOLD.door) < 1 && Math.abs(s.ox) > 0.25) { const k = s.ox > 0 ? 1 : 2; if (!c.seats[k]) return k; }
  return s.oz < HOLD.hinge + 1.6 && (!c.seats[0] || c.down) ? 'ramp' : null;   // (in the air it is the pilot's, if there is one)
}
export const freePlace = (c) => { for (let k = CREW; k < SEATS.length; k++) if (!c.seats[k]) return k; return -1; };
// someone on foot who walks up the ramp: where in the hold he comes in, or null
export function climbs(c, s, place = freePlace(c)) {
  if (c.hp <= 0 || c.doom || !isOpen(c) || Math.hypot(c.vx, c.vz) > 4) return null; const b = c.box, dx = s.x - b.x, dz = s.z - b.z; if (dx * dx + dz * dz > 64) return null; const a = dx * b.cos - dz * b.sin, d = dx * b.sin + dz * b.cos; if (Math.abs(a) > HOLD.wide + 0.15 || d < HOLD.edge - 0.25 || d > HOLD.hinge) return null;
  const y = b.y - LIFTER.cog + floorAt(c, HOLD.edge); if (s.y < y - 1.1 || s.y > y + 1.2 || s.vx * b.sin + s.vz * b.cos < 0.25) return null; return place < 0 ? null : { ox: clamp(a, -HOLD.wide, HOLD.wide), oz: Math.max(d, HOLD.edge + 0.12) };
}

// ---- the guns at the doors ----
export const PIVOT = [1.42, HOLD.floor + 1.12, HOLD.door], EYE = 0.27;   // (left; the right one mirrored. EYE: the gunner looks along it from so far above)
const RAD = Math.PI / 180, sideOf = (seat) => (seat === 1 ? 1 : -1);
// where he looks, kept to what the door leaves open: [yaw, pitch]
export function doorAim(c, seat, yaw, pitch) {
  const h = headingOf(c), k = sideOf(seat), mid = h + k * Math.PI / 2, rel = clamp(wrapAngle(yaw - mid), -62 * RAD, 62 * RAD), p = placeOn(c, [k, 0, 0]), o = placeOn(c, [0, 0, 0]), lie = Math.asin(clamp(p[1] - o[1], -1, 1)) * Math.cos(rel); return [wrapAngle(mid + rel), clamp(pitch, lie - 58 * RAD, lie + 22 * RAD)];
}
export const pivot = (c, seat) => placeOn(c, [PIVOT[0] * sideOf(seat), PIVOT[1], PIVOT[2]]);
// a bullet starts on the line he looks along, at the end of the barrel
export function muzzle(c, s) { const [x, y, z] = pivot(c, s.seat), k = Math.cos(s.aimPitch) * 1.05; return [x + Math.sin(s.aimYaw) * k, y + EYE + Math.sin(s.aimPitch) * 1.05, z + Math.cos(s.aimYaw) * k, s.aimYaw, s.aimPitch]; }

// ---- what of it is solid ----  as in heli.js. The doors and, when it is down, the ramp leave the hold open to bullets
export const ROUNDS = [[4.2, 1.2, 0.5, 2.9], [2, 1.6, 0.4, 3.6], [-0.4, 1.6, 0.4, 3.6], [-2.6, 1.6, 0.6, 3.6], [-6, 0.7, 2.4, 3.6], [-8.9, 0.6, 2.4, 5], [0, 7.2, 4.45, 5]];
const F = HOLD.floor, WALL = 1.45, TOP = F + HOLD.tall, D0 = HOLD.door - 0.65, D1 = HOLD.door + 0.65;
const SHELL = [[-WALL, 0.42, HOLD.hinge, WALL, F - 0.04, 2.6], [-WALL, TOP, -3.4, WALL, 3.7, 2.8], ...[1, -1].flatMap((k) => [[HOLD.hinge, D0, F, TOP], [D1, 2.6, F, TOP], [D0, D1, F, F + 0.75]].map(([a, b, y0, y1]) => [k > 0 ? WALL - 0.12 : -WALL, y0, a, k > 0 ? WALL : -WALL + 0.12, y1, b])), [-1.2, 0.5, 2.6, 1.2, 1.75, 5.1], [-0.4, 2.7, -9.6, 0.4, 3.5, -3.4], [-0.15, 3.3, -9.8, 0.15, 5.1, -8.4]];
const GATE = [-1.2, F, HOLD.hinge - 0.3, 1.2, TOP, HOLD.hinge];
export const platesOf = (b) => (b.ramp > 0.5 ? SHELL : [...SHELL, GATE]);
export const GLASS = [[-1.1, 1.75, 2.6, 1.1, 2.75, 4.7]];
export const RIMS = [[1.25, 5.1, 2.4, 0.4, 3], [1.5, 2.4, -2.9, 0.4, 3.6]], SHUT = [1.25, -2.9, -4.2, 0.7, 2.8];
export const ALONG = [[0, 1.6, 4], [0, 1.8, 1], [0, 1.8, -2], [0, 3, -5], [0, 3.4, -8.8]];
