// What bots do with the ground they fight on: lying down, a place at a window of a house by the flag, and shooting at the tyres
// of a car that drives past. As everywhere a bot only makes up input: whether there is room to lie is prone.js, how one walks
// about in a house rooms.js, what takes the air out of a tyre tyres.js.
import { BTN, CMD, TICK_RATE, windowFor } from '../shared/sim.js';
import { inZone, other } from '../shared/battle.js';
import { meet } from '../shared/bullets.js';
import { CAR, TYRE, speedOf, toWorld, tyre } from '../shared/car.js';
import { classOf } from '../shared/classes.js';
import { army } from '../shared/houses.js';
import { BREAK, IN, goesIn } from '../shared/windows.js';
import { roomToLie } from '../shared/prone.js';
import { heightAt } from '../shared/terrain.js';
import { wrapAngle } from '../fieldkit/core/math.js';
import { Climbers } from './climbers.js';
import { Lookouts } from './lookouts.js';
import { Rooms } from './rooms.js';

const LIES = 28, CLOSE = 13, LOW_EYE = 0.55, HIGH = 0.38;            // m: nearer than LIES he doesn't lie down for somebody, nearer than CLOSE he gets up; where his eyes are; whom he can't aim at lying down, m up for each m away
const HOUSE = 26, IN_HOUSE = 1, BY_FLAG = 3, WINDOW = 0.5;            // m from the flag; bots of a side in one house, and in houses by one flag, at a time; how often he would rather go in by a window though the door is as near
const STAYS = [16, 22], AGAIN = 35;                     // s at a window, and up to so many more; s until the next
const WHEELS = [8, 75], REST = 14;                      // m: from where to where he shoots at tyres; s before anybody shoots at those of the same car again
export class Fieldcraft {
  constructor(bots) { this.bots = bots; this.game = bots.game; this.battle = bots.battle; this.luck = bots.luck; this.fresh(); }
  fresh() { this.rooms = new Rooms(); this.lookouts = new Lookouts(this); this.climbers = new Climbers(this); this.later = new WeakMap(); this.shot = new WeakMap(); }
  update() { this.rooms.update(); this.lookouts.update(); this.climbers.update(); }
  // at a window or a lookout, where he has time to aim
  windows(flag) { return !!this.game.current.map.houses?.list.some((h) => !army(h.m) && !h.works && Math.hypot(h.x - flag.x, h.z - flag.z) < HOUSE + 60); }
  posted(p) { const b = p.bot; return b.house?.phase === 'at' || !!b.watch?.there; }
  inside(p) { const H = p.bot.house; return (!!H && H.phase !== 'to') || this.climbers.up(p); }
  // ---- a few times a second (bots.js, consider) ----  f: the flag he is for
  look(p, f, flag, now) { this.climbers.look(p, f, flag, now); const C = p.bot.climb; if (C?.phase === 'on') return this.lookouts.look(p, f, flag, now); if (C) return; this.window(p, f, flag, now); this.lookouts.look(p, f, flag, now); this.low(p, flag, now); this.wheel(p, now); }

  // ---- lying down ----  b.lie: { till, why, yaw }
  low(p, flag, now) {
    const b = p.bot, s = p.s, { map } = this.game.current, lead = b.with && this.battle.squads.guide(p), down = lead?.alive && lead.s.prone;
    const up = b.run || b.aid || b.trip || b.cover || b.calling || b.shell || b.rocket || b.hunt || b.creep || b.mend || b.post || b.lay || b.house || b.leaves || b.fetch || b.with?.way || (b.foe && (b.far < CLOSE || (b.foe.s.y - s.y) / b.far > HIGH));
    if (b.lie) { const L = b.lie; if (up || (L.why === 'lead' ? !down : L.why === 'watch' ? !b.watch?.there : now > L.till || (L.why === 'foe' && !b.seen)) || (L.why === 'guard' && !inZone(flag, s))) { b.lie = null; b.lieAt = now + (L.why === 'lead' ? 1 : 7 + this.luck() * 9) * TICK_RATE; } return; }
    if (up || now < (b.lieAt || 0) || !s.grounded || s.act || s.next || s.weapon !== 1) return; const own = classOf(s).bot, likes = own.low ?? 0.35, far = own.from[0] > 80, under = now < b.under; let why = '', yaw = b.yaw, till = 0;
    if (down) { why = 'lead'; yaw = lead.s.aimYaw; } else if (b.with && !under) return;
    else if (b.watch) { if (!b.watch.there || !b.watch.at.lies) return; why = 'watch'; yaw = b.foe ? Math.atan2(b.foe.s.x - s.x, b.foe.s.z - s.z) : b.watch.at.yaw; }
    else if (b.foe && !b.foe.s.air && !b.foe.s.ride && b.far > LIES && (b.far < b.range || under) && (b.spot || under || far || likes > 0.6) && this.luck() < likes * (under ? 0.5 : 0.25)) { why = 'foe'; yaw = Math.atan2(b.foe.s.x - s.x, b.foe.s.z - s.z); till = 5 + this.luck() * (far || likes > 0.6 ? 14 : 6); }
    else if (under && !b.foe && b.seen && now < b.bare && Math.hypot(b.seen.x - s.x, b.seen.z - s.z) > LIES && this.luck() < 0.3 + likes * 0.4) { why = 'fire'; yaw = Math.atan2(b.seen.x - s.x, b.seen.z - s.z); till = 3 + this.luck() * 3; }   // (shot at in the open by somebody he can't see: down for some seconds, then on)
    else if (!b.foe && b.spot && !b.seen && flag.owner === p.team && b.bold < 0.7 && Math.hypot(b.spot[0] - s.x, b.spot[1] - s.z) < 2 && this.luck() < likes * 0.12) { why = 'guard'; const at = this.towards(p, flag); yaw = Math.atan2(at.x - s.x, at.z - s.z); till = 8 + this.luck() * 14; }
    if (!why || !roomToLie(map, { ...s, aimYaw: yaw })) return; const y = s.y + LOW_EYE;   // (no use if he sees nothing from down there)
    if (why === 'foe') { const q = b.foe.s, h = q.y + (q.prone ? 0.4 : q.crouch ? 0.9 : 1.3); if (meet(map, s.x, y, s.z, q.x, h, q.z) || this.bots.clear(map, s, q, b.far, y, h) < 0.5) return; }
    if (why === 'guard') { const X = s.x + Math.sin(yaw) * 22, Z = s.z + Math.cos(yaw) * 22; if (meet(map, s.x, y, s.z, X, heightAt(map, X, Z) + 1.3, Z)) return; }
    b.lie = { why, yaw, till: now + till * TICK_RATE };
  }
  // where they are likely to come from: the nearest flag of theirs, or their base
  towards(p, flag) { let to = null, least = Infinity; for (const f of this.battle.flags) { const d = Math.hypot(f.x - flag.x, f.z - flag.z); if (f !== flag && f.owner === other(p.team) && d < least) { least = d; to = f; } } return to || this.battle.bases[other(p.team) - 1]; }

  // ---- at a window ----  b.house: { h, again, f, plan, post, path, k, phase: 'to', 'in', 'at', 'out', till, moved, best }
  window(p, f, flag, now) {
    const b = p.bot, s = p.s, { map } = this.game.current; if (!map.houses) return; const H = b.house;
    if (H) {
      const off = b.aid || b.with || b.trip || this.battle.squads.party(p); if (H.phase === 'to') { if (H.seeks ? b.with || this.battle.squads.party(p) || H.h.again !== H.again || now > H.till : off || H.f !== f || b.run || b.cover || H.h.again !== H.again || now > H.till) { b.house = null; b.indoors = now + 10 * TICK_RATE; } return; }
      if (H.phase !== 'out' && (off || now > H.till || H.h.again !== H.again || (s.hp < 40 && !b.foe))) this.leave(p, H, now); b.aid = b.trip = b.cover = b.with = b.spot = b.way = null; b.throwing = 0; return;   // (first out, then the rest. He stays when his squad goes on: somebody has to hold it)
    }
    const at = this.rooms.house(map, s); if (at && !army(at.m) && s.y > at.y + 1.5) { const plan = this.rooms.of(map, at, now), n = plan ? this.rooms.nearest(plan, s, 2) : -1; if (n >= 0) { const path = this.rooms.way(plan, n); b.house = { h: at, again: at.again, f, plan, path, k: path.length - 1, phase: 'out', till: now, moved: now, best: Infinity }; } return; }   // (upstairs for some other reason: down again)
    const seeks = classOf(s).bot.watches, off = Math.hypot(flag.x - s.x, flag.z - s.z); if (at || !(b.spot || (seeks && off < 150 && b.wants?.window)) || b.watch || b.run || b.aid || b.cover || b.trip || b.mend || b.post || b.hunt || b.creep || b.raid || b.with || b.lay || b.lie || b.throwing || b.shell || s.weapon !== 1 || (b.foe && b.far < 24) || now < (b.indoors || 0) || now < b.under || this.battle.squads.party(p) || this.luck() > (seeks ? 0.6 : classOf(s).bot.low > 0.5 ? 0.4 : 0.3)) return;
    let n = 0; const busy = new Map(); for (const q of this.bots.all()) if (q !== p && q.alive && q.bot.house && q.team === p.team) { busy.set(q.bot.house.h, (busy.get(q.bot.house.h) || 0) + 1); if (q.bot.house.f === f) n++; } if (n >= BY_FLAG) return;
    const to = (seeks && b.wants?.to) || b.seen || this.towards(p, flag), wide = seeks ? 60 : 0; let looks = 3, best = null, most = -Infinity;
    for (const h of map.houses.list) {
      if (army(h.m) || h.works || Math.hypot(h.x - flag.x, h.z - flag.z) > HOUSE + wide || (busy.get(h) || 0) >= IN_HOUSE || now < (this.later.get(h) || 0) || this.game.ruins.falls.has(h)) continue; const plan = this.rooms.of(map, h, now); if (!plan || plan.again !== h.again) continue;
      for (const q of plan.posts) { const d = Math.hypot(q.x - flag.x, q.z - flag.z), v = (q.floor ? 5 : 0) + 12 * Math.cos(wrapAngle(Math.atan2((d > 18 && !b.wants?.to ? flag : to).x - q.x, (d > 18 && !b.wants?.to ? flag : to).z - q.z) - q.yaw)) - Math.max(0, d - 13 - wide) * 0.8 + this.luck() * 5; if (v > most && v > 0) { if (d > HOUSE) { const S = (q.sees ??= new Map()); if (!S.has(flag)) { if (!looks) continue; looks--; S.set(flag, this.lookouts.view(map, q.x, q.y + 1.58, q.z, flag)); } if (S.get(flag) < 0.4) continue; } most = v; best = { h, plan, post: q }; } }
    }
    if (!best) return; const path = this.rooms.by(best.plan, best.post.n, s, b.climbs ? -40 : this.luck() < WINDOW ? -14 : 1); b.house = { ...best, again: best.h.again, f, path, k: 0, phase: 'to', seeks, till: now + (seeks ? 30 + Math.hypot(best.post.x - s.x, best.post.z - s.z) / 2 : 14) * TICK_RATE, moved: now, best: Infinity, field: null };
  }
  leave(p, H, now) { H.phase = 'out'; H.moved = now; H.best = Infinity; H.k = this.close(p.s, H); }
  close(s, H) { let k = 0, least = Infinity; H.path.forEach((o, n) => { const d = Math.hypot(o.x - s.x, o.z - s.z) + Math.abs(o.y - s.y) * 3; if (d < least) { least = d; k = n; } }); return k; }
  // every tick: where he steps next, [x, z] or null: he stands where he should (bots.js, act)
  steps(p, i, now) {
    const b = p.bot, s = p.s, H = b.house, { path } = H, stop = (rest) => { this.later.set(H.h, now + rest * TICK_RATE); b.house = null; b.indoors = now + AGAIN * TICK_RATE; return null; }, to = (o) => [o.x - s.x, o.z - s.z], far = (o) => Math.hypot(o.x - s.x, o.z - s.z);
    if (goesIn(s.act) || s.act === BREAK) { H.moved = now; H.best = Infinity; H.leapt = true; return null; }   // (on his way through a window)
    if (H.leapt && s.grounded) { H.leapt = false; if (H.phase !== 'to') H.k = this.close(s, H); }
    if (H.phase === 'to') {
      const o = path[0], d = far(o);
      // A distant window can keep a scout circling when repeated sightings interrupt normal stuck recovery.
      if (H.seeks && d >= 0.5) {
        if (d < H.best - 4) { H.best = d; H.moved = now; }
        else if (now - H.moved > 18 * TICK_RATE) return stop(60);
      }
      if (d < 0.5) { H.phase = 'in'; H.k = 1; H.moved = now; H.best = Infinity; H.till = now + (STAYS[0] + this.luck() * STAYS[1]) * (classOf(s).bot.watches ? 2.4 : 1) * TICK_RATE; }
      else { if (H.straight === undefined || now % 15 === 0) H.straight = this.bots.engineers.straight(s, o.x, o.z); if (H.straight || d < 2.2) return to(o); const { nav } = this.battle; if (!H.field) { let at = null, least = 9; for (let v = -8; v <= 8; v += 4) for (let u = -8; u <= 8; u += 4) { const l = Math.hypot(u, v); if (l < least && nav.open(o.x + u, o.z + v)) { least = l; at = [o.x + u, o.z + v]; } } if (!at) return stop(60); H.field = (H.plan.fields ??= new Map()).get(o); if (!H.field) { H.flood ??= nav.flood(...at, H.seeks ? 210 : 60, 300); if (!(H.field = H.flood.next().value)) return to(o); H.plan.fields.set(o, H.field); } } const w = nav.next(H.field, s.x, s.z, 3); return w ? [w[0] - s.x, w[1] - s.z] : to(o); }
    }
    if (H.phase === 'at') { const o = path[path.length - 1], d = far(o); if (d > 1.5 || Math.abs(o.y - s.y) > 1) { H.phase = 'in'; H.k = this.close(s, H); H.moved = now; H.best = Infinity; } else { if ((now - p.hurtAt < 80 && s.hp < 75) || s.act) i.buttons |= BTN.CROUCH; return d > 0.25 ? to(o) : null; } }
    const by = H.phase === 'in' ? 1 : -1; while (path[H.k] && !(H.k === 0 && path[0].win !== undefined && this.rooms.house(this.game.current.map, s)) && far(path[H.k]) < 0.32 && Math.abs(path[H.k].y - s.y) < 0.8) { H.k += by; H.best = Infinity; H.moved = now; }
    if (H.k >= path.length) { H.phase = 'at'; return null; } if (H.k < 0) { b.house = null; b.indoors = now + AGAIN * TICK_RATE; return null; }
    const o = path[H.k], d = far(o); if (d < H.best - 0.05) { H.best = d; H.moved = now; } else if (now - H.moved > 1.2 * TICK_RATE) { const k = this.close(s, H); if (H.again2 > 2) return stop(60); H.again2 = (H.again2 || 0) + 1; H.k = k; H.best = Infinity; H.moved = now; }
    if (path[0].win !== undefined && H.k === (by > 0 ? 1 : 0) && !this.rooms.house(this.game.current.map, s) === by > 0) this.climb(p, i, to(o)); return to(o);
  }
  // through the window between him and where he steps next: running he jumps, else he knocks the glass in first
  climb(p, i, [x, z]) { const { map } = this.game.current, w = windowFor(map, p.s, { yaw: Math.atan2(x, z), mx: 0, mz: 1 }); if (!w) return; if (w.id === IN && !map.opened?.(w.h, w.n)) i.cmd = CMD.SMASH; else i.buttons |= BTN.JUMP; }
  // straight there, without looking for ways round: in here the way is already worked out
  tread(i, [x, z], most = 1) { const l = Math.hypot(x, z) || 1, k = Math.min(most, l / 0.35), S = Math.sin(i.yaw), C = Math.cos(i.yaw); i.mz = (x * S + z * C) / l * k; i.mx = (-x * C + z * S) / l * k; i.buttons &= ~BTN.SPRINT; }
  gaze(p, now) { const H = p.bot.house; return H?.phase === 'at' ? [H.post.yaw + Math.sin(now * 0.007 + p.bot.off) * 0.65, H.post.floor ? -0.12 : -0.02] : null; }

  // ---- tyres ----  b.tyre: { c, n, till }. One of us at a time, one tyre, and then that car is left alone for a while
  wheel(p, now) {
    const b = p.bot, s = p.s, { map } = this.game.current, c = b.foe?.s.ride && map.cars[b.foe.s.ride - 1]; if (b.tyre) { if (b.tyre.c !== c || now > b.tyre.till || tyre(c, b.tyre.n) !== TYRE.WHOLE || c.hp <= 0) b.tyre = null; return; }
    if (!c || c.kind || c.hp <= 0 || c.tyres || Math.abs(speedOf(c)) < 3 || b.far < WHEELS[0] || b.far > WHEELS[1] || classOf(s).gun.once || s.weapon !== 1 || now < (this.shot.get(c) || 0) || this.luck() > 0.3) return;
    let n = 0, least = Infinity; CAR.wheels.forEach((w, k) => { const q = toWorld(c, w), d = Math.hypot(q[0] - s.x, q[2] - s.z); if (d < least) { least = d; n = k; } }); this.shot.set(c, now + REST * TICK_RATE); b.tyre = { c, n, till: now + 5 * TICK_RATE };
  }
  aim(p) { const T = p.bot.tyre; if (!T) return null; const [x, y, z] = toWorld(T.c, CAR.wheels[T.n]); return { x, y, z, vx: T.c.vx, vz: T.c.vz }; }
}
