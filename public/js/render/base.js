// What stands about in a military base (shared/fort.js, `things`), and what is only to be seen there: roads, lines and rings on the
// ground, the net over the parking, lamps and beams in the hangar, vents, the mast, signs. In grey until the workbench has models of
// it. A base is three meshes: what is outside, what is indoors (left out from afar), and what is painted on the ground. What
// hangs on a building goes with the block of it that it hangs on.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { headOf } from '/shared/lights.js';
import { lit } from './light.js';
import { box, dyed, rod, tube } from './sentry.js';
import { ASPHALT, FORT, PADS_AT, beyond, buildings, fortsOf, fromFort, things } from '/shared/fort.js';
import { CONCRETE, GONE, K, KINDS, M, PROPS, spot, toWorld } from '/shared/houses.js';
import { heightAt } from '/shared/terrain.js';

const OLIVE = 0x4b5138, LEAF = 0x5d6b38, DARK = 0x23251f, STEEL = 0x6a6d66, GREY = 0x8b897f, PALE = 0xb5b2a4, SAND = 0xa8946a, WOOD = 0x86693f, YELLOW = 0xc79a1c, RED = 0x8f2418, WHITE = 0xd6d3c6, LAMP = 0xf4efd8, SCREEN = 0x8ff5e0, GLOW = 0xd8f3d2, BEACON = 0xff1008, TAR = 0x423f39, WORN = 0x6d5c40, INDOORS = 75;
const { halfX: X, halfZ: Z } = FORT;
// each as seen from its middle, on the ground
const SHAPES = {
  crate: () => [box(1.2, 0.96, 1, 0, 0.5, 0, WOOD), ...[0.12, 0.88].map((y) => box(1.24, 0.1, 1.04, 0, y, 0, 0x6e5432)), ...[-0.4, 0.4].map((x) => box(0.1, 0.94, 1.05, x, 0.5, 0, 0x6e5432))],
  barrier: () => [box(3.2, 0.36, 0.6, 0, 0.18, 0, PALE), box(3.2, 0.6, 0.26, 0, 0.65, 0, PALE), ...[-1.2, 0, 1.2].map((x) => box(0.5, 0.16, 0.28, x, 0.72, 0, YELLOW))],
  bunk: () => [...[-1, 1].flatMap((a) => [-0.42, 0.42].map((b) => box(0.06, 1.75, 0.06, a, 0.875, b, DARK))), ...[0.42, 1.3].flatMap((y) => [box(2, 0.05, 0.86, 0, y, 0, DARK), box(1.94, 0.14, 0.82, 0, y + 0.09, 0, OLIVE), box(0.4, 0.09, 0.6, -0.74, y + 0.2, 0, WHITE), box(1.1, 0.04, 0.85, 0.35, y + 0.17, 0, LEAF)])],
  locker: () => [box(0.6, 1.85, 0.7, 0, 0.925, 0, OLIVE), ...[-1, 1].flatMap((a) => [box(0.012, 1.7, 0.62, a * 0.302, 0.93, 0, 0x5a6145), box(0.02, 0.12, 0.03, a * 0.312, 0.95, 0.2, DARK)])],
  table: () => [box(2.8, 0.07, 0.8, 0, 0.72, 0, WOOD), ...[-0.62, 0.62].map((z) => box(2.7, 0.06, 0.3, 0, 0.44, z, WOOD)), ...[-1, 1].map((x) => box(0.08, 0.7, 1.2, x, 0.35, 0, 0x6e5432))],
  desk: () => [box(2.4, 0.06, 0.8, 0, 0.73, 0, WOOD), ...[-1.1, 1.1].map((x) => box(0.08, 0.7, 0.7, x, 0.35, 0, OLIVE)), box(0.5, 0.36, 0.06, -0.5, 1, 0.12, DARK), box(0.16, 0.12, 0.12, -0.5, 0.8, 0.12, DARK), box(0.4, 0.03, 0.3, 0.4, 0.775, -0.05, WHITE), box(0.44, 0.05, 0.44, 0.2, 0.46, -0.85, DARK), box(0.44, 0.5, 0.05, 0.2, 0.75, -1.06, DARK), ...[0.02, 0.38].flatMap((x) => [-1.03, -0.67].map((z) => box(0.03, 0.46, 0.03, x, 0.23, z, DARK)))],
  container: () => [box(6, 2.5, 2.3, 0, 1.33, 0, 0x5b4d34), ...Array.from({ length: 14 }, (_, i) => box(0.2, 2.2, 2.4, -2.7 + i * 0.415, 1.33, 0, 0x655739)), box(6, 0.14, 2.4, 0, 0.1, 0, DARK), box(6, 0.12, 2.4, 0, 2.54, 0, DARK), ...[-0.6, 0.6].map((z) => box(0.04, 2.1, 0.05, 3.02, 1.3, z, PALE))],
  bags: () => { const l = []; for (let r = 0; r < 4; r++) for (let i = 0; i < 6 - (r & 1); i++) l.push(new THREE.SphereGeometry(0.5, 7, 5).scale(0.82, 0.32, 0.62).translate((i - 2.5 + (r & 1) * 0.5) * 0.72, 0.15 + r * 0.25, 0)); return l.map((g, i) => tint(g, [SAND, 0x9a8760, 0xb09c72][i % 3])); },
  guard: () => [box(2.7, 1.05, 2.7, 0, 0.52, 0, OLIVE), box(3.2, 0.14, 3.2, 0, 2.8, 0, DARK), ...[-1, 1].flatMap((a) => [-1, 1].map((b) => box(0.14, 1.8, 0.14, a * 1.28, 1.9, b * 1.28, OLIVE))), box(2.5, 1.5, 2.5, 0, 1.9, 0, 0x1a1f20)],
  light: () => [tube(0.11, 9.6, 0, 4.8, 0, STEEL, 'y', 8, 0.07), box(0.5, 0.5, 0.5, 0, 0.2, 0, PALE), box(1.9, 0.1, 0.1, 0, 9.6, 0, DARK), ...[-0.6, 0.6].flatMap((x) => [box(0.62, 0.42, 0.2, x, 9.7, 0.08, DARK)])],
  barrels: () => [-0.75, 0, 0.75].flatMap((x, i) => [tube(0.32, 0.94, x, 0.48, i === 1 ? 0.25 : -0.2, [RED, OLIVE, OLIVE][i], 'y', 14), tube(0.335, 0.03, x, 0.35, i === 1 ? 0.25 : -0.2, DARK, 'y', 14), tube(0.335, 0.03, x, 0.65, i === 1 ? 0.25 : -0.2, DARK, 'y', 14)]),
  water: () => { const l = [tube(1.95, 2.8, 0, 8.5, 0, OLIVE, 'y', 20), tube(2.05, 0.6, 0, 10.2, 0, DARK, 'y', 20, 0.2), tube(2.05, 0.1, 0, 7.05, 0, DARK, 'y', 20), tube(0.12, 7, 0, 3.5, 0, STEEL, 'y', 8)]; const c = [[-1.6, -1.6], [1.6, -1.6], [1.6, 1.6], [-1.6, 1.6]]; c.forEach(([x, z], i) => { const [u, v] = c[(i + 1) % 4]; l.push(rod([x, 0, z], [x, 7.05, z], 0.13, DARK), rod([x, 0.3, z], [u, 3.6, v], 0.045, STEEL), rod([u, 3.6, v], [x, 6.8, z], 0.045, STEEL), rod([x, 3.6, z], [u, 3.6, v], 0.05, DARK)); }); return l; },
};
const tint = dyed;
const flat = (w, d, x, z, c) => tint(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x, 0, z), c), ring = (r0, r1, x, z, c, n = 40) => tint(new THREE.RingGeometry(r0, r1, n).rotateX(-Math.PI / 2).translate(x, 0, z), c);
// the net over the parking: it sags between its poles, seen from both sides
function net() {
  const w = 14, d = 10, l = [], g = new THREE.PlaneGeometry(w, d, 14, 10).rotateX(-Math.PI / 2).toNonIndexed(), p = g.attributes.position, up = (x, z) => 3.5 - 0.35 * Math.abs(Math.sin(x / w * Math.PI * 2)) - 0.3 * Math.abs(Math.cos(z / d * Math.PI)) + 0.08 * Math.sin(x * 2.3 + z * 1.7);
  for (let i = 0; i < p.count; i++) p.setY(i, up(p.getX(i), p.getZ(i))); g.computeVertexNormals(); const k = new Float32Array(p.count * 3), c = new THREE.Color(); for (let i = 0; i < p.count; i++) c.set([LEAF, OLIVE, 0x6f7345, 0x474f30][((i / 3 | 0) * 7 + (i / 18 | 0) * 3) % 4]).toArray(k, i * 3); g.setAttribute('color', new THREE.BufferAttribute(k, 3));
  const back = g.clone(); for (const [n, a] of Object.entries(back.attributes)) { const from = g.attributes[n].array, m = a.itemSize; for (let i = 0; i < p.count; i++) { const j = i - i % 3 + [0, 2, 1][i % 3]; for (let c = 0; c < m; c++) a.array[i * m + c] = from[j * m + c] * (n === 'normal' ? -1 : 1); } } l.push(g, back);
  for (const x of [-7, 0, 7]) for (const z of [-5, 5]) l.push(rod([x, 0, z], [x, up(x, z) + 0.15, z], 0.07, WOOD)); return l;
}
// The command building: its radio mast on the low roof, the glass-less look-out over the other half, and all that hangs on it
function command(put, C, y2) {
  const y1 = M.storey, X0 = C.x - 4.5, X1 = C.x + 4.5, front = C.z - C.d * M.cell / 2, on = (to, l, x, y, z, q = 0) => put(to, l, x, y, z, q, C), corner = (n, r) => [Math.sin(n * 2.094) * r, Math.cos(n * 2.094) * r];
  // the mast: three legs, braced, narrowing; drums, panels, a dipole row, a whip on top, red lights, stays down to the roof's corners
  { const l = [box(2.4, 0.16, 2.4, 0, 0.08, 0, GREY)], tall = 18, wide = (y) => 0.85 - 0.62 * y / tall; for (let y = 0; y < tall; y += 1.5) for (let k = 0; k < 3; k++) { const [a, b] = corner(k, wide(y)), [c, d] = corner(k, wide(y + 1.5)), [e, f] = corner(k + 1, wide(y + 1.5)), [g, h] = corner(k + 1, wide(y)); l.push(rod([a, y, b], [c, y + 1.5, d], 0.045, STEEL), rod([a, y, b], [e, y + 1.5, f], 0.02, DARK), rod([g, y, h], [c, y + 1.5, d], 0.02, DARK), rod([c, y + 1.5, d], [e, y + 1.5, f], 0.022, STEEL)); }
    for (const [y, a, r] of [[8.2, 0.4, 0.55], [10.4, 2.6, 0.42], [6.4, 4.6, 0.38]]) { const x = Math.sin(a) * (wide(y) + 0.35), z = Math.cos(a) * (wide(y) + 0.35), g = [tube(r, 0.34, 0, 0, 0, WHITE, 'z', 18), tube(r * 0.92, 0.03, 0, 0, 0.18, PALE, 'z', 18), rod([0, 0, -0.17], [0, 0, -0.5], 0.05, DARK)]; for (const o of g) o.rotateY(a).translate(x, y, z); l.push(...g); }
    for (const y of [13.4, 15.6]) for (let k = 0; k < 3; k++) { const [a, b] = corner(k + 0.5, 0.75); const o = box(0.26, 1.5, 0.12, 0, 0, 0, PALE); o.rotateY((k + 0.5) * 2.094).translate(a, y, b); l.push(o, rod([0, y + 0.3, 0], [a, y + 0.3, b], 0.025, DARK), rod([0, y - 0.3, 0], [a, y - 0.3, b], 0.025, DARK)); }
    for (let i = 0; i < 4; i++) l.push(rod([-0.9, 11.6 + i * 0.42, 0], [0.9, 11.6 + i * 0.42, 0], 0.018, WHITE)); l.push(rod([0, tall, 0], [0, tall + 4, 0], 0.03, WHITE), rod([0.2, tall, 0], [0.2, tall + 2.2, 0], 0.02, DARK)); for (const [x, y] of [[0, tall + 0.16], [0.42, 9.2], [-0.42, 9.2]]) l.push(tube(0.1, 0.2, x, y, 0, BEACON, 'y', 10));
    for (const [x, z] of [[-3, -4.1], [2.7, -4.1], [2.7, 4.1], [-3, 4.1]]) l.push(rod([0, 14.6, 0], [x, 0.1, z], 0.012, DARK), box(0.24, 0.18, 0.24, x, 0.09, z, GREY)); for (let y = 0.4; y < 13; y += 0.4) l.push(rod([-0.16, y, wide(y) * 0.5 + 0.04], [0.16, y, wide(y) * 0.5 + 0.04], 0.012, YELLOW));
    l.push(box(0.9, 1.3, 0.6, -1.7, 0.65, 0.5, OLIVE), box(0.8, 0.03, 0.62, -1.7, 1, 0.5, DARK), rod([-1.3, 0.2, 0.4], [-0.3, 0.2, 0.2], 0.05, DARK)); on('out', l, C.x + 6, y1, C.z); }
  // the low roof: a rail round it, two coolers with fans, a cable tray; the high one: dishes, whips, a hatch
  { const l = [], P = [[0.35, -4.3], [8.8, -4.3], [8.8, 4.3], [0.35, 4.3]]; for (let k = 0; k < 3; k++) { const [a, b] = P[k], [c, d] = P[k + 1]; for (const y of [0.6, 1.05]) l.push(rod([a, y, b], [c, y, d], 0.025, STEEL)); const n = Math.round(Math.hypot(c - a, d - b) / 1.45); for (let i = 0; i < n; i++) l.push(rod([a + (c - a) * i / n, 0.2, b + (d - b) * i / n], [a + (c - a) * i / n, 1.07, b + (d - b) * i / n], 0.028, STEEL)); } on('out', l, C.x, y1, C.z);
    for (const z of [2.2, 3.5]) on('out', [box(1.7, 0.85, 0.95, 0, 0.5, 0, PALE), box(1.72, 0.05, 0.97, 0, 0.94, 0, GREY), tube(0.33, 0.06, -0.4, 0.98, 0, DARK, 'y', 16), tube(0.33, 0.06, 0.4, 0.98, 0, DARK, 'y', 16), ...[0, 1, 2, 3].map((i) => box(1.5, 0.05, 0.99, 0, 0.22 + i * 0.17, 0, GREY))], C.x + 2.3, y1, C.z + z - 0.1); on('out', [box(3.4, 0.08, 0.3, 0, 0.1, 0, STEEL), rod([-1.7, 0.16, 0.06], [1.7, 0.16, 0.06], 0.035, DARK), rod([-1.7, 0.16, -0.06], [1.7, 0.16, -0.06], 0.03, DARK)], C.x + 2.6, y1, C.z + 0.9); }
  const dish = (r) => [new THREE.SphereGeometry(r, 18, 6, 0, Math.PI * 2, 0, 0.95).scale(1, 0.62, 1).rotateX(Math.PI).translate(0, r * 0.62, 0), new THREE.SphereGeometry(r * 0.985, 18, 6, 0, Math.PI * 2, 0, 0.95).scale(1, 0.62, 1).rotateX(Math.PI).translate(0, r * 0.62, 0)].map((g, i) => { if (i) { const ix = g.index.array; for (let k = 0; k < ix.length; k += 3) [ix[k], ix[k + 1]] = [ix[k + 1], ix[k]]; g.attributes.normal.array.forEach((v, k, a) => { a[k] = -v; }); } return tint(g, i ? PALE : WHITE); });
  for (const [x, z, r, a] of [[-2.8, -1.8, 1.15, 0.5], [0.6, 2.4, 0.7, 2.7]]) { const l = [...dish(r), rod([0, r * 0.05, 0], [0, r * 0.75, 0], 0.02, DARK), box(0.12, 0.14, 0.12, 0, r * 0.78, 0, DARK)]; for (const g of l) g.rotateX(0.85).rotateY(a).translate(0, 1.15, 0); l.push(tube(0.09, 1.1, 0, 0.55, 0, STEEL, 'y', 10), ...[0, 2.1, 4.2].map((k) => rod([0, 0.6, 0], [Math.sin(k) * 0.55, 0, Math.cos(k) * 0.55], 0.03, STEEL))); on('out', l, X0 + x, y2, C.z + z); }
  on('out', [[-3.9, 3.9, 4.2], [3.9, 3.9, 3.4], [3.9, -3.9, 5]].flatMap(([x, z, h]) => [rod([x, 0, z], [x, h, z], 0.022, DARK), tube(0.07, 0.3, x, 0.15, z, GREY, 'y', 8)]).concat([box(1, 0.2, 1, 2, 0.12, -1.2, OLIVE), box(0.3, 0.06, 0.08, 2, 0.25, -1.55, DARK)]), X0, y2, C.z);
  // the look-out: a shade all round over its windows, their frames and sills
  { const l = [], e = 4.65; for (const k of [-1, 1]) { l.push(box(10.7, 0.1, 0.75, 0, 2.62, k * (e + 0.3), OLIVE), box(0.75, 0.1, 9.3, k * (e + 0.3), 2.62, 0, OLIVE), box(10.7, 0.2, 0.05, 0, 2.6, k * (e + 0.68), DARK), box(0.05, 0.2, 10.7, k * (e + 0.7), 2.6, 0, DARK)); } on('out', l, X0, y1, C.z); }
  for (const [s, cells] of [[2, [0, 1, 2]], [0, [0, 1, 2]], [3, [0, 1, 2]], [1, [0, 2]]]) for (const i of cells) { const a = (i - 1) * M.cell, [x, z, q] = s === 2 ? [X0 + a, C.z - 4.5, 0] : s === 0 ? [X0 + a, C.z + 4.5, 2] : s === 3 ? [X0 - 4.5, C.z + a, 1] : [X0 + 4.5, C.z + a, 3], l = [box(2.76, 0.07, 0.46, 0, 0.86, -0.04, GREY), box(2.7, 0.06, 0.12, 0, 0.93, 0, DARK), box(2.7, 0.06, 0.12, 0, 2.32, 0, DARK)]; for (const u of [-1.32, -0.45, 0.45, 1.32]) l.push(box(0.055, 1.42, 0.12, u, 1.62, 0, DARK)); on('out', l, x, y1, z, q); }
  // below: a dark foot, frames round the windows, a roof over the door with its lamp, a sign, coolers on the wall, pipes, a ladder
  { const l = [box(18.4, 0.5, 0.06, 0, 0.25, -4.68, DARK), box(18.4, 0.5, 0.06, 0, 0.25, 4.68, DARK), box(18.4, 0.12, 0.1, 0, 2.86, -4.7, GREY), box(18.4, 0.12, 0.1, 0, 2.86, 4.7, GREY)]; for (const k of [-1, 1]) l.push(box(0.06, 0.5, 9.4, k * 9.18, 0.25, 0, DARK), box(0.1, 0.12, 9.4, k * 9.2, 2.86, 0, GREY)); l.splice(0, 2, box(2.95, 0.5, 0.06, -7.7, 0.25, -4.68, DARK), box(13.7, 0.5, 0.06, 2.35, 0.25, -4.68, DARK), box(12.7, 0.5, 0.06, -2.85, 0.25, 4.68, DARK), box(3.95, 0.5, 0.06, 7.2, 0.25, 4.68, DARK)); on('out', l, C.x, 0, C.z); }
  for (const i of [0, 2, 3, 4, 5]) { const l = [box(1.42, 0.1, 0.28, 0, 0.96, -0.06, GREY), box(1.36, 0.1, 0.14, 0, 2.3, -0.02, GREY)]; for (const u of [-0.63, 0, 0.63]) l.push(box(u ? 0.07 : 0.05, 1.28, 0.12, u, 1.63, 0.04, DARK)); l.push(box(1.2, 0.05, 0.1, 0, 1.63, 0.05, DARK)); on('out', l, C.x + (i - 2.5) * M.cell, 0, front - 0.02); }
  { const x = C.x - 4.5; on('out', [box(2.6, 0.14, 1.7, 0, 2.55, -0.85, OLIVE), box(2.64, 0.22, 0.06, 0, 2.52, -1.7, DARK), rod([-1.18, 0, -1.55], [-1.18, 2.5, -1.55], 0.05, STEEL), rod([1.18, 0, -1.55], [1.18, 2.5, -1.55], 0.05, STEEL), box(0.7, 0.08, 0.24, 0, 2.45, -0.6, DARK), box(0.62, 0.03, 0.18, 0, 2.4, -0.6, LAMP), box(1.6, 0.05, 1.1, 0, 0.03, -0.75, 0x3b3a35)], x, 0, front - 0.15);
    const bar = (u, v, w, h) => box(w, h, 0.04, u, v, -0.07, WHITE), H = (u) => [bar(u - 0.16, 0, 0.09, 0.56), bar(u + 0.16, 0, 0.09, 0.56), bar(u, 0, 0.3, 0.09)], Q = (u) => [bar(u - 0.18, 0, 0.09, 0.56), bar(u + 0.18, 0, 0.09, 0.56), bar(u, 0.235, 0.4, 0.09), bar(u, -0.235, 0.4, 0.09), bar(u - 0.2, -0.33, 0.12, 0.16)]; on('out', [box(2.1, 0.95, 0.08, 0, 0, 0, OLIVE), box(2.2, 0.05, 0.1, 0, 0.48, 0, DARK), box(2.2, 0.05, 0.1, 0, -0.48, 0, DARK), ...H(0.38).map((g) => g), ...Q(-0.36)], C.x + 4.5, 3.75, front + 0.2); on('out', [rod([-0.8, -0.8, 0], [-0.8, 0, 0], 0.04, DARK), rod([0.8, -0.8, 0], [0.8, 0, 0], 0.04, DARK)], C.x + 4.5, 3.75, front + 0.25); }
  for (const z of [-3, 3]) on('out', [box(0.42, 0.62, 0.95, 0.2, 2, 0, PALE), tube(0.24, 0.03, 0.42, 2, 0.08, DARK, 'x', 14), box(0.3, 0.05, 0.9, 0.18, 1.66, 0, DARK), rod([0.08, 1.7, -0.4], [0.08, 0.1, -0.4], 0.03, DARK)], C.x + 9.15, 0, C.z + z);
  { const l = []; for (const k of [-0.24, 0.24]) l.push(rod([k, 0.2, 0], [k, 7, 0], 0.03, STEEL)); for (let y = 0.4; y < 6.9; y += 0.32) l.push(rod([-0.24, y, 0], [0.24, y, 0], 0.016, STEEL)); on('out', l, C.x - 7.4, 0, C.z + 4.95); } on('out', [rod([0, 0.1, 0], [0, 6, 0], 0.055, PALE), rod([0.2, 0.1, 0], [0.2, 6, 0], 0.03, DARK)], C.x - 9.25, 0, C.z + 1.5, 1);
  // upstairs: consoles with lit screens under the windows, a rack of radios, a map on a board; and a flag of lamps they work by
  for (const [x, z, q, n] of [[X0 - 0.2, C.z - 4.05, 0, 5], [X0 - 4.05, C.z - 1.2, 1, 3]]) { const w = n * 1.25, l = [box(w, 0.06, 0.5, 0, 0.78, 0.02, 0x4a4d45), box(w, 0.72, 0.36, 0, 0.36, -0.06, OLIVE)]; for (let i = 0; i < n; i++) { const u = (i - (n - 1) / 2) * 1.25; l.push(box(0.62, 0.4, 0.05, u, 1.04, -0.1, DARK), box(0.55, 0.33, 0.012, u, 1.04, -0.07, i % 3 === 1 ? GLOW : SCREEN), box(0.44, 0.025, 0.16, u, 0.82, 0.14, DARK), box(0.1, 0.1, 0.1, u, 0.84, -0.12, DARK)); } on('in', l, x, y1, z, q); }
  { const l = [box(1.5, 1.9, 0.5, 0, 0.95, 0, DARK)]; for (let r = 0; r < 6; r++) for (const u of [-0.36, 0.36]) l.push(box(0.64, 0.24, 0.03, u, 0.28 + r * 0.29, -0.26, r & 1 ? 0x3d423a : 0x555a50), box(0.2, 0.05, 0.02, u + 0.16, 0.31 + r * 0.29, -0.285, r % 3 ? SCREEN : LAMP), tube(0.03, 0.03, u - 0.18, 0.28 + r * 0.29, -0.29, PALE, 'z', 8)); on('in', l, X0 + 3.3, y1, C.z + 4.05); }
}
// what is only seen: put(where, geometries, x, y, z, turn, the building it hangs on)
function details(put) {
  const house = Object.fromEntries(buildings().map((b) => [b.name, b])), H = house.hangar, B = house.barracks, C = house['command building'], y2 = M.storey * 2, hx = H.w * M.cell / 2, hz = H.d * M.cell / 2;
  put('out', net(), -34, 0, -34);
  // the hangar: beams with lamps, its doors slid aside, striped posts by them, vents on the roof, pipes along the wall
  for (const z of [-9, 0, 9]) { const l = [box(hx * 2 - 0.5, 0.18, 0.18, 0, 6.15, 0, DARK), box(hx * 1.5, 0.12, 0.12, 0, 7.5, 0, DARK)]; for (let i = -7; i < 7; i++) l.push(rod([i * 2.4 + 1.2, i & 1 ? 6.15 : 7.5, 0], [(i + 1) * 2.4 + 1.2, i & 1 ? 7.5 : 6.15, 0], 0.04, STEEL)); for (const x of [-15, -5, 5, 15]) l.push(box(1.5, 0.12, 0.3, x, 5.95, 0, DARK)); put('in', l, H.x, 0, H.z + z, 0, H); }
  for (const x of [-hx + 3, -6, -3, 6, 9, hx - 3]) { const l = []; for (let i = 0; i < 6; i++) l.push(tube(0.11, 0.22, 0, 0.11 + i * 0.22, 0, i & 1 ? DARK : YELLOW, 'y', 10)); put('out', l, H.x + x, 0, H.z - hz - 0.45, 0, H); }
  for (const x of [-hx + 1.5, -4.5, 7.5, hx - 1.5]) { const l = [box(2.9, 5.7, 0.12, 0, 2.9, 0, OLIVE)]; for (let i = 0; i < 5; i++) l.push(box(0.08, 5.6, 0.2, -1.2 + i * 0.6, 2.9, 0, 0x3f4530)); l.push(box(1.3, 0.24, 0.24, 0, 5.4, -0.3, DARK), box(1.2, 0.18, 0.04, 0, 5.36, -0.43, LAMP)); put('out', l, H.x + x, 0, H.z - hz - 0.12, 0, H); }
  for (const [x, z] of [[-9, 4], [9, -4], [9, 7]]) { const up = y2 + 4.2 * (1 - (x / 22.8) ** 2); put('out', [tube(0.75, 1.1, 0, 0.5, 0, DARK, 'y', 16), tube(0.95, 0.25, 0, 1.15, 0, OLIVE, 'y', 16, 0.6)], H.x + x, up, H.z + z, 0, H); }
  put('in', [rod([-hx + 0.6, 4.2, hz - 0.5], [hx - 0.6, 4.2, hz - 0.5], 0.08, STEEL), rod([-hx + 0.6, 4.5, hz - 0.5], [hx - 0.6, 4.5, hz - 0.5], 0.05, RED)], H.x, 0, H.z, 0, H);
  // the barracks: lamps, vents; the command building: mast, dish, vents, a map on the wall
  for (const z of [-13, -6, 1, 8, 14]) put('in', [rod([0, 0, 0], [0, 0.9, 0], 0.015, DARK), box(0.24, 0.07, 1.3, 0, -0.04, 0, DARK)], B.x, 4.5, B.z + z, 0, B); for (const z of [-9, 4]) put('out', [tube(0.28, 1, 0, 0.3, 0, DARK, 'y', 12), tube(0.4, 0.14, 0, 0.85, 0, STEEL, 'y', 12)], B.x + 1.5, M.storey + 2.1, B.z + z, 0, B);
  command(put, C, y2);
  put('in', [box(2.6, 1.5, 0.04, 0, 1.6, 0, 0x8f9a72), box(2.7, 0.06, 0.06, 0, 2.38, 0, WOOD), box(0.5, 0.04, 0.05, 0.4, 1.7, -0.01, RED)], C.x + 2.6, 0, C.z + C.d * 1.5 - 0.5, 0, C);
  // the towers' green roofs, and a rim round the command building's
  for (const b of buildings()) if (b.name === 'tower') put('out', [box(7.1, 0.2, 7.1, 0, 0.12, 0, OLIVE), box(7.2, 0.1, 7.2, 0, 0, 0, 0x3a402a), box(0.9, 0.3, 0.9, 1.6, 0.35, 1.4, DARK)], b.x, y2, b.z, b.q, b);
  for (const [x, z, w, d, y] of [[C.x - 4.5, C.z, 9.3, 9.3, y2], [C.x + 4.5, C.z, 9.3, 9.3, M.storey]]) put('out', [[w, 0, d / 2 - 0.12], [w, 0, 0.12 - d / 2]].map(([a, , e]) => box(a, 0.4, 0.24, 0, 0.18, e, GREY)).concat([-1, 1].map((k) => box(0.24, 0.4, d, k * (w / 2 - 0.12), 0.18, 0, GREY))), x, y, z, 0, C);
  // signs on the wall, a raised boom at either gate
  const sign = [box(1.1, 0.8, 0.05, 0, 0, 0, YELLOW), box(0.95, 0.1, 0.06, 0, 0.2, 0, DARK), box(0.7, 0.26, 0.06, 0, -0.12, 0, DARK)]; for (const [n, x, z, t] of [['wall front', -10, -Z - 0.05, 0], ['wall front', -33, -Z - 0.05, 0], ['wall side', -X - 0.05, 18, 1], ['wall right', X + 0.05, -14, 1], ['wall rear', 12, Z + 0.05, 0]]) put('out', sign.map((g) => g.clone()), x, 1.75, z, t, { name: n });
  for (const [x, z, t] of [[16.2, -Z + 3, 0], [-X + 3, -19.2, 1]]) { const l = [box(0.4, 1.1, 0.4, 0, 0.55, 0, YELLOW)]; for (let i = 0; i < 9; i++) l.push(box(0.1, 0.72, 0.1, 0, 1.4 + i * 0.72, 0, i & 1 ? WHITE : RED)); put('out', l, x, 0, z, t); }
  // on the ground
  // (just under the slabs: any lower, and the soft ground round one's feet comes up through it)
  for (const [x0, x1, z0, z1] of ASPHALT) put('paint', [flat(x1 - x0, z1 - z0, 0, 0, TAR)], (x0 + x1) / 2, -0.008, (z0 + z1) / 2);
  for (const [x, z, r] of [[-14, -27, 3.4], [24, -31, 3], [22, -8, 2.6], [-52, 24, 3.2], [30, -4, 2.2], [-24, -22, 2.4], [-1, -30, 2.8]]) put('paint', [tint(new THREE.CircleGeometry(r, 11).rotateX(-Math.PI / 2).scale(1, 1, 0.7), WORN)], x, -0.014, z, x & 1);
  for (const [x, z] of PADS_AT) put('paint', [ring(4.1, 4.45, 0, 0, YELLOW)], x, 0.012, z); for (const x of [-15, -8.5, -4.5, 0.3, 4.5, 13.6]) put('paint', [flat(0.16, 20, 0, 0, YELLOW)], H.x + x, 0.012, H.z - 1); put('paint', [flat(hx * 2 - 1, 0.25, 0, 0, YELLOW)], H.x, 0.012, H.z - hz - 1.2);
}
let made = null;
function make() {
  if (made) return made; const lots = { out: [], in: [], paint: [] }, m = new THREE.Matrix4(), put = (to, l, x, y, z, q = 0, on = null) => { m.makeRotationY(q * Math.PI / 2).setPosition(x, y, z); const g = mergeGeometries(l.map((o) => { o.deleteAttribute('uv'); return o; })).applyMatrix4(m); lots[to].push({ g, on: on?.name || null, x, y, z }); };
  const rooms = new Set(['bunk', 'locker', 'table', 'desk']); for (const { k, x, z, q } of things()) if (SHAPES[k]) put(rooms.has(k) ? 'in' : 'out', SHAPES[k](), x, 0, z, k === 'light' ? Math.atan2(...headOf(x, z)) / Math.PI * 2 : q, k === 'barrels' ? { name: 'things' } : null); details(put);
  const standard = (o) => lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.08, ...o }), { rim: true, lamps: true }); made = { mats: { out: standard({}), in: standard({}), paint: standard({ roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }) }, lots: {} };
  for (const [name, l] of Object.entries(lots)) { let at = 0; const parts = l.map(({ g, ...o }) => { const n = g.attributes.position.count, q = { ...o, from: at, n }; at += n; return q; }); made.lots[name] = { g: mergeGeometries(l.map((o) => o.g)), parts }; const { g } = made.lots[name]; g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i)); g.computeBoundingSphere(); } return made;
}
export class BaseView {
  constructor(scene) { this.scene = scene; this.all = []; this.of = null; this.t = 0; }
  open(map) {
    for (const b of this.all) for (const o of b.meshes) { this.scene.remove(o); o.geometry.dispose(); } this.all = []; this.of = map.houses?.list; const forts = fortsOf(map); this.outposts(map, forts); if (!forts.length) return; const { mats, lots } = make();
    for (const f of forts) {
      const y = heightAt(map, f.x, f.z) + 0.0625, meshes = ['out', 'in', 'paint'].map((name) => { const { g } = lots[name], own = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(g.attributes)) own.setAttribute(k, a); own.setIndex(new THREE.BufferAttribute(g.index.array.slice(), 1)); own.boundingSphere = g.boundingSphere; const o = new THREE.Mesh(own, mats[name]); o.name = name; o.position.set(f.x, y, f.z); o.rotation.y = f.t * Math.PI / 8; o.castShadow = name === 'out'; o.receiveShadow = true; this.scene.add(o); return o; });
      // the block each hangs on: the nearest one of a building with that name
      const hangs = []; for (const [i, name] of ['out', 'in', 'paint'].entries()) for (const p of lots[name].parts) { if (!p.on) continue; const [x, z] = fromFort(f, p.x, p.z); let best = null, d = 60; for (const h of map.houses?.list || []) { if ((h.x - x) ** 2 + (h.z - z) ** 2 > 1600) continue; for (const b of h.b) { if (PROPS.has(b.k) !== (p.on === 'things') || (p.on === 'things' && b.k !== K.barrels)) continue; const [u, v, w] = spot(h, b), [a, c] = toWorld(h, u, w), l = Math.hypot(a - x, c - z, (v - p.y) * 0.8); if (l < d) { d = l; best = b; } } } if (best) hangs.push({ mesh: i, p, b: best, gone: false }); }
      this.all.push({ f, meshes, hangs });
    }
  }
  // Towers, command buildings and loose things that stand by themselves, outside any base (tools/make-ocean.js): one mesh for each square of 60 m
  outposts(map, forts) {
    const like = buildings().filter((b, i, l) => (b.name === 'tower' || b.name === 'command building') && l.findIndex((q) => q.name === b.name) === i), m = new THREE.Matrix4();
    const squares = new Map(); for (const h of map.houses?.list || []) {
      if (h.m !== CONCRETE || forts.some((f) => beyond(f, h.x, h.z) < 4)) continue; const own = [], add = (g, b) => own.push({ g, b });
      for (const b of h.b) if (PROPS.has(b.k)) { const shape = SHAPES[KINDS[b.k]]; if (!shape) continue; const [x, y, z] = spot(h, b), g = mergeGeometries(shape().map((o) => { o.deleteAttribute('uv'); return o; })); add(g.index ? g.toNonIndexed() : g, b); own.at(-1).g.applyMatrix4(m.makeRotationY(b.s * Math.PI / 2).setPosition(x, y, z)); }
      const B = like.find((b) => b.w === h.w && b.d === h.d && b.n === h.n); if (B) for (const name of ['out', 'in']) { const { g, parts } = make().lots[name]; for (const p of parts) {
        if (p.on !== B.name || Math.hypot(p.x - B.x, p.z - B.z) > 14) continue; const q = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(g.attributes)) q.setAttribute(k, new THREE.BufferAttribute(a.array.slice(p.from * a.itemSize, (p.from + p.n) * a.itemSize), a.itemSize, a.normalized)); q.applyMatrix4(m.makeTranslation(-B.x, 0, -B.z));
        let best = null, d = 99; for (const b of h.b) { const [u, v, w] = spot(h, b), l = Math.hypot(u - p.x + B.x, w - p.z + B.z, (v - p.y) * 0.8); if (l < d) { d = l; best = b; } } add(q, best);
      } }
      if (!own.length) continue; const key = `${Math.floor(h.x / 60)},${Math.floor(h.z / 60)}`; m.makeRotationY(h.t * Math.PI / 8).setPosition(h.x, h.y, h.z); for (const o of own) o.g.applyMatrix4(m); if (!squares.has(key)) squares.set(key, []); squares.get(key).push(...own);
    }
    for (const own of squares.values()) { let at = 0; const parts = own.map(({ g, b }) => { const n = g.attributes.position.count, p = { from: at, n }; at += n; return { mesh: 0, p, b, gone: false }; }), g = mergeGeometries(own.map((o) => o.g)); g.setIndex(Array.from({ length: at }, (_, i) => i)); g.computeBoundingSphere();
      const o = new THREE.Mesh(g, make().mats.out); o.name = 'outpost'; o.castShadow = o.receiveShadow = true; this.scene.add(o); this.all.push({ f: null, meshes: [o], hangs: parts });
    }
  }
  update(map, dt, eye, second = null) {
    if (map.houses?.list !== this.of) this.open(map); for (const b of this.all) if (b.meshes[1]) b.meshes[1].visible = Math.hypot(eye.x - b.f.x, eye.z - b.f.z) < INDOORS || !!second && Math.hypot(second.x - b.f.x, second.z - b.f.z) < INDOORS; if ((this.t -= dt) > 0) return; this.t = 0.2;
    for (const b of this.all) for (const h of b.hangs) { const gone = h.b.st === GONE; if (gone === h.gone) continue; h.gone = gone; const o = b.meshes[h.mesh].geometry.index; for (let i = h.p.from; i < h.p.from + h.p.n; i++) o.array[i] = gone ? 0 : i; o.needsUpdate = true; }
  }
}
