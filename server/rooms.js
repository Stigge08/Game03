// The way about inside a house, for the bots: from its doors, up the stairs, to a place at every window. Looked at in steps of half
// a metre with the same questions the match asks of whoever walks there, so holes, rubble and lost floors count too. Worked out for a
// house when somebody first wants in, a little in each tick, and again some time after something broke.
import { K, M, GONE, cellAt, overhead, pushOut, toHouse, toWorld } from '../shared/houses.js';
import { meet } from '../shared/bullets.js';
import { groundAt } from '../shared/sim.js';
import { STEP_UP } from '../shared/windows.js';
import { heightAt } from '../shared/terrain.js';

const STEP = 0.5, SLICE = 40, AFRESH = 8 * 60;   // m; places looked at in one tick; ticks before a house that was hit is looked at again
const WAYS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]], OUT = [[0, 1], [1, 0], [0, -1], [-1, 0]];
export class Rooms {
  constructor() { this.plans = new WeakMap(); this.jobs = []; }
  // { again, at: [{ x, y, z, from }], posts: [{ n, x, y, z, yaw, floor }] }, or null while it isn't ready. from: the place before it on the way in (-1: outside the door)
  of(map, h, now) {
    let q = this.plans.get(h); if (!q || (!q.run && q.plan.again !== h.again && now - q.since > AFRESH)) { q = { run: this.explore(map, h), plan: null, since: now }; this.plans.set(h, q); this.jobs.push(q); } return q.plan;
  }
  update() { const q = this.jobs[0]; if (!q) return; const o = q.run.next(); if (o.done) { q.plan = o.value; q.run = null; this.jobs.shift(); } }
  *explore(map, h) {
    const again = h.again, at = [], known = new Map(), X = h.w * M.cell / 2, Z = h.d * M.cell / 2, doors = [], key = (i, j, y) => `${i} ${j} ${Math.round((y - h.y) / 1.2)}`;
    const stands = (a, b, y0) => { const [x, z] = toWorld(h, a, b), y = groundAt(map, x, z, y0); if (Math.abs(y - y0) > 0.46) return null; const p = pushOut(map, x, z, y + 0.42, y + 1.8, 0.3); return Math.abs(p[0] - x) + Math.abs(p[1] - z) > 1e-6 || overhead(map, x, z, y + 0.6, y + 1.8, 0.2) ? null : { x, y, z }; };
    const ring = []; for (const b of h.b) if (b.f === 0 && (b.k === K.door || b.k === K.gate)) { const [cx, cz] = cellAt(h, b), [u, v] = OUT[b.s], a = cx + u * 3, c = cz + v * 3, [x, z] = toWorld(h, a, c), o = stands(a, c, heightAt(map, x, z)); doors.push([cx, cz, u, v]); if (!o) continue; const i = Math.round(a / STEP), j = Math.round(c / STEP); known.set(key(i, j, o.y), at.length); ring.push(at.length); at.push({ ...o, i, j, from: -1, d: 0 }); }
    const inside = (a, b) => (Math.abs(a) < X && Math.abs(b) < Z) || doors.some(([x, z, u, v]) => { const p = (a - x) * u + (b - z) * v, q = (a - x) * v - (b - z) * u; return p > 0 && p < 3.1 && Math.abs(q) < 0.3; });
    for (let n = 0; n < ring.length; n++) {   // (nearest first, near enough: a ring at a time)
      if (n % SLICE === SLICE - 1) yield; const k = ring[n], o = at[k]; for (const [di, dj] of WAYS) {
        const i = o.i + di, j = o.j + dj, a = i * STEP, b = j * STEP; if (!inside(a, b)) continue; if (known.has(key(i, j, o.y))) continue; const half = stands(a - di * STEP / 2, b - dj * STEP / 2, o.y), q = half && stands(a, b, half.y); if (!q) continue; const w = key(i, j, q.y); if (known.has(w)) continue;
        if (di && dj && (!stands(o.i * STEP, b, o.y) || !stands(a, o.j * STEP, o.y))) continue; known.set(w, at.length); ring.push(at.length); at.push({ ...q, i, j, from: k, d: o.d + (di && dj ? 0.71 : 0.5) });
      }
    }
    yield; const posts = []; for (const b of h.b) {
      if ((b.k !== K.window && b.k !== K.wide) || b.st === GONE) continue; const [cx, cz] = cellAt(h, b), [u, v] = OUT[b.s], i = Math.round((cx + u) / STEP), j = Math.round((cz + v) / STEP), n = known.get(key(i, j, h.y + b.f * M.storey)); if (n === undefined) continue;
      const o = at[n], q = toWorld(h, cx + u * 14, cz + v * 14), yaw = Math.atan2(q[0] - o.x, q[1] - o.z), y = o.y + 1.58; if (meet(map, o.x, y, o.z, q[0], y - (b.f ? 1.2 : 0), q[1])) continue; posts.push({ n, x: o.x, y: o.y, z: o.z, yaw, floor: b.f }); yield;   // (not one with a wall or a hill before it)
    }
    // the windows one can climb in by from the ground: out: where he starts his run; n: the place inside
    const wins = []; for (const [k, b] of h.b.entries()) {
      if (b.k !== K.window || b.st === GONE || b.f) continue; const [cx, cz] = cellAt(h, b), [u, v] = OUT[b.s], y = h.y; let n; for (const d of [0.5, 0, 1]) n ??= known.get(key(Math.round((cx + u * d) / STEP), Math.round((cz + v * d) / STEP), y)); if (n === undefined) continue;
      const out = [3.9, 2.9].map((d) => { const a = cx + u * d, c = cz + v * d, [x, z] = toWorld(h, a, c); return stands(a, c, heightAt(map, x, z)); }); if (out.every((o) => o && o.y < y + 0.3 && o.y > y - STEP_UP + 0.08)) wins.push({ block: k, n, out: { ...out[0], win: k } }); yield;
    }
    return { again, at, posts, wins };
  }
  // the way in to place n, from outside the door: [[x, z, y] ...]
  way(plan, n) { const l = []; for (let k = n; k >= 0; k = plan.at[k].from) l.push(plan.at[k]); return l.reverse(); }
  // the same for one who comes from s: by the door, or by a window if that is `spare` metres shorter
  by(plan, n, s, spare = 2) {
    const door = this.way(plan, n), long = (l) => l.reduce((m, o, k) => m + (k ? Math.hypot(o.x - l[k - 1].x, o.z - l[k - 1].z) : Math.hypot(o.x - s.x, o.z - s.z)), 0); let best = door, least = long(door) - spare;
    for (const w of plan.wins) { const up = this.way(plan, w.n); if (up[0] !== door[0]) continue; let k = 0; while (k + 1 < up.length && k + 1 < door.length && up[k + 1] === door[k + 1]) k++; const l = [w.out, ...up.slice(k).reverse(), ...door.slice(k + 1)], d = long(l); if (d < least) { least = d; best = l; } } return best;
  }
  // the place of the plan he stands nearest to, or -1
  nearest(plan, s, most = 1.2) { let best = -1, least = most; plan.at.forEach((o, k) => { if (Math.abs(o.y - s.y) > 0.7) return; const d = Math.hypot(o.x - s.x, o.z - s.z); if (d < least) { least = d; best = k; } }); return best; }
  // the house he is in, or null
  house(map, s) { for (const h of map.houses?.list || []) { if (h.works) continue; const [a, b] = toHouse(h, s.x, s.z); if (Math.abs(a) < h.w * M.cell / 2 && Math.abs(b) < h.d * M.cell / 2 && s.y > h.y - 1.5) return h; } return null; }
}
