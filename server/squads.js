// Who is in which squad (shared/squad.js), who leads it and which flag it goes for. People fill one squad after another,
// in turn on either side, in the places of its bots; nobody is moved after that. The one who has been in it longest leads.
import { MATE, SQUAD } from '../shared/squad.js';
import { AIR } from '../shared/sky.js';
import { other } from '../shared/battle.js';
import { TICK_RATE, landing } from '../shared/sim.js';
import { heightAt } from '../shared/terrain.js';

const MOST = 8, QUIET = 5 * TICK_RATE, CLEAR = 35, WAY = 130;   // squads on a side; ticks since he was hurt or shot at; metres to the nearest enemy; metres round the leader within which the others find their way to him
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
  // someone new: into the squad of people that has room and is oldest; none, and a new one begins on the side with fewer
  enlist(p) {
    const begun = [1, 2].flatMap((team) => this.sizes(team).people.map((n, squad) => ({ team, squad, n, since: Math.min(...[...this.members({ team, squad })].filter((q) => !q.bot).map((q) => q.since)) })).filter((q) => q.n)), room = begun.filter((q) => q.n < SQUAD).sort((a, b) => a.since - b.since)[0]; p.since = this.game.tick; if (room) { p.team = room.team; p.squad = room.squad; return; }
    const { tickets } = this.battle, n = (team) => begun.filter((q) => q.team === team).length, people = (team) => begun.reduce((s, q) => s + (q.team === team ? q.n : 0), 0), a = n(1) - n(2) || people(1) - people(2) || tickets[1] - tickets[2]; p.team = a <= 0 ? 1 : 2; p.squad = Math.max(0, this.sizes(p.team).people.indexOf(0));
  }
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
    const s = q.s, now = this.game.tick; if (!q.alive || s.dead) return MATE.DEAD; if (s.hp === 0) return MATE.DOWN; if (s.air) return MATE.AIR; if (s.ride) return MATE.RIDING; if (now - q.hurtAt < QUIET || now - (q.shotAt ?? -1e9) < QUIET) return MATE.FIRE;
    for (const e of this.game.players.values()) if (e.alive && !e.s.dead && e.s.hp > 0 && e.team && e.team !== q.team && e.s.air !== AIR.RIDE && Math.hypot(e.s.x - s.x, e.s.z - s.z) < CLEAR) return MATE.NEAR; return MATE.READY;
  }
  // a place behind q, out of his sight, or null
  behind(q) {
    const { map } = this.game.current, s = q.s; let best = null, most = -Infinity;
    for (let k = 0; k < 10; k++) { const a = s.aimYaw + Math.PI + (this.battle.luck() - 0.5) * 2.2, r = 3.5 + this.battle.luck() * 4, at = landing(map, s.x + Math.sin(a) * r, s.z + Math.cos(a) * r), l = Math.hypot(at.x - s.x, at.z - s.z); if (l > 12 || !this.battle.nav.open(at.x, at.z) || Math.abs(heightAt(map, at.x, at.z) - s.y) > 3) continue; let v = -l * 0.2; for (const e of this.game.players.values()) if (e.alive && !e.s.dead && Math.hypot(e.s.x - at.x, e.s.z - at.z) < 1.5) v -= 40; if (v > most) { most = v; best = at; } } return best;
  }
  // the way to the leader from round about him: worked out once for all of them, and again when he has moved on
  way(lead) { const k = this.battle.nav.at(lead.s.x, lead.s.z), now = this.game.tick; let q = this.ways.get(lead.id); if (!q || (q.k !== k && now - q.at > 20)) this.ways.set(lead.id, (q = { k, at: now, field: this.battle.nav.field(lead.s.x, lead.s.z, WAY) })); return q.field; }
  // where in the squad's order he walks: a place beside and behind the leader, as he goes: [ahead, left]
  slot(p, lead) { const n = [...this.members(p)].filter((q) => q !== lead).sort((a, b) => a.id - b.id).indexOf(p); return [[-2.5, 5], [-2.5, -5], [-7, 1.5]][n % 3]; }
  // what p is told of his squad
  told(p) { if (!p.team) return null; const lead = this.lead(p), k = this.ordered(p), auto = lead ? this.battle.bots.squads.get(this.key(p))?.flag ?? -1 : -1; return { no: p.squad + 1, lead: lead?.id || 0, flag: k >= 0 ? k : auto, picked: k >= 0, mates: [...this.members(p)].filter((q) => q !== p).slice(0, 7).map((q) => ({ id: q.id, hp: q.alive && !q.s.dead ? q.s.hp : 0, state: this.state(q) })) }; }
}
