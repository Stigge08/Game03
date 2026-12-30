// The way on foot to the vehicles of a base, for the bots: the land round each of them in squares of 1 m, indoors too. The squares
// of nav.js are 4 m, and a gap between two walls can fall between them. Worked out once for each place where a tank or a
// helicopter stands, a slice at a time, so that it never stops the match.
import { pushOut } from '../shared/houses.js';
import { heightAt, waterAt } from '../shared/terrain.js';
import { treeAt } from '../shared/trees.js';

const HALF = 90, N = HALF * 2, ROOM = 0.42, SLICE = 2500;   // metres to each side; how much room one needs; squares looked at in one tick
export class Yards {
  constructor() { this.known = new Map(); this.jobs = []; }
  // the ways to where c belongs, or null while they are not ready. Asked for the first time they are begun
  to(map, c) { const key = `${Math.round(c.home.x)} ${Math.round(c.home.z)}`; let w = this.known.get(key); if (!w) { this.known.set(key, (w = { x: Math.round(c.home.x), z: Math.round(c.home.z), d: null })); this.jobs.push({ w, run: this.flood(map, w) }); } return w.d ? w : null; }
  update() { const j = this.jobs[0]; if (j && j.run.next().done) this.jobs.shift(); }
  *flood(map, w) {
    const d = new Float32Array(N * N).fill(Infinity), open = new Int8Array(N * N), free = (i, j) => { const k = j * N + i; if (!open[k]) { const x = w.x + i - HALF, z = w.z + j - HALF, y = heightAt(map, x, z), p = map.houses ? pushOut(map, x, z, y + 0.55, y + 1.8, ROOM) : [x, z], wet = waterAt(map, x, z); open[k] = Math.abs(p[0] - x) + Math.abs(p[1] - z) > 1e-6 || treeAt(map, x, z, ROOM) || (wet !== null && wet > y + 0.9) ? -1 : 1; } return open[k] > 0; };
    // from round the vehicle outwards: a ring of squares, then the next, a slanting step counted as longer
    let ring = []; for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) if (i * i + j * j < 26) { const k = (HALF + j) * N + HALF + i; d[k] = Math.hypot(i, j); ring.push(k); }
    let done = 0; while (ring.length) {
      const more = []; for (const k of ring) { if (++done % SLICE === 0) yield; const i = k % N, j = (k - i) / N; if (i < 1 || j < 1 || i > N - 2 || j > N - 2) continue;
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { if (!a && !b) continue; const m = k + b * N + a, v = d[k] + (a && b ? 1.414 : 1); if (v >= d[m] - 1e-3 || !free(i + a, j + b) || (a && b && (!free(i + a, j) || !free(i, j + b)))) continue; d[m] = v; more.push(m); } } ring = more; }
    w.d = d;
  }
  at(w, x, z) { const i = Math.round(x - w.x) + HALF, j = Math.round(z - w.z) + HALF; return i < 1 || j < 1 || i > N - 2 || j > N - 2 ? -1 : j * N + i; }
  // metres left from (x, z); one stands up against a wall now and then, so the squares beside him count too
  left(w, x, z) { const k = this.at(w, x, z); if (k < 0) return Infinity; let v = w.d[k]; if (v === Infinity) for (const m of [1, -1, N, -N]) v = Math.min(v, w.d[k + m] + 1); return v; }
  // a place to go to from there, some steps on, or null
  next(w, x, z, steps = 3) { let k = this.at(w, x, z); if (k < 0) return null; for (let n = 0; n < steps; n++) { let best = k; for (const m of [1, -1, N, -N, N + 1, N - 1, 1 - N, -1 - N]) { const q = k + m; if (q >= 0 && q < w.d.length && w.d[q] < w.d[best]) best = q; } if (best === k) break; k = best; } return w.d[k] === Infinity ? null : [w.x + (k % N) - HALF, w.z + Math.floor(k / N) - HALF]; }
}
