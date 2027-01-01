// A military base. The map says only where one stands and how it is turned (`forts` of map.meta: [x, z, t]); how it is laid out is
// here, for the tool that puts its buildings on a map (tools/make-bases.js) and for the match: where vehicles stand, where one
// drops in, where packs lie. Its buildings are houses like any other (houses.js), of concrete or green sheet metal, so what
// breaks, stops and is walked on is theirs.
//
// Everything in the base's own frame, in metres: 118 x 100 with its corners cut off, the front towards -z (the middle of the map).
//   the wall, with a front gate at -z and a side gate at -x, each between two towers with a gun against tanks
//   a gun against helicopters in a dome near each cut corner
//   at the rear, from -x to +x: the hangar, open to the front, with the vehicles' fuel · the barracks, joined to it and to · the helipads round their own fuel
//   in front of the helipads the command building · in the front corner at -x parking under a net
import { homeless, untaken } from './battle.js';
import { shipAt, shipBy } from './ships.js';
import { CONCRETE, K, M, SHEET, TURNS, WHOLE, looseAt } from './houses.js';

const C = M.cell, B = 0.7071067811865476, CUT = 6 * C * B;   // CUT: how much a cut corner takes of either side
// halfX, halfZ: the middle to the outside of the wall. flat, blend: so far beyond it the land is level, and over so many metres it goes back to what it was; clear: no trees within
export const FORT = { halfX: 15.5 * C + CUT, halfZ: 12.5 * C + CUT, flat: 14, blend: 26, clear: 82, wide: 12 };
const { halfX: X, halfZ: Z } = FORT, GATES = [[10.5, -Z, 0, -1], [-X, -13.5, -1, 0]], block = (k, i, j, f = 0, s = 0, h = 0) => ({ k: K[k], i, j, f, s, st: WHOLE, h, m: 0 });
const HANGAR = [-22, 22], HUT = [9.5, 23.5], PADS = [37.5, 19.5], COMMAND = [38, -20], OUT = 1.5;   // OUT: how far the towers stand out from the wall
// where the pads lie round their fuel, as cells of the 12 x 12 of paving: the attack helicopter's, a step behind the transport's beside it, and two more
const PAD_CELLS = [[2, 4], [9, 2], [2, 9], [9, 9]]; export const PADS_AT = PAD_CELLS.map(([i, j]) => [PADS[0] + (i - 5.5) * C, PADS[1] + (j - 5.5) * C]);
const TOWERS = [[1.5, -Z + C - OUT, 0], [19.5, -Z + C - OUT, 0], [-X + C - OUT, -22.5, 1], [-X + C - OUT, -4.5, 1]], DOMES = [[-48, -42.2], [48, -42.2], [48, 42.2], [-48, 42.2]];   // [x, z, quarter turns]
const rows = (xs, zs) => zs.flatMap((z) => xs.map((x) => [x, z])), BEDS = [7, 10, 13, 16, 22, 25, 28, 31];
// where one wakes up, by the beds, and where one drops in after that: the hangar's corner by the barracks, away from its fuel
const WAKES = rows([7, 12], BEDS), DROPS = rows([-13, -9.5, -6, -2.5], [25, 28.5, 32]);
const CARS = [[-24.2, 15, -1], [-10.7, 15, -1], [-19.8, 15, -1], [-6.3, 15, -1], [-37, -34, 1], [-31, -34, 1]], TANK = [-35.5, 16];   // [x, z, nose to +z or -z]
const PACKS = [[1, 7.2, 33.5], [2, 11.8, 33.5], [1, 33.5, -21], [2, 42.5, -21]];   // [kind (packs.js), x, z]

// its asphalt: [x0, x1, z0, z1], from both gates to the hangar. Nothing grows there and the ground under it is firm (world.js)
export const ASPHALT = [[6, 15, -Z - 13, -0.5], [-X - 13, 6, -18, -9], [-44.5, 6, -9, -0.5]];
export const onAsphalt = (f, x, z, more = 0) => { const [a, b] = back(f, x, z); return ASPHALT.some(([x0, x1, z0, z1]) => a > x0 - more && a < x1 + more && b > z0 - more && b < z1 + more); };

// from the base's frame into the world's, and back
const turn = (f, x, z) => { const [c, s] = TURNS[f.t]; return [f.x + x * c + z * s, f.z - x * s + z * c]; };
const back = (f, x, z) => { const [c, s] = TURNS[f.t], a = x - f.x, b = z - f.z; return [a * c - b * s, a * s + b * c]; };
export const fromFort = turn;
// how far (x, z) lies outside its wall, in metres; less than 0: inside
export function beyond(f, x, z) { let [a, b] = back(f, x, z); a = Math.abs(a); b = Math.abs(b); return Math.max(a - X, b - Z, (a + b - X - Z + CUT) * B); }
export const inside = (f, x, z, more = 0) => beyond(f, x, z) < more;
// where things stand in base f: { x, z, yaw }. yaw: which way a vehicle looks, or he who drops in
export function yard(f) {
  const at = ([x, z], dx = 0, dz = 0) => { const [u, v] = turn(f, x, z), [p, q] = turn({ ...f, x: 0, z: 0 }, dx, dz); return { x: u, z: v, yaw: Math.atan2(p, q) }; };
  return { pads: PADS_AT.map((p) => at(p, 0, -1)), cars: CARS.map((p) => at(p, 0, p[2])), tank: at(TANK, 0, -1), wakes: WAKES.map((p) => at(p, 0, -1)), drops: DROPS.map((p) => at(p, 0, -1)), gates: GATES.map(([x, z, u, v]) => at([x, z], u, v)), packs: PACKS.map(([kind, ...p]) => ({ kind, ...at(p) })), yard: at([4, -14], 0, 1), hangar: at([-14, 3], 0, 1), command: at([35.5, -36], 0, 1) };
}
export const fortsOf = (map) => (map.meta.forts || []).map(([x, z, t]) => ({ x, z, t }));
// the attackers' base in Breakthrough as long as it isn't theirs, or null. On a hangar ship { ship, x, z }: the ship, and its landing place ashore
export const shutOf = (map, b) => { if (!untaken(b)) return null; const at = b.bases[b.push.side - 1], ship = shipBy(map, at); return ship ? { ship, x: at.x, z: at.z } : fortAt(map, at); };
// is (x, z) in it? wheels: asked for a vehicle, those at a ship's landing place are locked too
export const inShut = (map, x, z, more = 0, wheels = false) => !!map.shut && (map.shut.ship ? shipAt(map, x, z) === map.shut.ship || (wheels && Math.hypot(x - map.shut.x, z - map.shut.z) < 60) : inside(map.shut, x, z, more));
export const fortAt = (map, p, r = 6) => fortsOf(map).find((f) => Math.abs(f.x - p.x) < r && Math.abs(f.z - p.z) < r) || null;
// which side has the base at p now, 0 if none
export function holderOf(map, b, p) { const team = b?.bases ? b.bases.findIndex((q) => Math.abs(q.x - p.x) < 6 && Math.abs(q.z - p.z) < 6) + 1 : 0; return team && homeless(b, team) ? 3 - team : team; }
// the guns of base f: { kind (0 against helicopters, 1 against tanks), x, z, up: its floor over the ground, yaw: straight out, cx, cz: the middle of its dome or tower }
export function posts(f) {
  const out = [], put = (kind, x, z, up, cx, cz, dx, dz) => { const [a, b] = turn(f, x, z), [c, d] = turn(f, cx, cz), [u, v] = turn({ ...f, x: 0, z: 0 }, dx, dz); out.push({ kind, x: a, z: b, up, cx: c, cz: d, yaw: Math.atan2(u, v) }); };
  for (const [x, z] of DOMES) put(0, x, z, 0, x, z, Math.sign(x), Math.sign(z)); for (const [x, z, q] of TOWERS) { const [u, v] = spin(q, 0, -1); put(1, x + u * 1.1, z + v * 1.1, M.storey, x, z, u, v); } return out;
}

// ---- its buildings ----
// a room: floor, walls, roof (over `high` storeys), posts. face(i, j, s, f): the block of an outer side, or '' for none; from: the storey it begins on
export function room(b, i0, j0, w, d, high, face, { roof = true, floor = true, from = 0, without = null } = {}) {   // without(x, z): no post there
  for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) { if (floor) b.push(block('floor', i0 + i, j0 + j, from)); if (roof) b.push(block('floor', i0 + i, j0 + j, from + high)); }
  const sides = []; for (let i = 0; i < w; i++) sides.push([i, 0, 2], [i, d - 1, 0]); for (let j = 0; j < d; j++) sides.push([0, j, 3], [w - 1, j, 1]);
  for (const [i, j, s] of sides) for (let f = 0; f < high; f++) { const k = face(i, j, s, f); if (k) b.push(block(k, i0 + i, j0 + j, from + f, s)); if (k || f === high - 1) b.push(block('band', i0 + i, j0 + j, from + f + 1, s)); }
  const post = (x, z) => (x < w && z < d ? [x, z, 2] : x < w ? [x, z - 1, 3] : z < d ? [x - 1, z, 1] : [x - 1, z - 1, 0]);
  for (let z = 0; z <= d; z++) for (let x = 0; x <= w; x++) { if ((x > 0 && x < w && z > 0 && z < d) || without?.(x, z)) continue; const by = sides.filter(([i, j, s]) => (s === 2 ? z === 0 && (x === i || x === i + 1) : s === 0 ? z === d && (x === i || x === i + 1) : s === 3 ? x === 0 && (z === j || z === j + 1) : x === w && (z === j || z === j + 1))); if (!by.some(([i, j, s]) => face(i, j, s, 0))) continue; const [i, j, s] = post(x, z); for (let f = 0; f < high; f++) b.push(block('corner', i0 + i, j0 + j, from + f, s)); }
}
// up a flight of stairs from the ground: the floors over its two cells are open, and there is a rail round the hole
function flight(b, i, j, s) { const [u, v] = [[0, 1], [1, 0], [0, -1], [-1, 0]][s], at = (x, z) => b.find((o) => o.k === K.floor && o.f === 1 && o.i === x && o.j === z); Object.assign(at(i, j), { k: K.floor_open, s }); Object.assign(at(i + u, j + v), { k: K.floor_landing, s }); b.push(block('stairs', i, j, 0, s), block('rail', i, j, 1, s), block('rail_end', i, j, 1, s)); }
// a tower at a gate: below a room with the stairs, above it the gun behind a slot as wide as the tower
function tower() {
  const b = []; room(b, 0, 0, 2, 2, 1, (i, j, s) => (s === 0 && i === 1 ? 'door' : 'wall'), { floor: true }); room(b, 0, 0, 2, 2, 1, (i, j, s) => (s === 2 ? (i ? 'slit_l' : 'slit_r') : s === 0 || j ? 'window' : 'wall'), { floor: false, from: 1, without: (x, z) => x === 1 && z === 0 }); flight(b, 0, 0, 0); return b;
}
// All of them, as { name, x, z, q (quarter turns), e (eighths more), w, d, n (cells, storeys), m, b (blocks) }
export function buildings() {
  const out = [], add = (name, x, z, w, d, n, m, b, q = 0, e = 0) => out.push({ name, x, z, q, e, w, d, n, m, b }), wall = (name, x, z, n, q, e = 0) => add(name, x, z, n, 1, 1, CONCRETE, Array.from({ length: n }, (_, i) => block('rampart', i, 0, 0, 2)), q, e), h = C / 2;
  // the wall, each length from one cell to another along its side
  const front = (a, n) => wall('wall front', (a - 15.5 + n / 2) * C, -Z + h, n, 0), side = (a, n) => wall('wall side', -X + h, (a - 12.5 + n / 2) * C, n, 1), rear = (a, n) => wall('wall rear', (a - 15.5 + n / 2) * C, Z - h, n, 2), right = (a, n) => wall('wall right', X - h, (a - 12.5 + n / 2) * C, n, 3);
  front(0, 15); front(23, 8); side(0, 4); side(12, 13); rear(0, 11); rear(11, 10); rear(21, 10); right(0, 13); right(13, 12);
  for (const [k, [a, c]] of [[-1, -1], [-1, 1], [1, 1], [1, -1]].entries()) wall('wall corner', a * (X - CUT / 2 - h * B), c * (Z - CUT / 2 - h * B), 6, k, 1);
  for (const [x, z, q] of TOWERS) add('tower', x, z, 2, 2, 2, CONCRETE, tower(), q);
  for (const [x, z] of DOMES) add('dome', x, z, 3, 3, 1, CONCRETE, [block('dome', 1, 1, 0, 0, looseAt(0, 0))]);
  // the hangar: three bays between its open doors, an arched roof, and paving before it
  const hall = []; room(hall, 0, 0, 15, 9, 2, (i, j, s, f) => (s === 2 ? (i % 14 && i !== 5 && i !== 9 ? '' : 'wall') : s === 1 && j === 3 && !f ? 'gate' : 'wall'), { roof: false, floor: false }); for (let j = 0; j < 9; j++) hall.push(j && j < 8 ? block('vault', 7, j, 2) : block('vault_end', 7, j, 2, j ? 0 : 2)); add('hangar', ...HANGAR, 15, 9, 2, SHEET, hall);
  const paving = (w, d) => { const b = []; for (let j = 1; j < d; j += 3) for (let i = 1; i < w; i += 3) b.push(block('pave', i, j)); return b; }; add('hangar floor', HANGAR[0], HANGAR[1] - 4.5, 15, 12, 1, CONCRETE, paving(15, 12)); add('vehicle fuel', -40.5, 32.7, 2, 1, 1, CONCRETE, [block('fuel', 0, 0), block('fuel', 1, 0)]);
  // the barracks, and a covered passage to either side
  const hut = []; room(hut, 0, 0, 4, 12, 1, (i, j, s) => (s === 2 ? (i % 3 ? 'gate' : 'wall') : s === 0 ? 'window' : j === 4 ? '' : j & 1 ? 'wall' : 'window'), { roof: false }); for (let j = 0; j < 12; j++) hut.push(block('hut_roof', 2, j, 1)); hut.push(block('hut_gable', 2, 11, 1, 0), block('hut_gable', 1, 0, 1, 2)); add('barracks', ...HUT, 4, 12, 1, SHEET, hut);
  for (const x of [2, 17]) { const b = []; room(b, 0, 0, 1, 1, 1, (i, j, s) => (s & 1 ? '' : 'wall')); add('passage', x, 19, 1, 1, 1, SHEET, b); }
  const pads = paving(12, 12); for (const [i, j] of PAD_CELLS) pads.push(block('helipad', i, j)); add('helipads', ...PADS, 12, 12, 1, CONCRETE, pads); add('helicopter fuel', ...PADS, 2, 2, 1, CONCRETE, [0, 1, 2, 3].map((k) => block('fuel', k & 1, k >> 1)));
  // the command building: offices, and over half of them a room with windows all round, with a door out on the roof
  const office = []; room(office, 0, 0, 6, 3, 1, (i, j, s) => (s === 2 ? (i === 1 ? 'door' : 'window') : s === 0 ? (i === 4 ? 'door' : i & 1 ? 'window' : 'wall') : j === 1 ? 'window' : 'wall')); room(office, 0, 0, 3, 3, 1, (i, j, s) => (s === 1 && j === 1 ? 'door' : 'wide'), { floor: false, from: 1 }); flight(office, 0, 2, 1); add('command building', ...COMMAND, 6, 3, 2, CONCRETE, office);
  // what stands about, in squares of 15 cells
  const tiles = new Map(); for (const { k, x, z, q } of things()) { const a = Math.floor((x + 67.5) / 45), c = Math.floor((z + 67.5) / 45), n = a * 3 + c, X0 = (a - 1) * 45, Z0 = (c - 1) * 45, i = Math.floor((x - X0 + 22.5) / C), j = Math.floor((z - Z0 + 22.5) / C); if (!tiles.has(n)) tiles.set(n, [X0, Z0, []]); tiles.get(n)[2].push(block(k, i, j, 0, q, looseAt(x - X0 + 22.5 - (i + 0.5) * C, z - Z0 + 22.5 - (j + 0.5) * C))); }
  for (const [x, z, b] of tiles.values()) add('things', x, z, 15, 15, 1, CONCRETE, b); return out;
}
// What stands about: { k (houses.js), x, z, q: quarter turns }. It is solid as houses.js says and drawn by render/base.js
export function things() {
  const out = [], put = (k, x, z, q = 0) => out.push({ k, x, z, q });
  for (const z of BEDS) for (const x of [4.85, 14.15]) { put('bunk', x, z, x < 9 ? 0 : 2); put('locker', x < 9 ? 4.05 : 14.95, z + 1.5); } for (const z of [34.8, 38]) put('table', 9.5, z); put('desk', 5.2, 40.6, 2); put('desk', 13.8, 40.6, 2);
  for (const x of [-30, -27, -24]) put('desk', x, 34.8, 2); for (const [x, z] of [[-19, 34.4], [-17.6, 34.5], [-0.6, 10.5], [-21, -38], [-19.6, -37.4], [-20.6, -36.4], [-49.5, 3], [-49.2, 4.4], [27.5, -10], [28.9, -10.5], [-57.5, 20], [-57.3, 21.5]]) put('crate', x, z, x < -40 ? 1 : 0);
  put('desk', 36, -23.6, 2); put('desk', 40, -23.6, 2); put('desk', 45.8, -20, 1); put('container', -12, -42.5); put('container', -12, -39.6); put('container', -4.6, -41, 1); put('container', 53.5, -27, 1); put('barrels', 29, -31.5); put('barrels', 32, -31.5);
  put('guard', 20.5, -41.5); put('guard', -50.4, -24.5); put('bags', -3, -46.5); put('bags', 37, -28.2); put('bags', -50, 0.6, 1); put('bags', 53.5, 36, 1); put('water', 52, -9);
  for (let i = 0; i < 9; i++) put('barrier', 21.5 + i * 4, -0.4); for (const k of [5, 9.5, 14]) for (const a of [-1, 1]) { put('barrier', GATES[0][0] + a * 5.4, -Z - k, 1); put('barrier', -X - k, GATES[1][1] + a * 5.4); }   // (beside the roads, never on them)
  for (const [x, z] of [[-40, -46.5], [34, -46.5], [56, 0], [20, 44.5], [-55, 12], [2, 5]]) put('light', x, z); return out;
}
function spin(q, x, z) { for (let k = 0; k < q; k++) [x, z] = [z, -x]; return [x, z]; }
// ...as houses for the map, on level land at height y
export function build(f, y) { return buildings().map(({ x, z, q, e, w, d, n, m, b }) => { const [u, v] = turn(f, x, z); return { x: u, z: v, y: y + 0.0625, t: (f.t + q * 4 + e * 2) % 16, w, d, n, m, b }; }); }
