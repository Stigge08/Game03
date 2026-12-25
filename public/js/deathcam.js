// Shot down, he sees who did it: the camera goes from him to the enemy, round them, and ends over their shoulder, where it
// stays until he presses a key (jump, never the one that gives up) or is helped up. No page and no Three.js here: tests run it.
import { clamp, lerp, wrapAngle } from '../../fieldkit/core/math.js';

export const DEATHCAM = { wait: 0.9, round: 3.4, into: 1.1, back: 0.7, mourn: 1.5, first: 7.5 };   // s: he sees himself fall; round the enemy; into their view; back to himself; still on them when they fall; how long at most the map waits for all this when he was killed at once
const FAR = 3.3, ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const bearing = (from, to) => ({ yaw: Math.atan2(to.x - from.x, to.z - from.z), pitch: Math.atan2(to.y - from.y, Math.hypot(to.x - from.x, to.z - from.z)) });
// from view a to view b, k of the way: { x, y, z, yaw, pitch, fov }
const between = (a, b, k, turn = k) => ({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: lerp(a.z, b.z, k), yaw: a.yaw + wrapAngle(b.yaw - a.yaw) * turn, pitch: lerp(a.pitch, b.pitch, turn), fov: lerp(a.fov, b.fov, k) });

export class DeathCam {
  constructor() { this.id = 0; this.phase = ''; this.t = 0; this.known = 0; }
  get on() { return this.phase !== ''; }
  get away() { return this.on && this.phase !== 'wait'; }   // the picture is not his own
  get watching() { return this.away && this.phase !== 'back'; }
  // by: the number of the enemy who did it. calm: without the flight and the round (the computer is set to less movement)
  start(by, calm = false) { if (!by || (this.on && this.id === by)) return; this.id = this.known = by; this.calm = calm; this.go('wait'); }
  go(phase) { this.phase = phase; this.t = 0; }
  stop() { this.phase = ''; this.id = this.known = 0; this.at = null; }
  // the key: back to himself, or once more to the enemy
  press() { if (this.watching) this.leave(); else if (!this.on && this.known) { this.id = this.known; this.again = true; this.go('wait'); } }
  leave(gone = false) { if (gone) this.known = 0; if (!this.away) this.phase = ''; else if (this.phase !== 'back') { this.from = this.at; this.go('back'); } }
  // own: the view he would have. foe: { x, y, z, aimYaw, aimPitch, eye, aim, low, gone, car: { x, y, z, yaw } or null }, or null when nobody
  // knows them any more. free(x, y, z, dx, dy, dz, d): how far one can look from there before something solid, at most d.
  // floor(x, z): the lowest the camera may be. wall(a, b): a house stands between two places. Gives the view, or null for
  // his own. `cut` is set when it went there without a flight, since no way leads round the walls
  update(dt, own, foe, free, floor, wall = () => false) {
    if (!this.on) return null; this.t += dt; const D = DEATHCAM;
    if (this.phase === 'back') { if (this.t <= dt && wall(this.from, own)) { this.phase = ''; this.at = null; this.cut = true; return null; } const k = ease(this.t / D.back); if (k >= 1) { this.phase = ''; this.at = null; return null; } const v = between(this.from, own, k); v.y = Math.max(v.y, k < 0.9 ? floor(v.x, v.z) : -1e9); return (this.at = v); }
    const jumped = foe && this.last && this.phase !== 'wait' && Math.hypot(foe.x - this.last.x, foe.z - this.last.z) > 12;   // (dropped in anew somewhere else)
    if (!foe || jumped) { this.last = null; this.leave(true); return this.away ? (this.at = this.from) : null; } this.last = { x: foe.x, z: foe.z };
    if (foe.gone) { this.lost = (this.lost || 0) + dt; if (this.phase === 'wait' || this.lost > D.mourn) { this.lost = 0; this.leave(true); return this.phase ? (this.at = this.from) : null; } } else this.lost = 0;
    if (this.phase === 'wait') { if (this.t < (this.again ? 0 : D.wait)) return null; this.again = false; this.set(own, foe, free); const way = this.calm || this.way(own, foe, floor, wall); this.cut = !way || this.calm; this.go(this.calm ? 'stay' : way ? 'fly' : 'round'); }
    if (!!foe.car !== this.drives) { this.drives = !!foe.car; if (this.at && this.phase !== 'fly') this.slip = { from: this.at, t: 0 }; }   // (in or out of a car: over to the other distance, without a jump)
    // round them: from the side he lies on, to behind their back however they turn meanwhile
    const c = foe.car, o = c || foe, behind = (c ? c.yaw : foe.aimYaw) + Math.PI; this.turn += wrapAngle(behind - this.start0 - this.turn);
    const r = this.phase === 'fly' ? 0 : this.phase === 'round' ? ease(this.t / D.round) : 1, a = this.start0 + this.turn * r, R = c ? 7.6 : 3.1, mid = { x: o.x, y: o.y + (c ? 1.2 : foe.low ? 0.6 : 1.4), z: o.z }, up = c ? 0.3 : foe.low ? 0.4 : 0.16;
    const ring = this.room('ring', mid, Math.sin(a) * Math.cos(up), Math.sin(up), Math.cos(a) * Math.cos(up), R, free, dt), O = { ...ring, ...bearing(ring, mid), fov: 58 }; if (this.phase === 'fly') { const k = this.t / this.long; if (k >= 1) this.go('round'); return (this.at = this.flight(O, clamp(k, 0, 1), floor)); }
    if (this.phase === 'round') { if (this.t >= D.round) this.go('into'); return this.glide(O, dt, floor); }
    // over their shoulder, as they see it themselves; in a car from behind it
    const q = 1 - Math.exp(-dt * 16); this.yaw += wrapAngle((c ? c.yaw : foe.aimYaw) - this.yaw) * q; this.pitch += ((c ? -0.14 : foe.aimPitch) - this.pitch) * q; this.aim = lerp(this.aim, foe.aim && !c ? 1 : 0, 1 - Math.exp(-dt * 9)); this.eye = lerp(this.eye, foe.eye, 1 - Math.exp(-dt * 9));
    const fx = Math.sin(this.yaw) * Math.cos(this.pitch), fy = Math.sin(this.pitch), fz = Math.cos(this.yaw) * Math.cos(this.pitch), side = c ? 0 : 0.6, F = { x: o.x - Math.cos(this.yaw) * side, y: o.y + (c ? 1.9 : this.eye), z: o.z + Math.sin(this.yaw) * side };
    const view = { ...this.room('view', F, -fx, -fy, -fz, c ? 7.6 : lerp(FAR, 1.7, this.aim), free, dt), yaw: this.yaw, pitch: this.pitch, fov: lerp(62, 48, this.aim) }; if (this.phase === 'into' && this.t >= D.into) this.go('stay'); const v = this.phase === 'into' ? this.clear(mid, between(O, view, ease(this.t / D.into)), free) : view; return this.glide(v, dt, floor);
  }
  glide(v, dt, floor) { if (this.slip) { const k = ease((this.slip.t += dt) / 0.8); if (k >= 1) this.slip = null; else v = between(this.slip.from, v, k); } v.y = Math.max(v.y, floor(v.x, v.z)); return (this.at = v); }
  set(own, foe, free) {
    const o = foe.car || foe, d = Math.hypot(o.x - own.x, o.z - own.z), y = o.y + 1.4, l = Math.hypot(d, y - own.y) || 1; this.from = { ...own }; this.start0 = Math.atan2(own.x - o.x, own.z - o.z); this.long = clamp(0.9 + d / 80, 1, 2.6);
    this.turn = wrapAngle((foe.car ? foe.car.yaw : foe.aimYaw) + Math.PI - this.start0); if (Math.abs(this.turn) < 0.6) this.turn += this.turn < 0 ? -2 * Math.PI : 2 * Math.PI;   // (he was shot from behind: all the way round, or there is nothing to see)
    const open = free(own.x, own.y, own.z, (o.x - own.x) / l, (y - own.y) / l, (o.z - own.z) / l, l - 1) >= l - 1.5; this.rise = open ? Math.min(3, d * 0.04) : clamp(d * 0.3, 2.5, 26);   // (over the trees, if they stand between)
    this.yaw = foe.car ? foe.car.yaw : foe.aimYaw; this.pitch = foe.car ? -0.14 : foe.aimPitch; this.eye = foe.eye; this.aim = foe.aim ? 1 : 0; this.near = {}; this.lost = 0; this.drives = !!foe.car; this.slip = null;
  }
  // how high the flight has to go to miss the houses, and the trees if it can. False: there is no such way
  way(own, foe, floor, wall) {
    const o = foe.car || foe, R = foe.car ? 7.6 : 3.1, end = { x: o.x + Math.sin(this.start0) * R, y: o.y + 2, z: o.z + Math.cos(this.start0) * R }; for (const rise of [this.rise, 3, 6, 10, 15, 21, 28, 36]) { if (rise < this.rise) continue; let was = own, hit = false; for (let i = 1; i <= 24 && !hit; i++) { const k = i / 24, p = { x: lerp(own.x, end.x, k), z: lerp(own.z, end.z, k), y: lerp(own.y, end.y, k) + rise * Math.sin(Math.PI * k) }; p.y = Math.max(p.y, floor(p.x, p.z)); hit = wall(was, p); was = p; } if (!hit) { this.rise = rise; return true; } } return false;
  }
  // a view no farther from them than one can see
  clear(mid, v, free) { const dx = v.x - mid.x, dy = v.y - mid.y, dz = v.z - mid.z, d = Math.hypot(dx, dy, dz); if (d < 0.3) return v; const l = Math.max(0.3, Math.min(d, free(mid.x, mid.y, mid.z, dx / d, dy / d, dz / d, d + 0.25) - 0.25)); v.x = mid.x + dx / d * l; v.y = mid.y + dy / d * l; v.z = mid.z + dz / d * l; return v; }
  // the way there: he turns to them first, then goes
  flight(to, t, floor) {
    const k = ease(t), v = between(this.from, to, k), look = bearing(v, { x: this.last.x, y: to.y - 0.5, z: this.last.z }); v.y = Math.max(v.y + this.rise * Math.sin(Math.PI * k), floor(v.x, v.z)); const near = k < 0.8 ? { ...look, pitch: Math.atan2(to.y - 0.5 - v.y, Math.hypot(this.last.x - v.x, this.last.z - v.z) || 1) } : null;
    if (near) this.look = near; const aimAt = near || between({ ...v, ...this.look }, to, ease((k - 0.8) / 0.2)), e = ease(t * 2.4); v.yaw = this.from.yaw + wrapAngle(aimAt.yaw - this.from.yaw) * e; v.pitch = lerp(this.from.pitch, aimAt.pitch, e); return v;
  }
  // away from a place by up to d, less where something is in the way: closer at once, out again slowly
  room(which, p, dx, dy, dz, d, free, dt) { const most = Math.max(0.35, Math.min(d, free(p.x, p.y, p.z, dx, dy, dz, d + 0.25) - 0.25)), was = this.near[which] ?? most, now = (this.near[which] = most < was ? lerp(was, most, 1 - Math.exp(-dt * 24)) : lerp(was, most, 1 - Math.exp(-dt * 4))), l = Math.min(now, most); return { x: p.x + dx * l, y: p.y + dy * l, z: p.z + dz * l }; }
}
