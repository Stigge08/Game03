// Fixed fixtures use the same positions as the rendered bulbs. Like window
// glass, they shatter without absorbing the round or shielding a soldier.
import { fixtures, setBroken } from '../shared/lights.js';
import { cogOf } from '../shared/car.js';
import { meet } from '../shared/bullets.js';
import { fades } from '../shared/blast.js';
import { heightAt } from '../shared/terrain.js';

function intersects(x, y, z, radius, dx, dy, dz, length2, end) {
  const t = Math.max(0, Math.min(end, (x*dx + y*dy + z*dz) / length2));
  return (x-t*dx)**2 + (y-t*dy)**2 + (z-t*dz)**2 <= radius**2;
}

export function shootLights(map, ax, ay, az, bx, by, bz, end) {
  const dx = bx-ax, dy = by-ay, dz = bz-az, length2 = dx*dx + dy*dy + dz*dz || 1;
  const left = Math.min(ax,bx)-.33, right = Math.max(ax,bx)+.33;
  for (const f of fixtures(map).list) {
    if (f.broken || f.x < left || f.x > right) continue;
    if (intersects(f.x-ax, f.y-ay, f.z-az, f.radius, dx, dy, dz, length2, end)) setBroken(f, true);
  }
}

export function blastLights(map, B, x, y, z) {
  for (const f of fixtures(map).list) {
    if (f.broken || Math.abs(f.x-x) > B.reach) continue;
    const d = Math.hypot(f.x-x, f.y-y, f.z-z);
    if (fades(B, d) * B.damage < 10) continue;
    if (!meet(map, x, y, z, f.x, f.y, f.z, true)) setBroken(f, true);
  }
}

// How hard a blast must push (BLASTS) to throw a streetlight's post over: a hand grenade within 3 m of it, a rocket within 5
const TOPPLES = 24000, THICK = .16;
export function blastPosts(map, B, x, y, z) {
  if (!(B.push >= TOPPLES)) return;
  for (const f of fixtures(map).streets) {
    if (f.down != null || Math.abs(f.px-x) > B.reach || Math.abs(f.pz-z) > B.reach) continue;
    const h = Math.max(f.ground+.4, Math.min(f.y, y)), dx = f.px-x, dz = f.pz-z;
    if (fades(B, Math.hypot(dx, h-y, dz)) * B.push < TOPPLES || meet(map, x, Math.max(y, heightAt(map,x,z)+.3), z, f.px, h, f.pz, true)) continue;
    f.down = Math.round((Math.hypot(dx,dz) > .05 ? Math.atan2(dx,dz) : Math.atan2(f.dx,f.dz))*128/Math.PI) & 255;
    setBroken(f, true);
  }
}
// Where on its way (0 to 1) something that explodes meets a post or its lamp; -1: nowhere. Bullets fly past, as before.
export function meetPost(map, ax, ay, az, bx, by, bz, end) {
  const dx = bx-ax, dy = by-ay, dz = bz-az, flat = dx*dx+dz*dz, all = flat+dy*dy || 1; let first = -1;
  for (const f of fixtures(map).streets) {
    if (f.down != null || f.px < Math.min(ax,bx)-2.5 || f.px > Math.max(ax,bx)+2.5 || f.pz < Math.min(az,bz)-2.5 || f.pz > Math.max(az,bz)+2.5) continue;
    const t = flat ? Math.max(0, Math.min(end, ((f.px-ax)*dx+(f.pz-az)*dz)/flat)) : 0, y = ay+dy*t;
    const u = Math.max(0, Math.min(end, ((f.x-ax)*dx+(f.y-ay)*dy+(f.z-az)*dz)/all));
    const post = y > f.ground && y < f.y && (ax+dx*t-f.px)**2+(az+dz*t-f.pz)**2 < THICK**2;
    const lamp = (ax+dx*u-f.x)**2+(ay+dy*u-f.y)**2+(az+dz*u-f.z)**2 < f.radius**2;
    const at = post && lamp ? Math.min(t,u) : post ? t : lamp ? u : -1;
    if (at >= 0 && (first < 0 || at < first)) first = at;
  }
  return first;
}

// The server has stance and aim, not the browser's animated bones. A small
// target follows the rail or shoulder without changing the existing body hit.
export function hitsFlashlight(s, ax, ay, az, bx, by, bz, end) {
  if (s.ride || s.air || Math.abs(s.x-ax) > Math.abs(bx-ax)+1.2 || Math.abs(s.z-az) > Math.abs(bz-az)+1.2) return false;
  const gun = s.weapon >= 1 && s.weapon <= 3, yaw = gun && s.aim ? s.aimYaw : s.yaw;
  const side = gun ? .2 : .175, reach = gun ? .65 : .245;
  const pitch = gun ? (s.aim ? s.aimPitch : -.45) : 0;
  const forward = reach * Math.cos(pitch) + (s.prone ? .45 : 0);
  const height = s.prone ? .38 : (s.crouch ? 1.04 : 1.44) + reach * Math.sin(pitch);
  const x = s.x - side*Math.cos(yaw) + forward*Math.sin(yaw);
  const z = s.z + side*Math.sin(yaw) + forward*Math.cos(yaw);
  const dx = bx-ax, dy = by-ay, dz = bz-az;
  return intersects(x-ax, s.y+height-ay, z-az, .12, dx, dy, dz, dx*dx+dy*dy+dz*dz || 1, end);
}

// Local coordinates measured from the vehicle models' light sockets, in
// render order. The attack helicopter has a single landing light.
const HEADLIGHTS = [
  [[.78,.99,2.36],[-.78,.99,2.36]],
  [[0,.86,2.55]],
  [[1.215,1.36,3.07],[-1.215,1.36,3.07]],
  [[.4,.5,5.3],[-.4,.5,5.3]],
  [[1.34,2.66,-1.87],[-1.34,2.66,-1.87]],   // (the attack boat's searchlights)
  [],
  [[1.135,2.115,3.95],[-1.135,2.115,3.95]],
];
export function shootHeadlights(c, ax, ay, az, bx, by, bz, end) {
  const box = c.box, lights = HEADLIGHTS[c.kind || 0];
  if (!box || !c.hp || c.brokenLights === 3) return;
  const dx = bx-ax, dy = by-ay, dz = bz-az;
  if (Math.abs(box.x-ax) > Math.abs(dx)+6 || Math.abs(box.z-az) > Math.abs(dz)+6) return;
  const r = box.r;
  for (let i=0; i<lights.length; i++) {
    if (c.brokenLights & (1 << i)) continue;
    const [a,h,b] = lights[i], up = h - cogOf(c);
    const x = box.x + r[0]*a + r[3]*up + r[6]*b;
    const y = box.y + r[1]*a + r[4]*up + r[7]*b;
    const z = box.z + r[2]*a + r[5]*up + r[8]*b;
    if (intersects(x-ax,y-ay,z-az,.3,dx,dy,dz,dx*dx+dy*dy+dz*dz || 1,end)) c.brokenLights |= lights.length === 1 ? 3 : 1 << i;
  }
}
