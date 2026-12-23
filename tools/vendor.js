// Copies the parts of Three.js and Rapier the page loads into vendor/ (not in git). Runs after `npm install`.
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
const T = 'node_modules/three/', J = T + 'examples/jsm/';
rmSync('vendor', { recursive: true, force: true });
for (const [a, b] of [...['three.module.js', 'three.core.js'].map((f) => [T + 'build/' + f, f]),
  ...['loaders/GLTFLoader.js', 'loaders/KTX2Loader.js', 'utils/BufferGeometryUtils.js', 'utils/SkeletonUtils.js', 'utils/WorkerPool.js', 'math/ColorSpaces.js', 'libs/meshopt_decoder.module.js', 'libs/meshopt_simplifier.module.js', 'libs/ktx-parse.module.js', 'libs/zstddec.module.js', 'libs/basis/basis_transcoder.js', 'libs/basis/basis_transcoder.wasm', 'controls/OrbitControls.js'].map((f) => [J + f, 'jsm/' + f])]) { mkdirSync(dirname('vendor/three/' + b), { recursive: true }); cpSync(a, 'vendor/three/' + b); }
mkdirSync('vendor/rapier', { recursive: true }); cpSync('node_modules/@dimforge/rapier3d-compat/dist/rapier.mjs', 'vendor/rapier/rapier.js');
console.log('vendor/three and vendor/rapier ready');
