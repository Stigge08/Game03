// The stone of cliffs and steep ground: ground.rock from the workbench, laid on the land in the world's own directions.
// After dressRock() there (docs/environment-contract.md), but the colour and the large shapes stay the land's own
// (world.js): the textures only say how each stone differs from the mean.
import * as THREE from 'three';
import { json, models } from './load.js';

const DIR = '/assets/ground/rock/', blank = (...v) => { const t = new THREE.DataTexture(new Uint8Array(v), 1, 1); t.needsUpdate = true; return t; };
// flat grey until the textures are here
export const ROCK = { rockColor: { value: blank(128, 128, 128, 255) }, rockBumps: { value: blank(128, 128, 255, 255) }, rockForm: { value: blank(255, 255, 128, 255) }, rockMean: { value: new THREE.Vector3(0.216, 0.216, 0.216) }, rockTile: { value: 5 } };
let one = null;
export const loadRock = (renderer, compact = false) => (one ??= (async () => {
  const m = await json(DIR + 'manifest.json'), T = m.files.textures, L = models(renderer).ktx2Loader, [a, n, f] = await Promise.all([T.albedo, compact ? null : T.normal, T.arh].map((u) => u ? L.loadAsync(DIR + u) : ROCK.rockBumps.value));
  for (const t of [a, n, f]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = compact ? 1 : 4; } a.colorSpace = THREE.SRGBColorSpace;
  for (const t of [a, n, f]) renderer.initTexture(t);   // (sent to the graphics card now, not in the first frame that shows a cliff)
  ROCK.rockColor.value = a; ROCK.rockBumps.value = n; ROCK.rockForm.value = f; ROCK.rockMean.value.fromArray(m.meanAlbedoLinear); ROCK.rockTile.value = m.tileMetres;
})());

// stone(p, n, dx, dy, far): the rock at p. tint: its colour against the mean, with the shade in its joints; form: open sky,
// roughness, height; bend: what to add to the normal, in the world. dx, dy: how p changes from one pixel to the next.
// Laid on the two planes the ground faces most, the second only near a change of plane (a wall that leans
// back is still a wall); the higher stone wins there. The same
// rock 4.3 times as large gives beds and ledges, and hides the repeat. Close: the small stones (150 m); then only the large.
export const STONE = `
uniform sampler2D rockColor, rockBumps, rockForm; uniform vec3 rockMean; uniform float rockTile;
vec2 onPlane(vec3 p, int a){ return (a == 0 ? vec2(p.z, -p.y) : a == 1 ? vec2(p.x, -p.z) : vec2(p.x, -p.y)) / rockTile; }
vec3 offPlane(vec2 t, int a){ return a == 0 ? vec3(0., t.y, t.x) : a == 1 ? vec3(t.x, 0., t.y) : vec3(t, 0.); }
vec2 leaning(vec2 u, vec2 x, vec2 y){ vec3 t = textureGrad(rockBumps, u, x, y).xyz * 2. - 1.; return t.xy / max(t.z, .3); }
void stone(vec3 p, vec3 n, vec3 dx, vec3 dy, float far, out vec3 tint, out vec3 form, out vec3 bend){
  const float BIG = .2326; const vec2 OFF = vec2(.37, .61); float s = p.x + p.z, near = 1. - smoothstep(110., 150., far), large = 1. - .75 * smoothstep(90., 260., far) - .25 * smoothstep(300., 480., far);
  p += vec3(vn(vec2(p.y, s) * .125) - .5, vn(vec2(s * .11, p.y * .05) + 60.) - .5, vn(vec2(p.y, s) * .125 + 90.) - .5) * vec3(2.6, 3.8, 2.6);   // (drifts slowly, so no two repeats line up)
  vec3 a = normalize(abs(n) * vec3(1., .72, 1.)); int i = a.x > a.y && a.x > a.z ? 0 : a.y > a.z ? 1 : 2, k = a.x < a.y && a.x < a.z ? 0 : a.y < a.z ? 1 : 2; if (k == i) k = (i + 1) % 3; int j = 3 - i - k;
  vec2 w = clamp((vec2(a[i], a[j]) - .5773) / .4227, 0., 1.); w = pow(w, vec2(.7)) + vec2(1e-4, 0.); w /= w.x + w.y; bool two = w.y > .004;
  vec2 u = onPlane(p, i), ux = onPlane(dx, i), uy = onPlane(dy, i), v = onPlane(p, j), vx = onPlane(dx, j), vy = onPlane(dy, j);
  vec3 f1 = vec3(.8, .9, .5), f2 = f1, b1 = f1, b2 = f1, c = rockMean; vec2 t1 = vec2(0.), t2 = t1;
  if (near > 0.) { f1 = mix(f1, textureGrad(rockForm, u, ux, uy).rgb, near); if (two) f2 = mix(f2, textureGrad(rockForm, v, vx, vy).rgb, near); }
  if (large > 0.) { b1 = textureGrad(rockForm, u * BIG + OFF, ux * BIG, uy * BIG).rgb; if (two) b2 = textureGrad(rockForm, v * BIG + OFF, vx * BIG, vy * BIG).rgb; }
  vec2 h = w * (vec2(f1.b, f2.b) + .25); h = max(h - max(h.x, h.y) * .8, 0.); w = h / (h.x + h.y);
  form = f1 * w.x + f2 * w.y; vec3 big = mix(vec3(.8, .9, .5), b1 * w.x + b2 * w.y, large);
  if (near > 0.) { c = textureGrad(rockColor, u, ux, uy).rgb; t1 = leaning(u, ux, uy) * near; if (two) { c = c * w.x + textureGrad(rockColor, v, vx, vy).rgb * w.y; t2 = leaning(v, vx, vy) * near; } c = mix(rockMean, c, near); }
  if (large > 0.) { t1 += leaning(u * BIG + OFF, ux * BIG, uy * BIG) * .9 * large; if (two) t2 += leaning(v * BIG + OFF, vx * BIG, vy * BIG) * .9 * large; }
  form.r *= smoothstep(.25, .85, big.r) * .55 + .45;
  tint = c / rockMean * mix(vec3(.72, .73, .75), vec3(1.16, 1.15, 1.13), smoothstep(.25, .75, big.b)) * mix(vec3(.62, .58, .5), vec3(1.), smoothstep(.45, .85, big.r)) * (.35 + .65 * form.r) * 1.28;
  bend = offPlane(t1, i) * w.x + offPlane(t2, j) * w.y;
}`;
