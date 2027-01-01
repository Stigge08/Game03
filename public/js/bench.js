// The benchmark page: 32 soldiers fighting on the real map, drawn by the game's own code with no server in between.
// Every frame is one tick of the fight whatever the frame rate, so each run does the same work and runs compare.
//   buttons        a real run: frame rates on this computer
//   ?grass=0       without grass, to see what it costs
//   ?base=1       fight at fort 1 or 2, with smoke, flares and a destroyed tank
//   ?at=15,96      the fight somewhere else: there, in the woods
//   ?new=0         without helicopters, sentry guns, breach packs and proximity bombs
//   ?trees=0       without trees
//   ?films=0       explosions and fire made of puffs, as before the films
//   ?hour=22&weather=storm   at that hour, in that weather (their names: shared/weather.js); otherwise the match's first minutes
//   ?fire=70  that many squares of grass and wood on fire around the fight (with ?at=1,118 a wood burns)
//   ?crowd=0.3    the fight drawn together to so much of its width: everyone and the cars close by, as at a flag
//   ?street   the lamps of houses and streets, as at the bases
//   ?war=1   how much war there is in the distance, 0 to 1
//   ?cost          what each part of the picture costs the computer: await window.cost([ticks of the fight], [names in Q.off]), also with ?split
//   ?split=vertical&timed   split screen measured as the rest (without timed: only to look at)
//   ?full          always at full sharpness; otherwise as sharp as the game would make it, told in the result
//   ?draft=name    a map the editor keeps that is not saved yet, in place of the one that is played (only on this computer)
//   ?tour          for tools/bench/map.js: waits for window.tour(places), which draws the fight at each and looks all round
//   ?frames=40     the workload only, for CI (no graphics card there): 40 frames spread over the fight, then window.BENCH
import { villageOf } from '/shared/places.js';
import * as THREE from 'three';
import { mobileProfile } from './mobile.js';
import { renderPair } from './render/split.js';
import { warm } from './render/warm.js';
import { makeRenderer, World } from './render/world.js';
import { loadSoldierAssets, SoldierView } from './render/soldier.js';
import { loadTrees } from './render/trees.js';
import { PARTS, Q } from './render/quality.js';
import { Pace } from './render/pace.js';
import { Part } from './render/part.js';
import { loadHouses } from './render/masonry.js';
import { loadRock } from './render/rock.js';
import { loadFilms } from './render/films.js';
import { Client } from './net.js';
import { Reader } from '/fieldkit/wire/codec.js';
import { decodeMap, heightAt } from '/shared/terrain.js';
import { newSoldier, spawnSoldier, step } from '/shared/sim.js';
import { Fight } from './render/fight.js';
import { houseHit } from '/shared/houses.js';
import { Physics, loadPhysics } from '/shared/physics.js';
import { HeliView, loadHeli } from './render/heli.js';
import { TransportView, loadTransport } from './render/transport.js';
import { SentryView } from './render/sentry.js';
import { BaseView } from './render/base.js';
import { Lamps } from './render/lamps.js';
import { DepotView } from './render/depots.js';
import { EmplacementView } from './render/emplacement.js';
import { fuel, plotOf } from '/shared/fire.js';
import { gunsOf } from '/shared/emplacement.js';
import { loadGuns } from './render/guns.js';
import { ChargeView } from './render/charges.js';
import { aloft, newHeli } from '/shared/heli.js';
import { BREACH, NEAR } from '/shared/charges.js';
import { BOOM } from '/shared/blast.js';
import { FULL, RIDERS, ROW, guns, CARS as SPREAD, FLIERS, GUARDS, LAID, SOLDIERS, TANKS, beeps, bursts, flies, sees, fires, rolls, kitOf, sideOf, LOOP, drives, place, orders } from './bench-script.js';
import { CarView, loadCar } from './render/car.js';
import { TankView, loadTank } from './render/tank.js';
import { drive, newCar, sit, travels } from '/shared/car.js';
import { CANNON, kick, muzzle, newTank } from '/shared/tank.js';
import { GUNS } from '/shared/weapons.js';

const $ = (s) => document.querySelector(s), canvas = $('#view'), renderer = makeRenderer(canvas), camera = new THREE.PerspectiveCamera(62, 1, 0.1, 6000), query = new URLSearchParams(location.search), only = Number(query.get('frames')) || (query.has('tour') ? 1 : 0);
const full = new URLSearchParams(location.search).has('full'), CARS = full ? ROW : SPREAD, riders = full ? FULL : RIDERS;   // full: four cars with five in each, side by side
let map, world, team, tick, fight, A, cars = [], facing = 0.5, guards = null, laid = null, sentries = [], charges = []; const MUTE = { sentry() {}, stick() {}, beep() {} }, GROUND = CARS.length + TANKS.length;
// ?base=1 or 2 stages the same fight inside an official fort.
const base = Number(query.get('base'));
let camp, lamps, depots, posts;
const tight = Number(query.get('crowd')) || 1;   // (1: as wide as it is written)
const ablaze = Number(query.get('fire'));
// squares on fire round the fight, caught one after another as it spreads (shared/fire.js)
function ignite() {
  map.fire = new Map(); if (!ablaze) return; const { x, z } = map.meta.spawn;
  for (let k = 0; k < 900 && map.fire.size < ablaze; k++) { const a = k * 2.39996, r = 7 + k * 0.13, c = plotOf(map, x + Math.sin(a) * r, z + Math.cos(a) * r); if (!map.fire.has(c) && fuel(map, c)) map.fire.set(c, 65536 - 12 + k % 20); }
}
function stress() {
  const { x, z } = map.meta.spawn, y = heightAt(map, x, z);
  if (tick === 120 || tick === 870) {
    fight.smoke({ x, y, z: z + 10, yaw: facing });
    const tx = x + 7, tz = z + 13;
    fight.strikes.flare({ call: 2, x, y: y + 1.5, z, tx, ty: heightAt(map, tx, tz), tz }, 1);
  }
  if (tick === 240) {
    const tank = map.cars[CARS.length + 1];
    tank.hp = 0;
    tank.seats[0] = 0;
    fight.boom(BOOM.heavy, tank.x, tank.y, tank.z, 250, camera.position);
  }
}
const preview = query.has('split') && !mobileProfile(navigator, matchMedia('(pointer: coarse)').matches);
let layout = preview ? (query.get('split') === 'horizontal' ? 'horizontal' : 'vertical') : 'single';
const second = preview ? camera.clone() : null, otherSight = new THREE.Frustum();
function size() { const p = Math.min(devicePixelRatio || 1, 2), k = Math.min(1, Math.sqrt(2.3e6 / (innerWidth * innerHeight * p * p))); renderer.setPixelRatio(p * k); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight * (layout === 'vertical' ? 0.5 : layout === 'horizontal' ? 2 : 1);
  camera.updateProjectionMatrix();
  if (second) { second.aspect = camera.aspect; second.updateProjectionMatrix(); } }   // (as the game, at its full resolution)
addEventListener('resize', size); size();
const closer = (q) => q.map((v) => v * tight);
function reset() { tick = 0; ignite(); map.trees.down.clear(); const at = map.meta.spawn; map.cars = cars.map((_, i) => { if (i >= GROUND) { const f = flies(i - GROUND, 0); return newHeli(map, at.x + f.x, at.z + f.z, f.yaw, f.kind); } if (i >= CARS.length) { const [x, z, yaw] = TANKS[i - CARS.length]; return newTank(map, at.x + x, at.z + z, yaw); } const c = newCar(map, at.x + CARS[i][0] * tight, at.z + CARS[i][1] * tight, CARS[i][2]); if (i & 1) c.tyres = 1 | 2 << 6; c.travel = travels(c); return c; }); team.forEach((p, i) => { spawnSoldier(p.s, map, closer(place(i))); p.v.lastY = null; }); for (const [i, c, seat] of riders) { const { s } = team[i]; s.id = i + 1; sit(map, s, { car: c + 1, seat }); s.act = s.actT = 0; } outfitted(); }
// what the classes put down (bench-script.js)
function outfitted() {
  if (!guards) return; const at = map.meta.spawn; sentries = GUARDS.map(([x, z], n) => ({ id: n + 1, by: 250, team: 1 + n % 2, up: false, low: false, x: at.x + x, y: heightAt(map, at.x + x, at.z + z), z: at.z + z, yaw: n, pitch: 0, hp: 100, shots: 0, left: 100 }));
  charges = LAID.map((q, n) => ({ id: n + 1, owner: 250, kind: q.bomb ? NEAR : BREACH, team: 1 + n % 2, armed: true, lit: 0, yaw: n, car: q.car, ...(q.car ? { lx: q.car > CARS.length ? 1.75 : 0.95, ly: 0.1, lz: 0, lnx: 1, lny: 0, lnz: 0 } : { x: at.x + q.x, y: heightAt(map, at.x + q.x, at.z + q.z), z: at.z + q.z, nx: 0, ny: 1, nz: 0 }) }));
}
// the tank's shell, off to where nobody stands
function shell(c, v) { const s = { weapon: CANNON, aimYaw: Math.atan2(c.x - map.meta.spawn.x, c.z - map.meta.spawn.z), aimPitch: 0.03 }, [x, y, z, yaw, p] = muzzle(c, s), k = Math.cos(p) * GUNS[14].speed; kick(c); fight.shot({ x, y, z, vx: Math.sin(yaw) * k, vy: Math.sin(p) * GUNS[14].speed, vz: Math.cos(yaw) * k, t: 0, gone: 0, gun: 14, met: null }, { crew: v, group: v.group, muzzle: (q) => v.muzzle(CANNON, q), recoil: () => v.fired(CANNON) }, false, 200); }
function advance() {
  if (camp) stress();
  map.cars.forEach((c, i) => { if (c.hp === 0) return; if (i >= GROUND) { const f = flies(i - GROUND, tick), x = map.meta.spawn.x + f.x, z = map.meta.spawn.z + f.z; aloft(map, c, x, heightAt(map, map.meta.spawn.x, map.meta.spawn.z) + f.up, z, f.yaw); c.seats[0] = 1; if (f.kind === 3) c.ramp = c.open = c.slid = c.sides = 1; return; } if (c.kind) { const n = i - CARS.length; c.seats[0] = 1; drive(map, c, rolls(n, tick)); c.gy = Math.sin(tick / 90 + n) * 1.4; if (fires(n, tick)) { c.gy = Math.atan2(c.x - map.meta.spawn.x, c.z - map.meta.spawn.z) - TANKS[n][2]; shell(c, cars[i]); } return; } const o = full ? null : drives(i, tick); if (!full) c.seats[0] = o ? 1 : 0; drive(map, c, o); c.travel = travels(c); }); for (let i = 0; i < SOLDIERS; i++) step(map, team[i].s, { seq: 0, ...(team[i].s.ride ? guns(i, tick) : orders(i, tick)) }, (b) => { if (b.sentry || b.charge || b.setOff || b.mend || b.pack || b.flare) return; if (b.nade) fight.nade(b, false, i); else fight.shot(b, team[i].v, false, i); });
  sentries.forEach((q, n) => { q.up = sees(n, tick); q.yaw = n + Math.sin(tick / 60 + n) * 0.9; if (q.up && tick % GUNS[13].every === 0) q.shots = (q.shots + 1) & 255; }); charges.forEach((q, n) => { q.lit = beeps(n, tick); }); if (guards && bursts(tick)) for (const q of LAID.slice(8, 12)) { const x = map.meta.spawn.x + q.x, z = map.meta.spawn.z + q.z; fight.boom(BOOM.charge, x, heightAt(map, x, z) + 0.12, z, 250, camera.position); } tick++; }
const sight = new THREE.Frustum(), PV = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 3), v0 = (p) => p === team[0];
const focus = new THREE.Vector3();
function follow() {
  const s = team[1].s, a = s.yaw;
  const x = s.x - 3 * Math.sin(a), z = s.z - 3 * Math.cos(a);
  second.position.set(x, Math.max(heightAt(map, x, z) + 1, s.y + 2.4), z);
  const wall = houseHit(map, s.x, s.y + 1.45, s.z, x - s.x, second.position.y - s.y - 1.45, z - s.z);
  if (wall) second.position.lerpVectors(focus.set(s.x, s.y + 1.45, s.z), second.position, Math.max(0.08, wall.t - 0.08));
  second.lookAt(s.x, s.y + 1.45, s.z);
  second.updateMatrixWorld();
  otherSight.setFromProjectionMatrix(PV.multiplyMatrices(second.projectionMatrix, second.matrixWorldInverse));
}
function pose() { world.second = layout === 'single' ? null : second; if (layout !== 'single') follow(); A.physics.step(1 / 60); camera.updateMatrixWorld(); sight.setFromProjectionMatrix(PV.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); for (const p of team) { ball.center.set(p.s.x, p.s.y + 1, p.s.z); const t = v0(p) ? 1 / 60 : p.v.due(p.s, 1 / 60, camera.position, sight.intersectsSphere(ball) || (layout !== 'single' && otherSight.intersectsSphere(ball)), 1, false); if (t && !p.s.ride) p.v.update(p.s, t, map, camera.position); }   // (as main.js does it)
  lamps?.update(1 / 60, camera.position);
  if (camp) {
    const eye = camera.position;
    depots.update(map, 1 / 60, eye, fight);
    camp.update(map, 1 / 60, eye, world.second?.position);

    posts.update(map.guns, 1 / 60, eye, { team: 1, fight, hidden: () => false });
  }
  if (ablaze) world.burn(map.fire, tick / 60, 1 / 60, camera.position, camera);
  world.timber(map.trees.down, 1 / 60, camera.position); world.park(cars, map.cars, -1, null, 1 / 60, camera.position); for (const p of team) if (p.s.ride) p.v.sit(p.s, cars[p.s.ride - 1], camera.position, 1 / 60); guards?.update(sentries, 1 / 60, camera.position, { ours: (q) => q.team === 1, fight, sound: MUTE, hidden: () => false }); laid?.update(charges, map.cars, 1 / 60, camera.position, { own: 0, ours: (q) => q.team === 1, sound: MUTE, hidden: () => false }); fight.update(1 / 60, map, team.map((p, i) => Object.assign(p.s, { id: i })), camera.position); }
function look() {   // from behind the middle of it, turning slowly: the crowd comes and goes
  const c = map.meta.spawn, a = facing + Math.sin(tick / LOOP * Math.PI * 2) * 0.9, x = c.x - Math.sin(a) * 6, z = c.z - Math.cos(a) * 6, y = heightAt(map, x, z) + 2.1; camera.position.set(x, y, z); camera.lookAt(x + Math.sin(a) * 10, y - 0.6, z + Math.cos(a) * 10);
}
const stats = (v) => { const s = [...v].sort((a, b) => a - b), q = (p) => s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? 0; return { avg: v.reduce((a, b) => a + b, 0) / (v.length || 1), p50: q(0.5), p99: q(0.99), max: s[s.length - 1] ?? 0 }; }, r2 = (v) => Math.round(v * 100) / 100;
function paint() {
  if (layout === 'single') return world.render(renderer, camera);
  world.prepareFrame(renderer, camera);
  renderPair(renderer, world.scene, camera, second, layout, innerWidth, innerHeight, () => world.again(second));
}
function draw(m) {   // one frame, timed
  const t0 = performance.now(); pose(); const t1 = performance.now(); look(); world.update(camera, team[0].s, tick / 60, team.map((p) => p.s)); clocked(m, paint); const t2 = performance.now(); m.anim.push(t1 - t0); m.submit.push(t2 - t1); m.draws.push(renderer.info.render.calls); m.tris.push(renderer.info.render.triangles);
}
const fresh = () => ({ anim: [], submit: [], draws: [], tris: [], gaps: [], gpu: [] });
// how long the graphics chip works on a frame, where the browser tells (the answer comes some frames later)
const gl = renderer.getContext(), timer = only ? null : gl.getExtension('EXT_disjoint_timer_query_webgl2'), asked = [];
function clocked(m, f) {
  while (asked.length && gl.getQueryParameter(asked[0].q, gl.QUERY_RESULT_AVAILABLE)) { const { q, to } = asked.shift(); if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) to.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q); }
  if (!timer || asked.length > 8) return f(); const q = gl.createQuery(); gl.beginQuery(timer.TIME_ELAPSED_EXT, q); f(); gl.endQuery(timer.TIME_ELAPSED_EXT); asked.push({ q, to: m.gpu });
}
const work = (m) => ({ animMs: r2(stats(m.anim).p50), drawsMax: stats(m.draws).max, drawsAvg: Math.round(stats(m.draws).avg), trianglesMax: stats(m.tris).max });
function gpu() { const g = renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown'; }

let PART = null;
async function workload(frames) {
  reset(); look(); for (let i = 0; i < 60; i++) world.update(camera, team[0].s, 0); const m = fresh(), every = Math.floor(LOOP / frames);
  for (let i = 0; i < LOOP; i++) { advance(); if (i % every === every - 1) { draw(m); await new Promise((r) => setTimeout(r)); } else { const t = performance.now(); pose(); m.anim.push(performance.now() - t); } }
  return { soldiers: SOLDIERS, frames, ...work(m) };
}
// ---- a tour of the map ---- places: [{ name, x, z, up, pitch }] (tools/bench/places.js). The same fight at each of them, seen in
// WAYS directions, or only in `look` degrees; the heaviest is kept. ms: also how long the chips take over that one, at the size of this window
const WAYS = 12, FIGHTS = 260;
const turn = (o, a) => { const y = heightAt(map, o.x, o.z) + 2.1 + (o.up || 0), p = o.pitch ?? -0.05; camera.position.set(o.x, y, o.z); camera.lookAt(o.x + Math.sin(a) * Math.cos(p), y + Math.sin(p), o.z + Math.cos(a) * Math.cos(p)); camera.updateMatrixWorld(); };
const shown = (n = 1) => { for (let i = 0; i < n; i++) world.update(camera, team[0].s, tick / 60, team.map((p) => p.s)); world.render(renderer, camera); return { draws: renderer.info.render.calls, tris: renderer.info.render.triangles }; };
// milliseconds a picture, drawn in blocks of five that end when the last dot is there (AGENTS.md): [all of it, our own share]
function costs() { const px = new Uint8Array(4), all = [], own = []; for (let b = 0; b < 14; b++) { const t = performance.now(); for (let i = 0; i < 5; i++) shown(); const o = performance.now(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (b > 1) { all.push((performance.now() - t) / 5); own.push((o - t) / 5); } } const low = (v) => r2(v.sort((a, b) => a - b)[Math.floor(v.length / 4)]); return [low(all), low(own)]; }   // (the quarter that was disturbed least)
// what the heaviest view is made of: how many triangles go when each part is left out
function parts() { const all = shown(3), out = {}, W = world, lots = { grass: [W.grass?.group], trees: [W.trees?.group], land: [W.land.group, W.land.soft], 'far mountains': [W.far], soldiers: [W.people, ...team.map((p) => p.v.group)], cars: [W.motors], water: [W.water.mesh, W.spray.group], houses: [W.houses?.group] };
  for (const [name, list] of Object.entries(lots)) { const L = list.filter((o) => o?.parent), at = L.map((o) => o.parent); L.forEach((o) => o.removeFromParent()); out[name] = all.tris - shown().tris; L.forEach((o, i) => at[i].add(o)); } const { enabled } = renderer.shadowMap, sun = W.sun.castShadow; W.sun.castShadow = false; out['(of all these, in shadows)'] = all.tris - shown().tris; W.sun.castShadow = sun; renderer.shadowMap.enabled = enabled; return out; }
async function visit(o, ms) {
  map.meta.spawn = { x: o.x, z: o.z }; reset(); turn(o, 0); for (let i = 0; i < FIGHTS; i++) { advance(); pose(); } shown(30); let best = { tris: -1 }, most = 0; const seen = [];
  for (let k = 0; k < (o.look === undefined ? WAYS : 1); k++) { const a = (o.look === undefined ? k / WAYS * 360 : o.look) * Math.PI / 180; turn(o, a); const r = shown(6); seen.push(r.tris); most = Math.max(most, r.draws); if (r.tris > best.tris) best = { ...r, way: Math.round(a * 180 / Math.PI) }; await new Promise((r) => setTimeout(r)); }
  turn(o, best.way * Math.PI / 180); shown(6); const cost = ms ? costs() : []; return { ...o, tris: best.tris, drawsMax: most, way: best.way, least: Math.min(...seen), ms: cost[0], own: cost[1] };
}
// the whole fight at a place, as npm run bench does it at the spawn: its busiest picture is what the limits are about
async function battle(o, frames) { map.meta.spawn = { x: o.x, z: o.z }; facing = o.way * Math.PI / 180; const r = await workload(frames); return { tris: r.trianglesMax, draws: r.drawsMax, anim: r.animMs }; }
if (query.has('tour')) window.tour = { visit, battle, parts, pixels: () => `${canvas.width}x${canvas.height}`, gpu };
// The fight stopped at some ticks, and drawn there in blocks of five pictures that end when the last dot is there (AGENTS.md):
// all of it, all of it again to see how far off this is, and without each part in turn. ms a picture, of the quarter of the blocks that was disturbed least
if (query.has('cost')) window.cost = async (ticks, names, tries = {}) => {   // tries: { name: (on) => … }, other things to compare

  const out = [], px = new Uint8Array(4), mid = (v) => r2(v.sort((a, b) => a - b)[v.length >> 2]), list = names || PARTS.map(([k]) => k).filter((k) => !['sound', 'prints', 'wildfire'].includes(k));
  const block = () => { const t = performance.now(); let own = 0; for (let i = 0; i < 5; i++) { const a = performance.now(); world.update(camera, team[0].s, tick / 60, team.map((p) => p.s)); paint(); own += performance.now() - a; } gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return [(performance.now() - t) / 5, own / 5]; };
  await world.land.prepare(renderer, camera, world.scene); reset(); for (const at of ticks) {
    while (tick < at) { advance(); if (at - tick < 90) draw(fresh()); else pose(); } look(); const all = { all: [], again: [] }, own = []; for (const k of [...list, ...Object.keys(tries)]) all[k] = [];
    for (let n = 0; n < 9; n++) { for (const k in all) { if (list.includes(k)) Q.off[k] = true; tries[k]?.(true); world.parts(); if (k === 'soldiers') for (const p of team) world.scene.remove(p.v.group); block(); const [ms, mine] = block(); all[k].push(ms); if (k === 'all') own.push(mine); Q.off[k] = false; tries[k]?.(false); if (k === 'soldiers') for (const p of team) world.scene.add(p.v.group); } await new Promise((r) => setTimeout(r)); }
    world.parts(); block(); const full = mid(all.all); out.push({ tick, all: full, again: mid(all.again), own: mid(own), draws: renderer.info.render.calls, tris: renderer.info.render.triangles, bits: fight.bits.length, less: Object.fromEntries([...list, ...Object.keys(tries)].map((k) => [k, r2(full - mid(all[k]))])) });
  }
  return JSON.stringify({ pixels: `${canvas.width}x${canvas.height}`, layout, out });
};
const next = () => new Promise(requestAnimationFrame);
// Feed recorded server messages through the same decoder and collision updates as a match.
function replay(events) {
  const client = new Client({ onBroke: (o) => world.broke(o) });
  client.map = map;
  return (frame) => {
    for (const { tick, bytes } of events) if (tick === frame) {
      const r = new Reader(bytes);
      client.net.message(r.u8(), r);
    }
  };
}
async function run(seconds) {
  const events = query.has('village') && window.demolition, demolish = events && replay(events), debris = [], lead = 90;

  for (const b of document.querySelectorAll('button')) b.disabled = true; reset(); for (let i = 0; i < 90; i++) { advance(); draw(fresh()); await next(); }   // warm up
  const pace = new Pace(), part = PART ??= new Part(renderer), sharp = []; part.set(1, innerWidth, innerHeight);
  const m = fresh(); let last = await next(), start = last, hidden = false; const first = [], end = [], minutes = []; let from = 0, gpuFrom = 0;
  const minute = () => { const g = m.gaps.slice(from), u = m.gpu.slice(gpuFrom); minutes.push(`${minutes.length + 1}: ${Math.round(1000 / stats(g).avg)} fps, slowest 1% ${Math.round(1000 / stats(g).p99)}${u.length ? `, gpu ${r2(stats(u).p50)} ms` : ''}`); from = m.gaps.length; gpuFrom = m.gpu.length; };   // (does it slow down as it gets hot?)
  while (last - start < seconds * 1000) { if (tick % LOOP === 0) reset();
    if (events) {
      const t = performance.now();
      demolish(m.gaps.length - lead);
      world.ruins.update(1 / 60, camera);
      debris.push(performance.now() - t);
    }
    advance(); draw(m); const now = await next(), gap = now - last; last = now; hidden ||= document.hidden; m.gaps.push(gap); sharp.push(pace.scale); if (!query.has('full')) { const u = m.gpu.slice(-4); pace.gpu = u.length ? stats(u).avg : null; if (pace.frame(gap)) part.set(pace.scale, innerWidth, innerHeight); } if (now - start >= (minutes.length + 1) * 60000) minute(); if (now - start < 15000) first.push(gap); if (now - start > (seconds - 15) * 1000) end.push(gap); if (m.gaps.length % 30 === 0) $('#msg').textContent = `Running: ${Math.round(seconds - (now - start) / 1000)} s left. Keep this tab in view.`; }
  const g = stats(m.gaps), fps = (v) => Math.round(1000 / stats(v).avg);
  const res = { seconds, fps: Math.round(1000 / g.avg), fpsFirst15s: fps(first), fpsLast15s: fps(end), slowest1pctFps: Math.round(1000 / g.p99), sharpness: r2(stats(sharp).avg), sharpnessLeast: r2(Math.min(...sharp)), lateFramesPct: r2(m.gaps.filter((v) => v > 20).length / m.gaps.length * 100), submitMs: r2(stats(m.submit).p50), gpuMs: m.gpu.length ? r2(stats(m.gpu).p50) : null, gpuP99Ms: m.gpu.length ? r2(stats(m.gpu).p99) : null, ...work(m), ...(minutes.length ? { minutes } : {}), pixels: `${canvas.width}x${canvas.height}`, gpu: gpu(), browser: navigator.userAgent.match(/(Edg|Chrome|Firefox|Version)\/[\d.]+/)?.[0] };
  if (base) res.base = base;
  if (hidden) res.hidden = true;
  if (events) {
    const fall = lead + events.at(-1).tick;
    const during = (values) => values.slice(fall, fall + 360), gaps = during(m.gaps);
    res.village = {
      frames: gaps.length, late: gaps.filter((v) => v > 20).length,
      gapP99Ms: r2(stats(gaps).p99), worstMs: r2(stats(gaps).max),
      debrisP99Ms: r2(stats(during(debris)).p99), debrisMaxMs: r2(stats(during(debris)).max),
      gpuP99Ms: m.gpu.length ? r2(stats(during(m.gpu)).p99) : null,
      trianglesMax: stats(during(m.tris)).max, pending: world.ruins.waits.length,
    };
  }
  $('#msg').textContent = hidden ? 'The tab was hidden for part of the run, so this result is not reliable. Run it again.' : `${res.fps} fps on average, ${res.fpsLast15s} at the end. The goal is 60.`; $('#out').textContent = JSON.stringify(res, null, 1); window.RESULT = res; part.set(1, innerWidth, innerHeight); $('#copy').hidden = false; for (const b of document.querySelectorAll('button')) b.disabled = false;
}
for (const b of document.querySelectorAll('[data-s]')) b.onclick = () => run(Number(b.dataset.s));
$('#copy').onclick = async () => { try { await navigator.clipboard.writeText($('#out').textContent); $('#copy').textContent = 'Copied'; } catch { getSelection().selectAllChildren($('#out')); $('#msg').textContent = 'Press Ctrl or Cmd + C to copy the selected result.'; } };
try {
  const r = query.has('draft') ? await fetch(`/api/editor/drafts/${query.get('draft')}`, { headers: { 'x-game03-editor': '1' } }) : await fetch('/map/current'); if (!r.ok) throw new Error('no map'); map = decodeMap(await r.arrayBuffer()); const v = query.get('at') === 'village' && villageOf(map), at = v ? [v.x, v.z] : query.get('at')?.split(',').map(Number); if (at?.every(Number.isFinite)) map.meta.spawn = { x: at[0], z: at[1] };
  if (base) {
    const fort = map.meta.forts?.[base - 1];
    if (!fort || ['cars', 'tanks', 'new'].some((k) => query.get(k) === '0')) throw new Error('Base fight needs a fort and all vehicles enabled');
    map.meta.spawn = { x: fort[0], z: fort[1] };
    map.guns = gunsOf(map);
    for (const g of map.guns) g.team = g.base + 1;
  }
  A = await loadSoldierAssets(renderer); await loadRock(renderer); if (query.get('films') !== '0') await loadFilms(renderer); await loadPhysics(); A.physics = new Physics(map);
  await loadHouses(renderer);
  world = new World(map, { grass: query.get('grass') !== '0' });
  if (base || query.has('street')) {
    world.lamplight = lamps = new Lamps(world.scene);
    lamps.set(map);
  }
  if (query.get('trees') !== '0') world.addTrees(await loadTrees(renderer));
  if (query.get('cars') !== '0') {
    const kit = await loadCar(renderer, A.lod0);
    cars = CARS.map(() => new CarView(kit, world));
    if (query.get('tanks') !== '0') {
      const heavy = await loadTank(renderer, A.lod0);
      cars.push(...TANKS.map(() => new TankView(heavy, world, () => A.physics)));
      if (query.get('new') !== '0') {
        const heli = await loadHeli(renderer, A.lod0), lift = await loadTransport(renderer, A.lod0);
        for (let n = 0; n < FLIERS; n++) cars.push(flies(n, 0).kind === 3 ? new TransportView(lift, world, () => A.physics) : new HeliView(heli, world, () => A.physics));
        const guns = await loadGuns(renderer);
        if (base) {
          camp = new BaseView(world.scene);
          camp.open(map);

          depots = new DepotView(world.scene);
          posts = new EmplacementView(world.scene, guns);
        }
        guards = new SentryView(world.scene, guns);
        laid = new ChargeView(world.scene, A.tools);
      }
    }
  }
  window.FIGHT = fight = new Fight(world); fight.model = A.weapons[4].scene; fight.can = A.goods.smoke.scene; fight.alone = true; A.step = (...a) => world.step(...a); team = Array.from({ length: SOLDIERS }, (_, i) => { const p = { s: newSoldier(kitOf(i)), v: new SoldierView(A, world.scene) }; p.v.wear(sideOf(i), kitOf(i)); return p; });
  if (query.get('war')) world.front.level = Number(query.get('war'));
  if (query.get('hour') || query.get('weather')) world.air.set({ hour: query.get('hour') ? Number(query.get('hour')) : null, kind: query.get('weather') });
  window.WORLD = world;   // (to switch parts off by hand and see what they cost)
  // Match main.js: compile the debris and shadow programs before measuring the first fall.
  if (query.has('village')) {
    reset();
    draw(fresh());
    warm(renderer, world.scene, camera, () => world.render(renderer, camera));
  }
  const views = new Map(team.map(p => [p.s, p.v]));
  world.soldierView = s => views.get(s);
  if (query.has('tour')) { reset(); draw(fresh()); window.BENCH = { ready: true }; } else if (only) window.BENCH = await workload(only);
  else if (query.has('cost')) window.BENCH = { ready: true }; else if (preview && !query.has('timed')) startPreview(); else { reset(); draw(fresh()); $('#msg').textContent = 'Draws 32 fighting soldiers at full resolution. Plug the computer in, close other tabs and keep this one in view.'; for (const b of document.querySelectorAll('button')) b.disabled = false; }
} catch (e) { console.error(e); window.BENCH = { error: String(e.stack || e) }; $('#msg').textContent = 'The benchmark could not start. Reload the page to try again.'; }


function startPreview() {
  const card = $('#card');
  card.style.width = 'auto';
  card.innerHTML = `<div class="row"><select aria-label="Screen layout"><option value="single">Single</option><option value="vertical">Side by side</option><option value="horizontal">Top and bottom</option></select>
    <button id="replay">Replay</button><button id="time"></button><strong id="rate">Measuring…</strong><button id="exit">Exit</button></div>`;
  const divider = document.createElement('div');
  document.body.append(divider);
  const select = card.querySelector('select');
  select.value = layout;
  let frames, start, night = Number(query.get('hour')) === 23;
  function restart() {
    frames = fresh();
    start = performance.now();
    $('#rate').textContent = 'Measuring…';
  }
  select.onchange = () => {
    layout = select.value;
    size();
    divider.hidden = layout === 'single';
    divider.style.cssText = 'position:fixed;background:#111;pointer-events:none;' +
      (layout === 'vertical' ? 'inset:0 auto 0 50%;width:2px' : 'inset:50% 0 auto;height:2px');
    restart();
  };
  $('#replay').onclick = () => { reset(); restart(); };
  select.onchange();
  const time = $('#time');
  time.textContent = night ? 'Switch to day' : 'Switch to night';
  time.onclick = () => {
    night = !night;
    world.air.set({ hour: night ? 23 : 12, kind: 'clear' });
    time.textContent = night ? 'Switch to day' : 'Switch to night';
    restart();
  };
  $('#exit').onclick = () => { window.close(); setTimeout(() => location.assign('/'), 150); };
  reset();
  function frame(now) {
    if (tick === LOOP) reset();
    advance();
    draw(frames);
    if (now - start >= 1500) {
      $('#rate').textContent = Math.round(frames.draws.length * 1000 / (now - start)) + ' FPS';
      frames = fresh();
      start = now;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
