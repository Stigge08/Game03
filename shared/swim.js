// Swimming: on the surface, down under it, up again, and out over a low edge. Server and browser run the same; all of it is in the soldier's
// own part of the snapshot. The measures and ways are the workbench's clips' (`swim_*`, `dive_*`; test/swim.test.js compares). Water he can
// stand in is walked through (sim.js); where it is deeper than STARTS he swims, with nothing in his hands
import { clamp, wrapAngle } from '../fieldkit/core/math.js';
import { waterAt } from './terrain.js';

export const FLOATS = 1, DIVES = 2, UNDER = 3, RISES = 4, CLIMBS = 5;   // s.swim; s.swimT: ticks since that began
export const LINE = 1.35, STARTS = 1.42, STANDS = 1.3, DEEP = 2.1;   // LINE: the surface over his feet as he floats; water deeper than STARTS carries him, in STANDS he has the ground under his feet again; DEEP: enough to dive
export const LUNG = 1200, GASP = 5;   // ticks he can be under (s.lung: how many he has been); how many times as fast he gets his breath back
export const PACE = { slow: 0.9, swim: 1.6, fast: 3, under: 1.35, quick: 2.3 };   // m/s: calmly, as usual, sprinting; and the last two under water
const DT = 1 / 60, LOW = 0.55, HIGH = 1.75, TOP = 2.55;   // under water he lies flat, 1 m over where his feet would be: so far into the ground those may be, so far under the surface they stay, and from where dive_up begins
// his way through a clip: [seconds, forward, up]
export const PATHS = {
  down: [[0, 0, 0], [0.1667, 0.0646, 0], [0.3333, 0.1763, 0], [0.5, 0.2659, -0.0376], [0.6667, 0.3643, -0.1239], [0.8333, 0.4827, -0.289], [1, 0.62, -0.5], [1.1667, 0.7871, -0.7106], [1.3333, 0.9706, -0.9162], [1.5, 1.147, -1.0681], [1.6667, 1.3462, -1.2044], [1.8333, 1.4847, -1.2908], [1.9, 1.5, -1.3]],
  up: [[0, 0, 0], [0.1667, 0.0417, 0.0314], [0.3333, 0.1265, 0.106], [0.5, 0.2252, 0.2583], [0.6667, 0.3476, 0.5117], [0.8333, 0.4671, 0.7695], [1, 0.5848, 1.0307], [1.1667, 0.6806, 1.1285], [1.3333, 0.7673, 1.1827], [1.5, 0.8, 1.2], [1.6667, 0.8, 1.2], [1.8333, 0.8, 1.2], [2, 0.8, 1.2]],
  climb: [[0, 0, 0], [0.2, 0, 0], [0.4, 0.002, 0.0161], [0.6, 0.0316, 0.2303], [0.8, 0.0954, 0.5355], [1, 0.2449, 0.9598], [1.2, 0.3266, 1.166], [1.4, 0.3824, 1.2804], [1.6, 0.4829, 1.4295], [1.8, 0.5711, 1.5816], [2, 0.6401, 1.7142], [2.2, 0.7049, 1.8196], [2.4, 0.7517, 1.85], [2.6, 0.7856, 1.85], [2.8, 0.8126, 1.85], [3, 0.834, 1.85], [3.2, 0.8543, 1.85], [3.4, 0.8682, 1.85], [3.5, 0.87, 1.85]],
};
const SPAN = { down: 1.9, up: 2, climb: 3.5 }, RATE = { down: 1.35, up: 1.35, climb: 1.6 }, FREE = { down: 1.45, up: 1.25 };   // played so many times as fast; from FREE (s of the clip) on he goes on with what he wants
export function along(P, t) { let i = 1; while (i < P.length - 1 && P[i][0] < t) i++; const a = P[i - 1], b = P[i], k = clamp((t - a[0]) / (b[0] - a[0]), 0, 1); return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; }
// how the water runs there: which way it falls (1 long), and how steeply. A river carries him along a little, a fall sweeps him down it
export function runs(map, x, z, w) { const at = (a, b) => waterAt(map, x + a, z + b) ?? w, u = (at(-1.5, 0) - at(1.5, 0)) / 3, v = (at(0, -1.5) - at(0, 1.5)) / 3, l = Math.hypot(u, v); return l < 0.004 ? null : [u / l, v / l, l]; }
export const FALLS = 0.35;
const NAME = { [DIVES]: 'down', [RISES]: 'up', [CLIMBS]: 'climb' };
export const inClip = (s) => s.swimT * DT * (RATE[NAME[s.swim]] || 1);   // seconds in the clip of what he is at
export const below = (s) => s.swim === UNDER || (s.swim === DIVES && inClip(s) > 0.55) || (s.swim === RISES && inClip(s) < 0.92);   // is his head under water?
const go = (s, what) => { s.swim = what; s.swimT = 0; s.ey = s.y; };
// into the water: his hands are empty by then (sim.js)
export function begin(s, what = FLOATS) { Object.assign(s, { crouch: false, prone: false, aim: false, up: 0, ready: 0, cool: 0, heat: 0, pull: 0, aid: 0, grab: 0, flare: 0, grounded: false, act: 0, actT: 0, ex: 0, ez: 0, vy: clamp(s.vy, -7, 2) }); go(s, what); }
export function end(s, y) { Object.assign(s, { swim: 0, swimT: 0, grounded: true, y, vy: 0, ex: 0, ey: 0, ez: 0 }); }
// The edge he can climb out over, going that way (dx, dz: 1 long): ground a little over the water with room to stand, and too steep to walk up to. Or null
export function edge(map, s, dx, dz, ground, collide) {
  const w = waterAt(map, s.x, s.z); if (w === null || !(dx || dz) || (runs(map, s.x, s.z, w)?.[2] || 0) > FALLS) return null; const x = s.x + dx * 0.9, z = s.z + dz * 0.9, y = ground(map, x, z, w + 1.2), from = Math.max(w - LINE, ground(map, s.x, s.z, s.y + 0.3));
  for (const d of [0.04, 0.3]) if (ground(map, x + dx * d, z + dz * d, y + 0.6) - y > d * 0.9) return null;   // (not yet on top)
  if (y < w - 0.25 || y > w + 1.05 || y - from < 0.95 || Math.abs(ground(map, x + dx * 0.5, z + dz * 0.5, y + 0.6) - y) > 0.55) return null;
  const [a, b] = collide(map, { y }, x, z, 1.8); return Math.abs(a - x) + Math.abs(b - z) > 0.05 ? null : { x, y, z, yaw: Math.atan2(dx, dz) };
}
export function climb(s, at) { begin(s, CLIMBS); Object.assign(s, { vx: 0, vy: 0, vz: 0, ex: Math.fround(at.x), ez: Math.fround(at.z), ey: Math.fround(at.y), ox: s.x, oz: s.z, hang: s.y, yaw: wrapAngle(at.yaw) }); }
// One tick. I: { mx, mz, down, pressed, jump, fast, slow, yaw, pitch }: down: he wants to be under. ground, collide: those of sim.js
export function swim(map, s, I, ground, collide, half) {
  s.swimT = Math.min(65000, s.swimT + 1); const dead = s.dead || s.hp <= 0; if (!below(s)) s.lung = Math.max(0, s.lung - GASP); else if (!dead) s.lung = Math.min(LUNG, s.lung + 1);
  if (s.swim === CLIMBS && !dead) {   // (ex, ey, ez: where he ends; ox, oz, hang: where he began)
    const t = inClip(s), [f, u] = along(PATHS.climb, t), k = f / 0.87, h = u / 1.85; s.x = s.ox + (s.ex - s.ox) * k; s.z = s.oz + (s.ez - s.oz) * k; s.y = s.hang + (s.ey - s.hang) * h; s.vx = s.vz = s.vy = 0;
    if (t >= SPAN.climb) { s.ox = s.oz = s.hang = 0; end(s, ground(map, s.x, s.z, s.y + 0.3)); } return;
  }
  const w = waterAt(map, s.x, s.z), g = ground(map, s.x, s.z, Math.max(s.y, (w ?? s.y) - LINE) + 0.4); if (w === null) { s.ox = s.oz = s.hang = 0; s.lung = 0; if (s.y <= g + 0.3) end(s, g); else Object.assign(s, { swim: 0, swimT: 0, ex: 0, ey: 0, ez: 0 }); return; }
  const deep = w - g, under = s.swim === UNDER, S = Math.sin(I.yaw), C = Math.cos(I.yaw), wants = !dead && Math.hypot(I.mx, I.mz) > 0.1, busy = (s.swim === DIVES || s.swim === RISES) && inClip(s) < FREE[NAME[s.swim]];
  // where to: on the surface as one walks; under it forward is where he looks
  const flat = under ? Math.cos(I.pitch) : 1; let dx = S * I.mz * flat - C * I.mx, dz = C * I.mz * flat + S * I.mx, dy = under ? Math.sin(I.pitch) * I.mz : 0; const v = (under ? (I.fast ? PACE.quick : PACE.under) : I.slow ? PACE.slow : I.fast && I.mz > 0 ? PACE.fast : PACE.swim) * (busy ? 0.45 : 1) * (wants ? 1 : 0), k = under ? 0.05 : 0.06;
  const flow = runs(map, s.x, s.z, w), most = flow && flow[2] > FALLS ? 0.15 : 1, push = flow ? Math.min(6, flow[2] * 7) : 0; s.vx += (dx * v * most + (flow ? flow[0] * push : 0) - s.vx) * k; s.vz += (dz * v * most + (flow ? flow[1] * push : 0) - s.vz) * k;
  const H = half - 12; let [x, z] = collide(map, under ? { ...s, y: s.y + 0.7 } : s, clamp(s.x + s.vx * DT, -H, H), clamp(s.z + s.vz * DT, -H, H), under ? 0.7 : 1.86); const w1 = waterAt(map, x, z);
  if (w1 !== null && w1 - w > 0.02 + Math.hypot(x - s.x, z - s.z) * 0.6) { x = s.x; z = s.z; }   // (nobody swims up a fall)
  s.vx = (x - s.x) / DT; s.vz = (z - s.z) / DT; s.x = x; s.z = z;
  if (wants && Math.hypot(s.vx, s.vz) > 0.15) s.yaw = wrapAngle(s.yaw + clamp(wrapAngle(Math.atan2(s.vx, s.vz) - s.yaw), -0.07, 0.07));
  if (s.swim === DIVES) { s.vy = 0; s.y = Math.max(g - LOW, s.ey + along(PATHS.down, inClip(s))[1]); if (inClip(s) >= (wants ? FREE.down : SPAN.down)) go(s, UNDER); return; }
  if (s.swim === RISES) { const h = along(PATHS.up, inClip(s))[1] / 1.2; s.vy = 0; s.y = s.ey + (w - LINE - s.ey) * h; if (inClip(s) >= (wants ? FREE.up : SPAN.up)) go(s, FLOATS); return; }
  if (under) {
    const top = w - HIGH, up = !I.down || I.jump || deep < 1.75 || dead; s.vy += ((up ? 1.5 : dy * v) - s.vy) * 0.06; s.y += s.vy * DT; if (s.y < g - LOW) { s.y = g - LOW; s.vy = Math.max(0, s.vy); }
    if (!dead && (up ? s.y > w - TOP : dy > 0.3 && s.y > top - 0.05)) return go(s, RISES); if (dead && s.y > w - LINE) go(s, FLOATS); else if (s.y > top && !dead) { s.y = top; s.vy = Math.min(0, s.vy); } return;
  }
  // floating: the water carries him, and gives a little when he falls into it
  s.vy = clamp(s.vy + ((w - LINE - s.y) * 30 - s.vy * 7) * DT, -7, 2.4); s.y += s.vy * DT; if (s.y > w - LINE + 0.6) { s.swim = 0; s.swimT = 0; return; } if (dead) { s.y = Math.max(s.y, g); return; }
  if (s.y <= g) { s.y = g; s.vy = 0; if (deep < STANDS) { s.lung = 0; return end(s, g); } }
  if (wants && s.swimT > 15) { const l = Math.hypot(dx, dz) || 1, at = edge(map, s, dx / l, dz / l, ground, collide); if (at) return climb(s, at); }
  if (I.pressed && deep > DEEP && s.swimT > 15) go(s, DIVES);
}
