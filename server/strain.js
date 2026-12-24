// What else the computer is busy with, for the lag log (public/js/laglog.js): the browser can't see it. Only with --dev.
// One look a second, kept for two minutes: how much of the processor is in use, how many wait for it, what this server
// itself takes, and whether a test holds the graphics chip (the measuring scripts leave a mark while they do).
import os from 'node:os';
import { statSync } from 'node:fs';
const KEEP = 120;
const ticks = () => { let idle = 0, all = 0; for (const { times } of os.cpus()) for (const k in times) { all += times[k]; if (k === 'idle') idle += times[k]; } return { idle, all }; };
// a mark older than ten minutes was left behind by a test that is gone
function held(file) { try { return Date.now() - statSync(file).mtimeMs < 600000; } catch { return false; } }
export class Strain {
  constructor({ every = 1000, lock = '/tmp/game03-gpu.lock' } = {}) { this.lock = lock; this.list = []; this.was = ticks(); this.used = process.cpuUsage(); this.at = Date.now(); this.timer = setInterval(() => this.look(), every); this.timer.unref(); }
  look() {
    const t = ticks(), now = Date.now(), all = t.all - this.was.all, u = process.cpuUsage(this.used), ms = Math.max(1, now - this.at); if (all > 0) { this.list.push({ t: now, busy: Math.round((1 - (t.idle - this.was.idle) / all) * 100) / 100, load: Math.round(os.loadavg()[0] * 10) / 10, own: Math.round((u.user + u.system) / 10 / ms) / 100, test: held(this.lock) }); if (this.list.length > KEEP) this.list.shift(); }
    this.was = t; this.used = process.cpuUsage(); this.at = now;
  }
  // the hardest second between two times (ms, the computer's own clock)
  between(from, to) {
    const l = this.list.filter((q) => q.t >= from && q.t - 1000 <= to), q = l.length ? l : this.list.slice(-1); if (!q.length) return null; const most = (k) => Math.max(...q.map((o) => o[k]));
    return { cores: os.cpus().length, busy: most('busy'), load: most('load'), server: most('own'), test: q.some((o) => o.test) };
  }
  stop() { clearInterval(this.timer); }
}
