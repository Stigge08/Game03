// Water in the air: mist where rivers fall, and splashes and rings where something moves in the water. The graphics
// chip moves every puff and drop from the moment and speed it started with, so a frame costs one draw call for each of
// the two kinds, whatever is going on.
import * as THREE from 'three';
import { CELL, heightAt, waterAt } from '/shared/terrain.js';
import { HAZE, SHADE, SHADED } from './light.js';
import { NOISE } from './noise.js';

const MIST = 420, DROPS = 1600, RINGS = 12, WIND = [0.83, 0.55];
export const RING_GLSL = `uniform vec4 rings[${RINGS}]; uniform float ringing;
vec2 ringAt(vec2 p, float now){ vec2 g = vec2(0.); if (ringing > now) for (int i = 0; i < ${RINGS}; i++) { vec4 r = rings[i]; float age = now - r.z; if (age < 0. || age > 3.) continue; vec2 v = p - r.xy; float d = length(v), e = (d - age * 1.15) * 4.5; if (abs(e) < 3.) g += v / max(d, .05) * sin(e * 6.) * exp(-e * e) * r.w * .5 * exp(-age * 1.5) * smoothstep(0., .1, age); } return g; }`;

// start: where; push: its speed; life: when it started, how long it lasts, how big, and what: 0 a drop, 1 a puff that
// comes once, 2 mist that comes again and again
const VERTEX = `attribute vec3 start, push; attribute vec4 life; uniform float time; varying vec2 vAt; varying float vA; varying float vKind; varying float vSeed; varying vec3 vW;
void main(){
  float kind = life.w, seed = fract(dot(start.xz, vec2(12.9898, 7.233)) + life.x * 3.7), age = time - life.x; if (kind > 1.5) { float n = time / life.y + seed; seed = fract(seed + floor(n) * .618); age = fract(n) * life.y; }
  float t = age / life.y; vAt = position.xy; vKind = kind; vSeed = seed; vA = 0.; vW = start; gl_Position = vec4(2., 2., 2., 1.); if (t < 0. || t >= 1.) return;
  vec3 p; vec4 v;
  if (kind < .5) {
    p = start + push * age - vec3(0., 4.9 * age * age, 0.); v = viewMatrix * vec4(p, 1.); vec2 go = (viewMatrix * vec4(push - vec3(0., 9.8 * age, 0.), 0.)).xy; float l = length(go); go = l > .01 ? go / l : vec2(0., 1.);
    float w = max(life.z, -v.z * .0007); v.xy += go * position.y * w * (1. + l * 1.5) + vec2(go.y, -go.x) * position.x * w; vA = .75 * (1. - t * t) * min(1., life.z / w * 1.4);
  } else {
    float spin = seed * 6.28 + (seed - .5) * t * 1.6, grow = mix(.45, 1., sqrt(t)); vec2 gust = vec2(${WIND[0]}, ${WIND[1]}) * age * age * .35;
    p = start + push * (1. - exp(-age * 1.1)) / 1.1 + vec3(gust.x, 0., gust.y); if (kind > 1.5) p.xz += (vec2(fract(seed * 7.1), fract(seed * 13.7)) - .5) * life.z * .8;
    v = viewMatrix * vec4(p, 1.); vec2 q = mat2(cos(spin), sin(spin), -sin(spin), cos(spin)) * position.xy * life.z * grow; v.xy += q; p += (vec4(q, 0., 0.) * viewMatrix).xyz;
    vA = smoothstep(0., .18, t) * pow(1. - t, 1.4) * (kind > 1.5 ? .36 : .42) * smoothstep(1.5, 8., -v.z + (kind > 1.5 ? 0. : 5.)); if (vA < .006) return;   // (nothing to see: not drawn, which matters most when it would fill the view)
  }
  vW = p; gl_Position = projectionMatrix * v;
}`;
const FRAGMENT = `uniform float time, thick; uniform vec3 sun; uniform highp sampler2D coarse; uniform vec2 span; varying vec2 vAt; varying float vA; varying float vKind; varying float vSeed; varying vec3 vW;${NOISE}${HAZE}${SHADED}
void main(){
  float r = dot(vAt, vAt); if (r > 1. || vA < .004) discard; vec3 V = normalize(vW - cameraPosition); float back = pow(max(dot(V, sun), 0.), 6.), a; vec3 c;
  if (vKind < .5) { a = vA * (1. - r * r); c = mix(vec3(.55, .66, .72), vec3(1.), smoothstep(.7, 0., length(vAt - vec2(-.2, .3)))) * (.8 + back * 1.2); }
  else { float f = vn(vAt * 1.9 + vSeed * 40.) * .5 + vn(vAt * 4.3 - vSeed * 23. + time * .15) * .32 + vn(vAt * 9.1 + vSeed * 11.) * .18; a = vA * (1. - r) * smoothstep(.28, .68, f + (1. - r) * .22); a *= smoothstep(0., .9, vW.y - textureLod(coarse, (vW.xz + span.x) * span.y, 0.).x + .25); c = vec3(.74, .8, .84) * (.86 + .3 * f) + vec3(1., .9, .7) * back * .45; }   // (thinner towards the ground, so no edge shows where they meet)
  c *= (.5 + .5 * lightAt(vW.xz).x) * bright + flash * .4; gl_FragColor = vec4(haze(c, vW - cameraPosition, thick), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
function sprites(n, mat) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = 0;
  for (const [k, z] of [['start', 3], ['push', 3], ['life', 4]]) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(n * z), z).setUsage(THREE.DynamicDrawUsage));
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 2; m.visible = false; return m;
}
const rnd = (a, b) => a + Math.random() * (b - a);

export class Spray {
  // water: the Water (its look, and where it falls)
  constructor(water) {
    this.water = water; const u = water.mat.uniforms; this.time = 0; this.rings = u.rings.value; this.ringing = u.ringing; this.nextRing = 0;
    this.mat = new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, uniforms: { ...SHADE, time: u.time, thick: u.thick, sun: u.sun, coarse: u.coarse, span: u.span } });
    this.mist = sprites(MIST, this.mat); this.drops = sprites(DROPS, this.mat); this.group = new THREE.Group(); this.group.add(this.mist, this.drops); this.next = 0; this.until = 0; this.fresh = 0; this.who = new Map();
  }
  setMap(map) {   // mist: a little all the way down a fall, and clouds of it at the foot
    this.map = map; this.who.clear(); this.until = 0; this.ringing.value = 0; const at = new Map(), key = (x, z) => `${Math.round(x / CELL)},${Math.round(z / CELL)}`, F = this.water.falls, foot = [], along = [];
    for (const f of F) at.set(key(f.x, f.z), f);
    for (const f of F) { if (f.fall < 0.3 || f.depth < 0.2) continue; let low = true; for (const d of [4, 8]) { const q = at.get(key(f.x + f.dx * d, f.z + f.dz * d)); if (q && q.fall > 0.3) low = false; } (low ? foot : along).push(f); }
    const some = (list, n) => { const s = Math.max(1, list.length / n), o = []; for (let i = 0; i < list.length && o.length < n; i += s) o.push(list[Math.floor(i)]); return o; }, g = this.mist.geometry; let n = 0;
    const put = (f, size, life, up, out) => { const i = n++; g.attributes.start.setXYZ(i, f.x, f.y + size * 0.2, f.z); g.attributes.push.setXYZ(i, f.dx * out, up, f.dz * out); g.attributes.life.setXYZW(i, i * 0.37, life, size, 2); };
    const low = some(foot, 60); for (const f of low) for (let k = 0; k < 3 && n < MIST; k++) put(f, 2 + (k * 1.4) + Math.min(1.5, f.fall), 3 + k * 0.7, 1 + k * 0.45, 2.2); for (const f of some(along, MIST - n)) put(f, 1.1 + Math.min(1.4, f.fall), 1.7, 0.5, 2.8);
    g.instanceCount = n; this.mist.visible = n > 0; for (const k of ['start', 'push', 'life']) g.attributes[k].needsUpdate = true;
  }
  add(x, y, z, vx, vy, vz, life, size, kind) {
    const g = this.drops.geometry.attributes, i = this.next; this.next = (i + 1) % DROPS; g.start.setXYZ(i, x, y, z); g.push.setXYZ(i, vx, vy, vz); g.life.setXYZW(i, this.time, life, size, kind); this.until = Math.max(this.until, this.time + life); this.fresh++;
  }
  ring(x, z, power) { this.rings[this.nextRing].set(x, z, this.time, power); this.nextRing = (this.nextRing + 1) % RINGS; this.ringing.value = this.time + 3; }
  // something hit the water: power about 0.3 for a step, 1 for a jump or a grenade; (vx, vz): how it moved
  splash(x, y, z, power, vx = 0, vz = 0) {
    this.ring(x, z, 0.25 + power * 0.5); const n = Math.round(14 + power * 70);
    for (let i = 0; i < n; i++) { const a = rnd(0, 6.283), k = Math.random(), o = (0.15 + (1 - k) * rnd(0.6, 1.1)) * (0.6 + power * 1.1), up = (0.7 + k * k * 2.1 + rnd(0, 0.5)) * (0.7 + power * 0.9);   // (some high in the middle, most low and outwards)
       this.add(x + Math.sin(a) * 0.12, y + 0.02, z + Math.cos(a) * 0.12, Math.sin(a) * o + vx * 0.45, up, Math.cos(a) * o + vz * 0.45, up / 4.9 + 0.05, (0.0025 + Math.random() ** 3 * 0.009) * (1 + power * 0.3), 0); }
    for (let i = 0; i < 1 + power * 3; i++) this.add(x + rnd(-0.15, 0.15), y + 0.1, z + rnd(-0.15, 0.15), vx * 0.3 + rnd(-0.4, 0.4), rnd(0.4, 1) * (0.5 + power), vz * 0.3 + rnd(-0.4, 0.4), rnd(0.45, 0.8), 0.22 + power * 0.4, 1);
  }
  // bodies: whoever may be standing in water
  update(time, bodies, eye, second = null) {
    const dt = time - this.time; this.time = time; if (dt < 0 || dt > 1) this.who.clear();
    for (const b of bodies) {
      if ((b.x - eye.x) ** 2 + (b.z - eye.z) ** 2 > 3600 && !(second && (b.x - second.x) ** 2 + (b.z - second.z) ** 2 < 3600)) continue; const k = b.id ?? b, w = waterAt(this.map, b.x, b.z), depth = w === null ? 0 : w - Math.max(b.y, heightAt(this.map, b.x, b.z)); let q = this.who.get(k);
      if (!q) this.who.set(k, (q = { x: b.x, y: b.y, z: b.z, depth, gone: 0, idle: 0, seen: time, foot: 1 })); const mx = b.x - q.x, mz = b.z - q.z, moved = Math.hypot(mx, mz), vy = dt > 0 ? (b.y - q.y) / dt : 0; q.seen = time;
      if (depth > 0.03 && moved < 3) {
        const v = dt > 0 ? moved / dt : 0; q.gone += moved; q.idle += dt;
        if (q.depth <= 0.03 && vy < -1.5) { this.splash(b.x, w, b.z, Math.min(1.2, -vy * 0.22), 0, 0); q.gone = 0; }
        else if (b.swim && depth > 1.7) q.gone = 0;   // (under water)
        else if (q.gone > 0.42 + v * 0.13) { const s = 0.13 * q.foot, l = moved || 1; q.foot = -q.foot; q.gone = 0; q.idle = 0; this.splash(b.x + mz / l * s + mx / l * 0.2, w, b.z - mx / l * s + mz / l * 0.2, Math.min(0.75, 0.08 + v * 0.11) * Math.min(1, 0.4 + depth), mx / (dt || 1), mz / (dt || 1)); }
        else if (q.idle > 1.6) { q.idle = 0; this.ring(b.x, b.z, 0.1); }
      }
      q.x = b.x; q.y = b.y; q.z = b.z; q.depth = depth;
    }
    for (const [k, q] of this.who) if (time - q.seen > 1) this.who.delete(k);
    const m = this.drops, g = m.geometry; m.visible = time < this.until; g.instanceCount = DROPS; if (this.fresh) { this.fresh = 0; for (const k of ['start', 'push', 'life']) g.attributes[k].needsUpdate = true; }
  }
}
