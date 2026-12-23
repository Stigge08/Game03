import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { joinPieces, PLAIN } from '../public/js/render/join.js';

test('a weapon is joined into one mesh and one per moving part, in the same places', () => {
  const root = new THREE.Group(), mag = new THREE.Group(), muzzle = new THREE.Object3D(); mag.name = 'magazine'; muzzle.name = 'muzzle'; mag.position.set(0, -1, 0); mag.rotation.x = 0.3; root.add(mag, muzzle);
  const add = (to, x, m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), m); o.position.x = x; o.scale.setScalar(0.5); to.add(o); return o; };
  const metal = new THREE.MeshStandardMaterial({ color: 0x336699, roughness: 0.4, metalness: 0.6 }), textured = new THREE.MeshStandardMaterial({ map: new THREE.Texture() });
  add(root, 2, metal); add(root, -2, new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0 })); add(mag, 1, metal); add(mag, 0, metal); const kept = add(root, 0, textured);
  const box = new THREE.Box3().setFromObject(root, true); joinPieces(root, ['magazine']);
  const meshes = []; root.traverse((o) => { if (o.isMesh) meshes.push(o); }); assert.equal(meshes.length, 3); assert.ok(meshes.includes(kept)); assert.equal(root.getObjectByName('muzzle'), muzzle);
  const inMag = mag.children[0]; assert.equal(mag.children.length, 1); assert.equal(inMag.material, PLAIN); assert.equal(inMag.geometry.index.count, 72);
  const s = inMag.geometry.attributes.surface, c = inMag.geometry.attributes.color; assert.ok(Math.abs(s.getX(0) - 0.4) < 1e-6 && Math.abs(s.getY(0) - 0.6) < 1e-6); assert.ok(Math.abs(c.getX(0) - metal.color.r) < 1e-6);
  const now = new THREE.Box3().setFromObject(root, true); assert.ok(now.min.distanceTo(box.min) < 1e-5 && now.max.distanceTo(box.max) < 1e-5);
});

test('pieces with textures join by material and keep their texture coordinates', () => {
  const root = new THREE.Group(), a = new THREE.MeshStandardMaterial({ map: new THREE.Texture() }), b = new THREE.MeshStandardMaterial({ map: new THREE.Texture() });
  for (const [x, m] of [[0, a], [2, a], [4, b]]) { const o = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), m); o.position.x = x; root.add(o); }
  const uv = [...root.children[0].geometry.attributes.uv.array]; joinPieces(root); assert.equal(root.children.length, 2);
  const j = root.children.find((o) => o.material === a); assert.equal(j.geometry.index.count, 72); assert.deepEqual([...j.geometry.attributes.uv.array], [...uv, ...uv]);
});

test('a simpler shape has fewer triangles, the same points and nearly the same size', async () => {
  const { simpler, simplifierReady } = await import('../public/js/render/join.js'); await simplifierReady;
  const g = new THREE.SphereGeometry(1, 48, 32), s = simpler(g, 0.2, 0.05); assert.ok(s.index.count < g.index.count * 0.3 && s.index.count > 60); assert.equal(s.attributes.position, g.attributes.position);
  const used = new THREE.Box3(), v = new THREE.Vector3(); for (const i of s.index.array) used.expandByPoint(v.fromBufferAttribute(g.attributes.position, i)); assert.ok(used.min.x < -0.93 && used.max.y > 0.93);
});

test('a packed mesh is unpacked, also when there is nothing to join it with, and a finer weapon costs no more far off', async () => {
  const { weaponLevels, simplifierReady } = await import('../public/js/render/join.js'); await simplifierReady;
  const root = new THREE.Group(), g = new THREE.BoxGeometry(2, 2, 2, 40, 40, 40), p = g.attributes.position, packed = new Int16Array(p.count * 3); for (let i = 0; i < packed.length; i++) packed[i] = Math.round(p.array[i] * 32767);
  g.setAttribute('position', new THREE.BufferAttribute(packed, 3, true)); root.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: new THREE.Texture() }))); joinPieces(root);
  const o = root.children[0].geometry, q = o.attributes.position; assert.ok(q.array instanceof Float32Array); assert.ok(Math.abs(q.getY(0) - 1) < 1e-3); const L = weaponLevels(o); assert.equal(L[0], o);
  assert.ok(L[1].index.count <= 3600, `${L[1].index.count}`); assert.ok(L[2].index.count <= L[1].index.count && L[3].index.count <= L[2].index.count);
});
