// The bots: ordinary soldiers driven by made-up input, so they can do nothing a player can't. Each sees (not through
// hills or branches, and not at once), aims with a hand that shakes, and decides a few times a second; what it does in
// between is cheap. Squads of four are sent to a flag together. Shot at, it looks for cover first and shoots back from
// there; far off it leaves people alone until they shoot. Cars are motor.js.
import { FLIGHT, RESORT, headquarters } from '../shared/last-resort.js';
import { groundAt, BTN, CMD, REACH, TICK_RATE, armed, fights, hookFor, sits, step, toFallen, vaultAhead } from '../shared/sim.js';

import { GRAVITY, meet, shoulder } from '../shared/bullets.js';
import { aboardOf, AIR, above } from '../shared/sky.js';
import { planeAt } from '../shared/plane.js';
import { CALLS, RECON } from '../shared/strike.js';
import { CAR, flies, heading, speedOf } from '../shared/car.js';
import { burning } from '../shared/fire.js';
import { M, housesAt, toHouse, toWorld, pushOut } from '../shared/houses.js';
import { shipAt, shipBy } from '../shared/ships.js';
import { onDeck } from './battle.js';
import { toDeck } from './shipways.js';
import { beside, openings } from '../shared/grapple.js';
import { wayOut } from './nav.js';
import { heightAt, waterAt } from '../shared/terrain.js';
import { tosses } from '../shared/clips.js';
import { branches, near, treeAt } from '../shared/trees.js';
import { LOBS, gunOf } from '../shared/weapons.js';
import { CLASSES, classOf, gadgetOf, helpTime } from '../shared/classes.js';
import { MEDPACK, isPack } from '../shared/packs.js';
import { CHARGE, NEAR, carried } from '../shared/charges.js';
import { glassUp, shines } from '../shared/glint.js';
import { MATE, SQUAD } from '../shared/squad.js';
import { ZONE, friends, idle, inPlay, inZone, other } from '../shared/battle.js';
import { inGrass } from '../shared/prone.js';
import { fixtures, lights, nearbyLights, roomLighting, floodPower, FLOOD_REACH } from '../shared/lights.js';
import { houseDusk, streetOn, streetPower } from '../shared/street.js';
import { sunAt, weatherOn } from '../shared/weather.js';
import { matchWeatherAt } from '../shared/commander.js';
import { clamp, wrapAngle } from '../fieldkit/core/math.js';
import { WAIT } from './combat.js';
import { veiled } from '../shared/smoke.js';
import { Engineers } from './engineers.js';
import { Fieldcraft } from './fieldcraft.js';
import { Hunters } from './hunters.js';
import { Motor } from './motor.js';

const NAMES = 'Alba Berg Costa Dahl Eriksen Falk Garcia Hale Ito Jansen Kaya Lund Moreau Novak Okoye Petrov Quist Rossi Silva Tanaka Ueda Varga Weber Xu Yilmaz Zeller Adler Brandt Cruz Duval Engel Foss Grant Hossain Ivers Joshi Kovac Leclerc Mbeki Nilsen Ortega Park Reyes Sato Tran Vik Wolf Zhou'.split(' ');
export const hid = (s, map) => !s.act && Math.hypot(s.vx, s.vz) < 0.1 && inGrass(map, s.x, s.z);   // lying still in the grass
const SKILL = [0.68, 1, 1.5], PAUSE = [1.35, 1, 0.7];   // by difficulty (LEVELS in shared/squad.js): how sharp they are, how long they rest between bursts
const roomCache = new WeakMap();
const THINK = 10, SIGHT = 115, KEEP = 7 * TICK_RATE, ANSWER = 95, WHIZ = 2.4, BACK = 120, RUN = 5, LOW = 26;   // ticks between thoughts; metres; how long someone out of sight is remembered; how far off it shoots back; how near a bullet must pass to be noticed; from how far they turn back for a leader who is down (he bleeds for 25 s); m/s they make good on the way to someone
import { LOW_ARM, nearGrenade } from '../shared/blast.js';

// The delay starts at first exposure, even for a grenade thrown from far away.
export function evadeGrenades(p,nades,now) {
  const b=p.bot, s=p.s;
  let threat=null;
  for (const g of nades) {
    if (!nearGrenade(s,g)) { b.noticed?.delete(g); continue; }
    const seen = b.noticed ??= new WeakMap();
    if (!seen.has(g)) seen.set(g, now + Math.round(TICK_RATE*(.85 + ((p.id*37 + (g.by?.id || 0)*13)%61)/100)));
    if (now >= seen.get(g) && (!threat || g.t>threat.t)) threat=g;
  }
  if (!threat) return null;
  const dx=s.x-threat.x, dz=s.z-threat.z;
  return dx || dz ? [dx,dz] : [Math.sin(s.yaw),Math.cos(s.yaw)];
}

const WAITS = {}, LINGER = 8 * TICK_RATE;   // not yet: he waits to drop in with his squad; at most so long
export class Bots {
  constructor(game, battle, luck) { this.game = game; this.battle = battle; this.luck = luck; this.motor = new Motor(game, battle, luck); this.hunters = new Hunters(this); this.engineers = new Engineers(this); this.craft = new Fieldcraft(this); this.fresh(); }
  open() { this.motor.open(); }
  fresh() { this.squads = new Map(); this.called = [0, 0, 0]; this.sight = SIGHT; this.sunY = 1; this.hunters.fresh(); this.engineers.fresh(); this.craft.fresh(); }
  *all() { for (const p of this.game.players.values()) if (p.bot && !p.target) yield p; }   // (targets: practice.js)
  add(team) {
    const used = new Set([...this.game.players.values()].map((p) => p.name)), free = NAMES.filter((n) => !used.has(n)), p = this.game.add(free[Math.floor(this.luck() * free.length)] || `Bot ${this.game.players.size}`, null); p.squad = this.battle.squads.place(team); p.team = p.s.team = team; this.battle.clean(p);
    p.bot = { gift: 0.75 + this.luck() * 0.6, bold: this.luck(), eager: this.luck(), off: this.luck() * 1000, think: Math.floor(this.luck() * THINK) }; this.tune(p); this.wake(p, null); return p;
  }
  // as good as he is by himself, and as the match wants him (battle.js, levelOf)
  tune(p) { const l = this.battle.levelOf(p.team), b = p.bot; b.skill = b.gift * SKILL[l]; b.pause = PAUSE[l]; }
  drop(team) { const { all } = this.battle.squads.sizes(team), worth = (p) => (all[p.squad] > SQUAD ? 2 : 0) + (p.s.dead ? 1 : 0) - (p.heads ? 9 : 0); let best = null; for (const p of this.all()) if (p.team === team && (!best || worth(p) > worth(best))) best = p; if (best) this.leave(best); }   // (from the squad someone joined, and one that is dead, if there is one)
  leave(p) { this.game.garage.out(p); this.game.players.delete(p.id); }
  // does he stand still because all of them do (battle.js, rest)? free: not he, testing.js has a use for him
  still(p) { return (this.battle.rest === 'still' && !p.bot.free) || this.game.tick < p.bot.calm; }   // calm: till when he holds still, from the testing list
  // no input at all; a car he drives he brakes
  idle(p) { const { s } = p, c = s.ride && this.game.current.map.cars?.[s.ride - 1], v = c ? speedOf(c) : 0; return { seq: 0, mx: 0, mz: c && !s.seat && Math.abs(v) > 0.5 ? -Math.sign(v) : 0, yaw: c && flies(c) && !s.seat ? heading(c) : p.bot.yaw, pitch: c && flies(c) ? 0 : p.bot.pitch || 0, buttons: c && !s.seat && !flies(c) ? BTN.JUMP : 0, cmd: 0 }; }
  // his class: one that nobody else in his squad has, people first; he keeps his own if he can
  kit(p) { const has = new Set([...this.battle.squads.members(p)].filter((q) => q !== p && (!q.bot || q.alive)).map((q) => q.kit)); if (p.bot.told && !has.has(p.kit)) return p.kit; const free = CLASSES.map((c, k) => k).filter((k) => !has.has(k)); p.bot.told = true; return free.length ? free[Math.floor(this.luck() * free.length)] : Math.floor(this.luck() * CLASSES.length); }
  wake(p, place) { p.bot.request = null; p.bot.patrol = null; p.bot.crew = false; p.kit = this.kit(p); this.game.spawn(p, place); const b = p.bot, [near, far] = CLASSES[p.kit].bot.from; b.range = near + b.eager * (far - near); Object.assign(b, { close: false, yaw: p.s.x > 0 ? -1.5 : 1.5, pitch: 0, foe: null, seen: null, react: 0, track: 0, way: null, spot: null, cover: null, coverTill: 0, aid: null, stuck: 0, dodge: 0, dodgeTill: 0, throwing: 0, burst: 0, rest: 0, side: 1, sideTill: 0, low: 0, run: null, px: p.s.x, pz: p.s.z, again: 40 + this.luck() * 260, with: null, aimsFor: undefined, noAid: 0, calling: 0, hand: 0, shell: null, shelled: 0, fetch: 0, stare: null, under: 0, alarm: 0, heard: -99, notice: null, flank: 0, rocket: 0, trip: null, in: null, hunt: null, creep: null, raid: null, mend: null, mendAt: 0, post: null, gunAt: 0, house: null, indoors: 0, lie: null, lieAt: 0, tyre: null, watch: null, watched: null, lookAt: 0, wants: null, bare: 0 }); }
  update() {
    const { game } = this, now = game.tick; if (now % 15 === 0 || !this.told) { this.told = true; const w = weatherOn(game.current.map, matchWeatherAt(now / TICK_RATE, game.commander)), night = (this.sunY = sunAt(w.hour)[1]) < 0 ? 0.6 : 1; this.sight = SIGHT * night * clamp(1.25 - w.haze * 0.13, 0.35, 1); }
    this.motor.crews.update(); this.hunters.update(); this.craft.update(); if (now % TICK_RATE === 0) for (const p of this.all()) this.tune(p); this.whiz(now); for (const c of game.current.map.cars || []) if (c.horn) c.calls = now + 6 * TICK_RATE;
    for (const p of [...this.all()]) {
      const b = p.bot, s = p.s; if (!p.alive || (s.dead && now - p.deadAt > WAIT + b.again)) { const to = this.battle.winner ? null : this.back(p, now); if (to !== WAITS) this.wake(p, to); continue; } if (s.air) { step(game.current.map, s, this.fly(p, now)); b.px = s.x; b.pz = s.z; continue; } if (s.dead) continue;
      if (b.request) {
        const input = this.respond(p, now);
        if (input) {
          step(game.current.map, s, input, q => game.combat.shoot(p, q, 0));
          b.px = s.x; b.pz = s.z;
          continue;
        }
        b.request = null;
      }
      // Testing range: use ordinary movement and collision, never combat AI.
      if (b.patrol && s.hp > 0 && !s.ride) {
        const path = b.patrol, input = this.idle(p);
        const offset = (path.x - s.x) * Math.cos(input.yaw) + (s.z - path.z) * Math.sin(input.yaw);
        if (offset * path.direction >= path.width || ++path.elapsed > 180) {
          path.direction *= -1;
          path.elapsed = 0;
        }
        input.mx = 0.55 * path.direction;
        step(game.current.map, s, input);
        continue;
      }
      if (this.still(p)) { step(game.current.map, s, this.idle(p)); b.px = s.x; b.pz = s.z; b.stuck = 0; continue; } if (s.ride && game.current.map.cars?.[s.ride - 1]) { step(game.current.map, s, (b.sent = this.motor.aboard(p, now)), (q) => game.combat.shoot(p, q, 0)); b.px = s.x; b.pz = s.z; continue; } b.in = null;
      if (now < b.hold) { step(game.current.map, s, { seq: 0, mx: 0, mz: 0, yaw: b.yaw, pitch: 0, buttons: 0, cmd: 0 }); continue; }   // (told to stay where he is: testing.js)
      if ((now + b.think) % THINK === 0) this.consider(p, now); step(game.current.map, s, (b.sent = this.act(p, now)), (q) => game.combat.shoot(p, q, 0));
    }
  }
  respond(p, now) {
    const { s, bot: b } = p, { caller, ride, kit, until } = b.request;
    const m = caller.s, map = this.game.current.map;
    if (now >= until || !s.hp || s.ride !== ride || s.kit !== kit || !caller.alive ||
        this.game.players.get(caller.id) !== caller || caller.team !== p.team || !m.hp || m.dead || m.ride || m.air) return null;
    const i = this.idle(p);
    if (ride) { const c = map.cars?.[ride - 1]; if (c?.seats[0] !== p.id || c.hp <= 0 || c.doom) return null; return c.kind ? this.motor.crews.fetch(p, i, c, now) : i; }
    const had = (b.request.had ??= s.packs); if (tosses(s.act)) return i; if (s.packs < had || !s.packs) return null;
    const x = m.x - s.x, z = m.z - s.z;
    i.yaw = b.yaw = Math.atan2(x, z);
    i.pitch = b.pitch = 0;
    if (Math.hypot(x, z) > 2.5 || Math.abs(s.y - m.y) > 2) this.walk(p, i, [x, z], true, now, map);
    else if (!s.act && !s.next) i.cmd = CMD.DROP_PACK;
    return i;
  }
  // where he drops in again: with those who are out on an order; with a person's squad, for which he waits a while (LINGER) if nobody there can be joined; by the plane or at the squad's flag
  back(p, now) { const sent = this.battle.squads.party(p); if (sent) return sent.first && this.battle.squads.state(sent.first) === MATE.READY ? { mate: sent.first.id } : this.battle.flags[sent.flag]; const { squads } = this.battle, lead = squads.guide(p); if (lead) { const q = this.joins(p, lead); if (q) return { mate: q.id }; if (lead.alive && !lead.s.dead) return p.s.dead && now - p.deadAt < WAIT + p.bot.again + LINGER ? WAITS : { x: lead.s.x, z: lead.s.z }; } const post = !lead && this.motor.crews.waits(p, now); if (post) return post; return !lead && this.flies(now) ? { plane: true } : this.battle.flags[this.goal(p)]; }
  // whom of a person's squad he can drop in on just now: that person first, else another person, else a bot of it
  joins(p, lead) { const { squads } = this.battle; let best = null, most = -1; for (const q of squads.members(p)) { if (q === p) continue; const st = squads.state(q); if (st === MATE.SEAT ? !squads.beside(q, p) : st !== MATE.READY) continue; const v = q === lead ? 2 : q.bot ? 0 : 1; if (v > most) { most = v; best = q; } } return lead.alive && !lead.s.dead && best?.bot && Math.hypot(best.s.x - lead.s.x, best.s.z - lead.s.z) > 80 ? null : best; }   // (a bot far from where he is would be no way to him)
  // ---- by plane: some of those who come back, when it is about to cross the map ----
  flies(now) { const P = planeAt(now, this.game.current.map.half); return !this.battle.push && (P.wait < 9 && P.left > 6) && this.luck() < 0.3; }
  // the first wave of Breakthrough: not down among those who hold flag f, but short of it on their own side, spread out; in a base all round its flag
  short(f) { if (f.deck) return this.deck(f, 9, 42) || f; const { push, bases, nav } = this.battle, home = bases[push.side - 1], to = f.hq ? this.luck() * Math.PI * 2 : Math.atan2(home.x - f.x, home.z - f.z); for (let k = 0; k < 8; k++) { const a = to + (this.luck() - 0.5) * 2.4, r = (f.hq ? 22 : 45) + this.luck() * 35, x = f.x + Math.sin(a) * r, z = f.z + Math.cos(a) * r; if (nav.open(x, z)) return { x, z }; } return f; }
  // a free place on deck, between near and far from the HQ flag of a ship
  deck(f, near, far) { const { map } = this.game.current, h = shipAt(map, f.x, f.z); for (let k = 0; k < 14; k++) { const a = this.luck() * Math.PI * 2, r = near + this.luck() * (far - near), x = f.x + Math.sin(a) * r, z = f.z + Math.cos(a) * r; if (onDeck(map, h, x, z)) return { x, z }; } return null; }
  // out over a flag that isn't theirs, then steers for it: far off he goes straight there, too high he circles
  fly(p, now) {
    const s = p.s, b = p.bot, map = this.game.current.map, i = { seq: 0, mx: 0, mz: 0, yaw: b.yaw, pitch: 0, buttons: 0, cmd: 0, at: now }; if (s.dead) return i; const { flags } = this.battle; if (b.aimsFor === undefined) { const on = flags.map((f, k) => k).filter((k) => inPlay(this.battle, flags[k])), l = on.filter((k) => flags[k].owner !== p.team), all = l.length ? l : on; b.aimsFor = all[Math.floor(this.luck() * all.length)]; b.lands = this.battle.push ? this.short(flags[b.aimsFor]) : null; }
    const f = b.lands ?? flags[b.aimsFor], x = f.x - s.x, z = f.z - s.z, d = Math.hypot(x, z), to = Math.atan2(x, z);
    if (s.air === AIR.RIDE) { const P = planeAt(now, map.half, map.wave, aboardOf(s)), v = Math.hypot(P.vx, P.vz), ahead = (x * P.vx + z * P.vz) / v; i.yaw = b.yaw = wrapAngle(P.yaw + Math.PI); if (P.green && (ahead < 95 + b.off % 60 || P.left < 1 + b.off % 2)) i.cmd = CMD.USE; return i; }
    b.yaw = to; i.yaw = to; if (s.air === AIR.FALL) { i.mz = d > 20 ? 1 : 0; i.pitch = -0.2 - (b.off % 5) * 0.06; return i; }
    const h = above(map, s), off = wrapAngle(to - s.yaw); if (d > h * 1.1) { i.mz = d > h * 1.7 ? 1 : 0.3; i.mx = clamp(-off * 1.4, -1, 1); } else if (d < h * 0.75 && h > 25) i.mx = b.off % 2 < 1 ? 1 : -1; else { i.mz = -0.6; i.mx = clamp(-off * 1.4, -1, 1); } return i;
  }
  // On a hangar ship with nothing there to drive or fly any more: after a while over the open side into the sea, or down the ramp of the boats
  leaves(b, s, h, now) { b.board ||= now; if (now - b.board < (this.motor.crews.rides(h, now) || this.game.garage.soon({ home: h }) ? 40 : 6) * TICK_RATE) { b.way = null; return; }
    if (now - b.board > 60 * TICK_RATE && Math.floor(now / 180) % 2) { const [x, z] = toHouse(h, s.x, s.z); b.way = toWorld(h, x, z + (Math.floor(now / 360) % 2 ? 9 : -9)); b.spot = null; return; }   // (something stands in his way: along the ship for a moment)
    const up = toDeck(this.game.current.map, h, s); if (up) { b.way = up; b.spot = null; b.steps = true; return; } const [x, z] = toHouse(h, s.x, s.z), to = s.y > h.y + 9 ? [30, z] : [x * 0.9, -100]; b.way = toWorld(h, ...to); b.spot = null; }
  // ---- where to go: a squad keeps its flag for a while, and squads spread out ----
  serves(p, f) { const P = this.battle.push; return P && p.bot ? P.serves(f, p) : inPlay(this.battle, f); }
  goal(p) {
    const { flags, ways, nav, squads } = this.battle, key = squads.key(p), now = this.game.tick, lead = squads.lead(p); if (lead) { const o = squads.ordered(p); if (o >= 0) return o; const at = lead.alive && !lead.s.dead ? flags.findIndex((f) => inPlay(this.battle, f) && Math.hypot(f.x - lead.s.x, f.z - lead.s.z) < 40) : -1; if (at >= 0) { this.squads.set(key, { flag: at, till: now + 5 * TICK_RATE, took: now }); return at; } if (lead.alive) p = lead; }   // (his choice; or where he is; or what suits him best)
    let q = this.squads.get(key); if (q && now < q.till && this.serves(p, flags[q.flag]) && !(flags[q.flag].owner === p.team && Math.abs(flags[q.flag].hold) === 100 && !flags[q.flag].here?.[other(p.team)] && now > q.took + 8 * TICK_RATE)) return q.flag;
    const at = nav.at(p.alive && !p.s.dead ? p.s.x : this.battle.bases[p.team - 1].x, p.alive && !p.s.dead ? p.s.z : this.battle.bases[p.team - 1].z); let best = 0, least = Infinity;
    flags.forEach((f, i) => { if (!this.serves(p, f)) return; let v = ways[i][at]; if (!(v < 1e5)) v = 1e5; v = v * 0.6 + this.luck() * 50; const threat = f.here?.[other(p.team)] || 0; if (f.owner === p.team) v += threat || Math.abs(f.hold) < 100 ? -40 : 190; for (const [k, o] of this.squads) if (k !== key && k >> 3 === p.team && o.flag === i) v += 75; if (v < least) { least = v; best = i; } });
    q = { flag: best, till: now + (25 + this.luck() * 20) * TICK_RATE, took: now }; this.squads.set(key, q); return best;
  }
  // ---- a few times a second: what is there, and what to do about it ----
  consider(p, now) {
    const { game, battle } = this, { map } = game.current, b = p.bot, s = p.s; if (s.hp === 0) return this.lastStand(p, now);
    this.see(p, now); const f = this.goal(p), flag = battle.flags[f], { squads } = battle, lead = squads.guide(p), sent = squads.party(p); b.sent = !!sent; b.slow = false;
    // out of the way of grenades and fire
    b.run = evadeGrenades(p,game.combat.nades,now);
    if (!b.run) for (const q of game.charges.list) if (q.lit && q.lit < 72 - (p.id * 37 + q.id * 11) % 60 && !friends(q, p) && Math.abs(q.y - s.y) < 3 && Math.hypot(q.x - s.x, q.z - s.z) < 7.5) { b.run = [s.x - q.x || 0.1, s.z - q.z]; break; }   // (and of what beeps, once he has understood: 0.3 to 1.3 s)
    for (const c of map.cars || []) if (c.kind === 2 && c.hp > 0 && !b.run && c !== b.creep?.c) { const v = Math.hypot(c.vx, c.vz), x = s.x - c.x, z = s.z - c.z, d = Math.hypot(x, z); if (v < 1 || d > 7 + v * 1.6) continue; const on = (x * c.vx + z * c.vz) / v, off = (x * c.vz - z * c.vx) / v; if (on > -2 && Math.abs(off) < 3.4) b.run = [c.vz / v * (off < 0 ? -1 : 1), -c.vx / v * (off < 0 ? -1 : 1)]; }   // (nor in the way of a tank, whoever's it is)
    const sec = Math.floor(now / TICK_RATE) & 65535; if (map.fire?.size && !b.run) { let x = 0, z = 0; for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, u = Math.sin(a) * 4.5, v = Math.cos(a) * 4.5; if (burning(map, s.x + u, heightAt(map, s.x + u, s.z + v), s.z + v, sec)) { x -= u; z -= v; } } b.hot = x || z ? [x, z] : null; if (burning(map, s.x, s.y, s.z, sec)) b.run = b.hot || [Math.sin(s.yaw), Math.cos(s.yaw)]; } else b.hot = null;
    if (!b.run && b.bold < 0.6) { const q = this.game.strikes.near(p); if (q) b.run = [s.x - q.x || 1, s.z - q.z]; }
    // calls in fire on several of them together, far enough off; one a minute for each side
    if (classOf(s).calls && b.foe && !b.calling && !b.run && !b.cover && !s.wait && s.weapon === 1 && !s.act && b.far > 45 && now > this.called[p.team] && this.luck() < 0.3) { let n = 0; for (const q of game.players.values()) if (q.alive && !q.s.dead && !q.s.air && q.team === b.foe.team && Math.hypot(q.s.x - b.foe.s.x, q.s.z - b.foe.s.z) < 16) n++; if (n > 1) { this.called[p.team] = now + (50 + this.luck() * 40) * TICK_RATE; b.calling = now + 5 * TICK_RATE; b.call = b.foe.s.ride ? 1 : 1 + Math.floor(this.luck() * (CALLS.length - 1)); b.mark = { x: b.foe.s.x, y: b.foe.s.y + 0.4, z: b.foe.s.z }; } }
    // someone of ours is down near by
    // It takes most of them 7.5 s on one knee: a medic goes rather than they, nobody sets out who can't be there in time, with an enemy in
    // sight only medics go far, and whoever is hit while there is long left to do lets go and defends himself first
    const slow = helpTime(s) > 4; if (slow && b.aid && now - p.hurtAt < THINK + 1 && p.hurtBy !== p && p.helped < 70) b.noAid = now + 3 * TICK_RATE;
    b.aid = null; if (!(now < b.noAid)) { let least = Infinity; for (const q of game.players.values()) if (friends(p, q) && q.alive && !q.s.dead && q.s.hp === 0 && now - q.downAt > (q.bot ? 40 : 15) && (!q.nurse || q.nurse === p || now - q.nurseAt > 60 || this.sooner(p, q.nurse, q))) {   // (mates of a person's squad first, then people, before any other bot: from further off, and under fire too)
      const mate = lead && squads.mates(p, q), dear = !q.bot || mate, first = (mate ? 200 : 0) + (q.bot ? 0 : 100), l = toFallen(q.s, s.x, s.z); if (l > (dear ? (b.foe ? (slow ? 12 : 25) : 50) : b.foe ? (s.hp > 60 && !slow ? 9 : 0) : 30) || (q.nurse !== p && l / RUN > q.blood / 4) || Math.abs(q.s.y - s.y) > (dear ? 12 : 6) || l - first >= least) continue; least = l - first; b.aid = q; } if (b.aid) { b.aid.nurse = p; b.aid.nurseAt = now; } }
    // cover: shot at, hurt, or an empty magazine with someone there. The bold sometimes stand and fight; from cover some go round
    const inside = this.craft.inside(p); if (!inside && b.seen && now > b.coverTill && now - b.seen.at < 3 * TICK_RATE && ((b.alarm && this.luck() < b.alarm - b.bold * 0.35) || s.hp < 45 || (b.foe && s.weapon === 1 && s.mag === 0))) { b.cover = this.cover(p, b.seen); b.bare = b.cover ? 0 : now + 2 * TICK_RATE; b.coverTill = now + (b.cover ? 2.6 + this.luck() * 2.6 + (s.hp < 45 ? 2 : 0) : 1.5) * TICK_RATE; } b.alarm = 0;
    if (b.cover && now > b.coverTill) { b.cover = null; if (this.luck() < 0.45) { b.flank = now + (4 + this.luck() * 3) * TICK_RATE; b.round = this.luck() < 0.5 ? -1 : 1; } }
    // the grenade launcher against a car or a helicopter: no more than a help, from close by, one of us at a time and not again for a while. (Rockets and breach packs: hunters.js)
    if (b.foe?.s.ride && classOf(s).launcher === LOBS && !b.rocket && !b.aid && !b.creep && s.mag3 + s.spare3 > 0) { const c = map.cars[b.foe.s.ride - 1]; if (c && c.hp > 0 && c.kind !== 2 && b.far > 17 && b.far < 50 && now > (c.pelted || 0) && this.luck() < 0.3 && !this.motor.crews.mates(p, c.x, c.z, 10)) { c.pelted = now + (5 + this.luck() * 5) * TICK_RATE; b.rocket = now + (s.mag3 ? 5 : 9) * TICK_RATE; b.had = s.mag3 + s.spare3; } }
    if (b.rocket && (now > b.rocket || !b.foe?.s.ride || s.mag3 + s.spare3 < b.had)) b.rocket = 0;
    this.glints(p, now); if (!inside) { this.shells(p, now); this.gives(p, now); this.lays(p); this.hunters.look(p, now); this.engineers.look(p, now); }
    // a car to get into; not while his flag is on the deck he stands on: there he fights for it
    const fought = s.grounded && flag.deck && s.y > flag.deck - 1.5 && inPlay(battle, flag) && shipAt(map, s.x, s.z) === shipAt(map, flag.x, flag.z);
    if (fought || (b.foe && b.far < b.range)) b.trip = null; else if (!b.run && !b.cover && !b.aid && !b.trip && !b.creep && !b.mend && !b.house && !b.watch) b.trip = this.motor.wants(p, f, now); if (b.aid || b.run) b.trip = null;
    // the way on: with the leader, if he is a person, or on his order with the first of those he sent; else to the flag, and round about it
    b.with = this.turnBack(p, lead) || (sent ? sent.first === p ? this.gather(p, flag, now) : this.beside(p, sent.first, flag) : this.beside(p, lead, flag) || this.home(p, lead)); if (b.with) { b.spot = null; b.way = b.with.way; }
    else if (inZone(flag, s) || Math.hypot(flag.x - s.x, flag.z - s.z) < ZONE * 0.8) { if (!b.spot || b.spotAt !== f || now > b.spotTill) { const a = this.luck() * Math.PI * 2, r = 3 + this.luck() * 9, x = flag.x + Math.sin(a) * r, z = flag.z + Math.cos(a) * r; if (battle.nav.open(x, z)) { b.spot = [x, z]; b.spotAt = f; b.spotTill = now + (5 + this.luck() * 9) * TICK_RATE; } } b.way = b.spot; }
    else { b.spot = null; const w = battle.nav.next(battle.ways[f], s.x, s.z, 3); b.way = w && [w[0] + Math.sin(b.off + now * 0.002) * 2.6, w[1] + Math.cos(b.off * 1.7 + now * 0.0017) * 2.6]; if (b.way && !battle.nav.clear(s.x, s.z, ...b.way)) b.way = w;
      if (now < b.flank && b.seen && b.way) { const x = b.seen.x - s.x, z = b.seen.z - s.z, l = Math.hypot(x, z), a = Math.atan2(x, z) + b.round * 1.05, X = s.x + Math.sin(a) * 9, Z = s.z + Math.cos(a) * 9; if (l > 22 && battle.nav.open(X, Z)) b.way = [X, Z]; } }
    const deck = s.grounded && shipAt(map, s.x, s.z); if (deck && b.trip && shipAt(map, map.cars[b.trip.car]?.x, map.cars[b.trip.car]?.z) !== deck) b.trip = null; const ship = !b.trip && deck; b.steps = !!b.with?.steps; if (fought) { b.board = 0; if (!b.with) { if (!inZone(flag, s)) { const to = s.y > flag.deck + 1.5 && toDeck(map, ship, s); b.spot = null; b.steps = !!to; b.way = to || [flag.x, flag.z]; } else { if (!b.spot || b.spotAt !== f || now > b.spotTill) { const q = this.deck(flag, 3, 12); b.spot = q && [q.x, q.z]; b.spotAt = f; b.spotTill = now + (5 + this.luck() * 9) * TICK_RATE; } b.way = b.spot; } } }
    else if (ship && !(b.with && (b.with.ship || !b.with.far))) this.leaves(b, s, ship, now); else b.board = 0;
    if (b.raid && (!b.with || b.raid.told)) { const w = this.hunters.way(p); if (w) { b.way = w; b.spot = b.with = null; b.trip = null; } }
    this.fetches(p); this.craft.look(p, f, flag, now);
    b.leaves = false; if (map.houses && !this.craft.inside(p)) { const out = wayOut(map, s); if (out) { b.way = out; b.leaves = true; } }   // (those at a window know their way: fieldcraft.js)
    // stuck: something the squares don't know of
    this.loosen(p, now); if (b.moving && Math.hypot(s.x - b.px, s.z - b.pz) < 0.12) { if (++b.stuck > 4) { if (!(Math.hypot(s.x - b.jx, s.z - b.jz) < 3)) { b.jams = 0; b.jx = s.x; b.jz = s.z; } b.dodge = (this.luck() < 0.5 ? -1 : 1) * (b.jams++ < 2 ? 1.6 : 0.4 + this.luck() * 2.7);   // (still there after two tries: any way at all, as out of a hole in a stream bed)
      b.dodgeTill = now + 45; b.stuck = 0; b.hop = true; if (b.trip && b.jams > 3) { b.trip = null; b.noCar = now + 40 * TICK_RATE; } } } else b.stuck = 0; b.px = s.x; b.pz = s.z;
    // a grenade at someone who has gone behind something
    const hard = 272 * (s.prone ? LOW_ARM * LOW_ARM : 1);   // (how fast it leaves his hand, squared: blast.js)
    if (b.house) return;   // (nothing is thrown out of a window: it might hit the frame)
    if (b.seen && !b.foe && s.nades && !b.throwing && s.weapon === 1 && !s.act && now - b.seen.at > 50 && now - b.seen.at < 260 && this.luck() < 0.14) { const d = Math.hypot(b.seen.x - s.x, b.seen.z - s.z); if (d > 11 && d < 27 && ![...game.players.values()].some((q) => friends(p, q) && q.alive && Math.hypot(q.s.x - b.seen.x, q.s.z - b.seen.z) < 9)) { b.throwing = now + 75; b.lob = [Math.atan2(b.seen.x - s.x, b.seen.z - s.z), clamp(Math.asin(Math.min(1, GRAVITY * d / hard)) / 2 - 0.16 + Math.atan2(b.seen.y - s.y, d) * 0.8, -0.6, 0.7)]; b.cast = b.hides = false; } }
    // smoke: between them and one of ours whom he is about to help up, or himself when he is badly hurt out in the open
    if (s.smokes && !b.throwing && !b.run && s.weapon === 1 && !s.act && (b.aid || (s.hp < 45 && now < b.under))) {
      const from = b.foe ? b.foe.s : b.seen && now - b.seen.at < 240 ? b.seen : null, at = b.aid ? b.aid.s : s; if (from && this.luck() < 0.3) { const l = Math.hypot(from.x - at.x, from.z - at.z), k = (b.aid ? 4 : 8) / (l || 1), x = at.x + (from.x - at.x) * k, z = at.z + (from.z - at.z) * k, d = Math.hypot(x - s.x, z - s.z);
        if (l > 20 && d > 5 && d < 26 && !veiled(map.smokes, now + 60, s.x, s.y + 1.4, s.z, from.x, from.y + 1.2, from.z)) { b.throwing = now + 75; b.lob = [Math.atan2(x - s.x, z - s.z), clamp(Math.asin(Math.min(1, GRAVITY * d / hard)) / 2 - 0.16 + Math.atan2(heightAt(map, x, z) - s.y, d) * 0.8, -0.6, 0.7)]; b.cast = false; b.hides = true; } } }
  }
  // the grenade launcher: at someone who has gone behind something, or at several together
  shells(p, now) {
    const b = p.bot, s = p.s, q = b.seen; if (classOf(s).launcher !== LOBS || b.shell || b.rocket || b.aid || b.run || b.hand || b.throwing || !(s.mag3 + s.spare3) || s.weapon !== 1 || s.act || now < b.shelled || !q || q.rough || q.who.s.ride || now - q.at > 240) return; const d = Math.hypot(q.x - s.x, q.z - s.z); if (d < 24 || d > 85) return;
    let n = 0; for (const o of this.game.players.values()) { if (!o.alive || o.s.dead) continue; const l = Math.hypot(o.s.x - q.x, o.s.z - q.z); if (friends(p, o) && l < 9) return; if (o.team === q.who.team && o.s.hp > 0 && l < 6) n++; }
    if (b.foe ? n < 2 || this.luck() > 0.12 : now - q.at < 40 || this.luck() > 0.12) return; b.shell = { x: q.x, y: q.y + 0.3, z: q.z, till: now + (s.mag3 ? 7 : 12) * TICK_RATE, had: s.mag3 + s.spare3 };
  }
  // the medic's and Support's packs: put down when he or someone of ours close by needs it, people first of all
  gives(p, now) {
    const b = p.bot, s = p.s, { tool } = classOf(s), { packs } = this.game; if (!isPack(tool) || !s.packs || b.hand || b.run || b.aid || b.shell || b.rocket || b.calling || s.weapon !== 1 || s.act || (b.foe && b.far < 45 && !b.cover) || packs.near(p, tool, 9)) return;
    for (const q of this.game.players.values()) if ((q === p || friends(p, q)) && Math.hypot(q.s.x - s.x, q.s.z - s.z) < 7 && Math.abs(q.s.y - s.y) < 2 && packs.need(q, tool) > (q.bot ? 0.4 : 0.2)) { b.hand = now + 4 * TICK_RATE; return; }
  }
  // Recon lays a proximity bomb where he holds a flag, with nobody there to shoot at
  lays(p) {
    const b = p.bot, s = p.s; if (b.lay || gadgetOf(s) !== NEAR || carried(s, NEAR) < 1 || !b.spot || b.foe || b.run || b.aid || b.calling || s.act || !s.grounded || this.luck() > 0.12) return; if (!this.game.charges.list.some((q) => (friends(p, q) || q.by === p) && Math.hypot(q.x - s.x, q.z - s.z) < 9)) b.lay = this.game.tick + 5 * TICK_RATE;
  }
  // hurt or short of rounds, with one of ours lying near by: there first, until he has had enough
  fetches(p) {
    const b = p.bot, s = p.s; if (b.foe || b.run || b.aid || b.cover || b.hand) { b.fetch = 0; return; } const { packs } = this.game, was = b.fetch; b.fetch = 0;
    for (const kind of [1, 2]) { const need = packs.need(p, kind); if (need < (was === kind ? 0.06 : kind === MEDPACK ? 0.35 : 0.5)) continue; const q = packs.near(p, kind, b.with ? 14 : 26); if (!q || !this.battle.nav.free(s.x, s.z, q.x, q.z)) continue; b.fetch = kind; b.trip = null; b.way = [q.x, q.z]; return; }
  }
  // the glint of a scope that points at him (shared/glint.js): he knows roughly from where, as if he had been shot at, and takes cover
  glints(p, now) {
    const b = p.bot, s = p.s; if (b.foe || now < (b.dazzled || 0)) return; const { map } = this.game.current, y = s.y + s.eye;
    for (const q of this.game.players.values()) {
      if (!q.alive || q.s.dead || q.target || friends(p, q) || q === p || !glassUp(q.s)) continue; const k = shines(q.s, s.x, y, s.z); if (k < 0.15) continue; const x = q.s.x - s.x, z = q.s.z - s.z, d = Math.hypot(x, z);
      if ((x * Math.sin(b.yaw) + z * Math.cos(b.yaw)) / d < 0.3 || this.luck() > k * 0.3 * b.skill) continue; const h = q.s.y + (q.s.prone ? 0.5 : q.s.crouch ? 1.14 : 1.6); if (meet(map, s.x, y, s.z, q.s.x, h, q.s.z) || this.clear(map, s, q.s, d, y, h) < 0.3) continue;
      b.dazzled = now + 4 * TICK_RATE; this.shotAt(p, q, q.s, 0.6, now); return;
    }
  }
  // would p have him on his feet well before the one who is at it, way there and all?
  sooner(p, r, q) { if (!r.alive || r.s.dead || r.s.hp <= 0) return true; const left = (o) => toFallen(q.s, o.s.x, o.s.z) / RUN + helpTime(o.s) * (o.whom === q ? 1 - o.helped / 100 : 1); return left(p) + 1.5 < left(r); }
  // the leader is down, too far off to be seen to at once: the two nearest turn back for him
  turnBack(p, lead) {
    if (!lead?.alive || lead.s.dead || lead.s.hp > 0 || p.bot.foe) return null; const { nav, squads } = this.battle, far = (q) => Math.hypot(q.s.x - lead.s.x, q.s.z - lead.s.z), d = far(p); if (d < 45 || d > BACK) return null;
    let nearer = 0; for (const q of squads.members(p)) if (q !== p && q !== lead && squads.talks(q) && !q.s.ride && far(q) < d) nearer++; const way = nearer < 2 && nav.next(squads.way(lead), p.s.x, p.s.z, 3); return way ? { a: 0, way, far: true, low: false, out: 0 } : null;
  }
  // the first of those on an order: he goes slower while others are behind, and waits a while for those far behind. null: on he goes
  gather(p, flag, now) {
    const b = p.bot, s = p.s, { squads } = this.battle; if (inZone(flag, s) || b.foe || now < b.under) return null; const lead = squads.lead(p); let most = 0;
    for (const q of squads.members(p)) if (q !== p && q !== lead && squads.talks(q) && !q.s.ride && squads.party(q)) { const d = Math.hypot(q.s.x - s.x, q.s.z - s.z); if (d < 80) most = Math.max(most, d); }
    if (most < 13) b.held = 0; b.slow = most > 13; if (most < 24 || (b.held || 0) > 6 * TICK_RATE) return null; b.held = (b.held || 0) + THINK; const a = Math.atan2(flag.x - s.x, flag.z - s.z); return { a, way: null, far: false, low: true, out: a };
  }
  // back to the leader when an order is over, from further off than they otherwise keep to him
  home(p, lead) {
    const b = p.bot, s = p.s; if (!b.home) return null; if (!lead?.alive || lead.s.dead || lead.s.air || Math.hypot(lead.s.x - s.x, lead.s.z - s.z) < 60) { b.home = false; return null; } const { nav, squads } = this.battle, field = squads.wayHome(lead), way = field && nav.next(field, s.x, s.z, 3); return way && { a: 0, way, far: true, low: false, out: 0 };
  }
  // The place he keeps by the one he goes with (who leads him, or the first of those sent), or null: then he goes for the flag by himself. { way: a place to go now, or
  // null: he is there; far: hurry; out: which way to look; low: kneel }
  beside(p, lead, flag) {
    const s = p.s; if (!lead || !lead.alive || lead.s.dead || lead.s.air || lead.s.ride || lead.s.hp === 0 && !p.bot.with) return null; const { nav, squads } = this.battle, { map } = this.game.current, L = lead.s, d = Math.hypot(L.x - s.x, L.z - s.z); if (d > 110 || Math.abs(L.y - s.y) > 45 || (inZone(flag, L) && Math.hypot(flag.x - s.x, flag.z - s.z) < 40)) return null;   // (at the flag they spread out and hold it)
    const h = shipAt(map, L.x, L.z); if (h && !L.swim && !s.swim && L.y > h.y + 0.4 && s.y > h.y + 0.4 && shipAt(map, s.x, s.z) === h) return this.shipmate(p, lead, h);
    const v = Math.hypot(L.vx, L.vz), was = p.bot.with, [ahead, left] = squads.slot(p, lead); let a = was?.a ?? L.yaw; if (v > 1) a = Math.atan2(L.vx, L.vz);   // (standing, he may look about without the others running round him)
    const S = Math.sin(a), C = Math.cos(a), open = (u, v) => (L.swim || s.swim ? nav.passes(u, v) : nav.open(u, v)); let x = L.x + L.vx * 0.9 + S * ahead + C * left, z = L.z + L.vz * 0.9 + C * ahead - S * left; if (!open(x, z)) { x = L.x - S * 2; z = L.z - C * 2; } const l = Math.hypot(x - s.x, z - s.z), o = { a, way: null, far: l > 9 || v > 4, low: L.crouch, out: a + (left > 2 ? 1.2 : left < -2 ? -1.2 : Math.PI) }; if (l < (was && !was.way ? 3 : 1.6) && v < 1) return o;
    let free = l < 30; for (let k = 2; k < l && free; k += 2) free = open(s.x + (x - s.x) * k / l, s.z + (z - s.z) * k / l); if (free) { o.way = [x, z]; return o; } o.way = nav.next(squads.way(lead), s.x, s.z, 3); return o.way ? o : null;
  }
  // the same aboard a ship, where nav.js knows no way: on his floor straight to a place by him, else to the open deck and wait for him there
  shipmate(p, lead, h) {
    const s = p.s, L = lead.s, { map } = this.game.current, { squads } = this.battle, was = p.bot.with, v = Math.hypot(L.vx, L.vz), a = v > 1 ? Math.atan2(L.vx, L.vz) : was?.a ?? L.yaw, [ahead, left] = squads.slot(p, lead), o = { a, way: null, far: false, low: L.crouch, out: a + (left > 2 ? 1.2 : left < -2 ? -1.2 : Math.PI), ship: true };
    if (Math.abs(L.y - s.y) > 1.5) { o.way = toDeck(map, h, s); o.steps = !!o.way; return o; }
    const S = Math.sin(a), C = Math.cos(a); let to = squads.onBoard(L.x + S * ahead + C * left, L.z + C * ahead - S * left, L) || squads.onBoard(L.x - S * 2, L.z - C * 2, L); if (!to) return o; const l = Math.hypot(to.x - s.x, to.z - s.z); o.far = l > 9 || v > 4; if (l > (was && !was.way ? 3 : 1.2) || v > 1) o.way = [to.x, to.z]; return o;
  }
  // behind a tank's armour, where only a rocket reaches him, and this bot has none
  armoured(p, q) { if (q.s.ride > 0 && this.game.current.map.cars[q.s.ride - 1]?.kind === 6) return q.s.seat === 0 && !(classOf(p.s).launcher === 3 && p.s.mag3 + p.s.spare3 > 0); return q.s.ride > 0 && this.game.current.map.cars[q.s.ride - 1]?.kind % 2 === 0 && this.game.current.map.cars[q.s.ride - 1].kind > 0 && q.s.seat !== 2 && !(classOf(p.s).launcher === 3 && p.s.mag3 + p.s.spare3 > 0); }
  // At full night a dark approach gives 45% of ordinary night range.
  // Fade the penalty in with dusk. A working lamp restores visibility locally.
  exposure(s, observer) {
    if (this.sunY >= 0 || s.air || s.ride) return 1;
    const map = this.game.current.map, darkness = Math.min(1,-this.sunY/.14);
    let light = 0;
    for (const h of housesAt(map,s.x,s.z)) {
      if (s.y < h.y-.4 || -this.sunY < houseDusk(h)) continue;
      const [x,z] = toHouse(h,s.x,s.z);
      if (Math.abs(x)>h.w*M.cell/2 || Math.abs(z)>h.d*M.cell/2 || !lights(h)) continue;
      let room = roomCache.get(h);
      if (!room || room.revision !== h.lampRevision || room.structure !== h.again) {
        room = { ...roomLighting(h), revision:h.lampRevision, structure:h.again };
        roomCache.set(h,room);
      }
      const floor = Math.floor((s.y-h.y+.4)/M.storey);
      light = Math.max(light,room.intensity(floor,x,z));
    }
    const y = s.y+(s.prone ? .3 : s.crouch ? .9 : 1.2);
    for (const f of nearbyLights(map,s.x,s.z) || []) {
      if (!streetOn(f,this.sunY) || y > f.y) continue;
      const power = streetPower(f,s.x,s.z);
      if (power > light && !meet(map,f.x,f.y,f.z,s.x,y,s.z)) light = power;
    }
    for (const f of fixtures(map).floods) {
      const dx=f.x-s.x, dz=f.z-s.z, r2=dx*dx+dz*dz;
      if (r2>=FLOOD_REACH**2 || y>f.y) continue;
      const power = floodPower(f,dx,dz,Math.sqrt(r2));
      if (power <= light) continue;
      // The pole is solid. Trace from each actual head, clear of the mast.
      let visible = 0;
      for (const head of f.heads) if (!head.broken && !meet(map,head.x,head.y,head.z,s.x,y,s.z)) visible += .5;
      light = Math.max(light,power*visible);
    }
    // A flashlight gives away its wearer most clearly when aimed at the observer.
    if (observer && !s.lightOff && !s.lightBroken && Number.isFinite(s.aimYaw)) {
      const dx=observer.x-s.x, dz=observer.z-s.z;
      const facing = Math.max(0,(dx*Math.sin(s.aimYaw)+dz*Math.cos(s.aimYaw))/(Math.hypot(dx,dz)||1));
      light = Math.max(light,.12+.43*facing**4);
    }
    return 1 + darkness*(light-.55);
  }
  // Shot down: half of them draw the pistol on an enemy close by. Whom, and from when on (nobody shoots at once)
  lastStand(p, now) {
    const b = p.bot, s = p.s, { map } = this.game.current; if (b.lay0 !== p.downAt) { b.lay0 = p.downAt; b.stands = this.luck() < 0.5; b.sworn = null; } if (!b.stands || !sits(s)) return;
    let foe = null, least = LOW; const y = s.y + s.eye; for (const q of this.game.players.values()) { if (!q.alive || q === p || q.target || q.s.air || q.s.ride || friends(p, q) || !fights(q.s)) continue; const d = Math.hypot(q.s.x - s.x, q.s.z - s.z); if (d >= least || meet(map, s.x, y, s.z, q.s.x, q.s.y + 1, q.s.z) || (d > 5 && veiled(map.smokes, now, s.x, y, s.z, q.s.x, q.s.y + 1, q.s.z)) || this.clear(map, s, q.s, d, y, q.s.y + 1) < 0.3) continue; foe = q; least = d; }
    if (!foe) b.sworn = null; else if (b.sworn?.who !== foe) b.sworn = { who: foe, from: now + (40 + this.luck() * 60) / b.skill };
  }
  pistol(p, i, now) {
    const b = p.bot, s = p.s, L = b.sworn; if (!L || now < L.from || idle(this.battle) || !L.who.alive || !fights(L.who.s)) return; const q = L.who.s, [x, y, z] = shoulder(s), d = Math.hypot(q.x - x, q.z - z), off = 0.05 / b.skill, t = now / 23 + p.id;   // (his hand shakes)
    this.turn(b, Math.atan2(q.x - x, q.z - z) + Math.sin(t) * off, Math.atan2(q.y + (fights(q) && q.hp === 0 ? 0.5 : q.prone ? 0.3 : q.crouch ? 0.8 : 1.1) - y, d) + Math.sin(t * 1.7) * off * 0.6, 0.06); i.yaw = b.yaw; i.pitch = b.pitch; i.buttons = BTN.AIM; if (s.aim && (now + p.id * 7) % 34 < 3) i.buttons |= BTN.FIRE;
  }
  // Who is in sight: the nearest first, at most four looks.
  see(p, now) {
    const { game } = this, { map } = game.current, b = p.bot, s = p.s, sight = this.sight * (classOf(s).bot.sees ?? 1), still = this.craft.posted(p), list = []; for (const q of game.sentries.list.length ? [...game.players.values(), ...game.sentries.list] : game.players.values()) {
      if (!q.alive || q === p || q.target || q.s.air === AIR.RIDE || friends(p, q) || !fights(q.s) || this.armoured(p, q)) continue; const x = q.s.x - s.x, z = q.s.z - s.z, d = Math.hypot(x, z), loud = now - (q.fired ?? -999) < 45, glint = glassUp(q.s) && shines(q.s, s.x, s.y + s.eye, s.z) > 0.3; const limit = loud || glint ? sight * 1.15 : sight * (q.s.air ? 0.6 : q.s.prone ? (hid(q.s, map) ? 0.2 : 0.32) : (q.s.crouch || armed(q.s)) && !q.s.ride ? 0.45 : 1);
      if (d > limit*(this.sunY < 0 ? 1.45 : 1)) continue;
      const front = (x * Math.sin(b.yaw) + z * Math.cos(b.yaw)) / (d || 1); if (front < 0.2 && d > 9 && !(loud && d < 70) && q !== b.foe) continue;
      // A recent shot or scope glint still gives a position away in darkness.
      if (d > limit*(loud || glint ? 1 : .45) && d > limit*this.exposure(q.s,s)) continue;
      list.push([d * (q === b.foe ? 0.6 : 1) * (still && q.s.ride ? 3 : 1), d, q]);   // (from where he watches, people on foot first: his rifle does little to a vehicle)
    }
    list.sort((a, c) => a[0] - c[0]); let foe = null, far = 0; const y = s.y + s.eye; for (const [, d, q] of list.slice(0, 4)) {
      const m = q.s, h = m.ride ? 1 : m.prone ? 0.4 : armed(m) ? 0.55 : m.crouch ? 0.9 : 1.35, hit = meet(map, s.x, y, s.z, m.x, m.y + h, m.z); if (hit && !(m.ride && hit.what === 'metal')) continue; if (d > 5 && veiled(map.smokes, now, s.x, y, s.z, m.x, m.y + h, m.z)) continue; const clear = this.clear(map, s, m, d, y, m.y + h); if (clear < 0.3) continue;
      // not at once: someone far off, still, low or half behind branches takes a while to make out; someone he just saw doesn't
      if (q !== b.foe && !(b.seen?.who === q && !b.seen.rough && now - b.seen.at < 3 * TICK_RATE) && d > 9) { if (b.notice?.who !== q || now - b.notice.at > 90) b.notice = { who: q, n: 0, at: now }; b.notice.at = now; b.notice.n += clamp(1.15 - d / 125, 0.15, 1) * (Math.hypot(m.vx, m.vz) > 2.5 ? 1.2 : 0.7) * (m.prone ? (hid(m, map) ? 0.25 : 0.45) : m.crouch && !m.ride ? 0.6 : 1) * (now - (q.fired ?? -999) < 45 || (glassUp(m) && shines(m, s.x, y, s.z) > 0.3) ? 2 : 1) * clear * b.skill; if (b.notice.n < 1) continue; }
      foe = q; far = d; break; }
    if (foe && foe !== b.foe) { b.track = 0; b.react = now + (13 + far * 0.13 + this.luck() * 16) / b.skill * (b.seen?.who === foe ? 0.4 : 1); } b.foe = foe; if (foe) b.seen = { who: foe, x: foe.s.x, y: foe.s.y, z: foe.s.z, at: now }; else if (b.seen && (now - b.seen.at > KEEP || b.seen.who.s.dead)) b.seen = null; b.far = far;
    if (now - p.hurtAt < THINK + 1 && p.hurtFrom && p.hurtBy !== p && p.hurtAt !== b.felt) { b.felt = p.hurtAt; this.shotAt(p, p.hurtBy, p.hurtFrom, 1.1, now); }
  }
  // shot at, from somewhere over there: he knows roughly which way, and has to look
  shotAt(p, by, from, alarm, now) {
    const b = p.bot, s = p.s; b.under = now + 5 * TICK_RATE; b.alarm = Math.max(b.alarm, alarm); if (b.foe || (b.seen && !b.seen.rough && now - b.seen.at < 90)) return; const x = from.x - s.x, z = from.z - s.z, a = Math.atan2(x, z) + (this.luck() - 0.5) * 0.45, d = Math.hypot(x, z) * (0.75 + this.luck() * 0.5); b.seen = { who: by, x: s.x + Math.sin(a) * d, y: s.y, z: s.z + Math.cos(a) * d, at: now, rough: true };
  }
  // bullets that pass close by
  whiz(now) {
    const { game } = this, all = [...game.players.values()].filter((p) => p.alive && !p.target && !p.s.dead && p.s.hp > 0 && !p.s.air && !p.s.ride && (p.bot ? now - p.bot.heard > 20 : now - (p.shotAt ?? -99) > 20)); if (!all.length) return;
    for (const q of game.combat.bullets) { if (!q.by) continue; const dx = q.vx / TICK_RATE, dy = q.vy / TICK_RATE, dz = q.vz / TICK_RATE, l2 = dx * dx + dy * dy + dz * dz || 1; for (const p of all) { const s = p.s, x = s.x - q.x, z = s.z - q.z, y = s.y + 1.1 - q.y, k = clamp((x * dx + y * dy + z * dz) / l2, -1, 0); if ((x - dx * k) ** 2 + (y - dy * k) ** 2 + (z - dz * k) ** 2 > WHIZ * WHIZ || q.by === p || friends(q.by, p)) continue; p.shotAt = now; if (!p.bot || p.bot.heard === now) continue; p.bot.heard = now; this.shotAt(p, q.by, q.from || q.by.s, 0.65, now); } }
  }
  clear(map, s, q, d, y0, y1) { return branches(map, s, q, d, y0, y1); }
  // the nearest place that what is at `from` can't see: behind a trunk, or wherever the land hides him
  cover(p, from) {
    const { map } = this.game.current, s = p.s, T = map.trees; let best = null, least = 15; const tries = []; if (T) for (const k of near(map, s.x, s.z, 13)) { const x = T.x[k] - from.x, z = T.z[k] - from.z, l = Math.hypot(x, z), out = T.r[k] + 0.55; if (l > 6) tries.push([T.x[k] + x / l * out, T.z[k] + z / l * out]); }
    for (let k = 0; k < 14; k++) { const a = this.luck() * Math.PI * 2, r = 2 + this.luck() * 13; tries.push([s.x + Math.sin(a) * r, s.z + Math.cos(a) * r]); } for (const q of tries) q.push(Math.hypot(q[0] - s.x, q[1] - s.z)); tries.sort((a, b) => a[2] - b[2]); let looks = 0;
    for (const [x, z, r] of tries) { if (r > least || looks > 16) break; if (!this.battle.nav.open(x, z)) continue; const y = heightAt(map, x, z); if (Math.abs(y - s.y) > 0.6 + r * 0.7) continue; looks++; if (!meet(map, from.x, from.y + 1.5, from.z, x, y + 1.05, z)) continue; let taken = false; for (const q of this.game.players.values()) if (q !== p && q.alive && !q.s.dead && Math.hypot(q.s.x - x, q.s.z - z) < 0.8) taken = true; if (!taken) { best = [x, z]; break; } } return best;
  }
  // ---- every tick: the hands and feet ----
  act(p, now) {
    const { map } = this.game.current, b = p.bot, s = p.s, i = { seq: 0, mx: 0, mz: 0, yaw: b.yaw, pitch: b.pitch, buttons: 0, cmd: 0 }; b.moving = false;
    if (s.hp === 0) { if (now - p.downAt > 14 * TICK_RATE && !p.helped && !(p.nurse && now - p.nurseAt < 2 * THINK)) i.buttons = BTN.USE; else this.pistol(p, i, now); return i; } if (idle(this.battle)) return i; if (b.ashore && !s.swim) { const x = b.ashore[0] - s.x, z = b.ashore[1] - s.z; if (x * x + z * z > 2) { this.turn(b, Math.atan2(x, z), 0, 0.075); i.yaw = b.yaw; this.walk(p, i, [x, z], false, now, map); } return i; } if (b.boards) { if (s.grap) { i.yaw = b.yaw = b.boards.o.yaw; i.mz = s.swim ? 0 : 1; return i; } if (!s.swim) b.boards = null; } if (s.swim) return this.swims(p, i, now, map);
    const push = this.battle.push;
    if (push?.resort?.phase === FLIGHT && !s.air && !s.ride) {
      const q = headquarters(map, this.battle.bases[push.side - 1]), x = s.x - q.x, z = s.z - q.z;
      if (Math.hypot(x, z) < RESORT.radius + 12) {
        this.walk(p, i, [x || 0.1, z], true, now, map);
        return i;
      }
    }
    const foe = b.foe && b.foe.alive && fights(b.foe.s) ? b.foe : null, own = classOf(s), slot = b.rocket && foe?.s.ride ? 3 : (b.close = !!foe && !foe.s.ride && s.mag2 + s.spare2 > 0 && b.far < (own.bot.close || 0) * (b.close ? 1.7 : 1)) ? 2 : 1, posted = this.craft.posted(p), cold = foe && b.far > (posted ? Math.max(own.bot.posted || 0, b.range) : now < b.under ? Math.max(ANSWER, b.range) : b.range); let go = null, fast = false, look = null;
    if (b.climb && (!b.run || b.climb.phase !== 'to') && this.craft.climbers.act(p, i, now)) return i;   // (the grappling hook)
    if (b.calling) {   // binoculars up, the spot in the middle, marked; then the rifle again
      if (now > b.calling || b.run || s.hp < 40 || (s.wait && !s.flare)) b.calling = 0; else { const [x, y, z] = shoulder(s), M = b.mark, d = Math.hypot(M.x - x, M.z - z); this.turn(b, Math.atan2(M.x - x, M.z - z), Math.atan2(M.y - y, d), 0.1); i.yaw = b.yaw; i.pitch = b.pitch; if (s.flare) return i; if (s.weapon !== RECON) { if (!s.act && !s.next) i.cmd = CMD.HANDS + RECON; } else if (s.call !== b.call) i.cmd = CMD.CALL + b.call; else { i.buttons |= BTN.AIM; if (s.up > 20 && Math.abs(wrapAngle(Math.atan2(M.x - x, M.z - z) - b.yaw)) < 0.01 && now % 10 < 5) i.buttons |= BTN.FIRE; } return i; }
    }
    if (b.stare) {   // (testing.js: only looks at him through the glass)
      const q = b.stare.who.s; if (now > b.stare.till || q.dead || !b.stare.who.alive || s.hp < 60) b.stare = null; else { const [x, y, z] = shoulder(s); this.turn(b, Math.atan2(q.x - x, q.z - z), Math.atan2(q.y + 1.3 - y, Math.hypot(q.x - x, q.z - z)), 0.1); i.yaw = b.yaw; i.pitch = b.pitch; i.buttons = BTN.AIM; if (s.weapon !== 1 && !s.act && !s.next) i.cmd = CMD.HANDS + 1; return i; }
    }
    if (b.lay) { if (now > b.lay || carried(s, NEAR) < 1 || b.run || foe) b.lay = 0; else { i.pitch = -0.9; if (s.weapon !== CHARGE) { if (!s.act && !s.next) i.cmd = CMD.GADGET; } else if (now % 20 < 5) { i.buttons |= BTN.FIRE; if (s.cool) b.lay = 0; } else if (s.cool) b.lay = 0; return i; } }
    if (b.hand) {   // a pack for whoever needs it
      if (now > b.hand || tosses(s.act) || !s.packs || b.run) b.hand = 0; else { if (!s.act && !s.next) i.cmd = CMD.DROP_PACK; if (b.lie) i.buttons |= BTN.CROUCH | BTN.PRONE; return i; }
    }
    if (b.shell) {   // the grenade launcher, in an arc to where he saw them
      const M = b.shell; if (now > M.till || b.run || s.mag3 + s.spare3 < M.had || (foe && b.far < 20)) { b.shell = null; b.shelled = now + (10 + this.luck() * 14) * TICK_RATE; }
      else if (s.weapon !== 3) { if (!s.act && !s.next) i.cmd = CMD.HANDS + 3; return i; }
      else {
        const g = gunOf(s), [x, y, z] = shoulder(s), d = Math.hypot(M.x - x, M.z - z), to = Math.atan2(M.x - x, M.z - z), up = Math.asin(Math.min(1, GRAVITY * d / (g.speed * g.speed))) / 2 + Math.atan2(M.y - y, d); this.turn(b, to, up, 0.12); i.yaw = b.yaw; i.pitch = b.pitch; i.buttons |= BTN.AIM;
        if (s.mag3 && !s.act && s.up >= g.raise && Math.abs(wrapAngle(to - b.yaw)) < 0.02 && Math.abs(up - b.pitch) < 0.015 && now % 10 < 5) { const c = Math.cos(b.pitch) * 12; if (meet(map, x, y, z, x + Math.sin(b.yaw) * c, y + Math.sin(b.pitch) * 12, z + Math.cos(b.yaw) * c, true)) M.till = 0; else i.buttons |= BTN.FIRE; } return i;   // (not into the wall he stands at)
      }
    }
    if ((b.hunt || b.creep) && this.hunters.act(p, i, now)) return i;
    if ((b.post || b.mend) && this.engineers.act(p, i, now)) return i;
    if (!s.act && !s.next && s.weapon !== slot) i.cmd = CMD.HANDS + slot;
    if (b.throwing) { if (now > b.throwing) b.throwing = 0; else { this.turn(b, b.lob[0], b.lob[1], 0.14); i.yaw = b.yaw; i.pitch = b.pitch; if (!b.cast && Math.abs(wrapAngle(b.lob[0] - b.yaw)) < 0.04) { i.cmd = b.hides ? CMD.SMOKE : CMD.GRENADE; b.cast = true; } if (b.lie && !b.run) i.buttons |= BTN.CROUCH | BTN.PRONE; if (!b.run) return i; } }
    if (b.run) { go = b.run; fast = true; } else if (b.aid) { const q = b.aid.s, d = toFallen(q, s.x, s.z); if (q.hp > 0 || q.dead) b.aid = null; else if (d < REACH - 0.35) { i.buttons |= BTN.USE; look = [Math.atan2(q.x - s.x, q.z - s.z), -0.6]; } else { go = [q.x + Math.sin(q.yaw) * 0.9 - s.x, q.z + Math.cos(q.yaw) * 0.9 - s.z]; fast = d > 5; } }
    else if (b.house) { go = this.craft.steps(p, i, now); fast = b.house?.phase === 'to' && !!go && Math.hypot(...go) > 5; if (!b.seen) look = this.craft.gaze(p, now); }
    else if (b.cover) { const x = b.cover[0] - s.x, z = b.cover[1] - s.z; if (x * x + z * z > 0.12) { go = [x, z]; fast = x * x + z * z > 2; } else { i.buttons |= BTN.CROUCH; if (s.weapon === 1 && s.mag < classOf(s).gun.mag * 0.6 && !s.act) i.cmd = CMD.RELOAD; } }
    else if (b.trip) { const q = this.motor.approach(p, now); if (q === true) { if (!s.act || s.weapon) i.cmd = CMD.USE; i.yaw = b.yaw; return i; } go = q; fast = true; }
    else if (b.way) { const x = b.way[0] - s.x, z = b.way[1] - s.z; if (x * x + z * z > (b.leaves || b.steps ? 0.05 : 2)) { go = [x, z]; fast = !b.spot && !foe && (!b.seen || now - b.seen.at > 100 || b.bold > 0.5); } else if (b.watch?.there) { i.buttons |= BTN.CROUCH; if (!foe && !b.seen) look = this.craft.lookouts.gaze(p, i, now); } else if (b.spot && b.bold < 0.6) i.buttons |= BTN.CROUCH; if (b.with && go && !foe) fast = b.with.far; if (b.slow || (b.sent && now < b.under)) fast = false; }
    else if (b.with) { if (b.with.low) i.buttons |= BTN.CROUCH; if (!foe && !b.seen) look = [b.with.out + Math.sin(now * 0.006 + b.off) * 0.6, 0]; }
    const past = foe && b.far > Math.max(62, b.range) && go && !b.cover && now > b.under && b.bold > 0.15;   // (too far to bother: on to the flag)
    if (past) { fast = !b.spot; look = [Math.atan2(go[0], go[1]), 0]; }
    if (foe && s.weapon === slot && !past && !cold && !(b.run && b.far > 20)) {   // ---- fighting ----
      const g = gunOf(s), one = g.once && slot === 1, rim = slot === 1 && this.craft.aim(p), q = rim ? { ...foe.s, ...rim } : foe.s, [x, y, z] = shoulder(s), h = rim ? 0 : q.ride ? 0.9 : q.prone ? 0.25 : q.crouch ? 0.75 : 1.15, ax = q.x - x, az = q.z - z, d = Math.hypot(ax, az), t = d / (g.speed * 0.95), fall = 0.5 * GRAVITY * (g.falls ?? 1) * t * t, aim = Math.atan2(ax + q.vx * t, az + q.vz * t), up = Math.atan2(q.y + h + fall - y, d);
      b.track++; const wide = (0.0052 + Math.max(0, d - 25) * 0.00024 + 0.034 * Math.exp(-b.track / (55 / b.skill)) + 0.0011 * Math.hypot(q.vx, q.vz) + 0.0007 * Math.hypot(s.vx, s.vz)) * (q.air ? 2.6 : slot === 3 ? 1.9 : slot === 1 ? (own.bot.shakes ?? 1) * (posted ? own.bot.rests ?? 1 : 1) : 1) / b.skill,   // (someone under a parachute is hard to judge)
        k = now * 0.05 + b.off, ex = (Math.sin(k) + Math.sin(k * 2.3 + 1)) * wide * 0.7, ey = (Math.sin(k * 1.3 + 2) + Math.sin(k * 2.9)) * wide * 0.5; this.turn(b, aim + ex, up + ey, 0.11); look = null;
      const off = Math.abs(wrapAngle(aim - b.yaw)); if (d > 24 || !go || one) i.buttons |= BTN.AIM; if (one) { if (now > b.react && now > b.rest && b.track > 34 / b.skill && s.up >= g.raise && !s.cool && !s.act && off < (posted ? 0.006 : 0.012) + 0.35 / Math.max(d, 4)) { i.buttons |= BTN.FIRE; b.rest = now + g.every + (10 + this.luck() * 40) * b.pause; } } else if (now > b.react && off < 0.02 + 0.5 / Math.max(d, 4) && !(q.ride && q.seat !== 2 && map.cars[q.ride - 1]?.kind === 2)) { if (b.burst > 0 || now > b.rest) { if (b.burst <= 0) b.burst = d < 18 ? 60 : own.bot.hold[0] + this.luck() * (own.bot.hold[1] - own.bot.hold[0]); b.burst--; if (g.once ? now % 12 < 6 : true) i.buttons |= BTN.FIRE; if (b.burst <= 0) b.rest = now + (d < 18 ? 8 : 16 + this.luck() * 34 + d * 0.12) * b.pause; } }
      if (!b.run && !b.cover && !b.aid && !b.trip && !b.house && !b.lie && !b.watch?.there) { if (now > b.sideTill) { b.sideTill = now + 30 + this.luck() * 80; const r = this.luck(); b.side = r < 0.33 ? -1 : r < 0.66 ? 1 : 0; b.low = d > 25 && this.luck() < (own.bot.low ?? 0.45); } if (one && d > 30) go = null; if (d > 20 + (1 - b.bold) * 35 && go) b.low = false; else go = b.side ? [Math.cos(aim) * b.side + (d > 45 ? Math.sin(aim) * 0.5 : 0), -Math.sin(aim) * b.side + (d > 45 ? Math.cos(aim) * 0.5 : 0)] : null; if (b.low) i.buttons |= BTN.CROUCH; }
      fast = !!b.run || (!!b.cover && s.hp < 25);
    } else {
      b.burst = 0; if (s.weapon === 1 && !b.foe && s.mag < classOf(s).gun.mag * 0.45 && s.spare && !s.act && (!b.seen || now - b.seen.at > 50)) i.cmd = CMD.RELOAD;
      if (!look) { if (b.seen && !b.run && now - b.seen.at < 4 * TICK_RATE) { look = [Math.atan2(b.seen.x - s.x, b.seen.z - s.z), Math.atan2(b.seen.y + 1.2 - s.y - s.eye, Math.hypot(b.seen.x - s.x, b.seen.z - s.z))]; if (now - b.seen.at < 120) i.buttons |= BTN.AIM; } else if (go) look = [Math.atan2(go[0], go[1]) + Math.sin(now * 0.013 + b.off) * (fast ? 0.12 : 0.5), 0]; else look = b.lie ? [b.lie.yaw + Math.sin(now * 0.005 + b.off) * 0.35, 0] : [b.yaw + Math.sin(now * 0.008 + b.off) * 0.03, 0]; } this.turn(b, look[0], look[1], 0.075);
    }
    i.yaw = b.yaw; i.pitch = b.pitch; if (b.lie && !b.run && !b.aid && !b.trip) { go = null; i.buttons |= BTN.CROUCH | BTN.PRONE; }
    if (go && b.house && !b.run && (b.house.phase !== 'to' || Math.hypot(...go) < 2.2)) this.craft.tread(i, go, foe ? 0.7 : 1); else if (go && b.steps && b.way && !b.run && !b.cover) this.craft.tread(i, go, 0.8); else if (go) this.walk(p, i, go, fast, now, map); if (b.hop) { b.hop = false; if (s.grounded && !s.act) i.buttons |= BTN.JUMP; } return i;
  }
  // In the water: on the way he was going, or out of it. Shot at where it is deep he goes under, and comes up before his breath runs out
  // in the water by his own ship and a helicopter stands ready on its deck or boats keep coming (Garage.soon), by the one whose flag he is for, or by the one where the person who leads him is: up there with the grappling hook
  reboards(p, i, now, map) {
    const s = p.s, b = p.bot; if (!b.boards) {
      if (now < (b.boardAt || 0)) return false; b.boardAt = now + 3 * TICK_RATE; const L = this.battle.squads.guide(p)?.s, by = L && !L.dead && !L.swim && shipAt(map, L.x, L.z), flag = this.battle.flags[this.goal(p)], fought = !!flag?.deck && inPlay(this.battle, flag), h = by ? by : fought ? shipAt(map, flag.x, flag.z) : shipBy(map, this.battle.bases[p.team - 1]); if (!h) return false; const [u, v] = toHouse(h, s.x, s.z); if (Math.abs(u) > 60 || Math.abs(v) > 125 || (!fought && !by && !this.game.garage.soon({ home: h }) && !map.cars.some((c) => c.kind && c.hp > 0 && !c.seats.some(Boolean) && c.y > h.y + 9 && shipAt(map, c.x, c.z) === h))) return false; const taken = (o) => { let n = 0; for (const q of this.all()) if (q !== p && q.bot.boards?.o === o) n++; return n * 12; };   // (not all of them up the same rope)
      let best = null, least = Infinity; for (const o of openings(h)) { const [x, z] = beside(o, 0, 4.6), d = Math.hypot(x - s.x, z - s.z) + taken(o); if ((s.x - o.x) * o.ox + (s.z - o.z) * o.oz > 1 && d < least) { least = d; best = { o, x, z }; } } if (!best) return false; b.boards = { ...best, till: now + 60 * TICK_RATE };
    }
    const B = b.boards, x = B.x - s.x, z = B.z - s.z; if (now > B.till) { b.boards = null; b.boardAt = now + 60 * TICK_RATE; return false; } if (!B.there && x * x + z * z > 0.8) { this.turn(b, Math.atan2(x, z), 0, 0.075); i.yaw = b.yaw; i.pitch = b.pitch; this.walk(p, i, [x, z], true, now, map); return true; }
    B.there = true; const yaw = B.o.yaw, pitch = Math.atan2(B.o.y - s.y - s.eye, 4.45); this.turn(b, yaw, pitch, 0.075); i.yaw = b.yaw; i.pitch = b.pitch; if (now % 10 === 0 && Math.abs(wrapAngle(yaw - b.yaw)) < 0.05 && Math.abs(pitch - b.pitch) < 0.05 && hookFor(map, { ...s, aimYaw: b.yaw, aimPitch: b.pitch })) i.cmd = CMD.HOOK; return true;
  }
  swims(p, i, now, map) {
    const lead = this.battle.squads.guide(p), s = p.s, b = p.bot, w = waterAt(map, s.x, s.z), deep = w === null ? 0 : w - heightAt(map, s.x, s.z); b.house = b.cover = b.lie = b.throwing = b.shell = b.hand = b.lay = b.calling = b.creep = b.climb = null; let to = null; if (map.cars?.[b.trip?.car]?.kind >= 4) { const c = map.cars[b.trip.car]; if (shipAt(map, c.x, c.z) && !shipAt(map, s.x, s.z)) { b.trip = null; if (this.reboards(p, i, now, map)) return i; } else to = this.motor.approach(p, now); if (to === true) { i.cmd = CMD.USE; i.yaw = b.yaw; return i; } } else { b.trip = null; if ((!b.with || b.boards || shipAt(map, lead?.s.x ?? 1e4, lead?.s.z ?? 1e4)) && this.reboards(p, i, now, map)) return i; }   // (out to a boat he swims on)
    let go = to ? [s.x + to[0], s.z + to[1]] : b.ashore || (b.way && Math.hypot(b.way[0] - s.x, b.way[1] - s.z) > 1.5 ? b.way : null); if (!go && b.with) { i.yaw = b.yaw; return i; } if (!go) { const q = this.battle.nav.next(this.battle.ways[this.goal(p)], s.x, s.z, 3); go = q || [s.x + Math.sin(s.yaw) * 5, s.z + Math.cos(s.yaw) * 5]; }
    const x = go[0] - s.x, z = go[1] - s.z, hides = now < b.under && deep > 3; this.turn(b, Math.atan2(x, z), 0, 0.075); i.yaw = b.yaw; i.pitch = b.pitch; this.walk(p, i, [x, z], true, now, map);
    if (s.swim === 1 ? hides && s.lung < 200 && now % 20 < 3 : hides && s.lung < 540 + b.off * 20 % 240) i.buttons |= BTN.CROUCH; b.hop = false; return i;
  }
  turn(b, yaw, pitch, most) { b.yaw = wrapAngle(b.yaw + clamp(wrapAngle(yaw - b.yaw) * 0.22, -most, most)); b.pitch += clamp((pitch - b.pitch) * 0.22, -most, most); }
  // He has been walking for a while and is still where he was: round a corner and back again, for ever. Then he takes one clear way out and keeps to it until
  // he is well clear, and only then asks again for the way
  loosen(p, now) {
    const { s } = p, b = p.bot, { map } = this.game.current; if (!b.moving || b.foe || !(Math.hypot(s.x - b.gx, s.z - b.gz) < 4)) { b.gx = s.x; b.gz = s.z; b.gAt = now; b.tight = 0; return; } if (b.loose || now - b.gAt < 8 * TICK_RATE) return;
    // (twice in vain: now he looks for the way round whatever is built there, to a place well clear of it)
    if (++b.tight > 2 && map.houses && !s.swim) {
      const { nav } = this.battle, way = nav.creep(s.x, s.z, (x, z) => Math.hypot(x - s.x, z - s.z) > 9 && nav.open(x, z), 6000); b.tight = 0;
      if (way) { b.loose = { x: way.at(-1)[0], z: way.at(-1)[1], way, till: now + (way.length * 0.2 + 2) * TICK_RATE }; b.dodgeTill = 0; return; }
    }
    let best = null, far = 1.5; const from = this.luck() * Math.PI * 2; for (let k = 0; k < 12; k++) {
      const a = from + k * Math.PI / 6, u = Math.sin(a), v = Math.cos(a); let d = 0, y = s.y; for (let l = 0.7; l <= 11; l += 0.7) { const X = s.x + u * l, Z = s.z + v * l, w = waterAt(map, X, Z), bed = groundAt(map, X, Z, y + 0.5), deep = w !== null && w > bed + 1, g = deep && s.swim ? Math.max(bed, w - 1.35) : bed; if (Math.abs(g - y) > (s.swim ? 1.1 : 0.55) || (deep && !s.swim) || treeAt(map, X, Z, 0.42) || (map.houses && pushOut(map, X, Z, g + 0.4, g + 1.8, 0.35)[0] !== X) || (map.cars || []).some((c) => Math.hypot(c.x - X, c.z - Z) < 2.4 && Math.abs(c.y - s.y) < 3)) break; d = l; y = g; }
      const worth = d * (0.6 + 0.4 * this.luck()); if (worth > far) { far = worth; best = { x: s.x + u * d, z: s.z + v * d, till: now + (d / 3 + 1) * TICK_RATE }; }
    }
    b.loose = best; b.gAt = now - 4 * TICK_RATE; b.dodgeTill = 0;
  }
  // towards (x, z), round trunks, cars, fire and each other
  walk(p, i, [x, z], fast, now, map) {
    const s = p.s, b = p.bot; let a = Math.atan2(x, z); const L = b.loose; if (L && (now > L.till || Math.hypot(L.x - s.x, L.z - s.z) < 1)) b.loose = null; if (b.loose) {
      if (L.way && !(now < L.next)) { L.to = this.battle.nav.along(L.way, s.x, s.z); L.next = now + 12; }
      const [X, Z] = L.to || [L.x, L.z]; a = Math.atan2(X - s.x, Z - s.z);
    }
    if (now < b.dodgeTill) a += b.dodge; else if (fast && now < b.under && !b.trip) a += Math.sin(now * 0.085 + b.off) * 0.42; if ((now + b.think) % 5 === 0 || b.bend === undefined) {
      if (s.grounded && !s.act && !s.crouch && !s.prone && !b.aid && !b.cover) {
        const v = vaultAhead(map, s, a);
        if (v && v.dist <= v.entry + 0.35) {
          i.mx = Math.sin(i.yaw - a);
          i.mz = Math.cos(i.yaw - a);
          i.buttons = (i.buttons | BTN.JUMP) & ~BTN.CROUCH;
          b.bend = 0;
          b.moving = true;
          return;
        }
      }
      b.bend = 0; const sec = Math.floor(now / TICK_RATE) & 65535, free = (r) => { const u = Math.sin(a + r), v = Math.cos(a + r); for (const l of [0.9, 1.9]) { const X = s.x + u * l, Z = s.z + v * l; if (nearbyLights(map,X,Z)?.some(f => f.down == null && (X-f.px)**2+(Z-f.pz)**2 < .7**2) || treeAt(map, X, Z, 0.42) || (map.houses && pushOut(map, X, Z, s.y + 0.4, s.y + 1.8, 0.3)[0] !== X)) return false; for (const c of map.cars || []) if (c !== b.creep?.c && c !== b.mend?.c && Math.hypot(c.x - X, c.z - Z) < (c.kind === 2 ? 3.9 : 2.2) && Math.abs(c.y - CAR.cog - s.y) < 2) return false; } return b.run || !map.fire?.size || !burning(map, s.x + u * 3.2, heightAt(map, s.x + u * 3.2, s.z + v * 3.2), s.z + v * 3.2, sec); }; for (const r of [0, 0.5, -0.5, 1, -1, 1.6, -1.6]) if (free(r)) { b.bend = r; break; }
      b.ax = b.az = 0; for (const q of this.game.players.values()) { if (q === p || !q.alive || q.s.dead || q === b.aid) continue; const u = s.x - q.s.x, v = s.z - q.s.z, d2 = u * u + v * v; if (d2 < 4 && d2 > 1e-4) { b.ax += u / d2; b.az += v / d2; } } }
    a += b.bend; const u = Math.sin(a) + (b.ax || 0) * 0.5, v = Math.cos(a) + (b.az || 0) * 0.5, l = Math.hypot(u, v) || 1, S = Math.sin(i.yaw), C = Math.cos(i.yaw); i.mz = (u * S + v * C) / l; i.mx = (-u * C + v * S) / l; b.moving = true; if (fast && i.mz > 0.5) i.buttons = (i.buttons | BTN.SPRINT) & ~BTN.CROUCH & ~BTN.AIM;
  }
}
