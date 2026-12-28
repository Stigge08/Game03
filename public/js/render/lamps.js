// Lamplight after nightfall: in every house, out through its windows and doors, and under the floodlights of the military bases.
// Lights of three.js would cost far too much, so it is worked out beforehand, seen from above, in one picture for the whole map
// (LAMPS in light.js reads it; two points a metre). Its left half says how much light falls on a place: r from the lamps of houses,
// g from floodlights (both as square roots, for finer steps in the dark), ba where the floodlight comes from. Its right half says, in
// centimetres, the first lamp height (RG) and the upper floors' brightness (BA).
// Indoors the unused floodlight direction is zero on multi-storey cells.
// Height limits illumination above each floor: over them it is dark, so nothing shines on the roofs. A house that is switched off or
// loses its power has its part of the picture painted again.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SHADE, lit } from './light.js';
import { box, tube } from './sentry.js';
import { StreetView } from './street.js';
import { houseDusk, streetOn, streetPower, POLE, THROW } from '/shared/street.js';
import { fixtures, HIGH, roomLighting } from '/shared/lights.js';
import { GONE, K, M, toHouse, toWorld, yawOf } from '/shared/houses.js';
import { lights, powered, wiring } from '/shared/lights.js';


const FINE = 0.5, REACH = 60, SPILL = 9, MOST = 96, SEEN = 55, C = M.cell / 2, V = new THREE.Vector3(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), S1 = new THREE.Vector3(), M1 = new THREE.Matrix4(), smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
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
    this.street = new StreetView(scene);
    const { lamp, cord, plate, material } = make(); [this.lamps, this.cords, this.plates, this.faces] = [lamp, cord, plate, box(1,1,1,0,0,0,0xf4efd8)].map((g) => { const o = new THREE.InstancedMesh(g, material, MOST); o.frustumCulled = false; o.count = 0; o.visible = false; o.receiveShadow = true; scene.add(o); return o; }); this.t = 0; this.map = null; this.houses = [];
  }
  // another map, or other houses on it
  set(map) {
    this.streets = fixtures(map).streets.map(f => ({ ...f, source:f }));
    this.street.update([],V);
    this.map = map; this.houses = (map.houses?.list || []).filter((h) => wiring(h)); this.on = new Map(this.houses.map(h => [h, false])); this.t = 0; this.floods = fixtures(map).floods.map(f => ({ ...f })); this.sources = [...this.floods,...this.streets]; this.damage = new Map(); this.structure = new Map(this.houses.map(h => [h, h.again])); SHADE.lampMap.value.dispose(); if (!this.houses.length && !this.sources.length) { this.tex = null; SHADE.lampSpan.value.set(0, 0, 0, 0); return; }
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; const grow = (x, z, r) => { x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); z0 = Math.min(z0, z - r); z1 = Math.max(z1, z + r); }; for (const h of this.houses) grow(h.x, h.z, h.r + SPILL); for (const f of this.sources) grow(f.x, f.z, f.street ? THROW : REACH);
    this.x0 = Math.floor(x0) - 1; this.z0 = Math.floor(z0) - 1; this.w = Math.ceil((x1 - this.x0 + 1) / FINE); this.d = Math.ceil((z1 - this.z0 + 1) / FINE); const { w, d } = this; this.data = new Uint8Array(w * 2 * d * 4); this.tex = new THREE.DataTexture(this.data, w * 2, d); this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter; SHADE.lampMap.value = this.tex; this.up = false; this.tex.onUpdate = () => { this.up = true; };   // (before all of it has been sent to the graphics chip, no parts of it are)
    SHADE.lampSpan.value.set(this.x0, this.z0, w, d); this.flood();
    for (const h of this.houses) this.paint(...this.around(h)); this.tex.clearUpdateRanges(); this.tex.needsUpdate = true;
  }
  // Bake each street and base fixture once at one sample per metre.
  flood() {
    this.base = null; if (!this.sources.length) return; const w = Math.ceil(this.w / 2) + 1, d = Math.ceil(this.d / 2) + 1, B = (this.base = { w, d, v: new Float32Array(w * d * 3), tall: new Float32Array(w * d), street: new Float32Array(w * d) }), all = standing(this.map);
    for (const f of this.sources) {
      const reach = f.street ? THROW : REACH, high = f.street ? POLE : HIGH;
      // Retain the unoccluded samples so a lost head only changes this pole's footprint.
      f.samples = [];
      f.strength = f.street ? 0 : 1;
      const near = all.filter(({ h }) => Math.hypot(h.x - f.x, h.z - f.z) < reach + h.r).map((o) => { const [a, b] = toHouse(o.h, f.x, f.z); return { ...o, a, b, rise: f.y - o.h.y }; }), i0 = Math.max(0, Math.floor(f.x - reach - this.x0)), i1 = Math.min(w - 1, Math.ceil(f.x + reach - this.x0)), j0 = Math.max(0, Math.floor(f.z - reach - this.z0)), j1 = Math.min(d - 1, Math.ceil(f.z + reach - this.z0));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = this.x0 + i, z = this.z0 + j, dx = f.x - x, dz = f.z - z, r = Math.sqrt(dx * dx + dz * dz); if (r > reach) continue; const ahead = r > 1 ? -(dx * f.dx + dz * f.dz) / r : 1, q = high * high / (r * r * 0.32 + high * high), e = f.street ? streetPower(f,x,z) * .94 : q * (0.3 + 0.7 * Math.max(smooth(-0.35, 0.75, ahead), 1 - smooth(1, 9, r))) * (1 - smooth(reach * 0.55, reach, r)); if (e < 0.004) continue;
        let free = true; for (const o of near) { const [u, v] = toHouse(o.h, x, z), a = o.a - u, b = o.b - v; let t0 = 0, t1 = 1; if (Math.abs(a) < 1e-6) { if (u < o.x0 || u > o.x1) continue; } else { const p = (o.x0 - u) / a, s = (o.x1 - u) / a; t0 = Math.max(t0, Math.min(p, s)); t1 = Math.min(t1, Math.max(p, s)); } if (Math.abs(b) < 1e-6) { if (v < o.z0 || v > o.z1) continue; } else { const p = (o.z0 - v) / b, s = (o.z1 - v) / b; t0 = Math.max(t0, Math.min(p, s)); t1 = Math.min(t1, Math.max(p, s)); } if (t0 < t1 && o.rise * t0 < o.top) { free = false; break; } }
        const k = j * w + i; if (!B.tall[k]) B.tall[k] = f.y; if (!free) continue; const l = Math.sqrt(r * r + high * high); f.samples.push(k * 3, e, e * dx / l, e * dz / l); if (f.street) continue; B.v[k * 3] += e; B.v[k * 3 + 1] += e * dx / l; B.v[k * 3 + 2] += e * dz / l;
      }
      f.samples = new Float32Array(f.samples);
    }
    this.paint(0, 0, this.w - 1, this.d - 1, true);
  }
  around(h, more = SPILL) { const r = h.r + more, a = (v, o) => Math.floor((v - o) / FINE); return [Math.max(0, a(h.x - r, this.x0)), Math.max(0, a(h.z - r, this.z0)), Math.min(this.w - 1, a(h.x + r, this.x0)), Math.min(this.d - 1, a(h.z + r, this.z0))]; }
  // points i0..i1, j0..j1 of the picture: floodlight, and what each lit house adds. bare: without the houses
  paint(i0, j0, i1, j1, bare = false) {
    const { w, data, base: B } = this, n = i1 - i0 + 1, warm = new Float32Array(n * (j1 - j0 + 1)), tall = new Float32Array(warm.length), under = new Uint8Array(warm.length);
    if (!bare) for (const h of this.houses) {
      const [a0, b0, a1, b1] = this.around(h), on = this.on.get(h);
      if (a0 > i1 || a1 < i0 || b0 > j1 || b1 < j0) continue;
      const { tops } = wiring(h), { intensity, openings, levels } = roomLighting(h);
      for (let j = Math.max(b0, j0); j <= Math.min(b1, j1); j++) for (let i = Math.max(a0, i0); i <= Math.min(a1, i1); i++) {
        const [u, v] = toHouse(h, this.x0 + (i + 0.5) * FINE, this.z0 + (j + 0.5) * FINE), k = (j - j0) * n + i - i0; if (Math.abs(u) > h.w * C + SPILL || Math.abs(v) > h.d * C + SPILL) continue; if (Math.abs(u) < h.w * C && Math.abs(v) < h.d * C) {
          const top = tops[Math.floor(v / M.cell + h.d / 2) * h.w + Math.floor(u / M.cell + h.w / 2)];
          const stacked = levels > 1 && top > M.storey;
          under[k] = stacked ? 2 : 1;
          tall[k] = h.y + (stacked ? 2.3 : top || 2.3);
          warm[k] = on ? intensity(0, u, v) : 0;
          const p = (j * w * 2 + i + w) * 4;
          data[p+2] = on && stacked ? 255 * Math.sqrt(intensity(1,u,v)) : 0;
          data[p+3] = on && stacked && top > 2*M.storey ? 255 * Math.sqrt(intensity(2,u,v)) : 0;
          continue;
        }
        if (!on || under[k]) continue; let e = 0; for (const o of openings) { const x = u - o.x, z = v - o.z, out = x * o.nx + z * o.nz; if (out < -0.3 || out > SPILL) continue; const side = Math.abs(x * o.nz - z * o.nx), half = o.half + out * 0.45; e += o.k * Math.exp(-Math.max(0, out) / o.far) * (1 - smooth(half * 0.6, half * 1.25 + 0.2, side)) * (1 - smooth(SPILL * 0.6, SPILL, out)); } if (e > 0.003) { warm[k] = Math.min(1, warm[k] + e); tall[k] ||= h.y + 2.4; }
      }
    }
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = (j - j0) * n + i - i0, o = (j * w * 2 + i) * 4, p = o + w * 4; let e = 0, dx = 0, dz = 0, t = tall[k];
      if (B && !under[k]) { const x = Math.min(B.w - 1.001, (i + 0.5) * FINE), z = Math.min(B.d - 1.001, (j + 0.5) * FINE), a = x | 0, b = z | 0, f = x - a, g = z - b, c = b * B.w + a; const at = (q) => (B.v[c * 3 + q] * (1 - f) + B.v[c * 3 + 3 + q] * f) * (1 - g) + (B.v[(c + B.w) * 3 + q] * (1 - f) + B.v[(c + B.w) * 3 + 3 + q] * f) * g; e = at(0); if (e > 1e-4) { dx = at(1) / e; dz = at(2) / e; } t = B.tall[c] || t;
        // Outside, the spare height channels store the streetlight fraction.
        data[p+2] = e > .001 ? 255*Math.min(1,Math.max(0,B.street[c]/e)) : 0;
      }
      data[o] = 255 * Math.sqrt(warm[k]); data[o + 1] = 255 * Math.sqrt(Math.min(1, e)); data[o + 2] = under[k] === 2 ? 0 : 127.5 + 127 * dx; data[o + 3] = under[k] === 2 ? 0 : 127.5 + 127 * dz; const cm = Math.min(65535, Math.max(0, Math.round((t + 100) * 100))); data[p] = cm >> 8; data[p + 1] = cm & 255;
    }
    if (bare || !this.up) return;
    for (let j = j0; j <= j1; j++) {
      const start = (j * w * 2 + i0) * 4;
      this.tex.addUpdateRange(start, n * 4);
      this.tex.addUpdateRange(start + w * 4, n * 4);
    }
  }
  get lit() { return !!this.tex && SHADE.lampOn.value > 0.1; }
  // the floodlights' glare: a small white-hot face, and a halo that grows with the distance and in thick air. S: where they are drawn (sparks.js)
  glares(S, eye) {
    const night = SHADE.lampOn.value;
    if (night > .02) for (const f of this.streets) {
      if (!f.strength) continue;
      const d = Math.hypot(f.x-eye.x,f.y-eye.y,f.z-eye.z);
      if (d > 240 || eye.y > f.y+.2) continue;
      const k = night * (1-smooth(175,240,d));
      S.puff(f.x,f.y-.04,f.z,.13+d*.0016,5*k,3.8*k,2.1*k);
      S.puff(f.x,f.y-.09,f.z,(.52+d*.01)*(1+SHADE.rain.value*.6),.5*k,.34*k,.16*k,0,0,1);
    }
    if (this.tex && night > 0.02) { const thick = 1 + Math.min(1.5, SHADE.murk.value * 3 + SHADE.rain.value * 0.8 + SHADE.flakes.value * 0.8); for (const f of this.floods) { const ex = eye.x - f.x, ey = eye.y - f.y, ez = eye.z - f.z, l = Math.hypot(ex, ey, ez) || 1, k = Math.max(0, (ex * f.dx + ez * f.dz - ey * 0.25) / l) ** 1.5 * night; if (k < 0.02) continue; for (const { x, z, broken } of f.heads) { if (broken) continue; S.puff(x, f.y, z, 0.26, 5 * k, 5.2 * k, 5.4 * k); S.puff(x + f.dx * 0.1, f.y, z + f.dz * 0.1, (0.9 + l * 0.012) * thick, 0.34 * k, 0.37 * k, 0.42 * k, 0, 0, 1); } } }
  }
  update(dt, eye, sound) {
    if (!this.tex) { SHADE.lampOn.value = 0; return; } const sunY = SHADE.sunDir.value.y; SHADE.lampOn.value = smooth(0, .038, -sunY);
    this.street.step(this.map,this.streets,dt,eye,sound);
    if ((this.t -= dt) > 0) {
      if (this.street.moving) this.street.update(this.streets,eye);
      return;
    } this.t = 0.1; let changed = false;
    for (const f of this.sources) {
      const strength = f.street ? Number(streetOn(f.source,sunY)) : (f.heads[0].broken ? 0 : .5) + (f.heads[1].broken ? 0 : .5);
      if (strength === f.strength) continue;
      const diff = strength - f.strength, v = this.base.v, samples = f.samples;
      for (let i = 0; i < samples.length; i += 4) {
        const k = samples[i];
        if (f.street) this.base.street[k/3] += diff * samples[i+1];
        for (let j = 0; j < 3; j++) v[k+j] += diff * samples[i+1+j];
      }
      f.strength = strength;
      this.paint(...this.around({ x: f.x, z: f.z, r: f.street ? THROW : REACH }, 2));
      changed = true;
    }
    this.street.update(this.streets,eye);
    for (const h of this.houses) { const on = -sunY >= houseDusk(h) && lights(h), damage = h.lampRevision || 0;
      if (on === this.on.get(h) && damage === (this.damage.get(h) || 0) && h.again === this.structure.get(h)) continue;
      this.structure.set(h, h.again);
      this.damage.set(h, damage); this.on.set(h, on); this.paint(...this.around(h)); changed = true; } if (changed) this.tex.needsUpdate = true;
    let faces = 0;
    for (const f of this.floods) {
      Q.setFromAxisAngle(UP, Math.atan2(f.dx, f.dz));
      for (const a of f.heads) if (!a.broken && faces < MOST) {
        V.set(a.x - .06*f.dx, a.y, a.z - .06*f.dz);
        this.faces.setMatrixAt(faces++, M1.compose(V,Q,S1.set(.54,.34,.03)));
      }
    }
    let n = 0, m = 0; for (const h of this.houses) { if (Math.hypot(h.x - eye.x, h.z - eye.z) > SEEN + h.r) continue; const { lamps, switches } = wiring(h), up = powered(h); Q.setFromAxisAngle(UP, yawOf(h));
      if (up && this.on.get(h)) for (const l of lamps) {
        if (l.cord || l.broken || faces >= MOST) continue;
        const [x,z] = toWorld(h,l.x,l.z);
        const scale = l.y > 5 ? S1.set(1.4,.03,.24) : S1.set(.2,.02,1.2);
        this.faces.setMatrixAt(faces++, M1.compose(V.set(x,h.y+l.y,z),Q,scale));
      }
      if (up) for (const l of lamps) if (!l.broken && l.cord && n < MOST) { const [x, z] = toWorld(h, l.x, l.z); this.lamps.setMatrixAt(n, M1.compose(V.set(x, h.y + l.y, z), Q, S1.set(1, 1, 1))); this.cords.setMatrixAt(n++, M1.compose(V.set(x, h.y + l.y + 0.15, z), Q, S1.set(1, l.cord - 0.12, 1))); }
      for (const s of switches) if (m < MOST && h.b[s.n].st !== GONE) { const [x, z] = toWorld(h, s.x, s.z); this.plates.setMatrixAt(m++, M1.compose(V.set(x, h.y + s.y, z), Q.setFromAxisAngle(UP, yawOf(h) + Math.atan2(s.nx, s.nz)), S1.set(1, 1, 1))); } }
    for (const [o, k] of [[this.lamps, n], [this.cords, n], [this.plates, m], [this.faces, faces]]) { o.count = k; o.visible = k > 0; if (k) o.instanceMatrix.needsUpdate = true; }
  }
}
