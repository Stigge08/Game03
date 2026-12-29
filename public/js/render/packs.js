// The packs that lie about (shared/packs.js), and the one in his hands. Made in code until the workbench has models of
// them. Over those of one's own side hangs a sign, as long as one could use what is in them.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lit } from './light.js';
import { MEDPACK } from '/shared/packs.js';
import { torch } from './sentry.js';
import { inHand, trigger } from './charges.js';

const MOST = 32, dyed = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3), q = new THREE.Color(c); for (let i = 0; i < n; i++) a.set([q.r, q.g, q.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const box = (w, h, d, x, y, z, c) => dyed(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c), turned = (list, c) => dyed(new THREE.LatheGeometry(list.map(([r, y]) => new THREE.Vector2(r, y)), 14), c);
let made = null;
export const tossed = [];   // where packs have just left somebody's hand (soldier.js): the one that then lies near by flew from there
function make() {
  if (made) return made; const material = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), { rim: true });
  const strap = (x, c) => [box(0.035, 0.205, 0.275, x, 0.1, 0, c)], W = 0xd9d6cc, R = 0xa3221c, O = 0x4a4f33, D = 0x2b2e22, B = 0xb08a3c;
  const med = [box(0.38, 0.2, 0.26, 0, 0.1, 0, 0x5b2320), box(0.39, 0.03, 0.27, 0, 0.165, 0, 0x431916), ...strap(-0.15, D), ...strap(0.15, D), box(0.12, 0.002, 0.12, 0, 0.202, 0, W), box(0.09, 0.003, 0.03, 0, 0.203, 0, R), box(0.03, 0.003, 0.09, 0, 0.2032, 0, R), box(0.12, 0.12, 0.002, 0, 0.09, 0.1312, W), box(0.09, 0.03, 0.003, 0, 0.09, 0.132, R), box(0.03, 0.09, 0.003, 0, 0.09, 0.1322, R), box(0.14, 0.025, 0.03, 0, 0.215, 0, D)];
  const ammo = [box(0.4, 0.2, 0.22, 0, 0.1, 0, O), box(0.41, 0.03, 0.23, 0, 0.19, 0, 0x3a3f28), ...[-0.1, 0, 0.1].map((x) => box(0.045, 0.08, 0.004, x, 0.09, 0.111, B)), ...[-0.1, 0, 0.1].map((x) => box(0.025, 0.02, 0.004, x, 0.14, 0.111, 0x8c4a24)), box(0.03, 0.05, 0.25, -0.19, 0.17, 0, D), box(0.03, 0.05, 0.25, 0.19, 0.17, 0, D), box(0.16, 0.02, 0.03, 0, 0.215, 0, D)];
  return (made = { material, shapes: [null, mergeGeometries(med), mergeGeometries(ammo), torch(), trigger(), ...inHand()] });   // (5 and 6: 3 + `gadget`)
}
// What an ammo pack hands out, one piece for each he gets: the magazines and the grenade are those of the weapons' own models,
// a little larger than life so they can be told apart in flight; the rocket and launcher round are made here
function goods(weapons, arms) {
  const { material } = make(), O = 0x4a4f33, D = 0x23251d, B = 0xc08f3a, C = 0x8c4a24, put = (o, size, tall = 1) => { const g = new THREE.Group(); o.position.set(0, 0, 0); o.scale.set(size, size * tall, size); g.add(o); return g; }, own = (list, size) => put(new THREE.Mesh(mergeGeometries(list), material), size);
  const mag = (w, size, tall) => { const o = w.scene.getObjectByName('magazine').clone(true); o.traverse((q) => { q.visible = true; }); return put(o, size, tall); };
  const rocket = [turned([[0, -0.28], [0.022, -0.28], [0.022, 0.02], [0.03, 0.04]], D), turned([[0.03, 0.04], [0.042, 0.08], [0.042, 0.2], [0.014, 0.33], [0, 0.35]], O), turned([[0.0425, 0.1], [0.0425, 0.12]], B), box(0.13, 0.07, 0.004, 0, -0.23, 0, D), box(0.004, 0.07, 0.13, 0, -0.23, 0, D)];
  const round = [turned([[0, -0.05], [0.022, -0.05], [0.022, -0.045], [0.02, -0.042], [0.02, 0]], 0xb9bab4), turned([[0.02, 0], [0.021, 0.002], [0.021, 0.018], [0.017, 0.036], [0.008, 0.047], [0, 0.049]], B)];
  return { rifle: mag(arms[0], 1.45), light: mag(arms[1], 1.45), belt: mag(arms[2], 1.35), long: mag(arms[3], 1.45), pistol: mag(weapons[2], 1.9), rocket: own(rocket, 1.05), round: own(round, 2), grenade: put(weapons[4].scene.clone(true), 1.6), smoke: put(smokeModel(), 1.4), breach: put(new THREE.Mesh(make().shapes[5], material), 0.8), bomb: put(new THREE.Mesh(make().shapes[6], material), 0.9) };
}
// a smoke grenade: a grey can with a band of the smoke's own colour, its fuse and the lever along its side
let can = null;
export function smokeModel() {
  if (!can) { const tube = (r, a, b, c) => dyed(new THREE.CylinderGeometry(r, r, b - a, 12).translate(0, (a + b) / 2, 0), c);
    can = { g: mergeGeometries([tube(0.0285, -0.062, 0.045, 0x4c5247), tube(0.0292, 0.012, 0.03, 0xc9c7bb), tube(0.03, -0.065, -0.058, 0x2e312b), tube(0.03, 0.042, 0.048, 0x2e312b), tube(0.012, 0.048, 0.072, 0x8b8a80), box(0.016, 0.008, 0.034, 0, 0.074, 0.012, 0x77766c), box(0.015, 0.085, 0.004, 0, 0.034, 0.032, 0x77766c)]), m: lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.15 }), { rim: true }) }; }
  const o = new THREE.Mesh(can.g, can.m); o.castShadow = true; return o;
}
export function packModel(kind) { const { shapes, material } = make(), o = new THREE.Mesh(shapes[kind], material); o.castShadow = true; return o; }
// (the sign: a plus, or three rounds, white on a round dark patch)
function sign(kind) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = 'rgba(16,21,18,.72)'; x.beginPath(); x.arc(32, 32, 30, 0, 7); x.fill(); x.fillStyle = '#fff';
  if (kind === MEDPACK) { x.fillRect(26, 14, 12, 36); x.fillRect(14, 26, 36, 12); } else for (const a of [18, 28, 38]) { x.fillRect(a, 24, 8, 24); x.beginPath(); x.moveTo(a, 22); x.lineTo(a + 4, 12); x.lineTo(a + 8, 22); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false, sizeAttenuation: true });
}
const m1 = new THREE.Matrix4(), q1 = new THREE.Quaternion(), p1 = new THREE.Vector3(), s1 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
export class PackView {
  // weapons, arms: the models (loadSoldierAssets), for what an ammo pack hands out
  constructor(scene, { weapons, arms }) {
    const { shapes, material } = make(); this.born = new Map(); this.from = new Map(); this.scene = scene; this.signs = []; this.flying = []; this.to = new THREE.Vector3(); this.arrives = null;   // to: where the small ones fly: his chest
    this.piles = shapes.map((g, i) => { if (!g || i > 2) return null; const m = new THREE.InstancedMesh(g, material, MOST); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.count = 0; m.visible = false; scene.add(m); return m; }); this.marks = [null, sign(1), sign(2)];
    this.mark();   // (one is there from the start, so that its shader is made behind the loading screen and not in a fight)
    this.goods = goods(weapons, arms); for (const k in this.goods) { this.goods[k].visible = false; scene.add(this.goods[k]); }   // (one of each stays here unseen, to copy, and so that it is drawn behind the loading screen: warm.js)
  }
  mark() { const o = new THREE.Sprite(this.marks[1]); o.renderOrder = 6; o.visible = false; this.scene.add(o); this.signs.push(o); return o; }
  // small ones leave pack q for him, one after another: list names what (goods), or nothing for a small medpack; slot: what they are for
  hand(q, list) { list.forEach(([what, slot], i) => { if (this.flying.length >= 16) return; const o = this.goods[what].clone(true); this.scene.add(o); this.flying.push({ kind: q.kind, o, slot, x: q.x, y: q.y + 0.22, z: q.z, t: -i * 0.22, spin: Math.random() * 6, side: (i % 2 ? -1 : 1) * (0.55 + Math.random() * 0.35), last: true }); }); }
  fly(q, n = 1) { for (let i = 0; i < n && this.flying.length < 12; i++) this.flying.push({ kind: q.kind, x: q.x + (Math.random() - 0.5) * 0.2, y: q.y + 0.22, z: q.z + (Math.random() - 0.5) * 0.2, t: -i * 0.13, spin: Math.random() * 6, side: (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.5), last: i === n - 1 }); }
  // list: as the server tells it; useful(q): would he have any use for it; eye: the camera
  update(list, dt, eye, useful) {
    const n = [0, 0, 0], here = new Set(); let k = 0;
    for (const q of list) {
      here.add(q.id); if (!((this.born.get(q.id) ?? -1) >= 0)) { const now = performance.now(), i = tossed.findIndex((o) => now - o.at < 900 && Math.hypot(o.x - q.x, o.z - q.z) < 4 && Math.abs(o.y - q.y) < 3); if (i >= 0) { this.from.set(q.id, tossed.splice(i, 1)[0]); this.born.set(q.id, 0); } }   // (the server may tell of it before we see him let go of it: it waits a moment for that)
      const F = this.from.get(q.id), t = Math.min(1, (this.born.get(q.id) ?? -1) + dt / (F ? 0.42 : 0.28)), d = Math.hypot(q.x - eye.x, q.y - eye.y, q.z - eye.z); this.born.set(q.id, t); if (t < 0) continue; const m = this.piles[q.kind]; if (d < 140 && n[q.kind] < MOST) m.setMatrixAt(n[q.kind]++, F && t < 1 ? m1.compose(p1.set(F.x + (q.x - F.x) * t, F.y + (q.y - F.y) * t * t + 0.5 * t * (1 - t), F.z + (q.z - F.z) * t), q1.setFromAxisAngle(UP, q.id * 2.4 - (1 - t) * 2.2), s1.setScalar(0.52 + 0.48 * t)) : m1.compose(p1.set(q.x, q.y + (F ? 0 : 0.75 * (1 - t * t)), q.z), q1.setFromAxisAngle(UP, q.id * 2.4), s1.setScalar(1)));
      if (d < 45 && useful(q)) { let o = this.signs[k]; if (!o) o = this.mark(); o.material = this.marks[q.kind]; o.visible = true; o.position.set(q.x, q.y + 0.72, q.z); o.scale.setScalar(Math.max(0.24, d * 0.03)); k++; }
    }
    this.flying = this.flying.filter((f) => {   // up out of the pack, round in a small arc, and in at his chest, smaller as they come
      f.t += dt / 0.8; if (f.t < 0) return true; if (f.t >= 1) { if (f.last) this.arrives?.(f.kind, f.slot); if (f.o) this.scene.remove(f.o); return false; } const T = this.to, e = f.t * f.t * (3 - 2 * f.t), u = 4 * f.t * (1 - f.t), dx = T.x - f.x, dz = T.z - f.z, l = Math.hypot(dx, dz) || 1, m = this.piles[f.kind]; if (!f.o && n[f.kind] >= MOST) return true;
      p1.set(f.x + dx * e + dz / l * f.side * u * 0.8, f.y + (T.y - f.y) * e + u * 0.7, f.z + dz * e - dx / l * f.side * u * 0.8); if (f.o) { f.o.visible = true; f.o.position.copy(p1); f.o.rotation.set(0.35, f.spin + f.t * 4, 0.3); f.o.scale.setScalar(Math.min(1, f.t * 6) * (1 - 0.35 * f.t ** 4)); return true; }
      m.setMatrixAt(n[f.kind]++, m1.compose(p1, q1.setFromAxisAngle(UP, f.spin + f.t * 5), s1.setScalar(0.66 * Math.min(1, f.t * 6) * (1 - 0.5 * f.t * f.t)))); return true;
    });
    for (; k < this.signs.length; k++) this.signs[k].visible = false; for (const i of [1, 2]) { const m = this.piles[i]; m.count = n[i]; m.visible = n[i] > 0; if (n[i]) m.instanceMatrix.needsUpdate = true; } for (const id of this.born.keys()) if (!here.has(id)) { this.born.delete(id); this.from.delete(id); }
  }
}
