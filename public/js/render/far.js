// The mountains far beyond the map, two to five kilometres off: chain behind chain, so the horizon has depth, and
// something for the distant war to go on behind. Never reached, so they are only a shape and a simple light.
import * as THREE from 'three';
import { HAZE, SHADE, SHADED } from './light.js';

const IN = 1180, OUT = 5300, smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const R = new Float32Array(65536); { let s = 90210; for (let i = 0; i < R.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; R[i] = ((s ^ (s >>> 15)) >>> 0) / 4294967296; } }
function vn(x, z) { const i = Math.floor(x), j = Math.floor(z); let u = x - i, v = z - j; u *= u * (3 - 2 * u); v *= v * (3 - 2 * v); const at = (a, b) => R[((b & 255) << 8) | (a & 255)]; return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; }
// the height out there; low where it meets the map's own land
export function farAt(x, z) {
  const d = Math.hypot(x, z), up = smooth(1450, 2500, d); let r = 0, a = 0.5, w = 1, X = x / 760 + vn(x / 900, z / 900 + 40) * 0.9 + 60, Z = z / 760 + vn(x / 900 + 80, z / 900) * 0.9 + 60;
  for (let i = 0; i < 6; i++) { let q = 1 - Math.abs(vn(X, Z) * 2 - 1); q *= q; r += q * a * w; w = Math.min(1, q * 1.6); a *= 0.5; X = X * 2.07 + 9.1; Z = Z * 2.07 + 4.7; }
  const big = vn(x / 1500 + 30, z / 1500 + 70); return -34 * (1 - smooth(1250, 1650, d)) + 22 * vn(x / 210 + 9, z / 210) * smooth(1250, 1800, d) + up * (30 + 640 * r ** 1.35 * (0.35 + big) * (0.75 + 0.45 * smooth(2600, 4600, d)));
}
export function farMountains(compact = false) {
  const ROUND = compact ? 360 : 720, RINGS = compact ? 24 : 40;
  const P = [], I = [], W = ROUND + 1; for (let j = 0; j <= RINGS; j++) { const d = IN * (OUT / IN) ** (j / RINGS); for (let i = 0; i <= ROUND; i++) { const a = i / ROUND * Math.PI * 2, x = Math.sin(a) * d, z = Math.cos(a) * d; P.push(x, farAt(i === ROUND ? 0 : x, z), z); } }
  for (let j = 0; j < RINGS; j++) for (let i = 0; i < ROUND; i++) { const k = j * W + i; I.push(k, k + 1, k + W, k + 1, k + W + 1, k + W); }
  // eight pieces, so those behind you are not drawn
  const pos = new THREE.Float32BufferAttribute(P, 3), whole = new THREE.BufferGeometry(); whole.setAttribute('position', pos); whole.setIndex(I); whole.computeVertexNormals(); const g = new THREE.Group(), uniforms = { ...SHADE, thick: { value: 0 }, away: { value: new THREE.Vector4() } };
  const mat = new THREE.ShaderMaterial({ uniforms, side: THREE.DoubleSide, vertexShader: 'varying vec3 vN, vW; uniform vec4 away; void main(){ vN = normal; vW = position; if (away.z > .5) vW.y = mix(vW.y, -60., smoothstep(-.45, .1, dot(normalize(vW.xz), away.xy))); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }', fragmentShader: `
    varying vec3 vN, vW; uniform float thick;${SHADED}${HAZE}
    float rib(vec2 q){ return 1. - abs(vn(q) * 2. - 1.); }
    void main(){
      vec3 N = normalize(vN); vec2 w = N.xz * N.xz; w /= w.x + w.y + 1e-4; vec2 a = vec2(vW.z, vW.y * .5), b = vec2(vW.x, vW.y * .5); float bend = vn(vW.xz * .004) * 60.;
      float c = (rib((a + bend) * .011) * w.x + rib((b + bend) * .011) * w.y) * .5 + (rib(a * .031 + 5.) * w.x + rib(b * .031 + 5.) * w.y) * .32 + (rib(a * .083) * w.x + rib(b * .083) * w.y) * .18, slope = 1. - N.y;
      vec3 sx = dFdx(vW), sy = dFdy(vW), r1 = cross(sy, N), r2 = cross(N, sx); float det = dot(sx, r1), h = c * 26.; N = normalize(abs(det) * N - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2) * smoothstep(.04, .2, slope));
      float n = vn(vW.xz * .006), alt = vW.y + (n - .5) * 110., rocky = smoothstep(.1, .26, slope + (c - .5) * .2 + smoothstep(170., 330., alt) * .2), white = max(smoothstep(230., 350., alt) * (1. - smoothstep(.3, .6, slope + (c - .5) * .5)), smoothstep(0., .5, lying) * (1. - smoothstep(.25, .5, slope + (c - .5) * .3)));
      alt += 90. * season.y; white = max(white, smoothstep(230., 350., alt) * (1. - smoothstep(.3, .6, slope + (c - .5) * .5)) * season.y); vec3 col = mix(mix(mix(vec3(.055, .085, .035), vec3(.12, .13, .06), n), mix(vec3(.15, .095, .03), vec3(.2, .145, .06), n), season.x), mix(vec3(.13, .125, .12), vec3(.3, .285, .26), c), rocky); col = mix(col, vec3(.8, .83, .88), white);
      col *= lampCol * 1.1 * max(dot(N, lamp), 0.) * (1. - .8 * cloudAt(vW.xz + lamp.xz / max(lamp.y, .2) * 1000.)) + skyCol * 1.5 * (.5 + .5 * N.y) + flash; gl_FragColor = vec4(haze(col, vW - cameraPosition, thick * 1.35), 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` });
  for (let s = 0; s < 8; s++) { const q = new THREE.BufferGeometry(); q.setAttribute('position', pos); q.setAttribute('normal', whole.attributes.normal); const J = []; for (let j = 0; j < RINGS; j++) for (let i = s * ROUND / 8; i < (s + 1) * ROUND / 8; i++) { const k = (j * ROUND + i) * 6; for (let t = 0; t < 6; t++) J.push(I[k + t]); } q.setIndex(J); const box = new THREE.Box3(), v = new THREE.Vector3(); for (const k of J) box.expandByPoint(v.fromBufferAttribute(pos, k)); q.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); q.boundingBox = box; const m = new THREE.Mesh(q, mat); m.matrixAutoUpdate = false; m.renderOrder = 1; g.add(m); }
  g.thick = uniforms.thick;
  // towards the open sea they sink away; with sea all round there are none. way: seaward (edge.js)
  g.open = (way) => { uniforms.away.value.set(way?.[0] || 0, way?.[1] || 0, way ? 1 : 0, 0); g.traverse((o) => { if (o.isMesh) o.visible = !way || !!(way[0] || way[1]); }); };
  g.lowered = (x, z, y) => { const w = uniforms.away.value; return w.z ? (w.x || w.y ? y + (-60 - y) * smooth(-0.45, 0.1, (x * w.x + z * w.y) / (Math.hypot(x, z) || 1)) : -60) : y; }; return g;
}
