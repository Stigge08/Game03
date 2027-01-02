import { LUNG, below } from '../shared/swim.js';
import { HANGS, SHAKEN, drop } from '../shared/grapple.js';
import { rattle } from '../shared/heli.js';
import { explosiveUse, fired, hitEnemy } from './service.js';
import { contribute, count } from './statistics.js';
// The fight, decided here: bullets in the air, what they hit, damage, going down, being helped up, dying.
// A hit is looked for where the others stood on the shooter's screen: every soldier's last half second is kept, and a
// bullet flies among them as they were that much earlier (at most MAX_BACK ticks).
import { helpTime } from '../shared/classes.js';
import { blastTyres, hitTyre } from './tyres.js';
import { shootLights, shootHeadlights, blastLights, blastPosts, meetPost, hitsFlashlight } from './lighting.js';
import { fly, lost, strike } from '../shared/bullets.js';
import { AIR, BTN, DT, REACH, TICK_RATE, getsUp, hipsOf, isDown, toFallen, flinch, knock, perish, revive } from '../shared/sim.js';
import { GUNS, damageAt } from '../shared/weapons.js';
import { POT } from '../shared/smoke.js';
import { BLASTS, BOOM, FUSE, caught, fades, toss } from '../shared/blast.js';
import { weak } from '../shared/tank.js';
import { KIND as BOAT, SOFT, worth } from '../shared/boat.js';
import { GUNNER, KIND as AMPHIB, SOFT as THIN, worth as harms } from '../shared/amphib.js';
import { alongOf, flies, shove, toWorld } from '../shared/car.js';
import { friends, idle } from '../shared/battle.js';
import { heightAt } from '../shared/terrain.js';
import { fell, near } from '../shared/trees.js';
import { writeBlast, writeFell, writeGlance, writeHit, writeHurt, writeThrown } from '../shared/protocol.js';
import { wrapAngle } from '../fieldkit/core/math.js';

const KEEP = 32, MAX_BACK = 28, SAFE = 2 * TICK_RATE, HEAL_AFTER = 5 * TICK_RATE, BLEED = 25 * TICK_RATE, GIVE_UP = TICK_RATE;
export const WAIT = 3 * TICK_RATE, CALM = 6 * TICK_RATE;   // ticks from death to dropping in again; and since last being hit, to leave a fight by the map

// how many ticks back `see` (protocol.js) lies from now
export function ticksBack(now, see) { const d = ((now * 4 - see) & 65535) / 4; return d > 8192 ? 0 : Math.min(MAX_BACK, d); }

const DROWNS = 10;   // each half second under water without breath
export class Combat {
  // harmless: hits count and show, but nobody loses anything (the benchmark, which must stay the same fight)
  constructor(game, { harmless = false } = {}) { this.game = game; this.harmless = harmless; this.bullets = []; this.nades = []; this.later = []; this.pose = {}; }   // later: [tick, what then happens]
  fresh(p) { p.contributors = p.spotter = null; Object.assign(p, { blood: 0, helped: 0, help: 0, quit: 0, felledBy: null, hurtAt: -1e9, deadAt: 0, safeTill: this.game.tick + SAFE, spottedTill: 0, past: p.past || Array.from({ length: KEEP }, () => ({ tick: -1 })) }); for (const q of p.past) q.tick = -1; }
  mark(p) { writeHit(p.events.push(), 0, 0); }
  shoot(p, b, back) {
    if (b.pack) return this.game.packs.drop(p, b);
    if (b.sentry) return this.game.sentries.put(p, b);
    if (b.charge) return this.game.charges.put(p, b);
    if (b.setOff) return this.game.charges.setOff(p);
    if (b.mend) return this.game.repairs.work(p);
    p.safeTill = 0;
    p.fired = this.game.tick;
    b.by = p;
    b.kit = p.s.kit;
    if (b.base) this.game.guns.manned(p);
    if (b.flare) return this.game.strikes.call(p, b);
    if (b.smoke || b.nade) {
      if (!b.smoke) b.service = explosiveUse(this.game, p, 'grenade');
      this.nades.push(b);
      writeThrown(this.game.events.push(), p.id, b);
      return;
    }
    const rocket = GUNS[b.gun].blast;
    fired(this.game, p, b, rocket !== undefined);
    p.loud = this.game.tick;
    if (b.met) {
      if (rocket !== undefined) this.blast(rocket, b.met.x, b.met.y, b.met.z, p, false, { kit: b.kit, service: b.service, impact: b.met });
      else if (b.met.sentry) {
        if (!this.harmless && this.game.sentries.struck(b.met.sentry, b) && !p.bot) writeHit(p.events.push(), 0, 0);
      } else if (b.met.house && !this.harmless) this.game.ruins.bullet(b.met.house, b.met.block, b.met.x, b.met.y, b.met.z, p);
      return;
    }
    b.back = rocket === undefined ? back : 0;
    this.bullets.push(b);
  }

  // soldier p as it was at a tick (between two: in between)
  at(p, tick) {
    const i = Math.floor(tick), k = tick - i, a = p.past[i % KEEP], b = p.past[(i + 1) % KEEP], o = this.pose; if (tick >= this.game.tick || a.tick !== i) return p.s; if (b.tick !== i + 1 || k < 0.01) return a;
    if (Math.abs(a.x - b.x) + Math.abs(a.z - b.z) > 3) return a; Object.assign(o, a); o.x += (b.x - a.x) * k; o.y += (b.y - a.y) * k; o.z += (b.z - a.z) * k; o.yaw += wrapAngle(b.yaw - a.yaw) * k; return o;
  }
  // came down without a parachute: how hard, in m/s. Over 15.6 (about 12 m) nobody gets up again
  landed(p) { const v = p.s.fell, n = Math.round((v - 8.5) * 14); p.s.fell = 0; if (n < 1 || !p.alive || p.s.dead || p.s.hp <= 0) return; if (n > 99) p.s.air = 2; this.harm(p, p, n, null, 0); if (n > 99) p.s.air = 0; }
  update() {
    for (const p of this.game.players.values()) if (p.s.fell) this.landed(p);
    if (this.later.length) { const due = this.later.filter((q) => q[0] <= this.game.tick); if (due.length) { this.later = this.later.filter((q) => q[0] > this.game.tick); for (const q of due) this.game.part('a blast', q[1]); } }
    const ends = [], { game } = this, map = game.current.map, now = game.tick, cars = map.cars || [], boxes = cars.map((c) => c.box); this.boxes ??= []; this.boxes[now % KEEP] = boxes;   // (cars too are met where the shooter saw them)
    for (const p of game.players.values()) { if (!p.alive) continue; const q = p.past[now % KEEP], s = p.s; q.tick = now; q.x = s.x; q.y = s.y; q.z = s.z; q.yaw = s.yaw; q.aimYaw = s.aimYaw; q.aimPitch = s.aimPitch; q.aim = s.aim; q.weapon = s.weapon; q.air = s.air; q.vx = s.vx; q.vz = s.vz; q.crouch = s.crouch; q.prone = s.prone; q.act = s.act; q.actT = s.actT; q.ride = s.ride; q.hang = s.hang; q.swim = s.swim; q.swimT = s.swimT; }
    this.nades = this.nades.filter((g) => { toss(map, g, DT); if (g.smoke) { if (g.t < POT.fuse) return true; if (!g.wet) game.screens.pop(g); return false; } if (g.t < FUSE) return true; ends.push([BOOM.grenade, g.x, g.y + 0.05, g.z, g.by, false, { kit: g.kit, service:g.service }]); return false; });
    this.bullets = this.bullets.filter((b) => {
      const then = b.back > 0 && this.boxes[(now - Math.round(b.back) + KEEP) % KEEP]; if (then && then.length === cars.length) cars.forEach((c, i) => { c.box = then[i]; }); const ax = b.x, ay = b.y, az = b.z, from = b.gone, met = fly(map, b, DT), bx = met ? met.x : b.x, by = met ? met.y : b.y, bz = met ? met.z : b.z; let hit = null, who = null;
      for (const p of game.players.values()) { if (p === b.by || !p.alive || p.s.dead || p.s.air === AIR.RIDE) continue; const mate = friends(b.by, p); if (mate && (b.by.bot || b.from || !p.s.helmet || GUNS[b.gun].blast !== undefined)) continue; const h = strike(this.at(p, now - b.back), ax, ay, az, bx, by, bz, map); if (h && (!mate || h.part === 'head') && (!hit || h.t < hit.t)) { hit = h; who = p; } }
      for (const c of cars) { const x = bx - ax, z = bz - az, t = Math.max(0, Math.min(1, ((c.x - ax) * x + (c.z - az) * z) / (x * x + z * z || 1))); if (Math.hypot(ax + x * t - c.x, az + z * t - c.z) < (c.kind ? 8 : 4) && Math.abs(ay + (by - ay) * t - c.y) < 3 && !c.seats.includes(b.by.id)) c.shotAt = now; }   // (nobody drops in on a car under fire: squads.js)
      const laid = game.charges.list.length && !this.harmless && game.charges.shot(ax, ay, az, hit ? ax + (bx - ax) * hit.t : bx, hit ? ay + (by - ay) * hit.t : by, hit ? az + (bz - az) * hit.t : bz, b.by); if (laid) { this.later.push([now, () => game.charges.go(laid)]); return false; }
      if (!this.harmless) {
        const end = hit?.t ?? 1;
        shootLights(map, ax, ay, az, bx, by, bz, end);
        for (const c of cars) shootHeadlights(c, ax, ay, az, bx, by, bz, end);
        for (const p of game.players.values()) {
          if (p === b.by || !p.alive || p.s.dead || !p.s.hp || p.s.lightBroken || friends(b.by, p)) continue;
          if (hitsFlashlight(this.at(p, now - b.back), ax, ay, az, bx, by, bz, end)) p.s.lightBroken = true;
        }
      }
      const kind = GUNS[b.gun].blast, pole = kind === undefined || this.harmless ? -1 : meetPost(map, ax, ay, az, bx, by, bz, hit?.t ?? 1); if (pole >= 0) { ends.push([kind, ax + (bx - ax) * pole, ay + (by - ay) * pole, az + (bz - az) * pole, b.by, false, { kit: b.kit, service: b.service }]); return false; }   // (the post of a streetlight)
      if (kind !== undefined && (hit || met)) {
        const t = hit ? Math.max(0, hit.t - 0.02) : 1, v = Math.hypot(b.vx, b.vy, b.vz) || 1, off = hit ? 0 : 0.15;
        const source = { kit: b.kit, service: b.service, impact: hit ? null : met };
        ends.push([kind, ax + (bx - ax) * t - b.vx / v * off, ay + (by - ay) * t - b.vy / v * off,
          az + (bz - az) * t - b.vz / v * off, b.by, !hit && met.what === 'metal', source]);
        return false;
      }
      if (!hit && met?.house && !this.harmless) { game.ruins.bullet(met.house, met.block, met.x, met.y, met.z, b.by); game.barrels?.bullet(met.house, met.block, met.x, met.z, b.by); }
      if (!hit && met?.sentry && !this.harmless && !b.from && game.sentries.struck(met.sentry, b) && !b.by.bot) writeHit(b.by.events.push(), 0, 0);
      if (!hit && met?.of && !this.harmless && !this.ours(b.by, met.of)) { const g = GUNS[b.gun], tank = met.of.kind === 2, boat = met.of.kind === BOAT, n = tank ? (g.metal || 0) * 0.05 : met.of.kind === AMPHIB ? (g.metal || 0) * THIN : boat ? (g.metal || 0) * SOFT : g.metal ?? (met.of.kind ? g.damage[0] * 0.018 : 0); if ((tank || boat) && met.radar) met.of.radar = Math.max(0, met.of.radar - g.damage[0]);   // (bullets do nothing to a tank but shoot off its radar)
        if (met.wheel !== undefined && hitTyre(met.of, met.wheel, g.damage[0]) && !b.by.bot && !n) writeHit(b.by.events.push(), 0, 0);
        if ((tank || boat || met.of.kind === AMPHIB) && n < 0.2 && !b.by.bot && now - (b.by.glanced ?? -99) > 8) { b.by.glanced = now; writeGlance(b.by.events.push(), met.x, met.y, met.z); }
        if (n) { if (flies(met.of) && met.of.hp > 0) rattle(met.of, met.x, met.z, n); game.garage.hurt(met.of, n, b.by, false, b.kit); if (!b.by.bot && !tank && met.of.hp > 0) writeHit(b.by.events.push(), 0, 0); } }
      if (hit) this.wound(who, b.by, GUNS[b.gun], from + (b.gone - from) * hit.t, hit, b); return !hit && !met && !lost(map, b);
    }); cars.forEach((c, i) => { c.box = boxes[i]; }); for (const e of ends) game.part('a blast', () => this.blast(...e));   // (only once they are out of the lists: a blast that fails must not go off again every tick)
    for (const p of game.players.values()) if (p.alive) this.live(p, now);
  }
  // is it one of our own that sits in it? (an empty one is anybody's)
  ours(by, c) { const q = c.seats.map((id) => this.game.players.get(id)).find(Boolean); return !!q && q !== by && friends(by, q); }
  wound(p, by, gun, dist, hit, b) {
    const now = this.game.tick; if (now < p.safeTill || p.s.dead) return; const head = hit.part === 'head', off = head && p.s.helmet && !this.harmless, n = off ? 0 : head ? 100 : Math.round(damageAt(gun, dist) * (hit.part === 'legs' ? gun.legs : 1)), flags = (head ? 1 : 0) | (off ? 128 : 0); if (off) p.s.helmet = false;   // (whatever the gun: the first in the head takes the helmet, and without one it is the end)
    if (friends(by, p)) { if (off) { flinch(p.s, hit.part, hit.arm); writeHit(by.events.push(), p.id, flags); } return; }   // (a mate's, shot off by a person: for fun, so it is no attack: nobody counts it or takes cover)
    if (!p.target && by !== p && !idle(this.game.battle)) hitEnemy(by, b);
    if (off && !p.target && by !== p && by.team && p.team && !idle(this.game.battle)) {
      count(by, 'helmets', 1, b.from ? 4 : b.kit);
    }
    const sniper = gun === GUNS[8] && !b.from && !p.s.ride && !p.s.air;
    const v = Math.hypot(b.vx, b.vz) || 1, way = sniper ? Math.atan2(b.vx, b.vz) : Math.atan2(b.vx / v * 2.5 + p.s.vx, b.vz / v * 2.5 + p.s.vz);   // he falls the way the shot and his own speed carry him
    flinch(p.s, hit.part, hit.arm); this.harm(p, by, n, way, flags, b.from, { service: b.service, distance: dist, head, sniper, sentry: !!b.from, kit: b.from ? 4 : b.kit });
  }
  // n: how much; way: how he falls if it is too much (in the air and in the water he dies at once: nobody could help); by: whose doing
  harm(p, by, n, way, flags = 0, from = by.s, source) {
    if (this.game.battle?.push?.turn && by !== p) return;   // (between the rounds of Breakthrough nobody hurts anybody)
    if (p.target) return this.game.practice.struck(p, by, n, flags); const now = this.game.tick, head = flags & 1, stood = p.s.hp > 0; if (friends(by, p)) by = p; p.hurtAt = now; p.hurtFrom = from; p.hurtBy = by;
    if (!this.harmless) {
      if (stood && n > 0) contribute(this.game, p, by, Math.min(n, p.s.hp), 0, source?.kit);
      if (p.s.hp === 0) { p.blood = Math.max(0, p.blood - n); if (!p.blood) flags |= 4; } else { p.s.hp = Math.max(0, p.s.hp - n); if (!p.s.hp) flags |= head || p.s.air || p.s.swim ? 4 : 2; }
      if (stood && (flags & 2 || (flags & 4 && source?.sniper))) {
        knock(this.game.current.map, p.s, way, !!source?.grenadeLift, !!source?.sniper);
        if (flags & 2) { p.blood = 100; p.downAt = now; }
      }
      if (flags & 6 && stood) this.game.battle?.felled(p, by, !!(flags & 4), source); if (flags & 4) this.die(p, way); if (flags & 6) writeFell(this.game.events.push(), by.id, p.id, flags | (from !== by.s && this.game.sentries.list.some((q) => q.s === from) ? 64 : 0));
      if (!p.bot) writeHurt(p.events.push(), from.x, from.z, Math.min(255, n));
    }
    if (p.s.grap >= HANGS && n >= SHAKEN && p.s.hp > 0 && !this.harmless) drop(p.s);   // (hit that badly he can't hold on)
    if (!by.bot && by !== p && !(flags & 32 && !(flags & 6))) writeHit(by.events.push(), p.id, flags);
  }
  // something goes off. straight: it struck a car itself, which is worse for the car
  blast(kind, x, y, z, by, straight = false, source) {
    const { game } = this, map = game.current.map, now = game.tick, B = BLASTS[kind]; writeBlast(game.events.push(), kind, by?.id || 0, x, y, z);
    for (const p of game.players.values()) {
      if (!p.alive || p.s.dead || p.s.air === AIR.RIDE || now < p.safeTill || friends(by, p)) continue; const s = p.s, k = s.ride ? fades(B, Math.hypot(s.x - x, s.y + 0.9 - y, s.z - z)) * this.shelter(s) : caught(map, B, x, y, z, s), n = Math.round(B.damage * k); if (n < 1) continue;   // (the car takes most of it for those inside)
      const dx = s.x - x, dz = s.z - z, d = Math.hypot(dx, dz) || 1; if (!s.ride) flinch(s, 'body', 0); this.harm(p, by || p, n, Math.atan2(dx / d * 3 + s.vx, dz / d * 3 + s.vz), 16, { x, z },
        B.lift && !s.ride && !s.air && Math.hypot(dx, s.y + .9 - y, dz) <= B.lift ? { ...source, grenadeLift:true } : source);
    }
    if (this.harmless) return; if (B.heat && y - heightAt(map, x, z) < 2.5) game.fire.kindle(x, z, B.heat, by, B.lights);
    for (const c of map.cars || []) { const tank = c.kind === 2, boat = c.kind === BOAT, l = alongOf(c).map((q) => toWorld(c, q)).reduce((m, q) => Math.min(m, Math.hypot(q[0] - x, q[1] - y, q[2] - z)), 99), k = fades(B, Math.max(0, l - 0.7)); if (!k) continue; blastTyres(c, kind, x, y, z); shove(map, c, x, y, z, B.push * 0.12 * k); if (tank && Math.abs(y - c.y - 1.8) < 1.8 && k > 0.4 && B.tank > 8 && Math.hypot(x - c.x, z - c.z) > 1) c.radar = Math.max(0, c.radar - (y > c.y + 1 ? 60 : 20)); if (boat && k > 0.5 && y > c.y + 2.2) c.radar = Math.max(0, c.radar - 60); game.garage.hurt(c, boat ? worth(B) * k : c.kind === AMPHIB ? harms(B) * k : tank ? B.tank * k * weak(c, x, y, z) : B.car * k * (straight ? 1 : 0.7), by, straight && kind === BOOM.shell, source?.kit); }
    blastLights(map, B, x, y, z); blastPosts(map, B, x, y, z);
    game.ruins.blast(kind, x, y, z, by, source?.impact);
    game.sentries.blast(kind, x, y, z, by);
    game.guns.blast(kind, x, y, z, by);
    game.depots?.blast(kind, x, y, z, by);
    game.barrels?.blast(kind, x, y, z, by);
    game.charges.blast(kind, x, y, z);
    if (map.trees) for (const i of near(map, x, z, B.reach)) { const T = map.trees, dx = T.x[i] - x, dz = T.z[i] - z, d = Math.hypot(dx, dz) || 1, k = 1 - d / B.reach; if (k > 0 && y - T.y[i] < 5) fell(map, i, (B.fells ?? B.push) * k * k, dx / d, dz / d); }
  }
  // how much of a blast reaches someone in a vehicle, by where he sits: in a tank only the one in the hatch
  shelter(s) { if (s.hold) return s.hang > 0 ? 1 : 0.5; if (this.game.current.map.cars[s.ride - 1]?.kind === AMPHIB) return s.seat === GUNNER ? 0.45 : s.seat ? 0.35 : 0; return this.game.current.map.cars[s.ride - 1]?.kind % 2 === 0 && this.game.current.map.cars[s.ride - 1].kind ? (s.seat === 2 ? 0.45 : 0) : s.seat === 4 ? 0.55 : 0.25; }
  die(p, way = null) { perish(this.game.current.map, p.s, way); p.blood = p.helped = p.help = 0; p.deadAt = this.game.tick; this.game.battle?.died(p); }
  live(p, now) {
    const s = p.s; if (s.dead) return; const use = !!(s.buttons & BTN.USE);
    if (s.hp > 0) {
      if (s.lung >= LUNG && below(s) && now % 30 === 0) { this.harm(p, p, DROWNS, null, 0); if (s.dead) return; }   // (out of breath)
      if (s.hp < 100 && now - p.hurtAt > HEAL_AFTER && now % 6 === 0) s.hp++;
      const q = use && !isDown(s) && !getsUp(s) && s.grounded && !s.ride ? this.fallen(p) : null; if (!q) { p.help = p.helped = 0; return; }   // helping someone up
      p.help = q.help = (p.whom === q ? p.help : 0) + 1; p.whom = q; const need = Math.round(helpTime(s) * TICK_RATE); p.helped = Math.min(100, Math.round(p.help / need * 100)); q.helped = q.helpAt === now ? Math.max(q.helped, p.helped) : p.helped; q.helpAt = now; if (p.help >= need) {   // (two at it: each counts for themselves, and he sees how far the first is)
        revive(this.game.current.map, q.s, 40); this.game.battle?.helped(p, q); q.blood = q.helped = q.help = p.help = p.helped = 0; q.hurtAt = now; q.safeTill = now + TICK_RATE; }
      return;
    }
    if (now - (p.helpAt ?? -9) > 2) { p.helped = 0; if ((now - p.downAt) % Math.round(BLEED / 100) === 0) p.blood--; }   // bleeding, unless someone is helping
    p.quit = use ? p.quit + 1 : 0; if (p.blood <= 0 || p.quit >= GIVE_UP) { this.die(p); writeFell(this.game.events.push(), p.id, p.id, 4); }
  }
  // the nearest one down within reach
  fallen(p) { let best = null, d = REACH; const s = p.s; if (s.aid) { let l = 0.8; for (const q of this.game.players.values()) { if (q === p || !q.alive || q.s.dead || q.s.hp > 0) continue; const [x, z] = hipsOf(q.s), k = Math.hypot(x - s.ox, z - s.oz); if (k < l) { l = k; best = q; } } return best; }   // (whom he went down beside: sim.js)
    for (const q of this.game.players.values()) { if (q === p || !q.alive || q.s.dead || q.s.hp > 0 || (this.game.battle && !friends(p, q))) continue; const l = toFallen(q.s, p.s.x, p.s.z); if (l < d && Math.abs(q.s.y - p.s.y) < 1.5) { d = l; best = q; } } return best; }
}
