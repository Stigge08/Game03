// One soldier's movement and actions, run by the server (which decides) and by the player's own browser (which
// predicts). Same state and inputs, same result; everything a step reads is in the snapshot's own part (protocol.js).
// The soldier faces +Z at yaw 0 and a growing yaw turns it left, as the asset contract has it.
import { clamp, wrapAngle } from '../fieldkit/core/math.js';
import { CLIPS, ID, clipOf, DRAW, STOW, RELOAD, AIM } from './clips.js';
import { SOLID, topAt } from './course.js';
import { heightAt, waterAt } from './terrain.js';

export const TICK_RATE = 60, DT = 1 / TICK_RATE;
// held buttons. FIRE brings the weapon up for now; shots come with combat
export const BTN = { JUMP: 1, SPRINT: 2, WALK: 4, CROUCH: 8, AIM: 16, FIRE: 32 };
// what an input can ask for once: 1..CLIPS.length plays that clip (the test panel), or one of these
// HANDS + n: take slot n of clips.js in hand (0: put everything away). USE: whatever there is to do here (get up, for now).
export const CMD = { HANDS: 100, MEDIUM: 101, LIGHT: 102, HEAVY: 103, TOOL: 104, RELOAD: 110, GRENADE: 111, DOWN: 112, USE: 113 };
export const MOVE = {
  walk: 1.4062, run: 3.4773, sprint: 5.2, crouch: 0.838, stairs: 0.95,   // m/s (sprint: the run clip played faster, until there is a sprint)
  jump: 3.9, gravity: 11.5, step: 0.4, radius: 0.3, tall: 1.86, low: 1.3, slope: 1.05, wade: 1.3, margin: 12,
};
const HITS = [ID.hit_head, ID.hit_torso, ID.hit_arm_l, ID.hit_arm_r];
export const hitClip = (n) => HITS[n - 1] || 0;
export const ticksOf = (id) => Math.round(CLIPS[id - 1].dur * TICK_RATE);

export function newSoldier() {
  return { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, aimYaw: 0, aimPitch: 0, grounded: true, crouch: false, aim: false, buttons: 0,
    weapon: 0, next: 0, act: 0, actT: 0, hit: 0, hitN: 0, ex: 0, ey: 0, ez: 0, ox: 0, oz: 0 };
}
export function spawnSoldier(s, map, offset = [0, 0], from = map.meta.spawn) {
  const x = from.x + offset[0], z = from.z + offset[1];
  Object.assign(s, newSoldier(), { x: Math.fround(x), z: Math.fround(z), hitN: s.hitN }); s.y = Math.fround(groundAt(map, x, z, 1e4));
}

// Where a soldier dropped at (x, z) lands: there, or the nearest place to stand (not a cliff, deep water, the test
// course's fixtures or outside the map).
export function landing(map, x, z) {
  const most = map.half - MOVE.margin - 2, cx = clamp(x, -most, most), cz = clamp(z, -most, most);
  const good = (a, b) => {
    if (Math.abs(a) > most || Math.abs(b) > most) return false; const y = heightAt(map, a, b), w = waterAt(map, a, b); if (w !== null && w - y > 0.4) return false;
    for (const [p, q] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (Math.abs(heightAt(map, a + p, b + q) - y) > 0.6 || groundAt(map, a + p * 0.6, b + q * 0.6, 1e4) > heightAt(map, a + p * 0.6, b + q * 0.6) + 0.05) return false; return true;
  };
  for (let r = 0; r < map.size; r += 2) for (let k = 0, n = Math.max(1, Math.round(r * 1.6)); k < n; k++) { const t = k / n * Math.PI * 2, a = cx + Math.sin(t) * r, b = cz + Math.cos(t) * r; if (good(a, b)) return { x: a, z: b }; }
  return map.meta.spawn;
}

// ---- the world underfoot ----
// The surface under (x, z) that feet at height y can stand on: the land, or a course fixture no more than a step up.
export function groundAt(map, x, z, y) {
  let g = heightAt(map, x, z); const c = map.meta.course; if (!c) return g;
  const lx = x - c.x, lz = z - c.z;
  if (lx > -12 && lx < 12 && lz > -2 && lz < 20) for (const f of SOLID) if (lx >= f.x0 && lx <= f.x1 && lz >= f.z0 && lz <= f.z1) { const t = c.y + topAt(f, lz); if (t > g && t <= y + MOVE.step) g = t; }
  return g;
}
// the standard stair at a place: { f, up: metres from the first riser going up, down: metres from the first nosing going down }
export function stairAt(map, x, z) {
  const c = map.meta.course; if (!c) return null; const lx = x - c.x, lz = z - c.z;
  for (const f of SOLID) if (f.stairs && lx >= f.x0 && lx <= f.x1 && lz >= f.z0 && lz <= f.z1) return { f, up: (lz - f.up0) * f.stairs, down: (f.dn0 - lz) * f.stairs };
  return null;
}
// Is this on a standard stair, or about to step on one going (dx, dz)? A sprinter needs the last 0.7 m to slow down,
// because the stair clips take over a third of a metre before the first step.
function slowedByStairs(map, x, z, dx, dz) {
  if (stairAt(map, x, z)) return true; const c = map.meta.course; if (!c || Math.abs(dz) < 0.7) return false; const lx = x - c.x, lz = z - c.z;
  return SOLID.some((f) => f.stairs && lx >= f.x0 && lx <= f.x1 && (dz > 0 ? lz < f.z0 && lz > f.z0 - 0.7 : lz > f.z1 && lz < f.z1 + 0.7));
}
function collide(map, s, x, z, tall) {   // push a standing circle out of the fixtures
  const c = map.meta.course; if (!c) return [x, z]; const R = MOVE.radius; let lx = x - c.x, lz = z - c.z;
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
  const c = map.meta.course; if (!c) return true; const lx = s.x - c.x, lz = s.z - c.z, R = MOVE.radius;
  return !SOLID.some((f) => lx > f.x0 - R && lx < f.x1 + R && lz > f.z0 - R && lz < f.z1 + R && c.y + f.y0 < s.y + MOVE.tall && c.y + f.y0 > s.y + 0.5);
}
// a wall ahead with a vault made for it: { clip, x, z (where the clip starts), yaw, dist, entry }
function vaultAhead(map, s, dir) {
  const c = map.meta.course; if (!c) return null; const lx = s.x - c.x, lz = s.z - c.z, sg = Math.cos(dir) >= 0 ? 1 : -1;
  if (Math.abs(Math.cos(dir)) < 0.8 || Math.abs(s.y - c.y) > 0.1) return null;
  for (const f of SOLID) {
    if (!f.vault || lx < f.x0 + 0.15 || lx > f.x1 - 0.15) continue;
    const face = sg > 0 ? f.z0 : f.z1, dist = (face - lz) * sg; if (dist < 0.2 || dist > 3) continue;
    const id = f.vault === 'medium' ? ID.vault_medium : Math.hypot(s.vx, s.vz) > 2.2 ? ID.vault_low_run : ID.vault_low, entry = CLIPS[id - 1].entry;
    return { id, x: s.x, z: face + c.z - sg * entry, yaw: sg > 0 ? 0 : Math.PI, dist, entry };
  }
  return null;
}

// ---- actions ----
function begin(s, id) { s.act = id; s.actT = 0; }
function beginTravel(map, s, id, x, z, yaw) {   // over the clip the soldier moves from the clip's start to its end; (ox, oz): how far off that start it stood
  const T = CLIPS[id - 1].travel, fx = Math.sin(yaw), fz = Math.cos(yaw);
  if (s.weapon) s.next = 0;   // (still in hand: putting it away is called off)
  begin(s, id); s.yaw = yaw; s.ex = x; s.ez = z; s.ey = s.y; s.ox = s.x - x; s.oz = s.z - z; s.crouch = false;
  s.vx = fx * CLIPS[id - 1].ref; s.vz = fz * CLIPS[id - 1].ref; s.vy = groundAt(map, x + fx * T, z + fz * T, s.y) - s.y;   // (vy: the climb over the whole clip)
}
const DOWN = new Set([ID.downed, ID.downed_recover, ID.downed_wave]);
export const isDown = (s) => DOWN.has(s.act);
const busy = (s) => { const c = clipOf(s.act); return !!c && !c.soft && !c.loop; };   // something that has to finish

// Changing hands: the weapon goes away, then `next` comes out. Both clips are played QUICK times as fast as they were
// made, because a swap has to answer at once. While one weapon is going away the choice can still change, and a swap
// breaks off a reload.
// A throw needs both hands: put the weapon away, throw, take it out again. `next` holds the weapon to come back to, + THROW.
const THROW = 4, QUICK = 2;
const swaps = (id) => !!id && (DRAW.includes(id) || STOW.includes(id)), stowing = (s) => !!s.act && STOW.includes(s.act), reloading = (s) => !!s.act && RELOAD.includes(s.act);
export function canTake(s, k) {   // would asking for slot k do something now?
  if (isDown(s) || !s.grounded) return false;
  if (s.next > THROW) return k > 0 && s.next !== THROW + k;
  if (stowing(s)) return s.next !== k;
  const c = clipOf(s.act); if ((busy(s) && !reloading(s)) || (c && !c.soft && !c.upper)) return false;
  return s.weapon !== k;
}
function take(s, k) {
  if (!canTake(s, k)) return;
  if (s.next > THROW) s.next = THROW + k; else if (stowing(s)) s.next = k; else if (s.weapon) { s.next = k; putAway(s); } else takeOut(s, k);
}
function takeOut(s, k) { s.next = 0; if (DRAW[k]) begin(s, DRAW[k]); else s.weapon = k; }
function putAway(s) { if (STOW[s.weapon]) begin(s, STOW[s.weapon]); else { begin(s, 0); emptied(s); } }
function emptied(s) { s.weapon = 0; if (s.next > THROW) begin(s, ID.grenade_throw); else if (s.next) takeOut(s, s.next); }
function grenade(s) { if (s.weapon) { s.next = THROW + s.weapon; putAway(s); } else begin(s, ID.grenade_throw); }
const rearm = (s) => { if (s.next > THROW && !s.weapon) takeOut(s, s.next - THROW); };
function jump(s) { if (s.act && !clipOf(s.act).soft) { s.vy = MOVE.jump; s.grounded = false; } else { begin(s, ID.jump_start); s.actT = 12; } }   // (the clip's first 0.2 s, the wind-up, is skipped)
function command(map, s, cmd) {
  if (cmd === CMD.USE) { if (isDown(s)) begin(s, 0); return; }
  if (cmd >= 1 && cmd <= CLIPS.length) return play(map, s, cmd);
  if (isDown(s)) return;
  if (cmd === CMD.DOWN) { s.next = 0; s.crouch = false; return begin(s, ID.downed); }
  if (cmd >= CMD.HANDS && cmd <= CMD.TOOL) return take(s, cmd - CMD.HANDS);
  if (!s.grounded || (busy(s) && !(cmd === CMD.GRENADE && reloading(s)))) return;
  if (cmd === CMD.RELOAD && RELOAD[s.weapon]) begin(s, RELOAD[s.weapon]);
  else if (cmd === CMD.GRENADE) grenade(s);
}
function play(map, s, id) {   // the test panel: any clip, with whatever it needs put in place first
  const c = CLIPS[id - 1];
  if (c.add) { s.hit = HITS.indexOf(id) + 1; s.hitN = (s.hitN + 1) & 255; return; }
  if (!s.grounded) return;
  s.next = 0;
  s.weapon = c.slot && !DRAW.includes(id) ? c.slot : id === ID.vault_medium ? 1 : 0;   // (that vault is made with the rifle in hand)
  if (id === ID.jump_start) { begin(s, 0); jump(s); s.actT = 0; } else if (c.travel) beginTravel(map, s, id, s.x, s.z, s.yaw); else begin(s, id);
}
function finish(map, s, c) {
  const id = s.act; begin(s, 0);
  if (c.turn) s.yaw = wrapAngle(s.yaw + c.turn * Math.PI / 180);
  else if (c.travel) { s.vy = 0; s.y = groundAt(map, s.x, s.z, s.y + 0.3); rearm(s); }
  else if (DRAW.includes(id)) s.weapon = c.slot;
  else if (STOW.includes(id)) emptied(s);
  else if (id === ID.grenade_throw) rearm(s);
  else if (id === ID.downed_recover) begin(s, ID.downed_wave);
}

// ---- a tick ----
export function step(map, s, input) {
  const pressed = input.buttons & ~s.buttons; s.buttons = input.buttons; s.aimYaw = input.yaw; s.aimPitch = input.pitch;
  if (input.cmd) command(map, s, input.cmd);
  let mx = input.mx, mz = input.mz; const len = Math.hypot(mx, mz); if (len > 1) { mx /= len; mz /= len; }
  const wants = len > 0.1;
  let c = clipOf(s.act);
  if (c?.soft && wants && (s.actT > 3)) { if (c.turn) s.yaw = wrapAngle(s.yaw + c.turn * Math.PI / 180 * Math.min(1, s.actT / ticksOf(s.act))); begin(s, 0); c = null; }
  // the way asked for: forward is where the camera looks, right is that turned -90 degrees
  const sy = Math.sin(input.yaw), cy = Math.cos(input.yaw), dx = sy * mz - cy * mx, dz = cy * mz + sy * mx;

  if (c) {
    s.actT = s.actT >= 65000 ? 600 : s.actT + (swaps(s.act) ? QUICK : 1);
    const end = ticksOf(s.act);
    if (c.travel) {
      const t = Math.min(1, s.actT / end), k = Math.max(0, 1 - s.actT / 18), fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
      s.x = s.ex + fx * c.travel * t + s.ox * k; s.z = s.ez + fz * c.travel * t + s.oz * k; s.y = s.ey + s.vy * t; s.grounded = true; s.aim = false;
      if (t >= 1) finish(map, s, c);
      return settle(s);
    }
    if (c.hold) { if (s.actT > end + 90) begin(s, ID.downed_recover); }   // lies there a moment, then sits up and waves for help
    else if (s.act === ID.jump_start && s.actT === Math.round(c.marks.takeoff * TICK_RATE)) { s.vy = MOVE.jump; s.grounded = false; }
    if (s.act && !c.loop && !c.hold && s.actT >= end) finish(map, s, c);
    c = clipOf(s.act);
  }
  const locked = !!c && !c.upper && !c.soft && s.act !== ID.jump_start;
  s.aim = !!(input.buttons & (BTN.AIM | BTN.FIRE)) && AIM[s.weapon] > 0 && s.grounded && !locked && !busy(s);
  if (c?.loop && c.upper && s.aim) { begin(s, 0); c = null; }

  // crouching and standing up
  const low = !!(input.buttons & BTN.CROUCH);
  if (s.grounded && !locked && low !== s.crouch && (low || headroom(map, s))) { s.crouch = low; if (!wants && (!s.act || c?.soft)) begin(s, low ? ID.stand_to_crouch : ID.crouch_to_stand); }
  // jumping, or vaulting: holding the key on the way to a wall vaults it when it's near enough
  if (s.grounded && !locked && !s.crouch && s.act !== ID.jump_start && (input.buttons & BTN.JUMP)) {
    const v = vaultAhead(map, s, wants ? Math.atan2(dx, dz) : s.yaw);
    if (v && v.dist <= v.entry + 0.35) { beginTravel(map, s, v.id, v.x, v.z, v.yaw); s.aim = false; return settle(s); }
    if (!v && (pressed & BTN.JUMP)) jump(s);
  }

  // walking
  const water = waterAt(map, s.x, s.z), depth = water === null ? 0 : water - s.y;
  let speed = s.crouch ? MOVE.crouch : s.aim || (input.buttons & BTN.WALK) ? MOVE.walk : input.buttons & BTN.SPRINT ? MOVE.sprint : MOVE.run;
  if (s.grounded && slowedByStairs(map, s.x, s.z, dx, dz)) speed = Math.min(speed, MOVE.stairs);
  if (depth > 0.25) speed *= 1 - 0.6 * clamp((depth - 0.25) / 0.9, 0, 1);
  if (locked) speed = 0;
  const k = s.grounded ? 0.17 : 0.03, go = wants || s.grounded ? 1 : 0;
  s.vx += (dx * speed - s.vx) * k * go; s.vz += (dz * speed - s.vz) * k * go;
  if (Math.abs(s.vx) < 0.01) s.vx = 0; if (Math.abs(s.vz) < 0.01) s.vz = 0;
  if (s.grounded && (s.vx || s.vz)) {   // too steep: only along the slope or down it
    const e = 0.8, gx = (heightAt(map, s.x + e, s.z) - heightAt(map, s.x - e, s.z)) / (2 * e), gz = (heightAt(map, s.x, s.z + e) - heightAt(map, s.x, s.z - e)) / (2 * e), g = Math.hypot(gx, gz);
    if (g > MOVE.slope) { const up = (s.vx * gx + s.vz * gz) / g; if (up > 0) { s.vx -= up * gx / g; s.vz -= up * gz / g; } }
  }
  const tall = s.crouch ? MOVE.low : MOVE.tall, H = map.half - MOVE.margin;
  let [x, z] = collide(map, s, s.x + s.vx * DT, s.z + s.vz * DT, tall);
  x = clamp(x, -H, H); z = clamp(z, -H, H);
  const w1 = waterAt(map, x, z), d1 = w1 === null ? 0 : w1 - heightAt(map, x, z);
  if (d1 > MOVE.wade && d1 > depth) { x = s.x; z = s.z; s.vx = s.vz = 0; }   // no swimming yet: deep water stops you
  if (s.grounded) { s.vx = (x - s.x) / DT; s.vz = (z - s.z) / DT; }
  s.x = x; s.z = z;
  const g = groundAt(map, x, z, s.y);
  if (s.grounded) { if (g < s.y - 0.2) { s.grounded = false; s.vy = 0; } else s.y = g; }
  else {
    s.vy -= MOVE.gravity * DT; s.y += s.vy * DT;
    if (s.y <= g) { const hard = -s.vy; s.y = g; s.vy = 0; s.grounded = true; if (hard > 2.4 && !wants && !busy(s)) begin(s, ID.land); }
  }
  // facing: the way it goes, or while aiming the legs keep within a quarter turn of the aim (walking backwards if need be)
  const v = Math.hypot(s.vx, s.vz);
  if (!locked) {
    if (v > 0.2 && wants) {
      let to = Math.atan2(s.vx, s.vz); if (s.aim && Math.abs(wrapAngle(to - s.aimYaw)) > 1.75) to += Math.PI;
      s.yaw = wrapAngle(s.yaw + clamp(wrapAngle(to - s.yaw), -0.16, 0.16));
    } else if (s.aim && !s.act && !s.crouch) { const off = wrapAngle(s.aimYaw - s.yaw); if (Math.abs(off) > 1.2) begin(s, off > 0 ? ID.turn_l_90 : ID.turn_r_90); }
    else if (s.aim && s.crouch) s.yaw = wrapAngle(s.yaw + clamp(wrapAngle(s.aimYaw - s.yaw), -0.06, 0.06));
  }
  settle(s);
}
const F = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'yaw', 'ex', 'ey', 'ez', 'ox', 'oz'];
function settle(s) { for (const k of F) s[k] = Math.fround(s[k]); }   // as the snapshot carries them
export const EXACT = F;
