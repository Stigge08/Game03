// The lag log: whenever the game is slow for a moment, one line about it: how slow, how long, how hard the processor and the
// graphics chip worked, what went on in the match, and what else the computer was busy with (server/strain.js). On from the
// start where the server is run for testing, since nobody knows beforehand when it happens. While all is smooth it only
// counts frames. Also the live figures of the graphics panel. No DOM here: tests run it.
const SLOW = 50, FINE = 55, LONG = 50, KEEP = 100, HALF = 500, PIECE = 4000;   // (fps, fps, ms, lines, ms, ms)
const two = (v) => String(v).padStart(2, '0'), round = (v, d = 0) => (v === null || v === undefined || Number.isNaN(v) ? null : Math.round(v * 10 ** d) / 10 ** d);
export const clockOf = (at) => { const d = new Date(at); return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`; };

// a small piece of work, always the same: when it takes longer than it did, the computer has slowed itself down
let sink = 0; export const work = () => { let a = sink | 1; for (let i = 0; i < 500000; i++) a = Math.imul(a ^ (a >>> 15), 2246822519) + i | 0; sink = a; };

export class LagLog {
  // about(): what goes on right now; strain(from, to): a promise of what else the computer did between two times; wall(): the
  // time of day in ms; best: how fast the piece of work has ever been; done(log): a line was added
  constructor({ about, strain = null, wall = Date.now, clock = () => performance.now(), work: piece = work, lines = [], best = Infinity, done = () => {} }) {
    Object.assign(this, { about, strain, wall, clock, piece, best, done }); this.lines = lines.slice(-KEEP); this.now = null; this.takes = []; this.next = 0; this.shown = -1e9; this.begun = null; this.clear();
  }
  clear() { this.b = { n: 0, t: 0, long: 0, cpu: 0, worst: 0, late: 0, made: null }; }
  back(now) { this.shown = now; this.now = null; this.clear(); }   // the page can be seen again after being hidden
  // now: ms since the page loaded; raw: since the last frame; cpu: how long this one took to work out; made: shaders so far
  frame(now, raw, cpu, made) {
    this.begun ??= now; if (now - this.shown < 1000) return; const b = this.b; b.made ??= this.made ?? made; this.made = made; b.n++; b.t += raw; b.cpu += cpu; if (raw > b.long) b.long = raw; if (cpu > b.worst) b.worst = cpu; if (raw > 20) b.late++; if (raw > LONG) b.hit = true;
    if (b.t >= HALF || b.hit) {
      const fps = b.n * 1000 / b.t, bad = b.hit || fps < SLOW; if (bad && !this.now) this.now = { from: now - b.t, n: 0, t: 0, long: 0, cpu: 0, worst: 0, late: 0, made: 0, what: {} };
      const e = this.now; if (e) { if (bad || fps < FINE) { e.n += b.n; e.t += b.t; e.cpu += b.cpu; e.late += b.late; e.long = Math.max(e.long, b.long); e.worst = Math.max(e.worst, b.worst); e.made += made - b.made; const a = this.about(); for (const k in a) e.what[k] = typeof a[k] === 'number' && typeof e.what[k] === 'number' ? Math.max(e.what[k], a[k]) : a[k] ?? e.what[k]; } else this.end(e, now - b.t); }
      this.clear();
    }
    if (now > this.next && cpu < 9) { this.next = now + PIECE; const t = this.clock(); this.piece(); this.takes.push(this.clock() - t); if (this.takes.length > 5) { this.takes.shift(); const m = this.took(); if (m < this.best) this.best = m; } }
  }
  // the browser says something kept the page from drawing for so many ms, and whose work it was (a long animation frame)
  held(from, ms, whose) { const e = this.now || (this.lines.at(-1)?.at > this.wall() - this.clock() + from - 1500 ? this.lines.at(-1) : null), w = e && (e.what || e); if (w && !(w.held >= ms)) { w.held = Math.round(ms); w.whose = whose; if (w === e) this.done(this); } }
  took() { return this.takes.slice().sort((a, b) => a - b)[this.takes.length >> 1]; }
  get tired() { return this.takes.length > 4 && this.best < Infinity ? this.took() / this.best : 1; }   // 1.4: everything takes 40% longer than it has
  end(e, now) {
    this.now = null; const s = this.wall() - this.clock() + e.from, line = { at: s, s: round(e.t / 1000, 2), fps: round(e.n * 1000 / e.t), n: e.n, late: e.late, long: round(e.long), cpu: round(e.cpu / e.n, 1), worst: round(e.worst, 1), made: e.made, age: round(e.from / 1000), playing: round((e.from - this.begun) / 1000), hidden: e.from - this.shown < 5000, tired: round(this.tired, 2), ...e.what };
    this.lines.push(line); if (this.lines.length > KEEP) this.lines.shift(); this.done(this); this.strain?.(s - 1500, s + (now - e.from)).then((o) => { if (o) { line.others = o; this.done(this); } }).catch(() => {});
  }
}
// why it was slow, as far as the figures tell, in plain words
export function why(l) {
  const o = l.others, held = `the page was held up for ${l.held} ms${l.whose ? ` by ${l.whose}` : ''}`, much = [l.fires > 0 && 'fire', l.blasts > 0 && 'explosions', l.smoke > 60 && 'smoke', l.near > 7 && `${l.near} soldiers`].filter(Boolean).join(', '), near = much ? `, with ${much} close by` : '';
  if (l.hidden) return 'the page had just been hidden'; if (l.playing < 6) return 'the match was just starting'; if (l.made > 0 && l.worst > 25) return 'something was drawn for the first time'; if (l.held > 40 && l.held > l.long * 0.6) return held; if (o?.test) return 'a test on this computer was using the graphics chip';
  if (o && (o.busy > 0.75 || o.load > o.cores * 1.5)) return `the computer was busy with other things (${Math.round(o.busy * 100)}% in use)`;
  if (l.tired > 1.3) return `the computer has slowed itself down, probably from heat (${Math.round((l.tired - 1) * 100)}% slower)`;
  if (l.cpu > 13 || l.worst > 30) return `the game had too much to work out${near}`; if (l.gpu > 14) return `the graphics chip had too much to draw${near}`;
  if (l.held > 40) return held;
  return 'neither the game nor the graphics chip had much to do, so something outside the game held it up';
}
export const tell = (l) => `${clockOf(l.at)}, ${l.late < 3 ? `one picture took ${l.long} ms` : `${l.fps} fps for ${l.s < 9.5 ? l.s.toFixed(1) : Math.round(l.s)} s`}: ${why(l)}`;
export const whole = (lines, head) => [head, ...lines.map((l) => `${tell(l)}\n  ${JSON.stringify(l)}`)].join('\n');

// The live figures: of the last ten seconds, or since something was changed
const MOST = 600, SETTLE = 40;
export class Meter {
  constructor(phases = null) { this.phases = phases; this.samples = phases && Array.from(phases, () => new Float32Array(MOST)); this.raw = new Float32Array(MOST); this.cpu = new Float32Array(MOST); this.gpu = new Float32Array(MOST); this.clear(); }
  clear() { this.n = 0; this.skip = SETTLE; }   // (the first frames after a change still tell of what was before)
  frame(raw, cpu, gpu) { if (this.skip > 0) { this.skip--; return; } const i = this.n++ % MOST; this.raw[i] = raw; this.cpu[i] = cpu; this.gpu[i] = gpu ?? NaN; if (this.samples) for (let j = 0; j < this.samples.length; j++) this.samples[j][i] = this.phases[j]; }
  read() {
    const n = Math.min(this.n, MOST); if (n < 20) return null; const sum = (a) => { let s = 0; for (let i = 0; i < n; i++) s += a[i]; return s / n; }, r = this.raw.slice(0, n).sort(), worst = Math.max(1, Math.ceil(n / 100)); let low = 0, late = 0; for (let i = n - worst; i < n; i++) low += r[i]; for (let i = 0; i < n; i++) if (r[i] > 19) late++;
    const g = sum(this.gpu); return { ...(this.samples && { phases: this.samples.map(sum) }), n, fps: 1000 / sum(this.raw), low: 1000 * worst / low, late, cpu: sum(this.cpu), gpu: Number.isNaN(g) ? null : g };
  }
}
