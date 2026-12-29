// The Engineer's sentry guns (shared/sentry.js) and what he sees of his repairs (shared/repair.js). The
// model is the workbench's (guns.js). Put down, it swings its legs out; shot down, its wreck lies there for a while.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Battery } from './guns.js';
import { SENTRY, sentryBullet } from '/shared/sentry.js';
import { AT, pieceBox, standing } from '/shared/repair.js';
import { SHADOW_ONLY } from './world.js';
import { toWorld, yawOf } from '/shared/houses.js';
import { lerpAngle } from '/fieldkit/core/math.js';

const MOST = 32;
export const dyed = (g, c) => { g = g.index ? g.toNonIndexed() : g; const n = g.attributes.position.count, a = new Float32Array(n * 3), q = new THREE.Color(c); for (let i = 0; i < n; i++) a.set([q.r, q.g, q.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
export const box = (w, h, d, x, y, z, c) => dyed(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c), tube = (r, l, x, y, z, c, way = 'z', n = 10, r2 = r) => { const g = new THREE.CylinderGeometry(r2, r, l, n); if (way === 'z') g.rotateX(Math.PI / 2); else if (way === 'x') g.rotateZ(Math.PI / 2); return dyed(g.translate(x, y, z), c); };
export const rod = (a, b, r, c) => { const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), d = q.clone().sub(p), g = new THREE.CylinderGeometry(r, r, d.length(), 7); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); return dyed(g.translate((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2), c); };
const OLIVE = 0x4b5138, DARK = 0x23251f, STEEL = 0x55584f, BRASS = 0xa9803a, UP = new THREE.Vector3(0, 1, 0);
const m1 = new THREE.Matrix4(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), p1 = new THREE.Vector3(), s1 = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0), OURS = new THREE.Color(0.25, 0.75, 2.4), THEIRS = new THREE.Color(2.8, 0.3, 0.12), C1 = new THREE.Color();
// One of them, for whoever draws shots (fight.js): where its barrel ends
class One {
  constructor(long) { this.long = long; this.crew = true; this.group = { visible: true }; this.t = 0; this.back = 0; this.yaw = null; this.pitch = 0; }
  recoil() { this.back = 1; }
  muzzle(v) { const c = Math.cos(this.pitch), l = this.long; return v.set(this.q.x + Math.sin(this.yaw) * c * l, this.q.y + SENTRY.eye + Math.sin(this.pitch) * l, this.q.z + Math.cos(this.yaw) * c * l); }
}
const FOLD = 0.57, OPENS = 0.4, LIES = 45, MOST_WRECKS = 8, FAR = 260;   // FOLD: how far in its legs hang while it is carried; OPENS: seconds till it stands; LIES: how long a wreck stays at least, and then until nobody is near
export class SentryView {
  // guns: from loadGuns
  constructor(scene, guns) {
    const { whole, wreck, at } = guns.sentry; this.at = at; this.legs = ['leg_a', 'leg_b', 'leg_c'].map((k) => [new THREE.Vector3(...at[k]), Math.atan2(at[k][0], at[k][2])]); this.whole = new Battery(scene, whole, MOST, { leg_a: 3 }); this.wreck = new Battery(scene, wreck, MOST_WRECKS);
    this.lamp = new THREE.InstancedMesh(new THREE.SphereGeometry(0.017, 8, 6).translate(at.lamp[0], at.lamp[1] - at.tilt[1], at.lamp[2]), new THREE.MeshBasicMaterial(), MOST); this.lamp.frustumCulled = false; this.lamp.count = 0; this.lamp.visible = false; this.lamp.setColorAt(0, OURS); scene.add(this.lamp); this.all = new Map(); this.lately = []; this.wrecks = [];
  }
  // one was blown to pieces at x, z (the server's word, which may come just before or just after it leaves the list)
  fell(x, z) { let best = null, d = 1; for (const o of [...this.all.values(), ...this.lately]) { const l = Math.hypot(o.q.x - x, o.q.z - z); if (l < d) { d = l; best = o; } } if (!best) return; const { q } = best; this.wrecks.push({ x: q.x, y: q.y, z: q.z, yaw: best.yaw, t: 0 }); if (this.wrecks.length > MOST_WRECKS) this.wrecks.shift(); }
  clear() { this.all.clear(); this.lately = []; this.wrecks = []; }
  // list: as the server tells it; ours(q); fight, sound: for what they fire and say; hidden(q): not while the map is looked at; zoom: how many times nearer the picture shows things
  update(list, dt, eye, { ours, fight, sound, hidden, zoom = 1 }) {
    const here = new Set(), W = this.whole, { at } = this; let n = 0; W.begin(); for (const q of list) {
      here.add(q.id); let o = this.all.get(q.id); if (!o) { this.all.set(q.id, (o = new One(at.muzzle[2]))); o.yaw = q.yaw; o.pitch = q.pitch; o.shots = q.shots; if (Math.hypot(q.x - eye.x, q.z - eye.z) < 60) sound.sentry('up', q.x, q.y + 0.5, q.z); } o.q = q; o.t += dt; o.yaw = lerpAngle(o.yaw, q.yaw, 1 - Math.exp(-dt * 18)); o.pitch += (q.pitch - o.pitch) * (1 - Math.exp(-dt * 18)); o.back *= Math.exp(-dt * 26); const hide = hidden(q);
      if (q.up && !o.up) sound.sentry('found', q.x, q.y + 0.9, q.z); o.up = q.up; const shot = (q.shots - o.shots) & 255; o.shots = q.shots; if (shot && shot < 5) for (let i = shot; i > 0; i--) fight.shot(sentryBullet(q, q.shots - i + 1), hide ? null : o, false, q.by); const far = Math.hypot(q.x - eye.x, q.z - eye.z) / zoom; if (hide || n >= MOST || far > FAR) continue;
      const lod = far < 7 ? 0 : far < 28 ? 1 : 2, k = Math.min(1, o.t / OPENS), open = 1 - (1 - k) ** 3, y = q.y + 0.1 * (1 - open), stands = q.id * 1.7; q1.setFromAxisAngle(UP, stands); W.put(lod, 'still', m1.compose(p1.set(q.x, y, q.z), q1, s1.setScalar(1)));
      for (const [v, a] of this.legs) { q2.setFromAxisAngle(UP, stands + a).multiply(q3.setFromAxisAngle(X, FOLD * (1 - open))); p1.copy(v).applyQuaternion(q1); W.put(lod, 'leg_a', m1.compose(p1.set(q.x + p1.x, y + p1.y, q.z + p1.z), q2, s1)); }
      q1.setFromAxisAngle(UP, o.yaw); W.put(lod, 'turn', m1.compose(p1.set(q.x, y + at.turn[1], q.z), q1, s1)); q1.multiply(q2.setFromAxisAngle(X, -o.pitch + 0.6 * (1 - open))); p1.set(0, 0, -0.025 * o.back).applyQuaternion(q1); m1.compose(p1.set(q.x + p1.x, y + SENTRY.eye + p1.y, q.z + p1.z), q1, s1); W.put(lod, 'tilt', m1); this.lamp.setMatrixAt(n, m1);
      const blink = q.up ? (o.t * 9) % 1 < 0.6 : q.low ? (o.t * 2) % 1 < 0.5 : true; this.lamp.setColorAt(n, C1.copy(ours(q) ? OURS : THEIRS).multiplyScalar(blink ? 1 : 0.08)); n++;
    }
    W.end(); this.lately = this.lately.filter((o) => (o.gone += dt) < 1); for (const [id, o] of this.all) if (!here.has(id)) { o.gone = 0; this.lately.push(o); this.all.delete(id); } this.lamp.count = n; this.lamp.visible = n > 0; if (n) this.lamp.instanceMatrix.needsUpdate = this.lamp.instanceColor.needsUpdate = true;
    this.wreck.begin(); this.wrecks = this.wrecks.filter((w) => { w.t += dt; const far = Math.hypot(w.x - eye.x, w.z - eye.z) / zoom; if (w.t > LIES && (far > 30 || w.t > LIES * 4)) return false; if (far > FAR) return true; const lod = far < 28 ? 1 : 2; q1.setFromAxisAngle(UP, w.yaw); for (const [part, up] of [['still', 0], ['turn', at.turn[1]], ['tilt', at.tilt[1]]]) this.wreck.put(lod, part, m1.compose(p1.set(w.x, w.y + up, w.z), q1, s1.setScalar(1))); return true; }); this.wreck.end();
  }
}
// What he is mending, marked by how much of it is whole: red, over yellow, to green. A vehicle glows in its own shape. In a house
// the whole wall (or floor, or roof) is framed in that colour, and in it the piece that goes back next, which fills as he works.
const RED = new THREE.Color(0xff2a1c), YELLOW = new THREE.Color(0xffc81e), GREEN = new THREE.Color(0x35e052);
export const tint = (c, q, k = Math.max(0, (q - 0.18) / 0.82)) => (k < 0.5 ? c.lerpColors(RED, YELLOW, k * 2) : c.lerpColors(YELLOW, GREEN, k * 2 - 1));
// the vehicle's own surface once more, a hair nearer the eye (grow 0), or its back faces a little larger: the line round it
const glow = (colour, grow, side) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side, uniforms: { colour, much: { value: 0 }, grow: { value: grow } },
  vertexShader: `#include <common>
#include <skinning_pars_vertex>
uniform float grow; varying vec3 vN; varying vec3 vE;
void main() {
#include <beginnormal_vertex>
#include <skinbase_vertex>
#include <skinnormal_vertex>
#include <begin_vertex>
#include <skinning_vertex>
  vec4 e = modelViewMatrix * vec4(transformed, 1.); vN = normalize(normalMatrix * objectNormal); e.xyz += vN * grow; if (grow == 0.) e.xyz *= .998; vE = -e.xyz; gl_Position = projectionMatrix * e;
}`,
  fragmentShader: `uniform vec3 colour; uniform float much; uniform float grow; varying vec3 vN; varying vec3 vE;
void main() {
  float rim = pow(1. - abs(dot(normalize(vN), normalize(vE))), 2.5); gl_FragColor = vec4(colour, much * (grow > 0. ? .9 : .1 + .5 * rim));
#include <colorspace_fragment>
}` });
const PAD = 0.025, FADE = 0.7;
export class Mender {
  constructor(scene) {
    const g = new THREE.BoxGeometry(1, 1, 1), lines = new THREE.EdgesGeometry(g), of = (o) => { o.visible = false; o.renderOrder = 5; o.frustumCulled = false; scene.add(o); return o; }; this.colour = new THREE.Color(); const colour = { value: this.colour };
    const fill = () => of(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false }))), edge = () => of(new THREE.LineSegments(lines, new THREE.LineBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false })));
    this.wall = [fill(), edge()]; this.next = [fill(), edge()]; this.skins = [glow(colour, 0, THREE.FrontSide), glow(colour, 0.022, THREE.BackSide)]; this.shells = new WeakMap(); this.car = null; this.k = 0; this.a = 0; this.key = '';
    this.hoop = of(new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.03, 8, 40), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false })));   // (round a tyre)
    // (a triangle with one bone, never shown: its shaders are then ready before the first vehicle is mended, see warm.js)
    const t = new THREE.BufferGeometry(); t.setAttribute('position', new THREE.Float32BufferAttribute(9, 3)); t.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); t.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(12, 4)); t.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
    for (const m of this.skins) { const o = of(new THREE.SkinnedMesh(t, m)), b = new THREE.Bone(); o.add(b); o.bind(new THREE.Skeleton([b])); }
  }
  // the shells over a vehicle's parts: each hangs on its part, so it is shown, hidden and moved with it
  shell(v) {
    let all = this.shells.get(v); if (all) return all; const parts = []; this.shells.set(v, (all = [])); v.group.traverse((o) => { if (o.isSkinnedMesh && !o.material.transparent && o.material !== SHADOW_ONLY) parts.push(o); });
    for (const p of parts) for (const m of this.skins) { const o = new THREE.SkinnedMesh(p.geometry, m); o.bind(p.skeleton, p.bindMatrix); o.renderOrder = 5; o.frustumCulled = false; o.visible = false; p.add(o); all.push(o); } return all;
  }
  show(v) { if (this.car === v) return; if (this.car) for (const o of this.shell(this.car)) o.visible = false; this.car = v; if (v) for (const o of this.shell(v)) o.visible = true; }
  // at: what the server says he is at (repairs.js, `told`); rides: the vehicles as drawn
  update(at, map, rides, dt) {
    const h = at?.what === AT.PIECE && map.houses?.list[at.h], b = h && h.b[at.n] && (h.b[at.n].st || h.b[at.n].m) ? pieceBox(h, at.n, at.c) : null, there = !!b && Number.isFinite(b.x0) && b.x1 > b.x0, car = at?.what === AT.CAR ? rides[at.h] : null;
    const key = there ? `${at.h} ${at.n}` : car ? `car ${at.h}` : '', to = there ? standing(h, at.n, at.done) : car ? at.done / 100 : 0;
    if (key) { this.k = key === this.key ? this.k + (to - this.k) * (1 - Math.exp(-dt * 9)) : to; this.key = key; this.a = Math.min(1, this.a + dt * 7); this.show(car || null); if (there) { this.lay(this.wall, h, pieceBox(h, at.n, -1), PAD); this.lay(this.next, h, b, PAD / 2); } }
    else { if (at?.what === AT.WHOLE && this.k > 0.9) this.k = 1; this.a = Math.max(0, this.a - dt / (this.k === 1 ? FADE : 0.15)); if (!this.a) { this.key = ''; this.show(null); } }   // (whole again: it stays green a moment)
    const wheel = at?.what === AT.TYRE && rides[at.h]?.bones?.[rides[at.h].def.wheels?.[at.n]?.wheel]; this.hoop.visible = !!wheel; if (wheel) { wheel.updateWorldMatrix(true, false); wheel.matrixWorld.decompose(this.hoop.position, this.hoop.quaternion, new THREE.Vector3()); this.hoop.rotateY(Math.PI / 2); tint(this.hoop.material.color, at.done / 100); this.hoop.material.opacity = 0.75; }
    const wall = this.a > 0 && !this.car; for (const o of this.wall) o.visible = wall; for (const o of this.next) o.visible = wall && there; if (!this.a) return; tint(this.colour, this.k); for (const m of this.skins) m.uniforms.much.value = this.a;
    for (const [l, f, e] of [[this.wall, 0.07, 0.9], [this.next, 0.14 + 0.4 * (at?.done || 0) / 100, 1]]) { l[0].material.color.copy(this.colour); l[1].material.color.copy(this.colour); l[0].material.opacity = f * this.a; l[1].material.opacity = e * this.a; }
  }
  lay(l, h, b, pad) { const [x, z] = toWorld(h, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2); for (const o of l) { o.position.set(x, h.y + (b.y0 + b.y1) / 2, z); o.rotation.y = yawOf(h); o.scale.set(b.x1 - b.x0 + pad * 2, b.y1 - b.y0 + pad * 2, b.z1 - b.z0 + pad * 2); } }
}
