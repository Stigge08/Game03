// The voices on the radio: what is said, by whom, and in which order. The command tells how the battle goes; each mate
// has a voice of their own, always the same one. One speaks at a time, the most important first, and nobody passes on
// old news. The files are recorded sounds (recorded.js, the pack `radio`), named <voice>_<line>, with _a to _e for the
// flag; where one is missing hear() says so, and the caller plays the tones made in code. Nothing here touches the page.
import { letter } from '../../shared/battle.js';

export const COMMAND = 'command', MATES = ['fenrir', 'onyx', 'george'], voiceOf = (id) => MATES[id % MATES.length];
// line: how much it matters. A new thing to say is a line here and one in the pack
export const LINES = {
  won: 6, defeat: 6, begins: 5, losing: 4, lost: 4, tickets: 4, taken: 3,   // the command
  base_lost: 5, base_low: 4, heli_fuel_lost: 4, vehicle_fuel_lost: 4, base_half: 3, base_attack: 3, heli_fuel_back: 2, vehicle_fuel_back: 2,   // the command, of the home base (home)
  sector_taken: 5, sector_lost: 5, round_attack: 5, round_defend: 5, round_over: 5, last_chance: 4, last_stand: 4,   // the command, in Breakthrough
  attack: 3, defend: 3, try_attack: 2, try_defend: 2, yes: 1, no: 1,        // the squad (SAYS in shared/squad.js)
};
const HOME = ['base_attack', 'base_half', 'base_low', 'base_lost', 'heli_fuel_lost', 'heli_fuel_back', 'vehicle_fuel_lost', 'vehicle_fuel_back'], KEEPS = 12, QUIET = 60, SETTLES = 5;   // KEEPS: s for which news of the home base may wait its turn; QUIET: s without a hit before the next attack on it is news; SETTLES: s after a battle begins in which all is only noted
export const SPOKEN = { command: ['won', 'defeat', 'begins', 'tickets', ...HOME], flags: ['taken', 'lost', 'losing'], squad: ['yes', 'no'], squadFlags: ['attack', 'defend', 'try_attack', 'try_defend'] }, LETTERS = 5;
// What the workbench is still to record: Breakthrough, and the HQ flag in its attackers' base (`hq` in place of a flag's letter). When the pack has them they move to SPOKEN
export const WANTED = [...['sector_taken', 'sector_lost', 'round_attack', 'round_defend', 'round_over', 'last_chance', 'last_stand', 'taken_hq', 'lost_hq', 'losing_hq'].map((l) => `${COMMAND}_${l}`), ...MATES.flatMap((v) => ['attack', 'defend', 'try_attack', 'try_defend'].map((l) => `${v}_${l}_hq`))];
const OLD = 3, AGAIN = 10, PAUSE = 0.25, LOW = 50, CALM = 5;   // s: news older than this isn't passed on; the same thing isn't said again within this; between two voices. LOW: tickets left. CALM: s a flag must be safe before the next attack on it is news
export const idOf = (voice, line, flag = -1, hq = -1) => `${voice}_${line}${flag >= 0 ? `_${flag === hq ? 'hq' : letter(flag).toLowerCase()}` : ''}`;
// every line there is, for the test and for hearing them all
export const everyLine = () => { const out = [], five = [...Array(LETTERS).keys()]; for (const l of SPOKEN.command) out.push(idOf(COMMAND, l)); for (const l of SPOKEN.flags) for (const f of five) out.push(idOf(COMMAND, l, f)); for (const v of MATES) { for (const l of SPOKEN.squadFlags) for (const f of five) out.push(idOf(v, l, f)); for (const l of SPOKEN.squad) out.push(idOf(v, l)); } return out; };

const ours = (b, team) => !b.push || b.push.side === team;   // (in Breakthrough only the attackers have tickets)
const few = (b) => (b.push ? 15 : LOW);   // (an attack has far fewer to begin with)
export class Radio {
  // has(id): how many wordings there are of it, 0 while voices are off; play(id, k, said): says it (k: which wording), gives about how
  // many seconds it takes (0: it can't be heard now), and tells said() exactly when it begins
  constructor(has, play) { this.has = has; this.play = play; this.queue = []; this.till = 0; this.said = new Map(); this.all = null; this.hq = -1; this.fresh(); }
  fresh() { this.queue.length = 0; this.flags = []; this.low = false; this.seen = null; this.begun = null; this.base = null; this.round = null; }
  // line: of LINES; who: the mate's id (they start at 1), 0 for the command; flag: its number. false: there is no such voice
  hear(line, { who = 0, flag = -1 } = {}, now = performance.now() / 1000) {
    const id = idOf(who ? voiceOf(who) : COMMAND, line, flag, this.hq); if (!this.has(id)) return false; if (now - (this.said.get(id) ?? -1e9) < AGAIN || this.queue.some((q) => q.id === id)) return true;
    if (!who) this.queue = this.queue.filter((q) => q.who || q.flag !== flag || flag < 0);   // (newer news of the same flag takes the older one's place)
    if (line.startsWith('base_')) this.queue = this.queue.filter((q) => !q.line.startsWith('base_'));   // (and so with the state of the base)
    if (LINES[line] === 6) this.queue.length = 0; this.queue.push({ id, line, who, flag, at: now }); return true;
  }
  say(id, k, now) { const secs = this.play(id, k, (s) => { this.till = this.clock + (s ? s + PAUSE : 0); }) || 0; if (secs) this.till = now + secs + PAUSE; return secs; }
  update(now = performance.now() / 1000) {
    this.clock = now;
    if (now < this.till) return; if (this.all) { const q = this.all.shift(); if (!q) this.all = null; else { this.shows?.(q, this.all.length); this.say(...q, now); } return; }
    this.queue = this.queue.filter((q) => now - q.at <= (HOME.includes(q.line) ? KEEPS : OLD)); if (!this.queue.length) return; const q = this.queue.reduce((a, b) => (LINES[b.line] > LINES[a.line] ? b : a)); this.queue.splice(this.queue.indexOf(q), 1);
    if (this.say(q.id, undefined, now)) this.said.set(q.id, now);
  }
  // what nobody tells but the battle shows: it begins, ends, a flag of ours is being taken, our tickets run low; in Breakthrough also how
  // the rounds go. Gives the news there is no voice for yet, as good (true) or bad: the caller plays tones for those
  watch(b, team, now = performance.now() / 1000) {
    if (!b || !team) { this.seen = null; return []; } this.hq = b.push ? b.flags.findIndex((f) => f.hq) : -1; const was = this.seen; this.seen = { winner: b.winner, ours: b.tickets[team], team };
    if (!was || was.team !== team || (was.winner && !b.winner)) { this.fresh(); this.seen = { winner: b.winner, ours: b.tickets[team], team }; this.low = !ours(b, team) || b.tickets[team] <= few(b); this.begun = !b.winner && (b.push ? b.push.round === 1 && b.push.sector === 1 && b.push.opens : Math.min(b.tickets[1], b.tickets[2]) > 240) ? now : null; }
    else if (b.winner && !was.winner) this.hear(b.winner === team ? 'won' : 'defeat', {}, now);
    if (this.begun !== null && (b.winner || now - this.begun > 20 || (b.push && this.hear(b.push.side === team ? 'round_attack' : 'round_defend', {}, now)) || this.hear('begins', {}, now))) this.begun = null;   // (the voices may still be on their way when one joins)
    const out = this.rounds(b, team, now); if (b.winner) return out; if (b.push && b.tickets[team] > few(b)) this.low = false; if (!this.low && ours(b, team) && b.tickets[team] <= few(b)) { this.low = true; this.hear('tickets', {}, now); }
    b.flags.forEach((f, i) => { const q = (this.flags[i] ??= { safe: now, ready: true }); if (f.owner !== team) { q.ready = false; q.safe = null; return; } if (Math.abs(f.hold) === 100) { q.safe ??= now; if (now - q.safe > CALM) q.ready = true; return; } q.safe = null; if (q.ready) { q.ready = false; this.hear('losing', { flag: i }, now); } }); return out;
  }
  rounds(b, team, now) {
    const P = b.push, was = this.round, out = []; this.round = P && !b.winner ? { round: P.round, sector: P.sector, turn: !!P.turn, late: !!P.late, team } : null; if (!P || !was || b.winner || was.team !== team) return out;
    const attack = P.side === team, tell = (line, good, over) => { if (!this.hear(line, over, now)) out.push(good); };
    if (P.round !== was.round) tell(attack ? 'round_attack' : 'round_defend', true); else if (P.turn && !was.turn) tell('round_over', true);
    else if (P.sector > was.sector) { const hq = b.flags.findIndex((f) => f.hq && f.sector === was.sector); if (hq >= 0) tell(attack ? 'taken' : 'lost', attack, { flag: hq }); else tell(attack ? 'sector_taken' : 'sector_lost', attack); }
    else if (P.late && !was.late) tell(attack ? 'last_chance' : 'last_stand', !attack); return out;
  }
  // our home base. guns: all of its guns, as told ({ hp, kind }, kind 0 against helicopters); fuel: how much stands of its depots, [helicopters', vehicles'],
  // 0 to 1. Says what changed for the worse, and a depot that works again; gives the same as texts: [[text, good news?, is there a voice for it?]]. Nothing sends this: every browser sees it
  home(guns, fuel, now = performance.now() / 1000) {
    const hp = guns.reduce((n, g) => n + g.hp, 0), left = guns.filter((g) => g.hp > 0), was = this.base, level = !guns.length ? 0 : !left.length ? 3 : left.length <= guns.length / 4 ? 2 : left.length <= guns.length / 2 ? 1 : 0, out = [];
    this.base = { hp, level, fuel: fuel.map((k) => k > 0), all: guns.length, since: was?.since ?? now, struck: was?.struck ?? -1e9 }; if (!was || was.all !== guns.length || now - was.since < SETTLES) return out;
    const tell = (line, text, good = false) => { out.push([text, good, this.hear(line, {}, now)]); }, air = left.filter((g) => !g.kind).length, rest = `${air} anti-air and ${left.length - air} anti-tank gun${left.length - air === 1 ? '' : 's'} left`;
    ['Helicopter', 'Vehicle'].forEach((name, k) => { if (was.fuel[k] === this.base.fuel[k] || k >= fuel.length) return; const back = this.base.fuel[k], id = k ? 'vehicle' : 'heli'; if (!back) this.base.struck = now; tell(`${id}_fuel_${back ? 'back' : 'lost'}`, back ? `${name} fuel depot works again` : `${name} fuel depot destroyed: ${name.toLowerCase()} refuelling is offline`, back); });
    if (hp < was.hp) {
      if (level > was.level) tell(['', 'base_half', 'base_low', 'base_lost'][level], level === 3 ? 'Home base defences are offline: enemy armour can now approach' : `Home base defences ${level === 2 ? 'critically low' : `at ${Math.round(left.length / guns.length * 100)} %`}: ${rest}`); else if (now - this.base.struck > QUIET) tell('base_attack', 'Our home base is under attack');
      this.base.struck = now;
    } return out;
  }
  demo(shows = null) { this.shows = shows; this.all = everyLine().flatMap((id) => Array.from({ length: Number(this.has(id)) }, (_, k) => [id, k])); this.queue.length = 0; return this.all.length; }   // (for testing: all of them, one after another; again: from the start)
}
