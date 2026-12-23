// The guns, by the slot that holds them (clips.js). All that makes one gun differ from another is here.
import { hash } from './weather.js';
const RAD = Math.PI / 180;
//   every    ticks between shots (60 a second)        mag, spare   rounds in it, and carried besides
//   speed    m/s from the barrel; drag: how quickly the air slows it (1/m); it falls as anything does
//   damage   of 100, up to near metres, falling to far's; head, legs: times that
//   aimed, hip, moving   degrees off the line: aiming, from the hip, and added when running; heat: added when hot
//   kick     how far a shot throws the view: degrees up, and at most to either side
export const GUNS = [null, {
  name: 'Rifle', every: 5, mag: 30, spare: 210, speed: 820, drag: 0.0009, damage: [27, 17], near: 60, far: 250, head: 2.2, legs: 0.85,
  aimed: 0.05, hip: 1.1, moving: 0.8, heat: 0.75, kick: [0.42, 0.24],
}, null, null, null];
export const HOT = 100;   // heat goes from 0 to this
// how far off the line shots may go now, in radians
export const spreadOf = (g, s, aimed) => ((aimed ? g.aimed : g.hip) + g.moving * Math.min(1, Math.hypot(s.vx, s.vz) / 3.5) * (aimed ? 0.35 : 1) + g.heat * (s.heat / HOT) ** 1.5) * (s.crouch ? 0.7 : 1) * RAD;
// shot number n's place in that circle: the same on the server and in the player's browser
export function scatter(n, wide) { const a = hash(n * 2 + 11) * Math.PI * 2, r = Math.sqrt(hash(n * 2 + 12)) * wide; return [Math.sin(a) * r, Math.cos(a) * r]; }
export const damageAt = (g, d) => g.damage[0] + (g.damage[1] - g.damage[0]) * Math.min(1, Math.max(0, (d - g.near) / (g.far - g.near)));
