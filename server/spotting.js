import { contribute } from './statistics.js';
// Who has been spotted: whom the other side sees on its small map (public/js/minimap.js). One is spotted when a bot of theirs
// has him in sight, when one of their people keeps his crosshair on him with a clear view, and when he fires near one of
// them. A few seconds later he is forgotten. The whole side shares it, and one bit of the snapshot tells it (writePlayer).
import { AIR } from '../shared/sky.js';
import { meet, shoulder } from '../shared/bullets.js';
import { friends } from '../shared/battle.js';
import { TICK_RATE, fights } from '../shared/sim.js';
import { hid } from './bots.js';
import { veiled } from '../shared/smoke.js';

// EVERY: ticks between two looks; LOOKS: how many in a row it takes; SEEN, HEARD: for how long; EARS: how far a shot gives one away (m)
export const EVERY = 10, LOOKS = 2, SEEN = 4 * TICK_RATE, HEARD = 2.5 * TICK_RATE, EARS = 70;
const FAR = 150, ZOOMED = 260, IN_GRASS = 25, WIDTH = 1.6, NARROW = Math.cos(0.035);   // (m; how far beside someone the crosshair may be, and at least 2 degrees)
const up = (p) => p.alive && !p.target && !p.s.dead && p.s.hp > 0, there = (p) => p.alive && !p.target && fights(p.s) && p.s.air !== AIR.RIDE;
export class Spotting {
  constructor(battle) { this.battle = battle; }
  get players() { return this.battle.game.players; }
  tell(q, ticks) { q.spottedTill = Math.max(q.spottedTill || 0, this.battle.game.tick + ticks); }
  mark(p) {
    const q = this.sees(p);
    if (!q) return false;
    this.tell(q, SEEN);
    contribute(this.battle.game, q, p, 0, this.battle.game.tick + SEEN);
    return true;
  }
  update() {
    const now = this.battle.game.tick;
    for (const p of this.players.values()) {
      if (there(p) && p.loud === now - 1) this.hear(p);
      if (there(p) && (now + p.id) % EVERY === 0) { const q = p.bot ? (this.battle.bots.still(p) ? null : p.bot.foe) : this.sees(p);   // (one who stands still for testing keeps his last foe, and tells nobody)
        if (!p.bot) { p.eyed = q && q === p.eyes ? p.eyed + 1 : 1; p.eyes = q; } if (q && there(q) && (p.bot || p.eyed >= LOOKS)) { this.tell(q, SEEN); contribute(this.battle.game, q, p, 0, now + SEEN); } }
      p.spotted = there(p) && now < (p.spottedTill || 0);
    }
  }
  // he fired: whoever of the other side is near knows where
  hear(p) { for (const q of this.players.values()) if (q !== p && up(q) && !friends(p, q) && Math.hypot(q.s.x - p.s.x, q.s.z - p.s.z) < EARS) return this.tell(p, HEARD); }
  // whom a person has his crosshair on, or null. As the bots do (see in bots.js): not through hills, houses, smoke or thick branches
  sees(p) {
    const { map } = this.battle.game.current, s = p.s, [x, y, z] = shoulder(s), c = Math.cos(s.aimPitch), ax = Math.sin(s.aimYaw) * c, ay = Math.sin(s.aimPitch), az = Math.cos(s.aimYaw) * c, far = s.aim ? ZOOMED : FAR, list = [];
    for (const q of this.players.values()) {
      if (q === p || !there(q) || friends(p, q)) continue; const m = q.s, h = m.ride ? 1 : m.prone ? 0.4 : m.crouch ? 0.9 : 1.35, u = m.x - x, v = m.y + h - y, w = m.z - z, d = Math.hypot(u, v, w), on = u * ax + v * ay + w * az;
      if (on <= 0 || d > (m.prone && hid(m, map) ? IN_GRASS : far) || (on / d < NARROW && Math.sqrt(Math.max(0, d * d - on * on)) > WIDTH)) continue; list.push([d, q, h]);
    }
    list.sort((a, b) => a[0] - b[0]);
    for (const [d, q, h] of list.slice(0, 3)) { const m = q.s, hit = meet(map, x, y, z, m.x, m.y + h, m.z); if ((!hit || (m.ride && hit.what === 'metal')) && !veiled(map.smokes, this.battle.game.tick, x, y, z, m.x, m.y + h, m.z) && this.battle.bots.clear(map, { x, z }, m, d, y, m.y + h) >= 0.3) return q; } return null;
  }
}
