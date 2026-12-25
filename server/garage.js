// The cars of the match: those nobody drives roll on and come to rest, whoever stands in the way is run over, and one
// left far off, on its roof or in deep water goes back to a base. A base is never long without one.
import { friends } from '../shared/battle.js';
import { BOOM } from '../shared/blast.js';
import { BOX, CAR, shove, asTold, drive, heading, leave, newCar, parked, ride, stand, toWorld, upright } from '../shared/car.js';
import { MOST_DOWN } from '../shared/trees.js';
import { TICK_RATE } from '../shared/sim.js';
import { heightAt, waterAt } from '../shared/terrain.js';
import { meet } from '../shared/bullets.js';

const LIE = 600 * TICK_RATE, UNSEEN = 160;   // felled trees stand again after ten minutes, with nobody within so many metres
export const BURNS = 30; const WRECK = 40 * TICK_RATE;
const ALONE = 180 * TICK_RATE, STUCK = 20 * TICK_RATE, SILENT = 8;   // SILENT: ticks without a word from the driver before the car rolls on by itself
// A base always has a car to take: AT, how near counts as there (m); EMPTY, how long it may be without one; SHY, how much longer
// one waits for somebody to look away; OWN, how many the map may have, besides those put down for testing
const AT = 48, EMPTY = 10 * TICK_RATE, SHY = 4 * TICK_RATE; export const OWN = 8;
export class Garage {
  constructor(game, on) { this.game = game; this.on = on; this.open(); }
  open() { const { map } = this.game.current; map.cars = this.on ? parked(map) : []; for (const c of map.cars) c.idle = c.alone = 0; map.trees?.down.clear(); this.fell = new Map(); this.bases = null; }
  // ---- the bases of a battle ----  spots: for either side, the places where a car may stand. The match's cars begin there
  settle(spots, bases) {
    const { map } = this.game.current; this.bases = bases.map((b, i) => ({ x: b.x, z: b.z, team: i + 1, spots: spots[i], since: null })); let n = 0;
    for (const c of map.cars) { const b = this.bases[n % 2], p = b.spots[n >> 1]; n++; if (p) this.put(c, p); }
  }
  put(c, p) { const { map } = this.game.current; c.hp = 100; c.by = null; c.seats.fill(0); c.lost = c.alone = c.idle = 0; c.home = { ...p }; stand(map, c, p.x, p.z, p.yaw); }
  // one that can be got into at once
  ready(c) { return c.hp >= 50 && upright(c) && !c.seats.some(Boolean) && Math.hypot(c.vx, c.vz) < 2; }
  at(b, c) { return Math.hypot(c.x - b.x, c.z - b.z) < AT; }
  waiting(b) { return this.game.current.map.cars.filter((c) => this.at(b, c) && this.ready(c)).length; }
  people(team) { for (const p of this.game.players.values()) if (!p.bot && p.team === team) return true; return false; }
  // bots leave the last one at their base to the people on their side
  saved(c, team) { const b = this.bases?.[team - 1]; return !!b && this.at(b, c) && this.people(team) && this.waiting(b) < 2; }
  // does a person see this place, or stand near it?
  seen(x, z) {
    const { map } = this.game.current, y = heightAt(map, x, z) + 1.2; for (const p of this.game.players.values()) { if (p.bot || !p.alive || p.s.dead) continue; const { s } = p, dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz); if (d < 25) return true; if (d < 260 && (dx * Math.sin(s.aimYaw) + dz * Math.cos(s.aimYaw)) / d > 0.35 && !meet(map, s.x, s.y + 1.6, s.z, x, y, z)) return true; } return false;
  }
  free(b, c) { const { map } = this.game.current; return b.spots.filter((p) => map.cars.every((q) => q === c || Math.hypot(q.x - p.x, q.z - p.z) > 6) && ![...this.game.players.values()].some((q) => q.alive && Math.hypot(q.s.x - p.x, q.s.z - p.z) < 4.5 && !q.s.air)); }
  // once a second: whichever base has none gets one. With people on its side it has two, so that the bots have one to take as well
  supply() {
    const { game } = this, { map } = game.current, now = game.tick; for (const b of this.bases) {
      if (this.waiting(b) >= (this.people(b.team) ? 2 : 1)) { b.since = null; continue; } b.since ??= now; if (now - b.since < EMPTY) continue;
      const free = this.free(b), spot = free.find((p) => !this.seen(p.x, p.z)) || (now - b.since > EMPTY + SHY && free[0]); if (!spot) continue; const c = this.spare(b); if (c) { this.put(c, spot); b.since = null; }
    }
  }
  // the car to bring: one that has burnt out long enough, or that has stood empty the longest with nobody near it; or one more
  spare() {
    const { game } = this, { map } = game.current, gone = map.cars.find((c) => c.hp <= 0 && !c.put && game.tick - c.wreckedAt > WRECK); if (gone) return gone; let best = null;
    for (const c of map.cars) if (!c.put && c.hp > 0 && !c.seats.some(Boolean) && c.alone > 15 * TICK_RATE && !this.bases.some((b) => this.at(b, c)) && (!best || c.alone > best.alone) && ![...game.players.values()].some((p) => p.alive && !p.s.dead && Math.hypot(p.s.x - c.x, p.s.z - c.z) < 15) && !this.seen(c.x, c.z)) best = c; if (best) return best;
    if (map.cars.length >= OWN || map.cars.at(-1)?.put) return map.cars.filter((c) => !c.put && !this.bases.some((b) => this.at(b, c)) && !this.seen(c.x, c.z) && (c.hp <= 0 ? game.tick - c.wreckedAt > 10 * TICK_RATE : c.alone > 4 * TICK_RATE)).sort((p, q) => p.hp - q.hp)[0] || null;   // (all in use: a wreck nobody sees, or one just left)
    const c = newCar(map, this.bases[0].x, this.bases[0].z, 0); map.cars.push(c); return c;   // (those put down for testing are taken away from the end of the list, so none goes in behind them)
  }
  // where one goes that burnt out, lies on its roof or was forgotten: to the base with fewest, or, without a battle, where it began
  home(c) {
    if (!this.bases) { c.hp = 100; c.by = null; stand(this.game.current.map, c, c.home.x, c.home.z, c.home.yaw); return true; }
    for (const b of [...this.bases].sort((p, q) => this.waiting(p) - this.waiting(q))) { const f = this.free(b, c), p = f.find((q) => !this.seen(q.x, q.z)) || f[0]; if (p) { this.put(c, p); return true; } } return false;
  }
  out(p) { const c = p.s.ride && this.game.current.map.cars[p.s.ride - 1]; if (c && c.seats[p.s.seat] === p.id) c.seats[p.s.seat] = 0; p.s.ride = 0; }
  told() { for (const c of this.game.current.map.cars) c.box = asTold(c); }   // (what a soldier bumps into is what the browsers know of)
  update() {
    const { game } = this, map = game.current.map;
    for (const c of map.cars) {
      if (c.hp > 0 && c.hp < BURNS && game.tick % 24 === 0) this.hurt(c, 1); if (c.hp <= 0 && game.tick - c.wreckedAt > WRECK && (!this.bases || game.tick - c.wreckedAt > WRECK + EMPTY * 2) && game.tick % 12 === 0) this.home(c);   // (with bases, they come first: supply)
      const full = c.seats.some(Boolean); if (!c.seats[0]) c.horn = false; if (!c.seats[0] || ++c.idle > SILENT) drive(map, c, null);
      c.alone = full ? 0 : c.alone + 1; const w = waterAt(map, c.x, c.z), lost = !upright(c) || (w !== null && w > c.y + 0.3); c.lost = lost && !full ? (c.lost || 0) + 1 : 0;
      if ((c.lost > STUCK && c.hp > 0) || (c.alone > ALONE && Math.hypot(c.x - c.home.x, c.z - c.home.z) > 60 && !this.watched(c))) { if (this.home(c)) c.lost = c.alone = 0; }
      if (Math.hypot(c.vx, c.vz) > 3.5) this.run(c, map);
    }
    if (game.tick % 60 === 0) this.regrow(map); if (this.bases && game.tick % TICK_RATE === 7) this.supply();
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
