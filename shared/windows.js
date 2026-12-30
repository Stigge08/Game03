// In and out through a window, with the jump key: which window is ahead, where the clip starts, how high he goes. Running he goes
// through feet first and takes the glass with him; standing or walking he sits on the sill and swings his legs over, after two blows
// with the butt if the glass is still there. Whether it is, each browser knows for itself (glass is for show, render/panes.js), so whoever
// asks says so: CMD.SMASH in place of the jump. The measures are the clips' (`vault_window*`; test/windows.test.js compares).
import { CLIPS, ID } from './clips.js';
import { GONE, K, M, quarter, spot, toHouse, toWorld } from './houses.js';

export const IN = ID.vault_window, RUN_IN = ID.vault_window_run, BREAK = ID.break_window;
const LINE = M.cell / 2, HALF = M.wall / 2, WIDE = 0.8, RUNS = 2.2, REACH = { [IN]: 0.4, [RUN_IN]: 1 };   // WIDE: how far beside the middle he may come from; RUNS: m/s; REACH: m further off than where the clip starts
export const STEP_UP = 0.7, DROP = 4.5, FALLS = 0.9;   // m: how much lower than the floor inside he may stand, how far down he may jump out, from where on he falls and doesn't step down
const OFF = { [IN]: 1.68, [RUN_IN]: 0.6 };             // s into the clip: his foot comes down; with nothing under it he falls from here
export const goesIn = (id) => id !== 0 && (id === IN || id === RUN_IN);
// when he is over the sill, as a part of the clip
export const crossing = (id) => (CLIPS[id - 1].entry + HALF) / CLIPS[id - 1].travel;
export const lets = (id) => OFF[id] / CLIPS[id - 1].dur;
// The window ahead of s if he goes the way `dir`: { id, h, n: the house and its block, x, z: where the clip starts, yaw, dist, entry, y: the
// floor's height, down: how much lower (or higher) he lands }, or null. ground: groundAt, free: whether he has room at (x, z), (both of sim.js)
export function windowAhead(map, s, dir, ground, free) {
  const V = map.houses; if (!V) return null; const fx = Math.sin(dir), fz = Math.cos(dir), id = Math.hypot(s.vx, s.vz) > RUNS ? RUN_IN : IN, C = CLIPS[id - 1]; let best = null;
  for (const h of V.list) {
    const [a, b] = toHouse(h, s.x, s.z), X = h.w * LINE + 3, Z = h.d * LINE + 3; if (a < -X || a > X || b < -Z || b > Z) continue;
    for (let n = 0; n < h.b.length; n++) {
      const q = h.b[n]; if (q.k !== K.window || q.st === GONE) continue; const [sx, sy, sz] = spot(h, q), y = h.y + sy; if (s.y < y - STEP_UP || s.y > y + 0.45) continue;
      const [u, w] = quarter((4 - q.s) & 3, a - sx, b - sz); if (u < -WIDE || u > WIDE || w < -LINE || w > LINE + 3) continue;
      const way = w > LINE ? -1 : 1, dist = (LINE - w) * way - HALF; if (dist < 0.2 || dist > C.entry + REACH[id] || (best && best.dist <= dist)) continue;
      const [ox, oz] = quarter(q.s, 0, way), dx = ox * h.c + oz * h.s, dz = -ox * h.s + oz * h.c; if (dx * fx + dz * fz < 0.8) continue;
      const at = (w0) => { const [p, r] = quarter(q.s, 0, w0); return toWorld(h, sx + p, sz + r); }, [x, z] = at(LINE - way * (HALF + C.entry)), [ex, ez] = at(LINE + way * (C.travel - C.entry - HALF)), g = ground(map, ex, ez, y + 0.2), down = g - y;
      if (down > 0.35 || down < -DROP || !free(ex, ez, Math.max(g, y - 1))) continue; best = { id, h, n, x, z, yaw: Math.atan2(dx, dz), dist, entry: C.entry, reach: C.entry + REACH[id], y, down };
    }
  }
  return best;
}
