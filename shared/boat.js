// The attack boat: one of the match's vehicles (map.cars, car.js) of a fifth kind. How it floats and is driven by its two water
// jets, its three seats, its turret with two barrels, what of it is solid, and how it goes down. The server drives it from the
// driver's inputs and the driver's browser predicts it with the same code, as with the tank, whose way of working it shares: its
// hull rests on eight places, each on the water or, where that is too shallow, on the ground. The swell is only drawn.
import { DECK, muzzle as roofMuzzle } from './roofgun.js';
import { describe } from './vehicles.js';
import { footing } from './hull.js';
import { dry } from './fuel.js';
import { clamp, wrapAngle } from '../fieldkit/core/math.js';
import { heightAt, waterAt } from './terrain.js';
import { groundAt } from './sim.js';
import { GUNS } from './weapons.js';
import { against, boxOf } from './car.js';
import { angles, into, look, out, turned, way } from './tank.js';

export const KIND = 4;   // (whoever asks `kind & 1` means a helicopter: the next kind of boat has to be even too)
const DT = 1 / 60, G = 9.81, RAD = Math.PI / 180;
// assets/vehicles/attack_boat_generic, its manifest (test/boat.test.js compares); its root lies on the waterline. m/s: top ahead
// and astern; push: how hard the jets pull (m/s2), watts: for each kg; turn: rad/s; slip: how fast it stops sliding sideways (1/s);
// stop: full astern with the scoops down (m/s2); helm: how fast the nozzles swing, bite: how quickly it follows them. Quick and
// sharp on purpose, about twice what the workbench's manifest says (the owner's wish): that was right for the transport
// slew, lift: how fast turret and guns turn; round: how far the turret goes to either side; sinks: s it burns before it goes down
export const BOAT = { mass: 19000, cog: 0.55, top: 26, back: 9, push: 12, watts: 215, turn: 64 * RAD, slip: 3.6, stop: 13, helm: 5.5, bite: 7, slew: 115 * RAD, lift: 40 * RAD, up: 20 * RAD, down: 15 * RAD, round: 140 * RAD, pivot: [0, 1.62, 2.75], trunnion: [0, 1.92, 3.6], barrel: 3.57, apart: 0.24, draught: 0.74, sinks: 7 };
export const SEATS = [{ name: 'driver', at: [0.56, 1.8, -0.55], door: [2.75, -2.6] }, { name: 'gunner', at: [-0.56, 1.8, -0.55], door: [-2.75, -2.6] }, { name: 'machine gunner', at: [0, 2.52, -1.68], door: [-2.75, -3.9] }];
// the twin cannon is a slot of its own (weapons.js); the gun on its roof is the patrol car's (roofgun.js)
export const TWIN = 11, slotAt = (seat) => (seat === 2 ? 9 : TWIN);
export const EXACT = ['x', 'y', 'z', 'qx', 'qy', 'qz', 'qw', 'vx', 'vy', 'vz', 'wx', 'wy', 'wz', 'gy', 'gp', 'still', 'down', 'steer'];   // (as the tank's; steer: the jets' nozzles; down: does it lie on something, water or ground?)
const settle = (c) => { for (const k of EXACT) c[k] = Math.fround(c[k]); return c; }, smooth = (v, a, b) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const BODY = { mass: BOAT.mass, cog: BOAT.cog, box: { side: 1.95, front: 6.6, back: -6.5, top: 2.9 }, round: [4.9, 2.6, 0.2, -2.2, -4.6], wide: 1.9, spin: BOAT.mass / 12 * (3.9 ** 2 + 13 ** 2), tall: 3 };
const place = (c, [a, b, d]) => { const v = out(c, [a, b - BOAT.cog, d]); return [c.x + v[0], c.y + v[1], c.z + v[2]]; };
const swing = ([a, b, d], g) => { const s = Math.sin(g), k = Math.cos(g), z = d - BOAT.pivot[2]; return [a * k + z * s, b, BOAT.pivot[2] + z * k - a * s]; };   // (what turns with the turret)

export const newBoat = (map, x, z, yaw) => moor(map, { kind: KIND, seats: [0, 0, 0, 0, 0], home: { x, z, yaw }, hand: false, horn: false, hp: 100, hit: 0, radar: 1 }, x, z, yaw);
// ---- what carries it ----  the plane through eight places of its bottom [left, ahead, how deep it reaches there]
const KEEL = [[1.35, -5.6, 0.72], [-1.35, -5.6, 0.72], [1.4, -1.8, 0.74], [-1.4, -1.8, 0.74], [1.2, 2.2, 0.72], [-1.2, 2.2, 0.72], [0.5, 5.4, 0.3], [-0.5, 5.4, 0.3]], MID = KEEL.reduce((n, p) => n + p[1], 0) / 8, ZZ = KEEL.reduce((n, p) => n + (p[1] - MID) ** 2, 0), XX = KEEL.reduce((n, p) => n + p[0] ** 2, 0);
const lie = { y: 0, nose: 0, lean: 0, ground: 0, jets: false };   // ground: the share of them on the ground; jets: do they have water?
function under(map, x, z, yaw, sunk, from) {   // from: how high it lies, so that a ship's own floor and ramp carry it too
  const hulls = !!map.houses?.hulls?.length; if (hulls) from = footing(map, x, z, from);
  const s = Math.sin(yaw), k = Math.cos(yaw); let m = 0, a = 0, b = 0, on = 0, wet = 0; for (const [e, d, deep] of KEEL) {
    const X = x + k * e + s * d, Z = z - s * e + k * d, g = heightAt(map, X, Z), w = waterAt(map, X, Z), rest = (hulls ? groundAt(map, X, Z, from) : g) + deep, h = w !== null && w - sunk > rest ? w - sunk : (on++, rest); if (d < -5 && w !== null && w - g > 0.45) wet++; m += h / 8; a += h * e; b += h * (d - MID);
  }
  b /= ZZ; a /= XX; lie.nose = Math.atan(b); lie.lean = Math.atan(a); lie.y = m - b * MID; lie.b = b; lie.a = a; lie.ground = on / 8; lie.jets = wet > 0; return lie;
}
export function moor(map, c, x, z, yaw) {
  const g = under(map, x, z, yaw, 0, (waterAt(map, x, z) ?? heightAt(map, x, z)) + 0.3); turned(c, yaw, g.nose, g.lean); Object.assign(c, { x, y: g.y + BOAT.cog, z, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, gy: 0, gp: 0, load: 0, still: 0, down: 1, steer: 0, radar: 1, sunk: 0 }); settle(c); c.box = boxOf(c); return c;
}
// does one float at (x, z), pointing that way, with so much water under its keel? (where to put one: the garage, testing, bots)
export function floats(map, x, z, yaw, spare = 0.4) {
  const s = Math.sin(yaw), k = Math.cos(yaw); if (Math.max(Math.abs(x), Math.abs(z)) > map.half - 24) return false;
  for (const e of [-2.2, 0, 2.2]) for (const d of [-7, -3.5, 0, 3.5, 7]) { const X = x + k * e + s * d, Z = z - s * e + k * d, w = waterAt(map, X, Z); if (w === null || w - heightAt(map, X, Z) < BOAT.draught + spare || (map.houses && groundAt(map, X, Z, w + 4) > w)) return false; } return true;
}

// ---- one tick ----
// i: { mx, mz } as walking: left and right turn it, ahead and back drive it; hand: full astern until it lies still; null: nobody drives
export function sail(map, c, i) {
  if (i && dry(c)) i = { ...i, mx: 0, mz: 0 }; c.hit = 0; const P = angles(c), dead = c.hp <= 0; let { yaw, nose, lean } = P, mz = i && !dead ? i.mz : 0, mx = i && !dead ? i.mx : 0; if (Math.abs(mz) < 0.05) mz = 0; if (Math.abs(mx) < 0.05) mx = 0;
  // burnt out it goes on burning for a while, and then goes down to the bottom (the server's alone: nobody drives it any more)
  if (dead) c.sunk = (c.sunk || 0) + DT; const sunk = dead ? Math.max(0, c.sunk - BOAT.sinks) ** 1.5 * 0.13 : 0;
  if (!dead && !mz && !mx && c.down && Math.hypot(c.vx, c.vy, c.vz) < 0.04 && Math.hypot(c.wx, c.wy, c.wz) < 0.008) c.still = Math.min(60, c.still + 1); else c.still = 0;
  if (c.still >= 30) { c.vx = c.vy = c.vz = c.wx = c.wy = c.wz = 0; return; }
  const s0 = Math.sin(yaw), k0 = Math.cos(yaw), g = under(map, c.x, c.z, yaw, Math.min(sunk, 60), c.y - BOAT.cog + 0.3), on = c.down ? 1 : 0, hand = !!i?.hand; let v = c.vx * s0 + c.vz * k0, side = c.vx * k0 - c.vz * s0, pull = 0;
  if (on) {
    // the jets, while there is water at the stern: less of it the faster it goes already
    if (g.jets && hand) pull = -clamp(v * 1.5, -1, 1) * BOAT.stop; else if (g.jets && mz) { const to = Math.sign(mz), most = (to > 0 ? BOAT.top : BOAT.back) * Math.abs(mz), force = Math.min(to > 0 ? BOAT.push : BOAT.push * 0.75, BOAT.watts / Math.max(2, Math.abs(v))) * Math.abs(mz); pull = to * force * clamp((most - v * to) * 0.7, v * to > 0 ? 0 : 1, 1); }
    // the water holds it back, and more where it doesn't point; the ground much more (and never so much that its jets can't pull it off again)
    const wet = 1 - g.ground; v -= v * (mz ? 0.012 : 0.3 + 0.014 * Math.abs(v)) * wet * DT; if (!mz && Math.abs(v) < 0.4) v *= 1 - 0.8 * DT; const ramp = g.ground && BOAT.cog + g.y > (waterAt(map, c.x, c.z) ?? 1e9) + 0.1 && !!map.houses?.hulls?.length && heightAt(map, c.x, c.z) < g.y - 3;   // (on the ramp of a ship: lying across it, it slides back into the water)
    side *= Math.exp(-DT * (BOAT.slip * wet + (ramp ? 1.2 : 6) * g.ground)); if (ramp) side -= G * Math.sin(g.lean) * DT;
    // (run right up a beach, with its jets dry, it still slides off again astern, slowly: nobody is to be stranded for good)
    const off = g.ground && mz < 0; if (off && !g.jets) pull = -clamp((v + 1.4) * 2, 0, 3); if (g.ground) { const most = (off ? 0.8 : 2.4 + 1.5 * Math.abs(v)) * g.ground * DT; v -= clamp(v, -most, most); }
    pull -= G * Math.sin(g.nose) * (g.ground ? 1 : 0.4);
  } v += pull * DT; if (Math.abs(v) < 0.02 && !mz) v = 0;
  // the nozzles turn it, by how much water goes through them: on the spot too, with full astern on one side, but less
  const fast = Math.abs(v), flow = 0.62 + 0.38 * smooth(Math.max(fast, Math.abs(mz) * 5), 0, 5), helm = v < -0.6 && mz <= 0 ? -1 : 1; c.steer = Math.fround(c.steer + clamp(-mx * 0.43 - c.steer, -BOAT.helm * 0.43 * DT, BOAT.helm * 0.43 * DT));
  const want = on && g.jets ? c.steer / 0.43 * helm * BOAT.turn * flow * (1 - 0.6 * g.ground) : 0; c.wy += clamp((want - c.wy) * (on ? BOAT.bite : 0.2), -6, 6) * DT; yaw = wrapAngle(yaw + c.wy * DT);
  // its springs. It rises at the bow as it gets going and lies flatter again at speed, and leans into a turn
  const s = Math.sin(yaw), k = Math.cos(yaw), plane = smooth(v, 6, 13), high = c.y - BOAT.cog - g.y - 0.16 * plane * (1 - g.ground), touch = high < 0.3, afloat = (1 - g.ground) * (dead ? 0 : 1);
  if (touch) { const trim = afloat * (0.085 * smooth(v, 1.5, 7) * (1 - 0.6 * smooth(v, 8, 14)) + clamp(pull, -10, 10) * 0.007), roll = afloat * clamp(-c.wy * v * 0.018, -0.4, 0.4) + (dead ? Math.min(0.36, sunk * 0.3) : 0); c.wx += ((g.nose + trim - nose) * 15 - c.wx * 4.6) * DT; c.wz += ((g.lean + roll - lean) * 17 - c.wz * 4.4) * DT; }
  else { c.wx += ((clamp(nose, -0.4, 0.4) - nose) * 12 - c.wx * 0.8 - 0.35) * DT; c.wz += ((clamp(lean, -0.35, 0.35) - lean) * 12 - c.wz) * DT; }
  c.wx = clamp(c.wx, -1.8, 1.8); c.wz = clamp(c.wz, -1.8, 1.8); nose = clamp(nose + c.wx * DT, -0.9, 0.9); lean = clamp(lean + c.wz * DT, -0.9, 0.9); turned(c, yaw, nose, lean);
  c.vx = s * v + k * side; c.vz = k * v - s * side; const along = g.b * v + g.a * side, firm = 26 + 90 * g.ground; if (high < 0 && c.vy - along < -4) c.hit = Math.max(c.hit, (along - c.vy) * (0.35 + 0.65 * g.ground));
  c.vy += clamp(-high * firm - (c.vy - along) * (6.5 + 10 * g.ground), -G, 70) * DT; if (high < -0.7) { c.y = g.y + BOAT.cog - 0.7; c.vy = Math.max(c.vy, along); } c.down = touch ? 1 : 0;
  c.x += c.vx * DT; c.y += c.vy * DT; c.z += c.vz * DT; if (!sunk) { shore(map, c, s, k); against(map, c, BODY); } const E = map.half - 15; for (const [p, q] of [['x', 'vx'], ['z', 'vz']]) if (Math.abs(c[p]) > E) { c[p] = clamp(c[p], -E, E); c[q] = 0; }
  settle(c); if (!EXACT.every((q) => Number.isFinite(c[q]))) moor(map, c, c.home.x, c.home.z, c.home.yaw);
}
// A bank it can't slide up is a wall: whatever ground stands higher than its waterline by STEP beside its hull pushes it back
const STEP = 0.5, SIDES = [[0, 7], [1.3, 5], [-1.3, 5], [1.95, 1.5], [-1.95, 1.5], [1.95, -2.5], [-1.95, -2.5], [1.75, -6.5], [-1.75, -6.5], [0, -6.8]];
function shore(map, c, s, k) {
  const foot = c.y - BOAT.cog; for (const [a, d] of SIDES) {
    const rx = k * a + s * d, rz = -s * a + k * d, x = c.x + rx, z = c.z + rz, over = heightAt(map, x, z) - foot - STEP; if (over <= 0) continue; let nx = heightAt(map, x - 0.6, z) - heightAt(map, x + 0.6, z), nz = heightAt(map, x, z - 0.6) - heightAt(map, x, z + 0.6); const l = Math.hypot(nx, nz); if (l < 0.02) continue; nx /= l; nz /= l;
    const deep = Math.min(0.22, over / (l / 1.2)); c.x += nx * deep; c.z += nz * deep; const vn = (c.vx + c.wy * rz) * nx + (c.vz - c.wy * rx) * nz; if (vn >= 0) continue; c.hit = Math.max(c.hit, -vn);
    const lever = rz * nx - rx * nz, j = -1.12 * vn / (1 / BODY.mass + lever * lever / BODY.spin); c.vx += nx * j / BODY.mass; c.vz += nz * j / BODY.mass; c.wy += lever * j / BODY.spin;
  }
}

// ---- the turret ----  who aims it is `mans` in tank.js: the gunner, or the driver while nobody sits there
// How low the guns go, by how far round the turret stands: over the bow lowest, over the cabin and the deck behind not so far
const LOWEST = [[0, 4], [5, 4], [10, 5], [20, 7], [30, 9], [40, 13], [50, 15]];
export function lowest(gy) { const a = Math.abs(gy) / RAD; for (let i = 1; i < LOWEST.length; i++) { const [p, q] = LOWEST[i - 1], [r, s] = LOWEST[i]; if (a < r) return -(q + (s - q) * (a - p) / (r - p)) * RAD; } return -BOAT.down; }
// One tick of whoever aims it, as layGun in tank.js: it holds its line in the world. It can't turn right round, so it goes by the bow
export function layTwin(c, s, yaw, pitch) {
  if (!s.oz) { [s.ox, s.ey] = look(out(c, way(c.gy, c.gp))); s.oz = 1; }
  const e = (d, most) => clamp(d * 9 * DT, -most * DT, most * DT), [y0, p0] = look(into(c, way(s.ox, s.ey))), [y1, p1] = look(into(c, way(yaw, pitch))), was = Math.abs(y0) > BOAT.round && y0 * c.gy < 0 ? Math.sign(c.gy) * BOAT.round : clamp(y0, -BOAT.round, BOAT.round), to = Math.abs(y1) > BOAT.round ? Math.sign(c.gy || y1) * BOAT.round : y1;
  const gy = was + e(to - was, BOAT.slew), gp = clamp(p0 + e(p1 - p0, BOAT.lift), lowest(gy), BOAT.up), at = look(out(c, way(gy, gp))); s.ox = Math.fround(at[0]); s.ey = Math.fround(at[1]); c.gy = Math.fround(gy); c.gp = Math.fround(gp); s.aimYaw = s.ox; s.aimPitch = s.ey;
}
// where a shot begins and where it goes: [x, y, z, yaw, pitch]. n: its number; the barrels take turns
export const barrelOf = (n) => (n & 1 ? 1 : -1);
export function muzzle(c, s, n) { const k = Math.cos(c.gp), l = BOAT.barrel + 0.1, [, b, d] = BOAT.trunnion; return [...place(c, swing([barrelOf(n) * BOAT.apart, b + Math.sin(c.gp) * l, d + k * l], c.gy)), s.aimYaw, s.aimPitch]; }
export const trunnion = (c) => place(c, swing(BOAT.trunnion, c.gy)), onTurret = (c, at) => place(c, swing(at, c.gy)), onHull = (c, at) => place(c, at);
// how its rounds must leave to hit p: toHit in tank.js, with its own gun
export const TWIN_GUN = 18, shellOf = () => GUNS[TWIN_GUN];
export const kick = (c) => { c.wx += 0.02 * Math.cos(c.gy); c.wz += 0.03 * Math.sin(c.gy); c.still = 0; };
// A blast at (x, y, z) that would push it to v m/s: it slides away and rolls, the struck side up
export function rock(c, x, y, z, v) {
  const [a, , d] = into(c, [x - c.x, y - c.y, z - c.z]), l = Math.hypot(a, d) || 1, far = Math.hypot(c.x - x, c.z - z) || 1; c.still = 0; v = Math.min(3.2, v * 2.6); c.vx += (c.x - x) / far * v; c.vz += (c.z - z) / far * v; c.vy += v * 0.45; c.wx += d / l * v * 0.35; c.wz += a / l * v * 0.75;
}

// ---- as soldiers and bullets meet it ----  from its root: x left, y up, z ahead; [least, most]
export const HULL = [[-1.95, -0.75, -6.3, 1.95, 1.05, 2.9], [-1.5, -0.3, 2.9, 1.5, 1.4, 5.8], [-0.6, 0.55, 5.8, 0.6, 1.55, 7], [-1.4, 1.05, -3.05, 1.4, 2.15, 0.85], [-1.2, 2.14, -2.9, 1.2, 2.86, 0]];
// (the turret's from its own axis, which is BOAT.pivot ahead of the root)
export const TURRET = [[-1.15, 1.65, -1.45, 1.15, 2.27, 1.45], [-0.35, 1.82, 1.3, 0.35, 2.02, 4.4]], RADAR = [[-0.55, 3.26, -3.76, 0.55, 3.94, -3.48]];
// burnt out (the workbench's wreck): the turret has been thrown off
export const BURNT = [HULL[0], HULL[1], HULL[2], HULL[3], [-1.15, 2.12, -2.8, 1.15, 2.72, 0], [-1.1, 1.15, 1.65, 1.1, 1.65, 3.85]];
export const ALONG = [[0, 0.7, 5], [0, 0.9, 2.5], [0, 0.9, 0], [0, 0.9, -2.6], [0, 0.6, -5.2], [0, 2.3, -1.4]];   // (what a blast is measured to)
// what a blast on it is worth: it has armour, but far less than a tank
export const worth = (B) => B.car * 0.3 + B.tank * 0.7, SOFT = 0.55;   // SOFT: of what a heavy bullet does to a car

// ---- what it is (vehicles.js) ----
describe(KIND, () => ({
  name: 'attack boat', sign: 'boat', floats: true, turret: true, smokes: true, spec: BOAT, seats: SEATS, exact: EXACT, body: BODY, along: ALONG, room: 7.2, over: 2.8, bump: 60, under: -0.6, bullet: 90, shell: 90, wide: 7, slot: slotAt, ring: 2, roof: DECK, board: 'rail', fill: [1, 2, 0], crew: 3,
  stand: moor, drive: sail, knock: (map, c, x, y, z, v) => rock(c, x, y, z, v), plates: (b) => (b.burnt ? [[0, BURNT]] : [[0, HULL], [b.gy, TURRET, BOAT.pivot[2]], ...(b.radar ? [[0, RADAR]] : [])]), muzzle: (c, s, n) => (s.weapon === TWIN ? muzzle : roofMuzzle)(c, s, n), breech: trunnion,
  tell: (w, c) => w.i16(c.gy * 10000).i16(c.gp * 10000), hear: (r, c, f) => { c.down = f & 16 ? 1 : 0; c.radar = f & 128 ? 1 : 0; c.gy = r.i16() / 10000; c.gp = r.i16() / 10000; c.load = 0; }, blend: ['gp', 'gy'],
  lasts: 0, call: 120, aim: 5, hunted: { first: 5, then: 10, more: 7, spared: 14, reach: 95 },
}));
