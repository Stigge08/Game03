// Reading the workbench's files: models with packed geometry and textures. One loader for everything that needs one.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

// The same picture in several files (the skin of all soldiers of a side) is unpacked and kept once, in whatever is read between `share()` and `apart()`
let pictures = null;
export const share = () => { pictures = new Map(); }, apart = () => { pictures = null; };
// What a picture is known by: its name, size and two sums over its bytes. Worked out the moment they are there and never looked at again,
// since the loader then gives them away to the worker that unpacks them, and whoever reads them after that gets an error.
export function markOf(b) { let p = 0x811c9dc5, q = 5381; const n = b.byteLength >> 2, x = new Uint32Array(b, 0, n), rest = new Uint8Array(b, n * 4); for (let i = 0; i < n; i++) { p = Math.imul(p ^ x[i], 0x01000193); p ^= p >>> 15; q = Math.imul(q, 33) + x[i] | 0; } for (const v of rest) p = Math.imul(p ^ v, 0x01000193); return `${b.byteLength} ${p >>> 0} ${q >>> 0}`; }
export const once = (parser) => {
  const get = parser.getDependency.bind(parser), { json: j } = parser, known = pictures, marks = new Map(); if (known) parser.getDependency = async (type, i) => {
    if (type !== 'texture') return get(type, i); const t = j.textures[i], im = j.images[t.extensions?.KHR_texture_basisu?.source ?? t.source], at = im?.bufferView; if (at === undefined) return get(type, i);
    if (!marks.has(at)) marks.set(at, get('bufferView', at).then(markOf)); const key = `${im.name} ${await marks.get(at)} ${JSON.stringify(j.samplers?.[t.sampler] ?? 0)}`;
    if (!known.has(key)) known.set(key, get(type, i)); return known.get(key);
  }; return { name: 'GAME03_once' };
};
let one = null;
export const models = (renderer) => (one ??= new GLTFLoader().setKTX2Loader(new KTX2Loader().setTranscoderPath('/vendor/three/jsm/libs/basis/').detectSupport(renderer)).setMeshoptDecoder(MeshoptDecoder).register(once));
export const json = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u}: ${r.status}`); return r.json(); };
