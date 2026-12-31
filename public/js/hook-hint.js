// What the screen says of the grappling hook, and whether Use shoots it. Looked for thirty times a second at most: it asks every house near by
import { HANGS, STARTS, entry } from '/shared/grapple.js';
import { groundAt, hookFor } from '/shared/sim.js';
const RESTS = 120;
export class HookHint {
  constructor() { this.at = 0; this.last = null; this.on = ''; this.since = 0; }
  // Nothing is said of what his view only passes over (RESTS ms); Use shoots all the same. clips: are its animations there. busy: Use does something else. { text, shoots, on } or null
  see(map, s, clips, busy, now = performance.now()) {
    if (!clips || busy || s.hp <= 0 || s.dead) return (this.last = null); if (now - this.at < 32 && now >= this.at) return this.last; this.at = now;
    if (s.grap) { const e = s.grap === HANGS && !s.weapon && entry(map, s, groundAt); return (this.last = { on: true, shoots: false, text: e ? (e.o.roof ? 'Over the edge' : 'In by the window') : '', low: s.grap >= STARTS && s.grap <= HANGS }); }
    if (s.grapC || s.aim || s.ready > 0 || s.act) return (this.last = null); const at = hookFor(map, s), on = at ? `${at.h} ${at.o.roof ? 'roof' : at.o.n}` : ''; if (on !== this.on) { this.on = on; this.since = now; } const rests = now - this.since >= RESTS;
    return (this.last = at ? { on: false, shoots: true, text: rests ? `Grapple hook: ${at.o.free ? 'deck' : at.o.roof ? 'roof' : 'window'}` : '', at: rests ? at : null } : null);
  }
}
