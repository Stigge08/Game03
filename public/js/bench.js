// The benchmark page: 32 soldiers fighting on the real map, drawn by the game's own code with no server in between.
// Every frame is one tick of the fight whatever the frame rate, so each run does the same work and runs compare.
//   buttons        a real run: frame rates on this computer
//   ?grass=0       without grass, to see what it costs
//   ?at=15,96      the fight somewhere else: there, in the woods
//   ?trees=0       without trees
//   ?films=0       explosions and fire made of puffs, as before the films
//   ?hour=22&weather=storm   at that hour, in that weather (their names: shared/weather.js); otherwise the match's first minutes
//   ?war=1   how much war there is in the distance, 0 to 1
//   ?frames=40     the workload only, for CI (no graphics card there): 40 frames spread over the fight, then window.BENCH
import * as THREE from 'three';
import { makeRenderer, World } from './render/world.js';
import { loadSoldierAssets, SoldierView } from './render/soldier.js';
import { loadTrees } from './render/trees.js';
import { loadNature } from './render/nature.js';
import { loadRock } from './render/rock.js';
import { loadFilms } from './render/films.js';
import { decodeMap, heightAt } from '/shared/terrain.js';
import { newSoldier, spawnSoldier, step } from '/shared/sim.js';
import { Fight } from './render/fight.js';
import { Physics, loadPhysics } from '/shared/physics.js';
import { CARS, SOLDIERS, LOOP, drives, place, orders } from './bench-script.js';
import { CarView, loadCar } from './render/car.js';
import { drive, newCar, travels } from '/shared/car.js';

const $ = (s) => document.querySelector(s), canvas = $('#view'), renderer = makeRenderer(canvas), camera = new THREE.PerspectiveCamera(62, 1, 0.1, 6000), query = new URLSearchParams(location.search), only = Number(query.get('frames')) || 0;
let map, world, team, tick, fight, A, cars = [];
function size() { const p = Math.min(devicePixelRatio || 1, 2), k = Math.min(1, Math.sqrt(2.3e6 / (innerWidth * innerHeight * p * p))); renderer.setPixelRatio(p * k); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }   // (as the game, at its full resolution)
addEventListener('resize', size); size();
function reset() { tick = 0; map.trees.down.clear(); const at = map.meta.spawn; map.cars = cars.map((_, i) => { const c = newCar(map, at.x + CARS[i][0], at.z + CARS[i][1], CARS[i][2]); c.travel = travels(c); return c; }); team.forEach((p, i) => { spawnSoldier(p.s, map, place(i)); p.v.lastY = null; }); }
function advance() { map.cars.forEach((c, i) => { const o = drives(i, tick); c.seats[0] = o ? 1 : 0; drive(map, c, o); c.travel = travels(c); }); for (let i = 0; i < SOLDIERS; i++) step(map, team[i].s, { seq: 0, ...orders(i, tick) }, (b) => (b.nade ? fight.nade(b, false, i) : fight.shot(b, team[i].v, false, i))); tick++; }
const sight = new THREE.Frustum(), PV = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 3), v0 = (p) => p === team[0];
function pose() { A.physics.step(1 / 60); camera.updateMatrixWorld(); sight.setFromProjectionMatrix(PV.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); for (const p of team) { ball.center.set(p.s.x, p.s.y + 1, p.s.z); const t = v0(p) ? 1 / 60 : p.v.due(p.s, 1 / 60, camera.position, sight.intersectsSphere(ball), 1, false); if (t) p.v.update(p.s, t, map, camera.position); }   // (as main.js does it)
  world.timber(map.trees.down, 1 / 60, camera.position); world.park(cars, map.cars, -1, null, 1 / 60, camera.position); fight.update(1 / 60, map, team.map((p, i) => Object.assign(p.s, { id: i })), camera.position); }
function look() {   // from behind the middle of it, turning slowly: the crowd comes and goes
  const c = map.meta.spawn, a = 0.5 + Math.sin(tick / LOOP * Math.PI * 2) * 0.9, x = c.x - Math.sin(a) * 6, z = c.z - Math.cos(a) * 6, y = heightAt(map, x, z) + 2.1; camera.position.set(x, y, z); camera.lookAt(x + Math.sin(a) * 10, y - 0.6, z + Math.cos(a) * 10);
}
const stats = (v) => { const s = [...v].sort((a, b) => a - b), q = (p) => s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? 0; return { avg: v.reduce((a, b) => a + b, 0) / (v.length || 1), p50: q(0.5), p99: q(0.99), max: s[s.length - 1] ?? 0 }; }, r2 = (v) => Math.round(v * 100) / 100;
function draw(m) {   // one frame, timed
  const t0 = performance.now(); pose(); const t1 = performance.now(); look(); world.update(camera, team[0].s, tick / 60, team.map((p) => p.s)); clocked(m, () => world.render(renderer, camera)); const t2 = performance.now(); m.anim.push(t1 - t0); m.submit.push(t2 - t1); m.draws.push(renderer.info.render.calls); m.tris.push(renderer.info.render.triangles);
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

async function workload(frames) {
  reset(); look(); for (let i = 0; i < 60; i++) world.update(camera, team[0].s, 0); const m = fresh(), every = Math.floor(LOOP / frames);
  for (let i = 0; i < LOOP; i++) { advance(); if (i % every === every - 1) { draw(m); await new Promise((r) => setTimeout(r)); } else { const t = performance.now(); pose(); m.anim.push(performance.now() - t); } }
  return { soldiers: SOLDIERS, frames, ...work(m) };
}
const next = () => new Promise(requestAnimationFrame);
async function run(seconds) {
  for (const b of document.querySelectorAll('button')) b.disabled = true; reset(); for (let i = 0; i < 90; i++) { advance(); draw(fresh()); await next(); }   // warm up
  const m = fresh(); let last = await next(), start = last, hidden = false; const first = [], end = [], minutes = []; let from = 0, gpuFrom = 0;
  const minute = () => { const g = m.gaps.slice(from), u = m.gpu.slice(gpuFrom); minutes.push(`${minutes.length + 1}: ${Math.round(1000 / stats(g).avg)} fps, slowest 1% ${Math.round(1000 / stats(g).p99)}${u.length ? `, gpu ${r2(stats(u).p50)} ms` : ''}`); from = m.gaps.length; gpuFrom = m.gpu.length; };   // (does it slow down as it gets hot?)
  while (last - start < seconds * 1000) { if (tick % LOOP === 0) reset(); advance(); draw(m); const now = await next(), gap = now - last; last = now; hidden ||= document.hidden; m.gaps.push(gap); if (now - start >= (minutes.length + 1) * 60000) minute(); if (now - start < 15000) first.push(gap); if (now - start > (seconds - 15) * 1000) end.push(gap); if (m.gaps.length % 30 === 0) $('#msg').textContent = `Running: ${Math.round(seconds - (now - start) / 1000)} s left. Keep this tab in view.`; }
  const g = stats(m.gaps), fps = (v) => Math.round(1000 / stats(v).avg);
  const res = { seconds, fps: Math.round(1000 / g.avg), fpsFirst15s: fps(first), fpsLast15s: fps(end), slowest1pctFps: Math.round(1000 / g.p99), lateFramesPct: r2(m.gaps.filter((v) => v > 20).length / m.gaps.length * 100), submitMs: r2(stats(m.submit).p50), gpuMs: m.gpu.length ? r2(stats(m.gpu).p50) : null, gpuP99Ms: m.gpu.length ? r2(stats(m.gpu).p99) : null, ...work(m), ...(minutes.length ? { minutes } : {}), pixels: `${canvas.width}x${canvas.height}`, gpu: gpu(), browser: navigator.userAgent.match(/(Edg|Chrome|Firefox|Version)\/[\d.]+/)?.[0] };
  $('#msg').textContent = hidden ? 'The tab was hidden for part of the run, so this result is not reliable. Run it again.' : `${res.fps} fps on average, ${res.fpsLast15s} at the end. The goal is 60.`; $('#out').textContent = JSON.stringify(res, null, 1); window.RESULT = res; $('#copy').hidden = false; for (const b of document.querySelectorAll('button')) b.disabled = false;
}
for (const b of document.querySelectorAll('[data-s]')) b.onclick = () => run(Number(b.dataset.s));
$('#copy').onclick = async () => { try { await navigator.clipboard.writeText($('#out').textContent); $('#copy').textContent = 'Copied'; } catch { getSelection().selectAllChildren($('#out')); $('#msg').textContent = 'Press Ctrl or Cmd + C to copy the selected result.'; } };
try {
  const r = await fetch('/map/current'); if (!r.ok) throw new Error('no map'); map = decodeMap(await r.arrayBuffer()); const at = query.get('at')?.split(',').map(Number); if (at) map.meta.spawn = { x: at[0], z: at[1] }; A = await loadSoldierAssets(renderer); await loadRock(renderer); if (query.get('films') !== '0') await loadFilms(renderer); await loadPhysics(); A.physics = new Physics(map);
  world = new World(map, { grass: query.get('grass') !== '0' }); if (query.get('trees') !== '0') world.addTrees(await loadTrees(renderer)); if (query.get('nature') !== '0') world.addNature(await loadNature(renderer)); if (query.get('cars') !== '0') { const kit = await loadCar(renderer, A.lod0); cars = CARS.map(() => new CarView(kit, world)); } window.FIGHT = fight = new Fight(world); fight.model = A.weapons[4].scene; fight.alone = true; A.step = (...a) => world.step(...a); team = Array.from({ length: SOLDIERS }, () => ({ s: newSoldier(), v: new SoldierView(A, world.scene) }));
  if (query.get('war')) world.front.level = Number(query.get('war'));
  if (query.get('hour') || query.get('weather')) world.air.set({ hour: query.get('hour') ? Number(query.get('hour')) : null, kind: query.get('weather') });
  window.WORLD = world;   // (to switch parts off by hand and see what they cost)
  if (only) window.BENCH = await workload(only); else { reset(); draw(fresh()); $('#msg').textContent = 'Draws 32 fighting soldiers at full resolution. Plug the computer in, close other tabs and keep this one in view.'; for (const b of document.querySelectorAll('button')) b.disabled = false; }
} catch (e) { console.error(e); window.BENCH = { error: String(e.stack || e) }; $('#msg').textContent = 'The benchmark could not start. Reload the page to try again.'; }
