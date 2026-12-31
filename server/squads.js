import { inShut } from '../shared/fort.js';
import { track } from './service.js';
// Who is in which squad (shared/squad.js), who leads it and which flag it goes for. People come together: they fill one squad after another
// on the same side, in the places of its bots; only they themselves can change that (change). The one who has been in it longest leads.
import { AGAIN, MATE, SAY, SAYS, SETTLE, SIDE, SQUAD } from '../shared/squad.js';
import { AIR } from '../shared/sky.js';
import { inPlay, inZone, other } from '../shared/battle.js';
import { writeSaid } from '../shared/protocol.js';
import { TICK_RATE, groundAt, landing } from '../shared/sim.js';
import { pushOut } from '../shared/houses.js';
import { shipAt } from '../shared/ships.js';
import { LINE } from '../shared/swim.js';
import { classOf } from '../shared/classes.js';
import { AMMO, MEDPACK } from '../shared/packs.js';
import { RECON } from '../shared/strike.js';
import { shoulder, meet } from '../shared/bullets.js';
import { heightAt, waterAt } from '../shared/terrain.js';
import { upright } from '../shared/car.js';
import { CREW } from '../shared/transport.js';
import { BURNS } from './garage.js';
import { CALM } from './combat.js';

// The places tried beside a mate, best first: [metres behind him, how far round from straight behind (radians, + on his left)].
// Just left of straight behind him he stands clear of the newcomer's own back; wider, and at last all round, where that is taken
const PLACES = []; for (const wide of [0.18, 0, -0.18, 0.4, -0.4, 0.7, -0.7, 1.1, -1.1, 1.6, -1.6, 2.2, -2.2, 2.8, -2.8]) for (const r of [4.5, 5, 4, 6, 3.4, 7.5, 9.5]) PLACES.push([r, wide]); PLACES.sort((a, b) => cost(a) - cost(b)); function cost([r, w]) { return Math.abs(r - 4.5) * 0.12 + Math.abs(w - 0.18); }
const WIDE = [2, 4, 2.7, 6, 5], CALLS = [80, 160, 100, 160, 120];   // by kind of vehicle: how near the middle of it he must aim, and from how far he may ask for a ride, m
const MOST = 8, QUIET = 3 * TICK_RATE, CLEAR = 15, WAY = 130, ALONG = 45, SLICE = 2500;   // squads on a side; ticks since he was hurt or shot at; metres to the nearest enemy; metres round the leader within which the others find their way to him; how near him they must be to go with him when he goes where he sent them; squares of the way home worked out in one tick
// from his eyes, and from the shoulder the view goes over, turned to him as he will be (facing in shared/battle.js)
function sees(map, x, h, z, s, y) { const l = Math.hypot(s.x - x, s.z - z), rx = -(s.z - z) / l * 0.42, rz = (s.x - x) / l * 0.42; return !meet(map, x, h + 1.58, z, s.x, y, s.z) && !meet(map, x + rx, h + 1.58, z + rz, s.x, y, s.z); }
const between = (e, x, z, s) => { const dx = s.x - x, dz = s.z - z, l = Math.hypot(dx, dz), t = ((e.x - x) * dx + (e.z - z) * dz) / l; return t > 0 && t < l && Math.abs((e.x - x) * dz - (e.z - z) * dx) / l < 0.7; };
export class Squads {
  constructor(game, battle) { this.game = game; this.battle = battle; this.fresh(); }
  fresh() { this.homes = new Map(); this.orders = new Map(); this.ways = new Map(); this.ideas = new Map(); this.later = []; this.quiet = new Map(); }
  key(p) { return p.team * MOST + p.squad; }
  *members(p) { for (const q of this.game.players.values()) if (q.team === p.team && q.squad === p.squad) yield q; }
  mates(p, q) { return !!p && !!q && p !== q && p.team > 0 && p.team === q.team && p.squad === q.squad; }
  // the person who leads p's squad, or null: only bots in it
  lead(p) { let best = null; for (const q of this.members(p)) if ((!q.bot || (q.heads && this.mates(q, q.heads) && this.game.players.get(q.heads.id) === q.heads)) && (!best || q.since < best.since || (q.since === best.since && q.id < best.id))) best = q; return best; }   // (heads: a bot standing in for a person who leads that one's squad, for testing)
  // who p goes along with: its leader, unless that is himself
  guide(p) { const q = this.lead(p); return q === p ? null : q; }
  // how many are in each squad of a side: all, and people
  sizes(team) { const all = new Array(MOST).fill(0), people = new Array(MOST).fill(0); for (const q of this.game.players.values()) if (q.team === team && q.squad !== undefined) { all[q.squad]++; if (!q.bot) people[q.squad]++; } return { all, people }; }
  // how many squads a side has
  get open() {
    let open = Math.ceil(this.battle.size / 2 / SQUAD);
    for (const p of this.game.players.values()) {
      if (!p.bot && p.squad !== undefined) open = Math.max(open, p.squad + 1);
    }
    return Math.min(MOST, open);
  }
  // someone new: always among people, into their oldest squad with room; none has, and a new one begins on the side with most of them. A side of nothing but people is fine.
  // Without bots there would be nobody to fight, so then the side with fewer people comes first
  // was: what he had when he left this battle, if he did: the same side again unless it is full of people, and the same squad if it has room
  enlist(p, was = null) {
    const sides = [1, 2];
    const begun = sides.flatMap((team) => this.sizes(team).people.map((n, squad) => ({
      team, squad, n, since: Math.min(...[...this.members({ team, squad })].filter((q) => !q.bot).map((q) => q.since)),
    }))).filter((q) => q.n);
    const people = (team) => begun.reduce((n, q) => n + (q.team === team ? q.n : 0), 0);
    const { bots } = this.game.commander, less = (team) => people(team) - people(other(team)), free = sides.filter((team) => people(team) < Math.ceil(this.battle.size / 2)), open = bots || was ? free : free.filter((team) => less(team) <= 0 || free.length === 1);
    const room = begun.filter((q) => open.includes(q.team) && q.n < SQUAD).sort((a, b) => a.since - b.since)[0];
    p.since = this.game.tick;
    if (was && open.includes(was.team)) {
      const mates = this.sizes(was.team).people;
      p.team = was.team;
      p.squad = mates[was.squad] < SQUAD ? was.squad : Math.max(0, mates.findIndex((n) => n < SQUAD));
      return;
    }
    if (room) { p.team = room.team; p.squad = room.squad; return; }
    const { tickets } = this.battle;
    const a = (bots ? less(2) : less(1)) || (this.battle.push ? 0 : tickets[1] - tickets[2]);
    p.team = open.length === 1 ? open[0] : a ? (a < 0 ? 1 : 2) : this.battle.luck() < 0.5 ? 1 : 2;   // (the first one here, or all even: the side that is behind, else by chance)
    p.squad = Math.max(0, this.sizes(p.team).people.indexOf(0));
  }
  // p would rather be in another squad of his side. Whoever asks first has the last place. A bot there gives way and takes the place he
  // leaves, so every squad stays as large; nothing else about him changes. He is its newest, so he leads only where there were bots alone
  change(p, k) {
    const { all, people } = this.sizes(p.team), now = this.game.tick; if (!p.team || p.bot || !(k < this.open) || k === p.squad || people[k] >= SQUAD || this.wait(p) || now - (p.changed ?? -99) < 20) return false;
    if (all[k] >= SQUAD) { let best = null, most = -1; for (const q of this.members({ team: p.team, squad: k })) { const v = !q.bot ? -1 : (q.s.dead ? 4 : 0) + (q.s.ride ? 0 : 2) + (q.s.hp > 0 ? 1 : 0); if (v > most) { most = v; best = q; } } if (!best) return false; best.squad = p.squad; best.bot.with = null; }
    const was = this.key(p); if (people[p.squad] <= 1) this.orders.delete(was); this.ideas.set(was, this.ideasOf(p).filter((o) => o.by !== p.id)); p.squad = k; p.since = p.changed = now; if (p.dropAt !== undefined) p.settled = now + SETTLE * TICK_RATE; return true;   // (the last person out takes the squad's flag with him; otherwise it stands until the next leader picks another)
  }
  // p would rather be on the other side (team 1 or 2), or anywhere (0, only before he has dropped in). A bot gives way there and another
  // takes his place here (`fill`), so the sides stay as large; his score is his to keep. He may go where he
  // likes, however many people are there already, as long as there is a place; without bots only if the people stay even. Gives [why not (SIDE), and two numbers for the text; DONE: his side, and 1 if he was taken out of the field]
  cross(p, team) {
    const { battle, game } = this, now = game.tick, s = p.s, out = !p.alive || s.dead, fresh = p.dropAt === undefined; if (!p.team || p.bot || !(team <= 2) || (!team && !fresh)) return [SIDE.DONE, p.team, 0];
    if (battle.winner) return [SIDE.OVER, 0, 0]; if (team === p.team) return [SIDE.DONE, team, 0];
    if (!out && (s.hp <= 0 || s.air || now - p.hurtAt <= CALM)) return [SIDE.FIGHT, 0, 0];
    if (team) {
      const others = [...game.players.values()].filter((q) => q !== p && q.team && !q.bot && !q.target), there = others.filter((q) => q.team === team).length + 1;
      if (!fresh && now < (p.sided ?? 0)) return [SIDE.WAIT, Math.ceil((p.sided - now) / TICK_RATE), 0]; if (there > Math.ceil(battle.size / 2)) return [SIDE.FULL, 0, 0];
      if (!game.commander.bots && there * 2 - others.length - 1 > 1) return [SIDE.UNEVEN, there, others.length + 1 - there];
    }
    if (this.sizes(p.team).people[p.squad] <= 1) this.orders.delete(this.key(p)); this.ideas.set(this.key(p), this.ideasOf(p).filter((o) => o.by !== p.id));
    const was = p.team; game.garage.out(p); s.man = 0; p.alive = false; p.felledBy = null; p.team = 0; p.squad = undefined;
    if (team) { p.team = team; p.since = now; const { people } = this.sizes(team), k = people.findIndex((n) => n > 0 && n < SQUAD); p.squad = k >= 0 ? k : Math.max(0, people.indexOf(0)); if (!fresh) p.sided = now + AGAIN * TICK_RATE; } else this.enlist(p);
    s.team = p.team; if (p.team !== was) { battle.awake.delete(p); battle.fill(); } return [SIDE.DONE, p.team, 1];
  }
  // seconds until p can change again, or drop in beside a mate. Before he has dropped in at all there is nothing to wait for
  wait(p) { return Math.max(0, Math.ceil(((p.settled ?? 0) - this.game.tick) / TICK_RATE)); }
  // where a new bot goes: the first squad with room
  place(team) { const { all } = this.sizes(team), k = all.findIndex((n) => n < SQUAD); return k < 0 ? MOST - 1 : k; }
  // the leader picks a flag; the same again: as they see fit
  order(p, flag) { if (this.lead(p) !== p || !inPlay(this.battle, this.battle.flags[flag])) return; const k = this.key(p), was = this.orders.get(k), f = this.battle.flags[flag]; if (was?.flag === flag) this.recall(k); else this.orders.set(k, { flag, held: f.owner === p.team, done: 0, from: this.game.tick + 2 * TICK_RATE, along: 0, ride: 0, left: Infinity }); this.battle.bots.squads.delete(k); this.ideas.delete(k); if (!this.orders.has(k)) return;
    this.tell(p, f.owner === p.team ? SAY.DEFEND : SAY.ATTACK, flag); this.later = this.later.filter((o) => this.key(o.by) !== this.key(p)); this.answer([...this.members(p)].filter((q) => q !== p && this.talks(q)), 0.7); }   // (one yes, to the latest order)
  // ---- what is said (SAYS in shared/squad.js) ----
  talks(q) { return !!q.bot && !this.battle.bots.still(q) && q.alive && !q.s.dead && q.s.hp > 0 && !q.s.air; }
  // one of these bots says yes in a moment
  answer(bots, after) { if (bots.length) this.later.push({ at: this.game.tick + Math.round((after + this.battle.luck() * 0.9) * TICK_RATE), by: bots[Math.floor(this.battle.luck() * bots.length)] }); }
  tell(p, kind, n = 255) { for (const q of this.members(p)) if (!q.bot) writeSaid(q.events.push(), kind, p.id, n); }
  // may p say something of this kind now? If so his wait begins; else the seconds left of it
  waits(p, kind) { const { turn, wait } = SAYS[kind], now = this.game.tick, till = (p.said ??= {})[turn] ?? 0; if (now < till) return Math.ceil((till - now) / TICK_RATE); p.said[turn] = now + wait * TICK_RATE; return 0; }
  ideasOf(p) { const now = this.game.tick; return (this.ideas.get(this.key(p)) || []).filter((o) => o.till > now && inPlay(this.battle, this.battle.flags[o.flag])); }
  // Pick from the server's view ray. The client supplies only a fallback flag.
  requestTarget(p) {
    const s = p.s, [x, y, z] = shoulder(s), { map } = this.game.current;
    const c = Math.cos(s.aimPitch), ax = Math.sin(s.aimYaw) * c, ay = Math.sin(s.aimPitch), az = Math.cos(s.aimYaw) * c;
    let best = null, nearest = Infinity;
    for (const q of this.game.players.values()) {
      const m = q.s;
      if (p === q || !q.alive || q.team !== p.team || q.target || m.dead || !m.hp || m.air) continue;
      const car = m.ride ? map.cars?.[m.ride - 1] : null;
      if (m.ride && (!car || car.hp <= 0 || car.doom || car.seats[0] !== q.id)) continue;
      const tool = classOf(m).tool;
      const kind = car ? SAY.RIDE : tool === MEDPACK ? SAY.MEDIC : tool === AMMO ? SAY.AMMO : 0;
      if (!kind) continue;
      const at = car || m, wide = WIDE[car?.kind || 0], h = car ? 0.4 : m.prone ? 0.4 : m.crouch ? 0.9 : 1.25;
      const dx = at.x - x, dy = at.y + h - y, dz = at.z - z, along = dx*ax + dy*ay + dz*az;
      if (along <= 0 || along >= nearest || along > (car ? CALLS[car.kind || 0] : 50)) continue;
      if (Math.hypot(dx - along*ax, dy - along*ay, dz - along*az) > (car ? wide : 0.85) + along * 0.014) continue;
      const hit = meet(map, x, y, z, at.x, at.y + h, at.z, true);
      if (hit && (!car || (hit.car !== car && hit.of !== car))) continue;
      nearest = along;
      best = { q, kind };
    }
    return best;
  }
  // p says something to his squad: what he asked for (SAY), and the flag it is about
  say(p, what, flag = 255) {
    if (!p.team || p.squad === undefined || !p.alive || p.s.dead) return; const lead = this.lead(p), f = inPlay(this.battle, this.battle.flags[flag]) ? this.battle.flags[flag] : null, set = this.ordered(p), ideas = this.ideasOf(p);
    const now = this.game.tick, reply = kind => writeSaid(p.events.push(), kind, p.id, 255);
    if (what === SAY.LIGHT) {
      if (now < p.lightUntil) return;
      p.lightUntil = now + 6;
      if (p.s.lightBroken) return reply(SAY.BROKEN);
      p.s.lightOff = !p.s.lightOff;
      this.syncStealth();
      if (p.s.lightOff) return this.tell(p,SAY.OFF);
      return reply(SAY.AUTO);
    }
    if (what === SAY.SPOT) {
      if (!p.s.hp || p.s.ride || p.s.air || !p.s.aim || p.s.weapon !== RECON || now < p.spotUntil) return;
      p.spotUntil = now + TICK_RATE / 2;
      return reply(this.battle.spotting.mark(p) ? SAY.SPOTTED : SAY.MISS);
    }
    if (what === SAY.CONTEXT) {
      if (now < p.requestUntil) return;
      p.requestUntil = now + 12;
      const target = p.s.hp && !p.s.ride && !p.s.air && this.requestTarget(p);
      if (target) {
        const { q, kind } = target;
        p.requestUntil = now + 2 * TICK_RATE;
        if (q.bot) {
          if (q.bot.request || (!q.s.ride && !q.s.packs)) return reply(SAY.BUSY);
          const lift = q.s.ride ? this.battle.bots.motor.crews.lift(q, p) : { wait: 12 }; if (!lift) return reply(SAY.BUSY);   // (no place in it, or nowhere to land)
          q.bot.request = { caller: p, ride: q.s.ride, kit: q.s.kit, spot: lift.spot, until: now + lift.wait * TICK_RATE };
        } else writeSaid(q.events.push(), kind, p.id, q.id);
        return writeSaid(p.events.push(), kind, p.id, q.id);
      }
      if (!f) return reply(SAY.HELP);
      what = SAY.POINT;
    }
    if (what === SAY.POINT) {
      if (!f) return; if (lead === p) { if (!this.waits(p, SAY.ATTACK)) this.order(p, flag); return; } if (set === flag) return this.say(p, SAY.YES);   // (it is where they go already)
      const kind = f.owner === p.team ? SAY.TRY_DEFEND : SAY.TRY_ATTACK, wait = this.waits(p, kind); if (wait) { if (!p.bot) writeSaid(p.events.push(), SAY.WAIT, p.id, wait); return; }
      this.ideas.set(this.key(p), [...ideas.filter((o) => o.by !== p.id && o.flag !== flag), { by: p.id, flag, till: this.game.tick + SAYS[kind].lasts * TICK_RATE }]); this.tell(p, kind, flag); if (lead?.bot) this.answer([lead], 1.5); return;
    }
    if (!SAYS[what]?.ask || this.waits(p, what)) return; const last = ideas[ideas.length - 1];
    if (lead === p && last && what === SAY.YES && last.flag !== set) return this.order(p, last.flag);   // (the leader's yes makes the latest suggestion the order)
    if (lead === p && what === SAY.NO) { this.ideas.delete(this.key(p)); if (last) this.quiet.set(this.key(p), this.game.tick + 180 * TICK_RATE); } this.tell(p, what, last?.flag ?? (set < 0 ? 255 : set));
  }
  // now and then a bot has an idea, where a person leads and has picked nothing: one of our flags is being taken, or he is nowhere near any
  think(now) {
    const seen = new Set(); for (const p of this.game.players.values()) {
      if (p.bot || !p.team || p.squad === undefined) continue; const k = this.key(p); if (seen.has(k)) continue; seen.add(k); if (!this.quiet.has(k)) this.quiet.set(k, now + (60 + this.battle.luck() * 60) * TICK_RATE); if (now < this.quiet.get(k)) continue; const lead = this.lead(p); if (!lead || lead.bot || !lead.alive || lead.s.dead || lead.s.air || this.ordered(p) >= 0 || this.ideasOf(p).length) continue;
      if (this.idea(p, lead)) this.quiet.set(k, now + (90 + this.battle.luck() * 60) * TICK_RATE); else this.quiet.set(k, now + 5 * TICK_RATE);
    }
  }
  idea(p, lead) {
    const { flags } = this.battle, L = lead.s; let at = flags.findIndex((f) => inPlay(this.battle, f) && f.owner === p.team && f.here?.[other(p.team)] && !inZone(f, L)); if (at < 0 && !flags.some((f) => Math.hypot(f.x - L.x, f.z - L.z) < 90)) at = this.battle.bots.squads.get(this.key(p))?.flag ?? -1;
    const q = at >= 0 && [...this.members(p)].find((o) => o !== lead && this.talks(o)); if (q) this.say(q, SAY.POINT, at); return !!q;
  }
  // what the leader chose, or -1. A flag that was to be taken is done with a little after it is ours
  ordered(p) { return this.orders.get(this.key(p))?.flag ?? -1; }
  // Derive orders from living humans so a disconnect, death or squad change
  // cannot leave an old squad dark. Multiple callers release independently.
  syncStealth() {
    let mask = 0;
    for (const p of this.game.players.values()) {
      if (!p.bot && p.team && p.squad !== undefined && p.alive && !p.s.dead && p.s.lightOff)
        mask |= 1 << this.key(p);
    }
    for (const p of this.game.players.values()) {
      if (!p.bot || p.target) continue;
      const stealth = !!(mask & (1 << this.key(p)));
      const bot = p.bot;
      if (stealth !== !!bot.stealth) {
        bot.stealth = stealth;
        // Space out the replies within each squad. A reversal replaces the
        // old deadline, including when the bot hasn't reacted yet.
        let order = 0;
        for (const q of this.members(p)) if (q.bot && !q.target && q.id < p.id) order++;
        const jitter = ((p.id * 37 + this.game.tick * 13) % 17) / 100;
        bot.lightAt = this.game.tick + Math.round((.35 + order * .38 + jitter) * TICK_RATE);
      }
      if (bot.lightAt !== undefined && this.game.tick >= bot.lightAt) {
        p.s.lightOff = stealth;
        if (!stealth) delete bot.lightAt;
      }
    }
  }
  update(now) {
    this.syncStealth();
    if (this.later.length) { const due = this.later.filter((o) => o.at <= now); if (due.length) { this.later = this.later.filter((o) => o.at > now); for (const o of due) if (this.game.players.get(o.by.id) === o.by && this.talks(o.by) && (this.ordered(o.by) >= 0 || this.ideasOf(o.by).length)) this.say(o.by, SAY.YES); } }
    for (const q of this.homes.values()) if (q.sum) { const { value, done } = q.sum.next(); if (done) { q.field = value; q.sum = null; } break; }
    if (now % 30) return; this.think(now); for (const [k, o] of this.orders) { const team = k >> 3, f = this.battle.flags[o.flag], people = [...this.game.players.values()].some((q) => !q.bot && q.team === team && q.squad === k % MOST); if (!people) { this.orders.delete(k); continue; } if (!inPlay(this.battle, f)) { this.recall(k); this.battle.bots.squads.delete(k); continue; } this.goes(o, this.lead({ team, squad: k % MOST }), now); if (o.held) continue; const ours = f.owner === team && Math.abs(f.hold) === 100 && !f.here?.[other(team)]; if (!ours) o.done = 0; else if ((o.done += 30) > 8 * TICK_RATE) {
      for (const q of this.game.players.values()) {
        if (q.service && q.team === team && this.key(q) === k && q.alive && !q.s.dead && inZone(this.battle.places[o.flag], q.s))
          track(q, 'classes', q.s.kit, 'orders');
      }
      this.recall(k); this.battle.bots.squads.delete(k); } }
  }
  // Bots on the leader's order go without him: { flag, first: the one in front, whom the others walk with }. null: p keeps by the
  // leader, since nothing is ordered, they haven't said yes yet, or he goes the same way and p is with him
  party(p) {
    const o = this.orders.get(this.key(p)), lead = o && this.guide(p), now = this.game.tick; if (!lead || !p.bot || now < o.from) return null; if (now < o.along && (p.s.ride ? p.s.ride === lead.s.ride : Math.hypot(p.s.x - lead.s.x, p.s.z - lead.s.z) < ALONG)) return null;
    let first = null; for (const q of this.members(p)) if (q !== lead && this.talks(q) && !q.s.ride && (!first || q.id < first.id)) first = q; return { flag: o.flag, first };
  }
  // does the leader go that way himself? On foot: he comes nearer to the flag; in a car: it has moved, or he got in, a moment ago
  goes(o, lead, now) {
    const s = lead?.s; if (!lead?.alive || s.dead || s.air || s.hp === 0) { o.along = 0; return; } const left = this.battle.ways[o.flag][this.battle.nav.at(s.x, s.z)] ?? Infinity, c = s.ride && this.game.current.map.cars?.[s.ride - 1];
    if (c ? s.ride !== o.ride || Math.hypot(c.vx, c.vz) > 2 : o.left - left > 0.5) o.along = now + (c ? 8 : 3) * TICK_RATE; o.ride = s.ride; if (Math.abs(o.left - left) > 0.5 || !(o.left < Infinity)) o.left = left;
  }
  // the order is done or taken back: they come back to the leader, however far they are
  recall(k) { this.orders.delete(k); for (const q of this.game.players.values()) if (q.bot && q.team * MOST + q.squad === k) q.bot.home = true; }
  // The way back to him from anywhere, or null: not known yet. That is a sum over the whole map (some 30 ms), so it is done in
  // slices (update), and again only when he is well away from where it leads; until then the one before holds
  wayHome(lead) { const { x, z } = lead.s, { nav } = this.battle, now = this.game.tick; let q = this.homes.get(lead.id); if (!q || q.nav !== nav || (!q.sum && Math.hypot(q.x - x, q.z - z) > 60 && now - q.at > 6 * TICK_RATE)) this.homes.set(lead.id, (q = { x, z, nav, at: now, field: q?.nav === nav ? q.field : null, sum: nav.flood(x, z, Infinity, SLICE) })); return q.field; }
  // how q is doing (MATE), for those who would drop in on him
  state(q) {
    const s = q.s, now = this.game.tick; if (!q.alive || s.dead) return MATE.DEAD; if (s.hp === 0) return MATE.DOWN; if (s.air) return MATE.AIR; if (s.ride) { const c = this.game.current.map.cars[s.ride - 1]; if (!c || c.hp < BURNS || !upright(c)) return MATE.WRECK; if (Math.min(now - q.hurtAt, now - (c.shotAt ?? -1e9)) < QUIET) return MATE.FIRE; return this.seat(c) < 0 ? MATE.RIDING : MATE.SEAT; } if (now - q.hurtAt < QUIET || now - (q.shotAt ?? -1e9) < QUIET) return MATE.FIRE;
    for (const e of this.game.players.values()) if (e.alive && !e.s.dead && e.s.hp > 0 && e.team && e.team !== q.team && e.s.air !== AIR.RIDE && Math.hypot(e.s.x - s.x, e.s.z - s.z) < CLEAR) return MATE.NEAR; return q.team !== this.battle.push?.side && inShut(this.game.current.map, s.x, s.z, 2) ? MATE.HELD : MATE.READY;
  }
  // the seat someone who drops in gets: the wheel only when no other is free
  seat(c, human = true) {
    if (c.doom) return -1;
    const order = c.kind === 3 ? c.seats.map((_,k)=>k).slice(CREW)
      : c.kind === 6 ? [2,3,4,5,6,7,8,9,1,0]
      : c.kind === 2 || c.kind === 4 ? [1,2,0] : c.kind ? [1,0] : [1,4,2,3,0];
    const free = order.find(k=>!c.seats[k]);
    if (free !== undefined) return free;
    if (!human) return -1;
    return order.find(k=>this.game.players.get(c.seats[k])?.bot) ?? -1;
  }
  beside(q,p) {
    const c = this.game.current.map.cars[q.s.ride-1], seat = this.seat(c,!p?.bot);
    return seat < 0 ? null : { x:c.x, z:c.z, seat:{ car:q.s.ride, seat } };
  }
  // A place behind q with him in plain view, or null: not where someone stands already, nor with someone in between unless
  // there is no other. Where he can't be seen from anywhere near (he is in a house), the nearest free place behind him all the same
  behind(q) {
    const { map } = this.game.current, s = q.s, y = s.y + (s.prone ? 0.4 : s.crouch ? 0.9 : 1.35), all = [...this.game.players.values()].filter((e) => e.alive && !e.s.dead && e !== q && Math.hypot(e.s.x - s.x, e.s.z - s.z) < 12); let second = null, blind = null; const hull = shipAt(map, s.x, s.z), deck = hull && !s.swim && s.y > hull.y + 0.4;
    for (const [r, wide] of PLACES) {
      const a = s.aimYaw + Math.PI - wide, x = s.x + Math.sin(a) * r, z = s.z + Math.cos(a) * r; if (deck || s.swim) { const at = deck ? this.onBoard(x, z, s) : this.afloat(x, z); if (!at || all.some((e) => Math.hypot(e.s.x - x, e.s.z - z) < 1.2)) continue; if (deck) { let free = true; for (let k = 0.5; k < r && free; k += 0.5) free = !!this.onBoard(s.x + (x - s.x) * k / r, s.z + (z - s.z) * k / r, s); if (!free) continue; } if (sees(map, x, at.y, z, s, y)) return at; blind ??= at; continue; }   // (on a ship only where one walks straight to him: else it may be the other side of a wall)
      const at = landing(map, x, z), h = heightAt(map, at.x, at.z); if (Math.hypot(at.x - x, at.z - z) > 0.05 || !this.battle.nav.open(x, z) || Math.abs(h - s.y) > 3 || all.some((e) => Math.hypot(e.s.x - x, e.s.z - z) < 1.2)) continue;
      if (!sees(map, x, h, z, s, y)) { blind ??= at; continue; } if (!all.some((e) => between(e.s, x, z, s))) return at; second ??= at;
    } return second || blind;
  }
  // a place on the same floor of a ship as s, or null; one in water deep enough to swim, or null
  onBoard(x, z, s) { const { map } = this.game.current, y = groundAt(map, x, z, s.y + 0.3); if (Math.abs(y - s.y) > 0.4) return null; const [u, v] = pushOut(map, x, z, y + 0.3, y + 1.8, 0.4); return Math.abs(u - x) + Math.abs(v - z) < 1e-3 ? { x, z, y: y + 0.1, indoors: true } : null; }
  afloat(x, z) { const { map } = this.game.current, w = waterAt(map, x, z); return w === null || w - heightAt(map, x, z) < 1.8 || shipAt(map, x, z) || !this.battle.nav.passes(x, z) ? null : { x, z, y: w - LINE, swims: true }; }
  // the way to the leader from round about him: worked out once for all of them, and again when he has moved on
  way(lead) { const k = this.battle.nav.at(lead.s.x, lead.s.z), now = this.game.tick; let q = this.ways.get(lead.id); if (!q || (q.k !== k && now - q.at > 20)) this.ways.set(lead.id, (q = { k, at: now, field: this.battle.nav.field(lead.s.x, lead.s.z, WAY) })); return q.field; }
  // where in the squad's order he walks: a place beside and behind the leader, as he goes: [ahead, left]
  slot(p, lead) { const n = [...this.members(p)].filter((q) => q !== lead).sort((a, b) => a.id - b.id).indexOf(p); return [[-2.5, 5], [-2.5, -5], [-7, 1.5]][n % 3]; }
  // what p is told of his squad
  told(p) { if (!p.team) return null; const lead = this.lead(p), k = this.ordered(p), auto = lead ? this.battle.bots.squads.get(this.key(p))?.flag ?? -1 : -1; return { no: p.squad + 1, lead: lead?.id || 0, flag: k >= 0 ? k : auto, picked: k >= 0, defend: k >= 0 && this.battle.flags[k].owner === p.team, ideas: this.ideasOf(p).reduce((m, o) => m | (o.flag < 16 ? 1 << o.flag : 0), 0), mates: [...this.members(p)].filter((q) => q !== p).slice(0, 7).map((q) => ({ id: q.id, hp: q.alive && !q.s.dead ? q.s.hp : 0, state: this.state(q) })), wait: this.wait(p), first: !!this.battle.push?.starts(p), open: this.open, side: this.side(p.team) }; }
  // everyone on a side and the squad they are in
  side(team) { const out = []; for (const q of this.game.players.values()) if (q.team === team && q.squad !== undefined) out.push({ id: q.id, squad: q.squad, bot: !!q.bot, lead: !q.bot && this.lead(q) === q }); return out; }
}
