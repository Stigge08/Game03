import { explosiveUse } from './service.js';
// Fire that was called in (shared/strike.js): the flare flies, burns, and then the shells come, each told to everyone a
// little before it lands. They hurt as any blast does, and count as the caller's.
import { CALLS } from '../shared/strike.js';
import { TICK_RATE } from '../shared/sim.js';
import { heightAt, waterAt } from '../shared/terrain.js';
import { topAt as floorAt } from '../shared/houses.js';
import { writeFlare, writeShell } from '../shared/protocol.js';

const TOLD = 1.6 * TICK_RATE;
export class Strikes {
  constructor(game, luck = Math.random) { this.game = game; this.luck = luck; this.list = []; this.shells = []; }
  clear() { this.list = []; this.shells = []; }
  // f: the flare that soldier p fires now
  call(p, f) {
    const { game } = this, C = CALLS[f.call], now = game.tick, base = game.battle?.bases[p.team - 1], from = base ? Math.atan2(f.tx - base.x, f.tz - base.z) : Math.atan2(f.tx - p.s.x, f.tz - p.s.z), first = now + Math.round((f.lasts + C.after) * TICK_RATE); writeFlare(game.events.push(), p.id, f); this.list.push({ x: f.tx, y: f.ty, z: f.tz, team: p.team, by: p, lit: now + f.lasts * TICK_RATE, wide: C.wide + C.long, till: first + C.shells * C.every * TICK_RATE });
    const service = explosiveUse(game, p, 'strike' + f.call);
    for (let i = 0; i < C.shells; i++) {
      const a = this.luck() * Math.PI * 2, r = Math.sqrt(this.luck()) * C.wide, l = C.long * (C.shells > 1 ? i / (C.shells - 1) * 2 - 1 : 0), x = f.tx + Math.sin(a) * r + Math.sin(from) * l, z = f.tz + Math.cos(a) * r + Math.cos(from) * l, map = game.current.map; if (Math.abs(x) > map.half - 2 || Math.abs(z) > map.half - 2) continue;
      const w = waterAt(map, x, z), y = Math.max(floorAt(map, x, z, 1e4, heightAt(map, x, z)), w ?? -1e9) + 0.3;   // (or on a roof)
      this.shells.push({ service, call: f.call, x, y, z, from, at: first + Math.round(i * C.every * TICK_RATE), by: p, told: false });
    }
  }
  update() {
    const { game } = this, now = game.tick; if (!this.shells.length && !this.list.length) return; this.list = this.list.filter((q) => now < q.till);
    this.shells = this.shells.filter((q) => { if (!q.told && q.at - now <= TOLD) { q.told = true; writeShell(game.events.push(), q.call, q.x, q.y, q.z, q.from, Math.max(0, q.at - now)); } if (now < q.at) return true; game.combat.blast(CALLS[q.call].blast, q.x, q.y, q.z, game.players.get(q.by.id) === q.by ? q.by : null, false, { strike: true, kit: 3, service:q.service }); return false; });
  }
  // the marked spot that soldier p should run from, or null: once the flare burns there
  near(p) { return this.list.find((q) => this.game.tick > q.lit && q.team !== p.team && Math.hypot(q.x - p.s.x, q.z - p.s.z) < q.wide + 9) || null; }
}

