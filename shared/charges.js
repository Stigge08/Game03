// What Assault and Recon take in their hands and put down with fire (`gadget` in classes.js). Both stick to whatever is at hand: a wall, a trunk,
// the ground, and the breach pack to vehicles too. Breach packs go off by the detonator and by nothing else: all of his at once.
// It is Assault's tool (DETONATOR, packs.js). The proximity bomb goes off by itself when one of the other side comes near, but
// it beeps first, so that they can get away. Where one can go is the same for everyone, here; what it does is the server's (server/charges.js).
import { groundAt } from './sim.js';
import { meet, shoulder } from './bullets.js';
import { BOOM } from './blast.js';
import { waterAt } from './terrain.js';
import { classOf, gadgetOf } from './classes.js';
import { isPack } from './packs.js';
import { REPAIRS } from './repair.js';

export const BREACH = 2, NEAR = 3, CHARGE = 10;   // (as `gadget` names them; 1 is the sentry gun. CHARGE: the slot they have in his hands)
// boom: what goes off (blast.js); has: how many he carries (more only from an ammo pack, server/packs.js); arms: seconds until it can go off; lasts: seconds;
// most: how many of his lie at once. near, beeps: within how many metres it wakes, and for how many seconds it beeps; thick: how far it stands out (m)
export const CHARGES = [null, null,
  { name: 'Breach pack', short: 'Breach', boom: BOOM.charge, has: 3, arms: 0.7, lasts: 240, most: 6, thick: 0.09 },
  { name: 'Proximity bomb', short: 'Bomb', boom: BOOM.near, has: 2, arms: 2, lasts: 240, most: 3, near: 4.5, beeps: 1.5, thick: 0.08 },
];
// `laid` of a soldier: how many he has used and not got back
export const carried = (s, kind) => Math.max(0, CHARGES[kind].has - s.laid), REACH = 2.5, AHEAD = 1;
// how many things hang on his thigh, those in his hand included: packs, charges, or the repair tool. Everyone is told (writePlayer)
export function onThigh(s) { const { tool } = classOf(s), kind = gadgetOf(s); return isPack(tool) ? s.packs : kind > 1 ? carried(s, kind) : tool === REPAIRS ? 1 : 0; }
// into a vehicle's own space and out of it, from the middle of its weight
const turned = (x, y, z, a, b, c, w) => { const u = 2 * (b * z - c * y), v = 2 * (c * x - a * z), t = 2 * (a * y - b * x); return [x + w * u + b * t - c * v, y + w * v + c * u - a * t, z + w * t + a * v - b * u]; };
export const inOf = (c, x, y, z) => turned(x, y, z, -c.qx, -c.qy, -c.qz, c.qw), outOf = (c, x, y, z) => turned(x, y, z, c.qx, c.qy, c.qz, c.qw);
// where one that hangs on a vehicle (or doesn't) is now: { x, y, z, nx, ny, nz }
export function placeOf(q, c) { if (!c) return q; const [x, y, z] = outOf(c, q.lx, q.ly, q.lz), [nx, ny, nz] = outOf(c, q.lnx, q.lny, q.lnz); return { x: c.x + x, y: c.y + y, z: c.z + z, nx, ny, nz }; }
// how many of his own lie ready for the detonator
export const ready = (map, s) => (map.charges || []).reduce((n, q) => n + (q.kind === BREACH && q.owner === s.id && q.armed ? 1 : 0), 0);

// on the ground under a place, or null: too steep, in water, too far down
function onGround(map, x, y, z) {
  const g = groundAt(map, x, z, y), w = waterAt(map, x, z); if (Math.abs(g - y) > 1.1 || (w !== null && w > g + 0.1) || Math.max(Math.abs(x), Math.abs(z)) > map.half - 8) return null;
  const e = 0.2, nx = groundAt(map, x - e, z, y) - groundAt(map, x + e, z, y), nz = groundAt(map, x, z - e, y) - groundAt(map, x, z + e, y), l = Math.hypot(nx, 2 * e, nz); return l > 0.8 ? { x, y: g, z, nx: 0, ny: 1, nz: 0 } : { x, y: g, z, nx: nx / l, ny: 2 * e / l, nz: nz / l };
}
// where he would put it now, or null
export function chargeOf(map, s, kind) {
  const as = (o, c = null) => ({ charge: kind, x: o.x, y: o.y, z: o.z, nx: o.nx, ny: o.ny, nz: o.nz, yaw: s.aimYaw, on: c });
  {   // where the crosshair is, if his arm reaches there
    const [x, y, z] = shoulder(s), c = Math.cos(s.aimPitch), m = meet(map, s.x, y, s.z, x, y, z, true) || meet(map, x, y, z, x + Math.sin(s.aimYaw) * c * REACH, y + Math.sin(s.aimPitch) * REACH, z + Math.cos(s.aimYaw) * c * REACH, true);
    if (m && m.what !== 'water' && !m.sentry && (kind === BREACH || !m.car)) return as(m, m.car || null);
  }
  for (const d of [AHEAD, 0.6, 0]) { const x = s.x + Math.sin(s.aimYaw) * d, z = s.z + Math.cos(s.aimYaw) * d, g = onGround(map, x, s.y, z); if (g && (!d || !meet(map, s.x, s.y + 0.8, s.z, x, g.y + 0.3, z, true))) return as(g); } return null;
}
// the next one is put down (sim.js). True if it was
export function press(map, s, kind, free, shot) {
  if (!free || carried(s, kind) < 1) return false; const at = chargeOf(map, s, kind); if (at) { s.laid++; shot?.(at, s); } return !!at;
}

// on the wire. One on a vehicle is told by its place on it, so that it moves with it as that is drawn. lit: ticks until it goes off, 0: it sleeps
const N = 127, dir = (w, a, b, c) => w.i8(a * N).i8(b * N).i8(c * N);
export function writeCharges(w, list = [], cars = []) {
  w.u8(list.length); for (const q of list) { const n = q.on ? cars.indexOf(q.on) + 1 : 0; w.u8(q.id).u8(q.owner).u8(q.kind | q.team << 2 | (q.armed ? 16 : 0)).u8(n).u8(q.lit).u8(Math.round(q.yaw * 128 / Math.PI) & 255); if (n) dir(w.pos(q.lx).pos(q.ly).pos(q.lz), q.lnx, q.lny, q.lnz); else dir(w.pos(q.x).pos(q.y).pos(q.z), q.nx, q.ny, q.nz); } return w;
}
export function readCharges(r) {
  const out = []; for (let n = r.u8(); n > 0; n--) {
    const id = r.u8(), owner = r.u8(), f = r.u8(), car = r.u8(), lit = r.u8(), yaw = r.u8() * Math.PI / 128, x = r.pos(), y = r.pos(), z = r.pos(), a = r.i8(), b = r.i8(), c = r.i8(), l = Math.hypot(a, b, c) || 1, q = { id, owner, kind: f & 3, team: f >> 2 & 3, armed: !!(f & 16), car, lit, yaw };
    out.push(Object.assign(q, car ? { lx: x, ly: y, lz: z, lnx: a / l, lny: b / l, lnz: c / l } : { x, y, z, nx: a / l, ny: b / l, nz: c / l }));
  } return out;
}
