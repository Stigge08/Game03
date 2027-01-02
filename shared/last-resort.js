// Breakthrough launch sites, impact volume and the clock shared by the server, HUD and scene.
import { fortAt, fromFort } from './fort.js';
import { shipBy } from './ships.js';
import { heightAt, waterAt } from './terrain.js';

export { OFFER, FLIGHT, IMPACT, CLOSED } from './battle.js';
export const RESORT = { trigger: 0.75, decision: 10, flight: 15, radius: 95, smoke: 180 };

export function headquarters(map, base, launcher = false) {
  const ship = shipBy(map, base);
  if (ship) {
    const [x, z] = fromFort(ship, launcher ? 32 : 0, 0);
    return { x, z, y: (waterAt(map, x, z) ?? ship.y) + (launcher ? 1 : 10) };
  }
  const fort = fortAt(map, base);
  // Behind the rear wall, on the flat perimeter away from gates, helipads and vehicle bays.
  const [x, z] = launcher && fort ? fromFort(fort, 0, 58) : [base.x + (launcher ? 14 : 0), base.z];
  return { x, z, y: Math.max(heightAt(map, x, z), waterAt(map, x, z) ?? -Infinity) };
}

export const inBlast = (center, p) => Math.hypot(p.x - center.x, p.y - center.y, p.z - center.z) <= RESORT.radius;
