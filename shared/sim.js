// One soldier's movement and actions, run by the server (which decides) and by the player's own browser (which
// predicts). Same state and inputs, same result; everything a step reads is in the snapshot's own part (protocol.js).
// The soldier faces +Z at yaw 0 and a growing yaw turns it left, as the asset contract has it.
import { clamp, wrapAngle } from '../fieldkit/core/math.js';
import { DOWNED, THIGH_DRAW, THIGH_STOW, CLIPS, ID, LOW_DRAW, LOW_STOW, counts, sticks, clipOf, DRAW, STOW, RELOADS, AFTER, loadedAt, reloads, shells, throws, tosses, AIM } from './clips.js';
import { SOLID, topAt } from './course.js';
import { heightAt, waterAt } from './terrain.js';
import { GUNS, HOT, LOBS, MAG, SPARE, gunIn, gunOf, rateOf } from './weapons.js';
import { CLASSES, carries, classOf, gadgetOf } from './classes.js';
import { grenadeOf } from './blast.js';
import { bulletOf, kneels, meet } from './bullets.js';
import { around, treeAt } from './trees.js';
import { ceiling, flightsBy, houseHit, overhead, partTop, partsBy, pushOut, toHouse, topAt as floorAt } from './houses.js';
import { nearbyLights, switchAt } from './lights.js';
import { AIR, sky } from './sky.js';
import { BREAK, FALLS, IN, crossing, goesIn, lets, windowAhead } from './windows.js';
import { eyeOf, lying, roomToLie } from './prone.js';
import { CALLS, LOWERED, RAISED, RECON, flareOf, spotted } from './strike.js';
import { DETONATOR, HAS, TOOL, TOOL_WAIT, isPack, packOf, restock as more } from './packs.js';
import { REPAIRS, STROKE } from './repair.js';
import { besideSentries, sentryOf, sentryWait } from './sentry.js';
import { KINDS as BASE_GUNS, besideGuns, gunBullet, gunBy, limit } from './emplacement.js';
import { CHARGE, carried, chargeOf, press } from './charges.js';
import * as hook from './grapple.js';
import * as sea from './swim.js';
import { HELI, NOSE, PODS, clear, gunAim } from './heli.js';
import { TANK, hatchAim, kick, layGun, mans } from './tank.js';
import { KIND as AMPHIB } from './amphib.js';
import { KIND as BOAT, kick as nudge, layTwin } from './boat.js';
import { SEAT as ROOF_SEAT, roofAim } from './roofgun.js';
import { KIND as LIFT, CREW as HELD, atHand, dangles, doorAim, slide, takeRope, walk } from './transport.js';
import { HOP, atDoor, besides, canStep, carHit, change, drive, heading, hop, hopping, leave, ride, seatFor, sit, slips, speedOf, upRamp } from './car.js';

export const TICK_RATE = 60, DT = 1 / TICK_RATE;
// held buttons. FIRE brings the weapon up, and shoots where weapons.js has a gun for it; USE: for what takes a while (helping someone up)
export const BTN = { JUMP: 1, SPRINT: 2, WALK: 4, CROUCH: 8, AIM: 16, FIRE: 32, USE: 64, PRONE: 128 };   // (PRONE comes with CROUCH: he goes down by way of it)
// what an input can ask for once: 1..CLIPS.length plays that clip (the test panel), or one of these
// HANDS + n: take slot n of clips.js in hand (0: put everything away). USE: whatever there is to do here: get up, get in, get out.
// SEAT + n: move to seat n of the car (car.js), NEXT_SEAT: to the next seat a rider can take. GADGET: puts down what his class has for it (gadget in classes.js). DOORS: the side doors of a transport helicopter, for its pilot. CALL + n: what the next flare asks for (strike.js)
export const CMD = { HANDS: 160, MEDIUM: 161, LIGHT: 162, HEAVY: 163, TOOL: 164, RELOAD: 170, GRENADE: 171, DOWN: 172, USE: 173, SEAT: 180, NEXT_SEAT: 179, RECON: 165, GADGET: 174, DROP_PACK: 175, SMOKE: 176, DOORS: 177, HOOK: 178, SMASH: 187, CALL: 190 };
export const MOVE = {
  walk: 1.4062, hip: 2.3, run: 3.92, sprint: 5.87, crouch: 1.35, stairs: 2.8,   // m/s
  aside: 1.1,   // sideways or backwards with the sights up
  jump: 3.9, gravity: 11.5, step: 0.4, radius: 0.3, tall: 1.86, low: 1.3, slope: 1.05, wade: 1.3, margin: 12,
};
const HITS = [ID.hit_head, ID.hit_torso, ID.hit_arm_l, ID.hit_arm_r];
export const hitClip = (n) => HITS[n - 1] || 0;
export const ticksOf = (id) => Math.round(CLIPS[id - 1].dur / (CLIPS[id - 1].rate || 1) * TICK_RATE);

// The view's line: how high over the feet and how far to the right. up: ticks the weapon has been up; ready: ticks it
// stays up after the last shot; cool: ticks to the next one; shots: counted, so others see each one
const EYE = { stand: 1.58, crouch: 1.12, down: 0.7, armed: 0.84, hip: 0.42, aim: 0.66, swims: 1.95, under: 1.5 }, RAISE = 4, READY = 45, COOLING = 2, WARMS = 17;
export function newSoldier(kit = 0) {   // kit: his class (classes.js)
  const C = CLASSES[kit]; return { kit, lightOff: false, lightBroken: false, helmet: C.helmet, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, aimYaw: 0, aimPitch: 0, grounded: true, crouch: false, prone: false, aim: false, buttons: 0,
    weapon: 0, next: 0, launched: false, knockback: 0, vaultLift: 0, act: 0, actT: 0, hit: 0, hitN: 0, ex: 0, ey: 0, ez: 0, ox: 0, oz: 0, hang: 0,
    eye: EYE.stand, side: EYE.hip, hp: 100, dead: false, mag: C.gun.mag, spare: C.gun.spare, mag2: GUNS[2].mag, spare2: GUNS[2].spare, mag3: GUNS[C.launcher]?.mag || 0, spare3: C.rockets, nades: C.nades, smokes: C.smokes, packs: isPack(C.tool) ? HAS : 0, lob: 0, pull: 0, cool: 0, heat: 0, up: 0, ready: 0, shots: 0, aid: 0, grab: 0, ride: 0, seat: 0, man: 0,   // man: which gun of a base he is at, counted from 1 (emplacement.js); ride: which car he sits in, counted from 1
    air: 0, leg: 0, call: 1, flare: 0, wait: 0, laid: 0, grap: 0, grapT: 0, grapH: 0, grapB: 0, grapI: 0, grapC: 0, turn: 0, swim: 0, swimT: 0, lung: 0 };   // air: in the plane, falling, under a parachute (sky.js). call: what a flare asks for, flare: ticks since he began to fire one, wait: ticks until the next (strike.js), or until he has another pack (packs.js), of which he carries `packs`; lob: the grenade he throws is a smoke grenade (smokes: how many he has); laid: how many breach packs or proximity bombs he has used (charges.js)
}
export function spawnSoldier(s, map, offset = [0, 0], from = map.meta.spawn) {
  const x = from.x + offset[0], z = from.z + offset[1];
  const c = s.ride && map.cars?.[s.ride - 1]; if (c && c.seats[s.seat] === s.id) c.seats[s.seat] = 0;
  Object.assign(s, newSoldier(s.kit), { x: Math.fround(x), z: Math.fround(z), hitN: s.hitN, shots: s.shots, wait: isPack(classOf(s).tool) ? 0 : s.wait, call: s.call }); s.y = Math.fround(groundAt(map, x, z, from.y ?? 1e4));   // (from.y: under a roof)
}

// Where a soldier dropped at (x, z) lands: there, or the nearest place to stand (not a cliff, deep water, a tree, the test
// course's fixtures or outside the map).
export function landing(map, x, z) {
  const most = map.half - MOVE.margin - 2, cx = clamp(x, -most, most), cz = clamp(z, -most, most);
  const good = (a, b) => {
    if (Math.abs(a) > most || Math.abs(b) > most) return false; const y = heightAt(map, a, b); if (map.houses && groundAt(map, a, b, 1e4) > y) return false; const w = waterAt(map, a, b); if ((w !== null && w - y > 0.4) || treeAt(map, a, b, 0.7) || besides(map, { y }, a, b, MOVE.tall, 0.6)[0] !== a) return false;
    for (const [p, q] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (Math.abs(heightAt(map, a + p, b + q) - y) > 0.6 || groundAt(map, a + p * 0.6, b + q * 0.6, 1e4) > heightAt(map, a + p * 0.6, b + q * 0.6) + 0.05) return false; return true;
  };
  for (let r = 0; r < map.size; r += 2) for (let k = 0, n = Math.max(1, Math.round(r * 1.6)); k < n; k++) { const t = k / n * Math.PI * 2, a = cx + Math.sin(t) * r, b = cz + Math.cos(t) * r; if (good(a, b)) return { x: a, z: b }; }
  return map.meta.spawn;
}

// ---- the world underfoot ----
// The surface under (x, z) that feet at height y can stand on: the land, or a floor, stairs or course fixture no more than a step up.
export function groundAt(map, x, z, y, wheel = false) {
  let g = heightAt(map, x, z); if (map.houses) g = floorAt(map, x, z, y + MOVE.step, g, wheel); const c = map.meta.course; if (!c) return g;
  const lx = x - c.x, lz = z - c.z;
  if (lx > -12 && lx < 12 && lz > -2 && lz < 20) for (const f of SOLID) if (lx >= f.x0 && lx <= f.x1 && lz >= f.z0 && lz <= f.z1) { const t = c.y + topAt(f, lz); if (t > g && t <= y + MOVE.step) g = t; }
  return g;
}
// the standard stair at a place: { f, up: metres from the first riser going up, down: metres from the first nosing going down }
export function stairAt(map, x, z, y = 0) {
  if (map.houses) { const f = flightsBy(map, x, z, y, 0).find((q) => q.on); if (f) return { f, up: f.up, down: f.down }; }
  const c = map.meta.course; if (!c) return null; const lx = x - c.x, lz = z - c.z;
  for (const f of SOLID) if (f.stairs && lx >= f.x0 && lx <= f.x1 && lz >= f.z0 && lz <= f.z1) return { f, up: (lz - f.up0) * f.stairs, down: (f.dn0 - lz) * f.stairs };
  return null;
}
// Is this on a standard stair, or about to step on one going (dx, dz)? A sprinter needs the last 0.7 m to slow down.
function slowedByStairs(map, x, z, dx, dz, y) {
  if (map.houses) for (const f of flightsBy(map, x, z, y, 0.7)) { const up = f.ux * dx + f.uz * dz; if (f.on || (f.up < 0 && up > 0.7) || (f.down < 0 && up < -0.7)) return MOVE.stairs; }
  const c = map.meta.course; if (!c) return 0; if (stairAt(map, x, z, y)) return MOVE.stairs; if (Math.abs(dz) < 0.7) return 0; const lx = x - c.x, lz = z - c.z;
  return SOLID.some((f) => f.stairs && lx >= f.x0 && lx <= f.x1 && (dz > 0 ? lz < f.z0 && lz > f.z0 - 0.7 : lz > f.z1 && lz < f.z1 + 0.7)) ? MOVE.stairs : 0;
}
export function collide(map, s, x, z, tall) {   // push a standing circle out of the trunks and the fixtures
  const posts = nearbyLights(map,x,z);
  if (posts) for (const post of posts) {
    if (post.down != null) continue;
    const dx=x-post.px, dz=z-post.pz, radius=MOVE.radius+.13, d2=dx*dx+dz*dz;
    if (d2 >= radius*radius || s.y > post.y || s.y+tall < post.ground) continue;
    const k=radius/Math.sqrt(d2 || 1);
    x=post.px+(d2 ? dx*k : radius); z=post.pz+dz*k;
  }
  [x, z] = around(map, x, z, MOVE.radius); if (map.cars) [x, z] = besides(map, s, x, z, tall, MOVE.radius); if (map.sentries?.length) [x, z] = besideSentries(map, x, z, s.y, MOVE.radius); if (map.guns) [x, z] = besideGuns(map, x, z, s.y, MOVE.radius); if (map.houses) [x, z] = pushOut(map, x, z, s.y + MOVE.step, s.y + tall, MOVE.radius); const c = map.meta.course; if (!c) return [x, z]; const R = MOVE.radius; let lx = x - c.x, lz = z - c.z;
  if (lx < -12 || lx > 12 || lz < -2 || lz > 20) return [x, z];
  for (const f of SOLID) {
    if (lx <= f.x0 - R || lx >= f.x1 + R || lz <= f.z0 - R || lz >= f.z1 + R) continue;
    const top = c.y + topAt(f, clamp(lz, f.z0, f.z1)); if (top <= s.y + MOVE.step || c.y + f.y0 >= s.y + tall) continue;
    const px = lx < (f.x0 + f.x1) / 2 ? f.x0 - R - lx : f.x1 + R - lx, pz = lz < (f.z0 + f.z1) / 2 ? f.z0 - R - lz : f.z1 + R - lz;
    if (Math.abs(px) < Math.abs(pz)) lx += px; else lz += pz;
  }
  return [lx + c.x, lz + c.z];
}
function headroom(map, s) {   // is there room to stand up?
  if (map.houses && overhead(map, s.x, s.z, s.y + 0.5, s.y + MOVE.tall, MOVE.radius)) return false;
  const c = map.meta.course; if (!c) return true; const lx = s.x - c.x, lz = s.z - c.z, R = MOVE.radius;
  return !SOLID.some((f) => lx > f.x0 - R && lx < f.x1 + R && lz > f.z0 - R && lz < f.z1 + R && c.y + f.y0 < s.y + MOVE.tall && c.y + f.y0 > s.y + 0.5);
}
// Find the first face along the movement direction, including thin rails and surviving wall fragments.
// The animation chooses its own run-up and landing distance. Check the entire route before committing.
export function vaultAhead(map, s, dir) {
  const fx = Math.sin(dir), fz = Math.cos(dir), course = map.meta.course;
  let dist = 3, high = 0;
  const face = (p, x, z, dx, dz, y, fixture) => {
    let a = 0, b = dist;
    for (const [lo, hi, pos, v] of [[p.x0, p.x1, x, dx], [p.z0, p.z1, z, dz]]) {
      if (Math.abs(v) < 1e-6) {
        if (pos < lo || pos > hi) return;
      } else {
        const t = (lo - pos) / v, u = (hi - pos) / v;
        a = Math.max(a, Math.min(t, u));
        b = Math.min(b, Math.max(t, u));
        if (a > b) return;
      }
    }
    if (a < 0.15) return;
    const top = y + (fixture ? topAt(p, z + dz * a) : partTop(p, x + dx * a, z + dz * a)) - s.y;
    if (top <= MOVE.step || y + (fixture ? p.y0 : Math.min(p.b0, p.b1)) > s.y + 1.5) return;
    high = a === dist ? Math.max(top, high) : top;
    dist = a;
  };
  if (course) for (const p of SOLID) face(p, s.x - course.x, s.z - course.z, fx, fz, course.y, true);
  if (map.houses) for (const [h, p] of partsBy(map, s.x, s.z, 3, true)) {
    const [x, z] = toHouse(h, s.x, s.z);
    face(p, x, z, fx * h.c - fz * h.s, fx * h.s + fz * h.c, h.y, false);
  }
  if (!high || high > 1.5) return null;
  const id = high > 0.7 ? ID.vault_medium : Math.hypot(s.vx, s.vz) > 2.2 ? ID.vault_low_run : ID.vault_low;
  const { entry, travel } = CLIPS[id - 1], end = dist - entry + travel;
  const x = s.x + fx * end, z = s.z + fz * end, y = groundAt(map, x, z, s.y);
  if (Math.max(Math.abs(x), Math.abs(z)) > map.half - MOVE.margin || y < s.y - 0.9 || (waterAt(map, x, z) ?? -Infinity) > y + 1) return null;
  const clear = (X, Z, Y, tall) => {
    const [a, b] = collide(map, { y: Y }, X, Z, tall);
    return Math.hypot(a - X, b - Z) < 0.01 && !(map.houses && overhead(map, X, Z, Y + MOVE.step, Y + tall, MOVE.radius));
  };
  if (!clear(x, z, y, MOVE.tall)) return null;
  for (let d = 0.2; d < end; d += 0.25) {
    const X = s.x + fx * d, Z = s.z + fz * d;
    const rise = d < dist - MOVE.radius || d > dist + 1.1 ? 0 : 1.5;
    if (heightAt(map, X, Z) > s.y + rise + MOVE.step || !clear(X, Z, s.y + Math.max(0, rise - MOVE.step) + 0.02, MOVE.tall)) return null;
  }
  return { id, x: x - fx * travel, z: z - fz * travel, yaw: dir, dist, entry, lift: Math.max(0, high - (id === ID.vault_medium ? 1 : 0.5)) };
}

// the window ahead (windows.js), for the way he goes
const nextWindow = (map, s, dir) => windowAhead(map, s, dir, groundAt, (x, z, y) => { const [a, b] = collide(map, { ...s, x, z, y }, x, z, MOVE.tall); return Math.abs(a - x) + Math.abs(b - z) < 0.06; });
const wayOf = (s, input) => { const S = Math.sin(input.yaw), C = Math.cos(input.yaw), { mx, mz } = input; return Math.hypot(mx, mz) > 0.1 ? Math.atan2(S * mz - C * mx, C * mz + S * mx) : null; };
const jumps = (s) => s.grounded && !s.prone && !s.crouch && !s.ride && !s.air && !s.aid && !s.man && s.hp > 0 && !s.dead && (!s.act || clipOf(s.act).upper || clipOf(s.act).soft);
// The window he would go through if he jumped now, or null. The browser asks it for the hint and for the glass, bots for the way in
export function windowFor(map, s, input) { return map.houses && jumps(s) ? nextWindow(map, s, wayOf(s, input) ?? s.yaw) : null; }
function through(map, s, v, blows) {
  if (s.weapon === 3) { s.next = THROW + 3; s.weapon = 0; }   // (a launcher doesn't fit through: on his back until he is in)
  const { next } = s; beginTravel(map, s, v.id, v.x, v.z, v.yaw); if (next > THROW) s.next = next; s.ey = v.y; s.vy = v.down; s.aim = false; map.entered?.(v.h, v.n); if (blows) { begin(s, BREAK); s.vx = s.vz = 0; }   // (ey: the floor behind the sill, vy: down from it to where he lands. entered: only the server has it)
}
// Two blows with the butt, from the place he then climbs in from
const CLEARED = Math.round(1.3 / CLIPS[BREAK - 1].rate * TICK_RATE);
function smashing(map, s) {
  const k = Math.max(0, 1 - s.actT / 18); s.x = s.ex + s.ox * k; s.z = s.ez + s.oz * k; s.y = groundAt(map, s.x, s.z, s.y); s.aim = false; s.up = 0;
  if (s.actT >= CLEARED) { begin(s, IN); s.ox = s.oz = 0; } return settle(s);
}

// ---- actions ----
function begin(s, id) { s.launched = false; s.knockback = 0; s.vaultLift = 0; s.act = id; s.actT = 0; }
function beginTravel(map, s, id, x, z, yaw) { s.flare = 0;   // over the clip the soldier moves from the clip's start to its end; (ox, oz): how far off that start it stood
  const T = CLIPS[id - 1].travel, fx = Math.sin(yaw), fz = Math.cos(yaw);
  if (drawing(s)) s.next = THROW + drawing(s);   // (half out: comes out again afterwards)
  if (s.weapon) s.next = 0;   // (still in hand: putting it away is called off)
  begin(s, id); s.yaw = yaw; s.ex = x; s.ez = z; s.ey = s.y; s.ox = s.x - x; s.oz = s.z - z; s.crouch = false;
  s.vx = fx * CLIPS[id - 1].ref; s.vz = fz * CLIPS[id - 1].ref; s.vy = groundAt(map, x + fx * T, z + fz * T, s.y) - s.y;   // (vy: the climb over the whole clip)
}
const DOWN = new Set([ID.downed, ID.downed_recover, ID.downed_wave]);
export const isDown = (s) => DOWN.has(s.act);
// Sitting up shot down he can draw the pistol, by firing or aiming (`lastStand`): it is then in his hand (weapon 2) while the act goes on
const SAT = Math.round(CLIPS[ID.downed_recover - 1].marks.downed_elbow * TICK_RATE), lasts = (c) => Math.round(c.dur / (c.rate || 1) * TICK_RATE), DRAWS = lasts(DOWNED.draw_downed_light), UP_AT = 12, LOADS = lasts(DOWNED.reload_downed_light), KEEPS = 200, SCOOT = 0.026;   // ticks: on his elbow, drawing, before the end of which the arm comes up, loading with one hand, kept out after the last shot; radians: how far he points to either side, how fast he shuffles round (a tick)
export const SWING = 0.9;   // (the clips reach 45 degrees, the spine does the rest)
export const sits = (s) => !s.dead && (s.act === ID.downed_wave || (s.act === ID.downed_recover && s.actT > SAT));
export const armed = (s) => s.weapon === 2 && sits(s);
export const fights = (s) => !s.dead && (s.hp > 0 || armed(s));   // someone to reckon with
const busy = (s) => { const c = clipOf(s.act); return !!c && !c.soft && !c.loop; };   // something that has to finish

// Keep the chosen slot in next through both halves of a gun change so prediction
// knows the draw speed too.
// A throw needs both hands: put the weapon away, throw, take it out again. `next` holds the weapon to come back to, + THROW.
export const THROW = 16; const QUICK = 2, GUN_SWAP = 3;
const shoots = (s, k) => k < THROW && !!gunIn(s, k), changingGun = (s) => shoots(s, s.next) && s.next !== s.weapon && (!s.weapon || shoots(s, s.weapon));
// what hangs on his thigh as slot k (a breach pack, a proximity bomb, the repair tool), with clips of its own for taking it and putting it back
const onLeg = (s, k) => (k === TOOL ? classOf(s).tool === REPAIRS : k === CHARGE && gadgetOf(s) > 1 && carried(s, gadgetOf(s)) > 0);
export const drawing = (s) => (!s.act ? 0 : s.act === THIGH_DRAW ? (classOf(s).tool === REPAIRS ? TOOL : CHARGE) : draws(s.act) ? clipOf(s.act).slot : 0);   // the slot he is just taking out, or 0
const drawOf = (s, k) => (onLeg(s, k) ? THIGH_DRAW : DRAW[k]), stowOf = (s) => (onLeg(s, s.weapon) && !(s.next === TOOL && classOf(s).tool === DETONATOR) ? THIGH_STOW : STOW[s.weapon]);   // (to the detonator at once: the pack goes to its place by itself)
const draws = (id) => !!id && (DRAW.includes(id) || id === LOW_DRAW || id === THIGH_DRAW), putsBack = (id) => !!id && (STOW.includes(id) || id === THIGH_STOW), swaps = (id) => draws(id) || putsBack(id) || (!!id && id === LOW_STOW), stowing = (s) => putsBack(s.act), reloading = (s) => reloads(s.act);
// lying down he changes between a long gun and the pistol; for all else he gets up first (controls.js)
export const staysLow = (from, k) => from === k || (k === 2 && (from === 1 || from === 3)) || (from === 2 && (k === 1 || k === 3));
const DONE = 9, laidIt = (s) => counts(s.act) > 0 && s.actT > counts(s.act) + DONE;   // (what the clip is for has happened: his hands may go on to something else)
export function canTake(s, k) {   // would asking for slot k do something now?
  if (isDown(s) || !s.grounded || s.air || s.flare || !carries(s, k)) return false;
  if (s.prone) return !s.act && !s.next && s.weapon !== k && staysLow(s.weapon, k);
  if (s.next > THROW) return k > 0 && s.next !== THROW + k;
  if (stowing(s)) return s.next !== k;
  const c = clipOf(s.act); if ((busy(s) && !reloading(s) && !laidIt(s)) || (c && !c.soft && !c.upper)) return false;
  return s.weapon !== k;
}
function take(s, k) {
  if (!canTake(s, k)) return;
  if (s.prone) { s.next = k; if (k === 2) { s.weapon = 0; begin(s, LOW_DRAW); } else begin(s, LOW_STOW); return; }
  if (s.next > THROW) s.next = THROW + k; else if (stowing(s)) s.next = k; else if (s.weapon) { s.next = k; putAway(s); } else takeOut(s, k);
}
function takeOut(s, k) { s.next = 0; const id = drawOf(s, k); if (id) begin(s, id); else s.weapon = k; }
function putAway(s) { const id = stowOf(s); if (id) begin(s, id); else { begin(s, 0); emptied(s); } }
function emptied(s) {
  const swap = changingGun(s);
  s.weapon = 0;
  if (s.aid) return;
  if (s.next > THROW) begin(s, throwing(s));
  else if (swap) begin(s, DRAW[s.next]);
  else if (s.next) takeOut(s, s.next);
}
// lob: what he throws once his hands are free: 0 a grenade, 1 smoke, 2 a pack
const throwing = (s) => [ID.grenade_throw, ID.smoke_throw, ID.throw_pack_medium][s.lob];
// What he holds stays in one hand while the other throws; the rocket launcher takes both, so it goes to his back first (and lying down he has to get up)
export const oneHand = (s) => s.weapon < 3 || (s.weapon === 3 && classOf(s).launcher === LOBS);
function toss(s) { if (oneHand(s)) begin(s, s.prone ? ID.throw_pack_prone : ID.throw_pack_medium); else if (!s.prone) { s.lob = 2; s.next = THROW + s.weapon; putAway(s); } }
function grenade(s, smoke) { if (s.next > THROW) return; s.lob = smoke ? 1 : 0; if (stowing(s)) { if (s.next <= THROW) s.next = THROW + (s.next || s.weapon); } else if (s.weapon) { s.next = THROW + s.weapon; putAway(s); } else begin(s, throwing(s)); }
// (what he had, or was about to have, in his hands: kept while he lies there, so that he has it when he is up again)
const kept = (s) => (s.weapon ? 0 : s.next > THROW ? s.next : drawing(s) ? THROW + drawing(s) : 0);
const rearm = (s) => { if (s.next > THROW && !s.weapon) takeOut(s, s.next - THROW); };
function reload(s) { const w = s.weapon, g = gunOf(s); if (!g || !MAG[w] || !(s[MAG[w]] < g.mag && s[SPARE[w]] > 0)) return; const id = RELOADS[g.loads || 'magazine'][s.prone ? 1 : 0]; if (id) { s.pull = 0; begin(s, id); } }
// Shells, one after another: to the next one, or done when it is full, nothing is left, or he has pulled the trigger meanwhile
function onward(s, id) { const w = s.weapon, more = id === ID.reload_shell_load || id === ID.reload_prone_shell_load ? !s.pull && s[MAG[w]] < gunOf(s).mag && s[SPARE[w]] > 0 : false; begin(s, more ? id : AFTER[id]); }
function fill(s, w, most = 255) { const n = Math.min(most, gunIn(s, w).mag - s[MAG[w]], s[SPARE[w]]); s[MAG[w]] += n; s[SPARE[w]] -= n; }
// ---- what the server does to a soldier ----
// Another class where he stands, with all it carries and its gun in his hands (only for testing: in a match that waits for
// the next drop). What his hands were doing is called off; what his body is doing (a jump, a vault, getting up, a car, the
// air) goes on, and the gun comes out after it.
const LOAD = ['mag', 'spare', 'mag2', 'spare2', 'mag3', 'spare3', 'nades', 'smokes', 'packs', 'wait', 'laid'];
export const restock = (s) => { const n = newSoldier(s.kit); for (const k of LOAD) s[k] = n[k]; };   // (all full again)
export function outfit(s, kit) {
  s.kit = kit; s.helmet = CLASSES[kit].helmet; restock(s); s.pull = s.cool = s.heat = s.up = s.ready = s.flare = 0; const c = clipOf(s.act), out = !!s.air || !!s.ride;
  if (!out && (swaps(s.act) || reloading(s) || throws(s.act) || tosses(s.act) || counts(s.act))) begin(s, 0);
  if (out ? s.next > THROW : c && !s.weapon && !c.soft && !c.upper) s.next = THROW + 1; else if (!out) { s.weapon = 1; s.next = 0; }
}
// way: which way he falls (null: forward), or the nearest to it with room. He lies along his yaw, hips LIE metres ahead of
// where he stood and head beyond: that is where bullets meet him, and where the ragdoll is led (physics.js).
export const LIE = 1; const ON_GROUND = 80;
// The server moves the resting point only through clear space. Reserve room
// beyond the hips for the head, and stop before a wall, ledge or deep water.
function recoilDistance(map, s, way) {
  const dx = Math.sin(way), dz = Math.cos(way), edge = map.half - MOVE.margin;
  let distance = 0;
  for (let i = 1; i <= 21; i++) {
    const d = i * 0.2, x = s.x + dx * d, z = s.z + dz * d;
    if (Math.max(Math.abs(x), Math.abs(z)) > edge) break;
    const y = groundAt(map, x, z, s.y), w = waterAt(map, x, z);
    if (Math.abs(y - s.y) > 0.65 || (w !== null && w - y > MOVE.wade)) break;
    const [u, v] = collide(map, s, x, z, MOVE.low);
    if (Math.hypot(u - x, v - z) > 0.01 || meet(map, s.x, s.y + 0.4, s.z, x, y + 0.4, z)) break;
    distance = Math.max(0, d - 2);
  }
  return distance;
}
export function knock(map, s, way = null, launched = false, sniper = false) {
  if (s.ride) leave(map, s, true); if (s.grap >= hook.HANGS) { way = s.yaw + Math.PI; hook.drop(s); }   // (from the grappling hook's rope: away from the wall, whoever hit him)
  if (s.swim) return;   // (in the water he drifts: swim.js)
  const lay = s.prone;
  if (lay) {
    s.x -= Math.sin(s.yaw) * LIE; s.z -= Math.cos(s.yaw) * LIE;
    if (!sniper) way = null;
  }
  const push = sniper && way !== null && s.grounded ? recoilDistance(map, s, way) : 0;
  if (push) {
    s.x = Math.fround(s.x + Math.sin(way) * push);
    s.z = Math.fround(s.z + Math.cos(way) * push);
    s.y = Math.fround(groundAt(map, s.x, s.z, s.y));
  }
  if (way !== null) s.yaw = Math.fround(roomToFall(map, s, way));
  s.hp = 0; s.next = kept(s); s.flare = s.aid = 0; s.crouch = s.prone = s.aim = false;
  begin(s, ID.downed); s.launched = launched; s.knockback = push;
  if (lay && !launched && !push) s.actT = ON_GROUND;
}
function roomToFall(map, s, way) {
  for (const d of [0, 0.7, -0.7, 1.4, -1.4, 2.2, -2.2, Math.PI]) { const a = wrapAngle(way + d), x = s.x + Math.sin(a) * 1.9, z = s.z + Math.cos(a) * 1.9, g = groundAt(map, x, z, s.y); if (Math.abs(g - s.y) < 0.8 && !meet(map, s.x, s.y + 0.4, s.z, x, g + 0.4, z)) return a; }
  return wrapAngle(way);
}
// From lying to sitting or standing where the hips are, and back again. Sitting, he faces his feet, so he turns round.
function turnOver(map, s) {
  const H = map.half - MOVE.margin, [x, z] = collide(map, s, clamp(s.x + Math.sin(s.yaw) * LIE, -H, H), clamp(s.z + Math.cos(s.yaw) * LIE, -H, H), MOVE.low), g = groundAt(map, x, z, s.y), w = waterAt(map, x, z);
  if (Math.abs(g - s.y) < 0.9 && !(w !== null && w - g > MOVE.wade)) { s.x = x; s.y = g; s.z = z; } s.yaw = wrapAngle(s.yaw + Math.PI); settle(s);
}
export function perish(map, s, way = null) { if (s.swim) { Object.assign(s, { hp: 0, dead: true, act: 0, actT: 0, next: 0, ox: 0, oz: 0, hang: 0 }); s.swim = sea.below(s) ? sea.UNDER : sea.FLOATS; s.swimT = 0; return; } if (!isDown(s)) knock(map, s, way); else if (s.act !== ID.downed) { turnOver(map, s); begin(s, ID.downed); s.actT = ticksOf(ID.downed); } s.hp = 0; s.dead = true; }   // (from sitting: lies down again)
// how far (x, z) is from someone lying down, head to feet; REACH: near enough to help
export const REACH = 1.6;
export function toFallen(q, x, z) { const f = Math.sin(q.yaw), g = Math.cos(q.yaw), flat = q.act === ID.downed, k = clamp((x - q.x) * f + (z - q.z) * g, flat ? 0 : -0.7, flat ? 1.8 : 0.9); return Math.hypot(q.x + f * k - x, q.z + g * k - z); }
export function revive(map, s, hp) { if (s.act === ID.downed) turnOver(map, s); else if (isDown(s)) { s.weapon = s.ready = s.up = 0; s.aim = false; } s.hp = hp; s.dead = false; begin(s, ID.downed_get_up); }
// getting up after being helped. From UP_KNEE on, one knee and one foot under him, he may break it off and go
export const getsUp = (s) => s.act === ID.downed_get_up; const UP = clipOf(ID.downed_get_up), UP_KNEE = Math.round(UP.marks.knee_down / UP.rate * TICK_RATE);
export function flinch(s, part, arm) { s.hit = part === 'head' ? 1 : arm > 0 ? 3 : arm < 0 ? 4 : 2; s.hitN = (s.hitN + 1) & 255; }
function jump(s) { if (s.act && !clipOf(s.act).soft) { s.vy = MOVE.jump; s.grounded = false; } else { begin(s, ID.jump_start); s.actT = 12; } }   // (the clip's first 0.2 s, the wind-up, is skipped)
// Into the car at hand: by the driver's door if it stands, else with a hop (car.js). Asked for a little too early, it goes on
// trying for GRAB ticks (`grab`), so a car that comes past can be caught
const GRAB = 45;
function board(map, s) {
  const to = (s.grounded || s.swim === sea.FLOATS) && !s.dead && !s.prone && !isDown(s) && !getsUp(s) && map.cars && !clipOf(s.act)?.travel ? seatFor(map, s) : null; if (!to) return false; const door = atDoor(map, s, to), { x, y, z } = s;
  Object.assign(s, { weapon: 0, next: 0, launched: false, knockback: 0, act: 0, actT: 0, up: 0, ready: 0, cool: 0, heat: 0, eye: EYE.stand, side: EYE.hip, ox: 0, oz: 0, grab: 0, flare: 0, swim: 0, swimT: 0 }); sit(map, s, to); if (map.cars[to.car - 1].kind) return true; if (door) begin(s, ID.vehicle_enter_driver); else { Object.assign(s, { x, y, z }); hop(map, s); } ride(map, s); return true;
}
function command(map, s, cmd, shot, input) {
  const hooks = cmd === CMD.HOOK; if (hooks) cmd = CMD.USE;   // (as USE, and the grappling hook if there is nothing else: whoever asks has its clips)
  if (cmd === CMD.USE) {   // (shot down: only someone else can help)
    if (isDown(s)) { if (s.hp > 0) revive(map, s, s.hp); return; } if (s.grounded && toHelp(map, s)) return; const gun = !s.next && !busy(s) && gunBy(map, s); if (gun) { Object.assign(s, { man: gun, act: 0, actT: 0, up: 0, heat: 0, cool: Math.max(s.cool, 12), crouch: false, prone: false, aim: false, grab: 0, vx: 0, vz: 0 }); map.guns[gun - 1].who = s.id; return; } if (board(map, s)) return; const at = s.grounded && !busy(s) && switchAt(map, s); if (at) { map.flick?.(at.h, s); return; } const up = hooks && hookFor(map, s); if (up) { s.next = 0; if (s.weapon) putAway(s); return hook.begin(s, up); } if (map.cars?.length) s.grab = GRAB; return;   // (flick: only the server has it)
  }
  if (cmd >= 1 && cmd <= CLIPS.length) { s.prone = false; return play(map, s, cmd); }
  if (isDown(s)) { if (cmd === CMD.RELOAD && armed(s)) loadLow(s); return; }
  if (cmd === CMD.DOWN) { s.next = 0; s.crouch = s.prone = false; return begin(s, ID.downed); }
  if (cmd === CMD.DROP_PACK) {
    if (s.hp > 0 && !s.dead && s.packs > 0 && !s.aid && !s.flare && s.grounded && !s.air && !busy(s) && !s.next) toss(s);
    return;
  }
  if (cmd === CMD.GADGET && gadgetOf(s) === 1) { const at = !s.wait && !s.aid && s.grounded && !busy(s) && sentryOf(map, s); if (at) { s.wait = sentryWait(); shot?.(at, s); } return; }
  if (s.prone) { if (cmd === CMD.RELOAD && !s.act) reload(s); else if ((cmd === CMD.GRENADE && s.nades > 0) || (cmd === CMD.SMOKE && s.smokes > 0)) { if (oneHand(s) && !s.next && (!s.act || reloading(s))) { s.lob = cmd === CMD.SMOKE ? 1 : 0; begin(s, s.lob ? ID.smoke_throw_prone : ID.grenade_throw_prone); } } else if (cmd === CMD.LIGHT || cmd === CMD.MEDIUM || cmd === CMD.HEAVY) take(s, cmd - CMD.HANDS); return; }   // (for all else he gets up first: controls.js)
  if (cmd >= CMD.HANDS && cmd <= CMD.RECON) return take(s, cmd - CMD.HANDS); if (cmd === CMD.GADGET) return take(s, CHARGE);
  if (cmd > CMD.CALL && cmd < CMD.CALL + CALLS.length) { if (!s.flare) s.call = cmd - CMD.CALL; return; } if (s.flare) return;
  if (!s.grounded || (busy(s) && !((cmd === CMD.GRENADE || cmd === CMD.SMOKE) && (reloading(s) || stowing(s))))) return;
  if (cmd === CMD.SMASH) { const v = map.houses && jumps(s) && nextWindow(map, s, wayOf(s, input) ?? s.yaw); if (v?.id === IN) through(map, s, v, true); return; }
  if (cmd === CMD.RELOAD) reload(s);
  else if (cmd === CMD.GRENADE && s.nades > 0) grenade(s, false);
  else if (cmd === CMD.SMOKE && s.smokes > 0) grenade(s, true);
}
function play(map, s, id) {   // the test panel: any clip, with whatever it needs put in place first
  const c = CLIPS[id - 1]; if (c.car) return;
  if (c.add) { s.hit = HITS.indexOf(id) + 1; s.hitN = (s.hitN + 1) & 255; return; }
  if (!s.grounded) return;
  s.next = 0;
  s.weapon = c.slot && !draws(id) ? c.slot : id === ID.vault_medium ? 1 : 0;   // (that vault is made with the rifle in hand)
  if (id === ID.jump_start) { begin(s, 0); jump(s); s.actT = 0; } else if (c.travel) beginTravel(map, s, id, s.x, s.z, s.yaw); else begin(s, id);
}
// Shot down and sitting up: the pistol comes out as he fires or aims, and goes away again when he has let it be. What he held
// before waits in `next`. He points it to either side as far as his arm goes, and shuffles round after it, but not while someone
// kneels beside him. Loading and drawing take as long as their clips (DOWNED in clips.js). Gives whether the pistol points where he looks
const tended = (map, s) => !!map.people && map.people().some((o) => o.id !== s.id && (o.act === ID.revive_other_enter || o.act === ID.revive_other_loop) && Math.hypot(o.x - s.x, o.z - s.z) < 1.4);
function loadLow(s) { if (s.cool || s.mag2 >= GUNS[2].mag || !s.spare2) return; fill(s, 2); s.cool = LOADS; s.pull = 0; }
function lastStand(map, s, trigger, sights) {
  if (!sits(s) || !s.grounded) return false;
  if ((trigger || sights) && s.mag2 + s.spare2 > 0) { s.ready = KEEPS; if (s.weapon !== 2) { s.weapon = 2; s.cool = DRAWS; s.pull = 0; } } else if (!s.ready) s.weapon = 0;
  if (s.weapon !== 2) return false; if (s.pull && !s.mag2) loadLow(s);
  const off = wrapAngle(s.aimYaw - s.yaw), far = Math.abs(off) - SWING * 0.5; if (far > 0 && !tended(map, s)) s.yaw = wrapAngle(s.yaw + Math.sign(off) * Math.min(far, SCOOT));
  return s.cool <= UP_AT && Math.abs(off) < SWING;
}
function finish(map, s, c) {
  const id = s.act, slot = drawing(s); begin(s, 0);
  if (c.turn) s.yaw = wrapAngle(s.yaw + c.turn * Math.PI / 180);
  else if (c.travel) { s.vy = 0; s.y = groundAt(map, s.x, s.z, s.y + 0.3); rearm(s); }
  else if (draws(id)) { s.weapon = slot; s.next = 0; }
  else if (id === LOW_STOW) { s.weapon = s.next; s.next = 0; }
  else if (putsBack(id)) emptied(s);
  else if (AFTER[id] && gunOf(s)) onward(s, id);
  else if (throws(id) || tosses(id)) rearm(s);
  else if (id === ID.prone_to_crouch && s.prone) { s.prone = false; s.crouch = true; }
  else if (id === ID.downed_recover) begin(s, ID.downed_wave);
  else if (id === ID.revive_other_enter) begin(s, s.aid ? ID.revive_other_loop : ID.revive_other_exit);   // (nobody there: the test panel)
  else if (id === ID.revive_other_exit) rearm(s);
}

// ---- helping someone up ----
// Held down, USE takes him to a free place beside the other's hips while his weapon goes away, and down on one knee there.
// `aid`: ticks since he began (0: he isn't). Until he gets up, (ex, ez) is the place, (ox, oz) the hips he faces and `next`
// the weapon to come back to. How long it takes, and that it counts, is the server's (combat.js): these are only the moves.
// map.people() gives everyone as the snapshot tells them, on both ends: [{ id, team, x, y, z, yaw, act, down }]
const BESIDE = 0.7, ROOM = 0.9, LATE = Math.round(1.5 * TICK_RATE), KNEE = Math.round(CLIPS[ID.revive_other_enter - 1].marks.knee_down * TICK_RATE), UP_BY = 0.5;
const near64 = (v) => Math.round(v * 64) / 64, nearTurn = (a) => Math.round(a / Math.PI * 32768) * Math.PI / 32768;
export const person = (id, team, s, down) => ({ id, team, x: near64(s.x), y: near64(s.y), z: near64(s.z), yaw: nearTurn(s.yaw), act: s.act, down, prone: !!s.prone });
export function hipsOf(q) { const k = q.act === ID.downed ? LIE : 0; return [q.x + Math.sin(q.yaw) * k, q.z + Math.cos(q.yaw) * k]; }
// the nearest one down within reach whom he may help
export function toHelp(map, s) {
  let best = null, d = REACH; for (const q of map.people?.() || []) { if (!q.down || q.id === s.id || (s.team && q.team !== s.team) || Math.abs(q.y - s.y) > 1.5) continue; const l = toFallen(q, s.x, s.z); if (l < d) { d = l; best = q; } } return best;
}
// Where to kneel: beside the hips, on the side that is nearest, rather the left; or a little up or down the body, if something
// is in the way there. No room at all: where he stands.
function beside(map, s, q) {
  const [hx, hz] = hipsOf(q), fx = Math.sin(q.yaw), fz = Math.cos(q.yaw), own = q.act === ID.downed ? -1 : 1, others = map.people().filter((o) => o.id !== s.id && !o.down && (o.act === ID.revive_other_enter || o.act === ID.revive_other_loop)); let best = [s.x, s.z], least = Infinity;
  for (const side of [1, -1]) for (const along of [0, 0.35, -0.35, 0.7, -0.7]) {
    const x = hx + fz * BESIDE * side + fx * along, z = hz - fx * BESIDE * side + fz * along, cost = Math.hypot(x - s.x, z - s.z) + Math.abs(along) * 1.5 + (side === own ? 0 : 0.25); if (cost >= least) continue;
    const g = groundAt(map, x, z, q.y + 0.3), w = waterAt(map, x, z), [cx, cz] = collide(map, { y: g }, x, z, MOVE.tall);
    if (Math.abs(cx - x) + Math.abs(cz - z) > 0.02 || Math.abs(g - q.y) > 0.5 || (w !== null && w - g > 0.6) || others.some((o) => Math.hypot(o.x - x, o.z - z) < 0.6) || meet(map, s.x, s.y + 0.7, s.z, x, g + 0.7, z)) continue; least = cost; best = [x, z];
  }
  return best;
}
// begins, goes on or lets go. Returns what the rest of the step is to take for the keys
function helping(map, s, input) {
  const held = !!(input.buttons & BTN.USE);
  if (!s.aid) {
    const c = clipOf(s.act); if (!held || !s.grounded || s.prone || s.hp <= 0 || s.flare || (c && !c.soft && !c.upper) || throws(s.act) || tosses(s.act)) return input; const q = toHelp(map, s); if (!q) return input;
    [s.ex, s.ez] = beside(map, s, q); [s.ox, s.oz] = hipsOf(q); s.aid = 1; s.crouch = s.aim = false; s.ready = 0;
    if (stowing(s)) { if (s.next <= THROW) s.next = THROW + (s.next || s.weapon); } else { s.next = kept(s) || (s.weapon && THROW + s.weapon); if (s.weapon) putAway(s); else begin(s, 0); }
  } else if (!held || !map.people?.().some((q) => { if (!q.down) return false; const [x, z] = hipsOf(q); return Math.hypot(x - s.ox, z - s.oz) < 0.8; })) { letGo(s); return input; }
  s.aid = Math.min(255, s.aid + 1); const still = { ...input, mx: 0, mz: 0, buttons: 0, cmd: 0 }, dx = s.ex - s.x, dz = s.ez - s.z, d = Math.hypot(dx, dz);
  if (s.act === ID.revive_other_enter || s.act === ID.revive_other_loop) { if (d < 0.15) { s.x += dx * 0.15; s.z += dz * 0.15; } return still; }
  if (d < 0.07 || s.aid > LATE || (s.aid > 25 && Math.hypot(s.vx, s.vz) < 0.12)) { if (!s.act || s.aid > LATE + 30) begin(s, ID.revive_other_enter); return still; }   // (there, or something is in the way: then from here)
  const v = Math.min(MOVE.hip, 0.3 + d * 6) / MOVE.run, x = dx / d * v, z = dz / d * v, sy = Math.sin(input.yaw), cy = Math.cos(input.yaw); return { ...still, mx: sy * z - cy * x, mz: cy * z + sy * x };
}
// he whom he helped is getting up: half a step back, so that hand and boot don't meet his boots
function giveRoom(map, s) {
  const dx = s.x - s.ox, dz = s.z - s.oz, d = Math.hypot(dx, dz); if (d < 0.3 || d >= ROOM || !map.people?.().some((q) => q.act === ID.downed_get_up && Math.hypot(q.x - s.ox, q.z - s.oz) < 0.5)) return;
  const k = Math.min(0.012, ROOM - d) / d; [s.x, s.z] = collide(map, s, s.x + dx * k, s.z + dz * k, MOVE.tall);
}
// up again, from however far down he was, and the weapon back in his hands
function letGo(s) {
  s.aid = 0; const T = ticksOf(ID.revive_other_exit);
  if (s.act === ID.revive_other_loop) begin(s, ID.revive_other_exit);
  else if (s.act === ID.revive_other_enter) { const k = Math.min(1, s.actT / KNEE); if (k < 0.2) { begin(s, 0); rearm(s); } else { begin(s, ID.revive_other_exit); s.actT = Math.round((1 - k) * 0.8 * T); } }
  else if (stowing(s)) { if (s.next > THROW) s.next -= THROW; } else rearm(s);
}

function besideWall(map, s, side) { const w = side + 0.3, h = houseHit(map, s.x, s.y + s.eye, s.z, -Math.cos(s.aimYaw) * w, 0, Math.sin(s.aimYaw) * w); return h ? Math.max(0, h.t * w - 0.3) : side; }
// ---- a tick ----
// shot(bullet, soldier): called when this tick fires one
// In a car: the driver's input drives it, everyone else goes along
// In a helicopter: the pilot flies it and fires its rockets, the gunner has the gun under its nose. Rounds of the gun don't run
// out, but it gets hot; the rockets come back all at once a while after the last of them (heli.js)
function crew(map, s, input, shot) {
  const c = map.cars[s.ride - 1], fire = !!(input.buttons & BTN.FIRE); s.buttons = input.buttons; s.act = s.actT = 0; s.aimYaw = input.yaw; s.aimPitch = input.pitch; if (s.cool) s.cool--; const gun = gunOf(s); if (!fire || s.up || c.doom) s.heat = Math.max(0, s.heat - gun.cools);
  if (input.cmd === CMD.USE && leave(map, s)) return settle(s); if (input.cmd >= CMD.NEXT_SEAT && input.cmd <= CMD.SEAT + 4) { change(map, s, input.cmd - CMD.SEAT); ride(map, s); return settle(s); }
  if (!s.seat) { drive(map, c, { mx: input.mx, mz: input.mz, up: (input.buttons & BTN.JUMP ? 1 : 0) - (input.buttons & BTN.CROUCH ? 1 : 0), yaw: input.yaw, pitch: input.pitch }); c.idle = 0; }
  else { const a = gunAim(c, input.yaw, input.pitch); s.aimYaw = a.yaw; s.aimPitch = a.pitch; c.gy = a.gy; c.gp = a.gp; } ride(map, s);
  if (fire && !s.cool && !c.doom && c.hp > 0 && (s.weapon === PODS ? c.pods > 0 : s.weapon === NOSE && !s.up)) {
    s.cool = gun.every; s.shots = (s.shots + 1) & 65535; if (s.weapon === PODS) { c.pods--; if (!c.pods) c.load = HELI.reload; } s.heat = Math.min(HOT, s.heat + (gun.warms || 0)); const b = shot && bulletOf(map, s, s.shots, true); if (b) shot(b, s);
  } if (s.heat >= HOT) s.up = 1; else if (s.heat < 25) s.up = 0; settle(s);   // (too hot: it stops until it has cooled down. Whole numbers, as they travel)
}
// In a tank or an attack boat: the driver drives, and aims and fires the main gun too while nobody sits as its gunner; the commander has the
// machine gun in the hatch, which gets hot. The reload belongs to the tank, so changing seats doesn't shorten it
function tankers(map, s, input, shot) {
  const c = map.cars[s.ride - 1], fire = !!(input.buttons & BTN.FIRE); s.buttons = input.buttons; s.act = s.actT = 0; s.aimYaw = input.yaw; s.aimPitch = input.pitch; if (s.cool) s.cool--; const gun = gunOf(s), top = s.seat === 2, boat = c.kind === BOAT; if (!fire || s.up) s.heat = Math.max(0, s.heat - gun.cools);
  if (input.cmd === CMD.USE && leave(map, s)) return settle(s); if (input.cmd >= CMD.NEXT_SEAT && input.cmd <= CMD.SEAT + 4) { change(map, s, input.cmd - CMD.SEAT); ride(map, s); return settle(s); }
  if (!s.seat) { drive(map, c, { mx: input.mx, mz: input.mz, hand: !!(input.buttons & BTN.JUMP) }); c.idle = 0; }
  const has = !top && mans(c, s); if (has) (boat ? layTwin : layGun)(c, s, input.yaw, input.pitch); else { s.oz = 0; if (top) [s.aimYaw, s.aimPitch] = (boat ? roofAim : hatchAim)(c, input.yaw, input.pitch); } ride(map, s);
  if (fire && !s.cool && c.hp > 0 && (top ? !s.up : has && !(boat && s.up))) {
    s.cool = gun.every; s.shots = (s.shots + 1) & 65535; if (has && !boat) c.load = TANK.reload; s.heat = Math.min(HOT, s.heat + (gun.warms || 0)); const b = shot && bulletOf(map, s, s.shots, true); if (has) (boat ? nudge : kick)(c); if (b) shot(b, s);
  } if (s.heat >= HOT) s.up = 1; else if (s.heat < 25) s.up = 0; settle(s);
}
// In the amphibious transport: the driver drives it and works its ramp, one has the machine gun on the roof, and the others sit in the well
function waders(map, s, input, shot) {
  const c = map.cars[s.ride - 1], fire = !!(input.buttons & BTN.FIRE); s.buttons = input.buttons; s.act = s.actT = 0; s.aimYaw = input.yaw; s.aimPitch = input.pitch; if (s.cool) s.cool--; const gun = gunOf(s); if (gun && (!fire || s.up)) s.heat = Math.max(0, s.heat - gun.cools);
  if (input.cmd === CMD.USE && leave(map, s)) return settle(s); if (input.cmd >= CMD.NEXT_SEAT && input.cmd <= CMD.SEAT + 4) { change(map, s, input.cmd - CMD.SEAT); ride(map, s); return settle(s); }
  if (!s.seat) { drive(map, c, { mx: input.mx, mz: input.mz, hand: !!(input.buttons & BTN.JUMP), ramp: input.cmd === CMD.GADGET }); c.horn = fire; c.idle = 0; } else if (gun) [s.aimYaw, s.aimPitch] = roofAim(c, input.yaw, input.pitch); ride(map, s); if (!gun) return settle(s);
  if (fire && !s.cool && !s.up && c.hp > 0) { s.cool = gun.every; s.shots = (s.shots + 1) & 65535; s.heat = Math.min(HOT, s.heat + (gun.warms || 0)); const b = shot && bulletOf(map, s, s.shots, true); if (b) shot(b, s); } if (s.heat >= HOT) s.up = 1; else if (s.heat < 25) s.up = 0; settle(s);
}
// In the transport helicopter: the pilot flies it and works its ramp, the gunners have their guns in the windows, and whoever is in
// the hold walks about. All of these but the pilot open and shut its side doors, and the ramp too. For those input.yaw is against the helicopter's nose (main.js sends it so): however it turns, both ends
// move him alike
const slides = (c) => { if (!c.hung) { c.sides = c.sides ? 0 : 1; c.late = 0; } };   // (not while somebody hangs outside)
function lifted(map, s, input, shot) {
  if (s.hang > 0) return roping(map, s, input, shot);
  const c = map.cars[s.ride - 1], fire = !!(input.buttons & BTN.FIRE), was = s.seat, h = heading(c); s.buttons = input.buttons; s.act = s.actT = 0; s.aimYaw = wrapAngle(input.yaw + (was >= HELD ? h : 0)); s.aimPitch = input.pitch; if (s.cool) s.cool--; const gun = gunOf(s); if (gun && (!fire || s.up || c.doom)) s.heat = Math.max(0, s.heat - gun.cools);
  if (input.cmd === CMD.USE) {
    if (was < HELD) { if (leave(map, s)) return settle(s); } else { const to = atHand(c, s, clear(map, c)); if (to === 'rope') takeRope(c, s); else if (to === 'ramp') c.open = c.open ? 0 : 1; else if (to === 'doors') slides(c); else if (to !== null) change(map, s, to); }
  } else if (input.cmd >= CMD.NEXT_SEAT && input.cmd <= CMD.SEAT + 4) change(map, s, input.cmd - CMD.SEAT); else if (input.cmd === CMD.GADGET) c.open = c.open ? 0 : 1; else if (input.cmd === CMD.DOORS && was) slides(c);
  if (s.seat !== was) { ride(map, s); return settle(s); }
  if (!was) { drive(map, c, { mx: input.mx, mz: input.mz, up: (input.buttons & BTN.JUMP ? 1 : 0) - (input.buttons & BTN.CROUCH ? 1 : 0), yaw: input.yaw, pitch: input.pitch }); c.idle = 0; }
  else if (was >= HELD) { if (walk(map, c, s, input, input.yaw)) { ride(map, s); leave(map, s); return settle(s); } }
  else [s.aimYaw, s.aimPitch] = doorAim(c, was, input.yaw, input.pitch);
  ride(map, s); if (!gun) return settle(s);
  if (fire && !s.cool && !s.up && !c.doom && c.hp > 0) { s.cool = gun.every; s.shots = (s.shots + 1) & 65535; s.heat = Math.min(HOT, s.heat + (gun.warms || 0)); const b = shot && bulletOf(map, s, s.shots, true); if (b) shot(b, s); } if (s.heat >= HOT) s.up = 1; else if (s.heat < 25) s.up = 0; settle(s);
}
// On a rope: both hands are on it as he hooks on and slides. Hanging still where it ends in the air he has his gun, as on his feet: he can
// aim, fire, reload and change between long gun and pistol
function roping(map, s, input, shot) {
  const c = map.cars[s.ride - 1], pressed = input.buttons & ~s.buttons, trigger = !!(input.buttons & BTN.FIRE), sights = !!(input.buttons & BTN.AIM); s.buttons = input.buttons; s.aimYaw = wrapAngle(input.yaw + heading(c)); s.aimPitch = input.pitch; s.ex = wrapAngle(s.ex + clamp(wrapAngle((dangles(s) ? input.yaw : -Math.sign(s.ox) * Math.PI / 2) - s.ex), -0.12, 0.12));   // (his face to the helicopter on the way down)
 
  if (s.cool) s.cool--; s.heat = Math.max(0, s.heat - COOLING); if (slide(map, c, s, !!(pressed & BTN.JUMP) || input.cmd === CMD.USE)) { leave(map, s); return settle(s); }
  ride(map, s); s.eye += (EYE.stand - s.eye) * 0.14; if (!dangles(s)) { s.act = s.actT = s.weapon = s.next = s.up = s.pull = s.ready = 0; s.side += (EYE.hip - s.side) * 0.17; return settle(s); }
  s.pull = pressed & BTN.FIRE ? 20 : s.pull && s.pull - 1; s.ready = trigger ? READY : Math.max(0, s.ready - 1); if (s.pull && shells(s.act)) { s.pull = 20; s.ready = READY; }
  if (input.cmd === CMD.RELOAD) { if (!busy(s)) reload(s); } else if (input.cmd === CMD.HANDS + 1 || input.cmd === CMD.HANDS + 2) take(s, input.cmd - CMD.HANDS); else if (!s.weapon && !s.act && (trigger || sights)) take(s, 1);
  const k = clipOf(s.act); if (k) { s.actT += swaps(s.act) ? (changingGun(s) ? GUN_SWAP : QUICK) : 1; const rate = rateOf(s); if (reloading(s) && gunOf(s) && s.actT === Math.round(loadedAt(k) / rate * TICK_RATE)) fill(s, s.weapon, shells(s.act) ? 1 : 255); if (s.actT >= Math.round(k.dur / rate * TICK_RATE)) finish(map, s, k); }
  s.aim = (sights || s.ready > 0) && AIM[s.weapon] > 0 && !busy(s); s.up = s.aim ? Math.min(60, s.up + 1) : 0; const w = (s.aim && sights ? EYE.aim : EYE.hip); s.side += ((map.houses ? besideWall(map, s, w) : w) - s.side) * 0.17; shoot(map, s, shot, trigger, sights); settle(s);
}
function riding(map, s, input, shot) {
  const kind = map.cars[s.ride - 1].kind; if (kind) return (kind === 2 || kind === BOAT ? tankers : kind === LIFT ? lifted : kind === AMPHIB ? waders : crew)(map, s, input, shot);
  const c = map.cars[s.ride - 1]; s.buttons = input.buttons; s.aimYaw = input.yaw; s.aimPitch = input.pitch;
  // getting in and out at the driver's door takes a while; at speed, or anywhere else, he is out at once
  const hops = hopping(s); if (s.act) { s.actT += QUICK; if (slips(map, s)) { leave(map, s, true); return settle(s); } if (hops && s.actT >= HOP.end) { begin(s, 0); s.ox = s.oz = 0; } else if (s.actT >= ticksOf(s.act)) { if (s.act === ID.vehicle_exit_driver) { leave(map, s, true); return settle(s); } begin(s, 0); } }
  else if (input.cmd === CMD.USE && canStep(map, s)) begin(s, ID.vehicle_exit_driver);
  else if (input.cmd === CMD.USE && leave(map, s, false, Math.hypot(c.vx, c.vz) >= 8)) return settle(s);
  if (!s.act && input.cmd >= CMD.NEXT_SEAT && input.cmd <= CMD.SEAT + 4) change(map, s, input.cmd - CMD.SEAT);
  const ready = !s.act || (s.act === ID.vehicle_enter_driver && s.actT > (hops ? HOP.wheel : clipOf(s.act).marks.door_latch * TICK_RATE));   // (off he goes as soon as the door is shut)
  if (s.seat === 0) { drive(map, c, ready ? { mx: input.mx, mz: input.mz, hand: !!(input.buttons & BTN.JUMP) } : { mx: 0, mz: 0, hand: !hops || Math.abs(speedOf(c)) < 1 }); c.horn = ready && !!(input.buttons & BTN.FIRE); c.idle = 0; }
  // in the ring on the roof: the machine gun, which gets hot. It turns as fast as he does
  if (s.seat === ROOF_SEAT && !s.act) {
    const gun = gunOf(s), fire = !!(input.buttons & BTN.FIRE); if (s.cool) s.cool--; if (!fire || s.up) s.heat = Math.max(0, s.heat - gun.cools); [s.aimYaw, s.aimPitch] = roofAim(c, input.yaw, input.pitch); ride(map, s);
    if (fire && !s.cool && !s.up && c.hp > 0) { s.cool = gun.every; s.shots = (s.shots + 1) & 65535; s.heat = Math.min(HOT, s.heat + (gun.warms || 0)); const b = shot && bulletOf(map, s, s.shots, true); if (b) shot(b, s); } if (s.heat >= HOT) s.up = 1; else if (s.heat < 25) s.up = 0; return settle(s);
  }
  ride(map, s); settle(s);
}
// At a gun of the base: he stands where he took it, and it points where he looks, as far as it turns
function manning(map, s, input, shot) {
  const g = map.guns[s.man - 1], G = GUNS[BASE_GUNS[g.kind].gun], fire = !!(input.buttons & BTN.FIRE); s.buttons = input.buttons; [s.aimYaw, s.aimPitch] = limit(g, input.yaw, input.pitch); s.yaw = s.aimYaw; s.vx = s.vz = 0; if (s.cool) s.cool--; if (!fire || s.up) s.heat = Math.max(0, s.heat - G.cools);
  if (input.cmd === CMD.USE) { Object.assign(s, { man: 0, up: 0, heat: 0 }); if (g.who === s.id) g.who = 0; return settle(s); }
  if (fire && !s.cool && !s.up) { s.cool = G.every; s.heat = Math.min(HOT, s.heat + (G.warms || 0)); if (shot) { const b = gunBullet(g, input.seq & 65535, s.aimYaw, s.aimPitch); b.base = s.man; shot(b, s); } } if (s.heat >= HOT) s.up = 1; else if (s.heat < 25) s.up = 0; settle(s);
}
// Where his hook would hold now, or null (also what the marker on the screen asks)
export const hookFor = (map, s) => ((s.swim ? s.swim === sea.FLOATS && hook.ready(s) && s.hp > 0 && !s.dead : hook.ready(s) && s.grounded && !s.aid && !s.man && !s.flare && !s.next && !s.aim && !s.dead && !busy(s) && !isDown(s)) ? hook.hookAt(map, s, groundAt, houseHit, blockedAt) : null);
const blockedAt = (map, s, x, z) => { const [a, b] = collide(map, s, x, z, MOVE.tall); return Math.abs(a - x) + Math.abs(b - z) > 0.02; };
// In deep water: what he had in his hands is on his back, and comes out again on land
export function intoWater(s) { const k = kept(s) || (s.weapon ? THROW + (s.weapon <= 3 ? s.weapon : 1) : 0); s.weapon = 0; s.next = k; sea.begin(s); settle(s); }
function swimming(map, s, input) {
  const pressed = input.buttons & ~s.buttons, b = input.buttons; s.buttons = b; s.aimYaw = input.yaw; s.aimPitch = input.pitch; s.eye += ((s.swim === sea.UNDER || s.swim === sea.DIVES ? EYE.under : EYE.swims) - s.eye) * 0.08; s.side += (EYE.hip - s.side) * 0.17;
  if ((input.cmd === CMD.USE || input.cmd === CMD.HOOK) && s.hp > 0 && board(map, s)) return settle(s); if (input.cmd === CMD.HOOK) { const at = hookFor(map, s); if (at) { hook.begin(s, at); return settle(s); } }   // (up onto a ship: he swims to the rope, and hangs on it from the water)
  const l = Math.max(1, Math.hypot(input.mx, input.mz));
  sea.swim(map, s, { mx: input.mx / l, mz: input.mz / l, down: !!(b & BTN.CROUCH), pressed: !!(pressed & BTN.CROUCH), jump: !!(b & BTN.JUMP), fast: !!(b & BTN.SPRINT), slow: !!(b & BTN.WALK), yaw: input.yaw, pitch: input.pitch }, groundAt, collide, map.half); settle(s);
}
// On the hook: he shoots it, walks to the wall, clips on, and is on the rope (grapple.js). Hanging still he has his pistol
function grappling(map, s, input, shot) {
  const pressed = input.buttons & ~s.buttons, trigger = !!(input.buttons & BTN.FIRE), sights = !!(input.buttons & BTN.AIM), off = !!(pressed & BTN.CROUCH), use = input.cmd === CMD.USE || input.cmd === CMD.HOOK; s.buttons = input.buttons; s.aimYaw = input.yaw; s.aimPitch = input.pitch; s.vx = s.vz = 0; s.aim = false;
  const h = hook.houseOf(map, s), o = h && hook.openings(h).find((q) => q.n === s.grapB); if (s.hp <= 0 || s.dead || isDown(s) || !o || !hook.firm(h, o, s.ex, s.ez)) return hook.drop(s);
  if (s.cool) s.cool--; s.heat = Math.max(0, s.heat - COOLING); s.eye += (((waterAt(map, s.x, s.z) ?? -1e9) > s.y + 0.5 ? EYE.swims : EYE.stand) - s.eye) * 0.14; s.crouch = false; hook.turnTo(s, o.yaw);
  const k = clipOf(s.act); if (k) { s.actT += swaps(s.act) ? (s.grap === hook.HANGS && !stowing(s) ? 1 : QUICK) : 1; const rate = rateOf(s); if (reloading(s) && gunOf(s) && s.actT === Math.round(loadedAt(k) / rate * TICK_RATE)) fill(s, s.weapon); if (s.actT >= Math.round(k.dur / rate * TICK_RATE)) finish(map, s, k); }
  const w = sights && s.weapon ? EYE.aim : EYE.hip; s.side += (besideWall(map, s, w) - s.side) * 0.17;
  if (s.grap < hook.HANGS) {
    if (s.act) return; s.grapT++; if (off || (use && s.grapT < hook.T.fires)) return hook.drop(s);
    const [fx, fz] = [s.ex + o.ox * (hook.WALL - o.out), s.ez + o.oz * (hook.WALL - o.out)];
    if (s.grap === hook.SHOOTS) { if (s.grapT >= hook.T.off) { s.grap = hook.WALKS; s.grapT = 0; } return; }
    if (s.grap === hook.WALKS) {
      const dx = fx - s.x, dz = fz - s.z, l = Math.hypot(dx, dz), d = Math.min(l, hook.PACE * (s.swim ? 0.5 : 1) * DT); if (l < 0.02) { s.x = fx; s.z = fz; s.grap = hook.STARTS; s.grapT = 0; return; }
      const [x, z] = collide(map, s, s.x + dx / l * d, s.z + dz / l * d, MOVE.tall); if (s.grapT > 300 || Math.hypot(x - s.x, z - s.z) < d * 0.2) return hook.drop(s); s.vx = (x - s.x) / DT; s.vz = (z - s.z) / DT; s.x = x; s.z = z; if (!s.swim) s.y = groundAt(map, x, z, s.y); return;
    }
    if (s.grapT >= hook.T.start) Object.assign(s, { grap: hook.HANGS, grapT: 0, ox: s.ey - s.y, oz: 0, turn: 0, grounded: false, swim: 0, swimT: 0 }); return;
  }
  const up = Math.abs(input.mz) > 0.3 ? clamp(input.mz, -1, 1) : 0, side = Math.abs(input.mx) > 0.3 ? -clamp(input.mx, -1, 1) : 0, hangs = s.grap === hook.HANGS;
  if (hangs) {
    s.pull = pressed & BTN.FIRE ? 20 : s.pull && s.pull - 1; s.ready = trigger ? READY : Math.max(0, s.ready - 1);
    if (!s.act) { if (!s.weapon && (trigger || sights)) takeOut(s, 2); else if (s.weapon && (up || side || use) && !trigger && !sights) { s.next = 0; putAway(s); } else if (input.cmd === CMD.RELOAD && s.weapon) reload(s); }
    s.aim = (sights || s.ready > 0) && s.weapon === 2 && !busy(s); s.up = s.aim ? Math.min(60, s.up + 1) : 0;
  }
  if (!hook.swing(map, s, { up, side, go: use, off }, !!s.weapon || !!s.act, groundAt)) { const down = s.grap === hook.WALKS, inside = s.grap === hook.ENTERS && !off; hook.drop(s); if (down || inside) { s.grounded = true; s.y = groundAt(map, s.x, s.z, s.y + 0.3); s.vx = s.vz = 0; } if (down && !s.weapon) s.next = THROW + 1; return; }
  if (hangs && s.aim) shoot(map, s, shot, trigger, sights);
}
export function step(map, s, input, shot) {
  if (s.grapC) s.grapC--;
  if (s.grap) { if (s.ride || s.air) hook.drop(s); else { grappling(map, s, input, shot); return settle(s); } }
  if (s.wait || s.packs < HAS) more(s, classOf(s).tool);
  if (s.man) { if (map.guns?.[s.man - 1]?.hp > 0 && s.hp > 0 && !s.dead && !s.ride && !s.air) return manning(map, s, input, shot); s.man = s.up = 0; s.heat = 0; }
  if (s.air) { s.aid = 0; return sky(map, s, input); }
  if (s.ride) { if (map.cars?.[s.ride - 1]) return riding(map, s, input, shot); s.ride = 0; } s.hold = false; if (s.swim) return swimming(map, s, input); if (s.lung) s.lung = Math.max(0, s.lung - sea.GASP); s.hang = 0; if (clipOf(s.act)?.car) begin(s, 0);
  if (map.cars?.length && s.hp > 0 && !s.dead && !s.prone && !s.aid && !isDown(s) && !getsUp(s) && !clipOf(s.act)?.travel && upRamp(map, s)) { Object.assign(s, { next: 0, act: 0, actT: 0, ready: 0, eye: EYE.stand, side: EYE.hip, grab: 0, flare: 0, crouch: false, aim: false, buttons: input.buttons }); return settle(s); }
  const pressed = input.buttons & ~s.buttons; s.buttons = input.buttons; s.aimYaw = input.yaw; s.aimPitch = input.pitch;
  if (s.aid || input.buttons & BTN.USE) input = helping(map, s, input);
  if (input.cmd) command(map, s, input.cmd, shot, input); if (s.grab && !s.ride && !s.aid) { s.grab--; board(map, s); } if (s.ride) return settle(s);
  if (s.cool) s.cool--; s.heat = Math.max(0, s.heat - COOLING); s.pull = pressed & BTN.FIRE ? 20 : s.pull && s.pull - 1; const trigger = !!(input.buttons & BTN.FIRE), sights = !!(input.buttons & BTN.AIM); s.ready = trigger ? READY : input.buttons & BTN.SPRINT ? 0 : Math.max(0, s.ready - 1);
  if (s.pull && shells(s.act)) { s.pull = 20; s.ready = READY; }   // (a shot asked for while he loads shells: as soon as this one is in and the pump is shut)
  s.eye += ((isDown(s) || (getsUp(s) && s.actT < UP_KNEE / 2) ? (armed(s) ? EYE.armed : EYE.down) : s.prone && !(s.act === ID.crouch_to_prone && s.actT < 24) && !(s.act === ID.prone_to_crouch && s.actT > 40) ? eyeOf(map, s) : s.crouch || kneels(s) || (getsUp(s) && s.actT < UP_KNEE) ? EYE.crouch : EYE.stand) - s.eye) * 0.14; let side = s.aim && sights ? EYE.aim : EYE.hip; if (map.cars?.length) { const w = side + 0.3, h = carHit(map, s.x, s.y + s.eye, s.z, -Math.cos(s.aimYaw) * w, 0, Math.sin(s.aimYaw) * w); if (h) side = Math.max(0, h.t * w - 0.3); } if (map.houses) side = besideWall(map, s, side); s.side += (side - s.side) * 0.17;   // (the view keeps out of a car or wall beside him)
  let mx = input.mx, mz = input.mz; const len = Math.hypot(mx, mz); if (len > 1) { mx /= len; mz /= len; }
  const wants = len > 0.1;
  let c = clipOf(s.act);
  if (c?.soft && wants && (s.actT > 3)) { if (c.turn) s.yaw = wrapAngle(s.yaw + c.turn * Math.PI / 180 * Math.min(1, s.actT / ticksOf(s.act))); begin(s, 0); c = null; }
  // the way asked for: forward is where the camera looks, right is that turned -90 degrees
  const sy = Math.sin(input.yaw), cy = Math.cos(input.yaw), dx = sy * mz - cy * mx, dz = cy * mz + sy * mx;

  if (c) {
    const pace = swaps(s.act) ? (changingGun(s) ? GUN_SWAP : QUICK) : throws(s.act) ? QUICK : 1;
    s.actT = s.actT >= 65000 ? 600 : s.actT + pace;
    const rate = rateOf(s), end = Math.round(c.dur / rate * TICK_RATE);
    if (c.travel) {
      const t = Math.min(1, s.actT / end), k = Math.max(0, 1 - s.actT / 18), fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
      s.x = s.ex + fx * c.travel * t + s.ox * k; s.z = s.ez + fz * c.travel * t + s.oz * k; s.grounded = true; s.aim = false; s.up = 0;
      if (goesIn(s.act)) {   // up to the floor's height by the time he is over the sill, then down to where he lands, or off into the air
        const at = crossing(s.act), low = s.vy < -FALLS; s.y = t < at ? s.y + (s.ey - s.y) / Math.max(1, (at - t) * end + 1) : low ? s.ey : s.ey + s.vy * (t - at) / (1 - at);
        if (low && t >= lets(s.act)) { begin(s, 0); s.vy = 0; s.grounded = false; return settle(s); }
      } else {
        const arc = 4 * t * (1 - t);
        s.y = s.ey + s.vy * t + s.vaultLift * arc * arc;
      }
      if (t >= 1) finish(map, s, c);
      return settle(s);
    }
    if (s.act === BREAK) return smashing(map, s);
    if (c.hold) { if (s.actT > end + 90 && !s.dead) { turnOver(map, s); if (s.weapon) { s.next = THROW + s.weapon; s.weapon = 0; } begin(s, ID.downed_recover); } }   // lies there a moment, then sits up and waves for help
    else if (s.act === ID.jump_start && s.actT === Math.round(c.marks.takeoff * TICK_RATE)) { s.vy = MOVE.jump; s.grounded = false; }
    if (reloading(s) && gunOf(s) && s.actT === Math.round(loadedAt(c) / rate * TICK_RATE)) fill(s, s.weapon, shells(s.act) ? 1 : 255); if (tosses(s.act) && s.packs > 0 && s.actT === Math.round(c.marks.pack_release / rate * TICK_RATE)) { const { tool } = classOf(s); s.packs--; if (!s.wait) s.wait = TOOL_WAIT(tool); shot?.(packOf(map, s, tool), s); }
    if (throws(s.act) && s[s.lob === 1 ? 'smokes' : 'nades'] > 0) { const at = Math.round(c.marks.grenade_release * TICK_RATE); if (s.actT >= at && s.actT < at + QUICK) { s[s.lob === 1 ? 'smokes' : 'nades']--; const g = grenadeOf(map, s); if (s.lob === 1) g.smoke = true; shot?.(g, s); } }   // (full once the magazine is in)
    if (counts(s.act) && s.actT === counts(s.act)) { s.pull = 0; if (!sticks(s.act)) { s.cool = 24; s.shots = (s.shots + 1) & 65535; shot?.({ setOff: true }, s); } else if (press(map, s, gadgetOf(s), s.grounded && !s.aid && s.weapon === CHARGE, shot)) s.cool = 12; }
    if (s.act === ID.revive_other_exit && s.actT > end * UP_BY && (wants || trigger || sights)) s.actT = end;   // (in a hurry: off he goes as soon as he is on his feet)
    if (getsUp(s) && s.actT >= UP_KNEE && (wants || trigger || sights)) s.actT = end;
    if (s.act === ID.revive_other_exit) giveRoom(map, s);
    if (s.act && !c.loop && !c.hold && s.actT >= end) finish(map, s, c);
    c = clipOf(s.act);
  }
  if (s.prone) { lying(map, s, input, dx, dz, wants, trigger, sights); settle(s); return shoot(map, s, shot, trigger, sights); }
  const locked = !!c && !c.upper && !c.soft && s.act !== ID.jump_start;
  s.aim = isDown(s) ? lastStand(map, s, trigger, sights) : (s.weapon === RECON ? sights && !s.flare : (sights || s.ready > 0) && AIM[s.weapon] > 0) && s.grounded && !locked && !busy(s);
  s.up = s.aim ? Math.min(60, s.up + 1) : 0;
  if (c?.loop && c.upper && s.aim) { begin(s, 0); c = null; }

  if (s.act === ID.revive_other_loop && !s.aid && wants) { begin(s, ID.revive_other_exit); return settle(s); }   // (the test panel)
  if (s.weapon && !s.act && !s.next && s.grounded && (waterAt(map, s.x, s.z) ?? -1e9) > s.y + 1.2) { s.next = THROW + (s.weapon <= 3 ? s.weapon : 1); putAway(s); }   // (up to his chest in water: on his back, before he swims)
  if (!s.act && s.next > THROW && !s.weapon && !s.aid && s.grounded && !((waterAt(map, s.x, s.z) ?? -1e9) > s.y + 1.1)) { rearm(s); c = clipOf(s.act); }   // (up again: what he had in his hands comes out)
  // crouching and standing up
  const low = (!!(input.buttons & BTN.CROUCH) && !((waterAt(map, s.x, s.z) ?? -1e9) > s.y + 0.85)) || s.act === ID.stick_charge_ground;
  if (s.grounded && !locked && low !== s.crouch && (low || headroom(map, s))) { s.crouch = low; if (!wants && (!s.act || c?.soft)) begin(s, low ? ID.stand_to_crouch : ID.crouch_to_stand); }
  // and on down on the front, with a gun in his hands: as soon as he has sunk into the crouch and there is room
  if (input.buttons & BTN.PRONE && s.crouch && s.eye < 1.25 && s.grounded && !locked && s.weapon >= 1 && s.weapon <= 3 && !s.next && !s.aid && (!s.act || c?.soft)) { const at = roomToLie(map, s); if (at) { s.prone = true; begin(s, ID.crouch_to_prone); s.ex = at.x; s.ez = at.z; s.ey = at.yaw; s.vx = s.vz = 0; s.aim = false; s.up = 0; return settle(s); } }
  // jumping, or vaulting: holding the key on the way to a wall vaults it when it's near enough
  if (s.grounded && !locked && !s.crouch && s.act !== ID.jump_start && (input.buttons & BTN.JUMP)) {
    const dir = wants ? Math.atan2(dx, dz) : s.yaw;
    const w = map.houses && nextWindow(map, s, dir);
    if (w) { through(map, s, w); return settle(s); }
    const v = vaultAhead(map, s, dir);
    if (v && v.dist <= v.entry + 0.35) { beginTravel(map, s, v.id, v.x, v.z, v.yaw); s.vaultLift = v.lift; s.aim = false; return settle(s); }
    if (!v && (pressed & BTN.JUMP)) jump(s);
  }

  // walking
  const water = waterAt(map, s.x, s.z), depth = water === null ? 0 : water - s.y;
  let speed = s.crouch ? MOVE.crouch : (s.aim && sights) || s.flare || (input.buttons & BTN.WALK) ? MOVE.walk : s.aim ? MOVE.hip : input.buttons & BTN.SPRINT ? MOVE.sprint : MOVE.run;
  if ((speed === MOVE.walk || s.crouch) && s.aim && mz < 0.5) speed = MOVE.aside;
  if (s.weapon === 1) speed *= classOf(s).gun.pace ?? 1;
  const treads = s.grounded && slowedByStairs(map, s.x, s.z, dx, dz, s.y); if (treads) speed = Math.min(speed, treads);
  if (depth > 0.25) speed *= 1 - 0.6 * clamp((depth - 0.25) / 0.9, 0, 1);
  if (s.act === ID.stick_charge_wall) speed = Math.min(speed, MOVE.walk);
  if (locked) speed = 0;
  const k = s.grounded ? 0.17 : 0.03, go = wants || s.grounded ? 1 : 0;
  s.vx += (dx * speed - s.vx) * k * go; s.vz += (dz * speed - s.vz) * k * go;
  if (Math.abs(s.vx) < 0.01) s.vx = 0; if (Math.abs(s.vz) < 0.01) s.vz = 0;
  if (s.grounded && (s.vx || s.vz)) {   // too steep: only along the slope or down it (on a floor or a bridge the land under it doesn't matter)
    const e = 0.8, gx = (heightAt(map, s.x + e, s.z) - heightAt(map, s.x - e, s.z)) / (2 * e), gz = (heightAt(map, s.x, s.z + e) - heightAt(map, s.x, s.z - e)) / (2 * e), g = Math.hypot(gx, gz);
    if (g > MOVE.slope && !(map.houses && groundAt(map, s.x, s.z, s.y) > heightAt(map, s.x, s.z) + 0.02)) { const up = (s.vx * gx + s.vz * gz) / g; if (up > 0) { s.vx -= up * gx / g; s.vz -= up * gz / g; } }
  }
  const tall = s.crouch ? MOVE.low : MOVE.tall, H = map.half - MOVE.margin;
  let [x, z] = collide(map, s, s.x + s.vx * DT, s.z + s.vz * DT, tall);
  x = clamp(x, -H, H); z = clamp(z, -H, H);
  const w1 = waterAt(map, x, z), d1 = w1 === null ? 0 : w1 - heightAt(map, x, z);
  if (s.grounded) { s.vx = (x - s.x) / DT; s.vz = (z - s.z) / DT; }
  s.x = x; s.z = z;
  const g = groundAt(map, x, z, s.y);
  if (s.grounded) { if (g < s.y - 0.2) { s.grounded = false; s.vy = 0; } else s.y = g; }
  else {
    s.vy -= MOVE.gravity * DT; const was = s.y; s.y += s.vy * DT;
    if (map.houses && s.vy > 0) { const over = ceiling(map, x, z, was + 0.9) - tall; if (s.y > over) { s.y = Math.max(was, over); s.vy = 0; } }   // (his head against the ceiling)
    if (s.y <= g) { const hard = -s.vy; s.y = g; s.vy = 0; s.grounded = true; if (hard > 2.4 && !wants && !busy(s)) begin(s, ID.land); }
  }
  if (w1 !== null && !locked && !isDown(s) && s.hp > 0) {   // out of his depth he swims; and a bank he can't walk up he climbs
    if (w1 - s.y > sea.STARTS && w1 - g > sea.STARTS) return intoWater(s);
    if (s.grounded && w1 - s.y > 0.7 && wants) { const l = Math.hypot(dx, dz), at = sea.edge(map, s, dx / l, dz / l, groundAt, collide); if (at) { intoWater(s); sea.climb(s, at); return settle(s); } }
  }
  // facing: the way it goes. While aiming the body keeps to the aim: straight aside he steps sideways, back he walks
  // backwards, and in between he turns a little (crouched there are only steps ahead, and those reversed)
  const v = Math.hypot(s.vx, s.vz);
  if (s.aid) { const l = Math.hypot(s.ox - s.x, s.oz - s.z); if (l > 0.05) s.yaw = wrapAngle(s.yaw + clamp(wrapAngle((!s.act || kneels(s) || Math.hypot(s.ex - s.x, s.ez - s.z) < 0.3 || v < 0.2 ? Math.atan2(s.ox - s.x, s.oz - s.z) : Math.atan2(s.vx, s.vz)) - s.yaw), -0.13, 0.13)); }
  else if (!locked) {
    if (v > 0.2 && wants) {
      let to = Math.atan2(s.vx, s.vz); if (s.aim) { const off = wrapAngle(to - s.aimYaw), a = Math.abs(off); if (a > (s.crouch ? 1.75 : 2.1)) to += Math.PI; else if (a > 1.05 && !s.crouch) to -= Math.sign(off) * Math.PI / 2; }
      s.yaw = wrapAngle(s.yaw + clamp(wrapAngle(to - s.yaw), -0.16, 0.16));
    } else if (s.aim && !s.act && !s.crouch) { const off = wrapAngle(s.aimYaw - s.yaw); if (Math.abs(off) > 1.2) begin(s, off > 0 ? ID.turn_l_90 : ID.turn_r_90); }
    else if (throws(s.act) || tosses(s.act) || sticks(s.act) || s.flare || (trigger && (s.weapon === CHARGE || (s.weapon === TOOL && classOf(s).tool === REPAIRS)))) s.yaw = wrapAngle(s.yaw + clamp(wrapAngle(s.aimYaw - s.yaw), -0.14, 0.14));
    else if (s.aim && s.crouch) s.yaw = wrapAngle(s.yaw + clamp(wrapAngle(s.aimYaw - s.yaw), -0.06, 0.06));
  }
  settle(s);
  if (s.weapon === RECON) return mark(map, s, shot); if (s.weapon === CHARGE) return stick(map, s, shot); if (s.weapon === TOOL) return classOf(s).tool === DETONATOR ? detonate(s) : classOf(s).tool === REPAIRS ? repair(s, shot, trigger) : undefined;
  shoot(map, s, shot, trigger, sights);
}
// shooting, from where this tick has brought him
function shoot(map, s, shot, trigger, sights) {
  const gun = gunOf(s), M = MAG[s.weapon]; if (gun?.blast !== undefined && !s[M] && !s.cool && !s.act && s.grounded) return reload(s);   // (one shot and it is empty)
  if (!gun || !(gun.once ? s.pull : trigger) || !s.aim || s.up < (gun.raise || RAISE) || s.cool) return;
  if (!s[M]) { if (!s.act) reload(s); return; }
  s[M]--; s.pull = 0; s.cool = gun.every; s.shots = (s.shots + 1) & 65535; const b = shot && bulletOf(map, s, s.shots, sights); s.heat = Math.min(HOT, s.heat + (gun.warms ?? WARMS)); if (b) shot(b, s);
}
// through the binoculars: a pull marks what he looks at; then he lowers them and fires the flare there
function mark(map, s, shot) {
  if (s.flare) { s.flare++; if (s.flare === RAISED) shot?.(flareOf(s), s); if (s.flare > LOWERED) { s.flare = 0; s.ex = s.ey = s.ez = 0; } return; }
  if (!s.aim || s.up < 12 || !s.pull || s.wait) return; const m = spotted(map, s); s.pull = 0; if (!m) return; s.ex = m.x; s.ey = m.y; s.ez = m.z; s.flare = 1; s.wait = CALLS[s.call].wait * TICK_RATE; settle(s);
}
// the repair tool, as long as he holds it on something: what it does is worked out from each stroke (server/repairs.js)
function repair(s, shot, trigger) { if (!trigger || s.cool || s.act || s.next || !s.grounded) return; s.cool = STROKE; s.shots = (s.shots + 1) & 65535; shot?.({ mend: true }, s); }
// a breach pack or a proximity bomb where he aims. After the last one his hands are empty (what then comes to hand: Orders.runsOut, controls.js)
// A press begins the movement, and it is in its place at the clip's mark, wherever he aims then (`step`). Pressed again after that, he goes on with the next one
const free = (s) => !s.act || clipOf(s.act).soft || laidIt(s);
function stick(map, s, shot) {
  if (!s.pull || s.cool || !free(s) || s.next) return; const kind = gadgetOf(s); s.pull = 0; if (!s.grounded || s.aid || carried(s, kind) < 1) return;
  const at = chargeOf(map, s, kind); if (at) begin(s, at.ny > 0.7 && at.y < s.y + 0.5 ? ID.stick_charge_ground : ID.stick_charge_wall);
}
// the detonator: every breach pack of his that lies ready (server/charges.js)
function detonate(s) { if (!s.pull || s.cool || !free(s) || s.next) return; s.pull = 0; begin(s, ID.press_detonator); }
export { AIR };
const F = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'yaw', 'ex', 'ey', 'ez', 'ox', 'oz', 'hang', 'eye', 'side', 'turn', 'vaultLift'];
export function settle(s) { for (const k of F) s[k] = Math.fround(s[k]); }   // as the snapshot carries them
export const EXACT = F;
