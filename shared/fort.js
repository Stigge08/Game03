// A military base. The map says only where one stands and how it is turned (`forts` of map.meta: [x, z, t]); how it is laid out is
// here, for the tool that puts its buildings on a map (tools/make-bases.js) and for the match: where vehicles stand and where one
// drops in. Its buildings are houses like any other (houses.js), of concrete, so what breaks, stops and is walked on is theirs.
//
// Everything in the base's own frame: 78 m square, its first gate towards -z (the middle of the map), its second towards -x.
//   the wall: four sides alike, each a quarter turn on; in one corner of each a bunker, and one in its middle
//   the apron in the middle with the helicopters' fuel, helipads round it · the hangar at +x with the vehicles' own · the barracks at +z
import { CONCRETE, K, M, TURNS, WHOLE } from './houses.js';

export const FORT = { half: 39, flat: 43, blend: 26, gate: 10.5, wide: 9, clear: 66 };   // flat, blend: so far from its middle the land is level, and over so many metres it goes back to what it was; gate: the middle of a gate from the middle of its side
const C = M.cell, block = (k, i, j, f = 0, s = 0) => ({ k: K[k], i, j, f, s, st: WHOLE, h: 0, m: 0 });
export const PADS = [[-12, -12], [12, -12], [12, 12], [-12, 12]];
const CARS = [[-23.5, 17], [-23.5, 8], [32, 18.9], [32, 24.1]], TANK = [32, 9], DROPS = [[-24, 34.5], [-21, 34.5], [-18, 34.5], [-15, 34.5], [-12, 34.5], [-22.5, 32.3], [-18, 32.3], [-13.5, 32.3]];

// from the base's frame into the world's
const turn = (f, x, z) => { const [c, s] = TURNS[f.t]; return [f.x + x * c + z * s, f.z - x * s + z * c]; };
// where things stand in base f: { x, z, t }. yaw: which way a vehicle looks
export function yard(f) {
  const at = ([x, z], dx = 0, dz = 0) => { const [X, Z] = turn(f, x, z), [u, v] = turn({ ...f, x: 0, z: 0 }, dx, dz); return { x: X, z: Z, yaw: Math.atan2(u, v) }; };
  return { pads: PADS.map((p) => at(p, 0, -1)), cars: CARS.map((p, i) => at(p, i < 2 ? 0 : -1, i < 2 ? -1 : 0)), tank: at(TANK, -1, 0), drops: DROPS.map((p) => at(p, 0, -1)), gates: [at([FORT.gate, -FORT.half], 0, -1), at([-FORT.half, -FORT.gate], -1, 0)] };
}
export const fortsOf = (map) => (map.meta.forts || []).map(([x, z, t]) => ({ x, z, t }));
export const fortAt = (map, p, r = 6) => fortsOf(map).find((f) => Math.abs(f.x - p.x) < r && Math.abs(f.z - p.z) < r) || null;
export const inside = (f, x, z, more = 0) => { const [c, s] = TURNS[f.t], a = x - f.x, b = z - f.z; return Math.abs(a * c - b * s) < FORT.half + more && Math.abs(a * s + b * c) < FORT.half + more; };

// a room: floor, walls, roof (over `high` storeys), posts. face(i, j, s, f): the block of an outer side, or '' for none
function room(b, i0, j0, w, d, high, face, { roof = true, without = null } = {}) {   // without(x, z): no post there
  for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) { b.push(block('floor', i0 + i, j0 + j)); if (roof) b.push(block('floor', i0 + i, j0 + j, high)); }
  const sides = []; for (let i = 0; i < w; i++) sides.push([i, 0, 2], [i, d - 1, 0]); for (let j = 0; j < d; j++) sides.push([0, j, 3], [w - 1, j, 1]);
  for (const [i, j, s] of sides) for (let f = 0; f < high; f++) { const k = face(i, j, s, f); if (k) b.push(block(k, i0 + i, j0 + j, f, s)); if (k || f === high - 1) b.push(block('band', i0 + i, j0 + j, f + 1, s)); }
  const post = (x, z) => (x < w && z < d ? [x, z, 2] : x < w ? [x, z - 1, 3] : z < d ? [x - 1, z, 1] : [x - 1, z - 1, 0]);
  for (let z = 0; z <= d; z++) for (let x = 0; x <= w; x++) { if ((x > 0 && x < w && z > 0 && z < d) || without?.(x, z)) continue; const by = sides.filter(([i, j, s]) => (s === 2 ? z === 0 && (x === i || x === i + 1) : s === 0 ? z === d && (x === i || x === i + 1) : s === 3 ? x === 0 && (z === j || z === j + 1) : x === w && (z === j || z === j + 1))); if (!by.some(([i, j, s]) => face(i, j, s, 0))) continue; const [i, j, s] = post(x, z); for (let f = 0; f < high; f++) b.push(block('corner', i0 + i, j0 + j, f, s)); }
}
// a bunker for one gun: at a corner open above, so that it can turn to the whole sky; in the middle of a wall with a roof, and a slot as wide as it is
const bunker = (b, i0, corner) => room(b, i0, 0, 2, 2, 1, (i, j, s) => (s === 2 && !corner ? (i ? 'slit_l' : 'slit_r') : s === 2 || (corner && s === 3) ? 'window' : s === 0 && i === 1 ? 'door' : 'wall'), corner ? { roof: false } : { without: (x, z) => x === 1 && z === 0 });
// the guns of base f: { kind (0 against helicopters, 1 against tanks), x, z, yaw: straight out, cx, cz: the middle of its bunker }
export function posts(f) {
  const out = [], H = FORT.half; for (let q = 0; q < 4; q++) for (const [kind, x, back] of [[0, -H + C, C], [1, -H + 13 * C, 1.9]]) { const [a, b] = spin(q, x, -H + C), [u, v] = spin(q, x, -H + back), [dx, dz] = spin(q, 0, -1), [cx, cz] = turn(f, a, b), [X, Z] = turn(f, u, v), [p, r] = turn({ ...f, x: 0, z: 0 }, dx, dz); out.push({ kind, x: X, z: Z, cx, cz, yaw: Math.atan2(p, r) }); } return out;
}
// All its buildings, as [name, x, z, quarter turns, cells wide, cells deep, storeys, blocks]
export function buildings() {
  const out = [], H = FORT.half;
  for (let q = 0; q < 4; q++) {   // each side, from its corner on: 15 cells with both bunkers, then (past the gate, if it has one) up to the next side's corner
    const b = []; bunker(b, 0, true); bunker(b, 12, false); for (let i = 0; i < 15; i++) if (i > 1 && i !== 12 && i !== 13) b.push(block('rampart', i, 0, 0, 2)); out.push([`wall ${q}`, ...spin(q, -H + 7.5 * C, -H + C), q, 15, 2, 1, b]);
    const from = q < 2 ? 18 : 15, n = 24 - from; out.push([`wall ${q} end`, ...spin(q, -H + (from + n / 2) * C, -H + C / 2), q, n, 1, 1, Array.from({ length: n }, (_, i) => block('rampart', i, 0, 0, 2))]);
  }
  const apron = [], n = 13, pads = PADS.map(([x, z]) => `${(x + n * C / 2 - C / 2) / C},${(z + n * C / 2 - C / 2) / C}`); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { apron.push(block('floor', i, j)); if (pads.includes(`${i},${j}`)) apron.push(block('helipad', i, j)); } out.push(['apron', 0, 0, 0, n, n, 1, apron]);
  out.push(['helicopter fuel', 0, 0, 0, 2, 2, 1, [0, 1, 2, 3].map((k) => block('fuel', k & 1, k >> 1))]);
  const hangar = []; room(hangar, 0, 0, 8, 4, 2, (i, j, s) => (s === 0 && i !== 3 && i !== 4 ? '' : 'wall')); out.push(['hangar', 32, 16.5, 3, 8, 4, 2, hangar], ['vehicle fuel', 35.5, 16.5, 3, 2, 1, 1, [block('fuel', 0, 0), block('fuel', 1, 0)]]);
  const barracks = []; room(barracks, 0, 0, 6, 3, 1, (i, j, s) => (s === 2 && (i === 1 || i === 4) ? 'gate' : s === 2 || i + j & 1 ? 'window' : 'wall')); out.push(['barracks', -18, 33, 0, 6, 3, 1, barracks]); return out;
}
function spin(q, x, z) { for (let k = 0; k < q; k++) [x, z] = [z, -x]; return [x, z]; }
// ...as houses for the map, on level land at height y
export function build(f, y) { return buildings().map(([, x, z, q, w, d, n, b]) => { const [X, Z] = turn(f, x, z); return { x: X, z: Z, y: y + 0.0625, t: (f.t + q * 4) % 16, w, d, n, m: CONCRETE, b }; }); }
