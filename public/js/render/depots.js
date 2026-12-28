// The fuel depots of the military bases (shared/fuel.js), until the workbench has models of them: a round steel tank on each
// concrete foot (the foot is the house's own, masonry.js), with its ladder, valve, pump and posts; and what is left of one that
// has blown up. All on the map are three draw calls, and one more for the ground under whatever fills up. What is solid is the block they stand in, which they fill.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lit } from './light.js';
import { box, rod, tint, tube } from './sentry.js';
import { depotsOf, FLIERS, tankAt } from '/shared/fuel.js';
import { GONE } from '/shared/houses.js';
import { fortsOf } from '/shared/fort.js';
import { heading } from '/shared/car.js';
import { groundAt } from '/shared/sim.js';

const MOST = 16, DARK = 0x23251f, STEEL = 0x6a6d66, YELLOW = 0xc79a1c, RED = 0x8f2418, SOOT = 0x191715, FOOT = 0.18, R = 0.94, BACK = -0.16;
const BODY = [{ skin: 0xb9b7a6, seam: 0x98978a, band: 0x2f5a86 }, { skin: 0x596043, seam: 0x474d36, band: 0xb98a1e }];   // (for helicopters: pale, a blue band; for cars and tanks: olive, a yellow one)
function tankOf({ skin, seam, band }) {
  const l = [], ring = (y, h, r, c) => l.push(tube(r, h, 0, y, BACK, c, 'y', 30));
  ring(FOOT + 0.06, 0.12, R + 0.05, DARK); ring(1.13, 1.72, R, skin); for (const y of [0.72, 1.86]) ring(y, 0.035, R + 0.018, seam); ring(1.52, 0.24, R + 0.006, band); ring(1.99, 0.05, R + 0.03, seam); l.push(tube(R, 0.17, 0, 2.09, BACK, skin, 'y', 30, 0.34));   // (its shell, the seams, and a low cone for a lid)
  l.push(tube(0.2, 0.09, 0, 2.2, BACK, STEEL, 'y', 16), tube(0.235, 0.025, 0, 2.25, BACK, DARK, 'y', 16), tube(0.035, 0.2, 0.42, 2.2, BACK - 0.2, STEEL, 'y', 8), tube(0.07, 0.05, 0.42, 2.29, BACK - 0.2, DARK, 'y', 10));   // hatch and breather
  const z = R + BACK + 0.1; for (const x of [0.2, 0.52]) l.push(rod([x, FOOT, z], [x, 2.12, z], 0.018, STEEL), rod([x, 2.12, z], [x, 2.16, z - 0.36], 0.018, STEEL)); for (let y = 0.4; y < 2.1; y += 0.24) l.push(rod([0.2, y, z], [0.52, y, z], 0.013, STEEL));   // the ladder
  l.push(tube(0.05, 0.42, 0.78, 0.46, 0.86, STEEL), tube(0.05, 0.3, 0.78, 0.33, 1.04, STEEL, 'y'), tube(0.09, 0.05, 0.78, 0.46, 0.92, DARK), tube(0.1, 0.03, 0.78, 0.68, 0.98, RED, 'y', 12), rod([0.78, 0.5, 0.98], [0.78, 0.68, 0.98], 0.015, DARK));   // a pipe out of it, and its valve
  l.push(box(0.44, 0.96, 0.34, -0.68, FOOT + 0.48, 0.96, RED), box(0.47, 0.06, 0.37, -0.68, FOOT + 0.99, 0.96, DARK), box(0.3, 0.2, 0.02, -0.68, 0.94, 1.135, 0xc9ccc0), box(0.3, 0.3, 0.02, -0.68, 0.56, 1.135, DARK));   // the pump...
  let a = [-0.47, 0.95, 0.98]; for (let i = 1; i <= 7; i++) { const t = i / 7, b = [-0.47 + Math.sin(t * Math.PI) * 0.17, 0.95 - t * 0.12 - Math.sin(t * Math.PI) * 0.52, 0.98 + t * 0.08]; l.push(rod(a, b, 0.022, DARK)); a = b; }   // ...and its hose
  const sign = (turn, c, s, out) => l.push(box(s, s, 0.02, 0, 0, 0, c).rotateZ(Math.PI / 4).translate(0, 1.1, R + out).rotateY(turn).translate(0, 0, BACK)); for (const turn of [-0.62, Math.PI / 2, -Math.PI / 2, Math.PI]) { sign(turn, YELLOW, 0.32, 0.012); sign(turn, DARK, 0.24, 0.018); sign(turn, RED, 0.12, 0.024); }   // danger of fire, to all sides
  for (const x of [-1.1, 1.1]) for (const w of [-1.1, 1.1]) for (let i = 0; i < 5; i++) l.push(tube(0.06, 0.18, x, FOOT + 0.09 + i * 0.18, w, i % 2 ? DARK : YELLOW, 'y', 10));   // posts, so nobody drives into it
  return mergeGeometries(l);
}
// blown open: the rim of its shell, torn and bent outwards, and its lid beside it
function stump() {
  const l = [tube(R + 0.06, 0.07, 0, 0.035, BACK, SOOT, 'y', 26)]; for (let i = 0; i < 15; i++) { const a = i / 15 * Math.PI * 2, h = 0.16 + 0.3 * Math.abs(Math.sin(i * 2.7)), g = box(0.37, h, 0.03, 0, h / 2, 0, i % 4 ? SOOT : 0x4a2f22).rotateX(0.25 + 0.6 * Math.abs(Math.sin(i * 1.9))).translate(0, 0.03, R - 0.03).rotateY(a).translate(0, 0, BACK); l.push(g); }
  l.push(tube(0.6, 0.05, 0, 0, 0, SOOT, 'y', 18, 0.5).rotateX(0.22).rotateZ(0.12).translate(0.25, 0.2, 0.1), rod([-0.7, 0.05, 0.8], [-0.2, 0.42, 0.9], 0.03, SOOT)); for (const [x, z] of [[-1.1, 1.1], [1.1, -1.1]]) l.push(rod([x, 0, z], [x * 1.12, 0.55, z * 0.9], 0.055, SOOT)); return mergeGeometries(l);
}
let made = null; const make = () => (made ??= { shapes: [...BODY.map(tankOf), stump()], material: lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.3 }), { rim: true }) });
const m1 = new THREE.Matrix4(), q1 = new THREE.Quaternion(), p1 = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), s1 = new THREE.Vector3(), C1 = new THREE.Color(), UP = new THREE.Vector3(0, 1, 0);
// under each vehicle that fills up the ground pulses, from red over yellow to green as it gets full, like what is being repaired. All are one draw call
const MARKS = 16, SIZES = [[2.1, 3.3], [4.3, 4.3], [2.9, 4.9], [5.2, 5.2]], NONE = new THREE.Matrix4().makeScale(0, 0, 0);   // (half as wide and long, for each kind of vehicle; a helicopter's is round)
function marks() {
  const g = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2); g.setAttribute('of', new THREE.InstancedBufferAttribute(new Float32Array(MARKS * 4), 4)); g.setAttribute('size', new THREE.InstancedBufferAttribute(new Float32Array(MARKS * 3), 3));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, vertexShader: 'attribute vec4 of; attribute vec3 size; varying vec4 vOf; varying vec3 vSize; varying vec2 vAt; void main(){ vOf = of; vSize = size; vAt = position.xz * size.xy; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying vec4 vOf; varying vec3 vSize; varying vec2 vAt; void main(){ float r = vSize.z; vec2 q = abs(vAt) - vSize.xy + r; float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; if (d > 0.) discard; float rim = smoothstep(-.32, -.24, d) * smoothstep(0., -.06, d), a = (.16 + .2 * smoothstep(-2.2, 0., d) + .6 * rim) * vOf.a; gl_FragColor = vec4(vOf.rgb * (1. + .7 * rim), a); \n#include <colorspace_fragment>\n }' });
  const o = new THREE.InstancedMesh(g, m, MARKS); o.frustumCulled = false; o.renderOrder = 2; for (let i = 0; i < MARKS; i++) o.setMatrixAt(i, NONE); return o;
}
export class DepotView {
  constructor(scene) { this.scene = scene; this.bars = []; this.marks = marks(); this.lit = 0; scene.add(this.marks); const { shapes, material } = make(); this.mesh = shapes.map((g) => { const o = new THREE.InstancedMesh(g, material, MOST); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; o.count = 0; o.visible = false; scene.add(o); return o; }); this.key = null; this.burnt = []; }
  update(map, dt, eye, fight, health = []) {
    const all = depotsOf(map), key = all.map((d) => `${d.x},${d.z}:${d.h.b.map((b) => b.st).join('')}`).join(' '); if (key !== this.key) { this.key = key; this.place(map, all); }
    this.fills(map, eye);
    this.health(all, health, eye);
    for (const q of this.burnt) { if ((q.t -= dt) > 0 || Math.hypot(q.x - eye.x, q.z - eye.z) > 160) continue; q.t = 0.3; const s = 0.07 + Math.random() * 0.07, w = fight.wind(); fight.bit({ x: q.x + Math.random() - 0.5, y: q.y + 0.2, z: q.z + Math.random() - 0.5, vx: w[0] * 0.5, vy: 1.4, vz: w[1] * 0.5, wind: w, life: 3.4, size: 0.4, grow: 1.9, c: [s, s, s], a: 0.42, drag: 1, lift: 0.4 }); }
  }
  // Depth-tested labels stay behind walls. Reuse sprites and redraw only on damage.
  health(all, values, eye) {
    let used = 0, index = 0;
    if (values.length) for (const {h} of all) for (let n=0; n<h.b.length; n++,index++) {
      const hp = values[index];
      if (!hp || h.b[n].st === GONE) continue;
      const [x,y,z] = tankAt(h,n), distance = Math.hypot(x-eye.x,y-eye.y,z-eye.z);
      if (distance > 85) continue;
      let bar = this.bars[used];
      if (!bar) {
        const canvas = document.createElement('canvas');
        canvas.width = 256; canvas.height = 80;
        const map = new THREE.CanvasTexture(canvas);
        map.colorSpace = THREE.SRGBColorSpace;
        bar = new THREE.Sprite(new THREE.SpriteMaterial({map,depthWrite:false,toneMapped:false}));
        this.scene.add(bar);
        this.bars.push(bar);
      }
      used++;
      bar.visible = true;
      bar.position.set(x,y+1.65,z);
      const width = Math.min(2.2,Math.max(.7,distance*.09));
      bar.scale.set(width,width*80/256,1);
      if (bar.hp === hp) continue;
      bar.hp = hp;
      const texture = bar.material.map, ctx = texture.image.getContext('2d');
      ctx.clearRect(0,0,256,80);
      ctx.fillStyle = '#091317ed'; ctx.fillRect(0,0,256,80);
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold 29px system-ui'; ctx.textAlign = 'center';
      ctx.fillText('TANK HP  '+hp+'%',128,40);
      ctx.fillStyle = '#4d5557'; ctx.fillRect(14,54,228,12);
      ctx.fillStyle = hp <= 30 ? '#ff674b' : '#ffc362'; ctx.fillRect(14,54,228*hp/100,12);
      texture.needsUpdate = true;
    }
    for (let i=used; i<this.bars.length; i++) this.bars[i].visible = false;
  }
  fills(map, eye) {
    let n = 0; const o = this.marks, { of, size } = o.geometry.attributes, beat = 0.62 + 0.38 * Math.sin(performance.now() / 1000 * 4.4); for (const c of map.cars || []) {
      if (!c.fills || c.hp <= 0 || n >= MARKS || Math.hypot(c.x - eye.x, c.z - eye.z) > 150) continue; const [a, b] = SIZES[c.kind || 0], yaw = heading(c); tint(C1, c.fuel / 100); of.setXYZW(n, C1.r, C1.g, C1.b, beat); size.setXYZ(n, a, b, c.kind & 1 ? a : 0.7);
      o.setMatrixAt(n++, m1.compose(p1.set(c.x, groundAt(map, c.x, c.z, c.y) + 0.035, c.z), q1.setFromAxisAngle(UP, yaw), s1.set(a, 1, b)));
    }
    if (!n && !this.lit) return; for (let i = n; i < this.lit; i++) o.setMatrixAt(i, NONE); this.lit = n; o.instanceMatrix.needsUpdate = of.needsUpdate = size.needsUpdate = true;
  }
  place(map, all) {
    const n = [0, 0, 0]; this.burnt = []; for (const d of all) {
      const f = fortsOf(map)[d.base], { h } = d; h.b.forEach((b, k) => {
        const [x, y, z] = tankAt(h, k), gone = b.st === GONE, i = gone ? 2 : d.kind === FLIERS ? 0 : 1, [dx, dz] = d.kind === FLIERS ? [x - d.x, z - d.z] : [f.x - x, f.z - z]; let yaw = 0, most = -1e9; for (let q = 0; q < 4; q++) { const [u, v] = [[0, 1], [1, 0], [0, -1], [-1, 0]][q], X = u * h.c + v * h.s, Z = v * h.c - u * h.s, on = X * dx + Z * dz + q * 1e-3; if (on > most) { most = on; yaw = Math.atan2(X, Z); } }   // (its ladder and pump to the outside)
        if (n[i] >= MOST) return; this.mesh[i].setMatrixAt(n[i]++, m1.compose(p1.set(x, h.y, z), q1.setFromAxisAngle(UP, yaw), ONE)); if (gone) this.burnt.push({ x, y: h.y, z, t: Math.random() * 0.3 });
      });
    }
    this.mesh.forEach((o, i) => { o.count = n[i]; o.visible = n[i] > 0; o.instanceMatrix.needsUpdate = true; });
  }
}
