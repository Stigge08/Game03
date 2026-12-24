// The weapons of all soldiers drawn together (public/js/render/rack.js): the right number, in the right place, and only
// the shadows that can be seen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { rackOf } from '../public/js/render/rack.js';
import { SHADE } from '../public/js/render/light.js';

const shape = new THREE.BoxGeometry(0.2, 0.2, 1), lods = [shape, shape.clone(), shape.clone(), shape.clone()], mat = new THREE.MeshBasicMaterial();
function soldier(scene, x, z, lod = 0) {
  const group = new THREE.Group(), root = new THREE.Group(), bone = new THREE.Bone(), o = new THREE.Mesh(shape, mat); group.position.set(x, 0, z); bone.position.y = 1; scene.add(group.add(root.add(bone.add(o))));
  const v = { group, root, lod, moved: new THREE.Vector3(), shade: { castShadow: false }, shaded: true, o }; v.drawn = rackOf(scene).add(v, [{ o, lods }], mat); return v;
}
function world() {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 1000); camera.position.set(0, 2, 0); camera.lookAt(0, 1, -10); camera.updateMatrixWorld(); SHADE.shadowed.value.set(0, 0, 42); SHADE.lamp.value.set(0, 1, 0);
  const draw = () => { scene.updateMatrixWorld(); scene.onBeforeRender({ domElement: { height: 1000 } }, scene, camera, null); const on = scene.children.filter((m) => m.isInstancedMesh && m.visible); return { near: on.filter((m) => !m.castShadow), dark: on.filter((m) => m.castShadow) }; };
  return { scene, draw };
}
test('any number of weapons is one draw call for each distance, and one for the shadows', () => {
  const { scene, draw } = world(), all = Array.from({ length: 70 }, (_, i) => soldier(scene, i % 7 - 3, -8 - (i / 7 | 0), i < 40 ? 0 : 2)); const { near, dark } = draw();
  assert.deepEqual(near.map((m) => m.count).sort(), [30, 40]); assert.deepEqual(dark.map((m) => m.count), [70]); const M = new THREE.Matrix4(); near.find((m) => m.count === 40).getMatrixAt(39, M); assert.equal(M.elements[12], 39 % 7 - 3); assert.equal(M.elements[13], 1); assert.equal(M.elements[14], -13);
  all[0].drawn.free(); all[1].group.visible = false; all[2].group.removeFromParent(); all[3].o.visible = false; all[3].drawn.follow(); assert.equal(draw().near.reduce((n, m) => n + m.count, 0), 66);
});
test('what a soldier moved since his last pose moves his weapon too', () => {
  const { scene, draw } = world(), v = soldier(scene, 0, -20); v.moved.set(0.5, 0, 0.25); const M = new THREE.Matrix4(); draw().near[0].getMatrixAt(0, M); assert.equal(M.elements[12], 0.5); assert.equal(M.elements[14], -19.75);
});
test('someone behind us casts a shadow only if it can fall into view', () => {
  const { scene, draw } = world(), v = soldier(scene, 0, 14); let d = draw(); assert.equal(d.near.length + d.dark.length, 0); assert.equal(v.shaded, false); assert.equal(v.shade.castShadow, false);
  SHADE.lamp.value.set(0, 0.1, 1).normalize(); d = draw(); assert.equal(d.near.length, 0); assert.equal(d.dark.length, 1); assert.equal(v.shade.castShadow, true);   // (the sun low behind us both: his shadow runs past us)
  v.group.position.z = 200; assert.equal(draw().dark.length, 0);
});
