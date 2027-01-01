// Where a soldier can walk, for the bots: the land in squares of 4 m. For each place they are sent to, the way there from
// every square is worked out once, when the map is loaded; after that finding the way is only stepping to a lower number.
import { MOVE } from './sim.js';
import { heightAt, waterAt } from './terrain.js';
import { near, toBreak } from './trees.js';
import { FALLS, LINE, STANDS, runs } from './swim.js';
import { CAR } from './car.js';
import { GONE, K, M, POSTS, RISES, army, ceiling, houseHit, pushOut, spot, toHouse, toWorld } from './houses.js';
import { onDeck } from './works.js';
import { groundAt } from './sim.js';

export const SQUARE = 4;
const SWIMS = 4.5;   // how much slower than walking the water is, and nobody can shoot there: they cross it where it saves a good way round
const NARROW = 3.5, HULL = [[-2.4, -5], [2.4, -5], [-2.4, 0], [2.4, 0], [-2.4, 5], [2.4, 5], [0, -6.5], [0, 6.5]];   // a boat in a river: what that costs, and what of it has to have water under it
const MOST = 16000;   // places looked at for the way out of a yard, half a metre apart
const CLIMB = 80;     // m it is worth going round rather than up the side of a deck
const STEP = 0.5, spotOf = (x, z) => (Math.round(z / STEP) + 2048) * 4096 + Math.round(x / STEP) + 2048;
const AROUND = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]];
export class Nav {
  constructor(map, wheels = false, water = false, wades = false) {   // wheels: for a car, which needs more room between the trunks and gentler ground; wades: for one that floats where it is deep
    this.wheels = wheels; this.map = map; const n = (this.n = Math.floor(map.size / SQUARE)), c = map.meta.course; this.y = new Float32Array(n * n); this.cost = new Float32Array(n * n);   // cost: how much slower than open ground; 0: no way; less than 0: he swims there, so it is a way but no ground to stand on (`open`)
    if (water) { this.afloat(); return; }
    for (let k = 0; k < n * n; k++) {
      const [x, z] = this.mid(k), y = (this.y[k] = heightAt(map, x, z)), w = waterAt(map, x, z), deep = w === null ? 0 : w - y, gx = (heightAt(map, x + 2, z) - heightAt(map, x - 2, z)) / 4, gz = (heightAt(map, x, z + 2) - heightAt(map, x, z - 2)) / 4, g = Math.sqrt(gx * gx + gz * gz);
      const out = Math.max(Math.abs(x), Math.abs(z)) > map.half - MOVE.margin - 4, course = c && x > c.x - 14 && x < c.x + 14 && z > c.z - 4 && z < c.z + 22; this.cost[k] = out || course || deep > (wheels ? 0.45 : 0.95) || g > (wheels ? 0.5 : 0.9) ? 0 : 1 + g * 1.2 + Math.max(0, deep - 0.2) * 3;
      if (!wheels && deep > 0.95 && !out && !course && !((runs(map, x, z, w)?.[2] || 0) > FALLS)) { this.cost[k] = -SWIMS; this.y[k] = Math.max(y, w - LINE); }
      if (wades && deep > 0.45 && !out && (g < 0.6 || deep > 1.4)) { this.cost[k] = deep > 1.4 ? 1 : 1.6; this.y[k] = Math.max(y, w - 1.12); }
      if (wheels && this.cost[k]) for (const i of near(map, x, z, 4)) { const T = map.trees, d = Math.hypot(T.x[i] - x, T.z[i] - z) - T.r[i]; if (d < 2.1 && toBreak(T, i) > CAR.mass * 7) { this.cost[k] = 0; break; } if (d < 3.4) this.cost[k] += 2; }   // (thin ones it runs down)
    }
    if (map.houses) this.around();
  }
  // for a boat: water deep enough under all of it. Best where it can lie any way round and is well off the shore; a river it fits in only
  // lengthwise is a way too (NARROW), and there it may go aslant between two squares that are closed (`slants`)
  afloat() {
    const { map, n } = this, deep = (x, z) => this.deep(x, z); this.boats = true; this.solid = new Uint8Array(n * n);
    for (let k = 0; k < n * n; k++) {
      const [x, z] = this.mid(k), w = waterAt(map, x, z); if (w === null || w - heightAt(map, x, z) < 1.1 || Math.max(Math.abs(x), Math.abs(z)) > map.half - 24) continue; let least = 9, far = 9; for (let a = 0; a < 8; a++) { const s = Math.sin(a * 0.7854), c = Math.cos(a * 0.7854); least = Math.min(least, deep(x + s * 4, z + c * 4)); far = Math.min(far, deep(x + s * 9, z + c * 9)); }
      if (least < 0.95 && !this.lies(x, z)) continue; if (map.houses?.list.some((h) => Math.hypot(h.x - x, h.z - z) < h.r + 4 && h.y + h.top > w && (!h.works || planks(h, x, z, w))) || map.houses?.hulls.some((h) => { const [a, b] = toHouse(h, x, z); return Math.abs(a) < 25 && Math.abs(b) < 96 && !(Math.abs(a) < 6.5 && b < -62); })) { this.solid[k] = 1; continue; } this.y[k] = w; this.cost[k] = least < 0.95 ? NARROW : far < 0.95 ? 2.2 : 1;
    }
  }
  deep(x, z) { const w = waterAt(this.map, x, z); return w === null ? -1 : w - heightAt(this.map, x, z); }
  // does a boat fit in there, some way round (or that way)?
  lies(x, z, yaw = null) { for (let a = yaw ?? 0; a < (yaw ?? 3) + 0.1; a += Math.PI / 8) { const s = Math.sin(a), c = Math.cos(a); if (HULL.every(([e, d]) => this.deep(x + c * e + s * d, z - s * e + c * d) >= 0.95)) return true; } return false; }
  // from (i, j) aslant to (a, b): both squares beside it have to be open, or for a boat the water between them
  slants(i, j, a, b) { const { n, cost } = this, p = j * n + a, q = b * n + i; return !!(cost[p] && cost[q]) || (!!this.boats && !this.solid[p] && !this.solid[q] && this.lies(Math.max(i, a) * SQUARE - this.map.half, Math.max(j, b) * SQUARE - this.map.half, (a - i) * (b - j) > 0 ? Math.PI / 4 : Math.PI * 3 / 4)); }
  // is the middle of a boat all right there, though its square is closed? (squares are coarse beside a narrow river)
  room(k, x, z) { return !!this.boats && !this.solid[k] && this.deep(x, z) > 1.1 && [[2.4, 0], [-2.4, 0], [0, 2.4], [0, -2.4]].every(([a, b]) => this.deep(x + a, z + b) >= 0.95); }
  // no way through houses (inside, rooms.js knows the way): the squares they stand on are closed, and a car would rather not scrape along the walls
  around() {
    this.alleys = this.decks = this.edges = null; const { map } = this; if (this.bare) { this.cost.set(this.bare); this.y.set(this.land); } else { this.bare = this.cost.slice(); this.land = this.y.slice(); } const more = this.wheels ? 2.5 : 1.2, near = this.wheels ? 2.5 : 0;
    for (const h of map.houses?.hulls || []) for (let k = 0; k < this.cost.length; k++) { const [a, b] = toHouse(h, ...this.mid(k)); if (Math.abs(a) < 19 && Math.abs(b) < 91) this.cost[k] = 0; }   // (round a ship, not through it)
    for (const h of map.houses?.list || []) { if (h.works) { this.deck(h); continue; } if (army(h.m)) { this.cast(h); continue; } const X = h.w * M.cell / 2 + more, Z = h.d * M.cell / 2 + more, r = Math.hypot(X, Z) + near, a = this.at(h.x - r, h.z - r), b = this.at(h.x + r, h.z + r); if (a < 0 || b < 0) continue;
      for (let j = Math.floor(a / this.n); j <= Math.floor(b / this.n); j++) for (let i = a % this.n; i <= b % this.n; i++) { const k = j * this.n + i, [u, v] = toHouse(h, ...this.mid(k)); if (Math.abs(u) < X && Math.abs(v) < Z) this.cost[k] = 0; else if (this.cost[k] && Math.abs(u) < X + near && Math.abs(v) < Z + near) this.cost[k] += 2; } }
  }
  // a jetty or a bridge is ground over the water, as far as its planks go; the railing of a bridge and a fence close nothing (one goes round, or through)
  deck(h) {
    const r = h.r, a = this.at(h.x - r, h.z - r), b = this.at(h.x + r, h.z + r); if (a < 0 || b < 0) return; for (let j = Math.floor(a / this.n); j <= Math.floor(b / this.n); j++) for (let i = a % this.n; i <= b % this.n; i++) { const k = j * this.n + i, [x, z] = this.mid(k), y = onDeck(this.map, x, z); if (y !== null) { this.cost[k] = 1; this.y[k] = y; if (!this.wheels) (this.decks ??= new Uint8Array(this.cost.length))[k] = 1; } else if (this.wheels && this.cost[k] && fenced(h, x, z)) this.cost[k] += 6; }
  }
  // Concrete stands in long walls with gates in them, and halls one drives into: only the squares too near a wall are closed (so near
  // that no step from one square to the next goes through it), and rooms with a low roof
  cast(h) {
    const R = SQUARE / 2 + 0.05, r = h.r, a = this.at(h.x - r, h.z - r), b = this.at(h.x + r, h.z + r); if (a < 0 || b < 0) return; const parts = h.solids.filter((p) => (p.flat ? p.b0 > 1 && p.t0 < 4 : p.t0 > 0.4 && p.b0 < 1.9));
    for (let j = Math.floor(a / this.n); j <= Math.floor(b / this.n); j++) for (let i = a % this.n; i <= b % this.n; i++) { const k = j * this.n + i, [u, v] = toHouse(h, ...this.mid(k)); if (this.cost[k] && parts.some((p) => { const dx = Math.max(p.x0 - u, 0, u - p.x1), dz = Math.max(p.z0 - v, 0, v - p.z1); return p.flat ? !dx && !dz : dx * dx + dz * dz < R * R; })) this.cost[k] = 0; }
  }
  mid(k) { return [((k % this.n) + 0.5) * SQUARE - this.map.half, (Math.floor(k / this.n) + 0.5) * SQUARE - this.map.half]; }
  at(x, z) { const { n } = this, i = Math.floor((x + this.map.half) / SQUARE), j = Math.floor((z + this.map.half) / SQUARE); return i < 0 || j < 0 || i >= n || j >= n ? -1 : j * n + i; }
  // is it open all the way, straight from one place to the other?
  free(x, z, X, Z) { const l = Math.hypot(X - x, Z - z); for (let d = 1; d < l; d++) if (!this.open(x + (X - x) * d / l, z + (Z - z) * d / l)) return false; return this.open(X, Z); }
  open(x, z) { const k = this.at(x, z); return k >= 0 && (this.cost[k] > 0 || this.room(k, x, z)); }
  // the same, but water he can swim through counts too
  clear(x, z, X, Z) { const l = Math.hypot(X - x, Z - z); for (let d = 1; d <= l; d++) { const a = x + (X - x) * d / l, b = z + (Z - z) * d / l, k = this.at(a, b); if (k < 0 || (!this.cost[k] && !this.room(k, a, b))) return false; } return true; }
  passes(x, z) { const k = this.at(x, z); return k >= 0 && this.cost[k] !== 0; }   // (to walk or to swim)
  // metres (roughly) to (x, z) from every square: Infinity where there is no way, or it is further than `reach`
  field(x, z, reach = Infinity) { return this.flood(x, z, reach).next().value; }
  // the same, a slice at a time: after every `most` squares it stops and gives nothing yet
  *flood(x, z, reach = Infinity, most = Infinity) {
    const { n, cost, y } = this, d = new Float32Array(n * n).fill(Infinity); const from = this.at(x, z); if (from < 0) return d; d[from] = 0; const dist = [0], items = [from];
    const push = (v, k) => { let i = items.length; items.push(k); dist.push(v); while (i) { const p = (i - 1) >> 1; if (dist[p] <= v) break; items[i] = items[p]; dist[i] = dist[p]; i = p; } items[i] = k; dist[i] = v; };
    const pop = () => { const k = items[0], v = dist[0], lk = items.pop(), lv = dist.pop(), m = items.length; if (m) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= m) break; if (c + 1 < m && dist[c + 1] < dist[c]) c++; if (dist[c] >= lv) break; items[i] = items[c]; dist[i] = dist[c]; i = c; } items[i] = lk; dist[i] = lv; } return [v, k]; };
    let done = 0; while (items.length) {
      if (++done % most === 0) yield null; const [v, k] = pop(); if (v > d[k]) continue; const i = k % n, j = (k - i) / n;
      for (let q = 0; q < 8; q++) { const a = i + AROUND[q][0], b = j + AROUND[q][1]; if (a < 0 || b < 0 || a >= n || b >= n) continue; const m = b * n + a; if (!cost[m]) continue; if (q > 3 && !this.slants(i, j, a, b)) continue;
        const l = q > 3 ? SQUARE * Math.SQRT2 : SQUARE; if (Math.abs(y[m] - y[k]) > l * (cost[m] < 0 && cost[k] < 0 ? 0.3 : 0.95) || (cost[m] < 0 !== cost[k] < 0 && !this.wades(k, m, q))) continue; const t = Math.fround(v + l * (Math.abs(cost[m]) + Math.abs(cost[k]) || 1) / 2 + (this.edge(k, m) ? CLIMB : 0));   // (as it is kept: a finer number would look shorter than itself, for ever)
         if (t < d[m] && t < reach) { d[m] = t; push(t, m); } }
    }
    return d;
  }
  // Is there a step too high between a deck and the ground beside it? On foot one gets on a jetty or a bridge where it meets the land
  edge(k, m) {
    if (!this.decks || this.decks[k] === this.decks[m]) return false; const [a, b] = this.decks[k] ? [m, k] : [k, m], id = a * 8 + AROUND.findIndex(([i, j]) => a + j * this.n + i === b);
    this.edges ??= new Map(); let high = this.edges.get(id); if (high !== undefined) return high;
    const [x, z] = this.mid(a), [X, Z] = this.mid(b); let y = this.y[a]; high = false;
    for (let q = 1; q <= 12 && !high; q++) { const g = groundAt(this.map, x + (X - x) * q / 12, z + (Z - z) * q / 12, y + 0.5); if (Math.abs(g - y) > 0.6) high = true; y = g; }
    high ||= Math.abs(y - this.y[b]) > 0.6; this.edges.set(id, high); return high;
  }
  // does the straight line go from the ground onto a deck or off it?
  mixed(x, z, X, Z) { const l = Math.hypot(X - x, Z - z), on = this.decks[this.at(x, z)]; for (let d = 1; d <= l; d++) if (this.decks[this.at(x + (X - x) * d / l, z + (Z - z) * d / l)] !== on) return true; return false; }
  // The way out of where there is no way (a steep stream bed under a parachute, a river's edge): for each such square the one
  // beside it to go to (the furthest along, or he comes back to where he slid in), until one is back on `field`. Asks the ground what sim.js asks: nobody climbs what is too steep, or swims up a fall
  rescue(field) {
    const { n } = this, out = (this.out = new Int32Array(n * n).fill(-1)); let ring = []; for (let k = 0; k < n * n; k++) if (field[k] < Infinity) ring.push(k);
    while (ring.length) { const more = []; for (const k of ring) { const i = k % n, j = (k - i) / n; for (const [a, b] of AROUND) { const m = k + b * n + a; if (i + a < 0 || i + a >= n || j + b < 0 || j + b >= n || field[m] < Infinity || (out[m] >= 0 && !(field[k] < field[out[m]])) || !this.walks(m, k)) continue; if (out[m] < 0) more.push(m); out[m] = k; } } ring = more; }
  }
  // from land into the water or out of it, both ways, between a square and its neighbour q: asked of the ground once, since that never changes
  wades(k, m, q) { const S = (this.shore ??= new Uint8Array(this.n * this.n * 8)), i = k * 8 + q; return (S[i] ||= this.walks(m, k) && this.walks(k, m) ? 1 : 2) === 1; }
  walks(from, to) {
    const { map } = this, [x, z] = this.mid(from), [X, Z] = this.mid(to), l = Math.hypot(X - x, Z - z), dx = (X - x) / l, dz = (Z - z) / l, e = 0.8, deep = (a, b) => { const w = waterAt(map, a, b); return w === null ? 0 : w - heightAt(map, a, b); }; let was = null;
    if (Math.max(Math.abs(x), Math.abs(z)) > map.half - MOVE.margin) return false;
    for (let d = 0; d <= l; d += 1) { const a = x + dx * d, b = z + dz * d, gx = (heightAt(map, a + e, b) - heightAt(map, a - e, b)) / (2 * e), gz = (heightAt(map, a, b + e) - heightAt(map, a, b - e)) / (2 * e), w = deep(a, b); if (gx * dx + gz * dz > 0 && Math.hypot(gx, gz) > MOVE.slope * 0.97 && w < STANDS) return false; const h = w > 0 ? heightAt(map, a, b) + w : null; if (w > STANDS && was !== null && h - was > 0.5) return false; was = h; }
    return true;
  }
  // Out of a closed square between walls, or a yard whose door is too narrow for the squares: `to`, unless a wall stands in between. Then the ground round him is searched in steps of half a
  // metre for the nearest open square, and he heads as far along that way as he can see. Each way found is kept until the houses change
  past(field, x, z, to) {
    const { map } = this; if (!map.houses || this.wheels || this.boats) return to;
    if (to ? !this.walled(x, z, ...to) : !map.houses.list.some((h) => army(h.m) && Math.hypot(h.x - x, h.z - z) < h.r + 30)) return to;
    const ways = (this.alleys ??= new Map()), from = spotOf(x, z); let way = ways.get(from);
    if (way === undefined) {
      const seen = []; way = this.creep(x, z, (X, Z) => { const k = this.at(X, Z); return k >= 0 && this.cost[k] > 0 && field[k] < Infinity; }, MOST, seen);
      if (way) way.forEach(([X, Z], n) => ways.set(spotOf(X, Z), way.slice(n))); else for (const c of seen) ways.set(c, null);
      ways.set(from, way);
    }
    return way ? this.along(way, x, z) : to;
  }
  // as far along a way made of small steps as one can walk straight to; at least two metres off, or he would think he is there
  along(way, x, z) {
    let to = way[Math.min(2, way.length - 1)]; for (let n = way.length - 1; n > 0; n--) if (!this.walled(x, z, ...way[n])) { to = way[n]; break; }
    const d = Math.hypot(to[0] - x, to[1] - z); return d > 2 || d < 0.01 ? to : [x + (to[0] - x) / d * 2, z + (to[1] - z) / d * 2];
  }
  // the shortest way from (x, z) to a place where `there(x, z)`, in steps of half a metre round all that is built, or null. seen: gets the places it has been
  creep(x, z, there, most = MOST, seen = []) {
    const { map } = this, E = STEP, line = [[Math.round(x / E), Math.round(z / E), heightAt(map, x, z), -1]], came = new Set([spotOf(x, z)]); let end = -1;
    for (let q = 0; q < line.length && q < most; q++) {
      const [i, j, y] = line[q]; if (there(i * E, j * E)) { end = q; break; }
      for (const [a, b] of AROUND.slice(0, 4)) {
        const X = (i + a) * E, Z = (j + b) * E, c = spotOf(X, Z); if (came.has(c)) continue;
        const g = groundAt(map, X, Z, y + 0.5); if (Math.abs(g - y) > 0.55) continue;
        const [u, v] = pushOut(map, X, Z, g + 0.4, g + 1.8, 0.35); if (Math.hypot(u - X, v - Z) > 0.3) continue;
        came.add(c); line.push([i + a, j + b, g, q]);
      }
    }
    if (end < 0) { for (const c of came) seen.push(c); return null; }
    const way = []; for (let q = end; q >= 0; q = line[q][3]) way.unshift([line[q][0] * E, line[q][1] * E]); return way;
  }
  // does a wall stand between two places, for somebody as wide as a soldier?
  walled(x, z, X, Z) {
    const { map } = this, l = Math.hypot(X - x, Z - z) || 1, u = (Z - z) / l * 0.35, v = (x - X) / l * 0.35, y = heightAt(map, x, z) + 0.6, up = heightAt(map, X, Z) + 0.6 - y;
    return [-1, 1].some((q) => houseHit(map, x + u * q, y, z + v * q, X - x, up, Z - z));
  }
  // some steps along the way from (x, z), as far as it is open straight ahead (or he cuts a corner through deep water, turns back, and so on for ever): a place to head for, or null when there is no way or he is there
  next(field, x, z, steps = 3) {
    const { n } = this; let k = this.at(x, z); if (k < 0) return null; if (!(field[k] < Infinity)) { if (this.out?.[k] >= 0) return this.past(field, x, z, this.mid(this.out[k])); let best = -1; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const m = k + b * n + a; if (m >= 0 && m < field.length && field[m] < (best < 0 ? Infinity : field[best])) best = m; } return this.past(field, x, z, best < 0 ? null : this.mid(best)); }
    if (field[k] < SQUARE) return null; for (let s = 0; s < steps; s++) { let best = k; const i = k % n, j = (k - i) / n; for (let q = 0; q < 8; q++) { const a = i + AROUND[q][0], b = j + AROUND[q][1]; if (a < 0 || b < 0 || a >= n || b >= n) continue; if (q > 3 && !this.slants(i, j, a, b)) continue; const m = b * n + a; if (field[m] < field[best] && !(field[k] - field[m] < CLIMB && this.edge(k, m))) best = m; } if (best === k || (s && (!this.clear(x, z, ...this.mid(best)) || (this.decks && this.mixed(x, z, ...this.mid(best)))))) break; k = best; } return this.mid(k);
  }
}
// does a boat have to keep off it there? (only its own rectangle and a boat's half width: beside a jetty is where one lies)
// Under a bridge that is high enough it goes between the legs
const planks = (h, x, z, w) => { if (h.b.every((b) => b.k === K.fence)) return false; const [u, v] = toHouse(h, x, z), long = h.d * M.cell / 2; if (Math.abs(u) < 9 && Math.abs(v) < long + 3.4 && !h.b.some((b) => b.k === K.mooring)) return h.b.some((b) => { if (b.st === GONE) return false; const d = Math.abs((b.j + 0.5) * M.cell - long - v); return POSTS.has(b.k) ? d < 2.7 && Math.abs(u) < 6 : d < 2.5 && Math.abs(u) < 5 && (b.k === K.deck || RISES[b.k] > 0 || b.k === K.ramp) && h.y + b.f * M.storey + b.h - 0.6 < w + 3.4; }); return Math.abs(u) < h.w * M.cell / 2 + 3.4 && Math.abs(v) < h.d * M.cell / 2 + 3.4; }, fenced = (h, x, z) => { const [u, v] = toHouse(h, x, z); return Math.abs(u) < h.w * M.cell / 2 && Math.abs(v) < 2.5; };
// Someone has got into a house and has nowhere to go in it: the doorway he sees that is nearest, and then the ground outside
export function wayOut(map, s) {
  if (!map.houses || ceiling(map, s.x, s.z, s.y + 1) > s.y + 5) return null;   // (a hangar is as good as outside)
  let best = null, least = Infinity;
  for (const h of map.houses.list) { if (h.works) continue; const [a, b] = toHouse(h, s.x, s.z); if (Math.abs(a) > h.w * M.cell / 2 || Math.abs(b) > h.d * M.cell / 2) continue;
    for (const q of h.b) { if (q.f || (q.k !== K.door && q.k !== K.gate && q.k !== K.inner_door)) continue; const [cx, , cz] = spot(h, q), [ux, uz] = [[0, 1], [1, 0], [0, -1], [-1, 0]][q.s], dx = cx + ux * 1.5 - a, dz = cz + uz * 1.5 - b, inner = q.k === K.inner_door, side = inner && dx * ux + dz * uz < 0 ? -1 : 1, d = Math.hypot(dx, dz) + (inner ? 30 : 0), to = toWorld(h, a + dx, b + dz); if (d >= least || houseHit(map, s.x, s.y + 1, s.z, to[0] - s.x, 0, to[1] - s.z)) continue;
      least = d; best = toWorld(h, a + dx + ux * side * 1.6, b + dz + uz * side * 1.6); if (Math.abs(dx * uz - dz * ux) > 0.3 && Math.hypot(dx, dz) > 0.7) best = toWorld(h, a + dx - ux * side * 0.6, b + dz - uz * side * 0.6); } }
  return best;
}
// Flags and bases for a map that has none of its own (meta.battle): along the line through the spawn where the ground
// is best, the two bases about 380 m apart and five flags between them.
const LAYOUT = [[-125, 25], [-45, -80], [0, 45], [45, -75], [125, 20]], BASE = 190;
export function lay(map, nav) {
  if (map.meta.battle) return map.meta.battle; const s = map.meta.spawn, c = map.meta.course, home = nav.field(s.x + 30, s.z + 5), reach = map.half - 60; let best = null, least = Infinity;
  const flat = (x, z) => { let v = 0; for (const [a, b] of [[6, 0], [-6, 0], [0, 6], [0, -6]]) { const q = waterAt(map, x + a, z + b); v += Math.abs(heightAt(map, x + a, z + b) - heightAt(map, x, z)) + (q !== null && q > heightAt(map, x + a, z + b) ? 3 : 0); } return v; };
  const woods = (x, z) => { let n = 0; for (const k of near(map, x, z, 16)) if ((map.trees.x[k] - x) ** 2 + (map.trees.z[k] - z) ** 2 < 256) n++; return Math.max(0, n - 2); };   // (a tree or two is good cover, a wood hides the flag)
  const settle = (x, z) => { let at = null, low = Infinity; for (let b = -42; b <= 42; b += 6) for (let a = -42; a <= 42; a += 6) { const X = x + a, Z = z + b, k = nav.at(X, Z); if (k < 0 || !(home[k] < Infinity) || Math.max(Math.abs(X), Math.abs(Z)) > reach || (c && Math.abs(X - c.x) < 28 && Z > c.z - 18 && Z < c.z + 36)) continue; const v = Math.hypot(a, b) * 0.12 + flat(X, Z) * 1.4 + woods(X, Z) * 0.9; if (v < low) { low = v; at = { x: X, z: Z }; } } return at && [at, low]; };
  for (let k = 0; k < 24; k++) { const t = k / 24 * Math.PI * 2, S = Math.sin(t), C = Math.cos(t), put = ([a, b]) => settle(s.x + S * a + C * b, s.z + C * a - S * b), all = [[-BASE, 0], [BASE, 0], ...LAYOUT].map(put); if (all.some((q) => !q)) continue; const v = all.reduce((n, q) => n + q[1], 0) + Math.abs(home[nav.at(all[0][0].x, all[0][0].z)] - home[nav.at(all[1][0].x, all[1][0].z)]) * 0.1; if (v < least) { least = v; best = all.map((q) => q[0]); } }
  return best && { bases: best.slice(0, 2), flags: best.slice(2) };
}
