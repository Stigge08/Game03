// Houses, built of blocks from a kit. A house is data: where it stands, how it is turned and which blocks it is made of
// (kind, place, side, and whether each is whole, damaged or gone). Server and browser work out the same solid parts from
// that list, with sums every engine rounds alike (no sin, cos or hypot). What makes a house from a seed is build.js.
import { hull } from './hull.js';

// The kit. A house is a grid of cells, M.cell metres square and M.storey high. Every block is modelled round the middle of
// its cell's floor: x along the wall, y up, z out through the wall (+z). `s` turns it that way: 0 +z, 1 +x, 2 -z, 3 -x.
// MEASURES: change them here and nowhere else; everything below, the drawing and the tests follow.
export const M = {
  cell: 3, storey: 3, wall: 0.3, inner: 0.14, slab: 0.25,
  door: { w: 1.3, h: 2.2 }, window: { w: 1.2, y0: 1, y1: 2.25 }, gate: { h: 2.7 },
  stairs: { n: 17, going: 0.26, w: 1.3, free: 0.77, under: 0.35, lip: 0.44 },   // 17 risers, 16 treads; free: floor left before the first and after the last; lip: how far in over them the floor above reaches
  rail: { h: 0.95, w: 0.08 }, roof: { row: 1.5, rise: 1.05, thick: 0.2, eave: 0.4 }, step: { w: 1.7, d: 1.8, drop: 0.35 },
  rampart: { high: 3.7, thick: 0.5, foot: -0.3 },
};
const C = M.cell / 2, W = M.wall / 2, IN = C - W, H = M.storey, TOP = H - M.slab, S = M.stairs, RISE = H / S.n;   // TOP: the walls end under the slab
const S0 = S.free - IN - S.going / 2, S1 = S0 + S.n * S.going, SX0 = -IN, SX1 = -IN + S.w, HOLE = S0 + S.lip;   // the line walked on: from half a tread before the first riser to half a tread after the last. HOLE: where the floor above ends
const R = M.rampart, { row: ROW, rise: UP, thick: T } = M.roof, TILT = UP / ROW;

// A part: a box whose top and underside may slope along x or z. flat: walked on, never bumped into. show: only seen. solid: only felt.
const box = (x0, x1, z0, z1, b, t, more) => ({ x0, x1, z0, z1, b0: b, t0: t, b1: b, t1: t, axis: '', ...more });
const slope = (axis, x0, x1, z0, z1, b0, t0, b1, t1, more) => ({ x0, x1, z0, z1, b0, t0, b1, t1, axis, ...more });
const F = { flat: true }, wall = (x0, x1, b, t, half = W) => box(x0, x1, C - half, C + half, b, t);
const D = M.door.w / 2, N = M.window.w / 2, I = M.inner / 2, line = (z) => (z - S0) / S.going * RISE, doorway = (half) => [wall(-IN, -D, 0, TOP, half), wall(D, IN, 0, TOP, half), wall(-D, D, M.door.h, TOP, half)];
const treads = Array.from({ length: S.n }, (_, i) => box(SX0, SX1, S0 + (i + 0.5) * S.going, S0 + (i + (i === S.n - 1 ? 1 : 1.5)) * S.going, Math.max(0, line(S0 + i * S.going) - S.under), (i + 1) * RISE, { show: true }));
const foot = S0 + S.under / RISE * S.going;   // (from here on the underside leaves the floor)
// name: { parts, at, high }. at: where it goes besides its cell (spot, below). high: drawn and felt h metres high
const SLOT = [1.05, 2.3], BROAD = [0.85, 2.35], HUT_UP = 2.6, vault = () => Array.from({ length: 10 }, (_, i) => { const at = (k) => 4.2 * (1 - (k / 5 - 1) * (k / 5 - 1)), x = (k) => (k / 5 - 1) * 22.8; return slope('x', x(i), x(i + 1), -C, C, at(i), at(i) + 0.2, at(i + 1), at(i + 1) + 0.2, F); });
const climbs = (up, side) => { const at = (x0, x1, y0, y1, more) => slope('z', Math.min(side * x0, side * x1), Math.max(side * x0, side * x1), -C, C, y0, y1, y0 + up, y1 + up, more), leg = (z) => { const y = (z / M.cell + 0.5) * up; return box(Math.min(side * (C - 0.22), side * (C - 0.08)), Math.max(side * (C - 0.22), side * (C - 0.08)), z - 0.07, z + 0.07, y - 0.5, y + 1); };
  return { at: 'lift', up, parts: [slope('z', -C, C, -C, C, -M.slab, 0, up - M.slab, up, F), at(C - 0.08, C - 0.03, 0.31, 0.45), at(C - 0.08, C - 0.03, 0.73, 0.87), leg(-C + 0.07), leg(0)] }; };
const post = (long, half) => { const parts = [box(-half, half, C - 0.1 - half * 2, C - 0.1, -long, -0.02)], a = C - 0.2, b = a - 2 * M.cell + 0.4; for (let y = -0.5; y > -long + 3; y -= 3.6) parts.push(box(-0.1, 0.1, a - M.cell + 0.2, a, y - 0.2, y, { show: true }), slope('z', -0.05, 0.05, b, a, y - 3.5, y - 3.34, y - 0.36, y - 0.2, { show: true })); return { at: 'lift', long, parts }; };
export const KIT = {
  wall: { parts: [wall(-IN, IN, 0, TOP)] },
  window: { parts: [wall(-IN, IN, 0, M.window.y0), wall(-IN, IN, M.window.y1, TOP), wall(-IN, -N, M.window.y0, M.window.y1), wall(N, IN, M.window.y0, M.window.y1)] },
  door: { parts: doorway(W) },
  gate: { parts: [wall(-IN, IN, M.gate.h, TOP)] },   // (wide enough for the patrol car, which is 2.24 m)
  inner_wall: { parts: [wall(-IN, IN, 0, TOP, I)] },
  inner_door: { parts: doorway(I) },
  corner: { parts: [box(IN, C + W, IN, C + W, 0, H)] },
  band: { parts: [wall(-IN, IN, -M.slab, 0)] },   // the beam at the height of the slab, between the storeys
  floor: { parts: [box(-C, C, -C, C, -M.slab, 0, F)] },
  floor_open: { parts: [box(SX1, C, -C, C, -M.slab, 0, F), box(-C, SX1, -C, HOLE, -M.slab, 0, F)] },
  floor_landing: { parts: [box(SX1, C, -C, C, -M.slab, 0, F), box(-C, SX1, S1 - M.cell, C, -M.slab, 0, { ...F, solid: true }), box(-C, SX1, S1 - M.cell - S.going / 2, C, -M.slab, 0, { show: true })] },
  stairs: { parts: [...treads, slope('z', SX0, SX1, S0, foot, 0, 0, 0, line(foot), { solid: true }), slope('z', SX0, SX1, foot, S1, 0, line(foot), H - S.under, H, { solid: true })] },
  rail: { parts: [box(SX1, SX1 + M.rail.w, HOLE, S1 - 0.1, 0, M.rail.h)] },
  rail_end: { parts: [box(SX0, SX1, HOLE - M.rail.w, HOLE, 0, M.rail.h)] },
  roof: { at: 'row', parts: [slope('z', -C, C, C - ROW, C, UP, UP + T, 0, T, F)] },   // 3 m along the ridge, 1.5 m towards it
  eaves: { parts: [slope('z', -C, C, C, C + M.roof.eave, 0, T, -M.roof.eave * TILT, T - M.roof.eave * TILT, F)] },
  ridge: { at: 'crest', parts: [box(-C, C, -0.14, 0.14, 0.04, 0.26, { show: true })] },
  gable_l: { at: 'end', parts: [slope('x', -ROW / 2, ROW / 2, IN, C + W, 0, 0, 0, UP)] }, gable_r: { at: 'end', parts: [slope('x', -ROW / 2, ROW / 2, IN, C + W, 0, UP, 0, 0)] },
  gable_fill: { at: 'end', parts: [box(-ROW / 2, ROW / 2, IN, C + W, 0, UP)] },
  base: { high: true, parts: [wall(-IN, IN, -1, -0.01)] },   // down to sloping land
  base_corner: { high: true, parts: [box(IN, C + W, IN, C + W, -1, -0.01)] },
  doorstep: { high: true, parts: [slope('z', -M.step.w / 2, M.step.w / 2, C + W, C + W + M.step.d, -1.3, 0, -1.3, -1)] },
  gatestep: { high: true, parts: [slope('z', -IN, IN, C + W, C + W + M.step.d * 1.5, -1.3, 0, -1.3, -1)] },
  // of a military base (fort.js), only in concrete: the wall round it, a fuel tank, the marking of a helipad
  rampart: { parts: [box(-C, C, C - R.thick, C, R.foot, R.high), ...[-C, C - 0.2].map((x) => box(x, x + 0.2, C - R.thick - 0.14, C + 0.14, R.foot, R.high + 0.1, { show: true })), box(-C + 0.2, C - 0.2, C - R.thick - 0.08, C + 0.08, R.high - 0.02, R.high + 0.14, { show: true }), box(-0.03, 0.03, C - 0.28, C - 0.22, R.high + 0.14, R.high + 0.75, { show: true }), ...[0.32, 0.52, 0.72].map((y) => box(-C, C, C - 0.262, C - 0.238, R.high + y, R.high + y + 0.022, { show: true }))] },   // (its posts, coping and wire are only seen, and go with the first piece that breaks)
  slit_l: { parts: [wall(-IN, C, 0, SLOT[0]), wall(-IN, C, SLOT[1], TOP)] }, slit_r: { parts: [wall(-C, IN, 0, SLOT[0]), wall(-C, IN, SLOT[1], TOP)] },   // (two side by side make one slot, for a gun)
  fuel: { parts: [box(-1.2, 1.2, -1.2, 1.2, 0, 2.3)] },
  helipad: { parts: [box(-1.05, -0.65, -1.4, 1.4, 0, 0.012, { show: true }), box(0.65, 1.05, -1.4, 1.4, 0, 0.012, { show: true }), box(-0.65, 0.65, -0.2, 0.2, 0, 0.012, { show: true })] },
  // large pieces of its buildings, each over several cells: paving, a bay of the hangar's arched roof (45 m wide; at the ends with a wall under
  // it), a bay of the barracks' roof (12 m wide, seen from the cell right of the ridge) and what closes its ends
  pave: { parts: [box(-3 * C, 3 * C, -3 * C, 3 * C, -M.slab, 0, F)] },
  vault: { parts: vault() }, vault_end: { parts: [...vault(), ...vault().map((p) => slope('x', p.x0, p.x1, C - W, C + W, 0, p.b0, 0, p.b1))] },
  hut_roof: { parts: [slope('x', -C - 6.6, -C, -C, C, -0.12, 0.08, HUT_UP, HUT_UP + 0.2, F), slope('x', -C, 6.6 - C, -C, C, HUT_UP, HUT_UP + 0.2, -0.12, 0.08, F)] },
  hut_gable: { parts: [slope('x', -C - 6, -C, C - W, C + W, 0, 0.1, 0, HUT_UP), slope('x', -C, 6 - C, C - W, C + W, 0, HUT_UP, 0, 0.1)] },
  // what stands about there: solid here, drawn by render/base.js. Each lies anywhere in its cell (`loose`: h says where)
  ...Object.fromEntries(Object.entries({
    dome: [[-3.7, 3.7, -1.55, 1.55, 0, 1.9], [-1.55, 1.55, -3.7, 3.7, 0, 1.9], [-2.7, 2.7, -2.7, 2.7, 0, 1.9], [-3.1, 3.1, -1.6, 1.6, 1.9, 3.6], [-1.6, 1.6, -3.1, 3.1, 1.9, 3.6], [-2.4, 2.4, -2.4, 2.4, 1.9, 3.9], [-1.5, 1.5, -1.5, 1.5, 3.9, 5.2]],
    crate: [[-0.6, 0.6, -0.5, 0.5, 0, 1]], barrier: [[-1.6, 1.6, -0.3, 0.3, 0, 0.95]], bunk: [[-1.05, 1.05, -0.48, 0.48, 0, 1.75]], locker: [[-0.3, 0.3, -0.35, 0.35, 0, 1.85]], table: [[-1.4, 1.4, -0.8, 0.8, 0, 0.76]], desk: [[-1.2, 1.2, -0.4, 0.4, 0, 0.76]],
    container: [[-3, 3, -1.2, 1.2, 0, 2.6]], bags: [[-2.2, 2.2, -0.35, 0.35, 0, 1.05]], guard: [[-1.5, 1.5, -1.5, 1.5, 0, 2.9]], light: [[-0.16, 0.16, -0.16, 0.16, 0, 10]], barrels: [[-1.1, 1.1, -0.7, 0.7, 0, 1]],
    water: [...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => [a * 1.6 - 0.15, a * 1.6 + 0.15, b * 1.6 - 0.15, b * 1.6 + 0.15, 0, 7]), [-1.9, 1.9, -1.9, 1.9, 7, 10]],
  }).map(([k, l]) => [k, { at: 'loose', prop: true, parts: l.map((p) => box(...p)) }])),
  wide: { parts: [wall(-IN, IN, 0, BROAD[0]), wall(-IN, IN, BROAD[1], TOP)] },   // a window from post to post, all round the command building's upper floor
  // built of planks out in the open (works.js): a jetty's or bridge's deck, what it stands on, what boats lie against, the ramp up to it (h m high), a post to
  // tie up to, and 3 m of fence (h: so much over the foot of the whole)
  deck: { at: 'lift', parts: [box(-C, C, -C, C, -M.slab, 0, F)] },
  pile: { high: true, parts: [box(-0.17, 0.17, C - 0.36, C - 0.02, -1, -0.02)] },
  fender: { parts: [box(-C, C, C - 0.1, C + 0.05, -0.5, -0.03, { show: true }), box(-C, C, C - 0.1, C + 0.05, -1.5, -0.03, { solid: true })] },
  ramp: { high: true, parts: [slope('z', -C, C, -C, C, -0.3, 0, -1.3, -1, F)] },
  mooring: { parts: [box(-0.13, 0.13, C - 0.5, C - 0.24, 0, 0.5)] },
  fence: { at: 'lift', parts: [box(-C, -C + 0.14, C - 0.22, C - 0.08, -0.5, 1), box(-0.07, 0.07, C - 0.22, C - 0.08, -0.5, 1), ...[0.38, 0.8].map((y) => box(-C, C, C - 0.08, C - 0.03, y - 0.07, y + 0.07))] },
  // ...and of a bridge that climbs: 3 m of deck that rises by half a metre or a whole one, with its railing on one side or the other, and what
  // carries it, longer than it has to be (the rest is in the ground): legs, with beams and braces across to the other side
  deck_rise_l: climbs(0.5, -1), deck_rise_r: climbs(0.5, 1), deck_climb_l: climbs(1, -1), deck_climb_r: climbs(1, 1),
  post_6: post(6, 0.17), post_14: post(14, 0.2), post_24: post(24, 0.24),
  girder: { at: 'lift', parts: [box(-C, C, C - 0.3, C - 0.1, -0.6, -M.slab, { show: true })] },   // (where its legs stand wide apart, for boats)
};
// ---- what breaks ----
// Whatever is flat breaks piece by piece where it is hit. Its face is a grid of at most 32 pieces, and a block remembers
// which of them are gone as the bits of one number (`m`, counted along x, then up). The lines of the grid follow the openings,
// and the lowest row of a wall is low enough to step over. Boards are tall and narrow; stone and plaster come out in lumps.
// What a house is built of (`m` of the house) changes only that, how much it stands (server/ruins.js) and how it looks.
export const PLASTER = 0, STONE = 1, WOOD = 2, CONCRETE = 3, SHEET = 4, MATERIALS = ['plaster', 'stone', 'wood', 'concrete', 'sheet'];   // (sheet: the green huts and the hangar of a military base)
export const army = (m) => m >= CONCRETE;   // is it of a military base (fort.js)? Its blocks have no models of their own yet
const mirror = (l) => [...l.map((v) => -v), 0, ...[...l].reverse()], even = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n), ROWS = [0, 0.35, 1, 1.6, 2.25, TOP];
function gridFor(name, mat) {
  const door = name === 'door' || name === 'inner_door', inner = /^inner/.test(name), half = inner ? I : W, wood = mat === WOOD && !inner, a = door ? D : name === 'window' ? N : wood ? 0.6 : 0.45, xs = wood ? mirror([IN, (IN + a) / 2, a, a / 2]) : mirror([IN, (IN + a) / 2, a]);
  if (door || name === 'wall' || name === 'window' || name === 'inner_wall') {
    const ys = wood ? [0, 0.35, 1, 2.25, TOP] : [...ROWS]; if (door) ys[ys.length - 2] = M.door.h; const open = door ? [0, M.door.h] : name === 'window' ? [M.window.y0, M.window.y1] : null;
    return { face: 'wall', wood, half, xs, ys, open: open && ((x, y) => x > -a && x < a && y > open[0] && y < open[1]), part: (x0, x1, y0, y1) => wall(x0, x1, y0, y1, half) };
  }
  if (name === 'slit_l' || name === 'slit_r') { const x0 = name === 'slit_l' ? -IN : -C, x1 = name === 'slit_l' ? C : IN; return { face: 'wall', half: W, xs: even(x0, x1, 4), ys: [0, 0.35, SLOT[0], SLOT[1], TOP], open: (x, y) => y > SLOT[0] && y < SLOT[1], part: (a, b, y0, y1) => wall(a, b, y0, y1) }; }
  if (name === 'wide') return { face: 'wall', half: W, xs: even(-IN, IN, 5), ys: [0, 0.35, BROAD[0], BROAD[1], TOP], open: (x, y) => y > BROAD[0] && y < BROAD[1], part: (a, b, y0, y1) => wall(a, b, y0, y1) };
  if (name === 'rampart') return { face: 'wall', out: 0, deep: R.thick, xs: even(-C, C, 4), ys: [R.foot, 0.35, 1.1, 1.9, 2.8, R.high], part: (x0, x1, y0, y1) => box(x0, x1, C - R.thick, C, y0, y1) };
  if (name === 'corner') return { face: 'wall', half: W, xs: [IN, C + W], ys: [0, 0.35, 1, 1.7, 2.4, H], part: (x0, x1, y0, y1) => box(x0, x1, IN, C + W, y0, y1) };
  if (name === 'band') return { face: 'wall', half: W, xs: even(-IN, IN, 6), ys: [-M.slab, 0], part: (x0, x1, y0, y1) => wall(x0, x1, y0, y1) };
  if (name === 'floor') return { face: 'floor', xs: mirror([C, 0.9, 0.45]), ys: [-C, -0.81, -0.27, 0.27, 0.81, C], part: (x0, x1, z0, z1) => box(x0, x1, z0, z1, -M.slab, 0, F) };
  if (name === 'deck') return { face: 'floor', xs: even(-C, C, 4), ys: even(-C, C, 6), part: (x0, x1, z0, z1) => box(x0, x1, z0, z1, -M.slab, 0, F) };
  if (name === 'roof') return { face: 'roof', xs: even(-C, C, 6), ys: even(C - ROW, C, 3), part: (x0, x1, z0, z1) => slope('z', x0, x1, z0, z1, (C - z0) * TILT, (C - z0) * TILT + T, (C - z1) * TILT, (C - z1) * TILT + T, F) };
  if (name === 'gable_fill') return { face: 'wall', wood, half: W, xs: wood ? even(-ROW / 2, ROW / 2, 5) : even(-ROW / 2, ROW / 2, 3), ys: [0, 0.35, 0.7, UP], part: (x0, x1, y0, y1) => box(x0, x1, IN, C + W, y0, y1) };
  return null;
}
const GRIDS = {};
export function gridOf(b, mat = 0) {
  const key = b.k * 8 + mat; if (key in GRIDS) return GRIDS[key]; const g = gridFor(KINDS[b.k], mat); GRIDS[key] = g; if (!g) return null; const w = (g.w = g.xs.length - 1), h = (g.h = g.ys.length - 1); g.n = w * h; g.none = 0; g.cells = [];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const n = j * w + i; if (g.open?.((g.xs[i] + g.xs[i + 1]) / 2, (g.ys[j] + g.ys[j + 1]) / 2)) { g.none |= 1 << n; g.cells.push(null); } else g.cells.push(g.part(g.xs[i], g.xs[i + 1], g.ys[j], g.ys[j + 1])); }
  g.all = g.n === 32 ? 0xffffffff : 2 ** g.n - 1; g.none >>>= 0; g.solid = g.cells.filter(Boolean).length; g.low = g.face === 'wall' && !/^(gable|band)/.test(KINDS[b.k]) ? (g.all & ~((1 << w) - 1)) >>> 0 : g.all;   // low: what is out of one that counts as gone (all but the lowest row of a wall)
  return g;
}
export const bit = (m, n) => (m >>> n) & 1, bits = (m) => { let n = 0; for (m >>>= 0; m; m = (m & (m - 1)) >>> 0) n++; return n; };
// the pieces that are left, joined into as few boxes as is easy
const joined = new Map();
function boxes(g, m) {
  const out = (m | g.none) >>> 0, key = g; let of = joined.get(key); if (!of) joined.set(key, (of = new Map())); if (of.has(out)) return of.get(out); const { w, h } = g, used = new Uint8Array(g.n), free = (i, j) => !used[j * w + i] && !bit(out, j * w + i), list = [];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { if (!free(i, j)) continue; let a = i + 1, b = j + 1; while (a < w && free(a, j)) a++; grow: while (b < h) { for (let q = i; q < a; q++) if (!free(q, b)) break grow; b++; } for (let q = j; q < b; q++) for (let p = i; p < a; p++) used[q * w + p] = 1; list.push(g.part(g.xs[i], g.xs[a], g.ys[j], g.ys[b])); }
  if (of.size > 400) of.clear(); of.set(out, list); return list;
}
// Rubble: what lies on a ground floor when its house has come down (the state of that floor), low (one steps up on it) or high (cover, kneeling)
const heap = (z, a, b, c, d, e, f) => [box(-a, a, z - b, z + b, 0, c), box(-d, d, z - e, z + e, 0, f)], LOW = (z) => heap(z, 1.2, 0.54, 0.25, 1.008, 0.36, 0.5), HIGH = (z) => heap(z, 1.3, 0.81, 0.575, 1.092, 0.54, 1.15);
export const RUBBLE = [null, [...LOW(-0.75), ...LOW(0.72)], [...HIGH(-0.62), ...LOW(0.92)]];
// the parts of a block as it is now, in a house built of `mat`
export function partsOf(b, mat = 0) {
  const kit = KIT[KINDS[b.k]]; if (!b.st) return kit.parts; if (b.k === K.floor && b.f === 0) return [...kit.parts, ...RUBBLE[b.st]]; const g = gridOf(b, mat);
  if (g) return boxes(g, b.st === GONE ? g.low | b.m : b.m); return b.st === DAMAGED ? kit.parts : [];
}
// the pieces that are out of a block in that state (with the openings, which never were there)
export const outOf = (g, st, m) => (m | g.none | (st === GONE ? g.low : 0)) >>> 0;
export const KINDS = Object.keys(KIT), K = Object.fromEntries(KINDS.map((k, i) => [k, i]));
export const WORKS = new Set(['deck', 'pile', 'fender', 'ramp', 'mooring', 'fence', 'deck_rise_l', 'deck_rise_r', 'deck_climb_l', 'deck_climb_r', 'girder', 'post_6', 'post_14', 'post_24'].map((k) => K[k])), RISES = KINDS.map((k) => KIT[k].up || 0), POSTS = new Set(KINDS.filter((k) => KIT[k].long || k === 'pile').map((k) => K[k]));   // RISES: m a length of deck goes up, by its kind; POSTS: what a deck stands on   // (works.js)
export const PROPS = new Set(KINDS.filter((k) => KIT[k].prop).map((k) => K[k])), sixteenth = (v) => Math.min(15, Math.max(0, Math.round((v + 1.4) / 0.1875))), looseAt = (x, z) => (sixteenth(x) | sixteenth(z) << 4) / 32;   // looseAt: so far from the middle of its cell, as `h` of a block
export const WHOLE = 0, DAMAGED = 1, GONE = 2, MOST_BLOCKS = 255, MOST_HOUSES = 180;

// sixteen ways to turn a house, written out so that everyone has the same numbers: [cos, sin]
const A = 0.9238795325112867, B = 0.7071067811865476, E = 0.3826834323650898;
export const TURNS = [[1, 0], [A, E], [B, B], [E, A], [0, 1], [-E, A], [-B, B], [-A, E], [-1, 0], [-A, -E], [-B, -B], [-E, -A], [0, -1], [E, -A], [B, -B], [A, -E]];
export const yawOf = (h) => h.t * Math.PI / 8;
export const toWorld = (h, x, z) => [h.x + x * h.c + z * h.s, h.z - x * h.s + z * h.c];
export const toHouse = (h, x, z) => { const a = x - h.x, b = z - h.z; return [a * h.c - b * h.s, a * h.s + b * h.c]; };
// a direction or place in a block's own frame, turned into the house's
export const quarter = (s, x, z) => (s === 0 ? [x, z] : s === 1 ? [z, -x] : s === 2 ? [-x, -z] : [-z, x]);
export const cellAt = (h, b) => [(b.i + 0.5) * M.cell - h.w * C, (b.j + 0.5) * M.cell - h.d * C];
// Where a block goes, in the house's frame. In the roof `h` says where: for a row of the roof how many rows up from the eaves,
// in a gable the column from the left + the row / 8 (both 1.5 m wide and 1.05 m high)
export function spot(h, b) {
  const [x, z] = cellAt(h, b), y = b.f * H, at = KIT[KINDS[b.k]].at; if (!at) return [x, y, z]; if (at === 'loose') { const n = Math.round(b.h * 32); return [x + (n & 15) * 0.1875 - 1.4, y, z + (n >> 4) * 0.1875 - 1.4]; }
  if (at === 'lift') return [x, y + b.h, z]; if (at === 'crest') return [x, y + h.d * UP, 0]; if (at === 'row') { const [a, c] = quarter(b.s, 0, -b.h * ROW); return [x + a, y + b.h * UP, z + c]; }
  const col = Math.floor(b.h), [a, c] = quarter(b.s, (col + 0.5) * ROW - h.d * C, 0); return [x + a, y + (b.h - col) * 8 * UP, c];
}

// one part of a block, in the house's frame
export function placed(h, b, p) {
  const [cx, y, cz] = spot(h, b), k = KIT[KINDS[b.k]].high ? b.h : 1, [ax, az] = quarter(b.s, p.x0, p.z0), [bx, bz] = quarter(b.s, p.x1, p.z1), swap = b.s & 1, axis = p.axis && (swap ? (p.axis === 'x' ? 'z' : 'x') : p.axis);
  const back = p.axis === 'x' ? b.s === 1 || b.s === 2 : b.s === 2 || b.s === 3, u = [y + p.b0 * k, y + p.t0 * k], v = [y + p.b1 * k, y + p.t1 * k], [lo, hi] = back ? [v, u] : [u, v];
  return { x0: cx + Math.min(ax, bx), x1: cx + Math.max(ax, bx), z0: cz + Math.min(az, bz), z1: cz + Math.max(az, bz), b0: lo[0], t0: lo[1], b1: hi[0], t1: hi[1], axis, flat: !!p.flat, block: b, off: false };
}
// the parts block b is made of when it is in state st, in the house's frame (what flies about when it breaks)
export const piecesOf = (h, b, st, m = 0) => partsOf({ ...b, st, m }, h.m).filter((p) => !p.show).map((p) => placed(h, b, p));
// Everything a house is asked for, worked out once. solids: its parts; cols: which of them stand in each cell, with a ring
// of cells round the house for what sticks out (eaves, steps); flights: its stairs
export function raise(o) {
  const [c, s] = TURNS[o.t], h = { ...o, c, s, made: [], again: 0, works: o.b.length > 0 && WORKS.has(o.b[0].k) }; h.nw = h.w + 2; h.nd = h.d + 2; h.on = bearers(h); h.hx = h.w * C + M.cell; h.hz = h.d * C + M.cell; h.r = Math.sqrt(h.hx * h.hx + h.hz * h.hz); return work(h);
}
// ...and once more when some of its blocks were broken: the parts of the others stay the same objects. What is taken away is marked (off)
export function work(h) {
  const { nw } = h; h.solids = []; h.cols = []; h.flights = []; h.again++;
  for (const [n, b] of h.b.entries()) {
    // (what is left of a wall lies on something: when that goes too, nothing is left)
    const st = b.st === GONE && b.f > 0 && h.on[n].length && h.on[n].every((q) => h.b[q].st === GONE) ? 3 : b.st;
    let m = h.made[n];
    const key = st + (b.m || 0) * 4;
    if (m?.key !== key) {
      if (m) for (const p of m.parts) p.off = true;
      const parts = [];
      if (st !== 3) for (const p of partsOf(b, h.m)) if (!p.show) parts.push(placed(h, b, p));
      m = h.made[n] = { key, st, parts };
    }
    for (const p of m.parts) h.solids.push(p);
    if (b.st !== GONE && b.k === K.stairs) { const [cx, cz] = cellAt(h, b), [ux, uz] = quarter(b.s, 0, 1), [rx, rz] = quarter(b.s, 1, 0); h.flights.push({ cx, cz, ux, uz, rx, rz, y: b.f * H }); }
  }
  h.top = h.low = 0;
  for (let k = 0; k < nw * h.nd; k++) h.cols.push([]);
  const at = (v, n) => Math.min(n + 1, Math.max(0, Math.floor(v / M.cell + n / 2) + 1));
  for (const p of h.solids) {
    h.top = Math.max(h.top, p.t0, p.t1);
    h.low = Math.min(h.low, p.b0, p.b1);
    const x0 = at(p.x0, h.w), x1 = at(p.x1, h.w), z1 = at(p.z1, h.d);
    for (let j = at(p.z0, h.d); j <= z1; j++) for (let i = x0; i <= x1; i++) h.cols[j * nw + i].push(p);
  }
  return h;
}

// Corners and the middles of sides as whole numbers, to ask what stands on what. s of a corner says which corner of its cell
const vertex = (b) => (b.i + (b.s < 2 ? 1 : 0)) + (b.j + (b.s === 0 || b.s === 3 ? 1 : 0)) * 32, ends = (b) => { const { i, j } = b, v = (x, z) => x + z * 32; return b.s === 0 ? [v(i, j + 1), v(i + 1, j + 1)] : b.s === 2 ? [v(i, j), v(i + 1, j)] : b.s === 1 ? [v(i + 1, j), v(i + 1, j + 1)] : [v(i, j), v(i, j + 1)]; };
const WALLS = new Set([K.wall, K.window, K.door, K.gate, K.slit_l, K.slit_r, K.wide]), INNER = new Set([K.inner_wall, K.inner_door]), GABLE = new Set([K.gable_l, K.gable_r, K.gable_fill]), FLOORS = new Set([K.floor, K.floor_open, K.floor_landing]);
export const kindOf = (b) => (WALLS.has(b.k) ? 'wall' : INNER.has(b.k) ? 'inner' : GABLE.has(b.k) ? 'gable' : FLOORS.has(b.k) ? 'floor' : KINDS[b.k]);
// For every block the numbers of those it lies on (empty: the ground, or it is held in some other way: server/stands.js)
function bearers(h) {
  const at = new Map(), key = (what, i, j, f, s = 0, x = 0) => `${what},${i},${j},${f},${s},${x}`, get = (...a) => { const n = at.get(key(...a)); return n === undefined ? [] : [n]; };
  h.b.forEach((b, n) => { const k = kindOf(b); at.set(k === 'corner' ? key(k, vertex(b), 0, b.f) : k === 'floor' ? key(k, b.i, b.j, b.f) : k === 'roof' ? key(k, b.i, 0, b.h, b.s) : k === 'gable' ? key(k, 0, 0, Math.round((b.h % 1) * 8), b.s, Math.floor(b.h)) : key(k, b.i, b.j, b.f, b.s), n); }); h.at = get;
  return h.b.map((b) => {
    const k = kindOf(b), { i, j, f, s } = b; if (k === 'eaves') return get('roof', i, 0, 0, s); if (k === 'ridge') return [...get('roof', i, 0, h.d - 1, 0), ...get('roof', i, 0, h.d - 1, 2)]; if (k === 'roof') return b.h ? get('roof', i, 0, b.h - 1, s) : get('band', i, j, f, s);
    if (k === 'gable') { const col = Math.floor(b.h), q = Math.round((b.h - col) * 8), half = Math.floor(col / 2); return q ? get('gable', 0, 0, q - 1, s, col) : get('band', i, s === 1 ? h.d - 1 - half : half, f, s); }
    if (f === 0) return []; if (k === 'wall') return get('band', i, j, f, s); if (k === 'corner') { const below = get('corner', vertex(b), 0, f - 1); return below.length ? below : get('floor', i, j, f); } if (k === 'inner' || k === 'stairs' || k === 'rail' || k === 'rail_end') return get('floor', i, j, f); return [];
  });
}
// blocks of a house are changed: [[number, state, which pieces are gone], …]. Everyone does the same with the same list
export function alter(b, list) { for (const [n, st, m] of list) if (b[n]) { b[n].st = st; b[n].m = m >>> 0; } }
export function change(map, h, list) { alter(h.b, list); work(h); map.houses.again = (map.houses.again || 0) + 1; }

// ---- the houses of a map ----  map.houses: { list, cells, n }, or nothing at all, and then none of this costs anything
const SQ = 16, NONE = [];
export function setHouses(map, list) {
  const hulls = map.meta?.sea ? (map.meta.ships || []).map((q) => hull(q, map.meta.sea.level, TURNS)) : []; if (!list?.length && !hulls.length) { map.houses = null; return null; }   // (hangar ships stand among them: hull.js)
  const V = { list: (list || []).map((h) => (h.solids ? h : raise(h))), cells: new Map(), w: Math.ceil(map.size / SQ), half: map.half }, at = (v) => Math.min(V.w - 1, Math.max(0, Math.floor((v + map.half) / SQ)));
  V.all = hulls.length ? [...V.list, ...hulls] : V.list; V.hulls = hulls; for (const h of V.all) for (let j = at(h.z - h.r); j <= at(h.z + h.r); j++) for (let i = at(h.x - h.r); i <= at(h.x + h.r); i++) { const q = j * V.w + i; if (V.cells.has(q)) V.cells.get(q).push(h); else V.cells.set(q, [h]); }
  map.houses = V; return V;
}
export function housesAt(map, x, z) { const V = map.houses; return V ? V.cells.get(Math.floor((z + V.half) / SQ) * V.w + Math.floor((x + V.half) / SQ)) || NONE : NONE; }
const column = (h, x, z) => { const i = Math.floor(x / M.cell + h.w / 2) + 1, j = Math.floor(z / M.cell + h.d / 2) + 1; return i < 0 || j < 0 || i >= h.nw || j >= h.nd ? NONE : h.cols[j * h.nw + i]; };
const along = (p, x, z) => { if (!p.axis) return 0; const k = p.axis === 'x' ? (x - p.x0) / (p.x1 - p.x0) : (z - p.z0) / (p.z1 - p.z0); return k < 0 ? 0 : k > 1 ? 1 : k; };
export const partTop = (p, x, z) => p.t0 + (p.t1 - p.t0) * along(p, x, z);
const topOf = partTop, underOf = (p, x, z) => p.b0 + (p.b1 - p.b0) * along(p, x, z);

// the highest top under (x, z) that is no higher than `most`, or `g` if none is higher than that
export function topAt(map, x, z, most, g, wheel = false) {
  for (const h of housesAt(map, x, z)) {
    const [a, b] = toHouse(h, x, z);
    for (const p of column(h, a, b)) {
      if (a < p.x0 || a > p.x1 || b < p.z0 || b > p.z1) continue;
      const t = h.y + topOf(p, a, b);
      if (t <= g) continue;
      // A rising deck can be above the step limit at the leading end of a track. Only intact slabs support wheels.
      if (wheel && h.works) {
        if (p.flat && t <= most + 0.55) g = t;
      } else if (t <= most) g = t;
    }
  }
  return g;
}
// the lowest underside over (x, z) that is higher than `from`
export function ceiling(map, x, z, from) {
  let best = Infinity; for (const h of housesAt(map, x, z)) { const [a, b] = toHouse(h, x, z); for (const p of column(h, a, b)) if (a >= p.x0 && a <= p.x1 && b >= p.z0 && b <= p.z1) { const u = h.y + underOf(p, a, b); if (u >= from && u < best) best = u; } } return best;
}
// a standing circle of radius R between the heights y0 and y1, moved out of the walls: first off the faces it stands before,
// then off corners, so that it slides along a row of blocks as along one wall
const four = (h, x, z, R) => { const a = column(h, x - R, z - R), b = column(h, x + R, z - R), c = column(h, x - R, z + R), d = column(h, x + R, z + R), out = [a]; for (const q of [b, c, d]) if (!out.includes(q)) out.push(q); return out; };
export function pushOut(map, x, z, y0, y1, R) {
  if (!map.houses) return [x, z];
  for (const h of housesAt(map, x, z)) {
    let [a, b] = toHouse(h, x, z), moved = false; if (a < -h.hx || a > h.hx || b < -h.hz || b > h.hz) continue; const lists = four(h, a, b, R);
    for (let pass = 0; pass < 3; pass++) for (const list of lists) for (const p of list) {
      if (p.flat || a <= p.x0 - R || a >= p.x1 + R || b <= p.z0 - R || b >= p.z1 + R) continue;
      const nx = a < p.x0 ? p.x0 : a > p.x1 ? p.x1 : a, nz = b < p.z0 ? p.z0 : b > p.z1 ? p.z1 : b, face = nx === a || nz === b; if (pass === 0 && !face) continue;
      if (h.y + topOf(p, nx, nz) <= y0 || h.y + underOf(p, nx, nz) >= y1) continue; const dx = a - nx, dz = b - nz, d2 = dx * dx + dz * dz; if (d2 >= R * R) continue; moved = true;
      if (d2 > 1e-10) { const d = Math.sqrt(d2); a = nx + dx / d * R; b = nz + dz / d * R; continue; }
      const l = a - p.x0, r = p.x1 - a, n = b - p.z0, f = p.z1 - b, m = Math.min(l, r, n, f); if (m === l) a = p.x0 - R; else if (m === r) a = p.x1 + R; else if (m === n) b = p.z0 - R; else b = p.z1 + R;   // (right inside: out the shortest way)
    }
    if (moved) [x, z] = toWorld(h, a, b);
  }
  return [x, z];
}
// what one bumps into within r metres of a place, each with its house (for what isn't a standing circle: cars, loose things)
export function* partsBy(map, x, z, r, flat = false) {
  for (const h of housesAt(map, x, z)) { const [a, b] = toHouse(h, x, z); for (const p of h.solids) if ((flat || !p.flat) && p.x0 < a + r && p.x1 > a - r && p.z0 < b + r && p.z1 > b - r) yield [h, p]; }
}
// is there anything over (x, z), within R, between the heights y0 and y1? (room to stand up)
export function overhead(map, x, z, y0, y1, R) {
  for (const h of housesAt(map, x, z)) { const [a, b] = toHouse(h, x, z); for (const list of four(h, a, b, R)) for (const p of list) if (a > p.x0 - R && a < p.x1 + R && b > p.z0 - R && b < p.z1 + R) { const u = h.y + underOf(p, a, b); if (u > y0 && u < y1) return true; } } return false;
}
// under a roof? (rain, the camera)
export const indoors = (map, x, y, z) => !!map.houses && ceiling(map, x, z, y + 1) < Infinity;

// The first part of a house on the way from a along d: { t (0..1), x, y, z, nx, ny, nz, what, house, block } or null.
// skip(part): leave this one out (what the camera has cut away)
export function houseHit(map, ax, ay, az, dx, dy, dz, skip = null) {
  if (!map.houses) return null; const l2 = dx * dx + dz * dz; let best = null, of = null;
  for (const h of map.houses.all || map.houses.list) {
    const ox = h.x - ax, oz = h.z - az; let m = l2 > 1e-12 ? (ox * dx + oz * dz) / l2 : 0; m = m < 0 ? 0 : m > 1 ? 1 : m; const ex = ox - dx * m, ez = oz - dz * m; if (ex * ex + ez * ez > h.r * h.r) continue;
    const oy = ay - h.y; if (Math.min(oy, oy + dy) > h.top || Math.max(oy, oy + dy) < h.low) continue;
    const [x, z] = toHouse(h, ax, az), vx = dx * h.c - dz * h.s, vz = dx * h.s + dz * h.c;
    // from cell to cell along the way, the ring round the house included
    let t0 = 0, t1 = best ? best.t : 1; for (const [o, d, e] of [[x, vx, h.hx], [z, vz, h.hz]]) { if (Math.abs(d) < 1e-9) { if (o < -e || o > e) t1 = -1; continue; } let p = (-e - o) / d, q = (e - o) / d; if (p > q) [p, q] = [q, p]; if (p > t0) t0 = p; if (q < t1) t1 = q; } if (t0 > t1) continue;
    const at = (v, n) => Math.min(n + 1, Math.max(0, Math.floor(v / M.cell + n / 2) + 1)); let i = at(x + vx * (t0 + 1e-7), h.w), j = at(z + vz * (t0 + 1e-7), h.d); const sx = vx > 0 ? 1 : -1, sz = vz > 0 ? 1 : -1, edge = (k, s, n) => (k - 1 - n / 2 + (s > 0 ? 1 : 0)) * M.cell;
    for (let from = t0; i >= 0 && j >= 0 && i < h.nw && j < h.nd;) {
      for (const p of h.cols[j * h.nw + i]) { if (skip?.(p)) continue; const t = cross(p, x, oy, z, vx, dy, vz, best ? best.t : 1); if (t !== null && (!best || t < best.t)) { best = { t, nx: NX, ny: NY, nz: NZ, part: p }; of = h; } }
      const tx = Math.abs(vx) < 1e-9 ? 9 : (edge(i, sx, h.w) - x) / vx, tz = Math.abs(vz) < 1e-9 ? 9 : (edge(j, sz, h.d) - z) / vz; from = Math.min(tx, tz); if (from > t1 || (best && best.t < from) || from >= 9) break; if (tx < tz) i += sx; else j += sz;
    }
  }
  if (!best) return null; const { t, nx, ny, nz, part } = best, h = of; return { t, x: ax + dx * t, y: ay + dy * t, z: az + dz * t, nx: nx * h.c + nz * h.s, ny, nz: -nx * h.s + nz * h.c, what: 'solid', house: h.ship ? null : h, ship: h.ship ? h : null, block: h.ship ? null : part.block };
}
// where a line enters a part, or null; the side it came in by is left in NX, NY, NZ
let NX = 0, NY = 0, NZ = 0;
function cross(p, x, y, z, dx, dy, dz, most) {
  let t0 = 0, t1 = most, n = -1;
  const cut = (k, side, over, speed) => { if (speed === 0) { if (over > 0) t1 = -1; return; } const t = -over / speed; if (speed < 0) { if (t > t0) { t0 = t; n = side; } } else if (t < t1) t1 = t; };   // over: how far outside this side it begins; speed: how fast that grows
  cut(0, 0, p.x0 - x, -dx); if (t0 > t1) return null; cut(0, 1, x - p.x1, dx); if (t0 > t1) return null; cut(0, 2, p.z0 - z, -dz); if (t0 > t1) return null; cut(0, 3, z - p.z1, dz); if (t0 > t1) return null;
  const e = p.axis === 'x' ? (p.t1 - p.t0) / (p.x1 - p.x0) : p.axis ? (p.t1 - p.t0) / (p.z1 - p.z0) : 0, u = p.axis === 'x' ? (p.b1 - p.b0) / (p.x1 - p.x0) : p.axis ? (p.b1 - p.b0) / (p.z1 - p.z0) : 0, a = p.axis === 'x' ? x - p.x0 : z - p.z0, d = p.axis === 'x' ? dx : dz;
  cut(0, 4, y - p.t0 - e * a, dy - e * d); if (t0 > t1) return null; cut(0, 5, p.b0 + u * a - y, u * d - dy); if (t0 > t1) return null;
  NX = NY = NZ = 0; if (n === 0) NX = -1; else if (n === 1) NX = 1; else if (n === 2) NZ = -1; else if (n === 3) NZ = 1;
  else if (n === 4 || n < 0) { const l = 1 / Math.sqrt(1 + e * e); NY = l; if (p.axis === 'x') NX = -e * l; else if (p.axis) NZ = -e * l; }
  else { const l = 1 / Math.sqrt(1 + u * u); NY = -l; if (p.axis === 'x') NX = u * l; else if (p.axis) NZ = u * l; }
  return t0;
}

// The flights of stairs beside or under a place, whichever floor they are on. up, down: metres past the first riser, or the
// first nosing, going that way; ux, uz: which way is up, in the world; on: on the flight itself; y: the floor it starts from
export const FLIGHT = { rise: RISE, going: S.going, n: S.n };
export function flightsBy(map, x, z, y, reach = 3) {
  const out = []; for (const h of housesAt(map, x, z)) { if (!h.flights.length) continue; const [a, b] = toHouse(h, x, z);
    for (const f of h.flights) { const lx = (a - f.cx) * f.rx + (b - f.cz) * f.rz, lz = (a - f.cx) * f.ux + (b - f.cz) * f.uz, base = h.y + f.y; if (lx < SX0 - 0.1 || lx > SX1 || lz < S0 - reach || lz > S1 + reach || y < base - 0.3 || y > base + H + 0.3) continue;
      const on = lz >= S0 && lz <= S1, at = lz < S0 ? 0 : lz > S1 ? H : line(lz); if (Math.abs(y - base - at) > 0.45) continue;
      out.push({ up: lz - S0 - S.going / 2, down: S1 - S.going / 2 - lz, ux: f.ux * h.c + f.uz * h.s, uz: -f.ux * h.s + f.uz * h.c, on, y: base, rise: RISE, going: S.going, n: S.n }); } } return out;
}

// ---- as bytes, for the map file and the wire ----  11 a house and 4 a block, 4 more for one that pieces are gone from; what a place is rounded to is what it is
const Q = 32;
export function snap(h) { h.x = Math.round(h.x * Q) / Q; h.z = Math.round(h.z * Q) / Q; h.y = Math.round(h.y * Q) / Q; for (const b of h.b) b.h = Math.min(255, Math.round((b.h || 0) * Q)) / Q; return h; }
export function packHouses(list) {
  const out = new Uint8Array(1 + list.reduce((n, h) => n + 11 + h.b.reduce((k, b) => k + (b.m ? 8 : 4), 0), 0)), dv = new DataView(out.buffer); let o = 0; out[o++] = list.length;
  for (const h of list) { dv.setInt16(o, h.x * Q, true); dv.setInt16(o + 2, h.z * Q, true); dv.setInt16(o + 4, h.y * Q, true); out[o + 6] = h.t; out[o + 7] = h.w; out[o + 8] = h.d; out[o + 9] = h.n | (h.m || 0) << 4; out[o + 10] = h.b.length; o += 11; for (const b of h.b) { out[o] = b.k; out[o + 1] = b.i | b.j << 4; out[o + 2] = b.f | b.s << 3 | b.st << 5 | (b.m ? 128 : 0); out[o + 3] = Math.round(b.h * Q); o += 4; if (b.m) { dv.setUint32(o, b.m, true); o += 4; } } }
  return out;
}
export function unpackHouses(u) {   // throws on anything that isn't sound (a map file may come from an editor)
  const bad = () => { throw new Error('bad houses'); }, dv = new DataView(u.buffer, u.byteOffset, u.byteLength), list = []; let o = 1; if (!u.length || u[0] > MOST_HOUSES) bad();
  for (let n = u[0]; n > 0; n--) {
    if (o + 11 > u.length) bad(); const h = { x: dv.getInt16(o, true) / Q, z: dv.getInt16(o + 2, true) / Q, y: dv.getInt16(o + 4, true) / Q, t: u[o + 6], w: u[o + 7], d: u[o + 8], n: u[o + 9] & 15, m: u[o + 9] >> 4, b: [] }, m = u[o + 10]; o += 11; if (h.t > 15 || h.w < 1 || h.w > 15 || h.d < 1 || h.d > 15 || h.n < 1 || h.n > 6 || h.m > SHEET || o + m * 4 > u.length) bad();
    for (let k = 0; k < m; k++, o += 4) { if (o + 4 > u.length) bad(); const b = { k: u[o], i: u[o + 1] & 15, j: u[o + 1] >> 4, f: u[o + 2] & 7, s: u[o + 2] >> 3 & 3, st: u[o + 2] >> 5 & 3, h: u[o + 3] / Q, m: 0 }; if (b.k >= KINDS.length || b.i >= h.w || b.j >= h.d || b.st > GONE) bad(); if (u[o + 2] & 128) { if (o + 8 > u.length) bad(); b.m = dv.getUint32(o + 4, true); o += 4; } h.b.push(b); } list.push(h);
  }
  if (o !== u.length) bad(); return list;
}
export const sameHouse = (a, b) => a.x === b.x && a.z === b.z && a.t === b.t && a.b.length === b.b.length;
