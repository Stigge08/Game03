// Water shaped by hand, in the editor only: what is dug beside water fills, lakes are painted and raised or lowered, rivers are
// drawn. Nothing leaks: a lake is level, a river never climbs, and the land right beside either is brought up to it. What comes out is
// heights and water levels as the generator makes them (terrain.js). The sea looks after itself (`flood` in sea.js).
import { clamp, mulberry32 } from '../fieldkit/core/math.js';
import { CELL, DRY, carve, eachIn, heightAt, hem } from './terrain.js';

const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
const isWet = (m, k) => m.w[k] > DRY && m.w[k] > m.h[k], SAME = 0.06, MOST = 12000;   // MOST: points (of 4 m²) water may run out over by itself: more is a whole valley
const around4 = (m, k) => { const { n } = m, i = k % n; return [i ? k - 1 : -1, i < n - 1 ? k + 1 : -1, k >= n ? k - n : -1, k < n * n - n ? k + n : -1]; };
const indexAt = (m, x, z) => { const c = (v) => clamp(Math.round((v + m.half) / CELL), 0, m.n - 1); return c(z) * m.n + c(x); };
const isSeaLevel = (m, y) => !!m.meta.sea && Math.abs(y - m.meta.sea.level) < 0.011;
// the level of the water one is over, or null; within `near` m, if there is none right there
export function levelAt(m, x, z, near = 0) { let best = null, low = Infinity; eachIn(m, x, z, near || CELL, (k, a, b) => { const d = Math.hypot(a - x, b - z); if (isWet(m, k) && d < low && d <= Math.max(near, CELL)) { low = d; best = m.w[k]; } }); return best; }
// the water's level is known two points in under its banks (that is how it is drawn), and the bank is not lower than it
function shore(m, cells) { const { n } = m; for (const k of cells) { if (!isWet(m, k)) continue; const L = m.w[k], i = k % n, j = (k - i) / n; for (let b = Math.max(0, j - 2); b <= Math.min(n - 1, j + 2); b++) for (let a = Math.max(0, i - 2); a <= Math.min(n - 1, i + 2); a++) { const q = b * n + a; if (isWet(m, q)) continue; if (m.w[q] <= DRY || m.w[q] > L) m.w[q] = L; if (m.h[q] < L + 0.12) m.h[q] = L + 0.12 + 0.06 * Math.max(Math.abs(a - i), Math.abs(b - j)); } } }
// where no water is near any more, none is known
function forget(m, cells) { const { n } = m; for (const k of cells) { if (m.w[k] <= DRY || isWet(m, k)) continue; const i = k % n, j = (k - i) / n; let near = false; for (let b = Math.max(0, j - 2); b <= Math.min(n - 1, j + 2) && !near; b++) for (let a = Math.max(0, i - 2); a <= Math.min(n - 1, i + 2); a++) if (isWet(m, b * n + a)) { near = true; break; } if (!near) m.w[k] = DRY; } }

// After a stroke of the brush: `was` are the heights before it. Where it went below the water beside it, the water runs in, as far as
// the hollow goes. Where that would be out over half the land, only what was dug fills, and the bank keeps the rest dry. Gives how many points filled
export function settle(m, was) {
  const { n, h, w } = m, dug = (k) => h[k] < was[k] - 0.01, seen = new Uint8Array(n * n), touched = []; let filled = 0;
  for (let s = 0; s < h.length; s++) {
    if (!dug(s) || seen[s] || isWet(m, s)) continue; let L = -Infinity; for (const q of around4(m, s)) if (q >= 0 && isWet(m, q)) L = Math.max(L, w[q]); if (L === -Infinity || h[s] >= L) continue;
    const pool = [s], on = new Set(pool); let spills = false; for (let a = 0; a < pool.length && !spills; a++) for (const q of around4(m, pool[a])) { if (q < 0) { spills = true; break; } if (on.has(q) || h[q] >= L) continue; if (isWet(m, q)) { if (w[q] < L - 0.3) spills = true; continue; } on.add(q); pool.push(q); if (pool.length > MOST) spills = true; }
    for (const k of pool) { seen[k] = 1; if (spills && !(dug(k) && was[k] > L - 0.5)) continue; w[k] = L; touched.push(k); filled++; }
  }
  const beside = []; for (let k = 0; k < h.length; k++) if (h[k] !== was[k]) beside.push(k); const rim = new Set(touched); for (const k of beside) for (const q of around4(m, k)) if (q >= 0 && isWet(m, q) && !isSeaLevel(m, w[q])) rim.add(q);
  shore(m, rim); return filled;
}

// Paints a lake: the land under the brush becomes its bed. level: the water it makes larger, or the new one's. Other water stays what it is, with a bank between;
// takes(k): but for this, which becomes part of the lake (a river it is painted over, see Lake)
export function lake(m, x, z, r, level, deep = 1.4 + r * 0.09, takes = null) {
  const keep = new Set(), bed = [], { n } = m; let dry = false, runs = false; if (takes) eachIn(m, x, z, r, (k) => { if (isWet(m, k) && takes(k)) runs = true; });
  const holds = new Map(); if (takes) eachIn(m, x, z, r + 50, (k, gx, gz) => { if (Math.hypot(gx - x, gz - z) < r || !isWet(m, k) || !takes(k) || m.w[k] <= level + 0.01) return; for (let b = -4; b <= 4; b++) for (let a = -4; a <= 4; a++) { const q = k + b * n + a; if (!(holds.get(q) >= m.w[k] + 0.3)) holds.set(q, m.w[k] + 0.3); } });   // (the river's own banks, further up)
  eachIn(m, x, z, r + 8, (k, a, b) => { if (!isWet(m, k) || Math.abs(m.w[k] - level) < SAME || (takes?.(k) && (runs || Math.hypot(a - x, b - z) < r))) return; for (let b = -4; b <= 4; b++) for (let a = -4; a <= 4; a++) keep.add(k + b * n + a); });
  eachIn(m, x, z, r + 44, (k, gx, gz) => {
    if (keep.has(k)) return; const d = Math.hypot(gx - x, gz - z); if (d < r) { if (!isWet(m, k)) dry = true; bed.push(k); m.h[k] = Math.min(m.h[k], level - 0.15 - deep * (1 - (d / r) ** 2) ** 1.2); m.w[k] = level; return; }
    if (isWet(m, k)) return; const bank = Math.max(level + 0.25 + (d - r) * 0.07, Math.min(holds.get(k) ?? -1e9, m.h[k])), over = m.h[k] - bank; if (over > 0) m.h[k] = mix(bank, m.h[k], smooth(2, 12 + Math.min(30, over * 1.5), d - r)); else if (d < r + 7) m.h[k] = mix(bank, m.h[k], smooth(3, 7, d - r)); if (d < r + CELL * 2 && (m.w[k] <= DRY || m.w[k] > level)) m.w[k] = level;
  }); if (keep.size) shore(m, bed); return dry;
}
// A lake as it is painted, one dab after another. A river under the brush becomes part of it: the lake then lies as low as the river does where
// it runs out, or it would have to run uphill, and is painted anew when it gets there. Lakes much higher or lower, and the sea, stay as they are
const LOWER = 5, JOINS = 1.5, RAPID = 0.35;   // m: so far it goes down for a river, and no further for a waterfall; a lake so little higher or lower becomes one with it, all of it; how steeply the river comes down into it
export class Lake {
  constructor(m, x, z, r, deep) {
    Object.assign(this, { m, r, deep, h: m.h.slice(), w: m.w.slice(), at: [], ran: false, joins: new Set() }); this.level = this.top = levelAt(m, x, z, r) ?? newLevel(m, x, z, r * 0.6); [this.still, this.lakes] = stillWater(m);
  }
  takes(k) { return (!this.still[k] || this.joins.has(this.still[k])) && !isSeaLevel(this.m, this.w[k]) && this.w[k] > DRY && this.w[k] > this.h[k]; }
  dab(x, z) {
    const { m, r, lakes, still } = this, was = this.joins.size; let low = this.level; this.at.push([x, z]); const over = []; eachIn(m, x, z, r, (k, a, b) => { if (Math.hypot(a - x, b - z) < r && this.w[k] > DRY && this.w[k] > this.h[k] && !isSeaLevel(m, this.w[k])) over.push(k); });
    for (const k of over) if (still[k] && Math.abs(this.w[k] - this.top) <= JOINS) { this.joins.add(still[k]); low = Math.min(low, this.w[k]); }
    for (const k of over) if (!still[k]) { this.ran = true; if (this.w[k] >= this.top - (this.joins.size ? JOINS : LOWER)) low = Math.min(low, this.w[k]); }
    if (low > this.level - 0.01 && this.joins.size === was) { this.one(x, z); return null; }
    this.level = low; m.h.set(this.h); m.w.set(this.w); for (const n of this.joins) { const all = lakes[n - 1]; for (const k of all) { m.h[k] -= m.w[k] - low; m.w[k] = low; } hug(m, all, low); } for (const p of this.at) this.one(...p); return true;
  }
  one(x, z) { lake(this.m, x, z, this.r, this.level, this.deep, (k) => this.takes(k)); }
  // he lets go: where the river runs in from higher up it comes down over some metres, instead of ending in a step
  done() {
    const { m, level: L } = this; const d = new Map(), all = []; if (this.ran) for (let k = 0; k < m.h.length; k++) if (isWet(m, k) && Math.abs(m.w[k] - L) < 0.005 && around4(m, k).some((q) => q >= 0 && isWet(m, q) && this.takes(q) && m.w[q] > L + 0.01)) { d.set(k, 0); all.push(k); }
    const cut = []; for (let i = 0; i < all.length; i++) for (const q of around4(m, all[i])) { if (q < 0 || d.has(q) || !isWet(m, q) || !this.takes(q)) continue; const e = d.get(all[i]) + 1, most = L + e * CELL * RAPID; if (m.w[q] <= most) continue; d.set(q, e); all.push(q); m.h[q] -= m.w[q] - most; m.w[q] = most; cut.push(q); }
    const rim = new Set(cut); for (const k of cut) for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const q = k + b * m.n + a; if (q < 0 || q >= m.h.length || isWet(m, q)) continue; rim.add(q); m.w[q] = DRY; } shore(m, rim); shore(m, all); forget(m, rim);
    const up = new Set(); for (const [x, z] of this.at) eachIn(m, x, z, this.r + 50, (k) => { if (isWet(m, k) && !isSeaLevel(m, m.w[k])) up.add(k); }); shore(m, up);
  }
}
// which water is a lake and no river: level, not long and narrow, and not as broad as what runs in and out: [the number of its lake for each point, from 1; the points of each]
function stillWater(m) {
  const out = new Uint16Array(m.h.length), lakes = [], seen = new Uint8Array(m.h.length); for (let s = 0; s < m.h.length; s++) {
    if (seen[s] || !isWet(m, s)) continue; const all = [s], L = m.w[s]; let mouth = 0; seen[s] = 1; for (let i = 0; i < all.length; i++) for (const q of around4(m, all[i])) if (q >= 0 && isWet(m, q)) { if (Math.abs(m.w[q] - L) >= 0.03) mouth++; else if (!seen[q]) { seen[q] = 1; all.push(q); } }
    if (all.length < 60) continue; let left = new Set(all), deep = 0; while (left.size) { deep++; const next = new Set(); for (const k of left) if (around4(m, k).every((q) => q < 0 || left.has(q))) next.add(k); left = next; }   // (deep: how far its middle is from its shore)
    if (deep >= 3 && mouth < deep * 1.8 && all.length / deep ** 2 < 12) { lakes.push(all); for (const k of all) out[k] = lakes.length; }
  } return [out, lakes];
}
// how high a new lake lies there: a little under the lowest ground round it
export function newLevel(m, x, z, r) { let low = Infinity; for (let i = 0; i < 24; i++) { const a = i / 12 * Math.PI; low = Math.min(low, heightAt(m, x + Math.cos(a) * r, z + Math.sin(a) * r)); } return Math.round((Math.min(low, heightAt(m, x, z)) - 0.3) * 50) / 50; }

// The water at (x, z) higher or lower by `by` m, from what it was in `was` ({ h, w }, so that one may go up and down again). Rivers that run in are
// drowned a little way up; one that runs out keeps its own water. Where the shore is too low for it, a bank is raised along it. Gives { level, why,
// banked }: why it stays as it was, or ''; banked: a bank was needed
const DIKE = 5;   // m: as high as a bank may be raised
export function shift(m, was, x, z, by) {
  m.h.set(was.h); m.w.set(was.w); const s = indexAt(m, x, z), old = m.w[s]; if (!isWet(m, s)) return { level: null, why: 'There is no water here.' }; if (isSeaLevel(m, old)) return { level: old, why: 'The sea stays as high as it is.' }; if (!by) return { level: old, why: '' };
  const level = Math.round((old + by) * 50) / 50, up = by > 0, same = (k) => isWet(m, k) && Math.abs(m.w[k] - old) < SAME, free = up && spread((k) => (isWet(m, k) ? m.w[k] > old - SAME && m.w[k] < level : m.h[k] < level), MOST * 1.5); let all = free, banked = false;
  if (up && !free) { if (by > DIKE) return { level: old, why: `The shore is too low for that. At most ${DIKE} m up here, or raise the land round it first.` }; banked = true; all = spread((k, d) => same(k) || (!isWet(m, k) && m.h[k] < level && d < 5), Infinity); }
  if (!up) all = spread((k) => isWet(m, k) && m.w[k] < old + SAME && m.w[k] > level, Infinity);
  for (const k of all) { if (!up && Math.abs(m.w[k] - old) > SAME) m.h[k] = Math.min(m.h[k], level - 0.5); m.w[k] = level; } if (banked) bank(all); hug(m, all, level); return { level, why: '', banked };
  // all points that hang together with the lake and pass `ok` (k, d: how many points from its old shore), or null if that is more than `most` of dry land, or over the edge
  function spread(ok, most) { const all = [s], d = new Map([[s, 0]]); let dry = 0; for (let a = 0; a < all.length; a++) { const at = d.get(all[a]); for (const q of around4(m, all[a])) { if (q < 0) { if (up && most < Infinity) return null; continue; } const e = same(q) ? 0 : at + 1; if (d.has(q) || !ok(q, e)) continue; d.set(q, e); all.push(q); if (!isWet(m, q) && ++dry > most) return null; } } return all; }
  // a bank as broad as it is high, and more, on the land's side
  function bank(cells) { const ring = new Map(cells.map((k) => [k, 0])); let now = cells; for (let t = 1; t <= 9; t++) { const next = []; for (const k of now) for (const q of around4(m, k)) if (q >= 0 && !ring.has(q)) { ring.set(q, t); if (!isWet(m, q)) { const to = level + 0.3, f = t < 3 ? 1 : 1 - smooth(3, 10, t); if (m.h[q] < to) m.h[q] = mix(m.h[q], to, f); next.push(q); } } now = next; } }
}
function hug(m, cells, L) { const edge = new Set(cells), { n } = m; for (const k of cells) { const i = k % n, j = (k - i) / n; if (i > 1 && i < n - 2 && j > 1 && j < n - 2) for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const q = k + b * n + a; if (!isWet(m, q)) { edge.add(q); if (m.w[q] > L) m.w[q] = L; } } } shore(m, cells); forget(m, edge); }

// Fills water up with earth under the brush
export function fill(m, x, z, r) {
  const near = []; let any = false; eachIn(m, x, z, r + 8, (k, gx, gz) => { near.push(k); const d = Math.hypot(gx - x, gz - z); if (d > r || !isWet(m, k)) return; any = true; m.h[k] = m.w[k] + 0.35 + 0.5 * (1 - d / r); }); if (any) { shore(m, near); forget(m, near); } return any;
}

// half: half its width, as broad as the brush is; deep: of its middle (m). A river along what was drawn, [[x, z], …] from any end: it runs from the higher one to the lower. Where it begins or ends in water it joins it, where it
// begins on land it has a spring, and where it ends there a small lake. Gives why not, or ''
export function river(m, line, half = 0, seed = 1, deep = 0) {
  let pts = even(line, 5); if (pts.length < 6) return 'Draw it a little longer.'; const wet = ([x, z]) => levelAt(m, x, z, 5), high = (p) => wet(p) ?? heightAt(m, ...p); if (high(pts[0]) < high(pts[pts.length - 1])) pts.reverse();
  const first = wet(pts[0]), last = pts[pts.length - 1], rim = Math.max(Math.abs(last[0]), Math.abs(last[1])) > m.half - 14, rnd = mulberry32(seed); let level = first ?? heightAt(m, ...pts[0]) - 0.9, low = wet(last);
  pts = even(round(pts), 3); let N = pts.length, out = 0; while (out < N - 1 && first !== null && levelAt(m, ...pts[out]) !== null) out++; if (out >= N - 4) { dredge(m, pts, half || 4, deep); return ''; }   // (all of it in water: the bed there is dug as deep as was asked for)
  for (let i = out + 3; i < N; i++) { const y = levelAt(m, ...pts[i]); if (y !== null && y < level + 0.05) { pts = pts.slice(0, Math.min(N, i + 4)); low = y; break; } if (y !== null) return 'It would cross water that lies higher.'; } N = pts.length;   // (the first water it meets is where it ends)
  if (low !== null && low > level + 0.05) return 'It would have to run uphill.'; const was = [m.h.slice(), m.w.slice()], open = Uint8Array.from(m.h, (_, k) => (isWet(m, k) ? 1 : 0)); let end = N - 1; if (low !== null) { end = out + 1; while (end < N - 1 && levelAt(m, ...pts[end]) === null) end++; }
  if (first === null) lake(m, ...pts[0], Math.max(7, half + 1), level, deep || undefined); const own = open.slice();   // (only water that was there is left as it is; the spring is its own)
  if (!carve(m, pts, { out, end, low, lake: low !== null, level, high: first === null, width: half, deep, beds: own, rnd, most: 30, skip: (k) => open[k] })) { m.h.set(was[0]); m.w.set(was[1]); return 'The land is too high there: it would be a canyon. Go round it, or lower the land first.'; }
  // where it joins other water the bed goes on, out to where that is as deep: a lake is shallow along its shore, and no boat would get in or out
  if (first !== null) dredge(m, on(pts.slice(0, out + 2).reverse()), half || 4, deep); if (low !== null) dredge(m, on(pts.slice(Math.max(0, end - 1))), half || 4, deep);
  if (low === null && !rim) { const y = levelAt(m, ...pts[N - 1], 8); if (y !== null) lake(m, ...pts[N - 1], Math.max(9, half + 2), y, deep || undefined); } hem(m); return '';
}
// the bed under that line no less deep than a river's; only water that is there, and nothing is ever raised
function dredge(m, pts, half, deep) {
  const D = new Map(); for (const [x, z] of pts) eachIn(m, x, z, half + CELL, (k, a, b) => { const d = Math.hypot(a - x, b - z); if (d < half && !(D.get(k) <= d)) D.set(k, d); });
  for (const [k, d] of D) if (isWet(m, k)) m.h[k] = Math.min(m.h[k], m.w[k] - 0.3 - (deep || 1 + half * 0.16) * (1 - (d / half) ** 2));
}
// a line that ends in water, straight on by 30 m at most
function on(pts) { const o = pts.slice(), e = pts[pts.length - 1], a = pts[Math.max(0, pts.length - 4)], l = Math.hypot(e[0] - a[0], e[1] - a[1]); if (l) for (let d = 3; d <= 30; d += 3) o.push([e[0] + (e[0] - a[0]) / l * d, e[1] + (e[1] - a[1]) / l * d]); return o; }
function even(p, step) { const o = [p[0].slice()]; let left = step; for (let i = 1; i < p.length; i++) { let [ax, az] = p[i - 1]; const [bx, bz] = p[i]; let d = Math.hypot(bx - ax, bz - az); while (d >= left) { ax += (bx - ax) * left / d; az += (bz - az) * left / d; o.push([ax, az]); d = Math.hypot(bx - ax, bz - az); left = step; } left -= d; } const e = p[p.length - 1], l = o[o.length - 1]; if (Math.hypot(e[0] - l[0], e[1] - l[1]) > step * 0.5) o.push(e.slice()); return o; }
function round(p) { for (let t = 0; t < 2; t++) p = p.map((_, i) => { const r = Math.min(3, i, p.length - 1 - i); let x = 0, z = 0; for (let a = -r; a <= r; a++) { x += p[i + a][0]; z += p[i + a][1]; } return [x / (2 * r + 1), z / (2 * r + 1)]; }); return p; }
