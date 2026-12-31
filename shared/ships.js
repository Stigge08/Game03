// Hangar ships: how large they are and where one can lie. (Only their places so far: docs/PLAN.md)
import { heightAt, waterAt } from './terrain.js';
import { TURNS } from './houses.js';

export const SHIP = { long: 180, wide: 40, deep: 6 };   // m, and the depth of water it needs
export const depth = (map, x, z) => { const w = waterAt(map, x, z); return w === null ? 0 : Math.max(0, w - heightAt(map, x, z)); };
export const isSea = (map, x, z) => !!map.meta.sea && waterAt(map, x, z) === map.meta.sea.level;
export function shipFits(map, [x, z, t]) {   // deep enough all the way, with room to spare
  if (!map.meta.sea) return false; const [c, s] = TURNS[t], hz = SHIP.long / 2 + 8, hx = SHIP.wide / 2 + 14; for (let b = -hz; b <= hz; b += 7) for (let a = -hx; a <= hx; a += 8.5) { const X = x + a * c + b * s, Z = z - a * s + b * c; if (Math.max(Math.abs(X), Math.abs(Z)) > map.half - 2 || !isSea(map, X, Z) || depth(map, X, Z) < SHIP.deep) return false; } return true;
}
