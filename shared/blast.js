// What explodes: grenades on their way, and what a blast does to those near it. The server decides; browsers fly the
// same grenade to draw it, and are told where it goes off.
import { clamp } from '../fieldkit/core/math.js';
import { MOVE, isDown } from './sim.js';
import { GRAVITY, meet } from './bullets.js';

// by number, as they are sent. reach: metres it hurts within; core: full damage this close; damage: of 100; car: of a
// car's 100, right beside it; tank: of a tank's, from the front (tank.js, weak); push: what it does to trunks and cars there (kg m/s, trees.js toBreak); fells: the same for trunks alone, if it differs; breaks: what it does to a house, and within how many metres (server/ruins.js); wide: how big it looks;
// heat, lights: how far a fire it starts can go, and how often it starts one on dry ground (fire.js)
// Shared payloads keep launcher and thrown grenades in step, likewise both explosive packs.
const grenade = { reach: 7.4, core: 2, damage: 125, car: 25, tank: 4, push: 32000, fells: 95000, breaks: [40, 1.2], wide: 1.25, heat: 4, lights: 0.4, lift: 3 };
const pack = { reach: 6, core: 1.8, damage: 140, car: 130, tank: 55, push: 90000, breaks: [190, 3], wide: 1.4, heat: 4, lights: 0.3 };
export const BLASTS = [
  { name: 'rocket', reach: 7.5, core: 1.6, damage: 135, car: 58, tank: 22, push: 95000, breaks: [84, 2.3], wide: 1.25, heat: 6, lights: 0.9 },
  { name: 'grenade', ...grenade },
  { name: 'car', reach: 8, core: 2.4, damage: 120, car: 30, tank: 8, push: 60000, breaks: [95, 3], wide: 1.9, heat: 8, lights: 1 },
  { name: 'light shell', reach: 8.5, core: 2, damage: 125, car: 45, tank: 18, push: 70000, breaks: [110, 3], wide: 1.3, heat: 3, lights: 0.03 },
  { name: 'heavy shell', reach: 15, core: 4, damage: 190, car: 110, tank: 60, push: 240000, breaks: [250, 5], wide: 2.3, heat: 4, lights: 0.06 },
  { name: 'launched grenade', ...grenade },
  { name: 'pod rocket', reach: 5.5, core: 1.2, damage: 95, car: 24, tank: 9, push: 30000, breaks: [46, 1.6], wide: 0.95, heat: 3, lights: 0.12 },
  { name: 'sentry gun', reach: 2.2, core: 0.4, damage: 18, car: 0, tank: 0, push: 400, wide: 0.35 },   // (one shot to pieces: more to see than to fear)
  { name: 'tank shell', reach: 7.5, core: 1.8, damage: 150, car: 200, tank: 30, push: 150000, breaks: [165, 3], wide: 1.45, heat: 4, lights: 0.25 },
  { name: 'charge', ...pack },
  { name: 'proximity bomb', ...pack },
  { name: 'fuel', reach: 25, core: 8, damage: 300, car: 480, tank: 75, push: 300000, breaks: [320, 9], wide: 4, heat: 9, lights: 0.8 },   // (a whole depot of a military base, fuel.js)
  { name: 'barrels', reach: 8.5, core: 2.4, damage: 130, car: 80, tank: 14, push: 70000, breaks: [70, 2.6], wide: 1.45, heat: 5, lights: 0.4 },   // (red ones: server/barrels.js)
];
export const BOOM = { rocket: 0, grenade: 1, car: 2, light: 3, heavy: 4, launched: 5, pod: 6, sentry: 7, shell: 8, charge: 9, near: 10, fuel: 11, barrel: 12 };
export const FUSE = 3.2, THROW = 16.5;
// Give a little warning outside the damage radius, including for airborne throws.
export const WARN_RANGE = BLASTS[BOOM.grenade].reach + 1.6;
export function nearGrenade(s,g) {
  if (g.smoke) return false;
  const dy = Math.max(0, Math.abs(g.y-s.y-.85)-.85);
  return g.t < FUSE && (g.x-s.x)**2 + (g.z-s.z)**2 + dy*dy < WARN_RANGE**2;
}
const R = 0.045, REST = { vx: 0, vy: 0, vz: 0 };

export const LOW_ARM = 0.85;   // (lying down his arm has less behind it)
// a grenade leaving soldier s's hand, the way he looks and a little up, with some of his own speed
export function grenadeOf(map, s) {
  const p = clamp(s.aimPitch + 0.16, -1.2, 1.35), v = s.prone ? THROW * LOW_ARM : THROW, c = Math.cos(p), fx = Math.sin(s.aimYaw), fz = Math.cos(s.aimYaw), ahead = s.prone ? 0.68 : 0.4, side = s.prone ? 0.27 : 0.15, y = s.y + (s.prone ? 0.97 : s.crouch ? 1.15 : 1.62), g = { nade: true, x: s.x + fx * ahead - fz * side, y, z: s.z + fz * ahead + fx * side, vx: fx * c * v + s.vx * 0.6, vy: Math.sin(p) * v, vz: fz * c * v + s.vz * 0.6, t: 0, still: false, rang: 0 };
  if (meet(map, s.x, y, s.z, g.x, y, g.z, true)) { g.x = s.x; g.z = s.z; } return g;   // (not through the wall he stands at)
}
// one step of it: flies, bounces (off a car as the car moves), rolls to rest. g.rang: how hard it struck something in this step (m/s), g.on: what
export function toss(map, g, dt) {
  g.t += dt; g.rang = 0; if (g.still) return;
  g.vy -= GRAVITY * dt; let left = 1;
  for (let n = 0; n < 3 && left > 0.01; n++) {
    const x = g.x + g.vx * dt * left, y = g.y + g.vy * dt * left, z = g.z + g.vz * dt * left, m = g.wet ? null : meet(map, g.x, g.y - R, g.z, x, y - R, z, true); if (!m) { g.x = x; g.y = y; g.z = z; break; }
    if (m.what === 'water') { g.wet = true; g.on = 'water'; g.rang = 9; g.vx *= 0.25; g.vy *= 0.25; g.vz *= 0.25; g.x = m.x; g.y = m.y + R; g.z = m.z; break; }
    const V = m.car || REST, into = Math.min(0, (g.vx - V.vx) * m.nx + (g.vy - V.vy) * m.ny + (g.vz - V.vz) * m.nz), b = m.what === 'land' ? 0.34 : 0.48, rub = m.what === 'land' ? 0.66 : 0.8; g.rang = Math.max(g.rang, -into); g.on = m.what;
    g.vx = V.vx + (g.vx - V.vx - into * m.nx) * rub - into * b * m.nx; g.vy = V.vy + (g.vy - V.vy - into * m.ny) * rub - into * b * m.ny; g.vz = V.vz + (g.vz - V.vz - into * m.nz) * rub - into * b * m.nz; g.x = m.x + m.nx * 0.004; g.y = m.y + R + m.ny * 0.004; g.z = m.z + m.nz * 0.004; left *= 1 - m.t;
    if (!m.car && m.ny > 0.8 && Math.hypot(g.vx, g.vy, g.vz) < 0.7) { g.still = true; g.vx = g.vy = g.vz = 0; break; }
  }
  if (g.wet) { g.vx *= 0.9; g.vz *= 0.9; g.vy = Math.max(-1.2, g.vy); if (meet(map, g.x, g.y + 0.3, g.z, g.x, g.y - 0.05, g.z)?.what === 'land') g.still = true; }
}
// how strong a blast still is, d metres off: 1 at its core, 0 at its reach
export const fades = (B, d) => (d <= B.core ? 1 : d >= B.reach ? 0 : (1 - (d - B.core) / (B.reach - B.core)) ** 1.6);
// what it does to soldier s, 0 to 1. Behind something solid most of it goes by; flat on the ground, half
const middle = (s) => (isDown(s) || s.prone ? 0.3 : s.crouch ? 0.65 : 1);
export function caught(map, B, x, y, z, s) {
  const h = middle(s), k = fades(B, Math.hypot(s.x - x, s.y + h - y, s.z - z)); if (!k) return 0; let open = 0;
  for (const u of [h, s.crouch || isDown(s) ? h : MOVE.tall - 0.15]) if (!meet(map, x, y, z, s.x, s.y + u, s.z)) open = 1; return k * (open ? 1 : 0.12) * (isDown(s) ? 0.5 : 1);
}
