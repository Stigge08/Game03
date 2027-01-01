// The patrol car: a body on four real wheels (spring, damper, stops, tyre), and who sits in it. The server drives it from
// the driver's inputs and the driver's own browser predicts it with the same code, one tick for each input; whatever a
// tick reads is in EXACT, which travels to the driver whole. Axes as in the asset contract: x left, y up, z ahead.
// The workings follow the workbench's reference (its workbench/src/vehicle/sim.ts), written here without Three.js.
import { BAY } from './hull.js';
import { dry } from './fuel.js';
import { inShut } from './fort.js';
import { clamp, wrapAngle } from '../fieldkit/core/math.js';
import { SOLID, topAt } from './course.js';
import { heightAt, waterAt } from './terrain.js';
import { CLIPS, ID } from './clips.js';
import { groundAt } from './sim.js';
import { ALONG as LIFT_ALONG, CHUTE, CREW, GLASS as LIFT_GLASS, HOLD, KIND as LIFT, LIFTER, RIMS as LIFT_RIMS, SEATS as LIFT_SEATS, SHUT, SIDE, STEP, bySill, climbs, floorAt, freePlace, isHold, platesOf as liftPlates, ropeOf, slotAt as doorSlot, standing, under as ropeGap } from './transport.js';
import { ALONG, EXACT as HELI_EXACT, LIFT_EXACT, GLASS, HELI, PLATES as HELI_PLATES, RIMS, SEATS as HELI_SEATS, buffet, clear, fly, land, slotAt } from './heli.js';
import { ALONG as TANK_ALONG, BODY as TANK_BODY, EXACT as TANK_EXACT, FALLEN, HULL as TANK_HULL, OFF, RADAR, SEATS as TANK_SEATS, TANK, TURRET, park, roll, seatAt, slotAt as tankSlot, jolt, HATCH } from './tank.js';
import { SEAT as ROOF_SEAT, atRing, onRoof, roofOf, round } from './roofgun.js';
import { ALONG as BOAT_ALONG, BOAT as WATER, BODY as BOAT_BODY, BURNT, EXACT as BOAT_EXACT, HULL as BOAT_HULL, KIND as BOAT, RADAR as BOAT_RADAR, SEATS as BOAT_SEATS, TURRET as TWINS, moor, rock, sail, slotAt as boatSlot } from './boat.js';
import { ALONG as WADE_ALONG, AMPHIB as WADER, BODY as WADE_BODY, EXACT as WADE_EXACT, KIND as AMPHIB, SEATS as WADE_SEATS, WELL, plates as wadePlates, rest, rock as heave, slotAt as wadeSlot, wade } from './amphib.js';
import { LINE, begin as swims } from './swim.js';
import { K as KINDS_OF, M, WOOD, partTop, partsBy, pushOut, toHouse, toWorld as inWorld } from './houses.js';
import { fell, lying, near, over, toBreak, treeAt } from './trees.js';

// assets/vehicles/patrol_generic, its manifest (test/car.test.js compares). COG: the middle of the mass over the root.
// Made to be fun before real: grip is more than such a car has, and lean (how much of the tyres' sideways pull tips the
// body) keeps it on its wheels all the same. slick: what is left of the grip of a wheel locked by the handbrake
export const CAR = { mass: 3400, cog: 0.9, unsprung: 90, rideHz: 1.5, bumpDamp: 0.38, reboundDamp: 0.7, tyre: 450000, grip: 1.15, lean: 0.55, slick: 0.62, force: 17500, climb: 0.75, power: 195000, brake: 1.02, engineBrake: 0.06, top: 31, wheelbase: 3.3, r: 0.49, bump: 0.1, droop: 0.14, steerMax: 34 * Math.PI / 180, wheels: [[0.95, 0.49, 1.65], [-0.95, 0.49, 1.65], [0.95, 0.49, -1.65], [-0.95, 0.49, -1.65]] };
// A tyre is whole, flat or off, two bits for each wheel in c.tyres. How high the middle of the wheel then stands (the model's own
// measures), how much of the grip is left, and how hard it is to roll (of the load on it)
export const TYRE = { WHOLE: 0, FLAT: 1, OFF: 2, r: [CAR.r, 0.38, 0.302], grip: [1, 0.7, 0.45], drag: [0.018, 0.16, 0.3] };
export const tyre = (c, i) => (c.tyres || 0) >> i * 2 & 3, setTyre = (c, i, to) => { c.tyres = (c.tyres || 0) & ~(3 << i * 2) | to << i * 2; c.still = 0; };
// at: the hips of who sits there; door: where he gets in and out (x, z)
export const SEATS = [{ name: 'driver', at: [0.5, 0.95, -0.1], door: [1.75, 0.23] }, { name: 'passenger', at: [-0.5, 0.95, -0.1], door: [-1.75, 0.23] }, { name: 'rear left', at: [0.6, 0.95, -0.88], door: [1.75, -0.69] }, { name: 'rear right', at: [-0.6, 0.95, -0.88], door: [-1.75, -0.69] }, { name: 'gunner', at: [0, 1.61, -0.55], door: [0, -3.3] }];
// What differs between the kinds of vehicle in map.cars (c.kind: 0 or nothing a car, 1 a helicopter, heli.js, 2 a tank, tank.js, 3 a transport helicopter, transport.js, 4 an attack boat, boat.js, 6 an amphibious transport, amphib.js)
const SPAN = [[0, 0.8, 1.7], [0, 0.9, 0], [0, 0.8, -1.7]], of = (c, car, heli, tank, lift, boat, amphib) => (c.kind === 2 ? tank : c.kind === LIFT ? lift : c.kind === BOAT ? boat : c.kind === AMPHIB ? amphib : c.kind ? heli : car);
export const flies = (c) => c.kind === 1 || c.kind === LIFT;
export const cogOf = (c) => of(c, CAR, HELI, TANK, LIFTER, WATER, WADER).cog, massOf = (c) => of(c, CAR, HELI, TANK, LIFTER, WATER, WADER).mass, seatsOf = (c) => of(c, SEATS, HELI_SEATS, TANK_SEATS, LIFT_SEATS, BOAT_SEATS, WADE_SEATS), exactOf = (c) => of(c, EXACT, HELI_EXACT, TANK_EXACT, LIFT_EXACT, BOAT_EXACT, WADE_EXACT), alongOf = (c) => of(c, SPAN, ALONG, TANK_ALONG, LIFT_ALONG, BOAT_ALONG, WADE_ALONG);
// what of a vehicle on the ground or the water runs into things
export const bodyOf = (c) => (c.kind === 2 ? TANK_BODY : c.kind === BOAT ? BOAT_BODY : c.kind === AMPHIB ? WADE_BODY : CAR_BODY);
const slotOf = (c, seat) => (c.kind ? (c.kind === 2 ? tankSlot : c.kind === BOAT ? boatSlot : c.kind === AMPHIB ? wadeSlot : c.kind === LIFT ? doorSlot : slotAt)(seat) : seat === ROOF_SEAT ? HATCH : 0);
export const HIPS = 0.5;   // a rider's own height (his feet, were he standing) is this far under his hips
const CREEP = 120000;   // N for each m/s it creeps: so little that it comes to rest on any slope it can climb
const G = 9.81, SUBS = 4, H = 1 / 60 / SUBS, TURN = 3.4 * H, SPRUNG = CAR.mass / 4 - CAR.unsprung, K = SPRUNG * (2 * Math.PI * CAR.rideHz) ** 2, SAG = SPRUNG * G / K, CC = 2 * Math.sqrt(K * SPRUNG), SINK = CAR.mass / 4 * G / CAR.tyre;
const [IX, IY, IZ] = [CAR.mass / 12 * (1.4 ** 2 + 4.9 ** 2), CAR.mass / 12 * (2.1 ** 2 + 4.9 ** 2), CAR.mass / 12 * (2.1 ** 2 + 1.4 ** 2)];
const HULL = [[1, 0.6, 2.5], [1, 0.6, -2.5], [1.05, 1.3, 2.2], [1.05, 1.3, -2.3], [0.9, 1.95, 0.35], [0.9, 1.95, -1.25], [0.5, 2.37, -0.1]].flatMap(([x, y, z]) => [[x, y - CAR.cog, z], [-x, y - CAR.cog, z]]);
export const BOX = { side: 1.12, front: 2.69, back: -2.75, top: 1.95 };
const smooth = (v, a, b) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// x, y, z: the middle of the mass; q: how it is turned; v: its speed; w: its spin; steer: the front wheels' angle; a wheel's
// h: the height of its middle, u: how fast that moves, o: how fast it turns; still: ticks it has stood; hand: handbrake
export const EXACT = ['x', 'y', 'z', 'qx', 'qy', 'qz', 'qw', 'vx', 'vy', 'vz', 'wx', 'wy', 'wz', 'steer', 'h0', 'h1', 'h2', 'h3', 'u0', 'u1', 'u2', 'u3', 'o0', 'o1', 'o2', 'o3', 'still', 'tyres'];
const settle = (c) => { for (const k of EXACT) c[k] = Math.fround(c[k]); return c; };
export function newCar(map, x, z, yaw) { const c = { seats: [0, 0, 0, 0, 0], home: { x, z, yaw }, hand: false, horn: false, hp: 100, hit: 0, tyres: 0, load: [1, 1, 1, 1] }; return stand(map, c, x, z, yaw); }
export function stand(map, c, x, z, yaw) { if (c.kind) return (c.kind === 2 ? park : c.kind === BOAT ? moor : c.kind === AMPHIB ? rest : land)(map, c, x, z, yaw);   // on its wheels, as the ground lies (under a roof, not on it)
  const s = Math.sin(yaw), k = Math.cos(yaw), from = heightAt(map, x, z) + 1, p = CAR.wheels.map(([a, , b], i) => { const X = x + k * a + s * b, Z = z - s * a + k * b; return [X, contact(map, X, Z, s, k, from, TYRE.r[tyre(c, i)]) - CAR.r, Z]; });
  const L = unit([0, 1, 2].map((i) => p[0][i] + p[2][i] - p[1][i] - p[3][i])), A = unit([0, 1, 2].map((i) => p[0][i] + p[1][i] - p[2][i] - p[3][i])), U = unit(cross(A, L)), F = unit(cross(L, U)), q = quat(L, U, F), y = (p[0][1] + p[1][1] + p[2][1] + p[3][1]) / 4;
  Object.assign(c, { x: x + U[0] * CAR.cog, y: y + U[1] * CAR.cog, z: z + U[2] * CAR.cog, qx: q[0], qy: q[1], qz: q[2], qw: q[3], vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, steer: 0, still: 0, o0: 0, o1: 0, o2: 0, o3: 0, u0: 0, u1: 0, u2: 0, u3: 0 });
  axes(c); CAR.wheels.forEach((w, i) => { c[`h${i}`] = c.y + R[1] * w[0] + R[4] * (w[1] - CAR.cog) + R[7] * w[2]; }); settle(c); c.box = boxOf(c); return c;
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
function quat(X, Y, Z) {
  const t = X[0] + Y[1] + Z[2]; if (t > 0) { const s = Math.sqrt(t + 1) * 2; return [(Y[2] - Z[1]) / s, (Z[0] - X[2]) / s, (X[1] - Y[0]) / s, s / 4]; }
  if (X[0] > Y[1] && X[0] > Z[2]) { const s = Math.sqrt(1 + X[0] - Y[1] - Z[2]) * 2; return [s / 4, (Y[0] + X[1]) / s, (Z[0] + X[2]) / s, (Y[2] - Z[1]) / s]; }
  if (Y[1] > Z[2]) { const s = Math.sqrt(1 + Y[1] - X[0] - Z[2]) * 2; return [(Y[0] + X[1]) / s, s / 4, (Z[1] + Y[2]) / s, (Z[0] - X[2]) / s]; }
  const s = Math.sqrt(1 + Z[2] - X[0] - Y[1]) * 2; return [(Z[0] + X[2]) / s, (Z[1] + Y[2]) / s, s / 4, (X[1] - Y[0]) / s];
}
// the car's own axes in the world: left R[0..2], up R[3..5], ahead R[6..8]
const R = new Float64Array(9);
function axes(c, m = R) {
  const { qx: x, qy: y, qz: z, qw: w } = c; m[0] = 1 - 2 * (y * y + z * z); m[1] = 2 * (x * y + z * w); m[2] = 2 * (x * z - y * w); m[3] = 2 * (x * y - z * w); m[4] = 1 - 2 * (x * x + z * z); m[5] = 2 * (y * z + x * w); m[6] = 2 * (x * z + y * w); m[7] = 2 * (y * z - x * w); m[8] = 1 - 2 * (x * x + y * y); return m;
}
// a place in the car (from its root, on the ground between the wheels) as a place in the world
const T = new Float64Array(9);
export function toWorld(c, [a, b, d]) { axes(c, T); b -= cogOf(c); return [c.x + T[0] * a + T[3] * b + T[6] * d, c.y + T[1] * a + T[4] * b + T[7] * d, c.z + T[2] * a + T[5] * b + T[8] * d]; }
export const heading = (c) => { axes(c, T); return Math.atan2(T[6], T[8]); };
export const speedOf = (c) => { axes(c, T); return c.vx * T[6] + c.vy * T[7] + c.vz * T[8]; };
// how hard the tyres skid, 0 to 1: sideways, or locked by the handbrake (for dust, tracks and sound)
export const skids = (c) => { if (c.kind) return 0; axes(c, T); const v = Math.hypot(c.vx, c.vz), side = Math.abs(c.vx * T[0] + c.vy * T[1] + c.vz * T[2]); return upright(c) ? Math.max(smooth(side, 1.2, 5), c.hand ? smooth(v, 2, 8) * 0.8 : 0) : 0; };
export const upright = (c) => 1 - 2 * (c.qx * c.qx + c.qz * c.qz) > 0.35;

let LOGS = [];   // felled trunks about the car being driven
// How high a wheel's middle rests at (x, z): the tyre rolled over the ground, so a step lifts it early
function contact(map, x, z, s, k, y, r = CAR.r) { let best = -1e9; for (let i = -3; i <= 3; i++) { const d = i / 3 * r * 0.92, h = groundAt(map, x + s * d, z + k * d, y) + (LOGS.length ? over(LOGS, x + s * d, z + k * d) : 0) + Math.sqrt(r * r - d * d); if (h > best) best = h; } return best; }

// ---- one tick ----
// i: { mx, mz } as walking (left and right steer, ahead and back drive), hand: the handbrake; null: nobody drives
export function drive(map, c, i) {
  if (c.kind) return (c.kind === 2 ? roll : c.kind === BOAT ? sail : c.kind === AMPHIB ? wade : fly)(map, c, i);
  if (i && dry(c)) i = { ...i, mz: 0 };   // (it rolls on, and steers and stops)
  axes(c); const v = c.vx * R[6] + c.vy * R[7] + c.vz * R[8], mz = i ? i.mz : 0, wet = waterAt(map, c.x, c.z), deep = wet === null ? 0 : wet - (c.y - CAR.cog), dead = deep > 1.15 || c.hp <= 0; let throttle = 0, brake = 0;
  if (Math.abs(mz) > 0.05) { if (v > 0.8 && mz < 0) brake = -mz; else if (v < -0.8 && mz > 0) brake = mz; else throttle = dead ? 0 : mz > 0 ? mz : mz * 0.7; } if (!i) brake = Math.abs(v) < 3 ? 1 : 0.35;
  const hand = c.hand = !!i?.hand, steer = i ? -i.mx : 0; c.hit = 0;
  // stood for a moment with nothing asked of it: it rests, and costs nothing
  if (!throttle && Math.abs(steer) < 0.02 && Math.abs(c.steer) < 0.02 && Math.hypot(c.vx, c.vy, c.vz) < 0.06 && Math.hypot(c.wx, c.wy, c.wz) < 0.05) c.still = Math.min(60, c.still + 1); else c.still = 0;
  if (c.still >= 30) { c.vx = c.vy = c.vz = c.wx = c.wy = c.wz = 0; for (let w = 0; w < 4; w++) c[`o${w}`] = c[`u${w}`] = 0; return; }
  brake *= 1 - 0.3 * Math.min(1, Math.abs(steer)); LOGS = lying(map, c.x, c.z, 3.5);   // (steering, the brakes leave the tyres some grip to turn with)
  for (let n = 0; n < SUBS; n++) sub(map, c, throttle, brake, steer, hand);
  if (deep > 0.45) { const d = Math.exp(-clamp((deep - 0.45) * 2.6, 0, 4) / 60); c.vx *= d; c.vz *= d; }
  against(map, c); const E = map.half - 14; if (Math.abs(c.x) > E) { c.x = clamp(c.x, -E, E); c.vx *= -0.2; } if (Math.abs(c.z) > E) { c.z = clamp(c.z, -E, E); c.vz *= -0.2; }
  LOGS = []; settle(c); if (!EXACT.every((k) => Number.isFinite(c[k]))) stand(map, c, c.home.x, c.home.z, c.home.yaw);
}
function sub(map, c, throttle, brake, steer, hand) {
  axes(c); const ux = R[3], uy = R[4], uz = R[5], v = c.vx * R[6] + c.vy * R[7] + c.vz * R[8], m = CAR.mass, l = Math.hypot(R[6], R[8]) || 1, sy = R[6] / l, cy = R[8] / l;
  // the wheel turns less the faster it goes; in a slide the front wheels follow the way it is moving, so it can be held and caught
  const lim = CAR.steerMax / (1 + (v / 20) ** 2), side = c.vx * R[0] + c.vy * R[1] + c.vz * R[2], slide = v > 3 ? Math.atan2(side, v) : 0, along = Math.sign(slide) * Math.max(0, Math.abs(slide) - 0.1) * 0.75;
  c.steer += clamp(clamp(steer * lim + along, -CAR.steerMax, CAR.steerMax) - c.steer, -TURN, TURN); const loose = smooth(Math.abs(slide), 0.12, 0.4);
  let fx = 0, fy = -(m - 4 * CAR.unsprung) * G, fz = 0, mx = 0, my = 0, mz = 0, down = 0; const way = Math.sign(throttle), up = clamp(way * R[7] / l, 0, 1), low = CAR.climb * m * G * up * (1 - smooth(up, 0.75, 0.95)), engine = (throttle * CAR.force + way * Math.min(1, Math.abs(throttle) / 0.7) * low) * Math.min(1, CAR.power / Math.max(3, Math.abs(v)) / (CAR.force + low)) * Math.max(0, 1 - (Math.abs(v) / (v * throttle < 0 ? 99 : throttle < 0 ? 6 : CAR.top)) ** 4);
  const push = (ax, ay, az, X, Y, Z) => { fx += X; fy += Y; fz += Z; mx += ay * Z - az * Y; my += az * X - ax * Z; mz += ax * Y - ay * X; };
  for (let i = 0; i < 4; i++) {
    const [a, b0, d] = CAR.wheels[i], b = b0 - CAR.cog, ax = R[0] * a + ux * b + R[6] * d, ay = R[1] * a + uy * b + R[7] * d, az = R[2] * a + uz * b + R[8] * d, rest = c.y + ay, pv = c.vy + c.wz * ax - c.wx * az, H1 = `h${i}`, U1 = `u${i}`, front = i < 2, worn = tyre(c, i), r = TYRE.r[worn];
    if (uy < 0.4) { FEET[i].on = false; c[H1] = rest - CAR.droop * uy; c[U1] = pv; c.load[i] = 0; continue; }   // on its side: the wheels hang, the body takes the ground
    let h = c[H1], u = c[U1]; const low = rest - (CAR.droop + 0.03) * uy, high = rest + (CAR.bump + 0.05) * uy; if (h < low) { h = low; u = Math.max(u, pv); } else if (h > high) { h = high; u = Math.min(u, pv); }
    const t = (h - rest) / uy, td = (u - pv) / uy; let fs = K * (t + SAG) + CC * (td > 0 ? CAR.bumpDamp / (1 + td * 0.35) : CAR.reboundDamp * (1 + Math.min(1.2, 2.2 * Math.max(0, -td - 0.25)))) * td; const over = t - CAR.bump * 0.7, under = t + CAR.droop * 0.92;
    if (over > 0) fs += (K * 3 * over + 2.5e7 * over * over) * (0.12 + 0.88 * smooth(td, -0.25, 0.05)) + 9000 * Math.max(0, td); if (under < 0) fs += K * 14 * under + 4000 * Math.min(0, td);
    const ack = front && Math.abs(c.steer) > 1e-4 ? Math.atan(1 / (1 / Math.tan(c.steer) - a / CAR.wheelbase)) : 0, sa = Math.sin(ack), ca = Math.cos(ack), wx = sy * ca + cy * sa, wz = cy * ca - sy * sa, px = c.x + ax + ux * t, pz = c.z + az + uz * t, gy = contact(map, px, pz, wx, wz, h - r, r), D = gy - h, flat = Math.max(0, D - 0.025), back = 1 - 0.85 * smooth(u, 0, 0.3);
    const load = Math.max(0, CAR.tyre * (D - flat + flat * back + SINK) - (D > 0 ? 2600 : 900) * u); c.load[i] = load; if (load > 0) down++; u += ((load - fs * uy) / CAR.unsprung - G) * H; c[U1] = u; c[H1] = h + u * H; push(ax, ay, az, ux * fs, uy * fs, uz * fs);
    const f = FEET[i]; f.on = true; f.h = h; f.ax = ax; f.az = az; f.px = px; f.pz = pz; f.wx = wx; f.wz = wz; f.r = r; f.drag = TYRE.drag[worn]; f.cap = CAR.grip * TYRE.grip[worn] * load * (front ? 1 : 1 - 0.2 * loose);
  }
  // Each wheel gets a quarter of the pull. Crawling, what one can't bring to the ground (it hangs in the air, or slips) goes to
  // the others, as locked differentials do it; at speed not, or it would change how the car slides
  const each = Math.abs(engine) / 4, crawl = 1 - smooth(Math.abs(v), 5, 9); let lost = 0, room = 0; if (crawl > 0 && each > 0) for (const f of FEET) { const most = f.on ? f.cap * 0.95 : 0; lost += Math.max(0, each - most); room += Math.max(0, most - each); } const more = room > 0 ? Math.min(1, lost * crawl / room) : 0;
  for (let i = 0; i < 4; i++) {
    const { on, h, ax, az, px, pz, wx, wz, cap, r, drag } = FEET[i], O1 = `o${i}`, front = i < 2, load = c.load[i]; if (!on) continue; const pull = engine / 4 + Math.sign(engine) * Math.max(0, cap * 0.95 - each) * more;
    // the tyre on the ground, by how it moves over it
    const cyy = h - r - c.y, gx = c.vx + c.wy * az - c.wz * cyy, gz = c.vz + c.wx * cyy - c.wy * ax, vf = gx * wx + gz * wz, vs = gx * wz - gz * wx, locked = hand && !front; let F = pull - Math.tanh(vf * 3) * (load * drag + 0.1125 * vf * vf);
    F -= Math.tanh(vf * 3) * brake * CAR.brake * (front ? 1.05 : 0.8) * load; if (!throttle) F -= Math.tanh(vf * 1.5) * CAR.engineBrake * load; let S = -cap * (front ? 1 : 1.05) * Math.sin(1.3 * Math.atan((front ? 7 : 14) * Math.atan2(vs, Math.max(2, Math.abs(vf)))));
    if (locked) { const g = -cap * CAR.slick / Math.max(0.5, Math.hypot(vf, vs)); F = g * vf; S = g * vs; }   // (it drags against the way it moves, and holds nothing sideways)
    if (!throttle && load > 0 && Math.abs(v) < 0.5) { F = -CREEP * vf; S = -CREEP * vs; }   // (parked: each tyre holds)
    const all = Math.hypot(F, S); if (all > cap && all > 0) { F *= cap / all; S *= cap / all; }
    // (a step pushes back only so hard, land as steep as it is: or a cliff would throw the car up)
    const e = 0.25; let nx = clamp((groundAt(map, px + e, pz, h - r) - groundAt(map, px - e, pz, h - r)) / (2 * e), -0.5, 0.5), nz = clamp((groundAt(map, px, pz + e, h - r) - groundAt(map, px, pz - e, h - r)) / (2 * e), -0.5, 0.5);
    if (Math.abs(nx) === 0.5 || Math.abs(nz) === 0.5) { nx = steep(nx, heightAt(map, px + e, pz) - heightAt(map, px - e, pz)); nz = steep(nz, heightAt(map, px, pz + e) - heightAt(map, px, pz - e)); }
    const X = wx * F + wz * S - load * past(nx, -ux / uy), Z = wz * F - wx * S - load * past(nz, -uz / uy), tip = (X * cy - Z * sy) * cyy * (1 - CAR.lean); push(ax, cyy, az, X, 0, Z); mx += sy * tip; mz += cy * tip;
    c[O1] += ((locked ? 0 : vf / r) - c[O1]) * Math.min(1, H * (load > 100 ? 60 : 0.6));
  }
  // steadying: a nudge towards the turn asked for, as far as the grip allows (not with the handbrake)
  if (!hand && v > 4) { const most = 0.85 * (1 - 0.5 * brake) * CAR.grip * G / v, turn = clamp(v * Math.tan(c.steer) / CAR.wheelbase, -most, most); const firm = (TYRE.grip[tyre(c, 0)] + TYRE.grip[tyre(c, 1)] + TYRE.grip[tyre(c, 2)] + TYRE.grip[tyre(c, 3)]) / 4; my += firm * (1 - 0.6 * loose) * down / 4 * clamp(45000 * (turn - c.wy), -14000, 14000); }
  else if (v > 3 && Math.abs(c.wy) > 1.4) my -= down / 4 * 20000 * (c.wy - Math.sign(c.wy) * 1.4);   // (it swings round, but doesn't spin like a top)
  for (const [a, b, d] of HULL) {   // the body on the ground
    const ax = R[0] * a + ux * b + R[6] * d, ay = R[1] * a + uy * b + R[7] * d, az = R[2] * a + uz * b + R[8] * d, deep = heightAt(map, c.x + ax, c.z + az) - c.y - ay; if (deep <= 0) continue;
    const X = c.vx + c.wy * az - c.wz * ay, Y = c.vy + c.wz * ax - c.wx * az, Z = c.vz + c.wx * ay - c.wy * ax, n = Math.max(0, 160000 * Math.min(deep, 0.5) - 14000 * Y), s = Math.max(0.3, Math.hypot(X, Z)); push(ax, ay, az, -X / s * 0.5 * n, n, -Z / s * 0.5 * n);
  }
  c.vx += fx * H / m; c.vz += fz * H / m; c.vy += fy * H / (m - 4 * CAR.unsprung);
  // turning, in the car's own axes
  const own = (x, y, z) => [R[0] * x + R[1] * y + R[2] * z, R[3] * x + R[4] * y + R[5] * z, R[6] * x + R[7] * y + R[8] * z], [p, q, r] = own(c.wx, c.wy, c.wz), [M0, M1, M2] = own(mx, my, mz), k = 1 - 0.05 * H;
  const rear = p < 0 ? 1 - 20 * H * smooth(R[7], 0.5, 0.75) : 1;   // (its nose far up and still rising, as after the foot of a cliff: held back, so it doesn't go over backwards)
  const P = (p + (M0 - (q * r * (IZ - IY))) / IX * H) * k * rear, Q = (q + (M1 - (r * p * (IX - IZ))) / IY * H) * k, S = (r + (M2 - (p * q * (IY - IX))) / IZ * H) * k;
  c.wx = R[0] * P + R[3] * Q + R[6] * S; c.wy = R[1] * P + R[4] * Q + R[7] * S; c.wz = R[2] * P + R[5] * Q + R[8] * S; c.x += c.vx * H; c.y += c.vy * H; c.z += c.vz * H;
  const hx = c.wx * H / 2, hy = c.wy * H / 2, hz = c.wz * H / 2, { qx, qy, qz, qw } = c, a = qx + hx * qw + hy * qz - hz * qy, b = qy + hy * qw + hz * qx - hx * qz, d = qz + hz * qw + hx * qy - hy * qx, e = qw - hx * qx - hy * qy - hz * qz, n = Math.hypot(a, b, d, e) || 1; c.qx = a / n; c.qy = b / n; c.qz = d / n; c.qw = e / n;
}
// ---- what it runs into: trunks, the course, houses, other cars ----
// B: the body that runs into them (CAR_BODY, or the tank's own, which goes through walls and over cars)
export function against(map, c, B = CAR_BODY) {
  const BOX = B.box, tank = c.kind === 2, RIM = B.rim ??= rimOf(BOX), wide = BOX.front + 0.71;
  axes(c); const l = Math.hypot(R[6], R[8]) || 1, s = R[6] / l, k = R[8] / l, foot = c.y - B.cog, tips = c.kind === AMPHIB ? R[7] / l : 0; if (R[4] < 0.2) return;   // (tips: how much higher its bow is, a metre: an amphibious transport goes down the ramp of a ship into the water)
  const inside = (x, z, r) => { const dx = x - c.x, dz = z - c.z, a = dx * k - dz * s, d = dx * s + dz * k, A = clamp(a, -BOX.side, BOX.side), D = clamp(d, BOX.back, BOX.front), ea = a - A, ed = d - D, e = Math.hypot(ea, ed); if (e >= r) return null;
    if (e > 1e-4) return [A, D, -ea / e, -ed / e, r - e]; const q = [BOX.side - Math.abs(a), a < 0 ? 1 : -1, 0], w = d > 0 ? [BOX.front - d, 0, -1] : [d - BOX.back, 0, 1], t = q[0] < w[0] ? q : w; return [A, D, t[1], t[2], r + t[0]]; };   // [where on the car, which way it is pushed, how far]
  for (const i of near(map, c.x, c.z, wide)) { const W = map.trees, p = foot < W.y[i] + 6 && inside(W.x[i], W.z[i], W.r[i]); if (p && !topple(map, c, i, p, s, k, B)) hit(c, k * p[0] + s * p[1], -s * p[0] + k * p[1], k * p[2] + s * p[3], -s * p[2] + k * p[3], p[4], 0.12, null, B); }
  const C = map.meta.course; if (C && Math.abs(c.x - C.x) < 19 && c.z > C.z - 9 && c.z < C.z + 28) for (const f of SOLID) {
    const x0 = C.x + f.x0, x1 = C.x + f.x1, z0 = C.z + f.z0, z1 = C.z + f.z1; if (C.y + f.y0 > foot + 1.9) continue;
    for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) { const p = C.y + topAt(f, z - C.z) > foot + 0.5 && inside(x, z, 0.02); if (p) hit(c, k * p[0] + s * p[1], -s * p[0] + k * p[1], k * p[2] + s * p[3], -s * p[2] + k * p[3], p[4], 0.1, null, B); }
    for (const [a, d] of RIM) { const x = c.x + k * a + s * d, z = c.z - s * a + k * d; if (x <= x0 || x >= x1 || z <= z0 || z >= z1 || C.y + topAt(f, z - C.z) <= foot + 0.5) continue; const o = [[x - x0, -1, 0], [x1 - x, 1, 0], [z - z0, 0, -1], [z1 - z, 0, 1]].sort((p, q) => p[0] - q[0])[0]; hit(c, k * a + s * d, -s * a + k * d, o[1], o[2], o[0], 0.1, null, B); }
  }
  if (c.kind >= BOAT && map.houses) for (const h of map.houses.hulls || []) { const [u, v] = toHouse(h, c.x, c.z); if (Math.abs(u) > 16 || v > BAY.to + 6 || v < BAY.from - 6) continue;   // (between the quays of a ship)
    let most = 0, rx = 0, rz = 0, way = 0; for (const [e, d] of RIM) { const X = k * e + s * d, Z = -s * e + k * d, [a, b] = toHouse(h, c.x + X, c.z + Z), o = Math.abs(a) - BAY.side; if (b < BAY.to && b > BAY.from && o > most) { most = o; rx = X; rz = Z; way = -Math.sign(a); } } if (most) hit(c, rx, rz, way * h.c, -way * h.s, most, 0.1, null, B); }
  if (map.houses) for (const [h, p] of partsBy(map, c.x, c.z, tank ? 4.6 : c.kind ? 7.2 : 3.4)) {   // walls: their corners against the car, and the car's rim against them. A tank only at what is of stone (yields)
    if ((tank && yields(h, p)) || (!c.kind && p.block.k === KINDS_OF.fence && c.vx * c.vx + c.vz * c.vz > SNAPS * SNAPS) || h.y + Math.min(p.b0, p.b1) > foot + (tank ? 2.6 : c.kind >= BOAT ? 2.8 : 1.9)) continue; const strike = tank ? rams(h) : hit; const over = (a, b, d) => h.y + partTop(p, a, b) > foot + 0.5 + tips * d;
    for (const [a, b] of [[p.x0, p.z0], [p.x1, p.z0], [p.x0, p.z1], [p.x1, p.z1]]) { const [x, z] = inWorld(h, a, b), q = inside(x, z, 0.02); if (q && over(a, b, q[1])) strike(c, k * q[0] + s * q[1], -s * q[0] + k * q[1], k * q[2] + s * q[3], -s * q[2] + k * q[3], q[4], 0.1, null, B); }
    for (const [u, d] of RIM) { const rx = k * u + s * d, rz = -s * u + k * d, [a, b] = toHouse(h, c.x + rx, c.z + rz); if (a <= p.x0 || a >= p.x1 || b <= p.z0 || b >= p.z1 || !over(a, b, d)) continue; const o = [[a - p.x0, -1, 0], [p.x1 - a, 1, 0], [b - p.z0, 0, -1], [p.z1 - b, 0, 1]].sort((e, f) => e[0] - f[0])[0]; strike(c, rx, rz, o[1] * h.c + o[2] * h.s, -o[1] * h.s + o[2] * h.c, o[0], 0.1, null, B); }
  }
  for (const o of map.cars || []) {
    const O = bodyOf(o); if (o === c || flies(o) || o.sunk > WATER.sinks || Math.hypot(o.x - c.x, o.z - c.z) > BOX.front + O.box.front + 1.2 || Math.abs(o.y - c.y) > 2) continue; const h = heading(o), S = Math.sin(h), Q = Math.cos(h);
    for (const e of O.round) { const p = inside(o.x + S * e, o.z + Q * e, O.wide); if (p) hit(c, k * p[0] + s * p[1], -s * p[0] + k * p[1], k * p[2] + s * p[3], -s * p[2] + k * p[3], p[4], 0.2, o, B, O); }
  }
}
// The fences a car is going through: [[house, [block, …]], …]. From SNAPS m/s on they don't stop it, and the server breaks them (garage.js)
const SNAPS = 4;
export function fences(map, c) {
  if (c.kind || !map.houses || c.vx * c.vx + c.vz * c.vz <= SNAPS * SNAPS) return []; const out = new Map(), h = heading(c), s = Math.sin(h), k = Math.cos(h);
  for (const [H, p] of partsBy(map, c.x, c.z, 3.4)) { if (p.block.k !== KINDS_OF.fence || H.y + Math.min(p.b0, p.b1) > c.y + 1 || H.y + Math.max(p.t0, p.t1) < c.y - 1) continue; for (let t = 0; t <= 6; t++) { const [x, z] = inWorld(H, p.x0 + (p.x1 - p.x0) * t / 6, p.z0 + (p.z1 - p.z0) * t / 6), dx = x - c.x, dz = z - c.z; if (Math.abs(dx * k - dz * s) < BOX.side + 0.1 && Math.abs(dx * s + dz * k) < BOX.front + 0.5) { if (!out.has(H)) out.set(H, new Set()); out.get(H).add(p.block); break; } } }
  return [...out].map(([H, l]) => [H, [...l]]);
}
// What a tank goes straight through: wood, and the rubble on a floor. Walls of stone or plaster stop it
export const yields = (h, p) => h.m === WOOD || p.block.k === KINDS_OF.floor;
// how hard it ran into such a wall and where, for the server, which breaks some of it (server/garage.js); the tank takes no harm
const rams = (h) => (c, rx, rz, nx, nz, ...more) => { const was = c.hit, v = -(c.vx * nx + c.vz * nz); hit(c, rx, rz, nx, nz, ...more); c.hit = Math.max(was, Math.min(9, c.hit)); if (v > (c.rammed?.v ?? 2.5)) c.rammed = { h, v, x: c.x + rx, z: c.z + rz }; };
// a tree gives way if it is thin enough for the pace: it takes some of the speed along (from a tank more than it would: woods are to be felt), and falls ahead, to the side it was hit on
function topple(map, c, i, [A, D, a, b], s, k, B) {
  const nx = k * a + s * b, nz = -s * a + k * b, rx = k * A + s * D, rz = -s * A + k * D, into = -((c.vx + c.wy * rz) * nx + (c.vz - c.wy * rx) * nz); if (into <= 0) return false;
  const side = Math.abs(b) > 0.5 ? (A >= 0 ? 1 : -1) * (0.45 + 0.5 * Math.abs(A) / B.box.side) * -b : 0, S = Math.sin(side), C = Math.cos(side), need = toBreak(map.trees, i); if (!fell(map, i, (into + (c.kind === 2 ? 2.5 : 0)) * B.mass, -nx * C - nz * S, -nz * C + nx * S)) return false;
  const lost = Math.min(into, need * (c.kind === 2 ? 1.2 : 0.3) / B.mass); c.vx += nx * lost; c.vz += nz * lost; c.wy += (rz * nx - rx * nz) * lost * B.mass * 0.25 / B.spin; c.hit = Math.max(c.hit, 1.6 + lost); return true;
}
const FEET = Array.from({ length: 4 }, () => ({}));   // each wheel as it stands on the ground, within one step
const steep = (n, rise) => (rise * n > 0 ? Math.sign(n) * Math.max(Math.abs(n), Math.min(4, Math.abs(rise) * 2)) : n);
// How much steeper the ground under a wheel is than the body stands: the springs push along the body, so as far as it leans
// with the ground they already push it back down the slope
const past = (ground, body) => (ground * body <= 0 ? ground : Math.sign(ground) * Math.max(0, Math.abs(ground) - Math.abs(body)));
const rimOf = (b) => [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 1], [0, -1], [-1, 0], [1, 0]].map(([a, d]) => [a * b.side, d > 0 ? b.front : d < 0 ? b.back : 0]);
const CAR_BODY = { mass: CAR.mass, cog: CAR.cog, box: BOX, round: [-1.65, 0, 1.6], wide: 1.1, spin: IY };
// B, O: the bodies of c and of the other: the heavier one gives way the less
function hit(c, rx, rz, nx, nz, depth, bounce, other, B, O) {
  const give = other ? O.mass / (B.mass + O.mass) : 0.8; c.x += nx * depth * give; c.z += nz * depth * give; if (other && give < 0.2) { other.x -= nx * depth * 0.8; other.z -= nz * depth * 0.8; } const vx = c.vx + c.wy * rz - (other?.vx || 0), vz = c.vz - c.wy * rx - (other?.vz || 0), vn = vx * nx + vz * nz; if (vn >= 0) return; c.hit = Math.max(c.hit, -vn * (give < 0.2 ? 0.2 : 1));
  const lever = rz * nx - rx * nz, j = -(1 + bounce) * vn / (1 / B.mass + (other ? 1 / O.mass : 0) + lever * lever / B.spin), tx = -nz, tz = nx, vt = vx * tx + vz * tz, most = B.mass * 0.4, f = clamp(-vt * most, -0.35 * j, 0.35 * j), X = nx * j + tx * f, Z = nz * j + tz * f; c.vx += X / B.mass; c.vz += Z / B.mass; c.wy += (rz * X - rx * Z) / B.spin; if (!c.kind) { c.wx += Z * 0.12 / IX; c.wz -= X * 0.12 / IZ; }
  if (other) { other.vx -= X / O.mass; other.vz -= Z / O.mass; other.still = 0; }
}

// ---- as soldiers and bullets meet it ----
// Taken from what everyone is told of the car (protocol.js), so the server and the browsers have the same box.
export function boxOf(c) { const o = { kind: c.kind || 0, burnt: c.hp <= 0, gy: c.gy || 0, radar: !!c.radar, ramp: c.ramp ?? 0, slid: c.slid ?? 0, tyres: c.tyres || 0, x: c.x, y: c.y, z: c.z, r: axes(c, new Float64Array(9)), sin: 0, cos: 1 }, l = Math.hypot(o.r[6], o.r[8]) || 1; o.sin = o.r[6] / l; o.cos = o.r[8] / l; return o; }
export function besides(map, s, x, z, tall, R0) {   // a standing circle moved out of the cars
  for (const c of map.cars || []) {
    if (flies(c)) { [x, z] = aside(c.box, s, x, z, tall, R0); continue; }
    const K = bodyOf(c), BOX = K.box, b = c.box, dx = x - b.x, dz = z - b.z, foot = b.y - K.cog; if (dx * dx + dz * dz > (c.kind === BOAT ? 60 : c.kind === AMPHIB ? 34 : c.kind ? 24 : 14) || s.y > foot + BOX.top || s.y + tall < foot + (c.kind === BOAT ? -0.6 : 0.35)) continue;
    const a = dx * b.cos - dz * b.sin, d = dx * b.sin + dz * b.cos, W = BOX.side + R0, F = BOX.front + R0, B = BOX.back - R0; if (a <= -W || a >= W || d <= B || d >= F) continue;
    const A = a > 0 ? W - a : -W - a, D = F - d < d - B ? F - d : B - d; let na = a, nd = d; if (Math.abs(A) < Math.abs(D)) na += A; else nd += D; x = b.x + na * b.cos + nd * b.sin; z = b.z - na * b.sin + nd * b.cos;
  }
  return [x, z];
}
function aside(b, s, x, z, tall, R0) {   // out of a helicopter's body, tail and wings
  const lift = b.kind === LIFT, foot = b.y - (lift ? LIFTER : HELI).cog; if ((x - b.x) ** 2 + (z - b.z) ** 2 > 90) return [x, z];
  for (const [w, front, back, lo, hi] of lift ? (b.ramp < 0.5 ? [...LIFT_RIMS, SHUT] : LIFT_RIMS) : RIMS) {
    if (s.y > foot + hi || s.y + tall < foot + lo) continue; const dx = x - b.x, dz = z - b.z, a = dx * b.cos - dz * b.sin, d = dx * b.sin + dz * b.cos, W = w + R0, F = front + R0, B = back - R0; if (a <= -W || a >= W || d <= B || d >= F) continue;
    const A = a > 0 ? W - a : -W - a, D = F - d < d - B ? F - d : B - d; let na = a, nd = d; if (Math.abs(A) < Math.abs(D)) na += A; else nd += D; x = b.x + na * b.cos + nd * b.sin; z = b.z - na * b.sin + nd * b.cos;
  } return [x, z];
}
// Bullets stop in the lower body, the pillars' line of the roof and the engine; through the windows they go in.
const PLATES = [[-1.08, 0.45, -2.65, 1.08, 1.22, 2.6], [-0.95, 1.88, -1.5, 0.95, 1.97, 0.45]];
// and at the wheels, by what is left of each
const TYRES = CAR.wheels.map(([x, y, z], i) => TYRE.r.map((r) => { const R = r * 0.9; return Object.assign([Math.min(x * 0.84, x * 1.17), y - R, z - R, Math.max(x * 0.84, x * 1.17), y + R, z + R], { wheel: i }); }));
const PLATED = new Map(), carPlates = (b) => { if (b.burnt) return PLATES; let p = PLATED.get(b.tyres); if (!p) PLATED.set(b.tyres, (p = [...PLATES, ...TYRES.map((t, i) => t[tyre(b, i)])])); return p; };
// what of it is solid, in groups that turn together: [how far round, plates]
const platesOf = (b) => (b.kind === BOAT ? (b.burnt ? [[0, BURNT]] : [[0, BOAT_HULL], [b.gy, TWINS, WATER.pivot[2]], ...(b.radar ? [[0, BOAT_RADAR]] : [])]) : b.kind === AMPHIB ? [[0, wadePlates(b)]] : b.kind === 2 && b.burnt ? [[0, TANK_HULL], [OFF, FALLEN]] : b.kind === 2 ? [[0, TANK_HULL], [b.gy, TURRET], ...(b.radar ? [[b.gy, RADAR]] : [])] : [[0, b.kind === LIFT ? liftPlates(b) : b.kind ? HELI_PLATES : carPlates(b)]]);
const turn = (v, g) => { if (!g) return v; const s = Math.sin(g), k = Math.cos(g); return [v[0] * k + v[2] * s, v[1], v[2] * k - v[0] * s]; }, world = (r, v) => [0, 1, 2].map((i) => r[i] * v[0] + r[i + 3] * v[1] + r[i + 6] * v[2]);
export function carHit(map, ax, ay, az, dx, dy, dz) {
  let best = null; for (const c of map.cars || []) {
    const b = c.box, r = b.r, ox = ax - b.x, oy = ay - b.y, oz = az - b.z, l2 = dx * dx + dy * dy + dz * dz || 1e-9, m = clamp(-(ox * dx + oy * dy + oz * dz) / l2, 0, 1); if ((ox + dx * m) ** 2 + (oy + dy * m) ** 2 + (oz + dz * m) ** 2 > (c.kind === LIFT ? 130 : c.kind ? 90 : 10)) continue;
    const o0 = [0, 3, 6].map((i) => r[i] * ox + r[i + 1] * oy + r[i + 2] * oz), d0 = [0, 3, 6].map((i) => r[i] * dx + r[i + 1] * dy + r[i + 2] * dz); o0[1] += cogOf(c);
    for (const [g, plates, z0] of platesOf(b)) { const [o, d] = [turn(z0 ? [o0[0], o0[1], o0[2] - z0] : o0, -g), turn(d0, -g)]; for (const p of plates) { let t0 = 0, t1 = 1, axis = -1, sign = 0; for (let i = 0; i < 3 && t0 <= t1; i++) { if (Math.abs(d[i]) < 1e-9) { if (o[i] < p[i] || o[i] > p[i + 3]) t1 = -1; continue; } let u = (p[i] - o[i]) / d[i], v = (p[i + 3] - o[i]) / d[i]; if (u > v) [u, v] = [v, u]; if (u > t0) { t0 = u; axis = i; sign = -Math.sign(d[i]); } t1 = Math.min(t1, v); }
      if (t0 > t1 || axis < 0 || (best && t0 >= best.t)) continue; const n = world(r, turn([0, 1, 2].map((i) => (i === axis ? sign : 0)), g)); best = { t: t0, x: ax + dx * t0, y: ay + dy * t0, z: az + dz * t0, nx: n[0], ny: n[1], nz: n[2], what: 'metal', of: c, radar: plates === RADAR || plates === BOAT_RADAR, wheel: p.wheel }; } }
  }
  return best;
}

// What bursts or bounces meets the whole closed car instead, windows and all: rockets, grenades. Each part as flat sides,
// [x, y, z outward, how far out], in metres from the root, measured on the model: the body with its sloping bonnet, the cab
// leaning in towards the roof, the gunner's ring, what is strapped on behind, and the wheels
const slope = (...v) => { const l = Math.hypot(v[0], v[1], v[2]); return v.map((q) => q / l); }, block = (a, b, c, A, B, C) => [[1, 0, 0, A], [-1, 0, 0, -a], [0, 1, 0, B], [0, -1, 0, -b], [0, 0, 1, C], [0, 0, -1, -c]];
const SHELL = [
  [...block(-1.12, 0.4, -2.7, 1.12, 1.44, 2.66), slope(0, 1, 0.21, 1.7)],
  [...block(-1.12, 1.2, -1.3, 1.12, 2.03, 1.05), slope(0, 0.67, 0.61, 1.62), slope(1, 0.24, 0, 1.408), slope(-1, 0.24, 0, 1.408)],
  block(-0.55, 1.9, -0.93, 0.55, 2.38, 0.12), block(-0.73, 1.4, -2.22, 0.73, 1.7, -1.48), ...CAR.wheels.map(([a, , d]) => block(Math.min(a * 0.83, a * 1.17), 0, d - CAR.r, Math.max(a * 0.83, a * 1.17), CAR.r * 2, d + CAR.r)),
];
let heliShell = null; const helis = () => (heliShell ??= [...HELI_PLATES, ...GLASS].map((p) => block(...p))), lifts = new Map(), lifted = (b) => { const p = liftPlates(b); let l = lifts.get(p); if (!l) lifts.set(p, (l = [...p, ...(b.burnt ? [] : LIFT_GLASS)].map((q) => block(...q)))); return l; }, shellOf = (b) => (b.kind === LIFT ? [[0, lifted(b)]] : b.kind === 2 || b.kind === BOAT || b.kind === AMPHIB ? platesOf(b).map(([g, list, z0]) => [g, list.map((p) => block(...p)), z0]) : [[0, b.kind ? helis() : SHELL]]);   // (made when first asked for: heli.js reads this file and this one reads it)
// when a line from o along d is inside a part: [in, out, the side it comes in by]; in > out: never
function through(part, o, d) {
  let t0 = -Infinity, t1 = Infinity, by = null; for (const p of part) { const off = p[0] * o[0] + p[1] * o[1] + p[2] * o[2] - p[3], v = p[0] * d[0] + p[1] * d[1] + p[2] * d[2]; if (Math.abs(v) < 1e-9) { if (off > 0) return [1, 0, null]; continue; } const t = -off / v; if (v < 0) { if (t > t0) { t0 = t; by = p; } } else if (t < t1) t1 = t; } return [t0, t1, by];
}
// As carHit, and car: which. One that begins inside was driven into: it is put back on the side where the car met it (t 0).
export function shellHit(map, ax, ay, az, dx, dy, dz) {
  let best = null; for (const c of map.cars || []) {
    const b = c.box, r = b.r, ox = ax - b.x, oy = ay - b.y, oz = az - b.z, l2 = dx * dx + dy * dy + dz * dz || 1e-9, m = clamp(-(ox * dx + oy * dy + oz * dz) / l2, 0, 1); if ((ox + dx * m) ** 2 + (oy + dy * m) ** 2 + (oz + dz * m) ** 2 > (c.kind === LIFT ? 130 : c.kind ? 90 : 11)) continue;
    const into = (x, y, z) => [0, 3, 6].map((i) => r[i] * x + r[i + 1] * y + r[i + 2] * z), o0 = into(ox, oy, oz), d0 = into(dx, dy, dz); o0[1] += cogOf(c); let by = null, t = 2, back = 0, inside = null, round = 0;
    for (const [g, shell, z0] of shellOf(b)) { const o = turn(z0 ? [o0[0], o0[1], o0[2] - z0] : o0, -g), d = turn(d0, -g); for (const part of shell) { const [t0, t1, p] = through(part, o, d); if (t0 > t1 || t1 < 0 || t0 > 1 || !p) continue; if (t0 >= 0) { if (t0 < t) { t = t0; by = p; round = g; } continue; }
      const e0 = into(dx - c.vx / 60, dy - c.vy / 60, dz - c.vz / 60), e = turn(e0, -g), [k, , q] = through(part, o, e); if (q && k < back) { back = k; by = q; t = 0; inside = e0; round = g; } } }
    if (!by || (best && t >= best.t)) continue; const n = world(r, turn(by, round)), at = inside ? [0, 1, 2].map((i) => (r[i] * inside[0] + r[i + 3] * inside[1] + r[i + 6] * inside[2]) * back) : [dx * t, dy * t, dz * t];
    best = { t, x: ax + at[0], y: ay + at[1], z: az + at[2], nx: n[0], ny: n[1], nz: n[2], what: 'metal', car: c };
  }
  return best;
}

// ---- getting in and out ----
export const REACH_CAR = 1.5;
// A car can be caught while it rolls, up to CATCH (27 km/h). The faster it goes, the further he reaches, and he may also stand
// where it was up to LATE s ago: that is where the player still sees it.
export const CATCH = 7.5; const LATE = 0.24;
// the car within reach and the seat he would get, or null: { car, seat } (car counts from 1)
// Shared by entry prompts, prediction and the server. Team and distance
// checks still apply before anyone may claim a seat.
function canBoard(map,s,id) {
  return !id || (!map.isBot?.(s.id) && map.isBot?.(id));
}
function holdSeat(map,c,s) {
  const free = freePlace(c);
  return free >= 0 ? free : c.seats.findIndex((id,k) => k >= CREW && canBoard(map,s,id));
}
function makeRoom(map,c,s,seat) {
  const id = c.seats[seat];
  if (!id || id === s.id) return true;
  if (!canBoard(map,s,id)) return false;
  let next = c.kind === LIFT ? freePlace(c) : -1;
  if (next < 0 && (c.kind === 2 || c.kind === BOAT) && !c.seats[2]) next = 2;
  if (next < 0) next = seatsOf(c).findIndex((_,k) => !c.seats[k]);
  if (next >= 0) c.seats[next] = id;
  // The server moves the bot while it still owns its old seat, so normal
  // exit placement can be used if every other seat is taken.
  map.moveRider?.(id,next);
  return true;
}
// Does it stand in a base nobody may take vehicles from yet? map.shut: that base (shutOf in fort.js), told by neither end but worked out
export const shut = (map, c) => inShut(map, c.x, c.z, 0, true);
// beside one of those: he is told why nothing happens
export const byShut = (map, s) => !!map.shut && !s.ride && !s.air && !!map.cars?.some((c) => c.hp > 0 && Math.hypot(c.x - s.x, c.z - s.z) < (c.kind ? 5 : 3) && Math.abs(c.y - s.y) < 4 && shut(map, c));
export function seatFor(map, s) {
  let best = null, least = REACH_CAR; (map.cars || []).forEach((c, i) => {
    if (shut(map, c)) return; if (c.kind) { const at = (c.kind === 2 ? byHatch : c.kind === BOAT || c.kind === AMPHIB ? byRail : c.kind === LIFT ? bySide : byCockpit)(map, c, s); if (at && at.off < least) { best = { car: i + 1, seat: at.seat }; least = at.off; } return; }
    const v = Math.hypot(c.vx, c.vz); if (v > CATCH || c.hp <= 0 || (v > 1 && !upright(c)) || (s.team && c.seats.some((id) => id && id !== s.id && map.teamOf?.(id) !== s.team))) return; const b = c.box, dx = s.x - b.x, dz = s.z - b.z, along = c.vx * b.sin + c.vz * b.cos, more = v > 1 ? Math.min(0.7, v * 0.1) : 0; if (Math.abs(s.y + CAR.cog - b.y) > 1.8) return; let off = Infinity, a = 0, d = 0;
    for (let t = 0; t <= (more ? LATE : 0); t += LATE / 4) { const x = dx + c.vx * t, z = dz + c.vz * t, A = x * b.cos - z * b.sin, D = x * b.sin + z * b.cos; if (more && D * Math.sign(along) > 2.2) continue; const o = Math.hypot(Math.max(0, Math.abs(A) - BOX.side), Math.max(0, D - BOX.front, BOX.back - D)) - more; if (o < off) { off = o; a = A; d = D; } } if (off >= least) return;   // (not from in front of it: there it runs him over)
    let seat = -1, l = 1e9; SEATS.forEach((q, k) => { const w = k ? Math.hypot(a - q.door[0], d - q.door[1]) + (c.seats[k] ? 20 : 0) : 0; if (canBoard(map,s,c.seats[k]) && w < l) { l = w; seat = k; } }); if (seat >= 0) { best = { car: i + 1, seat }; least = off; }   // (a human gets first choice of the wheel)
  }); return best;
}
// a helicopter is got into by its cockpit, while it stands or all but touches the ground; the pilot's seat first
function byCockpit(map, c, s) {
  if (c.hp <= 0 || c.doom || Math.hypot(c.vx, c.vy, c.vz) > 2.5 || (s.team && c.seats.some((id) => id && id !== s.id && map.teamOf?.(id) !== s.team))) return null; const b = c.box, dx = s.x - b.x, dz = s.z - b.z; if (Math.abs(s.y + HELI.cog - b.y) > 1.6) return null; const a = Math.abs(dx * b.cos - dz * b.sin), d = dx * b.sin + dz * b.cos;
  const seat = HELI_SEATS.findIndex((_, k) => canBoard(map,s,c.seats[k])), off = Math.hypot(Math.max(0, a - 0.6), Math.max(0, d - 4.9, 0.6 - d)) * 0.6;   // (it is large: from 2.5 m)
  return seat < 0 || off >= REACH_CAR ? null : { seat, off };
}
// the transport helicopter: by the pilot's door, or into the hold from behind or by a side door that is open. The guns are taken only from inside
function bySide(map, c, s) {
  if (c.hp <= 0 || c.doom || Math.hypot(c.vx, c.vy, c.vz) > 2.5 || (s.team && c.seats.some((id) => id && id !== s.id && map.teamOf?.(id) !== s.team))) return null; const b = c.box, dx = s.x - b.x, dz = s.z - b.z; if (Math.abs(s.y + LIFTER.cog - b.y) > 1.6) return null; const a = dx * b.cos - dz * b.sin, d = dx * b.sin + dz * b.cos, free = holdSeat(map,c,s); let seat = -1, off = REACH_CAR;
  if (canBoard(map,s,c.seats[0])) { const [x, z] = LIFT_SEATS[0].door, l = Math.max(0, Math.hypot(Math.abs(a) - x, d - z) - 0.9); if (l < off) { off = l; seat = 0; } } if (seat < 0 && free >= 0 && Math.abs(a) < HOLD.wide + 0.6 && ((d < HOLD.hinge && d > HOLD.edge - 1.2)) || (seat < 0 && free >= 0 && bySill(c, a, d))) { seat = free; off = 0.4; } return seat < 0 ? null : { seat, off };
}
// a tank is climbed from any side while it stands or crawls; the best seat first: the gunner's before the machine gun's. A bot leaves
// the main gun to a person who drives
function byHatch(map, c, s) {
  if (c.hp <= 0 || Math.hypot(c.vx, c.vz) > 3 || (s.team && c.seats.some((id) => id && id !== s.id && map.teamOf?.(id) !== s.team))) return null; const b = c.box, B = TANK_BODY.box, dx = s.x - b.x, dz = s.z - b.z; if (Math.abs(s.y + TANK.cog - b.y) > 2.2) return null;
  const a = dx * b.cos - dz * b.sin, d = dx * b.sin + dz * b.cos, bot = map.isBot?.(s.id), seat = TANK_SEATS.findIndex((_, k) => canBoard(map,s,c.seats[k]) && (!bot || k === 2 || !c.seats[0] || map.isBot(c.seats[0]))), off = Math.hypot(Math.max(0, Math.abs(a) - B.side), Math.max(0, d - B.front, B.back - d)) * 0.8; return seat < 0 || off >= REACH_CAR ? null : { seat, off };
}
// a boat is climbed from any side, from the bank or out of the water
function byRail(map, c, s) {
  if (c.hp <= 0 || Math.hypot(c.vx, c.vz) > 3 || (s.team && c.seats.some((id) => id && id !== s.id && map.teamOf?.(id) !== s.team))) return null; const b = c.box, B = bodyOf(c).box, boat = c.kind === BOAT, dx = s.x - b.x, dz = s.z - b.z, up = s.y + cogOf(c) - b.y; if (up < -2 || up > 2.4) return null;
  const a = dx * b.cos - dz * b.sin, d = dx * b.sin + dz * b.cos, bot = map.isBot?.(s.id), seat = seatsOf(c).findIndex((_, k) => canBoard(map,s,c.seats[k]) && (!bot || !boat || k === 2 || !c.seats[0] || map.isBot(c.seats[0]))), off = Math.hypot(Math.max(0, Math.abs(a) - B.side), Math.max(0, d - B.front, B.back - d)) * 0.6; return seat < 0 || off >= REACH_CAR ? null : { seat, off };
}
export function sit(map, s, { car, seat }) { const c = map.cars[car - 1]; if (!makeRoom(map,c,s,seat)) return; if (!c.kind && !upright(c)) stand(map, c, c.x, c.z, heading(c)); c.seats[seat] = s.id; s.ride = car; s.seat = seat; c.still = 0; s.weapon = slotOf(c, seat); s.ox = s.oz = 0; s.up = s.cool = s.heat = 0; if (isHold(c, seat)) { const b = boxOf(c), dx = s.x - b.x, dz = s.z - b.z; settleIn(c, s, Math.abs(s.y + LIFTER.cog - b.y) < 1.7 ? bySill(c, dx * b.cos - dz * b.sin, dx * b.sin + dz * b.cos) : null); } return ride(map, s); }
// someone comes to stand in the hold: on his seat's place, or where he stepped in (at)
export function settleIn(c, s, at = null) { const [x, , z] = LIFT_SEATS[s.seat].at; Object.assign(s, { hang: 0, ox: at ? at.ox : x, oz: at ? at.oz : z, ex: at ? 0 : Math.PI, ey: 0, ez: 0, hold: true }); }
export function change(map, s, to) {
  const c = map.cars[s.ride - 1], from = s.seat; if (c.kind === LIFT) return shift(map, c, s, to);
  const bot = (id) => map.isBot?.(id);
  const available = (seat) => !c.seats[seat] || (!bot(s.id) && bot(c.seats[seat]));
  if (c.kind === AMPHIB) {   // (the well counts as one place, wherever there is room in it)
    const at = (k) => (k < WELL ? (available(k) ? k : -1) : from >= WELL ? -1 : c.seats.findIndex((_, i) => i >= WELL && available(i))), was = Math.min(from, WELL); let seat = -1;
    if (to < 0) for (let n = 1; n <= WELL && seat < 0; n++) seat = at((was + n) % (WELL + 1)); else seat = at(Math.min(to, WELL)); if (seat < 0) return; to = seat;
  }
  if (to < 0) {
    to = from;
    do to = (to + 1) % seatsOf(c).length; while (to !== from && !available(to));
  }
  if (to === from || to >= seatsOf(c).length || !available(to)) return;
  const displaced = c.seats[to];
  c.seats[from] = displaced;
  c.seats[to] = s.id;
  s.seat = to; s.weapon = slotOf(c, to); s.ox = s.oz = 0; s.cool = s.heat = s.up = 0;
  if (displaced) map.moveRider?.(displaced, from);
}
// a bot whose seat a person took, in the one that person had
export function movedTo(map, s, seat) { const c = map.cars[s.ride - 1]; s.seat = seat; s.act = s.actT = s.ox = s.oz = 0; s.weapon = slotOf(c, seat); s.up = s.cool = s.heat = 0; if (isHold(c, seat)) settleIn(c, s); ride(map, s); }
// In the transport helicopter: pilot, guns, the hold. The hold counts as one place, wherever there is room in it; whoever
// leaves a seat for it comes to stand beside that seat
function shift(map, c, s, to) {
  const from = s.seat, was = Math.min(from, CREW), bot = (id) => map.isBot?.(id), at = (k) => (k < CREW ? (!c.seats[k] || (!bot(s.id) && bot(c.seats[k])) ? k : -1) : was === CREW ? -1 : holdSeat(map,c,s)); let seat = -1;
  if (to < 0) { for (let n = 1; n <= CREW && seat < 0; n++) seat = at((was + n) % (CREW + 1)); } else if (Math.min(to, CREW) !== was) seat = at(Math.min(to, CREW)); if (seat < 0) return;
  const other = c.seats[seat]; c.seats[from] = other; c.seats[seat] = s.id; s.seat = seat; s.weapon = slotOf(c, seat); s.ox = s.oz = s.ex = s.ey = s.ez = 0; s.cool = s.heat = s.up = 0; if (seat >= CREW) settleIn(c, s, was ? { ox: was === 1 ? 0.55 : -0.55, oz: HOLD.gun } : { ox: 0, oz: HOLD.front - 0.1 }); if (other) map.moveRider?.(other, from);
}
// The driver gets in and out by his door, in sight (the other seats have no clips for it yet). from, to: the part of the clip,
// in ticks, while he still or already stands beside the car, where bullets meet him
const IN = ID.vehicle_enter_driver, OUT = ID.vehicle_exit_driver;
export const DOORSTEP = { [IN]: { at: [1.8, 0, -0.45], turn: -Math.PI / 2, from: 0, to: CLIPS[IN - 1].marks.foot_l_step * 60 }, [OUT]: { at: [2.05, 0, -0.45], turn: Math.PI / 2, from: CLIPS[OUT - 1].marks.gear_unstow * 60, to: 1e9 } };
// Any other way in is a hop: from where he is to a foot on the sill and a hand on the pillar, which is where the driver's clip
// is at HOP.sill, and from there on by the clip. It is the same for a car that stands and one that rolls. He goes in by the
// seat's own door, or by the one on his side and across. (ox, ey, oz): where he began, in the car's space; both zero: no hop
export const HOP = { sill: 120, in: 138, wheel: 192, end: 228, rear: -0.78, x: 1.3, y: 0.3, z: 0.05 };
export const hopping = (s) => s.act === IN && !!s.ride && !!(s.ox || s.oz), hopDoor = (seat, a) => (seat === 1 || seat === 0 ? 0 : 2) + (a < 0 ? 1 : 0);
export const hopFrom = (seat, a, d) => HOP.sill - 2 * clamp(Math.round(Math.hypot(Math.abs(a) - 1.5, d - (hopDoor(seat, a) > 1 ? HOP.rear : 0)) * 9), 18, 40);   // the tick of the clip he leaps at
export function hopPath(a, y, d, to, k) {   // k: 0..1 of the leap. First clear of the car's corner, then along its side, then in to it
  const far = smooth(k, 0, 0.45), side = a < 0 ? -1 : 1, out = Math.abs(a) + (Math.max(1.6, Math.abs(to[0])) - Math.abs(a)) * far, corner = Math.abs(a) < 1.45 && (d < BOX.back || d > BOX.front);
  return [side * (out + (Math.abs(to[0]) - out) * smooth(k, 0.6, 1)), y + (to[1] - y) * smooth(k, 0.4, 1) + 0.12 * Math.sin(Math.PI * k), d + (to[2] - d) * smooth(k, corner ? 0.3 : 0, 1)];
}
export function hop(map, s) {   // begins: he has just been given his seat, and still stands where he stood
  const c = map.cars[s.ride - 1], h = heading(c), dx = s.x - c.x, dz = s.z - c.z; s.ox = Math.fround(dx * Math.cos(h) - dz * Math.sin(h)) || 0.01; s.oz = Math.fround(dx * Math.sin(h) + dz * Math.cos(h)); s.ey = Math.fround(clamp(s.y + CAR.cog - c.y, -1, 1)); s.act = IN; s.actT = hopFrom(s.seat, s.ox, s.oz);
}
// on the outside of a car that tips over, or that takes him into a trunk or a bank: he comes off
export function slips(map, s) { const c = map.cars[s.ride - 1]; return hopping(s) && s.actT < HOP.in && (!upright(c) || (Math.hypot(c.vx, c.vz) > 1.5 && (treeAt(map, s.x, s.z, 0.12) || groundAt(map, s.x, s.z, s.y) > s.y + 0.9))); }
function hanging(s) { if (s.actT >= HOP.in) return null; const from = hopFrom(s.seat, s.ox, s.oz), door = hopDoor(s.seat, s.ox); return { at: hopPath(s.ox, s.ey, s.oz, [HOP.x, HOP.y, HOP.z + (door > 1 ? HOP.rear : 0)], clamp((s.actT - from) / (HOP.sill - from), 0, 1)), turn: s.ox < 0 ? Math.PI / 2 : -Math.PI / 2 }; }
export const outside = (s) => { if (hopping(s)) return hanging(s); const D = DOORSTEP[s.act]; return s.ride && D && s.actT >= D.from && s.actT < D.to ? D : null; };
export const atDoor = (map, s, { car, seat }) => { const c = map.cars[car - 1]; if (seat || !upright(c) || Math.abs(speedOf(c)) > 0.6) return false; const h = heading(c), dx = s.x - c.x, dz = s.z - c.z, a = dx * Math.cos(h) - dz * Math.sin(h), d = dx * Math.sin(h) + dz * Math.cos(h); return a > 1 && Math.hypot(a - 1.8, d + 0.45) < 1.7; };
export const canStep = (map, s) => { const c = map.cars[s.ride - 1]; return !s.seat && upright(c) && Math.hypot(c.vx, c.vz) < 0.6 && !!room(map, c, DOORSTEP[OUT].at[0], DOORSTEP[OUT].at[2], 0.35); };
// (nobody gets out into deep water from a car on the bank; one that stands in it lets them out all the same, or they would sit there for good)
function room(map, c, a, d, step = 1.3, drop = step) { const h = heading(c), S = Math.sin(h), C = Math.cos(h), x = c.x + C * a + S * d, z = c.z - S * a + C * d, y = groundAt(map, x, z, c.y), w = waterAt(map, x, z), foot = c.y - cogOf(c); return y < foot + step && y > foot - drop && !(w !== null && w - y > 1.2 && !((waterAt(map, c.x, c.z) ?? -1e9) - foot > 0.9)) && !treeAt(map, x, z, 0.35) && !(map.houses && pushOut(map, x, z, y + 0.4, y + 1.8, 0.3)[0] !== x) && Math.max(Math.abs(x), Math.abs(z)) < map.half - 13 ? [x, y, z] : null; }
// where the rider is now
export function ride(map, s) {
  const c = map.cars[s.ride - 1]; s.hold = isHold(c, s.seat); if (s.hold) { const h = heading(c), S = Math.sin(h), C = Math.cos(h); [s.x, s.y, s.z] = standing(c, s); s.yaw = wrapAngle(h + s.ex); if (s.hang > 0) { s.vx = c.vx; s.vz = c.vz; s.vy = c.vy - s.ez; s.grounded = true; s.crouch = s.prone = s.aim = false; return; } s.vx = C * s.ey + S * s.ez; s.vz = C * s.ez - S * s.ey; s.vy = c.vy; s.grounded = true; s.crouch = s.prone = s.aim = false; return; }   // (on his feet: his speed is how he walks in it)
  // (at the roof gun he stands behind it, however it is turned; while he climbs in it stays ahead)
  const D = outside(s), roof = atRing(c, s.seat) && !s.act ? onRoof(c, s.aimYaw, s.aimPitch)[0] : 0, [x, y, z] = toWorld(c, D ? D.at : c.kind === 2 ? seatAt(c, s.seat) : roof ? round(seatsOf(c)[s.seat].at, roof, roofOf(c).ring[1]) : seatsOf(c)[s.seat].at); s.x = x; s.y = D ? y : y - HIPS; s.z = z; s.vx = c.vx; s.vy = c.vy; s.vz = c.vz; s.yaw = heading(c) + (D ? D.turn : c.kind === 2 && s.seat ? c.gy : roof || seatsOf(c)[s.seat].face || 0); s.grounded = true; s.crouch = s.prone = s.aim = false; }
// Out beside his door, or wherever there is room; false: nowhere
export function leave(map, s, always = false, bail = false) {
  if (map.cars[s.ride - 1].kind) return outOf(map, s, always); const c = map.cars[s.ride - 1], q = SEATS[s.seat], h = heading(c), D = s.act === OUT ? DOORSTEP[OUT] : null, side = hopping(s) ? Math.sign(s.ox) : 0; let out = null;
  let lateral = 0;
  if (bail) {
    const a = (Math.sign(q.door[0]) || 1) * (BOX.side + 0.9);
    for (const [x, z] of [[a, q.door[1]], [-a, q.door[1]], [a, -2], [-a, -2]]) {
      out = room(map, c, x, z, 0.45, Infinity);
      if (!out) continue;
      const [x0, y0, z0] = out;
      const [x1, z1] = besides(map, { y: Math.max(y0, c.y - CAR.cog) }, x0, z0, 1.8, 0.35);
      if (x0 === x1 && z0 === z1) {
        lateral = Math.sign(x);
        break;
      }
      out = null;
    }
  } else for (const [a, d] of [...(D ? [[D.at[0], D.at[2]]] : []), ...(side ? [[side * 1.9, q.door[1]], [side * 1.9, -2], [side * 1.9, -3.4]] : []), q.door, [-q.door[0], q.door[1]], SEATS[0].door, SEATS[1].door, [1.8, -2], [-1.8, -2], [0, -3.3], [0, 3.3]]) if ((out = room(map, c, a, d))) break;
  if (!out) { if (!always) return false; out = [c.x + Math.cos(h) * 1.8, 0, c.z - Math.sin(h) * 1.8]; out[1] = groundAt(map, out[0], out[2], 1e4); }
  c.seats[s.seat] = 0; s.ride = 0; s.seat = 0; s.act = s.actT = 0; s.ox = s.oz = 0; s.weapon = s.cool = s.heat = s.up = 0; [s.x, s.y, s.z] = out; s.vx = c.vx * 0.5; s.vz = c.vz * 0.5; s.vy = 0; s.grounded = true; s.yaw = h + (D ? D.turn : 0);
  if (bail) {
    const x = Math.cos(h) * lateral, z = -Math.sin(h) * lateral;
    const push = Math.max(0, 2 - (c.vx * x + c.vz * z));
    s.vx = c.vx + x * push;
    s.vz = c.vz + z * push;
    s.y = Math.max(s.y + 0.15, c.y - CAR.cog + 0.25);
    s.vy = Math.min(0, c.vy);
    s.grounded = false;
  }
  return true;
}

// Out of a helicopter: beside its cockpit; in the air he falls, and has his parachute (sky.js). Too low for that he waits
const FALLS = 9;
function outOf(map, s, always) {
  const c = map.cars[s.ride - 1]; if (c.kind === LIFT) return outOfLift(map, c, s, always); if (c.kind === BOAT) return overboard(map, c, s); if (c.kind === AMPHIB) return always || Math.hypot(c.vx, c.vz) < 9 || !((waterAt(map, c.x, c.z) ?? -1e9) - heightAt(map, c.x, c.z) < 1) ? overboard(map, c, s) : false; const h = heading(c), tank = c.kind === 2, all = seatsOf(c), q = all[s.seat], up = tank ? 0 : clear(map, c), high = up >= CHUTE || (always && up > FALLS);   // (too low for a parachute nobody gets out, unless he is thrown out)
  if (!always && !high && (up > 1.2 || Math.hypot(c.vx, c.vz) > (tank ? 9 : 4))) return false; let out = null;
  if (!high) for (const [a, d] of [q.door, [-q.door[0], q.door[1]], ...all.map((o) => o.door), ...(tank ? [[2.7, -2], [0, -4.6], [0, 4.7]] : [[3.2, 1.5], [-3.2, 1.5], [0, 6], [2, -4], [-2, -4]])]) if ((out = room(map, c, a, d, 1.6, 2.4))) break; if (!out && !high && !always) return false;
  const [x, y, z] = out || toWorld(c, [2.4, 1, q.door[1]]); c.seats[s.seat] = 0; Object.assign(s, { ride: 0, seat: 0, weapon: 0, act: 0, actT: 0, ox: 0, oz: 0, ey: 0, cool: 0, heat: 0, x, y, z, yaw: h, vx: c.vx * 0.9, vy: high ? c.vy - 1 : 0, vz: c.vz * 0.9, grounded: !high });
  if (high) Object.assign(s, { air: 2, up: 0, ex: 0, ey: up < CHUTE ? 1 : 0, ez: 0 }); else if (!out) s.y = groundAt(map, x, z, 1e4); return true;
}

// Out of a boat: onto the bank where there is one beside it, else into the water, also at speed. Out of the amphibious transport: over the
// ramp if it is down, each to a place of his own ahead of it, else over the side
function overboard(map, c, s) {
  const h = heading(c), S = Math.sin(h), C = Math.cos(h), q = seatsOf(c)[s.seat], ways = c.kind === BOAT ? [[0, 7.9], [1.6, 7.3], [-1.6, 7.3], q.door, [-q.door[0], q.door[1]], [2.75, 1.5], [-2.75, 1.5], [0, -7.5]] : [...(c.ramp > 0.5 ? [q.ashore || [0, 6.2], [0, 7], [1.2, 6.4], [-1.2, 6.4]] : []), q.door, [-q.door[0], q.door[1]], [2.4, -2.5], [-2.4, -2.5], [0, -5.8], [0, 5.8]], off = c.kind === BOAT ? q.door : ways[0]; let out = null; if (Math.hypot(c.vx, c.vz) < 4) for (const [a, d] of ways) { const x = c.x + C * a + S * d, z = c.z - S * a + C * d, w = waterAt(map, x, z); if (w !== null && w - heightAt(map, x, z) > 0.9) continue; if ((out = room(map, c, a, d, 2.2, 1.4))) break; }
  const [x, y, z] = out || [c.x + C * off[0] + S * off[1], 0, c.z - S * off[0] + C * off[1]], w = waterAt(map, x, z) ?? -1e9, g = groundAt(map, x, z, c.y + 1), wet = !out && w - g > LINE; c.seats[s.seat] = 0;
  Object.assign(s, { ride: 0, seat: 0, weapon: 0, act: 0, actT: 0, ox: 0, oz: 0, ey: 0, cool: 0, heat: 0, up: 0, x, y: out ? y : wet ? w - LINE : g, z, yaw: h, vx: c.vx * 0.8, vy: 0, vz: c.vz * 0.8, grounded: !wet }); if (wet) swims(s); return true;
}

// Out of the transport helicopter: from the hold where he stands, over the ramp or by a side door; the pilot by his door on the ground,
// in the air back into the hold; a gunner always back into the hold. always: the helicopter is lost, and whoever sits in it is out at once
function outOfLift(map, c, s, always) {
  if (s.hang > 0) return offRope(map, c, s); const h = heading(c), S = Math.sin(h), C = Math.cos(h), up = clear(map, c); if (!always && !s.hold) { if (s.seat || up > 1.2 || Math.hypot(c.vx, c.vz) > 4) { shift(map, c, s, CREW); ride(map, s); return false; } }
  let out = null; if (up < STEP && !s.hold) for (const [a, d] of [LIFT_SEATS[s.seat].door, ...LIFT_SEATS.slice(0, 3).map((q) => q.door), [2.6, 0], [-2.6, 0], [0, 9], [0, HOLD.edge - 1.6]]) if ((out = room(map, c, a, d, 1.6, 2.4))) break; if (!out && !s.hold && !always) return false;
  // (how high he is when he leaves decides whether he has a parachute: ey 1 says he has none, sky.js)
  const over = !out && up >= STEP, side = s.hold && Math.abs(s.ox) > SIDE.sill + 0.1 ? Math.sign(s.ox) : 0, [x, y, z] = out || (side ? toWorld(c, [side * 2, HOLD.floor, s.oz]) : s.hold ? toWorld(c, [s.ox, floorAt(c, HOLD.edge), HOLD.edge - 0.4]) : toWorld(c, [2.4, 1, 1])), walked = s.hold && !always ? 1 : 0, w = [C * s.ey + S * s.ez, C * s.ez - S * s.ey];
  c.seats[s.seat] = 0; Object.assign(s, { ride: 0, seat: 0, hold: false, weapon: 0, act: 0, actT: 0, ox: 0, oz: 0, ex: 0, ey: over && up < CHUTE ? 1 : 0, ez: 0, up: 0, cool: 0, heat: 0, x, y, z, yaw: walked ? s.yaw : h, vx: c.vx * 0.96 + w[0] * walked, vz: c.vz * 0.96 + w[1] * walked, vy: over ? c.vy - 0.5 : 0, grounded: !over }); if (over) s.air = 2; else s.y = Math.max(groundAt(map, x, z, y + 1), out ? -1e9 : y - 0.6); return true;
}
// off the rope: onto the ground, or down through the air (with a parachute if it is high enough)
function offRope(map, c, s) {
  const [x, y, z] = standing(c, s), gap = ropeGap(map, c, s), land = gap < 0.4, v = s.ez, gun = land && !s.act ? s.weapon : 0; c.hung = (c.hung || 0) & ~(1 << ropeOf(s)); c.seats[s.seat] = 0;
  Object.assign(s, { ride: 0, seat: 0, hold: false, hang: 0, weapon: gun, next: 0, act: 0, actT: 0, ox: 0, oz: 0, ex: 0, ey: !land && gap < CHUTE ? 1 : 0, ez: 0, up: 0, cool: 0, heat: 0, x, y: y - (land ? gap : 0), z, vx: c.vx * (land ? 0.4 : 0.96), vz: c.vz * (land ? 0.4 : 0.96), vy: land ? 0 : c.vy - v, grounded: land, air: land ? 0 : 2 }); return true;
}
// walked up the ramp: he is aboard (sim.js asks this for whoever is on his feet near one)
export function upRamp(map, s) {
  for (let i = 0; i < map.cars.length; i++) { const c = map.cars[i]; if (c.kind !== LIFT) continue; const place = holdSeat(map,c,s), at = climbs(c, s, place); if (!at || (s.team && c.seats.some((id) => id && id !== s.id && map.teamOf?.(id) !== s.team))) continue; const face = wrapAngle(s.yaw - heading(c)), v = [s.vx, s.vz], h = heading(c); if (!makeRoom(map,c,s,place)) continue; s.seat = place; c.seats[s.seat] = s.id; s.ride = i + 1; s.weapon = 0; s.up = s.cool = s.heat = 0; settleIn(c, s, at); s.ex = face; s.ey = v[0] * Math.cos(h) - v[1] * Math.sin(h); s.ez = v[0] * Math.sin(h) + v[1] * Math.cos(h); ride(map, s); return true; } return false;
}

// thrown by a blast at (x, y, z): away and up, turning as it goes. push: kg m/s
export function shove(map, c, x, y, z, push) {
  const dx = c.x - x, dy = c.y + 0.8 - y, dz = c.z - z, l = Math.hypot(dx, dy, dz) || 1, v = push / massOf(c); c.still = 0; if (c.kind === 2) return jolt(c, x, y, z, v); if (c.kind === BOAT) return rock(c, x, y, z, v); if (c.kind === AMPHIB) return heave(c, x, y, z, v); if (c.kind) return buffet(map, c, x, y, z, v); c.vx += dx / l * v; c.vy += Math.max(0.35, dy / l) * v; c.vz += dz / l * v; c.wx += dz / l * v * 0.35; c.wz -= dx / l * v * 0.35;
}
// ---- where they stand when the match begins ----
export function parked(map) {
  const { x, z } = map.meta.spawn, out = [], level = (a, b) => { const y = heightAt(map, a, b); if (treeAt(map, a, b, 4) || Math.max(Math.abs(a), Math.abs(b)) > map.half - 30) return false; if (map.houses?.list.some((h) => { const [u, v] = toHouse(h, a, b); return Math.abs(u) < h.w * M.cell / 2 + 5 && Math.abs(v) < h.d * M.cell / 2 + 5; })) return false; for (const [p, q] of [[0, 3], [0, -3], [3, 0], [-3, 0], [0, 0]]) { const w = waterAt(map, a + p, b + q); if ((w !== null && w > y - 0.3) || Math.abs(heightAt(map, a + p, b + q) - y) > 0.8) return false; } return !out.some((c) => Math.hypot(c.x - a, c.z - b) < 7); };
  for (const [a, b, yaw] of [[17, -4, 0], [-17, -4, 0], [150, 190, 2], [-190, -150, 1]]) for (let r = 0, done = false; r < 80 && !done; r += 3) for (let k = 0; k < 8 && !done; k++) { const X = Math.round(x + a + Math.sin(k * 0.7854) * r), Z = Math.round(z + b + Math.cos(k * 0.7854) * r); if (level(X, Z)) { out.push(newCar(map, X, Z, yaw)); done = true; } }
  return out;
}

// ---- as it is told to everyone (protocol.js) ----
const near64 = (v) => Math.round(v * 64) / 64, nearQ = (v) => Math.round(v * 32767) / 32767;
export const asTold = (c) => boxOf({ kind: c.kind, hp: c.hp, gy: c.gy, radar: c.radar, ramp: c.ramp === undefined ? 0 : Math.round(c.ramp * 255) / 255, slid: c.slid === undefined ? 0 : Math.round(c.slid * 127) / 127, tyres: c.tyres, x: near64(c.x), y: near64(c.y), z: near64(c.z), qx: nearQ(c.qx), qy: nearQ(c.qy), qz: nearQ(c.qz), qw: nearQ(c.qw) });
const restOf = (c, i, m) => c.y + m[1] * CAR.wheels[i][0] + m[4] * (CAR.wheels[i][1] - CAR.cog) + m[7] * CAR.wheels[i][2];
export function travels(c) { if (c.kind) return [0, 0, 0, 0]; axes(c, T); return CAR.wheels.map((_, i) => clamp((c[`h${i}`] - restOf(c, i, T)) / Math.max(0.3, T[4]), -CAR.droop, CAR.bump)); }
// What was told, made ready for drive(): good enough to begin with, until the server's exact numbers come
export function fromTold(c) { if (c.kind) { c.wx = c.wy = c.wz = 0; if (c.kind === AMPHIB) c.sea = 0; if (c.kind === 2 || c.kind === BOAT || c.kind === AMPHIB) c.still = 0; else c.load = 0; c.hit = 0; c.home = { x: c.x, z: c.z, yaw: heading(c) }; if (c.kind === LIFT) c.band = -1; c.box = boxOf(c); return c; } axes(c, T); const f = T[6] * c.vx + T[7] * c.vy + T[8] * c.vz; for (let i = 0; i < 4; i++) { c[`h${i}`] = restOf(c, i, T) + c.travel[i] * T[4]; c[`u${i}`] = c.vy; c[`o${i}`] = f / CAR.r; } c.wx = c.wy = c.wz = 0; c.still = 0; c.hit = 0; c.load = [1, 1, 1, 1]; c.home = { x: c.x, z: c.z, yaw: heading(c) }; c.box = boxOf(c); return c; }
