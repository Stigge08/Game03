// Smoke: a tank's, and a smoke grenade's (a smaller screen, where it comes to lie).
// A tank's: a few clouds thrown out ahead of its turret, that nobody sees through while they are thick. Bots and the guns of
// the bases ask `veiled`; people have the picture of it (public/js/render/fight.js, smoke), which is as large and lasts as long.
export const SMOKE = { clouds: 5, spread: 0.62, far: 8, wide: 4.6, high: 1.6, blooms: 45, lasts: 660, again: 1500 };   // (rad between two, m from the tank; ticks: until it is thick, until it is thin, until the next)
// where they come up, for a tank at (x, y, z) whose turret points along yaw
export function cloudsOf(x, y, z, yaw) { const out = [[x, y + SMOKE.high, z]]; for (let i = 0; i < SMOKE.clouds; i++) { const a = yaw + (i - (SMOKE.clouds - 1) / 2) * SMOKE.spread; out.push([x + Math.sin(a) * SMOKE.far, y + SMOKE.high, z + Math.cos(a) * SMOKE.far]); } return out; }
// a smoke grenade: seconds from the hand until it goes off, and its three clouds close together, turned by yaw
export const POT = { fuse: 1.7, off: 2.5, high: 1.3 };
export function potOf(x, y, z, yaw) { return [0, 1, 2].map((i) => { const a = yaw + i * Math.PI * 2 / 3; return [x + Math.sin(a) * POT.off, y + POT.high, z + Math.cos(a) * POT.off]; }); }
// does smoke hide b from a? list: [{ at, clouds }], tick: now
export function veiled(list, tick, ax, ay, az, bx, by, bz) {
  for (const q of list || []) { const t = tick - q.at; if (t < SMOKE.blooms || t > SMOKE.lasts) continue; for (const [x, y, z] of q.clouds) { const dx = bx - ax, dy = by - ay, dz = bz - az, k = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / (dx * dx + dy * dy + dz * dz || 1))); if ((ax + dx * k - x) ** 2 + (ay + dy * k - y) ** 2 + (az + dz * k - z) ** 2 < (SMOKE.wide * 0.85) ** 2) return true; } } return false;
}
