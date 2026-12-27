// Guns that stand on their own, from the workbench (assets/emplacements): the Engineer's sentry gun and the bases' anti-tank
// gun. Each has a part that stands still, one that turns and one that tilts, at three distances, and a wreck of its own.
// All of a kind are drawn together: one draw call for each part and distance in use.
import * as THREE from 'three';
import { joinPieces } from './join.js';
import { lit } from './light.js';
import { json, models } from './load.js';

const DIR = '/assets/emplacements/', PARTS = ['turn', 'tilt', 'leg_a'];
// The parts of one file, each in the space of the node it hangs on. (A gun's three legs are alike: the first is drawn for all.)
function partsOf(scene, legs, side) {
  const own = legs ? [...PARTS, 'leg_b', 'leg_c'] : PARTS.slice(0, 2), out = {}, root = joinPieces(scene, own); root.traverse((o) => {
    if (!o.isMesh) return; let home = o.parent; while (home !== root && !own.includes(home.name)) home = home.parent; const part = home === root ? 'still' : home.name; if (part === 'leg_b' || part === 'leg_c') return;
    o.material.side = side; if (o.material.map) o.material.map.anisotropy = 4; out[part] = { geometry: o.geometry, material: lit(o.material, { rim: true }) };
  }); return out;
}
// compact (phones): without the finest. Of the wrecks nobody loads that one: they are looked at in passing
export async function loadGuns(renderer, compact = false) {
  const L = models(renderer), one = async (name, legs) => {
    const m = await json(`${DIR}${name}/manifest.json`), read = (l, fold, side) => Promise.all(l.map(async (f) => partsOf((await L.loadAsync(`${DIR}${name}/${f.file}`)).scene, fold, side))), [whole, wreck] = await Promise.all([read(m.files.lods.slice(compact ? 1 : 0), legs, THREE.FrontSide), read(m.files.wreck.slice(1), false, THREE.DoubleSide)]);
    if (compact) whole.unshift(whole[0]); return { m, whole, wreck: [wreck[0], ...wreck], at: Object.fromEntries(Object.entries(m.nodeFrames).map(([k, { origin_fwd_up_left_m: [f, u, l] }]) => [k, [l, u, f]])) };   // (at: over the ground, forward is z)
  }, [sentry, tank] = await Promise.all([one('sentry_generic', true), one('at_gun_generic', false)]); return { sentry, tank };
}
// All of one kind on the map. begin, put for each of its parts, end: every picture
export class Battery {
  constructor(scene, levels, most, each = {}) {
    this.most = most; this.levels = levels.map((parts) => Object.fromEntries(Object.entries(parts).map(([k, { geometry, material }]) => { const o = new THREE.InstancedMesh(geometry, material, most * (each[k] || 1)); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; o.count = 0; o.visible = false; scene.add(o); return [k, o]; })));
  }
  begin() { for (const l of this.levels) for (const k in l) l[k].count = 0; }
  put(level, part, m) { const o = this.levels[level][part]; if (o && o.count < o.instanceMatrix.count) o.setMatrixAt(o.count++, m); }
  end() { for (const l of this.levels) for (const k in l) { const o = l[k]; o.visible = o.count > 0; if (o.count) o.instanceMatrix.needsUpdate = true; } }
}
