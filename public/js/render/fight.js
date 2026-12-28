// What shooting looks like: tracers, flashes and smoke at the barrel, spent casings, and what a bullet throws up where it
// lands. Bullets here only show: they fly by the server's own rules (shared/bullets.js), but the server decides hits.
// Flashes, dust from bullets and tracers are simple shapes made in code; what explodes or burns is filmed (films.js).
import { atHand } from '/shared/repair.js';
import { toWorld } from '/shared/houses.js';
import { Q } from './quality.js';
import * as THREE from 'three';
import { fly, lost, strike } from '/shared/bullets.js';
import { heightAt } from '/shared/terrain.js';
import { kindOf, topAt as floorAt } from '/shared/houses.js';
import { FUSE, toss, BOOM } from '/shared/blast.js';
import { GUNS, LOBS } from '/shared/weapons.js';
import { SHADE, lit } from './light.js';
import { Blasts } from './blast.js';
import { Skidmarks } from './skidmarks.js';
import { StrikeView } from './strikes.js';
import { FILMS } from './films.js';
import { SMOKE, cloudsOf } from '/shared/smoke.js';

const FLAK = 16;   // (the shells of the anti-air guns, weapons.js)
const rnd = (a, b) => a + Math.random() * (b - a), BITS = 1100, COVER = 2.2, HOLES = 160, CASES = 40, v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), m1 = new THREE.Matrix4(), ONE = new THREE.Vector3(1, 1, 1), Z = new THREE.Vector3(0, 0, 1), NONE = new THREE.Matrix4().makeScale(0, 0, 0);
// dust: colour of the cloud, clod: of the bits that fly, n: how many of each; hole: how wide a mark it leaves (m)
const madeOf = (h, b) => { const k = kindOf(b); return k === 'floor' || /^(stairs|rail)/.test(k) ? 'boards' : k === 'roof' || k === 'eaves' || k === 'ridge' ? 'stone' : k === 'inner' ? 'plaster' : ['plaster', 'stone', 'boards'][h.m || 0]; };
const ON = {
  grass: { dust: [0.3, 0.25, 0.17], clod: [0.12, 0.1, 0.06], n: [4, 14], hole: 0.05 }, mud: { dust: [0.16, 0.12, 0.08], clod: [0.09, 0.07, 0.045], n: [2, 12], hole: 0.06 }, sand: { dust: [0.62, 0.53, 0.38], clod: [0.5, 0.42, 0.3], n: [5, 7], hole: 0.06 },
  snow: { dust: [0.9, 0.93, 0.97], clod: [0.85, 0.9, 0.96], n: [5, 8], hole: 0.05 }, rock: { dust: [0.5, 0.48, 0.45], clod: [0.3, 0.29, 0.27], n: [4, 7], hole: 0.04, sparks: 5 }, metal: { dust: [0.3, 0.29, 0.27], clod: [0.2, 0.2, 0.18], n: [1, 2], hole: 0, sparks: 9 }, wood: { dust: [0.36, 0.28, 0.19], clod: [0.4, 0.27, 0.15], n: [3, 9], hole: 0.04 }, solid: { dust: [0.34, 0.29, 0.22], clod: [0.26, 0.21, 0.15], n: [3, 7], hole: 0.034, sparks: 2 },
  plaster: { dust: [0.66, 0.62, 0.55], clod: [0.6, 0.56, 0.48], n: [6, 12], hole: 0.085 }, stone: { dust: [0.46, 0.44, 0.41], clod: [0.32, 0.31, 0.29], n: [4, 8], hole: 0.04, sparks: 5 }, boards: { dust: [0.36, 0.28, 0.19], clod: [0.45, 0.31, 0.18], n: [2, 14], hole: 0.03 },   // (houses, by what they are built of)
};
export class Fight {
  constructor(world, sound = null) {
    this.world = world; this.sound = sound; this.shots = []; this.bits = []; this.stand = []; this.glints = []; this.flashes = []; this.group = new THREE.Group(); this.cases = []; this.nextHole = 0; this.nextCase = 0;
    // marks darken what is under them, so they are right in any light without working it out
    const hole = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor,
      vertexShader: 'varying vec2 at; varying float near; varying float seed; void main(){ at = position.xy * 2.; seed = fract(instanceMatrix[3].x * 7.13 + instanceMatrix[3].z * 3.71) * 6.28; vec4 v = modelViewMatrix * instanceMatrix * vec4(position, 1.); near = 1. - smoothstep(25., 55., -v.z); gl_Position = projectionMatrix * v; }',
      fragmentShader: 'varying vec2 at; varying float near; varying float seed; void main(){ float a = atan(at.y, at.x), r = length(at) * (1. + .16 * sin(a * 3. + seed) + .1 * sin(a * 7. - seed * 2.)); if (r > 1.) discard; float dark = smoothstep(.42, .22, r) * .88 + smoothstep(1., .3, r) * .34; gl_FragColor = vec4(vec3(1. - min(.93, dark) * near), 1.); }' });
    this.holes = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), hole, HOLES); this.holes.frustumCulled = false; this.holes.count = 0; this.holes.renderOrder = 1; this.holes.visible = false;
    const steel = new THREE.MeshStandardMaterial({ color: 0x4a5138, roughness: 0.6, metalness: 0.3 }), warhead = new THREE.LatheGeometry([[0, -0.3], [0.025, -0.3], [0.03, 0.02], [0.042, 0.06], [0.042, 0.2], [0.014, 0.34], [0, 0.36]].map(([r, y]) => new THREE.Vector2(r, y)), 10).rotateX(Math.PI / 2); lit(steel); this.shell = [warhead, steel];
    const brass = new THREE.MeshStandardMaterial({ color: 0xb08d3c, metalness: 0.85, roughness: 0.35 }); lit(brass); this.brass = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0055, 0.006, 0.042, 7), brass, CASES); this.brass.frustumCulled = false; this.brass.visible = false; for (let i = 0; i < CASES; i++) this.brass.setMatrixAt(i, NONE); this.group.add(this.holes, this.brass);
    this.nades = []; this.model = null; this.alone = false; this.blasts = new Blasts(this, world, sound); this.strikes = new StrikeView(world, this, sound); this.skids = new Skidmarks(this.group); world.scene.add(this.group); world.fight = this;   // model: a grenade to copy; alone: no server to say where things go off (the benchmark)
  }
  clear() { for (const g of this.nades || []) this.group.remove(g.o); this.nades = []; for (const q of this.shots) if (q.o) this.group.remove(q.o); this.blasts.clear(); this.strikes.clear(); this.skids.clear(); this.shots.length = this.bits.length = this.flashes.length = this.cases.length = 0; this.holes.count = this.nextHole = 0; this.holes.visible = this.brass.visible = false; }
  // a grenade in the air: g as shared/blast.js makes it
  nade(g, own, id) { if (!this.model) return; const o = this.model.clone(true); o.position.set(g.x, g.y, g.z); this.group.add(o); if (this.secret?.(id)) o.visible = false; this.nades.push({ g, o, id, own, w: new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize(), spin: rnd(7, 13) }); if (own) this.sound?.pin(); }
  // the server says something went off: what was on its way to it is gone
  boom(kind, x, y, z, by, eye) {
    if (kind === 1) { let k = -1, d = 12; this.nades.forEach((q, i) => { const l = Math.hypot(q.g.x - x, q.g.y - y, q.g.z - z) + (q.id === by ? 0 : 6); if (l < d) { d = l; k = i; } }); if (k >= 0) this.group.remove(this.nades.splice(k, 1)[0].o); }
    if (kind === 0 || kind === BOOM.launched || kind === BOOM.shell) { const k = this.shots.findIndex((q) => q.o && q.id === by && GUNS[q.b.gun].blast === kind); if (k >= 0) this.group.remove(this.shots.splice(k, 1)[0].o); } this.blasts.boom(kind, x, y, z, eye || this.eye || { x, y, z });
  }
  chip(x, z) { for (let i = this.holes.count - 1; i >= 0; i--) { this.holes.getMatrixAt(i, m1); if (Math.hypot(m1.elements[12] - x, m1.elements[14] - z) < 2) this.holes.setMatrixAt(i, NONE); } this.holes.instanceMatrix.needsUpdate = true; }   // (bullet marks go with the ground they were in)
  rocket(b, view, own, id, at, far) {
    if (b.gun === 14 || b.gun === 17) return this.cannon(b, view, own, id, at, far);
    const lobbed = b.gun === LOBS; this.sound?.launch(b.x, b.y, b.z, own, lobbed, !!view?.crew); if (b.met) { if (this.alone) this.boom(GUNS[b.gun].blast, b.met.x, b.met.y, b.met.z, id); return; } const l = Math.hypot(b.vx, b.vy, b.vz), d = [b.vx / l, b.vy / l, b.vz / l], o = new THREE.Mesh(this.shell[0], this.shell[1]); o.position.set(b.x, b.y, b.z); if (lobbed) o.scale.set(0.8, 0.8, 0.45); this.group.add(o);
    const hid = !!this.secret?.(id); if (hid) { o.visible = false; at = null; }
    this.shots.push({ b, id, own, o, hid, off: at ? [at.x - b.x, at.y - b.y, at.z - b.z] : [0, 0, 0], d, passed: own, laid: 0 }); if (!at || far > 260) return; this.flashes.push({ view, b: view.crew && { x: at.x, y: at.y, z: at.z }, t: 0, seed: Math.random() * 9, d });
    const wind = this.wind(); for (const [s, n] of lobbed ? [[1, 4]] : [[1, 5], [-1, 13]]) for (let i = 0; i < n; i++) { const v = rnd(3, 13) * s, g = rnd(0.5, 0.72), a = s < 0 ? 1.05 : 0; this.bit({ x: at.x - d[0] * a, y: at.y - d[1] * a, z: at.z - d[2] * a, vx: d[0] * v + rnd(-1.4, 1.4), vy: d[1] * v + rnd(-0.8, 1.2), vz: d[2] * v + rnd(-1.4, 1.4), wind, life: rnd(0.8, 2), size: 0.09, grow: rnd(0.6, 1.25), c: [g, g, g], a: 0.42, drag: 4 }); }
    if (!lobbed) for (let i = 0; i < 5; i++) this.bit({ x: at.x - d[0] * 1.05, y: at.y - d[1] * 1.05, z: at.z - d[2] * 1.05, vx: -d[0] * rnd(6, 14), vy: -d[1] * 9 + rnd(-1, 1), vz: -d[2] * rnd(6, 14), life: rnd(0.08, 0.18), size: 0.1, grow: 0.2, fire: 0.8, drag: 5 });   // (and out of the back)
  }
  // the main gun of a tank: a flash as large as a door, smoke thrown ahead and to the sides, dust beaten off the ground under
  // the barrel, and the shell, seen as a glowing point with a short tail
  cannon(b, view, own, id, at, far) {
    this.sound?.cannon(b.x, b.y, b.z, own, far); const l = Math.hypot(b.vx, b.vy, b.vz), d = [b.vx / l, b.vy / l, b.vz / l], hid = !!this.secret?.(id); if (b.met) { if (this.alone) this.boom(BOOM.shell, b.met.x, b.met.y, b.met.z, id); } else { const o = new THREE.Mesh(this.shell[0], this.shell[1]); o.position.set(b.x, b.y, b.z); o.scale.set(0.7, 0.7, 0.6); o.visible = !hid; this.group.add(o); this.shots.push({ b, id, own, o, hid, bare: true, off: at ? [at.x - b.x, at.y - b.y, at.z - b.z] : [0, 0, 0], d, passed: own, laid: 0 }); }
    if (!at || hid || far > 500) return; const { x, y, z } = at, sx = d[2], sz = -d[0], wind = this.wind(), n = far < 120 ? 1 : 0.5, white = SHADE.lying.value > 0.3; this.blasts.lights.push({ x: x + d[0], y: y + d[1], z: z + d[2], t: 0, life: 0.13, p: 30 });
    this.bit({ x: x + d[0] * 0.7, y: y + d[1] * 0.7, z: z + d[2] * 0.7, vx: 0, vy: 0, vz: 0, life: 0.08, size: 1.5, grow: 1.1, c: [15, 9, 4], a: 0, kind: 'flash' }); this.bit({ x: x + d[0] * 2.2, y: y + d[1] * 2.2, z: z + d[2] * 2.2, vx: 0, vy: 0, vz: 0, life: 0.06, size: 0.95, grow: 0.7, c: [14, 8, 3.5], a: 0, kind: 'flash' });
    for (let i = 0; i < 16 * n; i++) { const v = rnd(5, 26), a = rnd(-1.4, 1.4); this.bit({ x: x + d[0] * 0.2, y, z: z + d[2] * 0.2, vx: d[0] * v + sx * a, vy: d[1] * v + rnd(-0.9, 1.3), vz: d[2] * v + sz * a, life: rnd(0.07, 0.2), size: 0.26, grow: rnd(0.4, 0.9), fire: 0.9, drag: 6 }); }
    for (let i = 0; i < 20 * n; i++) { const side = i % 3 ? 0 : i % 2 ? 1 : -1, v = side ? rnd(5, 11) : rnd(4, 24), g = rnd(0.4, 0.6); this.bit({ x, y, z, vx: d[0] * v * (side ? 0.25 : 1) + sx * side * v + rnd(-0.8, 0.8), vy: d[1] * v + rnd(-0.4, 1.2), vz: d[2] * v * (side ? 0.25 : 1) + sz * side * v + rnd(-0.8, 0.8), wind, life: rnd(1, 2.6), size: 0.28, grow: rnd(1.1, 2.4), c: [g, g * 0.98, g * 0.94], a: 0.36, drag: 3.6, lift: 0.35 }); }
    const under = heightAt(this.world.map, x, z); if (y - under < 4.5 && far < 200) for (let i = 0; i < 18 * n; i++) { const a = rnd(0, 6.28), r = rnd(0.5, 2.6), v = rnd(2, 6), k = SHADE.wet.value > 0.35 ? 0.06 : 0.26; this.bit({ x: x + Math.sin(a) * r, y: under + 0.2, z: z + Math.cos(a) * r, vx: Math.sin(a) * v, vy: rnd(0.3, 1.5), vz: Math.cos(a) * v, wind, wait: rnd(0, 0.06), life: rnd(1.2, 2.8), size: 0.4, grow: rnd(1, 2.2), c: white ? [0.88, 0.92, 0.97] : [0.42, 0.37, 0.26], a: white ? 0.4 : k, drag: 2, lift: 0.2 }); }
  }
  // secret(id): whose shots, rockets and grenades are not to be seen, while the map is looked at (main.js); null: nobody's
  // b: the bullet (bulletOf); view: who fired it (SoldierView); own: the player's
  shot(b, view, own, id) {
    const eye = this.eye || v2.set(0, 0, 0), far = Math.hypot(b.x - eye.x, b.z - eye.z), at = view?.muzzle(v1, b) ? v1 : null; view?.recoil(); if (GUNS[b.gun].blast !== undefined) return this.rocket(b, view, own, id, at, far); this.sound?.shot(b.x, b.y, b.z, own, far, b.gun); if (b.met) { this.land(b.met, b, own); return; }
    const l = Math.hypot(b.vx, b.vy, b.vz); const hid = !!this.secret?.(id); this.shots.push({ b, id, own, hid, bright: Math.random() < 0.4, off: at ? [at.x - b.x, at.y - b.y, at.z - b.z] : [0, 0, 0], d: [b.vx / l, b.vy / l, b.vz / l], passed: own });
    if (!at || hid || far > 260 || (own && !view.group.visible && !(view.crew?.kind >= 2))) return;   // (looking through his own sight: no flash, smoke or casing against the glass)
    this.flashes.push({ view, t: 0, seed: Math.random() * 9, d: [b.vx / l, b.vy / l, b.vz / l] });
    if (far < 70) { const w = this.wind(); this.bit({ x: at.x + b.vx / l * 0.12, y: at.y, z: at.z + b.vz / l * 0.12, vx: b.vx / l * 1.6 + w[0], vy: 0.35, vz: b.vz / l * 1.6 + w[1], life: rnd(0.35, 0.7), size: 0.05, grow: 0.34, c: [0.62, 0.62, 0.62], a: 0.15, drag: 3 }); }
    if (far < 22 && !view.crew) { const y = view.group.rotation.y, a = view.lastAim ?? y, rx = -Math.cos(a), rz = Math.sin(a), port = view.grip(v2); this.cases.push({ i: this.nextCase, x: port.x, y: port.y, z: port.z, vx: rx * rnd(1.7, 2.6), vy: rnd(1.2, 2), vz: rz * rnd(1.7, 2.6), q: new THREE.Quaternion().setFromAxisAngle(UPISH, a), w: new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize(), spin: rnd(12, 28), t: 0, own }); this.nextCase = (this.nextCase + 1) % CASES; }
  }
  // a stroke of someone's repair tool: sparks where he holds it (shared/repair.js), or only its small flame
  mend(map, s, own) {
    const at = atHand(map, s), eye = this.eye || s; let p = at?.met, on = !!at?.car; if (at?.list?.length) { const b = at.list[0].box, [x, z] = toWorld(at.h, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2); p = { x, y: at.h.y + (b.y0 + b.y1) / 2, z }; on = true; }
    const S = Math.sin(s.aimYaw), C = Math.cos(s.aimYaw), c = Math.cos(s.aimPitch * 0.7), hx = s.x + S * (0.42 + 0.36 * c), hy = s.y + (s.crouch ? 0.86 : 1.24) + Math.sin(s.aimPitch * 0.7) * 0.36, hz = s.z + C * (0.42 + 0.36 * c), far = Math.hypot(hx - eye.x, hz - eye.z); this.sound?.mend(on ? p.x : hx, on ? p.y : hy, on ? p.z : hz, own, on); if (far > 90) return;
    for (let i = 0; i < 2; i++) this.bit({ x: hx, y: hy, z: hz, vx: S * 1.4, vy: Math.sin(s.aimPitch) * 1.4, vz: C * 1.4, life: 0.14, size: 0.018, grow: 0.02, c: [0.8, 2.2, 6], a: 0, kind: 'flash' }); if (!on) return; this.bit({ x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, life: 0.13, size: 0.1, grow: 0.08, c: [6, 4.4, 2.6], a: 0, kind: 'flash' });
    for (let i = 0; i < 9; i++) this.bit({ x: p.x, y: p.y, z: p.z, vx: rnd(-2.2, 2.2) - S, vy: rnd(0.2, 3), vz: rnd(-2.2, 2.2) - C, life: rnd(0.2, 0.6), size: 0.004, c: [6, 3.6, 1.3], a: 0, kind: 3, fall: 9.8, drag: 0.8, wait: rnd(0, 0.12) }); const w = this.wind(); this.bit({ x: p.x, y: p.y, z: p.z, vx: w[0], vy: 0.5, vz: w[1], life: rnd(0.6, 1.1), size: 0.05, grow: 0.3, c: [0.6, 0.6, 0.62], a: 0.12, drag: 1 });
  }
  wind() { const w = this.world.air.w.wind; return [0.83 * w * 2.2, 0.55 * w * 2.2]; }
  // o.film: one of films.js, `size` half its picture, o.slow: at about half speed for so long; o.wait: it starts so many seconds from now. stand: films asked for anew each frame
  // a tank's smoke (shared/smoke.js): each cloud bursts from a thrown pot, swells to its size and thins at the end
  smoke(e) {
    const w = this.wind(), wind = [w[0] * 0.12, w[1] * 0.12]; cloudsOf(e.x, e.y, e.z, e.yaw).forEach(([x, y, z], i) => {
      for (let n = 0; n < (i ? 13 : 9); n++) { const a = n * 2.4, r = Math.sqrt((n + 0.5) / 13) * SMOKE.wide * 0.62, g = rnd(0.27, 0.36); this.bit({ wait: rnd(0, 0.5), x: x + Math.cos(a) * r * 0.25, y: y - 1 + rnd(0, 0.6), z: z + Math.sin(a) * r * 0.25, vx: Math.cos(a) * r * 1.5, vy: rnd(0.4, 2.3), vz: Math.sin(a) * r * 1.5, wind, life: SMOKE.lasts / 60 + rnd(0, 3), size: 0.5, grow: rnd(2.9, 3.7), c: [g, g, g * 1.02], a: 0.92, thick: 1, drag: 2 }); }
    });
  }
  bit(o) { if (Q.effects < 1 && (o.kind === 2 || o.kind === 3) && Math.random() > Q.effects) return; if (this.bits.length >= BITS) this.bits.shift(); o.t = -(o.wait || 0); o.seed = Math.random(); o.spin = rnd(0, 6.28); this.bits.push(o); }
  // it hit the world
  land(m, b, own) {
    const eye = this.eye || m, far = Math.hypot(m.x - eye.x, m.y - eye.y, m.z - eye.z), built = m.house && madeOf(m.house, m.block), on = built ? built : m.what === 'solid' || m.what === 'wood' || m.what === 'metal' ? m.what : m.what === 'water' ? 'water' : this.world.under(m.x, m.z); this.sound?.impact(m.x, m.y, m.z, built ? (built === 'boards' ? 'wood' : 'solid') : on, far);
    if (on === 'water') { this.world.spray.splash(m.x, m.y, m.z, 0.7); return; } if (far > 420) return;
    const k = ON[on] || ON.grass, w = this.wind(), big = far > 60 ? 1.5 : 1, l = Math.hypot(b.vx, b.vy, b.vz) || 1, along = (b.vx * m.nx + b.vy * m.ny + b.vz * m.nz) / l, R = [b.vx / l - 2 * along * m.nx, b.vy / l - 2 * along * m.ny, b.vz / l - 2 * along * m.nz];   // R: the way it would glance off
    const out = (s, wide) => [m.nx * s + R[0] * s * 0.35 + rnd(-wide, wide), m.ny * s + Math.max(0, R[1]) * s * 0.35 + rnd(-wide, wide), m.nz * s + R[2] * s * 0.35 + rnd(-wide, wide)];
    for (let i = 0; i < k.n[0]; i++) { const [vx, vy, vz] = out(rnd(0.9, 4.6), 0.55); this.bit({ x: m.x + m.nx * 0.04, y: m.y + m.ny * 0.04, z: m.z + m.nz * 0.04, vx, vy, vz, wind: w, life: rnd(0.5, 1.5), size: 0.07 * big, grow: rnd(0.28, 0.62) * big, c: k.dust, a: 0.5, drag: 3.4 }); }
    if (far < 90) for (let i = 0; i < k.n[1]; i++) { const [vx, vy, vz] = out(rnd(1.4, 5.6), 1); this.bit({ x: m.x + m.nx * 0.02, y: m.y + 0.02, z: m.z + m.nz * 0.02, vx, vy: vy + 0.6, vz, life: rnd(0.4, 0.9), size: rnd(0.006, 0.022), c: k.clod, a: 1, kind: 2, fall: 9.8, drag: 0.4 }); }
    if (k.sparks && Math.random() < 0.7) for (let i = 0; i < k.sparks; i++) { const [vx, vy, vz] = out(rnd(3, 9), 2.2); this.bit({ x: m.x, y: m.y, z: m.z, vx, vy, vz, life: rnd(0.08, 0.28), size: 0.004, c: [6, 3.4, 1.2], a: 0, kind: 3, fall: 9.8, drag: 1 }); }
    if (far < 60 && k.hole) { const i = this.nextHole, s = k.hole * rnd(0.8, 1.3) * 2; this.nextHole = (i + 1) % HOLES; q1.setFromUnitVectors(Z, v1.set(m.nx, m.ny, m.nz)); m1.compose(v1.set(m.x + m.nx * 0.006, m.y + m.ny * 0.006, m.z + m.nz * 0.006), q1, v2.set(s, s, s)); this.holes.setMatrixAt(i, m1); this.holes.count = Math.max(this.holes.count, i + 1); this.holes.visible = true; this.holes.instanceMatrix.needsUpdate = true; }
  }
  // a pane broke (panes.js): most of it drops straight down in shards, some fly out to either side. (fewer each when a blast
  // breaks many: the shards would take the smoke's places)
  glass(at, w) {
    const eye = this.eye || at, far = Math.hypot(at.x - eye.x, at.y - eye.y, at.z - eye.z), e = w?.at.elements, now = performance.now(); this.panes = now - (this.paneAt || 0) < 400 ? this.panes + 1 : 1; this.paneAt = now; if (now - (this.rang || 0) > 45) { this.rang = now; this.sound?.glass(at.x, at.y, at.z, far); } if (far > 90) return;
    const n = Math.ceil(16 / (1 + this.panes / 5) * (far > 30 ? 0.5 : 1)); for (let i = 0; i < n; i++) { const a = rnd(-0.24, 0.24), v = rnd(-1.6, 1.6), g = rnd(0.55, 1.1); this.bit({ x: at.x + (e ? e[0] * a : 0), y: at.y + (e ? rnd(-0.34, 0.34) : 0), z: at.z + (e ? e[2] * a : 0), vx: (e ? e[8] * v : rnd(-1, 1)) + rnd(-0.4, 0.4), vy: rnd(-0.6, 0.9), vz: (e ? e[10] : 1) * v + rnd(-0.4, 0.4), life: rnd(0.45, 0.85), size: rnd(0.006, 0.016), long: rnd(1.6, 3.4), c: [0.62 * g, 0.72 * g, 0.72 * g], a: 1, kind: 2, fall: 9.8, drag: 0.3 }); }
  }
  flesh(x, y, z, d) { const w = this.wind(); for (let i = 0; i < 3; i++) this.bit({ x, y, z, vx: d[0] * rnd(0.2, 1.6) + rnd(-0.5, 0.5), vy: d[1] + rnd(-0.1, 0.6), vz: d[2] * rnd(0.2, 1.6) + rnd(-0.5, 0.5), wind: w, life: rnd(0.25, 0.5), size: 0.03, grow: rnd(0.12, 0.24), c: [0.2, 0.025, 0.02], a: 0.5, drag: 4, fall: 1.2 }); this.sound?.impact(x, y, z, 'body', this.eye ? Math.hypot(x - this.eye.x, z - this.eye.z) : 0); }
  // bodies: who can be hit, each with an id
  update(dt, map, bodies, eye) {
    this.eye = eye; const steps = Math.max(1, Math.ceil(dt * 60 - 0.01)), h = dt / steps;
    this.shots = this.shots.filter((q) => { const b = q.b; for (let i = 0; i < steps; i++) {
      const ax = b.x, ay = b.y, az = b.z, met = fly(map, b, h), ex = met ? met.x : b.x, ey = met ? met.y : b.y, ez = met ? met.z : b.z; this.world.houses.pierce(ax, ay, az, ex, ey, ez); let hit = null; for (const s of bodies) { if (s.id === q.id || s.dead) continue; const k = strike(s, ax, ay, az, ex, ey, ez, map); if (k && (!hit || k.t < hit.t)) hit = k; }
      if (q.o) { if (!q.hid && !q.bare) this.trail(q, ax, ay, az, ex, ey, ez); if (!hit && !met && !lost(map, b)) continue; this.group.remove(q.o); if (this.alone && (hit || met)) { const t = hit ? hit.t : 0.97; q.o = null; this.blasts.boom(GUNS[q.b.gun].blast, ax + (ex - ax) * t, ay + (ey - ay) * t, az + (ez - az) * t, eye); } return false; }
      if (!q.passed) { const dx = ex - ax, dy = ey - ay, dz = ez - az, t = Math.min(1, Math.max(0, ((eye.x - ax) * dx + (eye.y - ay) * dy + (eye.z - az) * dz) / (dx * dx + dy * dy + dz * dz || 1))), px = ax + dx * t, py = ay + dy * t, pz = az + dz * t, d = Math.hypot(px - eye.x, py - eye.y, pz - eye.z); if (t > 0 && t < 1) { q.passed = true; if (d < 9 && b.gone > 12) this.sound?.crack(px, py, pz, d); } }
      if (hit) { this.flesh(ax + (ex - ax) * hit.t, ay + (ey - ay) * hit.t, az + (ez - az) * hit.t, q.d); return false; } if (met) { this.land(met, b, q.own); return false; } if (lost(map, b)) return false;
    } return true; });
    this.nades = this.nades.filter((q) => { const { g, o } = q; for (let i = 0; i < steps; i++) { const { x, y, z } = g; toss(map, g, h); this.world.houses.pierce(x, y, z, g.x, g.y, g.z); if (g.rang > 0.8) { if (g.on === 'water') this.world.spray.splash(g.x, g.y, g.z, 0.8); else this.sound?.clink(g.x, g.y, g.z, g.on, Math.min(1, g.rang / 9)); q.spin *= 0.6; } } o.position.set(g.x, g.y - 0.01, g.z); if (!g.still) o.quaternion.premultiply(q2.setFromAxisAngle(q.w, q.spin * dt)); if (g.t < FUSE + (this.alone ? 0 : 0.8)) return true; this.group.remove(o); if (this.alone) this.blasts.boom(1, g.x, g.y, g.z, eye); return false; });
    this.strikes.update(dt, eye); this.blasts.update(dt, eye); for (const f of this.flashes) f.t += dt; this.flashes = this.flashes.filter((f) => f.t < 0.05);
    let live = 0; for (const o of this.bits) { o.t += dt; if (o.t >= o.life) continue; if (o.t < 0) { this.bits[live++] = o; continue; } if (o.lift) o.vy += o.lift * dt; const k = Math.exp(-(o.drag || 0) * dt), w = o.wind; o.vx = (w ? w[0] : 0) + (o.vx - (w ? w[0] : 0)) * k; o.vz = (w ? w[1] : 0) + (o.vz - (w ? w[1] : 0)) * k; o.vy = o.vy * k - (o.fall || 0) * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; this.bits[live++] = o; } this.bits.length = live;
    if (this.cases.length) {
      this.cases = this.cases.filter((c) => { c.t += dt; if (c.t > 6 || this.cases.length > CASES && c.t > 1) { this.brass.setMatrixAt(c.i, NONE); return false; } if (!c.still) { c.vy -= 9.8 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; const y = floorAt(map, c.x, c.z, c.y + 0.3, heightAt(map, c.x, c.z)) + 0.007; if (c.y < y) { c.y = y; if (c.vy < -1.4) { if (!c.rang) { c.rang = true; if (c.own) this.sound?.casing(c.x, c.y, c.z, this.world.under(c.x, c.z)); } c.vy *= -0.3; c.vx *= 0.5; c.vz *= 0.5; c.spin *= 0.6; } else c.still = true; } if (c.still) c.q.setFromAxisAngle(v1.set(Math.cos(c.spin), 0, Math.sin(c.spin)), Math.PI / 2); else c.q.premultiply(q2.setFromAxisAngle(c.w, c.spin * dt)); } this.brass.setMatrixAt(c.i, m1.compose(v1.set(c.x, c.y, c.z), c.q, ONE)); return true; });
      this.brass.visible = this.cases.length > 0; this.brass.instanceMatrix.needsUpdate = true;
    }
  }
  trail(q, ax, ay, az, x, y, z) {   // a rocket's: smoke that hangs in the air, and the glow at its tail
    const b = q.b, k = Math.exp(-b.gone / 18), X = x + q.off[0] * k, Y = y + q.off[1] * k, Z0 = z + q.off[2] * k; q.o.position.set(X, Y, Z0); q.o.lookAt(X + b.vx, Y + b.vy, Z0 + b.vz); q.laid += Math.hypot(x - ax, y - ay, z - az); const wind = this.wind(), thin = b.gun === LOBS, gap = thin ? 2.6 : 1.15;
    while (q.laid > gap) { q.laid -= gap; const t = q.laid / 1.75, g = rnd(0.55, 0.75); this.bit({ x: X - (x - ax) * t + rnd(-0.05, 0.05), y: Y - (y - ay) * t + rnd(-0.05, 0.05), z: Z0 - (z - az) * t + rnd(-0.05, 0.05), vx: rnd(-0.3, 0.3), vy: rnd(0, 0.4), vz: rnd(-0.3, 0.3), wind, life: thin ? rnd(0.4, 0.8) : rnd(0.9, 2.1), size: thin ? 0.03 : 0.07, grow: thin ? 0.16 : rnd(0.3, 0.6), c: [g, g, g], a: thin ? 0.2 : 0.34, drag: 1 }); }
  }
  draw(S) {   // into the world's sparks (sparks.js), once a frame
    // The glint of a scope: it flashes as the glass moves a little, never quite out while it points this way. As wide on the
    // screen however far off (or the picture's sharpness would decide who sees it), and the same on every graphics setting
    for (const g of this.glints) { const e = this.eye, d = Math.hypot(g.x - e.x, g.y - e.y, g.z - e.z), t = performance.now() / 1000 + g.seed, flash = 0.34 + 0.66 * Math.max(0, Math.sin(t * 5.3) * Math.sin(t * 3.1 + 1)) ** 1.5, l = 6 * g.k * flash; S.shine(g.x, g.y, g.z, d * 0.03 * (0.55 + 0.45 * flash) * (0.5 + 0.5 * g.k), l, l * 0.985, l * 0.94, 0.12 * Math.sin(t * 1.3)); }
    this.strikes.draw(S);
    const L = SHADE.bright.value, night = SHADE.night.value;
    // Smoke over smoke over smoke is what costs the graphics chip most: past COVER screens' worth of it, some are left out
    // (always the same ones, so nothing flickers), and more come back as it thins
    const e = this.eye, cover = (o, t) => Math.min(1, (o.tongue && !o.crown && FILMS.ready ? 4 : 1.74) * (o.size + (o.grow || 0) * Math.sqrt(t)) ** 2 / Math.max(0.6, (o.x - e.x) ** 2 + (o.y - e.y) ** 2 + (o.z - e.z) ** 2)); let sum = 0; this.crowd = 0; if (e) for (const o of this.bits) if (o.film) this.crowd += Math.min(0.7, 0.85 * o.size * o.size / Math.max(0.6, (o.x - e.x) ** 2 + (o.y - e.y) ** 2 + (o.z - e.z) ** 2)) * Math.min(1, 1.6 * (1 - Math.max(0, o.t) / o.life)); if (e) for (const o of this.bits) if (o.t >= 0 && (o.fire || (o.kind ?? 1) === 1)) sum += cover(o, o.t / o.life); const most = COVER * Q.effects, keep = Math.min(1, most / (sum || 1)), dense = Q.effects < 1 ? Math.min(1, COVER / (sum || 1)) / keep : 1;   // (dense: with less smoke chosen, each puff hides as much more)
    this.keep = keep < (this.keep ?? 1) ? keep : Math.min(keep, (this.keep ?? 1) + 0.01);
    for (const c of this.stand) S.card(...c); this.stand.length = 0;
    for (const o of this.bits) { if (o.t < 0) continue; const t = o.t / o.life; if (o.film) { S.card(o.film, o.x, o.y, o.z, o.size * 2, o.slow ? (o.t < o.slow ? o.t * 0.55 : o.t - o.slow * 0.45) : o.t, o.fade ? o.a * Math.min(1, (o.life - o.t) / o.fade) : o.a, o.c, 1, o.tall); continue; } if (this.keep < 1 && (o.fire || (o.kind ?? 1) === 1) && o.seed > this.keep && cover(o, t) > 0.004) continue; if (o.tongue && !o.crown && FILMS.ready) { const k = o.size * 3; S.card('fire', o.x, o.y, o.z, k, o.t * 1.2 + o.seed * 2.6, Math.min(1, t * 5, (1 - t) * 2.2), null, o.fire, (0.75 + o.tongue * 0.2) * (o.seed > 0.5 ? 1 : -1)); continue; } if (o.tongue) { S.puff(o.x, o.y, o.z, o.size, o.lean[0], 0, o.lean[1], 1, 4 + 0.99 * Math.min(1, t * 5, (1 - t) * 2.2) * o.fire, o.seed, o.tongue); continue; } if (o.fire) { S.puff(o.x, o.y, o.z, o.size + (o.grow || 0) * Math.sqrt(t), 1, 1, 1, 1, 3 + 0.99 * o.fire * (1 - t * t), o.seed, o.spin + t * (o.seed - 0.5) * 2); continue; } if (o.kind === 'flash') { const p = (1 - t) ** 2; S.puff(o.x, o.y, o.z, o.size + o.grow * t, o.c[0] * p, o.c[1] * p, o.c[2] * p); continue; }
      if (o.kind === 3) { S.streak(o.x, o.y, o.z, o.x + o.vx * 0.016, o.y + o.vy * 0.016, o.z + o.vz * 0.016, 0.003, 0.003, o.c[0] * (1 - t), o.c[1] * (1 - t), o.c[2] * (1 - t)); continue; }
      if (o.long) { const a = o.seed * 40 + o.t * (9 + o.seed * 16), b = o.seed * 90 + o.t * 7, c = Math.cos(b), l = o.long * o.size, x = Math.cos(a) * c * l, y = Math.sin(a) * l, z = Math.cos(a) * Math.sin(b) * l; S.streak(o.x - x, o.y - y, o.z - z, o.x + x, o.y + y, o.z + z, o.size * 0.55, o.size * 0.25, o.c[0] * L.x, o.c[1] * L.y, o.c[2] * L.z, 1 - t ** 4); continue; }   // (a splinter, turning over as it flies)
      const kind = o.kind ?? 1, full = kind === 2 ? 1 - t ** 4 : o.a * Math.min(1, t * 14) * (1 - t) ** (o.thick ? 0.8 : 1.5), a = dense > 1 && kind === 1 ? 1 - (1 - Math.min(1, full)) ** dense : full; S.puff(o.x, o.y, o.z, o.size + (o.grow || 0) * Math.sqrt(t), o.c[0] * L.x, o.c[1] * L.y, o.c[2] * L.z, Math.max(0.004, a), kind, o.seed, o.spin + t * (o.seed - 0.5)); }
    this.voices = (this.voices || []).filter((q) => this.shots.includes(q) || void q.voice.end()); for (const q of this.shots) if (q.bare) { if (q.hid) continue; const h = q.b, j = Math.exp(-h.gone / 18), x = h.x + q.off[0] * j, y = h.y + q.off[1] * j, z = h.z + q.off[2] * j, d = q.d; q.o.position.set(x, y, z); q.o.lookAt(x + h.vx, y + h.vy, z + h.vz); if (h.gone < 4) continue; const l = Math.min(q.b.gone * 0.7, 13); S.streak(x - d[0] * l, y - d[1] * l, z - d[2] * l, x, y, z, 0.02, 0.055, 7, 3.6, 1.3, 0, 1); S.puff(x, y, z, 0.13, 9, 5, 2); S.puff(x, y, z, 0.6, 0.9, 0.42, 0.12, 0, 0, 1); } else if (q.o && q.b.gun !== LOBS) { const { x, y, z } = q.o.position, d = q.d; if (q.voice === undefined) { q.voice = this.sound?.rocket() || null; if (q.voice) this.voices.push(q); } q.voice?.at(x, y, z); if (q.hid) continue; S.puff(x - d[0] * 0.3, y - d[1] * 0.3, z - d[2] * 0.3, 0.16, 9, 5.5, 2.4); S.puff(x - d[0] * 0.4, y - d[1] * 0.4, z - d[2] * 0.4, 0.9, 0.9, 0.42, 0.12, 0, 0, 1); }
    for (const { b, off, d, bright, own, o, hid } of this.shots) {
      if (o || hid) continue;   // from the barrel onto the bullet's own line within 30 m
      const big = b.gun === FLAK, k = Math.exp(-b.gone / 14), len = Math.min(b.gone * 0.8, big ? 24 : bright ? 16 : 9), kb = Math.exp(-(b.gone - len) / 14), p = big ? 1.7 : bright ? 1 : 0.35, w = big ? 0.075 : 0.011; if (b.gone < 3) continue;
      S.streak(b.x + off[0] * kb - d[0] * len, b.y + off[1] * kb - d[1] * len, b.z + off[2] * kb - d[2] * len, b.x + off[0] * k, b.y + off[1] * k, b.z + off[2] * k, w * 0.5, w, 3.6 * p, 2.1 * p, 0.8 * p, 0, 1);
      if (big) { const x = b.x + off[0] * k, y = b.y + off[1] * k, z = b.z + off[2] * k; S.puff(x, y, z, 0.17, 10, 6, 2.4); S.puff(x, y, z, 0.75, 1.1, 0.5, 0.14, 0, 0, 1); } }   // (heavy shells: each one is seen, with a glow round it)
    for (const f of this.flashes) { if (!f.view.muzzle(v1, f.b)) continue; const { x, y, z } = v1, [dx, dy, dz] = f.d, p = 1 - f.t / 0.05, s = 0.8 + (f.seed % 1) * 0.5; S.puff(x + dx * 0.06, y + dy * 0.06, z + dz * 0.06, 0.05 * s, 5 * p, 3.6 * p, 1.6 * p); S.puff(x + dx * 0.12, y + dy * 0.12, z + dz * 0.12, 0.17 * s, 0.9 * p, 0.42 * p, 0.12 * p, 0, 0, 1); if (night > 0.2) S.puff(x + dx * 0.5, y - 0.2, z + dz * 0.5, 2.6, 0.32 * p * night, 0.17 * p * night, 0.06 * p * night, 0, 0, 1);
      S.streak(x, y, z, x + dx * 0.34 * s, y + dy * 0.34 * s, z + dz * 0.34 * s, 0.028, 0.008, 4 * p, 2.3 * p, 0.8 * p, 0, 2); for (let i = 0; i < 4; i++) { const a = f.seed * 3 + i * 1.571, r = 0.12 * s * (i % 2 ? 0.7 : 1), rx = -dz * Math.cos(a), rz = dx * Math.cos(a), ry = Math.sin(a); S.streak(x, y, z, x + (rx + dx * 0.6) * r, y + (ry + dy * 0.6) * r, z + (rz + dz * 0.6) * r, 0.014, 0.004, 3.4 * p, 1.9 * p, 0.7 * p, 0, 2); } }
  }
}
const UPISH = new THREE.Vector3(0, 1, 0);
