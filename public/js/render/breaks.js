// Walls, floors and roofs that pieces are gone from (shared/houses.js, gridOf): each is made here as a mesh of the pieces that
// are left, irregular but fitting together, rough where they broke. All of a house's broken blocks are one mesh, made anew
// piece by piece as it is hit. They wear the same surfaces as the whole ones (masonry.js), laid on from the same
// start, so every stone and board stays where it was.
import * as THREE from 'three';
import { KINDS, M, PLASTER, STONE, WOOD, army, bit, gridOf, quarter, spot, yawOf } from '/shared/houses.js';
import { S, empty } from './masonry.js';

const C = M.cell / 2, TILT = M.roof.rise / M.roof.row, ROW = M.roof.row;
const noise = (a) => { a = Math.imul(a ^ (a >>> 15), 0x2c1b3c6d); a = Math.imul(a ^ (a >>> 12), 0x297a2d39); return ((a ^ (a >>> 15)) >>> 0) / 4294967296 - 0.5; };
// how a face lies: a place on it (u, v) and how deep under it (d) => x, y, z in the block's own frame; out: the way it looks
const FACES = {
  wall: (g) => ({ at: (u, v, d) => [u, v, C + (g.out ?? g.half) - d], out: [0, 0, 1], deep: g.deep ?? g.half * 2 }),
  floor: () => ({ at: (u, v, d) => [u, -d, v], out: [0, 1, 0], deep: M.slab }), roof: () => ({ at: (u, v, d) => [u, (C - v) * TILT + M.roof.thick - d, v], out: [0, 1, 0], deep: M.roof.thick }),
};
const P = [], N = [], K = [], T = [], W = [];   // what is being made: places, normals, the four numbers of masonry.js (shade, in a room, wear, dry), place on the texture, surface
// how each surface lies on its texture, 3 m to one: the workbench's own (docs/village-houses.md, 6)
const LAID = {
  out: ([x, y]) => [x / 3 + 0.5, y / 3], in: ([x, y]) => [-x / 3 + 0.5, y / 3], floor: ([x, , z]) => [x / 3, -z / 3 + 0.21], under: ([x, , z]) => [z / 3, x / 3], beam: ([x, y, z], n) => [(Math.abs(n[1]) > 0.7 ? z : y) / 3, x / 3], roof: ([x, , z]) => [(x + 1.5) / 3, (C - z) / 3],
  rough: ([x, y, z], n) => { const [a, b, c] = n.map(Math.abs); return a >= b && a >= c ? [z / 3, y / 3] : b >= c ? [x / 3, z / 3] : [x / 3, y / 3]; },
};
const skin = (s, laid, shade, room, wear = 0.3) => ({ s, laid, c: [shade, room, wear, 1] }), worn = (k, wear) => ({ ...k, c: [k.c[0], k.c[1], wear, 1] }), times = (k, f) => ({ ...k, c: [k.c[0] * f, ...k.c.slice(1)] }), CRACK = skin(S.iron, LAID.rough, 0.3, 0);
function tri(a, b, c, way, ca, cb = ca, cc = ca) {
  let x = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), y = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), z = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); const l = Math.sqrt(x * x + y * y + z * z); if (l < 1e-7) return; x /= l; y /= l; z /= l;
  if (x * way[0] + y * way[1] + z * way[2] < 0) { [b, c, cb, cc] = [c, b, cc, cb]; x = -x; y = -y; z = -z; } P.push(...a, ...b, ...c); N.push(x, y, z, x, y, z, x, y, z); const n = [x, y, z]; K.push(...ca.c, ...cb.c, ...cc.c); T.push(...ca.laid(a, n), ...ca.laid(b, n), ...ca.laid(c, n)); W.push(ca.s);
}
const quad = (a, b, c, d, way, ca, cb = ca) => { tri(a, b, c, way, ca, ca, cb); tri(a, c, d, way, ca, cb, cb); };
// Block n of house h, in the house's frame: { p, n, t, c, k } as arrays (masonry.js, shapeFrom). out: which pieces to leave out (as a rule those that are gone);
// centre: then it is made for a part that flies off, in the block's own frame, round that point; plain: as it is drawn from afar, without cracks and with its edges straight from piece to piece
export function build(h, n, out = null, centre = null, plain = false) {
  P.length = N.length = K.length = T.length = W.length = 0; const b = h.b[n], g = gridOf(b, h.m), name = KINDS[b.k], { w, xs, ys } = g, rows = g.h, F = FACES[g.face](g), deep = F.deep, gone = ((out ?? b.m) | g.none) >>> 0, seed = Math.round(h.x * 32) * 7919 + Math.round(h.z * 32) * 104729 + n * 1299709, inner = /^inner/.test(name), cast = army(h.m), mat = cast ? STONE : g.face === 'roof' || g.face === 'floor' ? (g.face === 'floor' ? WOOD : STONE) : inner ? PLASTER : h.m;
  const wood = !cast && (g.wood || g.face === 'floor'), plaster = mat === PLASTER && g.face === 'wall', here = (i, j) => i >= 0 && j >= 0 && i < w && j < rows && !bit(gone, j * w + i), opening = (i, j) => i < 0 || j < 0 || i >= w || j >= rows || !!bit(g.none, j * w + i), r = (k) => noise(seed + k * 6151);
  const wall = g.face === 'wall', beam = !cast && name === 'band', room = inner || (g.face === 'floor' && name !== 'deck') ? 1 : 0, front = cast ? skin(S.outer, wall ? LAID.out : LAID.floor, 1, 0, 0.16) : beam ? skin(S.wood, LAID.beam, 1, 0) : wall ? (inner ? skin(S.inner, LAID.out, 1, 1) : skin(S.outer, LAID.out, 1, 0)) : name === 'deck' ? skin(S.planks, LAID.floor, 1, 0, 0.16) : g.face === 'floor' ? skin(S.floor, LAID.floor, 1, 1, 0.5) : skin(S.roof, LAID.roof, 1, 0, 0.5);
  const back = cast ? skin(S.outer, wall ? LAID.in : LAID.under, 1, g.out === 0 ? 0 : 1, 0.16) : beam ? skin(S.wood, LAID.beam, 1, 1) : wall ? skin(S.inner, LAID.in, 1, 1) : name === 'deck' ? skin(S.planks, LAID.under, 1, 0) : skin(S.wood, LAID.under, 0.8, 1), timber = !cast && (beam || wood || g.face === 'roof'), core = timber ? skin(S.wood, LAID.rough, 0.95, room) : skin(S.core, LAID.rough, 0.8, room), under = inner ? core : skin(S.stone, LAID.out, 0.85, 0, 0), edge = times({ ...front, laid: beam ? LAID.beam : LAID.rough }, 0.9);
  // the corners of the grid, moved a little where nothing says where they are
  const V0 = (i, j) => { if (wood || i === 0 || j === 0 || i === w || j === rows || opening(i, j) || opening(i - 1, j) || opening(i, j - 1) || opening(i - 1, j - 1)) return [xs[i], ys[j]]; const k = i * 61 + j * 977; return [xs[i] + r(k) * 0.2, ys[j] + r(k + 1) * Math.min(0.2, (ys[j] - ys[j - 1]) * 0.35)]; };
  // Where the broken edge turns a corner it is cut off aslant, or a hole would look like a flight of stairs. (Boards break at
  // different heights but keep their sides; a part that flies off keeps nearly all of itself)
  const turned = [], V = (i, j) => (turned[j * (w + 1) + i] ??= (() => {
    const v = V0(i, j); let k = 0, all = 0, one = null, hole = null; for (const [a, c] of [[i, j], [i - 1, j], [i, j - 1], [i - 1, j - 1]]) { if (a < 0 || c < 0 || a >= w || c >= rows) continue; if (opening(a, c)) return v; all++; if (here(a, c)) { k++; one = [a, c]; } else hole = [a, c]; }
    if (!hole || !one || !(k === 1 || (all === 4 && k === 3))) return v; const [a, c] = k === 1 ? one : hole, f = (k === 1 ? 0.62 + r(i * 37 + j * 211) * 0.4 : 0.42) * (centre ? 0.35 : 1); return [wood && g.face === 'wall' || i === 0 || i === w ? v[0] : v[0] + ((xs[a] + xs[a + 1]) / 2 - v[0]) * f, j === 0 || j === rows ? v[1] : v[1] + ((ys[c] + ys[c + 1]) / 2 - v[1]) * f];
  })());
  // where the plaster still holds at a corner of the grid: drawn back from what is gone beside it, the same for all pieces that meet there
  const PULL = inner ? 0.045 : 0.09, held = (i, j) => { const v = V(i, j); let x = 0, y = 0, k = 0; for (const [a, c] of [[i, j], [i - 1, j], [i, j - 1], [i - 1, j - 1]]) if (!opening(a, c) && !here(a, c)) { x += (xs[a] + xs[a + 1]) / 2; y += (ys[c] + ys[c + 1]) / 2; k++; } if (!k || k > 3) return [v, k > 0]; x = v[0] - x / k; y = v[1] - y / k; const l = Math.hypot(x, y) || 1; return [[Math.max(xs[0], Math.min(xs[w], v[0] + x / l * PULL)), Math.max(ys[0], Math.min(ys[rows], v[1] + y / l * PULL))], true]; };
  // the line from one corner to the next where it broke. side: 0 as seen from outside, 1 half way in, 2 inside
  const line = (i, j, up, side) => {
    const a = V(i, j), z = up ? V(i, j + 1) : V(i + 1, j), id = (i * 131 + j * 17 + (up ? 7 : 0)) * 64, along = wood && up, m = along || plain ? 0 : wood ? 5 : 4, out = [a], dx = z[0] - a[0], dy = z[1] - a[1], l = Math.hypot(dx, dy), size = wood ? 0.3 : 0.12;
    for (let q = 1; q <= m; q++) { const t = (q + r(id + q) * 0.5) / (m + 1), o = (wood ? (q & 1 ? 0.5 : -0.5) * (0.5 + Math.abs(r(id + q + 9))) : r(id + q + 9)) * size + (side ? r(id + q + 20 * side) * (wood ? 0.05 : 0.11) : 0); out.push([a[0] + dx * t - dy / l * o, a[1] + dy * t + dx / l * o]); } out.push(z); return out;
  };
  for (let j = 0; j < rows; j++) for (let i = 0; i < w; i++) {
    if (!here(i, j)) continue; const mid = [(xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2], sides = [[i, j - 1, i, j, false, false], [i + 1, j, i + 1, j, true, false], [i, j + 1, i, j + 1, false, true], [i - 1, j, i, j, true, true]], rings = [[], [], []], open = []; let broke = false;
    for (const [e, [a, c, p, q, up, turn]] of sides.entries()) {
      const edge = opening(a, c), cut = !edge && !here(a, c); let lines; if (cut) { broke = true; lines = [0, 1, 2].map((s) => { const l = line(p, q, up, s); return turn ? l.reverse() : l; }); } else { const l = [V(p, q), up ? V(p, q + 1) : V(p + 1, q)]; if (turn) l.reverse(); lines = [l, l, l]; }
      if (edge || cut) open.push([lines, cut, [a - i, c - j]]);
      const [P0, near] = plaster ? held(i + (e === 1 || e === 2 ? 1 : 0), j + (e > 1 ? 1 : 0)) : [lines[0][0], cut]; if (near) broke = true; rings.forEach((R, s) => { lines[s].slice(0, -1).forEach((v, k) => { const o = noise(seed + k * 77 + i * 991 + j * 3571 + e) * 0.05 + PULL; R.push([v, k ? cut : near, !plaster || s ? v : k ? [v[0] + (i - a) * o, v[1] + (j - c) * o] : P0]); }); });
    }
    const fan = (ring, d, way, c, pull = false) => { const m = F.at(...mid, d), rim = c.s === S.outer || c.s === S.inner ? worn(c, 0.62) : c, pts = ring.map(([v, near, held]) => [pull ? held : v, near]);
      if (pts.length === 4 && (plain || !pts.some((q) => q[1]))) { const q = pts.map(([v]) => F.at(...v, d)); quad(q[0], q[1], q[2], q[3], way, c); } else pts.forEach(([v], k) => tri(m, F.at(...v, d), F.at(...pts[(k + 1) % pts.length][0], d), way, c, pts[k][1] ? rim : c, pts[(k + 1) % pts.length][1] ? rim : c)); return pts; };
    const inwards = F.out.map((v) => -v);
    if (plaster && broke && !plain) {   // the plaster came off further than the stone under it
      fan(rings[0], 0.028, F.out, under); const pts = fan(rings[0], 0, F.out, front, true); pts.forEach(([v, near], k) => { const [u, next] = pts[(k + 1) % pts.length]; if (near || next) { const x = mid[0] - v[0], y = mid[1] - v[1]; quad(F.at(...v, 0), F.at(...u, 0), F.at(...u, 0.028), F.at(...v, 0.028), F.at(-x, -y, 0).map((q, e) => q - F.at(0, 0, 0)[e]), times(front, 0.85)); } });
    } else fan(rings[0], 0, F.out, front);
    fan(rings[2], deep, inwards, back);
    // cracks run out from the hole along the lines where the next pieces will break, thinner the further they go
    if (!centre && !plain && g.face === 'wall') for (const [a, c, up] of [[i + 1, j, true], [i, j + 1, false]]) {
      if (!here(a, c) || (wood && !up)) continue; let near = 9; for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) { const p = i + x, q = j + y; if (!opening(p, q) && !here(p, q)) near = Math.min(near, Math.max(Math.abs(x), Math.abs(y))); } if (near > 2 || noise(seed + i * 53 + j * 389 + (up ? 5 : 0)) + 0.5 > (near === 1 ? 0.85 : 0.4)) continue;
      const l = line(up ? i + 1 : i, up ? j : j + 1, up, 0), wide = near === 1 ? 0.0045 : 0.0025, dark = CRACK; for (let k = 0; k < l.length - 1; k++) { const [p, q] = [l[k], l[k + 1]], dx = q[0] - p[0], dy = q[1] - p[1], m = Math.hypot(dx, dy) || 1, ox = -dy / m * wide, oy = dx / m * wide; quad(F.at(p[0] - ox, p[1] - oy, -0.004), F.at(q[0] - ox, q[1] - oy, -0.004), F.at(q[0] + ox, q[1] + oy, -0.004), F.at(p[0] + ox, p[1] + oy, -0.004), F.out, dark); }
    }
    for (const [[a, m, z], cut, [ox, oy]] of open) { const way = F.at(ox, oy, 0).map((q, e) => q - F.at(0, 0, 0)[e]); if (!cut) { quad(F.at(...a[0], 0), F.at(...a[1], 0), F.at(...a[1], deep), F.at(...a[0], deep), way, edge); continue; }
      const shade = (k) => times(core, 0.8 + noise(seed + k * 31 + i * 7 + j * 59) * 0.6); for (let k = 0; k < a.length - 1; k++) { if (plain) { quad(F.at(...a[k], 0), F.at(...a[k + 1], 0), F.at(...z[k + 1], deep), F.at(...z[k], deep), way, shade(k)); continue; } quad(F.at(...a[k], 0.005), F.at(...a[k + 1], 0.005), F.at(...m[k + 1], deep * 0.5), F.at(...m[k], deep * 0.5), way, shade(k)); quad(F.at(...m[k], deep * 0.5), F.at(...m[k + 1], deep * 0.5), F.at(...z[k + 1], deep), F.at(...z[k], deep), way, shade(k + 9)); } }
  }
  // into the house's frame
  const [X, Y, Z] = centre ? centre.map((v) => -v) : spot(h, b), s = centre ? 0 : b.s, n3 = P.length, p = new Float32Array(n3), nn = new Int8Array(n3), v = n3 / 3, c = Uint8Array.from(K, (x) => Math.min(1, Math.max(0, x)) * 255), t = new Float32Array(T), mark = new Uint8Array(v * 4); for (let k = 0; k < v; k++) { mark[k * 4] = W[Math.floor(k / 3)]; mark[k * 4 + 1] = h.m; } for (let k = 0; k < n3; k += 3) { const [x, z] = quarter(s, P[k], P[k + 2]), [u, v] = quarter(s, N[k], N[k + 2]); p[k] = X + x; p[k + 1] = Y + P[k + 1]; p[k + 2] = Z + z; nn[k] = u * 127; nn[k + 1] = N[k + 1] * 127; nn[k + 2] = v * 127; }
  return { p, n: nn, t, c, k: mark };
}
const EACH = 2.5;   // ms a frame for making them, when a whole house is broken at once
export class Breaks {
  // kit: the materials, near and far (masonry.js)
  constructor(group, kit) {
    this.group = group; this.kit = kit; this.of = new Map(); this.todo = []; this.triangles = 0; const m = new THREE.Mesh(empty(), kit.near); m.visible = false; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; group.add(m);   // (nothing: so that its shader is ready before the first wall breaks, warm.js)
  }
  clear() { for (const o of this.of.values()) { this.group.remove(o.mesh); o.mesh.geometry.dispose(); } this.of.clear(); this.todo = []; }
  // house h is not as it was: which of its blocks have to be made anew
  change(h) {
    let o = this.of.get(h); const list = [];
    // A completely empty grid produces no vertices. Do not queue a mesh for it.
    h.b.forEach((b, n) => {
      if (!b.st || h.made[n].st > 2 || (b.f === 0 && b.k === FLOOR)) return;
      const g = gridOf(b, h.m);
      if (g && ((b.m | g.none) >>> 0) !== g.all) list.push(n);
    });
    if (!o) { if (!list.length) return; const mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.kit.near); mesh.position.set(h.x, h.y, h.z); mesh.rotation.y = yawOf(h); mesh.castShadow = mesh.receiveShadow = true; mesh.visible = false; mesh.updateMatrixWorld(); mesh.matrixAutoUpdate = false; this.group.add(mesh); this.of.set(h, (o = { h, mesh, made: new Map(), room: 0, n: 0, few: 0 })); }
    const now = new Set(list);
    this.todo = this.todo.filter((q) => q.o !== o || now.has(q.n));
    const pending = new Set(this.todo.filter((q) => q.o === o).map((q) => q.n));
    let any = false; for (const n of o.made.keys()) if (!now.has(n)) { o.made.delete(n); any = true; } for (const n of list) { const key = h.b[n].m, was = o.made.get(n); if (was?.key === key) continue; if (list.length > 1 && was) was.key = -1; if (!pending.has(n)) this.todo.push({ o, n }); } o.dirty ||= any;
  }
  // once a picture (Houses.update), however many houses were hit: what there is no time for waits for the next
  update() {
    if (!this.todo.length && ![...this.of.values()].some((o) => o.dirty)) return false; const t0 = performance.now(), fresh = new Set(); while (this.todo.length && performance.now() - t0 < EACH) { const { o, n } = this.todo.shift(), { h } = o; if (this.of.get(h) !== o) continue; o.made.set(n, { key: h.b[n].m, ...build(h, n), afar: build(h, n, null, null, true) }); fresh.add(o); }
    const more = new Set(this.todo.map((q) => q.o)); for (const o of this.of.values()) if (o.dirty || (o.fresh ||= fresh.has(o)) && !more.has(o)) this.pack(o);   // (a house is put together when all of it is made)
    return true;
  }
  // seen: whether any of it, or its shadow, may be in the picture
  see(h, seen, near, dark) { const o = this.of.get(h); if (!o) return; o.mesh.visible = seen && o.n > 0; o.mesh.material = near ? this.kit.near : this.kit.far; if (near) o.mesh.geometry.setDrawRange(0, o.n * 3); else o.mesh.geometry.setDrawRange(o.n * 3, o.few * 3); o.mesh.castShadow = dark; }
  pack(o) {
    o.dirty = o.fresh = false; let n = 0, few = 0; for (const m of o.made.values()) { n += m.p.length / 3; few += m.afar.p.length / 3; } const all = n + few, g = o.mesh.geometry; if (all > o.room) { o.room = Math.max(Math.ceil(all * 1.6), 9000); g.dispose(); for (const [name, T, size, norm] of PARTS) g.setAttribute(name, new THREE.BufferAttribute(new T(o.room * size), size, norm)); }
    for (const [name, , size, , from] of PARTS) { const a = g.attributes[name]; if (!a) break; let k = 0; for (const m of o.made.values()) { a.array.set(m[from], k); k += m[from].length; } for (const { afar } of o.made.values()) { a.array.set(afar[from], k); k += afar[from].length; } a.clearUpdateRanges(); a.addUpdateRange(0, all * size); a.needsUpdate = true; }
    g.setDrawRange(0, n); o.n = n / 3; o.few = few / 3; o.mesh.visible = n > 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, o.h.n * 1.6, 0), o.h.r + o.h.n * 1.6 + 3); this.triangles = [...this.of.values()].reduce((s, q) => s + q.n, 0);
  }
}
const FLOOR = KINDS.indexOf('floor'), PARTS = [['position', Float32Array, 3, false, 'p'], ['normal', Int8Array, 3, true, 'n'], ['uv', Float32Array, 2, false, 't'], ['color', Uint8Array, 4, true, 'c'], ['mark', Uint8Array, 4, false, 'k']];
