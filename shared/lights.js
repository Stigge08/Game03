// The light in the houses after nightfall: where the lamps hang, where the switches are, and who may use one. A house is lit unless
// somebody has switched it off (`dark` of the house, the server's to say) or so much of it is gone that the power is too. That it is
// night is read from the match clock by the renderer and by bots judging visibility.
import { GONE, K, M, PROPS, toWorld, cellAt, housesAt, quarter, toHouse } from './houses.js';

import { fortsOf, fromFort, things } from './fort.js';
import { streetLayout } from './street.js';
import { heightAt } from './terrain.js';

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

export const HIGH = 9.7, FLOOD_REACH = 60;
const ramp = (a,b,x) => {
  const t = Math.min(1,Math.max(0,(x-a)/(b-a)));
  return t*t*(3-2*t);
};
// The same cone and attenuation for bot sight and the rendered light map.
export function floodPower(f,dx,dz,r) {
  const ahead = r > 1 ? -(dx*f.dx+dz*f.dz)/r : 1;
  const q = HIGH*HIGH/(r*r*.32+HIGH*HIGH);
  return q*(.3+.7*Math.max(ramp(-.35,.75,ahead),1-ramp(1,9,r)))*(1-ramp(FLOOD_REACH*.55,FLOOD_REACH,r));
}
// the floodlights of the bases: { x, y, z, dx, dz: which way their heads look }. A pole near the middle looks at the hangar
export const headOf = (x, z) => (Math.hypot(x, z) < 12 ? [0, 1] : [-x / Math.hypot(x, z), -z / Math.hypot(x, z)]);
const floodsOf = (map) => fortsOf(map).flatMap((f) => { const y = heightAt(map, f.x, f.z); return things().filter((t) => t.k === 'light').map((t) => { const [x, z] = fromFort(f, t.x, t.z), [a, b] = headOf(t.x, t.z), [dx, dz] = fromFort({ ...f, x: 0, z: 0 }, a, b); const heads = [-.6, .6].map(a => ({ x: x + dz*a + dx*.26, y: y + HIGH, z: z - dx*a + dz*.26, radius: .32 }));
    return { x, y: y + HIGH, z, dx, dz, heads }; }); });

// and those on the tower of a hangar ship, over its deck: [x, z, which way] on board
const TOWER = [[-16, 14.5, 0, 1], [-10.3, 2.2, 1, 0], [-16, -10.1, 0, -1]];
const deckLights = (map) => (map.houses?.hulls || []).flatMap((h) => TOWER.map(([a, b, u, v]) => { const [x, z] = toWorld(h, a, b), dx = u * h.c + v * h.s, dz = -u * h.s + v * h.c, y = h.y + 12 + HIGH; return { x, y, z, dx, dz, heads: [-0.6, 0.6].map((q) => ({ x: x + dz * q, y, z: z - dx * q, radius: 0.32 })) }; }));

// Stable wire order: fort heads first, then house and wiring order.
const cache = new WeakMap();
export function fixtures(map) {
  const prior = cache.get(map);
  if (prior && prior.houses === map.houses && prior.forts === map.meta?.forts && prior.roads === map.meta?.roads && prior.battle === map.meta?.battle) return prior;
  const floods = [...(map.meta?.forts ? floodsOf(map) : []), ...deckLights(map)], list = floods.flatMap(f => f.heads);
  for (const h of map.houses?.list || []) {
    for (const lamp of wiring(h)?.lamps || []) {
      const [x,z] = toWorld(h, lamp.x, lamp.z);
      list.push({ x, y: h.y + lamp.y, z, radius: lamp.cord ? .22 : .32, h, lamp, broken: !!lamp.broken });
    }
  }
  const streets = streetLayout(map);
  list.push(...streets);
  const blocks = new Map();
  for (const f of streets) {
    // Include every 32 m square touched by the footprint, including the post.
    for (let i=Math.floor((f.x-16)/32);i<=Math.floor((f.x+16)/32);i++)
      for (let j=Math.floor((f.z-16)/32);j<=Math.floor((f.z+16)/32);j++) {
        const key = i*65536+j;
        if (!blocks.has(key)) blocks.set(key,[]);
        blocks.get(key).push(f);
      }
  }
  const state = { houses: map.houses, forts: map.meta?.forts, roads:map.meta?.roads, battle:map.meta?.battle, list, floods, streets, blocks };
  cache.set(map, state);
  return state;
}
export function nearbyLights(map,x,z) {
  return fixtures(map).blocks.get(Math.floor(x/32)*65536+Math.floor(z/32));
}
export function setBroken(f, broken) {
  if (!broken && f.street) f.down = null;
  if (!!f.broken === broken) return false;
  f.broken = broken;
  if (f.lamp) {
    f.lamp.broken = broken;
    f.h.lampRevision = (f.h.lampRevision || 0) + 1;
  }
  return true;
}
export function resetFixtures(map) {
  for (const f of fixtures(map).list) setBroken(f, false);
}
export function writeFixtures(w, map) {
  const list = fixtures(map).list;
  let last = list.length;
  while (last && !list[last-1].broken) last--;
  w.u16(Math.ceil(last / 8));
  for (let i = 0; i < last; i += 8) {
    let bits = 0;
    for (let j = 0; j < 8; j++) if (list[i+j]?.broken) bits |= 1 << j;
    w.u8(bits);
  }
  const streets = fixtures(map).streets;
  let count = 0;
  for (const f of streets) if (f.down != null) count++;
  w.u16(count);
  streets.forEach((f,i) => { if (f.down != null) w.u16(i).u8(f.down); });
  return w;
}
export function readFixtures(r) {
  const bits = Array.from({length:r.u16()}, () => r.u8());
  const down = new Map();
  for (let n=r.u16(); n; n--) down.set(r.u16(),r.u8());
  return {bits,down};
}
export function tellFixtures(map, {bits,down}, onBreak) {
  const { list, streets } = fixtures(map);
  streets.forEach((f,i) => {
    const dir = down.get(i);
    if (dir !== f.down) {
      f.down = dir;
      f.animateFall = dir != null && !!onBreak;
    }
  });
  for (let i = 0; i < list.length; i++) {
    const broken = !!(bits[i >> 3] & (1 << (i & 7)));
    if (setBroken(list[i], broken) && broken) onBreak?.(list[i]);
  }
}

// A floor's partitions separate pools of light, including the wall around a
// doorway. Query in house-local coordinates when repainting the light map.
export function roomLighting(h) {
  const { lamps, ways } = wiring(h);
  const vaulted = !lamps[0]?.cord;
  const floors = Array.from({ length: vaulted ? 1 : h.n }, () => ({ bulbs: [], walls: [] }));
  for (const l of lamps) if (!l.broken) floors[vaulted ? 0 : Math.floor(l.y / H)].bulbs.push(l);
  for (const b of h.b) {
    if (b.st === GONE || (b.k !== K.inner_wall && b.k !== K.inner_door)) continue;
    const [x,z] = cellAt(h,b), [nx,nz] = quarter(b.s,0,1);
    floors[b.f].walls.push({ x: x + C*nx, z: z + C*nz, nx, nz });
  }
  function intensity(f, x, z) {
    const floor = floors[f];
    if (!floor) return 0;
    let best = 0;
    for (const l of floor.bulbs) {
      const dx = l.x-x, dz = l.z-z;
      let blocked = false;
      for (const w of floor.walls) {
        const along = dx*w.nx + dz*w.nz;
        if (!along) continue;
        const t = ((w.x-x)*w.nx + (w.z-z)*w.nz) / along;
        if (t > 0 && t < 1 && Math.abs((x+t*dx-w.x)*w.nz - (z+t*dz-w.z)*w.nx) <= C) { blocked = true; break; }
      }
      if (!blocked) best = Math.max(best, 1 / (1 + (dx*dx + dz*dz) / (vaulted ? 26 : 5)));
    }
    return best;
  }
  // Only a ground-floor lamp can spill through a ground-floor opening.
  const openings = ways.filter(o => intensity(0, o.x - .2*o.nx, o.z - .2*o.nz) > 0);
  return { intensity, openings, levels: floors.length };
}
