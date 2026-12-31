// The grappling hook: every soldier has one. Where it can hold, getting up the wall on its rope, and in by a window or over the edge of
// a roof. Server and browser run the same: all of it is in the soldier's own part of the snapshot. The measures are the workbench's clips'
// (`grapple_*` in the clips' manifest; test/grapple.test.js compares). `openings` finds windows and edges of roofs for whoever wants to
// go in by one: climbing in from the ground can ask it too.
import { clamp, wrapAngle } from '../fieldkit/core/math.js';
import { GONE, K, M, army, housesAt, piecesOf, pushOut, quarter, spot, toHouse, toWorld } from './houses.js';
import { heightAt, waterAt } from './terrain.js';
import { LINE } from './swim.js';

export const LONG = 15, WALL = 0.92, SILL = 1.012, FACE = 0.15, BELOW = 2.15, ASIDE = 0.35, EAVE = { out: 0.602, down: 0.233, ahead: 0.318 };   // LONG: the rope (the owner’s to settle). WALL: his feet from the middle of the wall's thickness; BELOW: how far under the edge they are when he goes in; ASIDE: how far left of a window's middle; EAVE: where a roof's edge is seen, from the wall's line and the top of the wall
// The edges of a base's roofs, which have no eaves of their own to ask: out: how far the edge stands out from the wall's line, up: how high it
// is over the top of the wall, rise: how much higher he stands once he is over it, tilt: how steep the roof is from there. The clip is made
// for the village's (EAVES); on the way in `over` leads him from the one to the other
const EAVES = { out: EAVE.out, up: -EAVE.down, rise: 0.36, tilt: 0.7 }, FLAT = { out: 0.15, up: 0, rise: 0, tilt: 0 }, ARCH = { out: 0.3, up: 0.15, rise: 0.22, tilt: 0.33 }, HUT = { out: 0.6, up: 0.03, rise: 0.27, tilt: 0.41 };
// The ends of roofs, where the edge climbs with the slope: up: how high it is, `side` metres to the left of its middle; mid: where that is in the block
const THICK = M.roof.thick, half = M.roof.rise / 2, tilt = M.roof.rise / M.roof.row, slope = (k) => ({ mid: 0, wide: 0.7, up: (side) => half + THICK + k * tilt * side });
const ENDS = { [K.gable_l]: slope(-1), [K.gable_r]: slope(1), [K.hut_gable]: { mid: -M.cell / 2, wide: 4.6, up: (side) => 2.8 - Math.abs(side) * 2.72 / 6.6 }, [K.vault_end]: { mid: 0, wide: 20, up: (side) => 4.4 - 4.2 * (side / 22.8) * (side / 22.8) } };
const ease = (t, a, b) => { const k = clamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
export const over = (o, t) => (o.roof ? [(EAVE.out - o.out) * ease(t, 0, 1.1), (o.rise - EAVES.rise) * ease(t, 1.6, 2.4)] : [0, 0]);   // [further in, higher], t: seconds in the clip
export const CLIMB = 1, SHAKEN = 40, RUN = 1.5, AGAIN = 120, PACE = 3.2;   // m/s up and down and along the wall; SHAKEN: a hit that takes this much makes him let go; ticks between two; m/s to the wall
// what he is at (s.grap), and how long the parts take, in ticks (s.grapT)
export const SHOOTS = 1, WALKS = 2, STARTS = 3, HANGS = 4, NEARS = 5, ENTERS = 6;
export const T = { drawn: 30, fires: 42, caught: 64, off: 70, start: 60, near: 21 };
const RATE = { window: 1.15, roof: 1.35 };
// his way in: [seconds in the clip, forward, to his left, up]
export const PATHS = {
  window: { dur: 2.1, free: 1.633, breaks: 1.1, keys: [[0, 0, 0, 0], [0.1333, 0.0094, -0.0247, 0.0402], [0.3, 0.0433, -0.1022, 0.177], [0.6, 0.1425, -0.245, 0.5184], [0.7333, 0.2008, -0.2753, 0.6947], [0.9667, 0.362, -0.3219, 1.1144], [1.1, 0.4915, -0.3404, 1.3209], [1.2, 0.608, -0.3483, 1.4162], [1.3, 0.7532, -0.35, 1.4318], [1.3667, 0.9388, -0.35, 1.382], [1.5333, 1.5199, -0.35, 1.1841], [1.5667, 1.6062, -0.35, 1.1568], [1.6, 1.6676, -0.35, 1.1408], [1.8, 1.8172, -0.35, 1.138], [2, 1.8989, -0.35, 1.138], [2.1, 1.91, -0.35, 1.138]] },
  roof: { dur: 2.8333, free: 2.467, breaks: 9, keys: [[0, 0, 0, 0], [0.1333, 0.0076, 0, 0.0383], [0.3667, 0.0379, 0, 0.2242], [0.7667, 0.0404, 0, 0.565], [1.1, 0.0204, 0, 0.8851], [1.2667, 0.0347, 0, 1.1023], [1.5333, 0.1399, 0, 1.5677], [1.7333, 0.2557, 0, 1.9059], [1.8667, 0.3363, 0, 2.077], [2.0333, 0.4703, 0, 2.2367], [2.2667, 0.7242, 0, 2.4305], [2.4, 0.8263, 0, 2.4955], [2.5333, 0.85, 0, 2.5096], [2.8333, 0.85, 0, 2.5096]] },
};
export function along(P, t) { const { keys: Q } = P; let i = 1; while (i < Q.length - 1 && Q[i][0] < t) i++; const a = Q[i - 1], b = Q[i], k = clamp((t - a[0]) / (b[0] - a[0]), 0, 1); return [1, 2, 3].map((j) => a[j] + (b[j] - a[j]) * k); }
export const inClip = (s, roof) => s.grapT / 60 * RATE[roof ? 'roof' : 'window'];   // seconds in the clip he goes in by

// Every window and edge of a roof of a house, in the world: { n: its block, roof, x, z: its middle on the wall's line, y: the sill or the
// edge, ox, oz: straight out from the wall, yaw: of whoever faces it, wide: how far to either side of the middle a rope may hang }
export function openings(h) {
  if (h.ways?.again === h.again) return h.ways.list; if (h.ship) return (h.ways = { again: h.again, list: decks(h) }).list; const list = [];
  h.b.forEach((b, n) => {
    if (b.st === GONE) return; const end = ENDS[b.k]; if (end) { const [x, y, z] = spot(h, b), [qx, qz] = quarter(b.s, end.mid, M.cell / 2), [ox, oz] = quarter(b.s, 0, 1), [wx, wz] = toWorld(h, x + qx, z + qz), ux = ox * h.c + oz * h.s, uz = -ox * h.s + oz * h.c; list.push({ n, roof: true, x: wx, z: wz, y: h.y + y + end.up(0), ox: ux, oz: uz, yaw: Math.atan2(-ux, -uz), wide: end.wide, out: FLAT.out, rise: 0, tilt: 0, holds: n, up: end.up }); return; }
    const base = b.k === K.band && army(h.m) ? brim(h, b) : null, roof = b.k === K.eaves || !!base; if (!roof && b.k !== K.window) return; const E = base || EAVES;
    const [x, y, z] = spot(h, b), [qx, qz] = quarter(b.s, 0, M.cell / 2), [ox, oz] = quarter(b.s, 0, 1), [wx, wz] = toWorld(h, x + qx, z + qz), ux = ox * h.c + oz * h.s, uz = -ox * h.s + oz * h.c;
    list.push({ n, roof, x: wx, z: wz, y: h.y + y + (roof ? E.up : SILL), out: roof ? E.out : FACE + 0.061, rise: E.rise, tilt: E.tilt, holds: base ? base.holds : n, ox: ux, oz: uz, yaw: Math.atan2(-ux, -uz), wide: roof ? 1.2 : 0 });
  });
  h.ways = { again: h.again, list }; return list;
}
// The edge of a hangar ship's deck, all the way round (GAPS: there its railing is open). Its side leans away under it, so whoever hangs there
// has nothing for his feet (`free`), and he may shoot the hook swimming
export const GAPS = [...[-70, -58, -46, -34, -22, 22, 34, 46, 70].map((z) => [-(Math.abs(z) > 66 ? 19.7 : 19.95), z, -1, 0, 1.1]), ...[-70, -58, -46, -34, -22, -10, 2, 14, 26, 38, 50, 70].map((z) => [Math.abs(z) > 66 ? 19.7 : 19.95, z, 1, 0, Math.abs(z) > 66 ? 1.1 : 4.5]), [-14.5, -89.95, 0, -1, 1.1], [0, -89.95, 0, -1, 4.5], [14.5, -89.95, 0, -1, 1.1], [-14.55, 82.85, -0.81, 0.586, 1.1], [14.55, 82.85, 0.81, 0.586, 1.1], [0, 89.95, 0, 1, 4.5]];
const decks = (h) => GAPS.map(([a, b, ox, oz, wide], n) => { const [x, z] = toWorld(h, a, b), ux = ox * h.c + oz * h.s, uz = -ox * h.s + oz * h.c; return { n, roof: true, free: true, x, z, y: h.y + 12, out: FLAT.out, rise: 0, tilt: 0, holds: n, ox: ux, oz: uz, yaw: Math.atan2(-ux, -uz), wide }; });
// the roof that begins over this beam of a base's building, or null: a floor with nothing on it and none beyond, the hangar's arch, a hut's roof
function brim(h, b) {
  const at = (q) => q.st !== GONE && q.f === b.f, arch = h.b.findIndex((q) => at(q) && ((q.k === K.vault || q.k === K.vault_end || q.k === K.hut_roof) && q.j === b.j)); if (arch >= 0) return b.s & 1 ? { ...(h.b[arch].k === K.hut_roof ? HUT : ARCH), holds: arch } : null;
  const [ox, oz] = quarter(b.s, 0, 1), floor = (i, j) => h.b.findIndex((q) => at(q) && q.k === K.floor && q.i === i && q.j === j), holds = floor(b.i, b.j); if (holds < 0 || floor(b.i + Math.round(ox), b.j + Math.round(oz)) >= 0) return null;
  return h.b.some((q) => at(q) && q !== b && q.i === b.i && q.j === b.j && q.s === b.s && [K.wall, K.window, K.door, K.gate, K.wide, K.slit_l, K.slit_r].includes(q.k)) ? null : { ...FLAT, holds };
}
// how high the edge is, `side` to the left of its middle
export const topOf = (o, side) => (o.up ? o.y + o.up(side) - o.up(0) : o.y);
// a place `side` to the left (of one who faces the wall) and `out` from the wall's line
export const beside = (o, side, out) => [o.x + o.ox * out - o.oz * side, o.z + o.oz * out + o.ox * side];
// does what the hook sits on still stand: the wall under a sill, the slab of a roof
export function firm(h, o, x, z) {
  if (h?.ship) return true; const b = h?.b[o.holds]; if (!b || b.st === GONE) return false; const [a, c] = toHouse(h, x, z), { roof } = o, [ox, oz] = quarter(h.b[o.n].s, 0, 1), d = roof ? (o.out > 0.5 ? 0.35 : 0.25) : EAVE.out - 0.391, u = a - ox * d, v = c - oz * d, y = spot(h, b)[1] + M.window.y0;
  return piecesOf(h, b, b.st, b.m).some((p) => u > p.x0 - 0.05 && u < p.x1 + 0.05 && v > p.z0 - 0.2 && v < p.z1 + 0.2 && (roof || (p.t0 > y - 0.12 && p.b0 < y - 0.05)));
}
const clearAt = (map, x, z, y0, y1, r = 0.28) => { const [a, b] = pushOut(map, x, z, y0, y1, r); return Math.abs(a - x) + Math.abs(b - z) < 1e-3; };
// where he starts his way in at an opening, and whether he can stand where it ends. side: for a roof, how far left of its middle
export const start = (o, side) => { const [x, z] = beside(o, o.roof ? side : ASIDE, WALL); return { x, z, y: topOf(o, side) - BELOW }; };
export function fits(map, o, side, ground) {
  const P = PATHS[o.roof ? 'roof' : 'window'].keys, [ein, eup] = over(o, 9), e = P[P.length - 1].map((v, i) => v + (i === 1 ? ein : i === 3 ? eup : 0)), at = start(o, side), x = at.x - o.ox * e[1] - o.oz * e[2], z = at.z - o.oz * e[1] + o.ox * e[2], y = at.y + e[3], g = ground(map, x, z, y + 0.2);
  return Math.abs(g - y) < 0.45 && clearAt(map, x, z, g + 0.45, g + 1.3, 0.26);
}
// How far from the crosshair a window or an edge may be, in radians: LEVEL: looking lower than this he only walks about; NEAR: beside or under
// it; OVER: over an edge, on the roof or the sky just above; STEEP: more of both for each radian he looks up past HIGH, for at the foot of a
// wall the edge is further up than anyone can look (the view ends at 1.35)
const LEVEL = 0.1, NEAR = 0.075, OVER = 0.17, STEEP = 0.7, HIGH = 0.8;
// Where his hook would hold if he shot it now: the window or edge his crosshair is on, or next to. ground, meets: groundAt of sim.js and houseHit
// (asked for, since those files read this one). { h: the house's number, o, side, x, y, z: where the rope goes over, foot: [x, z] }
export function hookAt(map, s, ground, meets, blocked) {
  const swims = s.swim === 1; if (!map.houses || !(s.grounded || swims) || s.prone || s.air || s.ride || s.hp <= 0 || s.aimPitch < LEVEL) return null; let best = null, least = 1;
  const ey = s.y + 1.58, fx = Math.sin(s.aimYaw), fz = Math.cos(s.aimYaw), rise = Math.tan(s.aimPitch), cp = Math.cos(s.aimPitch), sp = Math.sin(s.aimPitch), more = Math.max(0, s.aimPitch - HIGH) * STEEP;
  const sx = s.x - fz * s.side, sy = s.y + s.eye, sz = s.z + fx * s.side;   // (the line of the crosshair: `shoulder` in bullets.js)
  for (const h of map.houses.all || map.houses.list) {
    if (swims && !h.ship) continue; const far = h.r + LONG - 4; if ((h.x - s.x) * (h.x - s.x) + (h.z - s.z) * (h.z - s.z) > far * far) continue;
    for (const o of openings(h)) {
      const facing = fx * o.ox + fz * o.oz; if (facing > -0.3) continue; const ax = s.x - o.x, az = s.z - o.z, off = ax * o.ox + az * o.oz; if (off < 0.35 || off > LONG - 4) continue; const left = -ax * o.oz + az * o.ox;
      // where his view meets the wall, the point of the window or the edge nearest to that, and how far apart the two are to his eye
      const bx = sx - o.x, bz = sz - o.z, gap = Math.max(0, bx * o.ox + bz * o.oz - o.out) / -facing, look = -bx * o.oz + bz * o.ox + (-fx * o.oz + fz * o.ox) * gap, hit = sy + rise * gap, side = o.roof ? clamp(look, -o.wide, o.wide) : ASIDE, y = topOf(o, side);
      const [tx, tz] = beside(o, o.roof ? side : clamp(look, -M.window.w / 2, M.window.w / 2), o.out), ty = o.roof ? y : clamp(hit, o.y, o.y + M.window.y1 - M.window.y0), dx = tx - sx, dy = ty - sy, dz = tz - sz, l3 = Math.hypot(dx, dy, dz);
      const v = Math.acos(clamp(((dx * fx + dz * fz) * cp + dy * sp) / l3, -1, 1)) / ((o.roof && Math.atan2(dy, Math.hypot(dx, dz)) < s.aimPitch ? OVER : NEAR) + more) + off * 1e-3; if (v >= least) continue;
      const { out } = o, [x, z] = beside(o, side, out), [gx, gz] = beside(o, side, WALL), foot = swims ? s.y : ground(map, gx, gz, s.y + 0.6), up = y - foot; if (Math.abs(foot - s.y) > 1.5 || up < BELOW + 0.3 || up > LONG - 1.6) continue;
      const [mx, mz] = o.roof ? [x, z] : [o.x, o.z], vx = mx - s.x, vy = y + (o.roof ? 0 : 0.5) - ey, vz = mz - s.z, l = Math.hypot(vx, vy, vz); if (l > LONG - (o.roof ? 1.5 : 0.35)) continue;
      if ((!swims && (waterAt(map, gx, gz) ?? -1e9) > foot + 0.3) || !firm(h, o, x, z) || !fits(map, o, side, ground)) continue;
      // nothing between him and it (right under it he leans out), none on his way to the wall, and the wall free all the way up
      if (off > 2.2) { const t = meets(map, s.x, ey, s.z, vx + o.ox * 0.12, vy + (o.roof ? -0.06 : 0), vz + o.oz * 0.12); if (t && t.t * l < l - 0.4) continue; }
      let ok = true; const way = Math.hypot(gx - s.x, gz - s.z); for (let d = 0.4; ok && d < way + 0.4; d += 0.4) { const k = Math.min(1, d / Math.max(way, 1e-6)), px = s.x + (gx - s.x) * k, pz = s.z + (gz - s.z) * k; ok = !blocked(map, s, px, pz) && (swims || Math.abs(ground(map, px, pz, s.y + 0.6) - s.y) < 1.6); }
      for (let q = foot + 1; ok && q < y - 0.4; q += 1.2) ok = clearAt(map, gx, gz, q, q + 1.2); if (!ok) continue;
      // and a wall for his feet all the way: not up through the air before an open door or gate
      if (!o.free) for (const d of [-0.2, 0.2]) { const [wx, wz] = beside(o, side + d, WALL); for (let q = foot + 0.4; ok && q < y - BELOW + 0.4; q += 0.3) ok = wallBy(map, wx, wz, q, o); } if (!ok) { least = v; best = null; continue; }   // (nor what is beside it: he looks at this one)
      least = v; best = { h: h.ship ? SHIPS + map.houses.hulls.indexOf(h) : map.houses.list.indexOf(h), o, side, x, y, z, foot: [gx, gz] };
    }
  }
  return best;
}
export const ready = (s) => !s.grap && !s.grapC;
export function begin(s, at) { Object.assign(s, { grap: SHOOTS, grapT: 0, grapH: at.h + 1, grapB: at.o.n, grapI: at.o.n, ex: at.x, ey: at.y, ez: at.z, ox: 0, oz: 0, turn: 0, vx: 0, vz: 0, crouch: false, aim: false, up: 0, ready: 0 }); }
// lets go: he falls, or stands where he is
export function drop(s) { const high = s.grap >= HANGS; Object.assign(s, { grap: 0, grapT: 0, grapH: 0, grapB: 0, grapI: 0, grapC: AGAIN, ox: 0, oz: 0, turn: 0 }); if (high) { s.grounded = false; s.vy = 0; if (s.weapon || s.next) return; s.next = 17; } }
const SHIPS = 200;   // (ships are numbered from here, houses are fewer: MOST_HOUSES)
export const houseOf = (map, s) => (s.grapH > SHIPS ? map.houses?.hulls?.[s.grapH - 1 - SHIPS] : map.houses?.list[s.grapH - 1]), openingOf = (h, n) => openings(h).find((o) => o.n === n);
// the opening he can go in by from where he hangs: the one he is beside, or the edge over him
export function entry(map, s, ground) {
  const h = houseOf(map, s), hold = h && openingOf(h, s.grapB); if (!hold) return null; let best = null, least = 1;
  for (const o of openings(h)) {
    if (o.ox * hold.ox + o.oz * hold.oz < 0.99) continue; const off = (o.x - hold.x) * hold.ox + (o.z - hold.z) * hold.oz; if (Math.abs(off) > 0.1) continue; const side = -(s.x - o.x) * o.oz + (s.z - o.z) * o.ox; if (o.roof && Math.abs(side) > o.wide + 0.3) continue;
    const at = start(o, side), a = Math.hypot(at.x - s.x, at.z - s.z) / 0.55, b = Math.abs(at.y - s.y) / 0.6; if (Math.max(a, b) >= least || (o.roof && Math.abs(s.oz) > 0.25) || !fits(map, o, side, ground)) continue; least = Math.max(a, b); best = { o, side, at };
  }
  return best;
}
// One tick on the rope. way: { up, side, go, off }: -1 to 1, in by what is at hand, let go; still: he has his pistol out. False: it is over
export function swing(map, s, way, still, ground) {
  const h = houseOf(map, s), o = h && openingOf(h, s.grapB); if (!o || !firm(h, o, s.ex, s.ez)) return false;
  const lx = -o.oz, lz = o.ox, px = s.ex + o.ox * (WALL - o.out), pz = s.ez + o.oz * (WALL - o.out), dt = 1 / 60; s.grapT = Math.min(65000, s.grapT + 1);
  if (s.grap === HANGS) {
    if (way.off) return false; const v = s.ox * s.turn, push = way.side && !still ? clamp(7 * (way.side * RUN - v), -3.6, 3.6) : -(still ? 3 : 1.1) * v;
    s.turn += (-9.81 * Math.sin(s.oz) + push) / Math.max(1, s.ox - 1.05) * dt; let to = s.oz + s.turn * dt; if (!way.side && Math.abs(to) < 0.004 && Math.abs(s.turn) < 0.01) { to *= 0.9; s.turn *= 0.9; }
    // (the end of the wall turns him back, and so does a doorway; where the wall was shot away under him he goes up and down all the same)
    if (Math.abs(to - s.oz) > 1e-6) { const a = Math.sin(to) * s.ox, b = Math.sin(s.oz) * s.ox, y = s.y + 0.4; if (!wallBy(map, px + lx * a, pz + lz * a, y, o) && wallBy(map, px + lx * b, pz + lz * b, y, o)) { s.turn *= Math.abs(to) > Math.abs(s.oz) ? -0.3 : 1; if (Math.abs(to) > Math.abs(s.oz)) to = s.oz; } }
    const long = Math.max(BELOW, s.ox - (still ? 0 : way.up) * CLIMB * dt), at = (a, l) => [px + lx * l * Math.sin(a), s.ey - l * Math.cos(a), pz + lz * l * Math.sin(a)]; let [x, y, z] = at(to, long);
    // (and so does something that stands out from it)
    if (!clearAt(map, x, z, y + 0.3, y + 1.6)) { s.turn = Math.abs(to) > Math.abs(s.oz) ? -s.turn * 0.3 : s.turn; to = s.oz; [x, y, z] = at(to, s.ox); } else s.ox = long;
    s.vx = (x - s.x) * 60; s.vz = (z - s.z) * 60; s.vy = (y - s.y) * 60; Object.assign(s, { x, y, z, oz: to }); const wet = o.free ? waterAt(map, x, z) : null; if (wet !== null && y <= wet - LINE && way.up < 0) return false;   // (down into the water again)
    const g = ground(map, x, z, y + 0.5); if (y <= g && way.up <= 0 && s.grapT > 20) { s.y = g; s.grap = WALKS; return false; } if (y < g) s.y = g;
    const top = way.up > 0 && s.ox <= BELOW + 1e-3, e = !still && (way.go || top) && entry(map, s, ground); if (e && (way.go || e.o.n === s.grapB)) { s.grap = NEARS; s.grapT = 0; s.grapI = e.o.n; s.turn = 0; if (e.o.roof) s.oz = e.side; else s.oz = 0; } return true;
  }
  const to = openingOf(h, s.grapI); if (!to) return false; const at = start(to, s.oz);
  if (s.grap === NEARS) { const left = Math.max(1, T.near - s.grapT + 1); for (const k of ['x', 'y', 'z']) s[k] += (at[k] - s[k]) / left; s.vx = s.vy = s.vz = 0; if (s.grapT >= T.near) { s.grap = ENTERS; s.grapT = 0; } return true; }
  const P = PATHS[to.roof ? 'roof' : 'window'], t = inClip(s, to.roof), [ein, eup] = over(to, t), [f0, l, u0] = along(P, t), f = f0 + ein, u = u0 + eup; s.x = at.x - to.ox * f - to.oz * l; s.z = at.z - to.oz * f + to.ox * l; s.y = at.y + u;
  if (t >= P.free) { const g = ground(map, s.x, s.z, s.y + 0.4); if (Math.abs(g - s.y) < 0.5) s.y += (g - s.y) * 0.25; } s.crouch = t >= P.free;
  return !(t >= P.dur || (t >= P.free && (way.up || way.side)));
}
// Is there a wall for his feet at this height: something solid, or a hole he can step across (a window, never a doorway or a gate)
const ACROSS = 1.5;
function wallBy(map, x, z, y, o) {
  for (const h of housesAt(map, x, z)) {
    const [a, b] = toHouse(h, x - o.ox * (WALL - 0.02), z - o.oz * (WALL - 0.02)), q = y - h.y; let low = Math.min(0, q), high = 1e9, on = false;
    for (const p of h.solids) { if (p.flat || a < p.x0 - 0.1 || a > p.x1 + 0.1 || b < p.z0 - 0.1 || b > p.z1 + 0.1) continue; if (p.b0 <= q && p.t0 >= q) { on = true; break; } if (p.t0 < q) low = Math.max(low, p.t0); else high = Math.min(high, p.b0); }
    if (on || high - low <= ACROSS) return true;
  } return false;
}
export const turnTo = (s, yaw, most = 0.14) => { s.yaw = wrapAngle(s.yaw + clamp(wrapAngle(yaw - s.yaw), -most, most)); };
export const under = (map, s) => s.y - heightAt(map, s.x, s.z);
