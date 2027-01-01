// Bots who are Engineers: the sentry gun, and the repair tool. They mend what stands still near them (a person's vehicle before all
// others, then their own side's, and what stands broken at their base), the fuel depots of their base, and when a flag is quiet the
// walls round it. As everywhere a bot only makes up input: whether a stroke counts is repairs.js, where a gun can stand sentry.js.
import { BTN, CMD, TICK_RATE } from '../shared/sim.js';
import { friends, inZone, other } from '../shared/battle.js';
import { meet, shoulder } from '../shared/bullets.js';
import { alongOf, flies, toWorld } from '../shared/car.js';
import { classOf, gadgetOf } from '../shared/classes.js';
import { depotsOf, sideOf, stock, tankAt } from '../shared/fuel.js';
import { GONE, pushOut, toWorld as fromHouse } from '../shared/houses.js';
import { AT, REPAIRS, missing, pieceBox } from '../shared/repair.js';
import { SENTRY, sentryOf } from '../shared/sentry.js';
import { heightAt, waterAt } from '../shared/terrain.js';
import { treeAt } from '../shared/trees.js';
import { wrapAngle } from '../fieldkit/core/math.js';

const TOOL = 4, GUN = 1;
const PERSON = 45, OURS = 30, AROUND = 18, BASE = 95;   // m: how far he goes for a person's vehicle, for a bot's, for an empty one, and how far his base reaches
const BROKEN = 85, WORST = 65;                  // health under which he mends; under which a rider gets out for it
const NEAR = 2.7, WALL = 22, QUIET = 8;         // m from its side he stands; how far off a wall may be; s without an enemy before he sees to walls
const GUNS = 2, APART = 28, REST = [70, 50];    // sentry guns of the bots of a side at a time; m between two; s until his next, and up to so many more
const EASY = [1.5, 1, 0.75];                    // times that, by difficulty
export class Engineers {
  constructor(bots) { this.bots = bots; this.game = bots.game; this.battle = bots.battle; this.luck = bots.luck; this.fresh(); }
  fresh() { this.waits = new WeakMap(); this.later = new WeakMap(); }
  is(p) { return classOf(p.s).tool === REPAIRS; }
  // somebody is at vehicle c, or nearly there: a bot who drives it stands still for him (crews.js, motor.js)
  at(c, now) { return now - (this.waits.get(c) ?? -999) < 30; }
  // a rider gets out to mend what he sits in: it stands, it is quiet, and nobody else is doing it
  leaves(p, c, I, now) { return this.is(p) && !p.s.hold && !(c.kind > 3) && !(c.kind && !p.s.seat) && c.hp > 0 && c.hp < WORST && (!flies(c) || c.down) && I.still > 1.5 * TICK_RATE && now - (c.shotAt ?? -999) > 4 * TICK_RATE && now - p.hurtAt > 4 * TICK_RATE && now >= (this.later.get(c) || 0) && !this.busy(p, c); }
  busy(p, c) { for (const q of this.bots.all()) if (q !== p && q.bot.mend?.c === c && q.alive && q.s.hp > 0) return true; return false; }
  // ---- a few times a second (bots.js, consider) ----
  look(p, now) {
    const b = p.bot, s = p.s; if (!this.is(p)) { b.mend = b.post = null; return; } const danger = b.run || b.aid || (b.foe && b.far < 60) || now - p.hurtAt < 2 * TICK_RATE;
    if (b.mend && danger) { b.mend = null; b.mendAt = now + 4 * TICK_RATE; } if (b.hunt || b.throwing || b.calling || s.next || !s.grounded) return; this.guard(p, now); if (b.mend || b.post || danger || b.cover || now < (b.mendAt || 0)) return;
    b.mend = this.vehicle(p, now) || this.depot(p, now) || this.wall(p, now); if (b.mend) { b.trip = null; Object.assign(b.mend, { till: now + 45 * TICK_RATE, idle: 0, lost: 0 }); }
  }
  // the vehicle most in need of him, or null
  vehicle(p, now) {
    const s = p.s, { map } = this.game.current, { players } = this.game, home = this.battle.bases?.[p.team - 1]; let best = null, least = Infinity;
    for (const c of map.cars || []) {
      if (c.hp <= 0 || c.doom || !(c.hp < BROKEN || c.tyres) || (flies(c) && !c.down) || Math.hypot(c.vx, c.vz) > 1 || Math.abs(c.y - s.y) > 6 || now < (this.later.get(c) || 0)) continue; const d = Math.hypot(c.x - s.x, c.z - s.z); if (d > PERSON) continue;
      const crew = c.seats.map((id) => players.get(id)).filter(Boolean), person = crew.some((q) => !q.bot); if (crew.length ? !crew.every((q) => friends(p, q)) : c.put && !p.bot.free) continue; const own = home && Math.hypot(c.x - home.x, c.z - home.z) < BASE; if (d > (person ? PERSON : crew.length || own ? OURS : AROUND)) continue;
      const v = d - (person ? 60 : crew.length ? 20 : 0) + c.hp * 0.1; if (v < least && !this.busy(p, c)) { least = v; best = c; }
    } return best && this.way(p, { c: best, stand: [best.x, best.z] });
  }
  // a tank of a fuel depot of his own base that is gone
  depot(p) {
    const s = p.s, { map } = this.game.current, home = this.battle.bases?.[p.team - 1]; if (!home || Math.hypot(home.x - s.x, home.z - s.z) > BASE) return null; const side = sideOf(map);
    for (const d of depotsOf(map)) { if (side(d.base) !== p.team || stock(d) === 1 || this.taken(p, d.h)) continue; const n = d.h.b.findIndex((b) => b.st === GONE), [x, y, z] = tankAt(d.h, n), a = Math.atan2(s.x - x, s.z - z); const M = { h: d.h, at: [x, y, z], stand: [x + Math.sin(a) * 2.6, z + Math.cos(a) * 2.6], yard: { home: { x: d.x, z: d.z }, round: 4, from: (X, Z) => d.h.b.some((_, n) => { const [u, v, w] = tankAt(d.h, n); return Math.hypot(u - X, w - Z) < 3.2 && !this.shut(map, X, Z, u, v, w, d.h); }) } }; this.yards.to(map, M.yard); return this.way(p, M) || M; } return null;   // (the exact way there, worked out once: yards.js)
  }
  // a hole in a wall by the flag he holds, that one can reach from outside
  wall(p, now) {
    const b = p.bot, s = p.s, { map } = this.game.current, { nav } = this.battle, { ruins, repairs } = this.game; if (!b.spot || b.foe || (b.seen && now - b.seen.at < QUIET * TICK_RATE) || this.luck() > 0.15) return null; let best = null, least = WALL;
    for (const h of map.houses?.list || []) {
      if (h.built || Math.hypot(h.x - s.x, h.z - s.z) > h.r + WALL || !h.b.some((q) => q.st || q.m) || ruins.falls.has(h) || now < (this.later.get(h) || 0) || this.taken(p, h)) continue; let looks = 0;
      h.b.forEach((q, n) => { if (q.f || (!q.st && !q.m) || looks > 5) return; for (const c of missing(h, n)) { const B = pieceBox(h, n, c), X = (B.x0 + B.x1) / 2, Z = (B.z0 + B.z1) / 2, [x, z] = fromHouse(h, X, Z), d = Math.hypot(x - s.x, z - s.z); if (d >= least || !repairs.touches(h, n, c)) continue; looks++;
        const side = B.x1 - B.x0 < B.z1 - B.z0 ? [[1, 0], [-1, 0]] : [[0, 1], [0, -1]]; for (const [u, v] of side) for (const r of [1.8, 2.6]) { const S = fromHouse(h, X + u * r, Z + v * r); if (nav.open(...S)) { least = d; best = { h, at: [x, h.y + (B.y0 + B.y1) / 2, z], stand: S }; return; } } return; } });
    } return best && this.way(p, best);
  }
  taken(p, h) { for (const q of this.bots.all()) if (q !== p && q.bot.mend?.h === h) return true; return false; }
  get yards() { return this.bots.motor.crews.yards; }
  // something other than h between somebody standing there and that point
  shut(map, x, z, X, Y, Z, h) { const m = meet(map, x, heightAt(map, x, z) + 1.4, z, X, Y, Z); return !!m && m.of !== h && m.h !== h && !map.cars?.includes(m.of); }
  // can he walk straight there? Looked at every half metre: the squares of nav.js are 4 m, too coarse between the buildings of a base
  straight(s, x, z, but) {
    const { map } = this.game.current, d = Math.hypot(x - s.x, z - s.z); if (d > 25) return false; let was = heightAt(map, s.x, s.z); for (let l = 0.5; l < d; l += 0.5) { const X = s.x + (x - s.x) * l / d, Z = s.z + (z - s.z) * l / d, y = heightAt(map, X, Z), w = waterAt(map, X, Z); if (but && Math.hypot(but.x - X, but.z - Z) < 5) return true; if (Math.abs(y - was) > 0.45 || (w !== null && w > y + 0.9) || treeAt(map, X, Z, 0.4)) return false; was = y;
      if (map.houses) { const p = pushOut(map, X, Z, y + 0.55, y + 1.8, 0.4); if (Math.abs(p[0] - X) + Math.abs(p[1] - Z) > 1e-6) return false; } for (const c of map.cars || []) if (c !== but && Math.hypot(c.x - X, c.z - Z) < (c.kind ? 4 : 2.4)) return false; } return true;
  }
  // straight there if it is open, or by a way worked out for the neighbourhood only; null: none
  way(p, M) { const s = p.s, { nav } = this.battle, [x, z] = M.stand; if (Math.hypot(x - s.x, z - s.z) < 3 || this.straight(s, x, z, M.c) || nav.free(s.x, s.z, s.x + (x - s.x) * 0.8, s.z + (z - s.z) * 0.8)) return M; let at = null, least = 9; for (let b = -8; b <= 8; b += 4) for (let a = -8; a <= 8; a += 4) { const d = Math.hypot(a, b); if (d < least && nav.open(x + a, z + b)) { least = d; at = [x + a, z + b]; } } if (!at) return null; M.field = nav.field(...at, 90); return nav.next(M.field, s.x, s.z, 1) ? M : null; }
  // the sentry gun: where he holds or takes a flag, or with somebody coming at him; a few on each side, well apart
  guard(p, now) {
    const b = p.bot, s = p.s, { map } = this.game.current; if (b.post || s.wait || s.act || gadgetOf(s) !== GUN || now < (b.gunAt || 0) || b.run || b.aid) return; const flag = this.battle.flags.find((f) => inZone(f, s)), foe = b.foe && !b.foe.s.ride && !b.foe.s.air && b.far > 9 && b.far < SENTRY.reach - 4; if (!(flag && b.spot) && !foe) return; if (this.luck() > (foe ? 0.35 : 0.12)) return;
    let n = 0; for (const q of this.game.sentries.list) { if (q.team !== p.team) continue; if (Math.hypot(q.x - s.x, q.z - s.z) < APART) return; if (q.by.bot) n++; } if (n >= GUNS) return;
    // towards whoever is there, or was, or where they come from: the nearest flag of theirs, or their base
    let to = foe ? b.foe.s : b.seen && now - b.seen.at < 15 * TICK_RATE ? b.seen : null; if (!to) { let least = Infinity; for (const f of this.battle.flags) { const d = Math.hypot(f.x - s.x, f.z - s.z); if (f !== flag && f.owner === other(p.team) && d < least) { least = d; to = f; } } to ||= this.battle.bases?.[other(p.team) - 1]; } if (!to) return;
    const yaw = Math.atan2(to.x - s.x, to.z - s.z), y = s.y + SENTRY.eye; for (const a of foe ? [0] : [0, 0.4, -0.4, 0.8, -0.8]) { const u = Math.sin(yaw + a), v = Math.cos(yaw + a), m = meet(map, s.x + u, y, s.z + v, s.x + u * 14, y + 1, s.z + v * 14); if (m) continue; b.post = { yaw: yaw + a, till: now + 2.5 * TICK_RATE }; return; }   // (not with a wall before it)
  }
  // ---- every tick (bots.js, act) ----  true: i is all he does
  act(p, i, now) { const b = p.bot; if (b.post) return this.put(p, i, b.post, now); if (b.mend) return this.mend(p, i, b.mend, now); return false; }
  put(p, i, M, now) {
    const b = p.bot, s = p.s; if (s.wait || now > M.till || b.run) { b.post = null; b.gunAt = now + (s.wait ? (REST[0] + this.luck() * REST[1]) * (EASY[this.battle.levelOf(p.team)] ?? 1) : 6) * TICK_RATE; return false; }
    this.bots.turn(b, M.yaw, 0, 0.14); i.yaw = b.yaw; i.pitch = b.pitch; if (Math.abs(wrapAngle(M.yaw - b.yaw)) < 0.1 && !s.act && !s.next && s.grounded && sentryOf(this.game.current.map, s)) i.cmd = CMD.GADGET; return true;
  }
  mend(p, i, M, now) {
    const b = p.bot, s = p.s, { map } = this.game.current, { c, h } = M, stop = (rest) => { b.mend = null; if (rest) this.later.set(c || h, now + rest * TICK_RATE); return false; };
    if (now > M.till) return stop(20); if (c) { if (c.hp <= 0 || c.doom || !map.cars.includes(c)) return stop(0); if (c.hp >= 100 && !c.tyres) { b.noCar = 0; return stop(0); } if (Math.hypot(c.vx, c.vz) > 1.5 || (flies(c) && !c.down)) { if (++M.lost > 2 * TICK_RATE) return stop(6); } else M.lost = 0; }
    let [x, z] = M.stand, X, Y, Z, near; const [sx, sy, sz] = shoulder(s);
    if (c) {   // the nearest place along its middle: is its side within reach of the tool?
      let least = Infinity; for (const o of alongOf(c)) { const w = toWorld(c, o), d = Math.hypot(w[0] - s.x, w[2] - s.z); if (d < least) { least = d; [X, , Z] = w; } } Y = c.y - 0.1; x = X; z = Z; if (least < 25) this.waits.set(c, now);
      if (least < 7 && now % 4 === 0) { const l = Math.hypot(X - sx, Y - sy, Z - sz), k = Math.min(1, 3.4 / l), m = meet(map, sx, sy, sz, sx + (X - sx) * k, sy + (Y - sy) * k, sz + (Z - sz) * k); M.near = m?.of === c && m.t * k * l < NEAR; } near = M.near && least < 7;
    } else { [X, Y, Z] = M.at; const l = Math.hypot(x - s.x, z - s.z); if (l > 2) M.here = false; else if (l < 0.6 || M.idle > 20) M.here = true; near = M.here; }   // (something may stand in the way: then from where he is)
    if (M.yard && !M.set && !near) { const Y = this.yards.to(map, M.yard); if (Y && this.yards.left(Y, s.x, s.z) < 5) { const a = Math.atan2(s.x - X, s.z - Z); M.set = true; M.stand = [x, z] = [X + Math.sin(a) * 2.6, Z + Math.cos(a) * 2.6]; } }   // (the side of the tank he comes from)
    if (!near) {   // (out of a house first by its door: b.leaves)
      if (s.weapon !== 1 && !s.act && !s.next && Math.hypot(x - s.x, z - s.z) > 12) i.cmd = CMD.HANDS + 1; const d = Math.hypot(x - s.x, z - s.z), Y = M.yard && this.yards.to(map, M.yard), far = Y ? this.yards.left(Y, s.x, s.z) : Infinity, w = far < 5 ? null : far < Infinity ? this.yards.next(Y, s.x, s.z, 3) : b.leaves && b.way && d > 4 ? b.way : M.field && (now % 15 || M.seen === undefined ? (M.seen ??= this.straight(s, x, z, c)) : (M.seen = this.straight(s, x, z, c))) ? null : M.field && d > 5 ? this.battle.nav.next(M.field, s.x, s.z, 3) : null, go = w ? [w[0] - s.x, w[1] - s.z] : [x - s.x, z - s.z]; this.bots.turn(b, Math.atan2(...go), 0, 0.12); i.yaw = b.yaw; i.pitch = b.pitch; if (!c && !w && d < 2) i.mz = Math.abs(wrapAngle(Math.atan2(...go) - b.yaw)) < 0.5 ? 0.6 : 0; else this.bots.walk(p, i, go, d > 5, now, map); if (Math.hypot(s.vx, s.vz) < 0.4 && ++M.idle > 5 * TICK_RATE) return stop(30); return true;
    }
    this.bots.turn(b, Math.atan2(X - sx, Z - sz), Math.atan2(Y - sy, Math.hypot(X - sx, Z - sz)), 0.12); i.yaw = b.yaw; i.pitch = b.pitch; if (s.weapon !== TOOL) { if (!s.act && !s.next) i.cmd = CMD.HANDS + TOOL; return true; } i.buttons |= BTN.FIRE;
    const what = p.fix?.what; if (what === AT.PIECE || what === AT.CAR || what === AT.TYRE) M.idle = 0; else if (++M.idle > (what === AT.WHOLE ? 0.6 : 2.5) * TICK_RATE) return stop(what === AT.WHOLE ? 1 : 40); return true;
  }
}
