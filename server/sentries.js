import { fired } from './service.js';
// The sentry guns that stand about (shared/sentry.js): whom each sees, how it turns and fires, what it can take. To the bots of
// the other side one is somebody like any other (`all`, asked for in bots.js): they see it, shoot at it and take cover from it.
import { wrapAngle, clamp } from '../fieldkit/core/math.js';
import { AIR } from '../shared/sky.js';
import { friends, POINTS, WHY } from '../shared/battle.js';
import { BLASTS, BOOM, fades } from '../shared/blast.js';
import { meet } from '../shared/bullets.js';
import { SENTRY, sentryBullet } from '../shared/sentry.js';
import { TICK_RATE, groundAt } from '../shared/sim.js';
import { GUNS, damageAt } from '../shared/weapons.js';
import { hid } from './bots.js';
import { veiled } from '../shared/smoke.js';

const LOOK = 6, IN_GRASS = 9, MOST = 32, TURN = SENTRY.turn / TICK_RATE, ON = 0.05, KEEPS = 40;   // LOOK: ticks between two looks round; KEEPS: how long it stays turned to where it lost someone
export class Sentries {
  constructor(game) { this.game = game; this.list = []; this.next = 1; }
  clear() { for (const q of this.list) this.gone(q); this.list = []; this.tell(); }
  tell() { this.game.current.map.sentries = this.list; }
  gone(q) { q.alive = false; q.s.dead = true; q.s.hp = 0; q.foe = null; }
  // each has one at a time: the last
  put(p, b) {
    for (const q of this.list) if (q.by === p) this.gone(q); this.list = this.list.filter((q) => q.alive); if (this.list.length >= MOST) this.gone(this.list.shift()); const id = this.next; this.next = this.next % 255 + 1;
    // (s and alive: as a soldier has them, crouching, so that whoever looks for soldiers finds it too)
    const q = { id, by: p, sentry: true, alive: true, team: p.team || 0, x: b.x, y: b.y, z: b.z, yaw: b.yaw, home: b.yaw, pitch: 0, hp: SENTRY.hp, left: SENTRY.rounds, till: this.game.tick + SENTRY.lasts * TICK_RATE, foe: null, on: 0, cool: 0, shots: 0, fired: -1e9, low: false, seen: 0 };
    q.s = { id: 0, x: b.x, y: b.y, z: b.z, vx: 0, vy: 0, vz: 0, yaw: b.yaw, hp: 100, air: 0, ride: 0, weapon: 0, act: 0, actT: 0, crouch: true, prone: false, aim: false, dead: false, eye: SENTRY.eye }; this.list.push(q); this.tell(); return q;
  }
  // is o somebody it shoots at, and can it see him?
  foe(q, o) {
    const s = o.s, d = Math.hypot(s.x - q.x, s.z - q.z), { map } = this.game.current; if (!o.alive || o === q.by || o.target || s.dead || s.hp <= 0 || s.air === AIR.RIDE || s.ride || d > SENTRY.reach || friends(o, q) || this.game.tick < o.safeTill || (s.prone && d > IN_GRASS && hid(s, map))) return 0;
    const [x, y, z] = this.point(o), y0 = q.y + SENTRY.eye; if (Math.abs(Math.atan2(y - y0, d)) > SENTRY.tilt || meet(map, q.x, y0, q.z, x, y, z) || veiled(map.smokes, this.game.tick, q.x, y0, q.z, x, y, z)) return 0; return this.game.battle && this.game.battle.bots.clear(map, q, s, d, y0, y) < 0.3 ? 0 : d || 0.1;
  }
  point(o) { const s = o.s; return [s.x, s.y + (s.prone ? 0.25 : s.crouch ? 0.75 : 1.15), s.z]; }
  update() {
    const { game } = this, now = game.tick, { map } = game.current; if (!this.list.length) return;
    for (const q of this.list) {
      if (now >= q.till || q.left <= 0 || q.hp <= 0 || (q.by.team || 0) !== q.team || !(q.by.bot || game.players.get(q.by.id) === q.by)) { this.gone(q); continue; }
      if (now % 30 === 0) q.y = q.s.y = groundAt(map, q.x, q.z, q.y + 0.2);   // (the floor under it may have been shot away)
      if (map.cars?.some((c) => Math.hypot(c.vx, c.vz) > 1.5 && Math.abs(c.y - q.y) < 2.5 && Math.hypot(c.x - q.x, c.z - q.z) < 1.9)) { this.hurt(q, 1000, null); continue; }
      q.low = q.till - now < 10 * TICK_RATE || q.left < SENTRY.rounds * 0.2; if (q.cool) q.cool--;
      if ((now + q.id) % LOOK === 0) { let best = null, far = 1e9; for (const o of game.players.values()) { const d = this.foe(q, o); if (d && d * (o === q.foe ? 0.6 : 1) < far) { far = d * (o === q.foe ? 0.6 : 1); best = o; } } if (best !== q.foe) q.on = 0; if (best) q.seen = now; q.foe = best; }
      let to = q.home + Math.sin((now + q.id * 40) / 95) * 0.9, up = 0, pace = TURN * 0.35;   // (nobody there: it looks from side to side)
      if (q.foe) { const [x, y, z] = this.point(q.foe), d = Math.hypot(x - q.x, z - q.z), t = d / GUNS[SENTRY.gun].speed; to = Math.atan2(x + q.foe.s.vx * t - q.x, z + q.foe.s.vz * t - q.z); up = clamp(Math.atan2(y - q.y - SENTRY.eye, d), -SENTRY.tilt, SENTRY.tilt); pace = TURN; } else if (now - q.seen < KEEPS) { to = q.yaw; up = q.pitch; }
      const off = wrapAngle(to - q.yaw); q.yaw = wrapAngle(q.yaw + clamp(off, -pace, pace)); q.pitch += clamp(up - q.pitch, -TURN, TURN); if (!q.foe) continue; if (Math.abs(off) < ON + pace) q.on++;
      if (q.on >= SENTRY.locks && Math.abs(off) < ON + pace && !q.cool) this.fire(q);
    }
    if (this.list.some((q) => !q.alive)) this.list = this.list.filter((q) => q.alive); this.tell();
  }
  fire(q) { q.cool = GUNS[SENTRY.gun].every; q.left--; q.shots = (q.shots + 1) & 255; q.fired = this.game.tick; const b = sentryBullet(q, q.shots); b.by = q.by; b.from = q.s; b.back = 0; fired(this.game, q.by, b, false); this.game.combat.bullets.push(b); }
  hurt(q, n, by) {
    if (!q.alive || (by && (by === q.by || friends(by, q)))) return false; q.hp -= n; if (q.hp > 0) return true; q.hp = 0; this.gone(q);
    if (by && this.game.battle && by !== q.by) this.game.battle.gain(by, POINTS.sentry, WHY.SENTRY, q.by.id); this.game.combat.blast(BOOM.sentry, q.x, q.y + 0.6, q.z, by || q.by); return true;
  }
  // a bullet struck it
  struck(q, b) { const g = GUNS[b.gun]; return this.hurt(q, damageAt(g, b.gone) * SENTRY.soft * (g.metal ? 2 : 1), b.by); }
  blast(kind, x, y, z, by) { const B = BLASTS[kind]; for (const q of [...this.list]) { const k = fades(B, Math.hypot(q.x - x, q.y + 0.5 - y, q.z - z)); if (k > 0.05 && B.damage) this.hurt(q, B.damage * k * 1.2, by); } }
}
