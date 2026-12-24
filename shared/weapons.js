// The guns, by the slot that holds them (clips.js). All that makes one gun differ from another is here.
import { hash } from './weather.js';
const RAD = Math.PI / 180;
//   every    ticks between shots (60 a second)        mag, spare   rounds in it, and carried besides
//   speed    m/s from the barrel; drag: how quickly the air slows it (1/m); it falls as anything does
//   damage   of 100, up to near metres, falling to far's; head, legs: times that
//   aimed, hip, moving   degrees off the line: aiming, from the hip, and added when running; heat: added when hot
//   once     a shot for each press; raise: ticks to bring it up; falls: how much of gravity it feels; life: seconds it flies
//   blast    what it does where it lands (blast.js) instead of hitting like a bullet
//   kick     how far a shot throws the view: degrees up, and at most to either side
export const GUNS = [null, {
  name: 'Rifle', every: 5, mag: 30, spare: 210, speed: 820, drag: 0.0009, damage: [27, 17], near: 60, far: 250, head: 2.2, legs: 0.85,
  aimed: 0.05, hip: 1.1, moving: 0.8, heat: 0.75, kick: [0.42, 0.24],
}, {
  name: 'Pistol', once: true, every: 8, mag: 15, spare: 60, speed: 370, drag: 0.0018, damage: [30, 13], near: 18, far: 80, head: 2, legs: 0.85,
  aimed: 0.12, hip: 1, moving: 0.7, heat: 1.1, kick: [0.75, 0.3],
}, {
  name: 'Launcher', once: true, every: 45, mag: 1, spare: 5, speed: 105, drag: 0, falls: 0.22, life: 6, blast: 0, raise: 16, damage: [0, 0], near: 1, far: 2, head: 1, legs: 1,
  aimed: 0.1, hip: 1.8, moving: 1, heat: 0, kick: [1.7, 0.5],
}, null, null];
// each gun's rounds are the soldier's own: s[MAG[slot]] in it, s[SPARE[slot]] carried
export const MAG = ['', 'mag', 'mag2', 'mag3', '', ''], SPARE = ['', 'spare', 'spare2', 'spare3', '', ''], NADES = 3;
export const HOT = 100;   // heat goes from 0 to this
// how far off the line shots may go now, in radians
export const spreadOf = (g, s, aimed) => ((aimed ? g.aimed : g.hip) + g.moving * Math.min(1, Math.hypot(s.vx, s.vz) / 3.5) * (aimed ? 0.35 : 1) + g.heat * (s.heat / HOT) ** 1.5) * (s.prone ? 0.35 : s.crouch ? 0.7 : 1) * RAD;
// shot number n's place in that circle: the same on the server and in the player's browser
export function scatter(n, wide) { const a = hash(n * 2 + 11) * Math.PI * 2, r = Math.sqrt(hash(n * 2 + 12)) * wide; return [Math.sin(a) * r, Math.cos(a) * r]; }
export const damageAt = (g, d) => g.damage[0] + (g.damage[1] - g.damage[0]) * Math.min(1, Math.max(0, (d - g.near) / (g.far - g.near)));
