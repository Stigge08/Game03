// Noise for shaders. The random numbers lie in a texture: one look-up a time instead of four sums.
import * as THREE from 'three';
const RAND = 256;
function randoms() { let s = 1234567; const v = new Uint16Array(RAND * RAND); for (let i = 0; i < v.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; v[i] = THREE.DataUtils.toHalfFloat(((s ^ (s >>> 15)) >>> 0) / 4294967296); } const t = new THREE.DataTexture(v, RAND, RAND, THREE.RedFormat, THREE.HalfFloatType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; }
export const RANDOM = { randoms: { value: randoms() } };   // (goes with NOISE: add it to the uniforms)
export const NOISE = `
#ifndef NOISE_HERE
#define NOISE_HERE
uniform highp sampler2D randoms;
float h21(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return textureLod(randoms, (i + f + .5) / 256., 0.).r; }
float fb(vec2 p){ return vn(p) * .55 + vn(p * 2.13 + 7.) * .28 + vn(p * 4.41 + 3.) * .17; }
#endif`;
