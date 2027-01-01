// The fires of the match (shared/fire.js): what sets the ground alight, how it spreads with the wind and dies in the rain,
// and whom it burns. Each fire carries so much heat; every step it takes costs some, so it ends before the map does.
import { ASH, HEAT, MOST_FIRE, PLOT, aged, burning, fuel, lasts, midOf, plotOf, rooted } from '../shared/fire.js';
import { fell } from '../shared/trees.js';
import { matchWeatherAt } from '../shared/commander.js';
import { weatherOn } from '../shared/weather.js';
import { TICK_RATE } from '../shared/sim.js';

const WIND = [0.83, 0.55], WET = 0.35, THIN = 0.17;   // (the way the wind blows in every shader too); THIN: trunks up to this burn through
export class Wildfire {
  constructor(game, luck = Math.random) { this.game = game; this.luck = luck; this.open(); }
  open() { this.game.current.map.fire = new Map(); this.by = new Map(); }
  get now() { return Math.floor(this.game.tick / TICK_RATE) & 65535; }
  dry() { const w = (this.weather ??= weatherOn(this.game.current.map, matchWeatherAt(this.game.tick / TICK_RATE, this.game.commander))); return Math.max(0, 1 - Math.max(w.wet, w.lying) / WET); }   // 1: tinder, 0: nothing catches
  // heat: how many squares it may still walk; by: whose doing
  light(c, heat, by) {
    const { map } = this.game.current, F = map.fire, now = this.now, from = F.get(c); if (heat < 0 || !fuel(map, c)) return false; if (from !== undefined) return false;
    if (F.size >= MOST_FIRE) { let old = -1, most = 90; for (const [k, t] of F) if (aged(t, now) > most) { most = aged(t, now); old = k; } if (old < 0) return false; F.delete(old); this.by.delete(old); }   // (the oldest ash makes room)
    F.set(c, now); this.by.set(c, { heat, by: by?.id || 0 }); return true;
  }
  // something hot came down at (x, z)
  kindle(x, z, heat, by, chance = 1) { const dry = this.dry(); if (dry <= 0 || this.luck() > chance * (0.4 + 0.6 * dry)) return false; return this.light(plotOf(this.game.current.map, x, z), heat, by); }
  update() {
    const { game } = this, { map } = game.current, F = map.fire; if (game.tick % TICK_RATE === 0) { this.weather = weatherOn(map, matchWeatherAt(game.tick / TICK_RATE, game.commander)); if (F.size) this.spread(map, F); }
    if (!F.size || game.tick % (TICK_RATE / 2)) return; const now = this.now;
    for (const p of game.players.values()) { const s = p.s; if (!p.alive || s.dead || s.ride || game.tick < p.safeTill || !burning(map, s.x, s.y, s.z, now)) continue; const c = plotOf(map, s.x, s.z), [x, z] = midOf(map, c); game.combat.harm(p, game.players.get(this.by.get(c)?.by) || p, HEAT, s.yaw, 32, { x, z }); }
    if (game.tick % TICK_RATE === 0) for (const c of map.cars || []) if (c.hp > 0 && burning(map, c.x, c.y, c.z, now)) game.garage.hurt(c, 2, game.players.get(this.by.get(plotOf(map, c.x, c.z))?.by));
  }
  spread(map, F) {
    const now = this.now, dry = this.dry(), w = map.size / PLOT, gale = this.weather.wind;
    for (const [c, from] of [...F]) {
      const t = aged(from, now), end = lasts(map, c), own = this.by.get(c); if (t > ASH) { F.delete(c); this.by.delete(c); continue; } if (t >= end) continue;
      if (dry <= 0) { F.set(c, (from - 2) & 65535); continue; }   // (rain puts it out)
      const wood = fuel(map, c) === 2; if (wood && t > 24) for (const k of rooted(map, c)) if (!map.trees.down.has(k) && map.trees.r[k] < THIN && this.luck() < 0.12) fell(map, k, 1e9, WIND[0] + this.luck() - 0.5, WIND[1] + this.luck() - 0.5);
      if (t < 2 || own.heat < 1) continue;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const x = c % w + i, z = Math.floor(c / w) + j; if ((!i && !j) || x < 0 || z < 0 || x >= w || z >= w) continue; const l = Math.sqrt(i * i + j * j), with_ = (i * WIND[0] + j * WIND[1]) / l, n = z * w + x;
        if (F.has(n) || this.luck() > 0.075 * dry / l * Math.max(0.12, 1 + with_ * (0.6 + 1.6 * gale)) * (fuel(map, n) === 2 ? 1.3 : 1) * (wood ? 0.6 : 1)) continue; this.light(n, own.heat - l, { id: own.by });
      }
    }
  }
}
