// The game page: the third-person camera, the HUD, the menu and the panels round the match (net.js), the scene (render/)
// and the controls (controls.js, touch.js).
import * as THREE from 'three';
import { PadMenu } from '/fieldkit/input/menu.js';
import { reloadForUpdate } from '/fieldkit/client/pwa.js';
import { Controls, SLOTS, helpFor, holding } from './controls.js';
import { touchButtons } from './touch.js';
import { canFill, fill, installButton, stayAwake, worker } from './app.js';
import { weaponIcon } from './render/icons.js';
import { lerp } from '/fieldkit/core/math.js';
import { Client } from './net.js';
import { makeRenderer, World } from './render/world.js';
import { loadSoldierAssets, SoldierView } from './render/soldier.js';
import { decodeMap, heightAt, waterAt } from '/shared/terrain.js';
import { BTN, TICK_RATE, isDown, stairAt } from '/shared/sim.js';
import { CLIPS, ID } from '/shared/clips.js';
import { MapView } from './mapview.js';
import { Sound } from './sound.js';
import { KINDS } from '/shared/weather.js';

const $ = (s) => document.querySelector(s), canvas = $('#view'), renderer = makeRenderer(canvas), camera = new THREE.PerspectiveCamera(62, 1, 0.1, 6000);
let world = null, assets = null, mine = null, pendingMap = null, joined = false; const others = new Map(), seen = new Set();
const sound = new Sound(); const say = (t) => { $('#say').hidden = !t; if (t) $('#say').textContent = t; };

async function useMap(hash) {
  const r = await fetch(`/map/${hash}`); if (!r.ok) return; const map = decodeMap(await r.arrayBuffer());
  if (!world) { world = new World(map); world.front.level = warLevel(); assets.splash = (...a) => world.spray.splash(...a); assets.step = (...a) => world.step(...a); world.front.on = world.life.on = (...a) => sound.happen(...a); world.onStep = (x, z, speed, on) => sound.step(x, z, speed, on, heightAt(world.map, x, z)); renderer.compile(world.scene, camera); } else { world.setMap(map); for (const o of others.values()) o.dispose(); others.clear(); }
  mine ??= new SoldierView(assets, world.scene); mine.lastY = null; input.orders.reset(); client.ready(hash, map); input.yaw = 0; input.pitch = 0;
}
const client = new Client({
  onMap: (hash) => { pendingMap = assets ? useMap(hash) : hash; },
  onKick: (why) => { joined = false; input.enabled = false; $('#start').hidden = false; playing(false); if (why === 'out of date' && reloadForUpdate({ key: 'game03.update' })) { $('#msg').textContent = 'The game was updated. Loading the new version…'; return; } $('#msg').textContent = why === 'out of date' ? 'The game was updated, but the new version isn’t here yet. Trying again in a moment.' : why === 'server full' ? 'The server is full. Try again in a while.' : why; },
  onStatus: (s) => { if (joined) say(s === 'open' ? '' : 'Connection lost. Reconnecting…'); },
});
const input = new Controls(canvas, client.s, (what) => ({ map: () => dropMap($('#drop').hidden), weather: () => weather($('#weather').hidden), clips: () => panel($('#clips').hidden), help: () => help($('#keys').hidden) })[what]?.());
loadSoldierAssets(renderer).then((a) => { assets = a; SLOTS.forEach((q) => { const w = a.weapons[q.slot]; if (w && q.slot < 4) cells.get(q.slot).pic.replaceChildren(weaponIcon(renderer, w.scene)); }); const g = weaponIcon(renderer, a.weapons[4].scene, 40, 40); cells.get('grenade').pic.replaceChildren(g); fingers.all.grenade.replaceChildren(weaponIcon(renderer, a.weapons[4].scene, 40, 40)); $('#msg').textContent = 'Walk the terrain and try every animation on the test course.'; $('#go').disabled = false; if (new URLSearchParams(location.search).has('auto')) enter(); },
  (e) => { console.error(e); $('#msg').textContent = 'The soldier could not be loaded. Reload the page to try again.'; });
$('#name').value = localStorage.getItem('game03.name') || '';
// ---- where to drop in: chosen before entering, and with M while playing ----
const first = new MapView($('#where'), (p, moved) => { client.place = p; $('#place').textContent = moved ? 'You can’t stand there, so you’ll land at the nearest place you can.' : 'You’ll land here. Choose somewhere else to change it.'; });
const again = new MapView($('#drop'), (p) => { client.drop(p); fresh = true; input.orders.reset(); dropMap(false); });
fetch('/map/current').then(async (r) => { if (r.ok) first.show(decodeMap(await r.arrayBuffer())); }).catch(() => { $('#place').textContent = 'The server can’t be reached. Check your connection and reload.'; });
let fresh = false;   // just dropped in: nothing carries over from where the soldier was
// ---- one thing open at a time: the menu, the drop map or a panel. The mouse is let go while it is, and taken back after ----
const SHEETS = ['#menu', '#drop', '#weather', '#clips'], sheet = () => SHEETS.map($).find((e) => !e.hidden) || null;
function show(id, open) { if (open === !$(id).hidden) return false; for (const s of SHEETS) $(s).hidden = !(open && s === id); if (open) document.body.dataset.sheet = id.slice(1); else delete document.body.dataset.sheet; if (open) { document.exitPointerLock?.(); fingers.let(); } else { document.activeElement?.blur?.(); if (input.mode === 'kbm') input.requestLock(); } return true; }
function dropMap(open) { if (open && !client.alive) return; if (show('#drop', open) && open) { again.show(world.map, client.s); again.box.focus(); } }
function menu(open) { if (show('#menu', open) && open) { controlsList(); $('#resume').focus({ preventScroll: true }); } }
addEventListener('keydown', (e) => { if (e.code === 'Escape' && joined && !input.locked && performance.now() - input.unlockedAt > 200) { if (sheet()) show('#' + sheet().id, false); else menu(true); } });
input.onLockChange = (on) => { if (!on && joined && !sheet() && document.hasFocus()) menu(true); };   // Esc gives the mouse back: that is the menu
function enter() { if (joined) return; joined = true; const n = $('#name').value.trim() || 'Soldier'; localStorage.setItem('game03.name', n); $('#start').hidden = true; playing(true); input.enabled = true; sound.init(); client.connect(n); stayAwake(); if (input.isTouch && canFill() && !document.fullscreenElement) fill(); }
function playing(on) { document.body.classList.toggle('playing', on); for (const id of ['#hud', '#dot', '#slots']) $(id).hidden = !on; help(on && localStorage.getItem('game03.help') !== '0', false); }
$('#start form').addEventListener('submit', (e) => { e.preventDefault(); enter(); if (input.mode === 'kbm') input.requestLock(); });

// ---- what is on the screen for each way of playing ----
const cells = new Map(); for (const q of [...SLOTS, { slot: 'grenade', name: 'Grenade', key: 'G', pad: 4 }]) {   // what is in hand, and what else there is
  const b = document.createElement('button'); b.type = 'button'; b.tabIndex = -1; b.innerHTML = '<kbd></kbd><span class="pic"></span><span class="name"></span>'; b.lastChild.textContent = q.name; b.setAttribute('aria-label', q.name);
  b.onclick = () => { if (q.slot === 'grenade') fingers.all.grenade.click(); else input.do('take', q.slot); b.blur(); }; $('#slots').append(b); cells.set(q.slot, { b, q, pic: b.children[1], cap: b.children[0] });
}
cells.get(4).pic.innerHTML = '<svg viewBox="0 0 24 24"><path class="f" d="M21 6.200a5 5 0 0 1-6.600 5.600L7.200 19a2.100 2.100 0 0 1-3-3l7.200-7.200A5 5 0 0 1 17 2.200l-3 3 .6 2.600 2.600.6z"/></svg>';   // (until the tool has a model)
const fingers = touchButtons($('#touch'), input, { menu: () => menu(true) });
const keysHtml = (box, rows) => { box.replaceChildren(...rows.map(([what, keys]) => { const d = document.createElement('div'), t = document.createElement('span'), k = document.createElement('span'); t.textContent = what; for (const c of keys) { const e = document.createElement('kbd'); e.textContent = c; k.append(e); } d.append(t, k); return d; })); };
function controlsList() { const m = input.mode; $('#controls').parentElement.hidden = m === 'touch'; if (m !== 'touch') keysHtml($('#controls'), helpFor(m, input.padStyle)); }
function help(open, keep = true) { $('#keys').hidden = !open; if (keep) localStorage.setItem('game03.help', open ? '1' : '0'); }
function device() {   // the hints follow what the player is using
  const m = input.mode; document.body.dataset.mode = m; $('#touch').classList.toggle('on', m === 'touch'); if (m !== 'touch') { fingers.let(); keysHtml($('#keys'), helpFor(m, input.padStyle)); } controlsList(); count();
  for (const { q, cap } of cells.values()) cap.textContent = m === 'pad' ? input.padLabel(q.pad) : q.key;
  if (!client.place) $('#place').textContent = m === 'pad' ? 'Move the marker with the right stick to choose where you drop in.' : 'Choose on the map where you drop in.';
  for (const e of document.querySelectorAll('[data-pad]')) { e.dataset.key ??= e.textContent; e.textContent = m === 'pad' ? input.padLabel(Number(e.dataset.pad)) : e.dataset.key; }
}
input.onDevice = device;
const padMenu = new PadMenu(input, { onBack: (root) => { if (root.id === 'start') return false; show('#' + root.id, false); return true; } });
let settled = true;
function pads(dt) {   // the gamepad: menus and maps while one is up, the soldier otherwise
  const root = $('#start').hidden ? sheet() : $('#start'); input.blockGame = !!root; input.still = !joined || root === $('#menu') || root === $('#drop') || (!!root && input.mode !== 'kbm');
  input.pollGamepad(dt, { menuKey: 'PadMenu' }); if (input.consume('PadMenu') && joined) { if (root) show('#' + root.id, false); else menu(true); return; }
  if (input.device !== 'pad') return padMenu.update(null); const [x, y, rx, ry] = root === $('#start') || root === $('#drop') ? input.sticks() : [0, 0, 0, 0], v = 260 * dt;
  if (root === $('#drop')) { padMenu.update(null); again.nudge(x * v, y * v); if (input.consume('PadA')) again.take(); else if (input.consume('PadB')) show('#drop', false); return; }
  if (root === $('#start')) { first.nudge(rx * v, ry * v); if (rx || ry) settled = false; else if (!settled) { settled = true; first.take(); } }
  padMenu.update(root, root?.id === 'start' ? $('#go') : root?.id === 'menu' ? $('#resume') : null);
}
// ---- the menu ----
$('#resume').onclick = () => menu(false); $('#toMap').onclick = () => dropMap(true); $('#toWeather').onclick = () => weather(true); $('#toClips').onclick = () => panel(true); for (const b of document.querySelectorAll('.close')) b.onclick = () => show('#' + b.closest('.panel').id, false);
$('#fill').hidden = !canFill(); $('#fill').onclick = fill; installButton($('#install'), $('#installNote'));
$('#sens').value = input.sens; $('#sens').oninput = (e) => { input.sens = Number(e.target.value); localStorage.setItem('game03.sens', String(input.sens)); $('#sensOut').textContent = input.sens.toFixed(2); }; $('#sensOut').textContent = input.sens.toFixed(2);
$('#invert').checked = input.invertY; $('#invert').onchange = (e) => { input.invertY = e.target.checked; localStorage.setItem('game03.invert', input.invertY ? '1' : '0'); };
document.addEventListener('visibilitychange', () => { if (joined) stayAwake(); });
worker(() => { if (!joined) location.reload(); else $('#news').hidden = false; }); $('#news').onclick = () => location.reload();
addEventListener('pointerdown', () => { if (joined) sound.init(); });   // (a browser may stop the sound until something is clicked)
function panel(open) { show('#clips', open); }
// ---- the weather panel: for trying things out; only this page sees it ----
function weather(open) { show('#weather', open); }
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
  CLIPS.forEach((c, i) => { if (used.has(i) || !re.test(c.name) || (title === 'Moving' && /medium|light|heavy/.test(c.name))) return; used.add(i); const b = document.createElement('button'); b.type = 'button'; b.textContent = c.name.replaceAll('_', ' '); b.onclick = () => { input.orders.want = null; input.orders.cmd = i + 1; b.blur(); }; buttons.set(i + 1, b); g.append(b); }); $('#list').append(h, g);
}
const count = () => { $('#count').textContent = `${seen.size} of ${CLIPS.length} seen. Choose one to play it; move to stop it, ${input.mode === 'touch' ? 'Get up' : input.mode === 'pad' ? input.padLabel(2) : 'E'} to get up.`; }; count();
const mark = (id) => { if (id && !seen.has(id)) { seen.add(id); buttons.get(id)?.classList.add('seen'); count(); } };

// the weapon bar, the use button and the crosshair, touched only when something changed
const shown = {}; const once = (k, v, f) => { if (shown[k] !== v) { shown[k] = v; f(v); } };
function hud(s) {
  const down = isDown(s), use = down ? 'Get up' : ''; once('slot', input.orders.want ?? holding(s), (k) => { for (const [id, c] of cells) c.b.classList.toggle('on', id === k); }); once('throw', s.act === ID.grenade_throw, (on) => cells.get('grenade').b.classList.toggle('on', on));
  once('use', use + input.mode + input.padStyle, () => { $('#use').hidden = !use || input.mode === 'touch'; $('#use').lastChild.textContent = use; }); once('dot', down, (d) => $('#dot').classList.toggle('off', d));
  once('click', joined && client.alive && input.mode === 'kbm' && !input.locked && !input.free && !sheet(), (on) => { $('#click').hidden = !on; });
  fingers.show({ aim: input.finger.aim, crouch: input.orders.crouch, use });
}

// ---- the frame ----
const was = { x: 0, z: 0, w: 0 }, eye = new THREE.Vector3(), focus = new THREE.Vector3(); let acc = 0, last = performance.now(), aim = 0, height = 1.55, frames = 0, fpsAt = last, fps = 0, time = 0, scale = 1, slow = 0;
function size() { const p = Math.min(devicePixelRatio || 1, 2) * scale, k = Math.min(1, Math.sqrt((matchMedia('(pointer: coarse)').matches ? 1.15e6 : 2.3e6) / (innerWidth * innerHeight * p * p))); renderer.setPixelRatio(p * k); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', size); size();
function look(s, off, dt) {   // over the right shoulder, pulled in before anything solid (firing brings the weapon up without coming closer)
  aim = lerp(aim, s.aim && s.buttons & BTN.AIM ? 1 : 0, 1 - Math.exp(-dt * 11)); height = lerp(height, isDown(s) ? 0.7 : s.crouch ? 1.12 : 1.58, 1 - Math.exp(-dt * 9));
  const y = input.yaw, p = input.pitch, fx = Math.sin(y) * Math.cos(p), fy = Math.sin(p), fz = Math.cos(y) * Math.cos(p), side = lerp(0.42, 0.66, aim), dist = lerp(3.3, 1.55, aim);
  focus.set(s.x + off[0] - Math.cos(y) * side, s.y + off[1] + mine.lift + height, s.z + off[2] + Math.sin(y) * side); let d = dist;
  for (let t = 0.3; t <= dist; t += 0.15) { const x = focus.x - fx * t, z = focus.z - fz * t, w = waterAt(world.map, x, z), floor = Math.max(heightAt(world.map, x, z) + 0.25, w === null ? -1e9 : w + 0.2); if (focus.y - fy * t < floor) { d = Math.max(0.3, t - 0.15); break; } }
  eye.set(focus.x - fx * d, focus.y - fy * d, focus.z - fz * d); camera.position.copy(eye); camera.lookAt(eye.x + fx, eye.y + fy, eye.z + fz); const f = lerp(62, 46, aim); if (Math.abs(f - camera.fov) > 0.05) { camera.fov = f; camera.updateProjectionMatrix(); }
}
function frame(now) {
  requestAnimationFrame(frame); const raw = now - last, dt = Math.min(0.1, raw / 1000); last = now; time += dt; pads(dt); acc = Math.min(acc + dt, 0.2);
  for (; acc >= 1 / TICK_RATE; acc -= 1 / TICK_RATE) {
    if (client.input(input.tick())) input.orders.sent();
  }
  client.frame(dt); input.endFrame(); if (!world || !mine || !client.map) return;
  const s = client.s; if (fresh && (Math.hypot(s.x - was.x, s.z - was.z) > 3 || (was.w && !s.weapon && !s.act))) { fresh = false; input.orders.reset(); mine.lastY = null; mine.lift = 0; client.offset.fill(0); } was.x = s.x; was.z = s.z; was.w = s.weapon; mine.group.visible = client.alive; if (client.alive) { look(s, client.offset, dt); mine.update(s, dt, world.map, camera.position, client.offset); mark(s.act); if (mine.low.id) mark(mine.low.id); if (mine.up.id) mark(mine.up.id); if (s.hit && s.hitN) mark(CLIPS.findIndex((c) => c.name === 'hit_head') + s.hit); }
  const here = new Set(), bodies = client.alive ? [s] : []; for (const o of client.others()) { here.add(o.id); let v = others.get(o.id); if (!v) others.set(o.id, (v = new SoldierView(assets, world.scene))); v.update(o, dt, world.map, camera.position); bodies.push(o); }
  for (const [id, v] of others) if (!here.has(id)) { v.dispose(); others.delete(id); }
  if (!$('#drop').hidden) again.people(s, bodies.filter((b) => b !== s));
  world.update(camera, s, time, bodies, client.net.serverTick() / TICK_RATE); world.render(renderer, camera); sound.update(world, camera, input.yaw, time, dt);
  if (!$('#weather').hidden) { const h = world.air.w.hour; $('#time').textContent = clock(h); if (fixed.hour === null) $('#hour').value = h; }
  for (const [id, b] of buttons) b.classList.toggle('now', id === s.act);
  input.adsAmount = aim; hud(s);
  // too slow for a while: fewer pixels; comfortable again: more
  slow = document.hidden || raw > 200 ? slow : lerp(slow, raw > 19 ? 1 : 0, 0.02); if (slow > 0.6 && scale > 0.6) { scale -= 0.1; slow = 0.2; size(); }
  frames++; if (now - fpsAt > 500) { fps = Math.round(frames * 1000 / (now - fpsAt)); frames = 0; fpsAt = now; const c = CLIPS[(s.act || mine.low.id) - 1]; $('#hud').textContent = `${fps} fps   ${Math.round(client.net.rtt)} ms   ${client.last?.players.size || 1} here\n${world.map.meta.name}   ${c ? c.name.replaceAll('_', ' ') : ''}`; }
}
device();
export const G = { client, input, renderer, camera, get world() { return world; }, get mine() { return mine; }, others, seen, sound, get free() { return input.free; }, set free(v) { input.free = v; }, do: (c) => { input.orders.cmd = c; }, crouch: (v) => { input.orders.crouch = v; }, fps: () => fps, stairAt }; window.G3 = G;
requestAnimationFrame(frame);
