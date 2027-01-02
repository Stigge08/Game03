// Things to put down where one stands, for trying them out. Only for whoever runs the game with --dev, on that computer
// (index.js checks). The page asks for one by name; what it is, where it lands and whether there is room is settled here.
// Models are only to look at: the server keeps where they lie, the page draws them (public/js/render/props.js).
// A car is a car like any other: anyone can drive it, bots too, and it burns and comes back where it was put down.
import { headquarters } from '../shared/last-resort.js';
import { Skies } from './skies.js';
import { AUTO_TIME } from '../shared/commander.js';
import { moorings } from '../shared/works.js';
import { berth, shipBy } from '../shared/ships.js';
import { TARGETS, DISTANCES } from '../shared/range.js';
import { BLASTS, BOOM } from '../shared/blast.js';
import { newTyres } from './tyres.js';
import { CAR, TYRE, setTyre, tyre, heading, leave, newCar, sit, stand, upright, toWorld as onCar } from '../shared/car.js';
import { CREW, KIND as LIFT } from '../shared/transport.js';
import { aloft, newHeli } from '../shared/heli.js';
import { newTank, onHull } from '../shared/tank.js';
import { KIND as BOAT, floats, newBoat } from '../shared/boat.js';
import { KIND as WADER, WELL, newAmphib } from '../shared/amphib.js';
import { beach } from './ferries.js';
import { clamp, wrapAngle } from '../fieldkit/core/math.js';
import { fixtures, lights, wiring, setBroken } from '../shared/lights.js';
import { heightAt, waterAt } from '../shared/terrain.js';
import { TICK_RATE, groundAt, knock, newSoldier, windowFor, spawnSoldier, landing, outfit, restock, intoWater } from '../shared/sim.js';
import { LINE, LUNG, UNDER, runs } from '../shared/swim.js';
import { CLASSES, gadgetOf } from '../shared/classes.js';
import { CHARGE, NEAR, chargeOf } from '../shared/charges.js';
import { MATE, SQUAD } from '../shared/squad.js';
import { gunIn } from '../shared/weapons.js';
import { fits } from '../shared/prone.js';
import { MOST_FIRE, PLOT, fuel, midOf, plotOf } from '../shared/fire.js';
import { bulletOf, meet } from '../shared/bullets.js';
import { treeAt } from '../shared/trees.js';
import { CONCRETE, GONE, K, WHOLE, M, MOST_HOUSES, STONE, WOOD, army, setHouses, raise, snap, houseHit, quarter, spot, toHouse, toWorld } from '../shared/houses.js';
import { OFTEN, place, village } from '../shared/build.js';
import { HANGS, WALL, begin, beside, hookAt, openings } from '../shared/grapple.js';
import { SAY } from '../shared/squad.js';
import { parksOf, flagName, letter, other } from '../shared/battle.js';
import { fortsOf, fromFort, inside, yard } from '../shared/fort.js';
import { FLIERS, WHEELS, depotsOf, sideOf } from '../shared/fuel.js';
import { AIR, ARMOUR, KINDS, NOBODY } from '../shared/emplacement.js';
import { writeFlare, writeThrown } from '../shared/protocol.js';

const ENGINEER = CLASSES.findIndex((c) => c.name === 'Engineer');
export const MOST_CARS = 15;   // (what a rider sits in is told in four bits: 15 at most)
const MOST_MODELS = 60, SPRUCE = '/assets/trees/spruce/', ROCKS = '/assets/rocks/valley/', PLANTS = '/assets/plants/valley/', ARMS = '/assets/weapons/';
// a model to look at: a line here, once its files are in assets/. kind: how props.js draws it; size: how far in front of him it goes (m)
const look = (group, name, size, model) => ({ group, name, model: true, does: (t, p, l) => t.lay(p, l, name, size, model) });
const NO = (said) => ({ ok: false, said }), YES = (said) => ({ ok: true, said }), SIGHT = 300;
// air: also in the plane and on the way down; down: also once he is dead. name: as the list shows it; does: (testing, player, look) => what to tell him
const THINGS = {
  grenadeWarning: { group: 'Explosives range', name: 'Live grenade warning · Behind me', does: (t,p,{yaw}) => {
    const s=p.s;
    if (!s.hp || s.ride || s.air) return NO('Stand on foot first');
    const g={nade:true, by:p, x:s.x-2*Math.sin(yaw), y:s.y+.6, z:s.z-2*Math.cos(yaw), vx:0, vy:0, vz:0, t:0};
    t.game.combat.nades.push(g);
    writeThrown(t.game.events.push(),0,g);
    return YES('Live grenade · Move away');
  } },
  range: { group: 'Explosives range', name: 'Set up or reset range', does: (t, p, l) => t.range(p, l) },
  car: { group: 'Vehicles', name: 'Patrol car', does: (t, p, l) => t.car(p, l) },
  roof: { group: 'Roof gun', name: 'I am at the gun on a car’s roof', does: (t, p, l) => t.roof(p, l) },
  roofDrive: { group: 'Roof gun', name: 'The same, and a bot drives', does: (t, p, l) => t.roof(p, l, true) },
  flat: { group: 'Tyres', name: 'Next tyre flat: the car I look at, or sit in', does: (t, p, l) => t.puncture(p, l, TYRE.FLAT) },
  bare: { group: 'Tyres', name: 'Next tyre off: the car I look at, or sit in', does: (t, p, l) => t.puncture(p, l, TYRE.OFF) },
  whole: { group: 'Tyres', name: 'Four whole tyres again', does: (t, p, l) => t.with(p, l, (c) => { if (c.kind || c.hp <= 0) return NO('Not a car'); newTyres(c); c.still = 0; return YES('Four whole tyres'); }) },
  mendTyre: { group: 'Tyres', name: 'I am an Engineer; a car with bad tyres ahead', does: (t, p, l) => { const a = t.car(p, l); if (!a.ok) return a; const c = t.map.cars.at(-1); setTyre(c, 0, TYRE.FLAT); setTyre(c, 3, TYRE.OFF); return t.as(p, ENGINEER); } },
  convoy: { group: 'Roof gun', name: 'Four full cars close together', does: (t, p, l) => t.convoy(p, l) },
  repair: { group: 'Vehicles', name: 'Repair the car I look at', does: (t, p, l) => t.with(p, l, (c) => { c.hp = 100; newTyres(c); c.by = null; c.doom = c.dent = 0; if (!upright(c) || (c.kind && !c.hp)) stand(t.map, c, c.x, c.z, heading(c)); return YES('Repaired'); }) },
  wreck: { group: 'Vehicles', name: 'Blow up the vehicle I look at', does: (t, p, l) => t.with(p, l, (c) => { if (c.hp <= 0) return NO('It is a wreck already'); t.game.garage.hurt(c, 100, p); return YES('Blown up'); }) },
  yieldDriver: { group: 'Vehicles', name: 'Take the wheel · Bot moves to passenger seat', does: (t,p,l) => t.yieldCar(p,l,1) },
  yieldFull: { group: 'Vehicles', name: 'Take the wheel · Full car, bot gets out', does: (t,p,l) => t.yieldCar(p,l,5) },
  ferry: { group: 'Vehicles', name: 'Squad mate in a car', does: (t, p, l) => t.ferry(p, l) },
  h_put: { group: 'Helicopter', name: 'One in front of me', does: (t, p, l) => t.heli(p, l) },
  h_fly: { group: 'Helicopter', name: 'I fly one, 40 m up', does: (t, p, l) => t.heli(p, l, { up: 40, seat: 0 }) },
  h_gun: { group: 'Helicopter', name: 'I am its gunner; it hovers', does: (t, p, l) => t.heli(p, l, { up: 30, seat: 1 }) },
  h_foe: { group: 'Helicopter', name: 'An empty one hovers ahead, to shoot at', does: (t, p, l) => t.heli(p, l, { up: 18, d: 70 }) },
  h_hurt: { group: 'Helicopter', name: 'Damage it: 28 left, it burns', does: (t, p, l) => t.with(p, l, (c) => { if (!c.kind || c.hp <= 0) return NO('Not a helicopter'); c.hp = 28; return YES('28 left'); }) },
  h_side: { group: 'Helicopter', name: 'A rocket into its side: the one I look at, or sit in', does: (t, p, l) => t.strike(p, l, [2.2, 1.6, 1]) },
  h_tail: { group: 'Helicopter', name: 'A rocket into its tail', does: (t, p, l) => t.strike(p, l, [0.8, 2, -5.5]) },
  h_down: { group: 'Helicopter', name: 'Shoot it down', does: (t, p, l) => t.with(p, l, (c) => { if (!c.kind || c.hp <= 0) return NO('Not a helicopter'); t.game.garage.hurt(c, 200, p); return YES('Shot down'); }) },
  h_burnt: look('Helicopter', 'Its wreck, to look at', 14, { kind: 'wreck', dir: '/assets/vehicles/attack_heli_generic_wreck/' }),
  tank_burnt: look('Vehicles', 'Burnt-out tank', 12, { kind: 'wreck', dir: '/assets/vehicles/tank_generic_wreck/' }),
  burnt: look('Vehicles', 'Burnt-out patrol truck', 7, { kind: 'wreck', dir: '/assets/vehicles/patrol_generic_wreck/' }),
  l_put: { group: 'Transport helicopter', name: 'One in front of me, its ramp down', does: (t, p, l) => t.heli(p, l, { kind: LIFT, d: 20 }) },
  l_fly: { group: 'Transport helicopter', name: 'I fly one, 40 m up', does: (t, p, l) => t.heli(p, l, { up: 40, seat: 0, kind: LIFT }) },
  l_left: { group: 'Transport helicopter', name: 'I am at its left gun; it hovers', does: (t, p, l) => t.heli(p, l, { up: 25, seat: 1, kind: LIFT }) },
  l_right: { group: 'Transport helicopter', name: 'I am at its right gun; it hovers', does: (t, p, l) => t.heli(p, l, { up: 25, seat: 2, kind: LIFT }) },
  l_burnt: look('Transport helicopter', 'Its wreck, to look at', 20, { kind: 'wreck', dir: '/assets/vehicles/transport_heli_generic_wreck/' }),
  l_land: { group: 'Transport doors and jumping', name: 'I fly one, 6 m up: land and take off, the ramp follows', does: (t, p, l) => t.heli(p, l, { up: 6, seat: 0, kind: LIFT }) },
  l_rise: { group: 'Transport doors and jumping', name: 'I fly one, 88 m up: climb, the ramp opens at 95', does: (t, p, l) => t.heli(p, l, { up: 88, seat: 0, kind: LIFT }) },
  l_side: { group: 'Transport doors and jumping', name: 'I stand by its open side door: walk or jump in', does: (t, p, l) => t.heli(p, l, { kind: LIFT, d: 20, sides: true }) },
  l_rope: { group: 'Transport doors and jumping', name: 'I fly one, 14 m up, side doors open: they shut above 20 and open again below', does: (t, p, l) => t.heli(p, l, { up: 14, seat: 0, kind: LIFT, sides: true }) },
  l_step: { group: 'Transport doors and jumping', name: 'I stand in its hold, 2 m up, side doors open', does: (t, p, l) => t.heli(p, l, { up: 2, seat: CREW, kind: LIFT, sides: true }) },
  l_crew: { group: 'Transport doors and jumping', name: 'I stand in its hold, 35 m up: open a side door by the red light, and it shuts again', does: (t, p, l) => t.heli(p, l, { up: 35, seat: CREW, kind: LIFT }) },
  l_jump: { group: 'Transport doors and jumping', name: 'I stand in its hold, 130 m up: green light', does: (t, p, l) => t.heli(p, l, { up: 130, seat: CREW, kind: LIFT }) },
  l_low: { group: 'Transport doors and jumping', name: 'I stand in its hold, 60 m up: red light', does: (t, p, l) => t.heli(p, l, { up: 60, seat: CREW, kind: LIFT }) },
  b_wheel: { group: 'Boats', name: 'I am at the wheel of an attack boat, alone', does: (t, p) => t.boat(p, { seat: 0 }) },
  b_gun: { group: 'Boats', name: 'I am its gunner, and a bot drives', does: (t, p) => t.boat(p, { seat: 1, crew: 1 }) },
  b_top: { group: 'Boats', name: 'I have its machine gun, and two bots the rest', does: (t, p) => t.boat(p, { seat: 2, crew: 2 }) },
  b_swim: { group: 'Boats', name: 'I swim beside one: get in with Use', does: (t, p) => t.boat(p, { swim: true }) },
  b_aim: { group: 'Boats', name: 'I am at the wheel, an empty one lies ahead to shoot at', does: (t, p) => t.boat(p, { seat: 0, other: 'empty' }) },
  b_foe: { group: 'Boats', name: 'I am at the wheel, an enemy boat comes for me', does: (t, p) => t.boat(p, { seat: 0, other: 'crew' }) },
  b_hurt: { group: 'Boats', name: 'Damage it: 28 left, it burns', does: (t, p, l) => t.afloat(p, l, (c) => { c.hp = 28; return YES('28 left'); }) },
  b_hit: { group: 'Boats', name: 'A rocket into its side: the one I am in, or look at', does: (t, p, l) => t.afloat(p, l, (c) => { const [x, y, z] = onCar(c, [2.1, 0.8, -1.5]); t.game.combat.blast(BOOM.rocket, x, y, z, p, true); return YES(`${Math.round(c.hp)} left`); }) },
  y_wheel: { group: 'Amphibious transport', name: 'I am at the wheel of one, by the shore', does: (t, p) => t.wader(p, { seat: 0 }) },
  y_full: { group: 'Amphibious transport', name: 'I am at the wheel, seven bots ride along: ramp down on the far shore', does: (t, p) => t.wader(p, { seat: 0, crew: 7 }) },
  y_gun: { group: 'Amphibious transport', name: 'I have its machine gun, and a bot drives', does: (t, p) => t.wader(p, { seat: 1, crew: 4, driver: true }) },
  y_well: { group: 'Amphibious transport', name: 'I sit in the well, bots drive and ride along', does: (t, p) => t.wader(p, { seat: WELL, crew: 5, driver: true }) },
  y_ramp: { group: 'Amphibious transport', name: 'I stand before it, its ramp down: walk up and get in with Use', does: (t, p) => t.wader(p, { ramp: true }) },
  y_swim: { group: 'Amphibious transport', name: 'I swim beside it: get in with Use', does: (t, p) => t.wader(p, { swim: true }) },
  y_hurt: { group: 'Amphibious transport', name: 'Damage it: 28 left, it burns', does: (t, p, l) => t.afloat(p, l, (c) => { c.hp = 28; return YES('28 left'); }, WADER) },
  y_hit: { group: 'Amphibious transport', name: 'A rocket into its side: the one I am in, or look at', does: (t, p, l) => t.afloat(p, l, (c) => { const [x, y, z] = onCar(c, [1.75, 0.4, 0.6]); t.game.combat.blast(BOOM.rocket, x, y, z, p, true); return YES(`${Math.round(c.hp)} left`); }, WADER) },
  y_sink: { group: 'Amphibious transport', name: 'Blow it up: burnt out on land, it goes down in the water', does: (t, p, l) => t.afloat(p, l, (c) => { t.game.garage.hurt(c, 200, p); return YES('Blown up'); }, WADER) },
  b_sink: { group: 'Boats', name: 'Blow it up: it burns and goes down', does: (t, p, l) => t.afloat(p, l, (c) => { t.game.garage.hurt(c, 200, p); return YES('It goes down in some seconds'); }) },
  sh_deck: { group: 'Hangar ship', name: 'I stand on its deck', does: (t, p) => t.aboard(p, 'spawn_deck_1') },
  b_jetty: { group: 'Vehicles', name: 'I stand on the jetty of this map', does: (t, p) => t.pier(p) },
  sh_boats: { group: 'Hangar ship', name: 'I stand in its boat hangar', does: (t, p) => t.aboard(p, 'spawn_boats_1') },
  sh_bridge: { group: 'Hangar ship', name: 'I stand on its bridge, high in the tower', does: (t, p) => t.aboard(p, 'place_commander') },
  sh_hook: { group: 'Hangar ship', name: 'I swim beside it: look up at the edge, Use shoots the hook', does: (t, p) => t.overboard(p) },
  sh_botHook: { group: 'Hangar ship', name: 'A bot of ours swims beside me and goes up by its hook', does: (t, p) => t.overboard(p, true) },
  sh_post: { group: 'Hangar ship', name: 'I stand at the big guns’ post, high in the tower', does: (t, p) => t.aboard(p, 'post_1') },
  sh_heli: { group: 'Hangar ship', name: 'I sit in a helicopter on its deck: take off and land', does: (t, p) => t.aboard(p, 'place_pad_2', 1) },
  sh_boat: { group: 'Hangar ship', name: 'I have the wheel of a boat inside it: drive out astern', does: (t, p) => t.aboard(p, 'place_boat_2', 4) },
  sw_deep: { group: 'Swimming', name: 'I float in deep water: swim, dive, come up', does: (t, p) => t.bathe(p, 'deep') },
  sw_shore: { group: 'Swimming', name: 'On a shore: walk in, and out again', does: (t, p) => t.bathe(p, 'shore') },
  sw_edge: { group: 'Swimming', name: 'In the water before a jetty: climb out', does: (t, p) => t.bathe(p, 'edge') },
  sw_breath: { group: 'Swimming', name: 'Under water with 5 s of breath left', does: (t, p) => t.bathe(p, 'breath') },
  sw_fall: { group: 'Swimming', name: 'I hang under a parachute over deep water', does: (t, p) => t.bathe(p, 'fall') },
  sw_dead: { group: 'Swimming', name: 'I float, and in 5 s I am shot', does: (t, p) => t.bathe(p, 'dead') },
  sw_bot: { group: 'Swimming', name: 'A mate swims past me and goes ashore', does: (t, p) => t.bathe(p, 'mate') },
  sw_foe: { group: 'Swimming', name: 'I stand on a shore, an enemy swims: shoot, and he dives', does: (t, p) => t.bathe(p, 'foe') },
  gh_window: { group: 'Grapple hook', name: 'Before a high window with glass', does: (t, p, l) => t.hook(p, l, false) },
  gh_roof: { group: 'Grapple hook', name: 'Before the edge of a roof', does: (t, p, l) => t.hook(p, l, true) },
  gh_hangar: { group: 'Grapple hook', name: 'Before the hangar of our base', does: (t, p) => t.climb(p, K.vault) },
  gh_hut: { group: 'Grapple hook', name: 'Before the barracks of our base', does: (t, p) => t.climb(p, K.hut_roof) },
  gh_command: { group: 'Grapple hook', name: 'Before the command building of our base', does: (t, p) => t.climb(p, K.wide) },
  gh_recon: { group: 'Grapple hook bots', name: 'A Recon goes up on a roof by a flag and watches', does: (t, p) => t.climber(p, 'watch') },
  gh_storm: { group: 'Grapple hook bots', name: 'A bot goes in by a high window', does: (t, p) => t.climber(p, 'window') },
  gh_foe: { group: 'Grapple hook bots', name: 'An enemy climbs: shoot him off', does: (t, p) => t.climber(p, 'watch', true) },
  gh_lead: { group: 'Grapple hook bots', name: 'I lead: climb the roof, two come after me', does: (t, p) => t.climber(p, 'lead') },
  gh_hang: { group: 'Grapple hook', name: 'I hang on it: stop, aim, shoot, reload', does: (t, p, l) => t.hook(p, l, true, 'hang') },
  gh_break: { group: 'Grapple hook', name: 'I hang, and in 5 s what it holds on breaks', does: (t, p, l) => t.hook(p, l, true, 'break') },
  gh_shot: { group: 'Grapple hook', name: 'I hang, and in 5 s a bad hit makes me let go', does: (t, p, l) => t.hook(p, l, true, 'shot') },
  gh_dead: { group: 'Grapple hook', name: 'I hang, and in 5 s I am shot down', does: (t, p, l) => t.hook(p, l, true, 'dead') },
  r_go: { group: 'Ropes', name: 'I stand in its hold, 15 m up: walk out by a side door', does: (t, p, l) => t.heli(p, l, { up: 15, seat: CREW, kind: LIFT, sides: true }) },
  r_short: { group: 'Ropes', name: 'The rope is too short: it rises to 28 m while I go down', does: (t, p, l) => t.heli(p, l, { up: 18, seat: CREW, kind: LIFT, sides: true, flees: 28 }) },
  r_flee: { group: 'Ropes', name: 'It flies off with me on the rope, up to 100 m, and comes back', does: (t, p, l) => t.heli(p, l, { up: 19, seat: CREW, kind: LIFT, sides: true, flees: 100 }) },
  r_sink: { group: 'Ropes', name: 'It goes up and down while I go down', does: (t, p, l) => t.heli(p, l, { up: 17, seat: CREW, kind: LIFT, sides: true, bobs: true }) },
  r_red: { group: 'Ropes', name: 'Red light, 45 m up, side doors open: walk out and I fall', does: (t, p, l) => t.heli(p, l, { up: 45, seat: CREW, kind: LIFT, sides: true }) },
  r_bots: { group: 'Ropes', name: 'Bots go down the ropes ahead of me', does: (t, p, l) => t.heli(p, l, { up: 15, d: 30, kind: LIFT, sides: true, crew: 6, first: CREW }) },
  r_pilot: { group: 'Ropes', name: 'I fly one, 15 m up, side doors open, bots in the hold: hover', does: (t, p, l) => t.heli(p, l, { up: 15, seat: 0, kind: LIFT, sides: true, crew: 6, first: CREW }) },
  l_squad: { group: 'Transport helicopter', name: 'I fly one, bots at the guns and in the hold', does: (t, p, l) => t.heli(p, l, { up: 40, seat: 0, kind: LIFT, crew: 6 }) },
  l_foe: { group: 'Transport helicopter', name: 'An empty one hovers ahead, to shoot at', does: (t, p, l) => t.heli(p, l, { up: 18, d: 70, kind: LIFT }) },
  t_put: { group: 'Tank', name: 'One in front of me', does: (t, p, l) => t.tank(p, l) },
  t_foe: { group: 'Tank', name: 'An enemy one with a crew, standing still, 45 m ahead', does: (t, p, l) => t.tank(p, l, { d: 45, crew: true }) },
  t_half: { group: 'Tank', name: 'One half broken', does: (t, p, l) => t.tank(p, l, { hp: 50 }) },
  t_gun: { group: 'Tank', name: 'I am the gunner; it stands', does: (t, p, l) => t.tank(p, l, { seat: 1 }) },
  t_top: { group: 'Tank', name: 'I am in the hatch, at the machine gun', does: (t, p, l) => t.tank(p, l, { seat: 2 }) },
  t_mine: { group: 'Tank', name: 'A charge under the tank I look at', does: (t, p, l) => t.with(p, l, (c) => { if (c.kind !== 2 || c.hp <= 0) return NO('Not a tank'); const [x, y, z] = onHull(c, [0, 0.12, 0.6]); t.game.combat.blast(BOOM.charge, x, y, z, p); return YES(c.hp > 0 ? `${c.hp} left` : 'Destroyed from beneath'); }) },
  t_rocket: { group: 'Tank', name: 'A rocket into the back of the tank I look at', does: (t, p, l) => t.with(p, l, (c) => { if (c.kind !== 2 || c.hp <= 0) return NO('Not a tank'); const [x, y, z] = onHull(c, [0, 1, -3.7]); t.game.combat.blast(BOOM.rocket, x, y, z, p, true); return YES(`${c.hp} left`); }) },
  t_shell: { group: 'Tank', name: 'A tank shell into the vehicle I look at, or sit in', does: (t, p, l) => t.with(p, l, (c) => { if (c.hp <= 0) return NO('It is a wreck already'); const [x, y, z] = onCar(c, c.kind === 2 ? [1.3, 1, 3.7] : [1, 1.1, 0.4]); t.game.combat.blast(BOOM.shell, x, y, z, p, true); return YES(c.hp > 0 ? `${c.hp} left` : 'Destroyed'); }) },
  t_prey: { group: 'Tank', name: 'I am the gunner; a car and a helicopter stand ahead', does: (t, p, l) => t.prey(p, l) },
  bc_tank: { group: 'Bot crews', name: 'An enemy tank with driver and gunner comes for me', does: (t, p, l) => t.crewed(p, l, { kind: 2, d: 130, crew: 2 }) },
  bc_duel: { group: 'Bot crews', name: 'I drive a tank; an enemy tank with a crew comes', does: (t, p, l) => { const a = t.crewed(p, l, { kind: 2, d: 170, crew: 2 }); return a.ok ? t.tank(p, l, { seat: 0 }) : a; } },
  bc_heli: { group: 'Bot crews', name: 'An enemy attack helicopter comes for me', does: (t, p, l) => t.crewed(p, l, { kind: 1, d: 230, crew: 2 }) },
  bc_gun: { group: 'Bot crews', name: 'A bot flies the attack helicopter, I am its gunner', does: (t, p, l) => t.crewed(p, l, { kind: 1, mine: 1 }) },
  bc_cannon: { group: 'Bot crews', name: 'A bot drives the tank, I am its gunner', does: (t, p, l) => t.crewed(p, l, { kind: 2, mine: 1 }) },
  bc_ferry: { group: 'Bot crews', name: 'A bot flies us to a flag: I stand in the hold with five bots', does: (t, p, l) => t.crewed(p, l, { kind: LIFT, mine: CREW, crew: 6 }) },
  bc_watch: { group: 'Bot crews', name: 'I watch the same from the ground', does: (t, p, l) => t.crewed(p, l, { kind: LIFT, d: 60, crew: 7, ours: true }) },
  bv_tank: { group: 'Bots against vehicles', name: 'I drive a tank; three enemies with rocket launchers ahead', does: (t, p, l) => t.hunted(p, l, { kind: 2 }) },
  bv_car: { group: 'Bots against vehicles', name: 'I drive a car; three enemies with rocket launchers ahead', does: (t, p, l) => t.hunted(p, l, { kind: 0 }) },
  bv_heli: { group: 'Bots against vehicles', name: 'I fly the attack helicopter; three with rocket launchers below', does: (t, p, l) => t.hunted(p, l, { kind: 1 }) },
  bv_pack: { group: 'Bots against vehicles', name: 'My tank stands still; an enemy comes from behind with a breach pack', does: (t, p, l) => t.hunted(p, l, { kind: 2, n: 1, kit: 0, d: -22 }) },
  bv_raid: { group: 'Bots against vehicles', name: 'Two mates go and shoot a gun of the enemy’s base to pieces, beside me', does: (t, p) => t.march(p) },
  onfoot: { group: 'Soldiers', name: 'Squad mate on foot, 60 m ahead', does: (t, p, l) => t.onfoot(p, l) },
  wounded: { group: 'Soldiers', name: 'A wounded mate in front of me', does: (t, p, l) => t.wounded(p, l) },
  enemy: { group: 'Soldiers', name: 'An enemy 20 m in front of me', does: (t, p, l) => t.enemy(p, l) },
  idea: { group: 'Soldiers', name: 'A mate suggests a flag (you lead)', does: (t, p) => t.idea(p) },
  gather: { group: 'Soldiers', name: 'My squad here, ready for an order', does: (t, p, l) => t.gather(p, l) },
  follow: { group: 'Soldiers', name: 'A mate leads my squad, or I again', does: (t, p) => t.follow(p) },
  friend: { group: 'Helmet', name: 'A teammate 8 m in front of me', does: (t, p, l) => t.friend(p, l) },
  foe: { group: 'Helmet', name: 'An enemy 20 m in front of me', does: (t, p, l) => t.enemy(p, l, 0) },
  recon: { group: 'Helmet', name: 'An enemy Recon there: no helmet', does: (t, p, l) => t.enemy(p, l, 3) },
  helmet: { group: 'Helmet', name: 'Shoot my helmet off, or give it back', does: (t, p) => { if (p.s.hp <= 0) return NO('Not while you are down'); if (!CLASSES[p.s.kit].helmet) return NO(`${CLASSES[p.s.kit].name} wears none`); p.s.helmet = !p.s.helmet; return YES(p.s.helmet ? 'Helmet on' : 'Helmet off: the next hit in the head kills'); } },
  down: { group: 'Soldiers', name: 'Wound me', does: (t, p) => { if (p.s.hp <= 0 || p.s.ride) return NO('Not now'); t.fell(p, p.s.yaw); return YES('Down'); } },
  spruce_a: look('Trees and plants', 'Spruce, 18 m', 9, { kind: 'tree', dir: SPRUCE, variant: 'a' }), spruce_b: look('Trees and plants', 'Spruce, 13 m', 9, { kind: 'tree', dir: SPRUCE, variant: 'b' }), spruce_c: look('Trees and plants', 'Spruce, 21 m', 9, { kind: 'tree', dir: SPRUCE, variant: 'c' }),
  juniper: look('Trees and plants', 'Juniper', 4, { kind: 'plant', dir: PLANTS, variant: 'juniper_a' }), fern: look('Trees and plants', 'Male fern', 3, { kind: 'plant', dir: PLANTS, variant: 'fern_a' }),
  boulder_a: look('Rocks', 'Boulder, 0.8 m', 4, { kind: 'rock', dir: ROCKS, variant: 'boulder_a' }), boulder_b: look('Rocks', 'Boulder, 1.8 m', 5, { kind: 'rock', dir: ROCKS, variant: 'boulder_b' }), boulder_c: look('Rocks', 'Boulder, 2.9 m', 7, { kind: 'rock', dir: ROCKS, variant: 'boulder_c' }),
  stone_a: look('Rocks', 'Stone, 16 cm', 2.5, { kind: 'rock', dir: ROCKS, variant: 'stone_a' }), stone_b: look('Rocks', 'Stone, 28 cm', 2.5, { kind: 'rock', dir: ROCKS, variant: 'stone_b' }), stone_c: look('Rocks', 'Stone, 29 cm, flat', 2.5, { kind: 'rock', dir: ROCKS, variant: 'stone_c' }), cliff: look('Rocks', 'Outcrop, 6.4 m', 12, { kind: 'rock', dir: ROCKS, variant: 'cliff_a' }),
  rifle: look('Weapons', 'Rifle', 1.6, { kind: 'weapon', dir: `${ARMS}rifle_generic/` }), rifle_close: look('Weapons', 'Rifle, close-up version', 1.6, { kind: 'weapon', dir: `${ARMS}rifle_generic/`, close: true }), pistol: look('Weapons', 'Pistol', 1.6, { kind: 'weapon', dir: `${ARMS}pistol_generic/` }), pistol_close: look('Weapons', 'Pistol, close-up version', 1.6, { kind: 'weapon', dir: `${ARMS}pistol_generic/`, close: true }),
  launcher: look('Launchers', 'Rocket launcher', 1.8, { kind: 'weapon', dir: `${ARMS}launcher_generic/`, close: true }), grenadier: look('Launchers', 'Grenade launcher', 1.6, { kind: 'weapon', dir: `${ARMS}grenadier_generic/`, close: true }), grenade: look('Weapons', 'Grenade', 1.6, { kind: 'weapon', dir: `${ARMS}grenade_generic/` }),
  cottage: { group: 'Houses', name: 'Cottage', does: (t, p, l) => t.house(p, l, 'cottage') }, house: { group: 'Houses', name: 'House, two storeys', does: (t, p, l) => t.house(p, l, 'house') }, tall: { group: 'Houses', name: 'House, three storeys', does: (t, p, l) => t.house(p, l, 'tall') }, barn: { group: 'Houses', name: 'Barn', does: (t, p, l) => t.house(p, l, 'barn') },
  walls: { group: 'Houses', name: 'A wooden and a stone house, to drive a tank into', does: (t, p, l) => t.walls(p, l) },
  random: { group: 'Houses', name: 'A random house here', does: (t, p, l) => t.house(p, l, OFTEN[Math.floor(Math.random() * OFTEN.length)]) }, village: { group: 'Houses', name: 'A small village here', does: (t, p, l) => t.village(p, l) }, another: { group: 'Houses', name: 'Another in place of the last', does: (t, p, l) => t.another(p, l) },
  shot: { group: 'Death camera', name: 'An enemy 40 m off shoots me down', does: (t, p, l) => t.shot(p, l, 40) },
  sniped: { group: 'Death camera', name: 'An enemy 150 m off shoots me down', does: (t, p, l) => t.shot(p, l, 150) },
  behind: { group: 'Death camera', name: 'An enemy behind me shoots me down', does: (t, p, l) => t.shot(p, { ...l, yaw: l.yaw + Math.PI }, 15) },
  killed: { group: 'Death camera', name: 'An enemy 40 m off kills me at once', does: (t, p, l) => t.shot(p, l, 40, { dead: true }) },
  driver: { group: 'Death camera', name: 'An enemy in a car shoots me down', does: (t, p, l) => t.shot(p, l, 40, { car: true }) },
  foedies: { group: 'Death camera', name: 'Then: that enemy dies', down: true, does: (t, p) => { const q = p.foe; if (!q || !q.alive || q.s.dead || t.game.players.get(q.id) !== q) return NO('They are gone already'); t.game.combat.die(q, 0); return YES(`${q.name} is dead`); } },
  side_foe: { group: 'Changing side', name: 'A person joins the other side', air: true, down: true, does: (t, p) => t.company(p, other(p.team)) },
  side_mate: { group: 'Changing side', name: 'A person joins my side', air: true, down: true, does: (t, p) => t.company(p, p.team) },
  side_now: { group: 'Changing side', name: 'No wait before I change again', air: true, down: true, does: (t, p) => { p.sided = 0; return YES('Open the map and change side'); } },
  side_gone: { group: 'Changing side', name: 'The made-up people leave', air: true, down: true, does: (t) => { const n = t.dismiss(); return n ? YES(`${n} left`) : NO('Nobody made up is here'); } },
  laststand: { group: 'Death camera', name: 'I am down, an enemy 12 m in front of me', does: (t, p, l) => t.lastStand(p, l, false) },
  foestand: { group: 'Death camera', name: 'An enemy down 12 m off draws a pistol on me', does: (t, p, l) => t.lastStand(p, l, true) },
  medic: { group: 'Death camera', name: 'Then: a medic helps me up', down: true, does: (t, p) => t.medic(p) },
  blast: { group: 'Breaking and effects', name: 'A rocket where I look', does: (t, p, l) => t.at(p, l, (x, y, z) => { t.game.combat.blast(BOOM.rocket, x, y + 0.1, z, p); return YES('Rocket'); }) },
  heavy: { group: 'Breaking and effects', name: 'A heavy shell where I look', does: (t, p, l) => t.at(p, l, (x, y, z) => { t.game.combat.blast(BOOM.heavy, x, y + 0.3, z, p); return YES('Heavy shell'); }) },
  gun: { group: 'Breaking and effects', name: 'My weapon fires where I look, 8 s', does: (t, p) => { if (p.s.weapon !== 1 || p.s.ride) return NO('Take your first weapon in hand'); clearInterval(p.refill); let n = 0; p.refill = setInterval(() => { if (p.s.weapon === 1) p.s.mag = gunIn(p.s, 1).mag; if (++n > 80) clearInterval(p.refill); }, 100); p.refill.unref?.(); return { ...YES('Firing for 8 seconds'), fire: 8 }; } },
  fall: { group: 'Breaking and effects', name: 'Make this house fall', does: (t, p, l) => t.this(p, l, (h) => { h.by = p; return t.game.ruins.give(h) ? YES('It gives way') : NO('It has fallen already'); }) },
  mend: { group: 'Breaking and effects', name: 'Repair this house', does: (t, p, l) => t.this(p, l, (h) => (t.game.ruins.mend(h) ? YES('As it was built') : NO('Nothing is broken'))) },
  material: { group: 'Breaking and effects', name: 'This house in plaster, stone or wood', does: (t, p, l) => t.this(p, l, (h) => t.material(h)) },
  camera: { group: 'Village', name: 'Camera indoors: close, or walls cut away', does: () => ({ ...YES('Camera'), indoors: true }) },
  inside: { group: 'Breaking and effects', name: 'Soldiers in this house', does: (t, p, l) => t.this(p, l, (h) => t.inside(p, h)) },
  rain: { group: 'Breaking and effects', name: 'Rain, or dry again', does: () => ({ ...YES('Weather'), rain: true }) },
  fire: { group: 'Breaking and effects', name: 'Fire where I look', does: (t, p, l) => t.at(p, l, (x, y, z) => { const { fire } = t.game; if (fire.dry() <= 0) return NO('Too wet to burn'); return fire.light(plotOf(t.map, x, z), BLASTS[BOOM.car].heat, p) ? YES('Fire') : NO('Nothing burns there'); }) },
  blaze_grass: { group: 'Fires', name: 'The ground where I look, on fire for 25 s', does: (t, p, l) => t.at(p, l, (x, y, z) => t.blaze(p, x, z, 25)) },
  blaze_wood: { group: 'Fires', name: 'The nearest wood, on fire for 35 s', does: (t, p) => t.woodland(p) },
  blaze_out: { group: 'Fires', name: 'All fires out, grass and trees as before', does: (t) => { t.map.fire.clear(); t.game.fire.by.clear(); return YES('Fires out'); } },
  ...Object.fromEntries(CLASSES.map((c, kit) => [`class_${kit}`, { group: 'Classes', name: c.name, air: true, does: (t, p) => { if (p.s.hp <= 0) return NO('Not while you are down'); p.kit = kit; outfit(p.s, kit); return { ...YES(`${c.name}, ${c.gunName.toLowerCase()}`), kit }; } }])),   // (at once, where he stands; in a match a class waits for the next drop)
  lineup: { group: 'Clothes and guns', name: 'Every class of both sides', does: (t, p, l) => t.lineup(p, l, 'hold') },
  aiming: { group: 'Clothes and guns', name: 'The same, aiming', does: (t, p, l) => t.lineup(p, l, 'aim') },
  backs: { group: 'Clothes and guns', name: 'The same, guns on their backs', does: (t, p, l) => t.lineup(p, l, 'back') },
  moves: { group: 'Clothes and guns', name: 'The same, going through what they do', does: (t, p, l) => t.lineup(p, l, 'all') },
  clothes: { group: 'Clothes and guns', name: 'Me in the other side’s clothes, or my own', air: true, does: () => ({ ...YES('Clothes'), clothes: true }) },
  smg: look('Weapons', 'Light gun (Medic)', 1.6, { kind: 'weapon', dir: `${ARMS}smg_generic/`, close: true }), lmg: look('Weapons', 'Machine gun (Support)', 1.6, { kind: 'weapon', dir: `${ARMS}lmg_generic/`, close: true }), marksman: look('Weapons', 'Long rifle (Recon)', 1.6, { kind: 'weapon', dir: `${ARMS}marksman_generic/`, close: true }),
  targets: { group: 'Classes', name: 'Targets, 25 to 200 m', does: (t, p, l) => t.targets(p, l) },
  far: { group: 'Scopes', name: 'Targets, 200 to 400 m', does: (t, p, l) => t.targets(p, l, [200, 300, 400]) },
  sights: { group: 'Scopes', name: 'Every gun through its sight, or as it is', air: true, does: () => ({ ok: true, said: 'Sights', sights: true }) },
  full: { group: 'Classes', name: 'Full ammunition', air: true, does: (t, p) => { if (p.s.hp <= 0) return NO('Not while you are down'); restock(p.s); return YES('All full'); } },
  t_hurt: { group: 'Class tools', name: 'Hurt me: 30 health left', does: (t, p) => { if (p.s.hp <= 0) return NO('Not while you are down'); p.s.hp = 30; p.hurtAt = t.game.tick; return YES('30 left'); } },
  t_empty: { group: 'Class tools', name: 'Take my spare rounds and grenades', does: (t, p) => { Object.assign(p.s, { spare: 0, spare2: 0, spare3: 0, nades: 0, smokes: 0, laid: 3 }); return YES('Only what is loaded'); } },
  request_medic: { group: 'Class tools', name: 'Field request · Call a medic for healing', does: (t, p, l) => t.helper(p, 1, l) },
  request_ammo: { group: 'Class tools', name: 'Field request · Call Support for ammo', does: (t, p, l) => t.helper(p, 2, l) },
  t_mate: { group: 'Class tools', name: 'I am hurt: a medic of ours comes', does: (t, p) => t.helper(p, 1) },
  t_ammo: { group: 'Class tools', name: 'I am out of rounds: a Support comes', does: (t, p) => t.helper(p, 2) },
  ch_red: { group: 'Breach packs and bombs', name: 'Before the red barrels in our base', does: (t, p) => { const a = t.base(p, true, 'command'); if (!a.ok) return a; const q = [...t.game.barrels.all()].sort((m, n) => Math.hypot(m.x - p.s.x, m.z - p.s.z) - Math.hypot(n.x - p.s.x, n.z - p.s.z))[0]; if (!q) return NO('No barrels on this map'); for (const o of t.game.barrels.gone.splice(0)) t.game.ruins.tell(o.q.h, [[o.q.n, 0, 0]], 4); const f = fortsOf(t.map).reduce((m, o) => (Math.hypot(o.x - q.x, o.z - q.z) < Math.hypot(m.x - q.x, m.z - q.z) ? o : m)), [x, z] = fromFort(f, 14, -26), yaw = Math.atan2(q.x - x, q.z - z); t.stand(p, { x, z }, heightAt(t.map, x, z), yaw); return { ...YES('Three bullets into a red one'), yaw }; } },
  ch_come: { group: 'Breach packs and bombs', name: 'My bomb 14 m ahead, and three enemies come', does: (t, p, l) => { const a = t.trap(p, l, p, 14); return a.ok ? t.foes(p, l) : a; } },
  ch_empty: { group: 'Breach packs and bombs', name: 'Mine are used up, and an ammo pack lies 6 m ahead', does: (t, p, l) => { if (![0, 3].includes(p.s.kit)) return NO('Be Assault or Recon first'); p.s.laid = 3; const x = p.s.x + Math.sin(l.yaw) * 6, z = p.s.z + Math.cos(l.yaw) * 6; t.game.packs.drop(p, { pack: 2, x, y: groundAt(t.map, x, z, p.s.y), z }); return YES('Walk up to it: a magazine at a time, and every third time one of these'); } },
  ch_theirs: { group: 'Breach packs and bombs', name: 'An enemy’s bomb 12 m ahead: walk up to it', does: (t, p, l) => { const a = t.enemy(p, { yaw: l.yaw + Math.PI }, 3, 60); return a.ok ? t.trap(p, l, t.last, 12) : a; } },
  hold_repair: { group: 'Tools in hand', name: 'Repair tool, and a damaged car ahead', does: (t, p, l) => { const a = t.car(p, l); if (a.ok) { t.map.cars.at(-1).hp = 32; Object.assign(a, t.as(p, 4), { said: 'Hold fire on the car', take: 4 }); } return a; } },
  hold_breach: { group: 'Tools in hand', name: 'Breach pack: lay it, then right button for the detonator', does: (t, p) => ({ ...t.as(p, 0), said: 'Breach pack', take: CHARGE }) },
  hold_bomb: { group: 'Tools in hand', name: 'Proximity bomb', does: (t, p) => ({ ...t.as(p, 3), said: 'Proximity bomb', take: CHARGE }) },
  hold_show: { group: 'Tools in hand', name: 'Four soldiers show them all', does: (t, p, l) => t.lineup(p, l, 'tools') },
  hold_low: { group: 'Tools in hand', name: 'The pistol lying down: a soldier shows it', does: (t, p, l) => t.lineup(p, l, 'pistol') },
  t_foes: { group: 'Engineer', name: 'Three enemies come at me, 35 m ahead', does: (t, p, l) => t.foes(p, l) },
  t_blown: { group: 'Engineer', name: 'Shoot down the nearest sentry gun', air: true, does: (t, p) => { const q = [...t.game.sentries.list].sort((a, b) => Math.hypot(a.x - p.s.x, a.z - p.s.z) - Math.hypot(b.x - p.s.x, b.z - p.s.z))[0]; if (!q) return NO('No sentry gun stands anywhere: put one down first'); t.game.sentries.hurt(q, 1000, null); return YES('Down: its wreck stays there'); } },
  t_theirs: { group: 'Engineer', name: 'An enemy sentry gun, 25 m ahead', does: (t, p, l) => t.theirs(p, l) },
  t_burning: { group: 'Engineer', name: 'A damaged car in front of me', does: (t, p, l) => { const a = t.car(p, l); if (a.ok) t.map.cars.at(-1).hp = 32; return a; } },
  t_heli: { group: 'Engineer', name: 'A damaged helicopter in front of me', does: (t, p, l) => { const a = t.heli(p, l); if (a.ok) t.map.cars.at(-1).hp = 32; return a; } },
  t_hole: { group: 'Engineer', name: 'A hole in the nearest wall', does: (t, p) => t.hole(p) },
  en_tank: { group: 'Engineer bots', name: 'My tank is damaged and stands still; a mate comes and mends it', does: (t, p, l) => t.mender(p, l, 'tank') },
  en_tyres: { group: 'Engineer bots', name: 'My car has two tyres shot; a mate comes and mends them', does: (t, p, l) => t.mender(p, l, 'tyres') },
  en_gun: { group: 'Engineer bots', name: 'A mate at the flag puts up a sentry gun', does: (t, p) => t.engineer(p, 'gun') },
  en_foe: { group: 'Engineer bots', name: 'An enemy 32 m ahead puts up a sentry gun against me', does: (t, p, l) => t.gunner(p, l) },
  en_wall: { group: 'Engineer bots', name: 'A house at a flag has a hole; a mate builds it up again', does: (t, p) => t.engineer(p, 'wall') },
  en_depot: { group: 'Engineer bots', name: 'Our hangar’s fuel is gone; a mate builds it up again', does: (t, p) => t.engineer(p, 'depot') },
  bf_watch: { group: 'Bots on foot', name: 'Our Recon goes to a lookout and watches the flag; I stand beside', does: (t, p) => t.observer(p, { ours: true }) },
  bf_sniper: { group: 'Bots on foot', name: 'An enemy Recon lies on a lookout and I stand at the flag', does: (t, p) => t.observer(p, { ours: false }) },
  bf_window: { group: 'Bots on foot', name: 'Our Recon goes to a window of a house', does: (t, p) => t.observer(p, { ours: true, window: true }) },
  pa_high: { group: 'Parachute', name: 'I fall from 350 m: dive, open with Jump, steer, land', does: (t, p, l) => t.drop(p, l, 350, 2) },
  pa_low: { group: 'Parachute', name: 'I hang under one, 45 m up: the landing', does: (t, p, l) => t.drop(p, l, 45, 3) },
  pa_mate: { group: 'Parachute', name: 'Four mates come down with parachutes ahead of me', does: (t, p, l) => t.drops(p, l, 4, 90) },
  pa_wave: { group: 'Parachute', name: 'Twelve of both sides fall and open theirs', does: (t, p, l) => t.drops(p, l, 12, 220) },
  vw_out: { group: 'Windows', name: 'Before a window with glass: run and jump, or stand close and jump', does: (t, p) => t.window(p, false) },
  vw_in: { group: 'Windows', name: 'Inside, before a window with glass', does: (t, p) => t.window(p, true) },
  vw_up: { group: 'Windows', name: 'Upstairs, before a window: jump down', does: (t, p) => t.window(p, true, 1) },
  vw_bot: { group: 'Windows', name: 'A mate goes into a house by a window', does: (t, p) => t.observer(p, { ours: true, window: true, climbs: true }) },
  bf_lie: { group: 'Bots on foot', name: 'An enemy far off lies down and shoots at me', does: (t, p, l) => t.lowly(p, l, false) },
  bf_fire: { group: 'Bots on foot', name: 'A squad mate in the open is shot at from far off: cover, or down', does: (t, p, l) => t.lowly(p, l, true, true) },
  bf_mate: { group: 'Bots on foot', name: 'A squad mate lies down when I do', does: (t, p, l) => t.lowly(p, l, true) },
  bf_tyres: { group: 'Bots on foot', name: 'I have a car; enemies shoot at its tyres as I drive past', does: (t, p, l) => { const r = t.hunted(p, l, { kind: 0, n: 2, kit: 0, d: 48 }); return r.ok ? YES('Drive past them') : r; } },
  bf_tank: { group: 'Bots on foot', name: 'A mate drives a tank (a car stops alike): aim at it and ask for a ride', does: (t, p, l) => t.crewed(p, l, { kind: 2, d: 34, ours: true }) },
  bf_heli: { group: 'Bots on foot', name: 'A mate flies a helicopter: aim at it and ask for a ride', does: (t, p, l) => t.crewed(p, l, { kind: 1, d: 60, ours: true }) },
  launch: { group: 'Launchers', name: 'Both launchers: four soldiers fire, load and lie down', does: (t, p, l) => t.lineup(p, l, 'launch') },
  t_lobs: { group: 'Launchers', name: 'An enemy fires a grenade launcher at me', does: (t, p, l) => t.lobbed(p, l) },
  g_show: { group: 'Packs and grenades', name: 'Four soldiers throw all they carry, two with the pistol in hand', does: (t, p, l) => t.lineup(p, l, 'throw') },
  g_low: { group: 'Packs and grenades', name: 'The same, lying down', does: (t, p, l) => t.lineup(p, l, 'throwlow') },
  g_body: { group: 'Packs and grenades', name: 'What each class has on its body: all ten', does: (t, p, l) => t.lineup(p, l, 'hold') },
  g_fill: { group: 'Packs and grenades', name: 'Fill my packs, grenades and smoke', air: true, does: (t, p) => { if (p.s.hp <= 0) return NO('Not while you are down'); restock(p.s); return YES('All full'); } },
  g_foes: { group: 'Packs and grenades', name: 'Smoke 12 m ahead, and three enemies behind it', does: (t, p, l) => { const x = p.s.x + Math.sin(l.yaw) * 12, z = p.s.z + Math.cos(l.yaw) * 12; t.game.screens.pop({ x, y: heightAt(t.map, x, z), z }); return t.foes(p, l); } },
  g_near: { group: 'Packs and grenades', name: 'Smoke around me', does: (t, p) => { t.game.screens.pop(p.s); return YES('It lasts 11 seconds'); } },
  t_glint: { group: 'Class tools', name: 'An enemy Recon far off aims at me', does: (t, p, l) => t.glint(p, l) },
  r_guns: { group: 'Effects', name: 'Our base loses two guns: what the radio says (four times till all are gone)', air: true, does: (t, p) => { const l = (t.map.guns || []).filter((g) => g.team === p.team && g.hp > 0); if (!l.length) return NO(t.map.guns ? 'All gone: make them whole again under Base guns' : 'No military base on this map'); for (const g of [l[0], l.find((q) => q.kind !== l[0].kind) || l[1]]) if (g) t.game.guns.hurt(g, g.hp, null); return YES(`${Math.max(0, l.length - 2)} left`); } },
  flares: { group: 'Effects', name: 'Flares of all four colours, 20 to 300 m ahead', does: (t, p, l) => t.flares(p, l) },
  sounds: { group: 'Effects', name: 'One sound of each kind, for the volumes', air: true, does: () => ({ ok: true, said: 'A shot, a car door, steps, the radio, a hit. The volumes are in the menu, under Sound', sounds: true }) },
  radio: { group: 'Effects', name: 'Every line on the radio', air: true, does: () => ({ ok: true, said: 'All the voices, one after another', radio: true }) },
  mini_size: { group: 'Small map', name: 'The next size', air: true, does: () => ({ ok: true, said: 'Small map', minimap: true }) },
  mini_ahead: { group: 'Small map', name: 'An enemy ahead, up to 60 m: put the crosshair on them', does: (t, p, l) => t.ahead(p, l) },
  mini_behind: { group: 'Small map', name: 'An enemy 45 m behind me fires', does: (t, p, l) => t.heard(p, l) },
  mini_all: { group: 'Small map', name: 'Every enemy on it for 30 s', air: true, does: (t, p) => { const b = t.game.battle; if (!b || !p.team) return NO('Only in a battle'); for (const q of t.game.players.values()) if (q.team && q.team !== p.team) b.spotting.tell(q, 30 * TICK_RATE); return YES('All of them, for 30 seconds'); } },
  b_yard: { group: 'Military base', name: 'Our base: the yard', does: (t, p) => t.base(p, true, 'yard') },
  b_drop: { group: 'Military base', name: 'Our base: I wake up in the barracks, as at the start', does: (t, p) => t.base(p, true, 'wake') },
  b_hangar: { group: 'Military base', name: 'Our base: where all later drops land, in the hangar', does: (t, p) => t.base(p, true, 'drop') },
  b_command: { group: 'Military base', name: 'Our base: before the command building', does: (t, p) => t.base(p, true, 'command') },
  b_gate: { group: 'Military base', name: 'Outside our front gate', does: (t, p) => t.base(p, true, 'gate') },
  b_theirs: { group: 'Military base', name: 'Outside the enemy’s gate', does: (t, p) => t.base(p, false, 'gate') },
  b_inside: { group: 'Military base', name: 'Into the enemy’s base', does: (t, p) => t.base(p, false, 'yard') },
  b_hole: { group: 'Military base', name: 'Blow a hole in the wall I look at', does: (t, p, l) => t.at(p, l, (x, y, z) => { if (!fortsOf(t.map).some((f) => inside(f, x, z, 1))) return NO('Look at the wall of a base'); for (let k = 0; k < 6; k++) t.game.combat.blast(BOOM.charge, x, y, z, p); return YES('Six breach packs at once'); }) },
  e_air: { group: 'Base guns', name: 'I am at our anti-air gun; a helicopter hovers far off', does: (t, p) => t.post(p, AIR, true) },
  e_arm: { group: 'Base guns', name: 'I am at our anti-tank gun; a tank stands far off', does: (t, p) => t.post(p, ARMOUR, true) },
  e_heli: { group: 'Base guns', name: 'I watch our guns: an enemy helicopter comes in reach', does: (t, p) => t.post(p, AIR, false) },
  e_tank: { group: 'Base guns', name: 'I watch our guns: an enemy tank comes in reach', does: (t, p) => t.post(p, ARMOUR, false) },
  e_car: { group: 'Base guns', name: 'I drive a car at the enemy’s base', does: (t, p) => t.raid(p, 'car') },
  e_fly: { group: 'Base guns', name: 'I fly at the enemy’s base, 90 m up', does: (t, p) => t.raid(p, 'fly') },
  e_in: { group: 'Base guns', name: 'Before the enemy’s anti-tank tower, with a launcher', does: (t, p) => t.raid(p, 'armour') },
  e_in2: { group: 'Base guns', name: 'At the enemy’s anti-air dome, with a launcher', does: (t, p) => t.raid(p, 'air') },
  e_smoke: { group: 'Military base', name: 'Smoke from the tank I look at', does: (t, p, l) => t.with(p, l, (c) => { if (c.kind !== 2) return NO('Not a tank'); c.smoked = undefined; return t.game.screens.throw(c) ? YES('Smoke') : NO('It is a wreck'); }) },
  e_mend: { group: 'Base guns', name: 'All guns whole again', air: true, does: (t) => { if (!t.map.guns) return NO('No military base on this map'); for (const p of t.game.players.values()) p.s.man = 0; t.game.guns.open(); return YES('All 16 as new'); } },
  f_heli: { group: 'Fuel', name: 'In our helicopter, 60 m over the base, nearly empty', does: (t, p) => t.thirsty(p, 1, 8, 60) },
  f_dry: { group: 'Fuel', name: 'In our helicopter, 90 m up, no fuel left', does: (t, p) => t.thirsty(p, 1, 0, 90) },
  f_tank: { group: 'Fuel', name: 'In our tank by the hangar, nearly empty', does: (t, p) => t.thirsty(p, 2, 8) },
  f_pad: { group: 'Fuel', name: 'In our helicopter on its pad, nearly empty', does: (t, p) => t.thirsty(p, 1, 8) },
  f_low: { group: 'Fuel', name: 'What I sit in runs low', does: (t, p) => { const c = t.map.cars[p.s.ride - 1]; if (!c) return NO('Sit in something first'); if (c.fuel === undefined) return NO('No fuel needed on this map'); c.fuel = 5; return YES('5 % left'); } },
  f_boom: { group: 'Fuel', name: 'Our helicopter fuel goes up, seen from 45 m', does: (t, p) => t.depot(p, FLIERS) },
  f_boom2: { group: 'Fuel', name: 'Our hangar’s fuel goes up, seen from 45 m', does: (t, p) => t.depot(p, WHEELS) },
  f_foe: { group: 'Fuel', name: 'At the enemy’s helicopter fuel, with breach packs', does: (t, p) => { const d = depotsOf(t.map).find((q) => q.kind === FLIERS && sideOf(t.map)(q.base) === other(p.team)); if (!d) return NO('No military base on this map'); if (p.s.hp <= 0 || p.s.ride) return NO('On your feet, please'); t.stand(p, { x: d.x, z: d.z + 7 }, d.h.y, Math.PI); return { ...t.as(p, 0), said: 'Theirs. One pack is enough. Stand well back', yaw: Math.PI }; } },
  f_mend: { group: 'Fuel', name: 'All depots whole again', air: true, does: (t) => { const all = depotsOf(t.map); if (!all.length) return NO('No military base on this map'); for (const d of all) t.game.ruins.mend(d.h); return YES('All four'); } },
  streetcar: { group: 'Lighting', name: 'Streetlights · Run over a post with a car', does: (t,p) => t.streetDrive(p,false) },
  streettank: { group: 'Lighting', name: 'Streetlights · Run over a post with a tank', does: (t,p) => t.streetDrive(p,true) },
  streetlights: { group: 'Lighting', name: 'Streetlights · Night shooting test', does: (t,p) => t.streetTest(p,false) },
  streetnade: { group: 'Lighting', name: 'Streetlights · A grenade at the foot of the nearest', does: (t,p) => t.streetBlast(p,BOOM.grenade) },
  streetrocket: { group: 'Lighting', name: 'Streetlights · A rocket into the nearest', does: (t,p) => t.streetBlast(p,BOOM.rocket) },
  streetdusk: { group: 'Lighting', name: 'Streetlights · Dusk sequence and house lights', does: (t,p) => t.streetTest(p,true) },
  floodlights: { group: 'Lighting', name: 'Night · Shoot individual floodlights', does: (t, p) => {
    if (!p.s.hp || p.s.ride || p.s.air) return NO('Stand on foot first');
    const { floods } = fixtures(t.map);
    const f = floods.find(o => fortsOf(t.map).some(base => Math.hypot(base.x-o.x, base.z-o.z) < 10));
    if (!f) return NO('No central floodlight on this map');
    for (const head of f.heads) setBroken(head, false);
    const x = f.x + f.dx*12, z = f.z + f.dz*12, y = heightAt(t.map,x,z);
    const yaw = Math.atan2(-f.dx, -f.dz);
    t.stand(p,{x,z},y,yaw);
    return { ...YES('Shoot either floodlight head. Repeat the test to restore both.'), hour: 23, yaw, pitch: Math.atan2(f.y-y-1.6,12) };
  } },
  lights: { group: 'Lighting', name: 'Night, beside a light switch in the village', does: (t, p) => { const h = (t.map.houses?.list || []).filter((q) => q.m < 3 && lights({ ...q, dark: false })).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0]; if (!h) return NO('No house with light here'); if (p.s.hp <= 0 || p.s.ride) return NO('On your feet, please'); const w = wiring(h).switches[0], [x, z] = toWorld(h, w.x + w.nx * 1.1, w.z + w.nz * 1.1), [a, b] = toWorld(h, w.x, w.z), yaw = Math.atan2(a - x, b - z); t.stand(p, { x, z }, h.y, yaw); return { ...YES('Night, for you only. Use turns the light off and on'), yaw, hour: 23 }; } },
  dusk: { group: 'Village', name: 'Night, or the hour of the match again', does: () => ({ ...YES('Hour'), hour: -1 }) },
  square: { group: 'Village', name: 'To the village square', does: (t, p) => (t.map.houses ? t.go(p, t.map.meta.spawn) : NO('No village on this map')) },
  onwards: { group: 'Village', name: 'To the next flag', does: (t, p) => { const all = t.game.battle?.places; if (!all?.length) return NO('No battle here'); t.flag = ((t.flag ?? -1) + 1) % all.length; const a = t.go(p, all[t.flag]); return a.ok ? YES(`Flag ${letter(t.flag)}`) : a; } },
  levelVillage: { group: 'Village', name: 'Collapse the whole village', does: (t) => {
    const { map } = t, { spawn } = map.meta;
    let count = 0;
    for (const h of map.houses?.list || []) {
      if (!army(h.m) && Math.hypot(h.x - spawn.x, h.z - spawn.z) < 70 && t.game.ruins.give(h)) count++;
    }
    return count ? YES(`${count} houses giving way`) : NO('No houses left near spawn. Repair every house to repeat.');
  } },
  repairs: { group: 'Village', name: 'Repair every house', does: (t) => { if (!t.map.houses) return NO('No houses here'); t.game.ruins.mendAll(); return YES('All as they were built'); } },
  away: { group: 'Match', name: 'All bots away', air: true, does: (t) => t.rest('away', 'No bots, and the match stands still') },
  newSky: { group: 'Weather', name: 'Another hour and weather, as a new battle begins with', air: true, does: (t) => { const who = t.game.commander; if (who.weather || who.minute !== AUTO_TIME) return NO('The commander has set the weather or the hour: put both back to automatic first'); who.begins(t.skies ??= new Skies()); const { first, cold, hour } = who.sky; return YES(`${first[0].toUpperCase()}${first.slice(1)}${cold ? ', a cold day' : ''}, ${String(Math.floor((hour + 24) % 24)).padStart(2, '0')}:00`); } },
  lastResort: { group: 'Match', name: 'Last Resort · Nuclear strike preview', air: true, does: (t, p) => {
    const { map } = t, bases = map.meta.battle?.bases;
    if (bases?.length !== 2) return NO('Choose a map with two bases.');
    const at = landing(map, 0, 0), y = heightAt(map, at.x, at.z);
    const from = headquarters(map, bases[1], true), x = from.x - at.x, z = from.z - at.z;
    const yaw = Math.atan2(x, z), pitch = Math.atan2(from.y + 14 - y, Math.hypot(x, z));
    t.stand(p, at, y, yaw);
    return { ...YES('Last Resort · Look around to take control'), yaw, pitch, previewStrike: true };
  } },
  finishRound: { group: 'Match', name: 'End solo test round and show results', air: true, does: (t,p) => {
    const b = t.game.battle;
    if (!b || b.winner || !p.team || b.people() !== 1) return NO('Only during a solo test battle');
    t.rest('', 'Resume');
    b.practiceResult = true;
    if (b.push) b.end(p.team); else b.tickets[3 - p.team] = 0;
    return YES('Test battle finished');
  } },
  bt_attack: { group: 'Breakthrough', name: 'Start it · I attack, from the plane', air: true, down: true, does: (t, p) => t.breakthrough(p, true) },
  bt_defend: { group: 'Breakthrough', name: 'Start it · I defend', air: true, down: true, does: (t, p) => t.breakthrough(p, false) },
  bt_sector: { group: 'Breakthrough', name: 'The attackers take this sector now', air: true, down: true, does: (t) => t.pushed((P) => { P.opens = 0; P.fall(); return P.turn ? 'All taken: the round is over' : `On to sector ${P.sector}`; }) },
  bt_cars: { group: 'Breakthrough', name: 'I attack, half way: cars and the tank come there now', air: true, down: true, does: (t, p) => t.parked(p) },
  bt_few: { group: 'Breakthrough', name: 'The attackers have 5 tickets left', air: true, down: true, does: (t) => t.pushed((P) => { P.battle.tickets[P.side] = 5; return '5 tickets left'; }) },
  bt_over: { group: 'Breakthrough', name: 'End this round now', air: true, down: true, does: (t) => t.pushed((P) => { P.over(); return P.round === 1 ? `The sides swap in ${P.turn} s` : 'The match is over'; }) },
  bt_break: { group: 'Breakthrough', name: 'The break between the rounds, for a minute', air: true, down: true, does: (t) => t.pushed((P) => { if (P.round > 1) t.breakthrough([...t.game.players.values()].find((p) => !p.bot && p.team), true); P.battle.push.over(); P.battle.push.turn = 60; return 'Round 2 starts in 60 s'; }) },
  bt_end: { group: 'Breakthrough', name: 'Both rounds over: the results', air: true, down: true, does: (t) => t.pushed((P) => { const b = P.battle; if (P.round === 1) { P.reach = Math.max(P.reach, 150); P.took = Math.max(P.took, 431 * 60); P.over(); b.swap(); } P.reach = Math.max(P.reach, 95); P.took = Math.max(P.took, 388 * 60); P.over(); return 'The match is over'; }) },
  bt_none: { group: 'Breakthrough', name: 'Back to Conquest', air: true, down: true, does: (t) => { const b = t.game.battle; if (!b) return NO('Only in a battle'); b.mode = 0; b.begin(); return t.rest('', 'Conquest, from the start'); } },
  freeze: { group: 'Match', name: 'All bots freeze, or go on', air: true, does: (t) => (t.game.battle?.rest === 'still' ? t.rest('', 'They go on') : t.rest('still', 'They stand still, and so does the match')) },
  back: { group: 'Match', name: 'Bots back', air: true, does: (t) => t.rest('', 'The match goes on, with 32') },
  halfFar: { group: 'Match', name: 'Split screen · The other player to the flag furthest from me', does: (t, p) => { const o = t.half(p), l = t.game.battle?.places; if (!o) return NO('Start split screen first, and drop in with both'); if (!l?.length) return NO('No battle here'); const f = [...l].sort((a, b) => Math.hypot(b.x - p.s.x, b.z - p.s.z) - Math.hypot(a.x - p.s.x, a.z - p.s.z))[0], a = t.go(o, f); return a.ok ? YES('They are there') : NO('The other player must be on their feet'); } },
  halfNear: { group: 'Match', name: 'Split screen · The other player to me', does: (t, p) => { const o = t.half(p); if (!o) return NO('Start split screen first, and drop in with both'); const a = t.go(o, p.s); return a.ok ? YES('They are here') : NO('The other player must be on their feet'); } },
  undo: { group: 'Remove', name: 'Remove the last one', does: (t) => t.undo(1) },
  clear: { group: 'Remove', name: 'Remove all I put down', does: (t) => t.undo(Infinity) },
};
// What a line does with the test before it. Most begin a new one, and what the last one put there goes first. FOLLOWS act on what
// is there, or change only him or the picture. ADDS put down single things to build with: they add up, but end a test that runs
const FOLLOWS = new Set(('newSky b_hurt b_hit b_sink y_hurt y_hit y_sink streetnade streetrocket grenadeWarning flat bare whole repair wreck h_hurt h_down h_side h_tail t_mine t_rocket t_shell idea gather follow helmet down foedies side_foe side_mate side_now side_gone medic blast heavy gun fall mend material camera inside rain fire clothes sights full t_hurt t_empty t_blown t_hole ' +
  'halfFar halfNear g_fill g_near g_foes t_foes hold_breach hold_bomb r_guns flares sounds radio mini_size mini_ahead mini_behind mini_all b_hole e_mend e_smoke f_low f_mend dusk repairs levelVillage square onwards away freeze back finishRound bt_attack bt_defend bt_sector bt_few bt_over bt_none undo clear localPair localPads split').split(' '));
const ADDS = new Set('car h_put l_put t_put t_half house tall barn village cottage walls random targets far lineup aiming backs moves hold_show hold_low launch g_show g_low g_body range'.split(' '));
export const kindOf = (id) => (FOLLOWS.has(id) || id.startsWith('class_') ? 'follows' : ADDS.has(id) || THINGS[id].model ? 'adds' : 'new');
export class Testing {
  constructor(game) { this.game = game; this.of = null; this.own = 0; this.laid = []; this.order = []; this.next = 1; }   // laid: the models; order: what was put down, the last at the end: 'car', 'targets' or a model's number
  // Only the main-menu sandbox starts here. Keep the usual team and gadget
  // rules available for tests, with no autonomous roster or conquest clock.
  solo() {
    this.game.solo = this;
    this.game.battle.rest = 'away';
  }
  // Breakthrough from the start, with the bots, and p on the side he asked for (server/breakthrough.js)
  breakthrough(p, attack) {
    const b = this.game.battle; if (!b || !p.team) return NO('Only in a battle'); if (b.places.length < 3) return NO('This map has too few flags');
    b.mode = 1; if ((b.bases[p.team - 1] === b.home) !== attack) b.bases = [b.bases[1], b.bases[0]]; b.begin(); this.game.guns?.open(); return this.rest('', `${attack ? 'You attack: jump at the green light, and take' : 'You defend: hold'} the ${b.flags.at(-1).deck ? 'ship' : 'base'} (HQ)`);
  }
  // the attack has come as far as the sector where its cars and tank stand from then on, and p is by them
  parked(p) {
    const a = this.breakthrough(p, true), b = this.game.battle, P = b?.push; if (!a.ok || !P) return a; P.opens = 0; while (P.sector <= (parksOf(b) || 2) && !P.turn) P.fall(); const lot = this.game.garage.bases?.[p.team - 1]; if (P.turn || !lot) return NO('This map has too few sectors');
    p.s.air = 0; this.game.spawn(p, { x: lot.x, z: lot.z }); return YES(`Sector ${P.sector}. Your cars and tank come here; helicopters only at the base`);
  }
  // something about the round that runs; f: what it does, and gives what to say
  pushed(f) { const b = this.game.battle, P = b?.push; if (!P) return NO('Start Breakthrough first'); if (b.winner || P.turn) return NO('Wait for the next round'); if (b.rest) this.rest('', ''); return YES(f(P)); }
  field() {
    const { map } = this, forts = fortsOf(map), origin = map.meta.spawn;
    // Prefer a broad, nearly level clearing with room to fire straight ahead.
    // On small or heavily wooded maps relax the clearance before falling back.
    for (const radius of [30, 18, 8, 3]) {
      for (let i = 0; i < 1600; i++) {
        const a = i * 2.4, d = Math.sqrt(i) * Math.min(20, map.half / 30);
        const x = origin.x + d * Math.sin(a), z = origin.z + d * Math.cos(a);
        if (Math.max(Math.abs(x), Math.abs(z)) > map.half - radius * 2 - 12) continue;
        if (forts.some(f => inside(f, x, z, radius + 15))) continue;
        const y = heightAt(map, x, z);
        const clear = (u, v) => {
          const h = heightAt(map, u, v);
          return Math.abs(h - y) < 0.18 * radius &&
            (waterAt(map, u, v) ?? -Infinity) < h && !treeAt(map, u, v, radius) &&
            !map.houses?.list.some(o => Math.hypot(o.x - u, o.z - v) < o.r + radius) &&
            !map.cars.some(c => Math.hypot(c.x - u, c.z - v) < radius + 6);
        };
        if (!clear(x, z) || !clear(x, z + radius) || !clear(x - radius, z) || !clear(x + radius, z)) continue;
        const at = landing(map, x, z);
        if (Math.hypot(at.x - x, at.z - z) < 1) return at;
      }
    }
    return landing(map, origin.x, origin.z);
  }
  get map() { const { map } = this.game.current; if (this.of !== map.cars) { this.of = map.cars; this.own = 0; this.laid = []; this.order = []; } return map; }   // own: how many at the end of the list were put down (a new map has none)
  list() { return Object.entries(THINGS).map(([id, t]) => ({ id, name: t.name, group: t.group || '' })); }
  fit(o) { return !!o.bot && o.alive && !o.s.dead && o.s.hp > 0 && !o.s.air; }
  get models() { return this.map && this.laid; }
  // o: { token: who asks, what, yaw, pitch: where he looks }
  ask(o) {
    if (typeof o?.hold === 'boolean') return this.hold(o.hold);
    const p = typeof o?.token === 'string' && o.token && [...this.game.players.values()].find((q) => q.token === o.token), thing = Object.hasOwn(THINGS, o?.what) && THINGS[o.what]; if (!p || !thing) return NO('Unknown'); if (![o.yaw, o.pitch].every(Number.isFinite)) return NO('Unknown');
    if (!p.alive || (p.s.dead && !thing.down) || (p.s.air && !thing.air)) return NO('Not until you stand on the ground'); const kind = kindOf(o.what), begin = () => { if (kind === 'new') this.running = true; return thing.does(this, p, o.what === 'range' ? o : { yaw: o.yaw, pitch: clamp(o.pitch, -1.5, 1.5) }); };
    if (kind === 'follows' || (kind === 'adds' && !this.running)) return begin(); if (this.leaving) return NO('One moment'); if (!this.fresh(p)) return begin();
    return new Promise((done) => { setTimeout(() => done(this.game.players.get(p.id) === p && p.alive ? begin() : NO('Not until you stand on the ground')), 550); });   // (the vehicles go half a second later: remove)
  }
  // The last test ends: its vehicles, targets, soldiers and what they left lying about go, and he stands on the ground, whole. Houses and
  // models put down stay. True if there are vehicles that take a moment to go
  fresh(p) {
    const { game, map } = this, { s } = p, b = game.battle; this.running = false; clearInterval(p.refill); this.dismiss(); p.foe = null; if (s.ride || s.air || s.man || s.grap || s.swim || s.hp <= 0) { game.garage.out(p); spawnSoldier(s, map, [0, 0], landing(map, s.x, s.z)); } s.hp = 100; p.hurtAt = p.shotAt = -1e9;
    const cars = this.own, gone = this.order.filter((o) => o === 'car' || o === 'targets' || o.pads); this.order = this.order.filter((o) => !gone.includes(o)); if (gone.includes('targets')) game.practice.clear(); for (const o of gone) if (o.pads) this.releaseRange(o); const houses = new Set(gone.flatMap((o) => o.houses || [])); if (houses.size) game.build(map.houses.list.filter((h) => !houses.has(h))); if (cars) this.remove(cars);
    if (b) for (const q of [...b.bots.all()]) { if (b.rest === 'away') { b.bots.leave(q); continue; } Object.assign(q.bot, { ashore: null, free: false, crew: false, calm: 0, noAid: 0, patrol: null, request: null }); if (q.bot.hold === Infinity) q.bot.hold = 0; }
    if (b?.rest) { game.charges.clear(); game.sentries.clear(); game.screens.clear(); game.strikes.clear(); game.packs.list = []; game.combat.bullets = []; game.combat.nades = []; } return !!cars;
  }
  // to another place on the map, on his feet
  // the other player of the same split screen (the guest's name is the host's with -Guest)
  half(p) { const other = p.name.endsWith('-Guest') ? p.name.slice(0, -6) : p.name + '-Guest'; return [...this.game.players.values()].find((o) => o !== p && !o.bot && o.name === other); }
  go(p, to) { const { s } = p; if (s.hp <= 0 || s.ride) return NO('On your feet, please'); const at = landing(this.map, to.x + 3, to.z + 3); Object.assign(s, { x: Math.fround(at.x), z: Math.fround(at.z), y: Math.fround(groundAt(this.map, at.x, at.z, 1e4)), vx: 0, vy: 0, vz: 0 }); return YES('There'); }
  // to a military base: ours or theirs. where: 'yard', 'wake' in the barracks, 'drop' in the hangar, 'command' before the command building, 'gate' 25 m outside the front gate
  base(p, ours, where) {
    const { map } = this, { s } = p, forts = fortsOf(map), b = this.game.battle?.bases?.[(ours ? p.team : other(p.team)) - 1]; if (!forts.length || !b) return NO('No military base on this map: start the server without MAP'); if (s.hp <= 0 || s.ride) return NO('On your feet, please');
    const f = forts.reduce((m, q) => (Math.hypot(q.x - b.x, q.z - b.z) < Math.hypot(m.x - b.x, m.z - b.z) ? q : m)), y = yard(f), g = y.gates[0], out = (d, side = 0) => ({ x: g.x + Math.sin(g.yaw) * d - Math.cos(g.yaw) * side, z: g.z + Math.cos(g.yaw) * d + Math.sin(g.yaw) * side });
    const to = where === 'drop' ? y.drops[2] : where === 'wake' ? y.wakes[2] : where === 'command' ? y.command : where === 'yard' ? y.yard : out(25), h = heightAt(map, to.x, to.z); Object.assign(s, { x: Math.fround(to.x), z: Math.fround(to.z), y: Math.fround(groundAt(map, to.x, to.z, h + 1)), vx: 0, vy: 0, vz: 0, yaw: where === 'gate' ? g.yaw + Math.PI : to.yaw, man: 0 }); return { ...YES('There'), yaw: s.yaw };
  }
  // at a gun of ours, or beside our gate, with an enemy vehicle: beyond where the guns fire by themselves (man), or within it
  post(p, kind, man) {
    const { map } = this, { s } = p, team = p.team, g = map.guns?.filter((q) => q.kind === kind && q.team === team && q.hp > 0).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0]; if (!g) return NO(map.guns ? 'Those guns are gone: make them whole again' : 'No military base on this map: start the server without MAP'); if (s.hp <= 0 || s.ride) return NO('On your feet, please'); const old = map.cars.find((c) => c.prey === kind); if (!old && map.cars.length >= MOST_CARS) return NO(`${MOST_CARS} vehicles is the most: take some away first`);
    const K = KINDS[kind], sin = Math.sin(g.face), cos = Math.cos(g.face), at = (d, a = 0) => ({ x: g.x + sin * d + cos * a, z: g.z + cos * d - sin * a }), far = man ? g.reach + 25 : g.reach - 25; let spot = null; for (const a of [0, 12, -12, 25, -25, 40, -40, 55, -55]) for (const d of [far, far - 8, far + 8, ...(man ? [far + 20, far - 18] : [far - 20, far - 40])]) { if (spot) break; const q = at(d, a), y = heightAt(map, q.x, q.z), w = waterAt(map, q.x, q.z); if (Math.max(Math.abs(q.x), Math.abs(q.z)) > map.half - 30) continue; if (kind === AIR) { spot = q; break; } if ((w !== null && w > y - 0.2) || treeAt(map, q.x, q.z, 5) || Math.abs(heightAt(map, q.x + 3, q.z) - y) > 1 || Math.abs(heightAt(map, q.x, q.z + 3) - y) > 1 || meet(map, g.x + sin * 5, g.y, g.z + cos * 5, q.x, y + 1.6, q.z)) continue; spot = q; } if (!spot) return NO('No open ground before that gun');
    this.bring(p, false); const who = [...(this.game.battle?.bots.all() || [])].find((q) => q.team !== team && this.fit(q) && !q.s.ride); if (!who) return NO('No enemy to put in it');
    const c = kind === AIR ? newHeli(map, spot.x, spot.z, g.face + Math.PI / 2, 1) : newTank(map, spot.x, spot.z, g.face + Math.PI / 2); if (kind === AIR) aloft(map, c, spot.x, Math.max(heightAt(map, spot.x, spot.z), waterAt(map, spot.x, spot.z) ?? -1e9) + 45, spot.z, g.face + Math.PI / 2); c.idle = c.alone = 0; c.put = true; c.prey = kind; let at1 = map.cars.indexOf(old); if (old) { for (const id of old.seats) { const q = this.game.players.get(id); if (q) this.game.garage.out(q); } map.cars[at1] = c; } else { at1 = map.cars.push(c) - 1; this.own++; this.order.push('car'); }   // (the one from last time is used again)
    this.game.garage.out(who); Object.assign(who.s, { next: 0, act: 0, actT: 0, crouch: false, prone: false, air: 0 }); sit(map, who.s, { car: at1 + 1, seat: 0 }); who.bot.free = false; who.bot.in = who.bot.trip = null;
    const to = man ? at(kind === AIR ? -4.6 : -1.2) : at(7, 9); this.stand(p, to, man ? g.y0 : heightAt(map, to.x, to.z), g.face); if (man) Object.assign(s, { man: map.guns.indexOf(g) + 1, act: 0, actT: 0, next: 0, up: 0, heat: 0, crouch: false, prone: false, aim: false }); return { ...YES(man ? 'Yours: fire. E leaves it' : 'Watch the guns'), yaw: g.face };
  }
  stand(p, to, y, yaw) { Object.assign(p.s, { x: Math.fround(to.x), z: Math.fround(to.z), y: Math.fround(groundAt(this.map, to.x, to.z, y + 0.6)), vx: 0, vy: 0, vz: 0, yaw, man: 0 }); }
  wheel(p, yaw) { const a = this.car(p, { yaw }); if (!a.ok) return a; const { map } = this; map.cars.at(-1).seats[0] = 0; this.game.garage.out(p); Object.assign(p.s, { next: 0, act: 0, actT: 0, crouch: false, prone: false, air: 0 }); const c = map.cars.at(-1), x = c.x, z = c.z; stand(map, c, x, z, yaw); sit(map, p.s, { car: map.cars.length, seat: 0 }); return a; }
  // in a vehicle of ours that stands in the base, with so much fuel; up: in the air over it
  thirsty(p, kind, fuel, up = 0) {
    const { map } = this, { s } = p, side = sideOf(map), d = depotsOf(map).find((q) => q.kind === (kind === 1 ? FLIERS : WHEELS) && side(q.base) === p.team); if (!d) return NO('No military base on this map'); if (s.ride || s.hp <= 0) return NO('On your feet, please');
    const f = fortsOf(map)[d.base], i = map.cars.findIndex((c) => (c.kind || 0) === kind && c.hp > 0 && !c.seats.some(Boolean) && inside(f, c.x, c.z)), c = map.cars[i]; if (!c) return NO('None of ours stands in the base: wait for the next one'); const { tank } = yard(f);
    if (up) { aloft(map, c, c.x, heightAt(map, c.x, c.z) + up, c.z, heading(c)); c.idle = 0; } else if (kind !== 1) { stand(map, c, tank.x, tank.z, tank.yaw); for (const o of map.cars) if (o !== c && Math.hypot(o.x - tank.x, o.z - tank.z) < 5) stand(map, o, yard(f).cars[2].x, yard(f).cars[2].z, tank.yaw); }
    c.fuel = fuel; Object.assign(s, { next: 0, act: 0, actT: 0, crouch: false, prone: false, man: 0 }); sit(map, s, { car: i + 1, seat: 0 }); return { ...YES(fuel ? `${fuel} % left` : 'It sinks: steer it down'), yaw: heading(c) };
  }
  depot(p, kind) {
    const { map } = this, side = sideOf(map), d = depotsOf(map).find((q) => q.kind === kind && side(q.base) === p.team); if (!d) return NO('No military base on this map'); if (p.s.ride || p.s.hp <= 0) return NO('On your feet, please'); const to = yard(fortsOf(map)[d.base])[kind === FLIERS ? 'yard' : 'hangar'];
    const yaw = Math.atan2(d.x - to.x, d.z - to.z), a = this.as(p, ENGINEER); if (!a.ok) return a; this.stand(p, to, d.h.y, yaw); p.safeTill = this.game.tick + 5 * TICK_RATE; setTimeout(() => this.game.ruins.tell(d.h, d.h.b.map((_, n) => [n, GONE, 0]), 0, [d.x, d.h.y + 1, d.z]), 2500); return { ...a, said: 'In 2.5 seconds. You are an Engineer: build it up again with the tool (4)', yaw };
  }
  raid(p, how) {
    const { map } = this, { s } = p, g = map.guns?.filter((q) => q.kind === (how === 'air' || how === 'fly' ? AIR : ARMOUR) && q.team === other(p.team)).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0]; if (!g) return NO('No military base on this map: start the server without MAP'); if (s.hp <= 0 || s.ride) return NO('On your feet, please'); const S = Math.sin(g.face), C = Math.cos(g.face);
    if (how === 'air' || how === 'armour') { const back = how === 'air' ? -14 : 24, x = g.cx + S * back, z = g.cz + C * back, yaw = how === 'air' ? g.face : g.face + Math.PI, a = this.as(p, 2); if (!a.ok) return a; this.stand(p, { x, z }, heightAt(map, x, z), yaw); return { ...YES('One rocket (3) is enough. So is a breach pack, as Assault'), yaw }; }
    let a = null, yaw = 0; const was = { x: s.x, z: s.z }, y0 = s.y; for (const d of how === 'fly' ? [220] : [120, 110, 130, 100, 150]) for (const o of [0, 30, -30, 60, -60]) { if (a?.ok) break; const edge = map.half - 45, x = clamp(g.x + S * d + C * o, -edge, edge), z = clamp(g.z + C * d - S * o, -edge, edge); yaw = Math.atan2(g.x - x, g.z - z); this.stand(p, { x, z }, heightAt(map, x, z), yaw); a = how === 'fly' ? this.heli(p, { yaw }, { up: 90, seat: 0 }) : how === 'car' ? this.wheel(p, yaw) : this.tank(p, { yaw }, { d: 0, seat: 0 }); } if (!a.ok) this.stand(p, was, y0, yaw); return a.ok ? { ...YES(how === 'fly' ? `Their guns reach ${Math.round(g.reach)} m, and 150 m up` : `Their guns reach ${Math.round(g.reach)} m`), yaw } : a;
  }
  // Search for a clear firing lane. Distance is measured downrange to the
  // target line, including in the mixed layout where objects sit side by side.
  rangeSite(p, yaw, target, distance, old) {
    const map = { ...this.map };
    if (old) {
      map.cars = map.cars.filter((_, i) => i < old.first || i >= old.first + old.cars);
      if (old.houses.length) setHouses(map, map.houses.list.filter(h => !old.houses.includes(h)));
    }
    const mixed = target === 'mix', preset = target === 'preset', all = mixed || preset;
    const kinds = all ? ['tank', 'car', 'heli'] : ['tank', 'car', 'heli'].filter(k => k === target);
    const open = ({ x, z, y }, r) => Math.max(Math.abs(x), Math.abs(z)) < map.half - 12 &&
      (waterAt(map, x, z) ?? -Infinity) <= y && !treeAt(map, x, z, r) &&
      !map.cars.some(c => Math.hypot(c.x - x, c.z - z) < r + 6) &&
      !map.houses?.list.some(h => Math.hypot(h.x - x, h.z - z) < h.r + r);
    const origin = old?.start || p.s;
    for (let i = 0; i < 2400; i++) {
      const a = i * 2.4, radius = 10 * Math.sqrt(i);
      const angle = i < 60 ? yaw : yaw + i * 0.73, sin = Math.sin(angle), cos = Math.cos(angle);
      const at = (side, d = distance) => {
        const x = origin.x + radius * Math.sin(a) + d * sin + side * cos;
        const z = origin.z + radius * Math.cos(a) + d * cos - side * sin;
        return { x, z, y: heightAt(map, x, z) };
      };
      const start = at(0, 0);
      if (!open(start, 1)) continue;
      const men = preset ? [at(-6, 18), at(-4, 18), at(-5, 19.6), at(6, 18)] :
        mixed ? [at(-6), at(-4.5), at(-3), at(5)] :
        target === 'group' ? [at(-1.5), at(0), at(1.5)] : target === 'soldier' ? [at(0)] : [];
      const pads = kinds.map((kind, j) => ({ kind, ...(preset ? at([-21, 0, 22][j], 33) : at(mixed ? [-15, 13, 26][j] : 0)) }));
      const visible = q => !meet(map, start.x, start.y + 1.6, start.z, q.x, q.y + 1, q.z);
      if (men.some(q => !open(q, 0.6) || !visible(q)) ||
          pads.some(q => !open(q, { tank: 5, car: 3, heli: 7 }[q.kind]) || !visible(q))) continue;
      const houses = [];
      if (all || target === 'house') {
        const site = preset ? at(-12, 47) : at(mixed ? -30 : 0);
        if (!visible(site)) continue;
        const h = place(map, { ...site, type: 'house', seed: 42, t: Math.round(angle / (Math.PI / 8) + 8) & 15, face: 0 });
        if (!h || !this.clear(h, map)) continue;
        houses.push(raise(h));
      }
      return { start, men, pads, yaw: angle, houses, cars: pads.length, first: old?.first ?? map.cars.length, target, distance };
    }
  }
  releaseRange(r, keep = []) {
    const { game } = this, b = game.battle;
    for (const q of r.enemies) {
      if (keep.includes(q) || game.players.get(q.id) !== q) continue;
      q.bot.patrol = null;
      q.bot.hold = 0;
      if (b.rest === 'away' && q.bot.called) b.bots.leave(q);
      else if (!q.s.ride) b.bots.wake(q, null);
    }
  }
  range(p, { yaw: facing, target = 'preset', distance = 25, reset, moving = false }) {
    const { game, map } = this, b = game.battle;
    if (!b || b.winner) return NO('Start a battle first');
    if (!p.s.hp || p.s.ride || p.s.man) return NO('Stand on foot first');
    if (this.leaving) return NO('Wait for the vehicles to clear');
    const old = this.order.find(o => o.pads);
    if (reset && !old) return NO('Start a shooting range in Testing first');
    if (typeof target !== 'string' || (target !== 'preset' && !Object.hasOwn(TARGETS, target)) || !DISTANCES.includes(distance)) return NO('Invalid range selection');
    const same = old && (reset || (old.target === target && old.distance === distance));
    const previous = old ? map.cars.slice(old.first, old.first + old.cars) : [];
    if (previous.some(c => c.seats.some(Boolean))) return NO('Empty the range vehicles first');
    const r = same ? old : this.rangeSite(p, old?.yaw ?? facing, target, distance, old);
    if (!r) return NO('No clear lane here. Try a shorter distance or move to open ground');
    const { first, pads, start, yaw, men, houses } = r;
    const delta = pads.length - previous.length;
    if (delta && first + previous.length !== map.cars.length) return NO('Remove vehicles added after the range first');
    if (map.cars.length + delta > MOST_CARS || (map.houses?.list.length || 0) + houses.length - (old?.houses.length || 0) > MOST_HOUSES) return NO('Clear test vehicles or houses first');
    const team = other(p.team);
    if (b.rest === 'away') {
      for (let n = [...b.bots.all()].filter(q => q.team === team).length; n < men.length; n++) b.bots.add(team).bot.called = true;
    }
    const enemies = [...b.bots.all()].filter(q => q.team === team).slice(0, men.length);
    if (enemies.length < men.length) return NO('Too few enemy bots. Choose All bots away and try again');
    if (b.rest !== 'still') this.hold(true);
    if (old) {
      this.releaseRange(old, enemies);
      const near = q => [...old.men, ...old.pads, ...old.houses].some(o => Math.hypot(q.x - o.x, q.z - o.z) < 12);
      for (const cell of map.fire.keys()) {
        const [x, z] = midOf(map, cell);
        if (near({ x, z })) { map.fire.delete(cell); game.fire.by.delete(cell); }
      }
      for (const q of game.charges.list) if (previous.includes(q.on) || (q.by === p && near(q))) game.charges.drop(q);
    }
    if (!reset) r.moving = moving === true;
    r.enemies = enemies;
    if (same) {
      for (const h of houses) game.ruins.mend(h);
    } else {
      if (old) this.order[this.order.indexOf(old)] = r;
      else this.order.push(r);
      if (old?.houses.length || houses.length) game.build([...(map.houses?.list || []).filter(h => !old?.houses.includes(h)), ...houses]);
    }
    this.own += delta;
    map.cars.splice(first, previous.length, ...pads.map(({ x, z, kind }) => {
      const c = { tank: newTank, car: newCar, heli: newHeli }[kind](map, x, z, yaw + Math.PI / 2);
      return Object.assign(c, { idle: 0, alone: 0, put: true });
    }));
    men.forEach((at, i) => {
      const q = enemies[i];
      game.garage.out(q);
      spawnSoldier(q.s, map, [0, 0], at);
      game.combat.fresh(q);
      q.alive = true;
      q.safeTill = 0;
      q.bot.patrol = r.moving ? { x: at.x, z: at.z, direction: 1, elapsed: 0, width: r.men.length > 3 ? 2 : 4 } : null;
      Object.assign(q.bot, { yaw: yaw + Math.PI, pitch: 0, free: false, trip: null, in: null, foe: null, hold: b.rest === 'away' ? Infinity : 0 });
    });
    this.stand(p, start, start.y, yaw);
    restock(p.s);
    const aim = men[0] || pads[0] || houses[0];
    const pitch = Math.atan2(aim.y - start.y - 0.5, Math.hypot(aim.x - start.x, aim.z - start.z));
    return { pitch, ...YES(r.target === 'preset' ? 'Explosives range ready' : TARGETS[r.target] + ' · ' + r.distance + ' m · Ammo full'), yaw };
  }
  car(p, { yaw }) {
    const { map } = this, { s } = p, sin = Math.sin(yaw), cos = Math.cos(yaw), edge = map.half - 16; if (map.cars.length >= MOST_CARS) return NO(`${MOST_CARS} cars is the most`); if (this.leaving) return NO('One moment');
    for (let d = s.ride ? 9 : 6; d <= 14; d++) { const x = s.x + sin * d, z = s.z + cos * d, w = waterAt(map, x, z); if (Math.max(Math.abs(x), Math.abs(z)) > edge || (w !== null && w > heightAt(map, x, z) + 0.5) || Math.abs(heightAt(map, x, z) - s.y) > 6) continue;
      if ([-2.2, 0, 2.2].some((a) => treeAt(map, x + sin * a, z + cos * a, 1.3)) || map.cars.some((c) => Math.hypot(c.x - x, c.z - z) < 5.8)) continue; const c = newCar(map, x, z, yaw); if (!upright(c)) continue;
      c.idle = c.alone = 0; c.put = true; map.cars.push(c); this.own++; this.order.push('car'); return YES(`Patrol car, ${map.cars.length} of ${MOST_CARS}`); }
    return NO('No room in front of you');
  }
  // a car with him at the gun on its roof; driven: a bot of his side at the wheel, who goes where bots go
  roof(p, l, driven = false) {
    const { map, game } = this, { s } = p; if (s.ride || s.hp <= 0) return NO('On your feet, please'); if (driven) this.bring(p, true); const q = driven && [...game.players.values()].filter((o) => o !== p && o.team === p.team && this.fit(o) && !o.s.ride).sort((a, b) => Math.hypot(a.s.x - s.x, a.s.z - s.z) - Math.hypot(b.s.x - s.x, b.s.z - s.z))[0]; if (driven && !q) return NO('No bot of your side is on foot just now'); const a = this.car(p, l); if (!a.ok) return a;
    for (const [o, seat] of [[p, 4], ...(q ? [[q, 0]] : [])]) { game.garage.out(o); Object.assign(o.s, { next: 0, act: 0, actT: 0, crouch: false, prone: false }); sit(map, o.s, { car: map.cars.length, seat }); } if (q) { q.bot.free = true; Object.assign(q.bot, { in: null, trip: null, foe: null, way: null }); }
    return YES(q ? `${q.name} drives, you have the gun` : 'You have the gun');
  }
  // left front, right front, left rear, right rear: the first that is better than that
  puncture(p, l, to) { return this.with(p, l, (c) => { if (c.kind || c.hp <= 0) return NO('Not a car'); const i = CAR.wheels.findIndex((_, k) => tyre(c, k) < to); if (i < 0) return NO('None left'); setTyre(c, i, to); return YES(`${['Left front', 'Right front', 'Left rear', 'Right rear'][i]}: ${to === TYRE.OFF ? 'off' : 'flat'}`); }); }
  // four cars side by side with five in each, or as many bots of his side as there are: what they cost to draw
  convoy(p, l) {
    const { map, game } = this, { s } = p; if (s.ride || s.hp <= 0) return NO('On your feet, please'); if (map.cars.length + 4 > MOST_CARS) return NO('Too many vehicles: take some away first'); let n = 0; const from = map.cars.length;
    for (let k = 0; k < 4; k++) { const side = (k - 1.5) * 5.9, at = { s: { ...s, ride: 0, x: s.x + Math.cos(l.yaw) * side, z: s.z - Math.sin(l.yaw) * side } }; if (this.car(at, l).ok) n++; } if (!n) return NO('No room in front of you'); const all = () => [...game.players.values()].filter((o) => o !== p && o.team === p.team && this.fit(o) && !o.s.ride && !o.target), b = game.battle; if (b?.rest === 'away') while (all().length < n * 5 && game.players.size < 32) b.bots.add(p.team).bot.called = true;
    const crew = all(); for (let i = 0; i < n * 5 && crew.length; i++) { const q = crew.pop(); game.garage.out(q); Object.assign(q.s, { next: 0, act: 0, actT: 0, crouch: false, prone: false }); q.bot.calm = game.tick + 60 * TICK_RATE; q.bot.in = q.bot.trip = null; sit(map, q.s, { car: from + 1 + (i % n), seat: (i / n | 0) === 1 ? 4 : (i / n | 0) > 1 ? (i / n | 0) - 1 : 0 }); } return YES(`${n} cars, ${Math.min(n * 5, map.cars.slice(from).reduce((a, c) => a + c.seats.filter(Boolean).length, 0))} people in them`);
  }
  // a helicopter: standing ahead; up: in the air there, seat: with him in it. One without a pilot keeps its place (hold, garage.js)
  // (whole again first, so that it can be done over and over)
  strike(p, look, at) { return this.with(p, look, (c) => { if (!c.kind || c.kind === 2 || c.hp <= 0) return NO('Not a helicopter'); c.hp = 100; const [x, y, z] = onCar(c, at); this.game.combat.blast(BOOM.rocket, x, y, z, p, true); return YES(`${Math.round(c.hp)} left`); }); }
  heli(p, { yaw }, { up = 0, seat = -1, d = 14, kind = 1, crew = 0, sides = false, first = 1, flees = false, bobs = false } = {}) {
    const { map } = this, { s } = p; if (map.cars.length >= MOST_CARS) return NO(`${MOST_CARS} vehicles is the most`); if (this.leaving) return NO('One moment'); if (s.hp <= 0 || (s.ride && !(s.hold && seat >= 0))) return NO('On your feet, please');
    for (const turn of up > 15 && !sides ? [0] : [0, 0.35, -0.35, 0.7, -0.7, 1.2, -1.2, 1.9, -1.9, 2.8]) for (let far = d; far < d + (kind === LIFT ? 100 : 40); far += 2) { const x = s.x + Math.sin(yaw + turn) * far, z = s.z + Math.cos(yaw + turn) * far, w = waterAt(map, x, z), y = heightAt(map, x, z); if (Math.max(Math.abs(x), Math.abs(z)) > map.half - 40) break; if (map.cars.some((c) => Math.hypot(c.x - x, c.z - z) < (kind === LIFT || c.kind === LIFT ? 20 : 12) && Math.abs(c.y - y - up) < 8)) continue;
      if ((up < 15 || sides) && ((w !== null && w > y - 0.3) || treeAt(map, x, z, kind === LIFT ? 12 : 8) || [[5, 0], [-5, 0], [0, 5], [0, -5]].some(([a, b]) => Math.abs(heightAt(map, x + a, z + b) - y) > 1.1) || (map.houses && map.houses.list.some((h) => Math.hypot(h.x - x, h.z - z) < h.r + (kind === LIFT ? 13 : 7))))) continue;
      const c = newHeli(map, x, z, up ? yaw : yaw + Math.PI / 2, kind); if (up) aloft(map, c, x, Math.max(y, w ?? -1e9) + up, z, seat < 0 ? yaw + Math.PI / 2 : yaw); c.idle = c.alone = 0; c.put = true; if (up && seat) c.hold = { yaw: heading(c), flees, bobs }; if (kind === LIFT && up && seat >= CREW && !(sides && up > 10)) c.ramp = c.open = 1; if (sides) c.sides = c.slid = 1; map.cars.push(c); this.own++; this.order.push('car'); if (seat >= 0) { this.game.garage.out(p); Object.assign(s, { next: 0, act: 0, actT: 0, crouch: false, prone: false }); sit(map, s, { car: map.cars.length, seat }); }
      if (crew) this.bring(p, true, crew); for (const q of [...this.game.players.values()].filter((o) => o !== p && this.fit(o) && !o.s.ride && o.team === p.team).slice(0, crew)) { const k = [0, 1, 2, 3, 4, 5, 6].map((n) => n + first).find((n) => !c.seats[n]); Object.assign(q.s, { next: 0, act: 0, actT: 0, crouch: false, prone: false }); q.bot.free = true; sit(map, q.s, { car: map.cars.length, seat: k }); }
      if (sides && seat < 0 && !up) { const h = heading(c), x = c.x + Math.cos(h) * 7 + Math.sin(h) * 1.25, z = c.z - Math.sin(h) * 7 + Math.cos(h) * 1.25, face = Math.atan2(-Math.cos(h), Math.sin(h)); this.stand(p, { x, z }, heightAt(map, x, z), face); return { ...YES('Walk or jump in by the side door'), yaw: face, pitch: 0 }; }   // (in front of its open door)
      if (kind === LIFT) return YES(seat < 0 ? 'Transport helicopter' : seat >= CREW ? 'You are in the hold' : seat ? 'You are at the gun' : 'You have it'); return YES(seat < 0 ? 'Helicopter' : seat ? 'You are the gunner' : 'You have it'); }
    return NO('No level place in front of you');
  }
  // flares and nothing after them: one of each colour, each further off
  flares(p, { yaw }) {
    const { map } = this, { s } = p; let n = 0; [[1, 20, 0.12], [2, 70, -0.1], [3, 160, 0.08], [4, 300, -0.05]].forEach(([call, d, a]) => { const tx = s.x + Math.sin(yaw + a) * d, tz = s.z + Math.cos(yaw + a) * d; if (Math.max(Math.abs(tx), Math.abs(tz)) > map.half - 5) return; n++; writeFlare(this.game.events.push(), NOBODY, { call, x: s.x, y: s.y + 1.95, z: s.z, tx, ty: Math.max(heightAt(map, tx, tz), waterAt(map, tx, tz) ?? -1e9), tz }); });
    return n ? YES('Look ahead') : NO('The edge of the map is there: look another way');
  }
  // out of a base, to the nearest flag (not among its walls)
  afield(p) { const { map, game } = this, { s } = p, home = game.battle.bases.find((b) => Math.hypot(b.x - s.x, b.z - s.z) < 100); if (home) { const f = [...game.battle.places].sort((a, b) => Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z))[0], a = Math.atan2(home.x - f.x, home.z - f.z), at = landing(map, f.x + Math.sin(a) * 14, f.z + Math.cos(a) * 14); this.stand(p, at, heightAt(map, at.x, at.z), wrapAngle(a + Math.PI)); } }
  // a vehicle with bots who really drive, fly and fight (server/crews.js). mine: my seat in it, or an enemy's; crew: how many bots
  crewed(p, { yaw }, { kind, d = 16, crew = 1, mine = -1, ours = mine >= 0 }) {
    const { map, game } = this, { s } = p; if (!game.battle) return NO('Only in a battle'); if (map.cars.length + 1 > MOST_CARS) return NO('Too many vehicles: take some away first'); if (s.ride || s.hp <= 0 || s.air) return NO('On your feet, please');
    this.afield(p);
    this.bring(p, ours, crew); const who = [...game.battle.bots.all()].filter((q) => this.fit(q) && !q.s.ride && (ours ? q.team === p.team : q.team !== p.team)).slice(0, crew); if (!who.length) return NO(ours ? 'No bot of ours is free: Match, Bots back' : 'No enemy is free: Match, Bots back');
    for (let far = d; far > d * 0.4 && far < d + (mine >= 0 ? 180 : 80); far += d > 40 ? -4 : 4) for (const a of [0, 0.25, -0.25, 0.5, -0.5, 0.9, -0.9, 1.4, -1.4, 2.2, -2.2]) {
      const x = s.x + Math.sin(yaw + a) * far, z = s.z + Math.cos(yaw + a) * far, w = waterAt(map, x, z), y = heightAt(map, x, z), wide = kind === LIFT ? 13 : kind === 1 ? 9 : 5; if (Math.max(Math.abs(x), Math.abs(z)) > map.half - 40 || (w !== null && w > y - 0.2) || treeAt(map, x, z, wide) || map.cars.some((c) => Math.hypot(c.x - x, c.z - z) < wide + 8) || map.houses?.list.some((h) => Math.hypot(h.x - x, h.z - z) < h.r + wide) || [[4, 0], [-4, 0], [0, 4], [0, -4]].some(([u, v]) => Math.abs(heightAt(map, x + u, z + v) - y) > 1.4)) continue;
      const up = kind === 1 && mine < 0, c = !kind ? newCar(map, x, z, yaw + Math.PI / 2) : kind === 2 ? newTank(map, x, z, ours ? yaw : yaw + Math.PI) : newHeli(map, x, z, yaw + Math.PI, kind); if (up) aloft(map, c, x, y + 45, z, yaw + Math.PI); c.idle = c.alone = 0; c.put = true; map.cars.push(c); this.own++; this.order.push('car'); const put = (q, seat) => { game.garage.out(q); Object.assign(q.s, { next: 0, act: 0, actT: 0, crouch: false, prone: false, air: 0 }); sit(map, q.s, { car: map.cars.length, seat }); };
      if (mine >= 0) put(p, mine); for (const q of who) { const seat = kind === LIFT ? [0, 3, 4, 5, 6, 7, 8, 9, 1, 2].find((k) => !c.seats[k]) : [0, 1, 2].find((k) => !c.seats[k]); put(q, seat); Object.assign(q.bot, { crew: true, free: true, calm: 0, in: null, trip: null }); } this.game.garage.told(); return YES(ours ? `${who[0].name} ${kind === 1 || kind === LIFT ? 'flies' : 'drives'}` : `${who[0].name} is coming for you`);
    } return NO('No open ground there: look another way');
  }
  // he sits in a vehicle, and n enemies of one class who really fight stand d metres ahead (server/hunters.js)
  hunted(p, l, { kind, n = 3, kit = 2, d = 62 }) {
    const { map, game } = this, { s } = p; if (!game.battle) return NO('Only in a battle'); if (s.ride || s.hp <= 0 || s.air) return NO('On your feet, please'); this.afield(p); this.bring(p, false, n);
    const got = kind === 2 ? this.tank(p, l, { seat: 0 }) : kind === 1 ? this.heli(p, l, { up: 40, seat: 0 }) : this.atWheel(p, l); if (!got.ok) return got; const c = map.cars[s.ride - 1], who = [...game.battle.bots.all()].filter((q) => this.fit(q) && !q.s.ride && q.team !== p.team).slice(0, n); if (!who.length) return NO('No enemy is free: Match, Bots back');
    const { nav, bots } = game.battle, seen = (a, r) => { const x = c.x + Math.sin(a) * r, z = c.z + Math.cos(a) * r; return nav.open(x, z) && bots.motor.crews.sees(map, null, [x, heightAt(map, x, z) + 1.6, z], p, c, r, game.tick); };
    let yaw = l.yaw; if (kind !== 1) for (const [a, k] of [0, 0.3, -0.3, 0.6, -0.6, 1, -1, 1.5, -1.5].flatMap((a) => [[a, 1], [a, 0.75], [a, 0.55]])) if (seen(l.yaw + a + (d < 0 ? Math.PI : 0), Math.abs(d) * k)) { yaw = l.yaw + a; d *= k; break; }   // (from where they see it)
    who.forEach((q, k) => { const side = (k - (n - 1) / 2) * 8, X = c.x + Math.sin(yaw) * d + Math.cos(yaw) * side, Z = c.z + Math.cos(yaw) * d - Math.sin(yaw) * side; this.armed(q, kit, X, Z, Math.atan2(c.x - X, c.z - Z)); Object.assign(q.bot, { hold: 0, free: true }); }); return YES(kit ? 'They have rocket launchers' : 'He has breach packs');
  }
  // a bot as one of a certain class, put on his feet there
  armed(q, kit, x, z, yaw) { const { map, game } = this, at = landing(map, x, z); q.kit = q.s.kit = kit; spawnSoldier(q.s, map, [0, 0], at); q.s.kit = kit; game.combat.fresh(q); q.safeTill = 0; this.stand(q, at, heightAt(map, at.x, at.z), yaw); Object.assign(q.bot, { yaw, pitch: 0, foe: null, seen: null, trip: null, in: null, hunt: null, creep: null, raid: null, mend: null, mendAt: 0, post: null, gunAt: 0, bold: 0.9, calm: 0, with: null }); }
  // Engineers of ours at work by themselves (server/engineers.js): on what he sits in
  mender(p, l, what) {
    const { map, game } = this, { s } = p; if (!game.battle) return NO('Only in a battle'); if (s.ride || s.hp <= 0 || s.air) return NO('On your feet, please'); this.afield(p); const q = this.handy(p); if (!q) return NO('No bot of ours is free: Match, Bots back'); const got = what === 'tank' ? this.tank(p, l, { seat: 0, hp: 45 }) : this.atWheel(p, l); if (!got.ok) return got;
    const c = map.cars[s.ride - 1], { nav } = game.battle; if (what === 'tyres') { setTyre(c, 0, TYRE.FLAT); setTyre(c, 3, TYRE.OFF); c.hp = 80; } let at = [c.x + 6, c.z + 6]; for (const a of [0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4, 3.1]) { const x = c.x + Math.sin(l.yaw + a) * 16, z = c.z + Math.cos(l.yaw + a) * 16; if (nav.free(x, z, c.x, c.z)) { at = [x, z]; break; } }
    this.armed(q, ENGINEER, ...at, Math.atan2(c.x - at[0], c.z - at[1])); Object.assign(q.bot, { free: true, hold: 0, gunAt: Infinity }); return YES(`${q.name} is an Engineer. Stay in it, and stand still`);
  }
  handy(p) { this.bring(p, true); return [...this.game.battle.bots.all()].find((q) => this.fit(q) && !q.s.ride && q.team === p.team && this.game.battle.squads.mates(p, q)) || [...this.game.battle.bots.all()].find((q) => this.fit(q) && !q.s.ride && q.team === p.team); }
  // on foot, and he looks on: at a flag, or at the fuel of our hangar
  engineer(p, what) {
    const { map, game } = this, { s } = p, b = game.battle; if (!b) return NO('Only in a battle'); if (s.ride || s.hp <= 0 || s.air) return NO('On your feet, please'); let to = null, look = null; const near = [...b.flags].sort((a, c) => Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(c.x - s.x, c.z - s.z));
    if (what === 'depot') { const d = depotsOf(map).find((q) => q.kind === WHEELS && sideOf(map)(q.base) === p.team); if (!d) return NO('No military base on this map: start the server without MAP'); game.depots.end(d); game.depots.goes = game.depots.goes.filter((q) => q.d.h !== d.h); to = d; look = d; }
    else if (what === 'gun') to = near[0];
    else for (const f of near) { let least = 17; for (const h of map.houses?.list || []) h.b.forEach((q) => { if (q.f || q.st || q.m || q.k !== K.wall) return; const [x, y, z] = spot(h, q), [u, v] = [[0, 1], [1, 0], [0, -1], [-1, 0]][q.s], [X, Z] = toWorld(h, x + u * (M.cell / 2 + 0.3), z + v * (M.cell / 2 + 0.3)), d = Math.hypot(X - f.x, Z - f.z); if (d < least && b.nav.open(...toWorld(h, x + u * (M.cell / 2 + 2.2), z + v * (M.cell / 2 + 2.2)))) { least = d; to = f; look = { x: X, z: Z, y: h.y + y + 1.2 }; } }); if (to) break; }
    if (!to) return NO('No house by a flag on this map'); const q = this.handy(p); if (!q) return NO('No bot of ours is free: Match, Bots back');
    let at = null; for (const r of what === 'depot' ? [9, 11, 7, 13, 6] : [5, 7, 3, 9]) { for (let k = 0; k < 16 && !at; k++) { const a = k * Math.PI / 8, x = to.x + Math.sin(a) * r, z = to.z + Math.cos(a) * r; if ((what === 'depot' ? b.bots.engineers.straight({ x, z }, to.x + Math.sin(a) * 4, to.z + Math.cos(a) * 4) : b.nav.open(x, z) && b.nav.free(x, z, to.x + Math.sin(a) * 4, to.z + Math.cos(a) * 4)) && !(look && b.bots.engineers.shut(map, x, z, look.x, (look.y ?? heightAt(map, look.x, look.z) + 1.2), look.z, look.h))) at = { x, z }; } if (at) break; } at ||= to; const X = (look || to).x, Z = (look || to).z, yaw = Math.atan2(X - at.x, Z - at.z);
    const mine = what === 'depot' ? at : landing(map, at.x + 1.5, at.z + 1.5); this.stand(p, mine, heightAt(map, mine.x, mine.z), yaw); this.armed(q, ENGINEER, at.x, at.z, yaw); if (what === 'depot') { const by = { x: at.x + Math.sin(yaw) * 1.5, z: at.z + Math.cos(yaw) * 1.5 }; this.stand(q, by, heightAt(map, by.x, by.z), yaw); } Object.assign(q.bot, { free: true, hold: 0, gunAt: what === 'gun' ? 0 : Infinity }); if (what === 'wall') game.ruins.blast(BOOM.rocket, look.x, look.y, look.z, null);
    return { ...YES(what === 'gun' ? `${q.name} looks for a place for it` : `${q.name} is on to it`), yaw, pitch: 0 };
  }
  // a Recon by himself at a lookout or a window (server/lookouts.js, fieldcraft.js): ours, and he looks on; or theirs, and he stands at the flag
  // before a window of a house near by, another one each time, so that its glass is whole
  // into the air over where he stands: falling (2) or already under his parachute (3)
  drop(p, { yaw }, up, air) {
    const { s } = p, { map } = this; if (s.ride || s.hp <= 0) return NO('On your feet, please'); if (!p.bot && this.game.battle) this.afield(p); Object.assign(s, { y: heightAt(map, s.x, s.z) + up, air, up: air === 3 ? 100 : 0, grounded: false, vx: Math.sin(yaw) * 9, vz: Math.cos(yaw) * 9, vy: air === 3 ? -5 : -20, yaw, act: 0, actT: 0, next: 0, crouch: false, prone: false, ox: 0, oz: 0, ex: 0, ey: 0, ez: 0 }); return YES(air === 3 ? 'Steer with left and right; back brakes' : 'Forward and look down to dive; Jump opens the parachute');
  }
  // bots in the air ahead of him, of his side or of both
  drops(p, l, n, up) {
    const { s } = p, { game } = this; if (!game.battle) return NO('Only in a battle'); if (s.ride || s.hp <= 0 || s.air) return NO('On your feet, please'); this.bring(p, n < 5, n); this.afield(p); const all = [...game.battle.bots.all()].filter((o) => this.fit(o) && !o.s.ride && (n > 4 || o.team === p.team)).slice(0, n); if (!all.length) return NO('No bot is free: Match, Bots back');
    all.forEach((o, i) => { const a = s.yaw + (i % 4 - 1.5) * 0.22, d = 30 + Math.floor(i / 4) * 16 + i % 3 * 5; this.stand(o, { x: s.x + Math.sin(a) * d, z: s.z + Math.cos(a) * d }, s.y, a + Math.PI); this.drop(o, { yaw: a + Math.PI + i * 0.3 }, up + i * 7, 2); }); return { ...YES(`${all.length} in the air: look up`), yaw: s.yaw, pitch: 0.5 };
  }
  window(p, inside, floor = 0) {
    const { map } = this, { s } = p; if (s.hp <= 0 || s.ride || s.air) return NO('On your feet, please'); const all = [];
    for (const h of map.houses?.list || []) if (!army(h.m)) h.b.forEach((b, n) => {
      if (b.k !== K.window || b.st || b.f !== floor) return; const [sx, sy, sz] = spot(h, b), at = (w) => { const [u, v] = quarter(b.s, 0, w); return toWorld(h, sx + u, sz + v); }, [x, z] = at(inside ? 0.1 : 6), [a, c] = at(1.5), yaw = Math.atan2(a - x, c - z), y = groundAt(map, x, z, h.y + sy + 0.3), [ex, ez] = at(inside ? 0.6 : 2.5);
      if (Math.abs(y - h.y - sy) > 0.65 || !windowFor(map, { ...newSoldier(), x: ex, z: ez, y: groundAt(map, ex, ez, h.y + sy + 0.3), grounded: true, yaw }, { yaw, mx: 0, mz: 0 })) return; all.push({ x, z, y, yaw, d: Math.hypot(h.x - s.x, h.z - s.z) });
    });
    if (!all.length) return NO('No such window here: put a house down first, under Houses'); all.sort((a, b) => a.d - b.d); this.panes = (this.panes ?? -1) + 1; const q = all[this.panes % Math.min(all.length, 24)]; this.stand(p, q, q.y, q.yaw); return { ...YES(inside ? 'Jump takes you out' : 'Run and hold jump, or go close and jump'), yaw: q.yaw, pitch: 0 };
  }
  observer(p, { ours, window = false, climbs = false }) {
    const { map, game } = this, { s } = p, b = game.battle; if (!b) return NO('Only in a battle'); if (s.ride || s.hp <= 0 || s.air) return NO('On your feet, please'); const { craft } = b.bots, far = (o) => Math.hypot(o.x - s.x, o.z - s.z); let f = -1, at = null, stand = null;
    if (window) { let least = Infinity; for (const [n, flag] of b.flags.entries()) for (const h of map.houses?.list || []) { if (army(h.m) || Math.hypot(h.x - flag.x, h.z - flag.z) > 24 || far(h) >= least) continue; least = far(h); f = n; at = h; } if (!at) return NO('No house by a flag on this map'); }
    else { let least = Infinity; craft.lookouts.places.forEach((list, n) => { for (const o of list) if (o.lies && far(o) < least) { least = far(o); f = n; at = o; } }); if (!at) return NO(craft.lookouts.run ? 'Not looked for yet: try again in some seconds' : 'No lookout on this map'); }
    this.bring(p, ours); const q = [...b.bots.all()].find((o) => this.fit(o) && !o.s.ride && (o.team === p.team) === ours); if (!q) return NO(`No ${ours ? 'bot of ours' : 'enemy'} is free: Match, Bots back`); const flag = b.flags[f], l = Math.hypot(flag.x - at.x, flag.z - at.z), u = (flag.x - at.x) / l, v = (flag.z - at.z) / l;
    const open = (x, z, r0) => { for (let r = r0; r < r0 + 14; r += 2) for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6, X = x + Math.sin(a) * r, Z = z + Math.cos(a) * r; if (b.nav.open(X, Z) && (window || at.field[b.nav.at(X, Z)] < Infinity)) return { x: X, z: Z }; } return { x, z }; }, from = window ? open(at.x, at.z, at.r + 3) : open(at.x - u * 6, at.z - v * 6, 5); stand = window ? open(flag.x, flag.z, 4) : ours ? open(at.x - u * 5 - v * 2.5, at.z - v * 5 + u * 2.5, 0) : open(flag.x, flag.z, 1);
    q.squad = (p.squad + 1) % 4; this.armed(q, 3, from.x, from.z, Math.atan2(u, v)); Object.assign(q.bot, { free: true, hold: 0, climbs, wants: { f, window, till: Infinity, to: window ? stand : null }, lookAt: 0, indoors: 0, watch: null, watched: null, house: null, lie: null, lieAt: 0 }); b.bots.squads.set(b.squads.key(q), { flag: f, till: Infinity, took: Infinity }); if (!window) craft.lookouts.send(q, at, game.tick);
    const see = at, yaw = Math.atan2(see.x - stand.x, see.z - stand.z); this.stand(p, landing(map, stand.x, stand.z), 1e4, yaw); return { ...YES(window ? `${q.name} is on the way to a window` : ours ? `${q.name} watches flag ${letter(f)}` : `${q.name} is over there, ${Math.round(l)} m off`), yaw, pitch: 0 };
  }
  // lying down: an enemy with a machine gun some way off, or a mate who does as he does
  // a fire as it would be so many seconds after it was lit at (x, z): it runs with the wind, slower against it
  blaze(p, x, z, secs) {
    const { map, game } = this, { fire } = game; if (fire.dry() <= 0) return NO('Too wet to burn'); const now = fire.now, list = [], R = secs * 1.6;
    for (let j = -R; j <= R; j += PLOT) for (let i = -R; i <= R; i += PLOT) {
      const c = plotOf(map, x + i, z + j), d = Math.hypot(i, j), age = secs - d / (0.55 * (1 + 0.8 * (d ? (i * 0.83 + j * 0.55) / d : 0))); if (age > 0 && fuel(map, c)) list.push([c, Math.round(age + Math.random() * 2)]);
    }
    if (!list.length) return NO('Nothing burns there'); map.fire.clear(); fire.by.clear();
    for (const [c, age] of list.sort((a, b) => b[1] - a[1]).slice(0, MOST_FIRE - 60)) { map.fire.set(c, (now - age) & 65535); fire.by.set(c, { heat: 3, by: p.id }); } return YES(`${map.fire.size} squares on fire`);
  }
  woodland(p) {
    const { map } = this, { s } = p; let best = null, most = -Infinity; for (let j = -140; j <= 140; j += 10) for (let i = -140; i <= 140; i += 10) {
      const d = Math.hypot(i, j); if (d < 35) continue; let n = 0; for (const a of [-8, -4, 0, 4, 8]) for (const b of [-8, -4, 0, 4, 8]) if (fuel(map, plotOf(map, s.x + i + a, s.z + j + b)) === 2) n++; const v = n - d * 0.08; if (n > 5 && v > most) { most = v; best = [s.x + i, s.z + j]; }
    }
    if (!best) return NO('No wood near you'); const a = this.blaze(p, ...best, 35); return a.ok ? { ...a, yaw: Math.atan2(best[0] - s.x, best[1] - s.z), pitch: 0 } : a;
  }
  lowly(p, l, mate, fire = false) {
    const { map, game } = this, { s } = p, b = game.battle; if (!b) return NO('Only in a battle'); if (s.ride || s.hp <= 0 || s.air) return NO('On your feet, please'); this.afield(p); const q = mate ? this.handy(p) : (this.bring(p, false), [...b.bots.all()].find((o) => this.fit(o) && !o.s.ride && o.team !== p.team)); if (!q) return NO(`No ${mate ? 'bot of ours' : 'enemy'} is free: Match, Bots back`);
    for (const d of mate ? [4, 6] : [62, 54, 46, 38]) for (let k = 0; k < 16; k++) { const a = l.yaw + (k & 1 ? -1 : 1) * Math.ceil(k / 2) * 0.4, x = s.x + Math.sin(a) * d, z = s.z + Math.cos(a) * d; if (!b.nav.open(x, z)) continue; const y = heightAt(map, x, z), yaw = Math.atan2(s.x - x, s.z - z); if (!mate && (meet(map, s.x, s.y + 1.3, s.z, x, y + 0.5, z) || b.bots.clear(map, { x, y, z }, s, d, y + 0.55, s.y + 1.3) < 0.6 || !fits(map, { x, y, z, id: q.id }, x, z, yaw))) continue;
      this.armed(q, 2, x, z, mate ? l.yaw : yaw); Object.assign(q.bot, { free: true, hold: 0, lie: null, lieAt: 0, watch: null, house: null, range: 85, seen: mate ? null : { who: p, x: s.x, y: s.y, z: s.z, at: game.tick } }); if (fire) { let k = 0; const from = { x: x + Math.sin(l.yaw) * 70, y: y + 1.4, z: z + Math.cos(l.yaw) * 70 }, by = { id: 0, alive: true, s: { ...from, dead: false, hp: 100 } }, again = setInterval(() => { if (++k > 12 || !q.alive || q.s.dead) return clearInterval(again); b.bots.shotAt(q, by, from, 0.65, game.tick); }, 250); again.unref?.(); return { ...YES(`${q.name} hears bullets pass`), yaw: a, pitch: 0 }; }
      return { ...YES(mate ? `Lie down: ${q.name} does the same` : `${q.name}, ${d} m ahead`), yaw: mate ? l.yaw : a, pitch: 0 }; }
    return NO('No open ground there: look another way');
  }
  // an enemy Engineer who sees him, and has his sentry gun ready
  gunner(p, l) {
    const { map, game } = this, { s } = p, b = game.battle; if (!b) return NO('Only in a battle'); if (s.ride || s.hp <= 0 || s.air) return NO('On your feet, please'); this.afield(p); this.bring(p, false); const q = [...b.bots.all()].find((o) => this.fit(o) && !o.s.ride && o.team !== p.team); if (!q) return NO('No enemy is free: Match, Bots back');
    for (const d of [32, 26, 20]) for (const a of [0, 0.3, -0.3, 0.7, -0.7, 1.2, -1.2, 1.9, -1.9, 2.6, -2.6]) { const x = s.x + Math.sin(l.yaw + a) * d, z = s.z + Math.cos(l.yaw + a) * d; if (!b.nav.free(s.x, s.z, x, z) || meet(map, s.x, s.y + 1.2, s.z, x, heightAt(map, x, z) + 1.2, z)) continue; this.armed(q, ENGINEER, x, z, Math.atan2(s.x - x, s.z - z)); Object.assign(q.bot, { free: true, hold: 0, gunAt: 0 }); return { ...YES(`${q.name} has one with him`), yaw: l.yaw + a }; } return NO('No open ground there: look another way');
  }
  // at the wheel of a car
  atWheel(p, { yaw }) {
    const { map } = this, { s } = p; if (map.cars.length >= MOST_CARS) return NO(`${MOST_CARS} vehicles is the most`); for (let d = 5; d < 34; d += 3) for (const a of [0, 0.4, -0.4, 0.9, -0.9]) { const x = s.x + Math.sin(yaw + a) * d, z = s.z + Math.cos(yaw + a) * d, w = waterAt(map, x, z); if ((w !== null && w > heightAt(map, x, z)) || treeAt(map, x, z, 3) || map.cars.some((c) => Math.hypot(c.x - x, c.z - z) < 7) || map.houses?.list.some((h) => Math.hypot(h.x - x, h.z - z) < h.r + 3)) continue; const c = newCar(map, x, z, yaw); if (!upright(c)) continue;
      c.idle = c.alone = 0; c.put = true; map.cars.push(c); this.own++; this.order.push('car'); Object.assign(s, { next: 0, act: 0, actT: 0, crouch: false, prone: false }); sit(map, s, { car: map.cars.length, seat: 0 }); return YES('You have it'); } return NO('No room in front of you');
  }
  // two of ours with rocket launchers on their way to a gun of the enemy's base, and he beside them
  march(p) {
    const { map, game } = this, { s } = p, b = game.battle; if (!b || !map.guns) return NO('No military base on this map: start the server without MAP'); if (s.ride || s.hp <= 0 || s.air) return NO('On your feet, please'); this.bring(p, true, 2); const H = b.bots.hunters, R = H.raids[p.team], who = [...b.bots.all()].filter((q) => this.fit(q) && !q.s.ride && q.team === p.team).slice(0, 2); if (who.length < 2) return NO('No bot of ours is free: Match, Bots back');
    const base = b.bases[other(p.team) - 1], l = Math.hypot(base.x, base.z), at = landing(map, base.x * (1 - 135 / l), base.z * (1 - 135 / l)), yaw = Math.atan2(base.x, base.z); who.forEach((q, k) => { this.armed(q, 2, at.x + 3 + k * 3, at.z + 3, yaw); q.bot.free = true; }); if (R.on) for (const q of R.on.who) q.bot.raid = null; R.on = null; const was = [R.guns, R.depots]; R.guns = 0; R.depots = 1; const O = H.send(p.team, who, R, game.tick, 240); [R.guns, R.depots] = was; if (!O) return NO('No gun left there: make them whole again'); O.told = true;   // (although they are of his squad)
    let from = at, least = Infinity; for (let r = 40; r <= 70; r += 10) for (let k = 0; k < 24; k++) { const a = k * Math.PI / 12, x = O.spot[0] + Math.sin(a) * r, z = O.spot[1] + Math.cos(a) * r, w = waterAt(map, x, z), v = Math.abs(r - 50) - Math.hypot(x - base.x, z - base.z); if (v >= least || !b.nav.free(x, z, ...O.spot) || !b.nav.open(x + 4, z + 4) || (w !== null && w > heightAt(map, x, z))) continue; least = v; from = { x, z }; }   // (dry, and with open ground to where they fire from)
    const look = Math.atan2(O.spot[0] - from.x, O.spot[1] - from.z); this.stand(p, from, heightAt(map, from.x, from.z), look); who.forEach((q, k) => { this.stand(q, landing(map, from.x + 2 + k * 2, from.z + 2), 1e4, look); q.bot.yaw = look; }); return { ...YES(`${who[0].name} and ${who[1].name}: go with them`), yaw: look, pitch: 0 };
  }
  // something to shoot at with the main gun: a helicopter and a car standing 60 m ahead or further, then the tank round him
  prey(p, l) {
    const { map } = this, { s } = p; if (s.ride || s.hp <= 0) return NO('On your feet, please'); if (map.cars.length + 3 > MOST_CARS) return NO('Too many vehicles: take some away first'); const heli = this.heli(p, { ...l, yaw: l.yaw + 0.13 }, { d: 62 }); let car = null;
    for (let d = 58; d < 98 && !car; d += 3) for (const a of [-0.12, -0.2, -0.04]) { const x = s.x + Math.sin(l.yaw + a) * d, z = s.z + Math.cos(l.yaw + a) * d, w = waterAt(map, x, z); if (Math.max(Math.abs(x), Math.abs(z)) > map.half - 20 || (w !== null && w > heightAt(map, x, z)) || treeAt(map, x, z, 3) || map.cars.some((c) => Math.hypot(c.x - x, c.z - z) < 11) || map.houses?.list.some((h) => Math.hypot(h.x - x, h.z - z) < h.r + 3)) continue; const c = newCar(map, x, z, l.yaw + Math.PI / 2); if (!upright(c)) continue; c.idle = c.alone = 0; c.put = true; map.cars.push(c); this.own++; this.order.push('car'); car = c; break; }
    if (!heli.ok && !car) return NO('No open ground ahead: look another way'); const mine = this.tank(p, l, { seat: 1 }); return mine.ok ? YES(heli.ok && car ? 'A car and a helicopter ahead' : car ? 'Only room for a car' : 'Only room for a helicopter') : mine;
  }
  // a tank: standing ahead; crew: an enemy at the wheel, who only sits there; seat: with him in it
  tank(p, { yaw }, { d = 13, crew = false, hp = 100, seat = -1 } = {}) {
    const { map } = this, { s } = p; if (map.cars.length >= MOST_CARS) return NO(`${MOST_CARS} vehicles is the most`); if (this.leaving) return NO('One moment'); if (s.ride || s.hp <= 0) return NO('On your feet, please');
    for (let far = d; far < d + 36; far += 2) for (const a of [0, 0.2, -0.2]) { const x = s.x + Math.sin(yaw + a) * far, z = s.z + Math.cos(yaw + a) * far, w = waterAt(map, x, z), y = heightAt(map, x, z); if (Math.max(Math.abs(x), Math.abs(z)) > map.half - 25) continue; if (map.cars.some((c) => Math.hypot(c.x - x, c.z - z) < 8) || (w !== null && w > y - 0.1) || treeAt(map, x, z, 4) || [[3, 0], [-3, 0], [0, 3], [0, -3]].some(([u, v]) => Math.abs(heightAt(map, x + u, z + v) - y) > 1.6) || map.houses?.list.some((h) => Math.hypot(h.x - x, h.z - z) < h.r + 4)) continue;
      let who = null; if (crew) { this.bring(p, false); const b = this.game.battle; who = b && [...b.bots.all()].filter((q) => q.team !== p.team && this.fit(q) && !q.s.ride).sort((m, n) => Math.hypot(m.s.x - x, m.s.z - z) - Math.hypot(n.s.x - x, n.s.z - z))[0]; if (!who) return NO('No enemy to put in it'); }
      const c = newTank(map, x, z, seat < 0 ? yaw + Math.PI / 2 : yaw); c.hp = hp; c.idle = c.alone = 0; c.put = true; map.cars.push(c); this.own++; this.order.push('car'); const q = who || (seat >= 0 ? p : null); if (q) { this.game.garage.out(q); Object.assign(q.s, { next: 0, act: 0, actT: 0, crouch: false, prone: false, air: 0 }); sit(map, q.s, { car: map.cars.length, seat: Math.max(0, seat) }); if (who) who.bot.free = false; }
      return YES(who ? 'An enemy tank: its driver only sits there' : seat < 0 ? 'Tank' : seat === 1 ? 'You are the gunner' : 'You have the machine gun'); }
    return NO('No room in front of you');
  }
  // (the boat beside him will do too: from the water one looks past it)
  afloat(p, l, then, kind = BOAT) { const near = p.s.ride ? null : this.map.cars.filter((c) => c.kind === kind && c.hp > 0 && Math.hypot(c.x - p.s.x, c.z - p.s.z) < 14)[0]; if (near) { near.still = 0; return then(near); } return this.with(p, l, (c) => (c.kind !== kind ? NO(kind === BOAT ? 'Not a boat' : 'Not an amphibious transport') : c.hp <= 0 ? NO('It is a wreck already') : then(c))); }
  // where a boat has room on this map, the widest water first: found once
  seas() {
    const { map } = this; if (this.sea?.of === map) return this.sea.list; const list = [], half = map.half - 40; for (let z = -half; z <= half; z += 16) for (let x = -half; x <= half; x += 16) { if (waterAt(map, x, z) === null) continue; let best = null; for (let a = 0; a < 8; a++) { const yaw = a * Math.PI / 4; if (!floats(map, x, z, yaw)) continue; let far = 0; while (far < 160 && floats(map, x + Math.sin(yaw) * (far + 14), z + Math.cos(yaw) * (far + 14), yaw)) far += 14; if (!best || far > best.far) best = { x, z, yaw, far }; } if (best) list.push(best); }
    this.sea = { of: map, list: list.sort((a, b) => b.far - a.far) }; return this.sea.list;
  }
  // in the water by the ship's side, where the hook reaches its deck. bot: one of ours beside him, sent up
  overboard(p, bot = false) {
    const { map, game } = this, { s } = p, h = shipBy(map, game.battle?.bases?.[p.team - 1]) || map.houses?.hulls?.[0]; if (!h) return NO('No hangar ship on this map: put one down in the map editor'); if (s.hp <= 0 || s.ride || s.air) return NO('On your feet, please');
    const put = (q, o, side, out) => { const [x, z] = beside(o, side, WALL + out), w = waterAt(map, x, z); Object.assign(q.s, { act: 0, actT: 0, crouch: false, prone: false, air: 0, grap: 0, grapC: 0, swim: 0, lung: 0, hp: 100 }); this.stand(q, { x, z }, w, o.yaw); intoWater(q.s); q.s.y = Math.fround(w - LINE); q.s.aimYaw = o.yaw; }, o = openings(h).find((q) => q.n === 14);
    if (bot) { this.bring(p, true, 1); const q = [...(game.battle?.bots.all() || [])].find((e) => this.fit(e) && !e.s.ride && e.team === p.team); if (!q) return NO('No bot of ours is free: Match, Bots back'); put(q, o, 0, 6); const [x, z] = beside(o, 0, 4.6); Object.assign(q.bot, { free: true, trip: null, with: null, boards: { o, x, z, till: game.tick + 60 * TICK_RATE } }); put(p, o, -5, 9); return { ...YES(`${q.name} goes up`), yaw: o.yaw, pitch: 0.4 }; }
    put(p, o, 0, 3.6); return { ...YES('Use shoots the hook, then forward goes up'), yaw: o.yaw, pitch: Math.atan2(o.y - s.y - 1.5, 4.4) };
  }
  // on board a hangar ship, ours if we have one, at one of its places (shared/ship-parts.js). kind: in a vehicle that is put down there
  aboard(p, name, kind = 0) {
    const { map, game } = this, { s } = p, hulls = map.houses?.hulls || [], h = hulls.find((q) => shipBy(map, game.battle?.bases?.[p.team - 1]) === q) || hulls[0]; if (!h) return NO('No hangar ship on this map: put one down in the map editor'); if (this.leaving) return NO('One moment'); if (s.hp <= 0) return NO('On your feet, please'); if (kind && map.cars.length >= MOST_CARS) return NO(`${MOST_CARS} vehicles is the most`);
    const q = berth(h, name); if (kind && map.cars.some((c) => Math.hypot(c.x - q.x, c.z - q.z) < 7 && Math.abs(c.y - q.y) < 5)) return NO('Something stands there already'); game.garage.out(p); Object.assign(s, { next: 0, act: 0, actT: 0, crouch: false, prone: false, air: 0, swim: 0, swimT: 0, lung: 0, grap: 0 }); this.stand(p, q, q.y, q.yaw);
    if (!kind) return { ...YES('Aboard'), yaw: q.yaw, pitch: 0 }; const c = kind === 4 ? newBoat(map, q.x, q.z, q.yaw) : newHeli(map, q.x, q.z, q.yaw, kind); c.idle = c.alone = 0; c.put = true; map.cars.push(c); this.own++; this.order.push('car'); sit(map, s, { car: map.cars.length, seat: 0 }); return { ...YES('You have it'), yaw: heading(c), pitch: 0 };
  }
  // on the deck of the jetty nearest to him, looking at where its boat lies
  pier(p) {
    const { map, game } = this, { s } = p; if (s.hp <= 0) return NO('On your feet, please'); const l = moorings(map).sort((a, b) => Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z)); if (!l.length) return NO('No jetty on this map: put one down in the map editor');
    const q = l[0], yaw = Math.atan2(q.x - q.h.x, q.z - q.h.z); game.garage.out(p); Object.assign(s, { next: 0, act: 0, actT: 0, crouch: false, prone: false, air: 0, swim: 0, swimT: 0, lung: 0, grap: 0 }); this.stand(p, q.h, q.h.y, yaw); return { ...YES(map.cars.some((c) => c.kind === BOAT && !c.gone && Math.hypot(c.x - q.x, c.z - q.z) < 8) ? 'A boat lies at it' : 'On the jetty. Its boat is out'), yaw, pitch: -0.15 };
  }
  // a boat on the nearest wide water. seat: with him in it; crew: bots of his side with him; other: a second one ahead, empty or with an enemy crew; swim: he is in the water beside it
  boat(p, { seat = -1, crew = 0, other, swim = false }) {
    const { map, game } = this, { s } = p, all = this.seas(); if (map.cars.length + (other ? 2 : 1) > MOST_CARS) return NO('Too many vehicles: take some away first'); if (this.leaving) return NO('One moment'); if (s.hp <= 0 || s.ride) return NO('On your feet, please'); if (!all.length) return NO('No water on this map is wide enough for a boat');
    const need = Math.min(all[0].far, other ? 100 : 60), at = all.filter((q) => q.far >= need && !map.cars.some((c) => Math.hypot(c.x - q.x, c.z - q.z) < 20)).sort((a, b) => Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z))[0]; if (!at) return NO('No free water');
    const put = (x, z, yaw) => { const c = newBoat(map, x, z, yaw); c.idle = c.alone = 0; c.put = true; map.cars.push(c); this.own++; this.order.push('car'); return map.cars.length; }, enter = (q, car, k) => this.enter(q, car, k);
    const n = put(at.x, at.z, at.yaw); let said = 'You have the wheel'; const pick = (ours, count) => { this.bring(p, ours, count); return [...(game.battle?.bots.all() || [])].filter((q) => this.fit(q) && !q.s.ride && (q.team === p.team) === ours).slice(0, count); };
    if (swim) { const x = at.x + Math.cos(at.yaw) * 4.6, z = at.z - Math.sin(at.yaw) * 4.6, w = waterAt(map, x, z), yaw = wrapAngle(at.yaw - Math.PI / 2); Object.assign(s, { act: 0, actT: 0, crouch: false, prone: false, air: 0, grap: 0, swim: 0, lung: 0 }); this.stand(p, { x, z }, w, yaw); intoWater(s); s.y = Math.fround(w - LINE); s.aimYaw = yaw; return { ...YES('Get in with Use'), yaw, pitch: 0 }; }
    enter(p, n, seat); if (crew) { const who = pick(true, crew); if (!who.length) return NO('No bot of ours is free: Match, Bots back'); who.forEach((q, k) => enter(q, n, k)); said = `${who[0].name} drives`; }
    if (other) { const d = Math.min(at.far, 90), m = put(at.x + Math.sin(at.yaw) * d, at.z + Math.cos(at.yaw) * d, at.yaw + Math.PI / 2); if (other === 'crew') { const who = pick(false, 3); if (!who.length) return NO('No enemy is free: Match, Bots back'); who.forEach((q, k) => enter(q, m, k)); said = `${who[0].name} is coming for you`; } else said = 'It lies ahead of you'; }
    game.garage.told(); return { ...YES(said), yaw: at.yaw, pitch: 0 };
  }
  enter(q, car, seat) { this.game.garage.out(q); Object.assign(q.s, { next: 0, act: 0, actT: 0, crouch: false, prone: false, air: 0, swim: 0, swimT: 0, lung: 0, grap: 0 }); if (q.bot) Object.assign(q.bot, { crew: true, free: true, calm: 0, in: null, trip: null }); sit(this.map, q.s, { car, seat }); }
  // an amphibious transport by the shore nearest to him, or afloat (swim). seat: with him in it; crew: so many bots of his side too, the first at the wheel (driver); ramp: he stands before it
  wader(p, { seat = -1, crew = 0, driver = false, swim = false, ramp = false }) {
    const { map, game } = this, { s } = p; if (map.cars.length + 1 > MOST_CARS) return NO('Too many vehicles: take some away first'); if (this.leaving) return NO('One moment'); if (s.hp <= 0 || s.ride) return NO('On your feet, please'); const free = (q) => !map.cars.some((c) => Math.hypot(c.x - q.x, c.z - q.z) < 14), by = (q) => Math.hypot(q.x - s.x, q.z - s.z), wide = this.seas().filter((q) => q.far >= 40 && free(q)).sort((a, b) => by(a) - by(b));
    if (!wide.length) return NO('No water on this map is wide enough'); let at = wide[0]; if (!swim) { at = null; for (const q of [s, ...wide.filter((_, k) => k % 12 === 0).slice(0, 8)]) if ((at = beach(map, q, map.cars))) break; if (!at) return NO('No open shore by the water of this map'); }
    let who = []; if (crew) { this.bring(p, true, crew); who = [...(game.battle?.bots.all() || [])].filter((q) => this.fit(q) && !q.s.ride && q.team === p.team).slice(0, crew); if (!who.length) return NO('No bot of ours is free: Match, Bots back'); }
    const c = newAmphib(map, at.x, at.z, at.yaw), n = map.cars.push(c); c.idle = c.alone = 0; c.put = true; this.own++; this.order.push('car'); const beside = (x, z, yaw) => { Object.assign(s, { act: 0, actT: 0, crouch: false, prone: false, air: 0, grap: 0, swim: 0, lung: 0 }); this.stand(p, { x, z }, waterAt(map, x, z) ?? heightAt(map, x, z), yaw); s.aimYaw = yaw; };
    if (swim) { const [x, , z] = onCar(c, [4, 0, -1]), yaw = wrapAngle(at.yaw - Math.PI / 2); beside(x, z, yaw); intoWater(s); s.y = Math.fround(waterAt(map, x, z) - LINE); game.garage.told(); return { ...YES('Get in with Use'), yaw, pitch: 0 }; }
    if (ramp) { c.open = c.ramp = 1; const [x, , z] = onCar(c, [0, 0, 8.5]), yaw = wrapAngle(at.yaw + Math.PI); beside(x, z, yaw); game.garage.told(); return { ...YES('Up the ramp, and Use'), yaw, pitch: -0.1 }; }
    this.enter(p, n, seat); const seats = [...(driver ? [0] : []), ...[2, 6, 3, 7, 4, 8, 5, 9, 1]].filter((k) => k !== seat && (k !== 1 || seat === 0)); who.forEach((q, k) => { if (seats[k] !== undefined) this.enter(q, n, seats[k]); }); game.garage.told();
    return { ...YES(driver ? `${who[0].name} drives` : 'You have the wheel. The ramp comes down by itself on a far shore, or with your button'), yaw: at.yaw, pitch: 0 };
  }
  // Houses are the map's own: everyone gets them, and walks, shoots and drives by them. None on top of anyone, a car or a flag
  clear(h, map = this.map) {
    const { game } = this, b = game.battle, inside = (x, z, r) => { const [u, v] = toHouse(h, x, z); return Math.abs(u) < h.w * 1.5 + r && Math.abs(v) < h.d * 1.5 + r; };
    return ![...game.players.values()].some((q) => q.alive && !q.s.air && inside(q.s.x, q.s.z, 0.8)) && !map.cars.some((c) => inside(c.x, c.z, 3)) && ![...(b?.places || []), ...(b?.bases || [])].some((f) => inside(f.x, f.z, 3));
  }
  build(more, what) { const { map } = this; if (!more.length) return NO('No room here: it needs fairly level ground without trees'); this.game.build([...(map.houses?.list || []), ...more]); this.order.push({ houses: more, what }); return YES(more.length > 1 ? `${more.length} houses` : 'House'); }
  // in front of him, its door towards him, a little to the side of where he looks or further off if there is no room
  house(p, { yaw }, type) {
    const { map } = this, { s } = p; if ((map.houses?.list.length || 0) >= MOST_HOUSES) return NO(`${MOST_HOUSES} houses is the most`); const seed = Math.floor(Math.random() * 4294967296), t = Math.round((yaw + Math.PI) / (Math.PI / 8)) & 15;
    for (let d = type === 'barn' ? 14 : 11; d < 34; d += 2) for (const a of [0, 0.25, -0.25, 0.5, -0.5]) { const h = place(map, { type, seed, x: s.x + Math.sin(yaw + a) * d, z: s.z + Math.cos(yaw + a) * d, t, face: 0 }); if (h && this.clear(h)) return this.build([h], { type, x: h.x, z: h.z, t }); } return this.build([]);
  }
  // a bot who uses the hook at a house by a flag, and he where he sees it
  // In or by the water nearest to him. The places are looked for once for each map: deep water with room round it, shores one walks in from, edges one climbs out over
  waters() {
    const { map } = this; if (this.wet?.map === map) return this.wet; const W = (this.wet = { map, deep: [], shore: [] }), H = map.half - 30, depth = (x, z) => { const w = waterAt(map, x, z); return w === null ? -1 : w - heightAt(map, x, z); };
    for (let z = -H; z <= H; z += 4) for (let x = -H; x <= H; x += 4) { const d = depth(x, z); if (d < 1.6 || runs(map, x, z, waterAt(map, x, z))) continue;   // (still water only)
      if (d > 3.2 && [0, 1, 2, 3, 4, 5, 6, 7].every((k) => depth(x + Math.sin(k * 0.785) * 9, z + Math.cos(k * 0.785) * 9) > 2.3)) W.deep.push({ x, z, yaw: 0 });
      for (let k = 0; k < 8; k++) { const yaw = k * Math.PI / 4, S = Math.sin(yaw), C = Math.cos(yaw); let l = 1; while (l < 16 && depth(x + S * l, z + C * l) > 0.15) l += 1; if (l >= 16) continue; const X = x + S * (l + 1.5), Z = z + C * (l + 1.5), q = landing(map, X, Z); if (l > 4 && Math.hypot(q.x - X, q.z - Z) < 0.1 && depth(X, Z) < 0 && this.battlesOpen(X, Z)) W.shore.push({ x: X, z: Z, yaw: yaw + Math.PI, from: { x, z } }); } }
    return W;
  }
  battlesOpen(x, z) { const n = this.game.battle?.nav; return !n || n.open(x, z); }
  bathe(p, what) {
    const { map, game } = this, { s } = p; if (s.hp <= 0 || s.ride) return NO('On your feet, please'); const W = this.waters(), list = W[what === 'shore' || what === 'foe' ? 'shore' : 'deep']; if (!list.length) return NO('No such water on this map'); const near = (l, o) => l.reduce((a, q) => { const d = Math.hypot(q.x - o.x, q.z - o.z); return d < a.d ? { d, q } : a; }, { d: Infinity }).q, at = near(list, s), w = waterAt(map, at.x, at.z);
    let yaw = at.yaw; if (list === W.deep) { const q = W.shore.length ? near(W.shore, at) : at; yaw = Math.atan2(q.x - at.x, q.z - at.z); } const said = (text) => ({ ...YES(text), yaw, pitch: what === 'fall' ? -0.5 : -0.12 }); Object.assign(s, { act: 0, actT: 0, crouch: false, prone: false, air: 0, grap: 0, swim: 0, lung: 0, hp: 100 }); this.stand(p, at, w ?? heightAt(map, at.x, at.z), yaw); s.aimYaw = yaw; p.safeTill = game.tick + 15 * TICK_RATE;
    if (what === 'shore') return said('Walk on into the water');
    if (what === 'fall') { yaw += Math.PI; s.yaw = s.aimYaw = yaw; Object.assign(s, { air: 3, up: 200, grounded: false, y: w + 14, weapon: 0, next: 0, vy: -4 }); return said('He swims where he comes down'); }
    if (what !== 'foe') { intoWater(s); s.y = Math.fround(w - LINE); if (what === 'breath') { s.swim = UNDER; s.y = Math.fround(w - LINE - 1.4); s.lung = LUNG - 300; return said('Hold on to crouch, or come up with Jump'); } }
    if (what === 'edge') { const X = at.x + Math.sin(yaw) * 9.5, Z = at.z + Math.cos(yaw) * 9.5, h = raise(snap({ x: X, z: Z, y: w + 0.42, t: Math.round((yaw + Math.PI) / (Math.PI / 8)) & 15, w: 3, d: 3, n: 1, m: CONCRETE, b: [{ k: K.pave, i: 1, j: 1, f: 0, s: 0, h: 0, st: WHOLE, m: 0 }] })); this.build([h], { type: 'house', x: X, z: Z, t: h.t }); return said('Swim on: he climbs out by himself'); }
    if (what === 'dead') { this.bring(p); setTimeout(() => { if (game.players.get(p.id) !== p || !s.swim) return; const by = [...game.players.values()].find((e) => e.bot && e.team && e.team !== p.team && !e.target) || p; game.combat.harm(p, by, 100, null, 0); }, 5000); return said('In 5 s'); }
    if (what === 'mate' || what === 'foe') {
      const mate = what === 'mate', b = game.battle; if (!b) return NO('Only in a battle'); this.bring(p, mate, 1); const q = [...b.bots.all()].filter((o) => (o.team === p.team) === mate && o.alive && !o.s.dead && o.s.hp > 0 && !o.target && !o.s.ride).sort((m, n) => b.squads.mates(p, m) - b.squads.mates(p, n))[0];   // (one of another squad: a mate stays with him) if (!q) return NO('No such bot is alive just now');
      const S = Math.sin(yaw), C = Math.cos(yaw), from = mate ? { x: at.x + S * 5 - C * 2.5, z: at.z + C * 5 + S * 2.5 } : at.from, v = waterAt(map, from.x, from.z); this.armed(q, 0, from.x, from.z, yaw); Object.assign(q.s, { x: Math.fround(from.x), z: Math.fround(from.z), y: Math.fround((v ?? heightAt(map, from.x, from.z)) - LINE) }); if (v !== null) intoWater(q.s); q.safeTill = 0; Object.assign(q.bot, { free: true, hold: 0, climb: null, watch: null, house: null, lie: null, ashore: mate && W.shore.length ? ((o) => [o.x, o.z])(near(W.shore, from)) : null }); if (!mate) yaw = Math.atan2(from.x - at.x, from.z - at.z); return said(mate ? `${q.name} swims ashore` : `${q.name} is in the water`);
    }
    return said('Crouch dives, Jump comes up');
  }
  climber(p, why, foe = false) {
    const b = this.game.battle, { map } = this, K = b?.bots.craft.climbers; if (!b) return NO('Only in a battle'); if (p.s.hp <= 0 || p.s.ride || p.s.air) return NO('On your feet, please'); const all = [...K.of.values()].flatMap((q) => q.list).filter((q) => q.h.again === q.again && (why === 'window' ? !q.o.roof : q.sees)); if (!all.length) return NO('The places are being looked for: try again in half a minute'); const at = all[Math.floor(Math.random() * all.length)], { o } = at, from = (out, side) => { const [x, z] = beside(o, side, WALL + out); return { x, z }; };
    const me = why === 'lead' ? at : from(16, 7), yaw = why === 'lead' ? o.yaw : Math.atan2(o.x - me.x, o.z - me.z); this.bring(p, !foe, why === 'lead' ? 2 : 1); const team = [...b.bots.all()].filter((q) => (why === 'lead' ? b.squads.mates(p, q) : (q.team !== p.team) === foe) && q.alive && !q.s.dead && q.s.hp > 0 && !q.target).slice(0, why === 'lead' ? 2 : 1); if (!team.length) return NO('No such bot is alive just now');
    this.stand(p, me, at.y, yaw); Object.assign(p.s, { grap: 0, grapC: 0 }); team.forEach((q, k) => { const w = from(why === 'lead' ? 7 : 9, k * 2 - 1); this.armed(q, why === 'watch' ? CLASSES.findIndex((c) => c.bot.watches) : 0, w.x, w.z, o.yaw); q.safeTill = 0; Object.assign(q.bot, { free: why !== 'lead', hold: 0, climb: null, climbAt: 0, watch: null, house: null, lie: null, seen: null, foe: null }); if (why !== 'lead') K.send(q, at, why, this.game.tick, why === 'watch' ? +Object.keys(at.sees)[0] : 0); });
    const up = Math.atan2(o.y - at.y - 1.58, Math.hypot(o.x - me.x, o.z - me.z)); return { ...YES(why === 'lead' ? 'Press Use: they follow when you are up' : `${team[0].name} goes up`), yaw, pitch: why === 'lead' ? Math.atan2(o.y - at.y - 1.58, Math.hypot(o.x - me.x, o.z - me.z) - o.out) : up * 0.6 };
  }
  // before a building of his own base that has such a block, where the hook reaches its roof
  climb(p, kind) {
    const a = this.base(p, true, 'yard'); if (!a.ok) return a; const { map } = this, { s } = p, near = map.houses.list.filter((h) => h.b.some((q) => q.k === kind)).sort((m, n) => Math.hypot(m.x - s.x, m.z - s.z) - Math.hypot(n.x - s.x, n.z - s.z))[0]; if (!near) return NO('Our base has none');
    for (const o of openings(near).filter((q) => q.roof).sort((m, n) => n.y - m.y)) for (const off of [5, 6, 4, 7]) { const [x, z] = beside(o, 0, WALL + off), q = { ...s, x, z, y: groundAt(map, x, z, near.y + 1), aimYaw: o.yaw, grounded: true, crouch: false, prone: false, grap: 0, hp: 100 }; q.aimPitch = Math.atan2(o.y - q.y - 1.58, off + WALL - o.out); if (!hookAt(map, q, groundAt, houseHit, () => false)) continue; this.stand(p, q, q.y, o.yaw); Object.assign(s, { grapC: 0, aimYaw: o.yaw, aimPitch: q.aimPitch }); return { ...YES('Look at the edge and press Use'), yaw: o.yaw, pitch: q.aimPitch }; } return NO('Nowhere to stand before it');
  }
  // a house with an opening in reach of the grappling hook, and he before it (or hanging from it already)
  hook(p, { yaw }, roof, then) {
    const { map, game } = this, { s } = p; if (s.hp <= 0 || s.ride || s.air) return NO('On your feet, please'); if ((map.houses?.list.length || 0) >= MOST_HOUSES) return NO(`${MOST_HOUSES} houses is the most`); const t = Math.round((yaw + Math.PI) / (Math.PI / 8)) & 15; let at = null, h = null;
    for (const from of [s, null]) for (let seed = 1, c = from || this.field(); !at && seed < 9; seed++) for (let d = 14; !at && d < 34; d += 3) for (const a of [0, 0.3, -0.3, 0.6, -0.6]) {
      h = place(map, { type: 'house', seed, x: c.x + Math.sin(yaw + a) * d, z: c.z + Math.cos(yaw + a) * d, t, face: 0 }); if (!h || !this.clear(h)) { h = null; continue; }
      const trial = Object.assign(Object.create(map), { houses: null }); setHouses(trial, [...(map.houses?.list || []), h]);
      for (const o of openings(h)) { if (o.roof !== roof || o.y - h.y < 3) continue; for (const off of [5, 4, 6, 3]) { const [x, z] = beside(o, 0, WALL + off), y = groundAt(trial, x, z, h.y + 1), q = { ...s, x, y, z, yaw: o.yaw, aimYaw: o.yaw, aimPitch: Math.atan2(o.y + (roof ? 0 : 0.5) - y - 1.58, off + WALL - (roof ? 0.6 : 0)), grounded: true, crouch: false, prone: false, air: 0, ride: 0, grap: 0, grapC: 0, act: 0, next: 0, hp: 100 }; if (hookAt(trial, q, groundAt, houseHit, () => false)) { at = { o, q }; break; } } if (at) break; } if (at) break;
    }
    if (!at) return NO('No room here for a house: try a more open place'); this.build([h], { type: 'house', x: h.x, z: h.z, t }); const { o, q } = at; this.stand(p, q, q.y, q.yaw); Object.assign(s, { grap: 0, grapC: 0, hp: 100 }); s.aimYaw = q.yaw; s.aimPitch = q.aimPitch; p.safeTill = 0; const said = { yaw: q.yaw, pitch: q.aimPitch }; if (!then) return { ...YES(roof ? 'Look at the edge and press Use' : 'Look at the window and press Use'), ...said };
    const g = hookAt(map, s, groundAt, houseHit, () => false); if (!g) return NO('No room here'); begin(s, g); const out = WALL - o.out, L = Math.min(3.4, g.y - q.y - 1.2); Object.assign(s, { grap: HANGS, grapT: 30, ox: L, oz: 0, x: Math.fround(g.x + o.ox * out), z: Math.fround(g.z + o.oz * out), y: Math.fround(g.y - L), weapon: 0, next: 0, grounded: false });
    if (then !== 'hang') setTimeout(() => { if (game.players.get(p.id) !== p || s.grap < HANGS) return; if (then === 'break') game.ruins.tell(h, [[g.o.n, GONE, 0]], 0, [g.x, g.y, g.z]); else { this.bring(p); const by = [...game.players.values()].find((e) => e.bot && e.team && e.team !== p.team && !e.target) || p; game.combat.harm(p, by, then === 'dead' ? 100 : 50, s.yaw, 0, { x: s.x + o.ox * 20, z: s.z + o.oz * 20 }); } }, 5000);
    return { ...YES(then === 'hang' ? 'Aim or fire takes the pistol out' : 'In 5 seconds'), yaw: q.yaw, pitch: 0 };
  }
  // the same house of wood and of stone, side by side ahead
  walls(p, { yaw }) {
    const { map } = this, { s } = p, room = MOST_HOUSES - (map.houses?.list.length || 0); if (room < 2) return NO(`${MOST_HOUSES} houses is the most`); const seed = 5, t = Math.round((yaw + Math.PI) / (Math.PI / 8)) & 15;
    for (let d = 26; d < 60; d += 3) for (const w of [9, 12]) { const at = (a, m) => { const h = place(map, { type: 'cottage', seed, m, x: s.x + Math.sin(yaw) * d + Math.cos(yaw) * a, z: s.z + Math.cos(yaw) * d - Math.sin(yaw) * a, t, face: 0 }); return h && this.clear(h) ? h : null; }, a = at(w, WOOD), b = at(-w, STONE); if (a && b) return { ...this.build([a, b], { type: 'cottage', x: a.x, z: a.z, t }), said: 'Wood to the left, stone to the right' }; } return this.build([]);
  }
  village(p, { yaw }) {
    const { map } = this, { s } = p, room = MOST_HOUSES - (map.houses?.list.length || 0); if (room < 1) return NO(`${MOST_HOUSES} houses is the most`); const t = Math.round(yaw / (Math.PI / 8)) & 15, d = 34, x = s.x + Math.sin(yaw) * d, z = s.z + Math.cos(yaw) * d; return this.build(village(map, x, z, t, Math.floor(Math.random() * 4294967296), Math.min(12, room), (h) => this.clear(h)), { village: true, x, z, t });
  }
  // the last house or village again, from another seed, in the same place
  another(p, l) {
    const k = this.order.findLastIndex((o) => o.houses && !o.pads); if (!this.map || k < 0) return this.house(p, l, 'house'); const { houses, what } = this.order[k], left = this.map.houses.list.filter((h) => !houses.includes(h)); this.order.splice(k, 1); this.game.build(left); const seed = Math.floor(Math.random() * 4294967296);
    if (what.village) return this.build(village(this.map, what.x, what.z, what.t, seed, 12, (h) => this.clear(h)), what); const type = OFTEN[seed % OFTEN.length];
    for (const q of [type, what.type]) { const h = place(this.map, { type: q, seed, x: what.x, z: what.z, t: what.t, face: 0 }); if (h && this.clear(h)) return this.build([h], { ...what, type: q }); } return NO('No room for another: step outside first');
  }
  // the whole match: bots away, standing still, or as always (battle.js)
  rest(how, said) { const b = this.game.battle; if (!b) return NO('Only in a battle'); if (b.winner && how === 'away') return NO('When the next battle has begun'); b.rest = how; for (const q of b.bots.all()) { q.bot.called = q.bot.free = false; q.bot.patrol = null; if (q.bot.hold === Infinity) q.bot.hold = 0; } b.fill(); return YES(said); }
  // the switch in the menu (Testing): all bots stand still, or go on. Bots sent away stay away
  hold(on) { const { battle } = this.game; return on && battle?.rest === 'away' ? YES('The bots are away') : on ? this.rest('still', 'All bots are frozen') : this.rest('', 'The bots go on'); }
  get resting() { return this.game.battle?.rest ?? ''; }
  // with the bots away: as many as are wanted come, of his squad (mate) or the other side, and only they
  bring(p, mate, n = 1) {
    const b = this.game.battle; if (b?.rest !== 'away') return; const team = mate ? p.team : other(p.team), here = () => [...b.bots.all()].filter((q) => (mate ? b.squads.mates(p, q) : q.team === team) && q.alive && !q.s.dead && q.s.hp > 0).length;
    for (let k = here(); k < n; k++) { const q = b.bots.add(team); q.bot.called = true; if (mate) q.squad = p.squad; }
  }
  // made-up people, who only stand there: they count as people where the sides are kept even. They leave with whoever called them
  company(p, team) {
    const { game } = this, b = game.battle; if (!b || !team) return NO('Only in a battle'); if ((this.crowd ??= []).length >= 6) return NO('Six is the most'); const q = game.add(`Person ${this.crowd.length + 1}`, null); q.team = q.s.team = team; q.squad = Math.max(0, b.squads.sizes(team).people.findIndex((n) => n < SQUAD)); q.since = game.tick; b.clean(q); this.crowd.push(q); b.fill(); game.spawn(q, null); game.commander.people.add(q); game.commander.tell();
    clearInterval(this.watch); this.watch = setInterval(() => { if (game.players.get(p.id) !== p) this.dismiss(); }, 1000); this.watch.unref?.(); return YES(`${q.name} is on ${team === p.team ? 'your' : 'the other'} side`);
  }
  dismiss() { clearInterval(this.watch); const n = this.crowd?.length || 0; for (const q of this.crowd || []) { this.game.garage.out(q); this.game.players.delete(q.id); this.game.commander.people.delete(q); } this.crowd = []; if (n) { this.game.battle?.fill(); this.game.commander.tell(); } return n; }
  // last stand: one of the two is down and sits up already; the other stands 12 m off (an enemy holds still, unless it is the one with the pistol)
  lastStand(p, { yaw }, theirs) {
    this.bring(p); const { map, game } = this, { s } = p; if (s.ride || s.air || s.hp <= 0) return NO('On your feet first'); const q = [...game.players.values()].find((o) => o.bot && !o.target && o.team && o.team !== p.team && o.alive && !o.s.dead && o.s.hp > 0); if (!q) return NO('No enemy is alive just now');
    game.garage.out(q); spawnSoldier(q.s, map, [0, 0], landing(map, s.x + Math.sin(yaw) * 12, s.z + Math.cos(yaw) * 12)); q.s.hp = 100; q.safeTill = 0; q.hurtAt = q.shotAt = -1e9; Object.assign(q.bot, { free: true, yaw: yaw + Math.PI, foe: null, seen: null, way: null, cover: null, run: null, trip: null, in: null }); q.bot.calm = theirs ? 0 : game.tick + 1800;
    const o = theirs ? q : p; for (const m of game.players.values()) if (m.bot && m.team === o.team && m !== q) { m.bot.noAid = game.tick + 1800; m.bot.aid = null; } this.fell(o, theirs ? yaw : yaw + Math.PI); o.s.actT = 190; if (theirs) Object.assign(q.bot, { lay0: q.downAt, stands: true, sworn: null }); return YES(q.name);
  }
  // the nearest bot of his side, shot down where he can help it up
  fell(q, way) { knock(this.map, q.s, way); q.s.vx = q.s.vz = 0; q.blood = 100; q.downAt = this.game.tick; }
  wounded(p, { yaw }) {
    this.bring(p, true);
    const { map } = this, { s } = p, far = (q) => Math.hypot(q.s.x - s.x, q.s.z - s.z), q = [...this.game.players.values()].filter((o) => o.bot && o.alive && !o.s.dead && o.s.hp > 0 && !o.s.ride && !o.s.air && o.team === p.team).sort((a, b) => far(a) - far(b))[0]; if (!q) return NO('No bot of your side is on foot');
    const at = landing(map, s.x + Math.sin(yaw) * 3.5, s.z + Math.cos(yaw) * 3.5); Object.assign(q.s, { x: Math.fround(at.x), z: Math.fround(at.z), y: Math.fround(heightAt(map, at.x, at.z)), act: 0, aid: 0, grounded: true }); this.fell(q, yaw + Math.PI / 2); return YES(q.name);
  }
  // a bot of his squad suggests the flag nearest to him that isn't the squad's already
  idea(p) {
    const b = this.game.battle, S = b?.squads; if (!S) return NO('Only in a battle'); if (S.lead(p) !== p) return NO('You don’t lead the squad now'); this.bring(p, true); const q = [...S.members(p)].find((o) => o !== p && this.fit(o)); if (!q) return NO('No bot of your squad is alive just now'); q.bot.free = true;
    const at = b.flags.map((f, i) => [i, Math.hypot(f.x - p.s.x, f.z - p.s.z)]).filter(([i]) => i !== S.ordered(p)).sort((a, c) => a[1] - c[1])[0]; if (!at) return NO('No flag to suggest'); q.said = {}; S.say(q, SAY.POINT, at[0]); return YES(`${q.name} suggests ${flagName(b, at[0])}. Hold F to answer`);
  }
  // all bots of his squad on foot beside him, nothing ordered, and he leads
  gather(p, { yaw }) {
    const { map, game } = this, { s } = p, b = game.battle, S = b?.squads; if (!S) return NO('Only in a battle'); if (s.ride || s.air || !p.alive || s.hp <= 0) return NO('On foot, please'); for (const q of S.members(p)) if (q.heads) q.heads = null; if (S.lead(p) !== p) return NO('You don’t lead the squad now'); S.orders.delete(S.key(p)); this.bring(p, true, SQUAD - [...S.members(p)].filter((q) => !q.bot).length);
    const all = [...S.members(p)].filter((q) => q.bot); all.forEach((q, i) => { const a = yaw + (i - (all.length - 1) / 2) * 0.5; game.garage.out(q); if (!q.alive) b.bots.wake(q, null); spawnSoldier(q.s, map, [0, 0], landing(map, s.x + Math.sin(a) * 6, s.z + Math.cos(a) * 6)); q.s.hp = 100; q.hurtAt = q.shotAt = -1e9; Object.assign(q.bot, { free: true, yaw, foe: null, seen: null, way: null, cover: null, run: null, trip: null, in: null, home: false, with: null }); });
    return all.length ? YES('Look at a flag and tap F: they go. The same again: they come back') : NO('No bot is in your squad');
  }
  // a bot leads his squad as a person would, and says yes to what he suggests
  follow(p) {
    const S = this.game.battle?.squads; if (!S) return NO('Only in a battle'); const was = S.lead(p); if (was?.heads) { was.heads = null; return YES('You lead the squad again'); }
    if (was !== p) return NO('A person leads it already'); this.bring(p, true); const q = [...S.members(p)].find((o) => o !== p && this.fit(o)); if (!q) return NO('No bot of your squad is alive just now'); q.bot.free = true; q.heads = p; q.since = -1; return YES(`${q.name} leads. Look at a flag and tap F to suggest it`);
  }
  yieldCar(p,l,count) {
    if (!p.s.hp || p.s.ride || p.s.air) return NO('Stand on foot first');
    const crew = [...this.game.players.values()].filter(q => q.team===p.team && this.fit(q) && !q.s.ride && !q.target).slice(0,count);
    const battle = this.game.battle;
    if (battle?.rest === 'away') while (crew.length<count && this.game.players.size<32) {
      const q = battle.bots.add(p.team);
      q.bot.called = true;
      crew.push(q);
    }
    if (crew.length<count) return NO('Not enough friendly bots on foot');
    const a=this.car(p,l);
    if (!a.ok) return a;
    crew.forEach((q,seat) => {
      q.bot.calm=this.game.tick+30*TICK_RATE;
      q.bot.in=q.bot.trip=q.bot.request=null;
      sit(this.map,q.s,{car:this.map.cars.length,seat});
    });
    return YES('Walk to the car and get in to take the wheel');
  }
  // A squad mate at the wheel to drop in on (M).
  ferry(p, l) {
    this.bring(p, true); const { map, game } = this, S = game.battle?.squads, q = S && [...S.members(p)].find((o) => o !== p && o.bot && o.alive && !o.s.dead && o.s.hp > 0 && !o.s.air); if (!q) return NO('No bot of your squad is alive just now'); const a = this.car(p, l); if (!a.ok) return a;
    game.garage.out(q); spawnSoldier(q.s, map); q.hurtAt = -1e9; q.bot.in = q.bot.trip = null; sit(map, q.s, { car: map.cars.length, seat: 0 }); return YES(`${q.name} drives. M, then ${q.name} on the map`);
  }
  // a mate of his squad on foot well ahead of him, to drop in on (M)
  onfoot(p, { yaw }) {
    this.bring(p, true); const { map, game } = this, { s } = p, S = game.battle?.squads, q = S && [...S.members(p)].find((o) => o !== p && o.bot && o.alive && !o.s.dead && o.s.hp > 0 && !o.s.air); if (!q) return NO('No bot of your squad is alive just now');
    game.garage.out(q); spawnSoldier(q.s, map, [0, 0], landing(map, s.x + Math.sin(yaw) * 60, s.z + Math.cos(yaw) * 60)); q.s.hp = 100; q.hurtAt = q.shotAt = -1e9; Object.assign(q.bot, { yaw, foe: null, seen: null, way: null, cover: null, run: null, trip: null, in: null }); return YES(S.state(q) === MATE.READY ? `M, then ${q.name}` : `${q.name} has an enemy near: try elsewhere`);
  }
  // an enemy who fights, looking the other way for a moment
  enemy(p, { yaw }, kit, d = 20) {
    this.bring(p, false); const { map } = this, { s } = p, far = (q) => Math.hypot(q.s.x - s.x, q.s.z - s.z), q = [...this.game.players.values()].filter((o) => o.bot && !o.target && o.alive && !o.s.dead && o.s.hp > 0 && !o.s.ride && !o.s.air && o.team && o.team !== p.team).sort((a, b) => far(a) - far(b))[0]; if (!q) return NO('No enemy is on foot'); if (s.ride) return NO('Get out of the car first');
    const at = landing(map, s.x + Math.sin(yaw) * d, s.z + Math.cos(yaw) * d); if (kit !== undefined) q.kit = q.s.kit = kit; spawnSoldier(q.s, map, [0, 0], at); q.s.hp = 100; q.spottedTill = 0; this.last = q; Object.assign(q.bot, { free: true, yaw, foe: null, seen: null, way: null, cover: null, run: null, trip: null }); return YES(`${q.name}, ${CLASSES[q.s.kit].name}`);
  }
  // ...one further off, where there is a clear view of him
  ahead(p, { yaw }) {
    const { map } = this, { s } = p, y = s.y + 1.58, bots = this.game.battle?.bots; if (!bots) return NO('Only in a battle');
    for (const d of [60, 52, 45, 38, 32, 26]) for (const o of [0, 0.12, -0.12, 0.25, -0.25]) { const a = yaw + o, q = landing(map, s.x + Math.sin(a) * d, s.z + Math.cos(a) * d), h = heightAt(map, q.x, q.z), far = Math.hypot(q.x - s.x, q.z - s.z); if (Math.abs(far - d) > 4 || meet(map, s.x, y, s.z, q.x, h + 0.9, q.z) || bots.clear(map, s, q, far, y, h + 1.2) < 0.8) continue; const r = this.enemy(p, { yaw: a }, undefined, d); return r.ok ? YES(`${r.said}, at ${Math.round(far)} m`) : r; }
    return NO('No clear view from here: try another way');
  }
  // a few of them, who see for themselves what to do
  foes(p, l) { this.bring(p, false, 3); let n = 0, a; for (const d of [-0.2, 0, 0.2]) { a = this.enemy(p, { yaw: l.yaw + d }, 0, 35 + n * 2); if (!a.ok) break; n++; this.last.bot.yaw = l.yaw + Math.PI; } return n ? YES(`${n} on their way`) : a; }
  // one of theirs, that stands and waits
  theirs(p, { yaw }) {
    const { map, game } = this, { s } = p, a = this.enemy(p, { yaw }, 4, 28); if (!a.ok) return a; for (const d of [25, 22, 28, 19]) { const at = landing(map, s.x + Math.sin(yaw) * d, s.z + Math.cos(yaw) * d), y = groundAt(map, at.x, at.z, 1e4); if (meet(map, s.x, s.y + 1.5, s.z, at.x, y + 0.9, at.z)) continue; game.sentries.put(this.last, { x: at.x, y, z: at.z, yaw: yaw + Math.PI }); return YES(`${Math.round(d)} m ahead: keep moving`); } return NO('No clear view from here: try another way');
  }
  // a proximity bomb of by's on the ground ahead of him
  trap(p, { yaw }, by, d) {
    const { map, game } = this, { s } = p; for (const far of [d, d + 2, d - 2]) { const at = landing(map, s.x + Math.sin(yaw) * far, s.z + Math.cos(yaw) * far), b = chargeOf(map, { ...s, x: at.x, y: groundAt(map, at.x, at.z, 1e4), z: at.z, aimYaw: yaw, aimPitch: 0.5 }, NEAR); if (!b || b.ny < 0.7) continue; if (by === p && gadgetOf(s) !== NEAR) this.as(p, 3); game.charges.put(by, b); return { ...YES(`${Math.round(far)} m ahead: it beeps before it goes off`), kit: by === p ? 3 : undefined }; } return NO('No room for it there: try another way');
  }
  // the wall nearest to him, as a rocket leaves it
  hole(p) {
    const { map, game } = this, { s } = p; let best = null, far = 30; for (const h of map.houses?.list || []) h.b.forEach((b) => { if (b.f || b.st || b.m || (b.k !== K.wall && b.k !== K.window)) return; const [x, y, z] = spot(h, b), [ux, uz] = [[0, 1], [1, 0], [0, -1], [-1, 0]][b.s], [X, Z] = toWorld(h, x + ux * (M.cell / 2 + 0.3), z + uz * (M.cell / 2 + 0.3)), d = Math.hypot(X - s.x, Z - s.z); if (d < far) { far = d; best = [X, h.y + y + 1.2, Z, h]; } });
    if (!best) return NO('No house near by: put one down first, under Houses'); if (far < 3) return NO('A few steps back, please'); game.ruins.blast(BOOM.rocket, best[0], best[1], best[2], null); return YES(`A hole ${Math.round(far)} m from you`);
  }
  // his class, for the class tools, with the pack ready
  as(p, kit) { if (p.s.hp <= 0) return NO('Not while you are down'); p.kit = kit; outfit(p.s, kit); return { ...YES(`${CLASSES[kit].name}: 4, then fire, puts it down`), kit }; }
  // a bot of his side with a pack beside him, who sees for itself that he needs it
  streetDrive(p,tank) {
    const map = this.map;
    if (map.cars.length >= MOST_CARS || this.leaving) return NO('Clear test vehicles first');
    if (!p.s.hp || p.s.air) return NO('Stand on the ground first');
    for (const f of fixtures(map).streets) {
      const x=f.px+f.dx*11, z=f.pz+f.dz*11, yaw=Math.atan2(-f.dx,-f.dz);
      if (map.cars.some(c=>Math.hypot(c.x-x,c.z-z)<8) || treeAt(map,x,z,4) || (waterAt(map,x,z) ?? -Infinity)>heightAt(map,x,z)) continue;
      const c=(tank ? newTank : newCar)(map,x,z,yaw);
      this.game.garage.out(p);
      setBroken(f,false);
      c.idle=c.alone=0;
      c.put=true;
      map.cars.push(c);
      this.own++;
      this.order.push('car');
      sit(map,p.s,{car:map.cars.length,seat:0});
      return {...YES('Drive straight ahead into the streetlight'),yaw,pitch:0,hour:23};
    }
    return NO('No clear approach to a streetlight');
  }
  streetBlast(p, kind) {
    const f = fixtures(this.map).streets.filter(q => q.down == null).sort((a,b) => Math.hypot(a.px-p.s.x,a.pz-p.s.z)-Math.hypot(b.px-p.s.x,b.pz-p.s.z))[0];
    if (!f || Math.hypot(f.px-p.s.x,f.pz-p.s.z) > 60) return NO('No standing streetlight within 60 m');
    this.game.combat.blast(kind, f.px+f.dx*.9, f.ground+(kind === BOOM.rocket ? 1.6 : .1), f.pz+f.dz*.9, p);
    return YES('Down');
  }
  streetTest(p, dusk) {
    if (!p.s.hp || p.s.ride || p.s.air) return NO('Stand on foot first');
    const lights = fixtures(this.map).streets, f = lights[0];
    if (!f) return NO('No streetlights on this map');
    for (const lamp of lights) if (dusk || lamp === f) setBroken(lamp,false);
    const x = f.x+f.dx*10, z = f.z+f.dz*10, yaw = Math.atan2(-f.dx,-f.dz);
    this.stand(p,{x,z},heightAt(this.map,x,z),yaw);
    return { ...YES(dusk ? 'Dusk preview · Streets first, then houses' : 'Shoot the lamp above the road. Repeat to restore it.'), yaw, pitch:dusk ? .06 : .36, dusk, hour:23 };
  }
  helper(p, kit, request) {
    const { map, game } = this, { s } = p; if (s.hp <= 0 || s.ride) return NO('On your feet, please'); this.bring(p, true); const q = [...game.players.values()].filter((o) => o.team === p.team && this.fit(o) && !o.target && o !== p).sort((a, b) => Math.hypot(a.s.x - s.x, a.s.z - s.z) - Math.hypot(b.s.x - s.x, b.s.z - s.z))[0]; if (!q) return NO('No bot of your side is alive');
    if (kit === 1) { s.hp = 30; p.hurtAt = game.tick; } else Object.assign(s, { spare: 0, spare2: 0, spare3: 0, nades: 0 }); game.packs.list = game.packs.list.filter((o) => o.kind !== CLASSES[kit].tool); game.garage.out(q); q.kit = q.s.kit = kit; spawnSoldier(q.s, map, [0, 0], landing(map, s.x + (request ? 12 * Math.sin(request.yaw) : 2.5), s.z + (request ? 12 * Math.cos(request.yaw) : 1))); q.s.wait = 0; q.s.hp = 100; q.hurtAt = q.shotAt = -1e9;
    Object.assign(q.bot, { free: true, foe: null, seen: null, way: null, cover: null, run: null, trip: null, in: null, shell: null, hand: 0, request: null, patrol: null, calm: request ? game.tick + 60 * TICK_RATE : 0 });
    if (request) {
      q.bot.yaw = Math.atan2(s.x - q.s.x, s.z - q.s.z);
      return YES(`Aim at ${q.name} and tap your squad key to request ${kit === 1 ? 'healing' : 'ammo'}`);
    }
    return YES(`${q.name}, ${CLASSES[kit].name}`);
  }
  // an enemy 45 m off with the grenade launcher, who aims a little beside him
  lobbed(p, { yaw }) {
    const a = this.enemy(p, { yaw }, 0, 45); if (!a.ok) return a; const q = this.last, { s } = p, x = s.x + Math.cos(yaw) * 5, z = s.z - Math.sin(yaw) * 5; q.s.mag3 = 1; q.bot.yaw = yaw + Math.PI; q.bot.shell = { x, y: heightAt(this.map, x, z), z, till: this.game.tick + 480, had: q.s.mag3 + q.s.spare3 }; return YES(`${q.name}: look out`);
  }
  // an enemy Recon with a clear view of him, as far off as there is one, who only looks at him through the glass for a while
  glint(p, { yaw }) {
    const { map } = this, { s } = p, y = s.y + 1.58, bots = this.game.battle?.bots; if (!bots) return NO('Only in a battle');
    for (const d of [320, 280, 240, 200, 170, 140, 110, 80]) for (let k = 0; k < 13; k++) { const a = yaw + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.07, q = landing(map, s.x + Math.sin(a) * d, s.z + Math.cos(a) * d), h = heightAt(map, q.x, q.z), far = Math.hypot(q.x - s.x, q.z - s.z); if (Math.abs(far - d) > 6 || meet(map, s.x, y, s.z, q.x, h + 1.5, q.z) || bots.clear(map, s, q, far, y, h + 1.5) < 0.9) continue;
      const r = this.enemy(p, { yaw: a }, 3, d); if (!r.ok) return r; const o = this.last; o.s.x = Math.fround(q.x); o.s.z = Math.fround(q.z); o.s.y = Math.fround(h); o.s.weapon = 1; o.bot.yaw = a + Math.PI; o.bot.stare = { who: p, till: this.game.tick + 60 * TICK_RATE }; return YES(`${o.name}, ${Math.round(far)} m ahead, for a minute`); }
    return NO('No clear view from here: look along open ground');
  }
  // ...and one behind him, who shoots away from him: seen on the small map because he was heard
  heard(p, { yaw }) {
    const a = this.enemy(p, { yaw: yaw + Math.PI }, undefined, 45); if (!a.ok) return a; const q = this.last; Object.assign(q.s, { yaw: yaw + Math.PI, aimYaw: yaw + Math.PI, aimPitch: 0.1, weapon: 1 }); q.s.shots++; this.game.combat.shoot(q, bulletOf(this.map, q.s, q.s.shots), 0); return YES(`${q.name} fired`);
  }
  // the nearest enemy, put so many metres ahead of him, brings him down. dead: with no chance to be helped; car: from the wheel of one
  shot(p, l, d, { dead = false, car = false } = {}) {
    const { map, game } = this, { s } = p; if (s.hp <= 0) return NO('You are down already'); if (s.ride || s.air) return NO('On foot, please'); const got = this.enemy(p, l); if (!got.ok) return got; const q = this.last; const at = landing(map, s.x + Math.sin(l.yaw) * d, s.z + Math.cos(l.yaw) * d);
    if (car) { if (map.cars.length >= MOST_CARS) return NO(`${MOST_CARS} cars is the most`); const c = newCar(map, at.x, at.z, l.yaw + Math.PI); c.idle = c.alone = 0; c.put = true; map.cars.push(c); this.own++; this.order.push('car'); sit(map, q.s, { car: map.cars.length, seat: 0 }); const M = game.battle.bots.motor, way = (i) => { const l = M.left(i, at.x, at.z); return l < 1e5 ? l : -1; }; q.hurtAt = -1e9; q.bot.in = { since: game.tick - 150, still: 0, flag: game.battle.flags.reduce((b, _, i) => (way(i) > way(b) ? i : b), 0), tries: 0, back: 0 }; }   // (with somewhere to go, or he gets out)
    else { spawnSoldier(q.s, map, [0, 0], at); q.s.hp = 100; q.s.yaw = q.s.aimYaw = q.bot.yaw = l.yaw + Math.PI; q.s.weapon = 1; }
    for (const o of game.players.values()) if (o.bot && o.team === p.team) { o.bot.noAid = game.tick + 1800; o.bot.aid = null; }   // (or he is up again before he has seen anything)
    p.foe = q; p.safeTill = 0; clearInterval(p.spare); const till = game.tick + 1800; p.spare = setInterval(() => { if (p.s.hp > 0 || game.tick > till) clearInterval(p.spare); else q.safeTill = game.tick + 30; }, 50); p.spare.unref?.();   // (nor may the others shoot them while he looks)
    game.combat.harm(p, q, 100, l.yaw + Math.PI, dead ? 1 : 0); return YES(`${q.name}, ${CLASSES[q.s.kit].name}`);
  }
  // a medic of his side beside him, who does the rest himself
  medic(p) {
    const { map, game } = this, { s } = p; if (s.dead || s.hp > 0) return NO('Only while you are down'); this.bring(p, true); const q = [...game.players.values()].filter((o) => o.bot && o.alive && !o.target && o.team === p.team && o !== p).sort((a, b) => (a.s.kit === 1 ? 0 : 1) - (b.s.kit === 1 ? 0 : 1))[0]; if (!q) return NO('No bot of your side is alive');
    if (p.foe?.bot) p.foe.bot.calm = game.tick + 900; game.garage.out(q); if (q.s.kit !== 1) q.kit = q.s.kit = 1; spawnSoldier(q.s, map, [0, 0], landing(map, s.x + 2.5, s.z + 1)); q.s.hp = 100; q.hurtAt = q.shotAt = -1e9; Object.assign(q.bot, { free: true, foe: null, seen: null, way: null, cover: null, run: null, trip: null, in: null, noAid: 0 }); return YES(`${q.name} comes`);
  }
  // someone of his own side with a helmet, on foot and with nothing else to do for the moment
  friend(p, { yaw }) {
    this.bring(p, true); if (this.game.battle?.rest === 'away') for (const q of this.game.battle.bots.all()) if (!CLASSES[q.s.kit].helmet) { q.kit = 0; outfit(q.s, 0); }
    const { map, game } = this, { s } = p, far = (q) => Math.hypot(q.s.x - s.x, q.s.z - s.z), q = p.team && [...game.players.values()].filter((o) => o.bot && !o.target && o.team === p.team && o.alive && !o.s.dead && o.s.hp > 0 && !o.s.air && CLASSES[o.s.kit].helmet).sort((a, b) => far(a) - far(b))[0]; if (!q) return NO('Nobody of your side with a helmet is alive just now'); if (s.ride) return NO('Get out of the car first');
    game.garage.out(q); spawnSoldier(q.s, map, [0, 0], landing(map, s.x + Math.sin(yaw) * 8, s.z + Math.cos(yaw) * 8)); q.s.hp = 100; q.safeTill = 0; q.hurtAt = q.shotAt = -1e9; Object.assign(q.bot, { free: true, yaw, foe: null, seen: null, way: null, cover: null, run: null, trip: null, in: null }); return YES(`${q.name}, ${CLASSES[q.s.kit].name}`);
  }
  // four who stand still and show what each shot did (practice.js); the ones before are taken away
  targets(p, { yaw }, all = [25, 50, 100, 200]) {
    if (!this.map || p.s.ride) return NO('Get out of the car first'); const got = this.game.practice.aim(p, yaw, all), not = all.filter((d) => !got.includes(d)); this.order = this.order.filter((q) => q !== 'targets'); if (!got.length) return NO('No clear view from here'); this.order.push('targets');
    return YES(not.length ? `No clear view at ${not.join(' and ')} m from here` : `Targets at ${all.slice(0, -1).join(', ')} and ${all.at(-1)} m`);
  }
  get marks() { return this.game.practice.targets.map((t) => ({ id: t.id, m: t.target, x: t.s.x, y: t.s.y, z: t.s.z })); }
  // a model on the ground in front of him, turned the way he looks, and a little to the right: he would stand in front of it himself
  lay(p, { yaw }, name, size, model) {
    const { map } = this, { s } = p, d = size + (s.ride ? 4 : 0), a = 0.7 + size * 0.2, x = s.x + Math.sin(yaw) * d - Math.cos(yaw) * a, z = s.z + Math.cos(yaw) * d + Math.sin(yaw) * a; if (this.laid.length >= MOST_MODELS) return NO(`${MOST_MODELS} models is the most`); if (Math.max(Math.abs(x), Math.abs(z)) > map.half - 2) return NO('That is outside the map');
    const id = this.next++; this.laid.push({ id, name, model, x, z, yaw }); this.order.push(id); return YES(name);
  }
  // every class of both sides beside each other, facing him, in the order of CLASSES: side 1 and side 2 of each in turn. Only to look at, as the models are
  lineup(p, { yaw }, act) {
    const old = this.laid.filter((m) => m.model.kind === 'soldier').map((m) => m.id); this.laid = this.laid.filter((m) => !old.includes(m.id)); this.order = this.order.filter((q) => !old.includes(q.line?.[0])); if (this.laid.length + CLASSES.length * 2 > MOST_MODELS) return NO(`${MOST_MODELS} models is the most`);
    const { map } = this, { s } = p, fx = Math.sin(yaw), fz = Math.cos(yaw), line = [], show = { launch: [[0, 1], [2, 1], [1, 2], [4, 2]], throw: [[1, 1], [2, 1], [1, 2], [2, 2]], throwlow: [[1, 1], [2, 1], [1, 2], [2, 2]], tools: [[0, 1], [3, 1], [4, 1], [0, 2]], pistol: [[0, 1], [4, 1], [1, 2], [3, 2]] }[act]; CLASSES.forEach((c, kit) => { for (const side of [1, 2]) { const k = show?.findIndex((q) => q[0] === kit && q[1] === side); if (k === -1) continue; const n = show ? (k - 1.5) * 1.3 : kit * 2 + side - 0.5 - CLASSES.length, d = show ? 5 : 7, a = n * 1.15 + Math.sign(n) * 0.35, x = s.x + fx * d - fz * a, z = s.z + fz * d + fx * a; if (Math.max(Math.abs(x), Math.abs(z)) > map.half - 2) continue; const id = this.next++; line.push(id); this.laid.push({ id, name: `${c.name}, side ${side}`, model: { kind: 'soldier', team: side, kit, act }, x, z, yaw: yaw + Math.PI }); } });
    if (!line.length) return NO('That is outside the map'); this.order.push({ line }); return YES(show ? 'Four soldiers' : 'Each class twice: side 1, then side 2');
  }
  // takes away the last n things put down, cars and models alike
  undo(n) {
    if (!this.map || !this.order.length) return NO('Nothing left that was put down'); const gone = this.order.slice(-Math.min(n, this.order.length)), cars = gone.reduce((n, q) => n + (q === 'car' ? 1 : q.cars || 0), 0); if (cars) { const a = this.remove(cars); if (!a.ok) return a; } const houses = new Set(gone.flatMap((q) => q.houses || [])); if (houses.size) this.game.build(this.map.houses.list.filter((h) => !houses.has(h))); if (gone.includes('targets')) this.game.practice.clear();
    for (const o of gone) if (o.pads) this.releaseRange(o);
    this.order.length -= gone.length; this.laid = this.laid.filter((m) => !gone.some((q) => q === m.id || q.line?.includes(m.id))); return YES(gone.length > 1 ? `${gone.length} removed` : 'Removed');
  }
  // where he looks, on the land
  at(p, { yaw, pitch }, then) {
    const { map } = this, { s } = p, k = Math.cos(pitch), dx = Math.sin(yaw) * k, dy = Math.sin(pitch), dz = Math.cos(yaw) * k, e = s.y + 1.6, wall = houseHit(map, s.x, e, s.z, dx * SIGHT, dy * SIGHT, dz * SIGHT); for (let d = 1; d < SIGHT; d += 0.5) { const x = s.x + dx * d, y = e + dy * d, z = s.z + dz * d; if (Math.max(Math.abs(x), Math.abs(z)) > map.half - 2) break; if (wall && d > wall.t * SIGHT) return then(wall.x + wall.nx * 0.1, wall.y + wall.ny * 0.1, wall.z + wall.nz * 0.1); const h = heightAt(map, x, z); if (y <= h) return then(x, h, z); } return NO('Look at the ground');
  }
  // the house he looks at, or the one he stands in, or the nearest
  this(p, { yaw, pitch }, then) {
    const { map } = this, { s } = p, list = map.houses?.list || [], k = Math.cos(pitch); if (!list.length) return NO('Put down a house first'); const m = houseHit(map, s.x, s.y + 1.6, s.z, Math.sin(yaw) * k * SIGHT, Math.sin(pitch) * SIGHT, Math.cos(yaw) * k * SIGHT); if (m) return then(m.house);
    return then([...list].sort((a, b) => Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z))[0]);
  }
  // the same house, whole, of the next material
  material(h) {
    this.game.ruins.mend(h); const { x, y, z, t, w, d, n, b } = h, o = { x, y, z, t, w, d, n, m: (h.m + 1) % 3, b: b.map((q) => ({ ...q, st: 0, m: 0 })) }, list = this.map.houses.list.map((q) => (q === h ? o : q));
    this.game.build(list); const now = this.map.houses.list[list.indexOf(o)]; for (const q of this.order) if (q.houses?.includes(h)) q.houses[q.houses.indexOf(h)] = now; return YES(['Plaster', 'Stone', 'Wood'][o.m]);
  }
  // up to four bots, enemies first, standing about on its floors for a minute (hold: bots.js, practice.js)
  inside(p, h) {
    const b = this.game.battle;
    if (b?.rest === 'away') {
      const team = other(p.team);
      for (let n = [...b.bots.all()].filter(q => q.team === team).length; n < 4; n++) b.bots.add(team).bot.called = true;
    } const { map, game } = this, now = game.tick, free = [...game.players.values()].filter((q) => q.bot && q.alive && !q.s.dead && q.s.hp > 0 && !q.s.ride && !q.s.air && !(q.bot.hold > now)).sort((a, b) => (a.team === p.team) - (b.team === p.team)).slice(0, 4), floors = h.b.filter((b) => b.k === K.floor && b.st === 0).sort(() => Math.random() - 0.5); if (!free.length) return NO('No soldier is free'); if (!floors.length) return NO('No floor is left');
    free.forEach((q, i) => { const b = floors[i % floors.length], [u, , v] = spot(h, b), [x, z] = toWorld(h, u + (Math.random() - 0.5) * 1.2, v + (Math.random() - 0.5) * 1.2), { s } = q; Object.assign(s, { x: Math.fround(x), z: Math.fround(z), y: Math.fround(h.y + b.f * M.storey), vx: 0, vz: 0, vy: 0, act: 0, grounded: true, prone: false }); q.bot.hold = now + 60 * TICK_RATE; q.bot.yaw = Math.random() * 6; if (q.bot.home) q.bot.home = { x, z }; }); return YES(`${free.length} soldiers, for a minute`);
  }
  // the car nearest to where he looks; his own when he sits in one
  with(p, { yaw, pitch }, then) {
    const { map } = this, { s } = p; if (s.ride) return then(map.cars[s.ride - 1]); let best = null, least = 0.35; for (const c of map.cars) { const dx = c.x - s.x, dy = c.y - s.y - 1.6, dz = c.z - s.z, l = Math.hypot(dx, dy, dz), k = Math.cos(pitch), off = Math.acos(clamp((dx * Math.sin(yaw) * k + dy * Math.sin(pitch) + dz * Math.cos(yaw) * k) / (l || 1), -1, 1)) - Math.atan2(2.2, l); if (l < 120 && off < least) { least = off; best = c; } } return best ? then(best) : NO('Look at a car');
  }
  // From the end of the list only: everyone in a car is told by its number. Whoever sits there gets out first, and the car
  // goes a moment later, when the browsers have heard that nobody drives it (its engine would sound on)
  remove(n) {
    const { map, game } = this; if (this.leaving) return NO('One moment'); n = Math.min(n, this.own); if (!n) return NO('Nothing left that you put down'); const gone = map.cars.slice(-n);
    const empty = () => { for (const c of gone) { for (const id of c.seats) { const q = id && game.players.get(id); if (q && map.cars[q.s.ride - 1] === c) leave(map, q.s, true); } c.seats.fill(0); c.vx = c.vz = 0; c.horn = false; } }; empty();
    this.leaving = setTimeout(() => { this.leaving = null; if (this.game.current.map !== map || this.of !== map.cars) return; empty(); map.cars.length -= n; this.own -= n; for (const q of game.players.values()) if (q.bot?.trip?.car >= map.cars.length) q.bot.trip = null; }, 500); this.leaving.unref?.(); return YES(n > 1 ? `${n} removed` : 'Removed');
  }
}
