// Who is in which squad (shared/squad.js), who leads it and which flag it goes for. People fill one squad after another,
// in turn on either side, in the places of its bots; only they themselves can change that (change). The one who has been in it longest leads.
import { MATE, SETTLE, SQUAD } from '../shared/squad.js';
import { AIR } from '../shared/sky.js';
import { other } from '../shared/battle.js';
import { TICK_RATE, landing } from '../shared/sim.js';
import { meet } from '../shared/bullets.js';
import { heightAt } from '../shared/terrain.js';
import { SEATS, upright } from '../shared/car.js';
import { BURNS } from './garage.js';

// The places tried beside a mate, best first: [metres behind him, how far round from straight behind (radians, + on his left)].
// Just left of straight behind him he stands clear of the newcomer's own back; wider, and at last all round, where that is taken
const PLACES = []; for (const wide of [0.18, 0, -0.18, 0.4, -0.4, 0.7, -0.7, 1.1, -1.1, 1.6, -1.6, 2.2, -2.2, 2.8, -2.8]) for (const r of [4.5, 5, 4, 6, 3.4, 7.5, 9.5]) PLACES.push([r, wide]); PLACES.sort((a, b) => cost(a) - cost(b)); function cost([r, w]) { return Math.abs(r - 4.5) * 0.12 + Math.abs(w - 0.18); }
const MOST = 8, QUIET = 5 * TICK_RATE, CLEAR = 35, WAY = 130;   // squads on a side; ticks since he was hurt or shot at; metres to the nearest enemy; metres round the leader within which the others find their way to him
// from his eyes, and from the shoulder the view goes over, turned to him as he will be (facing in shared/battle.js)
function sees(map, x, h, z, s, y) { const l = Math.hypot(s.x - x, s.z - z), rx = -(s.z - z) / l * 0.42, rz = (s.x - x) / l * 0.42; return !meet(map, x, h + 1.58, z, s.x, y, s.z) && !meet(map, x + rx, h + 1.58, z + rz, s.x, y, s.z); }
const between = (e, x, z, s) => { const dx = s.x - x, dz = s.z - z, l = Math.hypot(dx, dz), t = ((e.x - x) * dx + (e.z - z) * dz) / l; return t > 0 && t < l && Math.abs((e.x - x) * dz - (e.z - z) * dx) / l < 0.7; };
export class Squads {
  constructor(game, battle) { this.game = game; this.battle = battle; this.fresh(); }
  fresh() { this.orders = new Map(); this.ways = new Map(); }
  key(p) { return p.team * MOST + p.squad; }
  *members(p) { for (const q of this.game.players.values()) if (q.team === p.team && q.squad === p.squad) yield q; }
  mates(p, q) { return !!p && !!q && p !== q && p.team > 0 && p.team === q.team && p.squad === q.squad; }
  // the person who leads p's squad, or null: only bots in it
  lead(p) { let best = null; for (const q of this.members(p)) if (!q.bot && (!best || q.since < best.since || (q.since === best.since && q.id < best.id))) best = q; return best; }
  // how many are in each squad of a side: all, and people
  sizes(team) { const all = new Array(MOST).fill(0), people = new Array(MOST).fill(0); for (const q of this.game.players.values()) if (q.team === team && q.squad !== undefined) { all[q.squad]++; if (!q.bot) people[q.squad]++; } return { all, people }; }
  // how many squads a side has
  get open() { return Math.min(MOST, Math.ceil(this.battle.size / 2 / SQUAD)); }
  // someone new: into the squad of people that has room and is oldest, unless its side is already a squad of people ahead; none, and a new one begins on the side with fewer
  enlist(p) {
    const begun = [1, 2].flatMap((team) => this.sizes(team).people.map((n, squad) => ({ team, squad, n, since: Math.min(...[...this.members({ team, squad })].filter((q) => !q.bot).map((q) => q.since)) })).filter((q) => q.n)), people = (team) => begun.reduce((s, q) => s + (q.team === team ? q.n : 0), 0), room = begun.filter((q) => q.n < SQUAD && people(q.team) - people(other(q.team)) < SQUAD).sort((a, b) => a.since - b.since)[0]; p.since = this.game.tick; if (room) { p.team = room.team; p.squad = room.squad; return; }
    const { tickets } = this.battle, a = people(1) - people(2) || tickets[1] - tickets[2]; p.team = a <= 0 ? 1 : 2; p.squad = Math.max(0, this.sizes(p.team).people.indexOf(0));
  }
  // p would rather be in another squad of his side. Whoever asks first has the last place. A bot there gives way and takes the place he
  // leaves, so every squad stays as large; nothing else about him changes. He is its newest, so he leads only where there were bots alone
  change(p, k) {
    const { all, people } = this.sizes(p.team), now = this.game.tick; if (!p.team || p.bot || !(k < this.open) || k === p.squad || people[k] >= SQUAD || this.wait(p) || now - (p.changed ?? -99) < 20) return false;
    if (all[k] >= SQUAD) { let best = null, most = -1; for (const q of this.members({ team: p.team, squad: k })) { const v = !q.bot ? -1 : (q.s.dead ? 4 : 0) + (q.s.ride ? 0 : 2) + (q.s.hp > 0 ? 1 : 0); if (v > most) { most = v; best = q; } } if (!best) return false; best.squad = p.squad; best.bot.with = null; }
    const was = this.key(p); if (people[p.squad] <= 1) this.orders.delete(was); p.squad = k; p.since = p.changed = now; if (p.dropAt !== undefined) p.settled = now + SETTLE * TICK_RATE; return true;   // (the last person out takes the squad's flag with him; otherwise it stands until the next leader picks another)
  }
  // seconds until p can change again, or drop in beside a mate. Before he has dropped in at all there is nothing to wait for
  wait(p) { return Math.max(0, Math.ceil(((p.settled ?? 0) - this.game.tick) / TICK_RATE)); }
  // where a new bot goes: the first squad with room
  place(team) { const { all } = this.sizes(team), k = all.findIndex((n) => n < SQUAD); return k < 0 ? MOST - 1 : k; }
  // the leader picks a flag; the same again: as they see fit
  order(p, flag) { if (this.lead(p) !== p || !this.battle.flags[flag]) return; const k = this.key(p), was = this.orders.get(k), f = this.battle.flags[flag]; if (was?.flag === flag) this.orders.delete(k); else this.orders.set(k, { flag, held: f.owner === p.team, done: 0 }); this.battle.bots.squads.delete(k); }
  // what the leader chose, or -1. A flag that was to be taken is done with a little after it is ours
  ordered(p) { return this.orders.get(this.key(p))?.flag ?? -1; }
  update(now) {
    if (now % 30) return; for (const [k, o] of this.orders) { const team = k >> 3, f = this.battle.flags[o.flag], people = [...this.game.players.values()].some((q) => !q.bot && q.team === team && q.squad === k % MOST); if (!people) { this.orders.delete(k); continue; } if (o.held) continue; const ours = f.owner === team && Math.abs(f.hold) === 100 && !f.here?.[other(team)]; if (!ours) o.done = 0; else if ((o.done += 30) > 8 * TICK_RATE) { this.orders.delete(k); this.battle.bots.squads.delete(k); } }
  }
  // how q is doing (MATE), for those who would drop in on him
  state(q) {
    const s = q.s, now = this.game.tick; if (!q.alive || s.dead) return MATE.DEAD; if (s.hp === 0) return MATE.DOWN; if (s.air) return MATE.AIR; if (s.ride) { const c = this.game.current.map.cars[s.ride - 1]; if (!c || c.hp < BURNS || !upright(c)) return MATE.WRECK; if (Math.min(now - q.hurtAt, now - (c.shotAt ?? -1e9)) < QUIET) return MATE.FIRE; return this.seat(c) < 0 ? MATE.RIDING : MATE.SEAT; } if (now - q.hurtAt < QUIET || now - (q.shotAt ?? -1e9) < QUIET) return MATE.FIRE;
    for (const e of this.game.players.values()) if (e.alive && !e.s.dead && e.s.hp > 0 && e.team && e.team !== q.team && e.s.air !== AIR.RIDE && Math.hypot(e.s.x - s.x, e.s.z - s.z) < CLEAR) return MATE.NEAR; return MATE.READY;
  }
  // the seat someone who drops in gets: the wheel only when no other is free
  seat(c) { return [1, 4, 2, 3, 0].find((k) => k < SEATS.length && !c.seats[k]) ?? -1; }
  beside(q) { const c = this.game.current.map.cars[q.s.ride - 1]; return { x: c.x, z: c.z, seat: { car: q.s.ride, seat: this.seat(c) } }; }
  // A place behind q with him in plain view, or null: not where someone stands already, nor with someone in between unless
  // there is no other. Where he can't be seen from anywhere near (he is in a house), the nearest free place behind him all the same
  behind(q) {
    const { map } = this.game.current, s = q.s, y = s.y + (s.prone ? 0.4 : s.crouch ? 0.9 : 1.35), all = [...this.game.players.values()].filter((e) => e.alive && !e.s.dead && e !== q && Math.hypot(e.s.x - s.x, e.s.z - s.z) < 12); let second = null, blind = null;
    for (const [r, wide] of PLACES) {
      const a = s.aimYaw + Math.PI - wide, x = s.x + Math.sin(a) * r, z = s.z + Math.cos(a) * r, at = landing(map, x, z), h = heightAt(map, at.x, at.z); if (Math.hypot(at.x - x, at.z - z) > 0.05 || !this.battle.nav.open(x, z) || Math.abs(h - s.y) > 3 || all.some((e) => Math.hypot(e.s.x - x, e.s.z - z) < 1.2)) continue;
      if (!sees(map, x, h, z, s, y)) { blind ??= at; continue; } if (!all.some((e) => between(e.s, x, z, s))) return at; second ??= at;
    } return second || blind;
  }
  // the way to the leader from round about him: worked out once for all of them, and again when he has moved on
  way(lead) { const k = this.battle.nav.at(lead.s.x, lead.s.z), now = this.game.tick; let q = this.ways.get(lead.id); if (!q || (q.k !== k && now - q.at > 20)) this.ways.set(lead.id, (q = { k, at: now, field: this.battle.nav.field(lead.s.x, lead.s.z, WAY) })); return q.field; }
  // where in the squad's order he walks: a place beside and behind the leader, as he goes: [ahead, left]
  slot(p, lead) { const n = [...this.members(p)].filter((q) => q !== lead).sort((a, b) => a.id - b.id).indexOf(p); return [[-2.5, 5], [-2.5, -5], [-7, 1.5]][n % 3]; }
  // what p is told of his squad
  told(p) { if (!p.team) return null; const lead = this.lead(p), k = this.ordered(p), auto = lead ? this.battle.bots.squads.get(this.key(p))?.flag ?? -1 : -1; return { no: p.squad + 1, lead: lead?.id || 0, flag: k >= 0 ? k : auto, picked: k >= 0, mates: [...this.members(p)].filter((q) => q !== p).slice(0, 7).map((q) => ({ id: q.id, hp: q.alive && !q.s.dead ? q.s.hp : 0, state: this.state(q) })), wait: this.wait(p), open: this.open, side: this.side(p.team) }; }
  // everyone on a side and the squad they are in
  side(team) { const out = []; for (const q of this.game.players.values()) if (q.team === team && q.squad !== undefined) out.push({ id: q.id, squad: q.squad, bot: !!q.bot, lead: !q.bot && this.lead(q) === q }); return out; }
}
