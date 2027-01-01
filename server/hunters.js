// Bots against vehicles and bases: the rocket launcher, breach packs, and now and then two of them out to shoot a gun of the enemy's
// base to pieces. As everywhere a bot only makes up input. What keeps it fun to drive is here too, and holds for people's vehicles and
// bots' alike: a whole side shares one clock for each vehicle, so ten of them with launchers are no worse than one. The first rocket
// comes some seconds after they have seen it and most often strikes beside it, and one that has been hit is left alone long enough to get away.
import { BTN, CMD, TICK_RATE } from '../shared/sim.js';
import { friends } from '../shared/battle.js';
import { GRAVITY, meet, shoulder } from '../shared/bullets.js';
import { flies, heading, speedOf, toWorld } from '../shared/car.js';
import { afloat } from '../shared/amphib.js';
import { BREACH, CHARGE, carried, ready } from '../shared/charges.js';
import { classOf, gadgetOf } from '../shared/classes.js';
import { AIR, KINDS } from '../shared/emplacement.js';
import { depotsOf, sideOf, stock, tankAt } from '../shared/fuel.js';
import { heightAt } from '../shared/terrain.js';
import { GUNS } from '../shared/weapons.js';
import { wrapAngle } from '../fieldkit/core/math.js';

export const ROCKET = 3;
// for each kind of vehicle (car, attack helicopter, tank, transport helicopter, attack boat, none, amphibious transport). first: seconds from when they see it until the first rocket;
// then, more: seconds between two, and up to so many more; spared: seconds after a hit; reach: how far off they try (m)
export const PACE = [
  { first: 4, then: 13, more: 8, spared: 18, reach: 85 },
  { first: 6, then: 18, more: 12, spared: 22, reach: 95 },
  { first: 4, then: 9, more: 6, spared: 13, reach: 95 },
  { first: 14, then: 26, more: 14, spared: 36, reach: 95 },   // (time enough to come in, let everybody down and be gone)
  { first: 5, then: 10, more: 7, spared: 14, reach: 95 },
  null,
  { first: 5, then: 12, more: 8, spared: 17, reach: 90 },
];
const EASY = [1.5, 1, 0.75];              // times all of that, by difficulty (LEVELS in shared/squad.js)
const NEAREST = 17, FORGOTTEN = 14, WIDE = 0.7;   // m; s nobody saw it, then it counts as new; how often the first one goes beside it
const HOLD = 7;                           // s after his last shot that the others leave it to him
const CREEP = 30, STALK = 0.5, STILL = 4, AGAIN = 40, RETRY = 6;  // breach packs: from how far off; he sets out once it has stood for STALK s, and sticks one on once for STILL; s until the next one, and if nothing came of it
const RAID = [170, 100], LONG = 130, GUNS_MOST = 3;       // s between two raids of a side, and up to so many more; how long one lasts; how many guns bots take in a battle
export class Hunters {
  constructor(bots) { this.bots = bots; this.game = bots.game; this.battle = bots.battle; this.luck = bots.luck; this.fresh(); }
  fresh() { this.marks = new WeakMap(); this.raids = [null, null, null].map(() => ({ next: 0, guns: 0, depots: 0, on: null })); this.begun = false; }
  level(p) { return EASY[this.battle.levelOf(p.team)] ?? 1; }
  mark(c) { let m = this.marks.get(c); if (!m) this.marks.set(c, (m = { seen: -1e9, from: 0, next: 0, packs: 0, still: 0, shots: 0, check: null, who: 0, hold: 0 })); return m; }
  crewed(c, p) { return c.seats.some((id) => { const q = id && this.game.players.get(id); return q && q.team && !friends(p, q); }); }
  update() {
    const now = this.game.tick, { map } = this.game.current; if (!this.begun) { this.begun = true; for (const r of this.raids) r.next = now + (RAID[0] + this.luck() * RAID[1]) * TICK_RATE; }
    for (const c of map.cars || []) { const m = this.mark(c); m.still = Math.hypot(c.vx, c.vz) < 2.5 ? m.still + 1 : 0; if (m.check && now >= m.check.at) { if (c.hp < m.check.hp - 7) m.next = Math.max(m.next, now + PACE[c.kind || 0].spared * m.check.easy * TICK_RATE); m.check = null; } }
    for (const { on } of this.raids) if (on && !on.field) on.field = on.run.next().value || null;   // (the way there, a slice every tick)
    if (now % TICK_RATE === 0 && map.guns) for (const team of [1, 2]) this.raid(team, now);
  }
  // c is in sight of one of them. Seen for the first time in a while, it has a few seconds. True once those are over
  sight(p, c, now) { const m = this.mark(c), P = PACE[c.kind || 0], k = this.level(p); if (now - m.seen > FORGOTTEN * TICK_RATE) { m.from = now + P.first * k * TICK_RATE; m.shots = 0; } m.seen = now; return now > m.from; }
  may(p, c, now) { const m = this.mark(c); return this.sight(p, c, now) && now > m.next && (now > m.hold || m.who === this.key(p)); }
  key(p) { return p.s.ride ? 1000 + p.s.ride : p.id; }   // (a crew counts as one)
  // Heavy fire on a vehicle (shells, rockets, the nose gun of a helicopter: crews.js asks too) comes from one of a side at a time. True: it is he, and he fires now
  claim(p, c, now) { const m = this.mark(c), who = this.key(p); if (now < m.from || (now < m.hold && m.who !== who)) return false; m.who = who; m.hold = now + HOLD * this.level(p) * TICK_RATE; return true; }
  // ---- a few times a second (bots.js, consider) ----
  look(p, now) {
    const b = p.bot, s = p.s, { map } = this.game.current; if (b.creep?.phase === 'off') return; if (b.hunt || b.creep) { if (b.run || b.aid || (b.foe && !b.foe.s.ride && b.far < 14)) this.drop(p); return; }
    const packs = gadgetOf(s) === BREACH && carried(s, BREACH) > 0; if (b.run || b.aid || (b.trip && !packs) || b.rocket || b.shell || b.hand || b.throwing || b.calling || b.lay || (s.act && !packs) || s.next || s.weapon !== 1 || !s.grounded || (b.foe && !b.foe.s.ride && b.far < 24)) return;
    const rockets = classOf(s).launcher === ROCKET && s.mag3 + s.spare3 > 0; if (!rockets && !packs) return; let best = null, least = Infinity;
    for (const c of map.cars || []) {
      const P = PACE[c.kind || 0], d = Math.hypot(c.x - s.x, c.y - s.y, c.z - s.z); if (c.hp <= 0 || c.doom || d > P.reach * Math.min(1, this.bots.sight / 80) || d >= least || !this.crewed(c, p)) continue;
      if (rockets ? d < NEAREST : d > CREEP || (flies(c) && !c.down) || c.kind === 4 || (c.kind === 6 && afloat(map, c))) continue; const who = this.game.players.get(c.seats.find(Boolean)); if (!this.bots.motor.crews.sees(map, null, [s.x, s.y + s.eye, s.z], who, c, d, now)) continue;
      const m = this.mark(c); if (rockets ? !this.may(p, c, now) : m.still < STALK * TICK_RATE || now < m.packs || b.bold < 0.25) continue; least = d; best = c;
    }
    if (!best) { if (b.raid && rockets) this.arrive(p, now); return; } const c = best, m = this.mark(c), k = this.level(p), P = PACE[c.kind || 0];
    if (!rockets) { m.packs = now + AGAIN * k * TICK_RATE; b.trip = null; b.creep = { c, phase: 'go', till: now + 16 * TICK_RATE, laid: s.laid }; return; }
    m.next = now + (P.then + this.luck() * P.more) * k * TICK_RATE; b.hunt = { c, till: now + (s.mag3 ? 6 : 10) * TICK_RATE, mag: s.mag3, off: this.off(p, c, least, m.shots++ === 0 && this.luck() < WIDE * Math.min(1, k)), n: 0 };
  }
  // how far off his aim is this time: more the further and faster it goes, most of all in the air. In m: to the side, and up
  off(p, c, d, beside) { const v = Math.hypot(c.vx, c.vy || 0, c.vz), side = this.luck() < 0.5 ? -1 : 1; if (beside) return [side * (5 + this.luck() * 2), 0]; const r = d * (0.01 + v * (flies(c) && !c.down ? 0.0028 : 0.0013)) / p.bot.skill; return [side * r * (0.2 + this.luck()), (this.luck() - 0.5) * r]; }
  drop(p) { const H = p.bot.creep; if (H) this.mark(H.c).packs = this.game.tick + TICK_RATE; p.bot.hunt = p.bot.creep = null; }
  // ---- every tick (bots.js, act) ----  true: his hands are full, i is all he does
  act(p, i, now) { const b = p.bot; if (b.hunt) return this.fire(p, i, b.hunt, now); if (b.creep) return this.stick(p, i, b.creep, now); return false; }
  fire(p, i, H, now) {
    const b = p.bot, s = p.s, { map } = this.game.current, { c } = H, g = GUNS[ROCKET], left = s.mag3 + s.spare3;
    const shot = H.mag > s.mag3; H.mag = s.mag3; if (shot) { if (c) { const m = this.mark(c), k = this.level(p); m.next = Math.max(m.next, now + PACE[c.kind || 0].then * k * TICK_RATE); m.check = { at: now + Math.ceil((H.d / g.speed + 0.2) * TICK_RATE), hp: c.hp, easy: k }; } b.hunt = null; return false; } if (now > H.till || !left || (c && (c.hp <= 0 || c.doom || !this.crewed(c, p)))) { b.hunt = null; return false; }
    if (s.weapon !== ROCKET) { if (!s.act && !s.next) i.cmd = CMD.HANDS + ROCKET; i.yaw = b.yaw; i.pitch = b.pitch; return true; } if (!s.mag3 && !s.act) i.cmd = CMD.RELOAD;
    const [x, y, z] = shoulder(s); let X, Y, Z; if (c) { const t = Math.hypot(c.x - x, c.y - y, c.z - z) / g.speed, a = Math.atan2(c.x - x, c.z - z); X = c.x + c.vx * t + Math.cos(a) * H.off[0]; Y = c.y + (c.vy || 0) * t + H.off[1]; Z = c.z + c.vz * t - Math.sin(a) * H.off[0]; } else [X, Y, Z] = H.at;
    const flat = Math.hypot(X - x, Z - z), t = Math.hypot(flat, Y - y) / g.speed, yaw = Math.atan2(X - x, Z - z), pitch = Math.atan2(Y - y + 0.5 * GRAVITY * g.falls * t * t, flat), fine = c && flies(c) && !c.down ? 0.03 : 0.008; H.d = Math.hypot(flat, Y - y); this.bots.turn(b, yaw, pitch, 0.09); i.yaw = b.yaw; i.pitch = b.pitch; i.buttons |= BTN.AIM | (H.d > 30 ? BTN.CROUCH : 0);
    if (!s.mag3 || s.act || s.up < g.raise || s.cool || Math.abs(wrapAngle(yaw - b.yaw)) > fine || Math.abs(pitch - b.pitch) > fine || ++H.n < 25) return true;   // (a moment on it: whoever looks his way sees it coming)
    if (H.d < NEAREST - 4 || this.bots.motor.crews.mates(p, X, Z, 9)) return true; const u = Math.min(14, H.d - 3) / H.d; if (meet(map, x, y, z, x + (X - x) * u, y + (Y - y) * u, z + (Z - z) * u, true)) { if (++H.n > 90) b.hunt = null; return true; } if (c && !this.claim(p, c, now)) return true; i.buttons |= BTN.FIRE; return true;   // (not into the wall he stands at)
  }
  // up to a vehicle that stands still, from behind if he can, a breach pack on it, away again, and the detonator
  stick(p, i, H, now) {
    const b = p.bot, s = p.s, { map } = this.game.current, { c } = H, far = Math.hypot(c.x - s.x, c.z - s.z), away = () => this.bots.walk(p, i, [s.x - c.x || 0.1, s.z - c.z], true, now, map);
    if (now > H.till || (H.phase !== 'off' && (c.hp <= 0 || Math.abs(speedOf(c)) > 4 || Math.hypot(c.vx, c.vz) > 4))) { if (H.phase !== 'off') this.mark(c).packs = now + RETRY * TICK_RATE; b.creep = null; return false; }
    if (H.phase === 'off') {
      const a = Math.atan2(s.x - c.x, s.z - c.z); this.bots.turn(b, a, 0, 0.14); i.yaw = b.yaw; i.pitch = 0; if (!ready(map, s) && now - H.from > TICK_RATE) { b.creep = null; return false; } if (s.weapon !== 4 && !s.act && !s.next) i.cmd = CMD.HANDS + 4;
      if (far < 12 && now - H.from < 5 * TICK_RATE) away(); else if (s.weapon === 4 && !s.act && now % 20 < 5 && !this.bots.motor.crews.mates(p, c.x, c.z, 7)) i.buttons |= BTN.FIRE; return true;
    }
    if (s.laid > H.laid) { H.phase = 'off'; H.from = now; H.till = now + 14 * TICK_RATE; return true; }
    const h = heading(c), S = Math.sin(h), C = Math.cos(h), dx = s.x - c.x, dz = s.z - c.z, r = dx * C - dz * S, f = dx * S + dz * C, tank = c.kind === 2, long = tank ? 4.45 : 3.3, side = r < 0 ? -1 : 1, to = tank ? (f > -long + 1 ? [side * 3.6, -long] : [0, -long]) : [side * (c.kind ? 2.5 : 2.1), 0], w = toWorld(c, [to[0], 0, to[1]]), x = w[0] - s.x, z = w[2] - s.z, l = Math.hypot(x, z);
    const [X, Y, Z] = shoulder(s), yaw = Math.atan2(c.x - X, c.z - Z), near = tank ? Math.abs(r) < 1.7 && f > -long - 0.85 && f < 0 : Math.abs(r) < 2.6 && Math.abs(f) < 1.7; if (near) {   // (feels up and down for a hold, on a slope)
      this.bots.turn(b, yaw, Math.atan2(c.y - Y, 2) + Math.sin(now * 0.07) * Math.min(0.5, H.tries = (H.tries || 0) + 0.004), 0.16); i.yaw = b.yaw; i.pitch = b.pitch; if (s.weapon === CHARGE && !s.act && this.mark(c).still >= STILL * TICK_RATE && Math.abs(wrapAngle(yaw - b.yaw)) < 0.25 && now % 16 < 5) i.buttons |= BTN.FIRE; }
    else { this.bots.turn(b, Math.atan2(x, z), 0, 0.12); i.yaw = b.yaw; i.pitch = b.pitch; } if (s.weapon !== CHARGE && !s.act && !s.next && far < 14) i.cmd = CMD.GADGET; if (l > 0.5 && !(near && l < 1.2) && !s.act) this.bots.walk(p, i, [x, z], far > 6, now, map); return true;
  }
  // ---- raids ----  two with rocket launchers go and take out a gun of their base, or once in a battle its fuel. Never anyone of a person's squad
  raid(team, now) {
    const R = this.raids[team], { map } = this.game.current, foe = 3 - team; if (R.on) { const O = R.on; O.who = O.who.filter((p) => p.alive && !p.s.dead && p.s.hp > 0 && !p.s.ride && p.bot.raid === O && p.s.mag3 + p.s.spare3 > 0); if (now < O.till && O.who.length && !O.over()) return; if (O.over()) R[O.what]++; for (const p of this.bots.all()) if (p.bot.raid === O) { p.bot.raid = null; if (p.bot.hunt?.at) p.bot.hunt = null; } R.on = null; R.next = now + (RAID[0] + this.luck() * RAID[1]) * EASY[this.battle.levelOf(team)] * TICK_RATE; return; }
    if (now < R.next || this.battle.winner || this.battle.rest || this.battle.push) return; R.next = now + 15 * TICK_RATE; const base = this.battle.bases?.[foe - 1]; if (!base) return;
    const free = [...this.bots.all()].filter((p) => { const l = p.team === team && this.battle.squads.guide(p); return p.team === team && !(l && !l.bot) && p.alive && !p.s.dead && p.s.hp > 60 && !p.s.ride && !p.s.air && !p.bot.foe && !p.bot.trip && classOf(p.s).launcher === ROCKET && p.s.mag3 + p.s.spare3 > 1; }).sort((a, b) => Math.hypot(a.s.x - base.x, a.s.z - base.z) - Math.hypot(b.s.x - base.x, b.s.z - base.z)).slice(0, 2); if (!free.length || Math.hypot(free[0].s.x - base.x, free[0].s.z - base.z) > 340) return;
    this.send(team, free, R, now);
  }
  send(team, who, R, now, lasts = LONG) {
    const { map } = this.game.current, foe = 3 - team, side = sideOf(map), all = []; if (R.guns < GUNS_MOST) for (const g of map.guns || []) if (g.team === foe && g.hp > 0) all.push({ what: 'guns', v: this.luck() * (g.kind === AIR ? 1 : 1.4), at: [g.x, g.y, g.z], over: () => g.hp <= 0, in: (q) => inside(g, q) });
    if (!R.depots && this.luck() < 0.18) for (const d of depotsOf(map)) if (side(d.base) === foe && stock(d)) { const [x, , z] = tankAt(d.h, 0); all.push({ what: 'depots', v: -this.luck(), at: [x, d.h.y + 1.2, z], over: () => !stock(d), in: (q) => Math.hypot(q.x - x, q.z - z) < 2.4 && q.y < d.h.y + 3.5 }); }
    all.sort((a, b) => a.v - b.v); for (const O of all.slice(0, 4)) { const spot = this.spot(O, who[0].s); if (!spot) continue; Object.assign(O, { spot, who, till: now + lasts * TICK_RATE, run: this.battle.nav.flood(spot[0], spot[1], Infinity, 400), field: null }); for (const p of who) p.bot.raid = O; R.on = O; return O; } return null;
  }
  // a place to fire from: with the target in plain sight, nearer rather than further from where he is
  spot(O, s) {
    const { map } = this.game.current, { nav } = this.battle, [x, y, z] = O.at; let best = null, least = Infinity; for (let r = 28; r <= 76; r += 8) for (let k = 0; k < 20; k++) {
      const a = k * Math.PI / 10 + r, X = x + Math.sin(a) * r, Z = z + Math.cos(a) * r, v = Math.hypot(X - s.x, Z - s.z) + Math.abs(r - 45); if (v >= least || !nav.open(X, Z)) continue; const e = heightAt(map, X, Z) + 1.45, q = meet(map, X, e, Z, x, y, z, true); if (q && !O.in(q)) continue; least = v; best = [X, Z]; } return best;
  }
  // where he goes on a raid, or null
  way(p) { const O = p.bot.raid, s = p.s; if (!O?.field) return null; const x = O.spot[0], z = O.spot[1]; return Math.hypot(x - s.x, z - s.z) < 7 ? [x, z] : this.battle.nav.next(O.field, s.x, s.z, 3); }
  // there: is it in plain sight from where he stands?
  arrive(p, now) { const b = p.bot, s = p.s, O = b.raid; if (Math.hypot(O.spot[0] - s.x, O.spot[1] - s.z) > 3 || b.foe) return; const [x, y, z] = shoulder(s), q = meet(this.game.current.map, x, y, z, ...O.at, true); if (q && !O.in(q)) { if ((O.blind = (O.blind || 0) + 1) > 12) O.till = 0; return; } b.hunt = { at: O.at, till: now + (s.mag3 ? 6 : 10) * TICK_RATE, mag: s.mag3, n: 0 }; }
}
// is q where a rocket ends gun g? (server/emplacements.js, blast)
function inside(g, q) { const K = KINDS[g.kind], dx = q.x - g.cx, dz = q.z - g.cz, s = Math.sin(g.face), c = Math.cos(g.face), l = K.box + 0.6; return q.y > g.y0 - 0.4 && q.y < g.y0 + K.lid && Math.abs(dx * c - dz * s) < l && Math.abs(dx * s + dz * c) < l; }
