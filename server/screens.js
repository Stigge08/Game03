// The smoke tanks throw to get away (shared/smoke.js): anyone in the crew asks for it with the key for grenades, and a crew of
// bots does when something has hit the tank hard.
import { SMOKE, cloudsOf, potOf } from '../shared/smoke.js';
import { cogOf, heading } from '../shared/car.js';
import { writeSmoke } from '../shared/protocol.js';

const throws = (c) => c.kind > 0 && c.kind % 2 === 0;   // tank, attack boat, amphibious transport
export class Screens {
  constructor(game) { this.game = game; this.list = []; }
  clear() { this.list = []; this.tell(); }
  tell() { this.game.current.map.smokes = this.list; }   // (whoever looks through it: bots.js, emplacements.js)
  throw(c) {
    const { game } = this, i = game.current.map.cars.indexOf(c), now = game.tick; if (i < 0 || !throws(c) || c.hp <= 0 || now - (c.smoked ?? -1e9) < SMOKE.again) return false;
    c.smoked = now; const y = c.y - cogOf(c), yaw = heading(c) + (c.gy || 0); this.list.push({ at: now, clouds: cloudsOf(c.x, y, c.z, yaw) }); writeSmoke(game.events.push(), i + 1, c.x, y, c.z, yaw); this.tell(); return true;
  }
  // a smoke grenade goes off where it lies (combat.js)
  pop(g) { const yaw = g.x * 7 + g.z * 3, { events } = this.game, w = events.push(); writeSmoke(w, 0, g.x, g.y, g.z, yaw); const { x, y, z } = g; this.list.push({ at: this.game.tick, clouds: potOf(x, y, z, yaw) }); this.tell(); }
  asked(p) { const c = this.game.current.map.cars?.[p.s.ride - 1]; if (c && p.alive && !p.s.dead) this.throw(c); }
  update() {
    const { game } = this, now = game.tick; if (this.list.length && now - this.list[0].at > SMOKE.lasts) this.list.shift(); if (game.current.map.smokes !== this.list) this.tell();
    for (const c of game.current.map.cars || []) { if (!throws(c)) continue; const lost = (c.hpWas ?? c.hp) - c.hp; c.hpWas = c.hp; if (lost < 10 || c.hp <= 0) continue; const crew = c.seats.map((id) => id && game.players.get(id)).filter(Boolean); if (crew.length && crew.every((p) => p.bot && !p.bot.hold)) this.throw(c); }
  }
}
