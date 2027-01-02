// What stands on the map, in the editor: marks over bases, flags, houses and the hangar ships' places; taking hold of one,
// moving, turning, taking away, adding. Every change goes through setDown (shared/lay.js), which makes the ground ready anew.
import { ShipModel } from './render/ship.js';
import * as THREE from 'three';
import { DRY, heightAt, waterAt } from '/shared/terrain.js';
import { FORT, beyond } from '/shared/fort.js';
import { TURNS, setHouses, toHouse } from '/shared/houses.js';
import { apart, beside, covers, design, place, reseat as settle, village } from '/shared/build.js';
import { bridgeFrom, endsOf, partsOfBridge, rework, sampleOf, work, workOf } from '/shared/works.js';
import { ARM, POLE, streetLayout } from '/shared/street.js';
import { build } from '/shared/fort.js';
import { modelOf } from './render/houses.js';
import { SHIP, housePad, laneBy, furnish, landAt, setDown, shipFits, thingsOf } from '/shared/lay.js';
import { wiring } from '/shared/lights.js';
import { offRoad } from '/shared/trees.js';
import { inOrder, flagGroups } from '/shared/battle.js';

// whether the walls of two houses meet, seen from above
const HOUSES = new Set(['house', 'cottage', 'tall', 'barn']);
function overlap(a, b) {
  const side = (h) => { const [c, s] = TURNS[h.t]; return [[c, -s, h.w * 2], [s, c, h.d * 2]]; }, A = side(a), B = side(b), x = b.x - a.x, z = b.z - a.z, reach = (S, u, v) => S.reduce((n, [p, q, r]) => n + Math.abs(p * u + q * v) * r, 0);
  return [...A, ...B].every(([u, v]) => Math.abs(x * u + z * v) < reach(A, u, v) + reach(B, u, v));
}
const PLANKS = new Set(['jetty', 'bridge', 'fence']), reseat = (map, h) => (h.works ? rework(map, h) : settle(map, h));
const C = { base: ['#4aa3ff', '#ff6a5a'], flag: '#f4efe2', lamp: '#ffe08a', house: '#ffd27a', ship: '#9fd6e8' }, STEP = Math.PI / 8, LETTERS = 'ABCDEFGH', far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
function sign(text, color) {   // a round sign that is as large from any distance
  const c = document.createElement('canvas'); c.width = c.height = 96; const g = c.getContext('2d'); g.fillStyle = '#101615dd'; g.strokeStyle = color; g.lineWidth = 7; g.beginPath(); g.arc(48, 48, 41, 0, 7); g.fill(); g.stroke(); g.fillStyle = color; g.font = '700 46px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 48, 51);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, sizeAttenuation: false, depthTest: false, transparent: true, toneMapped: false })); s.scale.setScalar(0.038); s.renderOrder = 9; return s;
}
export class Things {
  constructor(ctx) { this.ctx = ctx; this.group = new THREE.Group(); this.marks = []; this.picked = null; this.grab = null; this.ring = null; this.box = null; this.stale = false; }   // ctx: { map(), bare(), camera, together() (the whole village?), remember(), changed(text, bad), say(text, bad) }
  // ---- marks ----
  draw() {
    for (const m of this.marks) m.o.traverse((q) => { if (q.parent?.name === 'ship') return; q.geometry?.dispose(); q.material?.map?.dispose(); q.material?.dispose(); }); this.group.clear(); this.marks = []; const map = this.ctx.map(), T = this.T = thingsOf(map);
    (T.bases || []).forEach((p, i) => { this.mark('base', i, p, p.ship ? `${i + 1}⇣` : String(i + 1), C.base[i], p.walls ? this.outline(p, 'base') : this.outline(p, 'flag', C.base[i])); if (p.ship) this.mark('ship', i, { x: p.ship[0], z: p.ship[1] }, `${i + 1}⚓`, C.base[i], this.lies(i, p.ship[2])); }); (T.flags || []).forEach((p, i) => this.mark('flag', i, p, this.letter(p), C.flag, this.outline(p, 'flag')));
    (T.lamps || []).forEach((p, i) => this.mark('lamp', i, p, '✦', C.lamp));
    if (this.picked) { const { kind, i } = this.picked; if (!this.list(kind)?.[i]) this.picked = null; } this.frame();
  }
  mark(kind, i, p, text, color, more) { const o = new THREE.Group(), s = sign(text, color); s.position.y = kind === 'lamp' ? 8 : kind === 'flag' ? 16 : 24; o.add(s); if (more) o.add(more); this.group.add(o); const m = { kind, i, o, s, more, was: more?.rotation.y || 0 }; this.marks.push(m); this.at(m, p); }
  at(m, p) { const map = this.ctx.map(), w = waterAt(map, p.x, p.z); m.o.position.set(p.x, Math.max(heightAt(map, p.x, p.z), w ?? -1e9), p.z); }
  outline(p, kind, color = C.flag) {
    const pts = []; for (let i = 0; i < 48; i++) { const a = i / 48 * Math.PI * 2, u = Math.sin(a), v = Math.cos(a); let r = 14; if (kind === 'base') { r = 30; while (beyond({ x: 0, z: 0, t: p.t }, u * r, v * r) < 0) r += 1; } pts.push(new THREE.Vector3(u * r, 1, v * r)); }
    return new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: kind === 'base' ? '#ffd27a' : color, depthTest: false, transparent: true, opacity: 0.8 }));
  }
  lies(i, t) { if (!this.model) return this.hull(t); const m = new ShipModel(this.model, i + 1); m.show(0, false, true); m.group.rotation.y = t * STEP; return m.group; }   // (the ship itself, once it is loaded)
  hull(t) { const { long: L, wide: W } = SHIP, s = new THREE.Shape([[-W / 2, -L / 2], [W / 2, -L / 2], [W / 2, L * 0.36], [W * 0.2, L / 2], [-W * 0.2, L / 2], [-W / 2, L * 0.36]].map(([x, y]) => new THREE.Vector2(x, y))), g = new THREE.ExtrudeGeometry(s, { depth: 12, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, 12, 0), o = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: 0x77858c })); o.rotation.y = t * Math.PI / 8; return o; }   // (only a mark: its size and way)
  frame() {   // what is chosen: a larger sign, a box round each house, and the ring one turns it by
    for (const o of [this.box, this.ring]) if (o) { this.group.remove(o); o.traverse((q) => { q.geometry?.dispose(); q.material?.dispose(); }); } this.box = this.ring = null; const p = this.picked, map = this.ctx.map(); for (const m of this.marks) m.s.scale.setScalar(p?.kind === m.kind && p.i === m.i ? 0.052 : 0.038); if (!p) return; const at = this.list(p.kind)[p.i];
    if (p.kind === 'house') { this.box = new THREE.Group(); this.box.position.set(at.x, at.y, at.z); for (const i of this.along(p.i)) { const h = this.T.houses[i], g = h.works ? new THREE.BoxGeometry(h.w * 3 + 0.6, 2.4, h.d * 3 + 0.6) : new THREE.BoxGeometry(h.w * 4, h.n * 3 + 4, h.d * 4), o = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: C.house, transparent: true, opacity: 0.22, depthWrite: false })); o.add(new THREE.LineSegments(new THREE.EdgesGeometry(g), new THREE.LineBasicMaterial({ color: C.house, depthTest: false }))); o.position.set(h.x - at.x, h.y - at.y + (h.works ? 0.6 : h.n * 1.5 + 2), h.z - at.z); o.rotation.y = h.t * STEP; this.box.add(o); } this.group.add(this.box); }
    if (this.turns()) {
      const r = p.kind === 'lamp' ? 6 : p.kind === 'house' ? Math.max(9, at.r + 3) : p.kind === 'ship' ? SHIP.long / 2 + 12 : 78, R = (this.ring = new THREE.Group()), flat = (g, color, opacity = 1) => { const o = new THREE.Mesh(g.rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity, side: THREE.DoubleSide, toneMapped: false })); o.renderOrder = 8; R.add(o); return o; }, w = r * 0.022 + 0.15;
      flat(new THREE.RingGeometry(r - w, r + w, 96), '#ffffff', 0.75); for (let k = 0; k < 16; k++) flat(new THREE.PlaneGeometry(w, k % 4 ? r * 0.07 : r * 0.13).rotateZ(-k * STEP).translate(-Math.sin(-k * STEP) * r, Math.cos(k * STEP) * r, 0), '#ffffff', 0.75);
      const hand = new THREE.Group(); hand.add(flat(new THREE.ShapeGeometry(new THREE.Shape([[-r * 0.09, -r * 0.62], [0, -r * 0.82], [r * 0.09, -r * 0.62]].map(([x, y]) => new THREE.Vector2(x, y)))), '#ffb43c')), hand.add(flat(new THREE.CircleGeometry(r * 0.075, 28).translate(0, -r, 0), '#ffb43c')); R.add(hand);   // (its arrow points where the front is: the door, the gate, the bow)
      R.r = r; R.hand = hand; R.front = this.front(p.kind, at); hand.rotation.y = R.front + at.t * STEP; const y = Math.max(heightAt(map, at.x, at.z), waterAt(map, at.x, at.z) ?? -1e9) + 1.2; R.position.set(at.x, y, at.z); this.group.add(R);
    }
  }
  front(kind, at) { if (kind === 'ship' || kind === 'lamp') return 0; if (kind === 'base') return Math.PI; const s = wiring(at)?.switches[0]; return s ? Math.atan2(-s.nx, -s.nz) : 0; }
  // is the pointer on the ring (or its knob)? Pulled, it turns what is chosen that way
  knob(e) { const R = this.ring; if (!R) return false; const on = this.plane(e, R.position.y); if (on && Math.abs(Math.hypot(on.x - R.position.x, on.z - R.position.z) - R.r) < R.r * 0.09) return true; const a = R.hand.rotation.y, v = new THREE.Vector3(R.position.x + Math.sin(a) * R.r, R.position.y, R.position.z + Math.cos(a) * R.r).project(this.ctx.camera); return v.z < 1 && Math.hypot((v.x + 1) / 2 * innerWidth - e.clientX, (1 - v.y) / 2 * innerHeight - e.clientY) < 24; }
  plane(e, y) { const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), this.ctx.camera); return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), new THREE.Vector3()); }
  pull(e) {
    const g = this.grab, R = this.ring, at = this.plane(e, R.position.y); if (!at) return;
    const t = ((Math.round((Math.atan2(at.x - R.position.x, at.z - R.position.z) - R.front) / STEP) % 16) + 16) % 16; if (t === g.t) return; g.t = t; R.hand.rotation.y = R.front + t * STEP; const by = (t - g.was) * STEP, m = this.marks.find((m) => m.kind === this.picked.kind && m.i === this.picked.i); if (m?.more) m.more.rotation.y = m.was + by; if (this.box) this.box.rotation.y = by; this.colour();
  }
  // red as long as it can't be left there
  // The preview and drop both use the same proposed terrain. Only commit writes it to the editor.
  building() {
    if (this.held) return HOUSES.has(this.held.what) || this.held.what === 'base';
    if (!this.grab) return false;
    const { kind, i } = this.picked;
    return kind === 'base' || (kind === 'house' && !this.T.houses[i].works);
  }
  prepared(sites, others) {
    const map = this.ctx.map(), pad = housePad(map, sites, others);
    if (this.trial?.length !== map.h.length) this.trial = new Float32Array(map.h.length);
    this.trial.set(map.h);
    for (const [k, y] of pad) this.trial[k] = y;
    const meta = { ...map.meta, spawn: { x: 1e6, z: 1e6 } };
    return { pad, land: { ...map, h: this.trial, trees: null, meta } };
  }
  moving(T, moved) {
    const others = T.houses.filter((_, i) => !moved.has(i));
    const sites = [...moved].map(i => T.houses[i]).filter(h => !h.works);
    const { pad, land } = sites.length ? this.prepared(sites, others) : { land: this.ctx.map() };
    const houses = new Map();
    for (const i of moved) {
      const h = reseat(land, T.houses[i]);
      if (h && this.room(h, i, others, T)) houses.set(i, h);
    }
    return { pad, houses };
  }
  colour() {
    const g = this.grab, p = this.picked, set = g && this.change(g), T = set && { ...this.T, ...set };
    const no = !!T && (!!set.no || !!this.bad(T));
    if (T && !no && p.kind === 'house' && set.moved) {
      const { houses } = this.moving(T, set.moved);
      return [...set.moved].forEach((i, k) => this.paint(this.box.children[k], !houses.has(i)));
    }
    this.paint(this.box, no);
    this.paint(this.marks.find(m => m.kind === p?.kind && m.i === p.i)?.more, no);
  }
  paint(o, no) { o?.traverse((q) => { if (!q.material) return; q.userData.own ??= q.material.color.getHex(); q.material.color.set(no ? 0xff4030 : q.userData.own); }); }
  list(kind) { return { base: this.T.bases, flag: this.T.flags, house: this.T.houses, lamp: this.T.lamps, ship: this.T.bases?.map((b) => b.ship && { x: b.ship[0], z: b.ship[1], t: b.ship[2] }) }[kind]; }
  // flags are lettered from the first base to the other, as in the match
  letter(f) { const { bases, flags } = this.T; return LETTERS[(bases ? inOrder(flags, ...bases) : flags).indexOf(f)] || ''; }
  name(p = this.picked) {
    if (!p) return '';
    if (p.kind === 'flag') {
      const { flags, bases } = this.T, flag = flags[p.i];
      const index = flagGroups(flags, ...bases).findIndex(g => g.includes(flag));
      return `Flag ${this.letter(flag)} · Sector ${index + 2}`;
    }
    return p.kind === 'house' ? { jetty: 'Jetty', bridge: 'Bridge', fence: 'Fence' }[workOf(this.T.houses[p.i])] || 'House' : p.kind === 'lamp' ? 'Streetlight'
      : p.kind === 'ship' ? `Side ${p.i + 1}: hangar ship` : `Side ${p.i + 1}: ${this.T.bases[p.i].walls ? 'base on land' : this.T.bases[p.i].ship ? 'landing place' : 'place to drop in'}`; }
  turns(p = this.picked) { return !!p && (p.kind === 'house' || p.kind === 'lamp' || p.kind === 'ship' || (p.kind === 'base' && this.T.bases[p.i].walls)); }
  // ---- taking hold ----
  find(e, hit) {   // the sign under the pointer, or else what stands where it meets the ground
    const v = new THREE.Vector3(), W = innerWidth, H = innerHeight; let best = null, low = 26; for (const m of this.marks) { v.copy(m.s.position).add(m.o.position).project(this.ctx.camera); if (v.z > 1) continue; const d = Math.hypot((v.x + 1) / 2 * W - e.clientX, (1 - v.y) / 2 * H - e.clientY); if (d < low) { low = d; best = m; } } if (best) return { kind: best.kind, i: best.i, sign: true };
    if (!hit) return null; const T = this.T, h = T.houses.findIndex((h) => { const [a, b] = toHouse(h, hit.x, hit.z); return h.works ? Math.abs(a) < h.w * 1.5 + 1.5 && Math.abs(b) < h.d * 1.5 + 1.5 : Math.abs(a) < h.w * 2 + 2 && Math.abs(b) < h.d * 2 + 2; }); if (h >= 0) return { kind: 'house', i: h }; const f = (T.flags || []).findIndex((f) => far(f, hit) < 8); if (f >= 0) return { kind: 'flag', i: f };
    const s = T.bases ? T.bases.findIndex(({ ship }) => { if (!ship) return false; const [x, z, t] = ship, [c, q] = TURNS[t], a = hit.x - x, b = hit.z - z; return Math.abs(a * c - b * q) < SHIP.wide / 2 && Math.abs(a * q + b * c) < SHIP.long / 2; }) : -1; if (s >= 0) return { kind: 'ship', i: s }; const b = (T.bases || []).findIndex((b) => b.walls && beyond(b, hit.x, hit.z) < 0); return b >= 0 ? { kind: 'base', i: b } : null;
  }
  down(e, hit) {
    if (this.knob(e)) { const t = this.list(this.picked.kind)[this.picked.i].t; this.grab = { turning: true, was: t, t }; return true; }
    // a sign can be dragged at once, what stands on the ground only when it is chosen already: else one would move houses while looking round
    const f = this.find(e, hit), same = f && this.picked?.kind === f.kind && this.picked.i === f.i; if (!f || !(same || f.sign)) return false; if (!same) { this.picked = f; this.frame(); } const { kind, i } = f, at = this.list(kind)[i]; this.grab = hit ? { from: { x: at.x, z: at.z }, dx: at.x - hit.x, dz: at.z - hit.z, to: null } : null; return true;
  }
  choose(e, hit) { this.picked = this.find(e, hit); this.frame(); }
  move(e, hit) {
    const g = this.grab; if (!g) return; if (g.turning) return this.pull(e); if (!hit) return; const map = this.ctx.map(), lim = map.half - 21, c = (v) => Math.round(Math.min(lim, Math.max(-lim, v)) * 2) / 2, to = { x: c(hit.x + g.dx), z: c(hit.z + g.dz) }; if (!g.to && far(to, g.from) < 1.5) return; g.to = to;
    const m = this.marks.find((m) => m.kind === this.picked.kind && m.i === this.picked.i), y = Math.max(heightAt(map, to.x, to.z), waterAt(map, to.x, to.z) ?? -1e9); if (m) this.at(m, to); if (this.box) this.box.position.set(to.x, y, to.z); if (this.ring) this.ring.position.set(to.x, y + 1.2, to.z); this.colour();
  }
  // what the pointer has done so far, as a change of the lists
  change(g) {
    const { kind, i } = this.picked, T = this.T, by = g.turning ? g.t - g.was : 0; if (g.turning ? !by : !g.to) return null; const t = (v) => (v + by + 16) % 16;
    if (kind === 'lamp') return { lamps: T.lamps.map((l, k) => (k === i ? { ...l, ...g.to, t: t(l.t) } : l)) }; if (kind === 'flag') return { flags: T.flags.map((f, k) => (k === i ? T.houses.reduce((p, h) => beside(h, p, T.houses), { ...f, ...g.to }) : f)) }; if (kind === 'base') return { bases: T.bases.map((b, k) => (k === i ? { ...b, ...g.to, t: t(b.t) } : b)) };
    if (kind === 'ship') return { bases: T.bases.map((b, k) => (k === i ? { ...b, ship: g.to ? [Math.round(g.to.x), Math.round(g.to.z), b.ship[2]] : [b.ship[0], b.ship[1], t(b.ship[2])] } : b)) };
    const all = this.along(i), o = T.houses[i], dx = g.to ? g.to.x - g.from.x : 0, dz = g.to ? g.to.z - g.from.z : 0, [c, s] = TURNS[t(0)]; if (o.works && o.n > 1) return this.again(all, (p) => { const a = p.x - o.x, b = p.z - o.z; return by ? { x: o.x + a * c + b * s, z: o.z - a * s + b * c } : { x: p.x + dx, z: p.z + dz }; }); const houses = T.houses.map((h, k) => { if (!all.has(k)) return h; const a = h.x - o.x, b = h.z - o.z; return by ? { ...h, x: o.x + a * c + b * s, z: o.z - a * s + b * c, t: t(h.t) } : { ...h, x: h.x + dx, z: h.z + dz }; }); return { houses, moved: all, ...this.shift(T.flags, [...all].map((k) => houses[k]), houses) };
  }
  // a bridge that was drawn is made anew between its two ends, wherever they are now
  again(all, to) { const L = this.T.houses, parts = bridgeFrom(this.ctx.map(), ...endsOf([...all].map((k) => L[k])).map(to)), rest = L.filter((_, k) => !all.has(k)); if (typeof parts === 'string') return { houses: L, no: parts }; return { houses: [...rest, ...parts], no: parts.some((h) => rest.some((o) => overlap(o, h))) ? 'Something stands there already.' : '', first: rest.length }; }
  // where it has no room, the nearest place that has: a road leads to every flag, and houses belong there. try(offset): what it gives, or nothing
  nearby(at) { for (let r = 0; r <= 16; r += 2) for (let k = 0, n = r ? 12 : 1; k < n; k++) { const o = at({ x: Math.round(Math.sin(k / 6 * Math.PI) * r * 2) / 2, z: Math.round(Math.cos(k / 6 * Math.PI) * r * 2) / 2 }); if (o) return o; } return null; }
  // a house may be put down on a flag: its pole goes beside the wall
  shift(flags, put, all) { const to = flags.map((f) => put.reduce((p, h) => beside(h, p, all), f)); return to.some((f, i) => f !== flags[i]) ? { flags: to } : {}; }
  up() {
    const g = this.grab, p = this.picked, set = g && this.change(g); this.grab = null; if (!set) return; if (p.kind === 'ship' && g.to) { const b = set.bases[p.i]; if (shipFits(this.ctx.map(), b.ship)) Object.assign(b, landAt(this.ctx.map(), b.ship, set.bases[1 - p.i], this.T.flags) || {}); }   // (its landing place follows it to the nearest shore)
    this.commit(set, `${this.name(p)}${set.moved?.size > 1 ? ` and ${set.moved.size - 1} more` : ''} ${g.turning ? 'turned' : 'moved'}.`);
  }
  // what goes with house i: all parts of a long bridge, or its village if that is wished
  along(i) { return this.T.houses[i].works ? new Set(partsOfBridge(this.T.houses, i)) : this.ctx.together() ? this.village(i) : new Set([i]); }
  village(i) { const L = this.T.houses, all = new Set([i]), q = [i]; for (const k of q) L.forEach((h, n) => { if (!all.has(n) && !h.works && far(h, L[k]) < 27) { all.add(n); q.push(n); } }); return all; }
  // ---- changing ----
  // why it can't stand there, or null
  bad(T) {
    const map = this.ctx.map(), land = { ...map, h: this.ctx.bare(), houses: null }, wet = (p) => { const w = waterAt(land, p.x, p.z); return w !== null && w > heightAt(land, p.x, p.z); };
    if (T.bases.some(b => b.walls && Math.max(Math.abs(b.x), Math.abs(b.z)) > map.half - 90)) return 'Keep the full base inside the map.';
    if (T.bases.some(b => !b.walls && wet(b)) || T.flags.some(wet)) return 'That is in the water.';
    if (far(T.bases[0], T.bases[1]) < (T.bases.every(b => b.walls) ? 190 : 60)) return 'The two bases would be too close to each other.';
    if (T.lamps?.some((l) => !this.T.lamps.includes(l) && !streetLayout(map, [l.x, l.z, l.t]).length)) return 'A streetlight needs dry, level ground beside the road, not on it or in a house.'; if (T.flags.some((f) => T.bases.some((b) => b.walls && beyond(b, f.x, f.z) < 20))) return 'A flag has to stand outside the bases.'; if (T.flags.some((f, i) => T.flags.some((q, k) => k < i && far(f, q) < 32))) return 'Two flags would be too close to each other.'; const ships = T.bases.flatMap((b) => (b.ship ? [b.ship] : [])); if (ships.length > 1 && Math.hypot(ships[0][0] - ships[1][0], ships[0][1] - ships[1][1]) < 200) return 'The two hangar ships would be too close to each other.'; if (ships.some((s) => !shipFits(map, s))) return `A hangar ship needs ${SHIP.long} m of water, at least ${SHIP.deep} m deep.`; return null;
  }
  commit(set, text) {
    if (!set) return false;
    const { moved, no: not, first, pad: proposed, ...rest } = set;
    const T = { ...this.T, ...rest }, map = this.ctx.map(), why = not || this.bad(T);
    if (why) { this.draw(); return this.ctx.say(why, true); }
    let pad = proposed;
    if (moved) {
      const change = this.moving(T, moved);
      if (change.houses.size !== moved.size) {
        this.draw();
        const h = T.houses[[...moved][0]];
        return this.ctx.say(h.works ? this.whyNot(h) : 'Keep the building inside the map and clear of roads and other structures.', true);
      }
      pad = change.pad;
      T.houses = T.houses.map((h, i) => change.houses.get(i) || h);
    }
    this.ctx.remember();
    if (first !== undefined) this.picked = { kind: 'house', i: first };
    const was = rest.bases || pad ? { h: map.h.slice(), forts: map.meta.forts || [] } : null;
    if (pad) {
      const bare = this.ctx.bare();
      for (const [k, y] of pad) {
        bare[k] += y - map.h[k];
        map.h[k] = y;
      }
    }
    const lost = rest.bases ? setDown(map, this.ctx.bare(), { ...T, stay: true })
      : furnish(map, rest.houses || rest.flags ? T : { ...T, houses: undefined });
    if ((rest.bases || rest.flags) && map.meta.laid) this.stale = true;
    this.ctx.changed(text + (lost ? ` ${lost} house${lost > 1 ? 's' : ''} had no room any more.` : ''), was);
    return true;
  }
  clear(h, T) { return offRoad(this.ctx.map().meta.roads || [], h.x, h.z) > Math.min(h.w, h.d) * 2 && !T.flags.some((f) => covers(h, f)) && !T.bases.some((b) => b.walls && beyond(b, h.x, h.z) < 6 + h.r); }   // of roads, flags and bases
  // room for house `i` as it would be: one that only turns where it stands asks for no more than that no wall meets another, however close they were built
  room(h, i, others, T) { if (h.works) return !others.some((o) => overlap(o, h)); return far(this.T.houses[i], h) < 0.1 ? !others.some((o) => overlap(o, h)) : !this.hits(h, others) && this.clear(h, T); }
  whyNot(h) { const q = work(this.ctx.map(), workOf(h), h.x, h.z, h.t); return typeof q === 'string' ? q : 'Something stands there already.'; }
  hits(h, others) { return others.some((o) => far(o, h) < (o.r + h.r) * 0.72); }
  // a step to the left (1) or right (-1); where there is no room that way, on to the next step with room
  turn(way = 1) { if (!this.turns()) return; const { kind, i } = this.picked, { t } = this.list(kind)[i]; for (let k = 1; k < 16; k++) if (this.commit(this.change({ turning: true, was: t, t: t + way * k }), `${this.name()} turned${k > 1 ? ', past where it had no room' : ''}.`)) return; }
  remove() {
    const p = this.picked, T = this.T; if (!p) return; if (p.kind === 'base' || p.kind === 'ship') return this.ctx.say('A battle needs a base for each side. Move it, or choose the other kind of base.', true); if (p.kind === 'flag' && T.flags.length < 2) return this.ctx.say('A battle needs at least one flag.', true); const text = `${this.name()} taken away.`; this.picked = null;
    const all = p.kind === 'house' ? this.along(p.i) : new Set([p.i]), bridge = p.kind === 'house' && T.houses[p.i].works; this.commit({ [`${p.kind}s`]: this.list(p.kind).filter((_, i) => !all.has(i)) }, all.size > 1 && !bridge ? `${all.size} houses taken away.` : text);
  }
  // ---- the gallery ----
  // A card is chosen: what it stands for follows the pointer, see-through, until it is dropped. Pressed and dragged, its front follows the pointer
  hold(what) { this.drop(); if (!what) return; this.held = { what, seed: this.seed(), t: 0, own: false, at: null, set: null, why: '' }; this.picked = null; this.frame(); }
  seed() { return Math.floor(Math.random() * 4294967296); }
  drop() { if (this.held?.o) this.clean(this.held.o); this.held = null; }
  clean(o) { this.group.remove(o); o.traverse((q) => { q.geometry?.dispose(); q.material?.dispose?.(); }); }
  // a house on level ground, as the card shows it
  sample(type, seed) { const { map } = this.ctx, m = map(), flat = (this.flat?.n === m.n ? this.flat : (this.flat = { size: m.size, half: m.half, n: m.n, h: new Float32Array(m.h.length), w: new Float32Array(m.w.length).fill(DRY), trees: null, houses: null, meta: { spawn: { x: 1e6, z: 1e6 } } })); return place(flat, { type, seed, x: 0, z: 0, t: 0, face: 0 }, 0); }
  // what is drawn of it, its front to +z
  shape(what, seed, color) {
    const g = new THREE.Group(), glass = () => new THREE.MeshLambertMaterial({ color, transparent: true, opacity: 0.55, side: THREE.DoubleSide }), line = () => new THREE.LineBasicMaterial({ color, depthTest: false }), box = (w, h, d, x, y, z, turn = 0) => { const b = new THREE.BoxGeometry(w, h, d), o = new THREE.Mesh(b, glass()); o.add(new THREE.LineSegments(new THREE.EdgesGeometry(b), line())); o.position.set(x, y, z); o.rotation.y = turn; g.add(o); return o; };
    if (what === 'flag') { box(0.4, 13, 0.4, 0, 6.5, 0); box(5, 3, 0.2, 2.7, 11, 0); g.add(this.outline({ x: 0, z: 0, t: 0 }, 'flag', color)); } else if (what === 'lamp') { box(0.3, POLE, 0.3, 0, POLE / 2, 0); box(0.45, 0.25, ARM, 0, POLE, ARM / 2); const r = new THREE.RingGeometry(0.7, 1, 24).rotateX(-Math.PI / 2).translate(0, 0.2, 0); g.add(new THREE.Mesh(r, glass())); }
    else if (what === 'ship') g.add(this.hull(0)); else if (what === 'base') { const turned = new THREE.Group(); turned.add(this.outline({ x: 0, z: 0, t: 0 }, 'base')); g.add(turned); for (const h of build({ x: 0, z: 0, t: 0 }, 0)) if (h.n > 0 && h.b.length > 3) { const o = box(h.w * 4, 3.2 * h.n, h.d * 4, h.x, 1.6 * h.n, h.z, h.t * STEP); turned.add(o); } turned.rotation.y = Math.PI; }
    else if (what !== 'village' && !PLANKS.has(what)) { const h = this.sample(what, seed), o = modelOf(h); o.material = glass(); o.matrixAutoUpdate = true; o.position.set(0, 0, 0); g.add(o); const b = new THREE.BoxGeometry(h.w * 4, 0.1, h.d * 4); const e = new THREE.LineSegments(new THREE.EdgesGeometry(b), line()); e.position.y = 0.3; g.add(e); }
    return g;
  }
  picture(what) {   // for its card: solid, in plain colours
    const g = new THREE.Group(), mat = (color) => new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }), box = (w, h, d, x, y, z, color, turn = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color)); o.position.set(x, y, z); o.rotation.y = turn; g.add(o); }, house = (type, seed, x = 0, z = 0, turn = 0) => { const h = this.sample(type, seed), o = modelOf(h); o.material = mat([0xd9ccb0, 0xa89f8e, 0x96764f][h.m] ?? 0xd9ccb0); const roof = new THREE.Color(0x9c5540), own = new THREE.Color([0xd9ccb0, 0xa89f8e, 0x96764f][h.m] ?? 0xd9ccb0), p = o.geometry.attributes.mark || o.geometry.attributes.color, n = o.geometry.attributes.position.count, c = new Float32Array(n * 3), N = o.geometry.attributes.normal; for (let i = 0; i < n; i++) (N.getY(i) > 0.35 && o.geometry.attributes.position.getY(i) > 2.6 ? roof : own).toArray(c, i * 3); o.geometry.setAttribute('color', new THREE.BufferAttribute(c, 3)); o.material.vertexColors = true; o.material.color.set(0xffffff); o.matrixAutoUpdate = true; o.position.set(x, 0, z); o.rotation.y = turn; g.add(o); };
    if (what === 'flag') { box(0.35, 13, 0.35, 0, 6.5, 0, 0xd8d4c8); box(6, 3.6, 0.25, 3.1, 11, 0, 0xe2a33b); } else if (what === 'lamp') { box(0.22, POLE, 0.22, 0, POLE / 2, 0, 0x6f7a7c); box(0.16, 0.16, ARM, 0, POLE, ARM / 2, 0x6f7a7c); box(0.5, 0.18, 0.95, 0, POLE - 0.05, ARM, 0xffe9b0); } else if (what === 'ship') { g.add(this.hull(0)); box(9, 14, 26, 14, 19, -8, 0x9aa5aa); } else if (what === 'base') { box(120, 0.5, 118, 0, 0, 0, 0x8c8672); for (const h of build({ x: 0, z: 0, t: 0 }, 0)) if (h.n > 0 && h.b.length > 3) box(h.w * 4, 3.4 * h.n, h.d * 4, h.x, 1.7 * h.n, h.z, h.m === 4 ? 0x5e7050 : 0xb4b1a6, h.t * STEP); g.rotation.y = Math.PI; } else if (what === 'village') { house('house', 5, -9, 0, 0.3); house('cottage', 2, 8, 4, -0.4); house('tall', 9, 3, -13, 0.2); house('barn', 3, 21, -12, -0.2); } else if (PLANKS.has(what)) { const h = sampleOf(what), o = modelOf(h); o.material = mat(0xa88760); o.matrixAutoUpdate = true; o.position.set(0, h.y, 0); g.add(o); if (what !== 'fence') box(what === 'jetty' ? 20 : 26, 0.1, what === 'jetty' ? 20 : 13, 0, 0.4, 0, 0x4f8fa8); if (what === 'jetty') box(2.6, 1.2, 9, 5, 1, 6, 0x5e7050); } else house(what, { cottage: 2, house: 5, tall: 9, barn: 3 }[what]); return g;
  }
  // the pointer is over `hit` (null: beside the land). aim: he holds the button down since hit was `at`
  hover(e, hit, aim) {
    const q = this.held; if (!q || !this.T) return; if (!hit && !aim) { if (q.o) q.o.visible = false; q.at = q.set = null; return; } const map = this.ctx.map(), turns = !['flag', 'village'].includes(q.what), lim = map.half - 21, c = (v) => Math.round(Math.min(lim, Math.max(-lim, v)) * 2) / 2;
    if (aim && q.what === 'bridge') { if (!hit) return; const to = { x: c(hit.x), z: c(hit.z) }; if (q.to && far(to, q.to) < 0.9) return; q.to = far(to, q.at) > 5 ? to : null; } else if (aim) { const p = this.plane(e, q.y), a = p && far(p, q.at) > 3 ? Math.round(Math.atan2(p.x - q.at.x, p.z - q.at.z) / STEP) : null; if (a === null) return; const t = (a + 32) % 16; if (t === q.t && q.own) return; q.t = t; q.own = true; } else { q.to = null; const to = { x: c(hit.x), z: c(hit.z) }; if (q.at && far(to, q.at) < 0.4 && !q.dirty) return; q.at = to; if (!q.own) q.t = this.toRoad(q); } q.dirty = false; q.y = Math.max(heightAt(map, q.at.x, q.at.z), waterAt(map, q.at.x, q.at.z) ?? -1e9);
    const { set, why, houses, side, tells } = this.would(q); q.set = set; q.why = why; q.tells = tells; const color = why ? '#ff5a45' : side !== undefined ? C.base[side] : '#8dff9a';
    if (PLANKS.has(q.what)) { if (q.o) this.clean(q.o); if (houses) { q.o = new THREE.Group(); for (const h of houses) { const o = modelOf(h); o.material = new THREE.MeshLambertMaterial({ color, transparent: true, opacity: 0.7, side: THREE.DoubleSide }); o.matrixAutoUpdate = true; o.position.set(h.x, h.y, h.z); q.o.add(o); } this.group.add(q.o); } else { q.o = this.outline({ x: 0, z: 0, t: 0 }, 'flag', color); q.o.scale.setScalar(0.35); q.o.position.set(q.at.x, q.y + 0.3, q.at.z); this.group.add(q.o); } return; }
    if (q.what === 'village') { if (q.o) this.clean(q.o); q.o = new THREE.Group(); q.o.add(this.outline({ x: 0, z: 0, t: 0 }, 'flag', color)); for (const h of houses || []) { const b = new THREE.BoxGeometry(h.w * 4, h.n * 3 + 2, h.d * 4), o = new THREE.Mesh(b, new THREE.MeshLambertMaterial({ color, transparent: true, opacity: 0.55 })); o.add(new THREE.LineSegments(new THREE.EdgesGeometry(b), new THREE.LineBasicMaterial({ color, depthTest: false }))); o.position.set(h.x - q.at.x, h.y - q.y + h.n * 1.5 + 1, h.z - q.at.z); o.rotation.y = h.t * STEP; q.o.add(o); } this.group.add(q.o); }
    else if (!q.o) { q.o = this.shape(q.what, q.seed, color); this.group.add(q.o); if (turns) { const r = { base: 78, ship: SHIP.long / 2 + 10, lamp: 4 }[q.what] || 9, a = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([[-r * 0.1, -r], [0, -r * 1.22], [r * 0.1, -r]].map(([x, y]) => new THREE.Vector2(x, y)))).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffb43c', depthTest: false, side: THREE.DoubleSide, toneMapped: false })); a.position.y = 0.6; a.renderOrder = 9; a.userData.keep = true; q.o.add(a); } } else q.o.traverse((o) => { if (o.material && !o.userData.keep) o.material.color.set(color); });
    q.o.visible = true; const to = HOUSES.has(q.what) && houses?.[0] || q.at; q.o.position.set(to.x, (to === q.at ? q.y : to.y) + 0.05, to.z); q.o.rotation.y = q.what === 'village' ? 0 : q.t * STEP;
  }
  // houses and streetlights turn to the nearest road by themselves, ships broadside to the land, until he turns them
  toRoad(q) { const { x, z } = q.at; if (q.what === 'jetty' || q.what === 'bridge') return this.bestWay(q); if (q.what === 'base') { const o = this.T.bases[1 - this.nearer(q.at)]; return (Math.round(Math.atan2(o.x - x, o.z - z) / STEP) + 32) % 16; } if (q.what === 'ship') return (Math.round(Math.atan2(-x, -z) / STEP) + 36) % 16; let best = null, low = 30; for (const r of this.ctx.map().meta.roads || []) for (let i = 1; i + 3 < r.length; i += 2) { const dx = r[i + 2] - r[i], dz = r[i + 3] - r[i + 1], l = dx * dx + dz * dz, k = l ? Math.min(1, Math.max(0, ((x - r[i]) * dx + (z - r[i + 1]) * dz) / l)) : 0, p = { x: r[i] + dx * k, z: r[i + 1] + dz * k }, d = far(p, q.at); if (d < low) { low = d; best = p; } } return best && low > 0.3 ? (Math.round(Math.atan2(best.x - x, best.z - z) / STEP) + 32) % 16 : q.t; }
  // the way a jetty or a bridge needs the fewest planks; as it was, if nothing fits
  bestWay(q) { const map = this.ctx.map(); let best = q.t, low = Infinity; for (let k = 0; k < (q.what === 'jetty' ? 16 : 8); k++) { const h = work(map, q.what, q.at.x, q.at.z, k); if (typeof h === 'string') continue; const v = h.d + Math.hypot(h.x - q.at.x, h.z - q.at.z) * 0.05; if (v < low) { low = v; best = k; } } return best; }
  nearer(p) { const m = (b) => (b.ship ? { x: b.ship[0], z: b.ship[1] } : b), [a, b] = this.T.bases; return far(m(a), p) <= far(m(b), p) ? 0 : 1; }
  turnHeld(way) { const q = this.held; if (!q || ['flag', 'village'].includes(q.what)) return; q.t = (q.t + way + 16) % 16; q.own = q.dirty = true; if (q.at) this.hover(null, { ...q.at }); }
  // what the lists would be with it dropped there: { set, why (not), houses, side }
  would({ what, at, to, t, seed }) {
    const T = this.T, map = this.ctx.map(), done = (set, more) => ({ set, why: this.bad({ ...T, ...set }) || '', ...more }); if (!T.bases) return { why: 'Press Randomize or choose how many flags first, then the map has bases.' };
    if (what === 'flag') {
      if (T.flags.length >= 8) return { why: 'Eight flags are the most.' };
      return done({ flags: [...T.flags, T.houses.reduce((p, h) => beside(h, p, T.houses), at)] });
    }
    if (what === 'lamp') return T.lamps.length >= 60 ? { why: 'Sixty streetlights of your own are the most.' } : done({ lamps: [...T.lamps, { ...at, t }] });
    if (what === 'base' || what === 'ship') { const side = this.nearer(at), b = what === 'base' ? { ...at, t: (t + 8) % 16, walls: true } : { ...T.bases[side], t: 0, walls: false, ship: [Math.round(at.x), Math.round(at.z), t] }; return done({ bases: T.bases.map((o, i) => (i === side ? b : o)) }, { side }); }
    if (what === 'bridge' && to) { const all = bridgeFrom(map, at, to); if (typeof all === 'string') return { why: all }; const long = `${all.reduce((n, h) => n + h.d, 0) * 3} m${all.boats ? ', high enough for boats to pass under it' : ''}`; if (all.some((h) => T.houses.some((o) => overlap(o, h)))) return { why: 'Something stands there already.', houses: all }; return { ...done({ houses: [...T.houses, ...all] }), houses: all, tells: `A bridge of ${long}. Let go to build it` }; }
    if (PLANKS.has(what)) { const h = work(map, what, at.x, at.z, t); if (typeof h === 'string') return { why: h }; if (T.houses.some((o) => overlap(o, h))) return { why: 'Something stands there already.', houses: [h] }; return { ...done({ houses: [...T.houses, h] }), houses: [h] }; }
    const land = { ...map, trees: null, meta: { ...map.meta, spawn: { x: 1e6, z: 1e6 } } }, roads = map.meta.roads || [], ok = (h) => offRoad(roads, h.x, h.z) > h.d * 2 + 1 && !(what === 'village' && T.flags.some((f) => covers(h, f, 2.5))) && !T.bases.some((b) => b.walls && beyond(b, h.x, h.z) < FORT.flat + h.r); setHouses(land, T.houses);
    let pad, more;
    if (what === 'village') more = village(land, at.x, at.z, laneBy(roads, at), seed, 8, ok);
    else {
      const { w, d } = design(what, seed);
      const h = this.nearby(p => {
        const site = { type: what, seed, x: at.x + p.x, z: at.z + p.z, t, face: 0 };
        if (offRoad(roads, site.x, site.z) <= d * 2 + 1) return null;
        const footprint = { ...site, w, d };
        if (T.houses.some(o => !apart(o, footprint, 1.5))) return null;
        const trial = this.prepared([footprint], T.houses);
        trial.land.houses = land.houses;
        const house = place(trial.land, site, 1.5);
        if (!house || !ok(house)) return null;
        pad = trial.pad;
        return house;
      });
      more = h ? [h] : [];
    }
    if (!more.length) return { why: 'No room here. Keep buildings inside the map and clear of roads and other structures.' };
    const houses = [...T.houses, ...more];
    return { ...done({ houses, pad, ...this.shift(T.flags, more, houses) }), houses: more };

  }
  // let go: it is put down, and the next one is in the hand
  land() {
    const q = this.held; if (!q?.at) return; if (!q.set || q.why) return this.ctx.say(q.why, true); const set = q.set; if (q.what === 'ship') { const i = this.nearer(q.at), b = set.bases[i]; Object.assign(b, landAt(this.ctx.map(), b.ship, set.bases[1 - i], this.T.flags) || {}); }
    if (q.what === 'base' || q.what === 'ship') this.ctx.chose(this.nearer(q.at), q.what === 'base' ? 1 : 2); const text = { flag: 'Flag added.', lamp: 'Streetlight added.', village: `A village of ${(set.houses?.length || 0) - this.T.houses.length} houses.`, base: 'New base on land.', ship: 'New hangar ship.', jetty: 'Jetty added: an attack boat waits at it for the nearest base.', bridge: 'Bridge added. Press Remap roads to lead a road over it, or draw one.', fence: 'Fence added.' }[q.what] || 'House added.'; if (this.commit(set, text)) { q.seed = this.seed(); if (q.o) this.clean(q.o); q.o = null; q.own = false; q.to = q.set = null; q.tells = ''; q.dirty = true; }
  }
}
