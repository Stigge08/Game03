// Reading the workbench's files: models with packed geometry and textures. One loader for everything that needs one.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

let one = null;
export const models = (renderer) => (one ??= new GLTFLoader().setKTX2Loader(new KTX2Loader().setTranscoderPath('/vendor/three/jsm/libs/basis/').detectSupport(renderer)).setMeshoptDecoder(MeshoptDecoder));
export const json = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u}: ${r.status}`); return r.json(); };
