// Lamplight after nightfall: in every house, out through its windows and doors, and under the floodlights of the military bases.
// Lights of three.js would cost far too much, so it is worked out beforehand, seen from above, in one picture for the whole map
// (LAMPS in light.js reads it; two points a metre). Its left half says how much light falls on a place: r from the lamps of houses,
// g from floodlights (both as square roots, for finer steps in the dark), ba where the floodlight comes from. Its right half says, in
// centimetres, how high the lamps hang there: over them it is dark, so nothing shines on the roofs. A house that is switched off or
// loses its power has its part of the picture painted again.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SHADE, lit } from './light.js';
import { box, tube } from './sentry.js';
import { fortsOf, fromFort, things } from '/shared/fort.js';
import { GONE, K, M, toHouse, toWorld, yawOf } from '/shared/houses.js';
import { lights, powered, wiring } from '/shared/lights.js';
import { heightAt } from '/shared/terrain.js';

const FINE = 0.5, HIGH = 9.7, REACH = 60, SPILL = 9, MOST = 96, SEEN = 55, C = M.cell / 2, V = new THREE.Vector3(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), S1 = new THREE.Vector3(), M1 = new THREE.Matrix4(), smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// the floodlights of the bases: { x, y, z, dx, dz: which way their heads look }. A pole near the middle looks at the hangar
export const headOf = (x, z) => (Math.hypot(x, z) < 12 ? [0, 1] : [-x / Math.hypot(x, z), -z / Math.hypot(x, z)]);
const floodsOf = (map) => fortsOf(map).flatMap((f) => { const y = heightAt(map, f.x, f.z); return things().filter((t) => t.k === 'light').map((t) => { const [x, z] = fromFort(f, t.x, t.z), [a, b] = headOf(t.x, t.z), [dx, dz] = fromFort({ ...f, x: 0, z: 0 }, a, b); return { x, y: y + HIGH, z, dx, dz }; }); });
// what stands in the way of floodlight: boxes in the frames of houses
function standing(map) {
  const out = []; for (const h of map.houses?.list || []) { const add = (x0, x1, z0, z1, top) => out.push({ h, x0, x1, z0, z1, top }), k = h.b[0]?.k; if (wiring(h)) add(-h.w * C, h.w * C, -h.d * C, h.d * C, h.n * M.storey); else if (k === K.rampart) add(-h.w * C, h.w * C, -C, 0.5 - C, M.rampart.high); else if (k !== K.pave) for (const p of h.solids) if (p.t0 > 2 && p.x1 - p.x0 > 1 && p.b0 < 1) add(p.x0, p.x1, p.z0, p.z1, p.t0); } return out;
}
let shapes = null;
function make() {
  if (shapes) return shapes; const shade = new THREE.LatheGeometry([[0.03, 0.17], [0.05, 0.15], [0.07, 0.1], [0.2, 0.02], [0.205, 0], [0.19, 0.005], [0.06, 0.085]].map(([a, b]) => new THREE.Vector2(a, b)), 16), bulb = new THREE.SphereGeometry(0.05, 10, 8).translate(0, 0.035, 0), paint = (g, c) => { const k = new Float32Array(g.attributes.position.count * 3), q = new THREE.Color(c); for (let i = 0; i < k.length; i += 3) q.toArray(k, i); g.setAttribute('color', new THREE.BufferAttribute(k, 3)); const o = g.index ? g.toNonIndexed() : g; o.deleteAttribute('uv'); return o; }, plain = (g) => { const o = g.index ? g.toNonIndexed() : g; o.deleteAttribute('uv'); return o; };
  return (shapes = { lamp: mergeGeometries([paint(shade, 0x39443a), paint(bulb, 0xf4efd8)]), cord: plain(tube(0.008, 1, 0, 0.5, 0, 0x17181a, 'y', 6)), plate: mergeGeometries([box(0.085, 0.125, 0.018, 0, 0, 0, 0xc9c3b2), box(0.026, 0.05, 0.02, 0, 0.004, 0.01, 0x8d8778), box(0.02, 0.1, 0.008, 0, 0.5, -0.004, 0x5d594e)].map(plain)), material: lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.05, side: THREE.DoubleSide }), { rim: true, lamps: true }) });
}
export class Lamps {
  constructor(scene) {
    const { lamp, cord, plate, material } = make(); [this.lamps, this.cords, this.plates] = [lamp, cord, plate].map((g) => { const o = new THREE.InstancedMesh(g, material, MOST); o.frustumCulled = false; o.count = 0; o.visible = false; o.receiveShadow = true; scene.add(o); return o; }); this.t = 0; this.map = null; this.houses = [];
  }
  // another map, or other houses on it
  set(map) {
    this.map = map; this.houses = (map.houses?.list || []).filter((h) => wiring(h)); this.on = new Map(this.houses.map((h) => [h, lights(h)])); this.t = 0; this.floods = floodsOf(map); SHADE.lampMap.value.dispose(); if (!this.houses.length) { this.tex = null; SHADE.lampSpan.value.set(0, 0, 0, 0); return; }
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; const grow = (x, z, r) => { x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); z0 = Math.min(z0, z - r); z1 = Math.max(z1, z + r); }; for (const h of this.houses) grow(h.x, h.z, h.r + SPILL); for (const f of this.floods) grow(f.x, f.z, REACH);
    this.x0 = Math.floor(x0) - 1; this.z0 = Math.floor(z0) - 1; this.w = Math.ceil((x1 - this.x0 + 1) / FINE); this.d = Math.ceil((z1 - this.z0 + 1) / FINE); const { w, d } = this; this.data = new Uint8Array(w * 2 * d * 4); this.tex = new THREE.DataTexture(this.data, w * 2, d); this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter; SHADE.lampMap.value = this.tex; this.up = false; this.tex.onUpdate = () => { this.up = true; };   // (before all of it has been sent to the graphics chip, no parts of it are)
    SHADE.lampSpan.value.set(this.x0, this.z0, w, d); this.flood();
    for (const h of this.houses) this.paint(...this.around(h)); this.tex.clearUpdateRanges(); this.tex.needsUpdate = true;
  }
  // the light of the floodlights, once for the map: a point a metre, softened between
  flood() {
    this.base = null; if (!this.floods.length) return; const w = Math.ceil(this.w / 2) + 1, d = Math.ceil(this.d / 2) + 1, B = (this.base = { w, d, v: new Float32Array(w * d * 3), tall: new Float32Array(w * d) }), all = standing(this.map);
    for (const f of this.floods) {
      const near = all.filter(({ h }) => Math.hypot(h.x - f.x, h.z - f.z) < REACH + h.r).map((o) => { const [a, b] = toHouse(o.h, f.x, f.z); return { ...o, a, b, rise: f.y - o.h.y }; }), i0 = Math.max(0, Math.floor(f.x - REACH - this.x0)), i1 = Math.min(w - 1, Math.ceil(f.x + REACH - this.x0)), j0 = Math.max(0, Math.floor(f.z - REACH - this.z0)), j1 = Math.min(d - 1, Math.ceil(f.z + REACH - this.z0));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = this.x0 + i, z = this.z0 + j, dx = f.x - x, dz = f.z - z, r = Math.sqrt(dx * dx + dz * dz); if (r > REACH) continue; const ahead = r > 1 ? -(dx * f.dx + dz * f.dz) / r : 1, q = HIGH * HIGH / (r * r * 0.32 + HIGH * HIGH), e = q * (0.3 + 0.7 * Math.max(smooth(-0.35, 0.75, ahead), 1 - smooth(1, 9, r))) * (1 - smooth(REACH * 0.55, REACH, r)); if (e < 0.004) continue;
        let free = true; for (const o of near) { const [u, v] = toHouse(o.h, x, z), a = o.a - u, b = o.b - v; let t0 = 0, t1 = 1; if (Math.abs(a) < 1e-6) { if (u < o.x0 || u > o.x1) continue; } else { const p = (o.x0 - u) / a, s = (o.x1 - u) / a; t0 = Math.max(t0, Math.min(p, s)); t1 = Math.min(t1, Math.max(p, s)); } if (Math.abs(b) < 1e-6) { if (v < o.z0 || v > o.z1) continue; } else { const p = (o.z0 - v) / b, s = (o.z1 - v) / b; t0 = Math.max(t0, Math.min(p, s)); t1 = Math.min(t1, Math.max(p, s)); } if (t0 < t1 && o.rise * t0 < o.top) { free = false; break; } }
        const k = j * w + i; if (!B.tall[k]) B.tall[k] = f.y; if (!free) continue; const l = Math.sqrt(r * r + HIGH * HIGH); B.v[k * 3] += e; B.v[k * 3 + 1] += e * dx / l; B.v[k * 3 + 2] += e * dz / l;
      }
    }
    this.paint(0, 0, this.w - 1, this.d - 1, true);
  }
  around(h, more = SPILL) { const r = h.r + more, a = (v, o) => Math.floor((v - o) / FINE); return [Math.max(0, a(h.x - r, this.x0)), Math.max(0, a(h.z - r, this.z0)), Math.min(this.w - 1, a(h.x + r, this.x0)), Math.min(this.d - 1, a(h.z + r, this.z0))]; }
  // points i0..i1, j0..j1 of the picture: floodlight, and what each lit house adds. bare: without the houses
  paint(i0, j0, i1, j1, bare = false) {
    const { w, data, base: B } = this, n = i1 - i0 + 1, warm = new Float32Array(n * (j1 - j0 + 1)), tall = new Float32Array(warm.length), under = new Uint8Array(warm.length);
    if (!bare) for (const h of this.houses) {
      const [a0, b0, a1, b1] = this.around(h), on = this.on.get(h), { lamps, tops, ways } = wiring(h), hall = lamps[0]?.y > 4 ? 26 : 5; if (a0 > i1 || a1 < i0 || b0 > j1 || b1 < j0) continue;
      for (let j = Math.max(b0, j0); j <= Math.min(b1, j1); j++) for (let i = Math.max(a0, i0); i <= Math.min(a1, i1); i++) {
        const [u, v] = toHouse(h, this.x0 + (i + 0.5) * FINE, this.z0 + (j + 0.5) * FINE), k = (j - j0) * n + i - i0; if (Math.abs(u) > h.w * C + SPILL || Math.abs(v) > h.d * C + SPILL) continue; if (Math.abs(u) < h.w * C && Math.abs(v) < h.d * C) {
          under[k] = 1; const top = tops[Math.min(h.d - 1, Math.floor(v / M.cell + h.d / 2)) * h.w + Math.min(h.w - 1, Math.floor(u / M.cell + h.w / 2))]; tall[k] = h.y + (top || 2.3); if (!on) continue; let e = 0; for (const l of lamps) e = Math.max(e, 1 / (1 + ((u - l.x) ** 2 + (v - l.z) ** 2) / hall)); warm[k] = 0.3 + 0.7 * e; continue;
        }
        if (!on || under[k]) continue; let e = 0; for (const o of ways) { const x = u - o.x, z = v - o.z, out = x * o.nx + z * o.nz; if (out < -0.3 || out > SPILL) continue; const side = Math.abs(x * o.nz - z * o.nx), half = o.half + out * 0.45; e += o.k * Math.exp(-Math.max(0, out) / o.far) * (1 - smooth(half * 0.6, half * 1.25 + 0.2, side)) * (1 - smooth(SPILL * 0.6, SPILL, out)); } if (e > 0.003) { warm[k] = Math.min(1, warm[k] + e); tall[k] ||= h.y + 2.4; }
      }
    }
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = (j - j0) * n + i - i0, o = (j * w * 2 + i) * 4, p = o + w * 4; let e = 0, dx = 0, dz = 0, t = tall[k];
      if (B && !under[k]) { const x = Math.min(B.w - 1.001, (i + 0.5) * FINE), z = Math.min(B.d - 1.001, (j + 0.5) * FINE), a = x | 0, b = z | 0, f = x - a, g = z - b, c = b * B.w + a; const at = (q) => (B.v[c * 3 + q] * (1 - f) + B.v[c * 3 + 3 + q] * f) * (1 - g) + (B.v[(c + B.w) * 3 + q] * (1 - f) + B.v[(c + B.w) * 3 + 3 + q] * f) * g; e = at(0); if (e > 1e-4) { dx = at(1) / e; dz = at(2) / e; } t = B.tall[c] || t; }
      data[o] = 255 * Math.sqrt(warm[k]); data[o + 1] = 255 * Math.sqrt(Math.min(1, e)); data[o + 2] = 127.5 + 127 * dx; data[o + 3] = 127.5 + 127 * dz; const cm = Math.min(65535, Math.max(0, Math.round((t + 100) * 100))); data[p] = cm >> 8; data[p + 1] = cm & 255;
    }
    if (bare || !this.up) return; for (let j = j0; j <= j1; j++) this.tex.addUpdateRange((j * w * 2 + i0) * 4, n * 4);
  }
  get lit() { return !!this.tex && SHADE.lampOn.value > 0.1; }
  // the floodlights' glare: a small white-hot face, and a halo that grows with the distance and in thick air. S: where they are drawn (sparks.js)
  glares(S, eye) {
    const night = SHADE.lampOn.value; if (this.tex && night > 0.02) { const thick = 1 + Math.min(1.5, SHADE.murk.value * 3 + SHADE.rain.value * 0.8 + SHADE.flakes.value * 0.8); for (const f of this.floods) { const ex = eye.x - f.x, ey = eye.y - f.y, ez = eye.z - f.z, l = Math.hypot(ex, ey, ez) || 1, k = Math.max(0, (ex * f.dx + ez * f.dz - ey * 0.25) / l) ** 1.5 * night; if (k < 0.02) continue; for (const a of [-0.6, 0.6]) { const x = f.x + f.dz * a + f.dx * 0.26, z = f.z - f.dx * a + f.dz * 0.26; S.puff(x, f.y, z, 0.26, 5 * k, 5.2 * k, 5.4 * k); S.puff(x + f.dx * 0.1, f.y, z + f.dz * 0.1, (0.9 + l * 0.012) * thick, 0.34 * k, 0.37 * k, 0.42 * k, 0, 0, 1); } } }
  }
  update(dt, eye) {
    if (!this.tex) { SHADE.lampOn.value = 0; return; } SHADE.lampOn.value = smooth(0.35, 0.6, SHADE.night.value);
    if ((this.t -= dt) > 0) return; this.t = 0.1; let changed = false;
    for (const h of this.houses) { const on = lights(h); if (on === this.on.get(h)) continue; this.on.set(h, on); this.paint(...this.around(h)); changed = true; } if (changed) this.tex.needsUpdate = true;
    let n = 0, m = 0; for (const h of this.houses) { if (Math.hypot(h.x - eye.x, h.z - eye.z) > SEEN + h.r) continue; const { lamps, switches } = wiring(h), up = powered(h); Q.setFromAxisAngle(UP, yawOf(h));
      if (up) for (const l of lamps) if (l.cord && n < MOST) { const [x, z] = toWorld(h, l.x, l.z); this.lamps.setMatrixAt(n, M1.compose(V.set(x, h.y + l.y, z), Q, S1.set(1, 1, 1))); this.cords.setMatrixAt(n++, M1.compose(V.set(x, h.y + l.y + 0.15, z), Q, S1.set(1, l.cord - 0.12, 1))); }
      for (const s of switches) if (m < MOST && h.b[s.n].st !== GONE) { const [x, z] = toWorld(h, s.x, s.z); this.plates.setMatrixAt(m++, M1.compose(V.set(x, h.y + s.y, z), Q.setFromAxisAngle(UP, yawOf(h) + Math.atan2(s.nx, s.nz)), S1.set(1, 1, 1))); } }
    for (const [o, k] of [[this.lamps, n], [this.cords, n], [this.plates, m]]) { o.count = k; o.visible = k > 0; if (k) o.instanceMatrix.needsUpdate = true; }
  }
}
