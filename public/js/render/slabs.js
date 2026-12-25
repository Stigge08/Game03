// The large parts of a house that break off: whole panels and jagged pieces of wall, floor and roof, cut out of the very
// mesh that stood there. They fall with their full weight, tip over their lower edge, strike the ground with their corners,
// break in two or three when they hit it hard, and stay where they come to rest. Sums of our own, no physics engine: each is
// a box that knows the ground and the floors under it, but not the other slabs. One draw call for all of them.
import * as THREE from 'three';
import { KINDS, KIT, bit, bits, gridOf, quarter, spot, toWorld, topAt, yawOf } from '/shared/houses.js';
import { heightAt } from '/shared/terrain.js';
import { build } from './breaks.js';
import { tintOf } from './houses.js';

const MOST = 230, SLOTS = 110, ROOM = 2100, G = 9.81, STEP = 1 / 110, UP = new THREE.Vector3(0, 1, 0), rnd = (a, b) => a + Math.random() * (b - a);   // ROOM: corners there is room for in a part that was cut out
const A = new THREE.Vector3(), B = new THREE.Vector3(), R = new THREE.Vector3(), V = new THREE.Vector3(), I = new THREE.Vector3(), Q = new THREE.Quaternion(), M = new THREE.Matrix4(), ONE = new THREE.Vector3(1, 1, 1), TONE = new THREE.Color();
// how large some parts are together: { c: their middle, e: half their size }
function bounds(parts) { let x0 = 99, x1 = -99, y0 = 99, y1 = -99, z0 = 99, z1 = -99; for (const p of parts) { x0 = Math.min(x0, p.x0); x1 = Math.max(x1, p.x1); y0 = Math.min(y0, p.b0, p.b1); y1 = Math.max(y1, p.t0, p.t1); z0 = Math.min(z0, p.z0); z1 = Math.max(z1, p.z1); } return { c: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], e: [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2] }; }
const geo = (p, n, c) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3, true)); g.setAttribute('color', new THREE.BufferAttribute(c, 3, true)); return g; };
// the pieces of a block in lots that hang together, of about `size` pieces each
export function lots(g, cells, size) {
  const want = new Set(cells), out = []; while (want.size) { const from = [...want][Math.floor(Math.random() * want.size)], lot = [from], most = Math.max(1, Math.round(size * rnd(0.6, 1.5))); want.delete(from); for (let i = 0; i < lot.length && lot.length < most; i++) { const c = lot[i], x = c % g.w; for (const q of [x > 0 ? c - 1 : -1, x < g.w - 1 ? c + 1 : -1, c - g.w, c + g.w]) if (lot.length < most && want.delete(q)) lot.push(q); } out.push(lot); } return out;
}
export class Slabs {
  // kinds: the shapes of whole blocks (houses.js); on: { land(slab, x, y, z, force), broke(slab) }
  constructor(world, kinds, mat, on) {
    this.world = world; this.on = on; this.list = []; this.todo = []; this.groups = []; this.cut = new Map(); this.soon = []; const g0 = kinds.slice(0, KINDS.length), n = g0.reduce((s, o) => s + o.shape.attributes.position.count, 0);
    this.mesh = new THREE.BatchedMesh(MOST + 1, n + SLOTS * ROOM, 0, mat); this.mesh.perObjectFrustumCulled = false; this.mesh.sortObjects = false; this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.visible = false;
    this.whole = g0.map((o, k) => { const S = o.shape.attributes, N = S.position.count, { c, e } = bounds(KIT[KINDS[k]].parts), p = new Float32Array(N * 3), m = new Int8Array(N * 3), q = new Uint8Array(N * 3); for (let i = 0; i < N * 3; i++) { p[i] = S.position.array[i] - c[i % 3]; m[i] = S.normal.array[i] * 127; q[i] = Math.min(255, S.color.array[i] * 255); } return { id: this.mesh.addGeometry(geo(p, m, q)), c, e }; });
    const empty = geo(new Float32Array(9), new Int8Array(9), new Uint8Array(9)); this.slots = Array.from({ length: SLOTS }, () => this.mesh.addGeometry(empty, ROOM)); this.free = [...this.slots];
    this.ids = Array.from({ length: MOST }, () => { const id = this.mesh.addInstance(this.whole[0].id); this.mesh.setVisibleAt(id, false); return id; }); const one = this.mesh.addInstance(this.slots[0]); this.mesh.setMatrixAt(one, M.makeTranslation(0, -900, 0)); this.mesh.setColorAt(one, TONE.setRGB(1, 1, 1));   // (always one to draw: so its shader is ready before the first wall breaks, warm.js)
    world.scene.add(this.mesh);
  }
  get triangles() { return this.list.reduce((n, s) => n + s.tris, 0); }
  clear() { for (const s of [...this.list]) this.drop(s); this.todo.length = this.groups.length = this.soon.length = 0; this.mesh.visible = false; }
  drop(s) { const i = this.list.indexOf(s); if (i < 0) return; this.list.splice(i, 1); this.mesh.setVisibleAt(s.id, false); this.ids.push(s.id); if (s.slot >= 0) this.free.push(s.slot); }
  // room for one more: whatever has lain longest makes way, first what nobody sees
  room(slot) { while (!this.ids.length || (slot && !this.free.length)) { const L = this.list.filter((s) => !slot || s.slot >= 0), old = L.find((s) => s.still && !this.seen(s)) || L.find((s) => s.still) || L[0]; if (!old) return false; this.drop(old); } return true; }
  seen(s) { return !this.sight || this.sight.intersectsSphere(this.ball.set(s.p, 2)); }
  // Pieces `cells` of block n come loose as one part (null: all of a block that was whole). v: how it flies, w: how it turns, pivot:
  // round which point. from: the part it broke off; like: one cut the same way before will do (a whole house falls: nobody sees it)
  make(h, n, cells, { v = [0, 0, 0], w = null, pivot = null, from = null, like = false } = {}) {
    const b = h.b[n], g = gridOf(b, h.m); if (cells && !g) return null; let id, slot = -1, c, e, tris;
    if (!cells) { const o = this.whole[b.k]; if (!this.room(false)) return null; ({ id, c, e } = o); tris = this.mesh.getGeometryRangeAt(id).vertexCount / 3; } else {
      ({ c, e } = bounds(cells.map((q) => g.cells[q]))); let out = g.all; for (const q of cells) out &= ~(1 << q); const m = like ? this.alike(h, n, out >>> 0, c) : build(h, n, out >>> 0, c); if (!m.p.length) return null; if (m.p.length > ROOM * 3) { if (cells.length < 2) return null; const [p, ...q] = lots(g, cells, cells.length / 2); for (const lot of [p, ...q]) this.make(h, n, lot, { v, w, pivot, from }); return null; }
      if (!this.room(true)) return null; id = slot = this.free.pop(); this.mesh.setGeometryAt(slot, geo(m.p, m.n, m.c)); tris = m.p.length / 9;
    }
    const s = { h, n, cells, id: this.ids.pop(), slot, c, e, tris, p: new THREE.Vector3(), q: new THREE.Quaternion(), v: new THREE.Vector3(...v), w: w ? w.clone() : new THREE.Vector3(), vol: 8 * e[0] * e[1] * e[2], t: 0, calm: 0, quiet: 0.15, still: false, hits: 0, lead: null };
    if (from) { s.q.copy(from.q); s.p.set(c[0] - from.c[0], c[1] - from.c[1], c[2] - from.c[2]).applyQuaternion(from.q); s.v.copy(from.v).add(A.crossVectors(from.w, s.p)).add(B.set(...v)); s.w.copy(from.w); if (w) s.w.add(w); s.p.add(from.p); s.quiet = 0.12; }
    else { const [X, Y, Z] = spot(h, b), [x, z] = quarter(b.s, c[0], c[2]), [wx, wz] = toWorld(h, X + x, Z + z); s.p.set(wx, h.y + Y + c[1], wz); s.q.setFromAxisAngle(UP, yawOf(h) + b.s * Math.PI / 2); if (pivot) s.v.add(A.crossVectors(s.w, B.copy(s.p).sub(pivot))); }
    // how unwilling it is to turn, as a box of weight 1
    const [x, y, z] = e; s.turn = [3 / (y * y + z * z), 3 / (x * x + z * z), 3 / (x * x + y * y)]; s.r = Math.sqrt(x * x + y * y + z * z);
    this.mesh.setGeometryIdAt(s.id, id); this.mesh.setVisibleAt(s.id, true); if (cells) TONE.setRGB(1, 1, 1); else TONE.setRGB(...tintOf(KINDS[b.k], h.m)); this.mesh.setColorAt(s.id, TONE); this.mesh.setMatrixAt(s.id, M.compose(s.p, s.q, ONE)); this.list.push(s); this.mesh.visible = true; return s;
  }
  alike(h, n, out, c) { const key = `${h.b[n].k} ${h.m} ${out}`; let m = this.cut.get(key); if (!m) { if (this.cut.size > 160) this.cut.clear(); this.cut.set(key, (m = build(h, n, out, c))); } return m; }
  // a house creaks and will soon fall: its parts are cut now, a little in each picture. list: [block, its pieces that will go]
  ready(h, list) { for (const [n, cells] of list) this.soon.push([h, n, cells]); }
  // A house leans over and sinks into itself: until it breaks up, its parts move together, round the foot of the side it falls to.
  // way: [x, z] which way; far: from the middle to that side
  topple(h, way, far) { const g = { t: 0, pivot: new THREE.Vector3(h.x + way[0] * far, h.y, h.z + way[1] * far), axis: new THREE.Vector3(way[1], 0, -way[0]).normalize(), lean: rnd(0.35, 0.75), sink: rnd(5.5, 7.5), q: new THREE.Quaternion(), w: 0, vy: 0, y: 0 }; this.groups.push(g); return g; }
  follow(s, g, until) { s.lead = { g, until, p: s.p.clone().sub(g.pivot), q: s.q.clone() }; }
  release(s) { const { g } = s.lead; s.w.copy(g.axis).multiplyScalar(g.w).add(A.set(rnd(-0.7, 0.7), rnd(-0.3, 0.3), rnd(-0.7, 0.7))); s.v.copy(g.axis).multiplyScalar(g.w).cross(B.copy(s.p).sub(g.pivot)); s.v.y += g.vy; s.lead = null; }
  // a push from a blast at (x, y, z), as wide as `reach`
  push(x, y, z, power, reach) { for (const s of this.list) { A.set(s.p.x - x, s.p.y - y + 0.4, s.p.z - z); const d = A.length(); if (d > reach || s.lead) continue; const k = power * (1 - d / reach) / Math.max(0.25, s.vol) ** 0.6; s.v.addScaledVector(A.normalize(), k); s.w.add(B.set(rnd(-1, 1), rnd(-0.5, 0.5), rnd(-1, 1)).multiplyScalar(k * 0.6)); s.still = false; s.calm = s.low = 0; } }
  // what lay on something that is gone falls on
  wake(h) { for (const s of this.list) if (Math.abs(s.p.x - h.x) < h.r + 2 && Math.abs(s.p.z - h.z) < h.r + 2) { s.still = false; s.calm = s.low = 0; } }
  gone(h) { for (const s of this.list.filter((q) => q.h === h || Math.hypot(q.p.x - h.x, q.p.z - h.z) < h.r + 1)) this.drop(s); this.todo = this.todo.filter((q) => q.h !== h); }
  update(dt, sight) {
    for (const t0 = performance.now(); this.soon.length && performance.now() - t0 < 0.8;) { const [h, n, cells] = this.soon.shift(), g = gridOf(h.b[n], h.m); if (!g) continue; let out = g.all; for (const q of cells) out &= ~(1 << q); this.alike(h, n, out >>> 0, bounds(cells.map((q) => g.cells[q])).c); }
    if (!this.list.length) { this.mesh.visible = false; return; } this.sight = sight; this.ball ??= new THREE.Sphere(); const { map } = this.world;
    for (const g of this.groups) { g.t += dt; g.w = g.lean * g.t; g.vy = -g.sink * g.t; g.y = -g.sink * g.t * g.t / 2; g.q.setFromAxisAngle(g.axis, g.lean * g.t * g.t / 2); } this.groups = this.groups.filter((g) => g.t < 4);
    const steps = Math.min(5, Math.max(1, Math.ceil(dt / STEP))), h = Math.min(dt, 0.05) / steps;
    for (const s of this.list) {
      if (s.still) { s.t += dt; continue; } s.t += dt;
      if (s.lead) { const { g, until, p, q } = s.lead; s.p.copy(p).applyQuaternion(g.q).add(g.pivot); s.p.y += g.y; s.q.multiplyQuaternions(g.q, q); if (g.t >= until || s.p.y - s.e[1] < s.h.y + 0.25) this.release(s); } else for (let k = 0; k < steps; k++) this.move(s, h, map);
      this.mesh.setMatrixAt(s.id, M.compose(s.p, s.q, ONE));
    }
    // breaking up, for at most 1.5 ms in each picture: when a house lands, dozens do
    for (const t0 = performance.now(); this.todo.length && performance.now() - t0 < 1.5;) { const s = this.todo.shift(); if (this.list.includes(s)) this.split(s); }
    // what has lain a long time goes when nobody looks, or far off
    if ((this.wait = (this.wait || 0) + dt) > 1) { this.wait = 0; const many = this.list.length > MOST * 0.6; for (const s of this.list.filter((q) => q.still && q.t > (many ? 20 : 60) && !this.seen(q)).slice(0, 12)) this.drop(s); }
  }
  move(s, h, map) {
    s.v.y -= G * h; s.p.addScaledVector(s.v, h); const wl = s.w.length(); if (wl > 9) s.w.multiplyScalar(9 / wl); if (wl > 1e-4) s.q.premultiply(Q.setFromAxisAngle(A.copy(s.w).normalize(), Math.min(wl, 9) * h)).normalize(); s.quiet -= h;
    const [ex, ey, ez] = s.e, [i1, i2, i3] = s.turn; let deep = 0, hard = 0, hx = 0, hy = 0, hz = 0, on = 0; if (s.p.y - s.r > (s.top ?? s.h.y + s.h.top + 1)) return;
    const reach = 0.1 + Math.max(0, -s.v.y) * h * 2;   // (no further up than it can have sunk in, or what breaks off under a roof is lifted onto it)
    for (let k = 0; k < 8; k++) {
      R.set(k & 1 ? ex : -ex, k & 2 ? ey : -ey, k & 4 ? ez : -ez).applyQuaternion(s.q); const x = s.p.x + R.x, y = s.p.y + R.y, z = s.p.z + R.z; if (y > s.p.y + 0.02 && s.e[1] > 0.2) continue; const ground = topAt(map, x, z, y + reach, heightAt(map, x, z)), d = ground - y; if (d <= 0) continue; on++; deep = Math.max(deep, d);
      V.crossVectors(s.w, R).add(s.v); if (V.y < 0) { if (V.y < hard) { hard = V.y; hx = x; hy = ground; hz = z; }
        // straight up: no bounce to speak of. Then what holds it from sliding
        let j = -(1 + (V.y < -6 ? 0.08 : 0)) * V.y / this.soft(s, R, 0, 1, 0, i1, i2, i3); this.kick(s, R, 0, j, 0, i1, i2, i3); const vt = Math.sqrt(V.x * V.x + V.z * V.z); if (vt > 0.01) { const tx = V.x / vt, tz = V.z / vt, f = Math.min(0.75 * j, vt / this.soft(s, R, tx, 0, tz, i1, i2, i3)); this.kick(s, R, -tx * f, 0, -tz * f, i1, i2, i3); }
      }
    }
    if (!on) { if (s.v.lengthSq() > 0.5) s.calm = 0; return; } s.p.y += Math.max(0, deep - 0.015) * 0.35;
    // (what has touched the ground for two seconds settles: its corners would take turns for ever. Before that nothing slows it, it has to tip over)
    const old = Math.max(0, (s.low = (s.low || 0) + h) - 2), slack = 1 + old * 3; s.w.multiplyScalar(Math.max(0, 1 - (1.2 + old * 4) * h)); if (old) { s.v.x *= Math.max(0, 1 - old * 4 * h); s.v.z *= Math.max(0, 1 - old * 4 * h); }
    if (hard < -2.2 && s.quiet <= 0) { s.quiet = 0.22; const speed = -hard; s.hits++; this.on.land(s, hx, hy, hz, s.vol * speed); if (speed > 3.6 && (!s.cells ? !!gridOf(s.h.b[s.n], s.h.m) : s.cells.length > 5) && !s.split) { s.split = true; this.todo.push(s); } }
    if ((s.v.lengthSq() < 0.09 * slack && s.w.lengthSq() < 0.12 * slack) || (old > 2 && deep < 0.1)) { if ((s.calm += h) > 0.3) { s.still = true; s.v.set(0, 0, 0); s.w.set(0, 0, 0); } } else s.calm = Math.max(0, s.calm - h * 2);
  }
  // how much a push at R along (x, y, z) moves that point: 1 / weight, and what it turns
  soft(s, r, x, y, z, i1, i2, i3) { I.set(r.y * z - r.z * y, r.z * x - r.x * z, r.x * y - r.y * x); this.inert(s, I, i1, i2, i3); return 1 + x * (I.y * r.z - I.z * r.y) + y * (I.z * r.x - I.x * r.z) + z * (I.x * r.y - I.y * r.x); }
  kick(s, r, x, y, z, i1, i2, i3) { s.v.x += x; s.v.y += y; s.v.z += z; I.set(r.y * z - r.z * y, r.z * x - r.x * z, r.x * y - r.y * x); this.inert(s, I, i1, i2, i3); s.w.add(I); }
  inert(s, v, i1, i2, i3) { v.applyQuaternion(Q.copy(s.q).conjugate()); v.set(v.x * i1, v.y * i2, v.z * i3).applyQuaternion(s.q); }
  // it struck hard: two to four jagged parts instead of one
  split(s) {
    const b = s.h.b[s.n], g = gridOf(b, s.h.m), cells = s.cells || g.cells.map((p, c) => (p ? c : -1)).filter((c) => c >= 0), n = cells.length > 14 ? (Math.random() < 0.6 ? 3 : 4) : 2; if (cells.length < 4) return;
    // the breaks run across it: every piece goes to the nearest of a few points
    const at = cells.map((c) => { const p = g.cells[c]; return [(p.x0 + p.x1) / 2, (p.b0 + p.t0 + p.b1 + p.t1) / 4, (p.z0 + p.z1) / 2]; }), seeds = [at[Math.floor(Math.random() * at.length)]]; while (seeds.length < n) { let best = null, far = -1; for (let i = 0; i < 6; i++) { const p = at[Math.floor(Math.random() * at.length)], d = Math.min(...seeds.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]))); if (d > far) { far = d; best = p; } } seeds.push(best); }
    const sets = seeds.map(() => []); cells.forEach((c, i) => { let k = 0, d = 99; seeds.forEach((q, e) => { const l = Math.hypot(at[i][0] - q[0], at[i][1] - q[1], at[i][2] - q[2]); if (l < d) { d = l; k = e; } }); sets[k].push(c); });
    const some = sets.filter((q) => q.length); if (some.length < 2) return; this.on.broke(s); for (const set of some) { const o = this.make(s.h, s.n, set, { from: s, v: [rnd(-0.6, 0.6), rnd(0, 0.5), rnd(-0.6, 0.6)], w: V.set(rnd(-0.8, 0.8), rnd(-0.4, 0.4), rnd(-0.8, 0.8)).clone() }); if (o) o.split = set.length < 8; } this.drop(s);
  }
}
export const solid = (g, m) => { const l = []; for (let c = 0; c < g.n; c++) if (bit(m, c) && !bit(g.none, c)) l.push(c); return l; }, count = bits;
