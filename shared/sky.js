// A soldier who isn't on the ground: in the plane, falling, or under a parachute. Part of sim.js's step, so it is run by
// the server and predicted by the browser alike. input.at: the tick the plane was drawn at (worked out from `see`).
import { clamp, wrapAngle } from '../fieldkit/core/math.js';
import { ID } from './clips.js';
import { heightAt, waterAt } from './terrain.js';
import { topAt as floorAt } from './houses.js';
import { CABIN, SHOVE, outside, planeAt, standAt } from './plane.js';
import { BTN, CMD, MOVE, collide, groundAt, landing, newSoldier, settle } from './sim.js';

export const AIR = { RIDE: 1, FALL: 2, CHUTE: 3 };
const DT = 1 / 60, G = 9.81, OPENS = 60, CHEST = 1.05;   // OPENS: the parachute opens by itself so many metres up. It needs up to 47 of them, after a full dive
// In the plane: ox, oz are where he stands in it, ey is 1 once he runs for the ramp, leg is the pass on which he has to be out.
// Falling: ey is 1 if he left something too low for a parachute, up counts the ticks. Under the parachute: up counts them again, ox is how hard he turns; ex, ez is the shore he is dragged to.
export function board(map, s, tick) {
  const P = planeAt(tick, map.half), [x, z] = standAt(s.id || 0), { id, team, kit, hitN, shots, wait } = s;
  Object.assign(s, newSoldier(kit), { id, team, hitN, shots, wait, air: AIR.RIDE, ox: x, oz: z, leg: (P.left > 4 ? P.k : P.k + 1) & 255, yaw: wrapAngle(P.yaw + Math.PI) }); const o = outside(P, x, z); s.x = o.x; s.y = o.y; s.z = o.z; settle(s);
}
// how high over what is below: the land, a roof or the water
export function above(map, s) { const w = waterAt(map, s.x, s.z), h = floorAt(map, s.x, s.z, s.y + 0.4, heightAt(map, s.x, s.z)); return s.y - Math.max(h, w ?? -1e9); }
export function sky(map, s, input) {
  const pressed = input.buttons & ~s.buttons, dead = s.dead || s.hp === 0; s.buttons = input.buttons; s.aimYaw = input.yaw; s.aimPitch = input.pitch; s.aim = s.crouch = s.prone = false; s.eye += (1.58 - s.eye) * 0.14; s.side += (0.42 - s.side) * 0.17; s.cool = s.heat = s.ready = 0;
  const I = dead ? { mx: 0, mz: 0, jump: false } : { mx: input.mx, mz: input.mz, jump: !!(pressed & BTN.JUMP) || input.cmd === CMD.USE };
  if (s.air === AIR.RIDE) ride(map, s, input, I); else { if (s.air === AIR.FALL) fall(map, s, input, I, dead); else glide(map, s, input, I, dead); down(map, s, dead); } settle(s);
}
function ride(map, s, input, I) {
  const at = input.at ?? 0, P = planeAt(at, map.half), Q = planeAt(at - 1, map.half), late = (P.k - s.leg) & 255, out = (late === 0 && P.left <= 0) || (late > 0 && late < 100); s.grounded = true; s.yaw = wrapAngle(s.yaw + wrapAngle(P.yaw - Q.yaw));
  if (P.green && (I.jump || (late === 0 && P.left < SHOVE))) s.ey = 1; const sn = Math.sin(input.yaw - P.yaw), cs = Math.cos(input.yaw - P.yaw), l = Math.max(1, Math.hypot(I.mx, I.mz)), v = s.ey ? 5.2 : 1.9; let x = (sn * I.mz - cs * I.mx) / l * v, z = (cs * I.mz + sn * I.mx) / l * v; if (s.ey) { x = clamp(-s.ox * 3, -1.5, 1.5); z = -v; }
  // (vx, vz: how he walks in it, turned as the world is)
  const S = Math.sin(P.yaw), C = Math.cos(P.yaw), lx = (s.vx * C - s.vz * S) * 0.83 + x * 0.17, lz = (s.vx * S + s.vz * C) * 0.83 + z * 0.17, nx = clamp(s.ox + lx * DT, -CABIN.wide, CABIN.wide), nz = Math.min(CABIN.front, s.oz + lz * DT);
  const stop = CABIN.edge + 0.35, held = nz < stop && !P.green; s.vx = lx * C + lz * S; s.vz = lz * C - lx * S; s.ox = nx; s.oz = held ? stop : nz; if (Math.hypot(lx, lz) > 0.3) s.yaw = wrapAngle(s.yaw + clamp(wrapAngle(Math.atan2(s.vx, s.vz) - s.yaw), -0.14, 0.14));
  const go = out || s.oz < CABIN.edge, o = outside(P, s.ox, go ? Math.min(s.oz, CABIN.edge - 0.2) : s.oz); s.x = o.x; s.y = o.y; s.z = o.z; s.vy = 0; if (!go) return;
  s.air = AIR.FALL; s.grounded = false; s.vx = P.vx * 0.96; s.vz = P.vz * 0.96; s.vy = -1.2; s.up = 0; s.ox = s.oz = s.ex = s.ey = s.ez = 0; s.y -= 0.6;
}
function fall(map, s, input, I, dead) {   // flat on the air, or head first where he looks
  s.up = Math.min(250, s.up + 1); const fx = Math.sin(input.yaw), fz = Math.cos(input.yaw), dive = I.mz > 0 ? clamp(-input.pitch * 1.25 - 0.1, 0, 1) : 0, on = I.mz * (I.mz > 0 ? 17 - 9 * dive : 6), side = I.mx * 11, most = dead ? 58 : 48 + 26 * dive - (I.mz < 0 ? 6 : 0);
  s.vx += (fx * on - fz * side - s.vx) * 0.0135; s.vz += (fz * on + fx * side - s.vz) * 0.0135; s.vy -= G * DT * (1 - (s.vy / most) ** 2); if (!dead) s.yaw = wrapAngle(s.yaw + clamp(wrapAngle(input.yaw - s.yaw), -0.045, 0.045));
  const h = above(map, s); if (!dead && !s.ey && ((I.jump && s.up > 40) || h < OPENS)) { s.air = AIR.CHUTE; s.up = 0; s.ox = 0; }
}
function glide(map, s, input, I, dead) {
  s.up = Math.min(250, s.up + 1); const w = Math.min(1, s.up / 80), h = above(map, s), near = h < 5 && !dead ? 0.5 : 0, fast = Math.max(0, I.mz), slow = Math.max(0, -I.mz), on = (9 + 4 * fast - 5 * slow) * (1 - near) * w, sink = (5 + 2.2 * fast - 1.6 * slow) * (1 - near);
  // the lines turn it; going faster, it also comes round to where he looks
  s.ox += (clamp(-I.mx + fast * clamp(wrapAngle(input.yaw - s.yaw) * 1.4, -1, 1), -1, 1) - s.ox) * 0.05; s.yaw = wrapAngle(s.yaw + s.ox * 0.019 * w); const k = 0.008 + 0.045 * w; s.vx += (Math.sin(s.yaw) * on - s.vx) * k; s.vz += (Math.cos(s.yaw) * on - s.vz) * k; s.vy += (-sink * (1 + Math.abs(s.ox) * 0.25) - s.vy) * (0.012 + 0.05 * w);
}
function down(map, s, dead) {   // moves him, and ends it when there is something to stand on
  const sank = s.vy, H = map.half - MOVE.margin; let x = clamp(s.x + s.vx * DT, -H, H), z = clamp(s.z + s.vz * DT, -H, H); const was = s.y; s.y += s.vy * DT; if (s.y - heightAt(map, x, z) < 14) [x, z] = collide(map, s, x, z, MOVE.tall); s.x = clamp(x, -H, H); s.z = clamp(z, -H, H);
  const g = groundAt(map, s.x, s.z, Math.max(s.y + 0.3, was)), w = waterAt(map, s.x, s.z), deep = w !== null && w - g > MOVE.wade - 0.15;
  if (deep && s.y < w - CHEST) {   // in deep water the parachute drags him to the nearest shore, since nobody can swim yet
    s.y = Math.max(g, w - CHEST); s.vy = 0; if (!s.ex && !s.ez) { const l = landing(map, s.x, s.z); s.ex = l.x; s.ez = l.z; } const dx = s.ex - s.x, dz = s.ez - s.z, d = Math.hypot(dx, dz) || 1, v = Math.min(6, d * 2); s.vx += (dx / d * v - s.vx) * 0.06; s.vz += (dz / d * v - s.vz) * 0.06; s.yaw = wrapAngle(s.yaw + clamp(wrapAngle(Math.atan2(dx, dz) - s.yaw), -0.03, 0.03)); if (!dead) return; s.vx = s.vz = 0;
  } else if (s.y > g) return;
  if (s.ey && !dead) s.fell = -sank;   // (without a parachute: the server says what that does to him, combat.js)
  Object.assign(s, { air: 0, grounded: true, y: Math.max(g, s.y - 0.4 > g ? s.y : g), vx: dead ? 0 : s.vx * 0.5, vz: dead ? 0 : s.vz * 0.5, vy: 0, up: 0, ox: 0, oz: 0, ex: 0, ey: 0, ez: 0 }); if (!dead) { s.act = ID.land; s.actT = 0; }
}
