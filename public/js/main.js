// The game page: input, the third-person camera, the HUD and the animation panel round the match (net.js) and the
// scene (render/).
import * as THREE from 'three';
import { InputDevices } from '/fieldkit/input/devices.js';
import { lerp } from '/fieldkit/core/math.js';
import { Client } from './net.js';
import { makeRenderer, World } from './render/world.js';
import { loadSoldierAssets, SoldierView } from './render/soldier.js';
import { decodeMap, heightAt, waterAt } from '/shared/terrain.js';
import { BTN, CMD, TICK_RATE, isDown, stairAt } from '/shared/sim.js';
import { CLIPS } from '/shared/clips.js';
import { MapView } from './mapview.js';
import { Sound } from './sound.js';
import { KINDS } from '/shared/weather.js';

const $ = (s) => document.querySelector(s), canvas = $('#view'), renderer = makeRenderer(canvas), camera = new THREE.PerspectiveCamera(62, 1, 0.1, 6000);
const input = new InputDevices(canvas, { sensKey: 'game03.sens', invertKey: 'game03.invert', preventKeys: ['Tab', 'Space', 'AltLeft'], pitchLimit: 1.35 });
let world = null, assets = null, mine = null, cmd = 0, crouch = false, pendingMap = null, joined = false; const others = new Map(), seen = new Set();
const sound = new Sound(); const say = (t) => { $('#say').hidden = !t; if (t) $('#say').textContent = t; };

async function useMap(hash) {
  const r = await fetch(`/map/${hash}`); if (!r.ok) return; const map = decodeMap(await r.arrayBuffer());
  if (!world) { world = new World(map); world.front.level = warLevel(); assets.splash = (...a) => world.spray.splash(...a); assets.step = (...a) => world.step(...a); world.front.on = world.life.on = (...a) => sound.happen(...a); world.onStep = (x, z, speed, on) => sound.step(x, z, speed, on, heightAt(world.map, x, z)); renderer.compile(world.scene, camera); } else { world.setMap(map); for (const o of others.values()) o.dispose(); others.clear(); }
  mine ??= new SoldierView(assets, world.scene); mine.lastY = null; crouch = false; client.ready(hash, map); input.yaw = 0; input.pitch = 0;
}
const client = new Client({
  onMap: (hash) => { pendingMap = assets ? useMap(hash) : hash; },
  onKick: (why) => { $('#start').hidden = false; $('#msg').textContent = why === 'out of date' ? 'The game was updated. Reload the page.' : why === 'server full' ? 'The server is full. Try again in a while.' : why; },
  onStatus: (s) => { if (joined) say(s === 'open' ? '' : 'Connection lost. Reconnecting…'); },
});
loadSoldierAssets(renderer).then((a) => { assets = a; $('#msg').textContent = 'Walk the terrain and try every animation on the test course.'; $('#go').disabled = false; if (new URLSearchParams(location.search).has('auto')) enter(); },
  (e) => { console.error(e); $('#msg').textContent = 'The soldier could not be loaded. Reload the page to try again.'; });
$('#name').value = localStorage.getItem('game03.name') || '';
// ---- where to drop in: chosen before entering, and with M while playing ----
const first = new MapView($('#where'), (p, moved) => { client.place = p; $('#place').textContent = moved ? 'You can’t stand there, so you’ll land at the nearest place you can.' : 'You’ll land here. Click somewhere else to change it.'; });
const again = new MapView($('#drop'), (p) => { client.drop(p); fresh = true; dropMap(false); });
fetch('/map/current').then(async (r) => { if (r.ok) first.show(decodeMap(await r.arrayBuffer())); }).catch(() => {});
let fresh = false;   // just dropped in: nothing carries over from where the soldier was
function dropMap(open) { if (open === !$('#drop').hidden || (open && !client.alive)) return; $('#drop').hidden = !open; if (open) { again.show(world.map); again.box.focus(); document.exitPointerLock?.(); } else input.requestLock(); }
addEventListener('keydown', (e) => { if (e.code === 'Escape' && !$('#drop').hidden) dropMap(false); });
function enter() { if (joined) return; joined = true; const n = $('#name').value.trim() || 'Soldier'; localStorage.setItem('game03.name', n); $('#start').hidden = true; for (const id of ['#hud', '#keys', '#dot']) $(id).hidden = false; input.enabled = true; sound.init(); client.connect(n); }
$('#start form').addEventListener('submit', (e) => { e.preventDefault(); enter(); input.requestLock(); });

// ---- keys that ask for something once ----
const KEYS = { Digit1: CMD.RIFLE, Digit2: CMD.PISTOL, Digit3: CMD.LAUNCHER, KeyR: CMD.RELOAD, KeyG: CMD.GRENADE, KeyK: CMD.DOWN, KeyE: CMD.REVIVE };
input.keyDown = (e) => { if (!joined || e.repeat) return; if (KEYS[e.code]) cmd = KEYS[e.code]; if (e.code === 'KeyC') crouch = !crouch; if (e.code === 'KeyH') $('#keys').hidden = !$('#keys').hidden; if (e.code === 'Tab') panel($('#clips').hidden); if (e.code === 'KeyM') dropMap($('#drop').hidden); if (e.code === 'KeyT') weather($('#weather').hidden); };
addEventListener('pointerdown', () => { if (joined) sound.init(); });   // (a browser may stop the sound until something is clicked)
function panel(open) { $('#clips').hidden = !open; if (open) document.exitPointerLock?.(); else input.requestLock(); }
// ---- the weather panel: for trying things out; only this page sees it ----
function weather(open) { $('#weather').hidden = !open; if (open) document.exitPointerLock?.(); else input.requestLock(); }
const clock = (h) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor(h % 1 * 60)).padStart(2, '0')}`, NAMES = { gale: 'strong wind' }, fixed = { hour: null, kind: null };
const fix = (o) => { Object.assign(fixed, o); world.air.set(o); for (const b of $('#kinds').children) b.classList.toggle('on', b.dataset.k === (fixed.kind || '')); $('#follow').disabled = fixed.hour === null; };
for (const k of ['', ...Object.keys(KINDS)]) { const b = document.createElement('button'); b.type = 'button'; b.dataset.k = k; b.textContent = k ? NAMES[k] || k : 'as in the match'; b.onclick = () => { fix({ kind: k || null }); b.blur(); }; $('#kinds').append(b); } $('#kinds').firstChild.classList.add('on');
$('#hour').oninput = (e) => fix({ hour: Number(e.target.value) }); $('#follow').onclick = () => fix({ hour: null }); $('#volume').value = sound.vol; $('#volume').oninput = (e) => sound.volumeUp(Number(e.target.value));
// how much war there is on the horizon, and whether it is heard: kept for next time
const part = (v) => (v > 0 ? `${Math.round(v * 100)}%` : 'off'), warLevel = () => Number(localStorage.getItem('game03.war') ?? 0.6);
$('#war').value = warLevel(); $('#warOut').textContent = part(warLevel()); $('#war').oninput = (e) => { const v = Number(e.target.value); localStorage.setItem('game03.war', String(v)); world.front.level = v; $('#warOut').textContent = part(v); };
$('#warsound').value = sound.war; $('#warsoundOut').textContent = part(sound.war); $('#warsound').oninput = (e) => { const v = Number(e.target.value); sound.warUp(v); $('#warsoundOut').textContent = part(v); };
const GROUPS = [['Moving', /^(idle|walk|run|crouch|stand|turn|jump|fall|land|stairs)/], ['Vaults', /^vault/], ['Rifle', /medium$/], ['Pistol', /light$/], ['Launcher and grenade', /heavy$|grenade/], ['Hit and down', /^(hit|downed)/]], buttons = new Map(), used = new Set();
for (const [title, re] of GROUPS) {
  const g = document.createElement('div'); g.className = 'grid'; const h = document.createElement('h2'); h.textContent = title;
  CLIPS.forEach((c, i) => { if (used.has(i) || !re.test(c.name) || (title === 'Moving' && /medium|light|heavy/.test(c.name))) return; used.add(i); const b = document.createElement('button'); b.type = 'button'; b.textContent = c.name.replaceAll('_', ' '); b.onclick = () => { cmd = i + 1; b.blur(); }; buttons.set(i + 1, b); g.append(b); }); $('#list').append(h, g);
}
const count = () => { $('#count').textContent = `${seen.size} of ${CLIPS.length} seen. Click one to play it; move to stop it, E to get up.`; }; count();
const mark = (id) => { if (id && !seen.has(id)) { seen.add(id); buttons.get(id)?.classList.add('seen'); count(); } };

// ---- the frame ----
const was = { x: 0, z: 0 }, eye = new THREE.Vector3(), focus = new THREE.Vector3(); let acc = 0, last = performance.now(), aim = 0, height = 1.55, frames = 0, fpsAt = last, fps = 0, time = 0, scale = 1, slow = 0;
function size() { const p = Math.min(devicePixelRatio || 1, 2) * scale, k = Math.min(1, Math.sqrt(2.3e6 / (innerWidth * innerHeight * p * p))); renderer.setPixelRatio(p * k); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', size); size();
function look(s, off, dt) {   // over the right shoulder, pulled in before anything solid
  aim = lerp(aim, s.aim ? 1 : 0, 1 - Math.exp(-dt * 11)); height = lerp(height, isDown(s) ? 0.7 : s.crouch ? 1.12 : 1.58, 1 - Math.exp(-dt * 9));
  const y = input.yaw, p = input.pitch, fx = Math.sin(y) * Math.cos(p), fy = Math.sin(p), fz = Math.cos(y) * Math.cos(p), side = lerp(0.42, 0.66, aim), dist = lerp(3.3, 1.55, aim);
  focus.set(s.x + off[0] - Math.cos(y) * side, s.y + off[1] + mine.lift + height, s.z + off[2] + Math.sin(y) * side); let d = dist;
  for (let t = 0.3; t <= dist; t += 0.15) { const x = focus.x - fx * t, z = focus.z - fz * t, w = waterAt(world.map, x, z), floor = Math.max(heightAt(world.map, x, z) + 0.25, w === null ? -1e9 : w + 0.2); if (focus.y - fy * t < floor) { d = Math.max(0.3, t - 0.15); break; } }
  eye.set(focus.x - fx * d, focus.y - fy * d, focus.z - fz * d); camera.position.copy(eye); camera.lookAt(eye.x + fx, eye.y + fy, eye.z + fz); const f = lerp(62, 46, aim); if (Math.abs(f - camera.fov) > 0.05) { camera.fov = f; camera.updateProjectionMatrix(); }
}
function frame(now) {
  requestAnimationFrame(frame); const raw = now - last, dt = Math.min(0.1, raw / 1000); last = now; time += dt; input.pollGamepad(dt); acc = Math.min(acc + dt, 0.2);
  for (; acc >= 1 / TICK_RATE; acc -= 1 / TICK_RATE) {
    const k = input.keys, d = (a, b) => (k.has(a) ? 1 : 0) - (k.has(b) ? 1 : 0), free = input.locked || G.free; let mx = d('KeyD', 'KeyA'), mz = d('KeyW', 'KeyS'); if (input.gp.mx || input.gp.mz) { mx = input.gp.mx; mz = input.gp.mz; }
    const ok = client.input({ mx, mz, yaw: input.yaw, pitch: input.pitch, buttons: (k.has('Space') ? BTN.JUMP : 0) | (k.has('ShiftLeft') ? BTN.SPRINT : 0) | (k.has('AltLeft') ? BTN.WALK : 0) | (crouch ? BTN.CROUCH : 0) | (input.mouse.r && free ? BTN.AIM : 0), cmd }); if (ok) cmd = 0;
  }
  client.frame(dt); input.endFrame(); if (!world || !mine || !client.map) return;
  const s = client.s; if (fresh && Math.hypot(s.x - was.x, s.z - was.z) > 3) { fresh = false; mine.lastY = null; mine.lift = 0; crouch = false; client.offset.fill(0); } was.x = s.x; was.z = s.z; mine.group.visible = client.alive; if (client.alive) { look(s, client.offset, dt); mine.update(s, dt, world.map, camera.position, client.offset); mark(s.act); if (mine.low.id) mark(mine.low.id); if (mine.up.id) mark(mine.up.id); if (s.hit && s.hitN) mark(CLIPS.findIndex((c) => c.name === 'hit_head') + s.hit); }
  const here = new Set(), bodies = client.alive ? [s] : []; for (const o of client.others()) { here.add(o.id); let v = others.get(o.id); if (!v) others.set(o.id, (v = new SoldierView(assets, world.scene))); v.update(o, dt, world.map, camera.position); bodies.push(o); }
  for (const [id, v] of others) if (!here.has(id)) { v.dispose(); others.delete(id); }
  if (!$('#drop').hidden) again.people(s, bodies.filter((b) => b !== s));
  world.update(camera, s, time, bodies, client.net.serverTick() / TICK_RATE); world.render(renderer, camera); sound.update(world, camera, input.yaw, time, dt);
  if (!$('#weather').hidden) { const h = world.air.w.hour; $('#time').textContent = clock(h); if (fixed.hour === null) $('#hour').value = h; }
  for (const [id, b] of buttons) b.classList.toggle('now', id === s.act);
  // too slow for a while: fewer pixels; comfortable again: more
  slow = document.hidden || raw > 200 ? slow : lerp(slow, raw > 19 ? 1 : 0, 0.02); if (slow > 0.6 && scale > 0.6) { scale -= 0.1; slow = 0.2; size(); }
  frames++; if (now - fpsAt > 500) { fps = Math.round(frames * 1000 / (now - fpsAt)); frames = 0; fpsAt = now; const c = CLIPS[(s.act || mine.low.id) - 1]; $('#hud').textContent = `${fps} fps   ${Math.round(client.net.rtt)} ms   ${client.last?.players.size || 1} here\n${world.map.meta.name}   ${c ? c.name.replaceAll('_', ' ') : ''}`; }
}
export const G = { client, input, renderer, camera, get world() { return world; }, get mine() { return mine; }, others, seen, sound, free: false, do: (c) => { cmd = c; }, crouch: (v) => { crouch = v; }, fps: () => fps, stairAt }; window.G3 = G;
requestAnimationFrame(frame);
