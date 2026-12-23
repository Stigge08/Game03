// The bots: ordinary soldiers driven by made-up input, so they can do nothing a player can't. Each sees (not through
// hills, and not at once), aims with a hand that shakes, and decides a few times a second; what it does in between is
// cheap. Squads of four are sent to a flag together.
import { BTN, CMD, REACH, TICK_RATE, step, toFallen } from '../shared/sim.js';

import { GRAVITY, meet, shoulder } from '../shared/bullets.js';
import { AIR, above } from '../shared/sky.js';
import { planeAt } from '../shared/plane.js';
import { CALLS, RECON } from '../shared/strike.js';
import { CAR } from '../shared/car.js';
import { burning } from '../shared/fire.js';
import { heightAt } from '../shared/terrain.js';
import { treeAt } from '../shared/trees.js';
import { GUNS } from '../shared/weapons.js';
import { ZONE, friends, inZone, other } from '../shared/battle.js';
import { sunAt, weatherAt } from '../shared/weather.js';
import { clamp, wrapAngle } from '../fieldkit/core/math.js';
import { WAIT } from './combat.js';

const NAMES = 'Alba Berg Costa Dahl Eriksen Falk Garcia Hale Ito Jansen Kaya Lund Moreau Novak Okoye Petrov Quist Rossi Silva Tanaka Ueda Varga Weber Xu Yilmaz Zeller Adler Brandt Cruz Duval Engel Foss Grant Hossain Ivers Joshi Kovac Leclerc Mbeki Nilsen Ortega Park Reyes Sato Tran Vik Wolf Zhou'.split(' ');
const THINK = 10, SIGHT = 115, KEEP = 7 * TICK_RATE;   // ticks between thoughts; metres; how long someone out of sight is remembered
export class Bots {
  constructor(game, battle, luck) { this.game = game; this.battle = battle; this.luck = luck; this.fresh(); }
  fresh() { this.squads = new Map(); this.called = [0, 0, 0]; this.sight = SIGHT; }
  *all() { for (const p of this.game.players.values()) if (p.bot) yield p; }
  add(team) {
    const used = new Set([...this.game.players.values()].map((p) => p.name)), free = NAMES.filter((n) => !used.has(n)), p = this.game.add(free[Math.floor(this.luck() * free.length)] || `Bot ${this.game.players.size}`, null); p.team = p.s.team = team; this.battle.clean(p); let squad = 0; const n = [0, 0, 0, 0, 0, 0, 0, 0]; for (const q of this.all()) if (q !== p && q.team === team) n[q.bot.squad]++; while (n[squad] >= 4 && squad < 7) squad++;
    p.bot = { squad, skill: 0.75 + this.luck() * 0.6, bold: this.luck(), off: this.luck() * 1000, think: Math.floor(this.luck() * THINK) }; this.wake(p, null); return p;
  }
  drop(team) { let best = null; for (const p of this.all()) if (p.team === team && (!best || (p.s.dead && !best.s.dead))) best = p; if (best) { this.game.garage.out(best); this.game.players.delete(best.id); } }   // (one that is dead, if there is one)
  wake(p, place) { this.game.spawn(p, place); const b = p.bot; Object.assign(b, { yaw: p.s.x > 0 ? -1.5 : 1.5, pitch: 0, foe: null, seen: null, react: 0, track: 0, way: null, spot: null, cover: null, coverTill: 0, aid: null, stuck: 0, dodge: 0, dodgeTill: 0, throwing: 0, burst: 0, rest: 0, side: 1, sideTill: 0, low: 0, run: null, px: p.s.x, pz: p.s.z, again: 40 + this.luck() * 260, aimsFor: undefined, calling: 0 }); }
  update() {
    const { game } = this, now = game.tick; if (now % (TICK_RATE * 5) === 0 || !this.told) { this.told = true; const w = weatherAt(now / TICK_RATE), night = sunAt(w.hour)[1] < 0 ? 0.6 : 1; this.sight = SIGHT * night * clamp(1.25 - w.haze * 0.13, 0.35, 1); }
    for (const p of [...this.all()]) {
      const b = p.bot, s = p.s; if (!p.alive || (s.dead && now - p.deadAt > WAIT + b.again)) { this.wake(p, this.battle.winner ? null : this.flies(now) ? { plane: true } : this.battle.flags[this.goal(p)]); continue; } if (s.air) { step(game.current.map, s, this.fly(p, now)); b.px = s.x; b.pz = s.z; continue; } if (s.dead) continue;
      if ((now + b.think) % THINK === 0) this.consider(p, now); step(game.current.map, s, this.act(p, now), (q) => game.combat.shoot(p, q, 0));
    }
  }
  // ---- by plane: some of those who come back, when it is about to cross the map ----
  flies(now) { const P = planeAt(now, this.game.current.map.half); return (P.wait < 9 && P.left > 6) && this.luck() < 0.3; }
  // out over a flag that isn't theirs, then steers for it: far off he goes straight there, too high he circles
  fly(p, now) {
    const s = p.s, b = p.bot, map = this.game.current.map, i = { seq: 0, mx: 0, mz: 0, yaw: b.yaw, pitch: 0, buttons: 0, cmd: 0, at: now }; if (s.dead) return i; const { flags } = this.battle; if (b.aimsFor === undefined) { const l = flags.map((f, k) => k).filter((k) => flags[k].owner !== p.team), all = l.length ? l : flags.map((f, k) => k); b.aimsFor = all[Math.floor(this.luck() * all.length)]; }
    const f = flags[b.aimsFor], x = f.x - s.x, z = f.z - s.z, d = Math.hypot(x, z), to = Math.atan2(x, z);
    if (s.air === AIR.RIDE) { const P = planeAt(now, map.half), v = Math.hypot(P.vx, P.vz), ahead = (x * P.vx + z * P.vz) / v; i.yaw = b.yaw = wrapAngle(P.yaw + Math.PI); if (P.green && (ahead < 95 + b.off % 60 || P.left < 1 + b.off % 2)) i.cmd = CMD.USE; return i; }
    b.yaw = to; i.yaw = to; if (s.air === AIR.FALL) { i.mz = d > 20 ? 1 : 0; i.pitch = -0.2 - (b.off % 5) * 0.06; return i; }
    const h = above(map, s), off = wrapAngle(to - s.yaw); if (d > h * 1.1) { i.mz = d > h * 1.7 ? 1 : 0.3; i.mx = clamp(-off * 1.4, -1, 1); } else if (d < h * 0.75 && h > 25) i.mx = b.off % 2 < 1 ? 1 : -1; else { i.mz = -0.6; i.mx = clamp(-off * 1.4, -1, 1); } return i;
  }
  // ---- where to go: a squad keeps its flag for a while, and squads spread out ----
  goal(p) {
    const { flags, ways, nav } = this.battle, key = p.team * 8 + p.bot.squad, now = this.game.tick; let q = this.squads.get(key); if (q && now < q.till && !(flags[q.flag].owner === p.team && Math.abs(flags[q.flag].hold) === 100 && !flags[q.flag].here?.[other(p.team)] && now > q.took + 8 * TICK_RATE)) return q.flag;
    const at = nav.at(p.alive && !p.s.dead ? p.s.x : this.battle.bases[p.team - 1].x, p.alive && !p.s.dead ? p.s.z : this.battle.bases[p.team - 1].z); let best = 0, least = Infinity;
    flags.forEach((f, i) => { let v = ways[i][at]; if (!(v < 1e5)) v = 1e5; v = v * 0.6 + this.luck() * 50; const threat = f.here?.[other(p.team)] || 0; if (f.owner === p.team) v += threat || Math.abs(f.hold) < 100 ? -40 : 190; for (const [k, o] of this.squads) if (k !== key && k >> 3 === p.team && o.flag === i) v += 75; if (v < least) { least = v; best = i; } });
    q = { flag: best, till: now + (25 + this.luck() * 20) * TICK_RATE, took: now }; this.squads.set(key, q); return best;
  }
  // ---- a few times a second: what is there, and what to do about it ----
  consider(p, now) {
    const { game, battle } = this, { map } = game.current, b = p.bot, s = p.s; if (s.hp === 0) return;
    this.see(p, now); const f = this.goal(p), flag = battle.flags[f];
    // out of the way of grenades and fire
    b.run = null; for (const g of game.combat.nades) { const d = Math.hypot(g.x - s.x, g.z - s.z); if (d < 8.5 && g.t > 0.5 && Math.abs(g.y - s.y) < 4 && !(friends(g.by, p) && g.t < 1)) { b.run = [s.x - g.x, s.z - g.z]; break; } }
    const sec = Math.floor(now / TICK_RATE) & 65535; if (map.fire?.size && !b.run) { let x = 0, z = 0; for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, u = Math.sin(a) * 4.5, v = Math.cos(a) * 4.5; if (burning(map, s.x + u, heightAt(map, s.x + u, s.z + v), s.z + v, sec)) { x -= u; z -= v; } } b.hot = x || z ? [x, z] : null; if (burning(map, s.x, s.y, s.z, sec)) b.run = b.hot || [Math.sin(s.yaw), Math.cos(s.yaw)]; } else b.hot = null;
    if (!b.run && b.bold < 0.6) { const q = this.game.strikes.near(p); if (q) b.run = [s.x - q.x || 1, s.z - q.z]; }
    // calls in fire on several of them together, far enough off; one a minute for each side
    if (b.foe && !b.calling && !b.run && !b.cover && !s.wait && s.weapon === 1 && !s.act && b.far > 45 && now > this.called[p.team] && this.luck() < 0.12) { let n = 0; for (const q of game.players.values()) if (q.alive && !q.s.dead && !q.s.air && q.team === b.foe.team && Math.hypot(q.s.x - b.foe.s.x, q.s.z - b.foe.s.z) < 16) n++; if (n > 1) { this.called[p.team] = now + (50 + this.luck() * 40) * TICK_RATE; b.calling = now + 5 * TICK_RATE; b.call = b.foe.s.ride ? 1 : 1 + Math.floor(this.luck() * (CALLS.length - 1)); b.mark = { x: b.foe.s.x, y: b.foe.s.y + 0.4, z: b.foe.s.z }; } }
    // someone of ours is down near by, and it isn't raining bullets
    b.aid = null; if (!b.foe || s.hp > 60) { let d = b.foe ? 9 : 30; for (const q of game.players.values()) if (friends(p, q) && q.alive && !q.s.dead && q.s.hp === 0 && now - q.downAt > 40 && (!q.nurse || q.nurse === p || now - q.nurseAt > 60)) { const l = toFallen(q.s, s.x, s.z); if (l < d && Math.abs(q.s.y - s.y) < 6) { d = l; b.aid = q; } } if (b.aid) { b.aid.nurse = p; b.aid.nurseAt = now; } }
    // cover: hurt, or an empty magazine with someone there
    if (b.seen && now > b.coverTill && (s.hp < 45 || (b.foe && s.weapon === 1 && s.mag === 0)) && now - b.seen.at < 3 * TICK_RATE) { b.cover = this.cover(p, b.seen); b.coverTill = now + (b.cover ? 4 + this.luck() * 3 : 1.5) * TICK_RATE; } if (b.cover && now > b.coverTill) b.cover = null;
    // the way on
    if (inZone(flag, s) || Math.hypot(flag.x - s.x, flag.z - s.z) < ZONE * 0.8) { if (!b.spot || b.spotAt !== f || now > b.spotTill) { const a = this.luck() * Math.PI * 2, r = 3 + this.luck() * 9, x = flag.x + Math.sin(a) * r, z = flag.z + Math.cos(a) * r; if (battle.nav.open(x, z)) { b.spot = [x, z]; b.spotAt = f; b.spotTill = now + (5 + this.luck() * 9) * TICK_RATE; } } b.way = b.spot; }
    else { b.spot = null; const w = battle.nav.next(battle.ways[f], s.x, s.z, 3); b.way = w && [w[0] + Math.sin(b.off + now * 0.002) * 2.6, w[1] + Math.cos(b.off * 1.7 + now * 0.0017) * 2.6]; if (b.way && !battle.nav.open(...b.way)) b.way = w; }
    // stuck: something the squares don't know of
    if (b.moving && Math.hypot(s.x - b.px, s.z - b.pz) < 0.12) { if (++b.stuck > 4) { b.dodge = this.luck() < 0.5 ? -1.6 : 1.6; b.dodgeTill = now + 45; b.stuck = 0; b.hop = true; } } else b.stuck = 0; b.px = s.x; b.pz = s.z;
    // a grenade at someone who has gone behind something
    if (b.seen && !b.foe && s.nades && !b.throwing && s.weapon === 1 && !s.act && now - b.seen.at > 50 && now - b.seen.at < 260 && this.luck() < 0.14) { const d = Math.hypot(b.seen.x - s.x, b.seen.z - s.z); if (d > 11 && d < 27 && ![...game.players.values()].some((q) => friends(p, q) && q.alive && Math.hypot(q.s.x - b.seen.x, q.s.z - b.seen.z) < 9)) { b.throwing = now + 75; b.lob = [Math.atan2(b.seen.x - s.x, b.seen.z - s.z), clamp(Math.asin(Math.min(1, GRAVITY * d / 272)) / 2 - 0.16 + Math.atan2(b.seen.y - s.y, d) * 0.8, -0.6, 0.7)]; b.cast = false; } }
  }
  // who is in sight: the nearest first, at most four looks
  see(p, now) {
    const { game } = this, { map } = game.current, b = p.bot, s = p.s, list = []; for (const q of game.players.values()) {
      if (!q.alive || q === p || q.s.air === AIR.RIDE || friends(p, q) || q.s.dead || q.s.hp === 0) continue; const x = q.s.x - s.x, z = q.s.z - s.z, d = Math.hypot(x, z), loud = now - (q.fired ?? -999) < 45; if (d > (loud ? this.sight * 1.15 : this.sight * (q.s.air ? 0.6 : q.s.crouch && !q.s.ride ? 0.45 : 1))) continue; const front = (x * Math.sin(b.yaw) + z * Math.cos(b.yaw)) / (d || 1); if (front < 0.2 && d > 9 && !(loud && d < 70) && q !== b.foe) continue; list.push([d * (q === b.foe ? 0.6 : 1), d, q]);
    }
    list.sort((a, c) => a[0] - c[0]); let foe = null, far = 0; const y = s.y + s.eye; for (const [, d, q] of list.slice(0, 4)) { const m = q.s, h = m.ride ? 1 : m.crouch ? 0.9 : 1.35, hit = meet(map, s.x, y, s.z, m.x, m.y + h, m.z); if ((!hit || (m.ride && hit.what === 'metal')) && !this.hidden(map, s, m, d)) { foe = q; far = d; break; } }
    if (foe && foe !== b.foe) { b.track = 0; b.react = now + (13 + far * 0.13 + this.luck() * 16) / b.skill * (b.seen?.who === foe ? 0.4 : 1); } b.foe = foe; if (foe) b.seen = { who: foe, x: foe.s.x, y: foe.s.y, z: foe.s.z, at: now }; else if (b.seen && (now - b.seen.at > KEEP || b.seen.who.s.dead)) b.seen = null; b.far = far;
    if (!foe && now - p.hurtAt < 60 && p.hurtFrom && p.hurtBy !== p) { b.seen = { who: p.hurtBy, x: p.hurtFrom.x, y: s.y, z: p.hurtFrom.z, at: now }; }   // (hit from somewhere: turns that way)
  }
  // branches: nobody is seen through more than two crowns
  hidden(map, s, q, d) { let n = 0; for (let l = 5; l < d - 2; l += 3.5) if (treeAt(map, s.x + (q.x - s.x) * l / d, s.z + (q.z - s.z) * l / d, 1.5) && ++n > 2) return true; return false; }
  // the nearest place that what is at `from` can't see
  cover(p, from) {
    const { map } = this.game.current, s = p.s; let best = null, least = Infinity; for (let k = 0; k < 14; k++) { const a = this.luck() * Math.PI * 2, r = 3 + this.luck() * 13, x = s.x + Math.sin(a) * r, z = s.z + Math.cos(a) * r; if (r > least || !this.battle.nav.open(x, z)) continue; const y = heightAt(map, x, z); if (Math.abs(y - s.y) > r * 0.7 || !meet(map, from.x, from.y + 1.5, from.z, x, y + 1.05, z)) continue; least = r; best = [x, z]; } return best;
  }
  // ---- every tick: the hands and feet ----
  act(p, now) {
    const { map } = this.game.current, b = p.bot, s = p.s, i = { seq: 0, mx: 0, mz: 0, yaw: b.yaw, pitch: b.pitch, buttons: 0, cmd: 0 }; b.moving = false;
    if (s.hp === 0) { if (now - p.downAt > 14 * TICK_RATE && !p.helped) i.buttons = BTN.USE; return i; } if (this.battle.winner) return i;
    const foe = b.foe && b.foe.alive && !b.foe.s.dead && b.foe.s.hp > 0 ? b.foe : null, car = foe?.s.ride && s.mag3 + s.spare3 > 0 && b.far > 12 && b.far < 130, slot = car ? 3 : 1; let go = null, fast = false, look = null;
    if (b.calling) {   // binoculars up, the spot in the middle, marked; then the rifle again
      if (now > b.calling || b.run || s.hp < 40 || (s.wait && !s.flare)) b.calling = 0; else { const [x, y, z] = shoulder(s), M = b.mark, d = Math.hypot(M.x - x, M.z - z); this.turn(b, Math.atan2(M.x - x, M.z - z), Math.atan2(M.y - y, d), 0.1); i.yaw = b.yaw; i.pitch = b.pitch; if (s.flare) return i; if (s.weapon !== RECON) { if (!s.act && !s.next) i.cmd = CMD.HANDS + RECON; } else if (s.call !== b.call) i.cmd = CMD.CALL + b.call; else { i.buttons |= BTN.AIM; if (s.up > 20 && Math.abs(wrapAngle(Math.atan2(M.x - x, M.z - z) - b.yaw)) < 0.01 && now % 10 < 5) i.buttons |= BTN.FIRE; } return i; }
    }
    if (!s.act && !s.next && s.weapon !== slot) i.cmd = CMD.HANDS + slot;
    if (b.throwing) { if (now > b.throwing) b.throwing = 0; else { this.turn(b, b.lob[0], b.lob[1], 0.14); i.yaw = b.yaw; i.pitch = b.pitch; if (!b.cast && Math.abs(wrapAngle(b.lob[0] - b.yaw)) < 0.04) { i.cmd = CMD.GRENADE; b.cast = true; } if (!b.run) return i; } }
    if (b.run) { go = b.run; fast = true; } else if (b.aid) { const q = b.aid.s, d = toFallen(q, s.x, s.z); if (q.hp > 0 || q.dead) b.aid = null; else if (d < REACH - 0.35) { i.buttons |= BTN.USE; look = [Math.atan2(q.x - s.x, q.z - s.z), -0.6]; } else { go = [q.x + Math.sin(q.yaw) * 0.9 - s.x, q.z + Math.cos(q.yaw) * 0.9 - s.z]; fast = d > 5; } }
    else if (b.cover) { const x = b.cover[0] - s.x, z = b.cover[1] - s.z; if (x * x + z * z > 0.8) { go = [x, z]; fast = true; } else { i.buttons |= BTN.CROUCH; if (s.weapon === 1 && s.mag < 20 && !s.act) i.cmd = CMD.RELOAD; } }
    else if (b.way) { const x = b.way[0] - s.x, z = b.way[1] - s.z; if (x * x + z * z > 2) { go = [x, z]; fast = !b.spot && !foe && (!b.seen || now - b.seen.at > 100 || b.bold > 0.5); } else if (b.spot && b.bold < 0.6) i.buttons |= BTN.CROUCH; }
    const past = foe && b.far > 62 && go && !b.cover && now - p.hurtAt > 90 && b.bold > 0.15;   // (too far to bother: on to the flag)
    if (past) { fast = !b.spot; look = [Math.atan2(go[0], go[1]), 0]; }
    if (foe && s.weapon === slot && !past && !(b.run && b.far > 20)) {   // ---- fighting ----
      const g = GUNS[s.weapon], q = foe.s, [x, y, z] = shoulder(s), h = q.ride ? 0.9 : q.crouch ? 0.75 : 1.15, ax = q.x - x, az = q.z - z, d = Math.hypot(ax, az), t = d / (g.speed * 0.95), fall = 0.5 * GRAVITY * (g.falls ?? 1) * t * t, aim = Math.atan2(ax + q.vx * t, az + q.vz * t), up = Math.atan2(q.y + h + fall - y, d);
      b.track++; const wide = (0.0052 + Math.max(0, d - 25) * 0.00024 + 0.034 * Math.exp(-b.track / (55 / b.skill)) + 0.0011 * Math.hypot(q.vx, q.vz) + 0.0007 * Math.hypot(s.vx, s.vz)) * (q.air ? 2.6 : 1) / b.skill,   // (someone under a parachute is hard to judge)
        k = now * 0.05 + b.off, ex = (Math.sin(k) + Math.sin(k * 2.3 + 1)) * wide * 0.7, ey = (Math.sin(k * 1.3 + 2) + Math.sin(k * 2.9)) * wide * 0.5; this.turn(b, aim + ex, up + ey, 0.11); look = null;
      const off = Math.abs(wrapAngle(aim - b.yaw)); if (d > 24 || !go) i.buttons |= BTN.AIM; if (now > b.react && off < 0.02 + 0.5 / Math.max(d, 4)) { if (b.burst > 0 || now > b.rest) { if (b.burst <= 0) b.burst = d < 18 ? 60 : 14 + this.luck() * 20; b.burst--; if (g.once ? now % 12 < 6 : true) i.buttons |= BTN.FIRE; if (b.burst <= 0) b.rest = now + (d < 18 ? 8 : 16 + this.luck() * 34 + d * 0.12); } }
      if (!b.run && !b.cover && !b.aid) { if (now > b.sideTill) { b.sideTill = now + 30 + this.luck() * 80; const r = this.luck(); b.side = r < 0.33 ? -1 : r < 0.66 ? 1 : 0; b.low = d > 25 && this.luck() < 0.45; } if (d > 20 + (1 - b.bold) * 35 && go) b.low = false; else go = b.side ? [Math.cos(aim) * b.side + (d > 45 ? Math.sin(aim) * 0.5 : 0), -Math.sin(aim) * b.side + (d > 45 ? Math.cos(aim) * 0.5 : 0)] : null; if (b.low) i.buttons |= BTN.CROUCH; }
      fast = !!b.run || (!!b.cover && s.hp < 25);
    } else {
      b.burst = 0; if (s.weapon === 1 && !b.foe && s.mag < 14 && s.spare && !s.act && (!b.seen || now - b.seen.at > 50)) i.cmd = CMD.RELOAD;
      if (!look) { if (b.seen && !b.run && now - b.seen.at < 4 * TICK_RATE) { look = [Math.atan2(b.seen.x - s.x, b.seen.z - s.z), Math.atan2(b.seen.y + 1.2 - s.y - s.eye, Math.hypot(b.seen.x - s.x, b.seen.z - s.z))]; if (now - b.seen.at < 120) i.buttons |= BTN.AIM; } else if (go) look = [Math.atan2(go[0], go[1]) + Math.sin(now * 0.013 + b.off) * (fast ? 0.12 : 0.5), 0]; else look = [b.yaw + Math.sin(now * 0.008 + b.off) * 0.03, 0]; } this.turn(b, look[0], look[1], 0.075);
    }
    i.yaw = b.yaw; i.pitch = b.pitch; if (go) this.walk(p, i, go, fast, now, map); if (b.hop) { b.hop = false; if (s.grounded && !s.act) i.buttons |= BTN.JUMP; } return i;
  }
  turn(b, yaw, pitch, most) { b.yaw = wrapAngle(b.yaw + clamp(wrapAngle(yaw - b.yaw) * 0.22, -most, most)); b.pitch += clamp((pitch - b.pitch) * 0.22, -most, most); }
  // towards (x, z), round trunks, cars, fire and each other
  walk(p, i, [x, z], fast, now, map) {
    const s = p.s, b = p.bot; let a = Math.atan2(x, z); if (now < b.dodgeTill) a += b.dodge; if ((now + b.think) % 5 === 0 || b.bend === undefined) {
      b.bend = 0; const sec = Math.floor(now / TICK_RATE) & 65535, free = (r) => { const u = Math.sin(a + r), v = Math.cos(a + r); for (const l of [0.9, 1.9]) { const X = s.x + u * l, Z = s.z + v * l; if (treeAt(map, X, Z, 0.42)) return false; for (const c of map.cars || []) if (Math.hypot(c.x - X, c.z - Z) < 2.2 && Math.abs(c.y - CAR.cog - s.y) < 2) return false; } return b.run || !map.fire?.size || !burning(map, s.x + u * 3.2, heightAt(map, s.x + u * 3.2, s.z + v * 3.2), s.z + v * 3.2, sec); }; for (const r of [0, 0.5, -0.5, 1, -1, 1.6, -1.6]) if (free(r)) { b.bend = r; break; }
      b.ax = b.az = 0; for (const q of this.game.players.values()) { if (q === p || !q.alive || q.s.dead || q === b.aid) continue; const u = s.x - q.s.x, v = s.z - q.s.z, d2 = u * u + v * v; if (d2 < 4 && d2 > 1e-4) { b.ax += u / d2; b.az += v / d2; } } }
    a += b.bend; const u = Math.sin(a) + (b.ax || 0) * 0.5, v = Math.cos(a) + (b.az || 0) * 0.5, l = Math.hypot(u, v) || 1, S = Math.sin(i.yaw), C = Math.cos(i.yaw); i.mz = (u * S + v * C) / l; i.mx = (-u * C + v * S) / l; b.moving = true; if (fast && i.mz > 0.5) i.buttons = (i.buttons | BTN.SPRINT) & ~BTN.CROUCH & ~BTN.AIM;
  }
}
