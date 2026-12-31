// The messages, over fieldkit's sessions (deltas, acks, reconnects). Bump VERSION when any of this or sim.js changes.
import { clamp } from '../fieldkit/core/math.js';
import { EXACT } from './sim.js';
export { readBattle, writeBattle } from './battle.js';
export { readPacks, writePacks } from './packs.js';
import { KIND as LIFT } from './transport.js';
import { KIND as AMPHIB } from './amphib.js';
import { glassUp } from './glint.js';
import { CHARGES, onThigh } from './charges.js';
import { gadgetOf } from './classes.js';
import { readSquad, writeSquad } from './squad.js';
import { exactOf, fromTold, seatsOf, travels } from './car.js';

export const VERSION = 93, SNAPSHOT_EVERY = 3;
export const LEFT = 4010;   // the code a player who leaves for good closes the connection with
export const C = { HELLO: 1, INPUT: 2, ACK: 3, PING: 4, READY: 5, DROP: 6, ORDER: 7, SQUAD: 8, COMMAND: 9, REVIEW: 10, SIDE: 11 };
export const S = { WELCOME: 10, SNAPSHOT: 11, DELTA: 12, EVENTS: 13, PONG: 14, KICK: 15, MAP: 16, HOUSES: 17, BREAK: 18, COMMANDER: 19, STATS: 20, SIDE: 21 };   // HOUSES: the whole list (houses.js), after MAP and whenever it changes; BREAK: blocks of one of them are damaged, gone or whole again (server/ruins.js)

// READY: hash, his class (classes.js), then where to drop in; DROP: his class and where. A place is a flag (0: at the map's own spawn, 2: aboard the plane, 3: by a mate, then his id), x and z.
// HELLO: version, token, name, the difficulty wanted if this starts a match (squad.js), and the player's secret key (net.js), by which he is known again: it is told to nobody. ORDER: something said to his squad (SAY in squad.js) and the flag it is about, or 255. SQUAD: the squad he would rather be in, 0 to 7. SIDE: the side he would rather be on, 1 or 2, or 0: by chance (only before he has dropped in); the answer (S.SIDE) is SIDE in squad.js and two numbers.
export const writePlace = (w, p) => { w.u8(p ? (p.plane ? 2 : p.mate ? 3 : 1) : 0); if (p?.mate) w.u8(p.mate); else if (p && !p.plane) w.pos(p.x).pos(p.z); return w; }, readPlace = (r) => { const k = r.u8(); return k === 2 ? { plane: true } : k === 3 ? { mate: r.u8() } : k ? { x: r.pos(), z: r.pos() } : null; };

// what is told once (S.EVENTS). HIT: a shot of yours hit; HURT: you were hit, from there; FELL: someone went down or died; THROWN: a grenade; BLAST: something went off (blast.js); FLAG: a flag was taken (team) or lost (team 0, by); FLARE: someone marked a spot (strike.js); SHELL: one is on its way there, from so many degrees, and lands in so many ticks
export const EV = { HIT: 1, HURT: 2, FELL: 3, THROWN: 4, BLAST: 5, FLAG: 6, FLARE: 7, SHELL: 8, POINTS: 9, SAID: 10, SMOKE: 11, GLANCE: 12 };
export const writePoints = (w, why, who, n) => w.u8(EV.POINTS).u8(why).u8(who).u16(n);   // (battle.js: why; who: a player, or the flag)
export const writeSaid = (w, kind, by, n) => w.u8(EV.SAID).u8(kind).u8(by).u8(n);   // (squad.js: SAY; n: the flag, or 255; for WAIT the seconds)
export const writeHit = (w, id, flags, n = 0) => { w.u8(EV.HIT).u8(id).u8(flags | (n ? 64 : 0)); if (n) w.u8(Math.min(255, n)); }, writeHurt = (w, x, z, n) => w.u8(EV.HURT).pos(x).pos(z).u8(n), writeFell = (w, by, id, flags) => w.u8(EV.FELL).u8(by).u8(id).u8(flags);   // flags: 1 head, 2 down, 4 dead, 8 run over, 16 a blast, 32 fire, 64 (FELL) a sentry gun of theirs did it, 64 (HIT) how much follows: only from targets for testing (practice.js), 128 (HIT) it only knocked the helmet off
export const writeThrown = (w, id, g) => w.u8(EV.THROWN).u8(id).pos(g.x).pos(g.y).pos(g.z).i16(g.vx * 500).i16(g.vy * 500).i16(g.vz * 500).u8(g.smoke ? 1 : 0), writeBlast = (w, kind, by, x, y, z) => w.u8(EV.BLAST).u8(kind).u8(by).pos(x).pos(y).pos(z);
export const writeFlag = (w, flag, team, by) => w.u8(EV.FLAG).u8(flag).u8(team).u8(by);
export const writeFlare = (w, id, f) => w.u8(EV.FLARE).u8(id).u8(f.call).pos(f.x).pos(f.y).pos(f.z).pos(f.tx).pos(f.ty).pos(f.tz), writeShell = (w, call, x, y, z, from, ticks) => w.u8(EV.SHELL).u8(call).pos(x).pos(y).pos(z).u8(Math.round(from / TAU * 256) & 255).u16(ticks);
export const writeSmoke = (w, car, x, y, z, yaw) => w.u8(EV.SMOKE).u8(car).pos(x).pos(y).pos(z).u16(ang(yaw)), writeGlance = (w, x, y, z) => w.u8(EV.GLANCE).pos(x).pos(y).pos(z);   // (smoke.js, car 0: a smoke grenade's; a shot of his that did nothing to a tank)
export function readEvent(r) { const type = r.u8(); if (type === EV.SMOKE) return { type, car: r.u8(), x: r.pos(), y: r.pos(), z: r.pos(), yaw: unang(r.u16()) }; if (type === EV.GLANCE) return { type, x: r.pos(), y: r.pos(), z: r.pos() }; if (type === EV.FLARE) return { type, id: r.u8(), call: r.u8(), x: r.pos(), y: r.pos(), z: r.pos(), tx: r.pos(), ty: r.pos(), tz: r.pos() }; if (type === EV.SHELL) return { type, call: r.u8(), x: r.pos(), y: r.pos(), z: r.pos(), from: r.u8() / 256 * TAU, ticks: r.u16() }; if (type === EV.POINTS) return { type, why: r.u8(), who: r.u8(), n: r.u16() }; if (type === EV.SAID) return { type, kind: r.u8(), by: r.u8(), n: r.u8() }; if (type === EV.FLAG) return { type, flag: r.u8(), team: r.u8(), by: r.u8() }; if (type === EV.HIT) { const e = { type, id: r.u8(), flags: r.u8(), n: 0 }; if (e.flags & 64) { e.flags &= ~64; e.n = r.u8(); } return e; } if (type === EV.HURT) return { type, x: r.pos(), z: r.pos(), amount: r.u8() }; if (type === EV.FELL) return { type, by: r.u8(), id: r.u8(), flags: r.u8() }; if (type === EV.THROWN) return { type, id: r.u8(), x: r.pos(), y: r.pos(), z: r.pos(), vx: r.i16() / 500, vy: r.i16() / 500, vz: r.i16() / 500, smoke: r.u8() === 1 }; if (type === EV.BLAST) return { type, kind: r.u8(), by: r.u8(), x: r.pos(), y: r.pos(), z: r.pos() }; throw new Error(`event ${type}`); }

const PITCH = 20000;   // (steps of 0.003 degrees: 5 mm at 100 m)
const TAU = Math.PI * 2, ang = (a) => Math.round((((a % TAU) + TAU) % TAU) / TAU * 65536) & 65535, unang = (v) => { const a = v / 65536 * TAU; return a > Math.PI ? a - TAU : a; };
// see: which moment of the others was on the screen, in quarter ticks (the server looks for hits there)
export function quantizeInput(i) { return { seq: i.seq >>> 0, mx: Math.round(clamp(i.mx, -1, 1) * 127) / 127, mz: Math.round(clamp(i.mz, -1, 1) * 127) / 127, yaw: unang(ang(i.yaw)), pitch: Math.round(clamp(i.pitch, -1.5, 1.5) * PITCH) / PITCH, buttons: i.buttons & 255, cmd: i.cmd & 255, see: i.see & 65535 }; }
export function writeInput(w, i) { w.u32(i.seq).i8(i.mx * 127).i8(i.mz * 127).u16(ang(i.yaw)).i16(i.pitch * PITCH).u8(i.buttons).u8(i.cmd).u16(i.see); }
export function readInput(r) { return { seq: r.u32(), mx: clamp(r.i8() / 127, -1, 1), mz: clamp(r.i8() / 127, -1, 1), yaw: unang(r.u16()), pitch: r.i16() / PITCH, buttons: r.u8(), cmd: r.u8(), see: r.u16() }; }

// Only a special fall adds a byte. Zero is grenade lift, otherwise the
// horizontal sniper throw in centimetres, after checking the landing area.
function writeAction(w, s) {
  const impact = !s.hp && (s.launched || s.knockback);
  w.u8(s.act | (impact ? 128 : 0));
  if (impact) w.u8(Math.round((s.knockback || 0) * 100));
}
function readAction(r, s) {
  const a = r.u8();
  s.act = a & 127;
  s.knockback = a & 128 ? r.u8() / 100 : 0;
  s.launched = !!(a & 128) && !s.knockback;
}
// The upper two bits carry independent flashlight damage and manual override.
const weaponByte = s => s.weapon | (s.lightBroken ? 64 : 0) | (s.lightOff ? 128 : 0);
function readWeapon(r, s) { const b = r.u8(); s.weapon = b & 31; s.hold = !!(b & 32); s.lightBroken = !!(b & 64); s.lightOff = !!(b & 128); }
const flags = (s) => (s.grounded ? 1 : 0) | (s.crouch ? 2 : 0) | (s.aim ? 4 : 0) | (s.dead ? 16 : 0) | (s.prone ? 128 : 0);
const unflag = (s, f) => { s.grounded = !!(f & 1); s.crouch = !!(f & 2); s.aim = !!(f & 4); s.dead = !!(f & 16); s.prone = !!(f & 128); };
// the receiving player's own part: all the simulation needs, exactly
export function writeSelf(w, p) {
  const s = p.s; w.u32(p.lastSeq).u8(p.id).u8(p.alive ? 1 : 0); for (const k of EXACT) w.f32(s[k]);
  w.u8(flags(s) | (s.helmet ? 8 : 0)).u8(s.buttons).u8(weaponByte(s)).u8(s.next); writeAction(w, s); w.u16(s.actT).u8(s.hit).u8(s.hitN)
    .u8(s.hp).u8(s.mag).u8(s.spare).u8(s.cool).u8(s.heat).u8(s.up).u8(s.ready).u16(s.shots).u8(p.blood || 0).u8(p.helped || 0).u8(s.ride | s.seat << 4).u8(s.mag2).u8(s.spare2).u8(s.mag3).u8(s.spare3).u8(s.nades).u8(s.packs | s.smokes << 2 | s.lob << 5).u8(s.pull).u8(s.air | s.kit << 2 | s.call << 5).u8(s.leg).u8(s.flare).u16(s.wait).u8(s.laid).u8(s.aid).u8(s.grab).u8(s.man).u8(s.grap); if (s.grap) w.u16(s.grapT).u8(s.grapH).u8(s.grapB).u8(s.grapI); w.u16(s.grapC).u8(s.swim | (s.lung ? 8 : 0)); if (s.swim) w.u16(s.swimT); if (s.lung) w.u16(s.lung); writeSquad(w, p.told); const f = p.mends; w.u8(f ? f.what + 1 : 0); if (f) w.u8(f.done).u8(f.h).u8(f.n).u8(f.c + 1);   // blood: what is left while down; helped: how far getting up has come, of 100
  if (s.ride && !s.seat) { w.u8(p.car.kind || 0); for (const k of exactOf(p.car)) w.f32(p.car[k]); }   // (at the wheel: all of the car)
}
export function readSelf(r) {
  const s = {}, o = { lastSeq: r.u32(), id: r.u8(), alive: !!r.u8(), s }; for (const k of EXACT) s[k] = r.f32();
  const f = r.u8(); unflag(s, f); s.helmet = !!(f & 8); s.buttons = r.u8(); readWeapon(r, s); s.next = r.u8(); readAction(r,s); s.actT = r.u16(); s.hit = r.u8(); s.hitN = r.u8();
  s.hp = r.u8(); s.mag = r.u8(); s.spare = r.u8(); s.cool = r.u8(); s.heat = r.u8(); s.up = r.u8(); s.ready = r.u8(); s.shots = r.u16(); o.blood = r.u8(); o.helped = r.u8(); const at = r.u8(); s.ride = at & 15; s.seat = at >> 4; s.mag2 = r.u8(); s.spare2 = r.u8(); s.mag3 = r.u8(); s.spare3 = r.u8(); s.nades = r.u8(); const has = r.u8(); s.packs = has & 3; s.smokes = has >> 2 & 7; s.lob = has >> 5 & 3; s.pull = r.u8(); const up = r.u8(); s.air = up & 3; s.kit = up >> 2 & 7; s.call = up >> 5; s.leg = r.u8(); s.flare = r.u8(); s.wait = r.u16(); s.laid = r.u8(); s.aid = r.u8(); s.grab = r.u8(); s.man = r.u8(); s.grap = r.u8(); if (s.grap) { s.grapT = r.u16(); s.grapH = r.u8(); s.grapB = r.u8(); s.grapI = r.u8(); } else s.grapT = s.grapH = s.grapB = s.grapI = 0; s.grapC = r.u16(); const wet = r.u8(); s.swim = wet & 7; s.swimT = s.swim ? r.u16() : 0; s.lung = wet & 8 ? r.u16() : 0; o.squad = readSquad(r); const mends = r.u8(); o.mends = mends ? { what: mends - 1, done: r.u8(), h: r.u8(), n: r.u8(), c: r.u8() - 1 } : null; if (s.ride && !s.seat) { o.car = { kind: r.u8() }; for (const k of exactOf(o.car)) o.car[k] = r.f32(); } return o;
}
// the cars, for drawing and to walk into; the driver's own is in writeSelf besides
export function writeCars(w, cars = [], isBot = () => false) {
  w.u8(cars.length); for (const c of cars) { w.pos(c.x).pos(c.y).pos(c.z).i16(c.qx * 32767).i16(c.qy * 32767).i16(c.qz * 32767).i16(c.qw * 32767).i16(c.vx * 200).i16(c.vy * 200).i16(c.vz * 200).i8(c.steer * 180).u8((c.hand ? 1 : 0) | (c.horn ? 2 : 0) | [0, 4, 64, 68][(c.kind || 0) & 3] | (c.doom ? 8 : 0) | (c.down ? 16 : 0) | (c.kind && c.load ? 32 : 0) | (c.radar || ((c.kind === LIFT || c.kind === AMPHIB) && c.open) ? 128 : 0)).u8(c.hp | (c.kind > 3 ? 128 : 0)).u8(c.fuel === undefined ? 255 : Math.ceil(c.fuel) | (c.fills ? 128 : 0)); if (c.kind === 2) w.i16(c.gy * 10000).i16(c.gp * 10000).u8(Math.ceil(c.load / 2)); else if (c.kind === AMPHIB) w.u8(Math.round(c.ramp * 255)); else if (c.kind > 3) w.i16(c.gy * 10000).i16(c.gp * 10000); else if (c.kind === LIFT) w.u8(Math.round(c.rev * 255)).u8(Math.round(c.ramp * 255)).u8(Math.round(c.slid * 127) | (c.sides ? 128 : 0)); else if (c.kind) w.u8(Math.round(c.rev * 255)).i8(c.gy * 70).i8(c.gp * 100).u8(c.pods); else { for (const t of travels(c)) w.i8(t * 800); w.u8(c.tyres); } for (const id of c.seats) w.u8(id); const bots = c.seats.reduce((mask, id, seat) => mask | (isBot(id) ? 1 << seat : 0), 0); if (c.kind === LIFT) w.u16(bots | (c.hung || 0) << 10 | c.brokenLights << 14); else if (c.kind === AMPHIB) w.u16(bots | c.brokenLights << 14); else w.u8(bots | c.brokenLights << 6); } return w;
}
// the trees that lie (shared/trees.js): the whole list each time, which costs next to nothing while it stays the same
export function writeDown(w, trees) { const d = trees?.down; w.u8(d?.size || 0); if (d) for (const [k, b] of d) w.u16(k).u8(b); return w; }
export function writeFire(w, fire) { w.u8(fire?.size || 0); if (fire) for (const [c, t] of fire) w.u16(c).u16(t); return w; }   // (fire.js: which squares burn, and since when)
export function readFire(r) { const f = new Map(); for (let n = r.u8(); n > 0; n--) { const c = r.u16(); f.set(c, r.u16()); } return f; }
export function readDown(r) { const d = new Map(); for (let n = r.u8(); n > 0; n--) { const k = r.u16(); d.set(k, r.u8()); } return d; }
export function readCars(r) {
  const out = []; for (let n = r.u8(); n > 0; n--) { const c = { x: r.pos(), y: r.pos(), z: r.pos(), qx: r.i16() / 32767, qy: r.i16() / 32767, qz: r.i16() / 32767, qw: r.i16() / 32767, vx: r.i16() / 200, vy: r.i16() / 200, vz: r.i16() / 200, steer: r.i8() / 180 }, f = r.u8(); c.hand = !!(f & 1); c.horn = !!(f & 2); c.kind = (f & 64 ? 2 : 0) + (f & 4 ? 1 : 0); const hp = r.u8(); c.hp = hp & 127; if (hp > 127) c.kind += 4; const fuel = r.u8(); if (fuel !== 255) { c.fuel = fuel & 127; c.fills = fuel > 127; } if (c.kind === 2) { c.down = f & 16 ? 1 : 0; c.radar = f & 128 ? 1 : 0; c.gy = r.i16() / 10000; c.gp = r.i16() / 10000; c.load = r.u8() * 2; } else if (c.kind === AMPHIB) { c.down = f & 16 ? 1 : 0; c.open = f & 128 ? 1 : 0; c.ramp = r.u8() / 255; c.load = 0; } else if (c.kind > 3) { c.down = f & 16 ? 1 : 0; c.radar = f & 128 ? 1 : 0; c.gy = r.i16() / 10000; c.gp = r.i16() / 10000; c.load = 0; } else if (c.kind === LIFT) { c.doom = f & 8 ? 1 : 0; c.down = f & 16 ? 1 : 0; c.open = f & 128 ? 1 : 0; c.rev = r.u8() / 255; c.ramp = r.u8() / 255; const slid = r.u8(); c.slid = (slid & 127) / 127; c.sides = slid >> 7; c.pods = 0; } else if (c.kind) { c.doom = f & 8 ? 1 : 0; c.down = f & 16 ? 1 : 0; c.filling = !!(f & 32); c.rev = r.u8() / 255; c.gy = r.i8() / 70; c.gp = r.i8() / 100; c.pods = r.u8(); } else { c.travel = [r.i8() / 800, r.i8() / 800, r.i8() / 800, r.i8() / 800]; c.tyres = r.u8(); } c.seats = Array.from({ length: seatsOf(c).length > 5 ? 10 : 5 }, () => r.u8()); const many = c.seats.length > 5, seats = many ? r.u16() : r.u8(); c.brokenLights = seats >> (many ? 14 : 6); if (c.kind === LIFT) c.hung = seats >> 10 & 15; c.botSeats = seats & ((1 << c.seats.length) - 1); out.push(fromTold(c)); } return out;
}
// everyone, for drawing
export function writePlayer(w, p) {
  const s = p.s, on = s.air === 1 || s.hold; w.u8(p.id).u8(flags(s) | (p.alive ? 8 : 0) | (p.team || 0) << 5).pos(on ? s.ox : s.x).pos(on ? (s.air === 1 ? s.leg >> 7 : s.hang || 0) : s.y).pos(on ? s.oz : s.z).i8(s.vx * 16).i8(s.vz * 16).u16(ang(s.yaw)).u16(ang(s.aimYaw)).i8(s.aimPitch * 80)
    .u8(weaponByte(s) | (s.hold ? 32 : 0)); writeAction(w, s); w.u16(s.actT).u8(s.hit).u8(s.hitN).u8(s.shots & 255).u8(s.ride | (s.grap && !s.ride ? 15 : s.swim && !s.ride ? 14 : s.seat) << 4).u8(onThigh(s) | s.nades << 2 | s.smokes << 5).u8(p.kills || 0).u8(p.falls || 0).u16(p.score || 0).u8(s.air | (s.flare || glassUp(s) ? 4 : 0) | s.kit << 3 | (s.helmet ? 64 : 0) | (p.spotted ? 128 : 0)); if (s.grap && !s.ride) w.u8(s.grap).u16(s.grapT).u8(s.grapH).u8(s.grapB).u8(s.grapI).pos(s.ex).pos(s.ey).pos(s.ez); else if (s.swim && !s.ride) w.u8(s.swim).u16(s.swimT); w.str(p.name);   // (4: with the binoculars, firing a flare; with the rifle, looking through its glass: glint.js. in the plane, and in a transport helicopter's hold (32 beside the weapon): where in it. spotted: the other side knows where he is, server/spotting.js)
}
export function readPlayers(r) {
  const out = new Map();
  for (let n = r.u8(); n > 0; n--) {
    const p = { id: r.u8() }, f = r.u8(); unflag(p, f); p.alive = !!(f & 8); p.team = f >> 5 & 3;
    p.x = r.pos(); p.y = r.pos(); p.z = r.pos(); p.vx = r.i8() / 16; p.vz = r.i8() / 16; p.yaw = unang(r.u16()); p.aimYaw = unang(r.u16()); p.aimPitch = r.i8() / 80;
    readWeapon(r, p); readAction(r,p); p.actT = r.u16(); p.hit = r.u8(); p.hitN = r.u8(); p.shots = r.u8(); const at = r.u8(); p.ride = at & 15; p.seat = at >> 4; const hooked = p.seat === 15 && !p.ride; const wet = p.seat === 14 && !p.ride; if (hooked || wet) p.seat = 0; p.grap = p.swim = p.swimT = 0; if (p.hold) { p.ox = p.x; p.oz = p.z; p.hang = p.y; } const has = r.u8(), thigh = has & 3; p.nades = has >> 2 & 7; p.smokes = has >> 5; p.kills = r.u8(); p.falls = r.u8(); p.score = r.u16(); const up = r.u8(); p.air = up & 3; p.glass = !!(up & 4) && p.weapon === 1; p.flare = p.glass ? 0 : up >> 2 & 1; p.kit = up >> 3 & 7; const own = gadgetOf(p); p.packs = own > 1 ? 0 : thigh; p.laid = own > 1 ? CHARGES[own].has - thigh : 0; p.helmet = !!(up & 64); p.spotted = !!(up & 128); if (hooked) { p.grap = r.u8(); p.grapT = r.u16(); p.grapH = r.u8(); p.grapB = r.u8(); p.grapI = r.u8(); p.ex = r.pos(); p.ey = r.pos(); p.ez = r.pos(); } if (wet) { p.swim = r.u8(); p.swimT = r.u16(); } p.name = r.str(); out.set(p.id, p);
  }
  return out;
}
