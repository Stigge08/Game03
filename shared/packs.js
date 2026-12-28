// What a class puts down for its own side (`tool` in classes.js, slot 4): quick drop or fire places it ahead. The server keeps the
// packs and hands out what is in them (server/packs.js); everyone is told where they lie, and of which side.
import { TICK_RATE, groundAt } from './sim.js';
import { meet } from './bullets.js';

export const TOOL = 4;
// heals: hp a second for each one near it, from calm seconds after he was last hit; every: seconds between two handfuls of
// ammunition; holds: hp, or handfuls, before it is empty; lasts: seconds; wait: seconds until he can put down the next;
// reach: metres. By number, as they are sent and as `tool` names them
export const PACKS = [null,
  { name: 'Medpack', gives: 'Healing', heals: 12, calm: 1, holds: 400, lasts: 45, wait: 20, reach: 4 },
  { name: 'Ammo pack', gives: 'Taking ammunition', every: 1.25, holds: 30, lasts: 60, wait: 20, reach: 4 },
  { name: 'Repair tool', wait: 0 },   // (never put down: held on what is broken, repair.js)
  { name: 'Detonator', wait: 0 },   // (nor this: it sets off his breach packs, charges.js)
];
export const MEDPACK = 1, AMMO = 2, DETONATOR = 4;
export const isPack = (tool) => !!PACKS[tool]?.holds;   // (is it one that is put down?)
export const inReach = (q, s) => { const P = PACKS[q.kind]; return (s.x - q.x) ** 2 + (s.z - q.z) ** 2 < P.reach * P.reach && Math.abs(s.y - q.y) < 2.2; };
// one he puts down now: a step ahead of him, or at his feet if something is in the way
export function packOf(map, s, kind) {
  const x = s.x + Math.sin(s.aimYaw) * 0.9, z = s.z + Math.cos(s.aimYaw) * 0.9, y = groundAt(map, x, z, s.y), free = Math.abs(y - s.y) < 0.7 && !meet(map, s.x, s.y + 0.8, s.z, x, y + 0.45, z);
  return free ? { pack: kind, x, y, z } : { pack: kind, x: s.x, y: s.y, z: s.z };
}
export function writePacks(w, list = []) { w.u8(list.length); for (const q of list) w.u8(q.id).u8(q.kind | q.team << 2).pos(q.x).pos(q.y).pos(q.z).u8(Math.ceil(q.left / PACKS[q.kind].holds * 100)); return w; }
export function readPacks(r) { const out = []; for (let n = r.u8(); n > 0; n--) { const id = r.u8(), k = r.u8(); out.push({ id, kind: k & 3, team: k >> 2, x: r.pos(), y: r.pos(), z: r.pos(), left: r.u8() }); } return out; }
export const TOOL_WAIT = (kind) => PACKS[kind].wait * TICK_RATE;
