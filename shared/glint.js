// The glint of a scope: whoever looks through one at you gives himself away. Only those the rifle points roughly at see it,
// however far off, and nothing solid may be between. The browser draws it (main.js), the bots notice it (server/bots.js).
import { BTN } from './sim.js';
import { classOf } from './classes.js';

export const GLINT = { full: 1.6, none: 7, near: 25, most: 450 };   // degrees off the line: all of it, nothing left; metres: closer there is none, further nobody notices
// does s look through a glass now? (told to everyone: writePlayer)
export const glassUp = (s) => s.weapon === 1 && s.aim && s.up > 14 && !!(s.buttons & BTN.AIM) && !s.air && !s.ride && !!classOf(s).gun.scope?.through;
// where the glass is
export function glassAt(s) { const f = Math.sin(s.aimYaw), g = Math.cos(s.aimYaw), c = Math.cos(s.aimPitch), h = s.prone ? 0.5 : s.crouch ? 1.14 : 1.6; return [s.x + f * 0.55 * c - g * 0.12, s.y + h + Math.sin(s.aimPitch) * 0.55, s.z + g * 0.55 * c + f * 0.12]; }
// how strongly it shines at the point (x, y, z), 0 to 1, with nothing in the way
export function shines(s, x, y, z) {
  const [a, b, c] = glassAt(s), u = x - a, v = y - b, w = z - c, d = Math.hypot(u, v, w); if (d < GLINT.near || d > GLINT.most) return 0;
  const k = Math.cos(s.aimPitch), dot = (u * Math.sin(s.aimYaw) * k + v * Math.sin(s.aimPitch) + w * Math.cos(s.aimYaw) * k) / d, off = Math.acos(Math.min(1, Math.max(-1, dot))) * 180 / Math.PI;
  return Math.min(1, Math.max(0, (GLINT.none - off) / (GLINT.none - GLINT.full))) * Math.min(1, (d - GLINT.near) / 25);
}
