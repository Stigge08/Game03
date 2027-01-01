// Fuel, on maps with military bases: every vehicle there needs it. Each base has two depots (fort.js): one between the helipads,
// for helicopters that have landed there, and one in the hangar's corner, for cars and tanks. How much there is, is the server's
// (server/depots.js); an empty one is `dry` for everyone alike. c.fuel: 0 to 100, or nothing where no fuel is needed.
import { kindOf } from './vehicles.js';
import { fortsOf, inside } from './fort.js';
import { GONE, K, M, toWorld } from './houses.js';
import { shipAt } from './ships.js';

// (how many seconds a full tank lasts is `lasts` of each vehicle, vehicles.js)  IDLE: what standing with the engine on takes of full power; RESERVE:
// seconds in a new one whose depot is gone; FILLS: seconds from empty to full; LOW: % where the warning comes
export const IDLE = 0.15, RESERVE = 60, FILLS = 15, LOW = 20;
export const dry = (c) => c.fuel !== undefined && c.fuel <= 0, reserve = (kind) => RESERVE / kindOf({ kind }).lasts * 100;
export const FLIERS = 0, WHEELS = 1, usedBy = (c) => (kindOf(c).flies ? FLIERS : WHEELS);
// the depots of a map: { base, kind, h: the house, x, z, near: how far off it still fills }
export function depotsOf(map) {
  if (!map.meta?.forts?.length || !map.houses) return []; const known = map.depots; if (known?.of === map.houses.list) return known;
  const out = []; fortsOf(map).forEach((f, base) => { for (const h of map.houses.list) if (h.b.length && h.b.every((b) => b.k === K.fuel) && inside(f, h.x, h.z)) { const kind = h.b.length === 4 ? FLIERS : WHEELS; out.push({ base, kind, h, x: h.x, z: h.z, near: kind === FLIERS ? 23 : 24 }); } }); out.of = map.houses.list; return (map.depots = out);
}
// how much of it stands, 0 to 1. At 0 it is destroyed
export const stock = (d) => d.ship ? 1 : d.h.b.filter((b) => b.st !== GONE).length / d.h.b.length;
// the depot vehicle c stands at, or null: a helicopter has to have landed, the others to stand still. sideOf(base): whose it is; team: whose crew is in c, 0 nobody's
export function depotAt(map, c, team = 0, sideOf = null) {
  const kind = usedBy(c); if (c.hp <= 0 || c.doom || (kind === FLIERS && !c.down) || Math.hypot(c.vx, c.vz) > 1) return null; for (const d of depotsOf(map)) if (d.kind === kind && Math.hypot(d.x - c.x, d.z - c.z) < d.near && (!team || !sideOf || sideOf(d.base) === team)) return d; return kind === FLIERS && shipAt(map, c.x, c.z) ? { ship: true, base: -1, kind } : null;   // (on the deck of a hangar ship there is always fuel)
}
// the middle of its tank n, in the world
export function tankAt(h, n) { const b = h.b[n], [x, z] = toWorld(h, (b.i + 0.5 - h.w / 2) * M.cell, (b.j + 0.5 - h.d / 2) * M.cell); return [x, h.y + 1.2, z]; }
export const sideOf = (map) => (base) => map.guns?.find((g) => g.base === base)?.team || 0;   // (its guns know)

// Tank order follows the map. Only partially damaged tanks need an extra reading.
export function writeDepotHealth(w, map, ruins) {
  let index = 0;
  for (const { h } of depotsOf(map)) {
    const hp = ruins.hurt.get(h);
    for (let n=0; n<h.b.length; n++,index++) {
      if (!(hp?.[n] > 0) || h.b[n].st === GONE) continue;
      const full = ruins.sound(h,n);
      if (hp[n] < full) w.u16(index+1).u8(Math.max(1,Math.min(99,Math.round(100*hp[n]/full))));
    }
  }
  return w.u16(0);
}
export function readDepotHealth(r) {
  const values = [];
  for (let i=r.u16(); i; i=r.u16()) values[i-1] = r.u8();
  return values;
}
