// Light and air. The sun's direction; how much of it, and of the open sky, reaches each place on the map (worked out
// once, when the map loads); the clouds' shadows; and the haze: blue with distance, thick in the valley and thin at the
// peaks, warm towards the sun. Everything that is drawn uses these, so it all stands in the same air.
import * as THREE from 'three';
import { CELL } from '../../../shared/terrain.js';
import { NOISE, RANDOM } from './noise.js';

export const SUN = new THREE.Vector3(0.64, 0.5, 0.44).normalize();
const v3 = (v) => `vec3(${v.x.toFixed(5)}, ${v.y.toFixed(5)}, ${v.z.toFixed(5)})`;
// haze(colour, ray from the eye to the point, thickness); glow(direction): the air's own colour
export const HAZE = `
#ifndef HAZE_HERE
#define HAZE_HERE
const vec3 SUNWARD = ${v3(SUN)};
vec3 glow(vec3 d){ float s = max(dot(d, SUNWARD), 0.); return mix(vec3(.47, .60, .76), vec3(1.25, 1.02, .74), pow(s, 9.) * .75 + s * s * .06); }
vec3 haze(vec3 c, vec3 ray, float thick){
  float d = length(ray); vec3 v = ray / max(d, .01); float k = clamp(v.y * d / 120., -4., 8.), through = abs(k) < .01 ? d : d * (1. - exp(-k)) / k;
  vec3 left = exp(-thick * through * exp(-clamp(cameraPosition.y, -20., 400.) / 120.) * vec3(.72, 1., 1.42)); return c * left + glow(v) * (1. - left);
}
#endif`;
// what every lit material reads: how much sun and open sky there is at a place
export const SHADE = { shade: { value: null }, shadeSpan: { value: new THREE.Vector2(0, 1) }, clock: { value: 0 }, ...RANDOM };
export const SHADED = `${NOISE}
#ifndef SHADE_HERE
#define SHADE_HERE
uniform sampler2D shade; uniform vec2 shadeSpan; uniform float clock;
vec2 lightAt(vec2 p){ vec2 s = textureLod(shade, (p + shadeSpan.x) * shadeSpan.y, 0.).rg; vec2 q = p * .0062 + vec2(.83, .55) * clock * .012; s.x *= 1. - .6 * smoothstep(.5, .68, vn(q) * .65 + vn(q * 2.7 + 5.) * .35); return s; }
#endif`;

// ---- three.js's own materials: haze instead of its fog, before the tones are mapped as with everything else ----
const C = THREE.ShaderChunk;
C.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vRay;\n#endif'; C.fog_vertex = '#ifdef USE_FOG\n vRay = transpose(mat3(viewMatrix)) * mvPosition.xyz;\n#endif';
C.fog_pars_fragment = `#ifdef USE_FOG\n uniform vec3 fogColor; uniform float fogDensity; varying vec3 vRay;\n${HAZE}\n#endif`; C.fog_fragment = '';
C.opaque_fragment += '\n#ifdef USE_FOG\n gl_FragColor.rgb = haze(gl_FragColor.rgb, vRay, fogDensity);\n#endif';
const SUNLIT = C.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= lightHere.x;');
if (SUNLIT === C.lights_fragment_begin) throw new Error('light.js: this version of three.js lights things another way');
// Makes a material take the baked shadows and the clouds'. Looked up per pixel for the land (`fine`), which has large
// triangles, and per corner for everything small, which costs far less.
export function lit(m, fine = false) {
  if (m.userData.lit) return m; m.userData.lit = true; const own = m.onBeforeCompile, key = own.toString();
  m.onBeforeCompile = (s, r) => {
    own.call(m, s, r); Object.assign(s.uniforms, SHADE);
    if (!fine) s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${SHADED}\nvarying vec2 vLight;`).replace('#include <fog_vertex>', '#include <fog_vertex>\nvLight = lightAt(cameraPosition.xz + vRay.xz);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${fine ? SHADED : 'varying vec2 vLight;'}`).replace('#include <lights_fragment_begin>', `vec2 lightHere = ${fine ? 'lightAt(cameraPosition.xz + vRay.xz)' : 'vLight'};\n${SUNLIT}`)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= lightHere.y; reflectedLight.indirectSpecular *= lightHere.y;');
  };
  m.customProgramCacheKey = () => `lit ${fine} ${key}`; return m;
}

// Sun and open sky for every second point of the map, looking out over the land from there.
export function bakeShade({ n, h, half }) {
  const c = (n + 1) >> 1, S = CELL * 2, G = new Float32Array(c * c), out = new Uint8Array(c * c * 2), flat = Math.hypot(SUN.x, SUN.z), rise = SUN.y / flat, ux = SUN.x / flat / S, uz = SUN.z / flat / S;
  for (let j = 0; j < c; j++) for (let i = 0; i < c; i++) G[j * c + i] = h[j * 2 * n + i * 2];
  const at = (x, z) => { const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, k = j * c + i; return (G[k] * (1 - u) + G[k + 1] * u) * (1 - v) + (G[k + c] * (1 - u) + G[k + c + 1] * u) * v; };
  const DIRS = Array.from({ length: 8 }, (_, i) => [Math.sin(i * Math.PI / 4) / S, Math.cos(i * Math.PI / 4) / S]), FAR = [6, 14, 30, 60, 120]; let top = -1e9; for (const y of G) top = Math.max(top, y);
  for (let j = 0; j < c; j++) for (let i = 0; i < c; i++) {
    const y = G[j * c + i]; let over = -1; for (let d = 6; d < 520; d *= 1.09) { if (y + d * rise > top) break; const x = i + ux * d, z = j + uz * d; if (x < 0 || z < 0 || x >= c - 1 || z >= c - 1) break; over = Math.max(over, (at(x, z) - y) / d - rise); }
    let sky = 0; for (const [a, b] of DIRS) { let t = 0; for (const d of FAR) { const x = i + a * d, z = j + b * d; if (x < 0 || z < 0 || x >= c - 1 || z >= c - 1) break; t = Math.max(t, (at(x, z) - y) / d); } sky += 1 - t / Math.hypot(1, t); }
    const s = Math.min(1, Math.max(0, 0.5 - over / 0.09)); out[(j * c + i) * 2] = 255 * s * s * (3 - 2 * s); out[(j * c + i) * 2 + 1] = 255 * (0.25 + 0.75 * sky / 8);
  }
  const t = new THREE.DataTexture(out, c, c, THREE.RGFormat, THREE.UnsignedByteType); t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.needsUpdate = true;
  SHADE.shade.value?.dispose(); SHADE.shade.value = t; SHADE.shadeSpan.value.set(half + CELL, 1 / (c * CELL * 2));
}
