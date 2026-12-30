// Parachutes, the workbench's (`equipment/parachute_generic`): the canopy over whoever hangs under one, how it falls and lies when he has
// let it go, and the harness with its pack, which every character has of his own. What he does under it, and when the canopy comes out and
// is let go, soldier.js says (`v.hang`); here it is only drawn. One material for each side; everything is a mesh of its own, since
// each canopy has a shape of its own (shape keys).
import * as THREE from 'three';
import { lit } from './light.js';
import { json, models } from './load.js';
import { clamp } from '/fieldkit/core/math.js';

const DIR = '/assets/equipment/parachute_generic/', HALF = 0.6;   // HALF: tan of half the usual angle of view
const LIES = 45, MOST = 12, SINKS = 4;   // s a canopy lies about, how many at most, s in which it goes
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), q1 = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
const track = (k, t) => { if (t <= k[0][0]) return k[0][1]; for (let i = 1; i < k.length; i++) if (t <= k[i][0]) return k[i - 1][1] + (k[i][1] - k[i - 1][1]) * (t - k[i - 1][0]) / (k[i][0] - k[i - 1][0]); return k[k.length - 1][1]; };
// the canopy's shape keys at t of a clip, from the clips' own manifest
export const shapesOf = (clip, t) => Object.fromEntries(Object.entries(clip?.canopy || {}).map(([n, k]) => [n, track(k, t)]));

// The wind in the cloth (not in the lines and straps, which are low), and the sun shining through it
const beat = { value: 0 };
function cloth(m) {
  m.onBeforeCompile = (s) => {
    s.uniforms.beat = beat; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float beat;').replace('#include <project_vertex>', 'transformed += objectNormal * (sin(beat * 9. + position.x * 2.3 + position.z * 3.) * .02 + sin(beat * 17. + position.z * 7.) * .01) * smoothstep(3.2, 4.4, transformed.y);\n#include <project_vertex>');
    s.fragmentShader = s.fragmentShader.replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse += diffuseColor.rgb * lampCol * lightHere.x * (.25 + .75 * max(lamp.y, 0.)) * (gl_FrontFacing ? .05 : .5);');
  }; return lit(m, { tag: 'chute' });
}

let one = null;
// who: the characters there are (outfits.js)
export const loadChutes = (renderer, who) => (one ??= (async () => {
  const L = models(renderer), kit = await json(DIR + 'manifest.json'), T = kit.files.textures, names = who.filter((n) => kit.wearers[`character.${n}`]), glb = (f) => L.loadAsync(DIR + f), tex = (f) => L.ktx2Loader.loadAsync(DIR + f);
  const [canopy, ground, packs, normalMap, orm, olive, sand] = await Promise.all([glb(kit.files.canopy), glb(kit.files.ground), Promise.all(names.map((n) => glb(kit.wearers[`character.${n}`].file))), tex(T.normal), tex(T.orm), tex(kit.files.colours.olive), tex(kit.files.colours.sand)]);
  for (const t of [normalMap, orm, olive, sand]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; } olive.colorSpace = sand.colorSpace = THREE.SRGBColorSpace;
  const made = (map) => new THREE.MeshStandardMaterial({ map, normalMap, roughnessMap: orm, metalnessMap: orm, metalness: 1, roughness: 1, vertexColors: true, side: THREE.DoubleSide }), sides = (f) => { const a = f(made(olive)); return [a, a, f(made(sand))]; };
  const levels = (g, name) => [0, 1, 2].map((i) => g.scene.getObjectByName(`${name}_lod${i}`)), from = (part) => part.lods.map((l) => l.screenHeightMin ?? 0);
  const wearers = Object.fromEntries(names.map((n, i) => {
    const W = kit.wearers[`character.${n}`], worn = levels(packs[i], 'harness'), empty = levels(packs[i], 'harness_empty'), S = worn[0].skeleton;
    return [n, { worn: worn.map((o) => o.geometry), empty: empty.map((o) => o.geometry), bones: S.bones.map((b) => b.name), rest: S.boneInverses, bone: W.canopy.bone, at: new THREE.Vector3(...W.canopy.position), chest: { bone: W.chest.bone, places: W.chest.places } }];
  }));
  return { kit, wearers, cloth: sides(cloth), gear: sides((m) => lit(m, { rim: true })), canopy: levels(canopy, 'canopy'), ground: levels(ground, 'ground'), from: { canopy: from(kit.canopy), ground: from(kit.ground), harness: from(kit.harness) } };
})());
// the level for something `tall` m high seen `d` m away
export const levelOf = (from, tall, d, zoom = 1) => { const share = tall * zoom / (2 * Math.max(d, 0.1) * HALF), i = from.findIndex((l) => share >= l); return i < 0 ? from.length - 1 : i; };

// The harness on one soldier, on his own bones. full: with the canopy still in its pack
export class Harness {
  constructor(A, name, side, bones, root, ball) {
    const W = A.wearers[name]; this.W = W; this.A = A; this.name = name; this.side = side; this.mesh = new THREE.SkinnedMesh(W.worn[0], A.gear[side]); this.mesh.bind(new THREE.Skeleton(W.bones.map((n) => bones[n]), W.rest), new THREE.Matrix4());
    this.mesh.castShadow = true; this.mesh.boundingSphere = ball; root.add(this.mesh);
  }
  show(on, full, d, zoom) { this.mesh.visible = on; if (on) { const l = levelOf(this.A.from.harness, 1.85, d, zoom), g = (full ? this.W.worn : this.W.empty)[l]; if (this.mesh.geometry !== g) this.mesh.geometry = g; } }
  free() { this.mesh.removeFromParent(); this.mesh.skeleton.dispose(); }
}

export class Chutes {
  constructor(scene, A) {
    this.scene = scene; this.A = A; this.list = new Map(); this.lying = []; this.time = 0;
    for (const side of [1, 2]) for (const l of [0, 1, 2]) for (const kind of ['canopy', 'ground']) this.mesh(kind, side, l).visible = false;   // (one of each is there from the start, so that all is with the graphics chip)
  }
  mesh(kind, side, l = 0) { const o = new THREE.Mesh(this.A[kind][l].geometry, (kind === 'canopy' ? this.A.cloth : this.A.gear)[side || 1]); o.morphTargetDictionary = this.A[kind][l].morphTargetDictionary; o.castShadow = o.receiveShadow = true; this.scene.add(o); return o; }   // (only the loaded mesh knows the names of its shapes)
  shape(o, v) { for (const n in o.morphTargetDictionary) o.morphTargetInfluences[o.morphTargetDictionary[n]] = v[n] || 0; }
  // only that side's are seen; 0: everyone's
  only(team) { for (const q of [...this.list.values(), ...this.lying]) q.o.visible = !team || q.team === team; }
  // under: who hangs now, [{ id, team, at: where the risers are fixed, q: which way it stands, shapes }]; ground: (x, z) => height; eyes: the cameras' places
  update(under, dt, ground, eyes, zoom = 1) {
    this.time += dt; beat.value = this.time % 1000; const here = new Set(), near = (p) => Math.min(...eyes.map((e) => e.distanceTo(p)));
    for (const u of under) {
      here.add(u.id); let q = this.list.get(u.id); if (q && q.team !== u.team) { this.scene.remove(q.o); q = null; } if (!q) this.list.set(u.id, (q = { o: this.mesh('canopy', u.team), team: u.team }));
      q.o.position.copy(u.at); q.o.quaternion.copy(u.q); q.yaw = u.yaw; q.o.geometry = this.A.canopy[levelOf(this.A.from.canopy, 8, near(u.at), zoom)].geometry; this.shape(q.o, u.shapes);
    }
    for (const [id, q] of this.list) if (!here.has(id)) { this.list.delete(id); this.scene.remove(q.o); this.fall(q, ground); }
    const K = this.A.kit.ground.fall; this.lying = this.lying.filter((q) => {
      const was = q.t; q.t += dt; let i = 0; while (i < K.length - 2 && q.t > K[i + 1].time) i++; const w = clamp((q.t - K[i].time) / (K[i + 1].time - K[i].time), 0, 1);
      if (was < K[K.length - 1].time) this.shape(q.o, { [K[i].shape]: 1 - w, ...(K[i + 1].shape && { [K[i + 1].shape]: w }) }); q.o.geometry = this.A.ground[levelOf(this.A.from.ground, 5, near(q.o.position), zoom)].geometry;
      if (q.t < LIES) return true; q.o.position.y -= dt * 0.8 / SINKS; if (q.t < LIES + SINKS) return true; this.scene.remove(q.o); return false;
    });
  }
  // let go: down on the ground behind him, with the slope that is there
  fall(q, ground) {
    const { x, z } = q.o.position, s = Math.sin(q.yaw), c = Math.cos(q.yaw), h = (a, b) => ground(x + s * a + c * b, z + c * a - s * b), y = ground(x, z); if (q.o.position.y - y > 30) return;   // (he is gone from up there: so is it)
    const back = h(-4, 0), l = h(-2.5, 2), r = h(-2.5, -2), o = this.mesh('ground', q.team), ahead = clamp((y - back) / 4, -0.8, 0.8), side = clamp((l - r) / 4, -0.8, 0.8);   // (how the ground rises, ahead and to his left)
    v1.set(s, ahead, c); v2.set(c, side, -s); v1.cross(v2).normalize(); o.quaternion.setFromUnitVectors(UP, v1).multiply(q1.setFromAxisAngle(UP, q.yaw)); o.position.set(x, y, z);
    this.lying.push({ o, team: q.team, t: 0 }); const old = this.lying.filter((p) => p.t < LIES); if (old.length > MOST) old[0].t = LIES;
  }
  clear() { for (const q of [...this.list.values(), ...this.lying]) this.scene.remove(q.o); this.list.clear(); this.lying = []; }
}
