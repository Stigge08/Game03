// The cars of the match: those nobody drives roll on and come to rest, whoever stands in the way is run over, and one
// left far off, on its roof or in deep water goes back to where it began.
import { friends } from '../shared/battle.js';
import { BOOM } from '../shared/blast.js';
import { BOX, CAR, shove, asTold, drive, heading, leave, parked, ride, stand, toWorld, upright } from '../shared/car.js';
import { MOST_DOWN } from '../shared/trees.js';
import { TICK_RATE } from '../shared/sim.js';
import { waterAt } from '../shared/terrain.js';

const LIE = 600 * TICK_RATE, UNSEEN = 160;   // felled trees stand again after ten minutes, with nobody within so many metres
export const BURNS = 30; const WRECK = 40 * TICK_RATE;
const ALONE = 180 * TICK_RATE, STUCK = 20 * TICK_RATE, SILENT = 8;   // SILENT: ticks without a word from the driver before the car rolls on by itself
export class Garage {
  constructor(game, on) { this.game = game; this.on = on; this.open(); }
  open() { const { map } = this.game.current; map.cars = this.on ? parked(map) : []; for (const c of map.cars) c.idle = c.alone = 0; map.trees?.down.clear(); this.fell = new Map(); }
  out(p) { const c = p.s.ride && this.game.current.map.cars[p.s.ride - 1]; if (c && c.seats[p.s.seat] === p.id) c.seats[p.s.seat] = 0; p.s.ride = 0; }
  told() { for (const c of this.game.current.map.cars) c.box = asTold(c); }   // (what a soldier bumps into is what the browsers know of)
  update() {
    const { game } = this, map = game.current.map;
    for (const c of map.cars) {
      if (c.hp > 0 && c.hp < BURNS && game.tick % 24 === 0) this.hurt(c, 1); if (c.hp <= 0 && game.tick - c.wreckedAt > WRECK) { c.hp = 100; c.by = null; stand(map, c, c.home.x, c.home.z, c.home.yaw); }
      const full = c.seats.some(Boolean); if (!c.seats[0]) c.horn = false; if (!c.seats[0] || ++c.idle > SILENT) drive(map, c, null);
      c.alone = full ? 0 : c.alone + 1; const w = waterAt(map, c.x, c.z), lost = !upright(c) || (w !== null && w > c.y + 0.3); c.lost = lost && !full ? (c.lost || 0) + 1 : 0;
      if ((c.lost > STUCK && c.hp > 0) || (c.alone > ALONE && Math.hypot(c.x - c.home.x, c.z - c.home.z) > 60 && !this.watched(c))) { stand(map, c, c.home.x, c.home.z, c.home.yaw); c.lost = c.alone = 0; }
      if (Math.hypot(c.vx, c.vz) > 3.5) this.run(c, map);
    }
    if (game.tick % 60 === 0) this.regrow(map);
    for (const p of game.players.values()) if (p.s.ride && p.alive) { if (map.cars[p.s.ride - 1]?.seats[p.s.seat] !== p.id) p.s.ride = 0; else ride(map, p.s); }
  }
  // hp: 100 whole; under BURNS it is on fire and burns out; at 0 it blows up, and later another stands where it began
  hurt(c, n, by = null) { if (c.hp <= 0) return; if (by) c.shotAt = this.game.tick; c.hp = Math.max(0, Math.round(c.hp - n)); c.by = by || c.by; if (!c.hp) this.wreck(c); }
  wreck(c) {
    const { combat, players } = this.game, by = players.get(c.by?.id) || null, inside = c.seats.map((id) => players.get(id)).filter(Boolean); c.wreckedAt = this.game.tick; c.horn = false;
    for (const p of inside) { if (!p.alive) continue; leave(this.game.current.map, p.s, true); combat.harm(p, by || p, 255, c.wy, 16, c); } c.seats.fill(0); shove(c, c.x + 0.3, c.y - 1.5, c.z + 0.2, CAR.mass * 5.5); combat.blast(BOOM.car, c.x, c.y + 0.3, c.z, by);
  }
  watched(c) { for (const p of this.game.players.values()) if (!p.bot && p.alive && Math.hypot(p.s.x - c.x, p.s.z - c.z) < 90) return true; return false; }
  regrow(map) {   // (sooner when the list is nearly full)
    const T = map.trees; if (!T) return; for (const k of T.down.keys()) { if (!this.fell.has(k)) this.fell.set(k, this.game.tick); if (this.game.tick - this.fell.get(k) < LIE && T.down.size < MOST_DOWN * 0.8) continue;
      const far = (o, r) => Math.hypot(o.x - T.x[k], o.z - T.z[k]) > r; if ([...this.game.players.values()].every((p) => !p.alive || far(p.s, UNSEEN)) && map.cars.every((c) => far(c, 8))) { T.down.delete(k); this.fell.delete(k); } }
  }
  run(c, map) {   // over whoever is there
    const { game } = this, v = Math.hypot(c.vx, c.vz), h = heading(c), S = Math.sin(h), C = Math.cos(h), foot = toWorld(c, [0, 0, 0])[1];
    for (const p of game.players.values()) {
      const s = p.s; if (!p.alive || p.target || s.dead || s.ride || game.tick - (p.ranAt ?? -99) < 40 || Math.abs(s.y - foot) > 1.4) continue; let dx = s.x - c.x, dz = s.z - c.z; if (s.prone) { const f = Math.sin(s.yaw), g = Math.cos(s.yaw), k = Math.max(-0.95, Math.min(0.95, -(dx * f + dz * g))); dx += f * k; dz += g * k; } const a = dx * C - dz * S, d = dx * S + dz * C;   // (lying: what of him is nearest)
      if (Math.abs(a) > BOX.side + 0.4 || d > BOX.front + 0.55 || d < BOX.back - 0.55 || (c.vx * dx + c.vz * dz) / Math.max(0.5, Math.hypot(dx, dz)) < 2.5) continue;
      const by = c.seats[0] ? game.players.get(c.seats[0]) || p : p; if (game.tick < p.safeTill || friends(by, p)) continue; p.ranAt = game.tick; s.vx = c.vx * 0.9; s.vz = c.vz * 0.9; c.vx *= 0.97; c.vz *= 0.97; game.combat.harm(p, by, Math.round((v - 2) * 13), Math.atan2(c.vx, c.vz), 8);
    }
  }
}
