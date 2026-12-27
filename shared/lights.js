// The light in the houses after nightfall: where the lamps hang, where the switches are, and who may use one. A house is lit unless
// somebody has switched it off (`dark` of the house, the server's to say) or so much of it is gone that the power is too. That it is
// night, and how it looks, is each browser's own business (render/lamps.js); in the match a lit house and a dark one are alike.
import { GONE, K, M, PROPS, cellAt, housesAt, quarter, toHouse } from './houses.js';

const C = M.cell / 2, H = M.storey, REACH = 1.5, BROKEN = 0.3, WALLS = new Set([K.wall, K.window, K.door, K.gate, K.slit_l, K.slit_r, K.wide]), FLOORS = new Set([K.floor, K.floor_open, K.floor_landing]);
const has = (h, k) => h.b.some((b) => b.k === K[k]);
// Everything about the light of house h, worked out once, in the house's own frame. null: it has none (walls, tents, fuel)
//   switches: { x, y, z, nx, nz (into the room), n: the block it is on }    lamps: { x, y, z, cord: how long a cord it hangs on; 0: its fitting is drawn by render/base.js }
//   tops: for each cell how high its highest lamp hangs                      ways: where light falls out: { x, z, nx, nz (out), half: how wide, far, k }
export function wiring(h) {
  if (h.wires !== undefined) return h.wires; const hall = has(h, 'vault'), hut = has(h, 'hut_roof'), switches = [], lamps = [], ways = [], put = (b, n, x) => { const [cx, cz] = cellAt(h, b), [a, c] = quarter(b.s, x, C - M.wall / 2 - 0.012), [nx, nz] = quarter(b.s, 0, -1); switches.push({ x: cx + a, y: b.f * H + 1.2, z: cz + c, nx, nz, n }); };
  h.b.forEach((b, n) => {
    if (b.k === K.door) put(b, n, 0.98); else if (b.k === K.gate) { const out = (x) => { const [cx, cz] = cellAt(h, b), [a, c] = quarter(b.s, x, 0); return b.s & 1 ? Math.abs(cz + c) : Math.abs(cx + a); }; put(b, n, out(C) > out(-C) ? C : -C); } else if (hall && b.k === K.wall && !b.f && b.s === 2 && (b.i === 5 || b.i === 9)) put(b, n, 0);
  });
  if (!switches.length) return (h.wires = null);
  const tops = new Float32Array(h.w * h.d), floor = new Map(h.b.filter((b) => FLOORS.has(b.k)).map((b) => [`${b.i},${b.j},${b.f}`, b.k])), army = h.m > 2, at = (i, j) => cellAt(h, { i, j });
  if (hall) { for (const z of [-9, 0, 9]) for (const x of [-15, -5, 5, 15]) lamps.push({ x, y: 5.88, z, cord: 0 }); tops.fill(6); } else if (hut) { for (const z of [-13, -6, 1, 8, 14]) lamps.push({ x: 0, y: 4.4, z, cord: 0 }); tops.fill(4.5); } else {
    const nx = Math.max(1, Math.round(h.w / 2.2)), nz = Math.max(1, Math.round(h.d / 2.2)), room = (i, j, f) => (army ? floor.has(`${i},${j},${f}`) && floor.has(`${i},${j},${f + 1}`) : f < h.n), open = (i, j, f) => { const k = floor.get(`${i},${j},${f + 1}`); return k === K.floor_open || k === K.floor_landing; };
    for (let f = 0; f < h.n; f++) { for (let j = 0; j < h.d; j++) for (let i = 0; i < h.w; i++) if (room(i, j, f)) tops[j * h.w + i] = f * H + 2.3;
      for (let q = 0; q < nz; q++) for (let p = 0; p < nx; p++) { let best = null, d = 4.6; for (let j = 0; j < h.d; j++) for (let i = 0; i < h.w; i++) { if (!room(i, j, f) || open(i, j, f)) continue; const [x, z] = at(i, j), e = Math.hypot(x - ((p + 0.5) / nx - 0.5) * h.w * M.cell, z - ((q + 0.5) / nz - 0.5) * h.d * M.cell); if (e < d - 1e-6) { d = e; best = [x, z]; } }
        if (best) { const [x, z] = best, under = army || floor.size && f + 1 < h.n ? 0 : (h.d * C - Math.abs(z)) * M.roof.rise / M.roof.row + M.slab; if (!lamps.some((l) => l.x === x && l.z === z && l.y > f * H && l.y < f * H + H)) lamps.push({ x, y: f * H + 2.27, z, cord: 0.45 + under }); } } }   // (under the roof there is no ceiling: it hangs from the rafters)
  }
  // out through windows and doors, and wherever a side of a green hut is open
  const sides = new Map(h.b.filter((b) => !b.f && WALLS.has(b.k)).map((b) => [`${b.i},${b.j},${b.s}`, b.k])); for (let j = 0; j < h.d; j++) for (let i = 0; i < h.w; i++) for (let s = 0; s < 4; s++) { if (!(s === 0 ? j === h.d - 1 : s === 1 ? i === h.w - 1 : s === 2 ? !j : !i)) continue; const k = sides.get(`${i},${j},${s}`), wide = k === undefined && army || k === K.gate; if (!wide && k !== K.window && k !== K.door) continue; const [x, z] = at(i, j), [nx, nz] = quarter(s, 0, 1); ways.push({ x: x + nx * C, z: z + nz * C, nx, nz, half: wide ? C : 0.6, far: hall ? 6 : wide ? 3 : 2, k: hall ? 0.34 : wide ? 0.4 : k === K.door ? 0.5 : 0.36 }); }
  return (h.wires = { switches, lamps, tops, ways });
}
// has it power? Not when too much of it is gone. Worked out again only after it was hit
export function powered(h) { if (h.power?.at === h.again) return h.power.on; let all = 0, gone = 0; for (const b of h.b) if (!PROPS.has(b.k)) { all++; if (b.st === GONE) gone++; } h.power = { at: h.again, on: gone < all * BROKEN }; return h.power.on; }
export const lights = (h) => !h.dark && !!wiring(h) && powered(h);
// the switch soldier s has at hand: { h, w }, or null. Only from inside, and only as long as the wall it is on stands
export function switchAt(map, s) {
  if (!map.houses || s.ride || s.air || s.hp <= 0) return null; let best = null, d = REACH * REACH;
  for (const h of housesAt(map, s.x, s.z)) { const W = wiring(h); if (!W || !powered(h)) continue; const [x, z] = toHouse(h, s.x, s.z); for (const w of W.switches) { const a = x - w.x, b = z - w.z, e = a * a + b * b; if (e >= d || a * w.nx + b * w.nz < -0.1 || Math.abs(s.y - h.y - w.y + 1.2) > 1 || h.b[w.n].st === GONE) continue; d = e; best = { h, w }; } }
  return best;
}
// which houses are switched off, for the snapshot: one bit each. tell: gives those that are not as they were
export function writeDark(w, map) { const l = map.houses?.list || [], n = Math.ceil(l.length / 8); w.u8(n); for (let i = 0; i < n; i++) { let v = 0; for (let k = 0; k < 8; k++) if (l[i * 8 + k]?.dark) v |= 1 << k; w.u8(v); } return w; }
export function readDark(r) { return Array.from({ length: r.u8() }, () => r.u8()); }
export function tellDark(map, bits) { const out = [], l = map.houses?.list || []; for (const [i, h] of l.entries()) { const dark = !!((bits[i >> 3] || 0) >> (i & 7) & 1); if (dark !== !!h.dark) { h.dark = dark; out.push(h); } } return out; }
