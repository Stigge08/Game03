// Soft ground: snow and mud that take the shape of whatever treads in them. Every print is kept in a list, so a trail is
// still there when you come back. Those round the camera are drawn into a picture of the ground (64 m across, wrapping
// round as you walk), and a finely divided piece of land lying there is raised to the snow's surface except where it is
// pressed down. The feet stay on the hard ground, so they sink in. The piece moves in whole steps of half a metre, which
// all its lines share: its corners always stand on the same spots, so a print keeps its shape while you walk away from it.
import * as THREE from 'three';
import { SHADE } from './light.js';

const PX = 2048, SPAN = 64, TILE = 4, SIDE = SPAN / TILE, TPX = PX / SIDE, SCALE = PX / SPAN, KEEP = 9000, REACH = 11, ZONES = [[0.0625, 1.5], [0.125, 3], [0.25, 7], [0.5, REACH]], STEP = 0.5;
export const TRACKS = { tracks: { value: null }, soft: { value: new THREE.Vector4(0, 0, REACH, 0) }, origin: { value: new THREE.Vector2() } };   // soft: where the soldier is, how far the fine piece of land reaches, and whether it is there; origin: where that piece lies
// pressed(place): x how far down (0..1), y what was pushed up beside it
export const PRESSED = `
uniform sampler2D tracks; uniform vec4 soft; uniform vec2 origin; vec2 pressed(vec2 p){ return textureLod(tracks, p / ${SPAN}., 0.).rg; }`;
const wrap = (v, n) => ((v % n) + n) % n;

export class Tracks {
  constructor() {
    this.data = new Uint8Array(PX * PX * 2); const t = (this.tex = new THREE.DataTexture(this.data, PX, PX, THREE.RGFormat, THREE.UnsignedByteType)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; TRACKS.tracks.value = t; this.clear();
  }
  clear() { this.tiles = new Map(); this.count = 0; this.held = new Array(SIDE * SIDE).fill(''); this.i0 = null; this.used = new Uint8Array(SIDE * SIDE); this.turn = 0; this.queue = []; this.data.fill(0); this.tex.clearUpdateRanges(); this.tex.needsUpdate = true; this.who = new Map(); }
  // a print: kind 0 a boot (dir: where it points), 1 a leg pushed through; deep 0..1
  add(x, z, dir, kind, deep) {
    const s = { x, z, dir, kind, deep }, r = 0.45, seen = new Set(); this.count++;
    for (const a of [x - r, x + r]) for (const b of [z - r, z + r]) { const i = Math.floor(a / TILE), j = Math.floor(b / TILE), k = `${i},${j}`; if (seen.has(k)) continue; seen.add(k); let l = this.tiles.get(k); if (!l) this.tiles.set(k, (l = [])); l.push(s); if (l.length > 420) l.shift(); if (this.held[wrap(j, SIDE) * SIDE + wrap(i, SIDE)] === k) this.stamp(s, i, j); }
    if (this.tiles.size * 60 > KEEP) this.tiles.delete(this.tiles.keys().next().value);   // (the oldest ground is forgotten)
  }
  stamp({ x, z, dir, kind, deep }, ti, tj) {   // into one tile
    const D = this.data, s = Math.sin(dir), c = Math.cos(dir), r = kind ? 0.42 : 0.3, ox = ti * TPX, oz = tj * TPX, i0 = Math.max(ox, Math.floor((x - r) * SCALE)), i1 = Math.min(ox + TPX - 1, Math.ceil((x + r) * SCALE)), j0 = Math.max(oz, Math.floor((z - r) * SCALE)), j1 = Math.min(oz + TPX - 1, Math.ceil((z + r) * SCALE));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = (i + 0.5) / SCALE - x, dz = (j + 0.5) / SCALE - z, along = dx * s + dz * c, side = dx * c - dz * s; let d; if (dx * dx + dz * dz > (kind ? 0.09 : 0.12)) continue;   // (the corners: nothing reaches them)

      if (kind) d = Math.hypot(along, side) - 0.13; else { const t = Math.max(-0.1, Math.min(0.1, along)), w = 0.047 + 0.012 * Math.cos((along - 0.05) * 18); d = Math.hypot(along - t, side) - w; }   // (a sole: narrow at the arch, round at the toe and the heel)
      const soft = kind ? 0.1 : 0.03, down = Math.max(0, Math.min(1, 0.5 - d / soft)), up = d > 0 ? Math.exp(-(((d - 0.05) / 0.045) ** 2)) : 0, o = (wrap(j, PX) * PX + wrap(i, PX)) * 2; let v = down * down * (3 - 2 * down) * deep; if (!kind && down > 0.9) v *= 0.93 + 0.07 * Math.sign(Math.sin(along * 190));   // (treads)
      v = v * 255 | 0; if (v > D[o]) D[o] = v; const u = up * deep * (kind ? 150 : 190) * (1 - D[o] / 255) | 0; if (u > D[o + 1]) D[o + 1] = u; if (v > 90) D[o + 1] = Math.min(D[o + 1], 255 - v);
    }
    this.used[wrap(tj, SIDE) * SIDE + wrap(ti, SIDE)] = 1; if (i1 >= i0) for (let j = j0; j <= j1; j++) this.send(wrap(j, PX), wrap(i0, PX), i1 - i0 + 1);
  }
  send(row, x, n) { this.tex.addUpdateRange((row * PX + x) * 4, n * 4); this.waits = true; }   // (only what changed goes to the graphics chip; three.js counts four numbers a point here, whatever the format)
  sendTile(at) { const x = (at % SIDE) * TPX, z = Math.floor(at / SIDE) * TPX; for (let b = 0; b < TPX; b++) this.send(z + b, x, TPX); }
  fill(i, j) {   // a tile comes into reach: what was there before is wiped, and its own prints drawn again
    const at = wrap(j, SIDE) * SIDE + wrap(i, SIDE), k = `${i},${j}`; if (this.held[at] === k) return; this.held[at] = k; if (this.used[at]) { const x = wrap(i, SIDE) * TPX, z = wrap(j, SIDE) * TPX; for (let b = 0; b < TPX; b++) this.data.fill(0, ((z + b) * PX + x) * 2, ((z + b) * PX + x + TPX) * 2); this.used[at] = 0; this.sendTile(at); } const l = this.tiles.get(k); if (l?.length) this.queue.push({ at, k, i, j, l: l.slice(), n: l.length });
  }
  // Prints of ground that came into reach, 30 m away: a few a frame, newest first. (All at once took 40 ms on a slow computer)
  redraw(ms) { const end = performance.now() + ms; while (this.queue.length) { const q = this.queue[0]; if (this.held[q.at] !== q.k) { this.queue.shift(); continue; } for (let c = 0; c < 8 && q.n; c++) this.stamp(q.l[--q.n], q.i, q.j); if (!q.n) this.queue.shift(); if (performance.now() > end) return; } }
  // new snow covers old prints: a tile a frame, and those not in the picture in the list
  snowed(at, k) { const l = this.tiles.get(this.held[at]); if (l) for (let i = l.length - 1; i >= 0; i--) if ((l[i].deep *= k) < 0.08) l.splice(i, 1); if (!this.used[at]) return; const D = this.data, x = (at % SIDE) * TPX, z = Math.floor(at / SIDE) * TPX; for (let b = 0; b < TPX; b++) for (let i = ((z + b) * PX + x) * 2, e = i + TPX * 2; i < e; i++) if (D[i]) D[i] *= k; this.sendTile(at); }
  update(focus, bodies) {
    this.beat = ((this.beat || 0) + 1) % 3; if (this.waits && !this.beat) { this.waits = false; this.tex.needsUpdate = true; }   // (gathered over three frames: many small uploads cost more than few)
    const i0 = Math.round(focus.x / TILE) - SIDE / 2, j0 = Math.round(focus.z / TILE) - SIDE / 2; if (i0 !== this.i0 || j0 !== this.j0) { this.i0 = i0; this.j0 = j0; for (let j = j0; j < j0 + SIDE; j++) for (let i = i0; i < i0 + SIDE; i++) this.fill(i, j); }
    this.redraw(0.7);
    for (const b of bodies) {   // the trough that legs plough
      const k = b.id ?? b; if (b.grounded === false || (b.x - focus.x) ** 2 + (b.z - focus.z) ** 2 > 3600) { this.who.delete(k); continue; } const q = this.who.get(k); if (!q) { this.who.set(k, { x: b.x, z: b.z }); continue; }
      const dx = b.x - q.x, dz = b.z - q.z, l = Math.hypot(dx, dz); if (l > 4) { q.x = b.x; q.z = b.z; } else if (l > 0.12) { for (let s = 0.12; s <= l; s += 0.12) this.add(q.x + dx * s / l, q.z + dz * s / l, 0, 1, 0.38 + 0.12 * Math.sin((q.x + q.z) * 9)); q.x = b.x; q.z = b.z; }
    }
    if (SHADE.flakes.value > 0.1) { const at = this.turn = (this.turn + 1) % (SIDE * SIDE); this.snowed(at, 1 - 0.043 * SHADE.flakes.value); }
  }
}
// The fine piece of land: closely divided in the middle, coarser outwards. material: the land's own, made for it. It is
// made of sixteen pieces, and only those in view are drawn (cull); for mud every second line is left out.
const LINES = ZONES.flatMap(([step, to], i) => { const o = []; for (let v = i ? ZONES[i - 1][1] : 0; v < to; v += step) o.push(v + step); return o; }), GRID = LINES.length * 2, BLOCKS = 4, BLOCK = GRID / BLOCKS, box = new THREE.Box3(), frustum = new THREE.Frustum(), M = new THREE.Matrix4();
export function softGround(material) {
  const n = GRID + 1, P = new Float32Array(n * n * 3), at = (i) => { const k = i - GRID / 2; return k ? Math.sign(k) * LINES[Math.abs(k) - 1] : 0; }; let o = 0; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++, o += 3) { P[o] = at(i); P[o + 2] = at(j); }
  const tris = (bi, bj, s) => { const I = new Uint32Array((BLOCK / s) ** 2 * 6); let q = 0; for (let j = bj * BLOCK; j < (bj + 1) * BLOCK; j += s) for (let i = bi * BLOCK; i < (bi + 1) * BLOCK; i += s, q += 6) { const k = j * n + i, d = s * n; I.set([k, k + d, k + s, k + s, k + d, k + d + s], q); } return I; };
  const blocks = []; for (let j = 0; j < BLOCKS; j++) for (let i = 0; i < BLOCKS; i++) { const x0 = at(i * BLOCK), x1 = at((i + 1) * BLOCK), z0 = at(j * BLOCK), z1 = at((j + 1) * BLOCK); blocks.push({ x0, x1, z0, z1, index: [tris(i, j, 1), tris(i, j, 2)] }); }
  const pos = new THREE.BufferAttribute(P, 3), up = new THREE.BufferAttribute(new Float32Array(n * n * 3).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3), m = new THREE.Group(); m.visible = false;
  for (const b of blocks) { b.fine = b.index.map((index) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', pos); g.setAttribute('normal', up); g.setIndex(new THREE.BufferAttribute(index, 1)); return g; }); const q = (b.mesh = new THREE.Mesh(b.fine[1], material)); q.frustumCulled = false; q.receiveShadow = true; q.renderOrder = -2; m.add(q); }   // (after the grass and before the land: what they hide of each other need not be painted)
  // ground(x, z): the land's height; fine: snow lies deep enough to need every line
  m.cull = (camera, x, z, ground, fine) => {
    camera.updateMatrixWorld(); frustum.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const b of blocks) { const X0 = x + b.x0, X1 = x + b.x1, Z0 = z + b.z0, Z1 = z + b.z1, a = ground(X0, Z0), c = ground(X1, Z0), d = ground(X0, Z1), e = ground(X1, Z1), o = ground((X0 + X1) / 2, (Z0 + Z1) / 2); box.min.set(X0, Math.min(a, c, d, e, o) - 1.5, Z0); box.max.set(X1, Math.max(a, c, d, e, o) + 1.5, Z1); b.mesh.visible = frustum.intersectsBox(box); b.mesh.geometry = b.fine[fine ? 0 : 1]; }
  };
  m.place = (p) => { TRACKS.origin.value.set(Math.round(p.x / STEP) * STEP, Math.round(p.z / STEP) * STEP); return TRACKS.origin.value; };
  return m;
}
