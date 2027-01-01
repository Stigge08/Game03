// The map editor (npm run dev only): random land by seeds and sliders, sculpting, saving, and sending it to the match.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { makeRenderer, World } from './render/world.js';
import { loadTrees } from './render/trees.js';
import { loadHouses } from './render/masonry.js';
import { loadShip } from './render/ship.js';
import { loadRock } from './render/rock.js';
import { BaseView } from './render/base.js';
import { Things } from './editor-things.js';
import { Lamps } from './render/lamps.js';
import { plant } from '/shared/trees.js';
import { packHouses } from '/shared/houses.js';
import { setDown, thingsOf } from '/shared/lay.js';
import { CELL, DRY, decodeMap, encodeMap, quantize, dab, heightAt, waterAt, DEFAULTS } from '/shared/terrain.js';
import { KINDS, flood } from '/shared/sea.js';
import { FLAGS, badFlag, modesOf } from '/shared/modes.js';

const $ = (s) => document.querySelector(s), canvas = $('#view'), renderer = makeRenderer(canvas), camera = new THREE.PerspectiveCamera(50, 1, 1, 8000), orbit = new OrbitControls(camera, canvas);
const SLIDERS = [['hills', 'Hills', 0, 1, 0.05], ['mountains', 'Mountains', 0, 1, 0.05], ['peak', 'Peak height', 40, 300, 10], ['lakes', 'Lakes', 0, 6, 1], ['rivers', 'Rivers', 0, 3, 1], ['sea', 'Sea', 0.2, 0.9, 0.05], ['islands', 'Islands', 2, 9, 1], ['long', 'Long island', 0, 1, 0.1], ['beach', 'Beaches', 0, 1, 0.05]], PLACES = [['flags', 'Flags', 3, 7, 1], ['villages', 'Villages', 0, 4, 1], ['woods', 'Woods', 0, 1, 0.05]], ALL = [...SLIDERS, ...PLACES], GROUPS = { bases: '#lockBases', flags: '#lockFlags', villages: '#lockVillages', woods: '#lockWoods' }, SEEDS = [['seedLand', '#lockLand'], ['seedMountains', '#lockMountains'], ['seedWater', '#lockWater'], ['seedSea', '#lockSea']], ONLY = { long: ['island'], sea: ['coast', 'island', 'islands'], beach: ['coast', 'island', 'islands'], islands: ['islands'] };
const H = { 'x-game03-editor': '1' }, params = { ...DEFAULTS }; let map = null, bare = null, camp = null, lamps = null, world = null, tool = '', job = 0, undo = [], dirty = false;
const status = (t, bad) => { $('#status').textContent = t; $('#status').classList.toggle('bad', !!bad); };
const api = async (path, o = {}) => { const r = await fetch(`/api/editor/${path}`, { ...o, headers: H }); if (!r.ok) throw new Error(r.status === 404 ? 'The editor only works with "npm run dev", opened on this computer.' : (await r.json()).error); return r; };

await loadHouses(renderer);

// ---- the map on screen ----
const woods = () => { map.trees = plant(map); };   // (they follow the land: trees.js)
const light = () => world?.air.set({ hour: $('#night').checked ? 22 : 10, kind: 'fair' }); $('#night').onchange = light;
function show(m, look, ground = null) {
  map = m; bare = ground || m.h.slice(); if (!world) { world = new World(m, { shadow: 4096, reach: 330, grass: false }); world.land.cast.mesh.castShadow = false;   // (stretched over the whole view it would lie in stripes: hills have their baked shade)
     loadShip(renderer).then((m) => { things.model = m; if (map.meta.ships) things.draw(); }); loadRock(renderer); loadTrees(renderer).then((A) => { woods(); world.addTrees(A); }); } else world.setMap(m); world.thick = 0.00028; light(); lamps ||= new Lamps(world.scene); lamps.street.reach = 1e4; lamps.set(m); flag.position.set(m.meta.spawn.x, heightAt(m, m.meta.spawn.x, m.meta.spawn.z), m.meta.spawn.z); flag.visible = !m.meta.battle; camp ||= new BaseView(world.scene); world.scene.add(flag, ring, things.group); things.stale = false; things.draw(); picked(); ready(); roads();
  if (look) { const h = m.half; orbit.target.set(0, 10, 0); camera.position.set(-h * 0.2, h * 0.95, -h * 1.25); }
  const q = m.meta.params; if (q) Object.assign(params, q); fields(); $('#name').value = m.meta.name === 'untitled' ? $('#name').value : m.meta.name;
}
const flag = new THREE.Group(); { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 26), new THREE.MeshBasicMaterial({ color: 0xf4efe2 })), f = new THREE.Mesh(new THREE.BoxGeometry(12, 7, 0.4), new THREE.MeshBasicMaterial({ color: 0xe2a33b })); p.position.y = 13; f.position.set(6, 22, 0); flag.add(p, f); }
const ring = new THREE.LineLoop(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(64 * 3), 3)), new THREE.LineBasicMaterial({ color: 0xffd27a, depthTest: false })); ring.visible = false; ring.frustumCulled = false;
const things = new Things({ map: () => map, bare: () => bare, camera, together: () => $('#together').checked, chose: (i, v) => { params[`base${i + 1}`] = v; fields(); }, remember: () => remember(), say: (t, bad) => { status(t, bad); picked(); }, changed: (t, was) => { redraw(was); dirty = true; status(`${t} Not saved yet.`); } });
// which modes the map is ready for, and what is missing (shared/modes.js)
let lacks = [], mending = false;
function ready() {
  const all = modesOf(map), said = new Map(); for (const q of all) for (const l of q.lacks) said.set(l.text, [...(said.get(l.text) || []), q.name]); lacks = all.flatMap((q) => q.lacks);
  $('#modes').replaceChildren(...all.map((q) => { const s = document.createElement('span'); s.className = q.ready ? 'yes' : 'no'; s.textContent = `${q.ready ? '✓' : '✗'} ${q.name}`; s.title = q.ready ? 'Ready' : 'Something is missing'; return s; }));
  $('#lacks').replaceChildren(...[...said].map(([text, who]) => { const li = document.createElement('li'); li.textContent = who.length === all.length ? `${text}.` : `${text} (${who.join(', ')}).`; return li; })); $('#lacks').hidden = $('#mend').hidden = !lacks.length;
}
// puts on the map what the modes lack, and leaves all the rest as it is
function mend() {
  if (generating || !lacks.length) return; const T = things.T, fix = new Set(lacks.map((l) => l.fix)); params.seedPlace = Math.floor(Math.random() * 1e6); params.flags = Math.max(FLAGS, T.flags?.length || params.flags); mending = true; if (!T.bases) return make(new Set(), { woods: map.meta.woods || null, lamps: T.lamps, ...(T.houses.length ? { houses: packHouses(T.houses) } : {}) });
  const keep = kept(new Set([...fix].filter((f) => f.startsWith('base')))), good = T.flags.filter((_, i) => !badFlag(map, T.flags, i)); if (fix.has('line') || !good.length) { delete keep.flags; delete keep.roads; } else if (fix.has('flags')) { keep.flags = good; keep.more = params.flags; delete keep.roads; } make(new Set(), keep);
}
$('#mend').onclick = mend;
function picked() { const n = things.picked?.kind; $('#picked').hidden = !n; $('#galleryHint').hidden = !!n; if (n) { $('#pickedName').textContent = things.name(); $('#pickLeft').hidden = $('#pickRight').hidden = !things.turns(); $('#remove').hidden = n === 'base' || n === 'ship'; $('#together').parentElement.hidden = n !== 'house'; } }
const remember = () => { undo.push([encodeMap(map), bare.slice(), things.stale]); if (undo.length > 12) undo.shift(); $('#undo').disabled = false; };
// Draws what is others on the map and nothing else: making all the land and water anew takes half a second and more. was: { h, w, forts } as they
// were before, null where the land is as it was
function redraw(was = null) {
  world.map = map; if (was) {
    const { n, half } = map, B = 32, near = (f, x, z) => Math.abs(f[0] - x) < 130 && Math.abs(f[1] - z) < 130, forts = [...was.forts, ...(map.meta.forts || [])].filter((f, _, all) => all.filter((q) => q.join() === f.join()).length === 1); let wet = !!was.w;
    for (let j = 0; j < n - 1; j += B) for (let i = 0; i < n - 1; i += B) { const x = (i + B / 2) * CELL - half, z = (j + B / 2) * CELL - half; let on = forts.some((f) => near(f, x, z)); for (let b = j; b <= j + B; b++) for (let a = i; a <= i + B; a++) { const k = b * n + a; if (map.h[k] !== was.h[k]) { on = true; if (map.w[k] > DRY) wet = true; } } if (on) world.land.changed(x, z, B / 2 * CELL); } if (wet) world.water.setMap(map);
  }
  world.trees?.setMap(map); world.built(true); lamps.set(map); things.draw(); picked(); ready(); roads();
}
// the roads are found anew when he asks for it, not each time something moves
function roads() { const T = things.T; $('#roads').hidden = !T?.bases; $('#roads').classList.toggle('main', things.stale); $('#roads').title = things.stale ? 'A base or flag has moved: the roads still lead to where it was' : 'Finds new ways between the bases and flags'; hint(); }
function remap() {
  const T = things.T; if (!T?.bases || generating) return; if (T.roads && !confirm('The roads of this map were made by hand. Replace them with new ones?')) return; status('Finding roads…');
  setTimeout(() => { remember(); const was = { h: map.h.slice(), forts: map.meta.forts || [] }, lost = setDown(map, bare, { ...T, roads: null }); things.stale = false; redraw(was); dirty = true; status(`The roads are mapped anew.${lost ? ` ${lost} house${lost > 1 ? 's' : ''} had no room any more.` : ''} Not saved yet.`); }, 30);
}
$('#roads').onclick = remap;
const worker = new Worker('/js/generate-worker.js', { type: 'module' }); let timer = 0, first = true;
let generating = false;
function generation(active) {
  generating = active;
  $('#saveLeave').disabled = active;
  $('#saveLeave').textContent = !active && $('#name').value.trim() ? `Save ${$('#name').value.trim()} and leave` : 'Save and leave';
  $('#leaveNote').textContent = active ? 'Generating your map… You can save when it is ready.' : 'Discarding will lose your unsaved map changes.';
}
function cancelGeneration() { mending = false; clearTimeout(timer); job++; generation(false); }
worker.onerror = () => { generation(false); status('The land could not be made. Reload the page to try again.', true); };
worker.onmessage = ({ data }) => {
  if (data.id !== job) return; if (data.text) return status(`${data.text}…`); if (map) remember(); const m = decodeMap(data.bytes); const name = $('#name').value; m.meta.name = map?.meta.name || 'untitled'; show(m, first, data.bare); $('#name').value = name; first = false; dirty = true; generation(false);
  if (data.placed) { const what = mending ? 'Added what was missing' : 'Placed anew'; mending = false; return status(`${what}: ${things.T.flags?.length || 0} flags, ${things.T.houses.length} houses.${data.missing.length ? ` There was no ${data.missing.join(', and no ')}.` : ''} Not saved yet.`, data.missing.length > 0); }
  const g = m.meta.params, n = [0, 0]; for (let i = 0; i < m.w.length; i++) if (m.w[i] > m.h[i]) n[0]++; status(`New land: ${m.size} m, ${Math.round(n[0] / m.w.length * 100)}% water.${g.lakes || g.rivers ? ' Lakes and rivers go only where the land has room.' : ''}${g.kind === 'inland' ? '' : ' Dig below the sea and it runs in.'}${data.missing.length ? ` There was no ${data.missing.join(', and no ')}.` : ''}`, data.missing.length > 0);
};
// What is kept: everything ticked, and with `redo` (only some of what stands there is to be placed anew, the land stays) all the rest
function kept(redo) {
  const T = map && thingsOf(map), keep = {}, on = (g) => (g === 'bases' && redo && (redo.has('base1') || redo.has('base2')) ? false : $(GROUPS[g]).checked || (redo && !redo.has(g))); if (!T?.bases) return keep;
  if (on('bases')) Object.assign(keep, { bases: T.bases }); else if (redo && !redo.has('bases')) keep.bases = T.bases.map((b, i) => (redo.has(`base${i + 1}`) ? null : b)); if (on('flags')) keep.flags = T.flags; if (T.lamps.length && (redo || $('#lockLand').checked)) keep.lamps = T.lamps; if (on('villages')) keep.houses = T.houses.length ? packHouses(T.houses) : new Uint8Array(0); if (on('woods')) keep.woods = map.meta.woods || null; if (redo && keep.bases && keep.flags && T.roads) keep.roads = T.roads; return keep;
}
function make(redo = null, keep = null) { clearTimeout(timer); generation(true); const id = ++job, old = redo && map; timer = setTimeout(() => { worker.postMessage({ id, params: { ...params }, keep: keep || kept(redo), ...(old ? { land: encodeMap(map), bare: bare.slice() } : {}) }); status(old ? 'Placing…' : 'Making the land…'); }, 150); }

// ---- the panel ----
for (const [k, title, lo, hi, st] of ALL) { const l = document.createElement('label'); l.innerHTML = `<span>${title}</span><input type="range" id="${k}" min="${lo}" max="${hi}" step="${st}"><span></span>`; $(k in GROUPS ? '#places' : '#sliders').append(l); const i = l.querySelector('input'); i.oninput = () => { params[k] = Number(i.value); fields(); }; i.onchange = () => make(k in GROUPS ? new Set([k]) : null); }
function fields() { for (const [k, , , hi] of ALL) { const i = $(`#${k}`); i.value = params[k]; i.nextElementSibling.textContent = hi <= 1 ? `${Math.round(params[k] * 100)}%` : k === 'peak' ? `${params[k]} m` : params[k]; } for (const [k] of SEEDS) $(`#${k}`).value = params[k]; $('#size').value = params.size; for (const k of ['base1', 'base2']) $(`#${k}`).value = params[k]; $('#kind').value = params.kind; for (const [k, on] of Object.entries(ONLY)) $(`#${k}`).parentElement.hidden = !on.includes(params.kind); $('#seedSea').parentElement.hidden = params.kind === 'inland'; for (const id of ['#brush', '#power']) $(id).nextElementSibling.textContent = $(id).value + (id === '#brush' ? ' m' : '%'); }
$('#brush').oninput = $('#power').oninput = fields; $('#kind').onchange = () => { params.kind = $('#kind').value; $('#lockKind').checked = true; fields(); make(); };   // (chosen by hand, it is kept)
$('#size').onchange = () => { params.size = Number($('#size').value); first = true; make(); };
for (const [k] of SEEDS) $(`#${k}`).onchange = (e) => { params[k] = Math.max(0, Math.floor(Number(e.target.value) || 0)); make(); };
$('#random').onclick = () => { let any = false; const pick = (l) => l[Math.floor(Math.random() * l.length)]; if (!$('#lockKind').checked) { params.kind = pick(KINDS); params.islands = 3 + Math.floor(Math.random() * 6); params.sea = pick(params.kind === 'coast' ? [0.35, 0.45, 0.55, 0.65] : [0.6, 0.65, 0.7, 0.75]); any = true; } for (const [k, lock] of SEEDS) if (!$(lock).checked) { params[k] = Math.floor(Math.random() * 1e6); any = true; } const land = any, redo = new Set(Object.keys(GROUPS).filter((g) => !$(GROUPS[g]).checked)); if (redo.size) { params.seedPlace = Math.floor(Math.random() * 1e6); if (redo.has('woods')) params.seedWoods = Math.floor(Math.random() * 1e5); any = true; } if (!any) return status('Everything is kept. Untick one to randomize it.', true); fields(); make(land ? null : redo); };
$('#undo').onclick = () => { const b = undo.pop(); if (b) { cancelGeneration(); show(decodeMap(b[0]), false, b[1]); things.stale = b[2]; roads(); dirty = true; status('Undone.'); } $('#undo').disabled = !undo.length; };
const SCULPT = new Set(['raise', 'lower', 'smooth', 'flatten']);
function pick(t) { tool = t; for (const b of document.querySelectorAll('[data-t]')) b.classList.toggle('on', b.dataset.t === t); ring.visible = SCULPT.has(t); if (t && things.picked) { things.picked = null; things.frame(); picked(); } things.hold(t.startsWith('add-') ? t.slice(4) : null); canvas.style.cursor = t ? 'crosshair' : ''; hint(); }
function hint() { const q = things.held, p = $('#galleryHint'); if (!q && things.stale) { p.classList.remove('bad'); p.textContent = 'The roads still lead to where things were'; return; } p.classList.toggle('bad', !!q?.why); p.textContent = !q ? 'Pick something to put on the map, or click something on it' : q.why || (['flag', 'village'].includes(q.what) ? 'Click to drop it. Esc: done' : 'Click to drop it, or hold and drag to aim its front. R turns it. Esc: done'); }
const CARDS = [['cottage', 'Cottage'], ['house', 'House'], ['tall', 'Tall house'], ['barn', 'Barn'], ['village', 'Village'], ['flag', 'Flag'], ['lamp', 'Streetlight'], ['base', 'Base on land'], ['ship', 'Hangar ship']]; for (const [k, name] of CARDS) { const b = document.createElement('button'); b.dataset.t = `add-${k}`; const c = document.createElement('canvas'); c.width = 164; c.height = 112; b.append(c, name); $('#gallery .cards').append(b); } for (const b of document.querySelectorAll('[data-t]')) b.onclick = () => { pick(tool === b.dataset.t ? '' : b.dataset.t); b.blur(); }; pick('');
addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !(e.target instanceof HTMLInputElement)) { e.preventDefault(); $('#undo').click(); } else if (e.code === 'Escape' && (tool || things.picked)) { if (tool) pick(''); else { things.picked = null; things.frame(); picked(); } } else if (things.held && e.code === 'KeyR' && !(e.target instanceof HTMLInputElement && !['range', 'checkbox'].includes(e.target.type))) { things.turnHeld(e.shiftKey ? 1 : -1); hint(); } else if (things.picked && !e.repeat && !(e.target instanceof HTMLInputElement && e.target.type !== 'range' && e.target.type !== 'checkbox')) { if (e.code === 'KeyR') things.turn(e.shiftKey ? 1 : -1); else if (e.code === 'Delete' || e.code === 'Backspace') { e.preventDefault(); things.remove(); } } });
$('#pickLeft').onclick = () => things.turn(1); $('#pickRight').onclick = () => things.turn(-1); $('#remove').onclick = () => things.remove(); $('#together').onchange = () => things.frame();
// which kind of base a side has: only that one is placed anew, unless it is of that kind already
for (const i of [0, 1]) $(`#base${i + 1}`).onchange = (e) => { const v = (params[`base${i + 1}`] = Number(e.target.value)), b = things.T?.bases?.[i]; if (b && (!v || (v === 1 ? b.walls : b.ship))) return status(`Side ${i + 1} ${v ? 'has that already' : 'keeps what it has until the next Randomize'}.`); make(b ? new Set([`base${i + 1}`]) : null); };

// ---- sculpting ----
const ray = new THREE.Raycaster(), hit = new THREE.Vector3(); let drag = null, over = false, click = null, aim = null;
function ground(e) {   // where the pointer meets the land: march the ray, then halve in
  ray.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), camera); const { origin: o, direction: d } = ray.ray, f = (t) => o.y + d.y * t - heightAt(map, o.x + d.x * t, o.z + d.z * t); let a = 0;
  for (let t = 4; t < 5000; t += 4) { const x = o.x + d.x * t, z = o.z + d.z * t; if (Math.abs(x) < map.half && Math.abs(z) < map.half && f(t) < 0) { let b = t; for (let i = 0; i < 10; i++) { const c = (a + b) / 2; if (f(c) < 0) b = c; else a = c; } hit.set(o.x + d.x * b, 0, o.z + d.z * b); hit.y = heightAt(map, hit.x, hit.z); return true; } a = t; } return false;
}
function circle() { const r = Number($('#brush').value), p = ring.geometry.attributes.position; for (let i = 0; i < 64; i++) { const a = i / 32 * Math.PI, x = hit.x + Math.cos(a) * r, z = hit.z + Math.sin(a) * r; p.setXYZ(i, x, heightAt(map, x, z) + 0.6, z); } p.needsUpdate = true; }
canvas.addEventListener('pointerdown', (e) => {
  click = null; if (e.button !== 0 || e.shiftKey || !map || generating) return; const on = ground(e);
  if (!tool) { if (things.down(e, on && hit)) { e.stopImmediatePropagation(); canvas.setPointerCapture(e.pointerId); } else click = [e.clientX, e.clientY]; picked(); return; }   // (beside what is chosen: the view turns, or a click chooses)
  if (!on) return; e.stopImmediatePropagation(); if (tool.startsWith('add-')) { aim = true; things.hover(e, hit); canvas.setPointerCapture(e.pointerId); return hint(); } canvas.setPointerCapture(e.pointerId); remember();
  drag = { target: hit.y, was: map.h.slice(), w: map.w.slice() };
}, { capture: true });
canvas.addEventListener('pointermove', (e) => { over = (!!tool || !!things.grab) && !!map && !(e.buttons & 2) && ground(e); if (over && SCULPT.has(tool)) circle(); if (things.held && !generating && (aim || !e.buttons)) { things.hover(e, over && hit, aim); hint(); } if (aim) e.stopImmediatePropagation(); if (things.grab) { e.stopImmediatePropagation(); things.move(e, over && hit); } ring.visible = over && SCULPT.has(tool); if (drag) e.stopImmediatePropagation(); }, { capture: true });
addEventListener('pointerup', (e) => { if (aim) { aim = null; things.land(); return hint(); } if (click) { const still = Math.hypot(e.clientX - click[0], e.clientY - click[1]) < 5; click = null; if (still) { things.choose(e, ground(e) && hit); picked(); } return; } if (things.grab) return things.up(); if (!drag) return; const { was, w } = drag; drag = null; flood(quantize(map)); for (let k = 0; k < bare.length; k++) bare[k] += map.h[k] - was[k];
  if (map.meta.battle) { const old = { h: was, forts: map.meta.forts || [], ...(map.w.some((v, k) => v !== w[k]) ? { w } : {}) }; setDown(map, bare, { ...thingsOf(map), stay: true, was }); redraw(old); dirty = true; return status('Not saved yet.'); }   // (what stands there is set down on the new ground)
  world.water.setMap(map); woods(); world.trees?.setMap(map); dirty = true; status('Not saved yet.'); });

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
  const poor = modesOf(map).filter((q) => !q.ready); if (poor.length && !confirm(`"${n}" is not ready for ${poor.map((q) => q.name).join(' or ')}, so the Main battle will not draw it for that. Make it official all the same?`)) return status(`Saved as ${n}, not made official.`); const as = prompt(`The name "${n}" gets among the official maps. Write the name of an official map to replace it: ${saved.official.join(', ')}.`, n)?.trim(); if (!as) return status(`Saved as ${n}, not made official.`);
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
  orbit.update(); const min = heightAt(map, camera.position.x, camera.position.z) + 3; if (camera.position.y < min) camera.position.y = min; focus.copy(orbit.target); camp?.update(map, dt, camera.position); world.update(camera, focus, now / 1000); lamps?.update(dt, camera.position); world.render(renderer, camera);
}
requestAnimationFrame(frame); fields();
// ---- the pictures on the cards ----  each is drawn once, from the very shape that is put down
function pictures() {
  const W = 164, H = 112, scene = new THREE.Scene(), rt = new THREE.WebGLRenderTarget(W * 2, H * 2), px = new Uint8Array(W * H * 16), cam = new THREE.PerspectiveCamera(24, W / H, 1, 3000), sun = new THREE.DirectionalLight(0xfff1dc, 2.6), was = [renderer.getClearColor(new THREE.Color()), renderer.getClearAlpha(), renderer.shadowMap.enabled]; sun.position.set(-3, 5, 6); scene.add(sun, new THREE.HemisphereLight(0xcfe0f0, 0x6a6152, 1.7)); renderer.shadowMap.enabled = false;
  for (const [k] of CARDS) { const o = things.picture(k); scene.add(o); o.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(o), c = b.getCenter(new THREE.Vector3()), r = b.getSize(new THREE.Vector3()).length() / 2, a = new THREE.Vector3(0.75, 0.5, 1).normalize(); cam.position.copy(c).addScaledVector(a, r / Math.sin(0.2094) * 0.86); cam.lookAt(c); cam.updateMatrixWorld();
    renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(scene, cam); renderer.readRenderTargetPixels(rt, 0, 0, W * 2, H * 2, px); renderer.setRenderTarget(null); const big = document.createElement('canvas'); big.width = W * 2; big.height = H * 2; const x = big.getContext('2d'), I = x.createImageData(W * 2, H * 2), curve = (v) => 255 * Math.min(1, v / 255) ** (1 / 2.2); for (let j = 0; j < H * 2; j++) for (let i = 0; i < W * 2; i++) { const p = ((H * 2 - 1 - j) * W * 2 + i) * 4, q = (j * W * 2 + i) * 4; for (let n = 0; n < 3; n++) I.data[q + n] = curve(px[p + n]); I.data[q + 3] = px[p + 3]; } x.putImageData(I, 0, 0); const g = $(`[data-t=add-${k}] canvas`).getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(big, 0, 0, W, H); scene.remove(o); }
  rt.dispose(); renderer.setClearColor(...was.slice(0, 2)); renderer.shadowMap.enabled = was[2];
}
window.G3E = { get lamps() { return lamps; }, get map() { return map; }, camera, orbit, get world() { return world; }, params, things };
go(async () => { const playing = await list(); await open(playing); pictures(); undo = []; $('#undo').disabled = true; })();
