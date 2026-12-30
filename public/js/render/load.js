// Reading the workbench's files: models with packed geometry and textures. One loader for everything that needs one.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

// The same picture in several files (the skin of all soldiers of a side) is unpacked and kept once, in whatever is read between `share()` and `apart()`
let pictures = null;
export const share = () => { pictures = new Map(); }, apart = () => { pictures = null; };
const same = (a, b) => { const n = a.byteLength >> 2, x = new Uint32Array(a.buffer, a.byteOffset, n), y = new Uint32Array(b.buffer, b.byteOffset, n); for (let i = 0; i < n; i++) if (x[i] !== y[i]) return false; return true; };
const once = (parser) => {
  const get = parser.getDependency.bind(parser), { json: j } = parser, known = pictures; if (known) parser.getDependency = async (type, i) => {
    if (type !== 'texture') return get(type, i); const t = j.textures[i], im = j.images[t.extensions?.KHR_texture_basisu?.source ?? t.source]; if (im?.bufferView === undefined) return get(type, i);
    const b = new Uint8Array(await get('bufferView', im.bufferView)), key = `${im.name} ${b.length} ${JSON.stringify(j.samplers?.[t.sampler] ?? 0)}`, list = known.get(key) || known.set(key, []).get(key); let q = list.find((o) => same(o.b, b)); if (!q) list.push(q = { b, texture: get(type, i) }); return q.texture;
  }; return { name: 'GAME03_once' };
};
let one = null;
export const models = (renderer) => (one ??= new GLTFLoader().setKTX2Loader(new KTX2Loader().setTranscoderPath('/vendor/three/jsm/libs/basis/').detectSupport(renderer)).setMeshoptDecoder(MeshoptDecoder).register(once));
export const json = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u}: ${r.status}`); return r.json(); };
