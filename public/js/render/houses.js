// The houses of a map (shared/houses.js), drawn from the same blocks as they are walked on: every kind of block is one
// draw call, however many there are. Grey boxes until the workbench's models are here: they take the place of `shapeOf`,
// kind by kind. Which blocks the chip gets changes only when other houses come into view.
import * as THREE from 'three';
import { GONE, KINDS, KIT, M, houseHit, spot, yawOf } from '/shared/houses.js';
import { CELL } from '/shared/terrain.js';
import { lit } from './light.js';

const GREY = { roof: 0.2, eaves: 0.2, ridge: 0.17, floor: 0.34, floor_open: 0.34, floor_landing: 0.34, stairs: 0.4, rail: 0.26, rail_end: 0.26, band: 0.44, corner: 0.5, base: 0.27, base_corner: 0.27, doorstep: 0.3, gatestep: 0.3, inner_wall: 0.6, inner_door: 0.6 };
const INSIDE = 0.55;   // how much light is left on what looks into a room (a stand-in: real rooms get it from the models' own shading)
const EDGE = new Set(['wall', 'window', 'door', 'gate', 'band', 'corner', 'gable_l', 'gable_r', 'gable_fill', 'base', 'base_corner']);
// one block as a mesh: its parts, flat sides, each corner coloured by which way its side looks
function shapeOf(name) {
  const P = [], N = [], C = [], c = GREY[name] ?? 0.56, high = KIT[name].high;
  for (const p of KIT[name].parts) {
    if (p.solid) continue; const X = p.axis === 'x', low = (x, z) => ((X ? x === p.x0 : z === p.z0) ? p.b0 : p.b1), top = (x, z) => ((X ? x === p.x0 : z === p.z0) ? p.t0 : p.t1), { x0, x1, z0, z1 } = p, lo = (x, z) => [x, low(x, z), z], hi = (x, z) => [x, top(x, z), z];
    for (const [a, b, d, e] of [[lo(x0, z1), lo(x1, z1), hi(x1, z1), hi(x0, z1)], [lo(x1, z0), lo(x0, z0), hi(x0, z0), hi(x1, z0)], [lo(x1, z1), lo(x1, z0), hi(x1, z0), hi(x1, z1)], [lo(x0, z0), lo(x0, z1), hi(x0, z1), hi(x0, z0)], [hi(x0, z1), hi(x1, z1), hi(x1, z0), hi(x0, z0)], [lo(x0, z0), lo(x1, z0), lo(x1, z1), lo(x0, z1)]]) {
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [e[0] - a[0], e[1] - a[1], e[2] - a[2]], w = u.some((q) => q) && v.some((q) => q) ? v : [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n); if (l < 1e-6) continue;
      const m = n.map((q) => q / l), dark = EDGE.has(name) ? m[2] < -0.5 : /^inner|^stairs|^rail/.test(name) || (/^floor/.test(name) ? true : /^roof/.test(name) && m[1] < 0) ? true : false, k = c * (dark ? INSIDE : 1); for (const q of [a, b, d, a, d, e]) { P.push(...q); N.push(...m); C.push(k, k * 0.985, k * 0.96); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.userData.high = high; return g;
}
const O = new THREE.Object3D(), UP = new THREE.Vector3(0, 1, 0), M1 = new THREE.Matrix4(), M2 = new THREE.Matrix4(), ball = new THREE.Sphere(), sight = new THREE.Frustum(), PV = new THREE.Matrix4(), EMPTY = new Set();
export class Houses {
  constructor(scene) {
    this.group = new THREE.Group(); this.group.visible = false; scene.add(this.group); this.list = []; this.key = ''; this.cut = EMPTY; this.drawn = 0; this.triangles = 0;
    this.mat = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }), { fine: true, tag: 'house' }); this.kinds = KINDS.map((name) => ({ shape: shapeOf(name), mesh: null, room: 0 })); for (let k = 0; k < KINDS.length; k++) this.space(k, 1);
  }
  // room for so many of a kind
  space(k, n) {
    const o = this.kinds[k]; if (o.room >= n) return; if (o.mesh) { this.group.remove(o.mesh); o.mesh.dispose(); } o.room = Math.max(n, Math.ceil(o.room * 1.5)); const m = (o.mesh = new THREE.InstancedMesh(o.shape, this.mat, o.room)); m.count = 0; m.visible = false; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.group.add(m);
  }
  set(map) {
    this.list = (map.houses?.list || []).map((h) => {
      const own = KINDS.map(() => []), blocks = KINDS.map(() => []); M1.compose(new THREE.Vector3(h.x, h.y, h.z), O.quaternion.setFromAxisAngle(UP, yawOf(h)), O.scale.set(1, 1, 1));
      for (const b of h.b) { if (b.st === GONE) continue; const [x, y, z] = spot(h, b); M2.compose(new THREE.Vector3(x, y, z), O.quaternion.setFromAxisAngle(UP, b.s * Math.PI / 2), O.scale.set(1, KIT[KINDS[b.k]].high ? b.h : 1, 1)); own[b.k].push(...M2.premultiply(M1).elements); blocks[b.k].push(b); }
      return { h, own: own.map((a) => new Float32Array(a)), blocks, ball: new THREE.Sphere(new THREE.Vector3(h.x, h.y + h.top / 2, h.z), Math.sqrt((h.w * M.cell / 2 + 1) ** 2 + (h.d * M.cell / 2 + 1) ** 2 + (h.top / 2 + 1) ** 2)) };
    });
    const most = KINDS.map((_, k) => this.list.reduce((n, o) => n + o.blocks[k].length, 0)); most.forEach((n, k) => this.space(k, n)); this.key = ''; this.cut = EMPTY; this.group.visible = this.list.length > 0;
  }
  // which houses are in sight, or near enough to throw a shadow that is
  update(camera, focus, reach) {
    if (!this.list.length) return; camera.updateMatrixWorld(); sight.setFromProjectionMatrix(PV.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); let key = this.cutKey || '';
    const seen = this.list.filter((o, i) => { const on = Math.hypot(o.h.x - focus.x, o.h.z - focus.z) < reach + o.ball.radius + 12 || sight.intersectsSphere(o.ball); if (on) key += `,${i}`; return on; }); if (key === this.key) return; this.key = key; this.drawn = this.triangles = 0;
    this.kinds.forEach(({ mesh, shape }, k) => {
      let n = 0; const to = mesh.instanceMatrix; for (const { own, blocks } of seen) { if (!own[k].length) continue; if (!this.cut.size) { to.array.set(own[k], n * 16); n += blocks[k].length; } else blocks[k].forEach((b, i) => { if (!this.cut.has(b)) to.array.set(own[k].subarray(i * 16, i * 16 + 16), n++ * 16); }); }
      mesh.count = n; mesh.visible = n > 0; if (n) { to.clearUpdateRanges(); to.addUpdateRange(0, n * 16); to.needsUpdate = true; } this.drawn += n; this.triangles += n * shape.attributes.position.count / 3;
    });
  }
  // The second way for the camera indoors: it keeps its distance, and the blocks between it and the soldier are left out.
  // eye: the camera; s: the soldier; null: nothing is
  open(map, eye, s, right) {
    if (!eye || !map.houses) { if (this.cut.size) { this.cut = EMPTY; this.cutKey = ''; } return; } const cut = new Set(), skip = (p) => cut.has(p.block);
    for (const a of [-1.1, -0.4, 0.4, 1.1]) for (const y of [0.25, 1.1, 1.9]) { const x = s.x + right[0] * a, z = s.z + right[1] * a; for (let i = 0; i < 12; i++) { const m = houseHit(map, eye.x, eye.y, eye.z, x - eye.x, s.y + y - eye.y, z - eye.z, skip); if (!m || m.t > 0.97) break; cut.add(m.block); } }
    const key = [...cut].map((b) => `${b.k}.${b.i}.${b.j}.${b.f}.${b.s}.${b.h}`).sort().join() + '|'; if (key !== this.cutKey) { this.cut = cut; this.cutKey = key; }
  }
}
// where a house stands nothing grows and no snow lies: the land's own texture says how far each point is from water, and 0 is bare
export function clearing(map, wet, data) {
  const { n, half } = map; for (const h of map.houses?.list || []) { const X = h.w * M.cell / 2 + 1.6, Z = h.d * M.cell / 2 + 1.6, r = Math.sqrt(X * X + Z * Z), i0 = Math.max(0, Math.floor((h.x - r + half) / CELL)), i1 = Math.min(n - 1, Math.ceil((h.x + r + half) / CELL)), j0 = Math.max(0, Math.floor((h.z - r + half) / CELL)), j1 = Math.min(n - 1, Math.ceil((h.z + r + half) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const a = i * CELL - half - h.x, b = j * CELL - half - h.z, u = a * h.c - b * h.s, v = a * h.s + b * h.c; if (Math.abs(u) < X && Math.abs(v) < Z) data[(j * n + i) * 4 + 3] = 0; } }
}
