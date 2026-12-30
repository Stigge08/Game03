// Makes models cheaper to draw, when they load.
// Joins the pieces of a model into as few meshes as it can be drawn with. A weapon is made of up to 21 pieces, and every
// piece costs a draw call for the picture and one for its shadow, for every soldier who carries it.
import * as THREE from 'three';
import { lit } from './light.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';

// One material for everything without textures: colour, roughness and metalness are in the vertices.
export const PLAIN = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, side: THREE.DoubleSide });
PLAIN.onBeforeCompile = (s) => {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 surface; varying vec2 vSurface;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurface = surface;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vSurface;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurface.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurface.y;');
};
lit(PLAIN, { rim: true });
const isPlain = (m) => m.isMeshStandardMaterial && !m.isMeshPhysicalMaterial && !m.transparent && !m.alphaTest && !m.vertexColors && !m.emissive.getHex() && !Object.values(m).some((v) => v?.isTexture);

const isPacked = (g) => { const p = g.attributes.position; return !!p.isInterleavedBufferAttribute || !(p.array instanceof Float32Array); };   // (simpler() needs plain numbers, in metres)

// A piece's shape, moved to where it stands. (Packed numbers are unpacked first: they can't hold the moved positions.)
function shape(mesh, matrix, plain) {
  const g = new THREE.BufferGeometry(), src = mesh.geometry, n = src.attributes.position.count;
  for (const k of plain ? ['position', 'normal'] : Object.keys(src.attributes)) { const a = src.attributes[k], z = a.itemSize, v = new Float32Array(n * z); for (let i = 0; i < n; i++) for (let c = 0; c < z; c++) v[i * z + c] = a.getComponent(i, c); g.setAttribute(k, new THREE.BufferAttribute(v, z)); }
  if (plain) { const { color: c, roughness, metalness } = mesh.material, C = new Float32Array(n * 3), S = new Float32Array(n * 2); for (let i = 0; i < n; i++) { C.set([c.r, c.g, c.b], i * 3); S.set([roughness, metalness], i * 2); } g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setAttribute('surface', new THREE.BufferAttribute(S, 2)); }
  g.setIndex(src.index ? Array.from(src.index.array) : [...Array(n).keys()]); return g.applyMatrix4(matrix);
}
// moving: names of the nodes that move on their own; each keeps its pieces. Plain pieces all join; pieces with textures
// join those with the same material. Empty nodes (sockets, markers) stay as they are, and so does what can't be joined.
export function joinPieces(root, moving = []) {
  root.updateMatrixWorld(true); const groups = new Map(), pieces = [];
  root.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh && !o.children.length && !Array.isArray(o.material) && !Object.keys(o.geometry.morphAttributes).length && o !== root && !moving.includes(o.name) && o.matrixWorld.determinant() > 0) pieces.push(o); });
  for (const o of pieces) {
    let home = o.parent; while (home !== root && !moving.includes(home.name)) home = home.parent;
    const plain = isPlain(o.material) && !!o.geometry.attributes.normal, key = `${home.uuid} ${plain ? 'plain' : `${o.material.uuid} ${Object.entries(o.geometry.attributes).map(([k, a]) => k + a.itemSize).sort()}`}`;
    if (!groups.has(key)) groups.set(key, { home, plain, list: [] }); groups.get(key).list.push(o);
  }
  for (const { home, plain, list } of groups.values()) {
    if (!plain && list.length < 2 && !isPacked(list[0].geometry)) continue;
    const back = home.matrixWorld.clone().invert(), parts = list.map((o) => shape(o, back.clone().multiply(o.matrixWorld), plain)), mesh = new THREE.Mesh(mergeGeometries(parts), plain ? PLAIN : list[0].material); mesh.name = `${home.name}_joined`;
    for (const o of list) o.removeFromParent(); home.add(mesh);
  }
  return root;
}
// Packed models keep each skinned mesh in a scale of its own, undone in its copy of the bones' rest poses. `common` gives
// rest poses in metres for all of them, and `fit(mesh)` the matrix from a mesh's points to those.
export function common(skeleton) {
  const { bones, boneInverses: R } = skeleton, k = 1 / Math.cbrt(R[0].determinant()), rest = R.map((m) => m.clone().multiply(new THREE.Matrix4().makeScale(k, k, k))), at = new Map(bones.map((b, i) => [b.name, i]));
  return { names: bones.map((b) => b.name), rest, fit: (o) => rest[at.get(o.skeleton.bones[0].name)].clone().invert().multiply(o.skeleton.boneInverses[0]).multiply(o.bindMatrix), same: (o) => o.skeleton.bones.length === bones.length && o.skeleton.bones.every((b, i) => b.name === bones[i].name) };
}
// A weapon's mesh for near by and three distances. The far ones have about as many triangles whatever the model has: a finer weapon costs more only close to the camera.
export function smallLevels(g) { return Object.assign([g, simpler(g, 0.35, 0.003), simpler(g, 0.14, 0.008), simpler(g, 0.05, 0.016)], { small: true }); }   // (what hangs on his body: a few pixels from the second distance on)
export function weaponLevels(g) { const k = Math.min(1, 5400 / g.index.count); return [g, simpler(g, 0.6 * k, 0.004), simpler(g, 0.35 * k, 0.012), simpler(g, 0.15 * k, 0.03)]; }
// Skinned meshes made for the same bones, as one.
export function joinSkins(meshes, rig, plain = false) { const list = meshes.map((o) => shape(o, rig.fit(o))); for (const g of list) for (const k of Object.keys(g.attributes)) if (plain && !/^(position|normal|skin)/.test(k)) g.deleteAttribute(k); return list.length > 1 ? mergeGeometries(list) : list[0]; }
// What of several meshes joined into g (in this order) is to be seen: the same points, with only the triangles of some
export function only(g, meshes, wanted) {
  const I = []; let at = 0; for (const o of meshes) { const n = o.geometry.index?.count ?? o.geometry.attributes.position.count; if (wanted(o)) for (let i = at; i < at + n; i++) I.push(g.index.array[i]); at += n; }
  const out = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(g.attributes)) out.setAttribute(k, a); out.setIndex(new THREE.BufferAttribute(new g.index.array.constructor(I), 1)); return out;
}
// The same shape with about `keep` of its triangles, off by at most `off` metres. It uses the same points, so it costs
// next to no memory. For what is too far away, or too coarse (a shadow), for the difference to be seen.
export const simplifierReady = MeshoptSimplifier.ready;
// rough: also joins what doesn't hang together, such as pouches on a vest; it always gets down to `keep`, whatever `off` is, but surfaces get uneven.
export function simpler(g, keep, off, rough = false) {
  const p = g.attributes.position.array, n = g.attributes.normal.array, I = new Uint32Array(g.index.array), scale = MeshoptSimplifier.getScale(p, 3), out = new THREE.BufferGeometry();
  const most = Math.floor(I.length * keep / 3) * 3, [index] = rough ? MeshoptSimplifier.simplifySloppy(I, p, 3, null, most, 1) : MeshoptSimplifier.simplifyWithAttributes(I, p, 3, n, 3, [0.3, 0.3, 0.3], null, most, off / scale, ['Prune']);
  for (const [k, a] of Object.entries(g.attributes)) out.setAttribute(k, a); out.setIndex(new THREE.BufferAttribute(p.length / 3 < 65536 ? new Uint16Array(index) : index, 1)); return out;
}
