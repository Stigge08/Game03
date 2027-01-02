import { IMPACT } from '../shared/last-resort.js';
import { kindOf } from '../shared/vehicles.js';
import { nearbyLights, setBroken } from '../shared/lights.js';
import { newTyres } from './tyres.js';
import { award } from './awards.js';
import { count, damage, assists } from './statistics.js';
// The cars of the match: those nobody drives roll on and come to rest, whoever stands in the way is run over, and one
// left far off, on its roof or in deep water goes back to a base. A base is never long without one.
import { GRACE, LOSES, friends, idle, trespass } from '../shared/battle.js';
import { BOOM } from '../shared/blast.js';
import { clamp } from '../fieldkit/core/math.js';
import { BOX, CAR, bodyOf, fences, shove, asTold, drive, flies, heading, leave, newCar, parked, ride, shut, stand, toWorld, upright } from '../shared/car.js';
import { KIND as LIFT, ropeOf } from '../shared/transport.js';
import { clear, newHeli, slump } from '../shared/heli.js';
import { BODY, KIND as TANK_KIND, crushes, newTank } from '../shared/tank.js';
import { newBoat } from '../shared/boat.js';
import { newAmphib } from '../shared/amphib.js';
import { harbour, waters } from './boats.js';
import { jetties } from '../shared/harbour.js';
import { shipways } from './shipways.js';
import { beach } from './ferries.js';
import { fortAt, yard } from '../shared/fort.js';
import { berth, shipAt, shipBy } from '../shared/ships.js';
import { M, housesAt, toHouse } from '../shared/houses.js';
import { MOST_DOWN, near } from '../shared/trees.js';
import { TICK_RATE } from '../shared/sim.js';
import { heightAt, waterAt } from '../shared/terrain.js';
import { meet } from '../shared/bullets.js';

const LIE = 600 * TICK_RATE, UNSEEN = 160;   // felled trees stand again after ten minutes, with nobody within so many metres
export const BURNS = 30; const WRECK = 40 * TICK_RATE;
const ALONE = 180 * TICK_RATE, STUCK = 20 * TICK_RATE, SILENT = 8;   // SILENT: ticks without a word from the driver before the car rolls on by itself
// A base always has a car to take: AT, how near counts as there (m); EMPTY, how long it may be without one; SHY, how much longer
// one waits for somebody to look away; OWN, how many the map may have, besides those put down for testing
const AT = 48, EMPTY = 10 * TICK_RATE, SHY = 4 * TICK_RATE; export const OWN = 8;
// Each side has one helicopter and one tank, on level places by its base. Lost, they are there again after BACK and TANK_BACK
const MOST = 15, SOON = 20 * TICK_RATE;   // MOST: as many vehicles as a rider can be told of (four bits); SOON: while the attackers have only their ship, whatever took them ashore is there again after this
export const BACK = 60 * TICK_RATE, TANK_BACK = 90 * TICK_RATE, BOAT_BACK = 90 * TICK_RATE; const HARD = 4.6, CREWLESS = 90 * TICK_RATE;   // HARD: m/s it takes without harm
export class Garage {
  constructor(game, on) { this.game = game; this.on = on; this.open(); }
  open() { const { map } = this.game.current; map.cars = this.on ? parked(map) : []; for (const c of map.cars) c.idle = c.alone = 0; map.trees?.down.clear(); this.fell = new Map(); this.bases = null; }
  // ---- the bases of a battle ----  spots: for either side, the places where a car may stand. The match's cars begin there
  settle(spots, bases) { this.stands(spots, bases); this.launch(); }
  // The base the attackers of Breakthrough come from while it is a ship and the first flag ashore isn't theirs: until then they have boats and
  // helicopters, which come back quickly, and no cars or tank on the beach (the owner's wish)
  landing() { const P = this.game.battle?.push, h = P?.hq && P.sector < 3 && this.bases ? shipBy(this.game.current.map, P.home) : null; return h ? this.bases.find((b) => b.x === P.home.x && b.z === P.home.z) || null : null; }
  soon(c) { const h = this.beach && shipBy(this.game.current.map, this.beach); return !!h && shipAt(this.game.current.map, c.home.x, c.home.z) === h; }
  // the first flag ashore is theirs: now the tank and a car
  blocked(team) {
    const push = this.game.battle?.push;
    return push?.resort?.phase === IMPACT && push.side === team;
  }
  landed() {
    if (this.blocked(this.beach.team)) { this.beach = this.tankAt = null; return; }
    const { map } = this.game.current, b = this.beach, p = this.tankAt;
    this.beach = this.tankAt = null;
    if (p && map.cars.length < MOST) this.add(newTank(map, p.x, p.z, p.yaw), b.team);
    const s = this.free(b)[0];
    if (s && map.cars.length < MOST) this.put(this.add(newCar(map, s.x, s.z, 0)), s);
  }
  stands(spots, bases) {
    const { map } = this.game.current; this.bases = bases.map((b, i) => ({ x: b.x, z: b.z, team: i + 1, spots: spots[i], since: null })); let n = 0; const beach = this.beach = this.landing(), to = this.bases.filter((b) => b !== beach); this.tankAt = null; if (beach && map.cars.every((c) => !c.kind)) map.cars.length = Math.min(2, map.cars.length);
    for (const c of map.cars) { if (c.kind) continue; const b = to[n % to.length], p = b.spots[Math.floor(n / to.length)]; n++; if (p) this.put(c, p); }
    // a military base has places for them; elsewhere they are looked for
    const yards = this.bases.map((b) => { const f = fortAt(map, b); if (f) return yard(f); const h = shipBy(map, b); return h && { pads: [berth(h, 'place_pad_1'), berth(h, 'place_pad_3')] }; });   // (a hangar ship has its helicopters on deck; cars and the tank are at its landing place)
    const pads = this.bases.map((b, i) => yards[i]?.pads[0] || this.pad(b));
    if (pads.every(Boolean)) pads.forEach((p, i) => this.add(newHeli(map, p.x, p.z, p.yaw), i + 1));   // (both sides or neither)
    const lifts = this.bases.map((b, i) => yards[i]?.pads[1] || this.pad(b, [pads[i]], 26, 15));
    if (lifts.every(Boolean)) lifts.forEach((p, i) => this.add(newHeli(map, p.x, p.z, p.yaw, LIFT), i + 1));
    const stands = this.bases.map((b, i) => yards[i]?.tank || this.pad(b, [pads[i], lifts[i]]));
    if (stands.every(Boolean)) for (const [i, p] of stands.entries()) {
      if (this.bases[i] === beach) this.tankAt = p;
      else this.add(newTank(map, p.x, p.z, p.yaw), i + 1);
    }
  }
  // Breakthrough: from now on the cars and the tank of `team` come to `at`, where there is room in `spots`. What stands unused at the base is moved
  // there as soon as nobody sees it: its home is no longer where it stands
  forward(team, at, spots) {
    const b = this.bases[team - 1], { map } = this.game.current, old = { x: b.x, z: b.z }; Object.assign(b, { x: at.x, z: at.z, spots, since: this.game.tick - EMPTY }); const by = (q) => q && Math.hypot(q.x - old.x, q.z - old.z) < 200, p = this.pad(b, [], 18, 9); if (!p) return;
    if (this.tankAt) this.tankAt = p; else { const c = map.cars.find((q) => q.kind === TANK_KIND && !q.put && by(q.home) && this.bases.every((o) => o === b || Math.hypot(q.home.x - o.x, q.home.z - o.z) > Math.hypot(q.home.x - old.x, q.home.z - old.z))); if (c) { c.home = { ...c.home, ...p }; if (!c.seats.some(Boolean)) c.alone = Math.max(c.alone, CREWLESS - 5 * TICK_RATE); } }
  }
  // An attack boat and an amphibious transport for either side, on a map with a sea: on the water nearest to its base. Where a side has
  // jetties (works.js), its attack boats lie at them, one at each and two at most, also on a lake or a river
  launch() {
    const { map } = this.game.current;
    if (!this.on) return;
    const docks = jetties(map, this.bases);
    if (!map.meta.sea && !docks.some(l => l.length)) return;
    if (map.houses?.hulls.length) { waters(map); shipways(map); }
    const at = [], teams = new Map(), land = [], aboard = [];
    for (const [i, b] of this.bases.entries()) {
      const h = shipBy(map, b), l = docks[i].slice(0, h ? 1 : 2), first = at.length;
      if (h) at.push(berth(h, 'place_boat_1'));
      if (l.length) at.push(...l);
      else if (!h && map.meta.sea) at.push(harbour(map, b, at));
      for (const p of at.slice(first)) teams.set(p, b.team);
    }
    for (const p of at) if (p) this.add(newBoat(map, p.x, p.z, p.yaw), teams.get(p));
    for (const b of this.bases) {
      const h = shipBy(map, b);
      if (!h) {
        if (map.meta.sea) {
          const p = beach(map, b, [...land, ...map.cars]);
          land.push(p);
          teams.set(p, b.team);
        }
        continue;
      }
      const load = name => {
        const p = berth(h, name);
        aboard.push(p);
        teams.set(p, b.team);
      };
      load('place_transport_2');
      if (h.side === 1 && this.game.battle?.push) load('place_transport_1');
    }
    for (const p of land) if (p) this.add(newAmphib(map, p.x, p.z, p.yaw), teams.get(p));
    for (const p of aboard) this.add(newAmphib(map, p.x, p.z, p.yaw, p.y), teams.get(p));
  }
  add(c, team) { c.supplyTeam = team; c.idle = c.alone = 0; this.game.current.map.cars.push(c); return c; }
  // a place for a helicopter or a tank: level, open all round and clear of the cars, as near the base as there is one; its nose to the middle of the map
  pad(b, but = [], gap = 18, wide = 9) {
    const { map } = this.game.current, open = (x, z) => {
      const y = heightAt(map, x, z), w = waterAt(map, x, z); if ((w !== null && w > y - 0.3) || Math.max(Math.abs(x), Math.abs(z)) > map.half - 40) return false; for (let a = 0; a < 8; a++) for (const r of [3, 7]) if (Math.abs(heightAt(map, x + Math.sin(a * 0.785) * r, z + Math.cos(a * 0.785) * r) - y) > r * 0.13) return false;
      if (map.trees) for (const k of near(map, x, z, wide + 1)) if (Math.hypot(map.trees.x[k] - x, map.trees.z[k] - z) < wide) return false; for (const p of [[0, 0], [wide, 0], [-wide, 0], [0, wide], [0, -wide]]) for (const h of housesAt(map, x + p[0], z + p[1])) { const [u, v] = toHouse(h, x, z); if (Math.abs(u) < h.w * M.cell / 2 + wide && Math.abs(v) < h.d * M.cell / 2 + wide) return false; }
      return b.spots.every((p) => Math.hypot(p.x - x, p.z - z) > 12) && but.every((q) => !q || Math.hypot(q.x - x, q.z - z) >= gap);
    };
    for (let r = 16; r < 150; r += 4) for (let a = 0; a < 24; a++) { const x = Math.round(b.x + Math.sin(a * 0.2618) * r), z = Math.round(b.z + Math.cos(a * 0.2618) * r); if (open(x, z)) return { x, z, yaw: Math.atan2(-x, -z) }; } return null;
  }
  put(c, p) { const { map } = this.game.current; c.hp = 100; c.brokenLights = 0; newTyres(c); c.fuel = undefined; c.by = null; c.credit = c.contributors = null; c.seats.fill(0); c.lost = c.alone = c.idle = 0; c.home = { ...p }; stand(map, c, p.x, p.z, p.yaw); }
  // one that can be got into at once
  ready(c) { return c.hp >= 50 && upright(c) && !c.seats.some(Boolean) && Math.hypot(c.vx, c.vz) < 2; }
  at(b, c) { return !c.kind && Math.hypot(c.x - b.x, c.z - b.z) < AT; }
  waiting(b) { return this.game.current.map.cars.filter((c) => this.at(b, c) && this.ready(c)).length; }
  people(team) { for (const p of this.game.players.values()) if (!p.bot && p.team === team) return true; return false; }
  // bots leave the last one at their base to the people on their side
  saved(c, team) { const b = this.bases?.[team - 1]; return !!b && this.at(b, c) && this.people(team) && this.waiting(b) < 2; }
  // does a person see this place, or stand near it?
  seen(x, z) {
    const { map } = this.game.current, y = heightAt(map, x, z) + 1.2; for (const p of this.game.players.values()) { if (p.bot || !p.alive || p.s.dead) continue; const { s } = p, dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz); if (d < 25) return true; if (d < 260 && (dx * Math.sin(s.aimYaw) + dz * Math.cos(s.aimYaw)) / d > 0.35 && !meet(map, s.x, s.y + 1.6, s.z, x, y, z)) return true; } return false;
  }
  free(b, c) { const { map } = this.game.current; return b.spots.filter((p) => map.cars.every((q) => q === c || Math.hypot(q.x - p.x, q.z - p.z) > (p.near || 6)) && ![...this.game.players.values()].some((q) => q.alive && Math.hypot(q.s.x - p.x, q.s.z - p.z) < 4.5 && !q.s.air)); }
  // once a second: whichever base has none gets one. With people on its side it has two, so that the bots have one to take as well
  supply() {
    const { game } = this, { map } = game.current, now = game.tick; if (this.beach && !this.landing()) this.landed(); for (const b of this.bases) {
      if (b === this.beach || this.blocked(b.team)) continue;
      if (this.waiting(b) >= (this.people(b.team) ? 2 : 1)) { b.since = null; continue; } b.since ??= now; if (now - b.since < EMPTY) continue;
      const free = this.free(b), spot = free.find((p) => !this.seen(p.x, p.z)) || (now - b.since > EMPTY + SHY && free[0]); if (!spot) continue; const c = this.spare(b); if (c) { this.put(c, spot); b.since = null; }
    }
  }
  // the car to bring: one that has burnt out long enough, or that has stood empty the longest with nobody near it; or one more
  spare() {
    const { game } = this, { map } = game.current, gone = map.cars.find((c) => c.hp <= 0 && !c.kind && !c.put && game.tick - c.wreckedAt > WRECK); if (gone) return gone; let best = null;
    for (const c of map.cars) if (!c.put && !c.kind && c.hp > 0 && !c.seats.some(Boolean) && c.alone > 15 * TICK_RATE && !this.bases.some((b) => this.at(b, c)) && (!best || c.alone > best.alone) && ![...game.players.values()].some((p) => p.alive && !p.s.dead && Math.hypot(p.s.x - c.x, p.s.z - c.z) < 15) && !this.seen(c.x, c.z)) best = c; if (best) return best;
    if (map.cars.length >= MOST - (this.beach ? 2 : 0) || map.cars.filter((c) => !c.kind).length >= OWN || map.cars.at(-1)?.put) return map.cars.filter((c) => !c.put && !c.kind && !this.bases.some((b) => this.at(b, c)) && !this.seen(c.x, c.z) && (c.hp <= 0 ? game.tick - c.wreckedAt > 10 * TICK_RATE : c.alone > 4 * TICK_RATE)).sort((p, q) => p.hp - q.hp)[0] || null;   // (all in use: a wreck nobody sees, or one just left)
    const c = newCar(map, this.bases[0].x, this.bases[0].z, 0); map.cars.push(c); return c;   // (those put down for testing are taken away from the end of the list, so none goes in behind them)
  }
  // where one goes that burnt out, lies on its roof or was forgotten: to the base with fewest, or, without a battle, where it began
  home(c) {
    if (this.blocked(c.supplyTeam)) return false;
    if (c.kind) { const { x, z, yaw } = c.home, { map } = this.game.current, h = shipAt(map, x, z), y = h && (kindOf(c).floats ? h.y + 1 : h.y + 12), by = (o) => !h || Math.abs(o.y - y) < 5; /* (on a ship one lies beside the other, and what is on the deck is not in the way below it) */ if (map.cars.some((q) => q !== c && by(q) && Math.hypot(q.x - x, q.z - z) < (h ? 6 : 7)) || [...this.game.players.values()].some((p) => p.alive && !p.s.dead && by(p.s) && Math.hypot(p.s.x - x, p.s.z - z) < (h ? 5 : 8))) return false; c.hp = 100; c.brokenLights = 0; newTyres(c); c.fuel = undefined; c.by = null; c.credit = c.contributors = null; c.dent = c.lost = c.alone = c.idle = 0; c.hold = null; stand(map, c, x, z, yaw); return true; }
    if (!this.bases) { c.hp = 100; c.brokenLights = 0; newTyres(c); c.fuel = undefined; c.by = null; c.credit = c.contributors = null; stand(this.game.current.map, c, c.home.x, c.home.z, c.home.yaw); return true; }
    const bases = this.bases.filter(q => q !== this.beach && !this.blocked(q.team));
    for (const b of bases.sort((p, q) => this.waiting(p) - this.waiting(q))) {
      const f = this.free(b, c), p = f.find(q => !this.seen(q.x, q.z)) || f[0];
      if (p) { this.put(c, p); return true; }
    }
    return false;
  }
  out(p) { const c = p.s.ride && this.game.current.map.cars[p.s.ride - 1]; if (c && c.seats[p.s.seat] === p.id) c.seats[p.s.seat] = 0; p.s.ride = p.s.hang = 0; p.s.hold = false; }
  told() { for (const c of this.game.current.map.cars) c.box = asTold(c); }   // (what a soldier bumps into is what the browsers know of)
  update() {
    const { game } = this, map = game.current.map;
    for (const c of map.cars) {
      if (c.kind) { if (c.kind === TANK_KIND) this.tank(c, map); else if (kindOf(c).floats) this.boat(c, map); else this.aloft(c, map); this.barred(c); continue; }
      if (c.hp > 0 && c.hp < BURNS && game.tick % 24 === 0) this.hurt(c, 1); if (c.hp <= 0 && game.tick - c.wreckedAt > WRECK && (!this.bases || game.tick - c.wreckedAt > WRECK + EMPTY * 2) && game.tick % 12 === 0) this.home(c);   // (with bases, they come first: supply)
      const full = c.seats.some(Boolean); if (!c.seats[0]) c.horn = false; if (!c.seats[0] || ++c.idle > SILENT) drive(map, c, null);
      for (const [h, l] of fences(map, c)) game.ruins.snap(h, l, c, game.players.get(c.seats[0]) || null);
      knockPosts(map,c);
      c.alone = full ? 0 : c.alone + 1; const w = waterAt(map, c.x, c.z), lost = !upright(c) || (w !== null && w > c.y + 0.3); c.lost = lost && !full ? (c.lost || 0) + 1 : 0;
      if ((c.lost > STUCK && c.hp > 0) || (c.alone > ALONE && Math.hypot(c.x - c.home.x, c.z - c.home.z) > 60 && !this.watched(c))) { if (this.home(c)) c.lost = c.alone = 0; }
      if (Math.hypot(c.vx, c.vz) > 3.5) this.run(c, map);
    }
    if (game.tick % 60 === 0) this.regrow(map); if (this.bases && game.tick % TICK_RATE === 7) this.supply();
    for (const p of game.players.values()) if (p.s.ride && p.alive) { if (map.cars[p.s.ride - 1]?.seats[p.s.seat] !== p.id) p.s.ride = 0; else ride(map, p.s); }
  }
  // a helicopter's tick: nobody at its stick, what it struck, falling, and back to its place in the end
  aloft(c, map) {
    const { game } = this, now = game.tick; if (c.kind === LIFT) c.hung = c.seats.reduce((m, id) => { const p = id && game.players.get(id); return p?.alive && p.s.hang > 0 ? m | 1 << ropeOf(p.s) : m; }, 0);
    if (c.hp <= 0) { fall(map, c); if (now - c.wreckedAt > (c.put ? WRECK : this.soon(c) ? SOON : BACK) && now % 12 === 0) this.home(c); return; }
    if (c.hp < BURNS && !c.doom && now % 24 === 0) this.hurt(c, 1); const flown = c.seats[0] && !c.hold; if (!flown || ++c.idle > SILENT) drive(map, c, c.hold || c.seats[0] ? { mx: 0, mz: 0, up: 0, yaw: c.hold?.yaw ?? heading(c), pitch: 0, ...(c.hold?.flees && this.flee(c, map)), ...(c.hold?.bobs && { up: clamp((11.5 + 6 * Math.cos(now / TICK_RATE * 0.9) - clear(map, c)) / 2, -1, 1) }) } : null);   // (the pilot's line is slow: it hovers)
    if (c.doom ? c.hit > 1.5 || c.down || c.doom > 900 : c.hit >= 99) { this.hurt(c, 1000, game.players.get(c.by?.id) || null, true); return; } if (c.hit > HARD && now - (c.struck ?? -99) > 18) { c.struck = now; this.hurt(c, (c.hit - HARD) * 5 + 5); } c.hit = 0;
    const full = c.seats.some(Boolean); c.alone = full || c.hold ? 0 : c.alone + 1; if (c.alone > (this.soon(c) ? SOON : CREWLESS) && Math.hypot(c.x - c.home.x, c.z - c.home.z) > 20 && !this.watched(c)) this.home(c); if (!c.down && Math.hypot(c.vx, c.vz) > 3.5) this.run(c, map);
  }
  // for testing the ropes: as soon as somebody hangs under it, it goes up to F.flees metres (far up: and away), waits there and comes down again
  flee(c, map) { const F = c.hold, t = F.since === undefined ? -1 : (this.game.tick - F.since) / TICK_RATE; if (t < 0 || t > 75) { F.since = c.hung ? this.game.tick : undefined; return null; } if (t < 1.5) return null; return { mz: F.flees > 50 && t < 14 ? 0.5 : 0, up: clamp(((t < 45 ? F.flees : 12) - clear(map, c)) / 5, -1, 1) }; }
  // a tank's tick: nobody at its levers, what it drives through and over, burning, and back to its place in the end
  tank(c, map) {
    const { game } = this, now = game.tick; if (!c.seats[0] || ++c.idle > SILENT) drive(map, c, null); if (c.hp <= 0) { if (now - c.wreckedAt > (c.put ? WRECK : TANK_BACK) && now % 12 === 0) this.home(c); return; }
    if (c.hit > 10) this.hurt(c, (c.hit - 10) * 4); if (c.hp < BURNS && now % 36 === 0) this.hurt(c, 1); const v = Math.hypot(c.vx, c.vz), full = c.seats.some(Boolean); c.alone = full ? 0 : c.alone + 1; const w = waterAt(map, c.x, c.z); c.lost = !full && w !== null && w > c.y + 0.8 ? (c.lost || 0) + 1 : 0;
    if ((c.lost > STUCK || (c.alone > CREWLESS && Math.hypot(c.x - c.home.x, c.z - c.home.z) > 20 && !this.watched(c))) && now % 12 === 0) this.home(c); const R = c.rammed; c.rammed = null; if (R && now - (c.struck ?? -99) > 20) { c.struck = now; game.ruins.ram(R.h, R.x, c.y, R.z, R.v, game.players.get(c.seats[0]) || null); }
    knockPosts(map,c);
    if (v < 0.25 && !c.wy) return; const h = heading(c), ahead = c.vx * Math.sin(h) + c.vz * Math.cos(h), by = game.players.get(c.seats[0]) || null;
    if (map.houses && now % 6 === 0) { const through = new Map(); for (const [H, p] of crushes(map, c, h, ahead, 0.2)) { if (!through.has(H)) through.set(H, new Set()); through.get(H).add(p.block); } for (const [H, blocks] of through) game.ruins.crush(H, blocks, c, by); }
    if (v > 0.8) for (const o of map.cars) {   // cars and what stands low are flattened
      if (o === c || o.kind === TANK_KIND || o.hp <= 0 || Math.abs(o.y - c.y) > 2.6 || (o.kind && !o.down)) continue; const dx = o.x - c.x, dz = o.z - c.z, a = dx * Math.cos(h) - dz * Math.sin(h), d = dx * Math.sin(h) + dz * Math.cos(h); if (Math.abs(a) < (o.kind ? 2.8 : 3) && Math.abs(d) < BODY.box.front + 2.4 && d * ahead > 0) this.hurt(o, 1.3, by); }
    if (v > 1.8) this.run(c, map);
  }
  // a boat's or an amphibious transport's tick: nobody at its wheel, what it ran into, burning, going down, and back to its place in the end
  boat(c, map) {
    const { game } = this, now = game.tick; if (!c.seats[0] || ++c.idle > SILENT) drive(map, c, null); if (c.hp <= 0) { if (now - c.wreckedAt > (c.put ? WRECK : this.soon(c) ? SOON : BOAT_BACK) && now % 12 === 0) this.home(c); return; }
    if (c.hit > 6 && now - (c.struck ?? -99) > 20) { c.struck = now; this.hurt(c, (c.hit - 6) * 3); } if (c.hp < BURNS && now % 36 === 0) this.hurt(c, 1); c.alone = c.seats.some(Boolean) ? 0 : c.alone + 1;
    if (c.alone > (this.soon(c) ? SOON : CREWLESS) && Math.hypot(c.x - c.home.x, c.z - c.home.z) > 20 && now % 12 === 0 && !this.watched(c)) this.home(c); if (Math.hypot(c.vx, c.vz) > 3) this.run(c, map);
  }
  // nobody waits outside the others' base in a tank or a helicopter
  barred(c) { const team = c.hp > 0 && this.bases ? c.seats.map((id) => this.game.players.get(id)?.team || 0).find(Boolean) || 0 : 0; if (!trespass(this.bases, team, c, this.game.current.map.guns)) { c.barred = Math.max(0, (c.barred || 0) - 2); return; } if (++c.barred > GRACE * TICK_RATE && this.game.tick % 10 === 0) this.hurt(c, LOSES / 6); }
  // hp: 100 whole; under BURNS it is on fire and burns out; at 0 it blows up, and later another stands where it began
  hurt(c, n, by = null, end = false, kit = by?.s?.kit, silent = false) {
    if (c.hp <= 0 || (c.doom && !end) || (!end && shut(this.game.current.map, c))) return;   // (what waits for them in a base that is fought for stays whole)
    if (c.kind === LIFT && !end) n *= 0.65; if (by && !c.doom) {
      c.shotAt = this.game.tick;
      c.credit = { by, kit, enemy: c.seats.some((id) => {
        const team = this.game.players.get(id)?.team;
        return team && team !== by.team;
      }) };
      if (c.credit.enemy && by.stats) damage(c, by, Math.min(n, c.hp), this.game.tick, kit, true);
    }
    c.dent = (c.dent || 0) + n; const whole = Math.floor(c.dent + 1e-6); if (!whole) return; c.dent -= whole; if (c.kind && !flies(c)) c.still = 0; c.hp = Math.max(0, c.hp - whole); c.by = by || c.by; if (c.hp) return;
    if (flies(c) && !end && clear(this.game.current.map, c) > 3) { c.hp = 1; c.doom = 1; c.hold = null; return; } this.wreck(c, silent);   // (shot down in the air: it falls first)
  }
  wreck(c, silent = false) {
    const { combat, players } = this.game, by = players.get(c.by?.id) || null, inside = c.seats.map((id) => players.get(id)).filter(Boolean);
    const source = { kit: c.credit?.kit };
    if (by && c.credit?.by === by && c.credit.enemy && !idle(this.game.battle) && (c.doom || this.game.tick - c.shotAt <= 10 * TICK_RATE)) {
      count(by, 'vehicles', 1, c.credit.kit);
      if (flies(c)) award(by, 'air');
      assists(this.game, c, by, true);
    }
    c.credit = c.contributors = null;
    c.wreckedAt = this.game.tick; c.horn = false;
    for (const p of inside) {
      if (!p.alive) continue;
      leave(this.game.current.map, p.s, true);
      combat.harm(p, by || p, 255, c.wy, 16, c, source);
    }
    c.seats.fill(0);
    if (c.kind === TANK_KIND) c.wx += 0.8;
    else if (kindOf(c).floats) {
      c.sunk = 0;
      c.vy += 2.4;
      c.wx += 0.5;
      c.wz += c.wreckedAt % 2 ? 0.7 : -0.7;
    } else if (c.kind) {
      if (c.down) {
        c.vx = clamp(c.vx, -5, 5);
        c.vz = clamp(c.vz, -5, 5);
        c.vy = 6.5;
        c.wy = c.wreckedAt % 2 ? 1.1 : -1.1;
        c.wx += 0.5;
        c.down = 0;
      }
      c.rev = 0;
      c.doom = 1;
      c.hit = 0;
    } else shove(this.game.current.map, c, c.x + 0.3, c.y - 1.5, c.z + 0.2, CAR.mass * 5.5);
    if (!silent) combat.blast(BOOM.car, c.x, c.y + 0.3, c.z, by, false, source);   // (a helicopter that stood there is thrown up too)
  }
  watched(c) { for (const p of this.game.players.values()) if (!p.bot && p.alive && Math.hypot(p.s.x - c.x, p.s.z - c.z) < (this.soon(c) ? 40 : 90)) return true; return false; }
  regrow(map) {   // (sooner when the list is nearly full)
    const T = map.trees; if (!T) return; for (const k of T.down.keys()) { if (!this.fell.has(k)) this.fell.set(k, this.game.tick); if (this.game.tick - this.fell.get(k) < LIE && T.down.size < MOST_DOWN * 0.8) continue;
      const far = (o, r) => Math.hypot(o.x - T.x[k], o.z - T.z[k]) > r; if ([...this.game.players.values()].every((p) => !p.alive || far(p.s, UNSEEN)) && map.cars.every((c) => far(c, 8))) { T.down.delete(k); this.fell.delete(k); } }
  }
  run(c, map) {   // over whoever is there
    const { game } = this, tank = c.kind === TANK_KIND, boat = kindOf(c).floats, box = bodyOf(c).box, heli = flies(c), v = Math.hypot(c.vx, c.vz), h = heading(c), S = Math.sin(h), C = Math.cos(h), foot = toWorld(c, [0, 0, 0])[1];
    for (const p of game.players.values()) {
      const s = p.s; if (!p.alive || p.target || s.dead || s.ride || game.tick - (p.ranAt ?? -99) < 40 || Math.abs(s.y - foot) > (boat ? 1.9 : 1.4)) continue; let dx = s.x - c.x, dz = s.z - c.z; if (s.prone) { const f = Math.sin(s.yaw), g = Math.cos(s.yaw), k = Math.max(-0.95, Math.min(0.95, -(dx * f + dz * g))); dx += f * k; dz += g * k; } const a = dx * C - dz * S, d = dx * S + dz * C;   // (lying: what of him is nearest)
      if (Math.abs(a) > (heli ? 0.9 : box.side + 0.4) || d > (heli ? 5.2 : box.front + 0.55) || d < (heli ? -2.8 : box.back - 0.55) || (c.vx * dx + c.vz * dz) / Math.max(0.5, Math.hypot(dx, dz)) < (tank ? 1.6 : 2.5)) continue;
      const by = c.seats[0] ? game.players.get(c.seats[0]) || p : p; if (game.tick < p.safeTill || friends(by, p)) continue; p.ranAt = game.tick; s.vx = c.vx * 0.9; s.vz = c.vz * 0.9; if (!tank && !boat) { c.vx *= 0.97; c.vz *= 0.97; } game.combat.harm(p, by, tank ? Math.round(v * 28) : Math.round((v - 2) * 13), Math.atan2(c.vx, c.vz), 8);
    }
  }
}
// what is left of a helicopter: it drops to the ground and lies there
// Contact at the bumper, tracks or side, including a tank pivoting in place.
export function knockPosts(map,c) {
  if (c.vx*c.vx+c.vz*c.vz < .01 && Math.abs(c.wy) < .03) return;
  const posts = nearbyLights(map,c.x,c.z);
  if (!posts) return;
  const box = c.kind === TANK_KIND ? BODY.box : BOX;
  const foot = c.y - (c.kind === TANK_KIND ? BODY.cog : CAR.cog);
  const a = heading(c), s = Math.sin(a), k = Math.cos(a);
  for (const f of posts) {
    if (f.down != null || foot > f.y || foot+box.top < f.ground) continue;
    const x=f.px-c.x, z=f.pz-c.z, side=x*k-z*s, along=x*s+z*k;
    if (Math.abs(side)>box.side+.13 || along<box.back-.13 || along>box.front+.13) continue;
    const vx=c.vx+c.wy*z, vz=c.vz-c.wy*x;
    if (vx*vx+vz*vz < .01) continue;
    f.down = Math.round(Math.atan2(vx,vz)*128/Math.PI) & 255;
    setBroken(f,true);
  }
}

function fall(map, c) { if (c.down) { if (!c.lain) c.lain = slump(map, c); return; } c.lain = false; drive(map, c, null); if (c.down) { c.doom = 0; c.rev = 0; } }
