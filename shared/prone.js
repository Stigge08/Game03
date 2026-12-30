// Lying on the front with a gun in his hands: where there is room for it, getting down and up, crawling, aiming. `prone` is set from
// the moment he begins to go down until he is up in a crouch again (and `crouch` with it all that time). His origin is on the
// ground under the hips; he lies along his yaw, head first, tilted as the ground is.
import { clamp, wrapAngle } from '../fieldkit/core/math.js';
import { heightAt, waterAt } from './terrain.js';
import { ID, LOW_DRAW, LOW_STOW, clipOf, reloads, throws, tosses } from './clips.js';
import { BTN, DT, MOVE, collide, groundAt } from './sim.js';
import { topAt as floorAt } from './houses.js';

export const PRONE = { speed: 0.8, eye: 0.55, steep: 0.58, bumpy: 0.22, wet: 0.25, turn: 0.035, free: 0.7, aimed: 0.3, off: 1, up: 0.5, down: 0.28 };   // m/s; m; rise per metre he can lie on; radians a tick he turns; how far he looks aside before the body follows, and with the sights up; from where on he can't aim; how far up and down from the ground's line
const ALONG = [-0.95, -0.5, 0, 0.5, 0.95], SIDE = 0.35, NEAR = 0.5;
const lies = (act) => act === ID.prone_idle || act === ID.crouch_to_prone;

// how the ground rises, per metre, ahead along yaw and to his left
export function slopes(map, s, yaw = s.yaw) {
  const f = Math.sin(yaw), g = Math.cos(yaw), at = (a, b) => groundAt(map, s.x + f * a + g * b, s.z + g * a - f * b, s.y + 0.25); return [(at(0.8, 0) - at(-0.8, 0)) / 1.6, (at(0, SIDE) - at(0, -SIDE)) / (2 * SIDE)];
}
// metres from someone (as map.people() tells him) to a body lying at (x, z) along yaw
function apart(q, x, z, yaw) {
  const f = Math.sin(yaw), g = Math.cos(yaw), Q = q.down || q.prone, a = Math.sin(q.yaw), b = Math.cos(q.yaw); let best = 9;
  for (const t of Q ? ALONG : [0]) { const px = q.x + a * t - x, pz = q.z + b * t - z, k = clamp(px * f + pz * g, ALONG[0], ALONG[4]), d = Math.hypot(px - f * k, pz - g * k); if (d < best) best = d; } return best;
}
// Is there room to lie at (x, z) along yaw? from: where he lies already (he may always move away from someone)
export function fits(map, s, x, z, yaw, from = null) {
  const f = Math.sin(yaw), g = Math.cos(yaw), y0 = s.y + 0.2, h = ALONG.map((a) => groundAt(map, x + f * a, z + g * a, y0)), rise = (h[4] - h[0]) / (ALONG[4] - ALONG[0]); if (Math.abs(rise) > PRONE.steep || Math.abs(h[2] - s.y) > 0.6) return false;
  if (Math.abs(groundAt(map, x + g * SIDE, z - f * SIDE, y0) - groundAt(map, x - g * SIDE, z + f * SIDE, y0)) > PRONE.steep * 2 * SIDE) return false;
  for (let i = 0; i < 5; i++) {
    const px = x + f * ALONG[i], pz = z + g * ALONG[i]; if (Math.abs(h[i] - (h[0] + rise * (ALONG[i] - ALONG[0]))) > PRONE.bumpy) return false; const w = waterAt(map, px, pz); if (w !== null && w - h[i] > PRONE.wet) return false;
    const [cx, cz] = collide(map, { y: h[i] }, px, pz, 0.6); if (Math.abs(cx - px) + Math.abs(cz - pz) > 0.02) return false;
  }
  for (const q of map.people?.() || []) { if (q.id === s.id || Math.abs(q.y - s.y) > 1.5) continue; const d = apart(q, x, z, yaw); if (d < NEAR && !(from && d >= apart(q, from.x, from.z, from.yaw) - 1e-4)) return false; } return true;
}
// where he can lie down from here: the way he looks, or else as he stands, drawn back a little if something is in front
export function roomToLie(map, s) {
  if (!s.grounded || Math.max(Math.abs(s.x), Math.abs(s.z)) > map.half - MOVE.margin - 1) return null;
  for (const yaw of [s.aimYaw, s.yaw]) for (const back of [0, 0.35, 0.7, 1]) { const x = s.x - Math.sin(yaw) * back, z = s.z - Math.cos(yaw) * back; if (fits(map, s, x, z, yaw)) return { x, z, yaw }; } return null;
}
// how high his eyes are: over the rise he looks along, so that neither the view nor the bullet begins in the ground
export function eyeOf(map, s) {
  const f = Math.sin(s.aimYaw), g = Math.cos(s.aimYaw), up = Math.tan(clamp(s.aimPitch, -0.6, 0.6)); let e = PRONE.eye; for (const a of [0.4, 0.8, 1.2, 1.7]) e = Math.max(e, groundAt(map, s.x + f * a, s.z + g * a, s.y + 0.3) - s.y - up * a + 0.3); return Math.min(1.05, e);
}
// in the grass, as far as it can be told without drawing it (grass.js): it hides who lies still in it
export function inGrass(map, x, z) {
  const c = map.meta.course, h = heightAt(map, x, z); if ((map.houses && floorAt(map, x, z, h + 3, h) > h) || h > 75 || waterAt(map, x, z) !== null || (c && x > c.x - 12 && x < c.x + 12 && z > c.z - 2 && z < c.z + 20)) return false; return Math.hypot(heightAt(map, x + 2, z) - heightAt(map, x - 2, z), heightAt(map, x, z + 2) - heightAt(map, x, z - 2)) / 4 < 0.45;
}

// One tick of it, after his clip has gone on: wants to move along (dx, dz), as he looks. Leaves aim and up ready for shooting
export function lying(map, s, input, dx, dz, wants, trigger, sights) {
  const act = s.act, c = clipOf(act); s.grounded = true; s.vy = 0; s.crouch = true;
  if (act === ID.crouch_to_prone || act === ID.prone_to_crouch) {
    s.aim = false; s.up = 0; s.vx = s.vz = 0; if (lies(act)) { s.x += (s.ex - s.x) * 0.07; s.z += (s.ez - s.z) * 0.07; s.yaw = wrapAngle(s.yaw + wrapAngle(s.ey - s.yaw) * 0.08); }
  } else {
    if (!(input.buttons & BTN.PRONE)) { if ((act === LOW_DRAW || act === LOW_STOW) && s.next) { s.weapon = s.next; s.next = 0; } s.act = ID.prone_to_crouch; s.actT = 0; s.aim = false; s.up = 0; s.vx = s.vz = 0; }
    else {
      const flings = throws(act) || tosses(act), busy = !!c && (reloads(act) || flings || act === LOW_DRAW || act === LOW_STOW); if (!busy && s.act) s.act = s.actT = 0; const goes = wants && !busy && !trigger && !sights, look = wrapAngle(s.aimYaw - s.yaw), [rise] = slopes(map, s), tilt = Math.atan(rise * Math.cos(look));
      // where to turn: crawling, the way he goes (backwards with the feet first); else after his eyes, once they are far enough aside
      let to = null, way = 1; if (goes) { to = Math.atan2(dx, dz); if (Math.abs(wrapAngle(to - s.aimYaw)) > 2) { to += Math.PI; way = -1; } } else if ((!busy || flings) && Math.abs(look) > (flings || sights || s.ready > 0 ? PRONE.aimed : PRONE.free)) to = s.aimYaw;
      const from = { x: s.x, z: s.z, yaw: s.yaw }, off = to === null ? 0 : wrapAngle(to - s.yaw), yaw = wrapAngle(s.yaw + clamp(off, -PRONE.turn, PRONE.turn)); let stuck = null; const free = (x, z, y) => fits(map, s, x, z, y, from) || (stuck ??= !fits(map, s, s.x, s.z, s.yaw, from)); if (yaw !== s.yaw && free(s.x, s.z, yaw)) s.yaw = yaw;
      const v = goes ? way * PRONE.speed * Math.max(0, Math.cos(off)) : 0, f = Math.sin(s.yaw), g = Math.cos(s.yaw); let now = s.vx * f + s.vz * g; now += (v - now) * 0.12; if (Math.abs(now) < 0.01) now = 0;
      if (now) { let x = s.x + f * now * DT, z = s.z + g * now * DT; if (!free(x, z, s.yaw)) now = 0; else { s.x = x; s.z = z; } } s.vx = f * now; s.vz = g * now;
      s.aim = !goes && !busy && (sights || s.ready > 0) && Math.abs(look) < PRONE.off && s.aimPitch - tilt < PRONE.up && s.aimPitch - tilt > -PRONE.down; s.up = s.aim ? Math.min(60, s.up + 1) : 0;
    }
  }
  const H = map.half - MOVE.margin, [x, z] = collide(map, s, s.x, s.z, 0.6); s.x = clamp(x, -H, H); s.z = clamp(z, -H, H); s.y = groundAt(map, s.x, s.z, s.y);
}
