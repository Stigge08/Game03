// The fuel of the match (shared/fuel.js): what vehicles use, filling up at the depots, what is in a new one, and a depot that
// goes up: when one of its tanks does, all do, in one gigantic explosion. A soldier's rocket or breach pack on it is enough. An Engineer
// builds it up again (repairs.js), always.
import { kindOf } from '../shared/vehicles.js';
import { BOOM } from '../shared/blast.js';
import { POINTS, WHY, friends } from '../shared/battle.js';
import { CAR, speedOf } from '../shared/car.js';
import { GONE } from '../shared/houses.js';
import { FILLS, FLIERS, IDLE, depotAt, depotsOf, reserve, sideOf, stock, tankAt, usedBy } from '../shared/fuel.js';
import { TICK_RATE } from '../shared/sim.js';
import { TANK } from '../shared/tank.js';

const CLOSE = 1.5;   // m from one of its tanks: there a rocket or a breach pack sets a depot off
const TOPS = 97;   // % (once full it starts to fill again only below this: a running engine would turn the mark under it on and off all the time)
const HOME = 75;   // m: a vehicle put down that near a depot is a new one of that base
export class Depots {
  constructor(game) { this.game = game; this.was = new Map(); this.goes = []; }
  open() { this.was.clear(); this.goes = []; }
  // what a new one has: full, or only a little when the depot it would have been filled at is gone
  first(map, c) { const d = depotsOf(map).filter((q) => q.kind === usedBy(c) && Math.hypot(q.x - c.x, q.z - c.z) < HOME)[0]; return d && !stock(d) ? reserve(c.kind) : 100; }
  // of what it uses at full power, 0 to 1
  effort(c) { if (c.hp <= 0 || c.doom || !(c.seats[0] || c.hold)) return 0; if (usedBy(c) === FLIERS) return c.down ? IDLE : 1; const v = Math.abs(c.kind === 2 ? Math.hypot(c.vx, c.vz) : speedOf(c)), top = c.kind === 2 ? TANK.top : CAR.top; return IDLE + (1 - IDLE) * Math.min(1, v / (top * 0.5)); }
  // every tank of it gone
  end(d) { const left = d.h.b.flatMap((b, n) => (b.st === GONE ? [] : [[n, GONE, 0]])); if (left.length) this.game.ruins.tell(d.h, left, 0, [d.x, d.h.y + 1, d.z]); this.was.set(d.h, (1 << d.h.b.length) - 1); }
  // told by combat.js of every blast
  blast(kind, x, y, z, by) {
    if (kind !== BOOM.rocket && kind !== BOOM.charge && kind !== BOOM.near) return; for (const d of depotsOf(this.game.current.map)) { if (!stock(d) || y > d.h.y + 2.3 + CLOSE || y < d.h.y - 1) continue; if (!d.h.b.some((b, n) => { if (b.st === GONE) return false; const [X, , Z] = tankAt(d.h, n), [c, s] = [d.h.c, d.h.s], a = x - X, e = z - Z; return Math.max(Math.abs(a * c - e * s), Math.abs(a * s + e * c)) < 1.2 + CLOSE; })) continue; d.h.by = by; this.goes.push({ d, by, at: this.game.tick + 8 }); const was = this.was.get(d.h) || 0; this.end(d); this.was.set(d.h, was); }
  }
  update() {
    const { game } = this, { map } = game.current, all = depotsOf(map); if (!all.length) return; const side = sideOf(map);
    for (const c of map.cars || []) {
      if (!kindOf(c).lasts) continue; if (c.fuel === undefined) c.fuel = this.first(map, c);   // (a boat never gets to a depot, so it needs none)
      const team = c.seats.map((id) => game.players.get(id)?.team || 0).find(Boolean) || 0, d = c.fuel < (c.fills ? 100 : TOPS) && depotAt(map, c, team, side), full = d ? stock(d) : 0; c.fills = full > 0;
      if (full) c.fuel = Math.min(100, c.fuel + 100 / (FILLS * TICK_RATE) * Math.max(0.5, full)); else c.fuel = Math.max(0, c.fuel - this.effort(c) * 100 / (kindOf(c).lasts * TICK_RATE));
    }
    // one of its tanks gone: the rest go with it
    for (const d of all) {
      const before = this.was.get(d.h) || 0; let now = 0; d.h.b.forEach((b, n) => { if (b.st === GONE) now |= 1 << n; }); if (now === before) continue; this.was.set(d.h, now); if (!(now & ~before)) continue; if (!this.goes.some((q) => q.d.h === d.h)) this.goes.push({ d, by: d.h.by || null, at: game.tick + 8 }); this.end(d);
      const by = d.h.by && game.players.get(d.h.by.id); if (!stock(d) && by && game.battle && !friends(by, { team: side(d.base) })) game.battle.gain(by, POINTS.depot, WHY.DEPOT, d.kind);
    }
    if (this.goes.length) { const off = this.goes.filter((q) => game.tick >= q.at); this.goes = this.goes.filter((q) => game.tick < q.at); for (const { d, by } of off) game.combat.blast(BOOM.fuel, d.x, d.h.y + 1.2, d.z, by); }
  }
}
