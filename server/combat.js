// The fight, decided here: bullets in the air, what they hit, damage, going down, being helped up, dying.
// A hit is looked for where the others stood on the shooter's screen: every soldier's last half second is kept, and a
// bullet flies among them as they were that much earlier (at most MAX_BACK ticks).
import { fly, lost, strike } from '../shared/bullets.js';
import { BTN, DT, REACH, TICK_RATE, isDown, toFallen, flinch, knock, perish, revive } from '../shared/sim.js';
import { GUNS, damageAt } from '../shared/weapons.js';
import { writeFell, writeHit, writeHurt } from '../shared/protocol.js';
import { wrapAngle } from '../fieldkit/core/math.js';

const KEEP = 32, MAX_BACK = 28, SAFE = 2 * TICK_RATE, HEAL_AFTER = 5 * TICK_RATE, BLEED = 25 * TICK_RATE, HELP = 2.5 * TICK_RATE, GIVE_UP = TICK_RATE;
export const WAIT = 3 * TICK_RATE, CALM = 6 * TICK_RATE;   // ticks from death to dropping in again; and since last being hit, to leave a fight by the map

// how many ticks back `see` (protocol.js) lies from now
export function ticksBack(now, see) { const d = ((now * 4 - see) & 65535) / 4; return d > 8192 ? 0 : Math.min(MAX_BACK, d); }

export class Combat {
  // harmless: hits count and show, but nobody loses anything (the benchmark, which must stay the same fight)
  constructor(game, { harmless = false } = {}) { this.game = game; this.harmless = harmless; this.bullets = []; this.pose = {}; }
  fresh(p) { Object.assign(p, { blood: 0, helped: 0, help: 0, quit: 0, hurtAt: -1e9, deadAt: 0, safeTill: this.game.tick + SAFE, past: p.past || Array.from({ length: KEEP }, () => ({ tick: -1 })) }); for (const q of p.past) q.tick = -1; }
  shoot(p, b, back) { p.safeTill = 0; if (b.met) return; b.by = p; b.back = back; this.bullets.push(b); }

  // soldier p as it was at a tick (between two: in between)
  at(p, tick) {
    const i = Math.floor(tick), k = tick - i, a = p.past[i % KEEP], b = p.past[(i + 1) % KEEP], o = this.pose; if (tick >= this.game.tick || a.tick !== i) return p.s; if (b.tick !== i + 1 || k < 0.01) return a;
    if (Math.abs(a.x - b.x) + Math.abs(a.z - b.z) > 3) return a; Object.assign(o, a); o.x += (b.x - a.x) * k; o.y += (b.y - a.y) * k; o.z += (b.z - a.z) * k; o.yaw += wrapAngle(b.yaw - a.yaw) * k; return o;
  }
  update() {
    const { game } = this, map = game.current.map, now = game.tick, cars = map.cars || [], boxes = cars.map((c) => c.box); this.boxes ??= []; this.boxes[now % KEEP] = boxes;   // (cars too are met where the shooter saw them)
    for (const p of game.players.values()) { if (!p.alive) continue; const q = p.past[now % KEEP], s = p.s; q.tick = now; q.x = s.x; q.y = s.y; q.z = s.z; q.yaw = s.yaw; q.vx = s.vx; q.vz = s.vz; q.crouch = s.crouch; q.act = s.act; q.actT = s.actT; q.ride = s.ride; }
    this.bullets = this.bullets.filter((b) => {
      const then = b.back > 0 && this.boxes[(now - Math.round(b.back) + KEEP) % KEEP]; if (then && then.length === cars.length) cars.forEach((c, i) => { c.box = then[i]; }); const ax = b.x, ay = b.y, az = b.z, from = b.gone, met = fly(map, b, DT), bx = met ? met.x : b.x, by = met ? met.y : b.y, bz = met ? met.z : b.z; let hit = null, who = null;
      for (const p of game.players.values()) { if (p === b.by || !p.alive || p.s.dead) continue; const h = strike(this.at(p, now - b.back), ax, ay, az, bx, by, bz); if (h && (!hit || h.t < hit.t)) { hit = h; who = p; } }
      if (hit) this.wound(who, b.by, GUNS[b.gun], from + (b.gone - from) * hit.t, hit, b); return !hit && !met && !lost(map, b);
    }); cars.forEach((c, i) => { c.box = boxes[i]; });
    for (const p of game.players.values()) if (p.alive) this.live(p, now);
  }
  wound(p, by, gun, dist, hit, b) {
    const now = this.game.tick; if (now < p.safeTill || p.s.dead) return; const head = hit.part === 'head', n = Math.round(damageAt(gun, dist) * (head ? gun.head : hit.part === 'legs' ? gun.legs : 1)); let flags = head ? 1 : 0;
    const v = Math.hypot(b.vx, b.vz) || 1, way = Math.atan2(b.vx / v * 2.5 + p.s.vx, b.vz / v * 2.5 + p.s.vz);   // he falls the way the shot and his own speed carry him
    flinch(p.s, hit.part, hit.arm); this.harm(p, by, n, way, flags);
  }
  // n: how much; way: how he falls if it is too much; by: whose doing
  harm(p, by, n, way, flags = 0) {
    const now = this.game.tick, head = flags & 1; p.hurtAt = now;
    if (!this.harmless) {
      if (p.s.hp === 0) { p.blood = Math.max(0, p.blood - n); if (!p.blood) flags |= 4; } else { p.s.hp = Math.max(0, p.s.hp - n); if (!p.s.hp) flags |= head ? 4 : 2; }
      if (flags & 2) { knock(this.game.current.map, p.s, way); p.blood = 100; p.downAt = now; } if (flags & 4) this.die(p, way); if (flags & 6) writeFell(this.game.events.push(), by.id, p.id, flags);
      if (!p.bot) writeHurt(p.events.push(), by.s.x, by.s.z, Math.min(255, n));
    }
    if (!by.bot) writeHit(by.events.push(), p.id, flags);
  }
  die(p, way = null) { perish(this.game.current.map, p.s, way); p.blood = p.helped = p.help = 0; p.deadAt = this.game.tick; }
  live(p, now) {
    const s = p.s; if (s.dead) return; const use = !!(s.buttons & BTN.USE);
    if (s.hp > 0) {
      if (s.hp < 100 && now - p.hurtAt > HEAL_AFTER && now % 6 === 0) s.hp++;
      const q = use && !isDown(s) && s.grounded && !s.ride ? this.fallen(p) : null; if (!q) { p.help = p.helped = 0; return; }   // helping someone up
      p.help = q.help = (p.whom === q ? p.help : 0) + 1; p.whom = q; q.helpAt = now; p.helped = q.helped = Math.min(100, Math.round(p.help / HELP * 100)); if (p.help >= HELP) { revive(this.game.current.map, q.s, 40); q.blood = q.helped = q.help = p.help = p.helped = 0; q.hurtAt = now; q.safeTill = now + TICK_RATE; }
      return;
    }
    if (now - (p.helpAt ?? -9) > 2) { p.helped = 0; if ((now - p.downAt) % Math.round(BLEED / 100) === 0) p.blood--; }   // bleeding, unless someone is helping
    p.quit = use ? p.quit + 1 : 0; if (p.blood <= 0 || p.quit >= GIVE_UP) { this.die(p); writeFell(this.game.events.push(), p.id, p.id, 4); }
  }
  // the nearest one down within reach
  fallen(p) { let best = null, d = REACH; for (const q of this.game.players.values()) { if (q === p || !q.alive || q.s.dead || q.s.hp > 0) continue; const l = toFallen(q.s, p.s.x, p.s.z); if (l < d && Math.abs(q.s.y - p.s.y) < 1.5) { d = l; best = q; } } return best; }
}
