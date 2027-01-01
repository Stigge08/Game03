// The attack helicopter: one of the match's vehicles (map.cars, car.js) of another kind. How it flies, its two seats, what of
// it is solid, and where its gun and rockets fire from. The server flies it from the pilot's inputs and the pilot's browser
// predicts it with the same code, as with the car. Made to be easy before real: hands off, it hovers level where it is.
import { describe, kindOf } from './vehicles.js';
import { dry } from './fuel.js';
import { clamp, wrapAngle } from '../fieldkit/core/math.js';
import { heightAt, waterAt } from './terrain.js';
import { groundAt } from './sim.js';
import { block, boxOf } from './car.js';
import { housesAt, partTop, toHouse, toWorld as inWorld } from './houses.js';
import { KINDS, fell, near } from './trees.js';
import { KIND as LIFT, LIFTER, REACH, ROUNDS as LIFT_ROUNDS, moveDoors } from './transport.js';

export const KIND = 1;   // (0, or nothing: a car)
// assets/vehicles/attack_heli_generic, its manifest (test/heli.test.js compares). cog: the middle of the mass over the root.
// dip, rise: how far down and up its nose can be aimed (rad), hovering and flying ahead; runs: from which speed to which that grows (m/s).
// m/s: top ahead, back and side; climb, sink. gain: the most it changes its speed in a second. high: how far over the ground it climbs
export const HELI = { mass: 7200, cog: 1.85, top: 46, back: 15, side: 17, climb: 11, sink: 9, gain: 9.5, turn: 1.5, high: 150, disc: 6.05, hub: 4.12, gear: [[1.05, 1.55], [-1.05, 1.55], [0, -6.4]], pods: 14, reload: 8 * 60, spin: 170, dip: [0.12, 0.7], rise: [0.1, 0.42], runs: [5, 30] };
export const SEATS = [{ name: 'pilot', at: [0, 2.24, 1.62], door: [1.65, 1.45] }, { name: 'gunner', at: [0, 1.55, 2.98], door: [1.75, 2.95] }];
// what a crew has in its hands, as slots of its own (weapons.js); both are under THROW in sim.js
export const PODS = 6, NOSE = 7, slotAt = (seat) => (seat ? NOSE : PODS);
const of = (c) => (c.kind === LIFT ? LIFTER : HELI);   // (whose numbers it flies by: the transport helicopter shares all this)
const DT = 1 / 60, G = 9.81, RAD = Math.PI / 180, EDGE = 22;
// rev: how fast the rotor turns, 0 to 1; doom: ticks since it was shot down, 0: flying; pods: rockets left, load: ticks until they are full again;
// wx, wy, wz: how fast it noses up, turns left and leans right (rad/s); gy, gp: the gun; down: does it stand on its wheels?
export const EXACT = ['x', 'y', 'z', 'qx', 'qy', 'qz', 'qw', 'vx', 'vy', 'vz', 'wx', 'wy', 'wz', 'rev', 'doom', 'pods', 'load', 'down'];
export const LIFT_EXACT = [...EXACT, 'ramp', 'open', 'slid', 'sides', 'band', 'hung'];
const settle = (c) => { for (const k of c.kind === LIFT ? LIFT_EXACT : EXACT) c[k] = Math.fround(c[k]); return c; }, smooth = (v, a, b) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const pose = { yaw: 0, nose: 0, lean: 0 };
function angles(c) { const { qx: x, qy: y, qz: z, qw: w } = c; pose.yaw = Math.atan2(2 * (x * z + y * w), 1 - 2 * (x * x + y * y)); pose.nose = Math.asin(clamp(2 * (y * z - x * w), -1, 1)); pose.lean = Math.atan2(2 * (x * y + z * w), 1 - 2 * (x * x + z * z)); return pose; }
function turned(c, yaw, nose, lean) {   // about the upright first, then its nose up, then leaning over
  const a = Math.sin(yaw / 2), A = Math.cos(yaw / 2), b = Math.sin(-nose / 2), B = Math.cos(-nose / 2), d = Math.sin(lean / 2), D = Math.cos(lean / 2), x = A * b, y = a * B, z = -a * b, w = A * B;
  c.qx = x * D + y * d; c.qy = y * D - x * d; c.qz = z * D + w * d; c.qw = w * D - z * d;
}
// How it is dt seconds after its last tick, for drawing it only: pictures don't come in step with the ticks, and its nose would
// turn in jumps beside a view that turns with every picture. Gives a copy
export function ahead(c, dt) { const o = { ...c }; if (c.down) return o; const { yaw, nose, lean } = angles(c); turned(o, yaw + c.wy * dt, nose + c.wx * dt, lean + c.wz * dt); o.x += c.vx * dt; o.y += c.vy * dt; o.z += c.vz * dt; return o; }
export const headingOf = (c) => angles(c).yaw;
const spot = (c, a, b, d) => { const { qx: x, qy: y, qz: z, qw: w } = c; b -= of(c).cog; return [c.x + (1 - 2 * (y * y + z * z)) * a + 2 * (x * y - z * w) * b + 2 * (x * z + y * w) * d, c.y + 2 * (x * y + z * w) * a + (1 - 2 * (x * x + z * z)) * b + 2 * (y * z - x * w) * d, c.z + 2 * (x * z - y * w) * a + 2 * (y * z + x * w) * b + (1 - 2 * (x * x + y * y)) * d]; };

export const newHeli = (map, x, z, yaw, kind = KIND) => land(map, { kind, seats: Array(kind === LIFT ? 10 : 5).fill(0), ramp: 1, open: 1, slid: 1, sides: 1, band: 0, hung: 0, home: { x, z, yaw }, hand: false, horn: false, hp: 100, hit: 0, steer: 0, gy: 0, gp: 0 }, x, z, yaw);
// the ground as its three wheels find it: how high under the root, and how it lies
function under(map, c, x, z, yaw, y) {
  const s = Math.sin(yaw), k = Math.cos(yaw), G3 = of(c).gear, [l, r, t] = G3.map(([a, d]) => groundAt(map, x + k * a + s * d, z - s * a + k * d, y)), front = (l + r) / 2, long = G3[0][1] - G3[2][1], rise = (front - t) / long; return { nose: Math.atan(rise), lean: Math.atan2(l - r, G3[0][0] * 2), y: front - rise * G3[0][1] };
}
export function land(map, c, x, z, yaw) {   // on its wheels, its rotor still
  const H = of(c), g = under(map, c, x, z, yaw, 1e4); Object.assign(c, { x, y: g.y + H.cog, z, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, rev: 0, doom: 0, pods: H.pods, load: 0, down: 1, ramp: 1, open: 1, slid: 1, sides: 1, band: 0, hung: 0, rocks: 0 }); turned(c, yaw, g.nose, g.lean); const [X, Y, Z] = spot(c, 0, 0, 0); c.x += x - X; c.y += g.y - Y; c.z += z - Z; settle(c); c.box = boxOf(c); return c;
}
// a wreck that has come down tips over onto the ground it lies on, a little more each tick; true once it lies still
export function slump(map, c) {
  const P = angles(c), g = under(map, c, c.x, c.z, P.yaw, c.y), a = clamp(g.nose, -0.6, 0.6) - P.nose, b = clamp(g.lean, -0.6, 0.6) - P.lean; turned(c, P.yaw, P.nose + a * 0.09, P.lean + b * 0.09);
  let deep = -1e9; for (const [u, d] of of(c).gear) { const [x, y, z] = spot(c, u, 0, d); deep = Math.max(deep, groundAt(map, x, z, c.y) - y); } c.y += deep; c.vx = c.vy = c.vz = c.wx = c.wy = c.wz = 0; settle(c); return Math.abs(a) + Math.abs(b) < 0.004;
}
// put in the air, its rotor turning (for testing)
export function aloft(map, c, x, y, z, yaw) { land(map, c, x, z, yaw); turned(c, yaw, 0, 0); c.y = y; c.rev = 1; c.down = 0; c.ramp = c.open = c.slid = c.sides = 0; c.band = -1; settle(c); c.box = boxOf(c); return c; }
// how high its wheels are over what is below them (water too)
export function clear(map, c) { const w = waterAt(map, c.x, c.z); return c.y - of(c).cog - Math.max(groundAt(map, c.x, c.z, c.y), w ?? -1e9); }

// How far its nose follows his eyes down or up: hovering only a little, since its rotor carries it level; the faster it flies
// ahead, the more. So whoever wants to aim down at something flies at it
const aimed = (H, pitch, fast) => { const k = smooth(fast, ...H.runs), { dip, rise } = H; return clamp(pitch, -(dip[0] + (dip[1] - dip[0]) * k), rise[0] + (rise[1] - rise[0]) * k); };
// Struck by a blast at (x, y, z) that would push it to v m/s: it is thrown away from it, the struck side up and its nose off its
// line, and drops a little; its springs and its pilot bring it level again (fly). Only its speeds are touched, which its pilot is
// sent exactly, so nothing more is told. Standing, it rocks on its wheels. Far more than so heavy a thing would do, as for the tank
// (jolt). One hit alone never throws it into the ground: close to it, it drops and tips less
export function buffet(map, c, x, y, z, v) {
  const s = Math.sin(headingOf(c)), k = Math.cos(headingOf(c)), dx = x - c.x, dz = z - c.z, a = dx * k - dz * s, d = dx * s + dz * k, l = Math.hypot(a, d) || 1, far = Math.hypot(a, d, y - c.y) || 1, high = c.down ? 0 : smooth(clear(map, c), 1, 9), tip = Math.min(6.5, v * 4.2) * (c.down ? 0.75 : 0.4 + 0.6 * high), side = Math.min(1, l / 1.2);
  c.vx -= dx / far * v * 1.6; c.vz -= dz / far * v * 1.6; if (!c.down) c.vy -= Math.min(3.2, v * 2) * high; else c.rocks = 90;
  c.wx = clamp(c.wx + d / l * tip * side, -7, 7); c.wz = clamp(c.wz + a / l * tip * side, -7, 7); if (!c.down) c.wy = clamp(c.wy - clamp(a, -1, 1) * clamp((d + 1.5) / 2, -1, 1) * tip * 0.35, -2.6, 2.6);
}
// a heavy bullet that did n harm met it at (x, z): it shudders
export function rattle(c, x, z, n) {
  if (c.down) return; const s = Math.sin(headingOf(c)), k = Math.cos(headingOf(c)), dx = x - c.x, dz = z - c.z, a = dx * k - dz * s, d = dx * s + dz * k, l = Math.hypot(a, d) || 1, v = Math.min(0.35, n * 0.09) * HELI.mass / of(c).mass; c.wx = clamp(c.wx + d / l * v, -5, 5); c.wz = clamp(c.wz + a / l * v, -5, 5);
}
// ---- one tick ----
// i: { mx, mz } as walking, up: -1 to 1, yaw, pitch: where the pilot looks, which its nose follows; null: nobody flies it, and it
// sinks and lands by itself. c.hit: how hard it struck something in this tick (m/s), 99: that was the end
export function fly(map, c, i) {
  if (dry(c)) i = c.down || !i ? null : { ...i, up: Math.min(i.up, -0.45), mx: i.mx * 0.5, mz: i.mz * 0.5 };   // (its rotor still carries it down, softly enough if one looks where)
  const H = of(c), P = angles(c); let { yaw, nose, lean } = P; c.hit = 0; const air = !c.down, on = !!i && c.hp > 0 && !c.doom;
  if (c.load && !--c.load) c.pods = H.pods;
  c.rev = clamp(c.rev + (on ? 1 / H.spin : c.doom || !air ? -1 / 400 : c.rev > 0.8 ? -1 / 500 : 0), 0, 1); if (c.rocks) c.rocks--; if (!on && !air && !c.rev && c.down && !c.rocks) { c.vx = c.vy = c.vz = c.wx = c.wy = c.wz = 0; if (H === LIFTER) { moveDoors(c, 0); settle(c); } return; }   // (it stands: it costs nothing)
  const lift = c.doom ? 0 : smooth(c.rev, 0.6, 0.8), up = on ? i.up : c.down ? -1 : -0.55, s = Math.sin(yaw), k = Math.cos(yaw), firm = c.down && up <= 0, h = clear(map, c); if (c.doom) c.doom = Math.min(60000, c.doom + 1);
  const l = on && !firm ? Math.max(1, Math.hypot(i.mx, i.mz)) : 1, mx = on && !firm ? i.mx / l : 0, mz = on && !firm ? i.mz / l : 0, ahead = mz * (mz > 0 ? H.top : H.back), right = mx * H.side;
  // towards the speed asked for, no faster than the rotor can pull it
  let ax = s * ahead - k * right - c.vx, az = k * ahead + s * right - c.vz; const need = Math.hypot(ax, az), most = Math.min(H.gain, need * 1.1) * lift; ax *= need ? most / need : 0; az *= need ? most / need : 0;
  let ay = clamp(((up > 0 ? up * H.climb * (1 - smooth(h, H.high - 25, H.high)) : up * H.sink * (0.35 + 0.65 * smooth(h, 1, 14))) - c.vy) * 3.6, -9, 9) * lift - G * (1 - lift) * (c.doom ? 0.62 : 1); if (c.doom) { ax = -c.vx * 0.25; az = -c.vz * 0.25; } if (h > H.high) ay = Math.min(ay, -c.vy - 1.5);
  // turning: a spring towards where he looks; it noses down to go, and leans into a turn
  const pull = ax * s + az * k, push = az * s - ax * k, want = c.doom && !c.down ? c.wy + 0.05 : on && !firm ? clamp(wrapAngle(i.yaw - yaw) * 3.4, -H.turn, H.turn) : 0; c.wy += (want - c.wy) * (c.doom && !c.down ? 1 : firm || c.down ? 0.3 : 0.12); c.wy = clamp(c.wy, -3.4, 3.4);
  const fast = c.vx * s + c.vz * k, low = smooth(h, 0.3, 4), g = c.down || h < 1.5 ? under(map, c, c.x, c.z, yaw, c.y) : null, N = c.doom ? -0.3 : low * ((on ? aimed(H, i.pitch, fast) : 0) - pull / G * 0.3 - fast / H.top * 0.05), L = c.doom ? 0.55 : low * clamp(push / G * 0.55 - c.wy * fast / G * 0.13, -0.7, 0.7);
  const to = c.down ? [g.nose, g.lean, 90, 19] : [N + (g ? g.nose * (1 - low) : 0), L, c.doom ? 6 : 34, c.doom ? 3 : 10]; c.wx += ((to[0] - nose) * to[2] - c.wx * to[3]) * DT; c.wz += ((to[1] - lean) * to[2] - c.wz * to[3]) * DT; yaw = wrapAngle(yaw + c.wy * DT); nose = clamp(nose + c.wx * DT, -1.3, 1.3); lean = clamp(lean + c.wz * DT, -1.3, 1.3); turned(c, yaw, nose, lean);
  if (firm) { ax = -c.vx * 5; az = -c.vz * 5; } c.vx += ax * DT; c.vy += ay * DT; c.vz += az * DT; c.x += c.vx * DT; c.y += c.vy * DT; c.z += c.vz * DT;
  against(map, c, yaw); const E = map.half - EDGE; for (const [p, v] of [['x', 'vx'], ['z', 'vz']]) if (Math.abs(c[p]) > E) { c[p] = clamp(c[p], -E, E); c[v] *= -0.2; }
  // the ground, by its wheels; and water, which is the end of it
  let deep = -1e9; for (const [a, d] of H.gear) { const [x, y, z] = spot(c, a, 0, d); deep = Math.max(deep, groundAt(map, x, z, c.y) - y); } const w = waterAt(map, c.x, c.z);
  if (deep > -0.02) { const v = -c.vy; if (v > 0) { c.hit = Math.max(c.hit, v); c.vy = 0; } if (deep > 0) c.y += deep; if (!c.down && (up <= 0 || lift < 0.5)) c.down = 1; if (deep > 1.2 || Math.abs(lean) > 0.8) c.hit = 99; } else if (deep < -0.12) c.down = 0; if (c.down && up > 0 && lift > 0.6 && c.vy > 0.1) c.down = 0;
  if (w !== null && c.y - 0.6 < w) c.hit = 99; if (H === LIFTER) moveDoors(c, h); settle(c); if (!EXACT.every((q) => Number.isFinite(c[q]))) land(map, c, c.home.x, c.home.z, c.home.yaw);
}
// ---- what it runs into ----  its body as upright rounds along it, [ahead, how wide, from, to (m over the root)], and the rotor's disc
const BODY = [[3.6, 0.8, 0.9, 2.7], [1.6, 0.9, 0.9, 3.3], [-0.7, 1.35, 0.9, 3.6], [-3.6, 0.6, 1.5, 2.5], [-6.7, 0.7, 1.4, 3.9], [0, 5.7, 3.85, 4.35]];
function against(map, c, yaw) {
  const H = of(c), big = H === LIFTER, ROUNDS = big ? LIFT_ROUNDS : BODY, foot = c.y - H.cog, s = Math.sin(yaw), k = Math.cos(yaw); if (map.trees) for (const n of near(map, c.x, c.z, big ? 16 : 9)) {
    const T = map.trees, top = T.y[n] + KINDS[T.kind[n]].tall * T.scale[n] * 0.85; if (foot + 0.9 > top) continue;
    for (const [d, r, a, b] of ROUNDS) { if (foot + (r > 5 ? a : 0.9) > top || foot + b < T.y[n]) continue; const x = c.x + s * d, z = c.z + k * d, dx = x - T.x[n], dz = z - T.z[n], D = Math.hypot(dx, dz) || 1, in_ = r + T.r[n] - D; if (in_ <= 0) continue; const nx = dx / D, nz = dz / D, into = -(c.vx * nx + c.vz * nz); if (into > 0 && fell(map, n, into * H.mass, -nx, -nz)) { c.vx *= 0.8; c.vz *= 0.8; c.hit = Math.max(c.hit, 7); break; } bump(c, nx, nz, in_, into, r > 5); }
  }
  if (map.houses) for (const h of about(map, c.x, c.z, big ? 16 : 9)) for (const [d, r, a, b] of ROUNDS) { if (h.y + h.top + 1 < foot + a || Math.hypot(h.x - c.x - s * d, h.z - c.z - k * d) > h.r + r) continue; const [u, v] = toHouse(h, c.x + s * d, c.z + k * d); for (const p of h.solids) {
    if (u + r < p.x0 || u - r > p.x1 || v + r < p.z0 || v - r > p.z1 || h.y + Math.min(p.b0, p.b1) > foot + b) continue; const U = clamp(u, p.x0, p.x1), V = clamp(v, p.z0, p.z1); if (h.y + partTop(p, U, V) < foot + a) continue; const e = Math.hypot(u - U, v - V); if (e >= r) continue;
    const [X, Z] = inWorld(h, U, V), dx = c.x + s * d - X, dz = c.z + k * d - Z, D = Math.hypot(dx, dz), nx = D > 1e-3 ? dx / D : -s, nz = D > 1e-3 ? dz / D : -k; bump(c, nx, nz, Math.min(r - e, 0.6), -(c.vx * nx + c.vz * nz), r > 5);
  } }
  for (const o of map.cars || []) { const dy = o.y - c.y; if (o === c || Math.abs(dy) > 3) continue; const r = kindOf(o).wide + (big ? 1 : 0), [ox, oz] = beside(o, c.x, c.z), [cx, cz] = beside(c, ox, oz), dx = cx - ox, dz = cz - oz, D = Math.hypot(dx, dz) || 1; if (D < r) { const nx = dx / D, nz = dz / D; bump(c, nx, nz, (r - D) * 0.2, -((c.vx - o.vx) * nx + (c.vz - o.vz) * nz), false); } }
}
// the point of its middle line nearest to (x, z): the transport helicopter is much longer than it is wide
function beside(c, x, z) { if (c.kind !== LIFT) return [c.x, c.z]; const y = angles(c).yaw, s = Math.sin(y), k = Math.cos(y), d = clamp((x - c.x) * s + (z - c.z) * k, ...REACH); return [c.x + s * d, c.z + k * d]; }
const about = (map, x, z, R) => { const all = new Set(), at = R > 9 ? [-R, -R / 2, 0, R / 2, R] : [-R, 0, R]; for (const a of at) for (const b of at) for (const h of housesAt(map, x + a, z + b)) all.add(h); return all; };
function bump(c, nx, nz, deep, into, blades) { c.x += nx * deep * 0.6; c.z += nz * deep * 0.6; if (into > 0) { c.vx += nx * into * 1.35; c.vz += nz * into * 1.35; } c.hit = Math.max(c.hit, into + (blades && c.rev > 0.3 ? 5 : 0)); }

// ---- as soldiers and bullets meet it ----  from its root: x left, y up, z ahead
// [least, most]: the manifest's boxes. PLATES stop bullets; the glass only stops what bursts or bounces
export const PLATES = [[-0.575, 0.9, 1.1, 0.575, 2.02, 4.9], [-1.05, 0.85, -2.6, 1.05, 3.55, 1.1], [-0.375, 1.475, -6.1, 0.375, 2.425, -2.6], [-0.21, 1.35, -7.925, 0.21, 3.95, -5.975], [-2.62, 1.35, -0.95, 2.62, 2.15, 0.95]];
export const GLASS = [[-0.55, 2.02, 1.1, 0.55, 2.72, 3.9], [-0.475, 2.72, 1.15, 0.475, 3.38, 2.55]];
// what one standing there bumps into: [half width, ahead, back, from, to]
export const RIMS = [[0.62, 4.9, 1.1, 0.8, 3.3], [1.05, 1.1, -2.6, 0.8, 3.5], [0.4, -2.6, -7.9, 1.35, 3.9], [2.62, 0.95, -0.95, 1.3, 2.15], [1.2, 1.95, 1.15, 0, 0.9]];
export const ALONG = [[0, 1.5, 3.2], [0, 2.2, 0], [0, 2, -3.5], [0, 2.3, -6.6], [2, 1.7, 0], [-2, 1.7, 0]];   // (what a blast is measured to)

// ---- the gun and the rockets ----
// where the gunner looks: his view is the sight under the nose, and turns as far as the gun does. Clamped to the body's own axes
export const SIGHT = [0, 1.1, 5.35], TUBES = [[1.48, 1.55, 1.3], [-1.48, 1.55, 1.3], [2.26, 1.55, 1.3], [-2.26, 1.55, 1.3]];
export function gunAim(c, yaw, pitch) {
  const P = angles(c), rel = clamp(wrapAngle(yaw - P.yaw), -100 * RAD, 100 * RAD), ahead = Math.cos(rel), lie = P.nose * ahead + P.lean * Math.sin(rel), p = clamp(pitch - lie, -50 * RAD, 12 * RAD); return { yaw: wrapAngle(P.yaw + rel), pitch: p + lie, gy: rel, gp: p };
}
// the start and the way of shot n: [x, y, z, yaw, pitch]. The rockets of all four pods meet `far` metres ahead of the nose
export function muzzle(c, s, n) {
  if (s.weapon === NOSE) return [...spot(c, ...SIGHT), s.aimYaw, s.aimPitch]; const [x, y, z] = spot(c, ...TUBES[n & 3]), [X, Y, Z] = spot(c, 0, 1.55, 260), l = Math.hypot(X - x, Z - z); return [x, y, z, Math.atan2(X - x, Z - z), Math.atan2(Y - y, l)];
}
export const placeOn = (c, at) => spot(c, ...at);

// ---- what it is (vehicles.js) ----
let shut = null;
describe(KIND, () => ({
  name: 'attack helicopter', sign: 'heli', flies: true, spec: HELI, seats: SEATS, exact: EXACT, along: ALONG, room: 7.2, over: 1.9, bump: 24, under: 0.35, bullet: 90, shell: 90, wide: 8, slot: slotAt, ring: -1, board: 'cockpit', fill: [1, 0], crew: 2,
  stand: land, drive: fly, knock: buffet, plates: () => [[0, PLATES]], closed: () => (shut ??= [[0, [...PLATES, ...GLASS].map((p) => block(...p))]]), muzzle,
  tell: (w, c) => w.u8(Math.round(c.rev * 255)).i8(c.gy * 70).i8(c.gp * 100).u8(c.pods), hear: (r, c, f) => { c.doom = f & 8 ? 1 : 0; c.down = f & 16 ? 1 : 0; c.filling = !!(f & 32); c.rev = r.u8() / 255; c.gy = r.i8() / 70; c.gp = r.i8() / 100; c.pods = r.u8(); }, blend: ['rev', 'gy', 'gp'],
  lasts: 300, call: 160, aim: 4, hunted: { first: 6, then: 18, more: 12, spared: 22, reach: 95 },
}));
