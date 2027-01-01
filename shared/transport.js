// The transport helicopter: it flies by the attack helicopter's code (heli.js) with numbers of its own. A pilot, a machine gun
// in a window on either side, and a hold in which people walk about while it flies, with a ramp at the back and a wide sliding
// door on either side to board by and to jump from. The measures are those of the model (assets/vehicles/transport_heli_generic).
import { describe } from './vehicles.js';
import { clamp, wrapAngle } from '../fieldkit/core/math.js';
import { CMD, BTN, groundAt } from './sim.js';
import { block } from './car.js';
import { buffet, clear, fly, headingOf, land, placeOn, LIFT_EXACT } from './heli.js';
import { waterAt } from './terrain.js';
import { HATCH } from './tank.js';

export const KIND = 3;
const DT = 1 / 60;
// as HELI in heli.js: heavier, slower to get going and to turn, and it noses down less, so that people can stand in it
export const LIFTER = { mass: 16500, cog: 2.2, top: 38, back: 11, side: 12, climb: 9, sink: 8, gain: 6.2, turn: 0.95, high: 190, disc: 7, gear: [[1.5, -3.6], [-1.5, -3.6], [0, 6.55]], pods: 0, reload: 1, spin: 220, dip: [0.06, 0.34], rise: [0.05, 0.24], runs: [5, 28] };
// Inside, from its root (on the ground between its wheels): ahead is +z, left is +x. floor: how high it lies; wide: how far to either
// side one can walk; front: the wall behind the pilot; hinge, edge: where the ramp begins and ends; tall: the ceiling over the floor; gun: where the gunners' windows are
export const HOLD = { floor: 0.72, wide: 1.1, front: 5, hinge: -5, edge: -7.4, tall: 2.05, gun: 4 };
// the side doors: from where to where they leave the wall open, and the sill one stands on before he steps out
export const SIDE = { from: 0.05, to: 2.45, mid: 1.25, sill: 1.24, out: 1.7 };
export const CREW = 3, PLACES = 7;   // seats 0 to 2 are the pilot's and the gunners'; from CREW on, places for people on their feet
const place = (i) => ({ name: 'hold', at: [i % 2 ? -0.75 : 0.75, HOLD.floor + 0.5, 1.9 - Math.floor(i / 2) * 1.3], door: [0, HOLD.edge - 1] });
export const SEATS = [{ name: 'pilot', at: [0.48, 1.5, 6.2], door: [2.1, 6.25] }, { name: 'left gun', at: [0.62, 1.3, HOLD.gun], door: [2.3, HOLD.gun] }, { name: 'right gun', at: [-0.62, 1.3, HOLD.gun], door: [-2.3, HOLD.gun] }, ...Array.from({ length: PLACES }, (_, i) => place(i))];
export const isHold = (c, seat) => c.kind === KIND && seat >= CREW;
export const slotAt = (seat) => (seat === 1 || seat === 2 ? HATCH : 0);
// The same for both helicopters. Parachutes need CHUTE m of air; the lamp by the ramp is green from SAFE on, with some metres to spare for hills. Under STEP a
// jump is only a hop; between, nobody has a parachute, and how hard he lands decides
export const CHUTE = 80, SAFE = 95, STEP = 3.2, ROPE = 20;   // ROPE: the ropes reach the ground from no higher than this
export const green = (map, c) => clear(map, c) >= SAFE;

// ---- the ramp and the side doors ----  c.open: is the ramp to be open; c.ramp: how far it is, 0 shut, LEVEL as the floor lies
// (as far as it goes in the air), 1 down on the ground. c.sides: are the side doors to be open; c.slid: how far they are, 0 to 1
const DROPS = (HOLD.floor - 0.04) / (HOLD.hinge - HOLD.edge); export const RISES = 0.95;   // how it lies, down and shut: metres up for each metre back
export const rampSlope = (c) => RISES + (-DROPS - RISES) * c.ramp;
const LEVEL = RISES / (RISES + DROPS);
export const isOpen = (c) => c.ramp > LEVEL - 0.05, slidOpen = (c) => c.slid > 0.9;
// The ramp sees to itself: it opens when the helicopter lands, shuts when it takes off, opens again once it is high enough to
// jump and shuts when it comes below that. What the pilot does with it in between holds until the next of these. h: metres
// under it; c.band: 0 on the ground, 1 low enough for the ropes, 2 above that, 3 high; -1: not known yet, and nothing happens by
// itself. The side doors go by height alone and by whoever is aboard, never by the pilot: open on the ground and as far up as the ropes reach,
// shut above that. Opened by the red light they shut again after SHUTS s (c.late counts them: on the server, browsers are told)
export const SHUTS = 4;
export function moveDoors(c, h) {
  const was = c.band; let band = c.down ? 0 : h >= SAFE || (was === 3 && h >= CHUTE) ? 3 : h <= ROPE || (was === 1 && h < ROPE + 1.5) ? 1 : 2; if (was === 1 && band > 1 && c.hung) band = 1;   // (nothing shuts while somebody hangs on a rope)
  if (was >= 0 && band !== was) { if (!band || band === 3) c.open = 1; else if (!was || was === 3) c.open = 0; if (!band || (band === 1 && was > 1)) c.sides = 1; else if (band > 1 && was < 2) c.sides = 0; } c.band = band;
  c.late = c.sides && band > 1 && h < SAFE - 1 && !c.hung ? (c.late || 0) + 1 : 0; if (c.late > SHUTS / DT) c.sides = c.late = 0;
  const to = c.open ? (c.down ? 1 : LEVEL) : 0, by = DT / 1.7; c.ramp = clamp(to, c.ramp - by, c.ramp + by); c.slid = clamp(c.slid + (c.sides ? DT : -DT) / 1.5, 0, 1);
}
export const floorAt = (c, z) => HOLD.floor + (z < HOLD.hinge ? (HOLD.hinge - z) * rampSlope(c) : 0);

// ---- the ropes ----  four, two outside each side door: [left, up, ahead], where each hangs from. Whoever goes down one keeps his place in
// the hold (ox, oz: the rope's top) and hangs s.hang metres under its sill. c.hung: which are in use, one bit each
export const ROPES = [[1.8, 2.75, 0.65], [1.8, 2.75, 1.85], [-1.8, 2.75, 0.65], [-1.8, 2.75, 1.85]], HUNG = 2.03, DROP = 1.1, END = ROPE + 1.8 - DROP;   // HUNG: his feet under the top when he takes hold; DROP: how much deeper they are once he has swung out; END: as far as one gets from there
// First he hooks on to the bar over the door, a second and a half in which s.hang only creeps up to HOOK; then he slides, without stopping.
// Where the rope ends in the air he hangs, and there (`dangles`) he has his gun: he is no passenger then but somebody with a weapon (`seated`)
// How he swings out of the door while he hooks on, as the workbench's clip has it (rappel_hook, `rootPath`): [seconds in it, metres out from
// where he stood, up, degrees he has turned to his left]. The clip is 1.8 s long and played in HOOKS
export const OUT = [[0, 0, 0, 0], [0.5, 0.02, 0, 0], [0.6, 0.034, 0, -13.9], [0.7, 0.071, 0, -38.4], [0.8, 0.183, 0, -72.1], [0.9, 0.334, 0, -106.8], [1, 0.594, 0, -146.3], [1.067, 0.75, 0, -167.9], [1.133, 0.8, 0, -176.6], [1.267, 0.77, 0, -180], [1.367, 0.914, -0.049, -180], [1.467, 1.065, -0.162, -180], [1.6, 1.18, -0.45, -180], [1.7, 1.222, -0.743, -180], [1.8, 1.24, -DROP, -180]], SWUNG = 1.8;
export function swing(t) { let i = 1; while (i < OUT.length - 1 && OUT[i][0] < t) i++; const a = OUT[i - 1], b = OUT[i], k = clamp((t - a[0]) / (b[0] - a[0]), 0, 1); return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k]; }
// He stands at STAND to begin with; on the rope it comes down AHEAD of him, once he has swung back to it (over the first 5 m)
export const STAND = 1.3, AHEAD = 0.29, away = (hang) => { const k = clamp((hang - HOOK) / 5, 0, 1), e = clamp(END - hang, 0, 1); return (AHEAD + (STAND + OUT[OUT.length - 1][1] - ROPES[0][0] - AHEAD) * (1 - k * k * (3 - 2 * k))) * e; };
// how far to the side of the helicopter his feet are
const beside = (s) => Math.sign(s.ox) * (s.hang < HOOK ? Math.abs(s.ox) + swing(s.hang / HOOK * SWUNG)[0] : ROPES[0][0] + away(s.hang));
export const HOOK = 0.1, HOOKS = 1.5, hooks = (s) => s.hang > 0 && s.hang < HOOK, dangles = (s) => s.hang >= END - 1e-3, seated = (s) => s.ride > 0 && !dangles(s), below = (s) => HUNG + (s.hang < HOOK ? -swing(s.hang / HOOK * SWUNG)[1] : DROP + s.hang - HOOK);
export const ropeOf = (s) => (s.ox < 0 ? 2 : 0) + (s.oz > SIDE.mid ? 1 : 0);
// a point so far down a rope; flying, it trails behind
export function onRope(c, ox, oz, down) {
  const [x, y, z] = placeOn(c, [ox, ROPES[0][1], oz]), v = Math.hypot(c.vx, c.vz), a = Math.min(0.8, v * 0.021), k = v > 0.01 ? Math.sin(a) * down / v : 0; return [x - c.vx * k, y - Math.cos(a) * down, z - c.vz * k];
}
// can somebody go down now: low enough for them, too high to step out. It is what the green at the side doors says, so walking out there is
// safe; by the red light there is no rope, and whoever walks out falls
export const roped = (c, h, most = 1) => slidOpen(c) && !c.doom && !c.down && h >= STEP && h <= ROPE + most;
// takes the nearest free rope on his side; false: both are in use
export function takeRope(c, s) {
  const k = s.ox < 0 ? 2 : 0, near = s.oz > SIDE.mid ? 1 : 0, n = [k + near, k + 1 - near].find((q) => !((c.hung || 0) & (1 << q))); if (n === undefined) return false;
  c.hung = (c.hung || 0) | (1 << n); s.oz = near === (n & 1) ? s.oz : SIDE.mid + (n & 1 ? 0.01 : -0.01); s.ox = Math.sign(s.ox) * clamp(Math.abs(s.ox), 0.9, SIDE.sill); s.hang = 0.001; s.ey = s.ez = 0; return true;
}
// how high his feet are over what is below them (water too)
export function under(map, c, s) { const [x, y, z] = standing(c, s); return y - Math.max(groundAt(map, x, z, y + 1), waterAt(map, x, z) ?? -1e9); }
// a tick on the rope: he slides by himself, fast, and only slower over the last metres. off: he asks to let go, which he can where it ends. true: he is off it
export function slide(map, c, s, off) {
  if (c.doom || c.hp <= 0) return true; const gap = under(map, c, s), left = END - s.hang; if (gap <= 0.05) return true; if (dangles(s)) return off;
  if (hooks(s)) {   // (to where one stands for it, and on the rope at the end of it, falling as fast as he swung out)
    const [x, , z] = ROPES[ropeOf(s)], to = Math.sign(x) * STAND, by = 1.6 * DT; s.ox = clamp(to, s.ox - by, s.ox + by); s.oz = clamp(z, s.oz - by, s.oz + by); s.hang += HOOK / HOOKS * DT; if (s.hang >= HOOK) { s.hang = HOOK; s.ox = x; s.oz = z; s.ez = 4.5; } return false;
  }
  if (left < 0.04) { s.hang = END; s.ez = 0; return false; }
  const v = Math.min(9.5, Math.max(2.2, gap * 4), Math.max(1, left * 5)); s.ez += clamp(v - s.ez, -45 * DT, 16 * DT); s.hang = Math.min(END, s.hang + Math.max(0, s.ez) * DT); return false;
}

// ---- in the hold ----
// where he stands in the world: ox, oz are his place in it, ex which way he faces against its nose
// (on the ground the last half metre out of a side door is the step up to its sill, so nobody jumps up or down in the picture)
const REACHES = SIDE.out - SIDE.sill; export const stepped = (c, ox) => (c.down && Math.abs(ox) > SIDE.sill ? Math.max(0, 1 - (Math.abs(ox) - SIDE.sill) / REACHES) : 1);
export const standing = (c, s) => s.hang > 0 ? onRope(c, beside(s), s.oz, below(s)) : placeOn(c, [s.ox, floorAt(c, s.oz) * stepped(c, s.ox), s.oz]);
// a tick on his feet. yaw: where he looks, against the helicopter's nose, so that both ends move him alike however it turns.
// true: he has gone over the edge of the ramp, or out by a side door
export function walk(map, c, s, input, yaw) {
  const sn = Math.sin(yaw), cs = Math.cos(yaw), l = Math.max(1, Math.hypot(input.mx, input.mz)), v = input.buttons & BTN.SPRINT ? 4.4 : 2.3, x = (sn * input.mz - cs * input.mx) / l * v, z = (cs * input.mz + sn * input.mx) / l * v;
  s.ey += (x - s.ey) * 0.18; s.ez += (z - s.ez) * 0.18; const open = isOpen(c), by = slidOpen(c) && s.oz > SIDE.from + 0.25 && s.oz < SIDE.to - 0.25;
  // (over the ramp on the ground, or low; higher up only with the green light, or if he jumps. A side door holds nobody back)
  const h = open || by ? clear(map, c) : 0, low = by && roped(c, h); if (low && Math.abs(s.ox) > SIDE.sill - 0.02 && s.ey * s.ox > 0.2 && takeRope(c, s)) return false;   // (out by the side door, and down a rope)
  const may = h < STEP || h >= SAFE || !!(input.buttons & BTN.JUMP), free = open && may, wide = by ? (low ? SIDE.sill : SIDE.out + 0.1) : HOLD.wide - (s.oz > HOLD.front - 0.45 ? 0.25 : 0); s.ox = clamp(s.ox + s.ey * DT, -wide, wide); if (Math.abs(s.ox) > SIDE.out) return true;
  let to = Math.min(HOLD.front, s.oz + s.ez * DT); if (Math.abs(s.ox) > HOLD.wide + 0.02) to = clamp(to, SIDE.from + 0.26, SIDE.to - 0.26);   // (between the door's posts)
  const stop = open ? HOLD.edge + 0.3 : HOLD.hinge + 0.35; if (to < stop && !free) to = s.oz < stop ? Math.min(stop, s.oz + 4 * DT) : stop; s.oz = to;
  if (Math.hypot(s.ey, s.ez) > 0.3) s.ex = wrapAngle(s.ex + clamp(wrapAngle(Math.atan2(s.ey, s.ez) - s.ex), -0.16, 0.16)); return open && s.oz < HOLD.edge;
}
// what E does for someone in the hold: the seat it takes him to, 'rope', 'doors', 'ramp', or null. h: how high it is
export function atHand(c, s, h = 0) {
  if (Math.abs(s.ox) > 0.6 && s.oz > SIDE.from && s.oz < SIDE.to && roped(c, h)) return 'rope'; if (Math.abs(s.ox) > 0.6 && s.oz > SIDE.from && s.oz < SIDE.to) return 'doors';
  if (s.oz > HOLD.front - 0.6 && Math.abs(s.ox) < 0.95 && !c.seats[0]) return 0; if (Math.abs(s.oz - HOLD.gun) < 1 && Math.abs(s.ox) > 0.25) { const k = s.ox > 0 ? 1 : 2; if (!c.seats[k]) return k; }
  return s.oz < HOLD.hinge + 1.6 ? 'ramp' : null;
}
export const freePlace = (c) => { for (let k = CREW; k < SEATS.length; k++) if (!c.seats[k]) return k; return -1; };
// someone on foot who walks up the ramp, or walks or jumps in by an open side door: where in the hold he comes in, or null
export function climbs(c, s, place = freePlace(c)) {
  if (c.hp <= 0 || c.doom || (!isOpen(c) && !slidOpen(c)) || Math.hypot(c.vx, c.vz) > 4) return null; const b = c.box, dx = s.x - b.x, dz = s.z - b.z; if (dx * dx + dz * dz > 64) return null; const a = dx * b.cos - dz * b.sin, d = dx * b.sin + dz * b.cos;
  if (slidOpen(c) && Math.abs(a) > SIDE.sill && Math.abs(a) < SIDE.out + 0.3 && d > SIDE.from + 0.2 && d < SIDE.to - 0.2) {
    const k = Math.sign(a), up = s.y - placeOn(c, [a, 0, d])[1], on = clamp(up / HOLD.floor, 0.2, 1); if (up < HOLD.floor - 1.1 || up > HOLD.floor + 1 || (s.vx * b.cos - s.vz * b.sin) * k > -0.6 || place < 0) return null;
    return { ox: k * (SIDE.sill + REACHES * (1 - on)), oz: clamp(d, SIDE.from + 0.3, SIDE.to - 0.3) };
  }
  if (!isOpen(c) || Math.abs(a) > HOLD.wide + 0.15 || d < HOLD.edge - 0.25 || d > HOLD.hinge) return null;
  const y = b.y - LIFTER.cog + floorAt(c, HOLD.edge); if (s.y < y - 1.1 || s.y > y + 1.2 || s.vx * b.sin + s.vz * b.cos < 0.25) return null; return place < 0 ? null : { ox: clamp(a, -HOLD.wide, HOLD.wide), oz: Math.max(d, HOLD.edge + 0.12) };
}

// on foot beside an open side door, near enough to climb in: where in the hold he comes to stand, or null. a, d: where he is, left and ahead
export const bySill = (c, a, d) => (slidOpen(c) && Math.abs(a) > SIDE.sill && Math.abs(a) < 3 && d > SIDE.from - 0.5 && d < SIDE.to + 0.5 ? { ox: Math.sign(a) * 0.95, oz: clamp(d, SIDE.from + 0.4, SIDE.to - 0.4) } : null);

// ---- the guns in the windows ----
export const PIVOT = [1.42, HOLD.floor + 1.12, HOLD.gun], EYE = 0.27;   // (left; the right one mirrored. EYE: the gunner looks along it from so far above)
const RAD = Math.PI / 180, sideOf = (seat) => (seat === 1 ? 1 : -1);
// where he looks, kept to what the window leaves open: [yaw, pitch]
export function doorAim(c, seat, yaw, pitch) {
  const h = headingOf(c), k = sideOf(seat), mid = h + k * Math.PI / 2, rel = clamp(wrapAngle(yaw - mid), -62 * RAD, 62 * RAD), p = placeOn(c, [k, 0, 0]), o = placeOn(c, [0, 0, 0]), lie = Math.asin(clamp(p[1] - o[1], -1, 1)) * Math.cos(rel); return [wrapAngle(mid + rel), clamp(pitch, lie - 58 * RAD, lie + 22 * RAD)];
}
export const pivot = (c, seat) => placeOn(c, [PIVOT[0] * sideOf(seat), PIVOT[1], PIVOT[2]]);
// a bullet starts on the line he looks along, at the end of the barrel
export function muzzle(c, s) { const [x, y, z] = pivot(c, s.seat), k = Math.cos(s.aimPitch) * 1.05; return [x + Math.sin(s.aimYaw) * k, y + EYE + Math.sin(s.aimPitch) * 1.05, z + Math.cos(s.aimYaw) * k, s.aimYaw, s.aimPitch]; }

// ---- what of it is solid ----  as in heli.js, from the manifest's boxes. The windows, the side doors while they are open and the ramp when it
// is down leave the hold open to bullets. ROUNDS: [ahead, how wide, from, to]; the last two are the rotors, each at its own height
export const ROUNDS = [[6.5, 1.2, 0.5, 2.9], [4, 1.6, 0.4, 3.9], [1.2, 1.6, 0.4, 3.4], [-1.6, 1.6, 0.4, 3.4], [-4, 1.8, 0.5, 3.4], [-6.6, 1.3, 1.6, 4.6], [-8.8, 1.1, 2.7, 5], [5.1, 6.7, 4.35, 4.9], [-7.9, 6.7, 5.6, 6.2]];
const F = HOLD.floor, TOP = F + HOLD.tall, both = (x0, y0, z0, x1, y1, z1) => [[x0, y0, z0, x1, y1, z1], [-x1, y0, z0, -x0, y1, z1]], IN = 1.31, WALL = 1.46;
const SHELL = [[-1.2, 0.45, 5.25, 1.2, 1.6, 7.8], [-1.45, 0.42, HOLD.hinge, 1.45, F, 5.25], [-1.4, TOP, -6.9, 1.4, 3.24, 5.4], [-0.5, 3.24, 3.4, 0.5, 3.7, 6.2], [-0.5, 3.24, -9.6, 0.5, 5, -5.8], [-1.1, 2.72, -9.9, 1.1, 3.24, -6.9],
  ...both(IN, F, 4.65, WALL, TOP, 5.25), ...both(IN, F, 3.35, WALL, 1.47, 4.65), ...both(IN, F, 2.45, WALL, TOP, 3.35), ...both(IN, F, HOLD.hinge, WALL, TOP, 0.05), ...both(1.2, 1.5, -6.4, 1.43, TOP, HOLD.hinge), ...both(1.46, 0.5, -5, 1.96, 1.28, -2.45), ...both(0.49, 3.2, -9, 1.31, 4.03, -5.4)];
const GATE = [-1.3, F, HOLD.hinge - 0.3, 1.3, TOP, HOLD.hinge], DOORS = both(IN, F, SIDE.from, WALL, 2.63, SIDE.to);
// burnt out (assets/vehicles/transport_heli_generic_wreck): it has sunk onto its belly, its tail, ramp and doors are off, and the hold's walls are torn low towards the back
const LOW = 0.42, BURNT = [[-1.25, 0.45, 5.15, 1.25, 2.25, 7.6], [-1.45, 0.42, -5, 1.45, 0.74, 5.2], [-0.53, 2.7, 3.05, 0.53, 3.6, 6.35], [-1.4, 2.6, 2.5, 1.4, 2.95, 5.4], ...both(IN, F, 4.65, WALL, 2.7, 5.25), ...both(IN, F, 3.35, WALL, 1.47, 4.65), ...both(IN, F, 2.45, WALL, 2.7, 3.35), ...both(IN, F, -5, WALL, 1.45, 0)].map(([a, b, c, d, e, f]) => [a, b - LOW, c, d, e - LOW, f]);
// (made once for each way it can stand)
const KINDS = new Map();
export function platesOf(b) { const k = b.burnt ? 8 : (b.ramp > 0.5 ? 1 : 0) + (b.slid > 0.5 ? 2 : 0); let p = KINDS.get(k); if (!p) KINDS.set(k, (p = b.burnt ? BURNT : [...SHELL, ...(k & 1 ? [] : [GATE]), ...(k & 2 ? [] : DOORS)])); return p; }
export const GLASS = [[-1.2, 1.6, 5.25, 1.2, 2.75, 7.1]];
export const RIMS = [[1.25, 7.8, 5.1, 0.4, 3], [1.5, 5.1, -5, 0.4, 3.6], [1.96, -2.45, -5, 0.4, 1.3]], SHUT = [1.3, -5, -6.3, 0.7, 2.8];
export const ALONG = [[0, 1.6, 6.4], [0, 1.8, 3.6], [0, 1.8, 0.8], [0, 1.8, -2], [0, 2, -4.6], [0, 3.6, -7], [0, 3.8, -9]];
// how far along it others keep off it (heli.js)
export const REACH = [-6, 5];

// ---- what it is (vehicles.js) ----
const shells = new Map(), shell = (b) => { const p = platesOf(b); let l = shells.get(p); if (!l) shells.set(p, (l = [...p, ...(b.burnt ? [] : GLASS)].map((q) => block(...q)))); return l; };
describe(KIND, () => ({
  name: 'transport helicopter', sign: 'lift', flies: true, spec: LIFTER, seats: SEATS, exact: LIFT_EXACT, along: ALONG, room: 7.2, over: 1.9, bump: 24, under: 0.35, bullet: 130, shell: 130, wide: 8, slot: slotAt, ring: -1, board: 'side', fill: SEATS.map((_, k) => k).slice(CREW), crew: SEATS.length,
  stand: land, drive: fly, knock: buffet, plates: (b) => [[0, platesOf(b)]], closed: (b) => [[0, shell(b)]], muzzle,
  tell: (w, c) => w.u8(Math.round(c.rev * 255)).u8(Math.round(c.ramp * 255)).u8(Math.round(c.slid * 127) | (c.sides ? 128 : 0)), hear: (r, c, f) => { c.doom = f & 8 ? 1 : 0; c.down = f & 16 ? 1 : 0; c.open = f & 128 ? 1 : 0; c.rev = r.u8() / 255; c.ramp = r.u8() / 255; const slid = r.u8(); c.slid = (slid & 127) / 127; c.sides = slid >> 7; c.pods = 0; }, blend: ['rev', 'ramp', 'slid'],
  lasts: 360, call: 160, aim: 6, hunted: { first: 14, then: 26, more: 14, spared: 36, reach: 95 },   // (time enough to come in, let everybody down and be gone)
}));
