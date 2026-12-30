// What an explosion looks like: the flash, a ball of fire that turns to smoke, earth thrown up, a scorched patch where the
// grass is gone, light on everything around, and fires that go on burning. Drawn with the puffs of sparks.js, through
// fight.js; what a blast does to anyone is the server's (shared/blast.js).
import * as THREE from 'three';
import { BLASTS, BOOM } from '/shared/blast.js';
import { struck } from '/shared/bullets.js';
import { Q } from './quality.js';
import { heightAt, waterAt } from '/shared/terrain.js';
import { SHADE } from './light.js';
import { FILMS } from './films.js';

const rnd = (a, b) => a + Math.random() * (b - a), MARKS = 28, SIDE = 9;
const SLOW = { slow: 0.75, life: 3.17 };   // (the fire is over in a blink in the film)
const MIDDLE = 0.15;   // how far up its film's picture the ball of fire has its middle
// what flies off what was hit: metal, a trunk's splinters, a wall's crumbs
const PIECES = { metal: { long: 2, sparks: 60, bits: 26, size: 0.055, c: [[0.05, 0.05, 0.05], [0.16, 0.16, 0.15], [0.1, 0.11, 0.07]] }, wood: { long: 4, sparks: 18, bits: 44, size: 0.06, c: [[0.34, 0.24, 0.13], [0.2, 0.13, 0.07], [0.5, 0.38, 0.22]] }, solid: { long: 1, sparks: 24, bits: 40, size: 0.07, c: [[0.4, 0.38, 0.35], [0.25, 0.24, 0.22]] }, none: { long: 1.5, sparks: 34, bits: 12, size: 0.03, c: [[0.05, 0.05, 0.05]] } };
const EARTH = { grass: [[0.3, 0.25, 0.17], [0.11, 0.085, 0.055]], mud: [[0.17, 0.13, 0.09], [0.08, 0.06, 0.04]], sand: [[0.62, 0.53, 0.38], [0.5, 0.42, 0.3]], snow: [[0.88, 0.91, 0.96], [0.4, 0.38, 0.36]], rock: [[0.48, 0.46, 0.43], [0.28, 0.27, 0.25]] };
export class Blasts {
  constructor(fight, world, sound) {
    this.fight = fight; this.world = world; this.sound = sound; this.fires = []; this.lights = []; this.marks = []; this.next = 0; this.time = 0;
    // the scorched patches: small nets laid over the land, all in one draw call; they darken what is under them
    const n = MARKS * SIDE * SIDE, g = new THREE.BufferGeometry(), at = [], idx = []; for (let k = 0; k < MARKS; k++) for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) { at.push(i / (SIDE - 1) * 2 - 1, j / (SIDE - 1) * 2 - 1, k); if (i && j) { const q = k * SIDE * SIDE + j * SIDE + i; idx.push(q, q - SIDE - 1, q - 1, q, q - SIDE, q - SIDE - 1); } }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('at', new THREE.Float32BufferAttribute(at, 3)); g.setIndex(idx);
    this.patch = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, side: THREE.DoubleSide,
      vertexShader: 'attribute vec3 at; varying vec3 vAt; varying float near; void main(){ vAt = at; vec4 v = modelViewMatrix * vec4(position, 1.); near = 1. - smoothstep(140., 230., -v.z); gl_Position = projectionMatrix * v; }',
      fragmentShader: 'varying vec3 vAt; varying float near; void main(){ float a = atan(vAt.y, vAt.x), s = vAt.z * 1.7, r = length(vAt.xy) * (1. + .1 * sin(a * 5. + s) + .07 * sin(a * 11. - s * 3.) + .05 * sin(a * 23. + s * 5.)); float ray = .5 + .5 * sin(a * 17. + s * 7.) * sin(a * 7. - s), dark = smoothstep(.62, .12, r) * .8 + smoothstep(1., .35, r) * .34 * (.4 + .6 * ray); if (r > 1.) discard; gl_FragColor = vec4(mix(vec3(1.), vec3(.1, .085, .075), min(.93, dark) * near), 1.); }' }));
    this.patch.frustumCulled = false; this.patch.renderOrder = 1; this.patch.visible = false; fight.group.add(this.patch);
  }
  clear() { this.fires.length = this.lights.length = this.marks.length = 0; this.next = 0; this.patch.geometry.attributes.position.array.fill(0); this.patch.geometry.attributes.position.needsUpdate = true; this.patch.visible = false; }
  scorch(x, z, r) {
    const { map } = this.world, k = this.next, P = this.patch.geometry.attributes.position; this.next = (k + 1) % MARKS; for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) { const X = x + (i / (SIDE - 1) * 2 - 1) * r, Z = z + (j / (SIDE - 1) * 2 - 1) * r; P.setXYZ(k * SIDE * SIDE + j * SIDE + i, X, heightAt(map, X, Z) + 0.03, Z); }
    P.needsUpdate = true; this.patch.visible = true; this.marks[k] = { x, z, r };
  }
  // where: what is under it (World.under), or 'air' when it goes off high up
  boom(kind, x, y, z, eye) {
    const B = BLASTS[kind], k = B.wide, F = this.fight, { map } = this.world, wind = F.wind(), loud = Math.hypot(x - eye.x, y - eye.y, z - eye.z), far = F.near({ x, y, z }, loud), ground = heightAt(map, x, z), w = waterAt(map, x, z), wet = w !== null && w > ground + 0.15 && y < w + 0.5;
    this.world.houses.blow(x, y, z, B.reach * 1.7); this.lights.push({ x, y: y + 0.6 * k, z, t: 0, life: 0.55 * k, p: 26 * k * k }); if (far > 900) { this.sound?.boom(x, y, z, k, loud, false); return; } if (far < 200) this.world.ruins?.push(x, y, z, 5 * k, 2.6 + 2.4 * k);
    // what it struck: the ground throws up earth and is scorched; a car, a wall, a trunk or a soldier throws off its own pieces, where it was hit
    const on = wet || kind === BOOM.car || kind === BOOM.fuel ? null : struck(map, x, y, z), low = !wet && (on ? on.what === 'land' : y - ground < (kind === BOOM.car || kind === BOOM.fuel ? 1.6 : 0.6)); this.sound?.boom(x, y, z, k, loud, low);   // (earth rains down only where the ground was struck)
    const near = far < 130 ? 1 : far < 300 ? 0.6 : 0.35, many = (n) => Math.ceil(n * near), [dust, clod] = EARTH[low ? this.world.under(x, z) : 'rock'] || EARTH.grass;
    if (!wet && !low) { this.burst(k, x, y, z, on, { wind, near: many, far }); return; }
    if (wet) { for (let i = 0; i < many(9); i++) this.world.spray.splash(x + rnd(-1, 1) * k, w, z + rnd(-1, 1) * k, rnd(1.4, 2.6) * k, rnd(-1.5, 1.5), rnd(-1.5, 1.5)); for (let i = 0; i < many(12); i++) F.bit({ x, y: w + 0.2, z, vx: rnd(-1.6, 1.6), vy: rnd(4, 12) * k, vz: rnd(-1.6, 1.6), wind, life: rnd(0.9, 1.8), size: 0.4 * k, grow: rnd(1, 1.9) * k, c: [0.78, 0.83, 0.87], a: 0.5, drag: 1.4, fall: 5 }); }
    if (low) { this.scorch(x, z, 2.1 * k); F.chip(x, z); }
    if (FILMS.ready) { this.film(k, x, y, z, { wet, low, w, ground, wind, dust, clod, near: many, far }); if (kind === BOOM.fuel) this.giant(x, ground, z, wind, many); if (kind === 0 && low) this.burn(x, ground, z, 0.42, 7); return; }
    // smoke first, the fire over it: when the fire is gone the smoke is what is left
    const cloud = (n, o) => { for (let i = 0; i < n; i++) F.bit(o(i)); };
    cloud(many(22), () => { const a = rnd(0, 6.28), v = rnd(0.5, 3.4) * k; return { x: x + Math.cos(a) * 0.4 * k, y: y + rnd(0, 0.9) * k, z: z + Math.sin(a) * 0.4 * k, vx: Math.cos(a) * v, vy: rnd(1.2, 5.5) * k, vz: Math.sin(a) * v, wind, life: rnd(2.6, 6.4) * (0.6 + 0.4 * k), size: 0.6 * k, grow: rnd(1.7, 3.3) * k, c: (() => { const g = rnd(0.055, 0.15); return [g, g * 0.96, g * 0.9]; })(), a: rnd(0.85, 1), thick: 1, drag: 1.5, lift: 0.5 }; });
    if (low) { cloud(many(14), (i) => { const a = i / 14 * 6.28 + rnd(-0.2, 0.2), v = rnd(7, 12) * k; return { x, y: ground + 0.25, z, vx: Math.cos(a) * v, vy: rnd(0.2, 1), vz: Math.sin(a) * v, wind, life: rnd(1, 2.4), size: 0.3 * k, grow: rnd(1.2, 2.1) * k, c: dust, a: SHADE.wet.value > 0.35 ? 0.3 : 0.7, thick: 1, drag: 4.2 }; });   // (along the ground)
      cloud(many(13), () => ({ x: x + rnd(-0.3, 0.3), y: ground + 0.2, z: z + rnd(-0.3, 0.3), vx: rnd(-2.4, 2.4) * k, vy: rnd(5, 15) * k, vz: rnd(-2.4, 2.4) * k, wind, life: rnd(0.8, 1.7), size: 0.25 * k, grow: rnd(0.7, 1.5) * k, c: clod, a: 1, thick: 1, drag: 1.6, fall: 7 }));   // (earth thrown straight up)
      if (far < 150) cloud(many(46), () => { const a = rnd(0, 6.28), v = rnd(2, 9) * k; return { x, y: ground + 0.15, z, vx: Math.cos(a) * v, vy: rnd(4, 14) * k, vz: Math.sin(a) * v, life: rnd(1, 2.3), size: rnd(0.02, 0.085) * k, c: clod, a: 1, kind: 2, fall: 9.8, drag: 0.25 }; }); }
    cloud(many(16), () => { const a = rnd(0, 6.28), up = rnd(-0.1, 1), v = rnd(2, 7.5) * k, c = Math.sqrt(1 - Math.min(1, up * up)); return { x, y: y + 0.25 * k, z, vx: Math.cos(a) * c * v, vy: up * v + 1.5, vz: Math.sin(a) * c * v, life: rnd(0.28, 0.7) * (0.7 + 0.4 * k), size: 0.45 * k, grow: rnd(0.8, 1.7) * k, fire: 1, drag: 4.5, lift: 2 }; });
    if (far < 260) cloud(many(26), () => { const a = rnd(0, 6.28), v = rnd(9, 30) * k, up = rnd(0.05, 0.95); return { x, y: y + 0.2, z, vx: Math.cos(a) * v * (1 - up * 0.6), vy: up * v, vz: Math.sin(a) * v * (1 - up * 0.6), life: rnd(0.25, 0.95), size: 0.006, c: [7, 3.6, 1.1], a: 0, kind: 3, fall: 9.8, drag: 1.4 }; });
    F.bit({ x, y: y + 0.4 * k, z, vx: 0, vy: 0, vz: 0, life: 0.09, size: 3.4 * k, grow: 2 * k, c: [16, 11, 6], a: 0, kind: 'flash' }); if (kind === 0 && low) this.burn(x, ground, z, 0.42, 7);
  }
  // it went off above the ground, against `on` (its place and the way it faces, shared/bullets.js; null: in the open)
  burst(k, x, y, z, on, { wind, near, far }) {
    const F = this.fight, n = on ? [on.nx, on.ny, on.nz] : [0, 0, 0], open = !on, cloud = (q, o) => { for (let i = 0; i < q; i++) F.bit(o(i)); }, P = PIECES[on?.what] || PIECES.none;
    // a direction away from what was hit: anywhere on that side, or anywhere at all in the open
    const away = () => { let a, b, c, l; do { a = rnd(-1, 1); b = rnd(-1, 1); c = rnd(-1, 1); l = Math.hypot(a, b, c); } while (l > 1 || l < 0.1); a /= l; b /= l; c /= l; const d = a * n[0] + b * n[1] + c * n[2]; if (!open && d < 0) { a -= 2 * d * n[0]; b -= 2 * d * n[1]; c -= 2 * d * n[2]; } a += n[0] * 0.55; b += n[1] * 0.55; c += n[2] * 0.55; l = Math.hypot(a, b, c) || 1; return [a / l, b / l, c / l]; };
    const X = x + n[0] * 0.5 * k, Y = y + n[1] * 0.5 * k, Z = z + n[2] * 0.5 * k, house = on?.what === 'solid', size = (house ? 5.6 : 7.6) * k;   // (against a house its smoke is thin and soon gone: what falls is to be seen)
    if (FILMS.ready) F.bit({ film: 'explosion', x: X, y: Y - size * MIDDLE, z: Z, vx: n[0] * 1.2, vy: 0, vz: n[2] * 1.2, wind: [wind[0] * 0.25, wind[1] * 0.25], drag: 0.5, size: size / 2, life: FILMS.of.explosion.duration, a: 1, c: null, tall: Math.random() < 0.5 ? 1 : -1, ...(house ? { life: 1.5, fade: 0.95 } : SLOW) });
    // the flash of fire leaps out from what was hit; the film of the ball that turns to smoke comes in under it
    cloud(near(FILMS.ready ? 9 : 14), () => { const [a, b, c] = away(), v = rnd(4, 11) * k; return { x: X, y: Y, z: Z, vx: a * v, vy: b * v, vz: c * v, life: rnd(0.3, 0.7), size: 0.45 * k, grow: rnd(0.8, 1.6) * k, fire: 1, drag: 4.5, lift: 2 }; });
    cloud(near(house ? 3 : FILMS.ready ? 7 : 16), () => { const [a, b, c] = away(), v = rnd(1, 4) * k, g = rnd(0.06, 0.14); return { wait: FILMS.ready ? rnd(0.25, 0.8) : 0, x: X + a * 0.5 * k, y: Y + b * 0.5 * k, z: Z + c * 0.5 * k, vx: a * v, vy: b * v + 0.6, vz: c * v, wind, life: rnd(2.6, 5.5), size: 0.5 * k, grow: rnd(1.4, 2.6) * k, c: [g, g * 0.97, g * 0.93], a: rnd(0.35, 0.6), drag: 1.6, lift: 0.4 }; });
    if (far < 260) cloud(near(P.sparks), () => { const [a, b, c] = away(), v = rnd(8, 30) * k; return { x: X, y: Y, z: Z, vx: a * v, vy: b * v + 1.5, vz: c * v, life: rnd(0.3, 1.1), size: 0.006, c: [7, 3.8, 1.3], a: 0, kind: 3, fall: 9.8, drag: 1.2 }; });
    if (far < 150) cloud(near(P.bits), (i) => { const [a, b, c] = away(), v = rnd(3, 13) * k; return { x: X, y: Y, z: Z, vx: a * v, vy: b * v + rnd(0.5, 3), vz: c * v, life: rnd(0.9, 2), size: rnd(P.size * 0.3, P.size) * k, c: P.c[i % P.c.length], a: 1, kind: 2, long: P.long * rnd(0.6, 1.4), fall: 9.8, drag: 0.35 }; });
    F.bit({ x: X, y: Y, z: Z, vx: 0, vy: 0, vz: 0, life: 0.09, size: 3 * k, grow: 2 * k, c: [16, 11, 6], a: 0, kind: 'flash' });
  }
  // the same with films: the ball of fire and its smoke, the ring of dust or the column of water, and round them what a flat
  // picture can't be: earth and sparks that fly at you, and smoke that hangs on and drifts off when the film is over
  film(k, x, y, z, { wet, low, w, ground, wind, dust, clod, near, far }) {
    // (with others already over the picture, a blast makes do with one film: what it leaves out would lie behind them)
    const F = this.fight, crowded = F.crowd > 0.75 * Q.effects, cloud = (n, o) => { for (let i = 0; i < n; i++) F.bit(o(i)); }, side = Math.random() < 0.5 ? 1 : -1, foot = low ? ground - 0.1 : y - 1.6 * k, show = (film, size, o = {}) => F.bit({ film, x, y: foot, z, vx: 0, vy: 0, vz: 0, wind: [wind[0] * 0.25, wind[1] * 0.25], drag: 0.5, size: size * k / 2, life: FILMS.of[film].duration, a: 1, c: null, tall: side, ...o });
    if (wet) { show('water_burst', 8.5, { y: w - 0.1, tall: side * 1.15 }); if (k > 1.5 && !crowded) show('water_burst', 6, { x: x + rnd(-1, 1) * k, z: z + rnd(-1, 1) * k, y: w - 0.1, tall: -side, wait: 0.06 }); }
    if (low) show('dust_ring', 10, { c: dust, a: SHADE.wet.value > 0.35 ? 0.4 : 0.95, tall: -side });
    if (!wet) { show('explosion', 9.2, SLOW); if (k > 1.5 && !crowded) show('explosion', 6.6, { ...SLOW, x: x + rnd(-1.2, 1.2) * k, z: z + rnd(-1.2, 1.2) * k, tall: -side, wait: 0.05 }); cloud(near(7), () => { const g = rnd(0.07, 0.15), a = rnd(0, 6.28), r = rnd(0.2, 1.2) * k; return { x: x + Math.cos(a) * r, y: y + rnd(1.2, 3.4) * k, z: z + Math.sin(a) * r, vx: 0, vy: rnd(0.4, 0.9), vz: 0, wind, wait: rnd(0.5, 1.1), life: rnd(3.5, 7), size: 0.7 * k, grow: rnd(1.6, 2.8) * k, c: [g, g * 0.96, g * 0.9], a: rnd(0.3, 0.5), drag: 0.6, lift: 0.25 }; }); }
    if (low) { cloud(near(6), () => ({ wait: rnd(0.16, 0.3), x: x + rnd(-0.8, 0.8) * k, y: ground + 0.8 * k, z: z + rnd(-0.3, 0.3), vx: rnd(-2.4, 2.4) * k, vy: rnd(5, 13) * k, vz: rnd(-2.4, 2.4) * k, wind, life: rnd(0.8, 1.6), size: 0.2 * k, grow: rnd(0.5, 1.1) * k, c: clod, a: 0.6, thick: 1, drag: 1.6, fall: 7 }));
      if (far < 150) cloud(near(54), () => { const a = rnd(0, 6.28), v = rnd(2, 9) * k; return { wait: rnd(0.14, 0.22), x, y: ground + 0.15, z, vx: Math.cos(a) * v, vy: rnd(4, 14) * k, vz: Math.sin(a) * v, life: rnd(1, 2.3), size: rnd(0.02, 0.085) * k, c: clod, a: 1, kind: 2, fall: 9.8, drag: 0.25 }; }); }
    if (far < 260 && !wet) cloud(near(26), () => { const a = rnd(0, 6.28), v = rnd(9, 30) * k, up = rnd(0.05, 0.95); return { x, y: y + 0.2, z, vx: Math.cos(a) * v * (1 - up * 0.6), vy: up * v, vz: Math.sin(a) * v * (1 - up * 0.6), life: rnd(0.25, 0.95), size: 0.006, c: [7, 3.6, 1.1], a: 0, kind: 3, fall: 9.8, drag: 1.4 }; });
    F.bit({ x, y: y + 0.4 * k, z, vx: 0, vy: 0, vz: 0, life: 0.09, size: 3 * k, grow: 2 * k, c: wet ? [5, 4.6, 4] : [16, 11, 6], a: 0, kind: 'flash' });
  }
  // a whole fuel depot: more balls of fire round the first, each a moment later, one that rises over them and rolls into black smoke, burning
  // fuel thrown out in arcs, and a column of smoke that stands there long after
  giant(x, y, z, wind, near) {
    const F = this.fight, ball = (wait, dx, up, dz, size, vy = 0, o = {}) => F.bit({ film: 'explosion', wait, x: x + dx, y: y + up, z: z + dz, vx: 0, vy, vz: 0, wind: [wind[0] * 0.3, wind[1] * 0.3], drag: 0.35, size: size / 2, a: 1, c: null, tall: Math.random() < 0.5 ? 1 : -1, slow: 0.6, life: 4, ...o }), a0 = rnd(0, 6.28);
    for (let i = 0; i < 3; i++) { const a = a0 + i * 2.1; ball(0.1 + i * 0.13, Math.cos(a) * 7.5, 0, Math.sin(a) * 7.5, rnd(30, 36)); } ball(0.22, 0, 7, 0, 52, 5); ball(0.6, rnd(-2, 2), 17, rnd(-2, 2), 42, 5);
    for (let i = 0; i < near(20); i++) { const a = rnd(0, 6.28), v = rnd(7, 19); F.bit({ x, y: y + 2, z, vx: Math.cos(a) * v, vy: rnd(12, 25), vz: Math.sin(a) * v, life: rnd(1.6, 3.2), size: rnd(0.35, 0.8), grow: 0.2, fire: 1, drag: 0.25, fall: 9.8 }); }
    for (let i = 0; i < near(16); i++) { const g = rnd(0.02, 0.06); F.bit({ wait: 1 + i * 0.35, x: x + rnd(-3, 3), y: y + rnd(6, 12), z: z + rnd(-3, 3), vx: 0, vy: rnd(5, 8), vz: 0, wind, life: rnd(6, 10), size: rnd(3, 4.5), grow: rnd(1.4, 2.2), c: [g, g, g], a: rnd(0.6, 0.8), drag: 0.25, lift: 0.4 }); }
    this.scorch(x, z, 17); this.lights.push({ x, y: y + 9, z, t: 0, life: 3.5, p: 420 }); this.burn(x, y, z, 2.6, 40); for (let i = 0; i < 4; i++) { const a = a0 + i * 1.7, r = rnd(5, 10); this.burn(x + Math.cos(a) * r, y, z + Math.sin(a) * r, rnd(0.9, 1.5), rnd(14, 28)); }
  }
  // something that goes on burning: size in metres, for so many seconds
  burn(x, y, z, size, secs) { this.fires.push({ x, y, z, size, t: 0, secs, n: 0 }); if (this.fires.length > 12) this.fires.shift(); }
  // one place burning, this frame: flames, now and then smoke. Used for wrecks too
  flame(f, dt, eye) {
    const F = this.fight, far = Math.hypot(f.x - eye.x, f.z - eye.z), k = f.size, on = Math.min(1, f.t * 3, ((f.secs ?? 1e9) - f.t) / 1.5); if (far > 500 || on <= 0) return;
    if (FILMS.ready) {   // flames that stand there, more of them the wider it burns, and over them a column of smoke
      f.id ??= Math.random() * 9; const n = k > 1.1 ? 3 : k > 0.6 ? 2 : 1, S = F.stand, now = this.time + f.id; if (k > 0.55) S.push(['smoke_column', f.x, f.y + k * 0.5, f.z, 6.4 * k * (0.7 + 0.3 * on), now, 0.9 * on, null, 0.6, 1.15]);
      for (let i = 0; i < n; i++) { const a = f.id + i * 2.4, r = n > 1 ? k * 0.45 : 0; S.push(['fire', f.x + Math.cos(a) * r, f.y - 0.05 * k, f.z + Math.sin(a) * r, k * (i ? 2 : 2.7) * (0.6 + 0.4 * on), now * (1 + i * 0.13) + i, on, null, 1, i % 2 ? -1 : 1.1]); }
      f.n = (f.n || 0) + dt * 1.6; if (f.n > 1) { f.n--; const g = rnd(0.06, 0.12); if (k > 0.55) F.bit({ x: f.x, y: f.y + k * 5, z: f.z, vx: rnd(-0.2, 0.2), vy: rnd(1.4, 2.2), vz: rnd(-0.2, 0.2), wind: F.wind(), life: rnd(4, 7), size: 0.9 * k, grow: rnd(1.6, 2.6) * k, c: [g, g, g], a: 0.4 * on, drag: 0.5, lift: 0.3 }); } return;
    }
    f.n = (f.n || 0) + dt * (far < 120 ? 11 : 7); const wind = F.wind();
    while (f.n > 1) { f.n--; const r = k * 0.5, l = 0.12 + 0.05 * Math.hypot(...wind); F.bit({ x: f.x + rnd(-r, r), y: f.y + rnd(-0.05, 0.25) * k, z: f.z + rnd(-r, r), vx: 0, vy: 0, vz: 0, life: rnd(0.6, 1.3), size: rnd(0.55, 1.1) * k * on, fire: 1, tongue: rnd(1.4, 2.4), lean: [wind[0] * l, wind[1] * l] });
      if (Math.random() < 0.34) { const g = rnd(0.05, 0.11); F.bit({ x: f.x + rnd(-r, r), y: f.y + k * 1.1, z: f.z + rnd(-r, r), vx: rnd(-0.2, 0.2), vy: rnd(1.6, 2.8), vz: rnd(-0.2, 0.2), wind, life: rnd(3, 6), size: 0.4 * k, grow: rnd(1, 2) * k, c: [g, g, g], a: 0.8 * on, thick: 1, drag: 0.5, lift: 0.5 }); } }
  }
  fume(f, dt, eye) { f.n = (f.n || 0) + dt * 7; const wind = this.fight.wind(); while (f.n > 1) { f.n--; if (Math.hypot(f.x - eye.x, f.z - eye.z) < 300) this.fight.bit({ x: f.x + rnd(-0.3, 0.3), y: f.y, z: f.z + rnd(-0.3, 0.3), vx: 0, vy: rnd(1, 1.8), vz: 0, wind, life: rnd(1.5, 3.2), size: 0.15, grow: rnd(0.6, 1.1), c: [0.2, 0.2, 0.2], a: 0.35, drag: 0.6, lift: 0.4 }); } }
  update(dt, eye) {
    this.time += dt; for (const f of this.fires) { f.t += dt; this.flame(f, dt, this.world.nearer(eye, f)); } this.fires = this.fires.filter((f) => f.t < f.secs); for (const l of this.lights) l.t += dt; this.lights = this.lights.filter((l) => l.t < l.life);
    // one light for everything: the brightest thing there is, seen from here
    let best = null, tint = null, most = 0.004; const see = (x, y, z, p, c = null) => { const v = p / (30 + (x - eye.x) ** 2 + (y - eye.y) ** 2 + (z - eye.z) ** 2); if (v > most) { most = v; best = [x, y, z, p]; tint = c; } }, dark = 0.12 + 0.88 * SHADE.night.value; for (const l of this.lights) see(l.x, l.y, l.z, l.p * (1 - l.t / l.life) ** 2 * (0.35 + 0.65 * SHADE.night.value)); for (const f of [...this.fires, ...(this.wrecks || []), ...(this.wild || [])]) see(f.x, f.y + f.size, f.z, 15 * f.size * dark * (0.8 + 0.2 * Math.sin(this.time * 17 + f.x) * Math.sin(this.time * 7.3)));
    for (const f of this.signals || []) see(f.x, f.y, f.z, f.p * (0.35 + 0.65 * SHADE.night.value), f.c); if (!best && this.signals?.length) { const f = this.signals.reduce((a, b) => (Math.hypot(a.x - eye.x, a.z - eye.z) < Math.hypot(b.x - eye.x, b.z - eye.z) ? a : b)); best = [f.x, f.y, f.z, f.p * (0.35 + 0.65 * SHADE.night.value)]; tint = f.c; }   // (a flare lights its ground however far off, if nothing else shines)
    if (this.lamp?.p) see(this.lamp.x, this.lamp.y, this.lamp.z, this.lamp.p, this.lamp.c); if (tint) SHADE.emberCol.value.fromArray(tint); else SHADE.emberCol.value.set(1, 0.5, 0.17); if (best) SHADE.glowAt.value.set(...best); else SHADE.glowAt.value.w = 0;
    // the grass is gone where it burned (the nearest few)
    const U = this.world.grass?.uniforms.burnt?.value; if (U) { const l = this.marks.filter(Boolean).sort((a, b) => Math.hypot(a.x - eye.x, a.z - eye.z) - Math.hypot(b.x - eye.x, b.z - eye.z)); U.forEach((v, i) => { const m = l[i]; if (m) v.set(m.x, m.z, m.r); else v.set(1e6, 0, 1); }); }
  }
}

