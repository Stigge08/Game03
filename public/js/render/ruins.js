// A house breaking, as it is seen and heard: large parts that tip and fall with their weight (slabs.js), the lumps between
// them, the dust, and what is left of the marks on the wall. What breaks is told by the server (server/ruins.js); this only shows
// it. The lumps are one mesh drawn many times, moved by a few sums of their own.
import * as THREE from 'three';
import { GONE, K, KINDS, M, gridOf, kindOf, outOf, partTop, piecesOf, placed, toHouse, toWorld, topAt, yawOf } from '/shared/houses.js';
import { heightAt } from '/shared/terrain.js';
import { lit } from './light.js';
import { FILMS } from './films.js';
import { Q } from './quality.js';
import { GREY, tintOf } from './houses.js';
import { Slabs, lots, solid } from './slabs.js';

const MOST = 340, FAR = 320, SMALL = new Set(['eaves', 'ridge', 'rail', 'rail_end']), rnd = (a, b) => a + Math.random() * (b - a), DUST = [0.44, 0.41, 0.36], q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), m1 = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1), C = new THREE.Color();
// a block of masonry that broke off: a box whose corners are not where they should be
function lump() {
  const g = new THREE.BoxGeometry(1, 1, 1, 2, 2, 1).toNonIndexed(), P = g.attributes.position, off = new Map(); let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 0.3;
  for (let i = 0; i < P.count; i++) { const k = `${P.getX(i)},${P.getY(i)},${P.getZ(i)}`; if (!off.has(k)) off.set(k, [r(), r(), r() * 0.5]); const o = off.get(k); P.setXYZ(i, P.getX(i) + o[0], P.getY(i) + o[1], P.getZ(i) + o[2]); } g.deleteAttribute('uv'); g.computeVertexNormals(); return g;
}
export class Ruins {
  constructor(world) {
    this.world = world; this.list = []; this.waits = []; this.jolt = 0; this.heard = 0; this.mesh = new THREE.InstancedMesh(lump(), lit(new THREE.MeshStandardMaterial({ roughness: 0.95 }), { fine: true, tag: 'lump' }), MOST); this.mesh.setColorAt(0, C.set(1, 1, 1)); this.mesh.count = 0; this.mesh.visible = false; this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true; world.scene.add(this.mesh);
    this.slabs = new Slabs(world, world.houses.kinds, world.houses.mat, { land: (...a) => this.landed(...a), broke: (q) => this.shatter(q) }); this.sight = new THREE.Frustum(); this.view = new THREE.Matrix4(); this.eye = new THREE.Vector3();
  }
  clear() { this.list.length = this.waits.length = 0; this.mesh.count = 0; this.mesh.visible = false; this.slabs.clear(); }
  // the map's houses are there: the shapes their ground walls fall in are cut beforehand, a little in each picture, so the first
  // house that falls costs no more than the next
  first() { const done = new Set(); for (const h of this.world.map.houses?.list || []) { const soon = []; h.b.forEach((b, n) => { const g = b.f === 0 && kindOf(b) !== 'floor' && gridOf(b, h.m), key = b.k * 4 + h.m; if (!g || done.has(key)) return; done.add(key); const cells = solid(g, (g.low & ~g.none) >>> 0); if (cells.length) soon.push([n, cells]); }); this.slabs.ready(h, soon); } }
  // o: what the server told (net.js, onBroke)
  broke(o, eye, sound) {
    const { h, why, list, was } = o, { map } = this.world, F = this.world.fight, S = this.slabs, far = Math.hypot(h.x - eye.x, h.y - eye.y, h.z - eye.z), here = Math.hypot(o.x - eye.x, o.y - eye.y, o.z - eye.z); this.sound = sound; this.eye.copy(eye);
    if (why === 4) { this.unmark(h, null); S.gone(h); this.list = this.list.filter((q) => { const [x, z] = toHouse(h, q.x, q.z); return Math.abs(x) > h.hx + 4 || Math.abs(z) > h.hz + 4; }); return; }   // (its pieces are back in the walls)
    if (why === 3) { const soon = []; h.b.forEach((b, n) => { const g = b.st !== GONE && gridOf(b, h.m); if (!g || (b.f === 0 && kindOf(b) === 'floor')) return; const now = outOf(g, b.st, b.m), cells = solid(g, (b.f ? g.all : outOf(g, GONE, b.m)) & ~now); if (cells.length && !(now === g.none && cells.length === g.solid)) soon.push([n, cells]); }); if (far < 110) S.ready(h, soon);
      sound?.creak(h.x, h.y + 3, h.z, far); if (far < FAR && F) for (let i = 0; i < 10; i++) { const [x, z] = toWorld(h, rnd(-0.5, 0.5) * h.w * M.cell, rnd(-0.5, 0.5) * h.d * M.cell); this.puff(F, eye, x, h.y + rnd(1.5, h.n * M.storey), z, 0.35, 0.9, rnd(1, 2), 0.4, i * 0.06); } return; }
    // what was there and is there no more: [number, block, its pieces that went, or null for all of it, was it whole?]
    const lost = [], marks = []; list.forEach(([n, st, m], k) => {
      const b = h.b[n], [old, before] = was[k] || [], g = b && gridOf(b, h.m); if (!b || (b.f === 0 && kindOf(b) === 'floor')) return; if (!g) { if (st === GONE && old !== GONE) { lost.push([n, b, null, true]); for (const p of piecesOf(h, b, 0)) marks.push([b, p, []]); } return; }
      const now = outOf(g, st, m), then = outOf(g, old, before), cells = solid(g, (now & ~then) >>> 0); if (!cells.length) return; for (const c of cells) marks.push([b, placed(h, b, g.cells[c]), []]); lost.push([n, b, cells, then === g.none && cells.length === g.solid]);
    });
    if (!lost.length) return; this.unmark(h, marks); S.wake(h); for (const q of this.list) if (Math.abs(q.x - h.x) < h.r && Math.abs(q.z - h.z) < h.r) q.still = false; if (far > FAR) return;   // (what lay on it falls with it)
    const n = lost.reduce((a, [, , c]) => a + (c ? c.length : 6), 0), near = far < 110 && Q.effects > 0.3;
    if (why === 2) this.fall(o, lost, eye, near); else if (why === 1) this.part(h, lost, n, near); else this.hole(o, lost, n, near, why === 5);
    if (why === 0) sound?.breaks(o.x, o.y, o.z, Math.min(1.6, n / 16), here); else if (why === 5) sound?.crumble(o.x, o.y, o.z, 0.35, here); else if (why === 2) sound?.crumble(h.x, h.y + 2, h.z, 3, far);
  }
  // Something struck it at o: what stood right there is lumps, the rest flies off in parts, away from the blast. One is to see
  // the wall break before the dust comes
  hole(o, lost, n, near, shots) {
    const { h } = o, F = this.world.fight, away = (x, y, z, k) => { const d = [x - o.x, y - o.y, z - o.z], l = Math.hypot(...d) || 1, s = k / (0.55 + l); return [d[0] / l * s + rnd(-0.6, 0.6), d[1] / l * s * 0.6 + rnd(0.2, 1.4), d[2] / l * s + rnd(-0.6, 0.6)]; }, size = Math.max(5, n / 8);
    for (const [k, b, cells] of lost) {
      if (!cells) { const p = piecesOf(h, b, 0)[0]; if (!p) continue; const [x, z] = toWorld(h, (p.x0 + p.x1) / 2, (p.z0 + p.z1) / 2); if (near && !SMALL.has(KINDS[b.k])) this.slabs.make(h, k, null, { v: away(x, h.y + (p.b0 + p.t0) / 2, z, 5), w: v1.set(rnd(-1, 1), rnd(-0.5, 0.5), rnd(-1, 1)).clone() }); else this.lumps(h, b, piecesOf(h, b, 0), 0.6, (...q) => away(...q, 6)); continue; }
      const g = gridOf(b, h.m), at = (c) => { const p = placed(h, b, g.cells[c]), [x, z] = toWorld(h, (p.x0 + p.x1) / 2, (p.z0 + p.z1) / 2); return [x, h.y + (p.b0 + p.t0 + p.b1 + p.t1) / 4, z]; }, dust = [], big = []; for (const c of cells) { const p = at(c); (!shots && Math.hypot(p[0] - o.x, p[1] - o.y, p[2] - o.z) < 0.62 ? dust : big).push(c); }
      if (dust.length || !near) this.lumps(h, b, (near ? dust : cells).map((c) => placed(h, b, g.cells[c])), 0.26, (...q) => away(...q, 8)); if (!near) continue;
      for (const lot of lots(g, big, size)) { const p = lot.map(at).reduce((a, q) => a.map((v, i) => v + q[i] / lot.length), [0, 0, 0]), v = shots ? [rnd(-0.4, 0.4), 0, rnd(-0.4, 0.4)] : away(...p, 7.5 / Math.sqrt(Math.max(1, lot.length / 2.5))); this.slabs.make(h, k, lot, { v, w: v1.set(rnd(-1, 1), rnd(-0.6, 0.6), rnd(-1, 1)).multiplyScalar(shots ? 1.2 : 0.7 + Math.hypot(...v) * 0.3).clone() }); if (!shots && Math.random() < 0.6) this.lumps(h, b, [placed(h, b, g.cells[lot[0]])], 0.22, (...q) => away(...q, 6), 3); }
    }
    if (!F) return; const burst = Math.min(9, 3 + n / 6), D = (x, y, z) => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
    for (let i = 0; i < burst; i++) { const d = D(rnd(-1, 1), rnd(-0.4, 0.8), rnd(-1, 1)), v = shots ? 1 : rnd(5, 11); this.puff(F, this.eye, o.x + d[0] * 0.4, o.y + d[1] * 0.4, o.z + d[2] * 0.4, 0.22, rnd(1, 1.8), rnd(0.35, 0.7), 0.5, 0, d.map((q) => q * v)); }   // short and hard...
    if (!shots) for (let i = 0; i < Math.min(6, 2 + n / 9); i++) this.puff(F, this.eye, o.x + rnd(-0.9, 0.9), o.y + rnd(-0.8, 0.6), o.z + rnd(-0.9, 0.9), 0.7, rnd(1.4, 2.3), rnd(2.4, 4.4), 0.6, rnd(0.3, 0.7), [rnd(-0.7, 0.7), rnd(-0.1, 0.5), rnd(-0.7, 0.7)]);   // ...and then the cloud
  }
  // a part that nothing holds: it tips over its lower edge, all of it together, slowly at first
  part(h, lost, n, near) {
    let x = 0, y = 1e9, z = 0, all = 0; const wall = new Map(); for (const [, b, cells] of lost) { const g = gridOf(b, h.m), P = cells ? cells.map((c) => placed(h, b, g.cells[c])) : piecesOf(h, b, 0); for (const p of P) { x += (p.x0 + p.x1) / 2; z += (p.z0 + p.z1) / 2; y = Math.min(y, p.b0, p.b1); all++; } const k = kindOf(b); if (k === 'wall' || k === 'inner' || k === 'band' || k === 'gable') wall.set(b.s, (wall.get(b.s) || 0) + P.length); }
    if (!all) return; const [px, pz] = toWorld(h, x / all, z / all), side = [...wall].sort((p, q) => q[1] - p[1])[0]?.[0], a = Math.random() * 6.28, [ox, oz] = side === undefined ? [Math.cos(a), Math.sin(a)] : [[0, 1], [1, 0], [0, -1], [-1, 0]][side].map((v) => v * (Math.random() < 0.68 ? 1 : -1)), [wx, wz] = toWorld({ ...h, x: 0, z: 0 }, ox, oz), spin = side === undefined ? rnd(0.3, 0.9) : rnd(0.55, 1.1), w = v1.set(wz, rnd(-0.15, 0.15), -wx).multiplyScalar(spin).clone(), d = Math.hypot(px - this.eye.x, h.y + y - this.eye.y, pz - this.eye.z), pivot = new THREE.Vector3(px, h.y + y, pz);
    for (const [k, b, cells, whole] of lost) { if (!near || SMALL.has(KINDS[b.k])) { this.lumps(h, b, cells ? cells.map((c) => placed(h, b, gridOf(b, h.m).cells[c])) : piecesOf(h, b, 0), 0.5, () => [rnd(-0.4, 0.4), 0, rnd(-0.4, 0.4)], 6); continue; } this.slabs.make(h, k, whole ? null : cells, { w, pivot }); if (cells && n > 3 && Math.random() < 0.5) this.lumps(h, b, [placed(h, b, gridOf(b, h.m).cells[cells[0]])], 0.2, () => [rnd(-0.5, 0.5), 0, rnd(-0.5, 0.5)], 3); }
    if (n > 4) this.sound?.breaks(px, h.y + y, pz, Math.min(0.5, n / 40), d);   // (it tears off; the heavy sound comes when it lands)
    const F = this.world.fight; if (F) for (let i = 0; i < Math.min(3, 1 + n / 10); i++) this.puff(F, this.eye, px + rnd(-0.6, 0.6), h.y + y + rnd(0, 0.8), pz + rnd(-0.6, 0.6), 0.25, rnd(0.6, 1.1), rnd(0.8, 1.6), 0.4, rnd(0, 0.15));   // (it trickles where it tore off)
  }
  // The whole house: the ground storey gives way, and what is over it leans to the weaker side and sinks into itself, still in one
  // piece, until it breaks up part by part
  fall(o, lost, eye, near) {
    const { h } = o, was0 = (n) => { const k = o.list.findIndex((q) => q[0] === n); return !o.was[k]?.[0]; }, F = this.world.fight, S = this.slabs, dx = o.x - h.x, dz = o.z - h.z, l = Math.hypot(dx, dz), a = Math.random() * 6.28, way = l > 0.2 ? [dx / l, dz / l] : [Math.cos(a), Math.sin(a)], g = S.topple(h, way, Math.min(h.w, h.d) * M.cell / 2 * 0.8), room = near ? 205 : 60; let k = 0;
    const big = lost.filter(([, b]) => !SMALL.has(KINDS[b.k])), keep = Math.min(1, room / big.length); for (const [n, b, cells, whole] of lost) {
      const small = SMALL.has(KINDS[b.k]) || ((b.k === K.corner || b.k === K.band) && Math.random() > keep * 0.8), P = () => (cells ? cells.map((c) => placed(h, b, gridOf(b, h.m).cells[c])) : piecesOf(h, b, 0));
      if (small || k >= room) { this.lumps(h, b, P(), 0.8, () => [way[0] * rnd(0, 1.5), rnd(-2, 0), way[1] * rnd(0, 1.5)], b.f ? 1 : 2); continue; }
      // (what falls of a ground storey's wall is all but its lowest row, near enough: walls of one kind are cut once, and beforehand)
      const g0 = b.f === 0 && cells && !whole && was0(n) && gridOf(b, h.m), plain = g0 && solid(g0, (g0.low & ~g0.none) >>> 0), some = plain && cells.length > plain.length * 0.55 ? plain : cells;
      const s = S.make(h, n, whole ? null : some, b.f === 0 ? { like: true, w: v1.set(way[1], 0, -way[0]).multiplyScalar(rnd(0.6, 1.6)).clone(), v: [way[0] * rnd(0, 1.2), 0, way[1] * rnd(0, 1.2)] } : { like: true }); if (!s) continue; k++;
      if (b.f > 0) { const lean = (s.p.x - h.x) * way[0] + (s.p.z - h.z) * way[1]; S.follow(s, g, Math.max(0.12, 0.5 + rnd(-0.15, 0.55) - lean * 0.03 + (s.p.y - h.y) * 0.05)); }
    }
    if (!F) return; const X0 = h.w * M.cell / 2, Z0 = h.d * M.cell / 2; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2 + rnd(-0.2, 0.2), u = Math.cos(a), w = Math.sin(a), [x, z] = toWorld(h, u * X0 * 0.8, w * Z0 * 0.8), [px, pz] = toWorld({ ...h, x: 0, z: 0 }, u, w); this.puff(F, eye, x, h.y + rnd(0.3, 1.2), z, 1.2, rnd(3, 4.6), rnd(4, 7), 0.9, rnd(0.55, 1.2), [px * rnd(4, 9), rnd(0.4, 1.6), pz * rnd(4, 9)]); }
    // and the great cloud when all of it lands: driven out along the ground, then up
    if (FILMS.ready) for (const [k, wait] of [[1.5, 0.75], [1.15, 1.15]]) F.bit({ film: 'dust_ring', x: h.x + way[0] * 2, y: h.y - 0.4, z: h.z + way[1] * 2, vx: way[0], vy: 0, vz: way[1], wait, wind: F.wind(), drag: 0.6, size: Math.max(X0, Z0) * k, life: FILMS.of.dust_ring.duration, fade: 0.8, a: 0.95, c: DUST, tall: (Math.random() < 0.5 ? 1 : -1) * 1.15 });
    for (let i = 0; i < 16; i++) { const [x, z] = toWorld(h, rnd(-1, 1) * X0, rnd(-1, 1) * Z0); this.puff(F, eye, x + way[0], h.y + rnd(0.5, 2.6), z + way[1], 1.4, rnd(2.6, 4.4), rnd(3.5, 6.5), 0.85, rnd(0.8, 1.5), [rnd(-1.6, 1.6), rnd(0.5, 1.9), rnd(-1.6, 1.6)]); }
    for (let i = 0; i < 10; i++) { const a = Math.random() * 6.28, [x, z] = toWorld(h, Math.cos(a) * X0, Math.sin(a) * Z0); this.puff(F, eye, x, h.y + rnd(0.2, 1), z, 0.35, rnd(1.2, 2), rnd(0.5, 0.9), 0.55, rnd(0, 0.15), [(x - h.x) * rnd(0.8, 1.6), rnd(0, 1.5), (z - h.z) * rnd(0.8, 1.6)]); }
  }
  // a heavy part struck the ground: heard, felt, and dust driven out from under it
  landed(s, x, y, z, force) {
    const { eye } = this, d = Math.hypot(x - eye.x, y - eye.y, z - eye.z), F = this.world.fight, now = performance.now(); if (force < 0.4) return; if (now - this.heard > 55 || force > this.last * 1.6) { this.heard = now; this.last = force; this.sound?.slam(x, y, z, force, d); }
    this.jolt = Math.min(0.8, this.jolt + force * 0.12 / (1 + (d / 13) ** 2)); if (!F || d > 160) return; const n = Math.min(9, 2 + Math.floor(force / 1.3)), r = Math.max(s.e[0], s.e[2]) * 0.8;
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, u = Math.cos(a), w = Math.sin(a); this.puff(F, eye, x + u * r * 0.4, y + 0.15, z + w * r * 0.4, 0.3, rnd(1, 1.9), rnd(0.8, 1.7), 0.75, 0, [u * rnd(2.5, 6), rnd(0.2, 1), w * rnd(2.5, 6)]); }
    if (force > 3) this.puff(F, eye, x, y + 0.4, z, 0.7, rnd(1.6, 2.6), rnd(2.2, 4), 0.55, 0.12, [rnd(-0.6, 0.6), rnd(0.2, 0.6), rnd(-0.6, 0.6)]);
  }
  // it broke in two or more: crumbs from the breaks
  shatter(s) { const b = s.h.b[s.n], n = s.vol > 0.8 ? 7 : 4, k = tintOf(KINDS[b.k], s.h.m).map((v) => v * (GREY[KINDS[b.k]] ?? 0.56)); for (let i = 0; i < n; i++) { v1.set(rnd(-1, 1) * s.e[0], rnd(-1, 1) * s.e[1], rnd(-1, 1) * s.e[2]).applyQuaternion(s.q).add(s.p); const e = rnd(0.12, 0.32); this.add(v1.x, v1.y, v1.z, [rnd(-2.2, 2.2), rnd(0.3, 2.2), rnd(-2.2, 2.2)], s.q.clone(), [e * rnd(0.8, 1.6), e * rnd(0.6, 1), e], k, 0); } }
  // Lumps out of the parts P (in the house's frame), about `size` large, at most `most` of them. v(x, y, z): how each of them flies
  lumps(h, b, P, size, v, most = 40, wait = 0) {
    const out = []; for (const p of P) {
      const n = Math.max(1, Math.round((p.x1 - p.x0) / size)), m = Math.max(1, Math.round((p.z1 - p.z0) / size)), t0 = Math.min(p.t0, p.t1), low = p.axis ? t0 - (p.t0 - p.b0) : p.b0, l = p.axis ? 1 : Math.max(1, Math.round((p.t0 - low) / size)), sx = (p.x1 - p.x0) / n, sz = (p.z1 - p.z0) / m, thick = p.axis ? Math.max(0.12, Math.min(0.3, p.t0 - p.b0)) : (p.t0 - low) / l;
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) for (let k = 0; k < l; k++) { const x = p.x0 + (i + 0.5) * sx, z = p.z0 + (j + 0.5) * sz, y = p.axis ? partTop(p, x, z) - thick / 2 : low + (k + 0.5) * thick; out.push([x, y, z, sx, thick, sz, p.axis ? Math.atan2(p.t1 - p.t0, p.axis === 'x' ? p.x1 - p.x0 : p.z1 - p.z0) : 0, p.axis]); } }
    const keep = most * Math.min(1, Q.effects) / out.length, yaw = q1.setFromAxisAngle(UP, yawOf(h)).clone(), tone = tintOf(KINDS[b.k], h.m).map((c) => c * (GREY[KINDS[b.k]] ?? 0.56));
    for (const [x, y, z, sx, sy, sz, tilt, axis] of out) { if (Math.random() > keep) continue; const [wx, wz] = toWorld(h, x, z), q = yaw.clone(); if (tilt) q.multiply(q2.setFromAxisAngle(axis === 'x' ? Z : X, axis === 'x' ? tilt : -tilt)); this.add(wx, h.y + y, wz, v(wx, h.y + y, wz), q, [sx * rnd(0.6, 1), sy * rnd(0.6, 1), sz * rnd(0.7, 1)], tone, wait); }
  }
  add(x, y, z, [vx, vy, vz], q, s, c, wait) {
    if (this.list.length >= MOST) { const i = this.list.findIndex((o) => o.still && !this.seen(o)); this.list.splice(i < 0 ? 0 : i, 1); } const k = rnd(0.75, 1.05), speed = Math.hypot(vx, vy, vz); this.list.push({ x, y, z, vx, vy, vz, q, w: v1.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize().clone(), spin: rnd(0.5, 2) + speed * 0.8, s, c: c.map((v) => v * k), t: 0, wait, still: false });
  }
  seen(o) { return this.sight.containsPoint(v2.set(o.x, o.y, o.z)); }
  // a blast near by throws what lies there (blast.js)
  push(x, y, z, power, reach) { this.slabs.push(x, y, z, power, reach); for (const o of this.list) { const dx = o.x - x, dy = o.y - y + 0.3, dz = o.z - z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1; if (d > reach || o.t < 0.05) continue; const k = power * 1.6 * (1 - d / reach) / d; o.vx += dx * k; o.vy += dy * k + power * 0.3 * (1 - d / reach); o.vz += dz * k; o.spin = 3 + power * 0.5; o.still = false; o.k = 0; } }
  puff(F, eye, x, y, z, size, grow, life, a, wait = 0, v = [0, 0, 0]) { const d = Math.hypot(x - eye.x, y - eye.y, z - eye.z); if (d < 2.5) return; const g = rnd(0.85, 1.1); F.bit({ x, y, z, vx: v[0], vy: v[1], vz: v[2], wait, wind: F.wind(), life, size, grow, c: DUST.map((q) => q * g), a: a * Math.min(1, 0.35 + d / 14), thick: 1, drag: 2.2 }); }
  // the marks of bullets go with the wall they were in (lost: what is gone; null: all of the house's)
  unmark(h, lost) {
    const F = this.world.fight, H = F?.holes; if (!H?.count) return; let any = false;
    for (let i = 0; i < H.count; i++) { H.getMatrixAt(i, m1); const e = m1.elements; if (!e[0] && !e[5] && !e[10] && !e[1]) continue; const [x, z] = toHouse(h, e[12], e[14]), y = e[13] - h.y; if (Math.abs(x) > h.hx || Math.abs(z) > h.hz) continue; if (lost && !lost.some(([, p, left]) => x > p.x0 - 0.05 && x < p.x1 + 0.05 && z > p.z0 - 0.05 && z < p.z1 + 0.05 && y > Math.min(p.b0, p.b1) - 0.05 && y < Math.max(p.t0, p.t1) + 0.05 && !left.some((q) => x > q.x0 - 0.05 && x < q.x1 + 0.05 && z > q.z0 - 0.05 && z < q.z1 + 0.05 && y > q.b0 - 0.05 && y < q.t0 + 0.05))) continue; H.setMatrixAt(i, m1.makeScale(0, 0, 0)); any = true; }
    if (any) H.instanceMatrix.needsUpdate = true;
  }
  update(dt, camera) {
    // what the server told since the last picture; a house that falls has a picture of its own
    for (let n = 0; this.waits.length && (!n || this.waits[0].why !== 2) && n < 6; n++) { const o = this.waits.shift(), big = o.why === 2; this.world.houses.change(o.h); this.broke(o, camera.position, this.world.sound); if (big) break; }
    this.eye.copy(camera.position); this.sight.setFromProjectionMatrix(this.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); this.slabs.update(dt, this.sight);
    if (!this.list.length) { if (this.mesh.visible) { this.mesh.count = 0; this.mesh.visible = false; } return; } const { map } = this.world; let n = 0; dt = Math.min(dt, 0.05);
    // (what has lain there goes when nobody looks, or far off, never before one's eyes)
    this.list = this.list.filter((o) => (o.t += dt) < 25 || !o.still || (this.seen(o) && Math.hypot(o.x - this.eye.x, o.z - this.eye.z) < 90)); for (const o of this.list) {
      if (o.t > o.wait && !o.still) {
        o.vy -= 9.81 * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; o.q.premultiply(q2.setFromAxisAngle(o.w, o.spin * dt)); const r = Math.min(o.s[0], o.s[1], o.s[2]) * 0.4;
        if (o.vy < 0) { const g = topAt(map, o.x, o.z, o.y + 0.1 - o.vy * dt * 1.5, heightAt(map, o.x, o.z)) + r; if (o.y < g) { o.y = g; const hard = o.vy, slide = Math.hypot(o.vx, o.vz); if (hard < -2.2) { o.vy = hard * -0.2; o.vx *= 0.55; o.vz *= 0.55; o.spin *= 0.6; } else if (slide > 0.5) { const k = Math.max(0, 1 - 6.5 * dt / slide); o.vy = 0; o.vx *= k; o.vz *= k; o.spin = slide * 1.5; } else { o.still = true; o.k = 0; this.flat(o); } } }
      }
      if (o.still && !(o.k >= 1)) { o.k = Math.min(1, (o.k || 0) + dt * 7); o.q.slerp(o.to, o.k); }
      this.mesh.setMatrixAt(n, m1.compose(v1.set(o.x, o.y, o.z), o.q, v2.set(...o.s))); this.mesh.setColorAt(n++, C.setRGB(...o.c));
    }
    const { instanceMatrix: A, instanceColor: B } = this.mesh; this.mesh.count = n; this.mesh.visible = n > 0; for (const [b, k] of [[A, 16], [B, 3]]) { b.clearUpdateRanges(); b.addUpdateRange(0, n * k); b.needsUpdate = true; }
  }
  // it comes to rest on its broadest side, nearly
  flat(o) { const k = o.s.indexOf(Math.min(...o.s)), a = v1.set(k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0).applyQuaternion(o.q); v2.set(rnd(-0.25, 0.25), a.y < 0 ? -1 : 1, rnd(-0.25, 0.25)).normalize(); o.to = q2.setFromUnitVectors(a, v2).multiply(o.q).clone(); }
}
