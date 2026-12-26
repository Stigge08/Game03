// The benchmark's fight: what each of the 32 soldiers does, tick by tick. The same every run, for the server test
// (tools/bench/) and the page that draws it (bench.html). It repeats after LOOP ticks.
import { BTN, CMD } from '../../shared/sim.js';
export const SOLDIERS = 32, LOOP = 1500;
// where soldier i starts, metres from the spawn: a few close by, the rest out to about 45 m
export function place(i) { const a = i * 2.39996, r = i ? 3 + 42 * (i / SOLDIERS) ** 1.3 : 0; return [Math.sin(a) * r, Math.cos(a) * r]; }
// their side and class: all of both, near by and far off, so that everything soldiers wear and carry is drawn
export const sideOf = (i) => 1 + i % 2, kitOf = (i) => (i >> 1) % 4;
// four cars among them: where each starts, metres from the spawn, and how it is driven (null: it stands)
export const CARS = [[-9, 14, 0.4], [12, 16, 2.4], [16, -8, 0], [-15, 4, 1.2]];
export function drives(i, tick) { return i < 2 ? { mx: i ? 0.8 : -0.7, mz: 0.5, hand: tick % 600 > 570 } : null; }
// and two tanks: one drives round, the other stands and fires its main gun as often as it can
export const TANKS = [[-17, -13, 0.9], [21, 5, -1.2]];
export function rolls(i, tick) { return i ? null : { mx: 0.45, mz: 0.7, hand: tick % 700 > 660 }; }
export const fires = (i, tick) => i === 1 && tick % 240 === 60;
export function orders(i, tick) {
  const t = (tick + i * 97) % LOOP, turn = i * 0.7 + t / LOOP * Math.PI * 2, leg = Math.floor(t / 150), at = t % 150;
  const o = { mx: 0, mz: 1, yaw: turn, pitch: Math.sin(t / 60) * 0.2, buttons: 0, cmd: 0 };
  if (t === 1 || tick === 1) o.cmd = CMD.MEDIUM + (i % 4 === 3 ? 1 + (i >> 2) % 2 : 0);   // take a weapon out: mostly the one that shoots
  if (leg === 1) o.buttons = BTN.SPRINT;
  if (leg === 2) { o.buttons = BTN.AIM | (at % 60 > 20 ? BTN.FIRE : 0); o.mx = at < 75 ? 1 : -1; o.mz = 0; }   // strafe, aiming and shooting
  if (leg === 3) { o.mz = 0; o.buttons = BTN.CROUCH; }
  if (leg === 4 && at === 5) o.cmd = CMD.RELOAD;
  if (leg === 5 && at === 5) o.cmd = CMD.GRENADE;
  if (leg === 6 && at === 40) o.buttons = BTN.JUMP;
  if (leg === 7) { o.mz = 0; o.buttons = BTN.AIM | (at % 60 > 20 ? BTN.FIRE : 0); if (at % 30 === 0) o.cmd = 23 + (at / 30) % 4; }   // stands, aiming, being hit
  if (leg >= 8) { o.mz = 0; if (t === 1200) o.cmd = CMD.DOWN; if (t === 1490) o.cmd = CMD.USE; }   // goes limp, sits up, is helped up: about four are falling at any time
  return o;
}
