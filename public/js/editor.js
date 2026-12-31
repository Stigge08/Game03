// The map editor (npm run dev only): random land by seeds and sliders, sculpting, saving, and sending it to the match.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { makeRenderer, World } from './render/world.js';
import { loadTrees } from './render/trees.js';
import { loadHouses } from './render/masonry.js';
import { loadRock } from './render/rock.js';
import { plant } from '/shared/trees.js';
import { decodeMap, encodeMap, quantize, dab, heightAt, waterAt, DEFAULTS } from '/shared/terrain.js';
import { KINDS, flood } from '/shared/sea.js';

const $ = (s) => document.querySelector(s), canvas = $('#view'), renderer = makeRenderer(canvas), camera = new THREE.PerspectiveCamera(50, 1, 1, 8000), orbit = new OrbitControls(camera, canvas);
const SLIDERS = [['hills', 'Hills', 0, 1, 0.05], ['mountains', 'Mountains', 0, 1, 0.05], ['peak', 'Peak height', 40, 300, 10], ['lakes', 'Lakes', 0, 6, 1], ['rivers', 'Rivers', 0, 3, 1], ['sea', 'Sea', 0.2, 0.85, 0.05], ['islands', 'Islands', 2, 9, 1], ['beach', 'Beaches', 0, 1, 0.05]], SEEDS = [['seedLand', '#lockLand'], ['seedMountains', '#lockMountains'], ['seedWater', '#lockWater'], ['seedSea', '#lockSea']], ONLY = { sea: ['coast', 'island', 'islands'], beach: ['coast', 'island', 'islands'], islands: ['islands'] };
const H = { 'x-game03-editor': '1' }, params = { ...DEFAULTS }; let map = null, world = null, tool = '', job = 0, undo = [], dirty = false;
const status = (t, bad) => { $('#status').textContent = t; $('#status').classList.toggle('bad', !!bad); };
const api = async (path, o = {}) => { const r = await fetch(`/api/editor/${path}`, { ...o, headers: H }); if (!r.ok) throw new Error(r.status === 404 ? 'The editor only works with "npm run dev", opened on this computer.' : (await r.json()).error); return r; };

await loadHouses(renderer);

// ---- the map on screen ----
const woods = () => { map.trees = plant(map); };   // (they follow the land: trees.js)
function show(m, look) {
  map = m; woods(); if (!world) { world = new World(m, { shadow: 4096, reach: 330, grass: false }); world.land.cast.mesh.castShadow = false;   // (stretched over the whole view it would lie in stripes: hills have their baked shade)
     loadRock(renderer); loadTrees(renderer).then((A) => { woods(); world.addTrees(A); }); } else world.setMap(m); world.thick = 0.00028; world.air.set({ hour: 10, kind: 'fair' }); flag.position.set(m.meta.spawn.x, heightAt(m, m.meta.spawn.x, m.meta.spawn.z), m.meta.spawn.z); world.scene.add(flag, ring);
  if (look) { const h = m.half; orbit.target.set(0, 10, 0); camera.position.set(-h * 0.2, h * 0.95, -h * 1.25); }
  const q = m.meta.params; if (q) Object.assign(params, q); fields(); $('#name').value = m.meta.name === 'untitled' ? $('#name').value : m.meta.name;
}
const flag = new THREE.Group(); { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 26), new THREE.MeshBasicMaterial({ color: 0xf4efe2 })), f = new THREE.Mesh(new THREE.BoxGeometry(12, 7, 0.4), new THREE.MeshBasicMaterial({ color: 0xe2a33b })); p.position.y = 13; f.position.set(6, 22, 0); flag.add(p, f); }
const ring = new THREE.LineLoop(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(64 * 3), 3)), new THREE.LineBasicMaterial({ color: 0xffd27a, depthTest: false })); ring.visible = false; ring.frustumCulled = false;
const remember = () => { undo.push(encodeMap(map)); if (undo.length > 12) undo.shift(); $('#undo').disabled = false; };
const worker = new Worker('/js/generate-worker.js', { type: 'module' }); let timer = 0, first = true;
let generating = false;
function generation(active) {
  generating = active;
  $('#saveLeave').disabled = active;
  $('#saveLeave').textContent = !active && $('#name').value.trim() ? `Save ${$('#name').value.trim()} and leave` : 'Save and leave';
  $('#leaveNote').textContent = active ? 'Generating your map… You can save when it is ready.' : 'Discarding will lose your unsaved map changes.';
}
function cancelGeneration() { clearTimeout(timer); job++; generation(false); }
worker.onerror = () => { generation(false); status('The land could not be made. Reload the page to try again.', true); };
worker.onmessage = ({ data }) => {
  if (data.id !== job) return; if (data.text) return status(`${data.text}…`); if (map) remember(); const m = decodeMap(data.bytes); const name = $('#name').value; m.meta.name = map?.meta.name || 'untitled'; show(m, first); $('#name').value = name; first = false; dirty = true; generation(false);
  const g = m.meta.params, n = [0, 0]; for (let i = 0; i < m.w.length; i++) if (m.w[i] > m.h[i]) n[0]++; status(`New land: ${m.size} m, ${Math.round(n[0] / m.w.length * 100)}% water.${g.lakes || g.rivers ? ' Lakes and rivers go only where the land has room.' : ''}${g.kind === 'inland' ? '' : ' Dig below the sea and it runs in.'}`);
};
function make() { clearTimeout(timer); generation(true); const id = ++job; timer = setTimeout(() => { worker.postMessage({ id, params: { ...params } }); status('Making the land…'); }, 150); }

// ---- the panel ----
for (const [k, title, lo, hi, st] of SLIDERS) { const l = document.createElement('label'); l.innerHTML = `<span>${title}</span><input type="range" id="${k}" min="${lo}" max="${hi}" step="${st}"><span></span>`; $('#sliders').append(l); const i = l.querySelector('input'); i.oninput = () => { params[k] = Number(i.value); fields(); }; i.onchange = make; }
function fields() { for (const [k, , , hi] of SLIDERS) { const i = $(`#${k}`); i.value = params[k]; i.nextElementSibling.textContent = hi <= 1 ? `${Math.round(params[k] * 100)}%` : k === 'peak' ? `${params[k]} m` : params[k]; } for (const [k] of SEEDS) $(`#${k}`).value = params[k]; $('#size').value = params.size; $('#kind').value = params.kind; for (const [k, on] of Object.entries(ONLY)) $(`#${k}`).parentElement.hidden = !on.includes(params.kind); $('#seedSea').parentElement.hidden = params.kind === 'inland'; for (const id of ['#brush', '#power']) $(id).nextElementSibling.textContent = $(id).value + (id === '#brush' ? ' m' : '%'); }
$('#brush').oninput = $('#power').oninput = fields; $('#kind').onchange = () => { params.kind = $('#kind').value; $('#lockKind').checked = true; fields(); make(); };   // (chosen by hand, it is kept)
$('#size').onchange = () => { params.size = Number($('#size').value); first = true; make(); };
for (const [k] of SEEDS) $(`#${k}`).onchange = (e) => { params[k] = Math.max(0, Math.floor(Number(e.target.value) || 0)); make(); };
$('#random').onclick = () => { let any = false; const pick = (l) => l[Math.floor(Math.random() * l.length)]; if (!$('#lockKind').checked) { params.kind = pick(KINDS); params.islands = 3 + Math.floor(Math.random() * 6); params.sea = pick(params.kind === 'coast' ? [0.35, 0.45, 0.55, 0.65] : [0.6, 0.65, 0.7, 0.75]); any = true; } for (const [k, lock] of SEEDS) if (!$(lock).checked) { params[k] = Math.floor(Math.random() * 1e6); any = true; } if (!any) return status('Everything is kept. Untick one to randomize it.', true); fields(); make(); };
$('#undo').onclick = () => { const b = undo.pop(); if (b) { cancelGeneration(); show(decodeMap(b)); dirty = true; status('Undone.'); } $('#undo').disabled = !undo.length; };
function pick(t) { tool = t; for (const b of $('#tools').children) b.classList.toggle('on', b.dataset.t === t); ring.visible = !!t && t !== 'spawn'; } for (const b of $('#tools').children) b.onclick = () => pick(b.dataset.t); pick('');
addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !(e.target instanceof HTMLInputElement)) { e.preventDefault(); $('#undo').click(); } });

// ---- sculpting ----
const ray = new THREE.Raycaster(), hit = new THREE.Vector3(); let drag = null, over = false;
function ground(e) {   // where the pointer meets the land: march the ray, then halve in
  ray.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), camera); const { origin: o, direction: d } = ray.ray, f = (t) => o.y + d.y * t - heightAt(map, o.x + d.x * t, o.z + d.z * t); let a = 0;
  for (let t = 4; t < 5000; t += 4) { const x = o.x + d.x * t, z = o.z + d.z * t; if (Math.abs(x) < map.half && Math.abs(z) < map.half && f(t) < 0) { let b = t; for (let i = 0; i < 10; i++) { const c = (a + b) / 2; if (f(c) < 0) b = c; else a = c; } hit.set(o.x + d.x * b, 0, o.z + d.z * b); hit.y = heightAt(map, hit.x, hit.z); return true; } a = t; } return false;
}
function circle() { const r = Number($('#brush').value), p = ring.geometry.attributes.position; for (let i = 0; i < 64; i++) { const a = i / 32 * Math.PI, x = hit.x + Math.cos(a) * r, z = hit.z + Math.sin(a) * r; p.setXYZ(i, x, heightAt(map, x, z) + 0.6, z); } p.needsUpdate = true; }
canvas.addEventListener('pointerdown', (e) => {
  if (!tool || e.button !== 0 || e.shiftKey || !map || !ground(e)) return; e.stopImmediatePropagation(); canvas.setPointerCapture(e.pointerId); remember();
  if (tool === 'spawn') { const lim = map.half - 21, w = waterAt(map, hit.x, hit.z); if (Math.abs(hit.x) > lim || Math.abs(hit.z) > lim || (w !== null && w > hit.y)) return status('The spawn needs dry land, away from the edge.', true); map.meta.spawn = { x: Math.round(hit.x), z: Math.round(hit.z) }; flag.position.copy(hit); dirty = true; return status('Spawn moved.'); }
  drag = { target: hit.y };
}, { capture: true });
canvas.addEventListener('pointermove', (e) => { over = !!tool && !!map && ground(e); if (over) circle(); ring.visible = over && tool !== 'spawn'; if (drag) e.stopImmediatePropagation(); }, { capture: true });
addEventListener('pointerup', () => { if (!drag) return; drag = null; flood(quantize(map)); world.water.setMap(map); woods(); world.trees?.setMap(map); dirty = true; status('Not saved yet.'); });

// ---- files ----
let saved = { official: [], custom: [], backups: [] }, source = null;   // source: the saved map on screen, null for an older version of one
const taken = (n) => saved.official.includes(n) || saved.custom.includes(n), free = (n) => { for (let i = 2; ; i++) if (!taken(`${n}-${i}`)) return `${n}-${i}`; };
const older = (id) => { const [n, t] = id.split('@'); return `${n}, ${t.slice(0, 10)} ${t.slice(11, 13)}:${t.slice(13, 15)}:${t.slice(15, 17)}`; };
async function list() {
  saved = await (await api('maps')).json(); const { playing } = saved, group = (label, all, text) => { const g = document.createElement('optgroup'); g.label = label; g.append(...all.map((m) => new Option(text(m), m))); return g; }, plain = (m) => (m === playing ? `${m} (playing)` : m), was = $('#maps').value;
  $('#maps').replaceChildren(...[group('Official', saved.official, plain), group('Yours', saved.custom, plain), group('Earlier versions', saved.backups, older)].filter((g) => g.children.length)); if ([...$('#maps').options].some((o) => o.value === was)) $('#maps').value = was; return playing;
}
const typed = () => { const n = $('#name').value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); if (!n) throw new Error('Give the map a name first.'); return n; };
async function save() {
  if (generating) throw new Error('Wait for the new map to finish generating.');
  const n = typed(); if (saved.official.includes(n)) { $('#name').value = free(n); throw new Error(`"${n}" is an official map and stays as it is. Press Save again to save yours as ${$('#name').value}.`); }
  if (n !== source && taken(n) && !confirm(`Replace your saved map "${n}"? The old one is kept under Earlier versions.`)) return null;
  map.meta.name = n; $('#name').value = n; await api(`maps/${n}`, { method: 'POST', body: encodeMap(map) }); dirty = false; source = n; await list(); status(`Saved as ${n}.`); return n;
}
const go = (f) => async () => { try { await f(); } catch (e) { status(e.message, true); } };
const open = async (n) => { const m = decodeMap(await (await api(`maps/${n}`)).arrayBuffer()); if (map) remember(); cancelGeneration(); const old = n.includes('@'), official = saved.official.includes(n); source = old ? null : n; show(m, true); if (official || saved.official.includes(m.meta.name)) $('#name').value = free(m.meta.name); first = false; dirty = false; status(official ? `Opened ${n}, an official map. What you change is saved as your own, ${$('#name').value}.` : `Opened ${old ? older(n) : n}.`); };
$('#save').onclick = go(save); $('#load').onclick = go(() => open($('#maps').value)); $('#play').onclick = go(async () => { const n = !dirty && saved.official.includes(source) ? source : await save(); if (!n) return; await api(`play/${n}`, { method: 'POST' }); await list(); status(`Playing ${n}. The game is open in another tab.`); window.open('/play.html', 'game03'); });
$('#official').onclick = go(async () => {
  if (!dirty && saved.official.includes(source)) throw new Error(`${source} is official already.`); const n = await save(); if (!n) return;
  const as = prompt(`The name "${n}" gets among the official maps. Write the name of an official map to replace it: ${saved.official.join(', ')}.`, n)?.trim(); if (!as) return status(`Saved as ${n}, not made official.`);
  if (saved.official.includes(as) && !confirm(`Replace the official map "${as}" for everyone? The old one is kept under Earlier versions.`)) return; await api(`official/${n}/${encodeURIComponent(as)}`, { method: 'POST' }); await list(); await open(as); status(`${as} is official now. It reaches the others when it is committed.`);
});
const leave = $('#leave');
let savingToLeave = false, leaving = false;
let menuTab;
function toMenu() {
  leaving = true;
  location.assign('/');
}
for (const tab of document.querySelectorAll('#editor-tabs [data-menu]')) tab.onclick = () => {
  menuTab = tab.dataset.menu;
  if (!dirty && !generating) return toMenu();
  generation(generating);
  leave.showModal();
};
$('#stay').onclick = () => leave.close();
$('#discard').onclick = toMenu;
leave.oncancel = e => { if (savingToLeave) e.preventDefault(); };
$('#saveLeave').onclick = async () => {
  savingToLeave = true;
  for (const button of leave.querySelectorAll('button')) button.disabled = true;
  try {
    if (await save()) toMenu();
  } catch (error) {
    leave.close();
    status(error.message, true);
    $('#name').focus();
  } finally {
    savingToLeave = false;
    for (const button of leave.querySelectorAll('button')) button.disabled = false;
  }
};
addEventListener('beforeunload', e => {
  if (!leaving && (dirty || generating)) { e.preventDefault(); e.returnValue = true; }
});

// ---- the frame ----
orbit.maxPolarAngle = 1.5; orbit.minDistance = 20; orbit.maxDistance = 2600; orbit.zoomToCursor = true; const focus = new THREE.Vector3(); let last = performance.now();
function size() { renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5)); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); } addEventListener('resize', size); size();
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(0.05, (now - last) / 1000); last = now; if (!world) return;
  if (drag && over) { const r = Number($('#brush').value), p = Number($('#power').value) / 100; dab(map, tool, hit.x, hit.z, r, tool === 'raise' || tool === 'lower' ? p * dt * 60 : Math.min(1, p * dt * 30), drag.target); world.land.changed(hit.x, hit.z, r); circle(); }
  orbit.update(); const min = heightAt(map, camera.position.x, camera.position.z) + 3; if (camera.position.y < min) camera.position.y = min; focus.copy(orbit.target); world.update(camera, focus, now / 1000); world.render(renderer, camera);
}
requestAnimationFrame(frame); fields();
window.G3E = { get map() { return map; }, camera, orbit, get world() { return world; }, params };
go(async () => { const playing = await list(); await open(playing); undo = []; $('#undo').disabled = true; })();
