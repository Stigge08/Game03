// The Engineer's repair tool (`tool` in classes.js, slot 4): held on a vehicle it mends it, held on a hole in a house it puts the
// pieces back one by one. Here is what he is at, looking that way; whether it holds and how far it has come is the server's
// (server/repairs.js).
import { shoulder, meet } from './bullets.js';
import { GONE, M, bit, gridOf, kindOf, outOf, partsOf, placed, toHouse } from './houses.js';

// REACH: metres from his shoulder; STROKE: ticks between two sparks, each of which mends a little; WIDE: how far beside the line a hole may be
export const REPAIRS = 3, REACH = 3.6, STROKE = 10, WIDE = 0.95;
// what the server tells him of it: nothing there; a piece is on its way; a vehicle; nothing is broken here; burnt out; the house has
// come down, or is about to; somebody stands in the way; nothing would carry it; a car's tyre (n: which)
export const AT = { NOTHING: 0, PIECE: 1, CAR: 2, WHOLE: 3, WRECK: 4, FALLEN: 5, BLOCKED: 6, LOOSE: 7, TYRE: 8 };
const boxOf = (parts) => parts.reduce((o, p) => ({ x0: Math.min(o.x0, p.x0), x1: Math.max(o.x1, p.x1), z0: Math.min(o.z0, p.z0), z1: Math.max(o.z1, p.z1), y0: Math.min(o.y0, p.b0, p.b1), y1: Math.max(o.y1, p.t0, p.t1) }), { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9, y0: 1e9, y1: -1e9 });
// piece c of block n (-1: the block has none and goes as a whole) as a box in the house's own frame
export function pieceBox(h, n, c) { const b = h.b[n], g = gridOf(b, h.m); return boxOf(c < 0 || !g ? partsOf({ ...b, st: 0, m: 0 }, h.m).filter((p) => !p.show).map((p) => placed(h, b, p)) : [placed(h, b, g.cells[c])]); }
// the pieces that are out of block n: their numbers, or [-1]
export function missing(h, n) { const b = h.b[n], g = gridOf(b, h.m); if ((!b.st && !b.m) || (b.f === 0 && kindOf(b) === 'floor')) return []; if (!g) return b.st === GONE ? [-1] : []; const m = outOf(g, b.st, b.m), out = []; for (let c = 0; c < g.n; c++) if (g.cells[c] && bit(m, c)) out.push(c); return out; }
// how much of block n stands, 0..1, for the outline and the words; done: how far (of 100) the piece on its way has come
export function standing(h, n, done = 0) { const g = gridOf(h.b[n], h.m), out = missing(h, n).length, all = g ? g.cells.reduce((k, q) => k + (q ? 1 : 0), 0) : 1; return out ? Math.max(0, Math.min(1, (all - out + done / 100) / all)) : 1; }
const span = (lo, hi, v) => Math.max(lo - v, 0, v - hi);
// { car, met } or { h, met, list: [{ n, c, box, far }] }, the nearest to his line first; null: nothing within reach
export function atHand(map, s) {
  const [x, y, z] = shoulder(s), C = Math.cos(s.aimPitch) * REACH, dx = Math.sin(s.aimYaw) * C, dy = Math.sin(s.aimPitch) * REACH, dz = Math.cos(s.aimYaw) * C, met = meet(map, x, y, z, x + dx, y + dy, z + dz); if (met?.of) return { car: met.of, met };
  const end = met ? Math.min(1, met.t + 0.12) : 1; let best = null;
  for (const h of map.houses?.list || []) {
    if ((h.x - s.x) ** 2 + (h.z - s.z) ** 2 > (h.r + REACH) ** 2 || y > h.y + h.top + REACH) continue; const [a, c] = toHouse(h, x, z), [u, w] = toHouse(h, x + dx, z + dz), v = y - h.y, X = u - a, Z = w - c, list = [], mx = a + X * end / 2, mz = c + Z * end / 2, my = v + dy * end / 2, near = REACH / 2 + M.cell + WIDE;
    h.b.forEach((b, n) => {
      if (!b.st && !b.m) return; const all = missing(h, n); if (!all.length) return; const whole = pieceBox(h, n, -1); if (span(whole.x0, whole.x1, mx) > near || span(whole.z0, whole.z1, mz) > near || span(whole.y0, whole.y1, my) > near) return;
      for (const k of all) {   // how near his line comes to it, looked at in six places
        const box = k < 0 ? whole : pieceBox(h, n, k); let off = 99, at = 1; for (let i = 1; i <= 6; i++) { const t = end * i / 6, d = Math.hypot(span(box.x0, box.x1, a + X * t), span(box.y0, box.y1, v + dy * t), span(box.z0, box.z1, c + Z * t)); if (d < off - 0.02) { off = d; at = t; } } if (off < WIDE) list.push({ n, c: k, box, far: off + at * 0.3 });
      }
    });
    if (list.length && (!best || list.length > best.list.length)) best = { h, met, list };
  }
  if (best) best.list.sort((p, q) => p.far - q.far || p.n - q.n || p.c - q.c); return best || (met?.house ? { h: met.house, met, list: [] } : null);
}
