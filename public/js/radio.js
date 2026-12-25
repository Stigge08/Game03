// The voices on the radio: what is said, by whom, and in which order. The command tells how the battle goes; each mate
// has a voice of their own, always the same one. One speaks at a time, the most important first, and nobody passes on
// old news. The files are recorded sounds (recorded.js, the pack `radio`), named <voice>_<line>, with _a to _e for the
// flag; where one is missing hear() says so, and the caller plays the tones made in code. Nothing here touches the page.
import { letter } from '../../shared/battle.js';

export const COMMAND = 'command', MATES = ['fenrir', 'onyx', 'george'], voiceOf = (id) => MATES[id % MATES.length];
// line: how much it matters. A new thing to say is a line here and one in the pack
export const LINES = {
  won: 6, defeat: 6, begins: 5, losing: 4, lost: 4, tickets: 4, taken: 3,   // the command
  attack: 3, defend: 3, try_attack: 2, try_defend: 2, yes: 1, no: 1,        // the squad (SAYS in shared/squad.js)
};
export const SPOKEN = { command: ['won', 'defeat', 'begins', 'tickets'], flags: ['taken', 'lost', 'losing'], squad: ['yes', 'no'], squadFlags: ['attack', 'defend', 'try_attack', 'try_defend'] }, LETTERS = 5;
const OLD = 3, AGAIN = 10, PAUSE = 0.25, LOW = 50, CALM = 5;   // s: news older than this isn't passed on; the same thing isn't said again within this; between two voices. LOW: tickets left. CALM: s a flag must be safe before the next attack on it is news
export const idOf = (voice, line, flag = -1) => `${voice}_${line}${flag >= 0 ? `_${letter(flag).toLowerCase()}` : ''}`;
// every line there is, for the test and for hearing them all
export const everyLine = () => { const out = [], five = [...Array(LETTERS).keys()]; for (const l of SPOKEN.command) out.push(idOf(COMMAND, l)); for (const l of SPOKEN.flags) for (const f of five) out.push(idOf(COMMAND, l, f)); for (const v of MATES) { for (const l of SPOKEN.squadFlags) for (const f of five) out.push(idOf(v, l, f)); for (const l of SPOKEN.squad) out.push(idOf(v, l)); } return out; };

export class Radio {
  // has(id): how many wordings there are of it, 0 while voices are off; play(id, k, said): says it (k: which wording), gives about how
  // many seconds it takes (0: it can't be heard now), and tells said() exactly when it begins
  constructor(has, play) { this.has = has; this.play = play; this.queue = []; this.till = 0; this.said = new Map(); this.all = null; this.fresh(); }
  fresh() { this.queue.length = 0; this.flags = []; this.low = false; this.seen = null; this.begun = null; }
  // line: of LINES; who: the mate's id (they start at 1), 0 for the command; flag: its number. false: there is no such voice
  hear(line, { who = 0, flag = -1 } = {}, now = performance.now() / 1000) {
    const id = idOf(who ? voiceOf(who) : COMMAND, line, flag); if (!this.has(id)) return false; if (now - (this.said.get(id) ?? -1e9) < AGAIN || this.queue.some((q) => q.id === id)) return true;
    if (!who) this.queue = this.queue.filter((q) => q.who || q.flag !== flag || flag < 0);   // (newer news of the same flag takes the older one's place)
    if (LINES[line] === 6) this.queue.length = 0; this.queue.push({ id, line, who, flag, at: now }); return true;
  }
  say(id, k, now) { const secs = this.play(id, k, (s) => { this.till = this.clock + (s ? s + PAUSE : 0); }) || 0; if (secs) this.till = now + secs + PAUSE; return secs; }
  update(now = performance.now() / 1000) {
    this.clock = now;
    if (now < this.till) return; if (this.all) { const q = this.all.shift(); if (!q) this.all = null; else { this.shows?.(q, this.all.length); this.say(...q, now); } return; }
    this.queue = this.queue.filter((q) => now - q.at <= OLD); if (!this.queue.length) return; const q = this.queue.reduce((a, b) => (LINES[b.line] > LINES[a.line] ? b : a)); this.queue.splice(this.queue.indexOf(q), 1);
    if (this.say(q.id, undefined, now)) this.said.set(q.id, now);
  }
  // what nobody tells but the battle shows: it begins, ends, a flag of ours is being taken, our tickets run low
  watch(b, team, now = performance.now() / 1000) {
    if (!b || !team) { this.seen = null; return; } const was = this.seen; this.seen = { winner: b.winner, ours: b.tickets[team], team };
    if (!was || was.team !== team || (was.winner && !b.winner)) { this.fresh(); this.seen = { winner: b.winner, ours: b.tickets[team], team }; this.low = b.tickets[team] <= LOW; this.begun = !b.winner && Math.min(b.tickets[1], b.tickets[2]) > 240 ? now : null; }
    else if (b.winner && !was.winner) this.hear(b.winner === team ? 'won' : 'defeat', {}, now);
    if (this.begun !== null && (b.winner || now - this.begun > 20 || this.hear('begins', {}, now))) this.begun = null;   // (the voices may still be on their way when one joins)
    if (b.winner) return; if (!this.low && b.tickets[team] <= LOW) { this.low = true; this.hear('tickets', {}, now); }
    b.flags.forEach((f, i) => { const q = (this.flags[i] ??= { safe: now, ready: true }); if (f.owner !== team) { q.ready = false; q.safe = null; return; } if (Math.abs(f.hold) === 100) { q.safe ??= now; if (now - q.safe > CALM) q.ready = true; return; } q.safe = null; if (q.ready) { q.ready = false; this.hear('losing', { flag: i }, now); } });
  }
  demo(shows = null) { this.shows = shows; this.all = everyLine().flatMap((id) => Array.from({ length: Number(this.has(id)) }, (_, k) => [id, k])); this.queue.length = 0; return this.all.length; }   // (for testing: all of them, one after another; again: from the start)
}
