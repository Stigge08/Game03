// Where bullets start, how they fly and what they meet: the land, water, trunks, cars, houses, the course's fixtures and soldiers. The server
// decides hits with this; the browser draws the same flight without waiting for it.
import { CLIMBS, below } from './swim.js';
import { sentryHit } from './sentry.js';
import { clamp } from '../fieldkit/core/math.js';
import { SOLID, topAt } from './course.js';
import { heightAt, waterAt } from './terrain.js';
import { CLIPS, ID } from './clips.js';
import { trunkHit } from './trees.js';
import { houseHit } from './houses.js';
import { slopes } from './prone.js';
import { carHit, outside, shellHit } from './car.js';
import { NOSE, PODS, muzzle } from './heli.js';
import { KIND as LIFT, muzzle as doorMuzzle } from './transport.js';
import { CANNON, HATCH, breech, muzzle as tankMuzzle } from './tank.js';
import { muzzle as roofMuzzle } from './roofgun.js';
import { KIND as AMPHIB } from './amphib.js';
import { KIND as BOAT, TWIN, muzzle as twinMuzzle, trunnion } from './boat.js';
import { GUNS, gunId, gunOf, scatter, secondsIn, spreadOf } from './weapons.js';

export const GRAVITY = 9.81, LIFE = 2.5;

// The view's line passes over the right shoulder, and a bullet starts on it: it goes exactly where the crosshair points,
// at any distance. (Drawn from the barrel: render/fight.js.)
export const shoulder = (s) => [s.x - Math.cos(s.aimYaw) * s.side, s.y + s.eye, s.z + Math.sin(s.aimYaw) * s.side];
export function bulletOf(map, s, n, aimed) {
  if (s.ride && (s.weapon === PODS || s.weapon === NOSE || s.weapon === CANNON || s.weapon === HATCH || s.weapon === TWIN)) return crewBullet(map, s, n); const g = gunOf(s), [a, b] = scatter(n, spreadOf(g, s, aimed)), yaw = s.aimYaw + a / Math.max(0.2, Math.cos(s.aimPitch)), p = s.aimPitch + b, [x, y, z] = shoulder(s), c = Math.cos(p);
  const o = { x, y, z, vx: Math.sin(yaw) * c * g.speed, vy: Math.sin(p) * g.speed, vz: Math.cos(yaw) * c * g.speed, t: 0, gone: 0, gun: gunId(s), met: null };
  o.met = meet(map, s.x, y, s.z, x, y, z, g.blast !== undefined);   // (with the shoulder inside a wall it goes no further)
  if (o.met?.car) { const m = o.met; o.x = m.x + m.nx * 0.03; o.y = m.y + m.ny * 0.03; o.z = m.z + m.nz * 0.03; o.met = null; } return o;   // (beside a car a rocket leaves along its side)
}
// from a helicopter: along the gunner's own view, or from a pod to where the nose points; with the helicopter's speed
function crewBullet(map, s, n) {
  const c = map.cars?.[s.ride - 1], g = gunOf(s); if (!c) return null; const [a, b] = scatter(n, spreadOf({ ...g, moving: 0 }, s, true)), tank = c.kind === 2, [x, y, z, yaw, pitch] = (tank ? tankMuzzle : c.kind === BOAT ? (s.weapon === TWIN ? twinMuzzle : roofMuzzle) : c.kind === LIFT ? doorMuzzle : c.kind === AMPHIB ? roofMuzzle : c.kind ? muzzle : roofMuzzle)(c, s, n), Y = yaw + a, p = pitch + b, k = Math.cos(p);
  return { x, y, z, vx: Math.sin(Y) * k * g.speed + c.vx, vy: Math.sin(p) * g.speed + c.vy, vz: Math.cos(Y) * k * g.speed + c.vz, t: 0, gone: 0, gun: gunId(s), met: (tank && s.weapon === CANNON) || s.weapon === TWIN ? blocked(map, c, x, y, z) : null };
}
// (its long barrel in a wall or a bank: the shell goes off there)
function blocked(map, c, x, y, z) { const [a, b, d] = (c.kind === BOAT ? trunnion : breech)(c), own = map.cars; map.cars = own.filter((o) => o !== c); const m = meet(map, a, b, d, x, y, z, true); map.cars = own; return m; }
// One step of flight. Moves b and returns what it met first, or null: { t (0..1 of the step), x, y, z, nx, ny, nz, what }
export function fly(map, b, dt) {
  const v = Math.hypot(b.vx, b.vy, b.vz), k = Math.exp(-GUNS[b.gun].drag * v * dt), ox = b.x, oy = b.y, oz = b.z;
  b.vx *= k; b.vz *= k; b.vy = b.vy * k - GRAVITY * (GUNS[b.gun].falls ?? 1) * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.t += dt;
  const met = meet(map, ox, oy, oz, b.x, b.y, b.z, GUNS[b.gun].blast !== undefined); b.gone += Math.hypot(b.x - ox, b.y - oy, b.z - oz) * (met ? met.t : 1); return met;
}
export const lost = (map, b) => b.t > (GUNS[b.gun].life || LIFE) || Math.abs(b.x) > map.half || Math.abs(b.z) > map.half;

// what something that went off here struck: the nearest surface within `far` metres, as meet gives it, or null in the open
const ROUND = [[0, -1, 0], [0, 1, 0]]; for (let i = 0; i < 8; i++) for (const y of i % 2 ? [0] : [0, -0.6, 0.6]) { const c = Math.sqrt(1 - y * y); ROUND.push([Math.sin(i * Math.PI / 4) * c, y, Math.cos(i * Math.PI / 4) * c]); }
export function struck(map, x, y, z, far = 0.6) { let best = null; for (const [a, b, c] of ROUND) { const m = meet(map, x, y, z, x + a * far, y + b * far, z + c * far, true); if (m && m.what !== 'water' && (!best || m.t < best.t)) best = m; } return best; }

const glass = (p) => p.glass;   // (the windows of a hangar ship: they hold people back, and nothing else)
// the first thing between two points. whole: for what bursts or bounces, a car's windows are as closed as its doors
export function meet(map, ax, ay, az, bx, by, bz, whole = false) {
  const dx = bx - ax, dy = by - ay, dz = bz - az, len = Math.hypot(dx, dy, dz); let best = fixture(map, ax, ay, az, dx, dy, dz, len); const trunk = trunkHit(map, ax, ay, az, dx, dy, dz); if (trunk && (!best || trunk.t < best.t)) best = trunk; if (map.cars) { const car = (whole ? shellHit : carHit)(map, ax, ay, az, dx, dy, dz); if (car && (!best || car.t < best.t)) best = car; }
  if (map.sentries?.length) { const q = sentryHit(map, ax, ay, az, dx, dy, dz); if (q && (!best || q.t < best.t)) best = q; }
  if (map.houses) { const wall = houseHit(map, ax, ay, az, dx, dy, dz, glass); if (wall && (!best || wall.t < best.t)) best = wall; }
  const n = Math.max(1, Math.ceil(len / 1.5)); let t0 = 0;
  for (let i = 1; i <= n; i++) {
    const t = i / n; if (best && t0 > best.t) break; const x = ax + dx * t, z = az + dz * t, y = ay + dy * t, w = waterAt(map, x, z), h = heightAt(map, x, z), wet = w !== null && w > h && y < w;
    if (y < h || wet) {
      let lo = t0, hi = t; for (let k = 0; k < 9; k++) { const m = (lo + hi) / 2, px = ax + dx * m, pz = az + dz * m, py = ay + dy * m, pw = waterAt(map, px, pz), ph = heightAt(map, px, pz); if (py < ph || (pw !== null && pw > ph && py < pw)) hi = m; else lo = m; }
      if (!best || hi < best.t) { const px = ax + dx * hi, pz = az + dz * hi, py = ay + dy * hi, ph = heightAt(map, px, pz), water = py > ph + 0.04, e = 0.5, gx = (heightAt(map, px + e, pz) - heightAt(map, px - e, pz)) / (2 * e), gz = (heightAt(map, px, pz + e) - heightAt(map, px, pz - e)) / (2 * e), l = Math.hypot(gx, 1, gz); best = { t: hi, x: px, y: py, z: pz, nx: water ? 0 : -gx / l, ny: water ? 1 : 1 / l, nz: water ? 0 : -gz / l, what: water ? 'water' : 'land' }; }
      break;
    }
    t0 = t;
  }
  return best;
}
function fixture(map, ax, ay, az, dx, dy, dz, len) {
  const c = map.meta.course; if (!c) return null; const x = ax - c.x, y = ay - c.y, z = az - c.z; if (Math.max(x, x + dx) < -12 || Math.min(x, x + dx) > 12 || Math.max(z, z + dz) < -2 || Math.min(z, z + dz) > 20) return null; let best = null;
  for (const f of SOLID) {
    let t0 = 0, t1 = 1, axis = 1, sign = 1, out = false;
    for (const [o, d, lo, hi, a] of [[x, dx, f.x0, f.x1, 0], [y, dy, f.y0, Math.max(f.h0, f.h1), 1], [z, dz, f.z0, f.z1, 2]]) {
      if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) { out = true; break; } continue; }
      let p = (lo - o) / d, q = (hi - o) / d; if (p > q) [p, q] = [q, p]; if (p > t0) { t0 = p; axis = a; sign = -Math.sign(d); } if (q < t1) t1 = q; if (t0 > t1) { out = true; break; }
    }
    if (out || (best && t0 >= best.t)) continue;
    if (f.h0 !== f.h1) { let ok = false; for (const e = 0.04 / Math.max(len, 0.04); t0 <= t1; t0 += e) if (y + dy * t0 <= topAt(f, clamp(z + dz * t0, f.z0, f.z1))) { ok = true; break; } if (!ok || (best && t0 >= best.t)) continue; axis = 1; sign = 1; }
    best = { t: t0, x: ax + dx * t0, y: ay + dy * t0, z: az + dz * t0, nx: axis === 0 ? sign : 0, ny: axis === 1 ? sign : 0, nz: axis === 2 ? sign : 0, what: 'solid' };
  }
  return best;
}

// ---- soldiers ----
// What of a body can be hit, by stance: rounded bars from one point to another (metres ahead, up, left of the feet), as
// measured on the drawn skeleton. [part, ahead, up, left, ahead, up, left, thickness]
const BODY = {
  stand: [['head', 0.2, 1.74, -0.28, 0.17, 1.66, -0.26, 0.13], ['body', 0.03, 1.4, -0.12, 0, 0.98, -0.06, 0.23], ['legs', 0.03, 0.85, -0.02, 0.05, 0.12, 0.02, 0.21]],
  walk: [['head', 0.2, 1.73, -0.18, 0.17, 1.65, -0.17, 0.13], ['body', 0.04, 1.38, -0.04, 0, 0.96, 0, 0.23], ['legs', 0.1, 0.78, 0, 0.02, 0.12, 0, 0.22]],
  run: [['head', 0.33, 1.64, -0.09, 0.3, 1.55, -0.08, 0.13], ['body', 0.12, 1.28, 0, 0, 0.88, 0, 0.23], ['legs', 0.1, 0.75, 0, 0, 0.14, 0, 0.22]],
  crouch: [['head', 0.26, 1.21, -0.07, 0.11, 1.22, -0.2, 0.13], ['body', 0.03, 0.97, 0, -0.1, 0.58, 0, 0.23], ['legs', 0.22, 0.48, 0, 0, 0.14, 0, 0.27]],
  down: [['head', 1.84, 0.3, 0, 1.75, 0.31, 0, 0.13], ['body', 1.46, 0.26, 0, 1.03, 0.2, 0, 0.21], ['legs', 0.95, 0.2, 0, 0.12, 0.2, 0, 0.2]],
  prop: [['head', -0.65, 0.64, 0, -0.6, 0.56, 0, 0.13], ['body', -0.46, 0.38, 0, -0.03, 0.2, 0, 0.2], ['legs', 0.08, 0.2, 0.08, 0.85, 0.14, 0.3, 0.17], ['legs', 0.08, 0.25, -0.12, 0.28, 0.44, -0.24, 0.13], ['legs', 0.28, 0.44, -0.24, 0.53, 0.12, -0.29, 0.1]],   // (on an elbow, one knee up)
  sidearm: [['head', -0.54, 0.73, 0.07, -0.49, 0.65, 0.07, 0.13], ['body', -0.46, 0.38, 0, -0.03, 0.2, 0, 0.2], ['legs', 0.08, 0.2, 0.08, 0.85, 0.14, 0.3, 0.17], ['legs', 0.08, 0.25, -0.12, 0.28, 0.44, -0.24, 0.13], ['legs', 0.28, 0.44, -0.24, 0.53, 0.12, -0.29, 0.1]],   // (the same with his pistol out: he looks along it)
  kneel: [['head', 0.53, 1.09, -0.02, 0.49, 1, -0.02, 0.13], ['body', 0.33, 0.84, -0.02, 0.05, 0.54, -0.02, 0.23], ['legs', 0.02, 0.4, 0, 0.18, 0.16, -0.05, 0.27]],
  rise: [['head', 0.24, 1.07, 0.33, 0.2, 0.98, 0.31, 0.13], ['body', -0.06, 0.74, 0.12, -0.07, 0.48, 0.08, 0.22], ['legs', 0.17, 0.68, 0.4, 0.2, 0.24, 0.32, 0.12], ['legs', 0.34, 0.54, -0.17, 0.37, 0.12, -0.21, 0.12]],   // (getting up, half way from the ground to one knee)
  ride: [['head', 0.02, 1.3, 0, 0, 1.2, 0, 0.13], ['body', -0.03, 0.95, 0, 0.02, 0.6, 0, 0.21], ['legs', 0.05, 0.5, 0, 0.5, 0.42, 0, 0.19]],
};
// Lying with the rifle (measured likewise, forward of the hips; the ground's slope is put under it below)
BODY.prone = [['head', 0.72, 0.5, -0.29, 0.6, 0.45, -0.28, 0.13], ['body', 0.45, 0.33, -0.2, 0, 0.2, 0, 0.2], ['legs', -0.08, 0.18, 0.06, -0.76, 0.12, 0.5, 0.12], ['legs', -0.08, 0.18, -0.06, -0.93, 0.12, 0, 0.12]];
// In the water: afloat, only what is over the surface can be hit (the water stops the rest); under it he lies flat, a metre over where his feet would be
BODY.floats = [['head', 0.3, 1.52, 0, 0.24, 1.44, 0, 0.13], ['body', 0.12, 1.22, 0, -0.3, 1, 0, 0.23], ['legs', -0.4, 0.95, 0, -1, 0.7, 0, 0.2]];
BODY.under = [['head', 0.75, 1.05, 0, 0.66, 1.03, 0, 0.13], ['body', 0.45, 1, 0, 0, 1, 0, 0.23], ['legs', -0.1, 1, 0, -0.9, 0.95, 0, 0.19]];
const lies = (s) => !!s.prone && !(s.act === ID.crouch_to_prone && s.actT < 50) && !(s.act === ID.prone_to_crouch && s.actT > 25);
const LEVEL = [0, 0], FALLEN = Math.round(CLIPS[ID.downed - 1].marks.downed_ground * 45);   // (lying from about here on, in ticks)
// down on one knee to help someone up: on the way down, there, and on the way up again
const KNEELS = { [ID.revive_other_enter]: [0.35, 1e9], [ID.revive_other_loop]: [-1, 1e9], [ID.revive_other_exit]: [-1, 0.5] };   // (seconds of the clip)
export const kneels = (s) => { const k = KNEELS[s.act]; return !!k && s.actT > k[0] * 60 && s.actT < k[1] * 60; };
const RISES = (t) => (t < 0.45 ? 'prop' : t < 0.95 ? 'rise' : t < 1.65 ? 'kneel' : 'stand');   // (getting up)
const stance = (s) => (s.swim === CLIMBS ? 'stand' : s.swim ? (below(s) ? 'under' : 'floats') : s.hang > 0 || s.grap > 3 ? 'stand' : s.ride && !outside(s) ? 'ride' : s.act === ID.downed ? (s.actT > FALLEN ? 'down' : 'stand') : s.act === ID.downed_recover || s.act === ID.downed_wave ? (s.weapon === 2 ? 'sidearm' : 'prop') : s.act === ID.downed_get_up ? RISES(secondsIn(s)) : lies(s) ? 'prone' : kneels(s) ? 'kneel' : s.crouch ? 'crouch' : Math.hypot(s.vx, s.vz) > 2.5 ? 'run' : Math.hypot(s.vx, s.vz) > 0.4 ? 'walk' : 'stand');
// Where the way from a to b enters soldier s: { t, part, arm (-1 right, 1 left, 0) } or null
export function strike(s, ax, ay, az, bx, by, bz, map = null) {
  const dx = bx - ax, dy = by - ay, dz = bz - az, l2 = dx * dx + dy * dy + dz * dz || 1e-9, m = clamp(((s.x - ax) * dx + (s.y + 0.9 - ay) * dy + (s.z - az) * dz) / l2, 0, 1);
  if ((ax + dx * m - s.x) ** 2 + (ay + dy * m - s.y - 0.9) ** 2 + (az + dz * m - s.z) ** 2 > 5) return null;
  const sy = Math.sin(s.yaw), cy = Math.cos(s.yaw), len = Math.sqrt(l2), as = stance(s), [rise, cant] = as === 'prone' && map ? slopes(map, s) : LEVEL; let best = null;
  for (const [part, f0, u0, l0, f1, u1, l1, r] of BODY[as]) {
    const px = s.x + sy * f0 + cy * l0, py = s.y + u0 + rise * f0 + cant * l0, pz = s.z + cy * f0 - sy * l0, ex = sy * (f1 - f0) + cy * (l1 - l0), ey = u1 - u0 + rise * (f1 - f0) + cant * (l1 - l0), ez = cy * (f1 - f0) - sy * (l1 - l0), rx = ax - px, ry = ay - py, rz = az - pz;
    // the nearest points of the two lines
    const e = ex * ex + ey * ey + ez * ez, b = dx * ex + dy * ey + dz * ez, c = dx * rx + dy * ry + dz * rz, f = ex * rx + ey * ry + ez * rz, den = l2 * e - b * b; let t = den > 1e-9 ? clamp((b * f - c * e) / den, 0, 1) : 0, u = (b * t + f) / e; if (u < 0) { u = 0; t = clamp(-c / l2, 0, 1); } else if (u > 1) { u = 1; t = clamp((b - c) / l2, 0, 1); }
    const qx = ax + dx * t - px - ex * u, qy = ay + dy * t - py - ey * u, qz = az + dz * t - pz - ez * u, d2 = qx * qx + qy * qy + qz * qz; if (d2 > r * r) continue;
    const at = Math.max(0, t - Math.sqrt(r * r - d2) / len); if (!best || at < best.t) { const side = qx * cy - qz * sy; best = { t: at, part, arm: part === 'body' && Math.abs(side) > 0.15 ? Math.sign(side) : 0 }; }
  }
  return best;
}
