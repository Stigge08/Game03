// Hangar ships: how large they are, where one can lie, and where people and vehicles are on board.
import { wrapAngle } from '../fieldkit/core/math.js';
import { heightAt, waterAt } from './terrain.js';
import { TURNS, toHouse, toWorld } from './houses.js';
import { PLACES } from './ship-parts.js';

export const SHIP = { long: 180, wide: 40, deep: 6 };   // m, and the depth of water it needs
export const depth = (map, x, z) => { const w = waterAt(map, x, z); return w === null ? 0 : Math.max(0, w - heightAt(map, x, z)); };
export const isSea = (map, x, z) => !!map.meta.sea && waterAt(map, x, z) === map.meta.sea.level;
export function shipFits(map, [x, z, t]) {   // deep enough all the way, with room to spare
  if (!map.meta.sea) return false; const [c, s] = TURNS[t], hz = SHIP.long / 2 + 8, hx = SHIP.wide / 2 + 14; for (let b = -hz; b <= hz; b += 7) for (let a = -hx; a <= hx; a += 8.5) { const X = x + a * c + b * s, Z = z - a * s + b * c; if (Math.max(Math.abs(X), Math.abs(Z)) > map.half - 2 || !isSea(map, X, Z) || depth(map, X, Z) < SHIP.deep) return false; } return true;
}

// ---- on board ----  The hull is among the map's houses (hull.js); here is what the match and the screens ask of it
// The ship that belongs to base p (its landing place, `meta.battle.bases`), whichever side has that base in this round; or null
export function shipBy(map, p) { const k = p && map.meta.ships ? (map.meta.battle?.bases || []).findIndex((b) => Math.abs(b.x - p.x) < 1 && Math.abs(b.z - p.z) < 1) : -1; return k < 0 ? null : map.houses?.hulls?.find((h) => h.side === k + 1) || null; }
// the ship (x, z) is on, inside or right over, or null
export function shipAt(map, x, z) { for (const h of map.houses?.hulls || []) { const [a, b] = toHouse(h, x, z); if (Math.abs(a) < 24.5 && Math.abs(b) < SHIP.long / 2) return h; } return null; }
// one of its places (ship-parts.js) in the world
export function berth(h, name) { const [a, y, b, t] = PLACES[name], [x, z] = toWorld(h, a, b); return { x: Math.fround(x), y: h.y + y, z: Math.fround(z), yaw: wrapAngle((t + h.t) * Math.PI / 8) }; }
export const DECK = 12, wakes = (deck) => [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `spawn_${deck ? 'deck' : 'boats'}_${n}`);
// The HQ flag on a ship's deck (Breakthrough: the ship is its attackers' first sector), beside the tower: { x, z, deck: how high it stands }.
// Both ends work deck out (`decked`), it is never sent; whoever is under that deck doesn't count at the flag (inZone in battle.js)
const HQ = [-1.5, 3];
export function hqOn(h) { const [x, z] = toWorld(h, ...HQ); return { x: Math.round(x), z: Math.round(z), hq: true, deck: h.y + DECK }; }
export function decked(map, flags) { for (const f of flags) { const h = f.hq && shipAt(map, f.x, f.z); if (h) f.deck = h.y + DECK; } return flags; }
// where a base shows on a map: its ship, if it has one
export const homeAt = (map, p) => shipBy(map, p) || p;
