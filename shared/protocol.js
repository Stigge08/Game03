// The messages, over fieldkit's sessions (deltas, acks, reconnects). Bump VERSION when any of this or sim.js changes.
import { clamp } from '../fieldkit/core/math.js';
import { EXACT } from './sim.js';

export const VERSION = 5, SNAPSHOT_EVERY = 3;
export const C = { HELLO: 1, INPUT: 2, ACK: 3, PING: 4, READY: 5, DROP: 6 };
export const S = { WELCOME: 10, SNAPSHOT: 11, DELTA: 12, EVENTS: 13, PONG: 14, KICK: 15, MAP: 16 };

// READY: hash, then where to drop in; DROP: where. A place is a flag (0: at the map's own spawn), x and z.
export const writePlace = (w, p) => { w.u8(p ? 1 : 0); if (p) w.pos(p.x).pos(p.z); return w; }, readPlace = (r) => (r.u8() ? { x: r.pos(), z: r.pos() } : null);

// what is told once (S.EVENTS). HIT: a shot of yours hit; HURT: you were hit, from there; FELL: someone went down or died
export const EV = { HIT: 1, HURT: 2, FELL: 3 };
export const writeHit = (w, id, flags) => w.u8(EV.HIT).u8(id).u8(flags), writeHurt = (w, x, z, n) => w.u8(EV.HURT).pos(x).pos(z).u8(n), writeFell = (w, by, id, flags) => w.u8(EV.FELL).u8(by).u8(id).u8(flags);   // flags: 1 head, 2 down, 4 dead
export function readEvent(r) { const type = r.u8(); if (type === EV.HIT) return { type, id: r.u8(), flags: r.u8() }; if (type === EV.HURT) return { type, x: r.pos(), z: r.pos(), amount: r.u8() }; if (type === EV.FELL) return { type, by: r.u8(), id: r.u8(), flags: r.u8() }; throw new Error(`event ${type}`); }

const PITCH = 20000;   // (steps of 0.003 degrees: 5 mm at 100 m)
const TAU = Math.PI * 2, ang = (a) => Math.round((((a % TAU) + TAU) % TAU) / TAU * 65536) & 65535, unang = (v) => { const a = v / 65536 * TAU; return a > Math.PI ? a - TAU : a; };
// see: which moment of the others was on the screen, in quarter ticks (the server looks for hits there)
export function quantizeInput(i) { return { seq: i.seq >>> 0, mx: Math.round(clamp(i.mx, -1, 1) * 127) / 127, mz: Math.round(clamp(i.mz, -1, 1) * 127) / 127, yaw: unang(ang(i.yaw)), pitch: Math.round(clamp(i.pitch, -1.5, 1.5) * PITCH) / PITCH, buttons: i.buttons & 255, cmd: i.cmd & 255, see: i.see & 65535 }; }
export function writeInput(w, i) { w.u32(i.seq).i8(i.mx * 127).i8(i.mz * 127).u16(ang(i.yaw)).i16(i.pitch * PITCH).u8(i.buttons).u8(i.cmd).u16(i.see); }
export function readInput(r) { return { seq: r.u32(), mx: clamp(r.i8() / 127, -1, 1), mz: clamp(r.i8() / 127, -1, 1), yaw: unang(r.u16()), pitch: r.i16() / PITCH, buttons: r.u8(), cmd: r.u8(), see: r.u16() }; }

const flags = (s) => (s.grounded ? 1 : 0) | (s.crouch ? 2 : 0) | (s.aim ? 4 : 0) | (s.dead ? 16 : 0);
const unflag = (s, f) => { s.grounded = !!(f & 1); s.crouch = !!(f & 2); s.aim = !!(f & 4); s.dead = !!(f & 16); };
// the receiving player's own part: all the simulation needs, exactly
export function writeSelf(w, p) {
  const s = p.s; w.u32(p.lastSeq).u8(p.id).u8(p.alive ? 1 : 0); for (const k of EXACT) w.f32(s[k]);
  w.u8(flags(s)).u8(s.buttons).u8(s.weapon).u8(s.next).u8(s.act).u16(s.actT).u8(s.hit).u8(s.hitN)
    .u8(s.hp).u8(s.mag).u8(s.spare).u8(s.cool).u8(s.heat).u8(s.up).u8(s.ready).u16(s.shots).u8(p.blood || 0).u8(p.helped || 0);   // blood: what is left while down; helped: how far getting up has come, of 100
}
export function readSelf(r) {
  const s = {}, o = { lastSeq: r.u32(), id: r.u8(), alive: !!r.u8(), s }; for (const k of EXACT) s[k] = r.f32();
  unflag(s, r.u8()); s.buttons = r.u8(); s.weapon = r.u8(); s.next = r.u8(); s.act = r.u8(); s.actT = r.u16(); s.hit = r.u8(); s.hitN = r.u8();
  s.hp = r.u8(); s.mag = r.u8(); s.spare = r.u8(); s.cool = r.u8(); s.heat = r.u8(); s.up = r.u8(); s.ready = r.u8(); s.shots = r.u16(); o.blood = r.u8(); o.helped = r.u8(); return o;
}
// everyone, for drawing
export function writePlayer(w, p) {
  const s = p.s; w.u8(p.id).u8(flags(s) | (p.alive ? 8 : 0)).pos(s.x).pos(s.y).pos(s.z).i8(s.vx * 16).i8(s.vz * 16).u16(ang(s.yaw)).u16(ang(s.aimYaw)).i8(s.aimPitch * 80)
    .u8(s.weapon).u8(s.act).u16(s.actT).u8(s.hit).u8(s.hitN).u8(s.shots & 255).str(p.name);
}
export function readPlayers(r) {
  const out = new Map();
  for (let n = r.u8(); n > 0; n--) {
    const p = { id: r.u8() }, f = r.u8(); unflag(p, f); p.alive = !!(f & 8);
    p.x = r.pos(); p.y = r.pos(); p.z = r.pos(); p.vx = r.i8() / 16; p.vz = r.i8() / 16; p.yaw = unang(r.u16()); p.aimYaw = unang(r.u16()); p.aimPitch = r.i8() / 80;
    p.weapon = r.u8(); p.act = r.u8(); p.actT = r.u16(); p.hit = r.u8(); p.hitN = r.u8(); p.shots = r.u8(); p.name = r.str(); out.set(p.id, p);
  }
  return out;
}
