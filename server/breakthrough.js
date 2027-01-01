// Breakthrough: one side attacks, the other holds. The flags lie in three sectors, after the attackers' own base if it is a military one (its HQ flag), taken one after another; what is taken stays
// taken. Only the attackers have tickets. After one round the sides change ends and jobs, on the same ground, and whoever got
// furthest has won. battle.js counts and lays out, this says when a sector falls and a round is over (PUSH in shared/battle.js).
import { PUSH, REACH, SIDES, decides, other, sectorsIn, sectorsOf, waveOf, parksOf } from '../shared/battle.js';
import { TICK_RATE } from '../shared/sim.js';
import { shutOf } from '../shared/fort.js';
import { planeAt } from '../shared/plane.js';

export class Push {
  // home: the base the attack always comes from, whoever has it
  constructor(battle, home) {
    this.battle = battle; this.home = home; this.round = 1; this.results = [null, null, null];
    this.hq = !!battle.places.at(-1).hq; this.of = sectorsOf(battle.places, home, battle.bases.find((b) => b !== home));
  }
  // a round begins: all flags are the defenders', the first sector is fought for
  lay() {
    const { battle } = this;
    this.began = battle.game.tick; this.side = battle.bases[0] === this.home ? 1 : 2; this.sector = 1; this.opens = PUSH.lands; this.turn = 0; this.late = 0; this.reach = 0; this.took = 0;
    battle.flags.forEach((f, i) => { f.sector = this.of[i]; this.give(f, other(this.side)); });
    battle.tickets = [0, 0, 0]; battle.tickets[this.side] = PUSH.tickets;
    const { map } = battle.game.current, now = { push: this, bases: battle.bases, flags: battle.flags }; this.last = sectorsIn(now); this.part = REACH / this.last; map.wave = waveOf(now, this.began); map.shut = shutOf(map, now);
  }
  give(f, team) { f.owner = team; f.hold = team === 1 ? -100 : 100; }
  // Does p begin the round in the plane? The attackers do, once, as long as it is on its first way over. One squad in four of bots
  // starts at the base, for the vehicles there
  flies(p) {
    const { battle } = this, { game } = battle; if (p.team !== this.side || this.hq || this.sector > 1 || this.turn || battle.awake.has(p)) return false; if (p.bot && p.squad % 4 === 3 && [...battle.squads.members(p)].every((q) => q.bot)) return false;
    const P = planeAt(game.tick, game.current.map.half, game.current.map.wave); if (P.k || P.left < 6) return false; battle.awake.add(p); return true;
  }
  // A ship's deck is small and has no cover: every other squad of the defenders' bots waits at the next sector instead, or nobody gets down on it alive
  ashore(p) { return !!this.battle.places.at(-1).deck && !!p.bot && p.squad % 2 === 1 && [...this.battle.squads.members(p)].every((q) => q.bot); }
  // The first flag ashore after a ship is taken by whoever comes over the water, a few at a time: half of the defenders' bots wait at the next sector meanwhile (the owner found it too hard)
  back(p) { return this.hq && this.sector === 2 && p.team !== this.side && this.ashore(p); }
  // still at the start of a round fought for the base: the defenders begin there, whatever place they asked for
  gathers(p) { return this.hq && this.sector === 1 && this.opens > 0 && !!p && p.team !== this.side && !this.ashore(p); }
  // A person who defends and hasn't been in this round yet: they always start in the base that is attacked, and are given nothing else to choose, also when the fight there is on
  starts(p) { return this.hq && this.sector === 1 && !this.turn && !!p && !p.bot && p.team !== this.side && !this.battle.awake.has(p); }
  // where a defender is when a round begins: most at the first sector's flags, some at the next. Otherwise it falls before they are there
  post(p, luck) { const { team } = p; if (team === this.side || this.sector > 1 || (this.hq && !this.opens && !this.starts(p))) return null; const list = this.battle.flags.filter((f) => f.sector === (this.ashore(p) ? 2 : this.hq || !p.bot || luck < 0.8 ? 1 : 2)); return list[Math.floor(luck * 997) % list.length]; }
  // Is flag f one a squad of bots may be for? Where all is about a single flag one squad of the defenders in four waits at the next
  // sector, or all sixteen stand round it and nobody gets in
  serves(f, p) { const { team, squad } = p; if (this.sector === 1 && team !== this.side && this.ashore(p)) return f.sector === 2; if (this.back(p)) return f.sector === 3; return f.sector === this.sector || (team !== this.side && squad % 4 === 3 && f.sector === this.sector + 1 && this.fought.length === 1 && !this.fought[0].hq); }
  // may this flag be taken now?
  open(f) { return f.sector === this.sector && !this.opens && !this.turn; }
  get fought() { return this.battle.flags.filter((f) => f.sector === this.sector); }
  update(now) {
    const { battle, side } = this, second = now % TICK_RATE === 0;
    if (this.turn) { if (second && --this.turn <= 0) battle.swap(); return; }
    this.took++;
    if (this.opens) { if (second) this.opens--; return; }
    const list = this.fought, way = side === 1 ? -1 : 1, share = list.reduce((n, f) => n + (f.hold * way + 100) / 200, 0) / list.length;
    this.reach = Math.max(this.reach, Math.round((this.sector - 1 + share * 0.99) * this.part));
    if (list.every((f) => f.owner === side)) return this.fall();
    if (battle.tickets[side]) { this.late = 0; return; }
    // out of tickets: over, unless they are at a flag that isn't theirs yet, and even then not for ever
    if (list.some((f) => f.owner !== side && f.here?.[side]) && this.late < PUSH.late * TICK_RATE) { this.late++; return; }
    this.over();
  }
  // the sector is theirs for good, and the fight moves on
  fall() {
    const { battle, side } = this; for (const f of this.fought) this.give(f, side);
    battle.game.log(`[game] ${SIDES[side]} took sector ${this.sector}, ${battle.tickets[side]} tickets left, ${Math.round(this.took / TICK_RATE)} s`);
    this.reach = Math.round(this.sector * this.part); this.late = 0; if (this.sector === this.last) return this.over();
    this.sector++; if (this.sector === parksOf(battle) + 1) battle.forward(side); const { map } = battle.game.current; if (map.shut) { map.shut = null; battle.game.guns?.sides(); battle.game.packs.sides(); } this.opens = PUSH.opens; battle.tickets[side] += !this.hq ? PUSH.gain : this.sector === 2 && this.battle.places.at(-1).deck ? PUSH.beach : PUSH.after;
  }
  // both rounds for the careers, by side: how far (of REACH), the tickets left, the seconds
  told() { return this.results.slice(1).map((r) => r && { reach: r.reach, tickets: r.tickets, secs: Math.round(r.took / TICK_RATE) }); }
  over() {
    const { battle, side } = this; this.late = 0; this.results[side] = { reach: this.reach, tickets: battle.tickets[side], took: this.took };
    battle.game.log(`[game] round ${this.round}: ${SIDES[side]} got ${(this.reach / this.part).toFixed(2)} sectors far in ${Math.round(this.took / TICK_RATE)} s`);
    if (this.round === 1) { this.turn = PUSH.turn; return; }
    const [, a, b] = this.results; battle.end(decides(a, b).winner);
  }
}
