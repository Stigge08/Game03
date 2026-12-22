// Draws soldiers: character.rugged_operator with its clips and weapons, posed from a soldier's state alone (what it's
// doing and for how long), so a player who has just joined sees the same as everyone else.
// Follows the Game Asset Workbench's integration guide (sockets, markers, additive hits, travel, LOD).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { CLIPS, ID, clipOf, AIM, DRAW, STOW } from '/shared/clips.js';
import { hitClip, isDown, stairAt } from '/shared/sim.js';
import { SOLID, STAIRS } from '/shared/course.js';
import { heightAt } from '/shared/terrain.js';
import { Ragdoll, ragdollRig } from './ragdoll.js';
import { clamp, wrapAngle } from '/fieldkit/core/math.js';

const CHAR = '/assets/characters/rugged_operator/', WEAPONS = [null, 'rifle_generic', 'pistol_generic', 'launcher_generic', 'grenade_generic'];
const json = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u}: ${r.status}`); return r.json(); };

export async function loadSoldierAssets(renderer) {
  const ktx = new KTX2Loader().setTranscoderPath('/vendor/three/jsm/libs/basis/').detectSupport(renderer), L = new GLTFLoader().setKTX2Loader(ktx).setMeshoptDecoder(MeshoptDecoder), m = await json(CHAR + 'manifest.json');
  const [doll, lod0, lod1, anims, ...weapons] = await Promise.all([json(CHAR + m.files.ragdoll), ...m.files.lods.map((l) => L.loadAsync(CHAR + l.file)), L.loadAsync(CHAR + m.files.animations), ...WEAPONS.slice(1).map(async (w) => { const wm = await json(`/assets/weapons/${w}/manifest.json`), g = await L.loadAsync(`/assets/weapons/${w}/${wm.files.model}`); return { id: wm.id, scene: g.scene }; })]);
  // each clip whole, and split at the waist: the legs can walk while the arms reload
  const upper = new Set(); lod0.scene.getObjectByName('spine_01').traverse((o) => upper.add(o.name));
  const part = (c, up) => new THREE.AnimationClip(`${c.name}|${up ? 'up' : 'low'}`, c.duration, c.tracks.filter((t) => upper.has(t.name.slice(0, t.name.lastIndexOf('.'))) === up));
  const clips = CLIPS.map((c) => { const a = anims.animations.find((q) => q.name === c.name); if (!a) throw new Error(`no clip ${c.name}`); return c.add ? { add: THREE.AnimationUtils.makeClipAdditive(a.clone(), 0, undefined, 30) } : { low: part(a, false), up: part(a, true) }; });
  for (const o of [lod0.scene, lod1.scene, ...weapons.map((w) => w.scene)]) o.traverse((q) => { if (q.isMesh) q.castShadow = true; });
  return { m, physics: null, ragdoll: ragdollRig(doll, lod0.scene), lod0: lod0.scene, lod1: lod1.scene, clips, weapons: [null, ...weapons.map((w) => ({ scene: w.scene, pair: m.pairings.find((p) => p.with === w.id) }))] };
}

// One half of the body: which clip it plays, crossfading from the last.
class Layer {
  constructor(mixer, clips, half) { this.mixer = mixer; this.clips = clips; this.half = half; this.on = new Map(); this.id = 0; }
  // time: set the clip there (one-shots, stairs); null: let it run at `rate`
  play(id, { fade = 0.18, rate = 1, time = null, phase = null } = {}) {
    let a = this.on.get(id);
    if (!a) { const act = this.mixer.clipAction(this.clips[id - 1][this.half]); act.reset().play(); act.setEffectiveWeight(0); if (!CLIPS[id - 1].loop) { act.setLoop(THREE.LoopOnce, 1); act.clampWhenFinished = true; } a = { act, w: 0 }; this.on.set(id, a); if (phase !== null) act.time = phase * act.getClip().duration; }
    if (id !== this.id) { this.id = id; this.fade = fade; if (!CLIPS[id - 1].loop) a.act.reset().play(); }
    const d = a.act.getClip().duration; a.act.enabled = true; a.act.paused = false; a.act.timeScale = time === null ? rate : 0; if (time !== null) a.act.time = clamp(time, 0, d - 1e-4);
  }
  phase() { const a = this.on.get(this.id); return a ? a.act.time / a.act.getClip().duration : 0; }
  weight(id) { return this.on.get(id)?.act.getEffectiveWeight() || 0; }
  blend(dt) {
    let sum = 0; const k = this.fade > 0 ? dt / this.fade : 1;
    for (const [id, a] of this.on) { a.w = clamp(a.w + (id === this.id ? k : -k), 0, 1); if (a.w <= 0 && id !== this.id) { a.act.stop(); this.on.delete(id); } else sum += a.w; }
    for (const a of this.on.values()) a.act.setEffectiveWeight(sum > 0 ? a.w / sum : 1);
  }
}
// The standard stairs, for a soldier at (x, z) facing yaw. The clips fit the treads when they are played by place, from
// STAIR_PHASE of the cycle before the first step (one foot planted on the floor, the other high in its swing) to the same
// point after the last. d: metres past the first riser or nosing, in the direction it faces.
//   on     { id, phase, y, dir, face, ramp }  on the flight: the clip, its place, and the height of the line it was made on
//   hold   past the last step but not yet on the floor's level: that floor's height, where the planted foot is
//   ahead  metres left to where the next flight's clip takes over
const STAIR_PHASE = 0.8, CYCLE = STAIRS.perCycle * STAIRS.going, SYNC = 3;
function stairPlace(map, x, z, yaw) {
  const c = map.meta.course, out = { on: null, hold: null, ahead: null }, face = Math.cos(yaw); if (!c || Math.abs(face) < 0.5) return out; const lx = x - c.x, lz = z - c.z;
  if (lz < -4 || lz > 16) return out;
  for (const f of SOLID) {
    if (!f.stairs || lx < f.x0 || lx > f.x1) continue;
    const up = face * f.stairs > 0, id = up ? ID.stairs_up : ID.stairs_down, entry = CLIPS[id - 1].entry, d = up ? (lz - f.up0) * f.stairs : (f.dn0 - lz) * f.stairs, d0 = -entry - (1 - STAIR_PHASE) * CYCLE, d1 = ((f.n - 1) / 2 + STAIR_PHASE - 0.5) * CYCLE - entry;
    const floor = c.y + (up ? Math.min(f.h0, f.h1) : Math.max(f.h0, f.h1)), dir = up ? 1 : -1;
    if (d >= d0 && d <= d1) out.on = { id, phase: (d + entry) / CYCLE, y: floor + dir * STAIRS.rise * (d / STAIRS.going + 0.5), dir, face: Math.sign(face), ramp: lz >= f.z0 && lz <= f.z1 };
    else if (d > d1 && lz >= f.z0 && lz <= f.z1) out.hold = floor + dir * STAIRS.rise * f.n;
    else if (d < d0 && d > d0 - SYNC) out.ahead = Math.min(out.ahead ?? SYNC, d0 - d);
  }
  return out;
}
const frac = (v) => v - Math.floor(v), GAITS = new Set([ID.walk, ID.run, ID.stairs_up, ID.stairs_down]);
const v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
const TURNS = new Set([ID.turn_l_90, ID.turn_r_90]);

export class SoldierView {
  constructor(A, scene) {
    this.A = A; this.scene = scene; this.group = new THREE.Group(); this.root = clone(A.lod0); this.group.add(this.root); scene.add(this.group); this.near = []; this.far = [];
    const bones = {}; this.root.traverse((o) => { bones[o.name] ??= o; if (o.isMesh) { o.frustumCulled = false; this.near.push(o); } }); this.bones = bones;
    // the far model hangs on the same bones, so one mixer moves both
    const f = clone(A.lod1), list = []; f.updateMatrixWorld(true); f.traverse((o) => { if (o.isSkinnedMesh) list.push(o); });
    for (const o of list) { o.bind(new THREE.Skeleton(o.skeleton.bones.map((b) => bones[b.name]), o.skeleton.boneInverses), o.bindMatrix); o.frustumCulled = false; this.root.add(o); this.far.push(o); }
    const hidden = (o) => { for (let p = o; p && p !== this.root; p = p.parent) if (A.m.defaultHidden.includes(p.name)) return true; return false; };
    this.near = this.near.filter((o) => (hidden(o) ? ((o.visible = false), false) : true)); this.far = this.far.filter((o) => { if (hidden(o)) { o.visible = false; return false; } return true; });
    this.mixer = new THREE.AnimationMixer(this.root); this.low = new Layer(this.mixer, A.clips, 'low'); this.up = new Layer(this.mixer, A.clips, 'up');
    this.spine = ['spine_01', 'spine_02', 'spine_03'].map((n) => ({ b: bones[n], q: new THREE.Quaternion(), set: false }));
    this.items = A.weapons.map((w, i) => { if (!w) return null; const o = w.scene.clone(true), mag = o.getObjectByName('magazine') || null, it = { o, pair: w.pair, at: '', mag, home: mag?.parent, local: mag ? { p: mag.position.clone(), q: mag.quaternion.clone(), s: mag.scale.clone() } : null, magOut: false, muzzle: o.getObjectByName('muzzle') }; this.put(it, 'stow'); if (i === 4) { const b = w.scene.clone(true); bones[w.pair.stowSockets[1]]?.add(b); } return it; });
    this.lod = -1; this.setLod(0); this.act = 0; this.limp = null; this.lie = { x: 0, y: 0, z: 0, yaw: 0, k: 0 }; this.hitN = null; this.thrown = []; this.lift = 0; this.lastY = null; this.aimW = 0; this.half = 0; this.settle = 0; this.rise = { on: '', now: 0, from: 0, t: 1 };
  }
  setLod(l) { if (l === this.lod) return; this.lod = l; for (const o of this.near) o.visible = l === 0; for (const o of this.far) o.visible = l === 1; }
  put(it, at) {   // hand: in the right hand; left: carried in the left, as it was; stow: in its place on the body
    if (it.at === at) return; it.at = at; const B = this.bones;
    if (at === 'left') { this.group.updateMatrixWorld(true); B.socket_hand_l.attach(it.o); return; }
    B[at === 'hand' ? it.pair.handSocket : it.pair.stowSockets[0]].add(it.o); it.o.position.set(0, 0, 0); it.o.quaternion.identity(); it.o.scale.set(1, 1, 1);
  }
  carry(s, t) {   // where each weapon is, from what the soldier is doing
    const c = clipOf(s.act), M = c?.marks || {};
    for (let k = 1; k <= 3; k++) {
      let at = s.weapon === k && s.act !== ID.grenade_throw ? 'hand' : 'stow';
      if (s.act === DRAW[k]) at = t >= M.attach_hand ? 'hand' : M.attach_hand_l && t >= M.attach_hand_l ? 'left' : 'stow';
      if (s.act === STOW[k]) at = t >= M.attach_stow ? 'stow' : M.attach_hand_l && t >= M.attach_hand_l ? 'left' : 'hand';
      const it = this.items[k]; this.put(it, at);
      const out = !!it.mag && c?.slot === k && M.mag_out !== undefined && t >= M.mag_out && t < M.mag_in;
      if (out !== it.magOut) { it.magOut = out; if (out) { this.group.updateMatrixWorld(true); this.bones.socket_hand_l.attach(it.mag); } else { it.home.add(it.mag); it.mag.position.copy(it.local.p); it.mag.quaternion.copy(it.local.q); it.mag.scale.copy(it.local.s); } }
    }
    const g = this.items[4], th = s.act === ID.grenade_throw; if (th && t >= M.grenade_release && !this.threw) { this.threw = true; if (t < M.grenade_release + 0.25) this.throwOne(s); } if (!th) this.threw = false;
    g.o.visible = !(th && t >= M.grenade_release); this.put(g, th && t >= M.grenade_spawn && t < M.grenade_release ? 'hand' : 'stow');
  }
  throwOne(s) { const o = this.A.weapons[4].scene.clone(true); this.bones.socket_hand_r.getWorldPosition(o.position); this.scene.add(o); const p = s.aimPitch + 0.35, v = new THREE.Vector3(Math.sin(s.yaw) * Math.cos(p), Math.sin(p), Math.cos(s.yaw) * Math.cos(p)).multiplyScalar(15), P = this.A.physics; this.thrown.push({ o, t: 0, v, P, m: P?.thrown(o.position, o.quaternion, v, { x: 9 * Math.cos(s.yaw), y: 2, z: -9 * Math.sin(s.yaw) }) }); }
  lose(i) { const g = this.thrown[i]; this.scene.remove(g.o); if (g.m && g.P.world) g.P.remove(g.m); this.thrown.splice(i, 1); }

  // s: a soldier's state (its own or a snapshot's); off: the visual correction; map: the ground
  update(s, dt, map, eye, off = null) {
    const c = clipOf(s.act), t = s.actT / 60, prev = clipOf(this.act), started = s.act !== this.act, B = this.bones;
    if (started && c && !c.loop && s.act && this.low.id === s.act) this.low.id = this.up.id = 0;   // the same one-shot again
    // going down: limp from the pose it was in, unless it lay there already when we first saw it
    if (started && s.act === ID.downed && t < 0.35 && this.lastY !== null) { this.limp?.free(); this.limp = Ragdoll.start(this, s, eye); this.lie.k = 0; }
    // where: a travelling clip moves the body itself, from where the clip began; a step is eased over
    const k = c?.travel ? c.travel * Math.min(1, t / c.dur) : 0; let y = s.y;
    if (this.lastY !== null && s.grounded && !c?.travel) { const d = y - this.lastY; if (Math.abs(d) > 0.02 && Math.abs(d) < 0.45 && !stairAt(map, s.x, s.z)) this.lift += this.lastY - y; } this.lastY = s.y; this.lift = clamp(this.lift * Math.exp(-dt * 14), -0.5, 0.5); y += this.lift;
    const gx = s.x - Math.sin(s.yaw) * k + (off ? off[0] : 0), gz = s.z - Math.cos(s.yaw) * k + (off ? off[2] : 0), v = Math.hypot(s.vx, s.vz);
    // on stairs the body rides the clip's own line, and eases on and off it so the planted foot stays where it is
    const st = stairPlace(map, gx, gz, s.yaw), stairs = s.grounded && !s.crouch && !(c && !c.upper), on = stairs && st.on && (v > 0.12 || st.on.ramp) ? st.on : null, R = this.rise, mode = on ? 'on' : stairs && st.hold !== null ? 'hold' : '';
    // standing still on a flight: shift to the nearest place with a foot on each of two treads (0.06 or 0.56 of the cycle)
    const rest = on && v <= 0.12 ? (Math.round((on.phase - 0.06) * 2) / 2 + 0.06 - on.phase) * CYCLE : 0; this.settle = on ? this.settle + (rest - this.settle) * (1 - Math.exp(-dt * 9)) : 0;
    if (on) { on.phase += this.settle / CYCLE; on.y += on.dir * STAIRS.rise * this.settle / STAIRS.going; }
    if (mode !== R.on) { R.on = mode; R.from = R.now; R.t = 0; } R.t = Math.min(1, R.t + dt / 0.2);
    const e = R.t * R.t * (3 - 2 * R.t), to = on ? on.y - s.y : mode ? st.hold - s.y : 0; R.now = R.from + (to - R.from) * e; y += R.now;
    this.group.position.set(gx, y + (off ? off[1] : 0), gz + (on ? on.face * this.settle : 0)); this.group.rotation.y = s.yaw;
    const L = this.lie; if (L.k > 0) { if (!isDown(s)) L.k = Math.max(0, L.k - dt / 0.5); const w = L.k * L.k * (3 - 2 * L.k); this.group.position.x += L.x * w; this.group.position.y += L.y * w; this.group.position.z += L.z * w; this.group.rotation.y += L.yaw * w; }   // (where a limp body came to lie)
    this.setLod(this.group.position.distanceTo(eye) > (this.lod === 1 ? 10 : 11) ? 1 : 0);

    // ---- which clips ----
    const back = v > 0.2 && s.vx * Math.sin(s.yaw) + s.vz * Math.cos(s.yaw) < -0.1 ? -1 : 1, cut = (prev?.travel || prev?.turn) && started ? 0 : null;
    this.air = s.grounded ? 0 : (this.air || 0) + dt; const full = c && !c.upper; let low, lo = {};
    if (full) { low = s.act; lo = c.loop ? {} : { time: t, fade: s.act === ID.downed_recover ? 0.4 : 0.14 }; }
    else if (this.air > 0.12 || (this.air && this.low.id === ID.fall)) low = ID.fall;
    else if (s.crouch) { low = v > 0.12 ? ID.crouch_walk : ID.crouch_idle; lo.rate = v > 0.12 ? back * v / CLIPS[low - 1].ref : 1; }
    else if (on) {   // one tread per step, so either foot may begin: the one the walk is on
      low = on.id; if (this.low.id !== low) this.half = GAITS.has(this.low.id) && Math.abs(frac(this.low.phase() - on.phase + 0.5) - 0.5) > 0.25 ? 0.5 : 0; lo.time = frac(on.phase + this.half) * CLIPS[low - 1].dur;
    } else if (v > 0.15) {
      low = v > (this.low.id === ID.run ? 2.1 : 2.5) ? ID.run : ID.walk; const C = CLIPS[low - 1]; lo.rate = back * clamp(v / C.ref, 0.5, 1.7);
      if (GAITS.has(this.low.id)) {
        lo.phase = this.low.phase();
        // stairs ahead: lengthen or shorten the last strides a little, to arrive on the right part of one
        if (st.ahead !== null && back > 0) { const left = Math.max(0.05, st.ahead * Math.abs(lo.rate) / (v * C.dur)), miss = frac((STAIR_PHASE - lo.phase - left) * 2 + 0.5) / 2 - 0.25; lo.rate *= clamp(1 + miss / left, 0.7, 1.4); }
      }
    }
    else low = ID.idle;
    let up = low, uo = { ...lo }; if (on && low === on.id && v <= 0.12) { up = ID.idle; uo = {}; }
    if (c?.turn && s.aim) { up = AIM[s.weapon]; uo = {}; }
    else if (c?.upper) { up = s.act; uo = c.loop ? {} : { time: t }; }
    else if (!full && s.weapon && low !== ID.fall) { up = s.weapon === 1 && !s.aim ? ID.ready_medium : AIM[s.weapon]; uo = {}; }
    if (cut !== null || this.limp) lo.fade = uo.fade = cut ?? 0;   // (from limp, the ragdoll does the easing)
    this.low.play(low, lo); this.up.play(up, uo); this.low.blend(dt); this.up.blend(dt);
    if (this.hitN === null) this.hitN = s.hitN; if (s.hitN !== this.hitN) { this.hitN = s.hitN; const id = hitClip(s.hit); if (id) { const a = this.mixer.clipAction(this.A.clips[id - 1].add, undefined, THREE.AdditiveAnimationBlendMode); a.setLoop(THREE.LoopOnce, 1); a.reset().play(); } }
    this.act = s.act;

    for (const p of this.spine) if (p.set) { p.b.quaternion.copy(p.q); p.set = false; }   // (the mixer writes only what changed: take last frame's twist out first)
    this.limp?.restore(); this.mixer.update(dt); if (this.limp) { this.aimW = 0; if (!this.limp.apply(s, dt, map, s.act === ID.downed)) this.limp = null; }
    this.carry(s, t); this.point(s, dt); this.fly(dt, map);
  }
  // Aiming: the spine turns until the weapon points where the player looks, whatever the legs are doing.
  point(s, dt) {
    this.aimW = clamp(this.aimW + (s.aim ? dt : -dt) / 0.18, 0, 1); const it = this.items[s.weapon]; if (this.aimW <= 0 || !it?.muzzle || it.at !== 'hand') return;
    for (const p of this.spine) { p.q.copy(p.b.quaternion); p.set = true; }
    // the barrel's direction: the weapon's axis its muzzle lies along (+X in the packages)
    this.group.updateMatrixWorld(true); it.o.getWorldQuaternion(q1); const m = it.muzzle.position; v3.set(Math.abs(m.x) > Math.abs(m.z) ? Math.sign(m.x) : 0, 0, Math.abs(m.x) > Math.abs(m.z) ? 0 : Math.sign(m.z)).applyQuaternion(q1);
    const e = this.aimW * (3 - 2 * this.aimW) * this.aimW, yaw = wrapAngle(s.aimYaw - Math.atan2(v3.x, v3.z)) * e, pitch = (s.aimPitch - Math.asin(clamp(v3.y, -1, 1))) * e;
    this.twist(UP, clamp(yaw, -2.2, 2.2)); this.twist(v2.set(-Math.cos(s.aimYaw), 0, Math.sin(s.aimYaw)), clamp(pitch, -1.2, 1.2));
  }
  twist(axis, a) {   // about a world axis, a third in each of the spine's joints
    q2.setFromAxisAngle(axis, a / 3); for (const { b } of this.spine) { b.parent.updateWorldMatrix(true, false); b.parent.getWorldQuaternion(q1); b.quaternion.premultiply(q1.clone().invert().multiply(q2).multiply(q1)); b.updateMatrixWorld(true); }
  }
  fly(dt, map) {   // thrown grenades: for show until there is damage
    for (let i = this.thrown.length - 1; i >= 0; i--) { const g = this.thrown[i]; g.t += dt; if (g.t > 5 || (g.m && !g.P.world)) { this.lose(i); continue; } if (g.m) { const at = g.P.read(g.m); g.o.position.copy(at.p); g.o.quaternion.copy(at.q); continue; } g.v.y -= 9.81 * dt; g.o.position.addScaledVector(g.v, dt); g.o.rotation.x += g.v.length() * dt * 0.8; const y = heightAt(map, g.o.position.x, g.o.position.z) + 0.04; if (g.o.position.y < y) { g.o.position.y = y; g.v.y = Math.abs(g.v.y) * 0.32; g.v.x *= 0.62; g.v.z *= 0.62; } }
  }
  dispose() { this.scene.remove(this.group); this.limp?.free(); while (this.thrown.length) this.lose(0); this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.root); }
}
