// Bots in tanks and helicopters: who takes one, driving the tank and firing its gun, flying the attack helicopter and firing
// its rockets and nose gun, flying the others to a flag in the transport helicopter, and home for fuel. As everywhere, a bot
// only makes up the input a player could send: levers, view and buttons. Cars are motor.js, which calls this.
import { kindOf } from '../shared/vehicles.js';
import { dry, depotAt, sideOf } from '../shared/fuel.js';
import { BTN, CMD, TICK_RATE, fights } from '../shared/sim.js';
import { AIR } from '../shared/emplacement.js';
import { friends, inPlay, inZone, other } from '../shared/battle.js';
import { GRAVITY, meet } from '../shared/bullets.js';
import { heading, seatsOf, shut, speedOf, upright } from '../shared/car.js';
import { HELI, SIGHT, clear, placeOn } from '../shared/heli.js';
import { shipAt, shipBy } from '../shared/ships.js';
import { farBelow, toBoats, toDeck } from './shipways.js';
import { M, housesAt, toHouse } from '../shared/houses.js';
import { veiled } from '../shared/smoke.js';
import { breech, muzzle, toHit } from '../shared/tank.js';
import { heightAt, waterAt } from '../shared/terrain.js';
import { CREW, KIND as LIFT, LIFTER, ROPE } from '../shared/transport.js';
import { KINDS, near } from '../shared/trees.js';
import { GUNS } from '../shared/weapons.js';
import { clamp, wrapAngle } from '../fieldkit/core/math.js';
import { Yards } from './yards.js';
import { KIND as BOAT } from '../shared/boat.js';
import { Boats } from './boats.js';
import { KIND as AMPHIB } from '../shared/amphib.js';
import { Ferries } from './ferries.js';

const ARMOUR = 2;
const AFOOT = 110, SEATED = 70;          // how far one walks to an empty one, and to one with a free seat (m)
const THEIRS = 25 * TICK_RATE;           // so long an empty one is left to the people of that side
const BURNING = 15;                      // %: so little left that nobody should be asked to get in
const LOW_FUEL = 18, WORN = 35, FLIES = 45;          // %: home for fuel; a helicopter so broken goes home; a transport this whole still sets off
const FLY = 38, LOWERS = 16, SHY = 30;    // m over the ground on the way; over the drop, as high as the ropes safely reach; how far round an enemy gun's reach
const SOON = 260;                        // m: on its way home, so near that whoever comes back to life goes there to meet it
const SALVO = 5;                         // rockets at a vehicle in one run
const LOOK = 12;                         // ticks between two looks for something to shoot at
const flying = (c) => !!kindOf(c).flies, shores = (c) => !!kindOf(c).floats;   // (they lie by the water, and one gets to them by the soldiers' own squares)
export class Crews {
  constructor(motor) { this.motor = motor; this.game = motor.game; this.battle = motor.battle; this.luck = motor.luck; this.yards = new Yards(); this.homes = new Map(); }
  open() { this.sent = null; (this.boats ??= new Boats(this)).open(); (this.ferries ??= new Ferries(this)).open(); this.yards = new Yards(); this.homes.clear(); }
  update() { this.yards.update(); }
  // ---- who takes one ----  how good a choice c is for p (metres, the least first), or Infinity
  worth(p, c, i, now, lead, beside, d) {
    const { map } = this.game.current, s = p.s, { players } = this.game; if ((c.put && !p.bot.crew) || shut(map, c)) return Infinity; if (lead && !lead.bot && !p.bot.crew) return Infinity;   // (one of a person's squad stays with them)
    const pilot = players.get(c.seats[0]); if (pilot && (pilot.team !== p.team || !pilot.bot || (flying(c) && !c.down))) return Infinity; if (c.seats.some((id) => id && players.get(id)?.team !== p.team)) return Infinity;
    if (d > (pilot && c.kind !== LIFT ? SEATED : AFOOT) || c.hp < (c.kind === LIFT ? FLIES : 60) || c.doom || !upright(c) || Math.abs(speedOf(c)) > 1.5 || (c.fuel ?? 100) < (pilot ? 5 : 40) || p.bot.foe) return Infinity; const deck = shipAt(map, c.x, c.z), way = this.way(map, c), left = deck && deck === shipAt(map, s.x, s.z) ? (Math.abs(s.y - c.y) < 5 ? d : shores(c) ? d * 0.3 + farBelow(map, deck, s) : Infinity) : shores(c) ? (this.shore(c, s) ?? Infinity) : way ? this.yards.left(way, s.x, s.z) : d < 25 ? d : Infinity; if (!(left < (c.kind === AMPHIB ? 255 : AFOOT * 1.6))) return Infinity;   // (round the wall of a base it is far to the shore)
    const coming = this.motor.coming(i, p); if (!pilot) {
      if ((shores(c) || deck && c.kind === LIFT ? coming > (c.kind === BOAT ? 2 : deck ? 7 : 6) : coming) || (this.game.garage.people(p.team) && (c.alone || 0) < THEIRS && !p.bot.crew)) return Infinity; for (const q of players.values()) if (!q.bot && q.team === p.team && q.alive && !q.s.dead && !q.s.ride && Math.hypot(q.s.x - c.x, q.s.z - c.z) < 30) return Infinity;   // (people first)
      return left - 60;
    }
    if (c.kind === AMPHIB && pilot.bot?.in?.phase !== 'load') return Infinity; const seats = kindOf(c).crew, free = seats - c.seats.slice(0, seats).filter(Boolean).length - coming; return free > 0 ? left - 40 : Infinity;
  }
  // does one stand at his base that nobody is on his way to? Then he drops in there rather than at a flag, one for each
  waits(p, now) {
    const { map } = this.game.current, { garage } = this.game, B = this.battle.bases[p.team - 1], home = shipBy(map, B), lot = garage.bases?.[p.team - 1] || B; /* (where its tank comes: not always the base, in Breakthrough) */ this.sent ??= new Map(); for (const c of map.cars || []) { if (c.kind === AMPHIB && home) continue; /* (those begin on the ship, for the way over; whoever comes later starts ashore) */ const ship = c.kind === ARMOUR ? null : home, at = c.kind === ARMOUR ? lot : B, phase = this.game.players.get(c.seats[0])?.team === p.team && this.game.players.get(c.seats[0]).bot?.in?.phase, soon = c.kind === LIFT && !ship && !c.down && phase === 'home' && c.hp > WORN && Math.hypot(c.x - c.home.x, c.z - c.home.z) < SOON; /* (it comes back: they wait for it) */ const load = (soon || ((c.kind === LIFT || c.kind === AMPHIB) && c.down && phase === 'load')) && c.seats.filter(Boolean).length < 7; if (!c.kind || c.put || shut(map, c) || (!load && c.seats.some(Boolean)) || c.hp < (c.kind === LIFT ? FLIES : 90) || (!load && (c.alone || 0) < (garage.people(p.team) ? THEIRS : 2 * TICK_RATE)) || (ship ? shipAt(map, c.home.x, c.home.z) !== ship || shipAt(map, c.x, c.z) !== ship : Math.hypot(c.home.x - at.x, c.home.z - at.z) > (shores(c) ? 200 : 130) || (!shores(c) && !soon && !this.way(map, c))) || now < (this.sent.get(c) || 0)) continue; this.sent.set(c, now + (c.kind === LIFT ? 1 : c.kind === AMPHIB ? 3 : 20) * TICK_RATE); return ship ? { ship, deck: c.kind !== BOAT } : { x: at.x, z: at.z }; } return null;
  }
  // is there still something on ship h that would take him ashore? Then nobody jumps into the water yet (bots.js, leaves)
  rides(h, now) { const { map } = this.game.current; if (this.asked?.h !== h || now - this.asked.at > 30) this.asked = { h, at: now, yes: (map.cars || []).some((c, i) => c.kind && c.hp >= 60 && !c.doom && !shut(map, c) && shipAt(map, c.x, c.z) === h && (c.down || shores(c)) && c.seats.slice(0, c.kind === BOAT ? 3 : c.seats.length).filter(Boolean).length + this.motor.coming(i) < (c.kind === BOAT ? 3 : seatsOf(c).length)) }; return this.asked.yes; }
  // the way on foot to where it stands, if it still stands there
  way(map, c) { return !shipAt(map, c.home.x, c.home.z) && Math.hypot(c.x - c.home.x, c.z - c.home.z) < 4 ? this.yards.to(map, c) : null; }
  // the same for a boat, over land and swimming, by the soldiers' own squares (nav.js), worked out in slices: metres left, or undefined
  foot(c) { const key = `on foot ${Math.round(c.x / 8)} ${Math.round(c.z / 8)}`; let w = this.homes.get(key); if (!w) this.homes.set(key, (w = { run: this.battle.nav.flood(c.x, c.z, 260, 500), d: null })); if (!w.d) w.d = w.run.next().value || null; return w.d; }
  shore(c, s) { const w = this.foot(c); return w ? w[this.battle.nav.at(s.x, s.z)] : undefined; }
  walk(s, c) { const { map } = this.game.current, h = shipAt(map, s.x, s.z); if (h) { const to = shores(c) ? s.y > h.y + 1.6 && toBoats(map, h, s) : s.y < c.y - 5 && toDeck(map, h, s); return to ? [to[0] - s.x, to[1] - s.z] : null; } if (shores(c)) { const w = this.foot(c), at = w && Math.hypot(c.x - s.x, c.z - s.z) > 9 && this.battle.nav.next(w, s.x, s.z, 3); return at ? [at[0] - s.x, at[1] - s.z] : null; } const w = this.way(this.game.current.map, c); if (!w || Math.hypot(c.x - s.x, c.z - s.z) < 6) return null; const at = this.yards.next(w, s.x, s.z, 3); return at && [at[0] - s.x, at[1] - s.z]; }

  // ---- in it ----  c.kind 1 to 3, seat 0, or 1 in the tank and the attack helicopter. led: along with a person
  aboard(p, i, c, I, now) {
    if (c.kind === BOAT) return s0(p) ? this.boats.helm(p, i, c, I, now) : this.boats.twin(p, i, c, I, now); if (c.kind === ARMOUR) return s0(p) ? this.drive(p, i, c, I, now) : this.cannon(p, i, c, I, now); if (c.kind === LIFT) return this.ferry(p, i, c, I, now); return s0(p) ? this.attack(p, i, c, I, now) : this.nose(p, i, c, I, now);
  }
  out(p, i, now) { if (!p.s.act) i.cmd = CMD.USE; p.bot.noCar = now + 25 * TICK_RATE; return i; }
  // Whom he sees from there and would shoot at: enemies, and vehicles with an enemy in them. It takes a while to make somebody out.
  // weigh(q, c): how much he cares, or 0: a number the distance is divided by. Gives { who, c, x, y, z, vx, vy, vz, d }
  prey(p, I, from, own, most, weigh, now) {
    const { game } = this, { map } = game.current, { bots } = this.battle, T = I.prey; if ((now + p.id * 5) % LOOK === 0) {
      const list = [], seen = new Set(); for (const q of [...game.players.values(), ...game.sentries.list]) {
        if (!q.alive || q === p || q.target || q.s.air === 1 || friends(p, q) || !fights(q.s)) continue; const c = q.s.ride ? map.cars[q.s.ride - 1] : null; if (c) { if (c === own || seen.has(c) || c.doom) continue; seen.add(c); } const w = weigh(q, c); if (!w) continue;
        const x = (c || q.s).x, z = (c || q.s).z, d = Math.hypot(x - from[0], z - from[2]); if (d > most || d < 4) continue; const loud = now - (q.fired ?? -999) < 60, sight = bots.sight * (c ? 2.4 : loud ? 1.7 : q.s.prone ? 0.5 : q.s.crouch ? 0.8 : 1.25) * (c || loud ? 1 : bots.exposure(q.s)); if (d > sight) continue; list.push([d / w * (q === T?.who || (c && c === T?.c) ? 0.6 : 1), q, c, d]);
      }
      list.sort((a, b) => a[0] - b[0]); let best = null; for (const [, q, c, d] of list.slice(0, 4)) if (this.sees(map, own, from, q, c, d, now)) { best = { who: q, c, d }; break; }
      if (best) { const same = T && (T.who === best.who || (T.c && T.c === best.c)); best.n = (same ? T.n : 0) + LOOK * p.bot.skill; best.at = now; I.prey = best; if (best.c) bots.hunters.sight(p, best.c, now); } else if (T && now - T.at > 50) I.prey = null;
    }
    const P = I.prey; if (!P || !P.who.alive || !fights(P.who.s) || (P.c && P.c.hp <= 0) || P.n < 20) return null; const o = P.c || P.who.s; return Object.assign(P, { x: o.x, y: P.c ? o.y : o.y + (o.prone ? 0.3 : 0.9), z: o.z, vx: o.vx, vy: o.vy || 0, vz: o.vz, d: Math.hypot(o.x - from[0], o.y - from[1], o.z - from[2]) });
  }
  sees(map, own, [x, y, z], q, c, d, now) {
    const X = (c || q.s).x, Y = c ? c.y + 0.4 : q.s.y + (q.s.prone ? 0.4 : 1.2), Z = (c || q.s).z, cars = map.cars; map.cars = cars.filter((o) => o !== own); const hit = meet(map, x, y, z, X, Y, Z); map.cars = cars;
    return !(hit && !(c ? hit.of === c || hit.t > 1 - 3 / d : q.box || hit.t > 0.995)) && !veiled(map.smokes, now, x, y, z, X, Y, Z) && this.battle.bots.clear(map, { x, z }, { x: X, z: Z }, Math.hypot(X - x, Z - z), y, Y) > 0.3;
  }
  // how far beside it he aims, this moment: his hand settles the longer he is on it (n), and shakes less the better he is. In m at d m
  shake(p, I, d, n) { const k = I.k ??= this.luck() * 99, t = this.game.tick * 0.021 + k, wide = (0.35 + d * 0.011 + d * 0.05 * Math.exp(-n / 60)) / p.bot.skill; return [Math.sin(t) * wide, (Math.sin(t * 1.7 + 2) * 0.35) * wide, Math.cos(t * 0.8 + 1) * wide]; }
  mates(p, x, z, r) { for (const q of this.game.players.values()) if (q !== p && q.alive && !q.s.dead && friends(p, q) && !(q.s.ride && q.s.ride === p.s.ride) && Math.hypot(q.s.x - x, q.s.z - z) < r) return true; return false; }

  // ---- "I need a ride!" (squads.js) ----  can p, who drives, take that person along? { wait: s he waits, spot: where he lands }, or null
  lift(p, who) {
    const { map } = this.game.current, c = map.cars[p.s.ride - 1], { players } = this.game, m = who.s; if (!c || c.hp < BURNING || dry(c) || !seatsOf(c).some((_, k) => !c.seats[k] || players.get(c.seats[k])?.bot)) return null; const d = Math.hypot(c.x - m.x, c.z - m.z); if (shores(c)) return d < 50 ? { wait: 30 } : null; if (!flying(c)) return { wait: 12 + d / 5 }; if (c.down) return { wait: 15 + d / 5 };
    let spot = null, least = Infinity; for (let r = 14; r <= 70; r += 8) for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6 + r, x = m.x + Math.sin(a) * r, z = m.z + Math.cos(a) * r, v = r + Math.hypot(x - c.x, z - c.z) * 0.1; if (v >= least || Math.max(Math.abs(x), Math.abs(z)) > map.half - 40 || this.covered(p.team, x, z, SHY) || !this.level(map, x, z, c.kind === LIFT ? 9 : 6) || map.cars.some((o) => o !== c && Math.hypot(o.x - x, o.z - z) < 14) || !this.free(map, x, z)) continue; least = v; spot = { x, z }; }
    return spot && { wait: 45, spot };
  }
  level(map, x, z, r) { const y = heightAt(map, x, z); for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; if (Math.abs(heightAt(map, x + Math.sin(a) * r, z + Math.cos(a) * r) - y) > r * 0.2) return false; } return true; }
  // every tick until that person is in it: a tank stands (and may still fire), a helicopter comes down beside them and stays there
  fetch(p, i, c, now) {
    const b = p.bot, I = b.in ??= { since: now, still: 0, tries: 0, back: 0 }, Q = b.request; if (shores(c)) { if (c.kind === BOAT && !c.seats[1]) this.boats.twin(p, i, c, I, now); i.buttons |= BTN.JUMP; return i; } if (c.kind === ARMOUR) { if (!c.seats[1]) this.cannon(p, i, c, I, now); return i; } i.yaw = heading(c); i.pitch = 0; i.mx = i.mz = 0; i.buttons = 0; if (c.hp < WORN && !c.down) return null;
    if (c.kind === LIFT) { I.phase = 'go'; I.drop = null; I.sure = false; } if (c.down) { if (!Q.landed) { Q.landed = true; Q.until = Math.max(Q.until, now + 15 * TICK_RATE); } i.buttons = BTN.CROUCH; return i; } if (!Q.spot) return null;
    const { x, z } = Q.spot, d = Math.hypot(x - c.x, z - c.z); this.steer(c, i, x, z, d > 6 ? 22 : 0, 32, d < 16 ? i.yaw : undefined); if (d < 2.5 && Math.hypot(c.vx, c.vz) < 1.6) { i.buttons &= ~BTN.JUMP; this.rise(c, i, clear(this.game.current.map, c) > 10 ? -3.5 : -1.4); } else if (d <= 6) { i.buttons &= ~BTN.CROUCH; this.rise(c, i, 0); } return i;
  }

  // ---- the tank ----
  // the driver: to the flag, stops to fight, stays in the ring until it is ours, and home when the fuel runs low
  drive(p, i, c, I, now) {
    const { map } = this.game.current, { motor, battle } = this, s = p.s, v = speedOf(c), h = heading(c); if (dry(c)) return this.out(p, i, now); let foe = null; if (!c.seats[1]) { this.cannon(p, i, c, I, now); foe = I.on; } else foe = this.game.players.get(c.seats[1])?.bot?.in?.on || null;
    const low = c.fuel !== undefined && c.fuel < LOW_FUEL; if (low && !I.home) I.home = true; if (I.home && c.fuel > 92) I.home = false;
    if (!I.home && (I.till === undefined || now > I.till)) { const f = battle.bots.goal(p); if (f !== I.flag) { I.tries = 0; I.since = now; } I.flag = f; I.till = now + 6 * TICK_RATE; }
    if (!I.home && now - I.since < 5 * TICK_RATE && (motor.coming(s.ride - 1) || now - I.since < TICK_RATE) && Math.hypot(c.x - c.home.x, c.z - c.home.z) < 5) { i.buttons |= BTN.JUMP; return i; }   // (waits for a gunner on his way)
    const way = I.home ? this.wheels(c, p.team) : motor.ways?.[I.flag], left = way ? this.least(way, c) : Infinity, flag = battle.flags[I.flag]; if (!(left < 1e5)) { i.buttons |= BTN.JUMP; return (I.lostWay = (I.lostWay || 0) + 1) > 8 * TICK_RATE ? this.out(p, i, now) : i; } I.lostWay = 0;
    if (I.home && depotAt(map, c, p.team, sideOf(map))) { i.buttons |= BTN.JUMP; return i; }
    const there = I.home ? left < 5 : inZone(flag, c) && Math.hypot(flag.x - c.x, flag.z - c.z) < 14;
    // an enemy tank or helicopter is met standing, the thick front towards it; before people with rockets close by it backs off
    if (foe && !I.home) { const to = Math.atan2(foe.x - c.x, foe.z - c.z), off = wrapAngle(to - h); if (foe.c?.kind === ARMOUR && foe.d < 190) { i.mx = Math.abs(off) > 0.12 ? clamp(-off * 2, -1, 1) : 0; i.mz = 0; if (!i.mx) i.buttons |= BTN.JUMP; return i; } if (!foe.c && foe.d < 16 && Math.abs(off) < 1 && !there) { i.mz = -0.8; return i; } }
    if (there || (!foe && c.hp < 90 && battle.bots.engineers.at(c, now))) { i.buttons |= BTN.JUMP; return i; }   // (stands still for whoever mends it)
    const w = motor.ahead(way, c.x, c.z, Math.abs(v) > 6 ? 5 : 3); if (!w) { i.buttons |= BTN.JUMP; I.till = 0; return i; }
    const { w: target, limit } = motor.traffic(c, I, motor.flank(c, I, w), v);
    if (limit < 1 || v > limit + 1) {
      I.slow = 0;
      i.buttons |= BTN.JUMP;
      return i;
    }
    const off = wrapAngle(Math.atan2(target[0] - c.x, target[1] - c.z) - h);
    if (now < (I.back || 0)) { i.mz = -1; i.mx = I.bend; return i; }
    I.slow = Math.abs(v) < 0.6 && Math.abs(off) < 0.6 ? (I.slow || 0) + 1 : 0; if (I.slow > 100) { I.slow = 0; I.back = now + (1.4 + this.luck()) * TICK_RATE; I.bend = this.luck() < 0.5 ? -0.8 : 0.8; if (++I.tries > 5) return this.out(p, i, now); }
    const pace = (foe ? 5 : 12) * Math.max(0, 1 - Math.abs(off) * 1.3) * (left < 40 ? 0.55 : 1);
    i.mx = clamp(-off * 2.4, -1, 1);
    i.mz = pace < 0.4 ? 0 : clamp((Math.min(limit, pace) - v) * 0.6 + 0.25, -0.5, 1); return i;
  }
  least(way, c) { const { nav } = this.motor; let best = way[nav.at(c.x, c.z)] ?? Infinity; for (let b = -2; b <= 2 && best === Infinity; b++) for (let a = -2; a <= 2; a++) best = Math.min(best, way[nav.at(c.x + a * 4, c.z + b * 4)] ?? Infinity); return best; }
  // the way home for a tank from everywhere: worked out in slices the first time somebody asks (nav.js, flood)
  wheels(c, team) { const key = `${team} ${Math.round(c.home.x)} ${Math.round(c.home.z)}`; let w = this.homes.get(key); if (!w) this.homes.set(key, (w = { run: this.motor.nav.flood(c.home.x, c.home.z, Infinity, 500), d: null })); if (!w.d) w.d = w.run.next().value || null; return w.d || this.motor.ways?.[0]; }
  // may he fire a shell at it? At a vehicle one crew at a time (hunters.js), and with a breath between two shells
  heavy(p, I, P, now) { if (!P.c) return true; const { hunters } = this.battle.bots; if (now < (I.next || 0) || !hunters.claim(p, P.c, now)) return false; I.shot = P.c; I.wide = null; I.next = now + (7 + this.luck() * 3) * hunters.level(p) * TICK_RATE; return true; }
  // the first shell at a vehicle mostly strikes beside it: so many m to one side
  beside(p, I, P) { if (I.wide?.c !== P.c) I.wide = { c: P.c, w: I.shot === P.c || this.luck() > 0.75 ? 0 : (this.luck() < 0.5 ? -1 : 1) * (5.5 + this.luck() * 2) }; return I.wide.w; }
  // the main gun: I.on is what he is at. Vehicles before people, people best when there are several; never with one of ours beside them
  cannon(p, i, c, I, now) {
    const { map } = this.game.current, s = p.s, from = breech(c), P = this.prey(p, I, [c.x, c.y + 1.9, c.z], c, 260, (q, o) => (!o ? 1 : o.kind === ARMOUR ? 3.2 : flying(o) ? (o.down || Math.hypot(o.vx, o.vy, o.vz) < 9 ? 0.8 : 0) : 2), now); I.on = P;
    I.yaw ??= heading(c); I.pitch ??= 0; if (!P) { I.yaw = wrapAngle(heading(c) + Math.sin(now * 0.004 + p.id) * 0.5); i.yaw = I.yaw; i.pitch = 0; return i; }
    const t = P.d / GUNS[14].speed, [a, b, d] = this.shake(p, I, P.d * (P.c && flying(P.c) && !P.c.down ? 1.8 : 1), P.n), w = P.c ? this.beside(p, I, P) : 0, sx = (P.z - c.z) / P.d * w, sz = (c.x - P.x) / P.d * w, at = { x: P.x + P.vx * t + a + sx, y: P.y - (P.c ? 0.2 : 0.6) + P.vy * t + b * 0.5, z: P.z + P.vz * t + d + sz }; [i.yaw, i.pitch] = toHit(c, from, at);
    if (P.n < (P.c && flying(P.c) && !P.c.down ? 190 : P.c ? 70 : 60 + P.d * 0.6) || c.load || s.cool || Math.abs(wrapAngle(i.yaw - s.aimYaw)) > 0.012 || Math.abs(i.pitch - s.aimPitch) > 0.012 || P.d < 11 || this.mates(p, P.x, P.z, 8.5)) return i;
    const m = muzzle(c, s), hit = meet(map, m[0], m[1], m[2], at.x, at.y, at.z, true); if ((!hit || hit.of === P.c || Math.hypot(hit.x - P.x, hit.z - P.z) < 4.5 + Math.abs(w)) && this.heavy(p, I, P, now)) i.buttons |= BTN.FIRE; return i;
  }

  // ---- flying ----  towards (x, z), `high` metres over what lies on the way, at most `fast` m/s; face: where the nose looks (none: ahead)
  // (floor: what `high` is counted from, where the roofs and trees beside him don't matter)
  steer(c, i, x, z, high, fast, face, floor) {
    const { map } = this.game.current, H = c.kind === LIFT ? LIFTER : HELI, h = heading(c), S = Math.sin(h), C = Math.cos(h); let dx = x - c.x, dz = z - c.z; const d = Math.hypot(dx, dz), way = Math.atan2(dx, dz);
    const own = (o) => Math.hypot(o.home.x - o.x, o.home.z - o.z), mine = own(c); let top = this.ground(map, c.x, c.z); const v = Math.hypot(c.vx, c.vz); for (let l = 15; l < Math.min(d, 30 + v * 4); l += 15) top = Math.max(top, this.ground(map, c.x + Math.sin(way) * l, c.z + Math.cos(way) * l)); let up = (floor ?? top) + high + H.cog - c.y, px = 0, pz = 0;
    for (const o of map.cars) { if (o === c || !flying(o) || o.down) continue; const u = c.x - o.x, w = c.z - o.z, l = Math.hypot(u, w) || 1; if (l > 65 || Math.abs(c.y - o.y) > 16 || (mine < 60 && mine < own(o) && own(o) < 90)) continue; const k = (65 - l) / 65 * 26; px += u / l * k; pz += w / l * k; up += map.cars.indexOf(c) < map.cars.indexOf(o) ? 9 : -4; }   // (gives way to others in the air; of two that come home to pads side by side the nearer one goes down first, or both would hang there)
    let pace = Math.min(fast, d * 0.32); if (up > 10) pace *= clamp(1.4 - up / 45, 0.12, 1); const turned = face === undefined ? wrapAngle(way - h) : 0; if (face === undefined && d > 40) pace *= clamp(1.35 - Math.abs(turned), 0.15, 1); dx = Math.sin(way) * pace + px; dz = Math.cos(way) * pace + pz; const a = dx * S + dz * C, r = -dx * C + dz * S;
    i.mz = clamp(a / (a > 0 ? H.top : H.back), -1, 1); i.mx = clamp(r / H.side, -1, 1); i.yaw = face ?? (d > 12 ? way : h); i.pitch = 0; this.rise(c, i, clamp(up * 0.55, -H.sink, H.climb)); return d;
  }
  // up and down are only buttons, so he taps them: towards so many m/s
  rise(c, i, want) { const e = want - c.vy; if (e > 1.1) i.buttons |= BTN.JUMP; else if (e < -1.1) i.buttons |= BTN.CROUCH; }
  // the ground there, the water, and the roofs and trees standing on it
  ground(map, x, z) { let y = Math.max(heightAt(map, x, z), waterAt(map, x, z) ?? -1e9); for (const h of housesAt(map, x, z)) y = Math.max(y, h.y + h.top - 4); return y; }
  // the enemy's guns against helicopters: a way that would lead into their reach bends round it. Gives a place to steer for
  round(c, team, x, z) {
    const guns = this.game.current.map.guns; if (!guns) return [x, z]; for (const g of guns.filter((q) => q.kind === AIR && q.hp > 0 && q.team !== team).sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z))) {
      const R = g.reach + SHY, gx = g.x - c.x, gz = g.z - c.z, d = Math.hypot(gx, gz), dx = x - c.x, dz = z - c.z, l = Math.hypot(dx, dz) || 1; if (d < R) return [c.x - gx / d * 80, c.z - gz / d * 80];
      const along = clamp((gx * dx + gz * dz) / l, 0, l), off = Math.hypot(gx - dx / l * along, gz - dz / l * along); if (off >= R || along < 1) continue; const side = (gx * dz - gz * dx) > 0 ? -1 : 1, a = Math.atan2(gx, gz) + side * Math.asin(Math.min(1, (R + 12) / d)), r = Math.min(l, Math.max(50, d * 0.6)); return [c.x + Math.sin(a) * r, c.z + Math.cos(a) * r];
    } return [x, z];
  }
  covered(team, x, z, more = 8) { return !!this.game.current.map.guns?.some((g) => g.kind === AIR && g.hp > 0 && g.team !== team && Math.hypot(g.x - x, g.z - z) < g.reach + more); }
  // back to where it belongs and down on the ground. True once it stands there
  home(c, i, team) {
    if (c.down) { i.yaw = heading(c); i.buttons |= BTN.CROUCH; return true; } const d = Math.hypot(c.home.x - c.x, c.home.z - c.z); if (d > 60) { this.steer(c, i, ...this.round(c, team, c.home.x, c.home.z), FLY, 34); return false; }
    this.steer(c, i, c.home.x, c.home.z, d > 5 ? 24 : 0, 34, d < 25 ? c.home.yaw : undefined); if (d < 1.6 && Math.hypot(c.vx, c.vz) < 1.2) { i.buttons = BTN.CROUCH; } else if (d <= 5) { i.buttons &= ~BTN.CROUCH; this.rise(c, i, clear(this.game.current.map, c) > 12 ? -2 : 0); } return false;
  }
  // burning: down at once wherever he is, and out; high enough he jumps
  bail(p, i, c, now) { const h = clear(this.game.current.map, c); if (c.down) return this.out(p, i, now); if (h > 85) { i.cmd = CMD.USE; return i; } i.buttons = BTN.CROUCH; i.mx = i.mz = 0; i.yaw = heading(c); return i; }

  // ---- the attack helicopter ----  runs at a target, breaks off to one side, turns, and comes again
  attack(p, i, c, I, now) {
    const { map } = this.game.current, { battle } = this, s = p.s, h = heading(c); if (c.doom) return i; if (dry(c)) return c.down ? this.out(p, i, now) : (this.steer(c, i, c.x, c.z, 0, 0, h), i); if (c.hp < 24) return this.bail(p, i, c, now);
    if ((c.fuel !== undefined && c.fuel < LOW_FUEL) || c.hp < WORN) I.home = true;
    if (I.home) { if (this.home(c, i, p.team)) { if (c.hp < WORN) return this.out(p, i, now); if ((c.fuel ?? 100) > 95 && c.pods === HELI.pods) I.home = false; else if (c.fuel < 50 && (I.wait = (I.wait || 0) + 1) > 40 * TICK_RATE) return this.out(p, i, now); } else I.wait = 0; return i; }
    if (c.down && now - I.since < 9 * TICK_RATE && (this.motor.coming(s.ride - 1) || now - I.since < 2 * TICK_RATE) && !c.seats[1]) { i.yaw = h; return i; }   // (waits for a gunner)
    const eye = placeOn(c, SIGHT), P = this.prey(p, I, eye, c, 300, (q, o) => (this.covered(p.team, (o || q.s).x, (o || q.s).z) ? 0 : !o ? (q.s.air ? 0 : 1) : o.kind === ARMOUR ? 2.4 : 2), now); I.on = P;
    // off to one side, out of their sights, until the rockets are there again
    if (I.away && (now > I.away.till || Math.hypot(I.away.x - c.x, I.away.z - c.z) < 30)) I.away = null; if (!c.pods && !I.away && P && P.d < 170) this.leaves(c, I, now, P, p.team);
    if (I.away) { this.steer(c, i, ...this.round(c, p.team, I.away.x, I.away.z), FLY, 40); return i; }
    if (P && c.pods && clear(map, c) > 9) {
      const flat = Math.hypot(P.x - c.x, P.z - c.z); if (flat < 60) { this.leaves(c, I, now, P, p.team); return this.attack2(c, i, I, p); }
      const v = Math.hypot(c.vx, c.vz), t = P.d / (GUNS[10].speed + v), [a, b, e] = this.shake(p, I, P.d, P.n), x = P.x + (P.vx - c.vx) * t + a, y = P.y - 0.3 + (P.vy - c.vy) * t + GRAVITY * GUNS[10].falls * t * t / 2 + b, z = P.z + (P.vz - c.vz) * t + e, want = Math.atan2(x - c.x, z - c.z), tip = Math.atan2(y - c.y, Math.hypot(x - c.x, z - c.z));
      this.steer(c, i, P.x, P.z, flat > 200 ? 42 : 30, flat > 170 ? 40 : 30, want); const F = placeOn(c, [0, 1.55, 100]), B = placeOn(c, [0, 1.55, 0]), nose = Math.atan2(F[1] - B[1], Math.hypot(F[0] - B[0], F[2] - B[2])), yaw = Math.atan2(F[0] - B[0], F[2] - B[2]); I.trim = clamp((I.trim || 0) + (tip - nose) * 0.02, -0.35, 0.35); i.pitch = clamp(tip + I.trim, -0.7, 0.4); if (flat < 230) i.mz = Math.max(i.mz, 0.55);
      const wide = 0.016 + 2.2 / P.d; if (P.n > 50 && P.d < 230 && Math.abs(wrapAngle(want - yaw)) < wide && Math.abs(tip - nose) < wide && !this.mates(p, P.x, P.z, 9) && (!P.c || battle.bots.hunters.claim(p, P.c, now))) i.buttons |= BTN.FIRE;
      if (P.c) { I.full ??= c.pods; if (I.full - c.pods >= SALVO) { I.full = undefined; this.leaves(c, I, now, P, p.team); } } return i;
    }
    // nobody in sight: to the flag, round about it, looking down
    I.trim = 0; if (I.till === undefined || now > I.till) { I.flag = this.busiest(p); I.till = now + (12 + this.luck() * 10) * TICK_RATE; I.turn = this.luck() < 0.5 ? -1 : 1; } const f = battle.flags[I.flag], d = Math.hypot(f.x - c.x, f.z - c.z);
    if (d > 190) this.steer(c, i, ...this.round(c, p.team, f.x, f.z), FLY, 38); else { const a = Math.atan2(c.x - f.x, c.z - f.z) + I.turn * 0.5, R = 120, E = map.half - 50; this.steer(c, i, ...this.round(c, p.team, clamp(f.x + Math.sin(a) * R, -E, E), clamp(f.z + Math.cos(a) * R, -E, E)), FLY, 24); if (d > 60) { i.yaw = wrapAngle(Math.atan2(f.x - c.x, f.z - c.z)); this.body(c, i, a, R, f); } } return i;
  }
  attack2(c, i, I, p) { this.steer(c, i, ...this.round(c, p.team, I.away.x, I.away.z), FLY, 40); return i; }
  // flies sideways round the flag while his nose looks at it
  body(c, i, a, R, f) { const h = heading(c), x = f.x + Math.sin(a) * R - c.x, z = f.z + Math.cos(a) * R - c.z, l = Math.hypot(x, z) || 1, v = 15, S = Math.sin(h), C = Math.cos(h), ahead = (x * S + z * C) / l * v, right = (-x * C + z * S) / l * v; i.mz = clamp(ahead / (ahead > 0 ? HELI.top : HELI.back), -1, 1); i.mx = clamp(right / HELI.side, -1, 1); }
  // where he breaks off to: ahead and to one side, a little further round each time, never into the reach of their guns
  leaves(c, I, now, P, team) {
    const E = this.game.current.map.half - 50, a = Math.atan2(c.vx, c.vz); I.turn = -(I.turn ?? 1); for (const k of [0.6, -0.6, 1.2, -1.2, 1.9, -1.9, 2.6]) { const w = a + I.turn * (k + this.luck() * 0.3), x = clamp(P.x + Math.sin(w) * 200, -E, E), z = clamp(P.z + Math.cos(w) * 200, -E, E); I.away = { x, z, till: now + 12 * TICK_RATE }; if (!this.covered(team, x, z, SHY + 15) && Math.hypot(x - c.x, z - c.z) > 90) return; }
  }
  // the flag where most enemies are, and not only ours
  busiest(p) { const { flags } = this.battle; let best = 0, most = -1; flags.forEach((f, k) => { if (!inPlay(this.battle, f)) return; const n = (f.here?.[other(p.team)] || 0) * 2 + (f.here?.[p.team] || 0) + (f.owner === p.team ? 0 : 1.5) + this.luck() * 2 - (this.covered(p.team, f.x, f.z) ? 9 : 0); if (n > most) { most = n; best = k; } }); return best; }
  // the gunner's gun under the nose, in bursts
  nose(p, i, c, I, now) {
    const { map } = this.game.current, s = p.s; if (c.down) { const pilot = this.game.players.get(c.seats[0]); if (c.hp < WORN || (!pilot && now - (I.none ??= now) > 6 * TICK_RATE)) return this.out(p, i, now); if (pilot) I.none = undefined; } i.yaw = heading(c); if (!c.seats[0] && !c.down) return clear(map, c) > 85 ? this.out(p, i, now) : i;
    const eye = placeOn(c, SIGHT), P = this.prey(p, I, eye, c, 260, (q, o) => (!o ? 1.3 : o.kind === ARMOUR ? (q.s.seat === 2 ? 0.5 : 0) : 1.6), now); I.yaw ??= heading(c); I.pitch ??= -0.15; let yaw = heading(c), pitch = -0.12;
    if (P) { const t = P.d / (GUNS[11].speed * 0.94), [a, b, e] = this.shake(p, I, P.d, P.n), x = P.x + (P.vx - c.vx) * t + a * 0.8 - eye[0], y = P.y + (P.vy - c.vy) * t + GRAVITY * t * t / 2 + b * 0.8 - eye[1], z = P.z + (P.vz - c.vz) * t + e * 0.8 - eye[2]; yaw = Math.atan2(x, z); pitch = Math.atan2(y, Math.hypot(x, z)); }
    I.yaw = wrapAngle(I.yaw + clamp(wrapAngle(yaw - I.yaw) * 0.2, -0.07, 0.07)); I.pitch += clamp((pitch - I.pitch) * 0.2, -0.05, 0.05); i.yaw = I.yaw; i.pitch = I.pitch; if (!P || P.n < 45 || Math.abs(wrapAngle(yaw - s.aimYaw)) > 0.02 + 0.6 / P.d || Math.abs(pitch - s.aimPitch) > 0.02 + 0.6 / P.d) return i;
    if (now > (I.rest || 0) && (!P.c || this.battle.bots.hunters.claim(p, P.c, now))) { I.burst = (I.burst || 0) + 1; if (I.burst > 40) { I.burst = 0; I.rest = now + (22 + this.luck() * 40 + (P.c ? 110 : 0)) * p.bot.pause; } i.buttons |= BTN.FIRE; } return i;
  }

  // ---- the transport helicopter ----  waits for the others, flies them to a flag that isn't ours, hangs over it until they are down their ropes, and comes home for more
  ferry(p, i, c, I, now) {
    const { map } = this.game.current, s = p.s, h = heading(c); if (c.doom) return i; if (dry(c)) return c.down ? this.out(p, i, now) : (this.steer(c, i, c.x, c.z, 0, 0, h), i); if (c.hp < 24) return this.bail(p, i, c, now); const riders = c.seats.slice(CREW).filter(Boolean).length; I.phase ??= c.down ? 'load' : 'go';
    if ((c.fuel !== undefined && c.fuel < LOW_FUEL) || (c.hp < WORN && !(riders && (I.phase === 'drop' || (I.phase === 'go' && I.drop && Math.hypot(I.drop.x - c.x, I.drop.z - c.z) < 220))))) I.phase = 'home'; I.from ??= now;   // (badly hit, he still lets them down if it isn't far)
    if (I.phase === 'load') {   // (not while somebody is still on his way to it)
      i.yaw = h; i.buttons |= BTN.CROUCH; const t = (now - I.from) / TICK_RATE; if (c.hp < WORN) return this.out(p, i, now); if (!((c.fuel ?? 100) > 60 && (riders >= 5 || (riders && t > 30) || (!this.motor.coming(s.ride - 1) && ((riders >= 3 && t > 6) || (riders >= 2 && t > 14) || (riders && t > 24)))))) return t > 45 && !riders ? this.out(p, i, now) : i; I.phase = 'go'; I.drop = I.not = null; I.sure = false; I.from = now;
    }
    if (I.phase === 'go') {
      if (!I.drop) { I.drop = this.spot(p); if (!I.drop) { I.phase = 'home'; return i; } } const { x, z } = I.drop, d = Math.hypot(x - c.x, z - c.z); if (d < 130 && !I.sure) { I.sure = true; I.drop = this.spot(p) || I.drop; return i; } if (d > 70) { this.steer(c, i, ...this.round(c, p.team, x, z), FLY, 34); return i; }
      const near = d < 16; this.steer(c, i, x, z, LOWERS, 34, near ? h : undefined, near ? heightAt(map, x, z) : undefined); I.near = near ? (I.near || 0) + 1 : 0;
      if (I.near > 10 * TICK_RATE) { I.near = 0; (I.not ??= []).push(I.drop); I.drop = this.spot(p, I.not); I.sure = true; if (!I.drop) I.phase = 'home'; return i; }   // (something keeps him from coming low enough there: another place)
      if (d < 7 && Math.hypot(c.vx, c.vy, c.vz) < 4 && clear(map, c) < ROPE) { I.phase = 'drop'; I.from = now; } return i;
    }
    if (I.phase === 'drop') { this.steer(c, i, I.drop.x, I.drop.z, LOWERS, 6, h, heightAt(map, I.drop.x, I.drop.z)); const t = (now - I.from) / TICK_RATE; if ((!riders && !c.hung && t > 0.5) || (t > 26 && !c.hung)) { I.phase = 'home'; I.from = now; } return i; }
    if (this.home(c, i, p.team)) { if (c.hp < WORN) return this.out(p, i, now); I.phase = 'load'; I.from = now; } return i;
  }
  // Where to let them down: as near as can be to a flag that isn't ours, or to one of ours they are taking, where the ropes hang free of
  // trees and houses (over low ones the rotor may turn), not right among the enemy, and out of sight of their tanks
  spot(p, not = []) {
    const { map } = this.game.current, { flags } = this.battle, goal = flags[this.battle.bots.goal(p)], tanks = map.cars.filter((o) => o.kind === ARMOUR && o.hp > 0 && this.game.players.get(o.seats[0])?.team === other(p.team)), foes = [...this.game.players.values()].filter((q) => q.alive && !q.s.dead && !q.s.air && !q.target && q.team === other(p.team)); let best = null, least = Infinity;
    for (const f of flags) { const ours = f.owner === p.team && f !== goal; if ((ours && !f.here?.[other(p.team)]) || !inPlay(this.battle, f)) continue; for (let r = 0; r <= 150; r += 10) for (let k = 0; k < (r ? 8 : 1); k++) {
      const a = k * 0.785 + r, x = f.x + Math.sin(a) * r, z = f.z + Math.cos(a) * r; let v = r + (f === goal ? 0 : 30); if (Math.max(Math.abs(x), Math.abs(z)) > map.half - 40 || this.covered(p.team, x, z, SHY) || !this.battle.nav.open(x, z) || not.some((o) => Math.hypot(o.x - x, o.z - z) < 12)) continue; for (const q of foes) { const d = Math.hypot(q.s.x - x, q.s.z - z); if (d < 90) v += d < 20 ? 25 : d < 45 ? 9 : 4; } if (v >= least) continue;
      for (const o of tanks) { const d = Math.hypot(o.x - x, o.z - z); if (d < 230 && (d < 60 || !meet(map, o.x, o.y + 1.5, o.z, x, heightAt(map, x, z) + LOWERS, z))) v += 60; } if (v >= least || !this.hangs(map, x, z)) continue; least = v; best = { x, z }; } }
    return best;
  }
  // can one hover there on LOWERS with the ropes out? Rotors clear of whatever is that high, and nothing at all under the doors
  hangs(map, x, z) {
    const w = waterAt(map, x, z), y = heightAt(map, x, z), T = map.trees; if (w !== null && w > y) return false; for (const n of near(map, x, z, 15)) { if (T.down.has(n)) continue; const d = Math.hypot(T.x[n] - x, T.z[n] - z); if (d < 5 || (d < 15 && T.y[n] + KINDS[T.kind[n]].tall * T.scale[n] > y + LOWERS - 1)) return false; }
    for (const h of map.houses?.list || []) { const [u, v] = toHouse(h, x, z), by = h.y + h.top > y + LOWERS - 2 ? 12 : 5; if (Math.abs(u) < h.w * M.cell / 2 + by && Math.abs(v) < h.d * M.cell / 2 + by) return false; } return true;
  }
  free(map, x, z) {
    const w = waterAt(map, x, z); if (w !== null && w > heightAt(map, x, z)) return false; for (const n of near(map, x, z, 15)) if (Math.hypot(map.trees.x[n] - x, map.trees.z[n] - z) < 14 && !map.trees.down.has(n)) return false;
    for (const h of map.houses?.list || []) { const [u, v] = toHouse(h, x, z); if (Math.abs(u) < h.w * M.cell / 2 + 12 && Math.abs(v) < h.d * M.cell / 2 + 12) return false; } return true;
  }
}
const s0 = (p) => p.s.seat === 0;
