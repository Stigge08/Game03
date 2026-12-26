// The fuel of the match (shared/fuel.js): what vehicles use, filling up at the depots, what is in a new one, and a depot that
// goes up. A depot counts as destroyed when none of its tanks stands; an Engineer builds it up again (repairs.js), always.
import { BOOM } from '../shared/blast.js';
import { POINTS, WHY, friends } from '../shared/battle.js';
import { CAR, speedOf } from '../shared/car.js';
import { GONE } from '../shared/houses.js';
import { FILLS, FLIERS, IDLE, LASTS, depotAt, depotsOf, reserve, sideOf, stock, tankAt, usedBy } from '../shared/fuel.js';
import { TICK_RATE } from '../shared/sim.js';
import { TANK } from '../shared/tank.js';

const HOME = 60;   // m: a vehicle put down that near a depot is a new one of that base
export class Depots {
  constructor(game) { this.game = game; this.was = new Map(); this.goes = []; }
  open() { this.was.clear(); this.goes = []; }
  // what a new one has: full, or only a little when the depot it would have been filled at is gone
  first(map, c) { const d = depotsOf(map).filter((q) => q.kind === usedBy(c) && Math.hypot(q.x - c.x, q.z - c.z) < HOME)[0]; return d && !stock(d) ? reserve(c.kind) : 100; }
  // of what it uses at full power, 0 to 1
  effort(c) { if (c.hp <= 0 || c.doom || !(c.seats[0] || c.hold)) return 0; if (usedBy(c) === FLIERS) return c.down ? IDLE : 1; const v = Math.abs(c.kind === 2 ? Math.hypot(c.vx, c.vz) : speedOf(c)), top = c.kind === 2 ? TANK.top : CAR.top; return IDLE + (1 - IDLE) * Math.min(1, v / (top * 0.5)); }
  update() {
    const { game } = this, { map } = game.current, all = depotsOf(map); if (!all.length) return; const side = sideOf(map);
    for (const c of map.cars || []) {
      if (c.fuel === undefined) c.fuel = this.first(map, c); const team = c.seats.map((id) => game.players.get(id)?.team || 0).find(Boolean) || 0, d = c.fuel < 100 && depotAt(map, c, team, side), full = d ? stock(d) : 0; c.fills = full > 0;
      if (full) c.fuel = Math.min(100, c.fuel + 100 / (FILLS * TICK_RATE) * Math.max(0.5, full)); else c.fuel = Math.max(0, c.fuel - this.effort(c) * 100 / (LASTS[c.kind || 0] * TICK_RATE));
    }
    // a tank of a depot that is gone burns off, and may take the one beside it along
    for (const d of all) {
      const before = this.was.get(d.h) || 0; let now = 0; d.h.b.forEach((b, n) => { if (b.st === GONE) now |= 1 << n; }); if (now === before) continue; this.was.set(d.h, now); d.h.b.forEach((b, n) => { if (now & ~before & 1 << n) this.goes.push({ h: d.h, n, by: d.h.by || null, at: game.tick + 8 + n * 7 }); });
      const by = d.h.by && game.players.get(d.h.by.id); if (!stock(d) && by && game.battle && !friends(by, { team: side(d.base) })) game.battle.gain(by, POINTS.depot, WHY.DEPOT, d.kind);
    }
    if (this.goes.length) { const off = this.goes.filter((q) => game.tick >= q.at); this.goes = this.goes.filter((q) => game.tick < q.at); for (const q of off) game.combat.blast(BOOM.car, ...tankAt(q.h, q.n), q.by); }
  }
}
