// The map editor (npm run dev only): random land by seeds and sliders, sculpting, saving, and sending it to the match.
import { RESORT, FLIGHT, IMPACT } from '/shared/last-resort.js';
import { TICK_RATE } from '/shared/sim.js';
import { LaunchSites } from './render/last-resort.js';
import { flagGroups, letter } from '/shared/battle.js';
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
import { offRoad, plant } from '/shared/trees.js';
import { packHouses } from '/shared/houses.js';
import { clearBy, gradeRoads, setDown, thingsOf } from '/shared/lay.js';
import { CELL, DRY, decodeMap, encodeMap, quantize, dab, heightAt, waterAt, DEFAULTS } from '/shared/terrain.js';
import { KINDS, LAND_NAMES as NAMES, SINGLE_ISLAND, flood } from '/shared/sea.js';
import { FLAGS, badFlag, modesOf } from '/shared/modes.js';
import { clamp } from '/fieldkit/core/math.js';
import { Lake, fill, levelAt, river, settle, shift } from '/shared/water.js';
import { bend, draw, erase, nearest, paint, pointsOf } from '/shared/roads.js';
import { beyond, yard } from '/shared/fort.js';
import { LOOKS } from '/shared/weather.js';
import { Choices } from './editor-random.js';
import { Check } from './editor-check.js';

const $ = (s) => document.querySelector(s), canvas = $('#view'), renderer = makeRenderer(canvas), camera = new THREE.PerspectiveCamera(50, 1, 1, 8000), orbit = new OrbitControls(camera, canvas);
const SLIDERS = [['hills', 'Hills', 0, 1, 0.05], ['mountains', 'Mountains', 0, 1, 0.05], ['peak', 'Peak height', 40, 300, 10], ['lakes', 'Lakes', 0, 6, 1], ['rivers', 'Rivers', 0, 3, 1],
  ['sea', 'Sea', 0.2, 0.9, 0.05], ['islands', 'Islands', 2, 9, 1], ['long', 'Long island', 0, 1, 0.1], ['beach', 'Beaches', 0, 1, 0.05]];
const PLACES = [['flags', 'Flags', 6, 8, 2], ['villages', 'Villages', 0, 4, 1], ['woods', 'Woods', 0, 1, 0.05]];
const ALL = [...SLIDERS, ...PLACES], GROUPS = { bases: '#lockBases', flags: '#lockFlags', villages: '#lockVillages', woods: '#lockWoods' };
const SEEDS = [['seedLand', '#lockLand'], ['seedMountains', '#lockMountains'], ['seedWater', '#lockWater'], ['seedSea', '#lockSea']];
const ONLY = { long: [SINGLE_ISLAND], sea: ['coast', SINGLE_ISLAND, 'islands'], beach: ['coast', SINGLE_ISLAND, 'islands'], islands: ['islands'] };
let launchSites, preview;
const H = { 'x-game03-editor': '1' }, params = { ...DEFAULTS }; let map = null, bare = null, camp = null, lamps = null, world = null, tool = '', job = 0, undo = [], dirty = false, edits = 0, stored = 0;   // (edits: how many changes so far, stored: as many as the draft on the disk holds)
const touch = () => { dirty = true; edits++; };
const status = (t, bad) => { $('#status').textContent = t; $('#status').classList.toggle('bad', !!bad); };
const api = async (path, o = {}) => { const r = await fetch(`/api/editor/${path}`, { ...o, headers: H }); if (!r.ok) throw new Error(r.status === 404 ? 'The editor only works with "npm run dev", opened on this computer.' : (await r.json()).error); return r; };

await loadHouses(renderer);

// ---- the map on screen ----
const setLook = (m, look) => { if (look) m.meta.look = look; else delete m.meta.look; };   // (northern, autumn, winter, tropical: weather.js)
const woods = () => { map.trees = plant(map); };   // (they follow the land: trees.js)
const light = () => world?.air.set({ hour: $('#night').checked ? 22 : 10, kind: 'fair' }); $('#night').onchange = light;
function show(m, look, ground = null) {
  map = m; bare = ground || m.h.slice(); if (!world) { world = new World(m, { shadow: 4096, reach: 330, grass: false }); world.land.cast.mesh.castShadow = false;   // (stretched over the whole view it would lie in stripes: hills have their baked shade)
     loadShip(renderer).then((m) => { things.model = m; if (map.meta.ships) things.draw(); }); loadRock(renderer); loadTrees(renderer).then((A) => { woods(); world.addTrees(A); }); } else world.setMap(m); world.thick = 0.00028; light(); lamps ||= new Lamps(world.scene); lamps.street.reach = 1e4; lamps.set(m); flag.position.set(m.meta.spawn.x, heightAt(m, m.meta.spawn.x, m.meta.spawn.z), m.meta.spawn.z); flag.visible = !m.meta.battle; camp ||= new BaseView(world.scene); world.scene.add(flag, ring, things.group, check.group); check.changed(); things.stale = false; things.draw(); picked(); ready(); roads();
  if (look) { const h = m.half; orbit.target.set(0, 10, 0); camera.position.set(-h * 0.2, h * 0.95, -h * 1.25); }
  $('#look').value = m.meta.look || ''; const q = m.meta.params; if (q) Object.assign(params, q, { layout: Number($('#layout').value) }); fields(); $('#state').value = m.meta.ready ? '1' : ''; $('#name').value = m.meta.name === 'untitled' ? $('#name').value : m.meta.name;
}
const flag = new THREE.Group(); { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 26), new THREE.MeshBasicMaterial({ color: 0xf4efe2 })), f = new THREE.Mesh(new THREE.BoxGeometry(12, 7, 0.4), new THREE.MeshBasicMaterial({ color: 0xe2a33b })); p.position.y = 13; f.position.set(6, 22, 0); flag.add(p, f); }
const ring = new THREE.LineLoop(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(64 * 3), 3)), new THREE.LineBasicMaterial({ color: 0xffd27a, depthTest: false })); ring.visible = false; ring.frustumCulled = false;
const things = new Things({ map: () => map, bare: () => bare, camera, together: () => $('#together').checked, chose: (i, v) => { params[`base${i + 1}`] = v; fields(); }, remember: () => remember(), say: (t, bad) => { status(t, bad); picked(); }, changed: (t, was) => { redraw(was); touch(); status(`${t} Not saved yet.`); } });
// how it is doing: fast enough, open, fun (editor-check.js)
const check = new Check({ map: () => map, api: (...a) => api(...a), busy: () => !!drag || generating, say: (t, bad) => status(t, bad), rest: (on) => { resting = on; }, go: (x, z) => { const y = heightAt(map, x, z), d = camera.position.clone().sub(orbit.target).setY(0).normalize(); orbit.target.set(x, y, z); camera.position.set(x + d.x * 120, y + 105, z + d.z * 120); }, mend: (what, at) => lighten(what, at), news: () => $('#promote').open && judged() }); let resting = false;
// the check's own remedies: a wood thinned where it is too heavy, a road made where there is no way
function lighten(what, at) {
  if (generating) return; remember(); const was = { h: map.h.slice(), forts: map.meta.forts || [] }, T = thingsOf(map); if (what === 'wood') { const thin = (map.meta.thin ||= []), old = thin.find(([x, z]) => Math.hypot(x - at.x, z - at.z) < 30); if (old) old[3] = Math.max(0.15, old[3] - 0.2); else thin.push([Math.round(at.x), Math.round(at.z), 75, 0.55]); woods(); redraw(); touch(); return status('The wood is thinner there. Not saved yet.'); }
  const B = at.bad.map(([x, z]) => at.line.findIndex((q) => q[0] === x && q[1] === z)).filter((i) => i >= 0), i0 = Math.max(0, Math.min(...B) - 5), i1 = Math.min(at.line.length - 1, Math.max(...B) + 5), p = at.line.slice(i0, i1 + 1).filter((_, i, l) => i % 3 === 0 || i === l.length - 1), road = [2.7, ...p.flat()], off = T.houses.filter((h) => offRoad([road], h.x, h.z) > Math.min(h.w, h.d) * 2 + 1.5); if (p.length < 2 || road.length > 81) { undo.pop(); return status('That is too long a way to open by itself: draw a road there.', true); }
  setDown(map, bare, { ...T, houses: off, paths: [...T.paths, road], stay: true }); redraw(was); touch(); status(`A road goes through there now.${off.length < T.houses.length ? ` ${T.houses.length - off.length} house${T.houses.length - off.length > 1 ? 's' : ''} had to go.` : ''} Not saved yet.`);
}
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
function flagPicker() {
  const box = $('#groupFlags'), select = $('#groupWith'), pick = things.picked;
  box.hidden = pick?.kind !== 'flag';
  if (box.hidden) return;
  const { flags, bases } = things.T, current = flags[pick.i];
  const groups = flagGroups(flags, ...bases), order = groups.flat();
  select.replaceChildren(new Option('Own sector', 'solo'));
  groups.forEach((g, index) => {
    const others = g.filter(f => f !== current);
    if (!others.length) return;
    const label = others.map(f => letter(order.indexOf(f))).join(' + ');
    select.add(new Option(label + ' · Sector ' + (index + 2), String(index)));
    if (g.includes(current)) select.value = String(index);
  });
  select.onchange = () => {
    const target = select.value === 'solo' ? groups.length : Number(select.value);
    const ids = flags.map(f => f === current ? target : groups.findIndex(g => g.includes(f)));
    const used = [...new Set(ids)];
    const next = flags.map((f, i) => ({ ...f, group: used.indexOf(ids[i]) + 1 }));
    things.commit({ flags: next }, 'Flag groups and objective letters updated.');
    picked();
  };
}
function picked() {
  flagPicker();
  const n = things.picked?.kind;
  $('#picked').hidden = !n;
  $('#galleryHint').hidden = !!n;
  if (!n) return;
  $('#pickedName').textContent = things.name();
  $('#pickLeft').hidden = $('#pickRight').hidden = !things.turns();
  $('#remove').hidden = n === 'base' || n === 'ship';
  $('#together').parentElement.hidden = n !== 'house';
}
const remember = () => { undo.push([encodeMap(map), bare.slice(), things.stale]); if (undo.length > 12) undo.shift(); $('#undo').disabled = false; };
// Draws what is others on the map and nothing else: making all the land and water anew takes half a second and more. was: { h, w, forts } as they
// were before, null where the land is as it was
function redraw(was = null) {
  world.map = map; if (was) {
    const { n, half } = map, B = 32, near = (f, x, z) => Math.abs(f[0] - x) < 130 && Math.abs(f[1] - z) < 130, forts = [...was.forts, ...(map.meta.forts || [])].filter((f, _, all) => all.filter((q) => q.join() === f.join()).length === 1); let wet = !!was.w;
    for (let j = 0; j < n - 1; j += B) for (let i = 0; i < n - 1; i += B) { const x = (i + B / 2) * CELL - half, z = (j + B / 2) * CELL - half; let on = forts.some((f) => near(f, x, z)); for (let b = j; b <= j + B; b++) for (let a = i; a <= i + B; a++) { const k = b * n + a; if (was.w && map.w[k] !== was.w[k]) on = true; if (map.h[k] !== was.h[k]) { on = true; if (map.w[k] > DRY) wet = true; } } if (on) world.land.changed(x, z, B / 2 * CELL); } if (wet) { for (const t of world.land.tiles) t.wet = world.land.hasWater(t.i, t.j); world.water.setMap(map); }
  }
  world.trees?.setMap(map); world.built(true); lamps.set(map); things.draw(); picked(); ready(); roads(); check.changed();
}
// the roads are found anew when he asks for it, not each time something moves
function stopPreview() {
  preview = null;
  launchSites.place(map, map.meta.battle?.bases);
  if (launchSites.mark) launchSites.mark.visible = false;
  if (launchSites.fx) launchSites.fx.visible = false;
  $('#previewStrike').textContent = 'Preview strike';
}
$('#previewStrike').onclick = () => {
  if (preview) return stopPreview();
  const began = performance.now() * TICK_RATE / 1000;
  preview = { bases: map.meta.battle.bases, push: { side: 1, began, resort: { phase: FLIGHT, at: began + TICK_RATE * RESORT.flight } } };
  $('#previewStrike').textContent = 'Stop preview';
  status('Breakthrough preview. Side 2 launches toward Side 1. No map changes.');
};
function roads() {
  launchSites ||= new LaunchSites(world.scene);
  stopPreview();
  $('#previewStrike').hidden = !map.meta.battle?.bases;
  $('#smoothRoads').hidden = !map?.meta.roads?.length;
  const T = things.T; $('#roads').hidden = !T?.bases; $('#roads').classList.toggle('main', things.stale);
  $('#roads').title = things.stale ? 'A base or flag has moved: the roads still lead to where it was' : 'Finds new ways between the bases and flags';
  hint();
}
function remap() {
  const T = things.T; if (!T?.bases || generating) return; if (T.roads && !confirm('The roads of this map were made by hand. Replace them with new ones?')) return; status('Finding roads…');
  setTimeout(() => { remember(); const was = { h: map.h.slice(), forts: map.meta.forts || [] }, cleared = clearBy(map, bare), lost = setDown(map, bare, { ...T, roads: null }); things.stale = false; redraw(was); touch(); status(`The roads are mapped anew${cleared ? ', and what old roads had filled up beside a bridge is cleared away' : ''}.${lost ? ` ${lost} house${lost > 1 ? 's' : ''} had no room any more.` : ''} Not saved yet.`); }, 30);
}
$('#roads').onclick = remap;
function smoothRoads() {
  gradeRoads(map);
  quantize(map);
  woods();
}
$('#smoothRoads').onclick = () => {
  if (generating || !map?.meta.roads?.length) return;
  remember();
  const was = { h: map.h.slice(), forts: map.meta.forts || [] };
  smoothRoads();
  redraw(was);
  touch();
  status('Roads smoothed. Routes unchanged. Not saved yet.');
};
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
  if (data.id !== job) return; if (data.text) return status(`${data.text}…`); if (map) remember(); const m = decodeMap(data.bytes); const name = $('#name').value; m.meta.name = map?.meta.name || 'untitled'; setLook(m, map?.meta.look); show(m, first, data.bare); $('#name').value = name; first = false; touch(); generation(false);
  if (data.placed) { const what = mending ? 'Added what was missing' : 'Placed anew'; mending = false; return status(`${what}: ${things.T.flags?.length || 0} flags, ${things.T.houses.length} houses.${data.missing.length ? ` There was no ${data.missing.join(', and no ')}.` : ''} Not saved yet.`, data.missing.length > 0); }
  const g = m.meta.params, n = [0, 0]; for (let i = 0; i < m.w.length; i++) if (m.w[i] > m.h[i]) n[0]++; status(`New land: ${m.size} m, ${Math.round(n[0] / m.w.length * 100)}% water.${g.lakes || g.rivers ? ' Lakes and rivers go only where the land has room.' : ''}${g.kind === 'inland' ? '' : ' Dig below the sea and it runs in.'}${data.missing.length ? ` There was no ${data.missing.join(', and no ')}.` : ''}`, data.missing.length > 0);
};
// What is kept: everything ticked, and with `redo` (only some of what stands there is to be placed anew, the land stays) all the rest
function kept(redo) {
  const T = map && thingsOf(map), keep = {}, on = (g) => (g === 'bases' && redo && (redo.has('base1') || redo.has('base2')) ? false : $(GROUPS[g]).checked || (redo && !redo.has(g))); if (!T?.bases) return keep;
  if (on('bases')) Object.assign(keep, { bases: T.bases }); else if (redo && !redo.has('bases')) keep.bases = T.bases.map((b, i) => (redo.has(`base${i + 1}`) ? null : b)); if (on('flags')) keep.flags = T.flags; if (T.paths.length && redo) keep.paths = T.paths; if (T.lamps.length && (redo || $('#lockLand').checked)) keep.lamps = T.lamps; if (on('villages')) keep.houses = T.houses.length ? packHouses(T.houses) : new Uint8Array(0); if (on('woods')) { keep.woods = map.meta.woods || null; if (map.meta.grown) keep.grown = map.meta.grown; } if (redo && keep.bases && keep.flags && T.roads) keep.roads = T.roads; return keep;
}
function make(redo = null, keep = null) { clearTimeout(timer); generation(true); const id = ++job, old = redo && map; timer = setTimeout(() => { worker.postMessage({ id, params: { ...params }, keep: keep || kept(redo), ...(old ? { land: encodeMap(map), bare: bare.slice() } : {}) }); status(old ? 'Placing…' : 'Making the land…'); }, 150); }

// ---- the panel ----
for (const [k, title, lo, hi, st] of ALL) { const l = document.createElement('label'); l.innerHTML = `<span>${title}</span><input type="range" id="${k}" min="${lo}" max="${hi}" step="${st}"><span></span>`; $(k in GROUPS ? '#places' : '#sliders').append(l); const i = l.querySelector('input'); i.oninput = () => { params[k] = Number(i.value); fields(); }; i.onchange = () => make(k in GROUPS ? new Set([k]) : null); }
function fields() { for (const [k, , , hi] of ALL) { const i = $(`#${k}`); i.value = params[k]; i.nextElementSibling.textContent = hi <= 1 ? `${Math.round(params[k] * 100)}%` : k === 'peak' ? `${params[k]} m` : params[k]; } for (const [k] of SEEDS) $(`#${k}`).value = params[k]; $('#size').value = params.size; for (const k of ['base1', 'base2']) $(`#${k}`).value = params[k] === 2 ? 2 : 0; $('#kind').value = params.kind; for (const [k, on] of Object.entries(ONLY)) $(`#${k}`).parentElement.hidden = !on.includes(params.kind); $('#seedSea').parentElement.hidden = params.kind === 'inland'; const wet = tool === 'lake' || tool === 'river'; $('#brush').nextElementSibling.textContent = `${Number($('#brush').value) * 2} m`; $('#powerName').textContent = wet ? 'Depth' : 'Strength'; $('#power').nextElementSibling.textContent = wet ? `${deep().toFixed(1)} m` : `${$('#power').value}%`; }
const deep = () => 0.5 + Number($('#power').value) * 0.085, sizes = { river: [7, 25] };   // deep: m, of lakes and rivers; sizes: each tool keeps the size and strength it was used with
$('#brush').oninput = $('#power').oninput = fields; $('#kind').onchange = () => { params.kind = $('#kind').value; $('#lockKind').checked = true; fields(); make(); };   // (chosen by hand, it is kept)
$('#look').onchange = () => { if (!map) return; remember(); setLook(map, $('#look').value); world.setMap(map); $('#lockLook').checked = true; touch(); status(`${LOOKS[$('#look').value] || 'Green'}. Not saved yet.`); };
$('#size').onchange = () => { params.size = Number($('#size').value); first = true; make(); };
for (const [k] of SEEDS) $(`#${k}`).onchange = (e) => { params[k] = Math.max(0, Math.floor(Number(e.target.value) || 0)); make(); };
// what one of the six is made of: what is ticked stays, all else is drawn anew. Land that stays is used as it is
const AIRS = ['', ...Object.keys(LOOKS)], lot = (l) => l[Math.floor(Math.random() * l.length)], any = (n = 1e6) => Math.floor(Math.random() * n);
function roll(i) {
  const P = { ...params, seedPlace: any(), layout: Number($('#layout').value) }, off = (id) => !$(id).checked; let land = false;
  if (off('#lockKind')) {
    P.kind = i === undefined ? lot(KINDS) : KINDS[i % KINDS.length];
    P.islands = 3 + any(4);
    P.sea = lot(P.kind === 'coast' ? [0.3, 0.4, 0.5] : [0.55, 0.6, 0.65, 0.7]);
    P.beach = 0.3 + Math.random() * 0.6;
    P.long = P.kind === SINGLE_ISLAND ? lot([0, 0.4, 0.8]) : 0;
    land = true;
  }
  for (const [k, lock] of SEEDS) if (off(lock)) { P[k] = any(); land = true; } if (off('#lockLand')) P.hills = lot([0.25, 0.35, 0.45, 0.6]); if (off('#lockMountains')) { P.mountains = lot([0.3, 0.45, 0.6, 0.7]); P.peak = lot([90, 130, 170, 220]); } if (off('#lockWater')) { P.lakes = lot([1, 2, 3, 4, 5]); P.rivers = lot([0, 1, 2, 3]); } if (off(GROUPS.woods)) { P.seedWoods = any(1e5); P.woods = lot([0.3, 0.45, 0.6]); } if (off(GROUPS.villages)) P.villages = lot([1, 2, 3]);
  const look = off('#lockLook') ? i === undefined ? lot(AIRS) : AIRS[(i + AIRS.length - 1) % AIRS.length] : map.meta.look || '', redo = land ? null : new Set(Object.keys(GROUPS).filter((g) => off(GROUPS[g]))); return { params: P, keep: kept(redo), fixed: !land, ...(land ? {} : { land: encodeMap(map), bare: bare.slice() }), look, text: look ? `${NAMES[P.kind]}, ${LOOKS[look].toLowerCase()}` : NAMES[P.kind], nothing: !land && !redo.size && !off('#lockLook') };
}
const choices = new Choices($('#choices'), roll, (m, ground, q) => { cancelGeneration(); remember(); const name = $('#name').value; m.meta.name = map.meta.name; show(m, false, ground); $('#name').value = name; touch(); status(`${q.text}, ${things.T.flags?.length || 0} flags, ${things.T.houses.length} houses.${q.lacks.length ? ` ${q.lacks[0]}.` : ''} Tick what you like and press Six others for the rest. Not saved yet.`, q.lacks.length > 0); }); choices.closed = () => $('#dock').classList.remove('choosing');
$('#random').onclick = () => { if (!map) return; if (roll().nothing) return status('Everything is kept. Untick one to randomize it.', true); pick(''); $('#dock').classList.add('choosing'); choices.open(); };
$('#layout').onchange = () => { params.layout = Number($('#layout').value); if (things.T?.bases) make(new Set(['flags'])); };
$('#undo').onclick = () => { const b = undo.pop(); if (b) { cancelGeneration(); show(decodeMap(b[0]), false, b[1]); things.stale = b[2]; roads(); touch(); status('Undone.'); } $('#undo').disabled = !undo.length; };
const SCULPT = new Set(['raise', 'lower', 'smooth', 'flatten', 'lake', 'river', 'level', 'fill', 'unroad', 'grow', 'clear']), HINT = { road: 'Hold and draw the road’s way. It joins what it comes near to', bend: 'Take hold of a road and pull it. Size says how much of it follows', unroad: 'Wipe over a road to take it away', grow: 'Paint trees. Strength says how thick the wood gets', clear: 'Wipe trees away', lake: 'Drag to paint a lake. Start in water to make that larger', river: 'Draw the river’s way: it gets as wide as the ring. Start in a river or a lake to make it longer', level: 'Hold on a lake and pull up or down', fill: 'Drag over water to fill it up with earth', lower: 'Dig beside water and it runs in' };
function pick(t) { if (SCULPT.has(tool)) sizes[tool] = [$('#brush').value, $('#power').value]; else if (!tool || tool.startsWith('add-')) sizes.any ||= [$('#brush').value, $('#power').value]; tool = t; if (SCULPT.has(t)) { const [a, b] = sizes[t] || sizes.any || [28, 40]; $('#brush').value = a; $('#power').value = b; } fields(); for (const b of document.querySelectorAll('[data-t]')) b.classList.toggle('on', b.dataset.t === t); ring.visible = SCULPT.has(t); if (t && things.picked) { things.picked = null; things.frame(); picked(); } things.hold(t.startsWith('add-') ? t.slice(4) : null); canvas.style.cursor = t ? 'crosshair' : ''; hint(); }
function hint() { const q = things.held, p = $('#galleryHint'); if (HINT[tool]) { p.classList.remove('bad'); p.textContent = HINT[tool]; return; } if (!q && things.stale) { p.classList.remove('bad'); p.textContent = 'The roads still lead to where things were'; return; } p.classList.toggle('bad', !!q?.why); p.textContent = !q ? 'Pick something to put on the map, or click something on it' : q.why || (['flag', 'village'].includes(q.what) ? 'Click to drop it. Esc: done' : q.tells ? q.tells : q.what === 'bridge' ? 'Hold on one bank and drag to the other, as long as you like. A click makes a short one, R turns it. Esc: done' : 'Click to drop it, or hold and drag to aim its front. R turns it. Esc: done'); }
const CARDS = [['cottage', 'Cottage'], ['house', 'House'], ['tall', 'Tall house'], ['barn', 'Barn'], ['village', 'Village'], ['flag', 'Flag'], ['lamp', 'Streetlight'], ['base', 'Base on land'], ['jetty', 'Jetty'], ['bridge', 'Bridge'], ['fence', 'Fence'], ['ship', 'Hangar ship']]; for (const [k, name] of CARDS) { const b = document.createElement('button'); b.dataset.t = `add-${k}`; const c = document.createElement('canvas'); c.width = 164; c.height = 112; b.append(c, name); $('#gallery .cards').append(b); } for (const b of document.querySelectorAll('[data-t]')) b.onclick = () => { pick(tool === b.dataset.t ? '' : b.dataset.t); b.blur(); }; pick('');
addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !(e.target instanceof HTMLInputElement)) { e.preventDefault(); $('#undo').click(); } else if (e.code === 'Escape' && (tool || things.picked)) { if (tool) pick(''); else { things.picked = null; things.frame(); picked(); } } else if (things.held && e.code === 'KeyR' && !(e.target instanceof HTMLInputElement && !['range', 'checkbox'].includes(e.target.type))) { things.turnHeld(e.shiftKey ? 1 : -1); hint(); } else if (things.picked && !e.repeat && !(e.target instanceof HTMLInputElement && e.target.type !== 'range' && e.target.type !== 'checkbox')) { if (e.code === 'KeyR') things.turn(e.shiftKey ? 1 : -1); else if (e.code === 'Delete' || e.code === 'Backspace') { e.preventDefault(); things.remove(); } } });
$('#pickLeft').onclick = () => things.turn(1); $('#pickRight').onclick = () => things.turn(-1); $('#remove').onclick = () => things.remove(); $('#together').onchange = () => things.frame();
// which kind of base a side has: only that one is placed anew, unless it is of that kind already
for (const i of [0, 1]) $(`#base${i + 1}`).onchange = (e) => { const v = (params[`base${i + 1}`] = Number(e.target.value)), b = things.T?.bases?.[i]; if (b && (v === 2 ? b.ship : b.walls)) return status(`Side ${i + 1} has that already.`); make(b ? new Set([`base${i + 1}`]) : null); };

// ---- sculpting ----
const ray = new THREE.Raycaster(), hit = new THREE.Vector3(); let drag = null, over = false, click = null, aim = null;
function ground(e) {   // where the pointer meets the land: march the ray, then halve in
  ray.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), camera);
  const { origin: o, direction: d } = ray.ray;
  const surface = things.building();
  const floor = (x, z) => Math.max(heightAt(map, x, z), surface ? waterAt(map, x, z) ?? -Infinity : -Infinity);
  const f = t => o.y + d.y * t - floor(o.x + d.x * t, o.z + d.z * t);
  let a = 0;
  for (let t = 4; t < 5000; t += 4) {
    const x = o.x + d.x * t, z = o.z + d.z * t;
    if (Math.abs(x) < map.half && Math.abs(z) < map.half && f(t) < 0) {
      let b = t;
      for (let i = 0; i < 10; i++) {
        const c = (a + b) / 2;
        if (f(c) < 0) b = c;
        else a = c;
      }
      hit.set(o.x + d.x * b, 0, o.z + d.z * b);
      hit.y = floor(hit.x, hit.z);
      return true;
    }
    a = t;
  }
  return false;
}
function circle() { const r = Number($('#brush').value), p = ring.geometry.attributes.position; for (let i = 0; i < 64; i++) { const a = i / 32 * Math.PI, x = hit.x + Math.cos(a) * r, z = hit.z + Math.sin(a) * r; p.setXYZ(i, x, heightAt(map, x, z) + 0.6, z); } p.needsUpdate = true; }
canvas.addEventListener('pointerdown', (e) => {
  click = null; if (e.button !== 0 || e.shiftKey || !map || generating) return; const on = ground(e);
  if (!tool) { if (things.down(e, on && hit)) { e.stopImmediatePropagation(); canvas.setPointerCapture(e.pointerId); } else click = [e.clientX, e.clientY]; picked(); return; }   // (beside what is chosen: the view turns, or a click chooses)
  if (!on) return; e.stopImmediatePropagation(); if (tool.startsWith('add-')) { aim = true; things.hover(e, hit); canvas.setPointerCapture(e.pointerId); return hint(); } canvas.setPointerCapture(e.pointerId); remember();
  drag = { target: hit.y, was: map.h.slice(), w: map.w.slice(), y: e.clientY }; if (tool === 'lake') drag.lake = new Lake(map, hit.x, hit.z, Number($('#brush').value), deep()); if (tool === 'grow' || tool === 'clear' || tool === 'unroad') { drag.wipe = true; drag.roads = handRoads(); } if (tool === 'bend') { const on = nearest(handRoads().all, hit.x, hit.z); if (!on || on.d > 10) { drag = null; undo.pop(); $('#undo').disabled = !undo.length; return status('There is no road there. Take hold of one.', true); } drag.bend = [hit.x, hit.z]; drag.line = [[hit.x, hit.z]]; over = true; } if (tool === 'road') { drag.line = [[hit.x, hit.z]]; over = true; } if (tool === 'river') { drag.line = [[hit.x, hit.z]]; over = true; }
  if (tool === 'level') { drag.at = { ...hit }; drag.old = levelAt(map, hit.x, hit.z); if (drag.old === null) { drag = null; undo.pop(); $('#undo').disabled = !undo.length; status('There is no water here. Hold on a lake or a river.', true); } }
}, { capture: true });
canvas.addEventListener('pointermove', (e) => { over = (!!tool || !!things.grab) && !!map && !(e.buttons & 2) && ground(e); if (over && SCULPT.has(tool)) circle(); if (things.held && !generating && (aim || !e.buttons)) { things.hover(e, over && hit, aim); hint(); } if (aim) e.stopImmediatePropagation(); if (things.grab) { e.stopImmediatePropagation(); things.move(e, over && hit); } ring.visible = over && SCULPT.has(tool); if (drag) { e.stopImmediatePropagation(); if (drag.bend && over) { drag.to = [hit.x, hit.z]; const b = bend(handRoads().all, ...drag.bend, ...drag.to, Number($('#brush').value) * 2.2); if (b) trail(b[1].flatMap(pointsOf)); } else if (drag.line && over && Math.hypot(hit.x - drag.line.at(-1)[0], hit.z - drag.line.at(-1)[1]) > 3) { drag.line.push([hit.x, hit.z]); trail(tool === 'river' ? banks(drag.line, Number($('#brush').value)) : drag.line); } if (drag.at) { const by = Math.round((drag.y - e.clientY) * 0.04 * 10) / 10; if (by !== drag.by) { drag.by = by; status(`The water ${by < 0 ? 'down' : 'up'} ${Math.abs(by).toFixed(1)} m`); } } } }, { capture: true });
addEventListener('pointerup', (e) => { if (aim) { aim = null; things.land(); return hint(); } if (click) { const still = Math.hypot(e.clientX - click[0], e.clientY - click[1]) < 5; click = null; if (still) { things.choose(e, ground(e) && hit); picked(); } return; } if (things.grab) return things.up(); if (!drag) return; const d = drag; drag = null; trail(null); if (d.wipe) return wiped(d); if (d.bend || tool === 'road') return paved(d); stroke(d); });
// ---- roads and trees by hand ----  (shared/roads.js)
const handRoads = () => { const T = thingsOf(map), all = map.meta.roads || [], paths = T.paths, found = all.slice(0, all.length - paths.length); return { T, found, paths, all: [...found, ...paths] }; };
// the roads as they are to be from now on; what stands in the way of a new one goes
function lay(R, found, paths, fresh, text) {
  const { T } = R, off = T.houses.filter((h) => h.works || offRoad(fresh, h.x, h.z) > Math.min(h.w, h.d) * 2 + 1.5), lost = T.houses.length - off.length, was = { h: map.h.slice(), forts: map.meta.forts || [] };
  if (map.meta.battle) setDown(map, bare, { ...T, houses: off, paths, ...(map.meta.laid ? { found, stay: true } : { roads: found }) }); else { map.meta.roads = [...found, ...paths]; map.meta.paths = paths; map.h.set(bare); smoothRoads(); }
  redraw(was); touch(); status(`${text}${lost ? ` ${lost} house${lost > 1 ? 's' : ''} had to go.` : ''} Not saved yet.`);
}
function paved(d) {
  const no = (why) => { undo.pop(); $('#undo').disabled = !undo.length; status(why, true); }, R = handRoads();
  if (d.bend) { const b = d.to && bend(R.all, ...d.bend, ...d.to, Number($('#brush').value) * 2.2); if (!b) return no('Take hold of a road and pull it.'); const k = b[0], n = R.found.length; return lay(R, k < n ? R.found.filter((_, i) => i !== k) : R.found, [...R.paths.filter((_, i) => i !== k - n), ...b[1]], b[1], 'The road is bent.'); }
  const T = R.T, gates = (T.bases || []).flatMap((b) => (b.walls ? yard(b).gates : [b])), p = draw(d.line, R.all, [...gates, ...(T.flags || [])], T.houses); if (!p) return no('Hold the button and draw a longer line.'); if (R.paths.length + p.length > 150) return no('There are too many roads drawn by hand already.'); lay(R, R.found, [...R.paths, ...p], p, 'A road.');
}
// the brush goes over roads or trees: what is seen changes while he wipes, the rest when he lets go
function wipe() {
  const r = Number($('#brush').value), { x, z } = hit; if (drag.at2 && Math.hypot(x - drag.at2[0], z - drag.at2[1]) < r * 0.25) return; drag.at2 = [x, z];
  if (tool === 'unroad') { const R = drag.roads, n = erase(R.found, x, z, r), p = erase(R.paths, x, z, r); if (n !== R.found || p !== R.paths) { R.found = n; R.paths = p; drag.did = true; } return; }
  const g = paint(map.meta.grown || [], x, z, r, tool === 'clear' ? 0 : Math.max(0.1, Math.round(Number($('#power').value) / 5) / 20)); if (!g) return status('That is as much as one can paint. Use a larger brush.', true); if (g === map.meta.grown) return; map.meta.grown = g; drag.did = true;
}
function wiped(d) { if (!d.did) { undo.pop(); $('#undo').disabled = !undo.length; return; } if (d.roads && (tool === 'unroad')) return lay(d.roads, d.roads.found, d.roads.paths, [], 'The road is gone there.'); woods(); redraw(); touch(); status(`${tool === 'clear' ? 'Cleared' : 'Planted'}: ${map.trees.n} trees on the map. Not saved yet.`); }
// a stroke is done: the water finds its place, and what stands there is set down on the new ground
function stroke({ was, w, line, at, by, lake }) {
  let said = ''; if (lake) { lake.done(); if (lake.ran) said = 'The river runs through the lake now. '; } if (line) { const r = Number($('#brush').value); said = (thingsOf(map).bases || []).some((b) => b.walls && line.some(([x, z]) => beyond(b, x, z) < r + 4)) ? 'A base stands there: lead the river round it.' : river(map, line, Number($('#brush').value), Math.floor(Math.random() * 1e6), deep()); if (said) { undo.pop(); $('#undo').disabled = !undo.length; return status(said, true); } said = 'A river. '; }
  else if (at) { const q = shift(map, { h: was, w }, at.x, at.z, by || 0); if (q.why) status(q.why, true); if (q.why || !by) { undo.pop(); $('#undo').disabled = !undo.length; return; } said = `The water lies at ${q.level.toFixed(1)} m now${q.banked ? ', and its shore was raised with it' : ''}. `; }
  else if (SHAPES.has(tool)) { const n = settle(map, was); if (n > 12) said = 'The water ran in. '; }
  flood(quantize(map)); for (let k = 0; k < bare.length; k++) bare[k] += map.h[k] - was[k]; const old = { h: was, forts: map.meta.forts || [], ...(map.w.some((v, k) => v !== w[k]) ? { w } : {}) };
  if (map.meta.battle) setDown(map, bare, { ...thingsOf(map), stay: true, was }); else { map.h.set(bare); smoothRoads(); }
  redraw(old); touch(); status(`${said}Not saved yet.`);
}
const SHAPES = new Set(['raise', 'lower', 'smooth', 'flatten']), path = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x7fd4ff, depthTest: false })); path.frustumCulled = false; path.renderOrder = 9;
// both banks of a river as it is drawn, as far apart as it will be wide
function banks(l, r) { const a = [], b = []; l.forEach(([x, z], i) => { const p = l[Math.max(0, i - 3)], q = l[Math.min(l.length - 1, i + 3)], dx = q[0] - p[0], dz = q[1] - p[1], d = Math.hypot(dx, dz) || 1; a.push([x + dz / d * r, z - dx / d * r]); b.push([x - dz / d * r, z + dx / d * r]); }); return [...a, ...b.reverse(), a[0]]; }
function trail(l) { if (!l) { path.removeFromParent(); return; } path.geometry.dispose(); path.geometry = new THREE.BufferGeometry().setFromPoints(l.map(([x, z]) => new THREE.Vector3(x, heightAt(map, x, z) + 1, z))); world.scene.add(path); }

// ---- files ----
let saved = { official: [], custom: [], backups: [] }, source = null;   // source: the saved map on screen, null for an older version of one
const taken = (n) => saved.official.includes(n) || saved.custom.includes(n), free = (n) => { for (let i = 2; ; i++) if (!taken(`${n}-${i}`)) return `${n}-${i}`; };
const older = (id) => { const [n, t] = id.split('@'); return `${n}, ${t.slice(0, 10)} ${t.slice(11, 13)}:${t.slice(13, 15)}:${t.slice(15, 17)}`; };
async function list() {
  saved = await (await api('maps')).json(); const { playing, about, drafts, sent } = saved, group = (label, all, text, value = (m) => m) => { const g = document.createElement('optgroup'); g.label = label; g.append(...all.map((m) => new Option(text(m), value(m)))); return g; }, plain = (m) => (m === playing ? `${m} (playing)` : m), was = $('#maps').value, ready = (m) => about[m]?.ready;
  $('#maps').replaceChildren(...[group('Work in progress', saved.custom.filter((m) => !ready(m)), plain), group('Ready', saved.custom.filter(ready), plain), group('Official', saved.official, (m) => `${plain(m)}${!sent ? '' : sent.includes(m) ? ' · everyone has it' : ' · only on this computer yet'}`), group('Never saved', drafts, ({ name, at }) => `${name}, ${clock(at)}`, ({ name }) => `draft:${name}`), group('Earlier versions', saved.backups, older)].filter((g) => g.children.length)); if ([...$('#maps').options].some((o) => o.value === was)) $('#maps').value = was; $('#maps').title = `Your maps are kept in ${saved.folder}`; return playing;
}
const clock = (at) => new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
// What he works on is kept by itself a few seconds after each change, beside the saved maps, until he saves it or throws it away
const draftName = () => { try { const n = typed().slice(0, 40); return saved.official.includes(n) ? free(n) : n; } catch { return 'untitled'; } }; let keeping = false, draft = null, calm = 0;
setInterval(async () => { if (!map || stored === edits || !dirty || drag || generating || keeping || edits !== calm) { calm = edits; return; } keeping = true; const at = edits, n = draftName(); try { map.meta.name = n; await api(`drafts/${n}`, { method: 'POST', body: encodeMap(map) }); if (draft && draft !== n) await api(`drafts/${draft}`, { method: 'DELETE' }); draft = n; if (dirty) stored = at; else await dropDraft(); } catch { /* (the server is gone for the moment: again in a while) */ } keeping = false; }, 4000);
async function dropDraft() { const n = draft; draft = null; stored = edits; if (n) await api(`drafts/${n}`, { method: 'DELETE' }); }
// one that was never saved is offered when the editor opens
function offer() { const d = saved.drafts[0]; $('#found').hidden = !d; if (!d) return; $('#found span').textContent = `Your changes to ${d.name} from ${clock(d.at)} were never saved.`; $('#bring').onclick = go(async () => { $('#found').hidden = true; await bring(d.name); }); $('#forget').onclick = go(async () => { await api(`drafts/${d.name}`, { method: 'DELETE' }); await list(); offer(); }); }
async function bring(n) { const m = decodeMap(await (await api(`drafts/${n}`)).arrayBuffer()); if (map) remember(); cancelGeneration(); source = saved.custom.includes(n) ? n : null; draft = n; show(m, true); $('#name').value = n === 'untitled' ? '' : n; first = false; touch(); status(`${n === 'untitled' ? 'Your map' : n} is back as you left it. Not saved yet.`); }
const typed = () => { const n = $('#name').value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); if (!n) throw new Error('Give the map a name first.'); return n; };
async function save() {
  if (generating) throw new Error('Wait for the new map to finish generating.');
  const n = typed(); if (saved.official.includes(n)) { $('#name').value = free(n); throw new Error(`"${n}" is an official map and stays as it is. Press Save again to save yours as ${$('#name').value}.`); }
  if (n !== source && taken(n) && !confirm(`Replace your saved map "${n}"? The old one is kept under Earlier versions.`)) return null;
  map.meta.name = n; $('#name').value = n; await api(`maps/${n}`, { method: 'POST', body: encodeMap(map) }); dirty = false; await dropDraft(); source = n; await list(); $('#found').hidden = true; status(`Saved as ${n}, ${map.meta.ready ? 'ready' : 'work in progress'}.`); return n;
}
const go = (f) => async () => { try { await f(); } catch (e) { status(e.message, true); } };
const open = async (n) => { if (!n) return; if (n.startsWith('draft:')) return bring(n.slice(6)); if (dirty && map && !confirm('What you have not saved stays under Never saved. Open the other map?')) return; draft = null; const m = decodeMap(await (await api(`maps/${n}`)).arrayBuffer()); if (map) remember(); cancelGeneration(); const old = n.includes('@'), official = saved.official.includes(n); source = old ? null : n; show(m, true); if (official || saved.official.includes(m.meta.name)) $('#name').value = free(m.meta.name); first = false; dirty = false; stored = edits; status(official ? `Opened ${n}, an official map. What you change is saved as your own, ${$('#name').value}.` : `Opened ${old ? older(n) : n}.`); };
$('#save').onclick = go(save); $('#load').onclick = go(() => open($('#maps').value)); $('#play').onclick = go(async () => { const n = !dirty && saved.official.includes(source) ? source : await save(); if (!n) return; await api(`play/${n}`, { method: 'POST' }); await list(); status(`Playing ${n}. The game is open in another tab.`); window.open('/play.html', 'game03'); });
$('#state').onchange = () => { if ($('#state').value) map.meta.ready = true; else delete map.meta.ready; touch(); status(`${$('#state').value ? 'Ready' : 'Work in progress'}. Not saved yet.`); };
$('#erase').onclick = go(async () => { const n = $('#maps').value; if (!n || n.includes('@')) throw new Error('Choose one of your own maps in the list.'); if (n.startsWith('draft:')) await api(`drafts/${n.slice(6)}`, { method: 'DELETE' }); else { if (!confirm(`Delete "${n}"? It stays under Earlier versions.`)) return; await api(`maps/${n}`, { method: 'DELETE' }); if (source === n) source = null; } await list(); offer(); status(`${n.replace('draft:', '')} is taken away.`); });
// what official means is said where it is done
const promote = $('#promote'), replaces = () => { const as = $('#promoteAs').value, n = $('#name').value; $('#promoteKeeps').textContent = as === n ? '' : `The ${as} of today is kept under Earlier versions.`; };
// what the checks say of it, as they come in. Nothing stops the owner: but what is wrong is said, and the button says so too
function judged() {
  const all = check.verdict(), bad = all.some((q) => q.c === 'red'), wait = all.some((q) => !q.c); $('#promoteChecks').replaceChildren(...all.map((q) => { const li = document.createElement('li'), b = document.createElement('button'); b.textContent = q.text; b.dataset.lamp = q.c; if (Number.isFinite(q.x)) b.onclick = () => { promote.close(); check.ctx.go(q.x, q.z); }; else b.disabled = true; li.append(b); return li; }));
  $('#promoteYes').textContent = bad ? 'Make official anyway' : wait ? 'Make official without waiting' : 'Make official'; $('#promoteSay').textContent = bad ? `Something is wrong.${all.some((q) => q.c && q.c !== 'green' && Number.isFinite(q.x)) ? ' Lines with an arrow take you there.' : ' It is about the whole map, not one place.'} Save the report to let Claude look at it.` : wait ? 'This takes about a minute.' : all.some((q) => q.c === 'yellow') ? 'It works. What could be better is in yellow.' : 'All good.';
}
$('#official').onclick = go(async () => {
  if (!dirty && saved.official.includes(source)) throw new Error(`${source} is official already${!saved.sent ? '' : saved.sent.includes(source) ? ', and everyone has it' : '. The others get it when it has been sent to main: ask Claude'}.`); const n = typed(), poor = modesOf(map).filter((q) => !q.ready); if (saved.official.includes(n)) $('#name').value = free(n);
  $('#promoteNote').textContent = poor.length ? `It is not ready for ${poor.map((q) => q.name).join(' or ')}: the Main battle leaves it out there.` : ''; $('#promoteAs').replaceChildren(new Option(`a new map, ${$('#name').value}`, $('#name').value), ...saved.official.map((m) => new Option(`the new ${m}, in place of the old one`, m))); replaces(); promote.showModal(); judged(); if (!check.trying && !(check.fun && check.fresh)) check.trial();
});
$('#promoteAs').onchange = replaces; $('#promoteNo').onclick = () => promote.close(); $('#promoteYes').onclick = go(async () => { const as = $('#promoteAs').value; promote.close(); const n = await save(); if (!n) return; await api(`official/${n}/${encodeURIComponent(as)}`, { method: 'POST' }); await list(); await open(as); status(`${as} is official on this computer. The others get it when it has been sent to main: ask Claude.`); });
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
$('#discard').onclick = async () => { await dropDraft().catch(() => {}); toMenu(); };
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
orbit.maxPolarAngle = 1.5; orbit.minDistance = 1; orbit.maxDistance = 4000; orbit.enableZoom = false; const focus = new THREE.Vector3(); let last = performance.now();
// The wheel goes towards the ground under the pointer, as near as 7 m. OrbitControls would go towards a point of its own, and stop there though that may hang in the air.
// Over a panel it goes towards the middle of the view, unless there is something to scroll
const scrolls = (q) => { for (; q && q !== document.body; q = q.parentElement) if (q.matches('select, input, iframe, dialog') || (q.scrollHeight > q.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(q).overflowY))) return true; return false; };
const NEAREST = 7, FARTHEST = 2600, ahead = new THREE.Vector3(), aimAt = new THREE.Vector3();
addEventListener('wheel', (e) => {
  const there = e.target === canvas; if (!there && scrolls(e.target)) return; e.preventDefault(); e.stopImmediatePropagation(); if (!map || !e.deltaY || resting) return; const by = clamp(e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1) * (e.ctrlKey ? 8 : 1), -400, 400), on = ground(there ? e : { clientX: innerWidth / 2, clientY: innerHeight * 0.4 }); if (on) aimAt.copy(hit); else aimAt.copy(ray.ray.origin).addScaledVector(ray.ray.direction, 200);
  const far = camera.position.distanceTo(aimAt), to = by < 0 ? Math.min(far, Math.max(NEAREST, far * 0.95 ** (-by / 50))) : Math.max(far, Math.min(FARTHEST, far * 0.95 ** (-by / 50))); camera.position.sub(aimAt).multiplyScalar(to / far).add(aimAt); const min = heightAt(map, camera.position.x, camera.position.z) + 3; camera.position.y = Math.max(min, camera.position.y);
  camera.getWorldDirection(ahead); camera.updateMatrixWorld(); const l = ground({ clientX: innerWidth / 2, clientY: innerHeight / 2 }) ? clamp(camera.position.distanceTo(hit), 5, FARTHEST) : Math.max(20, to); orbit.target.copy(camera.position).addScaledVector(ahead, l); over = there && (!!tool || !!things.grab) && ground(e); if (over && SCULPT.has(tool)) circle();   // (what the view turns round is what is in its middle)
}, { capture: true, passive: false });
function size() { renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5)); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); } addEventListener('resize', size); size();
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(0.05, (now - last) / 1000); last = now; if (!world || resting) return;
  if (preview) {
    const tick = now * TICK_RATE / 1000, r = preview.push.resort;
    if (tick >= r.at) r.phase = IMPACT;
    if (tick > r.at + 30 * TICK_RATE) stopPreview();
    else launchSites.update(map, preview, tick);
  }
  if (drag && over && (tool === 'lake' || tool === 'fill')) { const r = Number($('#brush').value), { x, z } = hit; if (!drag.last || Math.hypot(x - drag.last[0], z - drag.last[1]) > r * 0.15) { drag.last = [x, z]; if (tool === 'fill') fill(map, x, z, r); if (tool === 'lake' && drag.lake.dab(x, z)) { const all = [...drag.lake.at, ...[...drag.lake.joins].flatMap((n) => drag.lake.lakes[n - 1].filter((_, i) => i % 40 === 0).map((k) => [(k % map.n) * 2 - map.half, Math.floor(k / map.n) * 2 - map.half]))]; for (const [a, b] of all) world.land.changed(a, b, r + 46); } else world.land.changed(x, z, r + 46); drag.wet = true; } if (drag.wet && now > (drag.next || 0)) { const t = performance.now(); world.water.setMap(map); drag.wet = false; drag.next = now + Math.max(120, (performance.now() - t) * 4); } circle(); }
  else if (drag?.wipe && over) { wipe(); if (drag.did && tool !== 'unroad' && now > (drag.next || 0)) { const t = performance.now(); woods(); world.trees?.setMap(map); drag.next = now + (performance.now() - t) * 3 + 120; } circle(); }
  else if (drag && over && SHAPES.has(tool)) { const r = Number($('#brush').value), p = Number($('#power').value) / 100; dab(map, tool, hit.x, hit.z, r, tool === 'raise' || tool === 'lower' ? p * dt * 60 : Math.min(1, p * dt * 30), drag.target); world.land.changed(hit.x, hit.z, r); circle(); }
  orbit.update(); const min = heightAt(map, camera.position.x, camera.position.z) + 3; if (camera.position.y < min) { orbit.target.y += min - camera.position.y; camera.position.y = min; } focus.copy(orbit.target); camp?.update(map, dt, camera.position); world.update(camera, focus, now / 1000); lamps?.update(dt, camera.position); world.render(renderer, camera);
}
requestAnimationFrame(frame); fields();
// ---- the pictures on the cards ----  each is drawn once, from the very shape that is put down
function pictures() {
  const W = 164, H = 112, scene = new THREE.Scene(), rt = new THREE.WebGLRenderTarget(W * 2, H * 2), px = new Uint8Array(W * H * 16), cam = new THREE.PerspectiveCamera(24, W / H, 1, 3000), sun = new THREE.DirectionalLight(0xfff1dc, 2.6), was = [renderer.getClearColor(new THREE.Color()), renderer.getClearAlpha(), renderer.shadowMap.enabled]; sun.position.set(-3, 5, 6); scene.add(sun, new THREE.HemisphereLight(0xcfe0f0, 0x6a6152, 1.7)); renderer.shadowMap.enabled = false;
  for (const [k] of CARDS) { const o = things.picture(k); scene.add(o); o.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(o), c = b.getCenter(new THREE.Vector3()), r = b.getSize(new THREE.Vector3()).length() / 2, a = new THREE.Vector3(0.75, 0.5, 1).normalize(); cam.position.copy(c).addScaledVector(a, r / Math.sin(0.2094) * 0.86); cam.lookAt(c); cam.updateMatrixWorld();
    renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(scene, cam); renderer.readRenderTargetPixels(rt, 0, 0, W * 2, H * 2, px); renderer.setRenderTarget(null); const big = document.createElement('canvas'); big.width = W * 2; big.height = H * 2; const x = big.getContext('2d'), I = x.createImageData(W * 2, H * 2), curve = (v) => 255 * Math.min(1, v / 255) ** (1 / 2.2); for (let j = 0; j < H * 2; j++) for (let i = 0; i < W * 2; i++) { const p = ((H * 2 - 1 - j) * W * 2 + i) * 4, q = (j * W * 2 + i) * 4; for (let n = 0; n < 3; n++) I.data[q + n] = curve(px[p + n]); I.data[q + 3] = px[p + 3]; } x.putImageData(I, 0, 0); const g = $(`[data-t=add-${k}] canvas`).getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(big, 0, 0, W, H); scene.remove(o); }
  rt.dispose(); renderer.setClearColor(...was.slice(0, 2)); renderer.shadowMap.enabled = was[2];
}
window.G3E = { choices, check, get edits() { return edits; }, get stored() { return stored; }, get lamps() { return lamps; }, get map() { return map; }, camera, orbit, get world() { return world; }, params, things };
go(async () => { const playing = await list(); await open(playing); pictures(); undo = []; $('#undo').disabled = true; offer(); })();
