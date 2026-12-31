// The guns: what their numbers mean, the pistol and the launchers. The rest are in classes.js.
import { hash } from './weather.js';
import { CLASSES, classOf } from './classes.js';
import { ID, clipOf, reloads } from './clips.js';
const RAD = Math.PI / 180;
//   every    ticks between shots (60 a second)        mag, spare   rounds in it, and carried besides
//   speed    m/s from the barrel; drag: how quickly the air slows it (1/m); it falls as anything does
//   damage   of 100, up to near metres, falling to far's; legs: times that (the head has a rule of its own: `wound` in server/combat.js)
//   aimed, hip, moving   degrees off the line: aiming, from the hip, and added when running; heat: added when hot
//   once     a shot for each press; raise: ticks to bring it up; falls: how much of gravity it feels; life: seconds it flies
//   loads    how it is reloaded: RELOADS in clips.js (none said: a magazine)
//   blast    what it does where it lands (blast.js) instead of hitting like a bullet
//   kick     how far a shot throws the view: degrees up, and at most to either side
// What is in slot 1 is the class's own (classes.js); those have their places from 6 on. So is the launcher in slot 3: the rocket
// launcher (3) is for cars and walls; the grenade launcher (9) throws in an arc, for people behind something
export const GUNS = [null, CLASSES[0].gun, {
  name: 'Pistol', loads: 'pistol', once: true, every: 8, mag: 15, spare: 60, speed: 370, drag: 0.0018, damage: [30, 13], near: 18, far: 80, legs: 0.85,
  aimed: 0.12, hip: 1, moving: 0.7, heat: 1.1, kick: [0.75, 0.3],
}, {
  name: 'Rocket launcher', loads: 'rocket', reload: 1.25, once: true, every: 45, mag: 1, spare: 5, speed: 105, drag: 0, falls: 0.22, life: 6, blast: 0, raise: 16, damage: [0, 0], near: 1, far: 2, legs: 1,
  aimed: 0.1, hip: 1.8, moving: 1, heat: 0, kick: [1.7, 0.5],
}, null, null, CLASSES[1].gun, CLASSES[2].gun, CLASSES[3].gun, {
  name: 'Grenade launcher', loads: 'shells', reload: 1.2, once: true, every: 48, mag: 3, spare: 3, speed: 76, drag: 0, life: 9, blast: 5, raise: 12, damage: [0, 0], near: 1, far: 2, legs: 1,
  aimed: 0.15, hip: 1.6, moving: 0.9, heat: 0, kick: [1.2, 0.4],
}, {   // the helicopter's rocket pods and the gun under its nose (heli.js). metal: what a hit takes off a vehicle; cools: of its heat, each tick
  name: 'Rockets', every: 9, speed: 125, drag: 0, falls: 0.12, life: 5, blast: 6, damage: [0, 0], near: 1, far: 2, legs: 1, aimed: 0.35, hip: 0.35, moving: 0, heat: 0, cools: 1, kick: [0, 0],
}, {
  name: 'Nose gun', take: 'rifle_shot_heavy', rate: 0.7, loud: 1.5, every: 6, speed: 620, drag: 0.0006, life: 2.5, damage: [42, 26], near: 60, far: 400, legs: 0.9, metal: 2.4, aimed: 0.16, hip: 0.16, moving: 0, heat: 0.25, warms: 2, cools: 1, kick: [0, 0],
}, CLASSES[4].gun, {   // the Engineer's sentry gun (sentry.js): it shoots by itself, so nothing here is about hands
  name: 'Sentry gun', take: 'rifle_shot', rate: 1.45, loud: 0.8, every: 7, speed: 620, drag: 0.0014, life: 1.2, damage: [12, 8], near: 22, far: 60, legs: 0.9, aimed: 0.85, hip: 0.85, moving: 0, heat: 0, kick: [0, 0],
}, {   // the tank's gun and the machine gun in its hatch (tank.js). every: only so long as the reload is kept in whole numbers
  name: 'Main gun', every: 240, speed: 260, drag: 0, falls: 0.6, life: 5, blast: 8, damage: [0, 0], near: 1, far: 2, legs: 1, aimed: 0.04, hip: 0.04, moving: 0, heat: 0, cools: 1, kick: [0, 0],
}, {
  name: 'Machine gun', take: 'rifle_shot_heavy', rate: 0.8, loud: 1.35, every: 6, speed: 640, drag: 0.0007, life: 2.5, damage: [34, 20], near: 50, far: 300, legs: 0.9, metal: 1.4, aimed: 0.22, hip: 0.22, moving: 0, heat: 0.3, warms: 2, cools: 1, kick: [0.12, 0.08],
}, {   // the guns of a military base (emplacement.js), against helicopters and against tanks
  name: 'Anti-air gun', take: 'rifle_shot_heavy', rate: 0.6, loud: 1.7, every: 8, speed: 520, drag: 0.0003, falls: 0.4, life: 1.5, damage: [60, 45], near: 80, far: 400, legs: 0.9, metal: 3.6, aimed: 0.65, hip: 0.65, moving: 0, heat: 0, warms: 3, cools: 1, kick: [0.1, 0.06],
}, {
  name: 'Anti-tank gun', every: 105, speed: 320, drag: 0, falls: 0.15, life: 3, blast: 8, damage: [0, 0], near: 1, far: 2, legs: 1, aimed: 0.05, hip: 0.05, moving: 0, heat: 0, cools: 1, kick: [0.6, 0.1],
}, {   // the attack boat's two barrels, one after the other (boat.js): through cars, boats and helicopters, hardly through a tank
  name: 'Twin cannon', take: 'rifle_shot_heavy', rate: 0.5, loud: 1.8, every: 9, speed: 460, drag: 0.0004, falls: 0.7, life: 2.5, damage: [75, 55], near: 80, far: 400, legs: 0.9, metal: 4.6, aimed: 0.14, hip: 0.14, moving: 0, heat: 0.2, warms: 5, cools: 1, kick: [0.1, 0.06],
}];
const CREW = { 10: 4, 6: 10, 7: 11, 8: 14, 9: 15, 11: 18 };   // (slots a crew has: PODS and NOSE, CANNON and HATCH, TWIN)
export const LOBS = 9;   // the grenade launcher's number here
// which gun is in slot k of soldier s, and the one in his hands: its number here, and the gun itself (undefined or null: none)
export const gunIn = (s, k) => (k === 1 ? classOf(s).gun : k === 3 ? GUNS[classOf(s).launcher] : GUNS[CREW[k] ?? k]), gunId = (s) => (s.weapon === 1 ? classOf(s).gun.id : s.weapon === 3 ? classOf(s).launcher : CREW[s.weapon] ?? s.weapon), gunOf = (s) => gunIn(s, s.weapon);
// how many times as fast as it was made his clip is played, and where in it he is, in the clip's own seconds
export const rateOf = (s) => (reloads(s.act) && gunOf(s)?.reload) || clipOf(s.act)?.rate || 1, secondsIn = (s) => s.actT / 60 * rateOf(s);
// each gun's rounds are the soldier's own: s[MAG[slot]] in it, s[SPARE[slot]] carried
export const MAG = ['', 'mag', 'mag2', 'mag3', '', ''], SPARE = ['', 'spare', 'spare2', 'spare3', '', ''];
export const HOT = 100;   // heat goes from 0 to this
// how far off the line shots may go now, in radians
// SHAKY: added when he shoots sitting shot down, on one elbow
const SHAKY = 0.55;
export const spreadOf = (g, s, aimed) => ((aimed ? g.aimed : g.hip) + (s.act === ID.downed_wave || s.act === ID.downed_recover ? SHAKY : 0) + g.moving * Math.min(1, Math.hypot(s.vx, s.vz) / 3.5) * (aimed ? 0.35 : 1) + g.heat * (s.heat / HOT) ** 1.5) * (s.prone ? g.steady?.[1] ?? 0.35 : s.crouch ? g.steady?.[0] ?? 0.7 : 1) * RAD;
// shot number n's place in that circle: the same on the server and in the player's browser
export function scatter(n, wide) { const a = hash(n * 2 + 11) * Math.PI * 2, r = Math.sqrt(hash(n * 2 + 12)) * wide; return [Math.sin(a) * r, Math.cos(a) * r]; }
export const damageAt = (g, d) => g.damage[0] + (g.damage[1] - g.damage[0]) * Math.min(1, Math.max(0, (d - g.near) / (g.far - g.near)));
