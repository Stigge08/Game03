// The amphibious transport: one of the match's vehicles (map.cars, car.js) of a seventh kind. It drives on land on four wheels that
// all steer, floats with them pulled up and is pushed by two water jets, and lets eight people out over the ramp in its bow. The
// server drives it from the driver's inputs and the driver's browser predicts it with the same code. It is the attack boat's way of
// working (boat.js) with wheels under it: each of its four corners stands on the ground or, where that is deeper than its
// waterline, on the water, so it goes in and out by itself. What stands on the roof is the attack boat's gun (roofgun.js).
import { DECK, muzzle as roofMuzzle } from './roofgun.js';
import { describe } from './vehicles.js';
import { footing } from './hull.js';
import { dry } from './fuel.js';
import { clamp, wrapAngle } from '../fieldkit/core/math.js';
import { heightAt, waterAt } from './terrain.js';
import { groundAt } from './sim.js';
import { against, boxOf } from './car.js';
import { angles, out, turned } from './tank.js';

export const KIND = 6;   // (even, as every kind that is no helicopter)
const DT = 1 / 60, G = 9.81, RAD = Math.PI / 180;
// assets/vehicles/amphib_transport_generic, its manifest (test/amphib.test.js compares); its root lies on the ground between the
// wheels, and still water stands `line` above it. land: m/s ahead and astern, m/s2 its wheels pull and brake, watts for each kg, how far
// they steer, and how much it holds sideways in a turn (m/s2). water: as the attack boat was at first, which the owner wanted for this one
export const AMPHIB = { mass: 12000, cog: 1.15, line: 1.12, base: 4.65, steer: 16 * RAD, ramp: 1.7,
  land: { top: 16, back: 5, push: 5, watts: 42, brake: 8, hold: 6.5 }, water: { top: 15, back: 4, push: 3.8, watts: 63, stop: 4.2, turn: 32 * RAD, slip: 2.1 } };
export const WHEELS = [[1.38, 2.2], [-1.38, 2.2], [1.38, -2.45], [-1.38, -2.45]], MID = -0.125;
const side = (k) => [0, 1, 2, 3].map((i) => ({ name: 'passenger', at: [0.67 * k, 1.42, 0.24 + i * 0.72], door: [2.5 * k, 0.4 + i * 0.7], ashore: [k * (0.4 + (3 - i) * 0.12), 5.5 + (3 - i) * 0.75], face: -k * Math.PI / 2 }));
export const SEATS = [{ name: 'driver', at: [0.56, 1.77, -1.25], door: [2.4, -1.37] }, { name: 'machine gunner', at: [0, 2.52, -1.68], door: [-2.4, -1.37] }, ...side(1), ...side(-1)];
export const GUNNER = 1, WELL = 2, slotAt = (seat) => (seat === GUNNER ? 9 : 0);   // WELL: from this seat on they sit in the well, four a side; 9: the machine gun's slot (HATCH)
// steer: the wheels' angle, the jets go with it; open: what the ramp is to be, ramp: how far down it is (0 to 1); sea: it has floated since the ramp last came down
export const EXACT = ['x', 'y', 'z', 'qx', 'qy', 'qz', 'qw', 'vx', 'vy', 'vz', 'wx', 'wy', 'wz', 'still', 'down', 'steer', 'open', 'ramp', 'sea'];
const settle = (c) => { for (const k of EXACT) c[k] = Math.fround(c[k]); return c; }, smooth = (v, a, b) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const BODY = { mass: AMPHIB.mass, cog: AMPHIB.cog, box: { side: 1.68, front: 4.5, back: -4.7, top: 2.86 }, round: [3.1, 1.2, -0.8, -3.2], wide: 1.65, spin: AMPHIB.mass / 12 * (3.3 ** 2 + 9.2 ** 2), tall: 2.9 };

export const newAmphib = (map, x, z, yaw, y) => rest(map, { kind: KIND, seats: Array(10).fill(0), home: y === undefined ? { x, z, yaw } : { x, z, yaw, y }, hand: false, horn: false, hp: 100, hit: 0 }, x, z, yaw);
// ---- what carries it ----
const lie = { y: 0, nose: 0, lean: 0, a: 0, b: 0, ground: 0, front: false, jets: false, wade: 0 };   // ground: the share of its wheels on the ground; front: is one of the front ones? jets: do they have water? wade: m of water it stands in
const wheel = (map, x, z, s, k, y) => Math.max(groundAt(map, x, z, y), groundAt(map, x + s * 0.4, z + k * 0.4, y) - 0.14, groundAt(map, x - s * 0.4, z - k * 0.4, y) - 0.14);   // (rolled over the ground, so a step lifts it early)
function under(map, x, z, yaw, from, sunk) {
  from = footing(map, x, z, from);
  const s = Math.sin(yaw), k = Math.cos(yaw); let m = 0, a = 0, b = 0, on = 0; lie.front = false; WHEELS.forEach(([e, d], i) => {
    const X = x + k * e + s * d, Z = z - s * e + k * d, g = wheel(map, X, Z, s, k, from), w = waterAt(map, X, Z), f = w === null ? -1e9 : w - AMPHIB.line - sunk; let h = f; if (g >= f) { h = g; on++; if (i < 2) lie.front = true; } m += h / 4; a += h * e; b += h * (d - MID);
  });
  a /= 4 * 1.38 ** 2; b /= 4 * (AMPHIB.base / 2) ** 2; const belly = groundAt(map, x, z, from) - 0.45, w = waterAt(map, x, z), S = waterAt(map, x - s * 4.3, z - k * 4.3); lie.a = a; lie.b = b; lie.nose = Math.atan(b); lie.lean = Math.atan(a); lie.y = Math.max(m - b * MID, belly); lie.ground = on / 4; lie.wade = w === null ? 0 : Math.max(0, w - lie.y); lie.jets = S !== null && S - (lie.y - b * 4.3) > 0.75; return lie;
}
export function rest(map, c, x, z, yaw) {   // put down, on land or on the water, or where its home is on the floor of a ship (home.y)
  const g = under(map, x, z, yaw, c.home?.y !== undefined && c.home.x === x && c.home.z === z ? c.home.y + 0.5 : heightAt(map, x, z) + 1, 0); turned(c, yaw, g.nose, g.lean); Object.assign(c, { x, y: g.y + AMPHIB.cog, z, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, still: 0, down: 1, steer: 0, open: 0, ramp: 0, sea: g.ground < 0.5 ? 1 : 0, sunk: 0, load: 0 }); settle(c); c.box = boxOf(c); return c;
}
export const afloat = (map, c) => { const w = waterAt(map, c.x, c.z); return w !== null && w - heightAt(map, c.x, c.z) > AMPHIB.line && c.y - AMPHIB.cog < w + 0.4; };   // (not on the floor of a ship)

// ---- one tick ----
// i: { mx, mz } as walking; hand: brakes, and full astern in the water; ramp: he works it; null: nobody drives
export function wade(map, c, i) {
  if (i && dry(c)) i = { ...i, mx: 0, mz: 0 }; c.hit = 0; const L = AMPHIB.land, W = AMPHIB.water, P = angles(c), dead = c.hp <= 0, hand = !!i?.hand && !dead; let { yaw, nose, lean } = P, mz = i && !dead ? i.mz : 0, mx = i && !dead ? i.mx : 0; if (Math.abs(mz) < 0.05) mz = 0; if (Math.abs(mx) < 0.05) mx = 0; c.hand = hand;
  if (dead) c.sunk = (c.sunk || 0) + DT; const sunk = dead ? Math.min(60, Math.max(0, c.sunk - 6) ** 1.5 * 0.13) : 0, s0 = Math.sin(yaw), k0 = Math.cos(yaw); let v = c.vx * s0 + c.vz * k0, off = c.vx * k0 - c.vz * s0;
  // the ramp: his button; by itself it comes down once it has run ashore and stands, and goes up when it drives off or floats
  if (!dead) { if (i?.ramp && Math.abs(v) < 3) c.open = c.open ? 0 : 1; const to = c.open ? 1 : 0, by = DT / AMPHIB.ramp; c.ramp = clamp(to, c.ramp - by, c.ramp + by); }
  if (!dead && !mz && !mx && c.down && Math.hypot(c.vx, c.vy, c.vz) < 0.05 && Math.hypot(c.wx, c.wy, c.wz) < 0.01) c.still = Math.min(60, c.still + 1); else c.still = 0;
  if (c.still >= 30) { c.vx = c.vy = c.vz = c.wx = c.wy = c.wz = 0; return void settle(c); }
  const g = under(map, c.x, c.z, yaw, c.y - AMPHIB.cog + 0.7, sunk), on = c.down ? 1 : 0, dirt = g.ground, wet = 1 - dirt; let pull = 0;
  if (!g.ground) c.sea = 1; if (c.open && (Math.abs(v) > 3 || (!g.ground && mz > 0))) c.open = 0; if (c.sea && g.front && on && Math.abs(v) < 0.7 && !dead && i && !(mz < 0)) { c.sea = 0; c.open = 1; }
  if (on) {
    const to = Math.sign(mz), fast = Math.abs(v), along = v * to; if (mz) {
      // the wheels, with a low gear for what is steep, up to where nobody can walk either; and the jets, while they have water
      if (dirt) { const up = Math.max(0, to * Math.sin(g.nose)), low = G * up * (1 - smooth(up, 0.55, 0.7)); pull += dirt * to * (along < -0.5 ? L.brake : (Math.min(L.push, L.watts / Math.max(2, fast)) * Math.abs(mz) * clamp(((to > 0 ? L.top : L.back) * Math.abs(mz) - along) * 0.8, 0, 1) + low)); }
      if (g.jets) pull += Math.max(wet, 0.35) * to * Math.min(to > 0 ? W.push : 2.9, W.watts / Math.max(2, fast)) * Math.abs(mz) * clamp(((to > 0 ? W.top : W.back) * Math.abs(mz) - along) * 0.7, along > 0 ? 0 : 1, 1);
    }
    // what holds it back: brakes, rolling, the water it wades through and floats in. Stood on land it holds, as if in gear
    const stops = dirt * (hand || !i ? L.brake : mz ? 0.15 : 1.6) * DT; v -= clamp(v, -stops, stops); if (hand && g.jets) v -= clamp(v * 1.5, -1, 1) * W.stop * wet * DT; v -= v * ((mz ? 0.012 : 0.1 + 0.014 * fast) * wet + 0.35 * dirt * Math.min(1, g.wade)) * DT; off *= Math.exp(-DT * (W.slip * wet + 12 * dirt));
    const parks = dirt > 0.4 && !mz && Math.abs(v) < 0.4 && Math.abs(g.nose) < 0.6; if (parks) v *= 0.8; else pull -= G * Math.sin(g.nose) * dirt;
  } v += pull * DT; if (Math.abs(v) < 0.02 && !mz) v = 0;
  // steering: on land all four wheels, never so hard that it would slide or tip; in the water the jets, on the spot too
  c.steer = Math.fround(c.steer + clamp(-mx * AMPHIB.steer - c.steer, -1.3 * DT, 1.3 * DT)); const q = c.steer / AMPHIB.steer, most = L.hold / Math.max(1, Math.abs(v)), roll = clamp(v * 2 * Math.tan(c.steer) / AMPHIB.base, -most, most), flow = 0.62 + 0.38 * smooth(Math.max(Math.abs(v), Math.abs(mz) * 5), 0, 5), jets = g.jets ? q * (v < -0.6 && mz <= 0 ? -1 : 1) * W.turn * flow : 0;
  c.wy += clamp((on ? dirt * roll + wet * jets : c.wy) - c.wy, -1, 1) * (2.6 + 8 * dirt) * DT; yaw = wrapAngle(yaw + c.wy * DT);
  // its springs. In the water it rises at the bow as it gets going; on land it squats and dips, and leans out of a turn
  const s = Math.sin(yaw), k = Math.cos(yaw), high = c.y - AMPHIB.cog - g.y - 0.12 * smooth(v, 6, 13) * wet, touch = high < 0.3;
  if (touch) { const trim = wet * (dead ? 0 : 0.075 * smooth(v, 1.5, 7) * (1 - 0.5 * smooth(v, 8, 14))) + clamp(pull, -6, 6) * 0.008, rolls = clamp(c.wy * v * (0.012 * dirt - 0.03 * wet), -0.2, 0.2) + (dead ? Math.min(0.3, sunk * 0.3) : 0); c.wx += ((g.nose + trim - nose) * (15 + 60 * dirt) - c.wx * (4.6 + 6 * dirt)) * DT; c.wz += ((g.lean + rolls - lean) * (17 + 60 * dirt) - c.wz * (4.4 + 6 * dirt)) * DT; }
  else { c.wx += ((clamp(nose, -0.4, 0.4) - nose) * 12 - c.wx * 0.8 - 0.3) * DT; c.wz += ((clamp(lean, -0.35, 0.35) - lean) * 12 - c.wz) * DT; }
  c.wx = clamp(c.wx, -1.8, 1.8); c.wz = clamp(c.wz, -1.8, 1.8); nose = clamp(nose + c.wx * DT, -0.9, 0.9); lean = clamp(lean + c.wz * DT, -0.9, 0.9); turned(c, yaw, nose, lean);
  c.vx = s * v + k * off; c.vz = k * v - s * off; const along = g.b * v + g.a * off, firm = 26 + 90 * dirt; if (high < 0 && c.vy - along < -4) c.hit = Math.max(c.hit, (along - c.vy) * (0.35 + 0.65 * dirt));
  c.vy += clamp(-high * firm - (c.vy - along) * (6.5 + 10 * dirt), -G, 70) * DT; if (high < -0.6) { c.y = g.y + AMPHIB.cog - 0.6; c.vy = Math.max(c.vy, along); } c.down = touch ? 1 : 0;
  c.x += c.vx * DT; c.y += c.vy * DT; c.z += c.vz * DT; if (!sunk) { banks(map, c, s, k, Math.tan(nose), Math.tan(lean)); against(map, c, BODY); } const E = map.half - 15; for (const [p, r] of [['x', 'vx'], ['z', 'vz']]) if (Math.abs(c[p]) > E) { c[p] = clamp(c[p], -E, E); c[r] = 0; }
  settle(c); if (!EXACT.every((n) => Number.isFinite(c[n]))) rest(map, c, c.home.x, c.home.z, c.home.yaw);
}
// Ground beside its hull that stands higher than its own bottom there, by more than its bow, stern or wheels go over, is a wall and
// pushes it back: [x, z, how much]
const RIM = [[0, 4.6, 1.8], [1.3, 4.3, 1.8], [-1.3, 4.3, 1.8], [1.38, 3, 0.65], [-1.38, 3, 0.65], [1.68, 1, 0.65], [-1.68, 1, 0.65], [1.68, -2, 0.65], [-1.68, -2, 0.65], [1.38, -3.25, 0.65], [-1.38, -3.25, 0.65], [1.4, -4.6, 1.6], [-1.4, -4.6, 1.6]];
function banks(map, c, s, k, up, tip) {
  const foot = c.y - AMPHIB.cog; for (const [a, d, step] of RIM) {
    const rx = k * a + s * d, rz = -s * a + k * d, x = c.x + rx, z = c.z + rz, over = heightAt(map, x, z) - foot - up * d - tip * a - step; if (over <= 0) continue; let nx = heightAt(map, x - 0.6, z) - heightAt(map, x + 0.6, z), nz = heightAt(map, x, z - 0.6) - heightAt(map, x, z + 0.6); let l = Math.hypot(nx, nz); if (l < 0.3) { nx = -rx; nz = -rz; l = Math.hypot(nx, nz); } nx /= l;   // (up on a quay already: back the way it came)
    nz /= l;
    const deep = Math.min(0.2, over / (l / 1.2)); c.x += nx * deep; c.z += nz * deep; const vn = (c.vx + c.wy * rz) * nx + (c.vz - c.wy * rx) * nz; if (vn >= 0) continue; c.hit = Math.max(c.hit, -vn);
    const lever = rz * nx - rx * nz, j = -1.1 * vn / (1 / BODY.mass + lever * lever / BODY.spin); c.vx += nx * j / BODY.mass; c.vz += nz * j / BODY.mass; c.wy += lever * j / BODY.spin;
  }
}
export const onHull = (c, [a, b, d]) => { const v = out(c, [a, b - AMPHIB.cog, d]); return [c.x + v[0], c.y + v[1], c.z + v[2]]; };

// ---- as soldiers and bullets meet it ----  from its root: x left, y up, z ahead; [least, most]. The well is open above, and ahead while the ramp is down
export const HULL = [[-1.3, 0.5, -4.2, 1.3, 0.85, 3.4], [0.94, 0.84, -4.3, 1.6, 2, 4.4], [-1.6, 0.84, -4.3, -0.94, 2, 4.4], [-0.94, 0.85, -4.3, 0.94, 2.35, -2.1], [-1.05, 2, -2.13, 1.05, 2.84, -0.43], [-0.24, 0.85, -2.1, 0.94, 2, -0.2]];
const TYRES = WHEELS.map(([a, d]) => [a - 0.21, 0, d - 0.55, a + 0.21, 1.17, d + 0.55]), SHUT = [[-0.92, 0.8, 3.35, 0.92, 1.35, 3.95], [-0.92, 1.3, 3.85, 0.92, 2.02, 4.5]], UP = [...HULL, ...TYRES, ...SHUT], DOWN = [...HULL, ...TYRES];
export const plates = (b) => (b.burnt || b.ramp > 0.5 ? DOWN : UP);
export const ALONG = [[0, 1.2, 3.2], [0, 1.2, 1.2], [0, 1.2, -1], [0, 1.4, -3.2], [0, 2.4, -1.3]];   // (what a blast is measured to)
export const worth = (B) => B.car * 0.45 + B.tank * 0.55, SOFT = 0.7;   // (thinner than the attack boat's)
// A blast at (x, y, z) that would push it to v m/s
export function rock(c, x, y, z, v) {
  const h = angles(c).yaw, dx = x - c.x, dz = z - c.z, l = Math.hypot(dx, dz) || 1, a = (dx * Math.cos(h) - dz * Math.sin(h)) / l, d = (dx * Math.sin(h) + dz * Math.cos(h)) / l; c.still = 0; v = Math.min(3.6, v * 1.8); c.vx -= dx / l * v; c.vz -= dz / l * v; c.vy += v * 0.5; c.wx += d * v * 0.3; c.wz += a * v * 0.6;
}

// ---- what it is (vehicles.js) ----
describe(KIND, () => ({
  name: 'amphibious transport', sign: 'wader', floats: true, smokes: true, spec: AMPHIB, seats: SEATS, exact: EXACT, body: BODY, along: ALONG, room: 7.2, over: 2.8, bump: 34, under: 0.35, bullet: 90, shell: 90, wide: 6, slot: slotAt, ring: 1, roof: DECK, board: 'rail', fill: [2, 3, 4, 5, 6, 7, 8, 9, 1, 0], crew: SEATS.length,
  stand: rest, drive: wade, knock: (map, c, x, y, z, v) => rock(c, x, y, z, v), plates: (b) => [[0, plates(b)]], muzzle: roofMuzzle,
  tell: (w, c) => w.u8(Math.round(c.ramp * 255)), hear: (r, c, f) => { c.down = f & 16 ? 1 : 0; c.open = f & 128 ? 1 : 0; c.ramp = r.u8() / 255; c.load = 0; }, blend: ['ramp'],
  lasts: 0, call: 120, aim: 4.5, hunted: { first: 5, then: 12, more: 8, spared: 17, reach: 90 },
}));
