// The benchmark's fight: what each of the 32 soldiers does, tick by tick. The same every run, for the server test
// (tools/bench/) and the page that draws it (bench.html). It repeats after LOOP ticks.
import { BTN, CMD } from '../../shared/sim.js';
export const SOLDIERS = 32, LOOP = 1500;
// where soldier i starts, metres from the spawn: a few close by, the rest out to about 45 m
export function place(i) { const a = i * 2.39996, r = i ? 3 + 42 * (i / SOLDIERS) ** 1.3 : 0; return [Math.sin(a) * r, Math.cos(a) * r]; }
// their side and class: all of both, near by and far off, so that everything soldiers wear and carry is drawn
export const sideOf = (i) => 1 + i % 2, kitOf = (i) => (i >> 1) % 5;
// four cars among them: where each starts, metres from the spawn, and how it is driven (null: it stands)
export const CARS = [[-9, 14, 0.4], [12, 16, 2.4], [16, -8, 0], [-15, 4, 1.2]];
export function drives(i, tick) { return i < 2 ? { mx: i ? 0.8 : -0.7, mz: 0.5, hand: tick % 600 > 570 } : null; }
// who rides in them: [soldier, car, seat]. Two at the guns on the roofs of the cars that drive; with ?full all four stand side by side with five in each
export const RIDERS = [[30, 0, 4], [31, 1, 4]], ROW = [[-9, 6, 3.1], [-3, 6, 3.1], [3, 6, 3.1], [9, 6, 3.1]], FULL = Array.from({ length: 20 }, (_, n) => [n + 12, n % 4, Math.floor(n / 4)]);
export const guns = (i, tick) => ({ mx: 0, mz: 0, cmd: 0, yaw: tick / 80 + i, pitch: Math.sin(tick / 70) * 0.12, buttons: (tick + i * 40) % 200 < 90 ? BTN.FIRE : 0 });
// and two tanks: one drives round, the other stands and fires its main gun as often as it can
export const TANKS = [[-17, -13, 0.9], [21, 5, -1.2]];
export function rolls(i, tick) { return i ? null : { mx: 0.45, mz: 0.7, hand: tick % 700 > 660 }; }
export const fires = (i, tick) => i === 1 && tick % 240 === 60;
// and in the air: an attack helicopter that circles, and a transport helicopter that hangs there turning, its ramp down. { kind, x, z: metres from the spawn, up, yaw }
export const FLIERS = 2;
export function flies(n, tick) { const a = tick / 220; return n ? { kind: 3, x: 10 + Math.sin(tick / 160) * 2, z: 30, up: 13, yaw: tick / 300 } : { kind: 1, x: Math.sin(a) * 34, z: Math.cos(a) * 34, up: 17, yaw: a + Math.PI / 2 }; }
// sentry guns: where they stand, and whether each has someone in its sights
export const GUARDS = [[-6, 9], [7, 11], [-13, -5], [12, -10], [3, 22], [-20, 12]];
export const sees = (n, tick) => (tick + n * 130) % 400 < 170;
// breach packs and proximity bombs: on the ground, but for the first four, which hang on the cars and tanks. One bomb beeps now and then, and four packs go off at once
export const LAID = Array.from({ length: 20 }, (_, n) => { const a = n * 2.4, r = 4 + n * 1.3; return { bomb: n % 3 === 2 && n > 3, car: n < 4 ? n + 2 : 0, x: Math.sin(a) * r, z: Math.cos(a) * r }; });
export const beeps = (n, tick) => (n === 5 ? Math.max(0, 90 - (tick % 500)) : 0), bursts = (tick) => tick % 750 === 400;
export function orders(i, tick) {
  const t = (tick + i * 97) % LOOP, turn = i * 0.7 + t / LOOP * Math.PI * 2, leg = Math.floor(t / 150), at = t % 150;
  const o = { mx: 0, mz: 1, yaw: turn, pitch: Math.sin(t / 60) * 0.2, buttons: 0, cmd: 0 };
  if (t === 1 || tick === 1) o.cmd = CMD.MEDIUM + (i % 4 === 3 ? 1 + (i >> 2) % 2 : 0);   // take a weapon out: mostly the one that shoots
  if (leg === 1) o.buttons = BTN.SPRINT;
  if (leg === 2) { o.buttons = BTN.AIM | (at % 60 > 20 ? BTN.FIRE : 0); o.mx = at < 75 ? 1 : -1; o.mz = 0; }   // strafe, aiming and shooting
  if (leg === 3) { o.mz = 0; o.buttons = BTN.CROUCH; }
  if (leg === 4 && at === 5) o.cmd = CMD.RELOAD;
  if (leg === 5 && at === 5) o.cmd = CMD.GRENADE;
  if (leg === 1 && at === 5) o.cmd = CMD.DROP_PACK;   // (who has one)
  if (leg === 4 && at === 140 && i % 6 === 0) o.cmd = CMD.SMOKE;
  if (leg === 6 && at === 40) o.buttons = BTN.JUMP;
  if (leg === 6) { if (at === 60) o.cmd = CMD.GADGET; if (at > 120 && at < 125) o.buttons = BTN.FIRE; if (at === 130) o.cmd = CMD.MEDIUM; }   // the class's own: a sentry gun, a breach pack, a proximity bomb
  if (leg === 7) { o.mz = 0; o.buttons = BTN.AIM | (at % 60 > 20 ? BTN.FIRE : 0); if (at % 30 === 0) o.cmd = 23 + (at / 30) % 4; }   // stands, aiming, being hit
  if (leg >= 8) { o.mz = 0; if (t === 1200) o.cmd = CMD.DOWN; if (t === 1490) o.cmd = CMD.USE; }   // goes limp, sits up, is helped up: about four are falling at any time
  return o;
}
