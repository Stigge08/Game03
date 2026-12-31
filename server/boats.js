// Boats: where one lies when a battle begins, the ways over the water, and bots at the wheel and at the guns of one. As everywhere,
// a bot only makes up the input a player could send. Who takes one is crews.js, which calls this; the machine gun on its roof is
// `gun` in motor.js. A boat goes along the shore by a flag and fires from there: nobody leaves it to walk to the flag.
import { BTN, TICK_RATE } from '../shared/sim.js';
import { BOAT, KIND, TWIN_GUN, floats, trunnion } from '../shared/boat.js';
import { toHit } from '../shared/tank.js';
import { heading, speedOf } from '../shared/car.js';
import { inPlay } from '../shared/battle.js';
import { meet } from '../shared/bullets.js';
import { GUNS } from '../shared/weapons.js';
import { clamp, wrapAngle } from '../fieldkit/core/math.js';
import { Nav } from './nav.js';

const FROM = 120;          // a flag further than this from open water is not a boat's business (m)
const LEAST = 500;         // squares of water that hang together: less than that is a pond, and no boat is put on it
const STAY = 45 * TICK_RATE, SHARE = 700;   // how long it lies by one flag; squares worked out in one tick
// Where a boat can go on this map. It takes some 100 ms, so it is made once, when the boats are put out, never in the middle of a battle
const known = new WeakMap();
export const waters = (map) => { let nav = known.get(map); if (!nav) known.set(map, (nav = new Nav(map, false, true))); return nav; };
// The water a base's boat lies on: the nearest to it with room, from which one gets somewhere. { x, z, yaw }, or null
export function harbour(map, b, but = []) {
  const nav = waters(map), done = new Map(); for (let r = 8; r < 230; r += 6) for (let k = 0; k < 24; k++) {
    const x = Math.round(b.x + Math.sin(k * 0.2618) * r), z = Math.round(b.z + Math.cos(k * 0.2618) * r), at = nav.at(x, z); if (at < 0 || !nav.cost[at] || but.some((q) => q && Math.hypot(q.x - x, q.z - z) < 30)) continue; let yaw = null; for (let a = 0; a < 8 && yaw === null; a++) if (floats(map, x, z, a * Math.PI / 4)) yaw = a * Math.PI / 4; if (yaw === null) continue;
    let wide = done.get(at); if (wide === undefined) { const f = nav.field(x, z); wide = 0; for (const v of f) if (v < Infinity) wide++; for (let i = 0; i < f.length; i++) if (f[i] < Infinity) done.set(i, wide); } if (wide < LEAST) continue;
    const out = [0, 1, 2, 3, 4, 5, 6, 7].map((a) => a * Math.PI / 4).filter((a) => floats(map, x, z, a)).sort((p, q) => room(nav, x, z, q) - room(nav, x, z, p))[0]; return { x, z, yaw: out };   // (its bow to the open water)
  } return null;
}
const room = (nav, x, z, a) => { let d = 0; while (d < 120 && nav.open(x + Math.sin(a) * d, z + Math.cos(a) * d)) d += 4; return d; };

export class Boats {
  constructor(crews) { this.crews = crews; this.open(); }
  open() { this.nav = null; this.map = null; this.to = new Map(); this.busy = -1; }
  // the way over the water to each flag, worked out in slices the first time somebody asks. undefined: not ready yet; null: none
  way(n) {
    const { crews } = this, { map } = crews.game.current, f = crews.battle.flags[n]; if (this.map !== map) { this.open(); this.map = map; this.nav = waters(map); }
    const key = `${f.x} ${f.z}`; let w = this.to.get(key); if (!w) { const at = this.near(f); this.to.set(key, (w = { at, run: at && this.nav.flood(at[0], at[1], Infinity, SHARE), d: at ? undefined : null })); }
    if (w.d === undefined && this.busy !== crews.game.tick) { this.busy = crews.game.tick; w.d = w.run.next().value || undefined; } return w.d;   // (one slice a tick, whoever asks)
  }
  // the open water nearest to a flag
  near(f) { let at = null, least = FROM; for (let b = -FROM; b <= FROM; b += 4) for (let a = -FROM; a <= FROM; a += 4) { const k = this.nav.at(f.x + a, f.z + b), d = Math.hypot(a, b) + (k >= 0 && this.nav.cost[k] > 1 ? 14 : 0); if (d < least && this.nav.open(f.x + a, f.z + b)) { least = d; at = [f.x + a, f.z + b]; } } return at; }
  left(way, c) { const { nav } = this; let best = way[nav.at(c.x, c.z)] ?? Infinity; for (let b = -2; b <= 2 && best === Infinity; b++) for (let a = -2; a <= 2; a++) best = Math.min(best, way[nav.at(c.x + a * 4, c.z + b * 4)] ?? Infinity); return best; }
  // which flag to go to: his own if there is water by it, else the nearest of the others that isn't ours; never the one it was at just now
  choose(p, c, I) {
    const { battle } = this.crews, own = battle.bots.goal(p); let best = null, least = Infinity, wait = false; battle.flags.forEach((f, n) => {
      if (!inPlay(battle, f)) return; const w = this.way(n); if (w === undefined) { wait = true; return; } const l = w ? this.left(w, c) : Infinity; if (!(l < 1e5)) return; const v = l * (n === own ? 0.5 : 1) + (f.owner === p.team && Math.abs(f.hold) >= 100 ? 350 : 0) + (n === I.last ? 500 : 0); if (v < least) { least = v; best = n; }
    }); return wait ? undefined : best;
  }
  helm(p, i, c, I, now) {
    const { crews } = this, { motor, game } = crews, { map } = game.current, v = speedOf(c), h = heading(c), stop = () => { i.buttons |= BTN.JUMP; return i; }; let foe = null; if (!c.seats[1]) { this.twin(p, i, c, I, now); foe = I.on; } else foe = game.players.get(c.seats[1])?.bot?.in?.on || null;
    if (now - I.since < 4 * TICK_RATE || (now - I.since < 18 * TICK_RATE && motor.coming(p.s.ride - 1))) return stop();   // (waits for whoever is on his way)
    if (I.flag2 === undefined || now > I.till) { const f = this.choose(p, c, I); if (f === undefined) return stop(); if (f === null) return (I.lostWay = (I.lostWay || 0) + 1) > 8 * TICK_RATE ? crews.out(p, i, now) : stop(); I.flag2 = f; I.till = now + 90 * TICK_RATE; I.there = 0; I.lostWay = 0; }
    const way = this.way(I.flag2), flag = crews.battle.flags[I.flag2]; if (!way || !inPlay(crews.battle, flag)) { I.flag2 = undefined; return stop(); } const left = this.left(way, c);
    // there: it goes slowly to and fro along the shore, its side to the land, and moves on after a while
    let to = null, pace; if (left < 40 || (I.there && left < 95)) {
      if (!I.there) I.there = now; if (now - I.there > STAY) { I.last = I.flag2; I.flag2 = undefined; return i; } const a = Math.atan2(flag.x - c.x, flag.z - c.z); I.side ??= Math.abs(wrapAngle(h - a - 1.4)) < Math.PI / 2 ? 1 : -1;
      const see = (k) => { const b = a + k * 1.5; return this.free(c, b, 34) ? b : null; }; let b = see(I.side); if (b === null) { I.side = -I.side; b = see(I.side); } if (b === null) return stop(); to = b; pace = foe ? 2.5 : 4.5;
    } else { const w = motor.ahead.call({ nav: this.nav }, way, c.x, c.z, 6); if (!w) { I.flag2 = undefined; return stop(); } to = Math.atan2(w[0] - c.x, w[1] - c.z); pace = foe ? 12 : 23; }
    for (const o of map.cars) { if (o === c || o.kind !== KIND || o.hp <= 0) continue; const x = o.x - c.x, z = o.z - c.z, d = Math.hypot(x, z), off = wrapAngle(Math.atan2(x, z) - to); if (d < 34 && Math.abs(off) < 0.7) { to = wrapAngle(to - (off < 0 ? -1 : 1) * 0.8); pace = Math.min(pace, 6); } }   // (round another boat)
    const off = wrapAngle(to - h); if (now < (I.back || 0)) { i.mz = -1; i.mx = clamp(off * 2, -1, 1); return i; }
    I.slow = Math.abs(v) < 0.5 && !I.there ? (I.slow || 0) + 1 : 0; if (I.slow > 150) { I.slow = 0; I.back = now + 3 * TICK_RATE; if (++I.tries > 5) return crews.out(p, i, now); }
    const go = pace * Math.max(0, 1 - Math.abs(off) * 0.8); i.mx = clamp(-off * 1.8, -1, 1); i.mz = v > go + 3 ? -0.6 : clamp((go - v) * 0.4 + go / BOAT.top, 0, 1); return i;
  }
  free(c, a, d) { for (let l = 4; l <= d; l += 4) if (!this.nav.open(c.x + Math.sin(a) * l, c.z + Math.cos(a) * l)) return false; return true; }
  // the twin cannon, in bursts. Vehicles before people, and one crew at a time at a vehicle, as with every heavy weapon (hunters.js)
  twin(p, i, c, I, now) {
    const { crews } = this, { map } = crews.game.current, { hunters } = crews.battle.bots, s = p.s, from = trunnion(c), g = GUNS[TWIN_GUN], P = crews.prey(p, I, [c.x, c.y + 1.7, c.z], c, 260, (q, o) => (!o ? 1 : o.kind === KIND ? 2.6 : o.kind === 2 ? (q.s.seat === 2 ? 0.6 : 0) : 2), now); I.on = P;
    I.yaw ??= heading(c); I.pitch ??= 0; if (!P) { i.yaw = wrapAngle(heading(c) + Math.sin(now * 0.004 + p.id) * 0.8); i.pitch = 0; I.track = 0; return i; }
    const t = P.d / g.speed, [a, b, d] = crews.shake(p, I, P.d, P.n), at = { x: P.x + P.vx * t + a, y: P.y + (P.c ? 0.3 : 0.1) + P.vy * t + b * 0.6, z: P.z + P.vz * t + d }; [i.yaw, i.pitch] = toHit(c, from, at, g, 3.57);
    if (P.n < (P.c ? 70 : 60) || s.up || P.d < 9 || Math.abs(wrapAngle(i.yaw - s.aimYaw)) > 0.02 + 0.6 / P.d || Math.abs(i.pitch - s.aimPitch) > 0.02 + 0.6 / P.d || crews.mates(p, P.x, P.z, 3) || now < (I.rest || 0)) return i;
    if (now % 10 === 0 || I.sure !== P.who) { const hit = meet(map, from[0], from[1] + 0.1, from[2], at.x, at.y, at.z); I.sure = !hit || hit.of === P.c || hit.of === c || Math.hypot(hit.x - P.x, hit.z - P.z) < 4 ? P.who : null; } if (!I.sure || (P.c && !hunters.claim(p, P.c, now))) return i;
    if (++I.burst > 50 || !(I.burst > 0)) { I.burst = I.burst > 50 ? 0 : 1; if (!I.burst) I.rest = now + (35 + this.crews.luck() * 45 + (P.c ? 90 : 0)) * p.bot.pause; } i.buttons |= BTN.FIRE; return i;
  }
}
