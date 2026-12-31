// Breakthrough: one side attacks, the other holds. The flags lie in three sectors, taken one after another; what is taken stays
// taken. Only the attackers have tickets. After one round the sides change ends and jobs, on the same ground, and whoever got
// furthest has won. battle.js counts and lays out, this says when a sector falls and a round is over (PUSH in shared/battle.js).
import { PUSH, SIDES, other, sectorsOf } from '../shared/battle.js';
import { TICK_RATE } from '../shared/sim.js';

export class Push {
  // home: the base the attack always comes from, whoever has it
  constructor(battle, home) {
    this.battle = battle; this.home = home; this.round = 1; this.results = [null, null, null];
    this.of = sectorsOf(battle.places, home, battle.bases.find((b) => b !== home));
  }
  // a round begins: all flags are the defenders', the first sector is fought for
  lay() {
    const { battle } = this;
    this.side = battle.bases[0] === this.home ? 1 : 2; this.sector = 1; this.opens = PUSH.opens; this.turn = 0; this.late = 0; this.reach = 0; this.took = 0;
    battle.flags.forEach((f, i) => { f.sector = this.of[i]; this.give(f, other(this.side)); });
    battle.tickets = [0, 0, 0]; battle.tickets[this.side] = PUSH.tickets;
  }
  give(f, team) { f.owner = team; f.hold = team === 1 ? -100 : 100; }
  // where a defender is when a round begins: most at the first sector's flags, some at the next. Otherwise it falls before they are there
  post(team, luck) { if (team === this.side || this.sector > 1) return null; const list = this.battle.flags.filter((f) => f.sector === (luck < 0.65 ? 1 : 2)); return list[Math.floor(luck * 997) % list.length]; }
  // Is flag f one a squad of bots may be for? Where all is about a single flag one squad of the defenders in four waits at the next
  // sector, or all sixteen stand round it and nobody gets in
  serves(f, team, squad) { return f.sector === this.sector || (team !== this.side && squad % 4 === 3 && f.sector === this.sector + 1 && this.fought.length === 1); }
  // may this flag be taken now?
  open(f) { return f.sector === this.sector && !this.opens && !this.turn; }
  get fought() { return this.battle.flags.filter((f) => f.sector === this.sector); }
  update(now) {
    const { battle, side } = this, second = now % TICK_RATE === 0;
    if (this.turn) { if (second && --this.turn <= 0) battle.swap(); return; }
    this.took++;
    if (this.opens) { if (second) this.opens--; return; }
    const list = this.fought, way = side === 1 ? -1 : 1, share = list.reduce((n, f) => n + (f.hold * way + 100) / 200, 0) / list.length;
    this.reach = Math.max(this.reach, Math.round((this.sector - 1 + share * 0.99) * 80));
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
    this.reach = this.sector * 80; this.late = 0; if (this.sector === 3) return this.over();
    this.sector++; this.opens = PUSH.opens; battle.tickets[side] += PUSH.gain;
  }
  over() {
    const { battle, side } = this; this.late = 0; this.results[side] = { reach: this.reach, tickets: battle.tickets[side], took: this.took };
    battle.game.log(`[game] round ${this.round}: ${SIDES[side]} got ${(this.reach / 80).toFixed(2)} sectors far in ${Math.round(this.took / TICK_RATE)} s`);
    if (this.round === 1) { this.turn = PUSH.turn; return; }
    const [, a, b] = this.results; battle.end((a.reach - b.reach || a.tickets - b.tickets || b.took - a.took) >= 0 ? 1 : 2);
  }
}
