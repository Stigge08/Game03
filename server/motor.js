// Bots and cars: who gets in with whom, driving to a flag, getting out again. Like the rest of a bot it is only made-up
// input. A bot joins a friend who waits at the wheel (the horn calls them from further off), or takes a car nobody
// wants for a long way, waits a moment for the others, and stops short of the flag.
import { kindOf } from '../shared/vehicles.js';
import { nearest } from '../shared/roads.js';
import { onDeck } from '../shared/works.js';
import { dry } from '../shared/fuel.js';
import { BTN, CMD, TICK_RATE } from '../shared/sim.js';
import { clear } from '../shared/heli.js';
import { HATCH, muzzle as muzzleOf } from '../shared/tank.js';
import { CREW, HOLD, KIND as LIFT, SIDE, green, isOpen, muzzle as doorMuzzle, roped, dangles, under as ropeGap, slidOpen } from '../shared/transport.js';
import { SEAT as ROOF, atRing, muzzle as roofMuzzle, onRoof } from '../shared/roofgun.js';
import { friends, inPlay } from '../shared/battle.js';
import { meet } from '../shared/bullets.js';
import { GUNS, gunIn } from '../shared/weapons.js';
import { seatsOf, heading, seatFor, shut, speedOf, toWorld, upright } from '../shared/car.js';
import { clamp, wrapAngle } from '../fieldkit/core/math.js';
import { Nav } from './nav.js';
import { Crews } from './crews.js';

const NEAR = 24, CALLED = 48, EMPTY = 34, FAR = 95, LEAST = 45;   // metres to a friend's car, to one that sounds its horn, to an empty one; how far off a flag is worth driving to; a car more broken than LEAST is left alone
const STOP = 24, PACE = 14, BURNING = 30;                          // where it stops before a flag; m/s; under BURNING everyone gets out
export class Motor {
  constructor(game, battle, luck) { this.game = game; this.battle = battle; this.luck = luck; this.crews = new Crews(this); }
  // the way to each flag for something as wide as a car, worked out once like the soldiers' (nav.js)
  open() {
    const map = this.game.current.map; this.map = map; this.ways = this.known = null; this.crews.open(); if (!map.cars?.length) return;
    this.nav = new Nav(map, true); this.known = new Map(); this.relist();
  }
  // the ways to the flags, in the order of their letters (another one in every battle: turnRound in battle.js)
  relist() {
    if (!this.ways && !this.known) return; this.ways = this.battle.all.map((f) => { const key = `${f.x} ${f.z}`; if (!this.known.has(key)) this.known.set(key, this.wayTo(f)); return this.known.get(key); });
  }
  wayTo(f) {
    let at = null, least = Infinity; for (let b = -28; b <= 28; b += 4) for (let a = -28; a <= 28; a += 4) { const d = Math.hypot(a, b); if (d < least && this.nav.open(f.x + a, f.z + b)) { least = d; at = [f.x + a, f.z + b]; } } return at && this.nav.field(...at);
  }
  // metres left to drive; a car may have a wheel in a square with no way through it, so the ones round it count too
  left(flag, x, z) { const w = this.ways?.[flag]; if (!w) return Infinity; let best = w[this.nav.at(x, z)] ?? Infinity; if (best < Infinity) return best; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) best = Math.min(best, w[this.nav.at(x + a * 4, z + b * 4)] ?? Infinity); return best; }
  // a place to steer for: as far along the way as there is open ground straight towards it, so corners aren't cut
  ahead(way, x, z, steps) {
    let best = null; for (let n = 1; n <= steps; n++) { const w = this.nav.next(way, x, z, n); if (!w) break; const l = Math.hypot(w[0] - x, w[1] - z); let free = true; if (n > 1) for (let d = 3; d < l && free; d += 2) free = this.nav.open(x + (w[0] - x) * d / l, z + (w[1] - z) * d / l); if (!free) break; best = w; } return best;
  }
  // One choice per objective. A flank is a clear stretch to a cheaper cell in the existing flag field.
  flank(c, I, w) {
    const flag = this.battle.flags?.[I.flag];
    if (!flag || I.home) return w;
    const dx = flag.x - c.x, dz = flag.z - c.z, distance = Math.hypot(dx, dz);
    if (distance > 95 || distance < STOP) return w;
    if (I.approach?.flag !== flag) {
      const roll = this.luck();
      I.approach = { flag, side: roll < 0.5 ? 0 : roll < 0.75 ? -1 : 1, next: 95 };
    }
    const a = I.approach, nav = this.nav;
    if (!a.side) return w;
    if (a.target) {
      const [x, z] = a.target;
      if (a.nav === nav && !I.tries && Math.hypot(x - c.x, z - c.z) > 8 && nav.free(c.x, c.z, x, z)) return a.target;
      a.side = 0;
      return w;
    }
    if (I.tries || distance > a.next || distance < 45) return w;
    a.next = distance - 12;
    const roads = this.map.meta.roads || [], way = this.ways[I.flag], here = way[nav.at(c.x, c.z)];
    if (!Number.isFinite(here)) return w;
    for (const side of [a.side, -a.side]) {
      const x = flag.x + (side * 30 * dz - 14 * dx) / distance;
      const z = flag.z - (side * 30 * dx + 14 * dz) / distance;
      const left = way[nav.at(x, z)];
      if (!(left < here - 8 && left < 55) || !nav.free(c.x, c.z, x, z)) continue;
      if (nav.decks && (nav.decks[nav.at(c.x, c.z)] || nav.mixed(c.x, c.z, x, z))) continue;
      const road = nearest(roads, x, z);
      if (road && road.d < roads[road.r][0] + 3) continue;
      a.nav = nav;
      a.target = [x, z];
      return a.target;
    }
    return w;
  }
  // Use the common route, but look for a clear shoulder around a slower vehicle.
  traffic(c, I, w, v) {
    const h = heading(c), s = Math.sin(h), k = Math.cos(h), map = this.map;
    let lead, gap = 15 + Math.max(0, v) * 2.4;
    for (const q of map.cars) {
      if (q === c || Math.abs(q.y - c.y) > 3) continue;
      const x = q.x - c.x, z = q.z - c.z, d = x * s + z * k;
      if (d <= 0 || d >= gap || Math.abs(x * k - z * s) > (q.kind || c.kind ? 4 : 3)) continue;
      lead = q;
      gap = d;
    }
    const plan = { w, limit: Infinity };
    if (I.pass) {
      const { x, z, dx, dz, obstacle } = I.pass;
      const left = (x - c.x) * dx + (z - c.z) * dz;
      if (left > 1 && (!lead || lead === obstacle) && this.nav.free(c.x, c.z, x, z)) {
        const ahead = Math.min(7, Math.max(0, left - 3));
        return { w: [x - dx * ahead, z - dz * ahead], limit: 8 };
      }
      I.pass = null;
    }
    if (!lead) return plan;
    const speed = lead.vx * s + lead.vz * k, room = gap - (lead.kind || c.kind ? 9 : 7);
    plan.limit = Math.max(0, speed) + Math.max(0, room * 0.42);
    if (gap < 9 || speed > 7 || onDeck(map, c.x, c.z) !== null || onDeck(map, lead.x, lead.z) !== null) return plan;
    const side = (lead.x - c.x) * k - (lead.z - c.z) * s >= 0 ? -1 : 1;
    for (const sign of [side, -side]) {
      const offset = sign * (lead.kind || c.kind ? 6 : 5);
      const x = lead.x + k * offset, z = lead.z - s * offset;
      if (!this.nav.free(c.x, c.z, x, z) || !this.nav.free(x, z, x + s * 7, z + k * 7)) continue;
      if (map.cars.some(q => q !== c && q !== lead && Math.abs(q.y - c.y) < 3 &&
        Math.abs((q.x - x) * k - (q.z - z) * s) < 4 && Math.abs((q.x - x) * s + (q.z - z) * k) < gap + 6)) continue;
      I.pass = { x: x + s * 7, z: z + k * 7, dx: s, dz: k, obstacle: lead };
      plan.w = [x, z];
      plan.limit = Math.min(9, Math.max(3, plan.limit));
      break;
    }
    return plan;
  }
  driver(c) { return this.game.players.get(c.seats[0]) || null; }
  // how many bots are on their way to it
  coming(i, but = null) { let n = 0; for (const p of this.game.players.values()) if (p !== but && p.bot?.trip?.car === i && !p.s.ride && p.alive && !p.s.dead) n++; return n; }
  // the car this bot should get into now, or null: { car, flag, till }
  wants(p, flag, now) {
    const { map, players } = { map: this.game.current.map, players: this.game.players }, b = p.bot, s = p.s; if (!map.cars?.length || s.air) return null; const { squads } = this.battle, lead = squads.guide(p), sent = !!squads.party(p), beside = !sent && lead?.alive && !lead.s.dead && !lead.s.air && (b.home || Math.hypot(lead.s.x - s.x, lead.s.z - s.z) < 80); if (now < (b.noCar || 0) && !(lead?.s.ride && now > b.noCar - 22 * TICK_RATE)) return null; let best = null, least = Infinity;
    map.cars.forEach((c, i) => {
      if (shut(map, c)) return; const with_ = c.kind && c.seats[0] && !players.get(c.seats[0])?.bot;   // (a person has it: they come along)
      if (c.kind && !with_) { const w = this.crews.worth(p, c, i, now, lead, beside, Math.hypot(c.x - s.x, c.z - s.z)); if (w < least) { least = w; best = i; } return; }
      if (c.kind === 1 && (!c.down || c.seats[1] || this.coming(i, p))) return;
      if (kindOf(c).turret && (c.seats[2] || this.coming(i, p) || !players.get(c.seats[0]) || players.get(c.seats[0]).bot)) return;   // (a person who drives has the main gun as well: they take only the machine gun)
      if (c.kind === LIFT && (!c.down || !players.get(c.seats[0]) || players.get(c.seats[0]).bot)) return;   // (along with a person who flies: at its guns and in its hold)
      const d = Math.hypot(c.x - s.x, c.z - s.z); if (d > CALLED || c.hp < LEAST || c.fuel < 12 || !upright(c) || Math.abs(speedOf(c)) > 3.5 || Math.abs(c.y - s.y) > 7) return;
      const aboard = c.seats.map((id) => players.get(id)).filter(Boolean); if (aboard.some((q) => q.team !== p.team || (sent && q === lead))) return; const mine = aboard.some((q) => q === lead), kept = mine ? 0 : this.kept(aboard, c, p), free = seatsOf(c).length - aboard.length - (mine ? 0 : this.coming(i, p)) - kept; if (free <= 0 || (beside && !mine)) return;   // (his leader's before all others; on foot beside him he takes none)
      if (aboard.length) { const person = aboard.some((q) => !q.bot); const near = mine ? -99 : person ? -30 : 0; if (d < (mine || (person && now < (c.calls || 0)) ? CALLED : NEAR) && d + near < least) { least = d + near; best = i; } return; }
      if (d > EMPTY || b.foe || this.game.garage.saved(c, p.team) || this.coming(i, p) || !(this.left(flag, c.x, c.z) < 1e5) || this.left(flag, c.x, c.z) < FAR) return;
      for (const q of players.values()) if (!q.bot && q.team === p.team && q.alive && !q.s.dead && !q.s.ride && Math.hypot(q.s.x - c.x, q.s.z - c.z) < 30) return;   // (people first)
      if (d < least) { least = d; best = i; }
    }); return best === null ? null : { car: best, flag, till: now + (map.cars[best].kind ? 45 : 14) * TICK_RATE };
  }
  // seats kept for the bots of a person's own squad who are near enough to come
  kept(aboard, c, but) { let n = 0; const { squads } = this.battle; for (const q of this.game.players.values()) if (q !== but && q.bot && q.alive && !q.s.dead && q.s.hp > 0 && !q.s.ride && !q.s.air && Math.hypot(q.s.x - c.x, q.s.z - c.z) < CALLED && aboard.some((o) => !o.bot && squads.mates(o, q)) && q.bot.trip?.car === undefined) n++; return n; }
  // on foot, on the way to it: [x, z] to go, or true when he gets in
  approach(p, now) {
    const map = this.game.current.map, b = p.bot, s = p.s, c = map.cars[b.trip.car], at = seatFor(map, s); if (now > b.trip.till || !c || c.hp < LEAST || Math.abs(speedOf(c)) > 6) { b.trip = null; b.noCar = now + 6 * TICK_RATE; return null; }
    if (at?.car === b.trip.car + 1 && (s.grounded || s.swim === 1)) return true; const round = c.kind && this.crews.walk(s, c); if (round) return round; let best = null, least = Infinity; seatsOf(c).forEach((q, k) => { if (c.seats[k] || (kindOf(c).turret && k !== 2 && c.seats[0] && !this.game.players.get(c.seats[0])?.bot) || (c.kind === LIFT && (c.seats[0] ? k < CREW : k))) return; const w = toWorld(c, [q.door[0] * 1.35, 0, q.door[1]]), l = Math.hypot(w[0] - s.x, w[2] - s.z); if (l < least) { least = l; best = [w[0] - s.x, w[2] - s.z]; } });
    if (c.kind === LIFT && c.seats[0] && slidOpen(c)) for (const k of [1, -1]) { const w = toWorld(c, [k * 2.5, 0, SIDE.mid]), l = Math.hypot(w[0] - s.x, w[2] - s.z); if (l < least) { least = l; best = [w[0] - s.x, w[2] - s.z]; } } return best;   // (in by a side door, if one is open and nearer)
  }
  // at the machine gun in a tank's hatch, at a helicopter's door or on a car's roof: whom he sees nearest, in short bursts
  gun(p, i, c, now) {
    const { game } = this, map = game.current.map, b = p.bot, s = p.s, I = b.in, hung = s.hang > 0, door = c.kind === LIFT && !hung, roof = !hung && atRing(c, s.seat), from = hung ? [s.x, s.y + s.eye, s.z] : (door ? doorMuzzle : roof ? roofMuzzle : muzzleOf)(c, { seat: s.seat, weapon: HATCH, aimYaw: s.aimYaw, aimPitch: s.aimPitch }); I.yaw ??= i.yaw; I.pitch ??= 0;
    if ((now + p.id) % 12 === 0) { let best = null, least = 120; for (const q of game.players.values()) { if (!q.alive || q.target || q.s.dead || q.s.hp === 0 || q.s.air === 1 || friends(p, q) || q === p) continue; const m = map.cars[q.s.ride - 1]; if (m?.kind === 2) continue; const d = Math.hypot(q.s.x - c.x, q.s.z - c.z) * (q === I.foe ? 0.7 : 1); if (d >= least || d < 5 || (door && Math.abs(wrapAngle(Math.atan2(q.s.x - c.x, q.s.z - c.z) - i.yaw)) > 1) || (roof && !this.reaches(c, from, q.s))) continue; const hit = meet(map, ...from.slice(0, 3), q.s.x, q.s.y + 1, q.s.z); if (hit && !(m && hit.what === 'metal')) continue; best = q; least = d; } if (best !== I.foe) I.track = 0; I.foe = best; }
    const q = I.foe; let yaw = i.yaw, pitch = 0; if (q?.alive && !q.s.dead) { const g = hung ? gunIn(s, 1) : GUNS[15], x = q.s.x - from[0], z = q.s.z - from[2], d = Math.hypot(x, z), t = d / g.speed; yaw = Math.atan2(x + q.s.vx * t, z + q.s.vz * t); pitch = Math.atan2(q.s.y + 0.95 + 4.9 * t * t - from[1], d); const wide = (0.012 + 0.04 * Math.exp(-(I.track = (I.track || 0) + 1) / 70)) / (b.skill || 1), k = now * 0.07 + p.id; yaw += Math.sin(k) * wide; pitch += Math.sin(k * 1.7) * wide * 0.6; if (Math.abs(wrapAngle(yaw - I.yaw)) < 0.05 && Math.abs(wrapAngle(I.yaw - s.aimYaw)) < 0.12 && I.track > 25 && now % 70 < 34) i.buttons |= BTN.FIRE; }
    I.yaw += clamp(wrapAngle(yaw - I.yaw) * 0.16, -0.06, 0.06); I.pitch += (pitch - I.pitch) * 0.16; i.yaw = I.yaw; i.pitch = I.pitch;
  }
  // can the gun on the roof be tipped so far down, or up?
  reaches(c, from, q) { const x = q.x - from[0], z = q.z - from[2], p = Math.atan2(q.y + 0.95 - from[1], Math.hypot(x, z)); return Math.abs(p) < 0.6 && Math.abs(onRoof(c, Math.atan2(x, z), p)[1] - p) < 0.12; }
  // in the hold of a transport helicopter: he stands there until the person he goes with is out, or it has landed near a flag,
  // and walks down the ramp, or out by a side door if one is open and nearer; in the air only by the green light
  standing(p, i, c, I, now, led) {
    const { map } = this.game.current, s = p.s; i.yaw = 0; if (led) I.with = true; const here = c.down && Math.abs(speedOf(c)) < 1, near = here && this.battle.flags.some((f) => inPlay(this.battle, f) && (f.owner !== p.team || Math.abs(f.hold) < 100) && Math.hypot(f.x - c.x, f.z - c.z) < 60);
    // on a rope he slides by himself, and lets go at its end only near the ground. The ropes are for him when the pilot has hovered low
    // for a while, the doors open, well away from the base; along with a passenger only after him
    if (s.hang > 0) { p.bot.noCar = now + 25 * TICK_RATE; if (!dangles(s)) { i.yaw = wrapAngle(s.ex); return i; } this.gun(p, i, c, now); i.yaw = wrapAngle(i.yaw - heading(c)); if (i.buttons & BTN.FIRE) i.buttons |= BTN.AIM; else if (!s.act && s.weapon && s[s.weapon === 2 ? 'mag2' : 'mag'] === 0) i.cmd = CMD.RELOAD; if (ropeGap(map, c, s) < 3.5 && now % 20 === 0) i.buttons = BTN.JUMP; return i; }
    if (this.driver(c)?.bot?.in?.phase === 'drop' && !c.sides && !c.hung && (now + p.id * 7) % 45 === 0) { i.cmd = CMD.DOORS; return i; }   // (somebody has shut them: they belong to whoever is aboard)
    const lead = this.battle.squads.guide(p), low = roped(c, clear(map, c), 0) && Math.hypot(c.vx, c.vy, c.vz) < 2.5 && (c.put || Math.hypot(c.x - c.home.x, c.z - c.home.z) > 70); I.low = low ? (I.low || 0) + 1 : 0;
    const drop = I.low > (this.driver(c)?.bot?.in?.phase === 'drop' ? 3 : 150) && (!led || !lead.s.seat || lead.s.hang > 0);
    if (!drop && !((here && (c.hp < BURNING || near || !c.seats[0] || (I.with && !led))) || (!led && I.with && green(map, c)))) { const gun = (led || (this.driver(c)?.bot && c.down && c.seats.slice(CREW).filter(Boolean).length > 3)) && (now + p.id) % 40 === 0 ? [1, 2].find((k) => !c.seats[k]) : 0; if (gun) i.cmd = CMD.SEAT + gun; return i; }   // (a free gun is taken from in here)
    const k = s.ox < 0 ? -1 : 1, by = slidOpen(c) && (drop || !isOpen(c) || Math.abs(s.oz - SIDE.mid) < s.oz - HOLD.edge);
    if (by) { p.bot.noCar = now + 25 * TICK_RATE; i.yaw = Math.abs(s.oz - SIDE.mid) < 0.75 ? k * Math.PI / 2 : Math.atan2(k * 0.3 - s.ox, SIDE.mid - s.oz); i.mz = 1; return i; }
    if (!isOpen(c)) { if (here && !c.open) { if (s.oz > HOLD.hinge + 1.4) { i.yaw = Math.PI; i.mz = 1; } else if (now % 40 === 0) i.cmd = CMD.USE; } return i; }
    p.bot.noCar = now + 25 * TICK_RATE; i.yaw = Math.atan2(-s.ox, HOLD.edge - 1 - s.oz); i.mz = 1; return i;
  }
  // in the car: his input
  aboard(p, now) {
    const { game } = this, map = game.current.map, b = p.bot, s = p.s, c = map.cars[s.ride - 1], v = speedOf(c), i = { seq: 0, mx: 0, mz: 0, yaw: heading(c), pitch: 0, buttons: 0, cmd: 0 };
    b.yaw = i.yaw; b.pitch = 0; b.foe = b.mend = b.post = b.hunt = b.creep = b.house = b.lie = b.tyre = b.watch = null; b.cover = b.run = b.aid = b.way = b.spot = null; b.stuck = 0; if (!b.in) b.in = { since: now, still: 0, flag: b.trip?.flag ?? this.battle.bots.goal(p), tries: 0, back: 0 }; const I = b.in, driver = this.driver(c); b.trip = null; I.still = Math.abs(v) < 1 ? I.still + 1 : 0;
    const out = () => { if (!s.act && Math.abs(v) < 7) i.cmd = CMD.USE; i.mz = s.seat || Math.abs(v) < 0.5 ? 0 : -Math.sign(v); if (!s.seat) i.buttons |= BTN.JUMP; b.noCar = now + 25 * TICK_RATE; return i; }, lead = this.battle.squads.guide(p), led = lead?.alive && lead.s.ride === s.ride && !lead.s.dead;
    if (this.battle.bots.engineers.leaves(p, c, I, now)) return out();   // (to mend it)
    if (c.kind === 6) return this.crews.ferries.aboard(p, i, c, I, now, out, led, driver);
    if (c.kind && !s.hold && (!c.put || b.crew || s.seat) && (!s.seat || (s.seat === 1 && c.kind !== LIFT))) { if (kindOf(c).turret && c.hp < BURNING) return out(); return this.crews.aboard(p, i, c, I, now); }
    if (c.kind === 2 && !s.seat) { if (c.hp < BURNING) return out(); i.buttons = BTN.JUMP; return i; }   // (put at its wheel for testing: he only sits there)
    if (c.kind === 4 && s.seat < 2) { i.buttons = BTN.JUMP; return i; }   // (put aboard for testing: it lies still)
    if (c.kind === 1 && !s.seat) return i;   // (put at its stick for testing: it hovers)
    if (s.hold) return this.standing(p, i, c, I, now, led); if (c.kind === LIFT && !s.seat) { i.buttons = c.down ? 0 : BTN.CROUCH; return i; }   // (put at its stick for testing: he lands)
    if (c.kind === LIFT && driver?.bot && !driver.bot.in?.done) { i.yaw = heading(c) + (s.seat === 1 ? 1 : -1) * Math.PI / 2; this.gun(p, i, c, now); return i; }   // (at a gun, with a bot who flies: he stays)
    if (dry(c)) return out(); if (c.hp < BURNING || (now - p.hurtAt < 40 && Math.abs(v) < 3 && !(led && I.still < TICK_RATE))) return out();
    if (c.kind === LIFT) i.yaw = heading(c) + (s.seat === 1 ? 1 : -1) * Math.PI / 2; if ((c.kind && c.kind % 2 === 0 && s.seat === 2) || c.kind === LIFT || (!c.kind && s.seat === ROOF && !s.act)) this.gun(p, i, c, now);
    if (!c.kind && s.seat && s.seat !== ROOF && !c.seats[ROOF] && !s.act && (now + p.id * 7) % 30 === 0) { i.cmd = CMD.SEAT + ROOF; return i; }   // (the gun on the roof is not left empty while anyone but the driver is in the car)
    if (s.seat) {   // goes along: until it stops where there is something to do, or nobody drives any more
      if (led && this.battle.squads.party(p)) return out(); if (led) { I.with = true; return i; } if (I.with) return out();   // (with a person who leads him he stays as long as that one does)
      if (!driver) return I.alone = (I.alone || 0) + 1, I.alone > 2 * TICK_RATE ? out() : i; I.alone = 0; if (driver.bot) return driver.bot.in?.done ? out() : i;
      return I.still > 2.5 * TICK_RATE && now - I.since > 5 * TICK_RATE && this.battle.flags.some((f) => inPlay(this.battle, f) && (f.owner !== p.team || Math.abs(f.hold) < 100) && Math.hypot(f.x - c.x, f.z - c.z) < 45) ? out() : i;
    }
    // ---- at the wheel ----
    const left = this.left(I.flag, c.x, c.z); if (I.done || !(left < 1e5) || now - I.since > 100 * TICK_RATE || I.tries > 3) { I.done = true; return out(); }
    if (left < STOP && Math.abs(v) < 9) { I.done = true; return out(); }
    if (now - I.since < 2.5 * TICK_RATE || (this.coming(s.ride - 1) && now - I.since < 7 * TICK_RATE)) { i.buttons |= BTN.JUMP; return i; }   // (waits for those on their way)
    if (Math.abs(v) < 2 && (c.hp < 90 || c.tyres) && this.battle.bots.engineers.at(c, now)) { i.buttons |= BTN.JUMP; I.since++; return i; }   // (stands still for whoever mends it)
    const w = this.ahead(this.ways[I.flag], c.x, c.z, Math.abs(v) > 8 ? 5 : 3); if (!w) { I.done = true; return out(); }
    const { w: target, limit } = this.traffic(c, I, this.flank(c, I, w), v);
    if (limit < 1 || v > limit + 1) {
      I.slow = 0;
      i.buttons |= BTN.JUMP;
      return i;
    }
    const off = wrapAngle(Math.atan2(target[0] - c.x, target[1] - c.z) - i.yaw);
    if (now < I.back) { i.mz = -1; i.mx = clamp(off * 3, -1, 1); return i; }   // (backwards, with the wheel the other way)
    I.slow = Math.abs(v) < 0.8 && now - I.since > 3.5 * TICK_RATE ? (I.slow || 0) + 1 : 0; if (I.slow > 80 || (Math.abs(off) > 1.9 && Math.abs(v) < 4 && now > (I.turned || 0))) { if (I.slow > 80) I.tries++; I.slow = 0; I.back = now + (1.3 + this.luck() * 0.7) * TICK_RATE; I.turned = I.back + 2 * TICK_RATE; }
    const pace = Math.max(4.5, PACE * (1 - Math.min(1, Math.abs(off) * 1.1)) * (left < 55 ? 0.6 : 1));
    i.mx = clamp(-off * 2.2, -1, 1);
    i.mz = clamp((Math.min(limit, pace) - v) * 0.5, -1, 1); return i;
  }
}
