import { LastResort } from './last-resort.js';
import { MatchMusic, matchCue } from './score.js';
import { sendSquad, fieldLabel } from './teamwork.js';
import { controllers, localMode, guestName, splitButton } from './local-seats.js';
import { LocalPair } from './local-pair.js';
import { results } from './results.js';
import { AwardFeed } from './awards.js';
// The game page: the third-person camera, the HUD, the menu and the panels round the match (net.js), the scene (render/)
// and the controls (controls.js, touch.js).
import * as THREE from 'three';
import { commanderPanel } from './commander.js';
import { AUTO_TIME } from '/shared/commander.js';
import { Focus, footOf, hintsOn, showFoot } from './focus.js';
import { reloadForUpdate } from '/fieldkit/client/pwa.js';
import { Controls, SLOTS, helpFor, holding } from './controls.js';
import { controlsScreen } from './controls-screen.js';
import { helpAim } from './aimhelp.js';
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
import { viewOf } from './render/views.js';
import { kindOf } from '/shared/vehicles.js';
import { CarView, loadCar } from './render/car.js';
import { HeliView, loadHeli } from './render/heli.js';
import { HeliHud } from './helihud.js';
import { TankView, loadTank } from './render/tank.js';
import { BoatView, loadBoat } from './render/boat.js';
import { AmphibView, loadAmphib } from './render/amphib.js';
import { ShipView, loadShip, ownerOf } from './render/ship.js';
import { homeAt } from '/shared/ships.js';
import { guestRide } from './local-ride.js';
import { vehicleCamera } from './vehicle-camera.js';
import { newSail, skyCamera } from './sky-camera.js';
import { TankHud } from './tankhud.js';
import { TransportView, loadTransport } from './render/transport.js';
import { RopeView } from './render/ropes.js';
import { HookHint } from './hook-hint.js';
import { Breath, dry, sunk, waterSide } from './swim-view.js';
import { HookMark, HookView } from './render/hook.js';
import { LiftHud } from './lifthud.js';
import { HeightMeter } from './height.js';
import { CHUTE, KIND as LIFTS, LIFTER, ROPE, SAFE, STEP, seated, under as ropeGap } from '/shared/transport.js';
import { CANNON, HATCH, KIND as TANKS, ahead as rolls, aimsAt, mans } from '/shared/tank.js';
import { KIND as BOATS, TWIN } from '/shared/boat.js';
import { KIND as WADERS, WELL } from '/shared/amphib.js';
import { HELI, NOSE, ahead, clear } from '/shared/heli.js';
import { carHit, byShut, heading, seatFor, seatsOf, tyre } from '/shared/car.js';
import { houseHit, indoors, toWorld, topAt as floorAt } from '/shared/houses.js';
import { PRONE } from '/shared/prone.js';
import { wrapAngle } from '/fieldkit/core/math.js';
import { decodeMap, heightAt, waterAt } from '/shared/terrain.js';
import { CLIMBS, DIVES, FLOATS, RISES, UNDER, inClip } from '/shared/swim.js';
import { treeAt } from '/shared/trees.js';
import { FightHud } from './fighthud.js';
import { BattleHud, whose } from './battlehud.js';
import { SquadHud, SquadList } from './squadhud.js';
import { SidePicker } from './sides.js';
import { FIELD_MESSAGES, SAYS, firstChoice, whyNot } from '/shared/squad.js';
import { assignment } from './rounds.js';
import { SIDES, WHY, facing, drops, flagName, homeless, toFace } from '/shared/battle.js';
import { Fight } from './render/fight.js';
import { BLASTS, BOOM } from '/shared/blast.js';
import { GUNS, LOBS, MAG, SPARE, gunIn, gunOf, secondsIn, spreadOf } from '/shared/weapons.js';
import { Sway, scopeOf, slowing, recoilState, kickView, settleView } from './scope.js';
import { CLASSES, GADGETS, carries, helpTime } from '/shared/classes.js';
import { KitPicker } from './kits.js';
import { bulletOf } from '/shared/bullets.js';
import { EV } from '/shared/protocol.js';
import { Physics, loadPhysics, physicsReady } from '/shared/physics.js';
import { BTN, CMD, LIE, REACH, TICK_RATE, toFallen, armed, groundAt, isDown, sits, stairAt, windowFor } from '/shared/sim.js';
import { BREAK, IN, RUN_IN } from '/shared/windows.js';
import { CLIPS, DOWNED, DRAW, ID, THIGH_DRAW, counts, reloads, sticks } from '/shared/clips.js';
import { MapView } from './mapview.js';
import { Steps, keyOf } from './spawns.js';
import { Minimap } from './minimap.js';
import { AirHud } from './airhud.js';
import { DEATHCAM, DeathCam } from './deathcam.js';
import { PlaneView, makeJet } from './render/plane.js';
import { flareGun, glasses } from './render/tools.js';
import { PackView } from './render/packs.js';
import { Mender, SentryView } from './render/sentry.js';
import { AT, REPAIRS, pieceBox, standing } from '/shared/repair.js';
import { DepotView } from './render/depots.js';
import { Lamps } from './render/lamps.js';
import { switchAt } from '/shared/lights.js';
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
import { Part } from './render/part.js';
import { warm } from './render/warm.js';
import { Auto, Q, choose, readChoice } from './render/quality.js';
import { LagLog } from './laglog.js';
import { Chutes } from './render/chute.js';
import { SHOVE, planeAt, planesOf, soonest } from '/shared/plane.js';
import { aboardOf } from '/shared/sky.js';
import { above } from '/shared/sky.js';
import { RECON, spotted } from '/shared/strike.js';
import { Sound } from './sound.js';
import { Radio } from './radio.js';
import { FIGURES, WAR, soundRows, warLevel } from './settings-screen.js';
import { KINDS } from '/shared/weather.js';
import { moorings } from '/shared/works.js';

const sway = new Sway(), sights = { step: 0, fov: 0, all: false, of: null, x: 0, y: 0, yaw: 0, pitch: 0 };   // (the sight he looks through: which zoom, the degrees seen just now, x and y: how far the glass trails behind the eye. all: every gun's, only to try, from the testing list)
const mobile = mobileProfile(navigator, matchMedia('(pointer: coarse)').matches);
// Mobile comparison run. Keep server state and the animated fall path identical.
const physicalFalls = !mobile || new URLSearchParams(location.search).get('rapier') === '1';
// Keep a same-build comparison available on phones without changing desktop contexts.
const antialias = !mobile || new URLSearchParams(location.search).get('msaa') === '1';
const $ = (s) => document.querySelector(s), canvas = $('#view'), renderer = makeRenderer(canvas, { antialias }), camera = new THREE.PerspectiveCamera(62, 1, 0.1, 6000);
const hooked = new HookHint(), breath = new Breath(document.body), rides = []; let ships = null, plane = null, wings = [], chutes = null, lines = null, hooks = null, packs = null, sentries = null, posts = null, depots = null, camp = null, lamps = null, charges = null, mender = null, helmets = null, fight = null, world = null, assets = null, mine = null, pendingMap = null, joined = false; const others = new Map(), seen = new Set();
const music = new MatchMusic();
const sound = new Sound(), heard = sound.rec.load(), radio = new Radio((id) => (sound.speaks ? sound.spoken.has(id) : 0), (id, k, said) => sound.speak(id, k, said)); const say = (t) => { $('#say').hidden = !t; if (t) $('#say').textContent = t; };

const soloTesting = new URLSearchParams(location.search).has('testing');
const launchTest = soloTesting && (new URLSearchParams(location.search).get('preview') === 'last-resort'
  ? { what: 'lastResort' } : JSON.parse(sessionStorage.getItem('game03.launchTest') || 'null'));
if (soloTesting) sessionStorage.removeItem('game03.launchTest');
let tests = null, version = '';
const forTests = fetch('/api/version').then(r => r.json()).then(v => {
  version = v.version;
  if (v.testing) {
    G.testing = true;
    watchLag();
    import('./testing.js').then(m => m.testing(client, input, G, radio, soloTesting, launchTest, () => openTab('testing'), resort)).then(f => {
      if (!f) return;
      tests = f;
      f.tab(pane('testing'), () => menu(false));
      $('#menu .tabs').append(testTab);
      device();
      if (tabNow === 'sound') openTab('sound');
    });
  }
  return !!v.testing;
}).catch(() => false);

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
  if (!assets.boat && (map.meta.sea || moorings(map).length || await forTests)) [assets.boat, assets.amphib] = await Promise.all([loadBoat(renderer, assets.lod0), loadAmphib(renderer, assets.lod0)]);   // (only where there may be any: they are the largest of all vehicles)
  if (!assets.ship && map.meta.ships) assets.ship = await loadShip(renderer);
  if (!world) { world = new World(map, mobile ? { compact: true, cloudTile: 48, shadow: 512, reach: 22 } : undefined); world.soldierView = s => s.id === client.id ? mine : others.get(s.id); world.addTrees(assets.trees, antialias); world.front.level = soloTesting ? 0 : warLevel(); fight = new Fight(world, sound); fight.model = assets.weapons[4].scene; fight.can = assets.goods.smoke.scene; wings = [0, 1].map(() => new PlaneView(world.scene, assets)); plane = wings[0]; chutes = new Chutes(world.scene, assets.chutes); lines = new RopeView(world, assets.lift.ropes); hooks = new HookView(world, assets.hook, lines, sound); world.hookMark = new HookMark(world.scene); packs = new PackView(world.scene, assets); sentries = new SentryView(world.scene, assets.guns); posts = new EmplacementView(world.scene, assets.guns); depots = new DepotView(world.scene); camp = new BaseView(world.scene); world.lamplight = lamps = new Lamps(world.scene); charges = new ChargeView(world.scene, assets.tools); mender = new Mender(world.scene); packs.arrives = (kind, slot) => { if (kind === MEDPACK) return hudFight.fed(true); sound.click('pick'); if (slot === client.s.weapon) hudFight.fed(false); const { b } = cells.get(slot); b.classList.remove('fed'); void b.offsetWidth; b.classList.add('fed'); }; helmets = new Helmets(world, assets, sound); world.sound = sound; assets.splash = (...a) => world.spray.splash(...a); assets.step = (...a) => world.step(...a); assets.rustle = (o, knee) => { const y = heightAt(world.map, o.x, o.z); if (knee) sound.step(o.x, o.z, 3, world.under(o.x, o.z), y); sound.rustle(o.x, y + 0.4, o.z, knee); }; world.front.on = world.life.on = (...a) => sound.happen(...a); world.onStep = (x, z, speed, on, s, y) => sound.step(x, z, speed, on, y ?? heightAt(world.map, x, z)); fight.blasts.lamp = plane.lamp; useGraphics(); } else { world.setMap(map); for (const o of others.values()) o.dispose(); others.clear(); chutes.clear(); helmets.clear(); sentries.clear(); }
  world.air.match = client.commander;
  camp.open(map); if (assets.ship) ships ??= new ShipView(world.scene, assets.ship); ships?.update(map, 0, camera.position); if (!client.built) lamps.set(map);   // (or it follows with the houses, onHouses)
  small.open(map); physics(map); mine ??= new SoldierView(assets, world.people); mine.lastY = null; input.orders.reset(); getReady(); client.ready(hash, map); setTimeout(() => sound.spoken.load(), 1000); input.yaw = 0; input.pitch = 0; if (client.waits) { say(''); if (!pair) dropMap(true); }
}
// one of everything, drawn once before anyone sees it. Kept, but out of the scene: its shaders go when the last one using them does
const nozzle = new THREE.Vector3(); let spare = null, manned = false, floated = null, swapped = false;
const boatOnce = () => { floated = new BoatView(assets.boat, world); const w = new AmphibView(assets.amphib, world); w.lid.visible = true; return [floated.group, floated.wreck.group, floated.wake.mesh, w.group, w.wreck.group]; };
function wetReady() { const all = boatOnce(); world.scene.add(...all); warm(renderer, world.scene, camera, () => world.render(renderer, camera)); world.scene.remove(...all); }   // (a map with a sea after one without)
function getReady() {
  if (spare) { if (assets.boat && !floated) wetReady(); else if (ships && !manned) warm(renderer, world.scene, camera, () => world.render(renderer, camera)); manned ||= !!ships; return; } manned = !!ships; const S = world.scene, people = [[1, 0], ...CLASSES.map((_, k) => [2, k])].map(([team, kit]) => { const v = new SoldierView(assets, S); v.wear(team, kit); v.strap(1); return v; }), car = new CarView(assets.car, world), heli = new HeliView(assets.heli, world), tank = new TankView(assets.tank, world), lifter = new TransportView(assets.lift, world), all = [...people.map((v) => v.group), car.group, car.wreck.group, heli.group, heli.wreck.group, tank.group, tank.wreck.group, lifter.group, ...(assets.boat ? boatOnce() : []), glasses(), flareGun(), makeJet()]; helmets.show(true); world.raise({ flags: [{ x: 0, z: 0, owner: 0, hold: 0 }] }, 1, 0); S.add(...all); plane.group.updateMatrixWorld(true);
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
  onMap: (hash) => { $('#matchName').textContent = client.match || ''; tests?.again(); pendingMap = assets ? useMap(hash).catch(mapError) : hash; },
  onKick: (why) => { joined = false; client.waits = false; $('#drop').hidden = true; delete document.body.dataset.sheet; input.enabled = false; document.exitPointerLock?.(); playing(false); if (why === 'out of date' && reloadForUpdate({ key: 'game03.update' })) { loading('The game was updated. Loading the new version…'); document.body.classList.add('loading'); return; } ended(why === 'out of date' ? 'The game was updated, but the new version isn’t here yet. Trying again in a moment.' : why === 'server full' ? 'This match is full. Pick another one, or try again in a while.' : why === 'match over' ? 'This match is over: everyone had left it. Pick another one in the menu.' : why); },
  onShot: (b, s) => { if (b.sentry) return; if (b.setOff) { sound.click(ready(client.map, s) ? 'zoom' : 'dry'); return; } if (b.charge) { sound.stick(b.x, b.y, b.z, true); charges?.let(b); return; } if (b.mend) { fight?.mend(world.map, s, true, mine?.nozzle(nozzle)); return; } if (b.pack) { sound.click('in'); return; } if (b.flare) { fight?.strikes.flare(b, client.team, client.battle?.bases[client.team - 1]); return; } if (b.nade) { fight?.nade(b, true, client.id); return; } if (b.base) { fight?.shot(b, posts.one(b.base - 1), true, client.id); kick(GUNS[b.gun]); shake = Math.min(1.2, shake + (b.gun === 17 ? 0.9 : 0.12)); return; } fight?.shot(b, mine, true, client.id); kick(gunOf(s)); }, onEvent: happened,
  onStatus: (s) => { if (!joined) return; say(s === 'open' ? '' : 'Connection lost. Reconnecting…'); if (!world) loading(s !== 'reconnecting' ? 'Connecting to the match…' : 'The server can’t be reached. Trying again…'); },
});
const input = new Controls(canvas, client.s, (what, arg) => ({ map: () => dropMap($('#drop').hidden), weather: () => quick('graphics', '#sky'), graphics: () => quick('graphics', '#graphics'), help: () => help($('#keys').hidden), lost: () => { say('The gamepad is gone. Mouse and keyboard work.'); setTimeout(() => say(''), 5000); if (joined && !sheet()) menu(true); }, order: () => !sheet() && sendSquad(client, input, arg), zoom: () => zoomTo(arg), gadget: () => { const { s } = client, g = CLASSES[s.kit].gadget, why = g > 1 ? noMore(g) : s.wait ? `The next sentry gun in ${Math.ceil(s.wait / TICK_RATE)} s` : sentryOf(world.map, s) ? '' : 'No room for the sentry gun here'; if (why) { sentryWhy = why; noRoom = performance.now() + 1600; } sound.click(why ? 'dry' : 'in'); }, test: () => { if (!sheet() && client.alive) tests?.(); } })[what]?.());
const splitMode = new URLSearchParams(location.search).get('split');
let pair = !mobile && !soloTesting && ['pads', 'keyboard'].includes(splitMode)
  ? new LocalPair(client, input, camera, splitMode === 'pads', hanging) : null;
helpAim(input, client, { fov: () => camera.fov, smokes: hanging });
// the smoke that hangs, as shared/smoke.js asks for it, with its age counted from tick 0
function hanging() { return (fight?.screens || []).map((q) => ({ at: -q.t * TICK_RATE, clouds: q.clouds })); }
if (pair) document.body.classList.add('local-pair');

const soldierAssets = loadSoldierAssets(renderer, !!mobile);
const bothKinds = (a) => Promise.all([loadCar(renderer, a.lod0), loadHeli(renderer, a.lod0), loadTank(renderer, a.lod0), loadTransport(renderer, a.lod0)]), vehicles = mobile ? soldierAssets.then(bothKinds) : null;
Promise.all([soldierAssets, loadTrees(renderer), loadRock(renderer, !!mobile), loadFilms(renderer), vehicles, loadHouses(renderer, !!mobile), loadGuns(renderer, !!mobile)]).then(async ([a, trees, , , car, , guns]) => {
  a.trees = trees; a.guns = guns;
  [a.car, a.heli, a.tank, a.lift] = car ?? await bothKinds(a);
  await Promise.race([heard, new Promise((r) => setTimeout(r, 8000))]); assets = a; if (pendingMap && typeof pendingMap === 'string') pendingMap = useMap(pendingMap).catch(mapError);
  if (physicalFalls) loadPhysics().then(() => { if (world) physics(world.map); }).catch((e) => console.error('no physics: soldiers fall by the clip instead', e));
  cells.get(2).pic.replaceChildren(weaponIcon(renderer, a.weapons[2].scene)); a.tubes = Object.fromEntries(Object.entries(a.launchers).map(([k, w]) => [k, weaponIcon(renderer, w.scene)])); a.arms.forEach((w, k) => { if (CLASSES[k].gun.scope.through && w.whole) hudFight.frame(eyepiece(renderer, w.whole)); w.whole = null; }); a.pics = a.arms.map((w) => weaponIcon(renderer, w.scene)); cells.get(1).pic.replaceChildren(a.pics[client.s.kit]); const g = weaponIcon(renderer, a.weapons[4].scene, 40, 40); cells.get('grenade').pic.replaceChildren(g); cells.get('smoke').pic.replaceChildren(weaponIcon(renderer, a.goods.smoke.scene, 40, 40)); fingers.all.grenade.replaceChildren(weaponIcon(renderer, a.weapons[4].scene, 40, 40)); enter(); },
  ).catch(e => {
    console.error(e);
    ended('The game could not be loaded. Go back to the menu and try again.');
  });
// ---- where to drop in: chosen first of all, and with M while playing ----
const resort = new LastResort();
const hudBattle = new BattleHud($('#battle'), $('#board .halves')), hudSquad = new SquadHud($('#battle'), (text, secs) => hudBattle.say(text, 'mate', secs)), teamOf = (id) => names()?.get(id)?.team || 0; hudSquad.flagOf = (i) => flagName(client.battle, i);
const inTank = (s) => { const c = s.ride && client.map?.cars?.[s.ride - 1]; return c?.kind === TANKS || c?.kind === BOATS ? c : null; }, mainGun = (s) => s.weapon === CANNON || s.weapon === TWIN;   // crewed: he aims a gun of the vehicle he sits in
const hudHeli = new HeliHud($('#heli')), hudTank = new TankHud($('#tank')), hudLift = new LiftHud($('#lift')), hudHigh = new HeightMeter($('#high')), crewed = (s) => s.ride > 0 && (s.weapon === NOSE || s.weapon === HATCH || (mainGun(s) && !!inTank(s) && mans(inTank(s), s))), hudFight = new FightHud($('#fight')), names = () => client.last?.players, nameOf = (id) => names()?.get(id)?.name || 'Someone'; let hurtAt = -1e9, wish = null, wishAt = 0, diedAt = 0;
const hudAir = new AirHud($('#aloft')), small = new Minimap($('#battle'));
if (pair) pair.maps(small);
$('#addGuest').onclick = () => {
  const mode = localMode(controllers());
  if (mobile || soloTesting || !joined) return;
  if (pair) {
    pair.stop();
    pair = null;
    document.body.classList.remove('local-pair');
    history.replaceState(null, '', location.pathname + (chosen ? `?match=${encodeURIComponent(chosen)}` : ''));
    size();
    if (client.waits || client.s.dead) dropMap(true);
    else menu(false);
    return;
  }
  if (!mode) return;
  pair = new LocalPair(client, input, camera, mode === 'pads', hanging);
  pair.maps(small);
  document.body.classList.add('local-pair');
  pair.guest.connect(guestName(client.net.name), level, playMode, client.net.match);
  size();
  menu(false);
};
// suggested: he hasn't chosen himself yet, so the best place is chosen for him (firstChoice). held: a mate he chose though one can't drop in there yet: it stays, and he waits for him
let selection = null, suggested = true, held = false, movedAt = 0;
const again = new MapView($('#drop'), (p) => { if (keyOf(p) !== keyOf(selection)) sound.click('pick'); selectSpawn(p); }, () => spawnButton.click()), steps = new Steps();
const spawnButton = $('#home');
$('#drop').append($('#drop .pair'));

function selectSpawn(point) {
  selection = point;
  suggested = false;
  held = !!spawnReason();
  again.put(again.mark, null);
  updateSpawn();
}
function selectMate(id) {
  selectSpawn({ mate:id });
}
// The squad comes first: a mate one can join is chosen as soon as there is one, and stays chosen as long as he can be joined, so that it doesn't jump
// about. What the player chose himself stays; if that is lost (the flag falls, the mate is shot at), a place is chosen for him again
function suggest() {
  const b = client.battle, own = client.team && b?.bases[client.team - 1]; if (wish || !own) return; const lost = selection && spawnReason();
  if (!lost) held = false; else if (!suggested && !(held && client.squad?.mates.some((m) => m.id === selection.mate))) suggested = true;
  if (!suggested || (selection && !lost && selection.mate)) return;
  const to = firstChoice(client.squad, [...(names()?.values() || [])], client.team, drops(b, client.team, client.squad?.first), client.waits ? own : client.s) || (homeless(b, client.team) ? { plane: true } : null);   // (without a base there is always the plane)
  if (keyOf(to) !== keyOf(selection)) { if (selection) movedAt = performance.now(); selection = to; }
}
function spawnReason() {
  if (!selection) return 'Select a spawn point';
  if (selection.plane) return homeless(client.battle, client.team) ? '' : 'Location unavailable';
  if (selection.mate) {
    return whyNot(client.squad, selection.mate);
  } else if (client.battle && !drops(client.battle,client.team,client.squad?.first).some(p => p.x === selection.x && p.z === selection.z)) {
    return 'Location unavailable';
  }
  return '';
}
function updateSpawn() {
  suggest();
  const reason = spawnReason();
  again.select(selection);
  let title = 'selected location';
  if (selection?.mate) title = nameOf(selection.mate);
  else if (selection?.base) title = homeAt(world.map, selection) === selection ? 'base' : 'the ship';
  else if (selection?.plane) title = 'the plane';
  else if (selection && client.battle) {
    const i = client.battle.flags.findIndex(f => f.x===selection.x && f.z===selection.z);
    if (i>=0) title = client.battle.flags[i].hq ? 'the attacked base' : 'flag '+flagName(client.battle, i);
  }
  const label = reason || (selection.plane ? 'Spawn in the plane' : 'Spawn at '+title);
  if (spawnButton.textContent !== label) spawnButton.textContent = label;
  spawnButton.disabled = !!reason;
}
spawnButton.onclick = () => {
  if (!spawnReason() && performance.now() - movedAt > 300) land(selection);   // (just after another place was chosen for him he may have meant the one before)
};
$('#jump').onclick = () => land({ plane:true });
// our side's squads, beside that map. The server decides; asked for says which one we wait to hear about
const squadList = new SquadList((k) => { sound.click('pick'); client.joinSquad(k); }); const side = document.createElement('div'); side.className = 'side'; $('#drop').append(side);
// the class he wants, beside the squads: kept for next time, and told to the server with each drop (net.js)
const kitPicker = new KitPicker((k) => { sound.click('pick'); music.selectKit(); client.kit = k; localStorage.setItem('game03.kit', String(k)); }), kitOf = (id) => names()?.get(id)?.kit ?? 0; client.kit = CLASSES[Number(localStorage.getItem('game03.kit'))] ? Number(localStorage.getItem('game03.kit')) : 0; const sidePicker = new SidePicker((k) => { sound.click('pick'); client.chooseSide(k); }); side.append(sidePicker.box, kitPicker.box, squadList.box);
client.onSide = (why) => { if (why) sound.click('dry'); else { wish = null; diedAt = -1; input.orders.reset(); if (!pair && client.waits && $('#drop').hidden) dropMap(true); } };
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
  const jump = input.jumping && !sheet(); if (jump && !kept.jump && down) deathcam.press(); kept.jump = jump; const fire = !!(s.buttons & (BTN.FIRE | BTN.AIM)); if (fire && !kept.fire && down && sits(s) && deathcam.watching) deathcam.leave(); kept.fire = fire;   // (reaching for the pistol, he looks out of his own eyes again)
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
  hudFight.foe(o ? { name: o.name, kit: o.kit, what: deathcam.sentry ? 'Sentry gun' : o.ride ? (['in a car', 'in a helicopter', 'in a tank', 'in a helicopter', 'in a boat', '', 'in a transport'][rides[o.ride - 1]?.kind || 0]) : gunOf(o)?.name || CLASSES[o.kit].gunName, m: Math.round(Math.hypot(o.x - s.x, o.z - s.z)), hint: `${key}: ${s.dead ? (pair ? 'deploy again' : 'to the map, to drop in again') : 'back to yourself'}` } : down && !s.dead && !deathcam.on && deathcam.known && $('#drop').hidden ? { hint: `${key}: see who shot you` } : null);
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
  const label = fieldLabel(e, client, nameOf);
  if (pair) { if (label) sound.radio('idea'); return; }
  box.textContent = label + FIELD_MESSAGES[e.kind];
  box.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { box.hidden = true; }, label ? 4500 : 2000);
  if (label) sound.radio('idea');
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
  if (e.type === EV.HIT) { if (e.n || e.flags & 128) tests?.hit(e); hudFight.hit(e.flags, client.team > 0 && teamOf(e.id) === client.team); sound.marked(e.flags); } else if (e.type === EV.HURT) { hurtAt = performance.now(); hudFight.hurt(e); if (e.amount) sound.struck(); shake = Math.min(1, shake + 0.6); } else if (e.type === EV.THROWN) { if (e.id !== client.id) fight?.nade({ nade: true, x: e.x, y: e.y, z: e.z, vx: e.vx, vy: e.vy, vz: e.vz, smoke: e.smoke, t: 0, still: false, rang: 0 }, false, e.id); } else if (e.type === EV.BLAST) { again.activityAt(e); const B = BLASTS[e.kind], d = Math.hypot(e.x - eye.x, e.y - eye.y, e.z - eye.z); fight?.boom(e.kind, e.x, e.y, e.z, e.by, camera.position); if (e.kind === BOOM.sentry) sentries?.fell(e.x, e.z); if (assets) assets.blown = { x: e.x, z: e.z, reach: B.reach, at: performance.now() }; const ours = rides[client.s?.ride - 1]?.group.position; shake = Math.min(2.6, shake + 3 * B.wide / (1 + (d / 9) ** 1.6) + (ours && Math.hypot(e.x - ours.x, e.y - ours.y - 1, e.z - ours.z) < (rides[client.s.ride - 1].kind === LIFTS ? 11 : 5) ? 1.3 * B.wide : 0)); sound.ring(d, B.wide); } else if (e.type === EV.FLARE) { if (e.id !== client.id) fight?.strikes.flare(e, teamOf(e.id), client.battle?.bases[teamOf(e.id) - 1]); } else if (e.type === EV.SHELL) fight?.strikes.shell(e); else if (e.type === EV.FELL) { if (e.id === client.id && e.by !== client.id && e.by !== NOBODY && e.flags & 6) { deathcam.start(e.by, reducedMotion.matches); deathcam.sentry = !!(e.flags & 64); if (e.flags & 4) deathcam.killed = true; } const o = e.id === client.id ? client.s : names()?.get(e.id); if (o && (e.flags & 2 || !isDown(o)) && !o.ride && !(o.air)) setTimeout(() => sound.fall(o.x, o.y + 0.2, o.z), 520); if (names()?.has(e.id)) hudFight.fell(e.by === NOBODY ? 'A gun of the base' : nameOf(e.by), nameOf(e.id), e.flags, e.by === client.id || e.id === client.id, client.battle ? [whose(client.team, teamOf(e.by)), whose(client.team, teamOf(e.id))] : []); } else if (e.type === EV.SAID) { hudSquad.heard(e, nameOf(e.by), e.by === client.id); if (!radio.hear(SAYS[e.kind]?.voice, { who: e.by, flag: SAYS[e.kind]?.turn === 'reply' ? -1 : e.n })) sound.radio(SAYS[e.kind]?.sound); } else if (e.type === EV.POINTS) hudBattle.earned(e, e.why === WHY.FLAG ? flagName(client.battle, e.who) : e.why === WHY.DEPOT ? (e.who ? 'cars and tanks' : 'helicopters') : e.why === WHY.GUN ? BASE_GUNS[e.who].name.toLowerCase() : nameOf(e.who)); else if (e.type === EV.FLAG) { hudBattle.flag(e, client.team, client.battle); const line = e.team === client.team ? 'taken' : !e.team && e.by !== client.team ? 'lost' : ''; if (line ? !radio.hear(line, { flag: e.flag }) : !sound.speaks) sound.flag(e.team === client.team || (!e.team && e.by === client.team)); }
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
const level = Number(localStorage.getItem('game03.level') ?? 1), playMode = Number(localStorage.getItem('game03.mode2') ?? 1), chosen = new URLSearchParams(location.search).get('match') || '';   // (the match picked on the launch page; none: the server picks)
const helps = (o) => o.act === ID.revive_other_enter || o.act === ID.revive_other_loop; let kneeling = [];   // who is down on one knee beside someone
let mapSide = 0;   // the side the open map was last shown for
let fresh = false;   // just dropped in: nothing carries over from where the soldier was
// ---- one thing open at a time: the menu, the drop map or a panel. The mouse is let go while it is, and taken back after ----
const SHEETS = ['#menu', '#drop', '#clips', '#board', '#leave'], sheet = () => SHEETS.map($).find((e) => !e.hidden && !e.classList.contains('held')) || null;
function show(id, open) { if (open === !$(id).hidden) return false; if (!open && !pair && client.waits && client.map) { if (id === '#drop') return false; return show('#drop', true); }   // (he hasn't dropped in yet: back to the map)
  for (const s of SHEETS) $(s).hidden = !(open && s === id); panesShown(); if (open) document.body.dataset.sheet = id.slice(1); else delete document.body.dataset.sheet; if (open) { document.exitPointerLock?.(); fingers.let(); input.clearActions(); } else { document.activeElement?.blur?.(); if (input.mode === 'kbm') input.requestLock(); } return true; }
function dropMap(open) { if (open && !client.alive && !client.waits) return; if (show('#drop', open) && open) { const base = client.battle?.bases[client.team - 1]; selection = null; suggested = true; held = false; steps.on = true; again.show(world.map, client.waits ? homeAt(world.map, base) || world.map.meta.spawn : client.s); again.battle(client.battle, client.team, client.squad?.first); again.box.focus({ preventScroll: true }); } }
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
function enter() { if (joined) return; loading('Connecting to the match…'); joined = true; const n = (localStorage.getItem('game03.name') || '').trim() || 'Soldier'; playing(true); input.enabled = true; sound.init(); if (localStorage.getItem(FIGURES) === '1') loadGraphics(); if (launchTest && CLASSES[launchTest.kit]) client.kit = launchTest.kit; client.waits = !!pair || !soloTesting && !new URLSearchParams(location.search).has('auto'); client.connect(n, level, playMode, chosen); if (pair) pair.guest.connect(guestName(n), level, playMode, chosen); stayAwake(); }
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
  if (mode === 'pad' && !onList) return showFoot(box, [['Stick or ✚', client.battle ? 'Go to a place' : 'Move on the map'], [`${P(4)} ${P(5)}`, 'Next place'], [P(0), 'Drop in'], [P(2), 'Class, squads and more'], [`${P(6)} ${P(7)}`, 'Zoom'], [P(3), 'Whole map'], ...(stays ? [] : [[P(1), 'Close']])]);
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
  if (root === $('#drop') && !(onList && root.contains(document.activeElement))) {   // stick and cross go from place to place; X goes to the squads and buttons beside the map, the stick or B back
    const { x, y, hit } = input.mapPad(); onList = false; if (!again.b) again.nudge(x * 260 * dt, y * 260 * dt); else { const to = steps.read(x, y, dt); if (to) again.go(...to); }
    if (hit.has(2)) { onList = true; nav.set(root.querySelector('.deploy-mates button:not([hidden])') || root.querySelector('.kits button.on') || spawnButton, root); return; } if (hit.has(6)) again.magnify(0.5); if (hit.has(7)) again.magnify(2);
    for (const k of keys) { if (k === 'before') again.cycle(-1); else if (k === 'after') again.cycle(1); else if (k === 'back') { back(root); return; } else if (k === 'ok') { again.take(); return; } } if (input.consume('PadY')) again.reset(); return;
  }
  if (root === $('#drop')) { const [x, y] = input.sticks(); input.mapPad(); steps.on = true; if (x || y || keys.includes('back')) { onList = false; again.box.focus({ preventScroll: true }); return; } }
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
function controls() { if (keymap) keymap.draw(input.mode, input.padStyle); else keymap = controlsScreen($('#keymap'), { map: input.map, input, mode: input.mode, style: input.padStyle, test: !!tests, ctrl: ctrlHelp, onHints: plain, second: () => pair?.pad }); };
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
const mending = (m) => { const hold = hintsOn() ? `Hold ${input.cap('fire', 'Fire')}: ` : ''; return !m ? '' : m.what === AT.CAR ? (client.s.buttons & BTN.FIRE ? `Repairing: ${m.done} %` : `${hold}repair it (${m.done} %)`) : m.what === AT.TYRE ? (client.s.buttons & BTN.FIRE ? `New tyre: ${m.done} %` : `${hold}change the tyre`) : m.what === AT.PIECE ? (client.s.buttons & BTN.FIRE ? `Rebuilding: ${share(m)} %` : `${hold}rebuild it (${share(m)} %)`) : { [AT.NOTHING]: hintsOn() ? 'Go up to a vehicle, a hole in a house or a wrecked fuel depot' : '', [AT.WHOLE]: 'Nothing broken here', [AT.WRECK]: 'Burnt out: beyond repair', [AT.FALLEN]: 'This house has come down', [AT.BLOCKED]: 'Somebody is in the way', [AT.LOOSE]: 'Nothing holds it yet: start lower down' }[m.what] || ''; };
let noRoom = 0, sentryWhy = ''; const noMore = (g) => `No ${CHARGES[g].name.toLowerCase()}s left: an ammo pack gives you more`;
const TRIGGER = '<svg viewBox="0 0 24 24"><path class="f" fill-rule="evenodd" d="M15.500 2h1.500v6h-1.500zM8 8h9.500v12.500a1.500 1.500 0 0 1-1.500 1.500H9.500A1.500 1.500 0 0 1 8 20.500zM10.500 10.500v4h4.500v-4zM5 9.500h2v5H5z"/></svg>';
const CUES = { breech_shut: 'shut', rocket_home: 'in', breech_open: 'out', mag_in: 'in', mag_out: 'out', pump_forward: 'shut', pump_back: 'pump', round_in: 'round' };   // what is heard as he loads: the last of these his clip has passed
const GADGET_PICS = ['', cells.get('gadget').pic.innerHTML, '<svg viewBox="0 0 24 24"><path class="f" fill-rule="evenodd" d="M5 3h14v3h1.500v2H19v8h1.500v2H19v3H5v-3H3.500v-2H5V8H3.500V6H5zM9 9v6h6V9zM11 11h2v2h-2z"/></svg>', '<svg viewBox="0 0 24 24"><path class="f" d="M12 10a3 3 0 0 1 3 3h3.500l2.500 4.500H3L5.500 13H9a3 3 0 0 1 3-3zM11 3h2v4.500h-2zM4.800 5.200l1.500-1.300 2.900 3.300-1.500 1.300zM19.200 5.200l-1.500-1.300-2.900 3.300 1.500 1.300z"/></svg>'];
// somebody on a rope is heard as he slides (v: what is remembered of him)
function slides(v, o, dt, own) { const h = o.hang > 0 ? o.hang : 0, was = v.rope || 0; v.rope = h; if (!was || h <= was) return; v.rub = (v.rub || 0) - dt; if (v.rub < 0) { v.rub = 0.13; sound.slide(o.x, o.y, o.z, own, (h - was) / dt); } }
// a swimmer is heard, and stirs the water where he goes under and comes up (v: what is remembered of him; view: his SoldierView)
function splashes(v, o, view) {
  const was = v.wet || 0, now = o.swim || 0, w = waterAt(world.map, o.x, o.z) ?? o.y, S = view?.S; v.wet = now; const loud = (what, power) => { sound.swim(what, o.x, w, o.z); if (power) world.spray.splash(o.x + Math.sin(o.yaw) * 0.5, w, o.z + Math.cos(o.yaw) * 0.5, power); };
  if (now !== was && !o.dead) { if (now === FLOATS && !was) loud('in', 0.35); else if (now === DIVES) loud('down', 0.3); else if (now === RISES) v.rises = true; else if (now === CLIMBS) loud('out', 0.35); } if (v.rises && (now !== RISES || inClip(o) > 0.9)) { v.rises = false; loud('up', 0.45); }
  if (S && S.stroke !== v.strokes) { if (v.strokes !== undefined && now) loud(now === UNDER ? 'under' : 'stroke', 0); v.strokes = S.stroke; }
}
const onMine = {}, STILL = { yaw: 0, mx: 0, mz: 0 }, roofOver = (map, s) => groundAt(map, s.x, s.z, 1e4) > s.y + 2;
// Whoever comes through a window takes glass and bars with him: at the clip's own mark, or as he sits down on the sill
const KNOCKS = new Map([[BREAK, CLIPS[BREAK - 1].marks.window_break], [RUN_IN, CLIPS[RUN_IN - 1].marks.window_break], [IN, CLIPS[IN - 1].marks.hand_l_down]]);
function knocks(o) { const at = KNOCKS.get(o.act); if (at !== undefined && secondsIn(o) >= at) world.houses.knock(o.x, o.y, o.z, o.yaw, (x, z, y) => groundAt(world.map, x, z, y + 0.3)); }
// how fast he really gets along, whatever carries him: from where he was at the last look (nothing after a jump to another place)
const trip = { x: 0, y: 0, z: 0 };
function travelled(s, secs) { const q = client.map?.cars?.[s.ride - 1] || s, v = Math.hypot(q.x - trip.x, q.y - trip.y, q.z - trip.z) / secs; trip.x = q.x; trip.y = q.y; trip.z = q.z; return client.alive && v < 150 ? `   ${v.toFixed(1)} m/s   ${Math.round(v * 3.6)} km/h` : ''; }
function hud(s) {
  breath.update(world.map, client.alive && !pair ? s : {}, 1 / 60, hintsOn() && input.mode !== 'touch', (k, n) => input.cap(k, n));
  let plate = null; const down = isDown(s), help = !down && !s.dead && client.nearDown; let use = s.dead ? '' : s.hp === 0 ? 'Give up (hold)' : down ? 'Get up' : help ? `Help up (hold ${helpTime(s)} s)` : s.air ? (s.dead ? '' : s.air === 1 ? (s.ey || !planeNow?.green ? '' : 'Jump') : s.air === 2 && s.up > 40 && !s.ey ? 'Open the parachute' : '') : s.ride ? (s.act || inLift(s) && (s.seat || flown(s) > STEP / 3) ? '' : flown(s) ? (flown(s) >= CHUTE ? 'Jump out' : flown(s) > 1.2 ? '' : 'Get out') : 'Get out') : s.man ? 'Leave the gun' : gunBy(world.map, s) ? 'Take the gun' : seatFor(world.map, s) ? 'Get in' : s.grounded && lamps?.lit && (plate = switchAt(world.map, s)) ? `Light ${plate.h.dark ? 'on' : 'off'}` : byShut(world.map, s) ? 'Locked until the base is taken' : ''; const grips = hooked.see(world.map, s, assets.later && client.alive, !!use); if (grips) use = grips.text; input.hook = !!grips?.shoots; input.helping = !!help; input.near = !!use && !input.hook; once('slot', input.orders.want ?? holding(s), (k) => { for (const [id, c] of cells) c.b.classList.toggle('on', id === (k === CHARGE ? 'gadget' : k)); }); once('throw', s.act === ID.grenade_throw, (on) => cells.get('grenade').b.classList.toggle('on', on));
  once('kit', s.kit, (k) => { cells.get(1).pic.replaceChildren(assets.pics[k]); if (CLASSES[k].launcher) cells.get(3).pic.replaceChildren(assets.tubes[CLASSES[k].launcher]); cells.get(1).b.lastChild.textContent = CLASSES[k].gunName; cells.get(1).b.setAttribute('aria-label', CLASSES[k].gunName); for (const q of [3, 4, 5]) cells.get(q).b.hidden = !carries(s, q) && !(q === 4 && PACKS[CLASSES[k].tool]?.holds); cells.get('gadget').b.hidden = !CLASSES[k].gadget; cells.get('gadget').pic.innerHTML = GADGET_PICS[CLASSES[k].gadget || 1]; cells.get('gadget').b.setAttribute('aria-label', GADGETS[CLASSES[k].gadget || 1].name); const gun = gunIn(s, 3); if (gun) { cells.get(3).b.lastChild.textContent = gun.name.split(' ')[0] + 's'; cells.get(3).b.setAttribute('aria-label', gun.name); } if (CLASSES[k].tool) { cells.get(4).pic.innerHTML = CLASSES[k].tool === DETONATOR ? TRIGGER : PACK_PICS[CLASSES[k].tool] || SPANNER; cells.get(4).b.setAttribute('aria-label', PACKS[CLASSES[k].tool].name); } });
  const tool = PACKS[CLASSES[s.kit].tool], left = tool?.wait && !s.packs ? Math.ceil(s.wait / TICK_RATE) : 0; once('tool', tool ? tool.name + left + s.packs : '', () => { if (!tool) return; const { b } = cells.get(4); b.lastChild.textContent = left ? `${tool.name} ${left} s` : tool.holds ? `${tool.name} ${s.packs}` : tool.name; b.style.opacity = left ? 0.45 : ''; });
  const g = CLASSES[s.kit].gadget || 0, has = g > 1 ? carried(s, g) : s.wait ? 0 : 1, soon = g > 1 ? 0 : Math.ceil(s.wait / TICK_RATE), lie = CLASSES[s.kit].tool === DETONATOR ? ready(client.map, s) : 0;
  once('gadget', `${g} ${has} ${has ? 0 : soon}`, () => { const { b } = cells.get('gadget'); b.lastChild.textContent = g > 1 ? `${CHARGES[g].short} ${has}` : has < 1 ? `Sentry ${soon} s` : GADGETS[g]?.name || ''; b.style.opacity = has < 1 ? 0.45 : ''; });
  once('lie', lie, (n) => { cells.get(4).b.classList.toggle('live', n > 0); if (CLASSES[s.kit].tool === DETONATOR) cells.get(4).b.lastChild.textContent = n ? `Detonate ${n}` : 'Detonator'; });
  const held = !s.next && !s.act, fires = input.cap('fire', 'Fire'), other = input.cap('aim', 'Aim'), name = CHARGES[g]?.name.toLowerCase(), trigger = !held ? '' : s.weapon === CHARGE && g > 1 ? (has < 1 ? (g === BREACH && input.lying ? `${other}: the detonator` : '') : !charges.spot ? `No room for the ${name} here` : !hintsOn() ? '' : `${fires}: ${charges.spot.ny > 0.7 && !charges.spot.on ? 'lay it down here' : 'stick it there'}${lie ? `. ${other}: the detonator` : ''}`)
    : s.weapon === TOOL && CLASSES[s.kit].tool === DETONATOR ? (lie ? `${hintsOn() ? `${fires}: ` : ''}${lie} breach pack${lie > 1 ? 's' : ''} ready` : has < 1 ? noMore(g) : hintsOn() ? `No breach pack is out. ${other}: take one` : 'No breach pack is out') : '';
  const post = client.alive && s.man && world.map.guns?.[s.man - 1], postSays = post ? `${BASE_GUNS[post.kind].name}, ${Math.ceil(post.hp / BASE_GUNS[post.kind].hp * 100)} %${s.up ? ': too hot' : post.kind === SKYWARD ? '' : s.cool ? ': loading' : ': ready'}` : ''; const by = client.alive && !s.dead && s.hp > 0 && !s.ride && !s.air && !post ? client.packs.find((q) => mineToo(q) && useful(q) && inReach(q, s)) : null, woken = client.alive && !s.dead && s.hp > 0 && charges.near(s, ourSentry), note = woken ? 'Proximity bomb: run!' : post ? postSays : by ? PACKS[by.kind].gives : performance.now() < noRoom ? sentryWhy : trigger ? trigger : tool?.wait === 0 && !lie && CLASSES[s.kit].tool === REPAIRS ? (s.weapon === TOOL && !s.next ? mending(client.mends) : '') : client.alive && hintsOn() && windowFor(world.map, s, STILL) ? `${input.cap('jump', 'Jump')}: ${roofOver(world.map, s) ? 'out' : 'in'} through the window` : ''; once('packed', note, (t) => { $('#packed').textContent = t; $('#packed').classList.toggle('alarm', woken); $('#packed').hidden = !t; });
  once('smokes', s.smokes, (n) => { const c = cells.get('smoke'); c.b.lastChild.textContent = `Smoke ${n}`; c.b.style.opacity = n ? 1 : 0.45; }); once('nades', s.nades, (n) => { const c = cells.get('grenade'); c.b.lastChild.textContent = `Grenade ${n}`; c.b.style.opacity = n ? 1 : 0.45; }); once('use', use + input.mode + input.padStyle + s.air + input.hook, () => { $('#use').classList.toggle('hold', input.hook && input.mode === 'pad'); $('#use').hidden = !use || input.mode === 'touch' || s.hp === 0 || s.air > 0; $('#use').lastChild.textContent = use; $('#use').classList.toggle('vital', !!help); }); once('dot', down || seated(s) || s.air > 0 || !!gunOf(s) || (s.weapon === RECON && s.aim), (d) => $('#dot').classList.toggle('off', d));
  const car = seated(s) ? client.map?.cars?.[s.ride - 1] : null; once('wades', car?.kind === WADERS, (on) => document.body.classList.toggle('wading', on)); once('rolls', car?.kind === TANKS || car?.kind === BOATS || car?.kind === WADERS, (on) => document.body.classList.toggle('rolling', on)); input.pilots = !!(car?.kind & 1); once('crew', car?.kind & 1 ? (s.seat ? 2 : 1) : 0, (n) => { document.body.classList.toggle('flying', n === 1); document.body.classList.toggle('gunning', n === 2); }); once('ride', !!car, (on) => { document.body.classList.toggle('riding', on); $('#ride').hidden = !on; }); if (car) { once('rideKind', car.kind || 0, (k) => { $('#ride .car').classList.toggle('heli', k === 1); $('#ride .car').classList.toggle('tank', k === TANKS); $('#ride .car').classList.toggle('lift', k === LIFTS); $('#ride .car').classList.toggle('boat', k === BOATS); $('#ride .car').classList.toggle('wader', k === WADERS); }); once('speed', Math.round(Math.abs(rides[s.ride - 1]?.speed || 0) * 3.6), (v) => { $('#ride b').textContent = v; }); once('seats', (car.tyres || 0) + ' ' + car.seats.join() + s.seat + input.mode + input.padStyle, () => {   // (the car from above, its nose up: his own seat lit, mates as heads, a free one with the key that takes him there)
    const free = seatsOf(car).some((_,k) => !car.seats[k] || world.map.isBot?.(car.seats[k])), key = input.cap('last'); $('#ride strong').textContent = seatsOf(car)[s.seat].name; $('#ride small').textContent = free && input.mode !== 'touch' ? `${key} to change seat` : '';
    $('#ride .seats').replaceChildren(...seatsOf(car).map((q, i) => { const e = document.createElement('i'), taken = i !== s.seat && car.seats[i]; e.className = `s${i} ${i === s.seat ? 'me' : taken ? 'full' : ''}`; if (input.mode === 'kbm' && !taken && i !== s.seat && (car.kind === WADERS ? i < WELL || (s.seat < WELL && i === car.seats.findIndex((id, k) => k >= WELL && !id)) : i < (car.kind === LIFTS ? 4 : 5))) e.textContent = Math.min(i, car.kind === WADERS ? WELL : 9) + 1; return e; }), ...(car.kind ? [] : [0, 1, 2, 3].filter((i) => tyre(car, i)).map((i) => { const e = document.createElement('u'); e.className = `w${i} ${tyre(car, i) > 1 ? 'off' : ''}`; return e; }))); }); }
  if (car) { const at = car.fuel < 100 && !car.fills && depotAt(client.map, car, client.team, sideOf(client.map)), text = car.fills ? 'Refuelling' : at && !stock(at) ? 'Fuel depot destroyed' : !car.fuel ? 'Out of fuel' : car.fuel <= LOW ? 'Fuel low: back to your base' : 'Fuel'; once('fuel', car.fuel === undefined ? '' : `${text}|${car.fuel}`, (v) => { const box = $('#ride .fuel'); box.hidden = !v; if (!v) return; box.children[0].textContent = text; box.children[1].textContent = `${car.fuel} %`; box.querySelector('i').style.width = `${car.fuel}%`; box.className = `fuel ${car.fills ? 'fills' : car.fuel <= LOW ? 'scant' : ''}`; }); }
  once('click', joined && client.alive && input.mode === 'kbm' && !input.locked && !input.free && !sheet(), (on) => { $('#click').hidden = !on; });
  fingers.show({ aim: input.held.aim && (!seated(s) || crewed(s)), sprint: input.held.sprint && !s.ride, seat: seated(s), ramp: car?.kind === LIFTS || (car?.kind === WADERS && !s.seat), doors: car?.kind === LIFTS && !!s.seat, breath: sighted, zoom: sighted && scopeOf(s).zoom.length > 1, crouch: input.orders.crouch, use: scoped ? 'Spot' : use, talk: !!client.squad && !s.dead });
}

// the score: while Tab is held, from the menu, and between two battles
const awards = new AwardFeed();
let finalReport = null, boardAt = 0, reportMusic = '';
const nextRound = $('#nextRound'), enterRound = $('#enterRound'), roundMenu = $('#roundMenu');
roundMenu.onclick = leaveForMenu;
function clearReport() {
  finalReport.close();
  finalReport = null;
  reportMusic = '';
  nextRound.hidden = enterRound.hidden = roundMenu.hidden = true;
  hudBattle.boardKey = null;
  boardAt = 0;
}
enterRound.onclick = () => {
  if (!finalReport || !client.battle || client.battle.winner) return;
  clearReport();
  from = null;
  if (!client.alive) client.land(null);
  if (pair && !pair.guest.alive) pair.guest.land(null);
  fresh = true;
  input.orders.reset();
  show('#board', false);
};
function board(now) {
  const b = client.battle;
  if (finalReport && (!joined || !b || finalReport.me !== client.id)) clearReport();
  if (joined && client.team && b?.winner && client.statistics && client.last && !finalReport) {
    reportMusic = b.winner === client.team ? 'victory_theme' : 'defeat_theme';
    finalReport = results(client,renderer,assets,world.map,null,soloTesting,pair?.guest);
    pair?.guest.review();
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
      const label = (b.push ? 'Next match starts in ' : 'Next round starts in ') + b.left + 's';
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
const part = new Part(renderer); let drawn = '';
function size() {
  const pixels = mobile?.pixels ?? (matchMedia('(pointer: coarse)').matches ? 1.15e6 : 2.3e6);
  const p = Math.min(devicePixelRatio || 1, 2), k = Math.min(1, Math.sqrt(pixels / (innerWidth * innerHeight * p * p)));
  const whole = [innerWidth, innerHeight, p * k * (Q.sharp || 1)]; if (drawn !== `${whole}`) { drawn = `${whole}`; renderer.setDrawingBufferSize(...whole); }
  part.set(Q.sharp ? 1 : pace.scale, innerWidth, innerHeight);   // (part.js: the pace never changes the canvas itself)
  camera.aspect = innerWidth / innerHeight / (pair ? 2 : 1); camera.updateProjectionMatrix();
}
addEventListener('resize', size); size();
// Houses and the camera, in two ways to compare (P, Village, only where things may be put down for testing). Close: walls stop it as
// anything solid does, and under a roof it comes in behind the shoulder. Cut away: it keeps its distance, and the blocks
// between it and the soldier are not drawn. That one shows what is behind a wall, so it is unfair against people.
const room = { d: 9, cut: false, in: 0 }, corner = new THREE.Vector3();
function walls(s, d, fx, fy, fz, dt) {
  const { map } = world; if (!map.houses) return d; if (room.cut && !pair) { world.houses.open(map, corner.set(focus.x - fx * d, focus.y - fy * d, focus.z - fz * d), s, [-Math.cos(input.yaw), Math.sin(input.yaw)]); return d; } world.houses.open(null);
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
  focus.set(s.x + lean.x + off[0] - Math.cos(y) * side, s.y + off[1] + mine.lift + s.eye, s.z + lean.z + off[2] + Math.sin(y) * side); let d = dist; const wet = waterSide(world.map, s, focus);   // (under water the view goes under with him: swim-view.js)
  for (let t = 0.3; t <= dist; t += 0.15) { const x = focus.x - fx * t, z = focus.z - fz * t; if (!dry(world.map, wet, x, focus.y - fy * t, z) || treeAt(world.map, x, z, 0.12)) { d = Math.max(0.3, t - 0.15); break; } }
  const metal = carHit(world.map, focus.x, focus.y, focus.z, -fx * (d + 0.2), -fy * (d + 0.2), -fz * (d + 0.2)); if (metal) d = Math.max(0.3, Math.min(d, metal.t * (d + 0.2) - 0.2));
  d = walls(s, d, fx, fy, fz, dt);
  lean.near = s.prone && d < (lean.near ? 0.95 : 0.85); if (lean.near || d < 0.55) mine.group.visible = false;   // (lying down and looking up, the ground pushes the view in against his back: then we see through his eyes)
  eye.set(focus.x - fx * d, focus.y - fy * d, focus.z - fz * d); camera.position.copy(eye); camera.lookAt(eye.x + fx, eye.y + fy, eye.z + fz); if (shake > 0.01) camera.rotateZ(Math.sin(time * 47) * shake * 0.022); const f = scoped ? 11 : sighted ? sights.fov : near ? 62 : lerp(62, scope.zoom[0], aim); if (Math.abs(f - camera.fov) > 0.05) { camera.fov = f; camera.updateProjectionMatrix(); }
}
// in the plane, falling, under the parachute
const sail = newSail(); let scoped = false, sighted = false;
function lookSky(s, off, dt) {
  scoped = sighted = false; aim = 0; shake *= Math.exp(-dt * 6);
  skyCamera(camera, input, sail, { s, off, plane, down: mine.down, map: world.map, dt, time, shake });
}
const laidAt = { in: 0, gy: 0, gp: 0 }, glide = { from: new THREE.Vector3(), t: 1, in: false };
const vehicle = vehicleCamera(client, input, camera), still = [0, 0, 0];
// How high the helicopter he sits in is over what is under it (0: he sits in none)
const flown = (s) => { const c = s.ride && client.map?.cars?.[s.ride - 1]; return c?.kind & 1 ? Math.max(0.01, s.hang > 0 ? ropeGap(client.map, c, s) : clear(client.map, c)) : 0; }, inLift = (s) => { const c = s.ride && client.map?.cars?.[s.ride - 1]; return c?.kind === LIFTS ? c : null; };
// at a gun of the base: from just over its barrels, along them (the dome round it is left out for him: emplacement.js)
const post = { in: 0, zoom: 0 };
function lookGun(s, dt) {
  const g = world.map.guns[s.man - 1]; if (post.in !== s.man) { post.in = s.man; post.zoom = 0; } [input.yaw, input.pitch] = limit(g, input.yaw, input.pitch); post.zoom = lerp(post.zoom, input.held.aim ? 1 : 0, 1 - Math.exp(-dt * 13)); aim = post.zoom; scoped = sighted = false; shake *= Math.exp(-dt * 8);
  const k = Math.cos(input.pitch), dx = Math.sin(input.yaw) * k, dy = Math.sin(input.pitch), dz = Math.cos(input.yaw) * k, jolt = shake * 0.012, air = g.kind === SKYWARD, back = air ? -0.9 : -1.05, over = air ? 0.5 : 0.36;   // (against tanks: ahead of the shield, which would hide everything)
   eye.set(g.x - dx * back - Math.sin(input.yaw) * dy * over, g.y - dy * back + k * over, g.z - dz * back - Math.cos(input.yaw) * dy * over); camera.position.copy(eye); camera.lookAt(eye.x + dx + Math.sin(time * 61) * jolt, eye.y + dy + Math.sin(time * 73) * jolt, eye.z + dz);
  const fov = lerp(62, air ? 34 : 22, post.zoom); if (Math.abs(fov - camera.fov) > 0.05) { camera.fov = fov; camera.updateProjectionMatrix(); }
}
const onScreen = (p) => { v3.set(p.x, p.y, p.z).project(camera); return v3.z > 1 || Math.abs(v3.x) > 1.2 || Math.abs(v3.y) > 1.2 ? null : [(v3.x * 0.5 + 0.5) * innerWidth, (0.5 - v3.y * 0.5) * innerHeight]; }, v3 = new THREE.Vector3();
// (whoever watches the time a frame takes: the lag log, the graphics panel while it shows its figures)
function frame(now) { requestAnimationFrame(frame); const raw = now - last, t = watching.length ? performance.now() : 0; turn(now); if (t && world) { const cpu = performance.now() - t; for (const f of watching) f(now, raw, cpu); } }
// Elapsed time includes any waits inside WebGL. Sample only while figures are open.
const phases = mobile ? new Float32Array(6) : null;
const glassIn = (h, n) => !!world?.houses.whole(h, n);
function turn(now) {
  const timing = phases && watching.length && client.map && !document.hidden;
  const begin = timing ? performance.now() : 0;
  const raw = now - last, dt = Math.min(0.1, raw / 1000); last = now; time += dt; pads(dt); settleView(thrown, input, dt); steady(dt); acc = Math.min(acc + dt, 0.2);
  for (; acc >= 1 / TICK_RATE; acc -= 1 / TICK_RATE) {
    client.glass ??= glassIn; if (pair) pair.guest.glass ??= glassIn; pair?.tick();
    if (client.input(vehicle.laid(input.tick()))) input.orders.sent();
  }
  if (!soloTesting) music.update(sound, matchCue(joined, reportMusic, client.battle?.winner, client.team, client.waits, client.s.dead && !$('#drop').hidden, client.alive));
  client.frame(dt); input.endFrame(); if (!world || !mine || !client.map) return;
  const simulated = timing ? performance.now() : 0;
  assets.physics?.step(dt);
  const stepped = timing ? performance.now() : 0;
  const s = client.s; const respawned = was.dead && !s.dead;
  if (respawned) { fresh = true; wish = null; if (sheet() === $('#drop')) dropMap(false); } if (s.dead && !was.dead) diedAt = now; if (!pair && !finalReport && !client.battle?.push?.turn && s.dead && now - diedAt > (deathcam.on && deathcam.killed ? DEATHCAM.first * 1000 : 1600) && diedAt > 0) { diedAt = -1; dropMap(true); } if (wish && wish === selection && spawnReason()) wish = null; if (wish && s.dead && now - wishAt > 250) { wishAt = now; client.drop(wish); } was.dead = s.dead;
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
  const cars = client.cars(), stick = client.alive && s.ride && !s.seat && cars[s.ride - 1]?.kind ? s.ride - 1 : -1; if (stick >= 0) cars[stick] = (kindOf(cars[stick]).flies ? ahead : rolls)(cars[stick], acc); if (client.alive && inTank(s) && mainGun(s) && cars[s.ride - 1] && s.oz) { const i = s.ride - 1, [gy, gp] = aimsAt(cars[i], s.aimYaw, s.aimPitch), k = laidAt.in === s.ride ? 1 - Math.exp(-dt * 40) : 1; laidAt.in = s.ride; laidAt.gy += wrapAngle(gy - laidAt.gy) * k; laidAt.gp += (gp - laidAt.gp) * k; cars[i] = { ...cars[i], gy: laidAt.gy, gp: laidAt.gp, load: cars[i].kind === TANKS ? Math.max(cars[i].load, s.cool) : 0 }; } else laidAt.in = 0;   // (his own turret as he aims it now, not as the server saw it a moment ago)
  const secondDriver = pair ? guestRide(cars, pair.guest, acc) : -1;
  cars.forEach((c, i) => { if (rides[i] && (rides[i].kind || 0) === (c.kind || 0)) return; rides[i]?.dispose(); rides[i] = viewOf(c, assets, world); }); while (rides.length > cars.length) rides.pop().dispose(); const hides = !$('#drop').hidden && client.team > 0; fight.secret = hides ? (id) => teamOf(id) !== client.team : null; cars.forEach((c, i) => { rides[i].secret = hides && !c.seats.some((id) => id && teamOf(id) === client.team); }); world.park(rides, cars, s.ride && !s.seat ? s.ride - 1 : -1, client.offset, dt, camera.position, secondDriver, pair?.guest.offset); world.timber(client.felled(), dt, camera.position); const W = client.map?.wave, inPlane = client.alive && s.air === 1, which = inPlane ? aboardOf(s) : soonest(client.seen(), world.map.half, W).n; wings.forEach((w, n) => { const on = n < planesOf(W); w.group.visible = on; if (on) w.update(planeAt(client.seen(), world.map.half, W, n), dt, world.map, camera.position, inPlane && !s.dead && n === which ? s : null); else w.away(); }); plane = wings[which] || wings[0]; const P = (planeNow = plane.P); const inCar = client.alive && s.ride ? rides[s.ride - 1] : null; for (const v of rides) { v.aboard = v === inCar || !!pair?.guest.s.ride && v === rides[pair.guest.s.ride - 1]; if (v.kind && v !== inCar) v.hide(false); }
  const driving = vehicle.look(inCar, rides, dt, time, shake);
  if (inCar?.c) {
    scoped = sighted = false;
    aim = driving.aim;
    shake = driving.shake;
    if (driving.foot) { mine.group.visible = true; look(driving.foot, still, dt); } else mine.group.visible = driving.visible;
    eye.copy(camera.position);
    if (inCar.kind) inCar.hide(!pair && driving.hidden);
    mine.sit(s, inCar, camera.position, dt); if (inCar.kind === TANKS) mine.group.visible = false; if (!s.seat && inCar.c.hit > (inCar.kind ? 3 : 1.5)) { shake = Math.min(1.5, shake + inCar.c.hit * 0.15); sound.crash(inCar.c.x, inCar.c.y, inCar.c.z, inCar.c.hit); inCar.c.hit = 0; if (stick >= 0) client.map.cars[stick].hit = 0; } }
  else if (client.alive && s.air) { if (s.air === 3 && was.air === 2) sound.canopy(s.x, s.y, s.z, true); if (mine.jolted) { mine.jolted = false; shake = 1.6; } if (s.air === 2 && was.air === 1) shake = 0.8; once('shoved', s.air === 1 && s.ey > 0 && P.left < SHOVE + 0.1 && P.left > SHOVE - 0.4, (v) => { if (v) { shake = 2.4; sound.struck(); } }); lookSky(s, client.offset, dt); mine.aloft(s, dt, world.map, camera.position, client.offset, plane); }
  else if (client.alive) { if (s.man && world.map.guns?.[s.man - 1]) { lookGun(s, dt); mine.group.visible = false; } else { post.in = 0; look(s, client.offset, dt); } mine.update(s, dt, world.map, camera.position, client.offset); mark(s.act); if (mine.low.id) mark(mine.low.id); if (mine.up.id) mark(mine.up.id); if (s.hit && s.hitN) mark(CLIPS.findIndex((c) => c.name === 'hit_head') + s.hit); }
  else if (client.waits && client.battle?.bases[client.team - 1]) { const q = homeAt(world.map, client.battle.bases[client.team - 1]), l = Math.hypot(q.x, q.z) || 1; camera.position.set(q.x * (1 + 70 / l), heightAt(world.map, q.x, q.z) + 45, q.z * (1 + 70 / l)); camera.lookAt(0, heightAt(world.map, 0, 0), 0); }   // (not dropped in yet: over our base, towards the middle)
  // getting in or out of a car: the camera glides over, instead of jumping
  const inside = !!inCar && client.alive; if (inside !== glide.in) { glide.in = inside; glide.from.copy(glide.last || camera.position); glide.t = glide.from.distanceTo(camera.position) < (inCar?.kind ? 24 : 12) ? 0 : 1; } if (glide.t < 1) { if (inside) { glide.from.x += s.vx * dt; glide.from.y += s.vy * dt; glide.from.z += s.vz * dt; } glide.t = Math.min(1, glide.t + dt / 0.7); const e = glide.t * glide.t * (3 - 2 * glide.t); camera.position.lerpVectors(glide.from, camera.position, e); } (glide.last ??= new THREE.Vector3()).copy(camera.position);
  descend(s,now);
  const foe = watchFoe(s, dt);
  resort.update(world, client, pair, now, sound, camera);
  world.second = pair ? pair.camera : null;
  if (pair) {
    pair.position(camera, dt, watchFoe, rides, time, driving, wings[aboardOf(pair.guest.s) || 0], others.get(pair.guest.id));
    guestSight.setFromProjectionMatrix(PV.multiplyMatrices(pair.camera.projectionMatrix, pair.camera.matrixWorldInverse));
  }
  mine.helped = client.helped > 0 && s.hp === 0; const at = kneeling; kneeling = []; if (client.alive && helps(s)) kneeling.push(s); const tended = (o) => isDown(o) && at.some((k) => Math.hypot(k.x - o.x, k.z - o.z) < 1.1 && (!o.team || k.team === o.team || k === s && client.team === o.team));
  const here = new Set(), bodies = client.alive ? [s] : []; s.id = client.id; client.nearDown = false; input.lying = client.charges.filter((q) => q.kind === BREACH && q.owner === client.id).length; camera.updateMatrixWorld(); sight.setFromProjectionMatrix(PV.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); const zoomed = Math.tan(31 * Math.PI / 180) / Math.tan(camera.fov * Math.PI / 360); for (const o of client.others()) { here.add(o.id); let v = others.get(o.id); if (!v) others.set(o.id, (v = new SoldierView(assets, world.people))); v.wear(o.team, o.kit); const beside = !!o.ride && o.ride === s.ride && client.alive && !!inCar?.shut || !!(o.ride && rides[o.ride - 1]?.hides?.(o.seat)); if (beside || v.tucked) { v.group.visible = !beside; v.tucked = beside; } if (o.ride && rides[o.ride - 1]?.c) v.sit(o, rides[o.ride - 1], camera.position, dt); else if (o.air) { if (o.air === 3 && v.fly && !v.fly.open) sound.canopy(o.x, o.y, o.z); const own = pair?.guest.alive && o.id === pair.guest.id; v.aloft(own ? pair.guest.s : o, dt, world.map, own ? pair.camera.position : camera.position, own ? pair.guest.offset : null, wings[(own ? aboardOf(pair.guest.s) : o.plane) || 0]); } else if (!Q.off.soldiers) { ball.center.set(o.x, o.y + 1, o.z); const local = pair?.guest.alive && o.id === pair.guest.id && !pair.guest.s.ride && !pair.guest.s.air;
      const guestSees = pair?.guest.alive && guestSight.intersectsSphere(ball);
      const hostSees = sight.intersectsSphere(ball);
      const closer = local || guestSees && (!hostSees ||
        ball.center.distanceToSquared(pair.camera.position) * zoomed ** 2 < ball.center.distanceToSquared(camera.position) * pair.zoom ** 2);
      const eye = closer ? pair.camera.position : camera.position;
      const step = v.due(o, dt, eye, local || guestSees || hostSees, closer ? pair.zoom : zoomed, pace.busy);
      if (step) v.update(local ? pair.guest.s : o, step, world.map, eye, local ? pair.guest.offset : undefined); } if (o.air !== 3 && !v.touch) v.hang = null; bodies.push(o);
    const n = v.shots === undefined ? 0 : (o.shots - v.shots) & 255; v.shots = o.shots;
    if (n && n<4 && client.team && o.team===client.team && !$('#drop').hidden) again.activityAt(o,true);
    if (n && n < 4 && o.weapon === TOOL && CLASSES[o.kit].tool === REPAIRS && !fight.secret?.(o.id)) fight.mend(world.map, Object.assign({}, o, { side: 0.6, eye: o.crouch ? 1.12 : 1.58 }), false, v.nozzle(nozzle));
    if (n && n < 4 && gunOf(o)) fight.shot(bulletOf(world.map, Object.assign({}, o, { side: 0.6, eye: o.prone ? PRONE.eye : o.crouch ? 1.12 : 1.58, heat: 30 }), o.shots, true), v, false, o.id);
    if (o.hang > 0 || v.rope) slides(v, o, dt, false); if (o.swim || v.wet) splashes(v, o, v);
    if ((o.act === ID.land) !== !!v.lands) { v.lands = o.act === ID.land; if (v.lands) sound.landed(o.x, o.y, o.z); }
    if (helps(o)) kneeling.push(o); bareheaded(v, o, o.alive !== false); v.helped = tended(o); o.down = isDown(o); if (o.down && !o.dead && (!client.team || o.team === client.team) && toFallen(o, s.x, s.z) < REACH) client.nearDown = true; }
  for (const o of bodies) knocks(o); world.houses.openings.update(dt);
  const posed = timing ? performance.now() : 0;
  world.hookMark?.update(pair ? pair.host.hooks.last?.at : client.alive && !s.dead && $('#drop').hidden ? hooked.last?.at : null, pair?.second.hooks.last?.at, camera.position, performance.now() / 1000);
  if (pair) pair.host.clips = pair.second.clips = () => assets.later; hooks?.update([...(client.alive ? [[s, mine]] : []), ...bodies.filter((o) => o !== s).map((o) => [o, others.get(o.id)])], camera.position, world.second?.position, 0.6 / Math.tan(camera.fov * Math.PI / 360));
  lines?.update(rides, [...(client.alive ? [[s, mine]] : []), ...bodies.filter((o) => o !== s).map((o) => [o, others.get(o.id)])], assets.roped, dt, camera.position, world.second?.position, 0.6 / Math.tan(camera.fov * Math.PI / 360));
  if (s.air !== 3 && !mine.touch || !client.alive) mine.hang = null; was.air = client.alive ? s.air : 0; chutes.update([mine, ...others.values()].filter((v) => v.hang).map((v) => v.hang), dt, (x, z) => Math.max(floorAt(world.map, x, z, 1e4, heightAt(world.map, x, z)), waterAt(world.map, x, z) ?? -1e9), world.second ? [camera.position, world.second.position] : [camera.position], 0.6 / Math.tan(camera.fov * Math.PI / 360)); once('lamp', client.alive && s.air === 1 ? P.green : null, (g) => { if (g !== null && g !== undefined) sound.buzzer(g); });
  world.ruins.update(dt, camera); if (world.ruins.jolt) { shake = Math.max(shake, Math.min(1.1, shake + world.ruins.jolt)); world.ruins.jolt = 0; }
  world.burn(world.map.fire, client.net.serverTick() / TICK_RATE, dt, camera.position, camera); glints(bodies.filter((b) => b !== s)); if (world.grass) world.grass.packs = client.packs; packs.update(client.packs, dt, camera.position, useful, world.second?.position); const zoom = 0.6 / Math.tan(camera.fov * Math.PI / 360); sentries.update(client.sentries, dt, camera.position, { zoom, ours: ourSentry, fight, sound, hidden: (q) => !!fight.secret?.(q.by) }); depots.update(world.map, dt, camera.position, fight, client.depotHealth); camp.update(world.map, dt, camera.position, world.second?.position); ships?.update(world.map, dt, camera.position, world.second?.position, ownerOf(world.map, client.battle)); world.houses.ships = ships?.all; lamps.update(dt, camera.position, sound); posts.update(world.map.guns, dt, camera.position, { zoom, own: client.alive && s.man ? { man: s.man, yaw: input.yaw, pitch: input.pitch } : null, team: client.team, fight, hidden: (g) => !!fight.secret && g.team !== client.team }); charges.aim(client.alive && !s.dead && s.hp > 0 && !s.man && !s.ride && !s.air && s.weapon === CHARGE && !s.next && !(sticks(s.act) && s.actT >= counts(s.act)) && CLASSES[s.kit].gadget > 1 && carried(s, CLASSES[s.kit].gadget) > 0 ? chargeOf(world.map, s, CLASSES[s.kit].gadget) : null, cars, world.map.cars); charges.update(client.charges, cars, dt, camera.position, { own: client.id, ours: ourSentry, sound, hidden: (q) => !!fight.secret?.(q.owner) }); mender.update(client.alive && s.weapon === TOOL ? client.mends : null, world.map, rides, dt); refill(s, client.offset); fight.update(dt, world.map, bodies.filter((b) => b.air !== 1), camera.position);
  for (const [id, v] of others) if (!here.has(id)) { v.dispose(); others.delete(id); }
  const field = soloTesting && (tests?.field() ?? true);
  const matchHud = field ? null : client.battle;
  mine.wear(swapped ? 3 - (client.team || 1) : client.team, s.kit); bareheaded(mine, s, client.alive); helmets.update(dt); world.raise(matchHud, client.team, dt);
  if (!$('#drop').hidden) { again.battle(client.battle, client.team, client.squad?.first); again.people(client.waits ? null : s, bodies.filter((b) => b !== s && (!client.team || b.team === client.team)), client.team, client.squad); again.plane(client.battle?.push && client.battle.push.side !== client.team ? [] : wings.slice(0, planesOf(client.map?.wave)).map((w) => w.P)); once('fly', P.green ? 'Jump from the plane now' : `Jump from the plane, in ${Math.max(1, Math.ceil(P.wait))} s`, (t) => { $('#jump').textContent = t; }); $('#jump').hidden = !!client.battle?.push && (client.battle.push.side !== client.team || !!selection?.plane); $('#jump').disabled = s.air > 0 && !s.dead; squadList.update(client.battle && client.team ? client.squad : null, client.id, nameOf, kitOf, selection?.mate, selectMate, client.team);
    if (mapSide !== client.team) { mapSide = client.team; const base = client.battle?.bases[client.team - 1]; selection = null; suggested = true; held = false; if (client.waits && base) again.show(world.map, homeAt(world.map, base)); }   // (the other side: another base, and nothing chosen there yet)
    updateSpawn(); sidePicker.update(client, !client.landed); kitPicker.update(client.kit, client.waits || s.dead ? -1 : s.kit, CLASSES.map((c, k) => client.squad?.mates.filter((m) => kitOf(m.id) === k).length || 0));
    once('dropSide', client.battle && client.team ? `You fight for the ${SIDES[client.team]}. ` : '', (t) => { $('#dropSide').textContent = t; });
    const mission = client.battle?.push;
    const hint = !client.battle ? 'Choose where you want to land.' : client.squad?.first ? 'Start at HQ and hold the base.'
      : !mission ? 'Select a base, held flag or squadmate, then confirm your spawn.'
      : mission.side === client.team ? 'Capture all highlighted objectives together to advance.'
      : 'Hold at least one highlighted objective to stop the advance.';
    once('dropText', hint, t => { $('#dropText').textContent = t + ' '; });
    once('deploymentRole', assignment(client.battle, client.team), text => {
      const role = $('#deploymentRole');
      role.hidden = !text;
      role.textContent = text;
      role.classList.toggle('attacking', client.battle?.push?.side === client.team);
    });
    const headingText = wish ? 'Dropping in…' : client.waits || s.dead ? 'Choose where to drop in' : s.hp === 0 ? 'You are down' : 'Drop in somewhere else';
    once('dropping', headingText, t => { $('#dropHeading').textContent = t; });
    once('home', client.waits, (w) => { spawnButton.hidden = false; $('#drop .close').hidden = w; $('#drop .nokeys').hidden = w; }); }
  const finished = !!client.battle?.winner || !!finalReport;
  if (pair) {
    awards.tick(now, null, sound, true);
    pair.feeds[0].tick(now, client.statistics?.players.get(client.id), sound, finished);
    const guest = pair.guest;
    pair.feeds[1].tick(now, guest.statistics?.players.get(guest.id), sound, finished);
  } else awards.tick(now, client.statistics?.players.get(client.id), sound, finished);
  board(now);
  const actors = timing ? performance.now() : 0;
  const tactical = !$('#drop').hidden;
  if (tactical) positionOverhead();
  sound.below(!tactical && sunk(world.map, camera.position)); world.update(tactical ? overhead : camera, foe || s, time, bodies.filter((b) => !b.ride && !b.air), client.net.serverTick() / TICK_RATE);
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
  for (const good of radio.watch(matchHud, client.team)) sound.radio(good ? 'order' : 'no'); if (world.map.guns && client.team && client.battle && !client.battle.winner) {   // (our home base: what it says is worked out here, from the guns and tanks everyone is told of)
    const side = sideOf(world.map), q = homeless(client.battle, client.team) ? null : client.battle.bases[client.team - 1], home = q ? world.map.meta.forts.findIndex(([x, z]) => Math.abs(x - q.x) < 6 && Math.abs(z - q.z) < 6) : -1, ours = depotsOf(world.map).filter((d) => d.base === home && side(d.base) === client.team).sort((a, b) => a.kind - b.kind); for (const [text, good, spoken] of radio.home(world.map.guns.filter((g) => g.base === home && g.team === client.team), ours.map(stock))) { hudBattle.tell(text, good ? 'us' : 'them'); if (!spoken) sound.radio(good ? 'yes' : 'no'); }
  }
  radio.update();
  if (pair) hudBattle.tickNews(dt);
  else hudBattle.update(matchHud, client.team, s, bodies.filter((b) => b !== s), camera, (x, z) => heightAt(world.map, x, z), dt, client.squad, sighted || scoped, cars);
  hudSquad.answers(client.alive && client.squad ? input.talk.pick : -1); hudSquad.update((matchHud || client.squad?.mates.some(m => m.id !== client.id)) && client.team ? client.squad : null, client.id, nameOf, input.cap('talk', 'the flag button'), kitOf, client.team); sound.under = room.in; if (!Q.off.sound) sound.update(world, camera, deathcam.at && foe ? deathcam.at.yaw : input.yaw, time, dt); sound.motors(rides, s.ride - 1, dt); sound.blaze(world.wild.near, dt); sound.aloft(s.air === 1 ? plane : wings.slice(0, planesOf(client.map?.wave)).reduce((a, w) => (Math.hypot(w.P.x - camera.position.x, w.P.z - camera.position.z) < Math.hypot(a.P.x - camera.position.x, a.P.z - camera.position.z) ? w : a)), client.alive && s.air === 1 ? 1 + clamp(-s.oz / 6, 0, 1.4) : 0, client.alive && s.air > 1 ? clamp((s.air === 2 ? mine.down : mine.down * 1.6) / 72 || 0, 0, 1) : 0, client.alive && s.air === 3, dt);
  if (tabNow === 'graphics' && !$('#menu').hidden) { const h = world.air.w.hour; $('#time').textContent = clock(h); if ($('#hour').disabled || fixed.hour === null) $('#hour').value = h; }
  for (const [id, b] of buttons) b.classList.toggle('now', id === s.act);
  if (s.hang > 0 || onMine.rope) slides(onMine, s, dt, true); if (s.swim || onMine.wet) splashes(onMine, s, mine);
  input.adsAmount = aim; input.opt.adsLook = crewed(s) ? slowing(s.weapon === HATCH ? 38 : inTank(s) ? 15 : 17) : scoped ? { mouse: 0.86, pad: 0.86, touch: 0.86 } : slowing(sighted ? sights.fov : scopeOf(s).zoom[0], scopeOf(s).look); hud(s); const spot = scoped ? spotted(world.map, s) : null; hudAir.update(s, { P, up: s.air > 1 ? above(world.map, s) : 0, down: s.air ? -s.vy : 0, scoped, seen: spot && Math.hypot(spot.x - s.x, spot.y - s.y, spot.z - s.z), danger: fight.strikes.danger(s.x, s.z), mode: input.mode, keys: { use: input.cap('use', 'Use'), jump: input.cap('jump', 'The up arrow'), fire: input.cap('fire', 'Fire'), aim: input.cap('aim', 'Aim'), next: input.mode === 'pad' ? '↑ ↓' : input.cap('reload', 'The round arrow'), calls: SLOTS.map((q) => (input.mode === 'kbm' ? input.cap(q.act) : '')) } }); hudHeli.update(s, client.alive && !s.dead && inCar?.kind === 1 ? inCar.c : null, world.map, onScreen, flown(s), input.cap('use'), dt); { const c = client.alive && !s.dead && inCar?.kind & 1 ? inCar.c : null; hudHigh.update(c ? flown(s) : null, c?.vy || 0, dt, { top: c?.kind === LIFTS ? LIFTER.high : HELI.high, jump: CHUTE, light: SAFE, ropes: c?.kind === LIFTS ? ROPE : 0 }); } hudLift.update(s, client.alive && !s.dead && inCar?.kind === LIFTS ? inCar.c : null, flown(s), { use: input.cap('use'), jump: input.cap('jump', 'The up arrow'), ramp: input.cap('gadget'), doors: input.cap('doors') }); hudTank.update(s, client.alive && !s.dead && inCar && (inCar.kind === TANKS || inCar.kind === BOATS || inCar.kind === WADERS || (!inCar.kind && s.weapon === HATCH && !s.act)) ? inCar.c : null, { map: world.map, to: onScreen, bases: client.battle?.bases, team: client.team, sighted: !!inCar?.shut, range: driving.range, dt, key: input.cap('grenade'), ramp: input.cap('gadget'), loaded: () => sound.breech() }); const gun = seated(s) ? null : gunOf(s); hudFight.update(s, { grenades: fight.nades, night: world.nightNow, gun, sighted, scope: scopeOf(s).reticle && aim > 0.6 && s.aim ? scopeOf(s) : null, fov: scopeOf(s).zoom[sights.step] ?? 46, trail: sights, breath: sway.left, holds: sway.held, tips: scopeOf(s).breath && sighted ? (input.mode === 'touch' ? 'Tap the rifle: closer' : `${input.cap('sprint')} holds your breath · ${input.cap('next')} zoom`) : '', gap: gun ? Math.tan(spreadOf(gun, s, !!(s.aim && s.buttons & BTN.AIM))) * innerHeight / 2 / Math.tan(camera.fov * Math.PI / 360) + 5 : 0, yaw: input.yaw, blood: client.blood, helped: client.helped, helping: s.hp > 0, dead: s.dead, hold: input.cap('use', 'the button'), draw: s.hp === 0 && sits(s) && !armed(s) && s.mag2 + s.spare2 > 0 ? input.cap('fire', 'Fire') : '', dt });
  const M = reloads(s.act) ? CLIPS[s.act - 1].marks : null, low = mine?.gunD; const pumps = !M && (mine?.shot || (low?.id === 'reload_downed_light' && low)), N = pumps ? (CLIPS[pumps.id - 1] || DOWNED[pumps.id]).marks : M, cue = N && Object.entries(CUES).find(([n]) => N[n] !== undefined && (pumps ? pumps.t : secondsIn(s)) > N[n]); once('reload', cue ? s.act + cue[0] : '', () => { if (cue) sound.click(cue[1]); }); once('dry', !!gun && !s[MAG[s.weapon]] && !s[SPARE[s.weapon]] && !!(s.buttons & BTN.FIRE), (v) => { if (v) sound.click('dry'); }); once('drawn', DRAW.includes(s.act) || s.act === THIGH_DRAW ? s.act : low?.id === 'draw_downed_light' ? -1 : 0, (v) => { if (v) sound.draw(); }); once('landed', s.act === ID.land, (v) => { if (v) sound.landed(s.x, s.y, s.z); });
  pace.gpu = chip.ms; if (!document.hidden && !Q.sharp && pace.frame(raw)) size(); if (choice.ready === 'auto' && joined && !document.hidden && auto.frame(raw, pace.scale, pace.busy)) { choice.level = auto.level; useGraphics(); keepGraphics(); }
  frames++; if (now - fpsAt > 500) { const speed = travelled(s, (now - fpsAt) / 1000); fps = Math.round(frames * 1000 / (now - fpsAt)); frames = 0; fpsAt = now; const c = CLIPS[(s.act || mine.low.id) - 1], people = client.commander?.occupied || 1; $('#hud').textContent = `${fps} fps   ping ${Math.round(client.net.rtt)} ms   ${people === 1 ? '1 player' : `${people} players`}\n${world.map.meta.name}   ${(mine.S?.id || c?.name || '').replaceAll('_', ' ')}${speed}\n${version}${sound.trouble ? `\n${sound.trouble}` : ''}`; }
}
device();
export const G = { indoors: cutAway, get assets() { return assets; }, swap: () => (swapped = !swapped), get packs() { return packs; }, weather: (kind) => fix({ kind }), hour: (hour) => fix({ hour }), night: false, get lamps() { return lamps; }, phases, get pair() { return pair; }, client, input, renderer, camera, get world() { return world; }, get mine() { return mine; }, others, seen, sound, get fight() { return fight; }, get helmets() { return helmets; }, deathcam, small, sights, sway, get free() { return input.free; }, set free(v) { input.free = v; }, do: (c) => { input.orders.cmd = c; }, crouch: (v) => { input.orders.crouch = v; }, fps: () => fps, stairAt, pace, chip, choice, Q, get log() { return log; }, get version() { return version; } }; window.G3 = G;
requestAnimationFrame(frame);
