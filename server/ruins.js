// Houses breaking (shared/houses.js): which pieces of a wall, floor or roof a blast or a bullet takes out, what falls when
// nothing holds it any more, and the house that comes down as a whole. Decided here, told to everyone block by block
// (S.BREAK); whoever comes later gets the houses as they are now (S.HOUSES).
import { workOf } from '../shared/works.js';
import { BLASTS, BOOM } from '../shared/blast.js';
import { heading } from '../shared/car.js';
import { BODY, TANK } from '../shared/tank.js';
import { DAMAGED, GONE, K, M, WHOLE, army, bit, bits, change, gridOf, kindOf, placed, quarter, toHouse, toWorld as inWorld, topAt } from '../shared/houses.js';
import { heightAt } from '../shared/terrain.js';
import { TICK_RATE } from '../shared/sim.js';
import { falling, gone, skeleton } from './stands.js';

// How much a piece stands (blast.js, `breaks`: a rocket is 95 where it strikes), for what the house is built of: plaster over
// rubble, stone, boards, concrete, sheet metal. And what has no pieces, as a whole
const PIECE = { wall: [32, 44, 25, 75, 30], gable: [32, 44, 25, 75, 30], corner: [46, 60, 30, 110, 60], band: [46, 56, 32, 95, 55], inner: [15, 15, 15, 30, 15], floor: [40, 40, 40, 85, 40], roof: [28, 28, 28, 85, 28], rampart: [90, 90, 90, 90, 90], deck: [70, 70, 70, 70, 70] };
const TOUGH = { wall: 100, floor: 110, gable: 60, eaves: 25, ridge: 30, stairs: 130, rail: 15, rail_end: 15, fuel: 260, vault: 500, vault_end: 500, hut_roof: 200, hut_gable: 120, fence: 14, ramp: 45, pile: 38, deck_rise_l: 45, deck_rise_r: 45, deck_climb_l: 45, deck_climb_r: 45, girder: 40, post_6: 50, post_14: 60, post_24: 70, fender: 20, mooring: 12 };   // (wall: the gate; floor: those round the stairs)
const BULLET = 1, SPREAD = 0.28;   // a bullet takes that much from the piece it strikes, and SPREAD of it from those beside: some 20 for a board, 45 for a stone
const S = TICK_RATE, CREAK = Math.round(0.8 * S), GIVES = [0, 0.5, 0.54, 0.58];   // from the first creak to the fall of the house; and how much of its ground storey a house of so many storeys can lose
const SHAKEN = 0.62, DROPS = 0.75;   // a piece with less than SHAKEN of its strength left beside a fresh hole falls out a moment later, DROPS of them
export class Ruins {
  constructor(game, luck = Math.random) { this.game = game; this.luck = luck; this.frames = new WeakMap(); this.open(); }
  // hurt: house => what is left of each block that was hit: one number, or one for each piece; due: houses to look at again, and
  // when; parts: what has come loose and when it falls: { h, at, cells: [[block, piece or -1]] }; landing: where it hits the floor
  // below, and when; falls: houses coming down, and when (0: it has)
  open() { this.hurt = new Map(); this.due = new Map(); this.falls = new Map(); this.parts = []; this.landing = []; this.rammed = new WeakSet(); }   // rammed: a tank went through it, and shook all of it
  get map() { return this.game.current.map; }
  frame(h) { let f = this.frames.get(h); if (!f) this.frames.set(h, (f = skeleton(h))); return f; }
  of(h, n) {
    let v = this.hurt.get(h); if (!v) this.hurt.set(h, (v = [])); if (v[n] !== undefined) return v[n]; const b = h.b[n], g = gridOf(b, h.m), k = kindOf(b); if (b.f === 0 && k === 'floor') return (v[n] = null);
    return (v[n] = g ? Float32Array.from({ length: g.n }, () => PIECE[k][h.m] * (0.6 + this.luck() * 0.8)) : TOUGH[k] ?? null);   // (no two pieces alike)
  }
  // the strength of a piece of block n as it was built, and which pieces are out of it
  sound(h, n) { const b = h.b[n], k = kindOf(b); return gridOf(b, h.m) ? PIECE[k][h.m] : TOUGH[k] ?? null; }
  gone(h, n) { return gone(h, h.b[n]); }
  // Block n is hit: take(x, y, z, d, e) says how much from a piece whose middle is there, d metres off, its edge e (all in the
  // house's frame). Returns what it is now, as `change` wants it, or null if it looks the same. shaken: pieces that hold only just
  hit(h, n, x, y, z, take, shaken = null) {
    const b = h.b[n], v = this.of(h, n); if (v === null) return null; const g = gridOf(b, h.m), off = (p) => { const X = Math.max(p.x0 - x, 0, x - p.x1), Z = Math.max(p.z0 - z, 0, z - p.z1), Y = Math.max(Math.min(p.b0, p.b1) - y, 0, y - Math.max(p.t0, p.t1)); return Math.sqrt(X * X + Y * Y + Z * Z); };
    if (!g) { if (b.st === GONE) return null; const e = Math.min(99, ...h.made[n].parts.map(off)), d = take(x, y, z, e, e); if (d <= 0) return null; this.hurt.get(h)[n] = v - d; return v - d <= 0 ? [n, GONE, 0] : null; }
    const was = gone(h, b), full = PIECE[kindOf(b)][h.m]; let m = was;
    for (let c = 0; c < g.n; c++) {
      if (bit(was, c)) continue; const p = placed(h, b, g.cells[c]), X = (p.x0 + p.x1) / 2, Y = (p.b0 + p.t0 + p.b1 + p.t1) / 4, Z = (p.z0 + p.z1) / 2, d = take(X, Y, Z, Math.max(0, Math.sqrt((X - x) ** 2 + (Y - y) ** 2 + (Z - z) ** 2) - 0.2), off(p)); if (d <= 0) continue;
      const i = c % g.w, thin = (i > 0 && bit(g.none, c - 1)) || (i < g.w - 1 && bit(g.none, c + 1)) || (c >= g.w && bit(g.none, c - g.w)) || (c + g.w < g.n && bit(g.none, c + g.w)); if ((v[c] -= d * (thin ? 1.3 : 1)) <= 0) m |= 1 << c; else if (shaken && v[c] < full * SHAKEN) shaken.push([n, c]);   // (beside a window or a door there is less to hold it)
    }
    m >>>= 0; return m === was ? null : this.left(h, n, m);
  }
  // block n without the pieces m: it counts as gone when no more than the lowest row is left of it
  left(h, n, m) { const g = gridOf(h.b[n], h.m); m = (m & ~g.none) >>> 0; return (m | g.none | (g.low !== g.all ? (1 << g.w) - 1 : 0)) >>> 0 === g.all ? [n, GONE, m] : [n, DAMAGED, m]; }
  // After a blast: its damage to what is within reach, less with the distance, and not the same to all sides: no two holes are alike.
  // What it only shook loose falls out over the next moments
  blast(kind, x, y, z, by, impact) {
    const [power, reach] = BLASTS[kind].breaks || [], { luck } = this; if (!power || !this.map.houses) return; const P = power * (0.85 + luck() * 0.4), a1 = luck() * 6.3, a2 = luck() * 6.3, a3 = luck() * 6.3;
    for (const h of this.map.houses.list) {
      if ((h.x - x) ** 2 + (h.z - z) ** 2 > (h.r + reach) ** 2 || y > h.y + h.top + reach) continue; const [a, c] = toHouse(h, x, z), v = y - h.y, list = [], shaken = [], near = new Set();
      const take = (X, Y, Z, d) => { if (d >= reach) return 0; const u = Math.atan2(Y - v, X - a + Z - c), f = 1 + 0.2 * Math.cos(2 * u + a1) + 0.16 * Math.cos(3 * u + a2) + 0.1 * Math.cos(5 * u + a3); return P * f * (1 - Math.max(0, d - 0.3) / (reach - 0.3)) ** 2; };
      for (const p of h.solids) if (a > p.x0 - reach && a < p.x1 + reach && c > p.z0 - reach && c < p.z1 + reach && v > Math.min(p.b0, p.b1) - reach && v < Math.max(p.t0, p.t1) + reach) near.add(p.block);
      h.b.forEach((b, n) => {
        if (!near.has(b)) return;
        // The blast sits short of the surface. Only the struck rampart block uses the exact contact point.
        let o;
        if (kind === BOOM.rocket && impact?.house === h && impact.block === b && b.k === K.rampart) {
          const [u, w] = toHouse(h, impact.x, impact.z);
          o = this.hit(h, n, u, impact.y - h.y, w, (X, Y, Z, d, edge) => edge < 1e-5 ? 999 : take(X, Y, Z, d), shaken);
        } else o = this.hit(h, n, a, v, c, take, shaken);
        if (o) list.push(o);
      });
      if (!list.length) continue;
      h.by = by;
      this.tell(h, list, 0, [x, y, z]);
      for (const o of this.clumps(h, shaken.filter(() => luck() < DROPS), () => 3 + Math.floor(luck() * 8))) this.parts.push({ h, at: this.game.tick + Math.round((0.4 + luck() ** 1.4 * 1.4) * S), cells: o });
    }
  }
  // these pieces, as clumps that hang together, each of no more than most() pieces
  clumps(h, cells, most) {
    const key = (n, c) => n * 64 + c + 1, want = new Set(cells.map(([n, c]) => key(n, c))), out = [], at = new Map(); for (const o of this.frame(h)) if (want.has(key(o.n, o.c))) at.set(key(o.n, o.c), o);
    for (const [k, o] of at) { if (!want.has(k)) continue; want.delete(k); const some = [o], limit = most(); for (let i = 0; i < some.length && some.length < limit; i++) for (const q of [...some[i].side.flat(), ...some[i].under, ...some[i].on]) { const K = key(q.n, q.c); if (some.length < limit && want.delete(K)) some.push(q); } out.push(some.map((q) => [q.n, q.c])); } return out;
  }
  // A tank drives through: what of these blocks its hull reaches is pushed out, and what that carried falls by itself (settle)
  crush(h, blocks, c, by) {
    if (workOf(h) === 'bridge') return false;
    const yaw = heading(c), s = Math.sin(yaw), k = Math.cos(yaw), foot = c.y - TANK.cog, list = [], X = c.x + s * BODY.box.front, Z = c.z + k * BODY.box.front, [a, b] = toHouse(h, X, Z), v = c.y - h.y;
    const take = (x, y, z) => { const [wx, wz] = inWorld(h, x, z), dx = wx - c.x, dz = wz - c.z, A = dx * k - dz * s, D = dx * s + dz * k, up = h.y + y - foot; return Math.abs(A) < BODY.box.side + 0.45 && D < BODY.box.front + 0.95 && D > BODY.box.back - 0.95 && up > 0.2 && up < 3.3 ? 999 : 0; };
    h.b.forEach((q, n) => { if (!blocks.has(q)) return; const g = gridOf(q, h.m), o = this.hit(h, n, a, v, b, g ? take : () => 999); if (o) list.push(o); }); if (!list.length) return false; h.by = by; this.rammed.add(h); this.tell(h, list, 1, [X, foot + 1, Z]); return true;
  }
  // a car at speed goes through a fence (car.js, `fences`)
  snap(h, blocks, c, by) {
    if (workOf(h) === 'bridge') return false;
    const list = blocks.filter((b) => b.st !== GONE).map((b) => [h.b.indexOf(b), GONE, 0]);
    if (!list.length) return;
    h.by = by;
    this.tell(h, list, 1, [c.x, c.y, c.z]);
  }
  // A tank ran into its stone at v m/s: it holds, but what is struck cracks or falls out, the faster the more, once each time. The
  // hole is narrower than the tank, and the posts take little: from one blow it never gets in
  ram(h, x, y, z, v, by) {
    if (workOf(h) === 'bridge') return false;
    if (army(h.m)) return false;   // (a base's walls: driving into them does nothing)
    const [a, b] = toHouse(h, x, z), n = Math.min(75, v * 7), up = y + 0.2 - h.y, list = []; h.b.forEach((q, i) => { const post = kindOf(q) === 'corner' ? 0.35 : 1, o = this.hit(h, i, a, up, b, (X, Y, Z, _, e) => post * n * Math.max(0, 1 - e / 1.5)); if (o) list.push(o); }); if (!list.length) return false; h.by = by; this.tell(h, list, 1, [x, y, z]); return true;
  }
  // a bullet struck block b
  bullet(h, b, x, y, z, by) { const [a, c] = toHouse(h, x, z), o = gridOf(b, h.m) && this.hit(h, h.b.indexOf(b), a, y - h.y, c, (X, Y, Z, _, d) => (d < 0.02 ? BULLET : d < 0.2 ? BULLET * SPREAD : 0)); if (o) { h.by = by; this.tell(h, [o], 5, [x, y, z]); } }
  // why: 0 a blast (at), 1 it came loose and falls, 2 the whole house comes down (at: from its middle a metre towards where it leans),
  // 3 it is about to (nothing changes yet), 4 it was put right as a whole, 5 bullets, 6 a piece was put back
  tell(h, list, why, at = [h.x, h.y, h.z]) {
    const { game, map } = this; change(map, h, list); game.broken(game.breakMessage(map.houses.list.indexOf(h), list, why, at));
    if (why === 4 || why === 6 || why === 7) return;
    this.due.set(h, Math.min(this.due.get(h) ?? Infinity, game.tick + 2)); for (const g of game.combat.nades) if ((g.x - h.x) ** 2 + (g.z - h.z) ** 2 < h.r * h.r) g.still = false;   // (what lay on a floor falls with it)
  }
  // whose doing the fall of a house is, for someone it hurts
  whose(h, p) { return h.by && this.game.players.get(h.by.id) === h.by ? h.by : p; }
  // a fall hurts those whom `where(u, w, v)` holds for (their place in the house's own frame, v above its ground floor)
  under(h, n, where) { for (const p of this.game.players.values()) { if (!p.alive || p.s.dead || p.s.air || p.s.ride || this.game.tick < p.safeTill) continue; const [u, w] = toHouse(h, p.s.x, p.s.z); if (where(u, w, p.s.y - h.y)) this.game.combat.harm(p, this.whose(h, p), n, p.s.yaw, 16, { x: h.x, z: h.z }); } }
  // how much of what bears the house on the ground is gone, 0 to 1, and towards which side most of it is
  lost(h) {
    let all = 0, out = 0, x = 0, z = 0; for (const b of h.b) { const k = kindOf(b), w = b.f === 0 && (k === 'wall' ? 2 : k === 'corner' ? 1 : 0); if (!w) continue; all += w; const g = gridOf(b, h.m), o = g ? w * bits(gone(h, b) & ~g.none) / g.solid : b.st === GONE ? w : 0; out += o; if (k === 'wall') { const [u, v] = quarter(b.s, 0, 1); x += u * o; z += v * o; } } return { part: all ? out / all : 0, x, z };
  }
  // what nothing carries any more comes loose, part by part: what hangs together falls together
  settle(h) {
    const taken = new Set(this.parts.filter((o) => o.h === h).flatMap((o) => o.cells.map(([n, c]) => n * 64 + c + 1))), cells = []; for (const [n, m] of falling(h, this.frame(h))) { if (m < 0) { if (!taken.has(n * 64)) cells.push([n, -1]); continue; } for (let c = 0; c < 32; c++) if (bit(m, c) && !taken.has(n * 64 + c + 1)) cells.push([n, c]); }
    for (const o of this.clumps(h, cells, () => 400)) this.parts.push({ h, at: this.game.tick + Math.round((0.06 + this.luck() * 0.32) * S), cells: o });
  }
  // a part falls: it is gone from where it was, and soon strikes whoever is below
  drop({ h, cells }) {
    const by = new Map(); let n = 0; const B = { x0: 99, x1: -99, z0: 99, z1: -99, y: 99 };
    for (const [k, c] of cells) { const b = h.b[k], g = gridOf(b, h.m); if (c < 0 ? b.st === GONE : bit(gone(h, b), c)) continue; n += c < 0 ? 6 : 1; for (const p of c < 0 ? h.made[k].parts : [placed(h, b, g.cells[c])]) { B.x0 = Math.min(B.x0, p.x0); B.x1 = Math.max(B.x1, p.x1); B.z0 = Math.min(B.z0, p.z0); B.z1 = Math.max(B.z1, p.z1); B.y = Math.min(B.y, p.b0, p.b1); } by.set(k, c < 0 ? -1 : ((by.get(k) ?? gone(h, b)) | (1 << c)) >>> 0); }
    if (!by.size) return; this.tell(h, [...by].map(([k, m]) => (m === -1 ? [k, GONE, 0] : this.left(h, k, m))), 1); if (n >= 3) this.landing.push({ h, ...B, at: this.game.tick + Math.round(0.45 * S), n: Math.min(60, 14 + n * 4) });
  }
  update() {
    const now = this.game.tick, has = (h) => this.map.houses?.list.includes(h); for (const [h, at] of this.falls) if (at && now >= at) { if (has(h)) this.down(h); else this.falls.delete(h); }
    for (const [h, at] of this.due) { if (now < at) continue; this.due.delete(h); if (!has(h)) continue; this.settle(h); if (!this.falls.has(h) && this.lost(h).part >= GIVES[Math.min(3, h.n)] * (this.rammed.has(h) ? 0.5 : 1)) this.give(h); }
    if (this.parts.length) { const fall = this.parts.filter((o) => now >= o.at); if (fall.length) { this.parts = this.parts.filter((o) => now < o.at); for (const o of fall) if (has(o.h)) this.drop(o); } }
    if (this.landing.length) { const hits = this.landing.filter((o) => now >= o.at); if (hits.length) { this.landing = this.landing.filter((o) => now < o.at); for (const o of hits) if (has(o.h)) this.under(o.h, o.n, (u, w, v) => u > o.x0 - 0.3 && u < o.x1 + 0.3 && w > o.z0 - 0.3 && w < o.z1 + 0.3 && v < o.y - 0.4 && v > o.y - 3.6); } }
    if (now % 20 === 0 && this.map.houses) for (const h of this.map.houses.list) if (!this.frames.has(h)) { this.frame(h); break; }   // (what touches what, worked out ahead: one house at a time)
  }
  // it begins to give way: a creak and falling dust, time to run
  give(h) { if (h.works || this.falls.has(h) || h.b.some((b) => b.k === K.rampart) || h.b.every((b) => b.f === 0 || b.st === GONE)) return false; this.falls.set(h, this.game.tick + CREAK); this.game.broken(this.game.breakMessage(this.map.houses.list.indexOf(h), [], 3, [h.x, h.y, h.z])); return true; }
  // block n as it is when it has fallen: nothing left of it, or a jagged stump
  whole(h, n) { const g = gridOf(h.b[n], h.m); if (!g) return [n, GONE, 0]; let m = h.b[n].f ? g.all : gone(h, h.b[n]) | g.low; if (g.low !== g.all) for (let i = 0; i < g.w; i++) if (this.luck() < 0.3) m |= 1 << i; return [n, GONE, (m & ~g.none) >>> 0]; }
  // The whole house: everything above the ground storey, the roof and most of the walls. What is left is rubble as high as the
  // house was tall, stumps, and here and there a jagged piece of wall
  down(h) {
    const L = this.lost(h); this.falls.set(h, 0); this.parts = this.parts.filter((o) => o.h !== h); const { map, game, luck } = this, list = [], C = M.cell / 2, inside = (o, r) => { const [u, w] = toHouse(h, o.x, o.z); return Math.abs(u) < h.w * C + r && Math.abs(w) < h.d * C + r; }, cars = map.cars?.filter((c) => inside(c, 0.5)) || [];
    h.b.forEach((b, n) => {
      const k = kindOf(b), g = gridOf(b, h.m); if (!g && !(k in TOUGH)) return;
      if (b.f === 0 && k === 'wall' && g && b.st !== GONE && luck() < 0.35) { let m = b.m, up = 1 + Math.floor(luck() * g.h); for (let i = 0; i < g.w; i++) { for (let j = up; j < g.h; j++) m |= 1 << (j * g.w + i); up = Math.max(1, Math.min(g.h - 1, up + Math.round((luck() - 0.5) * 3))); } list.push(this.left(h, n, (m | gone(h, b)) >>> 0)); return; }
      if (b.f > 0 || k !== 'floor') { if (b.st !== GONE || (b.f > 0 && g && gone(h, b) !== g.all)) list.push(this.whole(h, n)); return; }
      const u = (b.i + 0.5) * M.cell - h.w * C, w = (b.j + 0.5) * M.cell - h.d * C; if (cars.some((c) => { const [p, q] = toHouse(h, c.x, c.z), r = C + (c.kind === 2 ? 3.6 : 2.3); return Math.abs(p - u) < r && Math.abs(q - w) < r; })) return; list.push([n, luck() < 0.25 + h.n * 0.2 ? GONE : DAMAGED, 0]);   // (no heap where a car stands: it is crushed instead)
    });
    const caught = [...game.players.values()].filter((p) => p.alive && !p.s.air && !p.s.ride && inside(p.s, 0.2) && p.s.y > h.y - 1 && p.s.y < h.y + h.top + 2).map((p) => [p, p.s.y - h.y]); const l = Math.sqrt(L.x * L.x + L.z * L.z) || 1, a = luck() * 6.3, X = L.x / l + Math.cos(a) * 0.45, Z = L.z / l + Math.sin(a) * 0.45, q = Math.sqrt(X * X + Z * Z) || 1; this.tell(h, list, 2, [h.x + (X * h.c + Z * h.s) / q, h.y, h.z + (Z * h.c - X * h.s) / q]);   // (towards the side that lost most, and never quite the same way)
    // those inside: under it all few live, on top of it more do. Then whoever is in the rubble lies or stands on it
    for (const [p, v] of caught) { const over = Math.max(0, h.n - Math.floor(v / M.storey + 0.2)); if (!p.s.dead && game.tick >= p.safeTill) game.combat.harm(p, this.whose(h, p), 40 + over * 45, p.s.yaw, 16, { x: h.x, z: h.z }); }
    for (const [{ s }] of caught) { const y = topAt(map, s.x, s.z, h.y + 1.4, heightAt(map, s.x, s.z)); if (s.y < y) { s.y = Math.fround(y); s.vy = 0; } } for (const c of cars) game.garage.hurt(c, c.kind === 2 ? 9 : 70, h.by);
  }
  // as it was built, or as broken as the map has it (h.built, terrain.js)
  mend(h) { const list = h.b.flatMap((b, n) => { const [st, m] = h.built?.[n] || [WHOLE, 0]; return b.st !== st || b.m !== m ? [[n, st, m]] : []; }); this.hurt.delete(h); this.rammed.delete(h); this.due.delete(h); this.falls.delete(h); this.parts = this.parts.filter((o) => o.h !== h); if (list.length) this.tell(h, list, 4); return list.length > 0; }
  mendAll() { for (const h of this.map.houses?.list || []) this.mend(h); }
}
