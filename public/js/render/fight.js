// What shooting looks like: tracers, flashes and smoke at the barrel, spent casings, and what a bullet throws up where it
// lands. Bullets here only show: they fly by the server's own rules (shared/bullets.js), but the server decides hits.
// Simple shapes made in code stand in until the workbench's effect textures arrive.
import * as THREE from 'three';
import { fly, lost, strike } from '/shared/bullets.js';
import { heightAt } from '/shared/terrain.js';
import { SHADE, lit } from './light.js';

const rnd = (a, b) => a + Math.random() * (b - a), BITS = 520, HOLES = 160, CASES = 40, v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), m1 = new THREE.Matrix4(), ONE = new THREE.Vector3(1, 1, 1), Z = new THREE.Vector3(0, 0, 1), NONE = new THREE.Matrix4().makeScale(0, 0, 0);
// dust: colour of the cloud, clod: of the bits that fly, n: how many of each; hole: how wide a mark it leaves (m)
const ON = {
  grass: { dust: [0.3, 0.25, 0.17], clod: [0.12, 0.1, 0.06], n: [4, 14], hole: 0.05 }, mud: { dust: [0.16, 0.12, 0.08], clod: [0.09, 0.07, 0.045], n: [2, 12], hole: 0.06 }, sand: { dust: [0.62, 0.53, 0.38], clod: [0.5, 0.42, 0.3], n: [5, 7], hole: 0.06 },
  snow: { dust: [0.9, 0.93, 0.97], clod: [0.85, 0.9, 0.96], n: [5, 8], hole: 0.05 }, rock: { dust: [0.5, 0.48, 0.45], clod: [0.3, 0.29, 0.27], n: [4, 7], hole: 0.04, sparks: 5 }, metal: { dust: [0.3, 0.29, 0.27], clod: [0.2, 0.2, 0.18], n: [1, 2], hole: 0, sparks: 9 }, wood: { dust: [0.36, 0.28, 0.19], clod: [0.4, 0.27, 0.15], n: [3, 9], hole: 0.04 }, solid: { dust: [0.34, 0.29, 0.22], clod: [0.26, 0.21, 0.15], n: [3, 7], hole: 0.034, sparks: 2 },
};
export class Fight {
  constructor(world, sound = null) {
    this.world = world; this.sound = sound; this.shots = []; this.bits = []; this.flashes = []; this.group = new THREE.Group(); this.cases = []; this.nextHole = 0; this.nextCase = 0;
    // marks darken what is under them, so they are right in any light without working it out
    const hole = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor,
      vertexShader: 'varying vec2 at; varying float near; varying float seed; void main(){ at = position.xy * 2.; seed = fract(instanceMatrix[3].x * 7.13 + instanceMatrix[3].z * 3.71) * 6.28; vec4 v = modelViewMatrix * instanceMatrix * vec4(position, 1.); near = 1. - smoothstep(25., 55., -v.z); gl_Position = projectionMatrix * v; }',
      fragmentShader: 'varying vec2 at; varying float near; varying float seed; void main(){ float a = atan(at.y, at.x), r = length(at) * (1. + .16 * sin(a * 3. + seed) + .1 * sin(a * 7. - seed * 2.)); if (r > 1.) discard; float dark = smoothstep(.42, .22, r) * .88 + smoothstep(1., .3, r) * .34; gl_FragColor = vec4(vec3(1. - min(.93, dark) * near), 1.); }' });
    this.holes = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), hole, HOLES); this.holes.frustumCulled = false; this.holes.count = 0; this.holes.renderOrder = 1; this.holes.visible = false;
    const brass = new THREE.MeshStandardMaterial({ color: 0xb08d3c, metalness: 0.85, roughness: 0.35 }); lit(brass); this.brass = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0055, 0.006, 0.042, 7), brass, CASES); this.brass.frustumCulled = false; this.brass.visible = false; for (let i = 0; i < CASES; i++) this.brass.setMatrixAt(i, NONE); this.group.add(this.holes, this.brass);
    world.scene.add(this.group); world.fight = this;
  }
  clear() { this.shots.length = this.bits.length = this.flashes.length = this.cases.length = 0; this.holes.count = this.nextHole = 0; this.holes.visible = this.brass.visible = false; }
  // b: the bullet (bulletOf); view: who fired it (SoldierView); own: the player's
  shot(b, view, own, id) {
    const eye = this.eye || v2.set(0, 0, 0), far = Math.hypot(b.x - eye.x, b.z - eye.z), at = view?.muzzle(v1) ? v1 : null; view?.recoil(); this.sound?.shot(b.x, b.y, b.z, own, far); if (b.met) { this.land(b.met, b, own); return; }
    const l = Math.hypot(b.vx, b.vy, b.vz); this.shots.push({ b, id, own, bright: Math.random() < 0.4, off: at ? [at.x - b.x, at.y - b.y, at.z - b.z] : [0, 0, 0], d: [b.vx / l, b.vy / l, b.vz / l], passed: own });
    if (!at || far > 260) return; this.flashes.push({ view, t: 0, seed: Math.random() * 9, d: [b.vx / l, b.vy / l, b.vz / l] });
    if (far < 70) { const w = this.wind(); this.bit({ x: at.x + b.vx / l * 0.12, y: at.y, z: at.z + b.vz / l * 0.12, vx: b.vx / l * 1.6 + w[0], vy: 0.35, vz: b.vz / l * 1.6 + w[1], life: rnd(0.35, 0.7), size: 0.05, grow: 0.34, c: [0.62, 0.62, 0.62], a: 0.15, drag: 3 }); }
    if (far < 22) { const y = view.group.rotation.y, a = view.lastAim ?? y, rx = -Math.cos(a), rz = Math.sin(a), hand = view.grip(v2); this.cases.push({ i: this.nextCase, x: hand.x + b.vx / l * 0.14, y: hand.y + 0.06, z: hand.z + b.vz / l * 0.14, vx: rx * rnd(1.7, 2.6), vy: rnd(1.2, 2), vz: rz * rnd(1.7, 2.6), q: new THREE.Quaternion().setFromAxisAngle(UPISH, a), w: new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize(), spin: rnd(12, 28), t: 0, own }); this.nextCase = (this.nextCase + 1) % CASES; }
  }
  wind() { const w = this.world.air.w.wind; return [0.83 * w * 2.2, 0.55 * w * 2.2]; }
  bit(o) { if (this.bits.length >= BITS) this.bits.shift(); o.t = 0; o.seed = Math.random(); o.spin = rnd(0, 6.28); this.bits.push(o); }
  // it hit the world
  land(m, b, own) {
    const eye = this.eye || m, far = Math.hypot(m.x - eye.x, m.y - eye.y, m.z - eye.z), on = m.what === 'solid' || m.what === 'wood' || m.what === 'metal' ? m.what : m.what === 'water' ? 'water' : this.world.under(m.x, m.z); this.sound?.impact(m.x, m.y, m.z, on, far);
    if (on === 'water') { this.world.spray.splash(m.x, m.y, m.z, 0.7); return; } if (far > 420) return;
    const k = ON[on] || ON.grass, w = this.wind(), big = far > 60 ? 1.5 : 1, l = Math.hypot(b.vx, b.vy, b.vz) || 1, along = (b.vx * m.nx + b.vy * m.ny + b.vz * m.nz) / l, R = [b.vx / l - 2 * along * m.nx, b.vy / l - 2 * along * m.ny, b.vz / l - 2 * along * m.nz];   // R: the way it would glance off
    const out = (s, wide) => [m.nx * s + R[0] * s * 0.35 + rnd(-wide, wide), m.ny * s + Math.max(0, R[1]) * s * 0.35 + rnd(-wide, wide), m.nz * s + R[2] * s * 0.35 + rnd(-wide, wide)];
    for (let i = 0; i < k.n[0]; i++) { const [vx, vy, vz] = out(rnd(0.9, 4.6), 0.55); this.bit({ x: m.x + m.nx * 0.04, y: m.y + m.ny * 0.04, z: m.z + m.nz * 0.04, vx, vy, vz, wind: w, life: rnd(0.5, 1.5), size: 0.07 * big, grow: rnd(0.28, 0.62) * big, c: k.dust, a: 0.5, drag: 3.4 }); }
    if (far < 90) for (let i = 0; i < k.n[1]; i++) { const [vx, vy, vz] = out(rnd(1.4, 5.6), 1); this.bit({ x: m.x + m.nx * 0.02, y: m.y + 0.02, z: m.z + m.nz * 0.02, vx, vy: vy + 0.6, vz, life: rnd(0.4, 0.9), size: rnd(0.006, 0.022), c: k.clod, a: 1, kind: 2, fall: 9.8, drag: 0.4 }); }
    if (k.sparks && Math.random() < 0.7) for (let i = 0; i < k.sparks; i++) { const [vx, vy, vz] = out(rnd(3, 9), 2.2); this.bit({ x: m.x, y: m.y, z: m.z, vx, vy, vz, life: rnd(0.08, 0.28), size: 0.004, c: [6, 3.4, 1.2], a: 0, kind: 3, fall: 9.8, drag: 1 }); }
    if (far < 60 && k.hole) { const i = this.nextHole, s = k.hole * rnd(0.8, 1.3) * 2; this.nextHole = (i + 1) % HOLES; q1.setFromUnitVectors(Z, v1.set(m.nx, m.ny, m.nz)); m1.compose(v1.set(m.x + m.nx * 0.006, m.y + m.ny * 0.006, m.z + m.nz * 0.006), q1, v2.set(s, s, s)); this.holes.setMatrixAt(i, m1); this.holes.count = Math.max(this.holes.count, i + 1); this.holes.visible = true; this.holes.instanceMatrix.needsUpdate = true; }
  }
  flesh(x, y, z, d) { const w = this.wind(); for (let i = 0; i < 3; i++) this.bit({ x, y, z, vx: d[0] * rnd(0.2, 1.6) + rnd(-0.5, 0.5), vy: d[1] + rnd(-0.1, 0.6), vz: d[2] * rnd(0.2, 1.6) + rnd(-0.5, 0.5), wind: w, life: rnd(0.25, 0.5), size: 0.03, grow: rnd(0.12, 0.24), c: [0.2, 0.025, 0.02], a: 0.5, drag: 4, fall: 1.2 }); this.sound?.impact(x, y, z, 'body', this.eye ? Math.hypot(x - this.eye.x, z - this.eye.z) : 0); }
  // bodies: who can be hit, each with an id
  update(dt, map, bodies, eye) {
    this.eye = eye; const steps = Math.max(1, Math.ceil(dt * 60 - 0.01)), h = dt / steps;
    this.shots = this.shots.filter((q) => { const b = q.b; for (let i = 0; i < steps; i++) {
      const ax = b.x, ay = b.y, az = b.z, met = fly(map, b, h), ex = met ? met.x : b.x, ey = met ? met.y : b.y, ez = met ? met.z : b.z; let hit = null; for (const s of bodies) { if (s.id === q.id || s.dead) continue; const k = strike(s, ax, ay, az, ex, ey, ez); if (k && (!hit || k.t < hit.t)) hit = k; }
      if (!q.passed) { const dx = ex - ax, dy = ey - ay, dz = ez - az, t = Math.min(1, Math.max(0, ((eye.x - ax) * dx + (eye.y - ay) * dy + (eye.z - az) * dz) / (dx * dx + dy * dy + dz * dz || 1))), px = ax + dx * t, py = ay + dy * t, pz = az + dz * t, d = Math.hypot(px - eye.x, py - eye.y, pz - eye.z); if (t > 0 && t < 1) { q.passed = true; if (d < 9 && b.gone > 12) this.sound?.crack(px, py, pz, d); } }
      if (hit) { this.flesh(ax + (ex - ax) * hit.t, ay + (ey - ay) * hit.t, az + (ez - az) * hit.t, q.d); return false; } if (met) { this.land(met, b, q.own); return false; } if (lost(map, b)) return false;
    } return true; });
    for (const f of this.flashes) f.t += dt; this.flashes = this.flashes.filter((f) => f.t < 0.05);
    let live = 0; for (const o of this.bits) { o.t += dt; if (o.t >= o.life) continue; const k = Math.exp(-(o.drag || 0) * dt), w = o.wind; o.vx = (w ? w[0] : 0) + (o.vx - (w ? w[0] : 0)) * k; o.vz = (w ? w[1] : 0) + (o.vz - (w ? w[1] : 0)) * k; o.vy = o.vy * k - (o.fall || 0) * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; this.bits[live++] = o; } this.bits.length = live;
    if (this.cases.length) {
      this.cases = this.cases.filter((c) => { c.t += dt; if (c.t > 6 || this.cases.length > CASES && c.t > 1) { this.brass.setMatrixAt(c.i, NONE); return false; } if (!c.still) { c.vy -= 9.8 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; const y = heightAt(map, c.x, c.z) + 0.007; if (c.y < y) { c.y = y; if (c.vy < -1.4) { if (!c.rang) { c.rang = true; if (c.own) this.sound?.casing(c.x, c.y, c.z, this.world.under(c.x, c.z)); } c.vy *= -0.3; c.vx *= 0.5; c.vz *= 0.5; c.spin *= 0.6; } else c.still = true; } if (c.still) c.q.setFromAxisAngle(v1.set(Math.cos(c.spin), 0, Math.sin(c.spin)), Math.PI / 2); else c.q.premultiply(q2.setFromAxisAngle(c.w, c.spin * dt)); } this.brass.setMatrixAt(c.i, m1.compose(v1.set(c.x, c.y, c.z), c.q, ONE)); return true; });
      this.brass.visible = this.cases.length > 0; this.brass.instanceMatrix.needsUpdate = true;
    }
  }
  draw(S) {   // into the world's sparks (sparks.js), once a frame
    const L = SHADE.bright.value, night = SHADE.night.value;
    for (const o of this.bits) { const t = o.t / o.life; if (o.kind === 3) { S.streak(o.x, o.y, o.z, o.x + o.vx * 0.016, o.y + o.vy * 0.016, o.z + o.vz * 0.016, 0.003, 0.003, o.c[0] * (1 - t), o.c[1] * (1 - t), o.c[2] * (1 - t)); continue; }
      const kind = o.kind ?? 1, a = kind === 2 ? 1 - t ** 4 : o.a * Math.min(1, t * 14) * (1 - t) ** 1.5; S.puff(o.x, o.y, o.z, o.size + (o.grow || 0) * Math.sqrt(t), o.c[0] * L.x, o.c[1] * L.y, o.c[2] * L.z, Math.max(0.004, a), kind, o.seed, o.spin + t * (o.seed - 0.5)); }
    for (const { b, off, d, bright, own } of this.shots) {   // from the barrel onto the bullet's own line within 30 m
      const k = Math.exp(-b.gone / 14), len = Math.min(b.gone * 0.8, bright ? 16 : 9), kb = Math.exp(-(b.gone - len) / 14), p = bright ? 1 : 0.35, w = 0.011; if (b.gone < 3) continue;
      S.streak(b.x + off[0] * kb - d[0] * len, b.y + off[1] * kb - d[1] * len, b.z + off[2] * kb - d[2] * len, b.x + off[0] * k, b.y + off[1] * k, b.z + off[2] * k, w * 0.5, w, 3.6 * p, 2.1 * p, 0.8 * p, 0, 1); }
    for (const f of this.flashes) { if (!f.view.muzzle(v1)) continue; const { x, y, z } = v1, [dx, dy, dz] = f.d, p = 1 - f.t / 0.05, s = 0.8 + (f.seed % 1) * 0.5; S.puff(x + dx * 0.06, y + dy * 0.06, z + dz * 0.06, 0.05 * s, 5 * p, 3.6 * p, 1.6 * p); S.puff(x + dx * 0.12, y + dy * 0.12, z + dz * 0.12, 0.17 * s, 0.9 * p, 0.42 * p, 0.12 * p, 0, 0, 1); if (night > 0.2) S.puff(x + dx * 0.5, y - 0.2, z + dz * 0.5, 2.6, 0.32 * p * night, 0.17 * p * night, 0.06 * p * night, 0, 0, 1);
      S.streak(x, y, z, x + dx * 0.34 * s, y + dy * 0.34 * s, z + dz * 0.34 * s, 0.028, 0.008, 4 * p, 2.3 * p, 0.8 * p, 0, 2); for (let i = 0; i < 4; i++) { const a = f.seed * 3 + i * 1.571, r = 0.12 * s * (i % 2 ? 0.7 : 1), rx = -dz * Math.cos(a), rz = dx * Math.cos(a), ry = Math.sin(a); S.streak(x, y, z, x + (rx + dx * 0.6) * r, y + (ry + dy * 0.6) * r, z + (rz + dz * 0.6) * r, 0.014, 0.004, 3.4 * p, 1.9 * p, 0.7 * p, 0, 2); } }
  }
}
const UPISH = new THREE.Vector3(0, 1, 0);
