// The hangar ship in the picture: the workbench's model (assets/ships), in three distances. What is solid of it is shared/hull.js.
// All of one material is one mesh, so a ship is about six draw calls near by and three far away. What is inside is only drawn for
// whoever is on board or looks in through the stern, and is lit by the ship's own lamps: no sun gets in there.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toHouse, toWorld, yawOf } from '/shared/houses.js';
import { GAPS } from '/shared/grapple.js';
import { SHIP, shipBy } from '/shared/ships.js';
import { lit } from './light.js';
import { json, models } from './load.js';

const DIR = '/assets/ships/hangar_ship_generic/', INSIDE = 60, STERN = 260, BACK = 1.06, SPIN = 0.9;   // INSIDE: how near its side one is when what is inside is drawn; STERN: from how far one sees into the boat hangar; BACK: so much further off a finer model stays; SPIN: the radar, radians a second
const within = (m) => { const own = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { own(s, r); s.fragmentShader = s.fragmentShader.replace('vec2 lightHere = vLight;', 'vec2 lightHere = vec2(0., .3 * vLight.y);').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * (.3 + .14 * abs(inverseTransformDirection(normal, viewMatrix).y));'); }; const key = m.customProgramCacheKey; m.customProgramCacheKey = () => `within ${key()}`; return m; };
// After dark its own lamps shine down its sides, one every 15 m under the edge of the deck, and up the walls of the tower: worked out from where on
// board a point is, so it costs no lights. (Without it nobody sees a ship at night.)
const washed = (m) => {
  const own = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { own(s, r); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec4 vAboard;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAboard = vec4(position, abs(normal.y));');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vAboard;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      if (lampOn > .01) { vec3 a = vAboard.xyz; float down = 11.7 - a.y, off = (fract(a.z / 15.) - .5) * 15., wide = 1.6 + down * .42, side = down > 0. ? exp(-off * off / (wide * wide)) * exp(-down * .16) * smoothstep(0., .5, down) * .62 : 0., tower = a.y > 12.2 && a.x < -9. && a.x > -22. && abs(a.z - 2.2) < 13. ? exp(-(a.y - 12.) * .16) * .3 * (1. - vAboard.w) : 0.;
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .86, .62) * (side + tower) * lampOn; }`); };
  const key = m.customProgramCacheKey; m.customProgramCacheKey = () => `washed ${key()}`; return m;
};
const KIND = (n) => (n === 'team_line' ? 'team' : n === 'radar' ? 'radar' : n === 'detail' ? 'detail' : n === 'inside_detail' ? 'rooms_detail' : n === 'inside_boat_hangar' ? 'boats' : n.startsWith('inside') || n === 'fuel_station' ? 'rooms' : 'out');
// The railing is open where the grappling hook holds (GAPS): each of its triangles that stands there is cut off at both sides of the opening
function opened(g) {
  const src = g.index ? g.toNonIndexed() : g, keys = Object.keys(src.attributes), out = [], P = src.attributes.position, all = (i) => keys.flatMap((k) => { const a = src.attributes[k]; return Array.from({ length: a.itemSize }, (_, c) => a.getComponent(i, c)); }), at = keys.indexOf('position'), o0 = keys.slice(0, at).reduce((n, k) => n + src.attributes[k].itemSize, 0);
  const cut = (poly, d) => { const r = []; poly.forEach((a, i) => { const b = poly[(i + 1) % poly.length], u = d(a), v = d(b); if (u >= 0) r.push(a); if (u * v < 0) { const t = u / (u - v); r.push(a.map((q, k) => q + (b[k] - q) * t)); } }); return r; };
  for (let i = 0; i < P.count; i += 3) {
    let list = [[all(i), all(i + 1), all(i + 2)]]; const ys = [0, 1, 2].map((k) => P.getY(i + k)); if (Math.min(...ys) > 11.9 && Math.max(...ys) < 13.3 && Math.max(...ys) - Math.min(...ys) > 0.5) for (const [x, z, ox, oz, wide] of GAPS) {
      const along = (q) => (q[o0] - x) * oz - (q[o0 + 2] - z) * ox, off = (q) => (q[o0] - x) * ox + (q[o0 + 2] - z) * oz, w = wide + 0.35; list = list.flatMap((t) => (t.every((q) => Math.abs(off(q)) < 0.6) ? [cut(t, (q) => -w - along(q)), cut(t, (q) => along(q) - w)].filter((r) => r.length > 2) : [t]));
    }
    for (const t of list) for (let k = 1; k + 1 < t.length; k++) out.push(t[0], t[k], t[k + 1]);
  }
  const n = new THREE.BufferGeometry(); let from = 0; for (const k of keys) { const s = src.attributes[k].itemSize, v = new Float32Array(out.length * s); out.forEach((q, i) => { for (let c = 0; c < s; c++) v[i * s + c] = q[from + c]; }); n.setAttribute(k, new THREE.BufferAttribute(v, s)); from += s; } return n;
}
// and marked in yellow on the edge below, so that whoever swims there sees where
function marks() { return mergeGeometries(GAPS.map(([x, z, ox, oz, wide]) => new THREE.BoxGeometry(wide * 2 + 0.7, 0.3, 0.05).rotateY(Math.atan2(ox, oz)).translate(x + ox * 0.03, 11.8, z + oz * 0.03))); }
// the small lamps on deck after dark, on board: along the strip, round the pads, and red ones high up. [x, y, z, r, g, b]
const LAMPS = [...Array.from({ length: 11 }, (_, i) => -75 + i * 15).flatMap((z) => [[1, z], [19, z]].map(([x, q]) => [x, 12.12, q, 1, 0.86, 0.55])), ...[[-9.3, -22.4, 6], [-9.3, -35, 6], [-9.3, -55, 8]].flatMap(([x, z, r]) => [0, 1, 2, 3].map((k) => [x + r * Math.cos(k * Math.PI / 2 + 0.785), 12.12, z + r * Math.sin(k * Math.PI / 2 + 0.785), 0.25, 0.45, 1])), ...[-3, 3].flatMap((x) => [[10 + x * 2, 12.12, -76, 0.2, 1, 0.35]]), [-16.4, 34, -5, 1, 0.08, 0.04], [0, 12.6, 89.5, 1, 0.9, 0.8], [0, 12.6, -89.5, 1, 0.9, 0.8]];
let one = null;
export const loadShip = (renderer) => (one ??= (async () => {
  const L = models(renderer), kit = await json(DIR + 'manifest.json'), T = kit.files.textures, names = Object.keys(T);
  const [pictures, ...glbs] = await Promise.all([Promise.all(names.map((n) => L.ktx2Loader.loadAsync(DIR + T[n]))), ...kit.files.lods.map((l) => L.loadAsync(DIR + l.file))]), t = Object.fromEntries(names.map((n, i) => [n, pictures[i]]));
  for (const n of names) { t[n].wrapS = t[n].wrapT = THREE.RepeatWrapping; t[n].anisotropy = 4; if (/colour|team/.test(n)) t[n].colorSpace = THREE.SRGBColorSpace; }
  const plates = () => new THREE.MeshStandardMaterial({ map: t.plates_colour, normalMap: t.plates_normal, roughnessMap: t.plates_orm, roughness: 1, metalness: 0, vertexColors: true }), detail = () => new THREE.MeshStandardMaterial({ map: t.detail_colour, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.7, vertexColors: true }), line = (map) => lit(new THREE.MeshStandardMaterial({ map, roughness: 0.7, vertexColors: true }));
  const out = washed(lit(plates())), rooms = within(lit(plates())), mats = { out, radar: lit(plates()), boats: rooms, rooms, marks: lit(new THREE.MeshStandardMaterial({ color: 0xd9a520, roughness: 0.75 })), detail: lit(detail()), rooms_detail: within(lit(detail())), team: [washed(line(t.team_iron)), washed(line(t.team_rebels))] };
  const lods = glbs.map(({ scene }) => { scene.updateMatrixWorld(true); const lots = {}, axis = new THREE.Vector3(); scene.traverse((o) => { if (!o.isMesh) return; const k = KIND(o.name), g = o.geometry.clone(); if (k === 'radar') o.getWorldPosition(axis); else g.applyMatrix4(o.matrixWorld); (lots[k] ??= []).push(g); }); return { lots: Object.fromEntries(Object.entries(lots).map(([k, l]) => [k, l.length > 1 ? mergeGeometries(l) : l[0]])), axis }; });
  lods[0].lots.detail = opened(lods[0].lots.detail); lods[0].lots.marks = lods[1].lots.marks = marks(); return { lods, mats, from: kit.files.lods.map((l) => l.fromMetres) };
})());

// one ship, wherever it is put (the editor's gallery and marks use it too)
export class ShipModel {
  constructor({ lods, mats, from }, side = 1) {
    this.mats = mats; this.from = from; this.level = -1; this.group = new THREE.Group(); this.group.name = 'ship';
    this.lods = lods.map(({ lots, axis }) => { const own = {}; for (const [k, g] of Object.entries(lots)) { const m = own[k] = new THREE.Mesh(g, k === 'team' ? mats.team[0] : mats[k]); m.name = k; m.receiveShadow = true; m.castShadow = k === 'out' || k === 'boats' || k === 'rooms'; m.visible = false; if (k === 'radar') m.position.copy(axis); this.group.add(m); } return own; }); this.owner(side); this.show(0, true, true);
  }
  owner(side) { if (side === this.side) return; this.side = side; for (const l of this.lods) l.team.material = this.mats.team[side - 1] || this.mats.team[0]; }
  // rooms: what is inside; boats: the boat hangar, seen from the stern as well
  show(level, rooms, boats) { this.level = level; this.lods.forEach((l, i) => { for (const k in l) l[k].visible = i === level && (k === 'boats' ? boats : k.startsWith('rooms') ? rooms : true); }); }
}
export class ShipView {
  constructor(scene, loaded) { this.scene = scene; this.loaded = loaded; this.all = []; this.of = null; this.t = 0; }
  // owner(h): the side that has it now
  update(map, dt, eye, second = null, owner = (h) => h.side) {
    const hulls = map.houses?.hulls || null; if (hulls !== this.of) { this.of = hulls; for (const m of this.all) this.scene.remove(m.group); this.all = (hulls || []).map((h) => { const m = new ShipModel(this.loaded, h.side); m.h = h; m.group.position.set(h.x, h.y, h.z); m.group.rotation.y = yawOf(h); m.group.updateMatrixWorld(true); this.scene.add(m.group); return m; }); }
    this.t += dt; for (const m of this.all) {
      let d = 1e9, astern = false; for (const e of [eye, second]) { if (!e) continue; const [a, b] = toHouse(m.h, e.x, e.z), away = Math.hypot(Math.max(0, Math.abs(a) - SHIP.wide / 2), Math.max(0, Math.abs(b) - SHIP.long / 2), Math.max(0, e.y - m.h.y - 30)); d = Math.min(d, away); if (b < -SHIP.long / 2 + 4 && away < STERN) astern = true; }
      let level = 0; while (level < 2 && d > this.loaded.from[level + 1] * (m.level > level ? 1 : BACK)) level++;
      const rooms = d < INSIDE; m.show(level, rooms, rooms || astern); m.owner(owner(m.h)); m.lods[level].radar.rotation.y = this.t * SPIN;
    }
  }
}
// S: where glows are drawn (sparks.js); night: 0 to 1
export function deckLamps(S, map, eye, night) {
  if (night < 0.02) return; for (const h of map.houses?.hulls || []) { if (Math.hypot(h.x - eye.x, h.z - eye.z) > 700) continue; for (const [a, y, b, r, g, c] of LAMPS) { const [x, z] = toWorld(h, a, b), Y = h.y + y, d = Math.hypot(x - eye.x, Y - eye.y, z - eye.z); if (d > 420 && y < 12.5) continue; const k = night * 4; S.puff(x, Y, z, 0.07 + d * 0.0014, r * k, g * k, c * k); S.puff(x, Y + 0.03, z, 0.35 + d * 0.006, r * night * 0.4, g * night * 0.4, c * night * 0.4, 0, 0, 1); } }
}
export const ownerOf = (map, battle) => (h) => (battle?.bases ? [1, 2].find((t) => shipBy(map, battle.bases[t - 1]) === h) || h.side : h.side);
