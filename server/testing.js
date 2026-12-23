// Things to put down where one stands, for trying them out. Only for whoever runs the game with --dev, on that computer
// (index.js checks). The page asks for one by name; what it is, where it lands and whether there is room is settled here.
// A car is a car like any other: anyone can drive it, bots too, and it burns and comes back where it was put down.
import { BLASTS, BOOM } from '../shared/blast.js';
import { heading, leave, newCar, stand, upright } from '../shared/car.js';
import { clamp } from '../fieldkit/core/math.js';
import { heightAt, waterAt } from '../shared/terrain.js';
import { plotOf } from '../shared/fire.js';
import { treeAt } from '../shared/trees.js';

export const MOST_CARS = 12;   // (what a rider sits in is told in four bits: 15 at most)
const NO = (said) => ({ ok: false, said }), YES = (said) => ({ ok: true, said }), SIGHT = 300;
// name: as the list shows it; does: (testing, player, look) => what to tell him
const THINGS = {
  car: { name: 'Patrol car', does: (t, p, l) => t.car(p, l) },
  repair: { name: 'Repair the car I look at', does: (t, p, l) => t.with(p, l, (c) => { c.hp = 100; c.by = null; if (!upright(c)) stand(t.map, c, c.x, c.z, heading(c)); return YES('Repaired'); }) },
  wreck: { name: 'Blow up the car I look at', does: (t, p, l) => t.with(p, l, (c) => { if (c.hp <= 0) return NO('It is a wreck already'); t.game.garage.hurt(c, 100, p); return YES('Blown up'); }) },
  blast: { name: 'Explosion where I look', does: (t, p, l) => t.at(p, l, (x, y, z) => { t.game.combat.blast(BOOM.rocket, x, y + 0.1, z, p); return YES('Explosion'); }) },
  fire: { name: 'Fire where I look', does: (t, p, l) => t.at(p, l, (x, y, z) => { const { fire } = t.game; if (fire.dry() <= 0) return NO('Too wet to burn'); return fire.light(plotOf(t.map, x, z), BLASTS[BOOM.car].heat, p) ? YES('Fire') : NO('Nothing burns there'); }) },
  undo: { name: 'Remove the last one', does: (t) => t.remove(1) },
  clear: { name: 'Remove all I put down', does: (t) => t.remove(Infinity) },
};
export class Testing {
  constructor(game) { this.game = game; this.of = null; this.own = 0; }
  get map() { const { map } = this.game.current; if (this.of !== map.cars) { this.of = map.cars; this.own = 0; } return map; }   // own: how many at the end of the list were put down (a new map has none)
  list() { return Object.entries(THINGS).map(([id, t]) => ({ id, name: t.name })); }
  // o: { token: who asks, what, yaw, pitch: where he looks }
  ask(o) {
    const p = typeof o?.token === 'string' && o.token && [...this.game.players.values()].find((q) => q.token === o.token), thing = Object.hasOwn(THINGS, o?.what) && THINGS[o.what]; if (!p || !thing) return NO('Unknown'); if (![o.yaw, o.pitch].every(Number.isFinite)) return NO('Unknown');
    if (!p.alive || p.s.dead || p.s.air) return NO('Not until you stand on the ground'); return thing.does(this, p, { yaw: o.yaw, pitch: clamp(o.pitch, -1.5, 1.5) });
  }
  car(p, { yaw }) {
    const { map } = this, { s } = p, sin = Math.sin(yaw), cos = Math.cos(yaw), edge = map.half - 16; if (map.cars.length >= MOST_CARS) return NO(`${MOST_CARS} cars is the most`); if (this.leaving) return NO('One moment');
    for (let d = s.ride ? 9 : 6; d <= 14; d++) { const x = s.x + sin * d, z = s.z + cos * d, w = waterAt(map, x, z); if (Math.max(Math.abs(x), Math.abs(z)) > edge || (w !== null && w > heightAt(map, x, z) + 0.5) || Math.abs(heightAt(map, x, z) - s.y) > 6) continue;
      if ([-2.2, 0, 2.2].some((a) => treeAt(map, x + sin * a, z + cos * a, 1.3)) || map.cars.some((c) => Math.hypot(c.x - x, c.z - z) < 5.8)) continue; const c = newCar(map, x, z, yaw); if (!upright(c)) continue;
      c.idle = c.alone = 0; map.cars.push(c); this.own++; return YES(`Patrol car, ${map.cars.length} of ${MOST_CARS}`); }
    return NO('No room in front of you');
  }
  // where he looks, on the land
  at(p, { yaw, pitch }, then) {
    const { map } = this, { s } = p, k = Math.cos(pitch), dx = Math.sin(yaw) * k, dy = Math.sin(pitch), dz = Math.cos(yaw) * k, e = s.y + 1.6; for (let d = 1; d < SIGHT; d += 0.5) { const x = s.x + dx * d, y = e + dy * d, z = s.z + dz * d; if (Math.max(Math.abs(x), Math.abs(z)) > map.half - 2) break; const h = heightAt(map, x, z); if (y <= h) return then(x, h, z); } return NO('Look at the ground');
  }
  // the car nearest to where he looks; his own when he sits in one
  with(p, { yaw, pitch }, then) {
    const { map } = this, { s } = p; if (s.ride) return then(map.cars[s.ride - 1]); let best = null, least = 0.35; for (const c of map.cars) { const dx = c.x - s.x, dy = c.y - s.y - 1.6, dz = c.z - s.z, l = Math.hypot(dx, dy, dz), k = Math.cos(pitch), off = Math.acos(clamp((dx * Math.sin(yaw) * k + dy * Math.sin(pitch) + dz * Math.cos(yaw) * k) / (l || 1), -1, 1)) - Math.atan2(2.2, l); if (l < 120 && off < least) { least = off; best = c; } } return best ? then(best) : NO('Look at a car');
  }
  // From the end of the list only: everyone in a car is told by its number. Whoever sits there gets out first, and the car
  // goes a moment later, when the browsers have heard that nobody drives it (its engine would sound on)
  remove(n) {
    const { map, game } = this; if (this.leaving) return NO('One moment'); n = Math.min(n, this.own); if (!n) return NO('Nothing left that you put down'); const gone = map.cars.slice(-n);
    const empty = () => { for (const c of gone) { for (const id of c.seats) { const q = id && game.players.get(id); if (q && map.cars[q.s.ride - 1] === c) leave(map, q.s, true); } c.seats.fill(0); c.vx = c.vz = 0; c.horn = false; } }; empty();
    this.leaving = setTimeout(() => { this.leaving = null; if (this.game.current.map !== map || this.of !== map.cars) return; empty(); map.cars.length -= n; this.own -= n; for (const q of game.players.values()) if (q.bot?.trip?.car >= map.cars.length) q.bot.trip = null; }, 500); this.leaving.unref?.(); return YES(n > 1 ? `${n} removed` : 'Removed');
  }
}
