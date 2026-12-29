import { controllers, localMode, guestName, splitButton } from './local-seats.js';
import { LocalPair } from './local-pair.js';
import { results } from './results.js';
import { AwardFeed } from './awards.js';
// The game page: the third-person camera, the HUD, the menu and the panels round the match (net.js), the scene (render/)
// and the controls (controls.js, touch.js).
import * as THREE from 'three';
import { commanderPanel } from './commander.js';
import { AUTO_TIME } from '/shared/commander.js';
import { Focus, HINTS, footOf, hintsOn, showFoot } from './focus.js';
import { reloadForUpdate } from '/fieldkit/client/pwa.js';
import { Controls, SLOTS, helpFor, holding } from './controls.js';
import { controlsScreen } from './controls-screen.js';
import { touchButtons } from './touch.js';
import { mobileProfile, mobileQuality } from './mobile.js';
import { canFill, fill, installButton, stayAwake, worker } from './app.js';
import { weaponIcon } from './render/icons.js';
import { clamp, lerp } from '/fieldkit/core/math.js';
import { Client } from './net.js';
import { makeRenderer, World } from './render/world.js';
import { eyepiece } from './render/eyepiece.js';
import { loadSoldierAssets, SoldierView } from './render/soldier.js';
import { Helmets } from './render/helmets.js';
import { loadTrees } from './render/trees.js';
import { loadHouses } from './render/masonry.js';
import { loadRock } from './render/rock.js';
import { loadFilms } from './render/films.js';
import { CarView, loadCar } from './render/car.js';
import { HeliView, loadHeli } from './render/heli.js';
import { HeliHud } from './helihud.js';
import { TankView, loadTank } from './render/tank.js';
import { TankHud, toHit } from './tankhud.js';
import { TransportView, loadTransport } from './render/transport.js';
import { LiftHud } from './lifthud.js';
import { HeightMeter } from './height.js';
import { EYE as OVER, HOLD, CHUTE, KIND as LIFTS, LIFTER, SAFE, STEP, doorAim, floorAt as deckAt, pivot } from '/shared/transport.js';
import { hatchAim, CANNON, HATCH, KIND as TANKS, ahead as rolls, aimsAt, breech, mans, onTurret } from '/shared/tank.js';
import { HELI, NOSE, SIGHT, ahead, clear, gunAim, placeOn } from '/shared/heli.js';
import { carHit, heading, seatFor, seatsOf } from '/shared/car.js';
import { houseHit, indoors, toWorld, topAt as floorAt } from '/shared/houses.js';
import { PRONE } from '/shared/prone.js';
import { wrapAngle } from '/fieldkit/core/math.js';
import { decodeMap, heightAt, waterAt } from '/shared/terrain.js';
import { treeAt } from '/shared/trees.js';
import { FightHud } from './fighthud.js';
import { BattleHud, whose } from './battlehud.js';
import { SquadHud, SquadList } from './squadhud.js';
import { FIELD_MESSAGES, SAY, SAYS, firstChoice, whyNot } from '/shared/squad.js';
import { SIDES, WHY, facing, inZone, drops, letter, toFace } from '/shared/battle.js';
import { Fight } from './render/fight.js';
import { BLASTS, BOOM } from '/shared/blast.js';
import { GUNS, LOBS, MAG, SPARE, gunIn, gunOf, secondsIn, spreadOf } from '/shared/weapons.js';
import { Sway, scopeOf, slowing, recoilState, kickView, settleView } from './scope.js';
import { CLASSES, GADGETS, carries, helpTime } from '/shared/classes.js';
import { KitPicker } from './kits.js';
import { bulletOf } from '/shared/bullets.js';
import { EV } from '/shared/protocol.js';
import { Physics, loadPhysics, physicsReady } from '/shared/physics.js';
import { BTN, LIE, REACH, TICK_RATE, toFallen, isDown, stairAt } from '/shared/sim.js';
import { CLIPS, DRAW, ID, reloads } from '/shared/clips.js';
import { MapView } from './mapview.js';
import { Minimap } from './minimap.js';
import { AirHud } from './airhud.js';
import { DEATHCAM, DeathCam } from './deathcam.js';
import { PlaneView, makeJet } from './render/plane.js';
import { flareGun, glasses } from './render/tools.js';
import { PackView, packModel, smokeModel } from './render/packs.js';
import { Mender, SentryView } from './render/sentry.js';
import { AT, REPAIRS, pieceBox, standing } from '/shared/repair.js';
import { DepotView } from './render/depots.js';
import { Lamps } from './render/lamps.js';
import { powered, switchAt } from '/shared/lights.js';
import { BaseView } from './render/base.js';
import { LOW, depotAt, depotsOf, sideOf, stock } from '/shared/fuel.js';
import { sentryOf } from '/shared/sentry.js';
import { AIR as SKYWARD, KINDS as BASE_GUNS, NOBODY, gunBy, limit } from '/shared/emplacement.js';
import { EmplacementView } from './render/emplacement.js';
import { loadGuns } from './render/guns.js';
import { CHARGE, CHARGES, BREACH, carried, chargeOf, ready } from '/shared/charges.js';
import { ChargeView } from './render/charges.js';
import { AMMO, DETONATOR, MEDPACK, PACKS, TOOL, inReach } from '/shared/packs.js';
import { glassAt, shines } from '/shared/glint.js';
import { ChipClock, Pace } from './render/pace.js';
import { warm } from './render/warm.js';
import { Auto, Q, choose, readChoice } from './render/quality.js';
import { LagLog } from './laglog.js';
import { Chutes } from './render/chute.js';
import { CABIN, SHOVE, planeAt } from '/shared/plane.js';
import { above } from '/shared/sky.js';
import { RECON, spotted } from '/shared/strike.js';
import { Sound } from './sound.js';
import { Radio } from './radio.js';
import { FIGURES, WAR, soundRows, warLevel } from './settings-screen.js';
import { KINDS } from '/shared/weather.js';

const sway = new Sway(), sights = { step: 0, fov: 0, all: false, of: null, x: 0, y: 0, yaw: 0, pitch: 0 };   // (the sight he looks through: which zoom, the degrees seen just now, x and y: how far the glass trails behind the eye. all: every gun's, only to try, from the testing list)
const mobile = mobileProfile(navigator, matchMedia('(pointer: coarse)').matches);
// Mobile comparison run. Keep server state and the animated fall path identical.
const physicalFalls = !mobile || new URLSearchParams(location.search).get('rapier') === '1';
// Keep a same-build comparison available on phones without changing desktop contexts.
const antialias = !mobile || new URLSearchParams(location.search).get('msaa') === '1';
const $ = (s) => document.querySelector(s), canvas = $('#view'), renderer = makeRenderer(canvas, { antialias }), camera = new THREE.PerspectiveCamera(62, 1, 0.1, 6000);
const rides = []; let plane = null, chutes = null, packs = null, sentries = null, posts = null, depots = null, camp = null, lamps = null, charges = null, mender = null, helmets = null, fight = null, world = null, assets = null, mine = null, pendingMap = null, joined = false; const others = new Map(), seen = new Set();
const sound = new Sound(), heard = sound.rec.load(), radio = new Radio((id) => (sound.speaks ? sound.spoken.has(id) : 0), (id, k, said) => sound.speak(id, k, said)); const say = (t) => { $('#say').hidden = !t; if (t) $('#say').textContent = t; };

const soloTesting = new URLSearchParams(location.search).has('testing');
const launchTest = soloTesting && JSON.parse(sessionStorage.getItem('game03.launchTest') || 'null');
if (soloTesting) sessionStorage.removeItem('game03.launchTest');
let tests = null, version = ''; fetch('/api/version').then((r) => r.json()).then((v) => { version = v.version; if (v.testing) { G.testing = true; watchLag(); import('./testing.js').then((m) => m.testing(client, input, G, radio, soloTesting, launchTest, () => openTab('testing'))).then((f) => { if (f) { tests = f; f.tab(pane('testing'), () => menu(false)); $('#menu .tabs').append(testTab); device(); if (tabNow === 'sound') openTab('sound'); } }); } }).catch(() => {});   // which game this is (server/version.js)

function mapError(error) {
  console.error(error);
  ended('The map could not be loaded. Go back to the menu and try again.');
}
// the loading screen: what is going on until he can choose where to drop in. ended: nothing more will come, and why
const loading = (text) => { $('#loading [role=status]').textContent = text; }, over = () => $('#loading').classList.contains('over');
function ended(why) { loading(why); $('#loading').classList.add('over'); document.body.classList.add('loading'); $('#toStart').focus(); }
async function useMap(hash) {
  loading('Preparing the battlefield…');
  const r = await fetch(`/map/${hash}`); if (!r.ok) throw new Error('Map unavailable'); const map = decodeMap(await r.arrayBuffer());
  if (!world) { world = new World(map, mobile ? { compact: true, cloudTile: 48, shadow: 512, reach: 22 } : undefined); world.soldierView = s => s.id === client.id ? mine : others.get(s.id); world.addTrees(assets.trees, antialias); world.front.level = soloTesting ? 0 : warLevel(); fight = new Fight(world, sound); fight.model = assets.weapons[4].scene; plane = new PlaneView(world.scene, assets); chutes = new Chutes(world.scene); packs = new PackView(world.scene, assets); sentries = new SentryView(world.scene, assets.guns); posts = new EmplacementView(world.scene, assets.guns); depots = new DepotView(world.scene); camp = new BaseView(world.scene); world.lamplight = lamps = new Lamps(world.scene); charges = new ChargeView(world.scene); mender = new Mender(world.scene); packs.arrives = (kind, slot) => { if (kind === MEDPACK) return hudFight.fed(true); sound.click('pick'); if (slot === client.s.weapon) hudFight.fed(false); const { b } = cells.get(slot); b.classList.remove('fed'); void b.offsetWidth; b.classList.add('fed'); }; helmets = new Helmets(world, assets, sound); world.sound = sound; assets.splash = (...a) => world.spray.splash(...a); assets.step = (...a) => world.step(...a); assets.rustle = (o, knee) => { const y = heightAt(world.map, o.x, o.z); if (knee) sound.step(o.x, o.z, 3, world.under(o.x, o.z), y); sound.rustle(o.x, y + 0.4, o.z, knee); }; world.front.on = world.life.on = (...a) => sound.happen(...a); world.onStep = (x, z, speed, on, s, y) => sound.step(x, z, speed, on, y ?? heightAt(world.map, x, z)); fight.blasts.lamp = plane.lamp; useGraphics(); } else { world.setMap(map); for (const o of others.values()) o.dispose(); others.clear(); chutes.clear(); helmets.clear(); sentries.clear(); }
  world.air.match = client.commander;
  camp.open(map); if (!client.built) lamps.set(map);   // (or it follows with the houses, onHouses)
  small.open(map); physics(map); mine ??= new SoldierView(assets, world.people); mine.lastY = null; input.orders.reset(); getReady(); client.ready(hash, map); setTimeout(() => sound.spoken.load(), 1000); input.yaw = 0; input.pitch = 0; if (client.waits) { say(''); if (!pair) dropMap(true); }
}
// one of everything, drawn once before anyone sees it. Kept, but out of the scene: its shaders go when the last one using them does
let spare = null, swapped = false; function getReady() {
  if (spare) return; const S = world.scene, people = [[1, 0], ...CLASSES.map((_, k) => [2, k])].map(([team, kit]) => { const v = new SoldierView(assets, S); v.wear(team, kit); return v; }), car = new CarView(assets.car, world), heli = new HeliView(assets.heli, world), tank = new TankView(assets.tank, world), lifter = new TransportView(assets.lift, world), all = [...people.map((v) => v.group), car.group, car.wreck.group, heli.group, heli.wreck.group, tank.group, tank.wreck.group, lifter.group, glasses(), flareGun(), packModel(1), packModel(3), makeJet()]; helmets.show(true); world.raise({ flags: [{ x: 0, z: 0, owner: 0, hold: 0 }] }, 1, 0); S.add(...all); plane.group.updateMatrixWorld(true);
  world.update(camera, { x: 0, y: 0, z: 0 }, 0, []); world.beams.warm(renderer); warm(renderer, S, camera, () => world.render(renderer, camera)); S.remove(...all); helmets.show(false); spare = all;
}
function physics(map) { assets.physics?.free(); assets.physics = physicalFalls && physicsReady() ? new Physics(map) : null; }
const client = new Client({
  testing: soloTesting,
  onCommander: (state) => {
    commander.update(state);
    const label = state.candidate ? 'Game Commander · Vote open' : 'Game Commander';
    $('#deployCommander').textContent = label; $('#menu [data-tab=commander]').classList.toggle('vote', !!state.candidate);
    if (world) world.air.match = state;
    for (const button of $('#kinds').children) button.disabled = !!state.weather;
    const setHour = state.minute !== AUTO_TIME;
    const source = $('#weatherSource');
    source.hidden = !state.weather && !setHour;
    source.textContent = state.weather && setHour ? 'The Game Commander has set the weather and time of day.' :
      state.weather ? 'The Game Commander has set the weather.' : 'The Game Commander has set the time of day.';
    $('#hour').disabled = setHour;
    $('#follow').disabled = $('#hour').disabled || fixed.hour === null;
  },
  onHouses: () => { world?.built(); if (world) lamps?.set(world.map); small.build(); },
  onLamp: at => fight?.glass(at),
  onSwitch: (h) => sound.flick(h, client.s),
  onBroke: (o) => { world?.broke(o); if (o.why === 6) { const b = pieceBox(o.h, o.list[0][0], -1), [x, z] = toWorld(o.h, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2); sound.placed(x, o.h.y + (b.y0 + b.y1) / 2, z); } for (const q of fight?.nades || []) if (Math.hypot(q.g.x - o.h.x, q.g.z - o.h.z) < o.h.r) q.g.still = false; if (o.why === 2 || o.why === 3) shake = Math.min(2.6, shake + (o.why === 2 ? 1.2 : 0.5) / (1 + (Math.hypot(o.h.x - eye.x, o.h.z - eye.z) / 14) ** 2)); },
  onMap: (hash) => { tests?.again(); pendingMap = assets ? useMap(hash).catch(mapError) : hash; },
  onKick: (why) => { joined = false; client.waits = false; $('#drop').hidden = true; delete document.body.dataset.sheet; input.enabled = false; document.exitPointerLock?.(); playing(false); if (why === 'out of date' && reloadForUpdate({ key: 'game03.update' })) { loading('The game was updated. Loading the new version…'); document.body.classList.add('loading'); return; } ended(why === 'out of date' ? 'The game was updated, but the new version isn’t here yet. Trying again in a moment.' : why === 'server full' ? 'The server is full. Try again in a while.' : why); },
  onShot: (b, s) => { if (b.sentry) return; if (b.setOff) { sound.click(ready(client.map, s) ? 'zoom' : 'dry'); return; } if (b.charge) { sound.stick(b.x, b.y, b.z, true); return; } if (b.mend) { fight?.mend(world.map, s, true); return; } if (b.pack) { sound.click('in'); return; } if (b.flare) { fight?.strikes.flare(b, client.team, client.battle?.bases[client.team - 1]); return; } if (b.nade) { fight?.nade(b, true, client.id); return; } if (b.base) { fight?.shot(b, posts.one(b.base - 1), true, client.id); kick(GUNS[b.gun]); shake = Math.min(1.2, shake + (b.gun === 17 ? 0.9 : 0.12)); return; } fight?.shot(b, mine, true, client.id); kick(gunOf(s)); }, onEvent: happened,
  onStatus: (s) => { if (!joined) return; say(s === 'open' ? '' : 'Connection lost. Reconnecting…'); if (!world) loading(s !== 'reconnecting' ? 'Connecting to the match…' : 'The server can’t be reached. Trying again…'); },
});
const input = new Controls(canvas, client.s, (what, arg) => ({ map: () => dropMap($('#drop').hidden), weather: () => quick('graphics', '#sky'), graphics: () => quick('graphics', '#graphics'), help: () => help($('#keys').hidden), lost: () => { say('The gamepad is gone. Mouse and keyboard work.'); setTimeout(() => say(''), 5000); if (joined && !sheet()) menu(true); }, order: () => sendSquad(arg), zoom: () => zoomTo(arg), gadget: () => { const { s } = client, g = CLASSES[s.kit].gadget, why = g > 1 ? noMore(g) : s.wait ? `The next sentry gun in ${Math.ceil(s.wait / TICK_RATE)} s` : sentryOf(world.map, s) ? '' : 'No room for the sentry gun here'; if (why) { sentryWhy = why; noRoom = performance.now() + 1600; } sound.click(why ? 'dry' : 'in'); }, test: () => { if (!sheet() && client.alive) tests?.(); } })[what]?.());
const splitMode = new URLSearchParams(location.search).get('split');
let pair = !mobile && !soloTesting && ['pads', 'keyboard'].includes(splitMode)
  ? new LocalPair(client, input, camera, splitMode === 'pads') : null;
if (pair) document.body.classList.add('local-pair');

const soldierAssets = loadSoldierAssets(renderer, !!mobile);
const bothKinds = (a) => Promise.all([loadCar(renderer, a.lod0), loadHeli(renderer, a.lod0), loadTank(renderer, a.lod0)]), vehicles = mobile ? soldierAssets.then(bothKinds) : null;
Promise.all([soldierAssets, loadTrees(renderer), loadRock(renderer, !!mobile), loadFilms(renderer), vehicles, loadHouses(renderer, !!mobile), loadGuns(renderer, !!mobile)]).then(async ([a, trees, , , car, , guns]) => {
  a.trees = trees; a.guns = guns;
  [a.car, a.heli, a.tank] = car ?? await bothKinds(a); a.lift = loadTransport(a.lod0);
  await Promise.race([heard, new Promise((r) => setTimeout(r, 8000))]); assets = a; if (pendingMap && typeof pendingMap === 'string') pendingMap = useMap(pendingMap).catch(mapError);
  if (physicalFalls) loadPhysics().then(() => { if (world) physics(world.map); }).catch((e) => console.error('no physics: soldiers fall by the clip instead', e));
  cells.get(2).pic.replaceChildren(weaponIcon(renderer, a.weapons[2].scene)); a.tubes = Object.fromEntries(Object.entries(a.launchers).map(([k, w]) => [k, weaponIcon(renderer, w.scene)])); a.arms.forEach((w, k) => { if (CLASSES[k].gun.scope.through && w.whole) hudFight.frame(eyepiece(renderer, w.whole)); w.whole = null; }); a.pics = a.arms.map((w) => weaponIcon(renderer, w.scene)); cells.get(1).pic.replaceChildren(a.pics[client.s.kit]); const g = weaponIcon(renderer, a.weapons[4].scene, 40, 40); cells.get('grenade').pic.replaceChildren(g); cells.get('smoke').pic.replaceChildren(weaponIcon(renderer, smokeModel(), 40, 40)); fingers.all.grenade.replaceChildren(weaponIcon(renderer, a.weapons[4].scene, 40, 40)); enter(); },
  ).catch(e => {
    console.error(e);
    ended('The game could not be loaded. Go back to the menu and try again.');
  });
// ---- where to drop in: chosen first of all, and with M while playing ----
const hudBattle = new BattleHud($('#battle'), $('#board .halves')), hudSquad = new SquadHud($('#battle'), (text, secs) => hudBattle.say(text, 'mate', secs)), teamOf = (id) => names()?.get(id)?.team || 0;
const inTank = (s) => { const c = s.ride && client.map?.cars?.[s.ride - 1]; return c?.kind === TANKS ? c : null; };   // crewed: he aims a gun of the vehicle he sits in
const hudHeli = new HeliHud($('#heli')), hudTank = new TankHud($('#tank')), hudLift = new LiftHud($('#lift')), hudHigh = new HeightMeter($('#high')), crewed = (s) => s.ride > 0 && (s.weapon === NOSE || s.weapon === HATCH || (s.weapon === CANNON && !!inTank(s) && mans(inTank(s), s))), hudFight = new FightHud($('#fight')), names = () => client.last?.players, nameOf = (id) => names()?.get(id)?.name || 'Someone'; let hurtAt = -1e9, wish = null, wishAt = 0, diedAt = 0;
const hudAir = new AirHud($('#aloft')), small = new Minimap($('#battle'));
if (pair) pair.maps(small);
$('#addGuest').onclick = () => {
  const mode = localMode(controllers());
  if (mobile || soloTesting || !joined) return;
  if (pair) {
    pair.stop();
    pair = null;
    document.body.classList.remove('local-pair');
    history.replaceState(null, '', location.pathname);
    size();
    if (client.waits || client.s.dead) dropMap(true);
    else menu(false);
    return;
  }
  if (!mode) return;
  pair = new LocalPair(client, input, camera, mode === 'pads');
  pair.maps(small);
  document.body.classList.add('local-pair');
  pair.guest.connect(guestName(client.net.name), level);
  size();
  menu(false);
};
let selection = null, suggested = true, openedAt = 0;   // suggested: he hasn't chosen himself yet, so the best place is chosen for him (firstChoice)
const again = new MapView($('#drop'), selectSpawn);
const spawnButton = $('#home');
$('#drop').append($('#drop .pair'));

function selectSpawn(point) {
  selection = point;
  suggested = false;
  again.put(again.mark, null);
  updateSpawn();
}
function selectMate(id) {
  selectSpawn({ mate:id });
}
// The place chosen for him stays as long as he can drop in there, so that it doesn't jump about under his finger. Only
// just after the map opened does a mate still take the place of a flag or the base: at the start of a match they land then
function suggest() {
  const b = client.battle, own = client.team && b?.bases[client.team - 1];
  if (!suggested || wish || !own || (selection && !spawnReason() && (selection.mate || performance.now() - openedAt > 3000))) return;
  selection = firstChoice(client.squad, [...(names()?.values() || [])], client.team, drops(b, client.team), client.waits ? own : client.s);
}
function spawnReason() {
  if (!selection) return 'Select a spawn point';
  if (selection.mate) {
    return whyNot(client.squad, selection.mate);
  } else if (client.battle && !drops(client.battle,client.team).some(p => p.x === selection.x && p.z === selection.z)) {
    return 'Location unavailable';
  }
  return '';
}
function updateSpawn() {
  suggest();
  const reason = spawnReason();
  const point = selection?.mate ? names()?.get(selection.mate) : selection;
  again.put(again.selected,point);
  let title = 'selected location';
  if (selection?.mate) title = nameOf(selection.mate);
  else if (selection?.base) title = 'base';
  else if (selection && client.battle) {
    const i = client.battle.flags.findIndex(f => f.x===selection.x && f.z===selection.z);
    if (i>=0) title = 'flag '+letter(i);
  }
  const label = reason || 'Spawn at '+title;
  if (spawnButton.textContent !== label) spawnButton.textContent = label;
  spawnButton.disabled = !!reason;
}
spawnButton.onclick = () => {
  if (!spawnReason()) land(selection);
};
$('#jump').onclick = () => land({ plane:true });
// our side's squads, beside that map. The server decides; asked for says which one we wait to hear about
const squadList = new SquadList((k) => { sound.click('pick'); client.joinSquad(k); }); const side = document.createElement('div'); side.className = 'side'; $('#drop').append(side);
// the class he wants, beside the squads: kept for next time, and told to the server with each drop (net.js)
const kitPicker = new KitPicker((k) => { sound.click('pick'); client.kit = k; localStorage.setItem('game03.kit', String(k)); }), kitOf = (id) => names()?.get(id)?.kit ?? 0; client.kit = CLASSES[Number(localStorage.getItem('game03.kit'))] ? Number(localStorage.getItem('game03.kit')) : 0; side.append(kitPicker.box, squadList.box);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
// mate: whom he asked to land by; looked: the view turned for him so far, null once it is his own
const deployment = { pending:0, mate:0, looked:null, since:null, start:new THREE.Vector3(), rotation:new THREE.Quaternion() };
// Match the map's +Z up, -X right coordinates at every terrain height.
const overhead = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 1800);
overhead.up.set(0, 0, 1);
overhead.position.set(0, 700, 0);
overhead.lookAt(0, 0, 0);
// Tree detail selection uses the normal camera's reference field of view.
overhead.fov = 62;
const previousViewport = new THREE.Vector4();
function positionOverhead() {
  const half = again.span / 2;
  overhead.position.set(again.cx, 700, again.cz);
  if (overhead.right !== half) {
    overhead.left = overhead.bottom = -half;
    overhead.right = overhead.top = half;
    overhead.updateProjectionMatrix();
  }
  overhead.updateMatrixWorld();
}
function drawOverhead() {
  const rect = again.box.getBoundingClientRect();
  const people = world.people.visible;
  const exposure = renderer.toneMappingExposure;
  renderer.getViewport(previousViewport);
  try {
    // Our own are marks on the map. Of the enemy nothing is shown: no soldiers, and no cars or parachutes but our own
    // (their shots, lamps and dust are left out where they are made: secret below)
    world.people.visible = false; for (const v of rides) { v.shownWas = v.group.visible; if (v.secret) v.group.visible = false; } chutes.only(client.team);
    renderer.toneMappingExposure = exposure * (1.25 + 3.5 * world.nightNow);
    renderer.setViewport(rect.left, innerHeight - rect.bottom, rect.width, rect.height);
    world.render(renderer, overhead);
  } finally {
    renderer.setViewport(previousViewport);
    renderer.toneMappingExposure = exposure;
    world.people.visible = people; for (const v of rides) if (v.shownWas !== undefined) v.group.visible = v.shownWas; chutes.only(0);
  }
}
function requestDescent(p) {
  deployment.pending = p?.plane ? 0 : performance.now()+3000;
  deployment.mate = p?.mate || 0;
}
// Just landed, he looks at the mate he landed by, or where there is something to do (toFace), and goes on doing so while
// the camera comes down: a mate walks on meanwhile. As soon as he turns the view himself it is his
function lookThere(s, first) {
  if (soloTesting && (tests?.field() ?? true)) { deployment.looked = null; return; }
  if (first) { deployment.looked = [input.yaw, input.pitch]; if (s.air || s.ride || !client.battle || !client.team) deployment.looked = null; }
  const was = deployment.looked;
  if (!was) return;
  if (!first && (deployment.since === null || Math.abs(wrapAngle(input.yaw - was[0])) > 1e-4 || Math.abs(input.pitch - was[1]) > 1e-4)) { deployment.looked = null; return; }
  const mate = deployment.mate && [...client.others()].find(o => o.id === deployment.mate && !o.ride && !o.air && !o.dead);
  const at = toFace(client.battle, client.team, s, mate || null);
  if (!at) return;
  input.yaw = wrapAngle(facing(s, at));
  input.pitch = at === mate ? clamp(Math.atan2(mate.y - s.y - 0.25, Math.hypot(mate.x - s.x, mate.z - s.z)), -0.4, 0.4) : -0.03;
  deployment.looked = [input.yaw, input.pitch];
}
// Shot down: the camera at the enemy who did it (deathcam.js), in place of the one just set. Gives the enemy while they are watched
const deathcam = new DeathCam(), kept = { yaw: 0, pitch: 0, jump: false }, ownView = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, fov: 62 };
function watchFoe(s, dt, combat, cameraView) {
  return followAttacker(s, dt, combat?.client ?? client, combat?.input ?? input, cameraView ?? camera,
    combat?.deathcam ?? deathcam, combat?.kept ?? kept, combat?.ownView ?? ownView,
    combat?.fight ?? pair?.host.fight ?? hudFight);
}
function followAttacker(s, dt, client, input, camera, deathcam, kept, ownView, hudFight) {
  const was = deathcam.away, down = client.alive && (s.dead || s.hp === 0); if (down) deathcam.fell = true;
  if ((!down && deathcam.fell) || !$('#drop').hidden || over()) { deathcam.stop(); deathcam.fell = deathcam.killed = false; }
  const jump = input.jumping && !sheet(); if (jump && !kept.jump && down) deathcam.press(); kept.jump = jump;
  let view = null, foe = null;
  if (deathcam.on) {
    const o = [...client.others()].find((q) => q.id === deathcam.id), car = o?.ride ? rides[o.ride - 1] : null, C = car?.c && car.group.position;
    foe = o ? { x: o.x, y: o.y, z: o.z, aimYaw: o.aimYaw, aimPitch: o.aimPitch, eye: o.prone ? PRONE.eye : o.crouch ? 1.12 : 1.58, aim: o.aim, low: isDown(o) || o.prone, gone: o.dead || isDown(o), car: C ? { x: C.x, y: C.y, z: C.z, yaw: heading(car.c) } : null } : null;
    Object.assign(ownView, { x: camera.position.x, y: camera.position.y, z: camera.position.z, yaw: input.yaw, pitch: input.pitch, fov: camera.fov });
    view = deathcam.update(dt, ownView, foe, (x, y, z, dx, dy, dz, d) => openFor(x, y, z, dx, dy, dz, d, !!C), (x, z) => { const w = waterAt(world.map, x, z); return Math.max(heightAt(world.map, x, z) + 0.3, w === null ? -1e9 : w + 0.25); }, (a, b) => !!houseHit(world.map, a.x, a.y, a.z, b.x - a.x, b.y - a.y, b.z - a.z));
    if (deathcam.cut) { deathcam.cut = false; if (!pair) canvas.animate([{ opacity: 0.15 }, { opacity: 1 }], 260); }
  }
  if (deathcam.away) { if (!was) { kept.yaw = input.yaw; kept.pitch = input.pitch; } else { input.yaw = kept.yaw; input.pitch = kept.pitch; } }   // (his own view waits for him as he left it)
  if (view) { const c = Math.cos(view.pitch); camera.position.set(view.x, view.y, view.z); camera.lookAt(view.x + Math.sin(view.yaw) * c, view.y + Math.sin(view.pitch), view.z + Math.cos(view.yaw) * c); camera.fov = view.fov; camera.updateProjectionMatrix(); if (client !== pair?.guest) { mine.group.visible = true; world.houses.open(null); } }
  const o = deathcam.watching && client.last?.players.get(deathcam.id), key = input.cap('jump', 'the up arrow');
  hudFight.foe(o ? { name: o.name, kit: o.kit, what: deathcam.sentry ? 'Sentry gun' : o.ride ? (['in a car', 'in a helicopter', 'in a tank', 'in a helicopter'][rides[o.ride - 1]?.kind || 0]) : gunOf(o)?.name || CLASSES[o.kit].gunName, m: Math.round(Math.hypot(o.x - s.x, o.z - s.z)), hint: `${key}: ${s.dead ? (pair ? 'deploy again' : 'to the map, to drop in again') : 'back to yourself'}` } : down && !s.dead && !deathcam.on && deathcam.known && $('#drop').hidden ? { hint: `${key}: see who shot you` } : null);
  return deathcam.watching ? foe && (foe.car || foe) : null;
}
// how far one can look that way before the land, a trunk, a wall or a car
function openFor(x, y, z, dx, dy, dz, d, driving) {
  const wall = houseHit(world.map, x, y, z, dx * d, dy * d, dz * d), metal = driving ? null : carHit(world.map, x, y, z, dx * d, dy * d, dz * d); let most = Math.min(d, wall ? wall.t * d : d, metal ? metal.t * d : d); const step = most > 20 ? 0.6 : 0.2;
  for (let t = 0.3; t < most; t += step) { const a = x + dx * t, b = z + dz * t; if (y + dy * t < heightAt(world.map, a, b) + 0.2 || treeAt(world.map, a, b, 0.12)) return Math.max(driving ? Math.min(most, 4.5) : 0, t - step); } return most;   // (nearer than that, it would be inside their car: rather through a trunk)
}
function descend(s, now) {
  if (deployment.since === null) return;
  const progress = (now-deployment.since)/1050;
  if (progress>=1 || sheet() || !client.alive || s.air || s.ride || s.dead || !s.hp || input.mouse.l || input.mouse.r || hurtAt>=deployment.since) {
    deployment.since = null;
    document.body.classList.remove('descending');
    return;
  }
  const remaining = (1-progress)**3;
  const altitude = 140*remaining;
  const distance = 32*remaining;
  const x = s.x - Math.sin(input.yaw)*distance;   // (straight behind the view it ends in, so that it only tilts on the way down)
  const z = s.z - Math.cos(input.yaw)*distance;
  deployment.start.set(x,Math.max(s.y,heightAt(world.map,x,z))+altitude+2,z);
  deployment.rotation.copy(camera.quaternion);
  camera.position.lerp(deployment.start,Math.min(1,remaining*8));
  camera.lookAt(s.x,s.y+1,s.z);
  camera.quaternion.slerp(deployment.rotation,progress*progress*(3-2*progress));
}
function land(p) {
  sound.init(); if (input.isTouch && canFill() && !document.fullscreenElement) fill();   // (a browser allows full screen, and sound, only from a press)
  if (client.waits) { requestDescent(p); client.land(p); fresh = true; dropMap(false); return; }
  if (client.s.dead) { wish = p; return; } if (performance.now() - hurtAt < 6000 || client.s.hp === 0) { say('You can’t leave in the middle of a fight.'); setTimeout(() => say(''), 2500); dropMap(false); return; }
  requestDescent(p); client.drop(p); fresh = true; input.orders.reset(); dropMap(false);
}
// to the squad: an answer, or the flag he looks at, or the one he stands at. The leader sends it there (the same flag again: none), anyone else suggests it
let noticeTimer;
function fieldMessage(e) {
  const box = $('#field-message');
  const label = e.kind === SAY.OFF ? (e.by === client.id ? 'You · ' : `${nameOf(e.by)} · `) : e.n === 255 ? '' : e.by === client.id ? `To ${nameOf(e.n)} · ` : `${nameOf(e.by)} · `;
  box.textContent = label + FIELD_MESSAGES[e.kind];
  box.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { box.hidden = true; }, label ? 4500 : 2000);
  if (label) sound.radio('idea');
}
function sendSquad(what) {
  const q = client.squad, b = client.battle, s = client.s; if (!q || !b || !client.alive || sheet()) return; if (what !== SAY.POINT) { client.say(what); return; }
  let best = -1, least = 0.45; b.flags.forEach((f, i) => { const off = Math.abs(wrapAngle(Math.atan2(f.x - s.x, f.z - s.z) - input.yaw)); if (!inZone(f, s) && off < least) { least = off; best = i; } }); const at = b.flags.findIndex((f) => inZone(f, s)); if (at >= 0 && least > 0.2) best = at;
  client.say(SAY.CONTEXT, best < 0 ? 255 : best);
}
// his helmet on or off, as the server says; just shot off, it flies
function bareheaded(v, s, here) {
  if (!v.helm(s) || !here) return; if (!s.ride && !s.air) helmets.fly(v, s, camera.position); sound.helmetOff(s.x, s.y + 1.7, s.z, v === mine); if (v === mine) shake = Math.min(1.6, shake + 1.1);
}
function happened(e) {   // told by the server
  pair?.host.event(e);
  if (e.type === EV.SMOKE) { fight?.smoke(e); if (!e.car) { sound.hiss(e.x, e.y, e.z); return; } sound.smoke(e.x, e.y + 2, e.z, client.s?.ride === e.car); if (client.s?.ride === e.car) hudTank.smoked(); return; }
  if (e.type === EV.GLANCE) { sound.glance(e.x, e.y, e.z); hudFight.glance(); return; }
  if (e.type === EV.SAID && FIELD_MESSAGES[e.kind]) return fieldMessage(e);
  if (e.type === EV.HIT) { if (e.n || e.flags & 128) tests?.hit(e); hudFight.hit(e.flags, client.team > 0 && teamOf(e.id) === client.team); sound.marked(e.flags); } else if (e.type === EV.HURT) { hurtAt = performance.now(); hudFight.hurt(e); if (e.amount) sound.struck(); shake = Math.min(1, shake + 0.6); } else if (e.type === EV.THROWN) { if (e.id !== client.id) fight?.nade({ nade: true, x: e.x, y: e.y, z: e.z, vx: e.vx, vy: e.vy, vz: e.vz, smoke: e.smoke, t: 0, still: false, rang: 0 }, false, e.id); } else if (e.type === EV.BLAST) { again.activityAt(e); const B = BLASTS[e.kind], d = Math.hypot(e.x - eye.x, e.y - eye.y, e.z - eye.z); fight?.boom(e.kind, e.x, e.y, e.z, e.by, camera.position); if (e.kind === BOOM.sentry) sentries?.fell(e.x, e.z); if (assets) assets.blown = { x: e.x, z: e.z, reach: B.reach, at: performance.now() }; const ours = rides[client.s?.ride - 1]?.group.position; shake = Math.min(2.6, shake + 3 * B.wide / (1 + (d / 9) ** 1.6) + (ours && Math.hypot(e.x - ours.x, e.y - ours.y - 1, e.z - ours.z) < 5 ? 1.3 * B.wide : 0)); sound.ring(d, B.wide); } else if (e.type === EV.FLARE) { if (e.id !== client.id) fight?.strikes.flare(e, teamOf(e.id), client.battle?.bases[teamOf(e.id) - 1]); } else if (e.type === EV.SHELL) fight?.strikes.shell(e); else if (e.type === EV.FELL) { if (e.id === client.id && e.by !== client.id && e.by !== NOBODY && e.flags & 6) { deathcam.start(e.by, reducedMotion.matches); deathcam.sentry = !!(e.flags & 64); if (e.flags & 4) deathcam.killed = true; } const o = e.id === client.id ? client.s : names()?.get(e.id); if (o && (e.flags & 2 || !isDown(o)) && !o.ride && !(o.air)) setTimeout(() => sound.fall(o.x, o.y + 0.2, o.z), 520); if (names()?.has(e.id)) hudFight.fell(e.by === NOBODY ? 'A gun of the base' : nameOf(e.by), nameOf(e.id), e.flags, e.by === client.id || e.id === client.id, client.battle ? [whose(client.team, teamOf(e.by)), whose(client.team, teamOf(e.id))] : []); } else if (e.type === EV.SAID) { hudSquad.heard(e, nameOf(e.by), e.by === client.id); if (!radio.hear(SAYS[e.kind]?.voice, { who: e.by, flag: SAYS[e.kind]?.turn === 'reply' ? -1 : e.n })) sound.radio(SAYS[e.kind]?.sound); } else if (e.type === EV.POINTS) hudBattle.earned(e, e.why === WHY.FLAG ? letter(e.who) : e.why === WHY.DEPOT ? (e.who ? 'cars and tanks' : 'helicopters') : e.why === WHY.GUN ? BASE_GUNS[e.who].name.toLowerCase() : nameOf(e.who)); else if (e.type === EV.FLAG) { hudBattle.flag(e, client.team); const line = e.team === client.team ? 'taken' : !e.team && e.by !== client.team ? 'lost' : ''; if (line ? !radio.hear(line, { flag: e.flag }) : !sound.speaks) sound.flag(e.team === client.team || (!e.team && e.by === client.team)); }
}
// ---- recoil: each shot throws the view up and a little aside; when it stops, what the player didn't pull down himself comes back ----
const thrown = recoilState(); let shake = 0;
function kick(g) { kickView(thrown, input, client.s, g); }
// closer (-1), back (1), or the next one round (0)
function zoomTo(way) { const n = scopeOf(client.s).zoom.length, was = sights.step; sights.step = way ? Math.min(n - 1, Math.max(0, was - way)) : (was + 1) % n; if (sights.step !== was) sound.click('zoom'); }
// the view through a sight moves with his hands; and the glass trails a little behind when he turns or fires
function steady(dt) {
  const { s } = client, scope = scopeOf(s), [y, p] = sway.step(dt, scope, { on: sighted && client.alive && !s.dead && !input.still, hold: input.steadying, rest: (s.prone ? 0.25 : s.crouch ? 0.55 : 1) * (Math.hypot(s.vx, s.vz) > 0.5 ? 1.8 : 1) * (input.mode === 'touch' ? 0.5 : 1) }); input.yaw += y; input.pitch = clamp(input.pitch + p, -1.35, 1.35); thrown.was += p;
  if (sighted) { const k = 1 / Math.max(1, sights.fov) * 180 / Math.PI * 9, u = clamp(wrapAngle(input.yaw - sights.yaw) * k, -7, 7), v = clamp((input.pitch - sights.pitch) * k, -7, 7), q = 1 - Math.exp(-dt * 11); sights.x += (u - sights.x) * q; sights.y += (v - sights.y) * q; } else sights.x = sights.y = 0; sights.yaw = input.yaw; sights.pitch = input.pitch;
}
// whoever starts a match says how good the enemy's bots are: chosen on the launch page (menu.js)
const level = Number(localStorage.getItem('game03.level') ?? 1);
const helps = (o) => o.act === ID.revive_other_enter || o.act === ID.revive_other_loop; let kneeling = [];   // who is down on one knee beside someone
let fresh = false;   // just dropped in: nothing carries over from where the soldier was
// ---- one thing open at a time: the menu, the drop map or a panel. The mouse is let go while it is, and taken back after ----
const SHEETS = ['#menu', '#drop', '#clips', '#board', '#leave'], sheet = () => SHEETS.map($).find((e) => !e.hidden && !e.classList.contains('held')) || null;
function show(id, open) { if (open === !$(id).hidden) return false; if (!open && !pair && client.waits && client.map) { if (id === '#drop') return false; return show('#drop', true); }   // (he hasn't dropped in yet: back to the map)
  for (const s of SHEETS) $(s).hidden = !(open && s === id); panesShown(); if (open) document.body.dataset.sheet = id.slice(1); else delete document.body.dataset.sheet; if (open) { document.exitPointerLock?.(); fingers.let(); input.clearActions(); } else { document.activeElement?.blur?.(); if (input.mode === 'kbm') input.requestLock(); } return true; }
function dropMap(open) { if (open && !client.alive && !client.waits) return; if (show('#drop', open) && open) { const base = client.battle?.bases[client.team - 1]; selection = null; suggested = true; openedAt = performance.now(); again.show(world.map, client.waits ? base || world.map.meta.spawn : client.s); again.battle(client.battle, client.team); again.box.focus({ preventScroll: true }); } }
// away from a sheet: from what the menu opened to ask or to set, back to the menu
let keymap = null;   // the controls screen, once it has been opened
// away from a sheet: to the menu again with the focus where it was, if it was opened from there, or to the map, or into the game
let from = null;   // { id: the sheet it was opened from, e: what had the focus }
const openFrom = (open) => { const was = sheet(), e = document.activeElement; open(); from = was && { id: was.id, e }; };
function back(root) {
  if (finalReport && root.id === 'board') {
    if (!enterRound.hidden) enterRound.click();
    return;
  }
  if (keymap?.busy || (client.waits && root === $('#drop'))) return; const f = from; from = null; if (f?.id === 'menu' && root.id !== 'menu') { openTab(tabNow); nav.set(f.e, $('#menu')); }
  else if (f?.id === 'drop' && root.id === 'menu') { dropMap(true); if (input.mode === 'pad') onList = true; nav.set(f.e, $('#drop')); } else show('#' + root.id, false);
}
function menu(open) { if (!open) from = null; if (show('#menu', open) && open) openTab('game'); }
// ---- the menu's tabs. A key of its own opens one of them (O, T) and closes the menu again ----
const testTab = $('#menu [data-tab=testing]'), pane = (id) => $(`[data-pane=${id}]`); let tabNow = 'game'; testTab.remove();   // (there once the server says so, testing.js)
function panesShown() { for (const p of document.querySelectorAll('.pane')) p.hidden = $('#menu').hidden || p.dataset.pane !== tabNow; }
function openTab(id, at = null) {
  if (keymap && tabNow === 'controls' && id !== 'controls') keymap.stop(); tabNow = id; show('#menu', true); panesShown();
  for (const b of $('#menu .tabs').children) { const on = b.dataset.tab === id; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); if (on) { b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); b.focus({ preventScroll: true }); } } if (id === 'game') $('#resume').focus({ preventScroll: true });
  if (id === 'commander' && client.commander) commander.update(client.commander); if (id === 'controls') controls(); if (id === 'graphics') graphics(); if (id === 'testing') tests.selected(); if (id === 'sound' && tests && !$('#takes').firstChild) import('./graphics.js').then((m) => { if (!$('#takes').firstChild) m.takes($('#takes'), G); });
  $('#menu').scrollTop = 0; if (at && innerWidth < 900) $(at).scrollIntoView();
}
function quick(id, at) { if ($('#menu').hidden || tabNow !== id) { if (joined) openTab(id, at); } else if (!keymap?.busy) menu(false); }
for (const b of [...$('#menu .tabs').children, testTab]) b.onclick = () => openTab(b.dataset.tab);
// the arrow keys in the menu and what it opens: up and down through what is there, left and right along the tabs
addEventListener('keydown', (e) => {
  const root = sheet(), key = { ArrowUp: 'up', ArrowLeft: 'left', ArrowDown: 'down', ArrowRight: 'right' }[e.key]; if (e.target?.type === 'search' || e.target?.id === 'sortScore' || !key || !root || input.locked || keymap?.busy || (root === $('#drop') && !nav.now(root)) || (document.activeElement?.type === 'text' && key.length > 4)) return;
  e.stopImmediatePropagation(); e.preventDefault(); nav.go(root, key, firstIn(root));
}, true);
addEventListener('keydown', (e) => { if (e.code === 'Escape' && joined && !input.locked && performance.now() - input.unlockedAt > 200) { if (sheet()) { if (client.waits && sheet() === $('#drop')) openFrom(() => menu(true)); else back(sheet()); } else menu(true); } });
input.onLockChange = (on) => { if (!on && joined && !sheet() && document.hasFocus()) menu(true); };   // Esc gives the mouse back: that is the menu
function enter() { if (joined) return; loading('Connecting to the match…'); joined = true; const n = (localStorage.getItem('game03.name') || '').trim() || 'Soldier'; playing(true); input.enabled = true; sound.init(); if (localStorage.getItem(FIGURES) === '1') loadGraphics(); if (launchTest && CLASSES[launchTest.kit]) client.kit = launchTest.kit; client.waits = !!pair || !soloTesting && !new URLSearchParams(location.search).has('auto'); client.connect(n, level); if (pair) pair.guest.connect(guestName(n), level); stayAwake(); }
function playing(on) { document.body.classList.toggle('playing', on); for (const id of ['#hud', '#dot', '#slots', '#fight', '#battle', '#aloft']) $(id).hidden = !on; help(false, false); }

// ---- what is on the screen for each way of playing ----
const cells = new Map(); for (const q of [...SLOTS, { slot: 'gadget', name: 'Sentry gun', act: 'gadget' }, { slot: 'grenade', name: 'Grenade', act: 'grenade' }, { slot: 'smoke', name: 'Smoke', act: 'smoke' }]) {   // what is in hand, and what else there is
  const b = document.createElement('button'); b.type = 'button'; b.tabIndex = -1; b.innerHTML = '<kbd></kbd><span class="pic"></span><span class="name"></span>'; b.lastChild.textContent = q.name; b.setAttribute('aria-label', q.name);
  b.onclick = () => { if (q.slot === 'grenade') fingers.all.grenade.click(); else if (q.slot === 'smoke') input.do('cmd', CMD.SMOKE); else if (q.slot === 'gadget') input.do('gadget'); else input.do('take', q.slot); b.blur(); }; $('#slots').append(b); cells.set(q.slot, { b, q, pic: b.children[1], cap: b.children[0] });
}
const SPANNER = '<svg viewBox="0 0 24 24"><path class="f" d="M21 6.200a5 5 0 0 1-6.600 5.600L7.200 19a2.100 2.100 0 0 1-3-3l7.200-7.200A5 5 0 0 1 17 2.200l-3 3 .6 2.600 2.600.6z"/></svg>'; cells.get(4).pic.innerHTML = SPANNER;
const PACK_PICS = ['', '<svg viewBox="0 0 24 24"><path class="f" fill-rule="evenodd" d="M8 5V3h8v2h4a1.500 1.500 0 0 1 1.500 1.500v12A1.500 1.500 0 0 1 20 20H4a1.500 1.500 0 0 1-1.500-1.500v-12A1.500 1.500 0 0 1 4 5zM10.500 8.500v2.500H8v3h2.500v2.500h3V14H16v-3h-2.500V8.500z"/></svg>', '<svg viewBox="0 0 24 24"><path class="f" fill-rule="evenodd" d="M2.500 6h19v13h-19zM7 9l-1.200 2.200V16h2.400v-4.800zM12 9l-1.200 2.200V16h2.400v-4.800zM17 9l-1.200 2.200V16h2.400v-4.800z"/></svg>'];
cells.get('gadget').pic.innerHTML = '<svg viewBox="0 0 24 24"><path class="f" d="M4 6h9v1.500h9v2h-9V12h-2.200v2.200L16 21h-2.400l-3-4V21H8.400v-4l-3 4H3l5.200-6.800V12H4z"/></svg>';
cells.get(5).pic.innerHTML = '<svg viewBox="0 0 24 24"><path class="f" d="M5.500 5h3.500l1 2.500h4L15 5h3.500l3 9.500a3.800 3.800 0 1 1-7.400 1.500V13h-4.200v3a3.800 3.800 0 1 1-7.400-1.500z"/></svg>';
const commander = commanderPanel($('#commander'), client);
$('#deployCommander').onclick = () => openFrom(() => openTab('commander'));
const fingers = touchButtons($('#touch'), input, { menu: () => menu(true) });
const keysHtml = (box, rows) => { box.replaceChildren(...rows.map(([what, keys]) => { const d = document.createElement('div'), t = document.createElement('span'), k = document.createElement('span'); t.textContent = what; for (const c of keys) { const e = document.createElement('kbd'); e.textContent = c; k.append(e); } d.append(t, k); return d; })); };
const ctrlHelp = () => (input.ctrl ? 'on' : navigator.keyboard?.lock ? 'full' : '');
function help(open, keep = true) { $('#keys').hidden = !open; if (keep) localStorage.setItem('game03.help', open ? '1' : '0'); }
function device() {   // the hints follow what the player is using
  const m = input.mode; document.body.dataset.mode = m; $('#touch').classList.toggle('on', m === 'touch'); if (m !== 'touch') { fingers.let(); keysHtml($('#keys'), helpFor(m, input.padStyle, ctrlHelp(), input.map, !!tests)); } count();
  for (const { q, cap } of cells.values()) cap.textContent = q.slot === 'smoke' && input.mode === 'pad' ? `${input.cap('grenade')} hold` : input.cap(q.act);
  for (const e of document.querySelectorAll('[data-act]')) e.textContent = m === 'pad' && e.dataset.pad ? input.padLabel(Number(e.dataset.pad)) : input.cap(e.dataset.act);   // (pad: in menus its buttons stay the same)
}
input.onDevice = device; function plain() { document.body.classList.toggle('plain', !hintsOn()); } plain();
const nav = new Focus((root) => { if (root.id === 'loading') location.assign('/'); else back(root); });
const KEYS = { PadUp: 'up', PadDown: 'down', PadLeft: 'left', PadRight: 'right', PadA: 'ok', PadB: 'back', PadLB: 'before', PadRB: 'after' };
// what has the focus when a menu opens
const firstIn = (root) => (root?.id === 'loading' ? $('#toStart') : root?.id === 'menu' ? (tabNow === 'game' ? $('#resume') : $('#menu .tabs .on')) : root?.id === 'leave' ? $('#stay') : null);
// the hints at the foot of whatever is open. On the map the stick has its own use
function foot(root) {
  const box = $('#foot'), { mode, padStyle: style } = input; if (!root || !hintsOn() || keymap?.busy || root.id === 'loading') return showFoot(box, []); const e = nav.now(root), P = (b) => input.padLabel(b), stays = client.waits && root === $('#drop');
  if (root !== $('#drop')) return showFoot(box, footOf({ mode, style, e, tabs: root === $('#menu'), back: (root === $('#menu') && !client.waits) ? 'Back to the game' : 'Back' }));
  if (mode === 'pad' && !onList) return showFoot(box, [['Stick', 'Move on the map'], [P(0), selection && again.mark.hidden && !spawnReason() ? 'Drop in' : 'Pick a place'], ['✚', 'Class, squads and more'], [`${P(4)} ${P(5)}`, 'Zoom'], [P(3), 'Whole map'], ...(stays ? [] : [[P(1), 'Close']])]);
  showFoot(box, mode === 'pad' ? footOf({ mode, style, e, back: 'To the map' }) : footOf({ mode, style, e: e || true, back: stays ? '' : 'Close' }));
}
let onList = false;
function pads(dt) {   // the gamepad: menus and maps while one is up, the soldier otherwise
  if (mobile && !input.checkedPad) {
    input.checkedPad = true;
    input.connectPad(Array.from(navigator.getGamepads?.() || []).find((g) => g?.connected));
  }
  commander.tick();
  if (!mobile && !soloTesting && !$('#menu').hidden) {
    const button = $('#addGuest');
    if (button.hidden) button.hidden = false;
    splitButton(button, !!pair, !!localMode(controllers()));
  }
  const root = over() ? $('#loading') : sheet(); input.blockGame = !!root; input.still = !!finalReport || !joined || client.waits || (root === $('#menu') && tabNow !== 'graphics') || root === $('#drop') || root === $('#leave') || (!!root && input.mode !== 'kbm');
  if (pair) pair.poll(dt, !!root || !!finalReport || document.hidden, deathcam);
  else input.pollGamepad(dt, { menuKey: 'PadMenu' });
  if (keymap?.busy) { input.pressed.clear(); return; } if (input.consume('PadMenu') && joined) { if (root && !(client.waits && root === $('#drop'))) back(root); else if (root) openFrom(() => menu(true)); else menu(true); return; }
  foot(root); if (input.device !== 'pad') { onList = false; return; } const keys = Object.keys(KEYS).filter((k) => input.consume(k)).map((k) => KEYS[k]); if (!root) return;
  if (root === $('#drop') && !(onList && root.contains(document.activeElement))) {   // the stick is for the map; the cross goes to the squads and buttons beside it, the stick or B back
    const [x, y] = input.sticks(), v = 260 * dt; onList = false; if (x || y) { again.nudge(x * v, y * v); return; }
    for (const k of keys) { if (k === 'before') again.magnify(0.5); else if (k === 'after') again.magnify(2); else if (k === 'back') { back(root); return; } else if (k === 'ok') { if (selection && again.mark.hidden && !spawnReason()) spawnButton.click(); else again.take(); return; } else { onList = true; nav.set(spawnButton.disabled ? root.querySelector('.kits button.on') : spawnButton, root); return; } } if (input.consume('PadY')) again.reset(); return;
  }
  if (root === $('#drop')) { const [x, y] = input.sticks(); if (x || y || keys.includes('back')) { onList = false; again.box.focus({ preventScroll: true }); return; } }
  else { onList = false; nav.keep(root, firstIn(root)); } for (const k of keys) { nav.go(root, k, firstIn(root)); if (sheet() !== root) return; }
}
// ---- the menu ----
$('#toStart').onclick = () => location.assign('/'); $('#leaveMatch').onclick = () => { openFrom(() => show('#leave', true)); $('#stay').focus({ preventScroll: true }); }; $('#stay').onclick = () => back($('#leave')); $('#goOut').onclick = leaveForMenu;
function leaveForMenu() {
  if (!joined) return;
  joined = false;
  $('#goOut').disabled = true;
  pair?.guest.leave(() => {});
  client.leave(() => location.assign('/'));
}   // (the server gives the place to a bot at once: LEFT in server/game.js)
function controls() { if (keymap) keymap.draw(input.mode, input.padStyle); else keymap = controlsScreen($('#keymap'), { map: input.map, input, mode: input.mode, style: input.padStyle, test: !!tests, ctrl: ctrlHelp, onHints: plain }); };
$('#resume').onclick = () => menu(false); $('#toMap').onclick = () => openFrom(() => dropMap(true)); $('#toBoard').onclick = () => openFrom(() => show('#board', true)); $('#toClips').onclick = () => openFrom(() => panel(true)); for (const b of document.querySelectorAll('.close')) b.onclick = () => back(b.closest('.panel'));
$('#fill').hidden = !canFill(); $('#fill').onclick = fill; installButton($('#install'), $('#installNote'));
document.addEventListener('visibilitychange', () => { if (joined) stayAwake(); });
worker(() => { if (!joined) location.reload(); else $('#news').hidden = false; }); $('#news').onclick = () => location.reload();
for (const how of ['pointerdown', 'keydown']) addEventListener(how, () => { if (joined) sound.init(); });   // (a browser may stop the sound until something is clicked)
function panel(open) { show('#clips', open); }
// ---- graphics: what is chosen (render/quality.js), kept for next time. The panel itself is loaded when it is first opened ----

if (mobile) {
  document.body.dataset.mobile = '';
  input.mobile = true;
  addEventListener('gamepadconnected', (e) => input.connectPad(e.gamepad));
}
const graphicsKey = mobile ? 'game03.graphics.mobile' : 'game03.graphics';
const savedGraphics = localStorage.getItem(graphicsKey);
const choice = readChoice(savedGraphics);
if (mobile && !savedGraphics) choice.level = mobile.level;
const auto = new Auto(choice.level), watching = []; let panes = null, log = null;
function keepGraphics() { localStorage.setItem(graphicsKey, JSON.stringify(choice)); }
function useGraphics() { choose(choice); if (mobile && choice.ready === 'auto') mobileQuality(Q, choice.level); if (world) { world.shadows(Q.shadows); world.parts(); } sound.setVolume(Q.off.sound ? 0 : sound.level.all); size(); }
const loadGraphics = () => (panes ??= import('./graphics.js').then((m) => m.graphics($('#graphics'), { G, choice, auto, watching, log: () => log, use() { useGraphics(); keepGraphics(); }, size: { get: () => small.size.id, set: (id) => small.set(id) }, war: { get: warLevel, set(v) { localStorage.setItem(WAR, String(v)); if (world) world.front.level = v; } } })));
async function graphics() { (await loadGraphics()).open(); }
// the lag log (laglog.js), from the start where the server is run for testing
function watchLag() {
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }; let due = 0;
  log = new LagLog({ about: goingOn, lines: read('game03.lag') || [], best: read('game03.piece') || Infinity, strain: async (from, to) => { const r = await fetch(`/api/test/strain?from=${Math.round(from)}&to=${Math.round(to)}`, { headers: { 'x-game03-editor': '1' } }); return r.ok ? r.json() : null; },
    done: (l) => { clearTimeout(due); due = setTimeout(() => { localStorage.setItem('game03.lag', JSON.stringify(l.lines)); if (l.best < Infinity) localStorage.setItem('game03.piece', String(l.best)); }, 800); } });
  watching.push((now, raw, cpu) => { if (joined && !document.hidden) log.frame(now, raw, cpu, renderer.info.programs.length); }); if (globalThis.PerformanceObserver?.supportedEntryTypes?.includes('long-animation-frame')) new PerformanceObserver((l) => { for (const q of l.getEntries()) { const s = [...q.scripts].sort((a, b) => b.duration - a.duration)[0]; if (s && q.duration > 50) log.held(q.startTime, s.duration, `${s.sourceFunctionName || s.invoker || 'a script'} in ${(s.sourceURL || '').split('/').pop().split('?')[0] || 'the page'}`); } }).observe({ type: 'long-animation-frame' });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) log.back(performance.now()); });
}
function goingOn() {   // for a line in the log
  const e = camera.position, w = world.air.w, i = renderer.info.render, close = (o, r) => Math.hypot(o.x - e.x, o.z - e.z) < r; let near = 0; for (const o of client.others()) if (close(o, 40)) near++;
  return { gpu: chip.ms === null ? null : Math.round(chip.ms * 10) / 10, sharp: Q.sharp || Math.round(pace.scale * 100) / 100, draws: i.calls, tris: i.triangles, near, fires: fight.blasts.fires.filter((f) => close(f, 60)).length + (fight.blasts.wrecks || []).filter((f) => close(f, 60)).length + (world.wild.near ? world.wild.list.filter((p) => p.far < 60).length : 0), blasts: fight.blasts.lights.filter((l) => close(l, 90)).length, smoke: fight.bits.length, thinned: Math.round((fight.keep ?? 1) * 100) / 100,
    hour: Math.round(w.hour * 10) / 10, rain: Math.round(w.rain * 100) / 100, snow: Math.round(w.snow * 100) / 100, storm: Math.round(w.storm * 100) / 100, sound: `${sound.thin ? 'thin ' : ''}${sound.trouble || ''}`.trim() || null, level: choice.ready === 'auto' ? `auto ${choice.level}` : choice.ready, off: Object.keys(Q.off).filter((k) => Q.off[k]).join(' ') || null, seat: client.s.ride ? 'car' : client.s.air ? 'air' : 'foot' };
}
const clock = (h) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor(h % 1 * 60)).padStart(2, '0')}`, NAMES = { gale: 'strong wind' }, fixed = { hour: null, kind: null };
const fix = (o) => { Object.assign(fixed, o); world.air.set(o); for (const b of $('#kinds').children) b.classList.toggle('on', b.dataset.k === (fixed.kind || '')); $('#follow').disabled = $('#hour').disabled || fixed.hour === null; };
for (const k of ['', ...Object.keys(KINDS)]) { const b = document.createElement('button'); b.type = 'button'; b.dataset.k = k; b.textContent = k ? NAMES[k] || k : 'as in the match'; b.onclick = () => { fix({ kind: k || null }); b.blur(); }; $('#kinds').append(b); } $('#kinds').firstChild.classList.add('on');
$('#hour').oninput = (e) => fix({ hour: Number(e.target.value) }); $('#follow').onclick = () => fix({ hour: null });
// the volumes (volumes.js): letting go of one plays an example of it
soundRows($('#volumes'), { get: (id) => sound.level[id], set: (id, v) => sound.turn(id, v), tried: (id) => { if (id === 'radio') radio.hear('yes', { who: 1 }); else sound.example(id); } });
const GROUPS = [['Moving', /^(idle|walk|run|crouch|stand|turn|jump|fall|land|stairs)/], ['Vaults', /^vault/], ['Rifle', /medium$/], ['Pistol', /light$/], ['Launcher and grenade', /heavy$|grenade/], ['Hit and down', /^(hit|downed)/], ['Lying down', /prone/]], buttons = new Map(), used = new Set();
for (const [title, re] of GROUPS) {
  const g = document.createElement('div'); g.className = 'grid'; const h = document.createElement('h2'); h.textContent = title;
  CLIPS.forEach((c, i) => { if (c.car || used.has(i) || !re.test(c.name) || (title === 'Moving' && /medium|light|heavy/.test(c.name))) return; used.add(i); const b = document.createElement('button'); b.type = 'button'; b.textContent = c.name.replaceAll('_', ' '); b.onclick = () => { input.orders.want = null; input.orders.cmd = i + 1; b.blur(); }; buttons.set(i + 1, b); g.append(b); }); $('#list').append(h, g);
}
const count = () => { $('#count').textContent = `${seen.size} of ${CLIPS.filter((c) => !c.car).length} seen. Choose one to play it; move to stop it, ${input.cap('use', 'Get up')} to get up.`; }; count();
const mark = (id) => { if (id && !seen.has(id)) { seen.add(id); buttons.get(id)?.classList.add('seen'); count(); } };

// the weapon bar, the use button and the crosshair, touched only when something changed
const shown = {}; const once = (k, v, f) => { if (shown[k] !== v) { shown[k] = v; f(v); } };
// packs: of our side (or with no sides, whoever put it down is told apart by the server alone), and whether he has any use for one
const ourSentry = (q) => (q.owner ?? q.by) === client.id || (!!client.team && q.team === client.team);
const mineToo = (q) => q.team === (client.team || 0), useful = (q) => { const s = client.s; if (!mineToo(q)) return false; if (q.kind === MEDPACK) return s.hp < 100; const C = CLASSES[s.kit]; return (C.gadget > 1 && s.laid > 0) || s.nades < C.nades || s.smokes < C.smokes || s.spare3 < C.rockets || s.spare < C.gun.spare || s.spare2 < gunIn(s, 2).spare; };
// the glint of the enemy's scopes that point at us (shared/glint.js). What is in the way hides it, as it hides anything (render/fight.js)
function glints(all) { const { s } = client, G = fight.glints; G.length = 0; if (!client.alive || s.dead || s.air === 1) return; for (const o of all) { if (!o.glass || o.dead || (client.team && o.team === client.team)) continue; const k = shines(o, s.x, s.y + s.eye, s.z); if (k > 0.02) { const [x, y, z] = glassAt(o); G.push({ x, y, z, seed: o.id * 1.7, k: Math.min(1, k * 1.2) }); } } }
// what a pack gives him flies over to him: a small medpack for every few points of health, and of ammunition
// just what he gets: one magazine for each magazine, a rocket for a rocket, a grenade for a grenade
const got = { hp: 0, sum: 0, kit: -1, all: [0, 0, 0, 0], spare: [0, 0, 0, 0], nades: 0, smokes: 0, laid: 0 }, MAGS = ['rifle', 'light', 'belt', 'long', 'light'];
function refill(s, off) {
  const up = s.hp - got.hp, same = got.kit === s.kit, new1 = []; got.hp = s.hp; got.kit = s.kit;
  for (const k of [1, 2, 3]) {   // (the spare ones grow, and it is no reload taken back)
    const g = gunIn(s, k), spare = s[SPARE[k]], all = spare + s[MAG[k]], n = spare - got.spare[k]; if (g && same && n > 0 && all > got.all[k]) for (let i = Math.ceil(n / g.mag); i > 0; i--) new1.push([k === 1 ? MAGS[s.kit] : k === 2 ? 'pistol' : CLASSES[s.kit].launcher === LOBS ? 'round' : 'rocket', k]); got.spare[k] = spare; got.all[k] = all;
  }
  if (same) for (let i = s.nades - got.nades; i > 0; i--) new1.push(['grenade', 'grenade']); got.nades = s.nades;
  if (same) for (let i = s.smokes - got.smokes; i > 0; i--) new1.push(['smoke', 'smoke']); got.smokes = s.smokes;
  if (same && CLASSES[s.kit].gadget > 1) for (let i = got.laid - s.laid; i > 0; i--) new1.push([CLASSES[s.kit].gadget === BREACH ? 'breach' : 'bomb', 'gadget']); got.laid = s.laid;
  packs.to.set(s.x + off[0], s.y + off[1] + (s.prone ? 0.35 : s.crouch ? 0.8 : 1.15), s.z + off[2]);
  if (!client.alive || s.dead || s.ride || s.air) { got.sum = 0; return; } const from = (kind) => client.packs.find((q) => q.kind === kind && mineToo(q) && inReach(q, s));
  if (up > 0 && up < 10) { const q = from(MEDPACK); if (q) { if (!got.sum) packs.fly(q); got.sum += up; if (got.sum >= 4) got.sum = 0; } } else if (up < 0) got.sum = 0;
  if (new1.length) { const q = from(AMMO); if (q) packs.hand(q, new1); }
}
// what the repair tool is at, as the server tells it
const share = (m) => { const h = world.map.houses?.list[m.h]; return h?.b[m.n] ? Math.floor(standing(h, m.n, m.done) * 100) : 0; };   // (how much of that wall stands)
const mending = (m) => { const hold = hintsOn() ? `Hold ${input.cap('fire', 'Fire')}: ` : ''; return !m ? '' : m.what === AT.CAR ? (client.s.buttons & BTN.FIRE ? `Repairing: ${m.done} %` : `${hold}repair it (${m.done} %)`) : m.what === AT.PIECE ? (client.s.buttons & BTN.FIRE ? `Rebuilding: ${share(m)} %` : `${hold}rebuild it (${share(m)} %)`) : { [AT.NOTHING]: hintsOn() ? 'Go up to a vehicle, a hole in a house or a wrecked fuel depot' : '', [AT.WHOLE]: 'Nothing broken here', [AT.WRECK]: 'Burnt out: beyond repair', [AT.FALLEN]: 'This house has come down', [AT.BLOCKED]: 'Somebody is in the way', [AT.LOOSE]: 'Nothing holds it yet: start lower down' }[m.what] || ''; };
let noRoom = 0, sentryWhy = ''; const noMore = (g) => `No ${CHARGES[g].name.toLowerCase()}s left: an ammo pack gives you more`;
const TRIGGER = '<svg viewBox="0 0 24 24"><path class="f" fill-rule="evenodd" d="M15.500 2h1.500v6h-1.500zM8 8h9.500v12.500a1.500 1.500 0 0 1-1.500 1.500H9.500A1.500 1.500 0 0 1 8 20.500zM10.500 10.500v4h4.500v-4zM5 9.500h2v5H5z"/></svg>';
const CUES = { breech_shut: 'shut', rocket_home: 'in', breech_open: 'out', mag_in: 'in', mag_out: 'out', pump_forward: 'shut', pump_back: 'pump', round_in: 'round' };   // what is heard as he loads: the last of these his clip has passed
const GADGET_PICS = ['', cells.get('gadget').pic.innerHTML, '<svg viewBox="0 0 24 24"><path class="f" fill-rule="evenodd" d="M5 3h14v3h1.500v2H19v8h1.500v2H19v3H5v-3H3.500v-2H5V8H3.500V6H5zM9 9v6h6V9zM11 11h2v2h-2z"/></svg>', '<svg viewBox="0 0 24 24"><path class="f" d="M12 10a3 3 0 0 1 3 3h3.500l2.500 4.500H3L5.500 13H9a3 3 0 0 1 3-3zM11 3h2v4.500h-2zM4.800 5.200l1.500-1.300 2.900 3.300-1.500 1.300zM19.200 5.200l-1.500-1.300-2.900 3.300 1.500 1.300z"/></svg>'];
function hud(s) {
  let plate = null; const down = isDown(s), help = !down && !s.dead && client.nearDown, use = s.dead ? '' : s.hp === 0 ? 'Give up (hold)' : down ? 'Get up' : help ? `Help up (hold ${helpTime(s)} s)` : s.air ? (s.dead ? '' : s.air === 1 ? (s.ey || !planeNow?.green ? '' : 'Jump') : s.air === 2 && s.up > 40 ? 'Open the parachute' : '') : s.ride ? (s.act || inLift(s) && (s.seat || flown(s) > STEP / 3) ? '' : flown(s) ? (flown(s) >= CHUTE ? 'Jump out' : flown(s) > 1.2 ? '' : 'Get out') : 'Get out') : s.man ? 'Leave the gun' : gunBy(world.map, s) ? 'Take the gun' : seatFor(world.map, s) ? 'Get in' : s.grounded && lamps?.lit && (plate = switchAt(world.map, s)) ? `Light ${plate.h.dark ? 'on' : 'off'}` : ''; input.helping = !!help; input.near = !!use; once('slot', input.orders.want ?? holding(s), (k) => { for (const [id, c] of cells) c.b.classList.toggle('on', id === (k === CHARGE ? 'gadget' : k)); }); once('throw', s.act === ID.grenade_throw, (on) => cells.get('grenade').b.classList.toggle('on', on));
  once('kit', s.kit, (k) => { cells.get(1).pic.replaceChildren(assets.pics[k]); if (CLASSES[k].launcher) cells.get(3).pic.replaceChildren(assets.tubes[CLASSES[k].launcher]); cells.get(1).b.lastChild.textContent = CLASSES[k].gunName; cells.get(1).b.setAttribute('aria-label', CLASSES[k].gunName); for (const q of [3, 4, 5]) cells.get(q).b.hidden = !carries(s, q) && !(q === 4 && PACKS[CLASSES[k].tool]?.holds); cells.get('gadget').b.hidden = !CLASSES[k].gadget; cells.get('gadget').pic.innerHTML = GADGET_PICS[CLASSES[k].gadget || 1]; cells.get('gadget').b.setAttribute('aria-label', GADGETS[CLASSES[k].gadget || 1].name); const gun = gunIn(s, 3); if (gun) { cells.get(3).b.lastChild.textContent = gun.name.split(' ')[0] + 's'; cells.get(3).b.setAttribute('aria-label', gun.name); } if (CLASSES[k].tool) { cells.get(4).pic.innerHTML = CLASSES[k].tool === DETONATOR ? TRIGGER : PACK_PICS[CLASSES[k].tool] || SPANNER; cells.get(4).b.setAttribute('aria-label', PACKS[CLASSES[k].tool].name); } });
  const tool = PACKS[CLASSES[s.kit].tool], left = tool?.wait && !s.packs ? Math.ceil(s.wait / TICK_RATE) : 0; once('tool', tool ? tool.name + left + s.packs : '', () => { if (!tool) return; const { b } = cells.get(4); b.lastChild.textContent = left ? `${tool.name} ${left} s` : tool.holds ? `${tool.name} ${s.packs}` : tool.name; b.style.opacity = left ? 0.45 : ''; });
  const g = CLASSES[s.kit].gadget || 0, has = g > 1 ? carried(s, g) : s.wait ? 0 : 1, soon = g > 1 ? 0 : Math.ceil(s.wait / TICK_RATE), lie = CLASSES[s.kit].tool === DETONATOR ? ready(client.map, s) : 0;
  once('gadget', `${g} ${has} ${has ? 0 : soon}`, () => { const { b } = cells.get('gadget'); b.lastChild.textContent = g > 1 ? `${CHARGES[g].short} ${has}` : has < 1 ? `Sentry ${soon} s` : GADGETS[g]?.name || ''; b.style.opacity = has < 1 ? 0.45 : ''; });
  once('lie', lie, (n) => { cells.get(4).b.classList.toggle('live', n > 0); if (CLASSES[s.kit].tool === DETONATOR) cells.get(4).b.lastChild.textContent = n ? `Detonate ${n}` : 'Detonator'; });
  const held = !s.next && !s.act, fires = input.cap('fire', 'Fire'), other = input.cap('aim', 'Aim'), name = CHARGES[g]?.name.toLowerCase(), trigger = !held ? '' : s.weapon === CHARGE && g > 1 ? (has < 1 ? (g === BREACH && input.lying ? `${other}: the detonator` : '') : !charges.spot ? `No room for the ${name} here` : !hintsOn() ? '' : `${fires}: ${charges.spot.ny > 0.7 && !charges.spot.on ? 'lay it down here' : 'stick it there'}${lie ? `. ${other}: the detonator` : ''}`)
    : s.weapon === TOOL && CLASSES[s.kit].tool === DETONATOR ? (lie ? `${hintsOn() ? `${fires}: ` : ''}${lie} breach pack${lie > 1 ? 's' : ''} ready` : has < 1 ? noMore(g) : hintsOn() ? `No breach pack is out. ${other}: take one` : 'No breach pack is out') : '';
  const post = client.alive && s.man && world.map.guns?.[s.man - 1], postSays = post ? `${BASE_GUNS[post.kind].name}, ${Math.ceil(post.hp / BASE_GUNS[post.kind].hp * 100)} %${s.up ? ': too hot' : post.kind === SKYWARD ? '' : s.cool ? ': loading' : ': ready'}` : ''; const by = client.alive && !s.dead && s.hp > 0 && !s.ride && !s.air && !post ? client.packs.find((q) => mineToo(q) && useful(q) && inReach(q, s)) : null, woken = client.alive && !s.dead && s.hp > 0 && charges.near(s, ourSentry), note = woken ? 'Proximity bomb: run!' : post ? postSays : by ? PACKS[by.kind].gives : performance.now() < noRoom ? sentryWhy : trigger ? trigger : tool?.wait === 0 && !lie && CLASSES[s.kit].tool === REPAIRS ? (s.weapon === TOOL && !s.next ? mending(client.mends) : '') : ''; once('packed', note, (t) => { $('#packed').textContent = t; $('#packed').classList.toggle('alarm', woken); $('#packed').hidden = !t; });
  once('smokes', s.smokes, (n) => { const c = cells.get('smoke'); c.b.lastChild.textContent = `Smoke ${n}`; c.b.style.opacity = n ? 1 : 0.45; }); once('nades', s.nades, (n) => { const c = cells.get('grenade'); c.b.lastChild.textContent = `Grenade ${n}`; c.b.style.opacity = n ? 1 : 0.45; }); once('use', use + input.mode + input.padStyle + s.air, () => { $('#use').hidden = !use || input.mode === 'touch' || s.hp === 0 || s.air > 0; $('#use').lastChild.textContent = use; $('#use').classList.toggle('vital', !!help); }); once('dot', down || s.ride > 0 || s.air > 0 || !!gunOf(s) || (s.weapon === RECON && s.aim), (d) => $('#dot').classList.toggle('off', d));
  const car = s.ride ? client.map?.cars?.[s.ride - 1] : null; once('rolls', car?.kind === TANKS, (on) => document.body.classList.toggle('rolling', on)); input.pilots = !!(car?.kind & 1); once('crew', car?.kind & 1 ? (s.seat ? 2 : 1) : 0, (n) => { document.body.classList.toggle('flying', n === 1); document.body.classList.toggle('gunning', n === 2); }); once('ride', !!car, (on) => { document.body.classList.toggle('riding', on); $('#ride').hidden = !on; }); if (car) { once('rideKind', car.kind || 0, (k) => { $('#ride .car').classList.toggle('heli', k === 1); $('#ride .car').classList.toggle('tank', k === TANKS); $('#ride .car').classList.toggle('lift', k === LIFTS); }); once('speed', Math.round(Math.abs(rides[s.ride - 1]?.speed || 0) * 3.6), (v) => { $('#ride b').textContent = v; }); once('seats', car.seats.join() + s.seat + input.mode + input.padStyle, () => {   // (the car from above, its nose up: his own seat lit, mates as heads, a free one with the key that takes him there)
    const free = seatsOf(car).some((_,k) => !car.seats[k] || world.map.isBot?.(car.seats[k])), key = input.cap('last'); $('#ride strong').textContent = seatsOf(car)[s.seat].name; $('#ride small').textContent = free && input.mode !== 'touch' ? `${key} to change seat` : '';
    $('#ride .seats').replaceChildren(...seatsOf(car).map((q, i) => { const e = document.createElement('i'), taken = i !== s.seat && car.seats[i]; e.className = `s${i} ${i === s.seat ? 'me' : taken ? 'full' : ''}`; if (input.mode === 'kbm' && !taken && i !== s.seat && i < (car.kind === LIFTS ? 4 : 5)) e.textContent = i + 1; return e; })); }); }
  if (car) { const at = car.fuel < 100 && !car.fills && depotAt(client.map, car, client.team, sideOf(client.map)), text = car.fills ? 'Refuelling' : at && !stock(at) ? 'Fuel depot destroyed' : !car.fuel ? 'Out of fuel' : car.fuel <= LOW ? 'Fuel low: back to your base' : 'Fuel'; once('fuel', car.fuel === undefined ? '' : `${text}|${car.fuel}`, (v) => { const box = $('#ride .fuel'); box.hidden = !v; if (!v) return; box.children[0].textContent = text; box.children[1].textContent = `${car.fuel} %`; box.querySelector('i').style.width = `${car.fuel}%`; box.className = `fuel ${car.fills ? 'fills' : car.fuel <= LOW ? 'scant' : ''}`; }); }
  once('click', joined && client.alive && input.mode === 'kbm' && !input.locked && !input.free && !sheet(), (on) => { $('#click').hidden = !on; });
  fingers.show({ aim: input.held.aim && (!s.ride || crewed(s)), sprint: input.held.sprint && !s.ride, seat: !!s.ride, breath: sighted, zoom: sighted && scopeOf(s).zoom.length > 1, crouch: input.orders.crouch, use: scoped ? 'Spot' : use, talk: !!client.squad && !s.dead });
}

// the score: while Tab is held, from the menu, and between two battles
const awards = new AwardFeed();
let finalReport = null, boardAt = 0;
const nextRound = $('#nextRound'), enterRound = $('#enterRound'), roundMenu = $('#roundMenu');
roundMenu.onclick = leaveForMenu;
function clearReport() {
  finalReport.close();
  finalReport = null;
  nextRound.hidden = enterRound.hidden = roundMenu.hidden = true;
  hudBattle.boardKey = null;
  boardAt = 0;
}
enterRound.onclick = () => {
  if (!finalReport || !client.battle || client.battle.winner) return;
  clearReport();
  from = null;
  if (!client.alive) client.land(null);
  fresh = true;
  input.orders.reset();
  show('#board', false);
};
function board(now) {
  const b = client.battle;
  if (finalReport && (!joined || !b || finalReport.me !== client.id)) clearReport();
  if (joined && client.team && b?.winner && client.statistics && client.last && !finalReport) {
    finalReport = results(client,renderer,assets,world.map,null,soloTesting);
    client.review();
    wish = null;
    diedAt = -1;
    from = null;
    if (document.body.dataset.sheet !== 'board') { $('#board').hidden = true; show('#board', true); }
    boardAt = 0;
    hudBattle.boardKey = null;
  }
  if (finalReport) {
    roundMenu.hidden = false;
    nextRound.hidden = !b.winner;
    if (b.winner) {
      const label = 'Next round starts in ' + b.left + 's';
      if (nextRound.textContent !== label) nextRound.textContent = label;
      enterRound.hidden = true;
    } else if (enterRound.hidden) {
      enterRound.hidden = false;
      if (input.mode === 'pad' && !document.activeElement?.dataset.player) nav.set(enterRound, $('#board'));
    }
  }
  const e = $('#board'), asSheet = document.body.dataset.sheet === 'board', held = joined && client.team && !asSheet && !sheet() && (input.down('score') || !!client.battle?.winner); e.classList.toggle('held', !!held); if (!asSheet) e.hidden = !held;
  if ((asSheet || held) && now > boardAt && client.last && client.team) { boardAt = now + 400; hudBattle.score(finalReport?.people || client.last.players, finalReport?.team || client.team, client.id, finalReport?.squad || client.squad, finalReport?.report || client.statistics, finalReport?.battle || client.battle); }
  if (!e.hidden && finalReport) finalReport.update();
}

// ---- the frame ----
const guestSight = new THREE.Frustum(), sight = new THREE.Frustum(), PV = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 3);
let planeNow = null; const lean = { x: 0, z: 0, x0: 0, z0: 0, down: false }, was = { x: 0, z: 0, w: 0 }, eye = new THREE.Vector3(), focus = new THREE.Vector3(); let acc = 0, last = performance.now(), aim = 0, frames = 0, fpsAt = last, fps = 0, time = 0; const pace = new Pace(), chip = new ChipClock(renderer.getContext());
function size() {
  const pixels = mobile?.pixels ?? (matchMedia('(pointer: coarse)').matches ? 1.15e6 : 2.3e6);
  const p = Math.min(devicePixelRatio || 1, 2), k = Math.min(1, Math.sqrt(pixels / (innerWidth * innerHeight * p * p)));
  renderer.setDrawingBufferSize(innerWidth, innerHeight, p * k * (Q.sharp || pace.scale));
  camera.aspect = innerWidth / innerHeight / (pair ? 2 : 1); camera.updateProjectionMatrix();
}
addEventListener('resize', size); size();
// Houses and the camera, in two ways to compare (P, Village, only where things may be put down for testing). Close: walls stop it as
// anything solid does, and under a roof it comes in behind the shoulder. Cut away: it keeps its distance, and the blocks
// between it and the soldier are not drawn. That one shows what is behind a wall, so it is unfair against people.
const room = { d: 9, cut: false, in: 0 }, corner = new THREE.Vector3();
function walls(s, d, fx, fy, fz, dt) {
  const { map } = world; if (!map.houses) return d; if (room.cut) { world.houses.open(map, corner.set(focus.x - fx * d, focus.y - fy * d, focus.z - fz * d), s, [-Math.cos(input.yaw), Math.sin(input.yaw)]); return d; } world.houses.open(null);
  room.in = clamp(room.in + (indoors(map, s.x, s.y, s.z) ? dt : -dt) / 0.35, 0, 1); d = lerp(d, Math.min(d, 1.3), room.in * room.in * (3 - 2 * room.in)); const rx = -Math.cos(input.yaw), rz = Math.sin(input.yaw), l = d + 0.2; let most = d;
  for (const [a, b] of [[0, 0], [0.16, 0.1], [-0.16, 0.1], [0.16, -0.1], [-0.16, -0.1]]) { const m = houseHit(map, focus.x, focus.y, focus.z, -fx * l + rx * a, -fy * l + b, -fz * l + rz * a); if (m) most = Math.min(most, Math.max(0.12, m.t * l - 0.2)); }
  room.d = most < d ? (most < room.d ? most : lerp(room.d, most, 1 - Math.exp(-dt * 7))) : lerp(room.d, 9, 1 - Math.exp(-dt * 5)); return Math.min(d, room.d);
}
function cutAway() { room.cut = !room.cut; room.d = 9; return room.cut ? 'Walls cut away (unfair in a match: you see what is behind a wall)' : 'Close behind the shoulder'; }
function look(s, off, dt) {   // over the right shoulder, pulled in before anything solid (firing brings the weapon up without coming closer)
  const scope = scopeOf(s); if (sights.of !== scope) { sights.of = scope; sights.step = 0; sights.fov = scope.zoom[0]; } sights.fov = lerp(sights.fov, scope.zoom[sights.step], 1 - Math.exp(-dt * 16));
  aim = lerp(aim, s.aim && s.buttons & BTN.AIM ? 1 : 0, 1 - Math.exp(-dt * scope.lift)); shake *= Math.exp(-dt * 9);   // (how high and how far aside is the soldier's own: bullets start on this line)
  const y = input.yaw, p = input.pitch, fx = Math.sin(y) * Math.cos(p), fy = Math.sin(p), fz = Math.cos(y) * Math.cos(p), side = s.side, glass = s.weapon === RECON && !s.air, through = s.weapon === 1 && !s.air && (scope.through || sights.all), near = glass || through, dist = near ? lerp(3.3, 0.05, clamp(aim * 1.3, 0, 1)) : Math.max(lerp(3.3, scope.dist, aim), sail.d); sail.d *= Math.exp(-dt * 3.5); sail.in = 0; scoped = glass && s.aim && aim > 0.72; sighted = through && s.aim && aim > 0.72; mine.group.visible = !(near && aim > 0.5);
  // lying down, the hips are ahead of where he stood; and when he turns over to sit he is moved to them at once
  const low = isDown(s) || lean.down || lean.lay, jx = lean.x0 - s.x, jz = lean.z0 - s.z, j = Math.hypot(jx, jz), q = 1 - Math.exp(-dt * 4), lies = s.act === ID.downed ? LIE : 0; if (low && j > 0.3 && j < 2.5) { lean.x += jx; lean.z += jz; } else if (j > 3) lean.x = lean.z = 0;
  lean.x += (Math.sin(s.yaw) * lies - lean.x) * q; lean.z += (Math.cos(s.yaw) * lies - lean.z) * q; lean.x0 = s.x; lean.z0 = s.z; lean.down = isDown(s); lean.lay = s.prone;
  focus.set(s.x + lean.x + off[0] - Math.cos(y) * side, s.y + off[1] + mine.lift + s.eye, s.z + lean.z + off[2] + Math.sin(y) * side); let d = dist;
  for (let t = 0.3; t <= dist; t += 0.15) { const x = focus.x - fx * t, z = focus.z - fz * t, w = waterAt(world.map, x, z), floor = Math.max(heightAt(world.map, x, z) + 0.25, w === null ? -1e9 : w + 0.2); if (focus.y - fy * t < floor || treeAt(world.map, x, z, 0.12)) { d = Math.max(0.3, t - 0.15); break; } }
  const metal = carHit(world.map, focus.x, focus.y, focus.z, -fx * (d + 0.2), -fy * (d + 0.2), -fz * (d + 0.2)); if (metal) d = Math.max(0.3, Math.min(d, metal.t * (d + 0.2) - 0.2));
  d = walls(s, d, fx, fy, fz, dt);
  lean.near = s.prone && d < (lean.near ? 0.95 : 0.85); if (lean.near || d < 0.55) mine.group.visible = false;   // (lying down and looking up, the ground pushes the view in against his back: then we see through his eyes)
  eye.set(focus.x - fx * d, focus.y - fy * d, focus.z - fz * d); camera.position.copy(eye); camera.lookAt(eye.x + fx, eye.y + fy, eye.z + fz); if (shake > 0.01) camera.rotateZ(Math.sin(time * 47) * shake * 0.022); const f = scoped ? 11 : sighted ? sights.fov : near ? 62 : lerp(62, scope.zoom[0], aim); if (Math.abs(f - camera.fov) > 0.05) { camera.fov = f; camera.updateProjectionMatrix(); }
}
// in the plane, falling, under the parachute
const sail = { d: 0, in: 0, yaw: 0, h: 1.5, fov: 62 }; let scoped = false, sighted = false;
function lookSky(s, P, off, dt) {
  scoped = sighted = false; aim = 0; shake *= Math.exp(-dt * 6); if (sail.in !== s.air) { if (!sail.in) { sail.d = s.air === 1 ? 1.9 : 3.5; sail.h = 1.55; } if (s.air === 1) { input.yaw = wrapAngle(P.yaw + Math.PI); input.pitch = -0.06; sail.yaw = P.yaw; } sail.in = s.air; }
  if (s.air === 1) { input.yaw += wrapAngle(P.yaw - sail.yaw); sail.yaw = P.yaw; } const k = 1 - Math.exp(-dt * (s.air === 1 ? 8 : 2.2)), fast = clamp(mine.down / 72 || 0, 0, 1); sail.d = lerp(sail.d, s.air === 1 ? 1.9 : s.air === 2 ? 4.2 : 9, k); sail.h = lerp(sail.h, s.air === 1 ? 1.6 : s.air === 2 ? 1.15 : 3, k); sail.fov = lerp(sail.fov, s.air === 1 ? 70 : s.air === 2 ? 66 + 16 * fast : 66, k);
  const y = input.yaw, p = input.pitch, fx = Math.sin(y) * Math.cos(p), fy = Math.sin(p), fz = Math.cos(y) * Math.cos(p); const under = s.air === 3 ? clamp((-p - 0.3) / 0.6, 0, 1) : 0, high = lerp(sail.h, 0.7, under); let d = lerp(sail.d, 5, under); if (s.air === 1) {   // (under: looking down from beneath the canopy, not through it)
    focus.set(s.ox, (s.oz < CABIN.hinge ? (s.oz - CABIN.hinge) * CABIN.drop : 0) + sail.h, s.oz); plane.group.localToWorld(focus); const side = plane.room(focus, eye.set(-Math.cos(y), 0, Math.sin(y)), 0.5) - 0.12; focus.addScaledVector(eye, Math.max(0, side)); d = plane.room(focus, eye.set(-fx, -fy, -fz), d); }
  else { focus.set(s.x + off[0], s.y + off[1] + high, s.z + off[2]); for (let t = 0.6; t <= d; t += 0.3) { const x = focus.x - fx * t, z = focus.z - fz * t, w = waterAt(world.map, x, z); if (focus.y - fy * t < Math.max(heightAt(world.map, x, z) + 0.3, w === null ? -1e9 : w + 0.25)) { d = Math.max(0.6, t - 0.3); break; } } }
  const buffet = s.air === 2 ? 0.05 * fast : 0; eye.set(focus.x - fx * d + Math.sin(time * 41) * buffet * 0.4, focus.y - fy * d + Math.sin(time * 53) * buffet * 0.5, focus.z - fz * d); camera.position.copy(eye); camera.lookAt(eye.x + fx, eye.y + fy, eye.z + fz); camera.rotateZ((s.air === 1 ? 0.6 * P.bank * Math.cos(y - P.yaw) : 0) + Math.sin(time * 47) * shake * 0.022 + Math.sin(time * 37) * buffet * 0.05);
  if (Math.abs(sail.fov - camera.fov) > 0.05) { camera.fov = sail.fov; camera.updateProjectionMatrix(); }
}
// riding: from behind and above the car; left alone, the view comes round to where it goes
const laidAt = { in: 0, gy: 0, gp: 0 }, chase = { y: null, yaw: 0, idle: 0, in: 0 }, glide = { from: new THREE.Vector3(), t: 1, in: false };
function lookCar(s, car, dt) {
  const g = car.group.position, h = heading(car.c), v = car.speed; if (chase.in !== s.ride) { chase.in = s.ride; chase.y = null; chase.idle = s.act ? 0 : 9; if (!s.act) { input.yaw = h; input.pitch = -0.05; } } if (Math.abs(wrapAngle(input.yaw - chase.yaw)) > 1e-4) chase.idle = 0; else chase.idle += dt;
  if (chase.idle > 1.1 && v > 2.5) { const k = 1 - Math.exp(-dt * 2.6); input.yaw += wrapAngle(h - input.yaw) * k; input.pitch += (-0.05 - input.pitch) * k * 0.6; } chase.yaw = input.yaw;
  chase.y = chase.y === null || Math.abs(chase.y - g.y) > 3 ? g.y : lerp(chase.y, g.y, 1 - Math.exp(-dt * 11)); const y = input.yaw, p = clamp(input.pitch - 0.13, -1.2, 0.6), fx = Math.sin(y) * Math.cos(p), fy = Math.sin(p), fz = Math.cos(y) * Math.cos(p), dist = 6.6 + Math.min(1.6, Math.abs(v) * 0.05); focus.set(g.x, chase.y + 2.05, g.z); let d = dist;
  for (let t = 2.2; t <= dist; t += 0.2) { const x = focus.x - fx * t, z = focus.z - fz * t, w = waterAt(world.map, x, z), floor = Math.max(heightAt(world.map, x, z) + 0.3, w === null ? -1e9 : w + 0.25); if (focus.y - fy * t < floor || treeAt(world.map, x, z, 0.2)) { d = Math.max(2.2, t - 0.2); break; } }
  const wall = houseHit(world.map, focus.x, focus.y, focus.z, -fx * (d + 0.3), -fy * (d + 0.3), -fz * (d + 0.3)); if (wall) d = Math.max(1.2, Math.min(d, wall.t * (d + 0.3) - 0.3));
  chase.d = chase.d === undefined || d < chase.d ? d : lerp(chase.d, d, 1 - Math.exp(-dt * 4)); eye.set(focus.x - fx * chase.d, focus.y - fy * chase.d, focus.z - fz * chase.d); if (shake > 0.01) eye.y += Math.sin(time * 51) * shake * 0.05; shake *= Math.exp(-dt * 7); camera.position.copy(eye); camera.lookAt(eye.x + fx, eye.y + fy, eye.z + fz);
  const f = 62 + Math.min(12, Math.abs(v) * 0.42); if (Math.abs(f - camera.fov) > 0.05) { camera.fov = lerp(camera.fov, f, 1 - Math.exp(-dt * 5)); camera.updateProjectionMatrix(); }
}
// How high the helicopter he sits in is over what is under it (0: he sits in none)
const flown = (s) => { const c = s.ride && client.map?.cars?.[s.ride - 1]; return c?.kind & 1 ? Math.max(0.01, clear(client.map, c)) : 0; }, inLift = (s) => { const c = s.ride && client.map?.cars?.[s.ride - 1]; return c?.kind === LIFTS ? c : null; };
// In a helicopter. The pilot sees it from behind and above, and its nose follows the view; hands off, the view comes level.
// The gunner looks through the sight under the nose, as far round as the gun turns, and closer while aiming
const pilot = { idle: 0, yaw: 0, pitch: 0, h: null, zoom: 0 };
function lookHeli(s, car, dt) {
  const g = car.group.position, c = car.c, gunner = s.weapon === NOSE, h = heading(c); if (chase.in !== s.ride || pilot.seat !== s.seat) { if (chase.in !== s.ride) { input.yaw = h; input.pitch = gunner ? -0.12 : 0; } chase.in = s.ride; pilot.seat = s.seat; chase.d = undefined; pilot.h = null; pilot.zoom = 0; }
  scoped = sighted = false; shake *= Math.exp(-dt * 7); const aims = gunner && input.held.aim; pilot.zoom = lerp(pilot.zoom, aims ? 1 : 0, 1 - Math.exp(-dt * 14)); aim = pilot.zoom; car.hide(gunner); let fov = 62;
  if (gunner) {
    const a = gunAim(c, input.yaw, input.pitch); input.yaw = a.yaw; input.pitch = a.pitch; const [x, y, z] = placeOn(c, SIGHT), k = Math.cos(a.pitch), jolt = shake * 0.012; eye.set(x, y, z); camera.position.copy(eye); camera.lookAt(x + Math.sin(a.yaw) * k + Math.sin(time * 61) * jolt, y + Math.sin(a.pitch) + Math.sin(time * 73) * jolt, z + Math.cos(a.yaw) * k); fov = lerp(56, 17, pilot.zoom); mine.group.visible = false;
  } else {
    if (Math.abs(wrapAngle(input.yaw - pilot.yaw)) + Math.abs(input.pitch - pilot.pitch) > 1e-4 || s.buttons & BTN.FIRE) pilot.idle = 0; else pilot.idle += dt; if (pilot.idle > 1.4) input.pitch = lerp(input.pitch, 0, 1 - Math.exp(-dt * 1.1)); input.pitch = clamp(input.pitch, -0.8, 0.5); pilot.yaw = input.yaw; pilot.pitch = input.pitch;
    pilot.h = pilot.h === null || Math.abs(pilot.h - g.y) > 6 ? g.y : lerp(pilot.h, g.y, 1 - Math.exp(-dt * 12)); const v = car.speed, y = input.yaw, p = input.pitch - 0.1, fx = Math.sin(y) * Math.cos(p), fy = Math.sin(p), fz = Math.cos(y) * Math.cos(p), big = c.kind === LIFTS, dist = (big ? 21 : 15) + Math.min(3, v * 0.07); focus.set(g.x, pilot.h + (big ? 5.6 : 4.6), g.z); let d = dist;
    for (let t = 6; t <= dist; t += 0.5) { const x = focus.x - fx * t, z = focus.z - fz * t, w = waterAt(world.map, x, z), floor = Math.max(heightAt(world.map, x, z) + 0.5, w === null ? -1e9 : w + 0.4); if (focus.y - fy * t < floor || treeAt(world.map, x, z, 0.2)) { d = Math.max(6, t - 0.5); break; } } const wall = houseHit(world.map, focus.x, focus.y, focus.z, -fx * (d + 0.4), -fy * (d + 0.4), -fz * (d + 0.4)); if (wall) d = Math.max(4, Math.min(d, wall.t * (d + 0.4) - 0.4));
    chase.d = chase.d === undefined || d < chase.d ? d : lerp(chase.d, d, 1 - Math.exp(-dt * 3)); eye.set(focus.x - fx * chase.d, focus.y - fy * chase.d, focus.z - fz * chase.d); if (shake > 0.01) eye.y += Math.sin(time * 51) * shake * 0.08; camera.position.copy(eye); camera.lookAt(eye.x + fx, eye.y + fy, eye.z + fz); fov = 62 + Math.min(9, v * 0.22); mine.group.visible = true;
  }
  if (Math.abs(fov - camera.fov) > 0.05) { camera.fov = gunner ? fov : lerp(camera.fov, fov, 1 - Math.exp(-dt * 4)); camera.updateProjectionMatrix(); }
}
// In the transport helicopter: the pilot as in the other one; at a gun along its barrel, out of the door; in the hold from
// behind one's shoulder, with the walls keeping the view in. The view turns with the helicopter
const lift = { in: 0, seat: -1, yaw: 0, zoom: 0, d: 1.7, was: null };
function lookLift(s, car, dt) {
  const c = car.c, h = heading(c), fresh = lift.in !== s.ride || lift.seat !== s.seat; if (!s.seat) { if (lift.in === s.ride && lift.seat > 0) { input.yaw = h; input.pitch = 0; } lift.in = s.ride; lift.seat = 0; return lookHeli(s, car, dt); } const from = lift.in === s.ride ? lift.seat : -1; lift.in = s.ride; lift.seat = s.seat; chase.in = s.ride; pilot.seat = s.seat; pilot.h = null; chase.d = undefined;
  if (fresh) { lift.yaw = h; lift.zoom = 0; lift.d = 1.7; if (!s.hold) { input.yaw = h + (s.seat === 1 ? 1 : -1) * Math.PI / 2; input.pitch = -0.2; } else if (from === 1 || from === 2 || from === 0) { input.yaw = h + (from ? (from === 1 ? -1 : 1) * Math.PI / 2 : Math.PI); input.pitch = -0.05; } else if (s.oz > HOLD.hinge) { input.yaw = h + Math.PI; input.pitch = -0.08; } }
  input.yaw += wrapAngle(h - lift.yaw); lift.yaw = h; scoped = sighted = false; shake *= Math.exp(-dt * 7); let fov = 68; const lean = (yaw) => { const [, a] = toRoot(c, 1, 0), [, b] = toRoot(c, 0, 1), y = yaw - h; return (a * Math.cos(y) - b * Math.sin(y)); };
  if (!s.hold) {
    const [Y, P] = doorAim(c, s.seat, input.yaw, input.pitch); input.yaw = Y; input.pitch = P; lift.zoom = lerp(lift.zoom, input.held.aim ? 1 : 0, 1 - Math.exp(-dt * 13)); aim = lift.zoom; const k = Math.cos(P), dx = Math.sin(Y) * k, dy = Math.sin(P), dz = Math.cos(Y) * k, [x, y, z] = pivot(c, s.seat), jolt = shake * 0.011; eye.set(x - dx * 0.5, y + OVER - dy * 0.5, z - dz * 0.5); camera.position.copy(eye); camera.lookAt(eye.x + dx + Math.sin(time * 61) * jolt, eye.y + dy + Math.sin(time * 73) * jolt, eye.z + dz); fov = lerp(66, 38, lift.zoom); mine.group.visible = false;
  } else {
    aim = 0; lift.d = lerp(lift.d, s.oz < HOLD.hinge ? 2.3 : 1.7, 1 - Math.exp(-dt * 4)); const y = input.yaw, p = input.pitch, fx = Math.sin(y) * Math.cos(p), fy = Math.sin(p), fz = Math.cos(y) * Math.cos(p); car.group.updateMatrixWorld(); focus.set(s.ox, deckAt(c, s.oz) + 1.62, s.oz); car.group.localToWorld(focus); const side = car.room(focus, eye.set(-Math.cos(y), 0, Math.sin(y)), 0.5) - 0.12; focus.addScaledVector(eye, Math.max(0, side)); const d = car.room(focus, eye.set(-fx, -fy, -fz), lift.d);
    eye.set(focus.x - fx * d, focus.y - fy * d, focus.z - fz * d); camera.position.copy(eye); camera.lookAt(eye.x + fx, eye.y + fy, eye.z + fz); camera.rotateZ(lean(y) * 0.6 + Math.sin(time * 47) * shake * 0.022); mine.group.visible = d > 0.55;
  }
  if (Math.abs(fov - camera.fov) > 0.05) { camera.fov = s.hold ? lerp(camera.fov, fov, 1 - Math.exp(-dt * 6)) : fov; camera.updateProjectionMatrix(); }
}
// how a metre to its left, or ahead, lies in the world
const toRoot = (c, a, d) => { const o = placeOn(c, [0, 0, 0]), p = placeOn(c, [a, 0, d]); return [p[0] - o[0], p[1] - o[1], p[2] - o[2]]; };
// In a tank. Whoever has the main gun sees it from behind and above and looks where he likes: the turret follows, and the mark
// shows where the shell goes now. Aiming, he looks through the gunner's sight, which can't run ahead of the gun. The commander
// stands behind his machine gun
const gunner = { zoom: 0, seat: -1, p: new THREE.Vector3(), range: 300, h: null, idle: 0, yaw: 0, pitch: 0 }, SIGHTS = { cannon: [0.17, 2.78, 1.25], hatch: [-0.5, 3.17, -0.32] };
// what the middle of the screen is on: land, houses and vehicles, at most 700 m off; not his own tank
function lookedAt(from, dx, dy, dz, own) {
  const far = 700, map = world.map, up = (t) => from.y + dy * t - heightAt(map, from.x + dx * t, from.z + dz * t); let t = far; for (let a = 6, b; a < far; a = b) { b = a * 1.06 + 0.8; if (up(b) > 0) continue; for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (up(m) < 0) b = m; else a = m; } t = b; break; }
  const wall = houseHit(map, from.x + dx * 6, from.y + dy * 6, from.z + dz * 6, dx * (t - 6), dy * (t - 6), dz * (t - 6)); if (wall) t = 6 + wall.t * (t - 6);
  rides.forEach((v, i) => { if (i === own || !v.c) return; const p = v.group.position, x = p.x - from.x, y = p.y + 1.4 - from.y, z = p.z - from.z, l = x * dx + y * dy + z * dz; if (l > 6 && l < t && (x - dx * l) ** 2 + (y - dy * l) ** 2 + (z - dz * l) ** 2 < 5) t = l; }); return t;
}
// at a gun of the base: from just over its barrels, along them (the dome round it is left out for him: emplacement.js)
const post = { in: 0, zoom: 0 };
function lookGun(s, dt) {
  const g = world.map.guns[s.man - 1]; if (post.in !== s.man) { post.in = s.man; post.zoom = 0; } [input.yaw, input.pitch] = limit(g, input.yaw, input.pitch); post.zoom = lerp(post.zoom, input.held.aim ? 1 : 0, 1 - Math.exp(-dt * 13)); aim = post.zoom; scoped = sighted = false; shake *= Math.exp(-dt * 8);
  const k = Math.cos(input.pitch), dx = Math.sin(input.yaw) * k, dy = Math.sin(input.pitch), dz = Math.cos(input.yaw) * k, jolt = shake * 0.012, air = g.kind === SKYWARD, back = air ? -0.9 : -1.05, over = air ? 0.5 : 0.36;   // (against tanks: ahead of the shield, which would hide everything)
   eye.set(g.x - dx * back - Math.sin(input.yaw) * dy * over, g.y - dy * back + k * over, g.z - dz * back - Math.cos(input.yaw) * dy * over); camera.position.copy(eye); camera.lookAt(eye.x + dx + Math.sin(time * 61) * jolt, eye.y + dy + Math.sin(time * 73) * jolt, eye.z + dz);
  const fov = lerp(62, air ? 34 : 22, post.zoom); if (Math.abs(fov - camera.fov) > 0.05) { camera.fov = fov; camera.updateProjectionMatrix(); }
}
function lookTank(s, car, dt) {
  const g = car.group.position, c = car.c, top = s.weapon === HATCH, has = !top && mans(c, s), o = s.seat ? [0, 0, 0] : client.offset; if (chase.in !== s.ride || gunner.seat !== s.seat) { if (chase.in !== s.ride) { input.yaw = heading(c) + (has ? c.gy : 0); input.pitch = -0.03; } chase.in = s.ride; gunner.seat = s.seat; chase.d = undefined; gunner.h = null; gunner.zoom = 0; }
  scoped = sighted = false; shake *= Math.exp(-dt * 7); const aims = (top || has) && input.held.aim; gunner.zoom = lerp(gunner.zoom, aims ? 1 : 0, 1 - Math.exp(-dt * 13)); if (!aims && gunner.zoom < 0.01) gunner.zoom = 0; aim = gunner.zoom; const glass = has && gunner.zoom > 0.5; car.hide(glass); let fov;
  if (top) {
    input.pitch = clamp(input.pitch, -0.45, 0.72); const to = hatchAim(c, input.yaw, input.pitch)[0]; if (Math.abs(wrapAngle(input.yaw - to)) > 0.02) input.yaw = to; const k = Math.cos(input.pitch), dx = Math.sin(input.yaw) * k, dy = Math.sin(input.pitch), dz = Math.cos(input.yaw) * k, [x, y, z] = onTurret(c, SIGHTS.hatch), jolt = shake * 0.011; eye.set(x - dx * 0.42, y - dy * 0.3, z - dz * 0.42); camera.position.copy(eye); camera.lookAt(eye.x + dx + Math.sin(time * 61) * jolt, eye.y + dy + Math.sin(time * 73) * jolt, eye.z + dz); fov = lerp(64, 38, gunner.zoom);
  } else if (glass) {
    const d = wrapAngle(input.yaw - s.aimYaw); if (Math.abs(d) > 0.13) input.yaw = s.aimYaw + Math.sign(d) * 0.13; input.pitch = clamp(input.pitch, s.aimPitch - 0.1, s.aimPitch + 0.1); const k = Math.cos(input.pitch), [x, y, z] = onTurret(c, SIGHTS.cannon), jolt = shake * 0.008; eye.set(x + o[0], y + o[1], z + o[2]); camera.position.copy(eye); camera.lookAt(eye.x + Math.sin(input.yaw) * k + Math.sin(time * 61) * jolt, eye.y + Math.sin(input.pitch) + Math.sin(time * 73) * jolt, eye.z + Math.cos(input.yaw) * k); fov = lerp(26, 15, gunner.zoom * 2 - 1);
  } else {
    if (!has) { if (Math.abs(wrapAngle(input.yaw - gunner.yaw)) + Math.abs(input.pitch - gunner.pitch) > 1e-4) gunner.idle = 0; else gunner.idle += dt; if (gunner.idle > 1.4 && Math.abs(car.speed) > 2) { const k = 1 - Math.exp(-dt * 1.6); input.yaw += wrapAngle(heading(c) - input.yaw) * k; input.pitch += (-0.03 - input.pitch) * k; } gunner.yaw = input.yaw; gunner.pitch = input.pitch; } input.pitch = clamp(input.pitch, -0.7, 0.42);
    gunner.h = gunner.h === null || Math.abs(gunner.h - g.y) > 3 ? g.y : lerp(gunner.h, g.y, 1 - Math.exp(-dt * 10)); const y = input.yaw, p = input.pitch - 0.05, fx = Math.sin(y) * Math.cos(p), fy = Math.sin(p), fz = Math.cos(y) * Math.cos(p), dist = 10.2 + Math.min(1.4, Math.abs(car.speed) * 0.09); focus.set(g.x, gunner.h + 3.7, g.z); let d = dist;
    for (let t = 4; t <= dist; t += 0.4) { const x = focus.x - fx * t, z = focus.z - fz * t, w = waterAt(world.map, x, z), floor = Math.max(heightAt(world.map, x, z) + 0.4, w === null ? -1e9 : w + 0.3); if (focus.y - fy * t < floor || treeAt(world.map, x, z, 0.2)) { d = Math.max(4, t - 0.4); break; } } const wall = houseHit(world.map, focus.x, focus.y, focus.z, -fx * (d + 0.4), -fy * (d + 0.4), -fz * (d + 0.4)); if (wall) d = Math.max(3, Math.min(d, wall.t * (d + 0.4) - 0.4));
    chase.d = chase.d === undefined || d < chase.d ? d : lerp(chase.d, d, 1 - Math.exp(-dt * 3)); eye.set(focus.x - fx * chase.d, focus.y - fy * chase.d, focus.z - fz * chase.d); if (shake > 0.01) eye.y += Math.sin(time * 51) * shake * 0.07; camera.position.copy(eye); camera.lookAt(eye.x + fx, eye.y + fy, eye.z + fz); fov = lerp(62 + Math.min(6, Math.abs(car.speed) * 0.35), 40, Math.min(1, gunner.zoom * 2));
  }
  if (has) { camera.getWorldDirection(v3); const { x, y, z } = v3, t = lookedAt(eye, x, y, z, s.ride - 1); gunner.p.set(eye.x + x * t, eye.y + y * t, eye.z + z * t); gunner.range = Math.max(14, gunner.p.distanceTo(g)); }
  if (Math.abs(fov - camera.fov) > 0.05) { camera.fov = top || glass ? fov : lerp(camera.fov, fov, 1 - Math.exp(-dt * 9)); camera.updateProjectionMatrix(); }
}
// what is sent for the turret: not where he looks, but how the gun has to point to hit that
function laid(i) { const s = client.s, c = inTank(s); if (s.hold && client.alive && lift.in === s.ride) { i.yaw = wrapAngle(input.yaw - lift.yaw); return i; }   // (in the hold: against the helicopter's nose, sim.js)
  if (!c || s.weapon !== CANNON || !client.alive || chase.in !== s.ride || !mans(c, s)) return i; [i.yaw, i.pitch] = toHit(c, breech(c), gunner.p); return i; }
const onScreen = (p) => { v3.set(p.x, p.y, p.z).project(camera); return v3.z > 1 || Math.abs(v3.x) > 1.2 || Math.abs(v3.y) > 1.2 ? null : [(v3.x * 0.5 + 0.5) * innerWidth, (0.5 - v3.y * 0.5) * innerHeight]; }, v3 = new THREE.Vector3();
// (whoever watches the time a frame takes: the lag log, the graphics panel while it shows its figures)
function frame(now) { requestAnimationFrame(frame); const raw = now - last, t = watching.length ? performance.now() : 0; turn(now); if (t && world) { const cpu = performance.now() - t; for (const f of watching) f(now, raw, cpu); } }
// Elapsed time includes any waits inside WebGL. Sample only while figures are open.
const phases = mobile ? new Float32Array(6) : null;
function turn(now) {
  const timing = phases && watching.length && client.map && !document.hidden;
  const begin = timing ? performance.now() : 0;
  const raw = now - last, dt = Math.min(0.1, raw / 1000); last = now; time += dt; pads(dt); settleView(thrown, input, dt); steady(dt); acc = Math.min(acc + dt, 0.2);
  for (; acc >= 1 / TICK_RATE; acc -= 1 / TICK_RATE) {
    pair?.tick();
    if (client.input(laid(input.tick()))) input.orders.sent();
  }
  client.frame(dt); input.endFrame(); if (!world || !mine || !client.map) return;
  const simulated = timing ? performance.now() : 0;
  assets.physics?.step(dt);
  const stepped = timing ? performance.now() : 0;
  const s = client.s; const respawned = was.dead && !s.dead;
  if (respawned) { fresh = true; wish = null; if (sheet() === $('#drop')) dropMap(false); } if (s.dead && !was.dead) diedAt = now; if (!pair && !finalReport && s.dead && now - diedAt > (deathcam.on && deathcam.killed ? DEATHCAM.first * 1000 : 1600) && diedAt > 0) { diedAt = -1; dropMap(true); } if (wish && wish === selection && spawnReason()) wish = null; if (wish && s.dead && now - wishAt > 250) { wishAt = now; client.drop(wish); } was.dead = s.dead;
  const landed = client.alive && !s.dead && (respawned || !was.alive || (fresh && now<deployment.pending && Math.hypot(s.x-was.x,s.z-was.z)>3));
  if (pair && respawned) input.orders.reset();
  if (landed) { if (deployment.mate && !s.air && !s.ride) hudBattle.point(deployment.mate); } if (client.alive && !s.dead && (respawned || (fresh && now<deployment.pending && (!was.alive || Math.hypot(s.x-was.x,s.z-was.z)>3)))) {
    deployment.pending = 0;
    if (!s.air && !s.ride) {
      if (reducedMotion.matches) canvas.animate([{opacity:0.4},{opacity:1}],180);
      else {
        deployment.since = now;
        document.body.classList.add('descending');
      }
    }
  }
  if (landed || deployment.looked) lookThere(s, landed);
  was.alive = client.alive;
  if (fresh && (Math.hypot(s.x - was.x, s.z - was.z) > 3 || (was.w && !s.weapon && !s.act))) { fresh = false; input.orders.reset(); mine.lastY = null; mine.lift = 0; client.offset.fill(0); } was.x = s.x; was.z = s.z; was.w = s.weapon; mine.group.visible = client.alive; if (!client.alive || s.ride || s.air) world.houses.open(null);
  const cars = client.cars(), stick = client.alive && s.ride && !s.seat && cars[s.ride - 1]?.kind ? s.ride - 1 : -1; if (stick >= 0) cars[stick] = (cars[stick].kind === TANKS ? rolls : ahead)(cars[stick], acc); if (client.alive && inTank(s) && s.weapon === CANNON && cars[s.ride - 1] && s.oz) { const i = s.ride - 1, [gy, gp] = aimsAt(cars[i], s.aimYaw, s.aimPitch), k = laidAt.in === s.ride ? 1 - Math.exp(-dt * 40) : 1; laidAt.in = s.ride; laidAt.gy += wrapAngle(gy - laidAt.gy) * k; laidAt.gp += (gp - laidAt.gp) * k; cars[i] = { ...cars[i], gy: laidAt.gy, gp: laidAt.gp, load: Math.max(cars[i].load, s.cool) }; } else laidAt.in = 0;   // (his own turret as he aims it now, not as the server saw it a moment ago)
  cars.forEach((c, i) => { if (rides[i] && (rides[i].kind || 0) === (c.kind || 0)) return; rides[i]?.dispose(); rides[i] = c.kind === TANKS ? new TankView(assets.tank, world, () => assets.physics) : c.kind === LIFTS ? new TransportView(assets.lift, world) : c.kind ? new HeliView(assets.heli, world, () => assets.physics) : new CarView(assets.car, world, () => assets.physics); }); while (rides.length > cars.length) rides.pop().dispose(); const hides = !$('#drop').hidden && client.team > 0; fight.secret = hides ? (id) => teamOf(id) !== client.team : null; cars.forEach((c, i) => { rides[i].secret = hides && !c.seats.some((id) => id && teamOf(id) === client.team); }); world.park(rides, cars, s.ride && !s.seat ? s.ride - 1 : -1, client.offset, dt, camera.position); world.timber(client.felled(), dt, camera.position); const P = (planeNow = planeAt(client.seen(), world.map.half)); plane.update(P, dt, world.map, camera.position, client.alive && s.air === 1 && !s.dead ? s : null); const inCar = client.alive && s.ride ? rides[s.ride - 1] : null; for (const v of rides) { v.aboard = v === inCar; if (v.kind && v !== inCar) v.hide(false); } if (inCar?.kind !== LIFTS) lift.in = 0; if (inCar?.c) { [lookCar, lookHeli, lookTank, lookLift][inCar.kind || 0](s, inCar, dt); mine.sit(s, inCar, camera.position, dt); if (inCar.kind === TANKS) mine.group.visible = false; if (!s.seat && inCar.c.hit > (inCar.kind ? 3 : 1.5)) { shake = Math.min(1.5, shake + inCar.c.hit * 0.15); sound.crash(inCar.c.x, inCar.c.y, inCar.c.z, inCar.c.hit); inCar.c.hit = 0; if (stick >= 0) client.map.cars[stick].hit = 0; } }
  else if (client.alive && s.air) { chase.in = 0; if (s.air === 3 && was.air === 2) { sound.canopy(s.x, s.y, s.z, true); shake = 1.6; } if (s.air === 2 && was.air === 1) shake = 0.8; once('shoved', s.air === 1 && s.ey > 0 && P.left < SHOVE + 0.1 && P.left > SHOVE - 0.4, (v) => { if (v) { shake = 2.4; sound.struck(); } }); lookSky(s, P, client.offset, dt); mine.aloft(s, dt, world.map, camera.position, client.offset, plane); }
  else if (client.alive) { chase.in = 0; if (s.man && world.map.guns?.[s.man - 1]) { lookGun(s, dt); mine.group.visible = false; } else { post.in = 0; look(s, client.offset, dt); } mine.update(s, dt, world.map, camera.position, client.offset); mark(s.act); if (mine.low.id) mark(mine.low.id); if (mine.up.id) mark(mine.up.id); if (s.hit && s.hitN) mark(CLIPS.findIndex((c) => c.name === 'hit_head') + s.hit); }
  else if (client.waits && client.battle?.bases[client.team - 1]) { const q = client.battle.bases[client.team - 1], l = Math.hypot(q.x, q.z) || 1; camera.position.set(q.x * (1 + 70 / l), heightAt(world.map, q.x, q.z) + 45, q.z * (1 + 70 / l)); camera.lookAt(0, heightAt(world.map, 0, 0), 0); }   // (not dropped in yet: over our base, towards the middle)
  // getting in or out of a car: the camera glides over, instead of jumping
  const inside = !!inCar && client.alive; if (inside !== glide.in) { glide.in = inside; glide.from.copy(glide.last || camera.position); glide.t = glide.from.distanceTo(camera.position) < (inCar?.kind ? 24 : 12) ? 0 : 1; } if (glide.t < 1) { if (inside) { glide.from.x += s.vx * dt; glide.from.y += s.vy * dt; glide.from.z += s.vz * dt; } glide.t = Math.min(1, glide.t + dt / 0.7); const e = glide.t * glide.t * (3 - 2 * glide.t); camera.position.lerpVectors(glide.from, camera.position, e); } (glide.last ??= new THREE.Vector3()).copy(camera.position);
  descend(s,now);
  const foe = watchFoe(s, dt);
  if (pair) {
    pair.position(camera, dt, watchFoe);
    guestSight.setFromProjectionMatrix(PV.multiplyMatrices(pair.camera.projectionMatrix, pair.camera.matrixWorldInverse));
  }
  mine.helped = client.helped > 0 && s.hp === 0; const at = kneeling; kneeling = []; if (client.alive && helps(s)) kneeling.push(s); const tended = (o) => isDown(o) && at.some((k) => Math.hypot(k.x - o.x, k.z - o.z) < 1.1 && (!o.team || k.team === o.team || k === s && client.team === o.team));
  const here = new Set(), bodies = client.alive ? [s] : []; s.id = client.id; client.nearDown = false; input.lying = client.charges.filter((q) => q.kind === BREACH && q.owner === client.id).length; camera.updateMatrixWorld(); sight.setFromProjectionMatrix(PV.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); const zoomed = Math.tan(31 * Math.PI / 180) / Math.tan(camera.fov * Math.PI / 360); for (const o of client.others()) { here.add(o.id); let v = others.get(o.id); if (!v) others.set(o.id, (v = new SoldierView(assets, world.people))); v.wear(o.team, o.kit); const beside = !!o.ride && o.ride === s.ride && client.alive && !!inCar?.shut || !!(o.ride && rides[o.ride - 1]?.hides?.(o.seat)); if (beside || v.tucked) { v.group.visible = !beside; v.tucked = beside; } if (o.ride && rides[o.ride - 1]?.c) v.sit(o, rides[o.ride - 1], camera.position, dt); else if (o.air) { if (o.air === 3 && !v.hang && v.fly) sound.canopy(o.x, o.y, o.z); v.aloft(o, dt, world.map, camera.position, null, plane); } else if (!Q.off.soldiers) { ball.center.set(o.x, o.y + 1, o.z); const local = pair?.guest.alive && o.id === pair.guest.id && !pair.guest.s.ride && !pair.guest.s.air;
      const guestSees = pair?.guest.alive && guestSight.intersectsSphere(ball);
      const hostSees = sight.intersectsSphere(ball);
      const closer = local || guestSees && (!hostSees ||
        ball.center.distanceToSquared(pair.camera.position) * zoomed ** 2 < ball.center.distanceToSquared(camera.position) * pair.zoom ** 2);
      const eye = closer ? pair.camera.position : camera.position;
      const step = v.due(o, dt, eye, local || guestSees || hostSees, closer ? pair.zoom : zoomed, pace.busy);
      if (step) v.update(local ? pair.guest.s : o, step, world.map, eye, local ? pair.guest.offset : undefined); } if (o.air !== 3) v.hang = null; bodies.push(o);
    const n = v.shots === undefined ? 0 : (o.shots - v.shots) & 255; v.shots = o.shots;
    if (n && n<4 && client.team && o.team===client.team && !$('#drop').hidden) again.activityAt(o,true);
    if (n && n < 4 && o.weapon === TOOL && CLASSES[o.kit].tool === REPAIRS && !fight.secret?.(o.id)) fight.mend(world.map, Object.assign({}, o, { side: 0.6, eye: o.crouch ? 1.12 : 1.58 }), false);
    if (n && n < 4 && gunOf(o)) fight.shot(bulletOf(world.map, Object.assign({}, o, { side: 0.6, eye: o.prone ? PRONE.eye : o.crouch ? 1.12 : 1.58, heat: 30 }), o.shots, true), v, false, o.id);
    if ((o.act === ID.land) !== !!v.lands) { v.lands = o.act === ID.land; if (v.lands) sound.landed(o.x, o.y, o.z); }
    if (helps(o)) kneeling.push(o); bareheaded(v, o, o.alive !== false); v.helped = tended(o); o.down = isDown(o); if (o.down && !o.dead && (!client.team || o.team === client.team) && toFallen(o, s.x, s.z) < REACH) client.nearDown = true; }
  const posed = timing ? performance.now() : 0;
  if (s.air !== 3 || !client.alive) mine.hang = null; was.air = client.alive ? s.air : 0; chutes.update([mine, ...others.values()].filter((v) => v.hang).map((v) => v.hang), dt, (x, z) => Math.max(floorAt(world.map, x, z, 1e4, heightAt(world.map, x, z)), waterAt(world.map, x, z) ?? -1e9)); once('lamp', client.alive && s.air === 1 ? P.green : null, (g) => { if (g !== null && g !== undefined) sound.buzzer(g); });
  world.ruins.update(dt, camera); if (world.ruins.jolt) { shake = Math.max(shake, Math.min(1.1, shake + world.ruins.jolt)); world.ruins.jolt = 0; }
  world.burn(world.map.fire, client.net.serverTick() / TICK_RATE, dt, camera.position); glints(bodies.filter((b) => b !== s)); packs.update(client.packs, dt, camera.position, useful); const zoom = 0.6 / Math.tan(camera.fov * Math.PI / 360); sentries.update(client.sentries, dt, camera.position, { zoom, ours: ourSentry, fight, sound, hidden: (q) => !!fight.secret?.(q.by) }); depots.update(world.map, dt, camera.position, fight, client.depotHealth); camp.update(world.map, dt, camera.position); lamps.update(dt, camera.position, sound); posts.update(world.map.guns, dt, camera.position, { zoom, own: client.alive && s.man ? { man: s.man, yaw: input.yaw, pitch: input.pitch } : null, team: client.team, fight, hidden: (g) => !!fight.secret && g.team !== client.team }); charges.aim(client.alive && !s.dead && s.hp > 0 && !s.man && !s.ride && !s.air && s.weapon === CHARGE && !s.next && CLASSES[s.kit].gadget > 1 && carried(s, CLASSES[s.kit].gadget) > 0 ? chargeOf(world.map, s, CLASSES[s.kit].gadget) : null, cars, world.map.cars); charges.update(client.charges, cars, dt, camera.position, { own: client.id, ours: ourSentry, sound, hidden: (q) => !!fight.secret?.(q.owner) }); mender.update(client.alive && s.weapon === TOOL ? client.mends : null, world.map, rides, dt); refill(s, client.offset); fight.update(dt, world.map, bodies.filter((b) => b.air !== 1), camera.position);
  for (const [id, v] of others) if (!here.has(id)) { v.dispose(); others.delete(id); }
  const field = soloTesting && (tests?.field() ?? true);
  const matchHud = field ? null : client.battle;
  mine.wear(swapped ? 3 - (client.team || 1) : client.team, s.kit); bareheaded(mine, s, client.alive); helmets.update(dt); world.raise(matchHud, client.team, dt);
  if (!$('#drop').hidden) { again.battle(client.battle, client.team); again.people(client.waits ? null : s, bodies.filter((b) => b !== s && (!client.team || b.team === client.team)), client.team, client.squad); again.plane(P); once('fly', P.green ? 'Jump from the plane now' : `Jump from the plane, in ${Math.max(1, Math.ceil(P.wait))} s`, (t) => { $('#jump').textContent = t; }); $('#jump').disabled = s.air > 0 && !s.dead; squadList.update(client.battle && client.team ? client.squad : null, client.id, nameOf, kitOf, selection?.mate, selectMate, client.team);
    updateSpawn(); kitPicker.update(client.kit, client.waits || s.dead ? -1 : s.kit, CLASSES.map((c, k) => client.squad?.mates.filter((m) => kitOf(m.id) === k).length || 0));
    once('dropSide', client.battle && client.team ? `You fight for the ${SIDES[client.team]}. ` : '', (t) => { $('#dropSide').textContent = t; });
    once('dropText', client.battle ? 'Select a base, held flag or squadmate, then confirm your spawn. ' : 'Choose where you want to land. ', (t) => { $('#dropText').textContent = t; });
    once('dropping', wish ? 'Dropping in…' : client.waits || s.dead ? 'Choose where to drop in' : s.hp === 0 ? 'You are down' : 'Drop in somewhere else', (t) => { $('#dropTitle').textContent = t; }); once('home', client.waits, (w) => { spawnButton.hidden = false; $('#drop .close').hidden = w; $('#drop .nokeys').hidden = w; }); }
  awards.tick(now, client.statistics?.players.get(client.id), sound, !!client.battle?.winner || !!finalReport);
  board(now);
  const actors = timing ? performance.now() : 0;
  const tactical = !$('#drop').hidden;
  if (tactical) positionOverhead();
  world.update(tactical ? overhead : camera, foe || s, time, bodies.filter((b) => !b.ride && !b.air), client.net.serverTick() / TICK_RATE);
  const prepared = timing ? performance.now() : 0;
  chip.begin();
  if (pair) pair.hud.hidden = tactical || !!sheet() || !!finalReport;
  if (tactical) drawOverhead();
  else if (pair) pair.draw(renderer, world, camera, dt, fight, deathcam, sighted, scoped, sway, mine, others.get(pair.guest.id));
  else world.render(renderer, camera);
  chip.end();
  if ((tactical || client.alive || pair && client.waits && client.map) && !over()) document.body.classList.remove('loading');
  if (timing) {
    phases[0] = simulated - begin;
    phases[1] = stepped - simulated;
    phases[2] = posed - stepped;
    phases[3] = actors - posed;
    phases[4] = prepared - actors;
    phases[5] = performance.now() - prepared;
  }
  pair?.updateMap(dt);
  small.update({ s, yaw: input.yaw, others: bodies.filter((o) => o !== s), b: matchHud, team: client.team, squad: client.squad, cars, sentries: [...client.sentries.filter(ourSentry), ...(world.map.guns || []).filter((g) => g.hp > 0 && client.team > 0 && g.team === client.team)], charges: charges.marks(ourSentry), shown: client.alive && !tactical && !deathcam.watching, dt });
  radio.watch(matchHud, client.team); if (world.map.guns && client.team && client.battle && !client.battle.winner) {   // (our home base: what it says is worked out here, from the guns and tanks everyone is told of)
    const side = sideOf(world.map), ours = depotsOf(world.map).filter((d) => side(d.base) === client.team).sort((a, b) => a.kind - b.kind); for (const [text, good, spoken] of radio.home(world.map.guns.filter((g) => g.team === client.team), ours.map(stock))) { hudBattle.tell(text, good ? 'us' : 'them'); if (!spoken) sound.radio(good ? 'yes' : 'no'); }
  }
  radio.update();
  hudBattle.update(matchHud, client.team, s, bodies.filter((b) => b !== s), camera, (x, z) => heightAt(world.map, x, z), dt, client.squad, sighted || scoped); hudSquad.answers(client.alive && client.squad ? input.talk.pick : -1); hudSquad.update((matchHud || client.squad?.mates.some(m => m.id !== client.id)) && client.team ? client.squad : null, client.id, nameOf, input.cap('talk', 'the flag button'), kitOf, client.team); sound.under = room.in; if (!Q.off.sound) sound.update(world, camera, deathcam.at && foe ? deathcam.at.yaw : input.yaw, time, dt); sound.motors(rides, s.ride - 1, dt); sound.blaze(world.wild.near, dt); sound.aloft(plane, client.alive && s.air === 1 ? 1 + clamp(-s.oz / 6, 0, 1.4) : 0, client.alive && s.air > 1 ? clamp((s.air === 2 ? mine.down : mine.down * 1.6) / 72 || 0, 0, 1) : 0, client.alive && s.air === 3, dt);
  if (tabNow === 'graphics' && !$('#menu').hidden) { const h = world.air.w.hour; $('#time').textContent = clock(h); if ($('#hour').disabled || fixed.hour === null) $('#hour').value = h; }
  for (const [id, b] of buttons) b.classList.toggle('now', id === s.act);
  input.adsAmount = aim; input.opt.adsLook = crewed(s) ? slowing(s.weapon === HATCH ? 38 : inTank(s) ? 15 : 17) : scoped ? { mouse: 0.86, pad: 0.86, touch: 0.86 } : slowing(sighted ? sights.fov : scopeOf(s).zoom[0], scopeOf(s).look); hud(s); const spot = scoped ? spotted(world.map, s) : null; hudAir.update(s, { P, up: s.air > 1 ? above(world.map, s) : 0, down: s.air ? -s.vy : 0, scoped, seen: spot && Math.hypot(spot.x - s.x, spot.y - s.y, spot.z - s.z), danger: fight.strikes.danger(s.x, s.z), mode: input.mode, keys: { use: input.cap('use', 'Use'), jump: input.cap('jump', 'The up arrow'), fire: input.cap('fire', 'Fire'), aim: input.cap('aim', 'Aim'), next: input.mode === 'pad' ? '↑ ↓' : input.cap('reload', 'The round arrow'), calls: SLOTS.map((q) => (input.mode === 'kbm' ? input.cap(q.act) : '')) } }); hudHeli.update(s, client.alive && !s.dead && inCar?.kind === 1 ? inCar.c : null, world.map, onScreen, flown(s), input.cap('use'), dt); { const c = client.alive && !s.dead && inCar?.kind & 1 ? inCar.c : null; hudHigh.update(c ? Math.max(0, clear(world.map, c)) : null, c?.vy || 0, dt, { top: c?.kind === LIFTS ? LIFTER.high : HELI.high, jump: CHUTE, light: SAFE }); } hudLift.update(s, client.alive && !s.dead && inCar?.kind === LIFTS ? inCar.c : null, flown(s), { use: input.cap('use'), ramp: input.cap('gadget') }); hudTank.update(s, client.alive && !s.dead && inCar?.kind === TANKS ? inCar.c : null, { map: world.map, to: onScreen, bases: client.battle?.bases, team: client.team, sighted: !!inCar?.shut, range: gunner.range, dt, key: input.cap('grenade'), loaded: () => sound.breech() }); const gun = s.ride ? null : gunOf(s); hudFight.update(s, { grenades: fight.nades, night: world.nightNow, gun, sighted, scope: scopeOf(s).reticle && aim > 0.6 && s.aim ? scopeOf(s) : null, fov: scopeOf(s).zoom[sights.step] ?? 46, trail: sights, breath: sway.left, holds: sway.held, tips: scopeOf(s).breath && sighted ? (input.mode === 'touch' ? 'Tap the rifle: closer' : `${input.cap('sprint')} holds your breath · ${input.cap('next')} zoom`) : '', gap: gun ? Math.tan(spreadOf(gun, s, !!(s.aim && s.buttons & BTN.AIM))) * innerHeight / 2 / Math.tan(camera.fov * Math.PI / 360) + 5 : 0, yaw: input.yaw, blood: client.blood, helped: client.helped, helping: s.hp > 0, dead: s.dead, hold: input.cap('use', 'the button'), dt });
  const M = reloads(s.act) ? CLIPS[s.act - 1].marks : null; const pumps = !M && mine?.shot, N = pumps ? CLIPS[pumps.id - 1].marks : M, cue = N && Object.entries(CUES).find(([n]) => N[n] !== undefined && (pumps ? pumps.t : secondsIn(s)) > N[n]); once('reload', cue ? s.act + cue[0] : '', () => { if (cue) sound.click(cue[1]); }); once('dry', !!gun && !s[MAG[s.weapon]] && !s[SPARE[s.weapon]] && !!(s.buttons & BTN.FIRE), (v) => { if (v) sound.click('dry'); }); once('drawn', DRAW.includes(s.act) ? s.act : 0, (v) => { if (v) sound.draw(); }); once('landed', s.act === ID.land, (v) => { if (v) sound.landed(s.x, s.y, s.z); });
  pace.gpu = chip.ms; if (!document.hidden && !Q.sharp && pace.frame(raw)) size(); if (choice.ready === 'auto' && joined && !document.hidden && auto.frame(raw, pace.scale, pace.busy)) { choice.level = auto.level; useGraphics(); keepGraphics(); }
  frames++; if (now - fpsAt > 500) { fps = Math.round(frames * 1000 / (now - fpsAt)); frames = 0; fpsAt = now; const c = CLIPS[(s.act || mine.low.id) - 1]; $('#hud').textContent = `${fps} fps   ${Math.round(client.net.rtt)} ms   ${client.last?.players.size || 1} here\n${world.map.meta.name}   ${c ? c.name.replaceAll('_', ' ') : ''}\n${version}${sound.trouble ? `\n${sound.trouble}` : ''}`; }
}
device();
export const G = { indoors: cutAway, get assets() { return assets; }, swap: () => (swapped = !swapped), get packs() { return packs; }, weather: (kind) => fix({ kind }), hour: (hour) => fix({ hour }), night: false, get lamps() { return lamps; }, phases, get pair() { return pair; }, client, input, renderer, camera, get world() { return world; }, get mine() { return mine; }, others, seen, sound, get fight() { return fight; }, get helmets() { return helmets; }, deathcam, small, sights, sway, get free() { return input.free; }, set free(v) { input.free = v; }, do: (c) => { input.orders.cmd = c; }, crouch: (v) => { input.orders.crouch = v; }, fps: () => fps, stairAt, pace, chip, choice, Q, get log() { return log; }, get version() { return version; } }; window.G3 = G;
requestAnimationFrame(frame);
