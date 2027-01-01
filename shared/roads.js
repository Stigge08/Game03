// Roads and woods as they are changed by hand in the editor: a road drawn, bent or partly taken away, trees planted or cleared with a
// brush. A road is [half width, x, z, x, z, …], at most 40 points; those drawn or bent by hand are `meta.paths` and stay when the others are
// found anew (lay.js). Only the editor asks; what comes out is kept in the map.
import { deckAt, workOf } from './works.js';
import { toHouse, toWorld } from './houses.js';

const WIDE = 2.7, MOST = 40, r1 = (v) => Math.round(v * 10) / 10 + 0, len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const pointsOf = (q) => { const p = []; for (let i = 1; i + 1 < q.length; i += 2) p.push([q[i], q[i + 1]]); return p; };
export const even = (p, step) => { const out = [p[0]]; let left = step; for (let i = 1; i < p.length; i++) { let a = p[i - 1]; const b = p[i]; for (let l = len(a, b); l >= left; l = len(a, b)) { a = [a[0] + (b[0] - a[0]) * left / l, a[1] + (b[1] - a[1]) * left / l]; out.push(a); left = step; } left -= len(a, b); } if (len(out.at(-1), p.at(-1)) > step * 0.4 || out.length < 2) out.push(p.at(-1)); else out[out.length - 1] = p.at(-1); return out; };
const soft = (p, rounds = 2) => { for (let n = 0; n < rounds; n++) p = p.map((q, i) => (!i || i === p.length - 1 ? q : [(p[i - 1][0] + q[0] * 2 + p[i + 1][0]) / 4, (p[i - 1][1] + q[1] * 2 + p[i + 1][1]) / 4])); return p; };
// as the map keeps it: in pieces of 40 points that share their ends
export const pieces = (p, half = WIDE) => { const out = []; for (let i = 0; i < p.length - 1; i += MOST - 1) out.push([half, ...p.slice(i, i + MOST).flat().map(r1)]); return out; };
// the place on a road nearest to (x, z): { r: which one, i: after which point, x, z, d }
export function nearest(roads, x, z) { let best = null; roads.forEach((q, r) => { for (let i = 1; i + 3 < q.length; i += 2) { const dx = q[i + 2] - q[i], dz = q[i + 3] - q[i + 1], l = dx * dx + dz * dz, k = l ? Math.min(1, Math.max(0, ((x - q[i]) * dx + (z - q[i + 1]) * dz) / l)) : 0, a = q[i] + dx * k, b = q[i + 1] + dz * k, d = Math.hypot(a - x, b - z); if (!best || d < best.d) best = { r, i: (i - 1) / 2, x: a, z: b, d }; } }); return best; }
// where roads lead over a bridge they keep to the middle of it
export const overBridges = (houses, p) => { const B = (houses || []).filter((h) => workOf(h) === 'bridge'); return !B.length ? p : p.map(([x, z]) => { for (const h of B) { const [a, b] = toHouse(h, x, z); if (Math.abs(a) < 8 && Math.abs(b) < h.d * 1.5 + 2) return toWorld(h, 0, b); } return [x, z]; }); };

// The roads as they lie on the ground: without the stretches that lead over a bridge, where nothing is levelled, filled up or painted under it
export function aground(roads, houses) {
  const B = (houses || []).filter((h) => workOf(h) === 'bridge'); if (!B.length || !roads) return roads || []; const out = [];
  for (const q of roads) {
    const p = pointsOf(q), near = B.filter((h) => nearest([q], h.x, h.z)?.d < h.d * 1.5 + 4); if (!near.length) { out.push(q); continue; } let run = [p[0]]; const end = () => { if (run.length > 1) out.push([q[0], ...run.flat().map(r1)]); run = []; };
    for (let i = 1; i < p.length; i++) {
      const [a, b] = [p[i - 1], p[i]], l = len(a, b) || 1, along = near.filter((h) => Math.abs((b[0] - a[0]) * h.s + (b[1] - a[1]) * h.c) / l > 0.75), n = along.length ? Math.ceil(l) : 1;   // (one that only crosses beneath is on the ground)
      for (let k = 1; k <= n; k++) { const at = (t) => [a[0] + (b[0] - a[0]) * t / n, a[1] + (b[1] - a[1]) * t / n], mid = at(k - 0.5), o = at(k); if (along.some((h) => { const [u, v] = toHouse(h, ...mid); return Math.abs(u) < 3.6 && Math.abs(v) < h.d * 1.5; })) { if (run.length && k > 1) run.push(at(k - 1)); end(); } else { if (!run.length) run.push(at(k - 1)); if (k === n) run.push(o); } }
    } end();
  } return out;
}
// A road along the line that was drawn; its ends join the roads and places (gates, flags) they come near to
export function draw(line, roads, places = [], houses = []) {
  let p = soft(even(line, 7), 3); if (p.length < 2 || line.reduce((n, q, i) => n + (i ? len(q, line[i - 1]) : 0), 0) < 14) return null;
  for (const i of [0, p.length - 1]) { const [x, z] = p[i], q = places.map((o) => ({ x: o.x, z: o.z, d: Math.hypot(o.x - x, o.z - z) })).filter((o) => o.d < 14).sort((a, b) => a.d - b.d)[0], on = nearest(roads, x, z), to = on && on.d < 12 ? on : q; if (to) p[i] = [to.x, to.z]; } return pieces(overBridges(houses, p));
}
// The road pulled from (x, z) to there, and with it what is within `reach` m along it. Gives [the other roads, the bent one], or null
export function bend(roads, x, z, X, Z, reach) {
  const at = nearest(roads, x, z); if (!at || at.d > 10) return null; const all = pointsOf(roads[at.r]), p = even([...all.slice(0, at.i + 1), [at.x, at.z], ...all.slice(at.i + 1)], 6); let m = 0; p.forEach((q, i) => { if (len(q, [at.x, at.z]) < len(p[m], [at.x, at.z])) m = i; });
  const run = p.map(() => 0); for (let i = m + 1; i < p.length; i++) run[i] = run[i - 1] + len(p[i], p[i - 1]); for (let i = m - 1; i >= 0; i--) run[i] = run[i + 1] + len(p[i], p[i + 1]); const ends = [run[0], run.at(-1)], dx = X - at.x, dz = Z - at.z;
  return [at.r, pieces(soft(p.map(([a, b], i) => { const R = Math.min(reach, Math.max(8, ends[i < m ? 0 : 1])), k = Math.max(0, 1 - run[i] / R), f = k * k * (3 - 2 * k); return [a + dx * f, b + dz * f]; })), roads[at.r][0])];
}
// what is left of the roads when a brush went over them
export function erase(roads, x, z, r) {
  const out = []; let gone = false; for (const q of roads) { const near = nearest([q], x, z); if (!near || near.d > r) { out.push(q); continue; } gone = true; let run = []; const end = () => { let l = 0; for (let i = 1; i < run.length; i++) l += len(run[i], run[i - 1]); if (l > 12) out.push(...pieces(even(run, 7), q[0])); run = []; }; for (const o of even(pointsOf(q), 2)) if (len(o, [x, z]) > r) run.push(o); else end(); end(); } return gone ? out : roads;
}
// ---- trees ----  meta.grown: [x, z, r, share] one after another, as they were painted: 0 none, 1 as thick as a wood can be (trees.js)
export const PAINTS = 400;
export function paint(grown, x, z, r, share) {
  const o = [r1(x), r1(z), Math.round(r), share]; if (grown.some((q, i) => q[3] === share && Math.hypot(q[0] - x, q[1] - z) < r * 0.3 && Math.abs(q[2] - r) < r * 0.2 && !grown.slice(i + 1).some((p) => p[3] !== share && Math.hypot(p[0] - x, p[1] - z) < p[2] + r))) return grown;
  const left = grown.filter((q) => Math.hypot(q[0] - x, q[1] - z) + q[2] * 0.95 > r); return left.length >= PAINTS ? null : [...left, o];
}
export { deckAt };
