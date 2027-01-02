// The houses of a map (shared/houses.js), drawn with the workbench's blocks (masonry.js). Every house is one mesh near by and a
// simpler one further off, so it costs one draw call however many blocks it has; the simple one also throws the shadow of both.
// A block that breaks is wiped out of the two (its corners are all set to the same one), and breaks.js draws what is left of it.
import * as THREE from 'three';
import { K, KINDS, M, PROPS, RUBBLE, bit, gridOf, houseHit, toHouse, yawOf } from '/shared/houses.js';
import { CELL } from '/shared/terrain.js';
import { Breaks } from './breaks.js';
import { Openings } from './windows.js';
import { Panes, middle, through, windowOf } from './panes.js';
import { Pile, S, empty, lumpOf, nodesOf, theKit } from './masonry.js';

const NEAR = 30, BACK = 2, SHELL = 60, UP = new THREE.Vector3(0, 1, 0), O = new THREE.Object3D(), HERE = new THREE.Vector3(), LOOK = new THREE.Color(), sight = new THREE.Frustum(), PV = new THREE.Matrix4(), EMPTY = new Set();   // metres from the outer wall: where the simple one takes over, how much later it gives back, and from where nothing inside is drawn
const INNER = /^(inner|floor|stairs)/, LEFT_OUT = /^rail/;
// a heap of rubble: broken pieces lying in the room its solid parts take up (shared/houses.js, RUBBLE)
function heapOf(parts, seed) {
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), pile = new Pile();
  for (const p of parts) { const X = p.x1 - p.x0, Z = p.z1 - p.z0, n = Math.round(X * Z * p.t0 * 12 + 8); for (let i = 0; i < n; i++) {
    const k = 0.35 + r() ** 1.6 * 0.95, w = (0.25 + r() * 0.6) * k, h = (0.16 + r() * 0.24) * k, d = (0.24 + r() * 0.45) * k, L = lumpOf(w, h, d, r), y = r() ** 0.6 * p.t0, edge = 0.94, plank = r() < 0.16, s = plank ? S.wood : S.core, c = [], shade = 255 * Math.min(1, 0.35 + y), n0 = L.p.length / 3, face = !plank && r() < 0.35;
    O.position.set(p.x0 + X * (0.5 + (r() - 0.5) * edge), Math.max(0.03, y - 0.12), p.z0 + Z * (0.5 + (r() - 0.5) * edge)); O.rotation.set((r() - 0.5) * 1.3, r() * 6.3, (r() - 0.5) * 1.3); O.scale.set(plank ? 2.2 : 1, plank ? 0.3 : 1, plank ? 0.5 : 1); O.updateMatrix(); for (let q = 0; q < n0; q++) c.push(shade, 0, 70, 255);
    pile.order(Array.from({ length: n0 }, (_, q) => q), pile.add({ ...L, c, s: Array.from({ length: n0 }, (_, q) => (face && L.n[q * 3 + 1] > 0.75 ? S.outer : s)) }, O.matrix, 0));   // (some still wear their plaster on one side)
  } }
  return pile.geometry();
}
const HEAPS = [null, RUBBLE[1], RUBBLE[2]];
// What block n of a house is drawn as: whole (or as good as), only what is fitted into the wall round it (a window's frame and panes, as
// long as nothing beside them is gone), or not at all
const frames = new Set([K.window, K.door, K.inner_door]);
function holds(g, m) { for (let c = 0; c < g.n; c++) { if (!bit(g.none, c)) continue; const x = c % g.w; for (const q of [x > 0 ? c - 1 : -1, x < g.w - 1 ? c + 1 : -1, c - g.w, c + g.w]) if (q >= 0 && q < g.n && !bit(g.none, q) && bit(m, q)) return false; } return true; }
function shown(h, n) { const b = h.b[n], { st } = h.made[n]; if (!st) return 2; if (st > 2) return 0; if (b.k === K.floor && b.f === 0) return 2; const g = gridOf(b, h.m); return g ? (frames.has(b.k) && holds(g, b.m || 0) ? 1 : 0) : st === 1 ? 2 : 0; }
const heapAt = (h, n) => { const b = h.b[n], { st } = h.made[n]; return b.k === K.floor && b.f === 0 && (st === 1 || st === 2) ? st : 0; };

// what is drawn of a block's corners [from, fit, to]: all, only what is fitted, only the wall (its window is knocked in: windows.js), or nothing
const NAKED = 3, part = (is, [from, fit, to]) => (is === 2 ? [from, to] : is === 1 ? [fit, to] : is === NAKED ? [from, fit] : [from, from]);
class View {   // one house
  constructor(group, h) {
    const kit = theKit(); this.group = group; this.h = h; this.close = [false, false]; this.ball = new THREE.Sphere(new THREE.Vector3(h.x, h.y + h.top / 2, h.z), Math.sqrt((h.w * M.cell / 2 + 1) ** 2 + (h.d * M.cell / 2 + 1) ** 2 + (h.top / 2 + 1) ** 2)); this.is = h.b.map(() => 2); this.isNear = false; this.glazed = false; this.open = 0; this.knocked = new Set();
    const order = h.b.map((_, n) => n).sort((a, b) => INNER.test(KINDS[h.b[a].k]) - INNER.test(KINDS[h.b[b].k]) || a - b), parts = h.b.map((b) => nodesOf(h, b));   // (what is inside comes last, so it can be left out from far)
    this.order = order;
    const surfaces = h.b.every(b => b.k === K.pave || b.k === K.helipad) ? kit.paving : kit;
    this.levels = ['_whole', '_far'].map((end, level) => {
      const pile = new Pile(), at = h.b.map(() => [0, 0, 0]), panes = h.b.map(() => [0, 0]), bases = new Map(); let shell = -1;
      for (const n of order) if (!(level && LEFT_OUT.test(KINDS[h.b[n].k]))) bases.set(n, parts[n].map(({ node, at: m }) => { const N = kit.nodes[node + end]; return [N, pile.add(N, m, h.m)]; }));
      if (level) for (const [n, put] of bases) { const from = pile.i.length; for (const [N, base] of put) pile.order(N.glass, base); panes[n] = [from, pile.i.length]; } const glass = pile.i.length;   // (the panes come first: they are left out near by, and light falls in through them)
      for (const n of order) { const name = KINDS[h.b[n].k]; if (shell < 0 && INNER.test(name)) shell = pile.i.length; const from = pile.i.length; if (level && LEFT_OUT.test(name)) { at[n] = [from, from, from]; continue; }
        const put = bases.get(n); for (const [N, base] of put) pile.order(N.i, base, 0, N.fit); const fit = pile.i.length; for (const [N, base] of put) pile.order(N.i, base, N.fit); at[n] = [from, fit, pile.i.length]; }
      const g = pile.geometry(), mesh = new THREE.Mesh(g, level ? surfaces.far : surfaces.near);
      mesh.position.set(h.x, h.y, h.z);
      mesh.rotation.y = yawOf(h);
      mesh.updateMatrixWorld();
      mesh.matrixAutoUpdate = mesh.frustumCulled = mesh.visible = false;
      mesh.receiveShadow = true;
      group.add(mesh);
      return { mesh, all: g.index.array.slice(), at, panes, glass,
        count: pile.i.length, outer: shell < 0 ? pile.i.length : shell, shell: shell < 0 ? pile.i.length : shell };
    });
    const [{ mesh: near }, { mesh, all, glass }] = this.levels, range = mesh.geometry.drawRange; let was = [0, 0]; mesh.onBeforeShadow = () => { was = [range.start, range.count]; range.start = glass; range.count = this.levels[1].count - glass; }; mesh.onAfterShadow = () => { [range.start, range.count] = was; };
    this.windows = h.b.flatMap((_, n) => parts[n].filter(({ node }) => kit.nodes[`${node}_whole`].glass.length).map(({ at }) => windowOf(n, at.clone().premultiply(near.matrixWorld))));
  }
  dispose() { for (const { mesh } of this.levels) { this.group.remove(mesh); mesh.geometry.dispose(); } }
  // which of its blocks are to be seen. cut: those that the camera looks through
  show(h, cut, on) {
    this.cut = cut;
    for (const w of this.windows) { const there = !cut.has(h.b[w.n]) && shown(h, w.n) > 0; if (w.there && !there && on && !cut.has(h.b[w.n])) for (let k = 0; k < 4; k++) this.smash(w, k, on); w.there = there; }
    this.h = h; const low = [1e9, 1e9], high = [0, 0]; h.b.forEach((b, n) => {
      let is = cut.has(b) ? 0 : shown(h, n); if (is && this.knocked.has(n)) is = is === 2 ? NAKED : 0; if (is === this.is[n]) return; this.is[n] = is; for (const [l, { mesh, all, at }] of this.levels.entries()) { const [from, , to] = at[n], ix = mesh.geometry.index; if (from === to) continue; const [a, z] = part(is, at[n]); ix.array.fill(all[from], from, to); ix.array.set(all.subarray(a, z), a); low[l] = Math.min(low[l], from); high[l] = Math.max(high[l], to); }
    });
    // After a collapse most triangles are degenerate. Repack from the original
    // ranges, leaving the glass prefix in place for wipe() and the shadow pass.
    if (high[0] || high[1]) {
      this.compact ||= this.is.filter((state) => !state).length > h.b.length / 3;
      if (this.compact) {
        for (const level of this.levels) {
          const { mesh, all, at, glass, outer } = level, ix = mesh.geometry.index;
          let end = glass;
          level.shell = glass;
          for (const n of this.order) {
            if (!this.is[n]) continue;
            const to = at[n][2], [start, stop] = part(this.is[n], at[n]);
            ix.array.set(all.subarray(start, stop), end);
            end += stop - start;
            if (to <= outer) level.shell = end;
          }
          ix.array.fill(0, end);   // shelter also reads beyond the draw range
          ix.addUpdateRange(glass, all.length - glass);
          ix.needsUpdate = true;
          level.count = end;
          mesh.geometry.setDrawRange(0, end);
        }
        return;
      }
    }
    this.levels.forEach(({ mesh }, l) => { const ix = mesh.geometry.index; if (high[l]) { ix.addUpdateRange(low[l], high[l] - low[l]); ix.needsUpdate = true; } });
  }
  // pane k of a window breaks. on: told where, for the shards and the sound
  smash(w, k, on) { if (w.broken >> k & 1) return false; w.broken |= 1 << k; this.open = 1; this.wipe(w, true); on?.(middle(w, k), w); return true; }
  // the window as it is seen from far: a dark pane, or none
  wipe(w, gone) { const { mesh, all, panes } = this.levels[1], [from, to] = panes[w.n], ix = mesh.geometry.index; if (from === to) return; if (gone) ix.array.fill(all[from], from, to); else ix.array.set(all.subarray(from, to), from); ix.addUpdateRange(from, to - from); ix.needsUpdate = true; }
  // somebody comes through it, or knocks it in: glass, bars and all
  knock(w, on) { this.knocked.add(w.n); for (let k = 0; k < 4; k++) this.smash(w, k, k % 3 ? null : on); w.broken = 31; this.show(this.h, this.cut || EMPTY, null); }
  glaze() { const { size } = this.knocked; this.knocked.clear(); if (size) this.show(this.h, this.cut || EMPTY, null); for (const w of this.windows) if (w.broken) { w.broken = 0; this.wipe(w, false); } this.open = 0; }
  // eye: the camera; dark: whether its shadow may be seen; who: 0 the picture's own camera, 1 the second one of split screen
  update(eye, seen, dark, who = 0) {
    const { h } = this, [x, z] = toHouse(h, eye.x, eye.z), d = Math.hypot(Math.max(0, Math.abs(x) - h.w * M.cell / 2), Math.max(0, Math.abs(z) - h.d * M.cell / 2), Math.max(0, eye.y - h.y - h.top)), [near, far] = this.levels; this.isNear = this.close[who] = d < NEAR + (this.close[who] ? BACK : 0); this.seen = seen;
    near.mesh.visible = seen && this.isNear; const on = seen && !this.isNear; far.mesh.visible = on || dark; far.mesh.castShadow = dark; const range = far.mesh.geometry.drawRange, dim = d > SHELL; range.start = dim ? 0 : far.glass; range.count = on ? (dim && !this.open ? far.shell : far.count - range.start) : 0; this.glazed = !dim; return (near.mesh.visible ? near.count : on ? range.count : 0) / 3;
  }
}
// one house by itself, its far shape: for the editor's gallery and for what is about to be put down
export function modelOf(h) { const g = new THREE.Group(), v = new View(g, h), o = v.levels[1].mesh; g.remove(v.levels[0].mesh); v.levels[0].mesh.geometry.dispose(); o.visible = true; o.onBeforeShadow = o.onAfterShadow = () => {}; return o; }
export class Houses {
  constructor(scene) {
    this.group = new THREE.Group(); this.group.visible = false; scene.add(this.group); this.list = []; this.cut = EMPTY; this.cutKey = ''; this.triangles = 0; const kit = theKit(); this.mat = kit.near;
    this.heaps = HEAPS.map((parts, i) => parts && this.heap(heapOf(parts, 77 + i), 1)); this.breaks = new Breaks(this.group, kit); this.openings = new Openings(this.group, kit); this.time = 0; this.noise = kit.noise; this.sets = [new Panes(this.group, kit.noise)]; this.stamp = 0; this.shatter = null;   // stamp: another number when anything about them changed; shatter(where, window): a pane broke
     const spare = new THREE.Mesh(empty(), kit.far); spare.visible = false; spare.receiveShadow = true; this.group.add(spare);   // (nothing: so that the far houses' shader is ready before the first is put up)
  }
  // room for so many heaps of a kind
  heap(shape, room) { const m = new THREE.InstancedMesh(shape, this.mat, room); m.setColorAt(0, LOOK.setRGB(0, 0, 0)); m.count = 0; m.visible = false; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.group.add(m); return { shape, room, mesh: m }; }
  // some: only a few houses are others (the editor), the rest keep what is drawn of them
  set(map, some = false) {
    const old = new Map(some ? this.list.map((v) => [v.h, v]) : []), now = new Set(map.houses?.list || []); for (const v of this.list) if (!some || !now.has(v.h)) v.dispose(); this.list = [...now].map((h) => old.get(h) || new View(this.group, h)); this.cut = EMPTY; this.cutKey = ''; this.group.visible = this.list.length > 0; this.breaks.clear(); this.openings.clear(); this.openings.update(0); for (const v of this.list) { v.show(v.h, this.cut); this.breaks.change(v.h); } this.pile(); this.stamp++; this.fresh = true;
  }
  // one of them is not as it was
  change(h) { const v = this.list.find((o) => o.h === h); if (!v) return; v.show(h, this.cut, this.shatter); this.breaks.change(h); this.pile(); this.stamp++; this.fresh = true; }
  // Whoever is at (x, y, z), facing `yaw`, comes through the window there or knocks it in. land: how high the ground is at a place
  knock(x, y, z, yaw, land) {
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    for (const v of this.list) { if (Math.hypot(v.h.x - x, v.h.z - z) > v.ball.radius + 2) continue; for (const w of v.windows) {
      if (!w.there || v.knocked.has(w.n) || Math.abs(w.mid.y - 1.6 - y) > 1.1) continue; const dx = w.mid.x - x, dz = w.mid.z - z, ahead = dx * fx + dz * fz; if (Math.abs(ahead) > 1.4 || Math.abs(dx * fz - dz * fx) > 0.5) continue;
      const e = w.at.elements, out = e[8] * fx + e[10] * fz > 0; v.knock(w, this.shatter); this.openings.burst(w.at, v.h.m, out, land(w.mid.x + fx * 1.3, w.mid.z + fz * 1.3, e[13]) - e[13]); this.fresh = true; return true; } }
    return false;
  }
  // is there glass in it, or a frame in the way
  whole(h, n) { const v = this.list.find((o) => o.h === h), w = v?.windows.find((o) => o.n === n); return !!w && w.there && !v.knocked.has(n); }
  // it is whole again, its windows too
  glaze(h) { this.list.find((v) => v.h === h)?.glaze(); this.fresh = true; }
  // something flew from a to b: what panes it broke on its way
  pierce(ax, ay, az, bx, by, bz) {
    for (const v of this.list) { const { center: c, radius } = v.ball, dx = bx - ax, dy = by - ay, dz = bz - az, t = Math.min(1, Math.max(0, ((c.x - ax) * dx + (c.y - ay) * dy + (c.z - az) * dz) / (dx * dx + dy * dy + dz * dz || 1))); if ((ax + dx * t - c.x) ** 2 + (ay + dy * t - c.y) ** 2 + (az + dz * t - c.z) ** 2 > radius * radius) continue;
      for (const w of v.windows) if (w.there && w.broken < 15) { const k = through(w, ax, ay, az, bx, by, bz); if (k >= 0 && v.smash(w, k, this.shatter)) this.fresh = true; } }
  }
  // a blast that breaks glass as far as `reach`: all near it, further off some, the same ones for everybody
  blow(x, y, z, reach) { for (const v of this.list) { if (Math.hypot(v.h.x - x, v.h.z - z) > reach + v.ball.radius) continue; for (const w of v.windows) if (w.there && w.broken < 15) { const d = Math.hypot(w.mid.x - x, w.mid.y - y, w.mid.z - z) / reach; for (let k = 0; k < 4; k++) if (d < 0.5 + 0.5 * ((w.seed * 13.7 + k * 0.37) % 1) && v.smash(w, k, this.shatter)) this.fresh = true; } } }
  // what is over the places within r of (x, z), for the rain (shelter.js): [shape, its place, whether all of it counts]
  *roofs(x, z, r) { for (const s of this.ships || []) { const m = s.lods[0].out; if (Math.hypot(s.h.x - x, s.h.z - z) < r * 1.42 + 92) yield [m.geometry, m.matrixWorld, false]; } for (const v of this.list) { if (Math.hypot(v.h.x - x, v.h.z - z) > r * 1.42 + v.ball.radius) continue; const { mesh } = v.levels[1]; yield [mesh.geometry, mesh.matrixWorld, true]; const b = this.breaks.of.get(v.h)?.mesh; if (b?.geometry.attributes.position) yield [b.geometry, b.matrixWorld, false]; } }
  // the heaps of rubble, where they lie now
  pile() {
    const at = [null, [], []]; for (const { h } of this.list) h.b.forEach((b, n) => { const k = heapAt(h, n); if (k) at[k].push([h, b]); }); const key = at.slice(1).map((l) => l.map(([h, b]) => `${h.x},${h.z},${b.i},${b.j}`).join(';')).join('|'); if (key === this.lying) return; this.lying = key;
    for (const k of [1, 2]) { let o = this.heaps[k]; const list = at[k]; if (list.length > o.room) { this.group.remove(o.mesh); o.mesh.dispose(); o = this.heaps[k] = this.heap(o.shape, list.length + 24); }
      list.forEach(([h, b], i) => { O.rotation.set(0, yawOf(h), 0); O.scale.set(1, 1, 1); O.position.set((b.i + 0.5) * M.cell - h.w * M.cell / 2, 0, (b.j + 0.5) * M.cell - h.d * M.cell / 2).applyAxisAngle(UP, O.rotation.y).add(HERE.set(h.x, h.y + b.f * M.storey, h.z)); O.rotateY(b.s * Math.PI / 2); O.updateMatrix(); o.mesh.setMatrixAt(i, O.matrix); o.mesh.setColorAt(i, LOOK.setRGB(h.m, 0, 0)); }); o.mesh.count = list.length; o.mesh.visible = list.length > 0; o.mesh.instanceMatrix.needsUpdate = o.mesh.instanceColor.needsUpdate = true; }
  }
  // which houses are in sight, or near enough to throw a shadow that is
  // who: as in View. Each camera has its own panes, or they would be put up anew twice in every picture
  update(camera, focus, reach, who = 0) {
    if (!this.list.length) { if (this.fresh) { this.fresh = false; for (const p of this.sets) p.put([]); this.openings.put([]); } return; } if (!who && this.breaks.update()) this.stamp++; camera.updateMatrixWorld(); sight.setFromProjectionMatrix(PV.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); if (!who) this.triangles = 0; const eye = camera.position;
    for (const v of this.list) { const seen = sight.intersectsSphere(v.ball), dark = Math.hypot(v.h.x - focus.x, v.h.z - focus.z) < reach + v.ball.radius + 12; this.triangles += v.update(eye, seen, dark, who); this.breaks.see(v.h, seen || dark, v.isNear, dark); }
    let key = ''; for (const v of this.list) key += v.glazed ? 1 : 0; if (this.fresh) { this.fresh = false; for (const p of this.sets) p.key = null; this.openings.put(this.list.flatMap((v) => (v.knocked.size ? v.windows.filter((w) => w.there && v.knocked.has(w.n)).map((w) => [w.at, v.h.m]) : []))); } const P = (this.sets[who] ||= new Panes(this.group, this.noise)); if (key !== P.key) { P.key = key; P.put(this.list.flatMap((v) => (v.glazed ? v.windows.filter((w) => w.there) : []))); } this.sets.forEach((p, i) => { p.mesh.visible = i === who && p.mesh.count > 0; });
  }
  // The second way for the camera indoors: it keeps its distance, and the blocks between it and the soldier are left out.
  // eye: the camera; s: the soldier; null: nothing is
  open(map, eye, s, right) {
    let cut = EMPTY; if (eye && map.houses) { cut = new Set(); const skip = (p) => cut.has(p.block);
      for (const a of [-1.1, -0.4, 0.4, 1.1]) for (const y of [0.25, 1.1, 1.9]) { const x = s.x + right[0] * a, z = s.z + right[1] * a; for (let i = 0; i < 12; i++) { const m = houseHit(map, eye.x, eye.y, eye.z, x - eye.x, s.y + y - eye.y, z - eye.z, skip); if (!m || m.t > 0.97) break; cut.add(m.block); } } }
    if (cut.size === this.cut.size && [...cut].every((b) => this.cut.has(b))) return; this.cut = cut; this.fresh = true; for (const v of this.list) v.show(v.h, cut);
  }
}
// where a house stands nothing grows and no snow lies: the land's own texture says how far each point is from water, and 0 is bare
export function clearing(map, wet, data) {
  const { n, half } = map; for (const h of map.houses?.list || []) { if (h.works || h.b.every((b) => PROPS.has(b.k))) continue; /* (heaps of loose things: it grows between them) */ const X = h.w * M.cell / 2 + 1.6, Z = h.d * M.cell / 2 + 1.6, r = Math.sqrt(X * X + Z * Z), i0 = Math.max(0, Math.floor((h.x - r + half) / CELL)), i1 = Math.min(n - 1, Math.ceil((h.x + r + half) / CELL)), j0 = Math.max(0, Math.floor((h.z - r + half) / CELL)), j1 = Math.min(n - 1, Math.ceil((h.z + r + half) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const a = i * CELL - half - h.x, b = j * CELL - half - h.z, u = a * h.c - b * h.s, v = a * h.s + b * h.c; if (Math.abs(u) < X && Math.abs(v) < Z) data[(j * n + i) * 4 + 3] = 0; } }
}
