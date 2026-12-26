// The Engineer's sentry gun (`gadget` in classes.js): put down with one press, it turns to whoever of the other side comes near
// on foot and shoots by itself. Against people only. The server aims and fires it (server/sentry.js); where one can stand, what
// it is made of for bullets and feet, and how its bullets leave it is the same for everyone, here.
import { clamp } from '../fieldkit/core/math.js';
import { TICK_RATE, groundAt } from './sim.js';
import { meet } from './bullets.js';
import { GUNS, scatter } from './weapons.js';
import { waterAt } from './terrain.js';

// reach: how far it sees (m); hp; rounds: it is empty after so many; lasts, wait: seconds until it folds up, and until he can put down
// the next; turn, tilt: radians a second, and how far up and down it can look; locks: ticks on someone before it fires; soft: what of
// a bullet's damage it takes, being metal
export const SENTRY = { gun: 13, reach: 42, hp: 100, rounds: 160, lasts: 90, wait: 35, turn: 2.8, tilt: 0.75, locks: 26, soft: 0.45, radius: 0.3, tall: 1.02, eye: 0.86 };
export const sentryWait = () => SENTRY.wait * TICK_RATE;
const AT = [1.4, 1.15, 0.95], R = SENTRY.radius;
// where he would put it now, or null: a step ahead, on ground that is nearly level, with nothing in the way
export function sentryOf(map, s) {
  const S = Math.sin(s.aimYaw), C = Math.cos(s.aimYaw); for (const d of AT) {
    const x = Math.fround(s.x + S * d), z = Math.fround(s.z + C * d), y = Math.fround(groundAt(map, x, z, s.y)), w = waterAt(map, x, z); if (Math.abs(y - s.y) > 0.75 || (w !== null && w > y + 0.25) || Math.max(Math.abs(x), Math.abs(z)) > map.half - 12) continue;
    if ([[R, 0], [-R, 0], [0, R], [0, -R]].some(([a, b]) => Math.abs(groundAt(map, x + a, z + b, y + 0.3) - y) > 0.24) || meet(map, s.x, s.y + 0.9, s.z, x, y + 0.75, z)) continue;
    if ([[0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]].some(([a, b]) => { const m = meet(map, x, y + 0.75, z, x + a, y + 0.75, z + b); return m && m.what !== 'land'; }) || map.sentries?.some((q) => Math.hypot(q.x - x, q.z - z) < 0.8 && Math.abs(q.y - y) < 1.2)) continue;
    return { sentry: true, x, y, z, yaw: s.aimYaw };
  } return null;
}
// a standing circle of radius r moved out of them
export function besideSentries(map, x, z, y, r) { for (const q of map.sentries) { const dx = x - q.x, dz = z - q.z, d = Math.hypot(dx, dz), l = R + r; if (d >= l || Math.abs(y - q.y) > 0.9) continue; if (d < 0.01) x += l; else { x = q.x + dx / d * l; z = q.z + dz / d * l; } } return [x, z]; }
// where the way from a (d: how far it goes) enters one, as `meet` gives it. From inside nothing is met: its own bullets begin there
export function sentryHit(map, ax, ay, az, dx, dy, dz) {
  let best = null; for (const q of map.sentries) {
    const x = ax - q.x, z = az - q.z, a = dx * dx + dz * dz, b = x * dx + z * dz, c = x * x + z * z - R * R; if (c <= 0 || a < 1e-9 || b >= 0) continue; const D = b * b - a * c; if (D < 0) continue; const t = (-b - Math.sqrt(D)) / a; if (t > 1 || t < 0 || (best && t >= best.t)) continue; const y = ay + dy * t; if (y < q.y || y > q.y + SENTRY.tall) continue;
    best = { t, x: ax + dx * t, y, z: az + dz * t, nx: (x + dx * t) / R, ny: 0, nz: (z + dz * t) / R, what: 'metal', sentry: q };
  } return best;
}
// bullet n of one that looks along yaw and pitch
export function sentryBullet(q, n) {
  const g = GUNS[SENTRY.gun], [a, b] = scatter(n + q.id * 97, g.aimed * Math.PI / 180), p = q.pitch + b, yaw = q.yaw + a / Math.max(0.2, Math.cos(p)), c = Math.cos(p);
  return { x: q.x, y: q.y + SENTRY.eye, z: q.z, vx: Math.sin(yaw) * c * g.speed, vy: Math.sin(p) * g.speed, vz: Math.cos(yaw) * c * g.speed, t: 0, gone: 0, gun: SENTRY.gun, met: null };
}
// on the wire. up: it has someone in its sights; low: seconds left, or rounds, are few
const ANG = 65536 / (Math.PI * 2);
export function writeSentries(w, list = []) { w.u8(list.length); for (const q of list) w.u8(q.id).u8(q.by.id).u8(q.team | (q.foe ? 4 : 0) | (q.low ? 8 : 0)).pos(q.x).pos(q.y).pos(q.z).u16(Math.round(q.yaw * ANG) & 65535).i8(clamp(q.pitch, -1, 1) * 127).u8(Math.ceil(q.hp)).u8(q.shots & 255).u8(Math.ceil(q.left / SENTRY.rounds * 100)); return w; }
export function readSentries(r) { const out = []; for (let n = r.u8(); n > 0; n--) { const id = r.u8(), by = r.u8(), f = r.u8(); out.push({ id, by, team: f & 3, up: !!(f & 4), low: !!(f & 8), x: r.pos(), y: r.pos(), z: r.pos(), yaw: r.u16() / ANG, pitch: r.i8() / 127, hp: r.u8(), shots: r.u8(), left: r.u8() }); } return out; }
