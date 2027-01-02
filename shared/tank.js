// The battle tank: one of the match's vehicles (map.cars, car.js) of a third kind. How it drives, its three seats, its turret,
// what of it is solid, and what it crushes. The server drives it from the driver's inputs and the driver's browser predicts it
// with the same code, as with the car. Its hull rests on the twelve places where its road wheels stand, on soft springs: heavy
// to start, turning on the spot, and going where no car can. Walls don't stop it, they slow it down; the server breaks them.
import { describe } from './vehicles.js';
import { dry } from './fuel.js';
import { clamp, wrapAngle } from '../fieldkit/core/math.js';
import { heightAt, waterAt } from './terrain.js';
import { groundAt } from './sim.js';
import { GUNS } from './weapons.js';
import { against, boxOf } from './car.js';
import { workOf } from './works.js';
import { yields } from './car.js';
import { M, army, housesAt, partTop, partsBy, toHouse } from './houses.js';

export const KIND = 2;
const DT = 1 / 60, G = 9.81, RAD = Math.PI / 180;
// assets/vehicles/tank_generic, its manifest (test/tank.test.js compares). m/s: top ahead and back; push: how hard it pulls away
// (m/s2), watts: for each kg; climb: the steepest it goes up (sin); turn: rad/s on the spot; mire: m/s through a wall, rubble:
// over what lies where a house stands. reload: ticks. slew, lift: how fast turret and gun turn (rad/s)
export const TANK = { mass: 54000, cog: 1.05, top: 17, back: 7, push: 3.3, watts: 26, climb: 0.74, brake: 7, turn: 0.78, mire: 1.7, rubble: 2.9, reload: 240, slew: 40 * RAD, lift: 20 * RAD, up: 18 * RAD, down: 8 * RAD, rear: 4 * RAD, pivot: [0, 1.58, 0], trunnion: [0, 2, 0.92], barrel: 5.05, track: 1.42, wheels: [2.1, 1.26, 0.42, -0.42, -1.26, -2.1], bump: 0.22, droop: 0.1, radar: 60 };
// at: the hips; the commander stands in the hatch and turns with the turret
export const SEATS = [{ name: 'driver', at: [0.52, 0.98, 1.45], door: [2.7, 2] }, { name: 'gunner', at: [-0.55, 1.3, 0.35], door: [-2.7, -0.7] }, { name: 'commander', at: [-0.5, 2.05, -0.4], door: [-2.7, -1.6] }];
// what a crew has in its hands, as slots of its own (weapons.js)
export const CANNON = 8, HATCH = 9, slotAt = (seat) => (seat === 2 ? HATCH : CANNON);
// wx: how fast it noses up, wy: turns left, wz: leans right (rad/s); gy, gp: the turret from straight ahead and the gun from level;
// load: ticks until it can fire; still: ticks it has stood; down: does it stand on the ground?
export const EXACT = ['x', 'y', 'z', 'qx', 'qy', 'qz', 'qw', 'vx', 'vy', 'vz', 'wx', 'wy', 'wz', 'gy', 'gp', 'load', 'still', 'down'];
const settle = (c) => { for (const k of EXACT) c[k] = Math.fround(c[k]); return c; }, smooth = (v, a, b) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const BODY = { mass: TANK.mass, cog: TANK.cog, box: { side: 1.82, front: 3.7, back: -3.72, top: 2.7 }, round: [2.7, 0.9, -0.9, -2.7], wide: 1.75, spin: TANK.mass / 12 * (3.6 ** 2 + 7.4 ** 2), tall: 2.7 };

const pose = { yaw: 0, nose: 0, lean: 0 };
export function angles(c) { const { qx: x, qy: y, qz: z, qw: w } = c; pose.yaw = Math.atan2(2 * (x * z + y * w), 1 - 2 * (x * x + y * y)); pose.nose = Math.asin(clamp(2 * (y * z - x * w), -1, 1)); pose.lean = Math.atan2(2 * (x * y + z * w), 1 - 2 * (x * x + z * z)); return pose; }
export function turned(c, yaw, nose, lean) {
  const a = Math.sin(yaw / 2), A = Math.cos(yaw / 2), b = Math.sin(-nose / 2), B = Math.cos(-nose / 2), d = Math.sin(lean / 2), D = Math.cos(lean / 2), x = A * b, y = a * B, z = -a * b, w = A * B;
  c.qx = x * D + y * d; c.qy = y * D - x * d; c.qz = z * D + w * d; c.qw = w * D - z * d;
}
const spun = (x, y, z, w, a, b, d) => { const p = 2 * (y * d - z * b), q = 2 * (z * a - x * d), r = 2 * (x * b - y * a); return [a + w * p + y * r - z * q, b + w * q + z * p - x * r, d + w * r + x * q - y * p]; };
export const out = (c, v) => spun(c.qx, c.qy, c.qz, c.qw, ...v), into = (c, v) => spun(-c.qx, -c.qy, -c.qz, c.qw, ...v);
const place = (c, [a, b, d]) => { const v = out(c, [a, b - TANK.cog, d]); return [c.x + v[0], c.y + v[1], c.z + v[2]]; };
const swing = ([a, b, d], g) => { const s = Math.sin(g), k = Math.cos(g); return [a * k + d * s, b, d * k - a * s]; };   // (what turns with the turret; its axis is over the root)

export const newTank = (map, x, z, yaw) => park(map, { kind: KIND, seats: [0, 0, 0, 0, 0], home: { x, z, yaw }, hand: false, horn: false, hp: 100, hit: 0, steer: 0, radar: TANK.radar }, x, z, yaw);
// The ground as the road wheels find it: the plane through twelve heights, and how much higher the highest is than that
const lie = { y: 0, nose: 0, lean: 0, on: 0, over: 0 }, H = new Float64Array(12), ZZ = 2 * TANK.wheels.reduce((n, z) => n + z * z, 0), XX = 12 * TANK.track ** 2;
function under(map, x, z, yaw, y) {
  const s = Math.sin(yaw), k = Math.cos(yaw);
  let m = 0, a = 0, b = 0, i = 0;
  for (const d of TANK.wheels) for (const e of [TANK.track, -TANK.track]) {
    const h = groundAt(map, x + k * e + s * d, z - s * e + k * d, y, true);
    H[i++] = h;
    m += h / 12;
    a += h * e;
    b += h * d;
  }
  a /= XX;
  b /= ZZ;
  let top = 0;
  i = 0;
  for (const d of TANK.wheels) for (const e of [TANK.track, -TANK.track]) top = Math.max(top, H[i++] - m - a * e - b * d);
  let belly = 0;
  for (const d of [1.6, 0, -1.6]) belly = Math.max(belly, groundAt(map, x + s * d, z + k * d, y, true) - m - b * d - 0.45);
  lie.nose = Math.atan(b);
  lie.lean = Math.atan(a);
  lie.on = b;
  lie.over = a;
  lie.y = m + Math.max(belly, Math.min(0.5, Math.max(0, top - 0.08) * 0.7));
  return lie;   // (belly: over a sharp crest it slides on its bottom plate)
}
export function park(map, c, x, z, yaw) {
  const g = under(map, x, z, yaw, heightAt(map, x, z) + 1); turned(c, yaw, g.nose, g.lean); Object.assign(c, { x, y: g.y + TANK.cog, z, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, gy: 0, gp: 0, load: 0, still: 0, down: 1, steer: 0, radar: TANK.radar }); settle(c); c.box = boxOf(c); return c;
}

// ---- one tick ----
// i: { mx, mz } as walking: left and right turn it, ahead and back drive it; hand: the brake; null: nobody drives
export function roll(map, c, i) {
  if (i && dry(c)) i = { ...i, mx: 0, mz: 0 }; c.hit = 0; if (c.load > 0) c.load--; const P = angles(c), dead = c.hp <= 0; let { yaw, nose, lean } = P; const wet = waterAt(map, c.x, c.z), deep = wet === null ? 0 : wet - (c.y - TANK.cog); let mz = i && !dead && deep < 1.9 ? i.mz : 0, mx = i && !dead && deep < 1.9 ? i.mx : 0; if (Math.abs(mz) < 0.05) mz = 0; if (Math.abs(mx) < 0.05) mx = 0;
  if (!mz && !mx && c.down && Math.hypot(c.vx, c.vy, c.vz) < 0.05 && Math.hypot(c.wx, c.wy, c.wz) < 0.012) c.still = Math.min(60, c.still + 1); else c.still = 0;
  if (c.still >= 30) { c.vx = c.vy = c.vz = c.wx = c.wy = c.wz = 0; return; }
  const s0 = Math.sin(yaw), k0 = Math.cos(yaw); let v = c.vx * s0 + c.vz * k0, side = c.vx * k0 - c.vz * s0, pull = 0; const on = c.down ? 1 : 0, hand = !!i?.hand, rise = Math.sin(nose);
  // its tracks: they pull only on the ground, uphill as hard as it takes, as fast as the engine lets them
  if (on) {
    const way = Math.sign(mz), up = clamp(rise * (way || Math.sign(v)), -0.5, 1), most = way > 0 ? TANK.top : TANK.back; if (hand || (way && v * way < -0.4)) pull = -Math.sign(v) * TANK.brake; else if (way) { const force = Math.min(TANK.push * (1 - smooth(up, 0.6, TANK.climb)) + G * Math.min(Math.max(0, up), TANK.climb), TANK.watts * 1.6 / Math.max(1.5, Math.abs(v))) * Math.abs(mz); pull = way * force * clamp((most * Math.abs(mz) - v * way) * 0.9, -1.4, 1); } else pull = -clamp(v * 3, -1, 1) * (i ? 1.9 : 3);
    pull -= G * rise; const free = way && !hand; if (!free && Math.abs(v) < 0.35 && Math.abs(rise) < TANK.climb) { v *= 0.7; pull = 0; } else if (!free && Math.sign(v + pull * DT) !== Math.sign(v) && Math.abs(rise) < TANK.climb) { v = 0; pull = 0; }
    if (deep > 0.7) v *= 1 - Math.min(0.05, (deep - 0.7) * 0.05); side *= Math.exp(-DT * 9);
  } v += pull * DT; if (dead) v *= 0.985;
  // turning: on the spot by its tracks going opposite ways; backwards it steers as a car does
  const fast = Math.abs(v), want = on ? -mx * (v < -0.5 || (mz < 0 && v < 0.5) ? -1 : 1) * (TANK.turn - 0.3 * smooth(fast, 3, TANK.top)) : c.wy; c.wy += clamp(want - c.wy, -2.4 * DT, 2.4 * DT); yaw = wrapAngle(yaw + c.wy * DT);
  // through a house: walls slow it down until they break (server/garage.js), and so does the rubble
  const slow = map.houses ? mired(map, c, yaw, v) : 99; if (Math.abs(v) > slow) { const was = v; v = Math.sign(v) * Math.max(slow, Math.abs(v) - 14 * DT); c.wx -= (was - v) * 0.06; if (slow === TANK.mire) c.hit = Math.max(c.hit, Math.min(4, Math.abs(was) * 0.4)); }
  const s = Math.sin(yaw), k = Math.cos(yaw), foot = c.y - TANK.cog, g = under(map, c.x, c.z, yaw, foot + 0.35);
  // the springs: as the ground lies, with a nod when it pulls away or brakes. In the air it keeps on as it was
  const high = c.y - TANK.cog - g.y, touch = high < 0.16, nod = touch ? clamp(pull, -8, 6) * 0.013 : 0; if (touch) { c.wx += ((g.nose + nod - nose) * 62 - c.wx * 9.5) * DT; c.wz += ((g.lean - lean) * 62 - c.wz * 9.5) * DT; } else { c.wx += ((clamp(nose, -0.55, 0.55) - nose) * 14 - c.wx * 1.2 - 0.3) * DT; c.wz += ((clamp(lean, -0.4, 0.4) - lean) * 14 - c.wz * 1.2) * DT; }
  c.wx = clamp(c.wx, -2.2, 2.2); c.wz = clamp(c.wz, -2.2, 2.2); nose = clamp(nose + c.wx * DT, -1.15, 1.15); lean = clamp(lean + c.wz * DT, -1.15, 1.15); turned(c, yaw, nose, lean);
  c.vx = s * v + k * side; c.vz = k * v - s * side; const along = g.on * v + g.over * side; if (high < 0 && c.vy - along < -5) c.hit = Math.max(c.hit, along - c.vy);
  c.vy += clamp(-high * 190 - (c.vy - along) * 24, -G, 90) * DT; if (high < -0.45) { c.y = g.y + TANK.cog - 0.45; c.vy = Math.max(c.vy, along); } c.down = touch ? 1 : 0;
  c.x += c.vx * DT; c.y += c.vy * DT; c.z += c.vz * DT; against(map, c, BODY); const E = map.half - 15; for (const [p, q] of [['x', 'vx'], ['z', 'vz']]) if (Math.abs(c[p]) > E) { c[p] = clamp(c[p], -E, E); c[q] = 0; }
  settle(c); if (!EXACT.every((q) => Number.isFinite(c[q]))) park(map, c, c.home.x, c.home.z, c.home.yaw);
}
// how it is dt seconds after its last tick, for drawing it only (as in heli.js)
export function ahead(c, dt) { const o = { ...c }; if (c.still >= 30) return o; const { yaw, nose, lean } = angles(c); turned(o, yaw + c.wy * dt, nose + c.wx * dt, lean + c.wz * dt); o.x += c.vx * dt; o.y += c.vy * dt; o.z += c.vz * dt; return o; }

// ---- houses ----
// Which solid parts it stands in or is about to push through (stone stops it: car.js, against): [house, part]. more: how far beyond the way it goes
const LOW = 0.5, TALL = 2.95;
export function* crushes(map, c, yaw, v, more = 0.25) {
  const B = BODY.box, foot = c.y - TANK.cog, s = Math.sin(yaw), k = Math.cos(yaw), front = B.front + (v > 0.1 ? more : 0), back = B.back - (v < -0.1 ? more : 0), W = B.side + 0.04, mid = (front + back) / 2, L = (front - back) / 2, X = c.x + s * mid, Z = c.z + k * mid;
  for (const o of partsBy(map, c.x, c.z, 4.9)) {
    const [h, p] = o;
    if (!yields(h, p) || (h.works && workOf(h) === 'bridge')) continue;
    if (h.y + Math.min(p.b0, p.b1) > foot + TALL) continue;
    const pu = (p.x0 + p.x1) / 2, pv = (p.z0 + p.z1) / 2; if (h.y + partTop(p, pu, pv) < foot + LOW) continue;
    // two rectangles: they overlap if they do along each one's own axes
    const [u, w] = toHouse(h, X, Z), au = k * h.c + s * h.s, aw = k * h.s - s * h.c, du = u - pu, dw = w - pv, hu = (p.x1 - p.x0) / 2, hw = (p.z1 - p.z0) / 2, C = Math.abs(au), S = Math.abs(aw);
    if (Math.abs(du) > hu + W * C + L * S || Math.abs(dw) > hw + W * S + L * C || Math.abs(du * au + dw * aw) > W + hu * C + hw * S || Math.abs(-du * aw + dw * au) > L + hu * S + hw * C) continue; yield o;
  }
}
function mired(map, c, yaw, v) {
  let slow = 99; for (const h of housesAt(map, c.x, c.z)) { if (army(h.m) || h.works) continue; const [u, w] = toHouse(h, c.x, c.z); if (Math.abs(u) < h.w * M.cell / 2 + 1 && Math.abs(w) < h.d * M.cell / 2 + 1 && c.y - TANK.cog < h.y + 2.5) slow = TANK.rubble; }
  for (const o of crushes(map, c, yaw, v)) return o && TANK.mire; return slow;
}

// ---- the turret ----
// Who aims the gun: the gunner, or the driver while nobody sits there
export const mans = (c, s) => s.seat === 1 || (s.seat === 0 && !c.seats[1]);
export const way = (yaw, p) => { const k = Math.cos(p); return [Math.sin(yaw) * k, Math.sin(p), Math.cos(yaw) * k]; }, look = ([x, y, z]) => [Math.atan2(x, z), Math.asin(clamp(y, -1, 1))];
const lowest = (gy) => -TANK.down + (TANK.down - TANK.rear) * smooth(Math.abs(gy), 125 * RAD, 145 * RAD);
// One tick of whoever aims it, towards yaw and pitch in the world. The gun holds its line however the hull moves, so what is
// kept with him (s.ox, s.ey; s.oz: he has it) is where it points in the world. Sets c.gy, c.gp and where it points now
export function layGun(c, s, yaw, pitch) {
  if (!s.oz) { [s.ox, s.ey] = look(out(c, way(c.gy, c.gp))); s.oz = 1; s.cool = Math.max(s.cool, Math.min(255, c.load)); }
  const e = (d, most) => clamp(d * 9 * DT, -most * DT, most * DT), y = wrapAngle(s.ox + e(wrapAngle(yaw - s.ox), TANK.slew)), p = s.ey + e(pitch - s.ey, TANK.lift), [gy, gp] = look(into(c, way(y, p))), held = clamp(gp, lowest(gy), TANK.up), at = held === gp ? [y, p] : look(out(c, way(gy, held)));
  s.ox = Math.fround(at[0]); s.ey = Math.fround(at[1]); c.gy = Math.fround(gy); c.gp = Math.fround(held); s.aimYaw = s.ox; s.aimPitch = s.ey;
}
// the commander's machine gun turns on its ring until it meets the open lid of the hatch behind him, on either side (LID, measured
// from the model); [yaw, pitch] in the world as far as it goes
export const LID = 110 * RAD;
export function hatchAim(c, yaw, pitch) { const [a, p] = look(into(c, way(yaw, pitch))); return look(out(c, way(c.gy + clamp(wrapAngle(a - c.gy), -LID, LID), clamp(p, -10 * RAD, 35 * RAD)))); }
// where a shot begins and where it goes: [x, y, z, yaw, pitch]
const RING = [-0.5, 2.85, -0.32], tip = (c, back = 0) => { const k = Math.cos(c.gp), [a, b, d] = TANK.trunnion, l = TANK.barrel + 0.1 - back; return place(c, swing([a, b + Math.sin(c.gp) * l, d + k * l], c.gy)); };
export function muzzle(c, s) {
  if (s.weapon === CANNON) return [...tip(c), s.aimYaw, s.aimPitch]; const [x, y, z] = place(c, swing(RING, c.gy)), d = way(s.aimYaw, s.aimPitch); return [x + d[0] * 1.75, y + 0.04 + d[1] * 1.75, z + d[2] * 1.75, s.aimYaw, s.aimPitch];
}
export const breech = (c) => place(c, swing(TANK.trunnion, c.gy));   // (from here to the tip nothing may be in the way)
// How a shell aimed at p must leave the gun: [yaw, pitch] in the world, for its fall and the tank's own speed. from: the gun's pivot
export function toHit(c, from, p, gun = GUNS[14], barrel = TANK.barrel) {
  let t = 0, x = 0, y = 0, z = 0; for (let i = 0; i < 3; i++) { x = p.x - from[0] - c.vx * t; y = p.y - from[1] - c.vy * t + G * (gun.falls ?? 1) * t * t / 2; z = p.z - from[2] - c.vz * t; t = Math.max(0, Math.hypot(x, y, z) - barrel - 0.1) / gun.speed; }   // (it leaves at the barrel's end)
  return [Math.atan2(x, z), Math.atan2(y, Math.hypot(x, z))];
}
// A blast at (x, y, z) that would push it to v m/s: it slides away and rocks on its springs, the struck side up. What goes off
// beneath it throws it into the air, the end it was under first. Far more than so heavy a thing would do, so that a hit is seen and felt
export function jolt(c, x, y, z, v) {
  const [a, , d] = into(c, [x - c.x, y - c.y, z - c.z]), l = Math.hypot(a, d) || 1, h = angles(c).yaw, far = Math.hypot(c.x - x, c.z - z) || 1; c.still = 0; v = Math.min(3, v * 6);
  if (v > 0.6 && weak(c, x, y, z) === 3) { c.vy = Math.max(c.vy, 0) + LEAP; c.down = 0; c.wx += clamp(d / 3, -1, 1) * 1.2 + 0.3; c.wz += clamp(a / 1.7, -1, 1) * 1.1; return; }
  c.vx += (c.x - x) / far * v; c.vz += (c.z - z) / far * v; c.vy += v * 0.3; c.wx += d / l * v * 1.1; c.wz += a / l * v * 1.1;
}
const LEAP = 5.2;   // (m/s upwards: about 1.4 m)
export const kick = (c) => { c.wx += 0.5 * Math.cos(c.gy); c.wz += 0.42 * Math.sin(c.gy); const a = angles(c).yaw + c.gy; c.vx -= Math.sin(a) * 0.35; c.vz -= Math.cos(a) * 0.35; c.still = 0; };   // the shot throws it back on its springs
// yaw and pitch in the world as the tank has them: from straight ahead, from its own level
export const aimsAt = (c, yaw, pitch) => look(into(c, way(yaw, pitch)));
export const seatAt = (c, seat) => (seat ? swing(SEATS[seat].at, c.gy) : SEATS[0].at), onTurret = (c, at) => place(c, swing(at, c.gy)), onHull = (c, at) => place(c, at);

// ---- as soldiers and bullets meet it ----  from its root: x left, y up, z ahead; [least, most]
export const HULL = [[-1.84, 0.55, -3.5, 1.84, 1.58, 3.5], [-1.75, 0.05, -2.9, 1.75, 0.55, 2.9]], TURRET = [[-1.35, 1.58, -2.2, 1.35, 2.42, 1.4], [-0.12, 1.88, 1.4, 0.12, 2.12, 5.8]], RADAR = [[0.24, 2.52, -2.25, 0.69, 3.48, -1.9]];
// Burnt out (the workbench's wreck): its turret lies across the hull, turned by OFF, and its gun slants down beside it
export const OFF = -62 * Math.PI / 180, FALLEN = [[-1.35, 1.58, -3, 1.35, 2.5, 0.7], [-0.15, 1.66, 0.7, 0.15, 2.05, 2], [-0.12, 1.36, 2, 0.12, 1.66, 3], [-0.1, 1.04, 3, 0.1, 1.38, 4], [-0.1, 0.78, 4, 0.1, 1.1, 5.05]];
export const ALONG = [[0, 1.1, 2.7], [0, 1.1, 0.9], [0, 1.1, -0.9], [0, 1.1, -2.7], [0, 2.1, 0]];   // (what a blast is measured to)
// How much worse a blast is for it by where it strikes: the front is thickest, the back thinnest, and nothing saves it from what
// goes off beneath it
export function weak(c, x, y, z) {
  const [a, b, d] = into(c, [x - c.x, y - c.y, z - c.z]); if (b + TANK.cog < 0.62 && Math.abs(a) < 1.75 && Math.abs(d) < 3.6) return 3; const t = Math.abs(Math.atan2(a / 1.84, d / 3.6)); return t > 2.2 ? 1.6 : t > 0.9 ? 1.15 : 1;
}

// ---- what it is (vehicles.js) ----
describe(KIND, () => ({
  name: 'tank', sign: 'tank', turret: true, smokes: true, spec: TANK, seats: SEATS, exact: EXACT, body: BODY, along: ALONG, room: 4.6, over: 2.6, bump: 24, under: 0.35, bullet: 90, shell: 90, wide: 5, slot: slotAt, ring: -1, board: 'hatch', fill: [1, 2, 0], crew: 3,
  stand: park, drive: roll, knock: (map, c, x, y, z, v) => jolt(c, x, y, z, v), plates: (b) => (b.burnt ? [[0, HULL], [OFF, FALLEN]] : [[0, HULL], [b.gy, TURRET], ...(b.radar ? [[b.gy, RADAR]] : [])]), muzzle, breech,
  tell: (w, c) => w.i16(c.gy * 10000).i16(c.gp * 10000).u8(Math.ceil(c.load / 2)), hear: (r, c, f) => { c.down = f & 16 ? 1 : 0; c.radar = f & 128 ? 1 : 0; c.gy = r.i16() / 10000; c.gp = r.i16() / 10000; c.load = r.u8() * 2; }, blend: ['gp'],
  lasts: 480, call: 100, aim: 2.7, hunted: { first: 4, then: 9, more: 6, spared: 13, reach: 95 },
}));
