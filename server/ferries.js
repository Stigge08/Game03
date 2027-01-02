// The amphibious transport (shared/amphib.js) in a battle: where one stands when it begins, its ways over land and water, and bots at
// its wheel, at its gun and in its well. A bot at the wheel waits by the shore of its base with the ramp down until some have
// come, takes them over the water to a flag, lets them out over the ramp, and goes back for more. As everywhere, a bot only makes up
// the input a player could send. Who takes a seat in one is crews.js, which calls this.
import { BTN, CMD, TICK_RATE } from '../shared/sim.js';
import { AMPHIB, GUNNER, WELL, afloat } from '../shared/amphib.js';
import { heading, speedOf } from '../shared/car.js';
import { inPlay } from '../shared/battle.js';
import { heightAt, waterAt } from '../shared/terrain.js';
import { clamp, wrapAngle } from '../fieldkit/core/math.js';
import { Nav } from './nav.js';
import { harbour } from './boats.js';
import { shipAt } from '../shared/ships.js';
import { toHouse, toWorld } from '../shared/houses.js';

const SHARE = 700, BURNING = 15;           // squares worked out in one tick; %: so little left that everyone gets out
const WAITS = [6, 30, 90], LEAST = 3;      // s by the shore: with LEAST in the well, with anyone, and with nobody (then he leaves it)
const AT = 38, DOWN = 10;                  // m from a flag that it lets them out; s it stands there with the ramp down
const known = new WeakMap();
export const grounds = (map) => { let nav = known.get(map); if (!nav) known.set(map, (nav = new Nav(map, true, false, true))); return nav; };
// Where a side's transport stands: on open, level ground by the water its boat lies on (or that nearest to its base), its bow to the water
export function beach(map, b, but = []) {
  const h = harbour(map, b); if (!h) return null; const nav = grounds(map), dry = (x, z) => { const w = waterAt(map, x, z), y = heightAt(map, x, z); return w === null || y > w + 0.4; };
  for (let r = 6; r < 130; r += 4) { let best = null, least = Infinity; for (let k = 0; k < 24; k++) {
    const x = Math.round(h.x + Math.sin(k * 0.2618) * r), z = Math.round(h.z + Math.cos(k * 0.2618) * r), y = heightAt(map, x, z); if (!dry(x, z) || but.some((q) => q && Math.hypot(q.x - x, q.z - z) < 14)) continue; let ok = true; for (let a = 0; a < 8 && ok; a++) for (const d of [4, 8]) { const X = x + Math.sin(a * 0.785) * d, Z = z + Math.cos(a * 0.785) * d; if (!nav.open(X, Z) || (d < 5 && !dry(X, Z)) || Math.abs(heightAt(map, X, Z) - y) > d * 0.22) { ok = false; break; } } if (!ok) continue;
    const far = Math.hypot(x - b.x, z - b.z); if (far < least) { least = far; best = { x, z, yaw: Math.atan2(h.x - x, h.z - z) }; }
  } if (best) return best; } return null;
}

export class Ferries {
  constructor(crews) { this.crews = crews; this.open(); }
  open() { this.map = null; this.nav = null; this.to = new Map(); this.busy = -1; }
  // the way to a place, over land and water, worked out in slices the first time somebody asks. undefined: not ready yet; null: none
  way(x, z, round = 28) {
    const { game } = this.crews, { map } = game.current; if (this.map !== map) { this.open(); this.map = map; this.nav = grounds(map); } const key = `${Math.round(x)} ${Math.round(z)}`; let w = this.to.get(key);
    if (!w) { let at = null, least = Infinity; for (let b = -round; b <= round; b += 4) for (let a = -round; a <= round; a += 4) { const d = Math.hypot(a, b); if (d < least && this.nav.open(x + a, z + b)) { least = d; at = [x + a, z + b]; } } this.to.set(key, (w = { run: at && this.nav.flood(at[0], at[1], Infinity, SHARE), d: at ? undefined : null })); }
    if (w.d === undefined && this.busy !== game.tick) { this.busy = game.tick; w.d = w.run.next().value || undefined; } return w.d;
  }
  left(way, c) { const { nav } = this; let best = way[nav.at(c.x, c.z)] ?? Infinity; for (let b = -2; b <= 2 && best === Infinity; b++) for (let a = -2; a <= 2; a++) best = Math.min(best, way[nav.at(c.x + a * 4, c.z + b * 4)] ?? Infinity); return best; }
  // is there water on the way? What one can walk to needs no ferry
  over(way, c) { const { nav } = this, { map } = nav; let x = c.x, z = c.z, m = 0; for (let k = 0; k < 90; k++) { const w = nav.next(way, x, z, 3); if (!w) break; const l = Math.hypot(w[0] - x, w[1] - z); [x, z] = w; const s = waterAt(map, x, z); if (s !== null && s - heightAt(map, x, z) > AMPHIB.line) m += l; if (l < 1 || m > 50) break; } return m > 50; }
  // which flag: over the water before all others, his own before the others, those that aren't ours before those that are, and not the one it was at just now
  choose(p, c, I) {
    const { battle } = this.crews, own = battle.bots.goal(p); let best = null, least = Infinity, wait = false; battle.flags.forEach((f, n) => {
      if (!inPlay(battle, f)) return; const w = this.way(f.x, f.z); if (w === undefined) { wait = true; return; } const l = w ? this.left(w, c) : Infinity; if (!(l < 1e5)) return; const v = (this.over(w, c) ? l * 0.6 : 400 + l * 1.5) * (n === own ? 0.6 : 1) + (f.owner === p.team && Math.abs(f.hold) >= 100 ? 500 : 0) + (n === I.last ? 250 : 0); if (v < least) { least = v; best = n; }
    }); return wait ? undefined : best;
  }
  // a bot anywhere in it. out: gets him out; led: along with the person who leads him; driver: who has the wheel
  aboard(p, i, c, I, now, out, led, driver) {
    const { crews } = this, s = p.s; if (c.hp < BURNING) return out(); if (!s.seat) { if (c.put && !p.bot.crew) { i.buttons |= BTN.JUMP; return i; } return this.helm(p, i, c, I, now, out); }
    if (s.seat === GUNNER) crews.motor.gun(p, i, c, now); else if (!c.seats[GUNNER] && (now + p.id * 7) % 30 === 0) { i.cmd = CMD.SEAT + GUNNER; return i; }   // (the gun is not left empty)
    if (c.put && !p.bot.crew && !led && driver?.bot) return driver.bot.in?.done ? out() : i; if (led && crews.battle.squads.party(p)) return out(); if (led) { I.with = true; return i; } if (I.with) return out();
    if (!driver) { I.alone = (I.alone || 0) + 1; return I.alone > 2 * TICK_RATE && !(afloat(crews.game.current.map, c) && I.alone < 8 * TICK_RATE) ? out() : i; } I.alone = 0; if (driver.bot) return driver.bot.in?.done && s.seat !== GUNNER ? out() : i;
    // a person drives: out as soon as the ramp comes down anywhere but at home
    return c.ramp > 0.9 && s.seat !== GUNNER && Math.abs(speedOf(c)) < 1 && Math.hypot(c.x - c.home.x, c.z - c.home.z) > 60 ? out() : i;
  }
  helm(p, i, c, I, now, out) {
    const { crews } = this, { motor, battle, game } = crews, { map } = game.current, v = speedOf(c), h = heading(c), wet = afloat(map, c), s = (t) => (now - t) / TICK_RATE, well = c.seats.slice(WELL).filter(Boolean).length; I.phase ??= c.put ? 'go' : 'load'; I.at ??= now;
    const stop = () => { i.buttons |= BTN.JUMP; i.mz = i.mx = 0; return i; }, turn = (phase) => { I.phase = phase; I.at = now; I.done = false; I.slow = I.tries = 0; return stop(); }, ramp = () => { stop(); if (!c.open && !wet && Math.abs(v) < 0.5 && now % 20 === 0) i.cmd = CMD.GADGET; return i; };
    if (I.phase === 'load') {
      if (Math.hypot(c.x - c.home.x, c.z - c.home.z) > 60) return turn('go'); const t = s(I.at), coming = motor.coming(p.s.ride - 1); if (t < WAITS[0] || well < c.seats.length - WELL && (coming && t < WAITS[1] || (well < LEAST && t < (c.home.y === undefined ? WAITS[1] : 14)) || (!well && t < WAITS[2]))) return ramp(); return well ? turn('go') : crews.out(p, i, now);
    }
    if (I.phase === 'drop') {
      if (c.ramp > 0.9) { I.done = true; I.open ??= now; } else I.open = undefined; if (I.open !== undefined && s(I.open) > (well ? DOWN : 4)) { I.open = undefined; I.last = I.flag2; return c.home.y === undefined ? turn('back') : crews.out(p, i, now); } if (s(I.at) > 25) return c.home.y === undefined ? turn('back') : crews.out(p, i, now); return ramp();
    }
    // out of a ship: down its ramp and astern, on the side where no boat lies, one behind the other
    const h0 = shipAt(map, c.x, c.z); if (h0 && c.home.y !== undefined) {
      const [a, b] = toHouse(h0, c.x, c.z), to = toWorld(h0, a + clamp(4 - a, -2, 2), b - 9), off = wrapAngle(Math.atan2(to[0] - c.x, to[1] - c.z) - h), first = map.cars.some((o) => { if (o === c || shipAt(map, o.x, o.z) !== h0 || Math.abs(o.y - c.y) > 4) return false; const [u, w] = toHouse(h0, o.x, o.z); return w < b && w > b - 16 && Math.abs(u - a - clamp(4 - a, -2, 2)) < 3.2; }); if (first) return stop();
      i.mx = clamp(-off * 2, -1, 1); i.mz = v > 7 ? 0 : 0.7; return i;
    }
    let to, pace, near; if (I.phase === 'go') {
      if (I.flag2 === undefined || now > I.till || !inPlay(battle, battle.flags[I.flag2])) { const f = this.choose(p, c, I); if (f === undefined) return stop(); if (f === null) return crews.out(p, i, now); I.flag2 = f; I.till = now + 150 * TICK_RATE; } const f = battle.flags[I.flag2]; to = this.way(f.x, f.z); near = wet ? 9 : AT;
    } else { to = this.way(c.home.x, c.home.z, 12); near = 9; if (to === null || s(I.at) > 150) return crews.out(p, i, now); }
    if (!to) return stop(); const left = this.left(to, c); if (left < near) { if (I.phase === 'go') { return Math.abs(v) < 1.5 ? turn('drop') : stop(); } I.flag2 = undefined; return Math.abs(v) < 1.5 ? turn('load') : stop(); }
    const w = motor.ahead.call({ nav: this.nav }, to, c.x, c.z, wet ? 6 : Math.abs(v) > 7 ? 4 : 3); if (!w) { I.flag2 = undefined; return (I.lost = (I.lost || 0) + 1) > 4 * TICK_RATE ? crews.out(p, i, now) : stop(); } I.lost = 0; let a = Math.atan2(w[0] - c.x, w[1] - c.z); pace = wet ? 15 : Math.min(12, 4 + left * 0.12);
    for (const o of map.cars) { if (o === c) continue; const x = o.x - c.x, z = o.z - c.z, d = Math.hypot(x, z), off = wrapAngle(Math.atan2(x, z) - a); if (d < 17 && Math.abs(off) < 0.6 && Math.abs(o.y - c.y) < 4) { a = wrapAngle(a - (off < 0 ? -1 : 1) * 0.7); pace = Math.min(pace, 5); } }   // (round whatever else stands in the way)
    // A hull can rock against an obstacle at speed without going anywhere. Count only driving time, never loading or unloading.
    const off = wrapAngle(a - h);
    if (I.phase !== I.tripPhase || Math.hypot(c.x - I.tripX, c.z - I.tripZ) > 4) {
      I.tripPhase = I.phase;
      I.tripX = c.x;
      I.tripZ = c.z;
      I.progressAt = I.retryAt = now;
    }
    if (s(I.progressAt) > 35) return crews.out(p, i, now);
    if (now < (I.back || 0)) {
      i.mz = -1;
      i.mx = clamp(off * 2, -1, 1);
      return i;
    }
    I.slow = Math.abs(v) < 0.6 ? (I.slow || 0) + 1 : 0;
    if (I.slow > 140 || s(I.retryAt) > 8) {
      I.slow = 0;
      I.retryAt = now;
      I.back = now + 2.5 * TICK_RATE;
      if ((I.tries = (I.tries || 0) + 1) > 6) return crews.out(p, i, now);
    }
    const go = pace * (wet ? Math.max(0, 1 - Math.abs(off) * 0.8) : Math.max(0.33, 1 - Math.abs(off) * 0.9)); i.mx = clamp(-off * 2, -1, 1); i.mz = v > go + 3 ? -0.6 : clamp((go - v) * 0.4 + go / AMPHIB.water.top, 0, 1); return i;
  }
}
