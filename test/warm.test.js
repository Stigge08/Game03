import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { warm } from '../public/js/render/warm.js';
test('behind the loading screen everything draws something, also what is empty or hidden, and is put back as it was', () => {
  const scene = new THREE.Scene(), box = () => new THREE.BoxGeometry(), m = new THREE.MeshBasicMaterial(), drops = new THREE.InstancedBufferGeometry(); drops.setAttribute('position', box().attributes.position); drops.instanceCount = 0;
  const holes = new THREE.InstancedMesh(box(), m, 8), rain = new THREE.Mesh(drops, m), line = new THREE.Mesh(box(), m), full = new THREE.InstancedMesh(box(), m, 8); holes.count = 0; holes.visible = false; line.geometry.setDrawRange(0, 0); full.count = 5; scene.add(new THREE.Group().add(holes, rain), line, full);
  const nop = () => {}, r = { domElement: { width: 100, height: 50 }, setScissorTest: nop, setScissor: nop, setViewport: nop, getPixelRatio: () => 1 }; let drawn = 0;
  const now = () => [holes.count, rain.geometry.instanceCount, line.geometry.drawRange.count, full.count, holes.visible], before = now(); warm(r, scene, null, () => { drawn++; assert.deepEqual(now(), [1, 1, 6, 5, true]); }); assert.equal(drawn, 2, 'twice: the shadows of the first picture know no lights yet'); assert.deepEqual(now(), before);
  assert.throws(() => warm(r, scene, null, () => { throw new Error('x'); })); assert.deepEqual(now(), before, 'put back after an error too');
});
