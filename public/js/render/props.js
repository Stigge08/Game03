// Models put down to look at (server/testing.js): in the game's own light, shade and scale, at full detail near by and
// simpler further off, as the game would draw them. Nothing here is loaded until the first one is put down, and nothing
// can be bumped into. Each model is fetched once; `levels` says from which distance the next version takes over.
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { heightAt } from '/shared/terrain.js';
import { json, models } from './load.js';
import { SHADE, lit } from './light.js';
import { NOISE, RANDOM } from './noise.js';
import { ROCK, STONE } from './rock.js';
import { FAR, BAND, dress, dressCard, loadTrees, many, shadowOf } from './trees.js';
import { joinPieces, simplifierReady, weaponLevels } from './join.js';
import { SHADOW_ONLY } from './world.js';
import { SoldierView } from './soldier.js';
import { BTN, CMD, newSoldier, restock, step } from '/shared/sim.js';
import { carries } from '/shared/classes.js';

const TAN = Math.tan(31 * Math.PI / 180), reach = (height, part) => (part ? height / (2 * part * TAN) : Infinity), U = { eye: { value: new THREE.Vector3() }, zoom: { value: 1 } };   // reach: how far off something so high fills that part of the picture's height, at the normal view
const count = (list) => list.reduce((n, o) => n + (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3, 0), v = new THREE.Vector3(), once = new Map(), kept = (key, make) => { if (!once.has(key)) once.set(key, make()); return once.get(key); };
const part = (root, name) => { const o = []; root.getObjectByName(name).traverse((q) => { if (q.isMesh) o.push(q); }); return o; };

// loose rocks have no textures: they are dressed in the stone of the cliffs, by where they lie in the world
const stone = () => {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, RANDOM, ROCK); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW, vN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.)).xyz; vN = mat3(modelMatrix) * normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW, vN; vec3 form, bend;${NOISE}${STONE}`)
      .replace('#include <color_fragment>', `vec3 tint; stone(vW, normalize(vN), dFdx(vW), dFdy(vW), length(vViewPosition), tint, form, bend); float big = fb(vW.xz * .021), mid = fb(vW.xz * .19), band = vn(vec2(vW.y * .55 + fb(vW.xz * .06) * 7., vW.x * .02)), side = fb(vec2(vW.x + vW.z, vW.y * 1.6) * .33);
      vec3 rock = mix(vec3(.17, .16, .15), vec3(.36, .34, .31), band * .35 + side * .3 + .2) * tint; rock = mix(rock, rock * vec3(1.16, .98, .78), smoothstep(.45, .75, big * .6 + band * .4)); rock = mix(rock, rock * vec3(.72, .8, .62), smoothstep(.5, .8, mid) * .6); diffuseColor.rgb = rock;
      #include <color_fragment>`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = form.g;').replace('#include <normal_fragment_maps>', 'normal = normalize(normal + mat3(viewMatrix) * bend);').replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= .5 + .5 * form.r;');
  };
  m.customProgramCacheKey = () => 'loose stone'; return lit(m, { tag: 'stone' });
};
// Each gives { height, radius, levels: [{ to, make(at) -> meshes }], shade(at) -> meshes }. at: { x, y, z, yaw, sin, cos }
const placed = (o, at, y = 0) => { o.position.set(at.x, at.y + y, at.z); o.rotation.y = at.yaw; return o; };
const solid = (o, shadow = true) => { o.traverse((q) => { if (q.isMesh) { q.castShadow = shadow; q.receiveShadow = true; } }); return o; };
const KINDS = {
  async rock({ dir, variant }, R) {
    const m = await kept(dir, () => json(dir + 'manifest.json')), g = await kept(dir + m.files.model, () => models(R).loadAsync(dir + m.files.model)), q = m.variants.find((w) => w.id === variant), mat = kept('stone', stone), round = q.kind === 'cliff' ? Math.PI : 0;   // (a cliff piece shows its face)
    return { height: q.height, radius: q.radius, levels: q.lods.map((l) => ({ to: reach(q.height, l.screenHeightMin), make: (at) => part(g.scene, l.node).map((p) => { const o = placed(solid(new THREE.Mesh(p.geometry, mat)), at); o.rotation.y += round; return o; }) })) };
  },
  // leaves as the woods have them; one version melts into the next, dot by dot
  async plant({ dir, variant }, R) {
    const m = await kept(dir, () => json(dir + 'manifest.json')), g = await kept(dir + m.files.model, () => models(R).loadAsync(dir + m.files.model)), q = m.variants.find((w) => w.id === variant), tos = q.lods.map((l) => reach(q.height, l.screenHeightMin)), melts = tos.map((t) => t * 0.2);
    return { height: q.height, radius: q.radius, melts, levels: q.lods.map((l, i) => ({ to: tos[i], make: (at) => part(g.scene, l.node).map((p) => leafy(p, i, [i ? tos[i - 1] : 0, i ? melts[i - 1] : 1, tos[i], melts[i]], at, `${variant}${i}`, false)) })), shade: q.shadow && ((at) => part(g.scene, q.shadow.node).map((p) => dark(p, at, false))) };
  },
  async tree({ variant }, R) {
    const A = await loadTrees(R), i = A.m.variants.findIndex((w) => w.id === variant), k = A.kinds[i], q = A.m.variants[i];
    return { height: q.height, radius: 3, melts: BAND, levels: [...k.lods.map((parts, l) => ({ to: FAR[l], make: (at) => parts.map((p) => leafy(p, l, [l ? FAR[l - 1] : 0, l ? BAND[l - 1] : 1, FAR[l], BAND[l]], at, `spruce${l}`, true)) })), { to: Infinity, make: (at) => { const c = k.card.material, mat = kept('spruce card', () => { const o = new THREE.MeshLambertMaterial({ map: c.map, normalMap: c.normalMap, normalScale: c.normalScale, aoMap: c.aoMap, alphaToCoverage: true }); dressCard(o, U, new THREE.Vector4(FAR[2], BAND[2], 1e6, 1)); return o; }); return [one(k.card.geometry, mat, at)]; } }], shade: (at) => k.lods[2].map((p) => dark(p, at, p.material.name.endsWith('_leaves'))) };
  },
  // a wreck: three files, on the ground as its manifest says it settles
  async wreck({ dir }, R) {
    const m = await kept(dir, () => json(dir + 'manifest.json')), lods = await Promise.all(m.files.lods.map((l) => kept(dir + l.file, () => models(R).loadAsync(dir + l.file)))), height = m.vehicle.bounds.up[1], down = m.wreck?.settle?.whole?.position?.[1] || 0; for (const l of lods) l.scene.traverse((o) => { if (o.isMesh) { o.material.side = THREE.FrontSide; lit(o.material, { rim: true, tag: 'car' }); } });
    return { height, radius: 2.8, levels: lods.map((l, i) => ({ to: reach(height, m.files.lods[i].screenHeightMin), make: (at) => { const o = placed(solid(clone(l.scene)), at, down); o.traverse((q) => { q.frustumCulled = false; }); return [o]; } })) };
  },
  // at chest height and from the side: on the ground the grass would hide it. The same simpler versions as in soldiers' hands; a close-up file has none
  async weapon({ dir, close }, R) {
    await simplifierReady; const m = await kept(dir, () => json(dir + 'manifest.json')), file = dir + (close ? m.files.closeUp : m.files.model), root = await kept(file, async () => { const s = joinPieces((await models(R).loadAsync(file)).scene, ['magazine']); s.versions = new Map(); s.traverse((o) => { if (o.isMesh) { lit(o.material, { rim: true }); s.versions.set(o.geometry, close ? [o.geometry] : weaponLevels(o.geometry)); } }); return s; });
    return { height: 0.35, radius: 0.5, lift: 1.3, levels: (close ? [Infinity] : [11, 24, 48, Infinity]).map((to, i) => ({ to, make: (at) => { const o = solid(root.clone(true)); o.traverse((q) => { if (q.isMesh) q.geometry = root.versions.get(q.geometry)[i]; }); placed(o, at, 1.3); o.rotation.y += Math.PI / 2; return [o]; } })) };
  },
};
// A soldier who stands there for show, in the clothes of a side and class: moved by the game's own rules from made-up keys, so he
// takes his weapons out, reloads and lies down as anyone. act: 'hold', 'aim', 'back' or 'all', one after another
const ACTS = [[2, 'hold'], [2.5, 'aim'], [4, 'reload'], [2.5, 'pistol'], [3, 'hold'], [3, 'launcher'], [3, 'hold'], [2.5, 'crouch'], [5, 'prone'], [2.5, 'hold'], [3, 'back']], ROUND = ACTS.reduce((n, [t]) => n + t, 0);
// with his launcher: shots until it is empty, which loads it again; and the same lying down
const SHOW = [[1.5, 'launcher'], [11, 'fires'], [3, 'down'], [12, 'fires low'], [2.5, 'up']];
// with what he throws: both packs with his left hand, then each grenade and smoke grenade; every round begins with all of them. [seconds in, what]. Side 2 does it with the pistol in his hand; 'throwlow': lying down
const CAST = [[1.5, CMD.DROP_PACK], [3.5, CMD.DROP_PACK], [6, CMD.GRENADE], [9, CMD.GRENADE], [12, CMD.GRENADE], [15, CMD.SMOKE], [18, CMD.SMOKE]], CASTS = 23;
// with the class tools: [seconds in, what he does from then on], over and over. hold: the slot in his hands
const FIRE = BTN.FIRE, LOW = BTN.CROUCH | BTN.PRONE, SCRIPTS = {
  tools: (kit) => (kit === 4 ? [[0, { hold: 4 }], [3, { buttons: FIRE }], [8, {}], [11, { buttons: FIRE | BTN.CROUCH, pitch: -0.5 }], [15, {}]] : [[0, { hold: 10 }], [3, { buttons: FIRE, pitch: kit ? -0.6 : 0 }], [3.1, { pitch: kit ? -0.6 : 0 }], [6, { hold: kit ? 10 : 4 }], [9, { buttons: FIRE }], [9.1, {}], [13, { hold: 1 }]]),
  pistol: () => [[0, { hold: 1, buttons: LOW }], [3, { hold: 2, buttons: LOW }], [5, { buttons: LOW | BTN.AIM }], [6.5, { buttons: LOW | BTN.AIM | FIRE }], [6.6, { buttons: LOW | BTN.AIM }], [8, { buttons: LOW, cmd: CMD.RELOAD }], [11, { buttons: LOW, mz: 1 }], [13, { hold: 1, buttons: LOW }], [15, {}]],
}, ENDS = 17;
class Dummy {
  constructor(p, A, scene, map) { const s = (this.s = newSoldier(p.model.kit)); this.map = map; this.act = p.model.act; this.yaw = p.yaw; Object.assign(s, { id: 0, x: p.x, y: heightAt(map, p.x, p.z), z: p.z, yaw: p.yaw, aimYaw: p.yaw, weapon: p.model.act === 'back' ? 0 : 1 }); this.v = new SoldierView(A, scene); this.v.wear(p.model.team, p.model.kit); this.t = 0; this.over = 0; }
  frame(dt, eye) {
    this.over = Math.min(0.1, this.over + dt); const { s } = this;
    while (this.over >= 1 / 60) {
      if (SCRIPTS[this.act]) {
        this.over -= 1 / 60; const L = (this.script ??= SCRIPTS[this.act](this.v.class)), was = this.t % ENDS; this.t += 1 / 60; const at = this.t % ENDS; if (at < was) { restock(s); this.want = undefined; } const now = L.findLast(([t]) => at >= t), [from, o] = now || [0, {}], fresh = was < from || at < was || !was; if (fresh && o.hold) this.want = o.hold; if (o.cmd && fresh) s.mag2 = 3;
        const cmd = this.want && s.weapon !== this.want && !s.act && !s.next ? (this.want === 10 ? CMD.GADGET : CMD.HANDS + this.want) : fresh ? o.cmd || 0 : 0; step(this.map, s, { seq: 0, mx: 0, mz: o.mz || 0, yaw: this.yaw, pitch: o.pitch || 0, buttons: o.buttons || 0, cmd }, (b) => { if (!b.mend && !b.charge && !b.setOff) this.v.recoil(); }); continue;
      }
      if (this.act === 'throw' || this.act === 'throwlow') { const low = this.act !== 'throw', gun = this.v.side === 2 ? 2 : 1; this.over -= 1 / 60; const was = this.t % CASTS; this.t += 1 / 60; const at = this.t % CASTS; if (at < was) restock(s); step(this.map, s, { seq: 0, mx: 0, mz: 0, yaw: this.yaw, pitch: 0, buttons: low ? LOW : 0, cmd: CAST.find(([t]) => was < t && at >= t)?.[1] || (s.weapon !== gun && !s.act && !s.next ? CMD.HANDS + gun : 0) }); continue; }
      this.over -= 1 / 60; this.t += 1 / 60; const L = this.act === 'launch' ? SHOW : ACTS; let at = this.t % (L === ACTS ? ROUND : 30), k = 0; while (at >= L[k][0]) at -= L[k++][0]; const act = L === SHOW || this.act === 'all' ? L[k][1] : this.act, low = act === 'down' || act === 'fires low', shoots = act.startsWith('fires'), fresh = at < 1 / 60, want = act === 'back' ? 0 : act === 'pistol' ? 2 : (L === SHOW || act === 'launcher') && carries(s, 3) ? 3 : 1; if (L === SHOW) s.spare3 = 3; let cmd = 0;
      if (!s.act && s.weapon !== want) cmd = CMD.HANDS + want; else if (act === 'reload' && fresh) { s.mag = 1; cmd = CMD.RELOAD; }
      step(this.map, s, { seq: 0, mx: 0, mz: 0, yaw: this.yaw, pitch: 0, buttons: L === SHOW ? (low ? BTN.CROUCH | BTN.PRONE : 0) | (shoots ? BTN.AIM : 0) | (shoots && s.mag3 && !s.act && this.t % 1 < 0.1 ? BTN.FIRE : 0) : act === 'aim' ? BTN.AIM : act === 'crouch' ? BTN.CROUCH : act === 'prone' ? BTN.CROUCH | BTN.PRONE | (at > 2.5 ? BTN.AIM : 0) : 0, cmd }, () => this.v.recoil());
    }
    this.v.update(s, dt, this.map, eye); this.v.helm(s);
  }
  free() { this.v.dispose(); }
}
const own = (at) => [new THREE.InstancedBufferAttribute(new Float32Array([at.x, at.y, at.z, 1]), 4), new THREE.InstancedBufferAttribute(new Float32Array([at.sin, at.cos, 0.5, 0.4]), 4), new THREE.InstancedBufferAttribute(new Float32Array(4), 4)];
function one(geometry, material, at) { const [tree, look, fall] = own(at), o = new THREE.Mesh(many(geometry, tree, look, 1, fall), material); o.frustumCulled = false; o.userData.own = true; return o; }
function leafy(p, level, span, at, key, gives) {
  const leaves = p.material.name.endsWith('_leaves'), mat = kept(`${key} ${p.material.name}`, () => { const src = p.material, m = level || leaves ? new THREE.MeshLambertMaterial({ map: src.map, normalMap: level ? null : src.normalMap, normalScale: src.normalScale }) : src.clone(); m.vertexColors = true; m.alphaTest = 0; m.transparent = false; if (leaves) { m.alphaToCoverage = true; m.side = THREE.DoubleSide; } if (m.map) m.map.anisotropy = 4; return dress(m, U, new THREE.Vector4(...span), leaves, gives); }), o = one(p.geometry, mat, at); o.receiveShadow = level < 2; return o;
}
function dark(p, at, leaves) { const o = one(p.geometry, SHADOW_ONLY, at); o.customDepthMaterial = kept(`dark ${p.material.name} ${leaves}`, () => shadowOf(leaves, p.material.map, U)); o.castShadow = true; return o; }

export class Props {
  // G: the running game (main.js); label: where the name of what one looks at is written
  constructor(G, label) { this.G = G; this.label = label; this.group = new THREE.Group(); this.all = new Map(); this.running = false; }
  // list: all that lies there now, as the server tells it: { id, name, model, x, z, yaw }
  async set(list) {
    const { world, renderer } = this.G; if (this.group.parent !== world.scene) world.scene.add(this.group); this.map = world.map; const ids = new Set(list.map((p) => p.id)); for (const [id, p] of this.all) if (!ids.has(id)) this.drop(id, p);
    await Promise.all(list.filter((p) => !this.all.has(p.id)).map(async (p) => {
      const o = { ...p, y: heightAt(world.map, p.x, p.z), levels: [], shade: [] }; this.all.set(p.id, o); if (p.model.kind === 'soldier') { o.dummy = new Dummy(p, this.G.assets, world.people, world.map); Object.assign(o, { height: 1.8, radius: 0.35 }); return; } try { const k = await KINDS[p.model.kind](p.model, renderer), at = { x: p.x, y: o.y, z: p.z, yaw: p.yaw, sin: Math.sin(p.yaw), cos: Math.cos(p.yaw) }; if (this.all.get(p.id) !== o) return;
        Object.assign(o, { height: k.height, radius: k.radius, lift: k.lift || 0, melts: k.melts }); o.levels = k.levels.map((l) => { const meshes = l.make(at), flat = []; for (const m of meshes) { m.visible = false; m.traverse((q) => { if (q.isMesh) flat.push(q); }); this.group.add(m); } return { to: l.to, meshes, n: Math.round(count(flat)) }; }); o.shade = k.shade ? k.shade(at) : []; for (const q of o.shade) this.group.add(q); } catch (e) { this.drop(p.id, o); throw e; }
    })); if (this.all.size && !this.running) { this.running = true; requestAnimationFrame(() => this.frame()); } this.press(); this.frame(true);
  }
  // the grass lies flat under a wreck and round what is too small to be seen in it
  press() { const g = this.G.world.grass; if (g) g.laid = [...this.all.values()].filter((p) => p.model.kind === 'wreck' || (!p.lift && !p.dummy && p.radius < 0.6)).map((p) => ({ x: p.x, z: p.z, turn: p.yaw })); }
  drop(id, p) { this.all.delete(id); p.dummy?.free(); for (const m of [...p.levels.flatMap((l) => l.meshes), ...p.shade]) { this.group.remove(m); m.traverse((q) => { if (q.userData.own) q.geometry.dispose(); }); } }
  // which version of each is drawn, and the name of the one in the middle of the picture. Runs only while something lies there
  frame(now = false) {
    const { camera, world } = this.G; if (world.map !== this.map) { for (const [id, p] of this.all) this.drop(id, p); this.press(); } if (!now) { if (!this.all.size) { this.running = false; this.label.hidden = true; return; } requestAnimationFrame(() => this.frame()); }
    U.eye.value.copy(camera.position); const zoom = (U.zoom.value = Math.tan(camera.fov * Math.PI / 360) / TAN), ahead = camera.getWorldDirection(v).clone(); let best = null, least = 0.25; const t = performance.now(), dt = Math.min(0.1, (t - (this.at || t)) / 1000); this.at = t;
    for (const p of this.all.values()) {
      if (p.dummy) p.dummy.frame(dt, camera.position); else if (!p.levels.length) continue; const d = Math.hypot(p.x - camera.position.x, p.y + (p.melts ? 4 : p.lift + p.height / 2) - camera.position.y, p.z - camera.position.z) * zoom, L = p.levels; let at = L.findIndex((l) => d <= l.to); if (at < 0 && !p.melts) at = L.length - 1; if (p.dummy) at = p.dummy.v.lod;   // (melting ones are measured as their shader does; plants end after the last)
      L.forEach((l, i) => { const on = i === at || (!!p.melts && i > 0 && i === (at < 0 ? L.length : at) + 1 && d > L[i - 1].to - p.melts[i - 1]); for (const m of l.meshes) m.visible = on; });
      v.set(p.x, p.y + p.lift + (p.lift ? 0 : p.height / 2), p.z).sub(camera.position); const l = v.length(), off = v.divideScalar(l).angleTo(ahead) - Math.atan2(Math.max(p.radius, p.height / 2), l); if (off < least) { least = off; best = { p, l, at }; }
    }
    this.label.hidden = !best; if (best) { const { p, l, at } = best, text = p.dummy ? `${p.name} · version ${at + 1} of 4 · ${l.toFixed(1)} m` : `${p.name} · ${at < 0 ? 'too far off to be drawn' : `version ${at + 1} of ${p.levels.length}, ${p.levels[at].n.toLocaleString('en')} triangles`} · ${l < 10 ? l.toFixed(1) : Math.round(l)} m`; if (this.label.textContent !== text) this.label.textContent = text; }
  }
}
