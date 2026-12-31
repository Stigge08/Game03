// Draws soldiers: the characters (outfits.js says who wears which) with their clips and weapons, posed from a soldier's state alone (what it's
// doing and for how long), so a player who has just joined sees the same as everyone else.
// Follows the Game Asset Workbench's integration guide (sockets, markers, additive hits, travel, LOD).
import { END, HOOK, HOOKS, SWUNG, dangles, hooks, under as ropeGap } from '/shared/transport.js';
import { REPAIRS } from '/shared/repair.js';
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { lean, swims } from './swimmer.js';
import { CLIPS, ID, clipOf, AIM, CARRY, DRAW, STOW, LOW_DRAW, LOW_STOW, counts, sticks, shells, throws, DOWNED, HOOKED, JUMPED, ROPED, SEEN, SWUM, THIGH_DRAW, fromThigh, thighClip, smokes, tosses } from '/shared/clips.js';
import { DOORSTEP, HOP, SEATS, hopDoor, hopPath } from '/shared/car.js';
import { mirrored } from './mirror.js';
import * as grapple from '/shared/grapple.js';
import { launcherOf, loadHook } from './hook.js';
import { slopes } from '/shared/prone.js';
import { SWING, sits, armed, groundAt, hitClip, isDown, stairAt } from '/shared/sim.js';
import { FLIGHT, M as KIT, flightsBy } from '/shared/houses.js';
import { SOLID, STAIRS } from '/shared/course.js';
import { heightAt } from '/shared/terrain.js';
import { lerp, clamp, wrapAngle } from '/fieldkit/core/math.js';
import { Ragdoll, ragdollRig } from './ragdoll.js';
import { Q } from './quality.js';
import { only, common, joinPieces, joinSkins, simpler, weaponLevels, simplifierReady, smallLevels } from './join.js';
import { helmetOf } from './helmets.js';
import { ARMS, OUTFITS, outfitOf } from './outfits.js';
import { lit } from './light.js';
import { person } from './detail.js';
import { apart, json, models, share } from './load.js';
import { SHADOW_ONLY } from './world.js';
import { rackOf } from './rack.js';
import { pose } from './poses.js';
import { Carried, spotsOf } from './carried.js';
import { Harness, loadChutes, shapesOf } from './chute.js';
import { above } from '/shared/sky.js';
import { flareGun, glasses } from './tools.js';
import { tossed } from './packs.js';
import { RECON } from '/shared/strike.js';
import { HATCH } from '/shared/tank.js';
import { AMMO, DETONATOR, MEDPACK, TOOL } from '/shared/packs.js';
import { CHARGE, CHARGES, chargeOf, onThigh } from '/shared/charges.js';
import { CLASSES, classOf, gadgetOf } from '/shared/classes.js';
import { LOBS, secondsIn } from '/shared/weapons.js';

const CHARS = '/assets/characters/', MOVES = '/assets/animations/male_operator/', WEAPONS = [...new Set(['rifle_generic', 'pistol_generic', 'launcher_generic', 'grenade_generic', 'grenadier_generic', ...ARMS, 'repair_tool', 'detonator', 'breach_pack', 'proximity_bomb', 'medpack', 'ammo_pack', 'smoke_grenade', 'flashlight'])];   // (the first four: what lies in slots 1 to 4 of the first class; the clips are made for these)
// the parts of a weapon that move on their own. All but the magazine go as the clip's manifest says (`tracks`, SoldierView.work)
const MOVING = { launcher_generic: ['breech', 'rocket'], grenadier_generic: ['pump', 'bolt', 'lifter', 'round'] }, MAGAZINE = ['magazine'];
// clips of the picture's own come after those of the table: getting in, seen in a mirror, and those that stand in for another (SEEN)
const MIRROR = CLIPS.length + 1, OWN = Object.fromEntries([...Object.keys(SEEN), ...Object.keys(DOWNED), ...ROPED, ...HOOKED, ...JUMPED, ...SWUM].map((n, i) => [n, MIRROR + 1 + i]));
// Aiming on the grappling hook: how much of each pose, by how far to his left (a). Two neighbours at a time: right mixed with left would put the pistol
// on the rope. Between 8 and 37 degrees his arm would touch the rope, so there he keeps to one side of it (left), and his spine does the rest
const HOOK_AIMS = ['grapple_aim_ahead', 'grapple_aim_half_l', 'grapple_aim_l', 'grapple_aim_up', 'grapple_aim_down'], HOOK_AT = [-1.536, -0.017, 0.785, 1.518];
function hookAims(a, left) { const v = left ? Math.max(a, 0.65) : Math.min(a, 0.14), i = v < HOOK_AT[1] ? 0 : v < HOOK_AT[2] ? 1 : 2, f = clamp((v - HOOK_AT[i]) / (HOOK_AT[i + 1] - HOOK_AT[i]), 0, 1); return HOOK_AT.map((_, n) => (n === i ? 1 - f : n === i + 1 ? f : 0)); }
// the clips a rocket launcher on the shoulder has of its own, lying down; and what is played over the arms as a launcher fires
const HEAVY = { [ID.prone_idle]: ID.prone_idle_heavy, [ID.aim_prone_medium]: ID.aim_prone_heavy, [ID.prone_crawl]: ID.prone_crawl_heavy, [ID.crouch_to_prone]: ID.crouch_to_prone_heavy, [ID.prone_to_crouch]: ID.prone_to_crouch_heavy };
// and the pistol's; its shot has none here, since the kick is made in code
const LIGHT = { [ID.prone_idle]: ID.prone_idle_light, [ID.aim_prone_medium]: ID.aim_prone_light, [ID.prone_crawl]: ID.prone_crawl_light, [ID.crouch_to_prone]: ID.crouch_to_prone_light, [ID.prone_to_crouch]: ID.prone_to_crouch_light, [ID.throw_pack_prone]: OWN.throw_pack_prone_light, [ID.grenade_throw_prone]: OWN.grenade_throw_prone_light, [ID.smoke_throw_prone]: OWN.grenade_throw_prone_light };
// The class tools in his hands, by kind: REPAIRS, DETONATOR, and 3 + `gadget` for the breach pack and the proximity bomb
const BOMB = 6, TOOLS = { [REPAIRS]: 'repair_tool', [DETONATOR]: 'detonator', 5: 'breach_pack', [BOMB]: 'proximity_bomb' }, HOLD = { [REPAIRS]: ID.ready_repair, [DETONATOR]: ID.ready_detonator, 5: ID.ready_charge, [BOMB]: ID.ready_charge };
const toolOf = (s) => (s.weapon === TOOL && classOf(s).tool >= REPAIRS ? classOf(s).tool : s.weapon === CHARGE && gadgetOf(s) > 1 ? 3 + gadgetOf(s) : 0);
export const letGo = [];   // charges that have just left somebody's hand: { m, at }, from where they go to their place (charges.js)
const LEVEL = new Set([ID.aim_heavy, ID.draw_heavy, ID.stow_heavy, ID.fire_heavy, ID.reload_heavy, ...Object.values(HOLD), ID.aim_repair, ID.use_repair, ID.press_detonator, ID.stick_charge_wall, ID.stick_charge_ground, ID.draw_breach, ID.stow_breach, ...Object.keys(SEEN).filter((n) => fromThigh(ID[SEEN[n]])).map((n) => OWN[n])]);   // played as upright as they were made, see `upright`
const FIRED = [[ID.fire_heavy, ID.fire_prone_heavy], [ID.fire_pump, ID.fire_prone_pump]];

const SMALL = new Set(['medpack', 'ammo_pack', 'smoke_grenade', 'flashlight']);
// levels of detail: 0 the near model, 1 the far one, 2 and 3 made from it; NEXT: metres to where each following one takes over
const NEXT = [11, 24, 48], FAR = 3;   // (from level FAR on the fingers are part of the hand, closed as round a rifle: thirty bones fewer to work out, for three quarters of all soldiers in a battle)
const FINGER = /^(index|middle|ring|pinky|thumb)_\d\d_[lr]$/;
export async function loadSoldierAssets(renderer, compact = false) {
  await simplifierReady; const L = models(renderer); share();
  // The one the clips and the vehicles go by is the first; the others are drawn on its bones
  const load = async (name) => { const dir = `${CHARS}${name}/`, m = await json(dir + 'manifest.json'), [doll, detail, lod1] = await Promise.all([json(dir + m.files.ragdoll), ...m.files.lods.map((l, i) => compact && i === 0 ? null : L.loadAsync(dir + l.file))]); return { name, m, doll, lod0: (detail ?? lod1).scene, lod1: lod1.scene }; };   // (both exports carry the same skeleton and attachments: with `compact` the smaller one is used up close too)
  let rest = null; const [people, [moves, anims], hook, weapons, chutes] = await Promise.all([Promise.all(OUTFITS.map(load)), json(MOVES + 'manifest.json').then(async (q) => { rest = L.loadAsync(MOVES + q.files.animationsLater); rest.catch(() => {}); return [q, await L.loadAsync(MOVES + q.files.animations)]; }), loadHook(renderer), Promise.all(WEAPONS.map(async (w) => { const wm = await json(`/assets/weapons/${w}/manifest.json`), g = await L.loadAsync(`/assets/weapons/${w}/${wm.files.model}`); const whole = g.scene.getObjectByName('lens_rear') ? g.scene.clone(true) : null; return { name: w, id: wm.id, whole, scene: joinPieces(g.scene, MOVING[w] || MAGAZINE) }; })), loadChutes(renderer, OUTFITS)]);
  apart(); const { m, lod0 } = people[0];
  // each clip split at the waist, so the legs can walk while the arms reload, and the fingers by themselves
  const upper = new Set(); lod0.getObjectByName('spine_01').traverse((o) => upper.add(o.name));
  const half = (n) => (FINGER.test(n) ? 'grip' : upper.has(n) ? 'up' : 'low'), part = (c, h) => new THREE.AnimationClip(`${c.name}|${h}`, c.duration, c.tracks.filter((t) => half(t.name.slice(0, t.name.lastIndexOf('.'))) === h));
  // Those of the second file come in the background, and until then he stands as in idle: nothing waits for them, and no hook is shot before they are there (`later`)
  const late = new Set(moves.clips.filter((c) => c.file === 'animationsLater').map((c) => c.name)), loops = new Set(moves.clips.filter((c) => c.loop).map((c) => c.name)), clipBy = (n, from = anims) => { const a = from.animations.find((q) => q.name === n) || (late.has(n) && from === anims && anims.animations.find((q) => q.name === 'idle')); if (!a) throw new Error(`no clip ${n}`); return a; }, halves = (a) => ({ low: part(a, 'low'), up: part(a, 'up'), grip: part(a, 'grip') });
  const clips = CLIPS.map((c) => { if (c.made && !c.as) return null; const a = clipBy(c.as || c.name); return c.add ? { add: THREE.AnimationUtils.makeClipAdditive(a.clone(), 0, undefined, 30) } : { low: part(a, 'low'), up: part(a, 'up'), grip: part(a, 'grip') }; });
  clips[MIRROR - 1] = halves(clipBy('vehicle_enter_driver')); for (const n in OWN) { const a = clipBy(n); clips[OWN[n] - 1] = DOWNED[n]?.add ? { add: THREE.AnimationUtils.makeClipAdditive(a.clone(), 0, undefined, 30) } : { low: part(a, 'low'), up: part(a, 'up'), grip: part(a, 'grip'), loop: !!DOWNED[n]?.loop || ((HOOKED.includes(n) || SWUM.includes(n)) && loops.has(n)) }; }
  const gear = new Map([[hook.launcher[0], hook.launcher], [hook.folded[0], hook.folded]]);   // a weapon's mesh: its levels
  for (const w of weapons) w.scene.traverse((q) => { if (q.isMesh) { q.castShadow = true; gear.set(q.geometry, SMALL.has(w.name) ? smallLevels(q.geometry) : weaponLevels(q.geometry)); } });
  for (const s of new Set([...people.flatMap((p) => [p.lod0, p.lod1]), ...weapons.map((w) => w.scene)])) s.traverse((o) => { if (o.isMesh) lit(o.material, { rim: true }); });
  let first = null; people[0].lod1.traverse((o) => { if (o.isSkinnedMesh) first ??= o; }); const rig = common(first.skeleton), fist = fingersIn(lod0, clips[CARRY[1] - 1].grip), bodies = Object.fromEntries(people.map((p) => [p.name, bodyOf(p, rig, fist)])); for (const p of people) { const b = bodies[p.name]; b.spots = spotsOf(p.lod1, p.name); }
  const doors = Object.fromEntries(moves.clips.filter((c) => c.vehicle?.doorTrack).map((c) => [ID[c.name], c.vehicle.doorTrack]));
  // the guns of the classes hang where the rifle does; how each lies against the clothes the outfit says (stowFit)
  const held = weapons.map((w) => ({ id: w.id, scene: w.scene, whole: w.whole, parts: MOVING[w.name], pair: m.pairings.find((p) => p.with === w.id) || m.pairings.find((p) => p.with === weapons[0].id) }));
  // both launchers hang over the gun, where there is room beside it: the grenade launcher too, though it is held as a rifle
  const thrower = held[WEAPONS.indexOf('grenadier_generic')], launchers = { 3: held[2], [LOBS]: { ...thrower, pair: held[2].pair } };
  const tracks = Object.fromEntries(moves.clips.filter((c) => c.nodeTracks).map((c) => [ID[c.name], { nodes: c.nodeTracks, item: c.handItem || null }]));
  const roped = Object.fromEntries(moves.clips.filter((c) => ROPED.includes(c.name)).map((c) => [c.name, { dur: 1, ropeGrip: c.ropeGrip, marks: Object.fromEntries((c.markers || []).map((q) => [q.name, q.time])) }]));
  const jumped = Object.fromEntries(moves.clips.filter((c) => JUMPED.includes(c.name)).map((c) => [c.name, { dur: 1, canopy: c.canopy, marks: Object.fromEntries((c.markers || []).map((q) => [q.name, q.time])) }]));
  const hips = Object.fromEntries([...LEVEL, ...CLIPS.map((c, i) => (c.upper ? i + 1 : 0)).filter((id) => id && !LEVEL.has(id))].map((id) => [id, clips[id - 1]?.low.tracks.find((q) => q.name === 'pelvis.quaternion')]).filter(([, q]) => q).map(([id, q]) => [id, new THREE.Quaternion().fromArray(q.values, 0)]));
  // the class tools: the mesh, how far off it is drawn how, and how it lies in the hand (a charge by its handle, not by its origin)
  const tools = Object.fromEntries(Object.entries(TOOLS).map(([kind, name]) => { const w = held[WEAPONS.indexOf(name)], o = w.scene; o.position.set(0, 0, 0); o.quaternion.identity(); o.updateMatrixWorld(true); const hand = w.pair.handNode && o.getObjectByName(w.pair.handNode), lamp = o.getObjectByName('lamp'); let mesh = null; o.traverse((q) => { if (q.isMesh) mesh ??= q; }); return [kind, { scene: o, mesh, lods: gear.get(mesh.geometry), socket: w.pair.handSocket, inHand: hand ? hand.matrixWorld.clone().invert() : new THREE.Matrix4(), lamp: lamp?.getWorldPosition(new THREE.Vector3()) }]; }));
  // what he throws from his body, and his lamp: inHand: how a pack lies in his left hand
  const good = (name) => { const { scene } = held[WEAPONS.indexOf(name)]; scene.position.set(0, 0, 0); scene.quaternion.identity(); scene.updateMatrixWorld(true); let mesh = null; scene.traverse((q) => { if (q.isMesh) mesh ??= q; }); return { scene, mesh, inHand: scene.getObjectByName('hand')?.matrixWorld.clone().invert() }; };
  const goods = { [MEDPACK]: good('medpack'), [AMMO]: good('ammo_pack'), smoke: good('smoke_grenade'), lamp: good('flashlight') };
  const passed = Object.fromEntries(moves.clips.filter((c) => c.held).map((c) => [c.name, { p: new THREE.Vector3(...c.held.position), q: new THREE.Quaternion(...c.held.quaternion) }]));   // how a thing from his thigh lies in the left hand
  const all = { m, goods, passed, doors, hips, roped, jumped, chutes, hook, later: false, tools, tracks, launchers, physics: null, lod0, bodies, rig, gear, clips, weapons: [null, ...held.slice(0, 4)], arms: ARMS.map((n) => held[WEAPONS.indexOf(n)]) };
  all.ready = rest.then((more) => {
    CLIPS.forEach((c, i) => { if (late.has(c.as || c.name) && clips[i]) clips[i] = halves(clipBy(c.as || c.name, more)); }); for (const n in OWN) if (late.has(n)) clips[OWN[n] - 1] = { ...halves(clipBy(n, more)), loop: !!DOWNED[n]?.loop || (HOOKED.includes(n) || SWUM.includes(n)) && loops.has(n) };
    clips[MIRROR - 1] = halves(mirrored(lod0, clipBy('vehicle_enter_driver', more), 1.5, HOP.end / 60)); for (const all of [roped, jumped]) for (const n in all) all[n].dur = clips[OWN[n] - 1].low.duration; for (const id in hips) if (late.has(CLIPS[id - 1]?.as || CLIPS[id - 1]?.name || Object.keys(OWN).find((n) => OWN[n] === +id))) { const q = clips[id - 1].low.tracks.find((t) => t.name === 'pelvis.quaternion'); if (q) hips[id].fromArray(q.values, 0); } all.later = true;
  }).catch((e) => console.error('The later animations did not load', e));
  return all;
}
// One character made ready: one mesh a material, for near by and far off, and a shape of its own for the shadow. Each comes
// twice: as he is, and `bare`, without his helmet and with the hair that was under it. They share their points, so that is nearly free
function bodyOf({ name, m, doll, lod0, lod1 }, rig, fist) {
  for (const s of [lod0, lod1]) s.traverse((o) => { if (o.isSkinnedMesh && !rig.same(o)) throw new Error(`${name}, ${o.name}: not the same bones as the rest`); });
  const cap = m.removable?.find((r) => r.node === 'helmet'), hidden = m.defaultHidden || [], piece = (o) => { for (let p = o; p; p = p.parent) if (m.meshNodes.includes(p.name)) return p.name; return ''; }, worn = (o) => !hidden.includes(piece(o)), bare = (o) => !cap ? worn(o) : (piece(o) === cap.hairWhenRemoved || worn(o)) && ![cap.node, cap.hairWhenWorn].includes(piece(o));
  const both = (list, f) => { const g = joinSkins(list, rig), a = f(only(g, list, worn)); return [a, list.every((o) => worn(o) === bare(o)) ? a : f(only(g, list, bare))]; };
  const sorted = (scene) => { const by = new Map(); scene.traverse((o) => { if (o.isSkinnedMesh) { if (!by.has(o.material)) by.set(o.material, []); by.get(o.material).push(o); } }); return [...by]; };
  const near = sorted(lod0).map(([material, list]) => { const [geometry, bald] = both(list, (g) => g); return { material, geometry, bare: bald }; });
  const far = sorted(lod1).map(([material, list]) => { const [lods, bald] = both(list, (g) => [null, g, simpler(g, 0.4, 0.012), closed(simpler(g, 0.15, 0.03), rig, fist)]); return { material, lods, bare: bald }; });
  const parts = []; let helmet = null; lod1.traverse((o) => { if (!o.isSkinnedMesh) return; parts.push(o); if (cap && piece(o) === cap.node) helmet = helmetOf(o, rig); });
  const body = joinSkins(parts, rig, true), dressed = only(body, parts, worn), shade = [simpler(dressed, 0.4, 0.008), simpler(dressed, 0.2, 0, true), simpler(dressed, 0.08, 0, true)]; shade.push(closed(shade[2], rig, fist));   // (from 12 m on nobody can tell a helmet's shadow)
  return { name, near, far, shade, shadeBare: [simpler(only(body, parts, bare), 0.4, 0.008), ...shade.slice(1)], helmet, ragdoll: ragdollRig(doll, lod0), fit: m.stowFit || {} };
}

// How each finger bone sits on its hand in the first picture of a clip
function fingersIn(scene, clip) {
  const root = clone(scene), out = new Map(); for (const t of clip.tracks) if (t.name.endsWith('.quaternion')) root.getObjectByName(t.name.slice(0, -11)).quaternion.fromArray(t.values);
  root.updateMatrixWorld(true); root.traverse((o) => { if (!FINGER.test(o.name)) return; let hand = o.parent; while (FINGER.test(hand.name)) hand = hand.parent; out.set(o.name, { hand: hand.name, at: hand.matrixWorld.clone().invert().multiply(o.matrixWorld) }); }); return out;
}
// A skinned shape with its fingers closed for good: their points moved to where that puts them, and hung on the hand
function closed(g, rig, fist) {
  const out = g.clone(), P = out.attributes.position, N = out.attributes.normal, I = out.attributes.skinIndex, W = out.attributes.skinWeight, by = new Map(), p = new THREE.Vector3(), n = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  rig.names.forEach((name, i) => { const f = fist.get(name); if (!f) return; const hand = rig.names.indexOf(f.hand); by.set(i, { hand, m: rig.rest[hand].clone().invert().multiply(f.at).multiply(rig.rest[i]) }); });
  for (let i = 0; i < P.count; i++) {
    let some = false; for (let c = 0; c < 4; c++) if (W.getComponent(i, c) > 0 && by.has(I.getComponent(i, c))) some = true; if (!some) continue;
    p.fromBufferAttribute(P, i); n.fromBufferAttribute(N, i); a.set(0, 0, 0); b.set(0, 0, 0); let sum = 0;
    for (let c = 0; c < 4; c++) { const w = W.getComponent(i, c), f = by.get(I.getComponent(i, c)); if (!w) continue; sum += w; if (f) { a.addScaledVector(v2.copy(p).applyMatrix4(f.m), w); b.addScaledVector(v2.copy(n).transformDirection(f.m), w); I.setComponent(i, c, f.hand); } else { a.addScaledVector(p, w); b.addScaledVector(n, w); } }
    a.divideScalar(sum); b.normalize(); P.setXYZ(i, a.x, a.y, a.z); N.setXYZ(i, b.x, b.y, b.z);
  }
  return out;
}

const HANDS = [['attach_hand', 'hand'], ['attach_stow', 'stow'], ['attach_hand_l', 'left'], ['attach_hand_r', 'right'], ['attach_grip', 'hand']];
// a [seconds, value] track of a weapon's part (asset contract, section 6): held outside its keys, eased between them
const trackAt = (keys, t) => { if (!keys) return 0; let i = 0; while (i < keys.length && keys[i][0] <= t) i++; if (!i) return keys[0][1]; if (i === keys.length) return keys[i - 1][1]; const [a, x] = keys[i - 1], [b, y] = keys[i], k = (t - a) / (b - a); return x + (y - x) * k * k * (3 - 2 * k); };
const shows = (keys, t) => { let v = keys[0][1]; for (const [at, on] of keys) if (at <= t) v = on; return v > 0; };
// One half of the body: which clip it plays, crossfading from the last.
class Layer {
  constructor(mixer, clips, half) { this.mixer = mixer; this.clips = clips; this.half = half; this.on = new Map(); this.id = 0; this.split = null; this.sides = new Map(); }
  loops(id) { return !!(CLIPS[id - 1]?.loop || this.clips[id - 1].loop); }
  // clip `id` shared out among others made to go with it, which run in step with it: own is what it keeps, list [[id, share]]
  share(id, own, list) { this.split = { id, own, list }; }
  alone() { for (const a of this.sides.values()) a.stop(); this.sides.clear(); this.split = null; }
  // time: set the clip there (one-shots, stairs); null: let it run at `rate`
  play(id, { fade = 0.18, rate = 1, time = null, phase = null } = {}) {
    let a = this.on.get(id);
    if (!a) { const act = this.mixer.clipAction(this.clips[id - 1][this.half]); act.reset().play(); act.setEffectiveWeight(0); if (!this.loops(id)) { act.setLoop(THREE.LoopOnce, 1); act.clampWhenFinished = true; } a = { act, w: 0 }; this.on.set(id, a); if (phase !== null) act.time = phase * act.getClip().duration; }
    if (id !== this.id) { this.id = id; this.fade = fade; if (!this.loops(id)) a.act.reset().play(); }
    const d = a.act.getClip().duration; a.act.enabled = true; a.act.paused = false; a.act.timeScale = time === null ? rate : 0; if (time !== null) a.act.time = clamp(time, 0, d - 1e-4);
  }
  phase() { const a = this.on.get(this.id); return a ? a.act.time / a.act.getClip().duration : 0; }
  clear() { this.alone(); for (const a of this.on.values()) a.act.stop(); this.on.clear(); this.id = 0; }
  weight(id) { return this.on.get(id)?.act.getEffectiveWeight() || 0; }
  blend(dt) {
    let sum = 0; const k = this.fade > 0 ? dt / this.fade : 1;
    for (const [id, a] of this.on) { a.w = clamp(a.w + (id === this.id ? k : -k), 0, 1); if (a.w <= 0 && id !== this.id) { a.act.stop(); this.on.delete(id); } else sum += a.w; }
    for (const a of this.on.values()) a.act.setEffectiveWeight(sum > 0 ? a.w / sum : 1);
    const X = this.split, m = X && this.on.get(X.id); if (!m) { if (X) this.alone(); return; } const w = m.act.getEffectiveWeight(); m.act.setEffectiveWeight(w * X.own);
    for (const [id, k] of X.list) { let a = this.sides.get(id); if (!a) { a = this.mixer.clipAction(this.clips[id - 1][this.half]); a.reset().play(); this.sides.set(id, a); } a.time = m.act.time; a.timeScale = m.act.timeScale; a.setEffectiveWeight(w * k); }
  }
}
// The standard stairs, for a soldier at (x, z) facing yaw. The clips fit the treads when they are played by place, from
// STAIR_PHASE of the cycle before the first step (one foot planted on the floor, the other high in its swing) to the same
// point after the last. d: metres past the first riser or nosing, in the direction it faces.
//   on     { id, phase, y, dir, face, ramp }  on the flight: the clip, its place, and the height of the line it was made on
//   hold   past the last step but not yet on the floor's level: that floor's height, where the planted foot is
//   ahead  metres left to where the next flight's clip takes over
const STAIR_PHASE = 0.8, CYCLE = STAIRS.perCycle * STAIRS.going, SYNC = 3;
// the same clips on the stairs of a house, which are a little shorter in the tread: the clip goes by the tread, so it is only slower
function houseStairs(map, x, z, y, yaw, out) {
  const cycle = 2 * FLIGHT.going, k = FLIGHT.going / STAIRS.going, fx = Math.sin(yaw), fz = Math.cos(yaw);
  for (const f of flightsBy(map, x, z, y, SYNC + 1)) {
    const face = fx * f.ux + fz * f.uz; if (Math.abs(face) < 0.5) continue; const up = face > 0, id = up ? ID.stairs_up : ID.stairs_down, entry = CLIPS[id - 1].entry * k, d = up ? f.up : f.down, d0 = -entry - (1 - STAIR_PHASE) * cycle, d1 = ((f.n - 1) / 2 + STAIR_PHASE - 0.5) * cycle - entry, floor = f.y + (up ? 0 : KIT.storey), dir = up ? 1 : -1;
    if (d >= d0 && d <= d1) out.on = { id, phase: (d + entry) / cycle, y: floor + dir * f.rise * (d / f.going + 0.5), dir, ux: f.ux * dir, uz: f.uz * dir, ramp: f.on, cycle, steep: f.rise / f.going, d, floor, rise: f.rise, going: f.going, n: f.n, fx: f.ux * dir, fz: f.uz * dir };
    else if (d > d1 && f.on) out.hold = floor + dir * f.rise * f.n; else if (d < d0 && d > d0 - SYNC) out.ahead = Math.min(out.ahead ?? SYNC, d0 - d);
  }
  return out;
}
// the height of the tread d metres past the first riser (or nosing, going down)
const treadAt = (on, d) => on.floor + on.dir * on.rise * clamp(Math.floor(d / on.going) + 1, 0, on.n), BRISK = 1.6;   // (m/s: faster than this he runs on stairs, by the running clip; each foot is set on its tread, see climb)
function stairPlace(map, x, z, yaw, y) {
  const c = map.meta.course, out = { on: null, hold: null, ahead: null }, face = Math.cos(yaw); if (map.houses) { houseStairs(map, x, z, y, yaw, out); if (out.on || out.hold !== null || out.ahead !== null) return out; } if (!c || Math.abs(face) < 0.5) return out; const lx = x - c.x, lz = z - c.z;
  if (lz < -4 || lz > 16) return out;
  for (const f of SOLID) {
    if (!f.stairs || lx < f.x0 || lx > f.x1) continue;
    const up = face * f.stairs > 0, id = up ? ID.stairs_up : ID.stairs_down, entry = CLIPS[id - 1].entry, d = up ? (lz - f.up0) * f.stairs : (f.dn0 - lz) * f.stairs, d0 = -entry - (1 - STAIR_PHASE) * CYCLE, d1 = ((f.n - 1) / 2 + STAIR_PHASE - 0.5) * CYCLE - entry;
    const floor = c.y + (up ? Math.min(f.h0, f.h1) : Math.max(f.h0, f.h1)), dir = up ? 1 : -1;
    if (d >= d0 && d <= d1) out.on = { id, phase: (d + entry) / CYCLE, y: floor + dir * STAIRS.rise * (d / STAIRS.going + 0.5), dir, ux: 0, uz: Math.sign(face), ramp: lz >= f.z0 && lz <= f.z1, cycle: CYCLE, steep: STAIRS.rise / STAIRS.going, d, floor, rise: STAIRS.rise, going: STAIRS.going, n: f.n, fx: 0, fz: Math.sign(face) };
    else if (d > d1 && lz >= f.z0 && lz <= f.z1) out.hold = floor + dir * STAIRS.rise * f.n;
    else if (d < d0 && d > d0 - SYNC) out.ahead = Math.min(out.ahead ?? SYNC, d0 - d);
  }
  return out;
}
const frac = (v) => v - Math.floor(v), GAITS = new Set([ID.walk, ID.run, ID.sprint, ID.walk_back, ID.run_back, ID.walk_strafe_l, ID.walk_strafe_r, ID.run_strafe_l, ID.run_strafe_r, ID.stairs_up, ID.stairs_down]), FAST = new Set([ID.run, ID.sprint, ID.run_back, ID.run_strafe_l, ID.run_strafe_r]);
const WAYS = { back: [ID.walk_back, ID.run_back], l: [ID.walk_strafe_l, ID.run_strafe_l], r: [ID.walk_strafe_r, ID.run_strafe_r] };
const v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
const v4 = new THREE.Vector3(), v5 = new THREE.Vector3(), q3 = new THREE.Quaternion(), q4 = new THREE.Quaternion(), E1 = new THREE.Euler(), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4();
const K1 = new THREE.Vector3(), K2 = new THREE.Vector3(), Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion();
// a bone turned by q, said in the world's directions
const turnBy = (b, q) => { b.parent.getWorldQuaternion(Q1); b.getWorldQuaternion(Q2).premultiply(q); b.quaternion.copy(Q1.invert().multiply(Q2)); b.updateMatrixWorld(true); };
const TURNS = new Set([ID.turn_l_90, ID.turn_r_90]);

// Read the same barrel axis for aiming and the rail-mounted light.
function barrelAxis(it, axis, up) {
  const m = it.muzzle.position, alongX = Math.abs(m.x) > Math.abs(m.z);
  it.o.getWorldQuaternion(q1);
  if (up) up.set(0, 1, 0).applyQuaternion(q1);
  return axis.set(alongX ? Math.sign(m.x) : 0, 0, alongX ? 0 : Math.sign(m.z)).applyQuaternion(q1);
}
const NO_TURN = new THREE.Quaternion(), FADE = 0.3;   // s in which a weapon put away settles against the clothes
const ELBOW = clipOf(ID.downed_recover).marks.downed_elbow, KNEE = clipOf(ID.revive_other_enter).marks.knee_down, UPS = [clipOf(ID.downed_get_up).marks.hand_l_down, clipOf(ID.downed_get_up).marks.knee_down];
export class SoldierView {
  constructor(A, scene) {
    this.A = A; this.scene = scene; this.group = new THREE.Group(); this.root = clone(A.lod0); this.group.add(this.root); scene.add(this.group); this.near = []; this.far = [];
    const bones = {}; this.root.traverse((o) => { bones[o.name] ??= o; if (o.isMesh) this.near.push(o); }); this.bones = bones; for (const o of this.near) o.removeFromParent();
    // everything hangs on one skeleton: the far model and the shadow too
    const skeleton = (this.skeleton = new THREE.Skeleton(A.rig.names.map((n) => bones[n]), A.rig.rest)), body = A.bodies[outfitOf(0, 0)]; this.shade = this.skin(body.shade[0], SHADOW_ONLY); this.shade.castShadow = true;
    // skipped when out of sight: a ball that holds the body in every pose, also ahead of where a vault began
    this.group.updateMatrixWorld(true); this.shade.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 3.6).applyMatrix4(this.shade.matrixWorld.clone().invert()); this.near = []; this.lod = 0; this.clothe(body);
    this.mixer = new THREE.AnimationMixer(this.root); this.low = new Layer(this.mixer, A.clips, 'low'); this.up = new Layer(this.mixer, A.clips, 'up'); this.hands = new Layer(this.mixer, A.clips, 'grip');
    this.spine = ['spine_01', 'spine_02', 'spine_03'].map((n) => ({ b: bones[n], q: new THREE.Quaternion(), set: false }));
    this.items = A.weapons.map((w, i) => { return w ? this.item(w) : null; }); this.carried = new Carried(bones, A); this.carried.wear(this.body.spots); this.launcher = launcherOf(A.hook); this.wear(0, 0); this.act = 0;
    // between two poses (see `due`) nothing of him is worked out again; the bones go to the graphics chip when they changed
    // what he moved since (`moved`) is added to everything he is drawn with, so only his limbs move in steps, not he
    const arms = A.rig.names.map((n, i) => (FINGER.test(n) ? -1 : i)).filter((i) => i >= 0), all = A.rig.names.map((_, i) => i); this.moved = new THREE.Vector3(); this.posed = { x: 0, y: 0, z: 0, held: true }; this.shaded = true; this.zoom = 1; this.wasSeen = false;
    for (const b of skeleton.bones) if (FINGER.test(b.name) && !FINGER.test(b.parent.name)) { const own = b.updateMatrixWorld; b.updateMatrixWorld = (force) => { if (this.lod < FAR) own.call(b, force); }; }
    this.still = false; this.wait = Math.random() * 4 | 0; this.owed = 0; let changed = true; const G = this.group, world = G.updateMatrixWorld, send = skeleton.update; G.updateMatrixWorld = (force) => { if (this.still && !force) return; changed = true; this.moved.set(0, 0, 0); world.call(G, force); };
    const { bones: J, boneInverses: R } = skeleton; skeleton.update = () => { if (!changed) return; changed = false; if (!skeleton.boneTexture) { send.call(skeleton); return; } for (const i of this.lod < FAR ? all : arms) m1.multiplyMatrices(J[i].matrixWorld, R[i]).toArray(skeleton.boneMatrices, i * 16); skeleton.boneTexture.needsUpdate = true; };
    this.limp = null; this.dead = false; this.lie = { x: 0, y: 0, z: 0, yaw: 0, k: 0 }; this.hitN = null; this.lift = 0; this.lastY = null; this.aimW = 0; this.half = 0; this.settle = 0; this.rise = { on: '', now: 0, from: 0, t: 1 };
  }
  // Someone far away, or behind us, is posed every second to twelfth frame: nobody sees the difference, and posing costs
  // most with many about. Gives the time to move on by, or 0: leave him as he is (he is moved along, though: glide). At once
  // when he comes into view or begins something. seen: in view; zoom: how much closer it looks
  due(s, dt, eye, seen, zoom, busy) {
    const d = Math.hypot(s.x - eye.x, s.y - eye.y, s.z - eye.z) / zoom * Math.max(busy ? 1.8 : 1, Q.soldiers), lies = this.limp?.still && !this.limp.rising, now = seen && (!this.wasSeen || s.act !== this.act); this.wasSeen = seen; this.zoom = zoom;
    const every = now || this.lastY === null || d < 14 ? 1 : this.limp && !lies ? (seen ? (d < 45 ? 1 : 2) : 3) : seen ? (d < 45 ? 1 : d < 90 ? 2 : d < 160 ? 3 : 4) : d < 50 ? 2 : this.shaded ? 4 : 12;   // (within 50 m behind us his steps are still heard)
    this.owed += dt; this.still = ++this.wait < every; if (this.still) { this.glide(s); return 0; } this.wait = 0; const t = this.owed; this.owed = 0; return Math.min(every > 4 ? 0.25 : 0.1, t);
  }
  glide(s) {
    const F = this.posed, M = this.moved, x = s.x - F.x, y = s.y - F.y, z = s.z - F.z; if (F.held || Math.abs(x) + Math.abs(z) > 2 || Math.abs(y) > 0.4) return;
    const dx = x - M.x, dy = y - M.y, dz = z - M.z; M.set(x, y, z); for (const o of this.skins) { const e = o.matrixWorld.elements; e[12] += dx; e[13] += dy; e[14] += dz; }
  }
  skin(g, m) { const o = new THREE.SkinnedMesh(g, m); o.bind(this.skeleton, new THREE.Matrix4()); this.root.add(o); return o; }
  // the clothes of his side and the gun of his class (outfits.js). Asked at every picture; something is done only when they change
  wear(team, kit) {
    if (this.side === team && this.class === kit) return; const anew = this.class !== kit; this.side = team; this.class = kit; const { A } = this, body = A.bodies[outfitOf(team, kit)], gun = A.arms[kit] || A.arms[0], other = this.items[1].id !== gun.id; if (body !== this.body) this.clothe(body);
    const change = (k, w) => { const old = this.items[k]; if (old.id === w.id) return false; const it = (this.items[k] = this.item(w)); this.put(it, old.at === 'hand' ? 'hand' : 'stow'); it.o.visible = old.o.visible; this.load(old, false); this.work(old, 0, 0); old.o.removeFromParent(); return true; };
    const L = CLASSES[kit]?.launcher, over = L ? change(3, A.launchers[L]) : false; this.items[3].loaded = true; this.shot = null; change(1, gun);
    this.holster();
    const kinds = [CLASSES[kit]?.tool, 3 + (CLASSES[kit]?.gadget || 0)].filter((k) => A.tools[k] && (k === DETONATOR || k === REPAIRS || k > DETONATOR)), fresh = !this.tools || kinds.length !== Object.keys(this.tools).length || kinds.some((k) => !this.tools[k]);
    if (fresh) { for (const k in this.tools) this.tools[k].removeFromParent(); this.tools = {}; for (const k of kinds) { const T = A.tools[k], o = (this.tools[k] = T.scene.clone(true)); T.inHand.decompose(o.position, o.quaternion, o.scale); o.visible = false; this.bones[T.socket].add(o); } }
    if (anew) this.carried.equip(kit); if (other || over || anew || !this.drawn) { this.drawn?.free(); this.carried.light(this.items[1]?.o.getObjectByName('flashlight')); const gear = []; this.root.traverse((o) => { const lods = A.gear.get(o.geometry); if (lods) gear.push({ o, lods }); }); this.drawn = rackOf(this.scene).add(this, gear, SHADOW_ONLY); this.root.updateMatrixWorld(true); this.drawn.follow(); }
    for (const it of this.items) { const f = it && body.fit[it.id], o = f?.over?.[gun.id] || f; if (!it) continue; it.rest = o ? { p: new THREE.Vector3(...o.position), q: new THREE.Quaternion(...o.quaternion) } : null; if (it.at === 'stow') this.tuck(it); }   // (over: the launcher lies over the gun)
  }
  // another character on the same bones, where the last one was
  clothe(body) {
    this.body = body; this.carried?.wear(body.spots); for (const o of [...this.near, ...this.far]) o.removeFromParent(); const { shade } = this, on = (g, m) => { const o = this.skin(g, m); o.matrixWorld.copy(shade.matrixWorld); o.bindMatrixInverse.copy(shade.bindMatrixInverse); o.boundingSphere = shade.boundingSphere; return o; };
    this.near = body.near.map((f) => on(this.bare ? f.bare : f.geometry, f.material)); this.far = body.far.map((f) => on(f.lods[1], f.material)); this.skins = [...this.near, ...this.far, shade]; const l = this.lod; this.lod = -1; this.setLod(l);
  }
  // a weapon for him to carry; eject: where the empty cases leave it
  item(w) {
    const o = w.scene.clone(true), mag = o.getObjectByName('magazine') || null, it = { id: w.id, o, pair: w.pair, at: '', w: 1, rest: null, mag, home: mag?.parent, local: mag ? { p: mag.position.clone(), q: mag.quaternion.clone(), s: mag.scale.clone() } : null, magOut: false, loaded: true, parts: null, muzzle: o.getObjectByName('muzzle'), eject: o.getObjectByName('eject') };
    if (w.parts) it.parts = w.parts.map((n) => { const q = o.getObjectByName(n); return { n, o: q, home: q.parent, p: q.position.clone(), q: q.quaternion.clone() }; });
    this.put(it, 'stow'); o.traverse((q) => { if (q !== o && q !== mag && !it.parts?.some((f) => f.o === q)) { q.updateMatrix(); q.matrixAutoUpdate = false; } }); if (it.parts) this.work(it, 0, 0); return it;
  }
  // A launcher's moving parts, as clip id has them at t; without one they rest. The rocket shows while one is loaded, a round only on its way in
  work(it, id, t) {
    const T = this.A.tracks[id]; if (!it.parts) return; if (!T && !it.worked) { for (const f of it.parts) if (f.n === 'rocket') f.o.visible = it.loaded; else if (f.n === 'round') f.o.visible = false; return; } it.worked = !!T;
    for (const { n, o, home, p, q } of it.parts) {
      const K = T?.nodes[n], H = T?.item?.node === n && t >= T.item.from && t < T.item.to ? T.item : null, to = H ? this.bones[H.socket] : home; if (o.parent !== to) to.add(o); o.scale.setScalar(1);
      if (H) { o.position.fromArray(H.position); o.quaternion.fromArray(H.quaternion); } else { o.position.copy(p); o.position.z += trackAt(K?.along, t); o.position.y += trackAt(K?.up, t); o.quaternion.copy(q); if (K?.turnDeg) o.quaternion.multiply(q1.setFromAxisAngle(v2.set(1, 0, 0), trackAt(K.turnDeg, t) * Math.PI / 180)); }
      const on = K?.visible ? shows(K.visible, t) : null; if (n === 'rocket' && on !== null) it.loaded = on; o.visible = on ?? (n === 'rocket' ? it.loaded : n !== 'round');
    }
  }
  // the magazine in his left hand, or back in the gun
  load(it, out) { if (!it.mag || out === it.magOut) return; it.magOut = out; if (out) { this.group.updateMatrixWorld(true); this.bones.socket_hand_l.attach(it.mag); } else { it.home.add(it.mag); it.mag.position.copy(it.local.p); it.mag.quaternion.copy(it.local.q); it.mag.scale.copy(it.local.s); } }
  // stowed, it lies as its outfit asks (rest), as far as it has settled there (w): the clips take it from the bare socket and put it back there
  tuck(it) { const { o, rest, w } = it; if (rest) { o.position.copy(rest.p).multiplyScalar(w); o.quaternion.slerpQuaternions(NO_TURN, rest.q, w); } else { o.position.set(0, 0, 0); o.quaternion.identity(); } }
  // the end of the barrel in the world, or null with nothing to shoot in hand; and where the hand holds the weapon
  // Where the light of his flashlight leaves, and which way it goes: with the gun it hangs under, or from the one on his chest, straight ahead of
  // his chest and a little down, so that the pool is ahead of his feet. Gives the slot of that gun, 0 for the chest
  flashlight(at, axis) {
    const { beams } = this.carried; for (let slot = 1; slot <= 3; slot++) { const it = this.items[slot]; if (!it.muzzle || !it.o.visible || it.at === 'stow' || it.at === 'chest') continue; beams[0].getWorldPosition(at).add(this.moved); barrelAxis(it, axis); return slot; }
    beams[1].getWorldPosition(at).add(this.moved);
    const b = this.bones; b.upperarm_r.getWorldPosition(v3); b.upperarm_l.getWorldPosition(v2); b.spine_02.getWorldPosition(v4); v5.addVectors(v2, v3).multiplyScalar(0.5); v4.subVectors(v5, v4).normalize(); v3.sub(v2).normalize(); axis.crossVectors(v4, v3).normalize().addScaledVector(v4, -0.14).normalize(); return 0;
  }
  muzzle(v, b) { if (this.crew) return this.crew.muzzle(this.held, v, b); const it = this.items[this.held]; return it?.muzzle && it.at === 'hand' ? it.muzzle.getWorldPosition(v).add(this.moved) : null; }
  grip(v) { const it = this.items[this.held]; (it.eject || it.o).getWorldPosition(v).add(this.moved); if (!it.eject) v.y += 0.06; return v; }   // (where the cases fly out)
  recoil() { if (this.crew) return this.crew.fired(this.held); this.push = Math.min(2.4, (this.push || 0) + (this.held === 3 ? 0.9 : this.held === 2 ? 1.3 : 1)); if (this.gunD) { this.kicks = 0.4; const a = this.mixer.clipAction(this.A.clips[OWN.fire_downed_light - 1].add, undefined, THREE.AdditiveAnimationBlendMode); a.setLoop(THREE.LoopOnce, 1); a.reset().play(); } if (this.held === 3) { this.shot = { id: FIRED[CLASSES[this.class]?.launcher === LOBS ? 1 : 0][this.flat > 0.5 ? 1 : 0], t: 0 }; this.items[3].loaded = false; } }   // (a launcher's kick is in its clip)
  level(away) { let l = 0; while (l < NEXT.length && away > NEXT[l] * (l < this.lod ? 0.92 : 1)) l++; return person(this, l, away); }   // (a little nearer to go back, so it doesn't flicker between two)
  setLod(l) {
    if (l === this.lod) return; this.lod = l; for (const o of this.near) o.visible = l === 0; this.far.forEach((o, i) => { o.visible = l > 0; if (l) o.geometry = (this.bare ? this.body.far[i].bare : this.body.far[i].lods)[l]; });
    this.shade.geometry = (this.bare ? this.body.shadeBare : this.body.shade)[l];
  }
  // with his helmet on or not. True when it was on until now, in the same life
  helm(s) {
    const off = !s.helmet, lost = off && this.bare === false && this.kit === s.kit; this.kit = s.kit; if (off === !!this.bare) { this.bare = off; return false; }
    this.bare = off; this.near.forEach((o, i) => { o.geometry = off ? this.body.near[i].bare : this.body.near[i].geometry; }); const l = this.lod; this.lod = -1; this.setLod(l); return lost;
  }
  put(it, at) {   // hand: in the right hand, by the grip; left, right: that hand carries it, as it was; stow: in its place on the body
    if (it.at === at) return; it.at = at; const B = this.bones;
    if (at === 'chest') { const C = this.harness.W.chest, P = C.places[it.id]; B[C.bone].add(it.o); it.o.position.fromArray(P.position); it.o.quaternion.fromArray(P.quaternion); it.o.scale.setScalar(1); return; }   // (under his parachute)
    if (at === 'left' || at === 'right') { this.group.updateMatrixWorld(true); B[at === 'left' ? 'socket_hand_l' : 'socket_hand_r'].attach(it.o); return; }
    B[at === 'hand' ? it.pair.handSocket : it.pair.stowSockets[0]].add(it.o); it.o.position.set(0, 0, 0); it.o.quaternion.identity(); it.o.scale.setScalar(1); if (at === 'stow') { it.w = 1; this.tuck(it); }
  }
  arm(s) { this.items[3].o.visible = classOf(s).launcher > 0 && !this.strapped; }   // (Recon has no launcher)
  // (also lying down, where there are no clips for a long gun: to his back, or from there into his hands)
  // his weapon goes on his back as he sits up: from where it lay to its place there, not in one jump
  slide(it) { this.group.updateMatrixWorld(true); it.slide = { p: it.o.getWorldPosition(new THREE.Vector3()), q: it.o.getWorldQuaternion(new THREE.Quaternion()), t: 0 }; }
  slid(it, dt) { const S = it.slide; const rest = () => { if (it.at === 'stow') this.tuck(it); else { it.o.position.set(0, 0, 0); it.o.quaternion.identity(); } }; if ((it.at !== 'stow' && it.at !== 'hand') || (S.t += dt / 0.45) >= 1) { it.slide = null; rest(); return; } const e = S.t * S.t * (3 - 2 * S.t), P = it.o.parent; P.updateWorldMatrix(true, false); P.getWorldQuaternion(q1).invert(); v2.copy(S.p); P.worldToLocal(v2); q1.multiply(S.q); rest(); it.o.position.lerpVectors(v2, v3.copy(it.o.position), e); it.o.quaternion.slerpQuaternions(q1, q2.copy(it.o.quaternion), e); }
  carry(s, t, dt) {   // where each weapon is, from what the soldier is doing
    const c = clipOf(s.act), M = c?.marks || {}; this.arm(s);
    const D = this.gunD, N = D ? DOWNED[D.id].marks || {} : null;
    for (let k = 1; k <= 3; k++) {
      let at = s.weapon === k && (!throws(s.act) || s.prone) ? 'hand' : 'stow'; const draw = s.act !== 0 && (s.act === DRAW[k] || (k === 2 && s.act === LOW_DRAW)), stow = s.act !== 0 && (s.act === STOW[k] || (k === 2 && s.act === LOW_STOW));
      if (s.act && (draw || stow || (M.attach_grip && k === (throws(s.act) ? s.weapon : 3)))) { at = draw ? 'stow' : 'hand'; let last = -1; for (const [n, to] of HANDS) if (M[n] <= t && M[n] > last) { last = M[n]; at = to; } }   // (the last marker passed)
      const low = k === 2 && N; if (low) at = N.attach_hand ? (D.t >= N.attach_hand ? 'hand' : 'stow') : N.attach_stow && D.t >= N.attach_stow ? 'stow' : 'hand';
      const it = this.items[k]; if (k === 1 && this.slung && this.harness.W.chest.places[it.id]) at = 'chest'; if (it.at !== at && ((it.at === 'chest' && at === 'hand') || (this.began && s.act === ID.downed_recover && at === 'stow') || (s.prone && k !== 2 && (this.flat || 0) > 0.5))) this.slide(it); this.put(it, at); if (it.slide) this.slid(it, dt);
      else if (it.rest && at === 'stow') { const w = low ? (N.attach_hand ? Math.min(it.w, 1 - clamp(D.t / N.attach_hand, 0, 1)) : clamp((D.t - N.attach_stow) / FADE, 0, 1)) : draw ? Math.min(it.w, 1 - clamp(t / Math.min(...HANDS.map(([n]) => M[n] ?? 9)), 0, 1)) : stow ? clamp((t - M.attach_stow) / FADE, 0, 1) : Math.min(1, it.w + dt / FADE); if (w !== it.w) { it.w = w; this.tuck(it); } }
      const out = !!it.mag && (low ? D.t >= N.mag_out && D.t < N.mag_in : c?.slot === k && M.mag_out !== undefined && t >= M.mag_out && t < M.mag_in);
      this.load(it, out);
    }
    const L = this.items[3], own = c?.slot === 3 && this.A.tracks[s.act] ? s.act : 0; if (s.mag3 !== undefined && !own) L.loaded = s.mag3 > 0; this.work(L, own || this.shot?.id || 0, own ? t : this.shot?.t || 0);
    this.stock(s, t, M); if (this.strapped) { const C = this.carried; C.nades[1].visible = false; for (const o of C.smokes) o.visible = false; } if (this.carried.light(this.items.find((it, k) => it && k < 4 && it.at !== 'stow' && it.o.visible)?.o.getObjectByName('flashlight') || this.items[1]?.o.getObjectByName('flashlight'))) this.drawn?.follow();
  }
  // what he has on his body and uses up (carried.js), and the one of it in his hand. seated: no room for what is on his thigh
  stock(s, t, M = {}, seated = false) {
    const g = this.items[4], C = this.carried, out = throws(s.act) && t >= M.grenade_spawn && t < M.grenade_release, smoke = smokes(s.act), held = !!C.held && tosses(s.act) && t >= M.pack_take && t < M.pack_release, inHand = held || (C.of.tool > 0 && !!this.tools[C.of.tool]?.visible), had = C.held?.visible;
    g.o.visible = out && !smoke; this.put(g, out && !smoke ? 'hand' : 'stow'); C.show((s.nades ?? 2) - (out && !smoke ? 1 : 0), (s.smokes ?? 0) - (out && smoke ? 1 : 0), seated ? 0 : onThigh(s) - (inHand ? 1 : 0), out && smoke, held);
    if (held === !!had || !C.held) return; this.group.updateMatrixWorld(true); if (held) { if (this.lod < 3) C.come(C.held, C.next.matrixWorld, this.group, 0.09); return; }
    if (!tosses(s.act) || t < M.pack_release) return; const p = new THREE.Vector3(), q = new THREE.Quaternion(); C.held.matrixWorld.decompose(p, q, v2); p.add(this.moved); tossed.push({ x: p.x, y: p.y, z: p.z, q, at: performance.now() }); if (tossed.length > 8) tossed.shift();
  }
  // Over the clip: the right hand reaches for the grenade that is next. The clip is made for the one on the right of his vest; for the
  // others the hand comes to its place by bending the arm (not lying down: he would reach through his own chest)
  arms(s) {
    if (this.lod > 2 || this.limp || s.dead || s.prone || !throws(s.act)) return; const t = secondsIn(s), C = this.carried, ease = (a, b) => { const k = clamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
    const M = clipOf(s.act).marks, list = smokes(s.act) ? C.smokes : C.nades, n = Math.min(list.length, smokes(s.act) ? s.smokes : s.nades) - 1, w = ease(M.grenade_spawn - 0.26, M.grenade_spawn) * (1 - ease(M.grenade_spawn + 0.02, M.grenade_spawn + 0.24)); if (w <= 0.01 || !list[n] || (list === C.nades && n === 2)) return;
    this.group.updateMatrixWorld(true); this.reach('r', this.bones.socket_hand_r.getWorldPosition(new THREE.Vector3()).lerp(list[n].getWorldPosition(new THREE.Vector3()), w));
  }
  // one hand's palm to a place in the world
  reach(q, to) {
    const B = this.bones, T = B[`upperarm_${q}`], C = B[`lowerarm_${q}`], A = B[`hand_${q}`]; this.armed ??= []; for (const b of [T, C, A]) this.armed.push({ b, q: b.quaternion.clone() });
    const h = T.getWorldPosition(v2), k = C.getWorldPosition(v3), a = A.getWorldPosition(v4), palm = B[`socket_hand_${q}`].getWorldPosition(v5); to.sub(palm).add(a); const l1 = h.distanceTo(k), l2 = k.distanceTo(a), l = clamp(h.distanceTo(to), 0.16, (l1 + l2) * 0.995);
    const bent = (r) => Math.acos(clamp((l1 * l1 + l2 * l2 - r * r) / (2 * l1 * l2), -1, 1)), axis = K1.copy(h).sub(k).cross(K2.copy(a).sub(k)); if (axis.lengthSq() < 1e-7) axis.set(1, 0, 0); axis.normalize();
    turnBy(C, q3.setFromAxisAngle(axis, bent(l) - bent(h.distanceTo(a)))); A.getWorldPosition(a); turnBy(T, q3.setFromUnitVectors(K1.copy(a).sub(h).normalize(), K2.copy(to).sub(h).normalize()));
  }

  // In a car (car.js, a CarView): the seat's own pose, carried along with it
  sit(s, car, eye, dt = 0) {
    if (this.strapped && !s.hold) this.unstrap(); if (this.inside !== car) { this.inside = car; if (typeof this.sat === 'number') this.sat = -1; }   // (the same place in another vehicle is another pose)
    if (!car.A.poses[s.seat] && !(s.hold && car.hold)) return;   // (his vehicle was just replaced, and the old one is still in the picture for a moment)
    if (s.hold && car.hold) { if (this.sat !== undefined) { this.mixer.stopAllAction(); for (const q of [this.low, this.up, this.hands]) { q.on.clear(); q.id = 0; } this.rise_(); } return this.aloft(s, dt, car.world.map, eye, null, car); }   // (on his feet in a transport helicopter)
    if (car.kind) return this.aboard(s, car, eye);
    if (s.act !== ID.vehicle_enter_driver) this.leap = null; else if (this.leap || s.seat || (this.sat === undefined && (s.actT > 30 || s.ox || s.oz))) return this.hop(s, car, eye, dt);
    if (s.seat === 0) return this.atWheel(s, car, eye, dt); if (this.sat === 'wheel' || this.sat === 'hop') this.rise_(); this.crew = null; this.seatIn(s, car, eye);
    // at the gun on the roof: he turns with it, and his hands stay on it however it is tipped
    if (s.weapon === HATCH && !car.burnt) { this.crew = car; car.man(s, this.group); this.held = s.weapon; if (this.lod < 3 && !s.dead) { this.group.updateMatrixWorld(true); for (const q of ['l', 'r']) this.reach(q, car.hand(q, new THREE.Vector3())); } }
  }
  seatIn(s, car, eye) {
    this.still = false; this.limp?.restore(); this.limp?.free(); this.limp = null; const G = this.group, P = car.A.poses[s.seat]; G.position.copy(car.group.position); G.quaternion.copy(car.group.quaternion); if (P.turn) G.quaternion.multiply(q2.setFromAxisAngle(UP, P.turn)); this.lastY = null; this.lift = 0; this.lie.k = 0; this.dead = s.dead; this.aimW = 0; this.held = 0; this.act = 0;   // (turn: he sits sideways, amphib.js)
    const away = G.position.distanceTo(eye) / this.zoom * Q.soldiers; this.setLod(this.level(away)); if (this.armed) { for (let i = this.armed.length - 1; i >= 0; i--) this.armed[i].b.quaternion.copy(this.armed[i].q); this.armed = null; } if (this.sat === s.seat) { this.drawn.follow(); return; } this.sat = s.seat;
    this.mixer.stopAllAction(); for (const q of [this.low, this.up, this.hands]) { q.on.clear(); q.id = 0; } for (const p of this.spine) p.set = false; for (const [n, q] of P.bones) this.bones[n]?.quaternion.copy(q); this.pelvis ??= this.bones.pelvis.position.clone(); this.bones.pelvis.position.copy(P.pelvis);
    this.items.forEach((it, i) => { if (it) { this.put(it, 'stow'); it.o.visible = i === 2; } }); this.stock(s, 0, {}, true); this.drawn.follow();   // (long weapons would stick through the seat and the roof)
  }
  // In a helicopter (heli.js): the seat's pose, his weapons away. He fires what it carries
  aboard(s, car, eye) {
    this.leap = null; if (this.sat !== undefined && typeof this.sat !== 'number') this.rise_(); this.crew = car; this.seatIn(s, car, eye); if (car.man && s.weapon === HATCH) { car.man(s, this.group); if (car.hand && !car.burnt && this.lod < 3 && !s.dead) { this.group.updateMatrixWorld(true); for (const q of ['l', 'r']) this.reach(q, car.hand(q, new THREE.Vector3(), s.seat)); } } this.held = s.weapon;
  }
  // The driver: gets in by his door, sits at the wheel and gets out again by the clips made for this car, in its own space
  atWheel(s, car, eye, dt) {
    const G = this.group, fresh = this.sat !== 'wheel', id = clipOf(s.act)?.car ? s.act : ID.vehicle_drive, D = id === ID.vehicle_enter_driver ? DOORSTEP[id] : null, t = s.actT / 60; if (fresh) { if (this.sat !== undefined) { this.mixer.stopAllAction(); for (const q of [this.low, this.up, this.hands]) { q.on.clear(); q.id = 0; } this.rise_(); } this.from = D ? { p: G.position.clone(), q: G.quaternion.clone(), t: 0 } : null; }
    this.sat = 'wheel'; this.still = false; this.limp?.restore(); this.limp?.free(); this.limp = null; this.lastY = null; this.lift = 0; this.lie.k = 0; this.dead = s.dead; this.aimW = 0; this.held = 0; this.act = 0;
    G.quaternion.copy(car.group.quaternion); G.position.set(...(D ? D.at : SEATS[0].at)).applyQuaternion(G.quaternion).add(car.group.position); if (D) G.quaternion.multiply(q2.setFromAxisAngle(UP, D.turn));
    const F = this.from; if (F && (F.t += dt) < 0.32) { const k = F.t / 0.32, e = k * k * (3 - 2 * k); G.position.lerpVectors(F.p, G.position, e); G.quaternion.slerpQuaternions(F.q, G.quaternion, e); } else this.from = null;   // (a step to where the clip begins)
    const away = G.position.distanceTo(eye) / this.zoom * Q.soldiers; this.setLod(this.level(away));
    const track = this.A.doors[id]; if (track) { let i = 1; while (i < track.length - 1 && track[i][0] < t) i++; const [a, x] = track[i - 1], [b, y] = track[i]; car.lead(0, x + (y - x) * clamp((t - a) / (b - a), 0, 1)); }
    const M = clipOf(id).marks, away3 = id === ID.vehicle_drive || (D ? t >= M.gear_stow : t < M.gear_unstow); this.items.forEach((it, i) => { if (it) { this.put(it, 'stow'); it.o.visible = !away3 || i === 2; } }); this.stock(s, 0, {}, away3); if (!away3) this.arm(s); this.drawn.follow();   // (long weapons would stick through the seat and the roof)
    if (id === ID.vehicle_drive && !fresh && this.low.id === id && away > 25) return;   // (too far to see him breathe)
    for (const p of this.spine) if (p.set) { p.b.quaternion.copy(p.q); p.set = false; } this.unbend(); const o = { fade: D ? 0.14 : 0, time: id === ID.vehicle_drive ? null : t }; this.low.play(id, o); this.up.play(id, o); this.grasp(id, o, dt); this.low.blend(dt); this.up.blend(dt); this.mixer.update(dt);
  }
  // Into any seat with a leap (HOP in shared/car.js), in the car's own space, so he goes with it however it moves: from where
  // he was to the sill, then the driver's clip from there on, mirrored on the right, and at the end into the seat's own pose
  hop(s, car, eye, dt) {
    const G = this.group, C = car.group, t = s.actT / 60, inv = q3.copy(C.quaternion).invert(); let L = this.leap;
    if (!L) {
      this.pelvis ??= this.bones.pelvis.position.clone(); const p = G.position.clone().sub(C.position).applyQuaternion(inv), near = p.length() < 7, own = SEATS[s.seat % 4].door, q = near ? G.quaternion.clone().premultiply(inv) : null; if (!near) p.set(own[0], 0, own[1]);
      const side = s.ox || (Math.abs(p.x) > 0.4 ? p.x : own[0]); L = this.leap = { p: [p.x * side < 0 ? 0.01 * Math.sign(side) : p.x, p.y, p.z], q, side: Math.sign(side), door: hopDoor(s.seat, side), t0: Math.min(s.actT, HOP.sill - 12) }; car.mute(s.seat);
      if (this.sat !== undefined) { this.mixer.stopAllAction(); for (const l of [this.low, this.up, this.hands]) { l.on.clear(); l.id = 0; } this.rise_(); L.q = null; }
    }
    this.sat = 'hop'; this.still = false; this.limp?.restore(); this.limp?.free(); this.limp = null; this.lastY = null; this.lift = 0; this.lie.k = 0; this.dead = s.dead; this.aimW = 0; this.held = 0; this.act = 0;
    const k = clamp((s.actT - L.t0) / (HOP.sill - L.t0), 0, 1), e = k * k * (3 - 2 * k), at = hopPath(...L.p, [1.8 * L.side, 0, DOORSTEP[ID.vehicle_enter_driver].at[2] + (L.door > 1 ? HOP.rear : 0)], k);
    G.position.set(...at).applyQuaternion(C.quaternion).add(C.position); q1.setFromAxisAngle(UP, -Math.PI / 2 * L.side); G.quaternion.copy(C.quaternion).multiply(L.q ? q2.slerpQuaternions(L.q, q1, e) : q1);
    this.setLod(this.level(G.position.distanceTo(eye) / this.zoom * Q.soldiers)); const T = k < 1 ? 1.6 + (HOP.sill / 60 - 1.6) * k : t;
    const track = this.A.doors[ID.vehicle_enter_driver]; let i = 1; while (i < track.length - 1 && track[i][0] < T) i++; const [a, x] = track[i - 1], [b, y] = track[i]; car.lead(L.door, (x + (y - x) * clamp((T - a) / (b - a), 0, 1)) * Math.min(1, e * 1.6));
    const away = T >= clipOf(ID.vehicle_enter_driver).marks.gear_stow; this.items.forEach((it, j) => { if (it) { this.put(it, 'stow'); it.o.visible = !away || j === 2; } }); this.stock(s, 0, {}, away); if (!away) this.arm(s);
    for (const p of this.spine) if (p.set) { p.b.quaternion.copy(p.q); p.set = false; } this.unbend(); if (L.was) for (const [o, q] of L.was) o.quaternion.copy(q); if (L.hips) this.bones.pelvis.position.copy(L.hips);
    const id = L.side > 0 ? ID.vehicle_enter_driver : MIRROR, o = { fade: 0.22, time: T }; this.low.play(id, o); this.up.play(id, o); this.grasp(id, o, dt); this.low.blend(dt); this.up.blend(dt); this.mixer.update(dt);
    // down into his seat: from the clip to the pose he keeps, across to it if he came in by another door
    const w0 = clamp((T - 2.75) / (HOP.end / 60 - 0.06 - 2.75), 0, 1), w = w0 * w0 * (3 - 2 * w0), P = car.A.poses[s.seat], hips = this.bones.pelvis; if (w > 0) {
      L.was ??= P.bones.map(([n]) => [this.bones[n], new THREE.Quaternion()]).filter(([q]) => q); L.hips ??= new THREE.Vector3(); for (const [q, v] of L.was) v.copy(q.quaternion); L.hips.copy(hips.position);
      this.A.rootAt ??= (() => { const r = this.A.lod0; r.updateMatrixWorld(true); return r.matrixWorld.clone().invert().multiply(r.getObjectByName('pelvis').parent.matrixWorld); })();
      hips.parent.updateWorldMatrix(true, false); C.updateWorldMatrix(true, false); const seat = m1.copy(hips.parent.matrixWorld).invert().multiply(C.matrixWorld).multiply(this.A.rootAt); hips.position.lerp(v2.copy(P.pelvis).applyMatrix4(seat), w); q4.setFromRotationMatrix(seat);
      for (const [n, q] of P.bones) { const bone = this.bones[n]; if (bone) bone.quaternion.slerp(n === 'pelvis' ? q2.copy(q4).multiply(q) : q, w); }
    }
    this.drawn.follow();
  }
  // out again: as he stands
  rise_() { this.sat = undefined; this.crew = null; this.group.quaternion.identity(); if (this.pelvis) this.bones.pelvis.position.copy(this.pelvis); for (const it of this.items) if (it) it.o.visible = true; }

  // the fingers go with the arms, as far off as they can be told apart
  grasp(id, o, dt) {
    const H = this.hands; if (this.lod >= FAR) { if (H.on.size) H.clear(); return; } const fresh = !H.on.size; H.play(id, fresh ? { ...o, fade: 0 } : o); if (fresh) H.on.get(id).act.time = this.up.on.get(id)?.act.time ?? 0; H.blend(dt);
  }
  // the grappling hook's launcher: on his right thigh, or in his hand
  holster(hand = false) {
    const o = this.launcher, W = this.A.hook.kit.wearers, f = (W[`character.${this.body.name}`] || W['character.rugged_operator']).launcher, to = this.bones[hand ? 'socket_hand_r' : f.bone]; if (o.parent === to && !(o.of !== this.body.name && !hand)) return; o.of = this.body.name; to.add(o);
    if (hand) { o.position.set(0, 0, 0); o.quaternion.identity(); } else { o.position.fromArray(f.position); o.quaternion.fromArray(f.quaternion); }
  }
  // On the hook (shared/grapple.js): which clip and where in it, for the legs and for the hands. this.H: { id, t, up, ut, fade, gun, mix }
  onHook(s, dt) {
    const H = (this.H ??= { climb: 0, idle: 0, step: 0 }), X = grapple, g = s.grapT / 60, dur = (n) => this.A.clips[OWN[n] - 1].low.duration, P = s.grap; H.idle += dt; H.id = H.up = null; H.mix = null; H.gun = false; H.fade = 0.2; let hand = false;
    if (P === X.SHOOTS || P === X.WALKS) { hand = P === X.WALKS || (!s.act && s.grapT > X.T.drawn * 0.433); H.up = s.act ? null : P === X.WALKS || s.grapT > X.T.caught ? CARRY[2] : s.grapT < X.T.drawn ? OWN.draw_grapple : AIM[2]; H.ut = H.up === OWN.draw_grapple ? s.grapT / X.T.drawn : null; }
    else if (P === X.STARTS) { H.id = 'grapple_start'; H.t = s.grapT / X.T.start * dur(H.id); hand = H.t < 0.367; H.fade = 0.12; }
    else if (P === X.HANGS) {
      const c = clipOf(s.act), h = X.houseOf(this.A.physics?.map || this.map, s), side = s.vx * Math.cos(s.yaw) - s.vz * Math.sin(s.yaw), was = this.hungY ?? s.y, vy = dt > 0 ? (s.y - was) / dt : 0; H.climb = ((H.climb + vy / 0.95 * dt) % 0.8 + 0.8) % 0.8; H.vy = (H.vy || 0) + (vy - (H.vy || 0)) * (1 - Math.exp(-dt / 0.05));   // (evened out: a picture between two ticks has him standing still)

      if (c && s.weapon + c.slot >= 2) { const n = DRAW.includes(s.act) ? 'grapple_pistol_draw' : STOW.includes(s.act) ? 'grapple_pistol_stow' : 'grapple_pistol_reload'; H.id = n; H.t = clamp(secondsIn(s) / c.dur, 0, 1) * dur(n); H.fade = 0.15; H.gun = true; }
      else if (s.weapon === 2) { H.id = 'grapple_aim_r'; H.t = H.idle % 4; H.gun = true; H.fade = 0.12; const a = clamp(wrapAngle(s.aimYaw - s.yaw), -1.54, 1.52), up = clamp(s.aimPitch / 0.96, 0, 1), low = clamp(-s.aimPitch / 1.15, 0, 1), to = hookAims(a, H.left = a > (H.left ? 0.33 : 0.44)).map((w) => w * (1 - up - low)), M = (H.pose ??= [...to, up, low]), k = 1 - Math.exp(-dt / 0.08); [...to, up, low].forEach((v, i) => { M[i] += (v - M[i]) * k; }); H.mix = M; }
      else if (h?.ship) { H.id = 'rappel_hang'; H.t = H.idle % dur(H.id); H.fade = 0.4; }   // (beside a ship there is nothing for his feet)
      else if (Math.abs(side) > 0.35) { H.id = side > 0 ? 'grapple_side_l' : 'grapple_side_r'; H.step += Math.abs(side) / 1.5 * dt; H.t = H.step % dur(H.id); H.fade = 0.15; }
      else if (Math.abs(H.vy) > (H.goes ? 0.12 : 0.25)) { H.id = 'grapple_climb'; H.t = H.climb; H.fade = 0.12; } else { H.id = 'grapple_hang'; H.t = H.idle % 4; } H.goes = H.id === 'grapple_climb';
    } else { const h = X.houseOf(this.A.physics?.map || this.map, s), o = h && X.openings(h).find((q) => q.n === s.grapI), roof = !!o?.roof; H.id = roof ? 'grapple_roof' : 'grapple_window'; H.t = P === X.NEARS ? 0 : X.inClip(s, roof); H.fade = 0.3; }
    this.hungY = s.y; this.holster(hand); const fired = P > X.SHOOTS || s.grapT >= X.T.fires; this.launcher.hook.visible = !fired;
  }
  clipLength(n) { return this.A.clips[OWN[n] - 1].low.duration; }
  // s: a soldier's state (its own or a snapshot's); off: the visual correction; map: the ground
  update(s, dt, map, eye, off = null) {
    this.map = map; if (s.grap && !isDown(s) && !s.dead) this.onHook(s, dt); else if (this.H) { this.H = null; this.hungY = undefined; this.eased = 0.25; this.holster(); this.launcher.hook.visible = true; }
    if (s.swim && !s.grap && !s.ride) swims(this, s, dt); else if (this.S) { this.S = null; this.eased = 0.4; }
    this.still = false; const left = this.sat === 'wheel' || this.sat === 'hop'; this.leap = null; if (this.sat !== undefined) this.rise_();
    const c = clipOf(s.act), t = secondsIn(s), prev = clipOf(this.act), started = s.act !== this.act, B = this.bones;
    if (started && c && !c.loop && s.act && this.low.id === s.act) this.low.id = this.up.id = this.hands.id = 0;   // the same one-shot again
    // dropped in again: nothing left of how he lay. Going down, or dying as he sat: limp, from the pose on the screen (not
    // if he lay there already when we first saw him)
    let anew = left; if (this.dead && !s.dead) { if (this.limp) { this.limp.restore(); this.limp.free(); this.limp = null; } this.lie.k = 0; this.aimW = 0; anew = true; this.unstrap(); } this.dead = s.dead;
    if (started && s.act === ID.downed && this.lastY !== null && (t < 0.35 || this.flat > 0.4 || this.act === ID.downed_recover || this.act === ID.downed_wave)) { this.limp?.restore(); this.limp?.free(); this.limp = Ragdoll.start(this, s, eye); this.lie.k = 0; }
    // where: a travelling clip moves the body itself, from where the clip began; a step is eased over
    const k = c?.travel ? c.travel * Math.min(1, t / c.dur) : 0; let y = s.y;
    if (this.lastY !== null && s.grounded && !c?.travel) { const d = y - this.lastY; if (Math.abs(d) > 0.02 && Math.abs(d) < 0.45 && !stairAt(map, s.x, s.z, s.y)) this.lift += this.lastY - y; } this.lastY = s.y; this.lift = clamp(this.lift * Math.exp(-dt * 14), -0.5, 0.5); y += this.lift;
    const gx = s.x - Math.sin(s.yaw) * k + (off ? off[0] : 0), gz = s.z - Math.cos(s.yaw) * k + (off ? off[2] : 0), v = Math.hypot(s.vx, s.vz);
    // on stairs the body rides the clip's own line, and eases on and off it so the planted foot stays where it is
    const st = s.air ? { on: null, hold: null, ahead: null } : stairPlace(map, gx, gz, s.yaw, s.y), stairs = s.grounded && !s.crouch && !(c && !c.upper), on = stairs && st.on && (v > 0.12 || st.on.ramp) ? st.on : null, R = this.rise, mode = on ? 'on' : stairs && st.hold !== null ? 'hold' : '';
    // standing still on a flight: shift to the nearest place with a foot on each of two treads (0.06 or 0.56 of the cycle)
    const rest = on && v <= 0.12 ? (Math.round((on.phase - 0.06) * 2) / 2 + 0.06 - on.phase) * on.cycle : 0; this.settle = on ? this.settle + (rest - this.settle) * (1 - Math.exp(-dt * 9)) : 0;
    if (on) { on.phase += this.settle / on.cycle; on.y += on.dir * on.steep * this.settle; }
    if (mode !== R.on) { R.on = mode; R.from = R.now; R.t = 0; } R.t = Math.min(1, R.t + dt / 0.2);
    const e = R.t * R.t * (3 - 2 * R.t), to = on ? on.y - s.y : mode ? st.hold - s.y : 0; R.now = R.from + (to - R.from) * e; y += R.now;
    this.group.position.set(gx + (on ? on.ux * this.settle : 0), y + (off ? off[1] : 0), gz + (on ? on.uz * this.settle : 0)); this.group.rotation.set(0, s.yaw, 0, 'XYZ');
    // lying with the rifle: along the ground under him, taken from a little to either end and side of the hips
    const lays = s.prone && !(s.act === ID.prone_to_crouch && t > 0.35) && !(s.act === ID.crouch_to_prone && t < 0.45); this.flat = clamp((this.flat || 0) + (lays ? dt : -dt) * 2.2, 0, 1); if (this.flat > 0) { const [rise, cant] = slopes(map, s), w = this.flat * this.flat * (3 - 2 * this.flat), T = (this.tilt ??= [rise, cant]), q = 1 - Math.exp(-dt * 10); T[0] += (rise - T[0]) * q; T[1] += (cant - T[1]) * q; this.group.quaternion.multiply(q2.setFromEuler(E1.set(-Math.atan(T[0]) * w, 0, Math.atan(T[1]) * w, 'XYZ'))); } else this.tilt = null;
    const L = this.lie; if (L.k > 0) { if (isDown(s) && s.act !== ID.downed) { const q = Math.exp(-dt * 2.4); L.x *= q; L.y *= q; L.z *= q; L.yaw *= q; }   // (as he gets up on his elbow he comes to where the server has him: helping hands go there)
      if (!isDown(s)) L.k = Math.max(0, L.k - dt / 0.5); const w = L.k * L.k * (3 - 2 * L.k); this.group.position.x += L.x * w; this.group.position.y += L.y * w; this.group.position.z += L.z * w; this.group.rotation.y += L.yaw * w; }   // (where a limp body came to lie)
    if (s.grap === grapple.HANGS && this.H) { v4.set(s.ex, 0, s.ez).sub(v5.set(s.x, 0, s.z)); const f = v4.x * Math.sin(s.yaw) + v4.z * Math.cos(s.yaw); v4.x -= f * Math.sin(s.yaw); v4.z -= f * Math.cos(s.yaw); v4.y = Math.max(0.5, s.ey - s.y); this.group.quaternion.premultiply(q2.setFromUnitVectors(UP, v4.normalize())); }   // (he hangs along the rope)
    if (this.S) lean(this.group, this.S);
    const away = this.group.position.distanceTo(eye) / this.zoom * Q.soldiers; this.setLod(this.level(away));

    // ---- which clips ----
    const slung = s.weapon === 3 && classOf(s).launcher !== LOBS, lain = (id) => (slung && HEAVY[id]) || (s.weapon === 2 && LIGHT[id]) || id, tool = s.dead || s.air || this.limp ? 0 : toolOf(s); if (this.shot && ((this.shot.t += dt) >= CLIPS[this.shot.id - 1].dur || s.act || s.weapon !== 3 || (this.shot.id === FIRED[slung ? 0 : 1][1]) !== !!s.prone)) this.shot = null;
    const back = v > 0.2 && s.vx * Math.sin(s.yaw) + s.vz * Math.cos(s.yaw) < -0.1 ? -1 : 1, cut = (prev?.travel || prev?.turn) && started ? 0 : null;
    this.air = s.grounded ? 0 : (this.air || 0) + dt; const full = c && !c.upper; let low, lo = {};
    const gun = this.sidearm(s, dt);
    if (full && gun) { low = OWN[gun.id]; lo = DOWNED[gun.id].loop ? { fade: 0.15 } : { time: gun.t, fade: gun.id === 'draw_downed_light' ? 0.2 : 0.15 }; }
    else if (full && this.helped && (s.act === ID.downed_wave || (s.act === ID.downed_recover && t > ELBOW))) { low = ID.downed_recover; lo = { time: ELBOW, fade: 0.35 }; }   // (someone is at work on him: no more waving)
    else if (full) { low = lain(s.act); lo = c.loop ? {} : { time: t, fade: s.act === ID.downed_recover ? 0.4 : s.act === ID.revive_other_enter || s.act === ID.revive_other_exit ? 0.2 : s.act === ID.downed_get_up ? 0.25 : 0.14 }; }
    else if (this.air > 0.12 || (this.air && this.low.id === ID.fall)) low = ID.fall;
    else if (s.prone) {   // (all of him by one clip: his arms carry him, too)
      const turn = dt > 0 ? wrapAngle(s.yaw - (this.faced ?? s.yaw)) / dt : 0; this.turning = (this.turning || 0) + (Math.abs(turn) - (this.turning || 0)) * (1 - Math.exp(-dt * 9)); const crawls = v > 0.1 || (this.turning > 0.35 && !s.aim); low = s.aim ? ID.aim_prone_medium : crawls ? ID.prone_crawl : ID.prone_idle; if (crawls) lo.rate = v > 0.1 ? back * v / CLIPS[low - 1].ref : 0.9; lo.fade = 0.22; low = lain(low); if (this.shot) { low = this.shot.id; lo = { time: this.shot.t, fade: 0.08 }; }
    }
    else if (s.crouch) { low = v > 0.12 ? ID.crouch_walk : ID.crouch_idle; lo.rate = v > 0.12 ? back * v / CLIPS[low - 1].ref : 1; }
    else if (on && v < BRISK) {   // one tread per step, so either foot may begin: the one the walk is on
      low = on.id; if (this.low.id !== low) this.half = GAITS.has(this.low.id) && Math.abs(frac(this.low.phase() - on.phase + 0.5) - 0.5) > 0.25 ? 0.5 : 0; lo.time = frac(on.phase + this.half) * CLIPS[low - 1].dur;
    } else if (v > 0.15) {
      // which way, as he faces: ahead, or while he aims also back and aside (sim.js turns him so that one of them fits)
      const f = s.vx * Math.sin(s.yaw) + s.vz * Math.cos(s.yaw), a = s.vx * Math.cos(s.yaw) - s.vz * Math.sin(s.yaw), was = this.way, way = !s.aim ? '' : Math.abs(a) > Math.abs(f) * (was === 'l' || was === 'r' ? 0.85 : 1.15) ? (a > 0 ? 'l' : 'r') : f < 0 ? 'back' : ''; this.way = way; const fast = FAST.has(this.low.id);
      low = way ? WAYS[way][v > (fast ? 1.5 : 1.8) ? 1 : 0] : v > (this.low.id === ID.sprint ? 4.1 : 4.5) ? ID.sprint : v > (fast ? 2.1 : 2.5) ? ID.run : ID.walk; const C = CLIPS[low - 1]; lo.rate = (way ? 1 : back) * clamp(v / C.ref, 0.5, 1.7);
      if (GAITS.has(this.low.id)) {
        lo.phase = this.low.phase();
        // stairs ahead: lengthen or shorten the last strides a little, to arrive on the right part of one
        if (st.ahead !== null && back > 0 && v < BRISK) { const left = Math.max(0.05, st.ahead * Math.abs(lo.rate) / (v * C.dur)), miss = frac((STAIR_PHASE - lo.phase - left) * 2 + 0.5) / 2 - 0.25; lo.rate *= clamp(1 + miss / left, 0.7, 1.4); }
      }
    }
    else low = ID.idle;
    if (this.tie && !this.tied) this.touchdown(s, dt, v); this.tied = false; const T = this.tie; if (T && !full) { low = OWN[T.id]; lo = { time: T.t, fade: T.id === 'rappel_stop' || T.id === 'rappel_land' ? 0.1 : 0.25 }; } if (this.eased > 0) { this.eased -= dt; lo.fade = 0.3; }   // (on a rope, or just off it)
    const J = this.jump || this.landing(s, dt, v); if (J) { low = OWN[J.id]; lo = { time: J.t, fade: J.fade }; }
    let up = low, uo = { ...lo }; if (on && low === on.id && v <= 0.12) { up = ID.idle; uo = {}; }
    if (c?.turn && s.aim && AIM[s.weapon]) { up = AIM[s.weapon === 3 && !slung ? 1 : s.weapon]; uo = {}; }
    else if (tosses(s.act) && c.upper) { up = s.crouch ? (s.weapon === 1 || s.weapon === 3 ? OWN.throw_pack_crouch_medium : OWN.throw_pack_crouch_light) : s.weapon === 1 || s.weapon === 3 ? s.act : OWN.throw_pack_light; uo = { time: t }; }   // (with his hands empty, as with the pistol)
    else if (fromThigh(s.act)) { const n = this.thighNow(s); up = ID[n] || OWN[n]; uo = { time: t, fade: 0.15 }; }
    else if (c?.upper) { up = s.act; uo = c.loop ? {} : { time: t }; if (shells(s.act) && shells(this.act)) uo.fade = 0.04; }
    else if (tool && !full && !s.prone && low !== ID.fall) { up = this.mends(s, tool, dt); uo = { fade: 0.22 }; }
    else if (!full && !s.prone && AIM[s.weapon] && low !== ID.fall) { up = (s.aim ? AIM : CARRY)[s.weapon === 3 && !slung ? 1 : s.weapon]; uo = {}; if (this.shot) { up = this.shot.id; uo = { time: this.shot.t, fade: 0.08 }; } }
    const X = this.H; if (X && !full) { if (X.id) { low = up = OWN[X.id]; lo = { time: X.t, fade: X.fade }; uo = { ...lo }; } else if (X.up) { up = X.up; uo = X.ut === null ? {} : { time: X.ut }; } }   // (on the grappling hook)
    if (this.S && !full) { low = up = OWN[this.S.id]; lo = { time: this.S.t, fade: this.S.fade }; uo = { ...lo }; }
    if (cut !== null || this.limp || anew) lo.fade = uo.fade = cut ?? 0;   // (from limp, the ragdoll does the easing)
    if (started && !c?.hold && (this.act === ID.downed_wave || this.act === ID.downed_recover) && !isDown(s) && s.act !== ID.downed_get_up && !this.limp) this.gets = 0.45; if (started && this.act === ID.downed_get_up) this.gets = 0.4; if (this.gets > 0) { this.gets -= dt; lo.fade = uo.fade = 0.4; }   // (on his feet from the ground: not in a jump, whatever he does next)
    this.low.play(low, lo); this.up.play(up, uo); this.grasp(up, uo, dt); if (gun) this.spread(s); else if (X?.mix) { const list = HOOK_AIMS.map((n, i) => [OWN[n], X.mix[i + 1]]); for (const y of [this.low, this.up]) if (y.on.has(OWN.grapple_aim_r)) y.share(OWN.grapple_aim_r, Math.max(0, X.mix[0]), list); } else if (this.low.split && this.low.split.id === OWN.grapple_aim_r && !this.low.on.has(OWN.grapple_aim_r)) { this.low.alone(); this.up.alone(); } if (J?.with) for (const l of [this.low, this.up, this.hands]) if (l.on.has(low)) l.share(low, 1 - J.with.reduce((a, q) => a + q[1], 0), J.with.map(([n, w]) => [OWN[n], w])); this.low.blend(dt); this.up.blend(dt);
    if (this.hitN === null) this.hitN = s.hitN; if (s.hitN !== this.hitN) { this.hitN = s.hitN; const id = hitClip(s.hit); if (id) { const a = this.mixer.clipAction(this.A.clips[id - 1].add, undefined, THREE.AdditiveAnimationBlendMode); a.setLoop(THREE.LoopOnce, 1); a.reset().play(); } }
    if (this.A.rustle && !started && (s.act === ID.revive_other_enter || s.act === ID.revive_other_loop)) { const m = s.act === ID.revive_other_enter ? KNEE : 0.5 + Math.floor(t / 0.8) * 0.8; if (t >= m && this.heard < m) this.A.rustle(s, s.act === ID.revive_other_enter); this.heard = t; } else if (this.A.rustle && !started && s.act === ID.downed_get_up) { for (const m of UPS) if (t >= m && this.heard < m) this.A.rustle(s, false); this.heard = t; } else this.heard = t;   // (a knee on the ground, hands at work; a hand and a knee as he gets up)
    this.began = started; this.act = s.act; this.faced = s.yaw;
    if (this.A.rustle && s.prone) { const down = s.act === ID.crouch_to_prone && t >= 1.06, half = low === ID.prone_crawl || low === ID.prone_crawl_heavy ? Math.floor(this.low.phase() * 2) : -1; if ((down && !this.landed) || (half >= 0 && half !== this.elbow)) this.A.rustle(s, down); this.landed = down; this.elbow = half; }   // (his chest on the ground, an elbow at a time)

    for (const p of this.spine) if (p.set) { p.b.quaternion.copy(p.q); p.set = false; }   // (the mixer writes only what changed: take last frame's twist out first)
    if (this.armed) { for (let i = this.armed.length - 1; i >= 0; i--) this.armed[i].b.quaternion.copy(this.armed[i].q); this.armed = null; } this.unbend(); if (this.legs) for (const { b, q } of this.legs) b.quaternion.copy(q); this.legs = null; this.limp?.restore(); this.mixer.update(dt); if (this.limp) { this.aimW = 0; if (!this.limp.apply(s, dt, map, s.act === ID.downed)) this.limp = null; }
    this.upright((LEVEL.has(up) || (this.tie?.gun && up !== low)) && !full && !s.prone && !this.limp ? up : 0, dt); this.steer(s, tool, dt); this.carry(s, t, dt); if (!this.H?.id && !this.S) this.point(s.grap ? { ...s, aim: s.grapT > grapple.T.drawn && s.grap === grapple.SHOOTS, weapon: 2 } : s, dt); this.toSpot(s, t, map); this.inHand(s, tool, t); this.recon(s, dt, tool); this.arms(s); this.lastStand(s, dt); this.carried.step(dt, this.group); this.climb(on && v >= BRISK && !full ? on : null, dt); if (this.harness) this.pack(s, away); if (this.touch) this.under(s, this.touch.hung ? { flare: 1 } : null); if (!this.limp && !s.air && !s.prone && !this.S && this.lod < 3 && this.A.step) this.feet(s, dt, map); this.drawn.follow();
    const F = this.posed; F.x = s.x; F.y = s.y; F.z = s.z; F.held = !!(c?.travel || this.touch || this.limp || L.k > 0 || mode);
  }
  // ---- poses made here (poses.js), over whatever clip plays ----
  unbend() { if (this.bent) for (const { b, q } of this.bent) b.quaternion.copy(q); this.bent = null; }
  // want: { pose: how much }; each eases to what is wanted
  bend(want, frame, dt, quick = 7) { const M = (this.mixed ??= new Map()), k = 1 - Math.exp(-dt * quick); for (const n in want) if (!M.has(n)) M.set(n, 0); for (const [n, w] of M) { const to = want[n] || 0, v = w + (to - w) * k; if (v < 0.004 && !to) M.delete(n); else M.set(n, v); } if (!M.size || this.lod > 2) return; this.group.updateMatrixWorld(true); pose(this.bones, [...M], frame, 1, (this.bent ??= [])); }
  // the binoculars and the flare gun: in his hands, wherever they are
  recon(s, dt, tool) {
    if (tool) { if (this.glass) this.glass.visible = this.gun.visible = false; if (this.mixed?.size) this.bend({}, q3.setFromEuler(E1.set(0, s.yaw, 0, 'YXZ')), dt, 11); return; }
    const on = s.weapon === RECON && !s.dead && s.act !== ID.downed && !this.limp && !s.air, f = on && s.flare > 0; if (!on && !this.glass?.visible && !this.mixed?.size) return; if (!this.glass) { this.glass = glasses(); this.gun = flareGun(); this.group.add(this.glass, this.gun); } this.glass.visible = on; this.gun.visible = !!f; if (s.air) return;
    q3.setFromEuler(E1.set(-s.aimPitch * (s.aim || f ? 1 : 0.2), s.aim || f ? s.aimYaw : s.yaw, 0, 'YXZ')); this.bend(on ? (f ? { flare: 1 } : s.aim ? { glass: 1 } : { low: 1 }) : {}, q3, dt, 11); if (!on) return; this.group.updateMatrixWorld(true); const B = this.bones, up = this.mixed?.get('glass') || 0;
    B.middle_01_l.getWorldPosition(v2); B.middle_01_r.getWorldPosition(v3); if (f) { B.spine_03.getWorldPosition(v2); v2.add(v4.set(0, -0.03, 0.2).applyQuaternion(this.group.quaternion)); } else v2.lerp(v3, 0.5); if (up > 0.02) { B.head.getWorldPosition(v4); v4.add(v5.set(0, 0.075, 0.17).applyQuaternion(q3)); v2.lerp(v4, up); }
    const place = (o, p, q) => { o.position.copy(this.group.worldToLocal(p)); o.quaternion.copy(this.group.quaternion).invert().multiply(q); }; if (f) { B.hand_r.getWorldPosition(v4); v3.sub(v4).multiplyScalar(0.9).add(v4); q4.setFromAxisAngle(v5.set(1, 0, 0), -0.6); place(this.gun, v3, q4.premultiply(q3)); q3.copy(this.group.quaternion); } place(this.glass, v2, q3);
  }
  // Not on the ground: in the plane (plane: its PlaneView), falling, or under a parachute, which hangs from this.hang.
  // kick: how far the jumpmaster's leg is out
  aloft(s, dt, map, eye, off, plane, kick = 0) {
    const ride = s.air === 1 || !!s.hold, hung = s.hang > 0 && dangles(s) && (s.weapon || s.act), q = Object.assign({}, s, hung ? { dead: false, crouch: false, prone: false, grounded: true, vx: 0, vz: 0 } : { act: 0, actT: 0, dead: false, aim: false, crouch: false, prone: false, grounded: ride, ...(s.hang > 0 && { vx: 0, vz: 0 }), weapon: 0, next: 0, flare: 0 });
    const let_ = this.tie && s.air === 2; if (ride) this.fly = null; if (ride && s.hang > 0) this.onLine(s, dt, map, plane.c, hung); else this.tie = null; this.tied = !!this.tie; this.touch = null; this.jump = ride ? null : this.jumps(s, dt, map, let_); this.strap(s.air ? (s.air === 3 && this.fly.open >= this.A.jumped.parachute_open.marks.pilot_out ? 2 : 1) : 0);
    this.update(q, dt, map, eye, off); this.jump = null; this.dead = false; if (ride) this.lift = 0; const G = this.group;   // (what carries him up or down is no step to ease over: the view would trail behind him)
    if (this.glass) this.glass.visible = this.gun.visible = false;
    if (ride) { this.hang = null; this.fly = null; if (this.tie) plane.tie(G, s, this.tie); else plane?.hold(G, s.ox, s.oz, s.yaw); this.bend(kick ? { kick } : {}, G.quaternion, dt, 30); return; }
    // Turned about the middle of his body as he falls, about where he hangs under the parachute. The clips are flat on the air, head first or upright of themselves
    const F = this.fly, high = s.air === 2 ? 1 : 1.62; G.quaternion.setFromEuler(E1.set(F.up, s.yaw, -F.side, 'YXZ')); v4.set(0, high, 0).applyQuaternion(G.quaternion); G.position.set(s.x + (off?.[0] || 0) - v4.x, s.y + high + (off?.[1] || 0) - v4.y, s.z + (off?.[2] || 0) - v4.z);
    this.bend(s.dead ? { limp: 1 } : {}, s.air === 2 ? q4.copy(G.quaternion).multiply(q2.setFromAxisAngle(v5.set(1, 0, 0), 1.4)) : G.quaternion, dt, 5); this.under(s, s.air === 3 && this.strapped === 2 ? F.shapes : null);
  }
  // Falling or under the parachute: how he moves, from where he was (velocities aren't told of the others), and which clip that asks for:
  // { id, t: seconds in it, fade, with: clips that go in step with it, and how much of each }. let_: he has just let go of the rope
  jumps(s, dt, map, let_) {
    const A = this.A.jumped, F = (this.fly ??= { x: s.x, y: s.y, z: s.z, yaw: s.yaw, vx: s.vx || 0, vz: s.vz || 0, vy: -4, turn: 0, side: 0, up: 0, t: 0, dive: 0, acc: 0, open: s.air === 3 ? A.parachute_open.dur : 0, flare: 0, let: let_ ? A.rappel_let_go.marks.hands_off - 0.08 : 0, shapes: {} }), k = 1 - Math.exp(-dt * 6); F.t += dt;
    if (dt > 0) { const lx = (s.x - F.x) / dt, ly = (s.y - F.y) / dt, lz = (s.z - F.z) / dt; if (Math.hypot(lx, ly, lz) < 160) { F.vx += (lx - F.vx) * k; F.vy += (ly - F.vy) * k; F.vz += (lz - F.vz) * k; } F.turn += (wrapAngle(s.yaw - F.yaw) / dt / 1.14 - F.turn) * k; } F.x = s.x; F.y = s.y; F.z = s.z; F.yaw = s.yaw;
    const sn = Math.sin(s.yaw), cs = Math.cos(s.yaw), side = F.vx * cs - F.vz * sn, ahead = F.vx * sn + F.vz * cs, odd = (s.id || 1) * 1.7, to = (n, v, r) => { F[n] += (v - F[n]) * (1 - Math.exp(-dt * r)); }; this.down = -F.vy;
    if (s.air === 2) {
      F.open = 0; const v = -F.vy; if (dt > 0) to('acc', (v - (F.was ?? v)) / dt, 4); F.was = v; const most = v / Math.sqrt(Math.max(0.05, 1 - clamp(F.acc / 9.81, 0, 0.95))), sure = clamp((v - 24) / 12, 0, 1);   // (how fast he would end up falling, from how he speeds up: 48 m/s flat, 74 head first, as in shared/sky.js)
      to('dive', s.dead ? 0 : clamp((most - 53) / 14, 0, 1) * sure, 3); to('up', s.dead ? 0.5 + Math.sin(F.t * 1.9 + odd) * 0.5 : Math.sin(F.t * 2.3 + odd) * 0.035, 3.2); to('side', -clamp(-side * 0.035 - F.turn * 0.3, -0.7, 0.7) + (s.dead ? Math.sin(F.t * 1.3) : Math.sin(F.t * 1.7 + odd) * 0.03), 6);
      if (F.let) { F.let += dt; if (F.let < A.rappel_let_go.dur - 0.3) return { id: 'rappel_let_go', t: F.let, fade: 0.12 }; F.let = 0; } return { id: 'skydive_idle', t: (F.t + odd) % A.skydive_idle.dur, fade: 0.4, with: F.dive > 0.01 ? [['skydive_dive', F.dive]] : null };
    }
    // the ground is near: he brakes, so that his feet are down as the clip ends
    const O = A.parachute_open, L = A.parachute_flare, h = above(map, s), was = F.open; F.open += dt; if (s.dead || h > 7) F.flare = 0; else if (F.flare || (h < Math.max(1, -F.vy) * 0.95 && F.open > O.marks.canopy_full)) F.flare += dt; const calm = 1 - clamp(F.flare / 0.6, 0, 1);
    if (was < O.marks.lines_taut && F.open >= O.marks.lines_taut) this.jolted = true;   // (main.js shakes the view by it)
    to('up', (0.02 + ahead * 0.006) * calm, 7); to('side', clamp(F.turn, -1, 1) * 0.36 * calm, 3); const p = Math.min(1, Math.abs(F.turn)), way = F.turn > 0 ? 'l' : 'r';
    if (F.flare) { F.shapes = shapesOf(L, F.flare); return { id: 'parachute_flare', t: Math.min(F.flare, L.dur - 0.01), fade: 0.15 }; }
    if (F.open < O.dur && !(F.open > O.marks.canopy_full && p > 0.25) && !F.steers) { F.shapes = shapesOf(O, F.open); return { id: 'parachute_open', t: F.open, fade: 0.15 }; }
    F.steers = true; F.shapes = { [`turn_${way}`]: p, [`bow_${way}`]: 4 * p * (1 - p) }; return { id: 'parachute_idle', t: F.t % A.parachute_idle.dur, fade: 0.35, with: p > 0.01 ? [[`parachute_turn_${way}`, p]] : null };
  }
  // On the ground again: he finishes the landing, unless he has something better to do. The canopy goes at once then, and the harness soon after
  landing(s, dt, v) {
    if (this.fly) { const F = this.fly; this.fly = null; if (F.open && !s.dead && !isDown(s)) this.touch = { t: 0, hung: true, v, shots: s.shots }; else { this.hang = null; if (!s.dead) this.unstrap(); } }
    const T = this.touch, L = this.A.jumped.parachute_land; if (!T) return null; T.t += dt;
    if (!T.free && (isDown(s) || s.dead || s.crouch || s.prone || s.ride || s.grap || s.aim || !s.grounded || s.shots !== T.shots || (s.act && s.act !== ID.land) || (v > 0.6 && (v > T.v + 0.03 || T.t > 0.7)) || T.t >= L.dur - 0.05)) { T.free = true; this.slung = false; this.eased = 0.3; } T.v = Math.min(T.v, v);
    if (T.t >= L.marks.canopy_release || T.free) T.hung = false; if (T.t >= L.marks.harness_off && !s.dead) this.strap(0); if (T.free && !this.strapped) this.touch = null; return T.free ? null : { id: 'parachute_land', t: T.t, fade: 0.1 };
  }
  // The harness: 0 none, 1 with the canopy in its pack, 2 with an empty pack. With it on, his gun lies across his chest, and what would stick through it is not seen
  strap(on) {
    const A = this.A.chutes; if (!A?.wearers[this.body.name]) on = 0; if (!on) { this.strapped = 0; this.slung = false; if (this.harness) this.harness.mesh.visible = false; return; }
    if (this.harness?.name !== this.body.name || this.harness.side !== this.side) { this.harness?.free(); this.harness = new Harness(A, this.body.name, this.side, this.bones, this.root, this.shade.boundingSphere); } if (!this.strapped) this.slung = true; this.strapped = on;
  }
  unstrap() { this.strap(0); this.touch = this.jump = this.fly = this.hang = null; }
  pack(s, away) { this.harness.show(!!this.strapped, this.strapped === 1, away, this.zoom); }
  // where the canopy is fixed, and how it stands: with him as he swings, never with his back. shapes: null: it isn't out
  under(s, shapes) {
    if (!shapes || !this.harness) { this.hang = null; return; } const { W } = this.harness, G = this.group; G.updateMatrixWorld(true); const h = (this.hang ??= { at: new THREE.Vector3(), q: new THREE.Quaternion() });
    h.at.copy(W.at).applyMatrix4(this.bones[W.bone].matrixWorld); h.q.copy(G.quaternion); h.id = s.id; h.team = s.team; h.yaw = s.yaw; h.shapes = shapes;
  }
  // On a rope: which clip, and where in it, by how far down he is. Everybody works it out for himself, so nothing of it is sent.
  // this.tie: { id, t: seconds in it, k: how far his gun is up, turn: how far he has turned from the helicopter to where he looks }
  onLine(s, dt, map, c, gun) {
    const G = (this.tie ??= { id: 'rappel_hook', t: 0, k: 0, turn: 0, yaw: this.group.rotation.y }), A = this.A.roped, go = (id, t = 0) => { if (G.id !== id) { G.id = id; G.t = t; } else G.t += dt; }; G.gun = gun; G.k = clamp(G.k + (gun ? dt : -dt) / 0.3, 0, 1); G.turn = clamp(G.turn + (dangles(s) ? dt : -dt) / 0.6, 0, 1);
    if (hooks(s)) { G.id = 'rappel_hook'; const at = s.hang / HOOK * SWUNG; G.t = Math.min(SWUNG - 0.01, G.t + dt * SWUNG / HOOKS); if (Math.abs(at - G.t) > 0.25) G.t = at; return; }
    // the landing begins so that his feet are down as the clip has them (slide in shared/transport.js brakes: from 0.55 m on at 2.2 m/s)
    const left = END - s.hang, gap = ropeGap(map, c, s), eta = gap > 0.55 ? Math.log(gap / 0.55) / 4 + 0.25 : Math.max(0, gap) / 2.2, down = A.rappel_land.marks.foot_l_down;
    if (gun) go('rappel_aim'); else if (dangles(s) || (left < 0.5 && gap > left + 0.3)) go(G.id === 'rappel_hang' || G.id === 'rappel_aim' || (G.id === 'rappel_stop' && G.t >= A.rappel_stop.dur - dt) ? 'rappel_hang' : 'rappel_stop'); else if (eta < down) { G.id = 'rappel_land'; G.t = down - eta; } else go('rappel_slide');
    if (/_(slide|hang|aim)$/.test(G.id)) G.t %= A[G.id].dur;
  }
  // off it: he finishes the landing, unless he has something better to do
  touchdown(s, dt, v) {
    const G = this.tie, L = this.A.roped.rappel_land; if (G.id !== 'rappel_land') { if (G.gun || G.id === 'rappel_hang' || G.id === 'rappel_stop' || !s.grounded) { this.tie = null; this.eased = 0.3; return; } G.id = 'rappel_land'; G.t = L.marks.foot_l_down; }
    G.t += dt; G.gun = false; G.k = 0; if (!s.grounded || isDown(s) || s.dead || s.crouch || s.prone || s.ride || s.aim || v > 0.6 || G.t >= L.dur - 0.05) { this.tie = null; this.eased = 0.3; }
  }
  // where each foot comes down: tells the world once a step (a print, a sound)
  // Running on stairs: the clip runs on the flat, so each leg is bent until its foot is as high over the tread below it as
  // the clip has it over the ground. A foot in the air follows the slope instead, or it would jump at every edge
  climb(on, dt) {
    const w = (this.treads = clamp((this.treads || 0) + (on ? dt : -dt) / 0.12, 0, 1)); if (on) this.flight = on; if (!w || this.lod > 2 || this.limp) return; const F = this.flight, G = this.group, B = this.bones; G.updateMatrixWorld(true); this.legs = [];
    for (const q of ['l', 'r']) {
      const T = B[`thigh_${q}`], C = B[`calf_${q}`], A = B[`foot_${q}`]; if (!T || !C || !A) return; for (const b of [T, C, A]) this.legs.push({ b, q: b.quaternion.clone() });
      const h = T.getWorldPosition(v2), k = C.getWorldPosition(v3), a = A.getWorldPosition(v4), on_ = A.getWorldQuaternion(q4), high = a.y - G.position.y, along = (a.x - G.position.x) * F.fx + (a.z - G.position.z) * F.fz, d = F.d + along, line = F.floor + F.dir * F.rise * clamp(d / F.going + 0.5, 0, F.n), tread = Math.max(treadAt(F, d + 0.1), treadAt(F, d - 0.04)), up = clamp((high - 0.12) / 0.14, 0, 1);
      const to = v5.copy(a); to.y += ((tread + (Math.max(line + 0.05, tread) - tread) * up * up * (3 - 2 * up)) - G.position.y) * w; const l1 = h.distanceTo(k), l2 = k.distanceTo(a), l = clamp(h.distanceTo(to), 0.25, (l1 + l2) * 0.995);
      // the knee: as far bent as the distance asks, to the side it is bent already; then the whole leg turned to the foot
      const bent = (r) => Math.acos(clamp((l1 * l1 + l2 * l2 - r * r) / (2 * l1 * l2), -1, 1)), axis = K1.copy(h).sub(k).cross(K2.copy(a).sub(k)); if (axis.lengthSq() < 1e-7) axis.set(Math.cos(G.rotation.y), 0, -Math.sin(G.rotation.y)); axis.normalize();
      turnBy(C, q3.setFromAxisAngle(axis, bent(l) - bent(h.distanceTo(a)))); A.getWorldPosition(a); turnBy(T, q3.setFromUnitVectors(K1.copy(a).sub(h).normalize(), K2.copy(to).sub(h).normalize()));
      A.parent.updateWorldMatrix(true, false); A.quaternion.copy(A.parent.getWorldQuaternion(q3).invert().multiply(on_)); A.updateMatrixWorld(true);   // (the sole as flat as it was)
    }
  }
  feet(s, dt, map) {
    this.sole ??= ['l', 'r'].map((q) => ({ b: this.bones[`foot_${q}`], t: this.bones[`ball_${q}`] || this.bones[`toe_${q}`], x: 0, y: 0, z: 0, down: true, side: q === 'l' ? -1 : 1 }));
    for (const f of this.sole) {
      if (!f.b) return; f.b.getWorldPosition(v2); const v = dt > 0 ? Math.hypot(v2.x - f.x, v2.z - f.z) / dt : 9, high = v2.y - (map.houses ? groundAt(map, v2.x, v2.z, s.y) : heightAt(map, v2.x, v2.z)), moved = f.px === undefined || Math.hypot(v2.x - f.px, v2.z - f.pz) > 0.12; f.x = v2.x; f.z = v2.z;
      const on = s.grounded && high < 0.17 && v < Math.max(0.5, Math.hypot(s.vx, s.vz) * 0.35); if (on && !f.down && moved) { f.px = v2.x; f.pz = v2.z; let dir = this.group.rotation.y; if (f.t) { f.t.getWorldPosition(v3); if (Math.hypot(v3.x - v2.x, v3.z - v2.z) > 0.03) dir = Math.atan2(v3.x - v2.x, v3.z - v2.z); } this.A.step(v2.x + Math.sin(dir) * 0.07, v2.z + Math.cos(dir) * 0.07, dir, f.side, Math.hypot(s.vx, s.vz), s); } f.down = on || (f.down && high < 0.2);
    }
  }
  // The rocket launcher on the shoulder, and the class tools: their clips give only the upper body, and the hips below lean as the legs' clip has them (idle by
  // 15 degrees), which would tip the tube up. The spine takes that lean out again, so chest, shoulder and tube lie as they were made.
  upright(id, dt) {
    const on = id > 0; if (on) this.madeOn = this.A.hips[id]; this.uprightW = clamp((this.uprightW || 0) + (on ? dt : -dt) / 0.25, 0, 1); const p = this.bones.pelvis, made = this.madeOn; if (!this.uprightW || !p || !made || (!on && this.limp)) return;
    const yaw = this.group.rotation.y, w = this.uprightW; p.parent.updateWorldMatrix(true, false); p.parent.getWorldQuaternion(q1); q2.copy(q1).multiply(p.quaternion).multiply(q3.copy(made).invert()).multiply(q1.invert());
    const lean = Math.asin(clamp(v3.set(Math.sin(yaw), 0, Math.cos(yaw)).applyQuaternion(q2).y, -1, 1)); this.keep();
    this.twist(v2.set(-Math.cos(yaw), 0, Math.sin(yaw)), -lean * w * w * (3 - 2 * w));
  }
  keep() { for (const p of this.spine) if (!p.set) { p.q.copy(p.b.quaternion); p.set = true; } }   // (as the clips left it, to be put back before the next picture)
  // What the repair tool plays: at work as long as strokes come (`shots`), held up a moment longer, then carried low
  mends(s, tool, dt) {
    if (tool !== REPAIRS) return HOLD[tool]; if (s.shots !== this.strokes) { if (this.strokes !== undefined) this.works = 1; this.strokes = s.shots; } else this.works = Math.max(0, (this.works || 0) - dt); return this.works > 0.65 ? ID.use_repair : this.works > 0 ? ID.aim_repair : ID.ready_repair;
  }
  // at work, and putting a charge in its place, he bends to where he looks
  steer(s, tool, dt) {
    const on = tool && ((tool === REPAIRS && this.works > 0) || s.act === ID.stick_charge_wall), w = (this.steerW = clamp((this.steerW || 0) + (on ? dt : -dt) / 0.2, 0, 1)); if (!w || this.limp || s.prone || isDown(s)) return; const e = w * w * (3 - 2 * w);
    this.keep(); this.twist(UP, clamp(wrapAngle(s.aimYaw - s.yaw), -0.6, 0.6) * e); this.twist(v2.set(-Math.cos(s.aimYaw), 0, Math.sin(s.aimYaw)), clamp(s.aimPitch, -0.7, 0.8) * 0.75 * e);
  }
  // the hand goes to where the charge will be, as far as the arm reaches, and comes back once it hangs there
  toSpot(s, t, map) {
    if (!sticks(s.act)) { this.spot = null; return; } if (this.lod > 2 || this.limp) return; const T = clipOf(s.act).marks.charge_stick;
    if (t < T || !this.spot) this.spot = chargeOf(map, s, gadgetOf(s)) || this.spot; const q = this.spot, a = clamp((t - T * 0.25) / (T * 0.7), 0, 1), b = clamp((t - T - 0.12) / 0.6, 0, 1), w = a * a * (3 - 2 * a) * (1 - b * b * (3 - 2 * b)); if (!q || w <= 0.01) return;
    this.group.updateMatrixWorld(true); const palm = this.bones.socket_hand_r.getWorldPosition(new THREE.Vector3()), to = new THREE.Vector3(q.x + q.nx * 0.12, q.y + q.ny * 0.12, q.z + q.nz * 0.12).sub(this.moved); this.reach('r', palm.lerp(to, w));
  }
  thighNow(s) { return thighClip(s.act, { [REPAIRS]: 'repair', [BOMB]: 'bomb' }[this.carried.of.tool] || 'breach', s.crouch); }
  // Taking it from his thigh or putting it back: which hand has it at t (null: it hangs in its place), and it is put there. On the way it grows
  // from the size it hangs in to its own, or shrinks to it
  pass(s, t) {
    const M = clipOf(s.act).marks, out = s.act === THIGH_DRAW, a = M.attach_hand_l, b = out ? M.attach_hand : M.attach_stow, at = t < a ? (out ? null : 'right') : t < b ? 'left' : out ? 'right' : null, kind = this.carried.of.tool, o = this.tools[kind], T = this.A.tools[kind]; if (!o || !at) return at;
    if (at === 'right') { this.toRight(kind); return at; } const H = this.A.passed[this.thighNow(s)], small = this.carried.next?.getWorldScale(v2).x || 1, k = clamp((t - a) / (b - a), 0, 1), e = k * k * (3 - 2 * k);
    if (o.parent !== this.bones.socket_hand_l) this.bones.socket_hand_l.add(o); this.inLeft = kind; o.position.copy(H.p); o.quaternion.copy(H.q); o.scale.setScalar(lerp(small, 1, out ? e : 1 - e)); return at;
  }
  toRight(kind) { if (this.inLeft !== kind) return; this.inLeft = 0; const o = this.tools[kind], T = this.A.tools[kind]; this.over = undefined; if (!o) return; this.bones[T.socket].add(o); T.inHand.decompose(o.position, o.quaternion, o.scale); }
  // the tool itself; a charge leaves his hand at the clip's mark and is drawn by charges.js from there
  inHand(s, tool, t) {
    const c = clipOf(s.act), gone = sticks(s.act) && t >= c.marks.charge_stick, C = this.carried, own = this.tools[C.of.tool], had = !!own?.visible, way = fromThigh(s.act) && !this.limp && !s.dead, hand = way ? this.pass(s, t) : null; if (!way) this.toRight(C.of.tool); for (const k in this.tools) this.tools[k].visible = way ? +k === C.of.tool && !!hand : +k === tool && !gone && !(tool > DETONATOR && s.laid >= CHARGES[tool - 3].has && !sticks(s.act));
    // (the movement to the ground is made for the bomb: the pack would come down on its face, so he turns it over on the way)
    if (tool === 5 && this.tools[5]) { const o = this.tools[5], T = this.A.tools[5], k = s.act === ID.stick_charge_ground ? clamp((t - 0.15) / 0.55, 0, 1) : 0; if (k !== this.over) { this.over = k; m1.copy(T.inHand); if (k) { T.hand ??= T.inHand.clone().invert(); v2.setFromMatrixPosition(T.hand); m1.multiply(m2.makeTranslation(v2.x, v2.y, v2.z)).multiply(m2.makeRotationZ(Math.PI * k * k * (3 - 2 * k))).multiply(m2.makeTranslation(-v2.x, -v2.y, -v2.z)); } m1.decompose(o.position, o.quaternion, o.scale); } }
    if (gone && !this.placed && this.tools[tool]) { const o = this.tools[tool]; this.group.updateMatrixWorld(true); const m = o.matrixWorld.clone(); m.elements[12] += this.moved.x; m.elements[13] += this.moved.y; m.elements[14] += this.moved.z; letGo.push({ m, at: performance.now() }); if (letGo.length > 8) letGo.shift(); } this.placed = gone;
    // between his thigh and his hand: what no clip takes goes over by itself, quickly
    if (own && own.visible !== had) { const on = own.visible, leg = C.next; this.stock(s, t, c?.marks); if (this.wasOut !== undefined && this.lod < 3 && !gone && leg && (on || leg.visible)) { this.group.updateMatrixWorld(true); if (on) C.come(own, leg.matrixWorld, this.group, way ? 0.1 : 0.22); else C.come(leg, own.matrixWorld, this.group, way ? 0.1 : 0.22); } } this.wasOut = own?.visible;
  }
  // the nozzle of the repair tool in the world, or null
  nozzle(v) { const o = this.tools?.[REPAIRS]; return o?.visible ? o.getObjectByName('muzzle').getWorldPosition(v).add(this.moved) : null; }
  // Aiming: the spine turns until the weapon points where the player looks, whatever the legs are doing.
  point(s, dt) {
    this.aimW = clamp(this.aimW + (s.aim ? dt / 0.09 : -dt / 0.2), 0, 1); this.held = s.weapon; this.lastAim = s.aimYaw; if (isDown(s)) this.aimW = 0; const push = (this.push = (this.push || 0) * Math.exp(-dt * 20)); const it = this.items[s.weapon]; if (this.aimW <= 0 || !it?.muzzle || it.at !== 'hand') return;
    this.keep();
    it.o.updateWorldMatrix(true, false); const m = it.muzzle.position; it.o.position.copy(m).multiplyScalar(-0.05 * push); barrelAxis(it, v3);
    const e = this.aimW * (3 - 2 * this.aimW) * this.aimW, yaw = wrapAngle(s.aimYaw - Math.atan2(v3.x, v3.z)) * e, pitch = (s.aimPitch + push * 0.022 - Math.asin(clamp(v3.y, -1, 1))) * e;
    this.twist(UP, clamp(yaw, -2.2, 2.2)); this.twist(v2.set(-Math.cos(s.aimYaw), 0, Math.sin(s.aimYaw)), clamp(pitch, s.prone ? -0.17 : -1.2, 1.2));
  }
  // Sitting shot down with the pistol: which of its clips (DOWNED) he is in, and since when. Nothing is sent for it: it is out when he has
  // weapon 2, and when he can't aim though it points his way he is loading. (ready: he has aimed since it came up)
  sidearm(s, dt) {
    let D = this.gunD || null; const next = (id, t = 0) => (D = { id, t, still: 0, ready: false }); if (D) D.t += dt * (DOWNED[D.id].rate || 1);
    if (!sits(s)) D = null;
    else if (armed(s)) {
      if (!D) next(s.aim ? 'aim_downed_light' : 'draw_downed_light'); else if (D.id === 'stow_downed_light') next(D.t < DOWNED[D.id].marks.attach_stow ? 'aim_downed_light' : 'draw_downed_light');
      else if (D.id !== 'aim_downed_light') { if (D.t >= DOWNED[D.id].dur) next('aim_downed_light'); }
      else if (s.aim) { D.ready = true; D.still = 0; } else if (D.ready && Math.abs(wrapAngle(s.aimYaw - s.yaw)) < SWING - 0.06) { D.still += dt; if (D.still > 0.07) next('reload_downed_light', D.still); } else D.still = 0;
    } else if (D && D.id !== 'stow_downed_light') { if (D.id === 'draw_downed_light' && D.t < DOWNED[D.id].marks.attach_hand) D = null; else next('stow_downed_light'); } else if (D && D.t >= DOWNED[D.id].dur) D = null;
    return (this.gunD = D);
  }
  // the five ways of aiming, shared out by where he looks
  spread(s) {
    const n = OWN.aim_downed_light, off = clamp(wrapAngle(s.aimYaw - s.yaw) / (Math.PI / 4), -1, 1), up = s.aimPitch > 0 ? Math.min(1, s.aimPitch / 0.698) : Math.max(-1, s.aimPitch / 0.209), a = Math.abs(off), b = Math.abs(up), all = Math.max(1, a + b);
    const list = [[OWN.aim_downed_light_l, Math.max(0, off) / all], [OWN.aim_downed_light_r, Math.max(0, -off) / all], [OWN.aim_downed_light_up, Math.max(0, up) / all], [OWN.aim_downed_light_down, Math.max(0, -up) / all]]; for (const l of [this.low, this.up]) if (l.on.has(n)) l.share(n, 1 - (a + b) / all, list);
  }
  // What is left between that and where he really points, his spine does. As the shot kicks it stays as it was, or it would undo the kick
  lastStand(s, dt) {
    const D = this.gunD || (this.H?.mix ? this.H : null), on = !!D && (D.id === 'aim_downed_light' || D.id === 'grapple_aim_r') && s.aim, it = this.items[2], F = (this.fix ??= { w: 0, yaw: 0, pitch: 0 }); this.kicks = Math.max(0, (this.kicks || 0) - dt); F.w = D ? clamp(F.w + (on ? dt : -dt) / 0.15, 0, 1) : 0; if (!F.w || this.limp || this.lod > 2 || it.at !== 'hand') return;
    this.keep(); this.group.updateMatrixWorld(true); if (on && !this.kicks) { barrelAxis(it, v3); F.yaw = clamp(wrapAngle(s.aimYaw - Math.atan2(v3.x, v3.z)), -0.5, 0.5); F.pitch = clamp(s.aimPitch - Math.asin(clamp(v3.y, -1, 1)), -0.5, 0.5); }
    const e = F.w * F.w * (3 - 2 * F.w); this.twist(UP, F.yaw * e); this.twist(v2.set(-Math.cos(s.aimYaw), 0, Math.sin(s.aimYaw)), F.pitch * e);
  }
  twist(axis, a) {   // about a world axis, a third in each of the spine's joints
    q2.setFromAxisAngle(axis, a / 3); for (const { b } of this.spine) { b.parent.updateWorldMatrix(true, false); b.parent.getWorldQuaternion(q1); b.quaternion.premultiply(q3.copy(q1).invert().multiply(q2).multiply(q1)); }
  }
  dispose() { this.harness?.free(); this.group.removeFromParent(); this.drawn.free(); this.limp?.free(); this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.root); }
}
