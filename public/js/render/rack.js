// The weapons of all soldiers, drawn together: one draw call for each kind of piece at each distance, whoever carries it,
// where every piece on every soldier used to be one, and one more for its shadow. The bones the weapons hang on are left
// out when three.js looks for what to draw, twice a frame, a hundred for each soldier.
// A soldier hands in what he carries (add), says after each pose what of it shows (follow), and `fill` picks up where it
// all is just before the picture is drawn. It also leaves out the shadows that nobody can see.
import * as THREE from 'three';
import { Q } from './quality.js';
import { SHADE } from './light.js';

const ROOM = 32, TALL = 3.6, PAST = 1.5, DOT = 0.7;   // pieces there is room for at first; m round a soldier that holds him in every pose; the shadows' corner lies this much further than their side; pixels a piece must cover to be drawn
const DARK = new THREE.MeshDepthMaterial();   // (three.js has one shadow material for all, and looks its shader up again whenever something of another kind follows: 0.5 ms a frame in a battle)
const racks = new WeakMap(), sight = new THREE.Frustum(), PV = new THREE.Matrix4(), ball = new THREE.Sphere(), at = new THREE.Vector3(), eye = new THREE.Vector3();
export function rackOf(o) { while (o.parent) o = o.parent; let r = racks.get(o); if (!r) racks.set(o, (r = new Rack(o))); return r; }

class Pile {   // one kind of piece at one distance
  constructor(scene, geometry, material, shadow) {
    const m = (this.mesh = new THREE.InstancedMesh(geometry, material, ROOM)); this.n = 0; m.frustumCulled = m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.visible = false;
    if (shadow) { m.castShadow = true; m.customDepthMaterial = DARK; } scene.add(m);   // (no shadows fall on them, as on the bodies that carry them)
  }
  put(e, by) {
    const m = this.mesh; let a = m.instanceMatrix.array; if ((this.n + 1) * 16 > a.length) { const b = new THREE.InstancedBufferAttribute(new Float32Array(a.length * 2), 16); b.setUsage(THREE.DynamicDrawUsage); b.array.set(a); m.dispose(); m.instanceMatrix = b; a = b.array; }
    const i = this.n++ * 16; for (let k = 0; k < 16; k++) a[i + k] = e[k]; if (by) { a[i + 12] += by.x; a[i + 13] += by.y; a[i + 14] += by.z; }
  }
  done() { const m = this.mesh, A = m.instanceMatrix; m.count = this.n; m.visible = this.n > 0; if (this.n) { A.clearUpdateRanges(); A.addUpdateRange(0, this.n * 16); A.needsUpdate = true; } this.n = 0; }
}
class Rack {
  constructor(scene) { this.scene = scene; this.kinds = new Map(); this.views = new Set(); const was = scene.onBeforeRender; scene.onBeforeRender = (r, s, camera, ...a) => { was.call(scene, r, s, camera, ...a); this.fill(camera, r.domElement.height); }; }
  // view: a SoldierView; pieces: [{ o, lods }], the meshes on his bones (lods.small: too small on him for a shadow of its own); unseen: the material of what only casts a shadow
  add(view, pieces, unseen) {
    const list = pieces.map(({ o, lods }) => { const g = lods[0]; if (!this.kinds.has(g)) { g.computeBoundingSphere(); this.kinds.set(g, { size: g.boundingSphere.radius * 2, near: lods.map((l) => new Pile(this.scene, l, o.material, false)), dark: lods.small ? null : new Pile(this.scene, lods[2], unseen, true) }); } return { o, kind: this.kinds.get(g), on: true }; });
    view.root.traverse((o) => { if (o.isBone && !o.parent.isBone) o.visible = false; });
    const one = { view, list, follow() { for (const p of list) { p.on = true; for (let q = p.o; p.on && q && !q.isBone; q = q.parent) p.on = q.visible; } } }; this.views.add(one); one.free = () => this.views.delete(one); return one;
  }
  fill(camera, high) {
    sight.setFromProjectionMatrix(PV.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem); eye.setFromMatrixPosition(camera.matrixWorld);
    const S = SHADE.shadowed.value, reach = S.z * PAST, all = this.warming, dots = high / 2 * camera.projectionMatrix.elements[5];   // (pixels a metre covers, a metre away)
    for (const { view, list } of this.views) {
      let o = view.group; while (o.visible && o.parent) o = o.parent; if (o !== this.scene || !o.visible) continue;
      const by = view.moved, e = view.group.matrixWorld.elements; at.set(e[12] + by.x, e[13] + by.y, e[14] + by.z); ball.center.set(at.x, at.y + 1, at.z); ball.radius = TALL;
      const seen = all || sight.intersectsSphere(ball), dark = all || Math.abs(at.x - S.x) < reach && Math.abs(at.z - S.y) < reach && (seen || this.falls()); view.shaded = view.shade.castShadow = dark;
      if (!seen && !dark || Q.off.weapons) continue; const px = dots / Math.max(1, at.distanceTo(eye));
      for (const { o, kind, on } of list) { if (!on && !all) continue; const m = o.matrixWorld.elements; if (all) for (const p of kind.near) p.put(m); else if (seen && kind.size * px > DOT) kind.near[view.lod].put(m, by); if (dark) kind.dark?.put(m, by); }
    }
    for (const k of this.kinds.values()) { for (const p of k.near) p.done(); k.dark?.done(); }
  }
  // whether the shadow of someone out of view may fall into it: looks along where it lies, wider further off, since the land rises and falls
  falls() {
    const { x, y, z } = SHADE.lamp.value, flat = Math.hypot(x, z), long = Math.min(64, 3.2 * flat / Math.max(y, 0.04)) + 2; if (flat < 0.01) return false;
    for (let t = 4; t < long + 4; t += 5) { ball.center.set(at.x - x / flat * t, at.y + 1 - Math.min(t * y / flat, 3) * 0.3, at.z - z / flat * t); ball.radius = TALL + 1 + t * 0.35; if (sight.intersectsSphere(ball)) return true; } return false;
  }
}
// everything they may show, at every distance: for the picture drawn behind the loading screen (warm.js)
export function warmRack(scene, on) { rackOf(scene).warming = on; }
