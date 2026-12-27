// The guns of a military base (fort.js): four against helicopters, each in a dome inside a corner that turns with it, and four
// against tanks, up in the towers at its gates, behind a wide slot. They fire by themselves (server/emplacements.js) until one of
// their own side takes one over. Where each stands, how far it turns and how its shots leave it is the same for everyone, here.
import { wrapAngle, clamp } from '../fieldkit/core/math.js';
import { fortsOf, posts } from './fort.js';
import { heightAt } from './terrain.js';
import { GUNS, scatter } from './weapons.js';

export const AIR = 0, ARMOUR = 1, NOBODY = 255;   // (NOBODY: who a gun's own shots are by)
const RAD = Math.PI / 180;
// gun: its number in GUNS; tall: what it turns about, over the floor; long: from there to its muzzle; arc: how far it turns to either
// side of straight out; down, up: how far the barrel goes; reach: how far off it fires by itself (m), less where a flag is near (SPARE); high: and up to how high over
// the ground; turn: rad/s by itself; locks: ticks on somebody before it fires; hp; box: half its dome, or its
// tower inside the walls: only what goes off in there hurts it, up to `lid` over the floor; near: from how near one takes it
export const KINDS = [
  { name: 'Anti-air gun', gun: 16, tall: 3.7, long: 4.7, arc: Math.PI, down: -6 * RAD, up: 82 * RAD, reach: 100, high: 150, turn: 1.3, locks: 45, burst: 14, rest: 70, hp: 130, box: 4.3, lid: 6.5, near: 5.4 },
  { name: 'Anti-tank gun', gun: 17, tall: 1.62, long: 3.3, arc: 50 * RAD, down: -18 * RAD, up: 12 * RAD, reach: 100, high: 0, turn: 0.8, locks: 55, burst: 1, rest: 0, hp: 130, box: 2.75, lid: 2.9, near: 2.1 },
];
export const STOUT = 0.42, SPARE = 25;   // its foot, to walk round; so far round every flag no gun fires by itself (m)
// every gun of the map, whole. base: which of map.meta.forts; at: the side it belongs to is told or settled later (team)
export function gunsOf(map) {
  const flags = map.meta.battle?.flags || []; return fortsOf(map).flatMap((f, base) => { const ground = heightAt(map, f.x, f.z) + 0.0625; return posts(f).map((p) => { const y0 = ground + p.up; return { base, kind: p.kind, x: p.x, z: p.z, y0, reach: flags.reduce((m, q) => Math.min(m, Math.hypot(q.x - p.x, q.z - p.z) - SPARE), KINDS[p.kind].reach), y: y0 + KINDS[p.kind].tall, cx: p.cx, cz: p.cz, face: p.yaw, yaw: p.yaw, pitch: 0, hp: KINDS[p.kind].hp, team: 0, who: 0, shots: 0, up: false }; }); });
}
// yaw and pitch, as far as the gun goes that way
export function limit(g, yaw, pitch) { const K = KINDS[g.kind]; return [wrapAngle(g.face + clamp(wrapAngle(yaw - g.face), -K.arc, K.arc)), clamp(pitch, K.down, K.up)]; }
export function muzzleOf(g, yaw = g.yaw, pitch = g.pitch) { const l = KINDS[g.kind].long, c = Math.cos(pitch) * l; return [g.x + Math.sin(yaw) * c, g.y + Math.sin(pitch) * l, g.z + Math.cos(yaw) * c]; }
// shot n of it, the way it points
export function gunBullet(g, n, yaw = g.yaw, pitch = g.pitch) {
  const G = GUNS[KINDS[g.kind].gun], [a, b] = scatter(n, G.aimed * RAD), [x, y, z] = muzzleOf(g, yaw, pitch), p = pitch + b, Y = yaw + a / Math.max(0.2, Math.cos(p)), c = Math.cos(p);
  return { x, y, z, vx: Math.sin(Y) * c * G.speed, vy: Math.sin(p) * G.speed, vz: Math.cos(Y) * c * G.speed, t: 0, gone: 0, gun: KINDS[g.kind].gun, met: null };
}
// the gun s could take over where he stands, counted from 1, or 0
export function gunBy(map, s) {
  let best = 0, d = 99; if (!map.guns || !s.grounded || s.hp <= 0 || s.dead || s.ride || s.air) return 0;
  map.guns.forEach((g, i) => { if (g.hp <= 0 || (s.team && g.team !== s.team) || (g.who && g.who !== s.id) || Math.abs(s.y - g.y0) > 1) return; const l = Math.hypot(g.x - s.x, g.z - s.z); if (l < d && l < KINDS[g.kind].near) { d = l; best = i + 1; } }); return best;
}
export function besideGuns(map, x, z, y, r) { for (const g of map.guns) { if (Math.abs(y - g.y0) > 1.5) continue; const dx = x - g.x, dz = z - g.z, d = Math.hypot(dx, dz), l = STOUT + r; if (d >= l) continue; if (d < 0.01) x += l; else { x = g.x + dx / d * l; z = g.z + dz / d * l; } } return [x, z]; }
// on the wire: only what changes. The list is always the map's own, in its order
const ANG = 65536 / (Math.PI * 2);
export function writeGuns(w, list = []) { w.u8(list.length); for (const g of list) w.u8(Math.ceil(g.hp)).u8(g.team | (g.up ? 4 : 0)).u8(g.who).u16(Math.round(g.yaw * ANG) & 65535).i8(g.pitch * 80).u8(g.shots & 255); return w; }
export function readGuns(r) { const out = []; for (let n = r.u8(); n > 0; n--) { const hp = r.u8(), f = r.u8(); out.push({ hp, team: f & 3, up: !!(f & 4), who: r.u8(), yaw: r.u16() / ANG, pitch: r.i8() / 80, shots: r.u8() }); } return out; }
export function tellGuns(map, told) { if (map.guns?.length !== told.length) map.guns = told.length ? gunsOf(map) : null; map.guns?.forEach((g, i) => Object.assign(g, told[i])); }
