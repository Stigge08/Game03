// Joins the pieces of a model into as few meshes as it can be drawn with. A weapon is made of up to 21 pieces, and every
// piece costs a draw call for the picture and one for its shadow, for every soldier who carries it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// One material for everything without textures: colour, roughness and metalness are in the vertices.
export const PLAIN = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, side: THREE.DoubleSide });
PLAIN.onBeforeCompile = (s) => {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 surface; varying vec2 vSurface;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurface = surface;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vSurface;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurface.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurface.y;');
};
const isPlain = (m) => m.isMeshStandardMaterial && !m.isMeshPhysicalMaterial && !m.transparent && !m.alphaTest && !m.vertexColors && !m.emissive.getHex() && !Object.values(m).some((v) => v?.isTexture);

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
    if (!plain && list.length < 2) continue;
    const back = home.matrixWorld.clone().invert(), parts = list.map((o) => shape(o, back.clone().multiply(o.matrixWorld), plain)), mesh = new THREE.Mesh(mergeGeometries(parts), plain ? PLAIN : list[0].material); mesh.name = `${home.name}_joined`;
    for (const o of list) o.removeFromParent(); home.add(mesh);
  }
  return root;
}
