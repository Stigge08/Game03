import { IMPACT } from '../shared/last-resort.js';
import { deployed } from './service.js';
import { randomUUID } from 'node:crypto';
import { recordBattle } from './profiles.js';
import { award, finish } from './awards.js';
import { count, down, points, report, prepareCareer } from './statistics.js';
// The battle of the match (shared/battle.js): who is on which side, who holds the flags, the tickets, the score, and the
// bots that fill the places people leave empty.
import { Push } from './breakthrough.js';
import { parksOf, BREAKTHROUGH, MODES, OVER, POINTS, SIDES, TICKETS, WHY, drops, facing, friends, homeless, idle, inOrder, inZone, nearest, other, toFace } from '../shared/battle.js';
import { TICK_RATE, groundAt, landing } from '../shared/sim.js';
import { pushOut, toHouse, toWorld } from '../shared/houses.js';
import { wrapAngle } from '../fieldkit/core/math.js';
import { writeFlag, writePoints } from '../shared/protocol.js';
import { SPARE, gunIn } from '../shared/weapons.js';
import { classOf } from '../shared/classes.js';
import { heightAt } from '../shared/terrain.js';
import { offRoad } from '../shared/trees.js';
import { fortAt, yard } from '../shared/fort.js';
import { DECK, berth, hqOn, shipAt, shipBy, wakes } from '../shared/ships.js';
import { Nav, lay } from './nav.js';
import { Bots } from './bots.js';
import { resetFixtures } from '../shared/lights.js';
import { Spotting } from './spotting.js';
import { Squads } from './squads.js';
import { LEVELS, MATE } from '../shared/squad.js';

const PARKED = 4, LOOK = 10;   // places for cars at a base; ticks between two looks at the flags
// is there open deck under (x, z) of ship h (not a room of its tower), and room to stand on it?
export function onDeck(map, h, x, z) { const y = h.y + DECK, [a, b] = toHouse(h, x, z); if (Math.abs(a) > 17.5 || Math.abs(b) > 80 || (a < -8.5 && Math.abs(b - 2.2) < 15) || Math.abs(groundAt(map, x, z, y + 0.3) - y) > 0.1) return false; const [u, v] = pushOut(map, x, z, y + 0.3, y + 1.8, 0.5); return Math.abs(u - x) + Math.abs(v - z) < 1e-3; }
export class Battle {
  // size: soldiers in all; bots take the places nobody has
  constructor(game, size, luck = Math.random) { this.game = game; this.size = this.full = size; this.luck = luck; this.level = 1; this.mode = 0; this.push = null; this.rest = ''; this.kept = new Map(); this.squads = new Squads(game, this); this.bots = new Bots(game, this, luck); this.spotting = new Spotting(this); }
  // rest, for testing: 'away', no bots but those who were called for; 'still', they stand where they are and do nothing. The
  // match stands still meanwhile: no tickets, no flags, no winner
  open() {
    const { map } = this.game.current; this.nav = new Nav(map); const at = lay(map, this.nav); if (!at) throw new Error(`no room for a battle on ${map.meta.name}`); this.bases = at.bases; this.ground = { bases: at.bases, flags: at.flags }; this.known = new Map(); this.turnRound(); this.nav.rescue(this.ways[0]); this.bots.open(); this.park(); this.fresh();
  }
  // From which end this battle is fought: every new one on a map begins at the other end than the last, so that in Breakthrough the other base is
  // attacked first, and A is always the flag nearest to it (the owner's wish). Both rounds of one battle are from the same end
  turnRound() {
    const { map } = this.game.current, { bases, flags } = this.ground, ends = this.game.ends, end = ends.get(map.meta.name) ? 0 : 1; ends.set(map.meta.name, end); const home = this.home = bases[end ? 0 : 1], own = this.own = inOrder(flags, home, bases[end ? 1 : 0]), fort = fortAt(map, home), y = fort && yard(fort).yard, ship = shipBy(map, home);
    this.all = ship ? [...own, hqOn(ship)] : y ? [...own, { x: Math.round(y.x), z: Math.round(y.z), hq: true }] : own; this.places = this.own; this.ways = this.all.map((f) => this.toFlag(f));
  }
  // houses were put up or taken away: the squares under them, and every way worked out anew
  rebuilt() { if (!this.nav) return; this.known.clear(); this.nav.around(); this.ways = this.all.map((f) => this.toFlag(f)); this.nav.rescue(this.ways[0]); this.bots.motor.open(); }
  // the way to a flag; to one on a ship into the water by its side, from where the grappling hook goes up (bots.js, reboards)
  toFlag(f) { const key = `${f.x} ${f.z}`; if (!this.known.has(key)) this.known.set(key, this.fieldTo(f)); return this.known.get(key); }   // (kept: the flags are the same when the letters change)
  fieldTo(f) { const h = f.deck && shipAt(this.game.current.map, f.x, f.z); if (h) for (const side of [30, -30]) { const [x, z] = toWorld(h, side, 0); if (this.nav.passes(x, z)) return this.nav.field(x, z); } return this.nav.field(f.x, f.z); }
  // flags and tickets as at the start of a battle, or of a round of Breakthrough (server/breakthrough.js)
  lay() { this.awake = new WeakSet(); this.flags = this.places.map((f) => ({ ...f, owner: 0, hold: 0 })); this.tickets = [0, TICKETS, TICKETS]; this.winner = 0; this.left = 0; this.bled = 0; this.game.current.map.wave = this.game.current.map.shut = null; this.push?.lay(); this.bots.fresh(); this.squads.fresh(); }
  // (own: the map's flags; all: with the HQ flag in the attackers' base as the last, which only Breakthrough has. The ways to all of them are kept)
  fresh() { const on = this.mode === BREAKTHROUGH && this.own.length > 2; this.places = on ? this.all : this.own; this.roundId = randomUUID(); this.practiceResult = false; this.push = on ? new Push(this, this.home) : null; this.lay(); this.kept.clear(); for (const p of this.game.players.values()) this.clean(p); }
  clean(p) { prepareCareer(this, p); p.service = p.key && !p.bot ? {} : null; p.played = false; p.awards = p.lifeWork = null; p.stats = {}; p.st = null; p.contributors = p.spotter = null; p.mended = 0; p.kills = p.falls = p.score = 0; }
  count(team, bots) { let n = 0; for (const p of this.game.players.values()) if (p.team === team && (bots === undefined || !!p.bot === bots)) n++; return n; }
  people() { let n = 0; for (const p of this.game.players.values()) if (!p.bot) n++; return n; }
  // The first person here starts a match: a new battle, against bots as good as he asked for. It stays so until all have left
  start(level, mode = 0) { this.mode = MODES[mode] ? mode : 0; this.met = false; this.level = LEVELS[level] ? level : 1; this.rest = ''; this.game.log(`[game] a new match, ${MODES[this.mode]}, ${LEVELS[this.level].toLowerCase()}`); this.game.commander.begins(); this.begin(); }
  // how good the bots of a side are, as an index of LEVELS: the choice is for the enemy's; with people on both sides all bots are alike
  levelOf(team) { return this.count(other(team), false) ? this.level : 1; }
  // someone new: which squad, and so which side. Whoever was in this battle before (p.key, game.js) has his side and his score back
  enlist(p) { const was = p.key ? this.kept.get(p.key) : null; this.squads.enlist(p, was); p.s.team = p.team; this.clean(p); if (was) { this.kept.delete(p.key); p.kills = was.kills; p.falls = was.falls; p.score = was.score; p.service = was.service; p.stats = was.stats; p.played = was.played; p.st = was.st; p.awards = was.awards; p.sided = was.sided; } }
  // someone has left for good: what he had, until this battle is over
  remember({ key, sided, team, squad, kills, falls, score, stats, st, awards, name, played, service }) { if (!key || !team) return; this.kept.set(key, { sided, team, squad, kills, falls, score, stats, st, awards, name, played, service }); if (this.kept.size > 256) this.kept.delete(this.kept.keys().next().value); }
  // where p lands: near the place of his side's that is nearest to the one he asked for
  where(p, place) {
    if (this.push?.resort?.phase === IMPACT && p.team === this.push.side && (!place || place.ship)) {
      place = drops(this, p.team).find(f => !f.base) || null;
    }
    const { map } = this.game.current; if (place?.ship) return this.aboard(place.ship, p, place.deck);   // (a bot with a vehicle to go to: crews.js)
    if (this.push?.starts(p)) place = null;   // (a defender's first time: the base that is attacked, whatever he asked for)
    const mate = place?.mate && this.game.players.get(place.mate); if (place?.mate) { if (this.squads.mates(p, mate)) { const state = this.squads.wait(p) ? -1 : this.squads.state(mate), at = state === MATE.SEAT ? this.squads.beside(mate,p) : state === MATE.READY && this.squads.behind(mate); if (at) return at; place = { x: mate.s.x, z: mate.s.z }; } else place = null; }   // (not safe by him any more: the nearest place that is ours)
    // a defender's first place in a round is right at its flag, also where nobody may drop in later on
    const post = (!place || (!place.mate && this.push?.gathers(p))) && p && this.push && !this.awake.has(p) ? this.push.post(p, this.luck()) : null; if (post) { place = post; this.awake.add(p); if (post.deck) return this.guards(post); }
    const to = post || (place ? nearest(drops(this, p.team), place) : this.bases[p.team - 1]); let best = null, most = -1;
    if (!to || (!place && homeless(this, p.team))) return { plane: true };   // (their base isn't theirs yet)
    const fort = (!place || to.base) && fortAt(map, to); if (fort) return this.bunk(fort, p); const ship = p && (!p.bot || (!place && this.squads.guide(p)?.alive)) && (!place || to.base) && shipBy(map, to); if (ship) return this.aboard(ship, p);   // (bots go ashore at the landing place, but for those who begin with a person of their squad or fetch a vehicle on board)
    for (let k = 0; k < 6; k++) { const a = this.luck() * Math.PI * 2, r = 8 + this.luck() * 14, q = landing(map, to.x + Math.sin(a) * r, to.z + Math.cos(a) * r); if (!this.nav.open(q.x, q.z)) continue; let d = 60; for (const e of this.game.players.values()) if (e.alive && !e.s.dead && e.team !== p.team) d = Math.min(d, Math.hypot(e.s.x - q.x, e.s.z - q.z)); for (const e of this.game.players.values()) if (e.alive && e !== p && !e.s.dead && Math.hypot(e.s.x - q.x, e.s.z - q.z) < 1.5) d -= 40; if (d > most) { most = d; best = q; } }
    return best || landing(map, to.x, to.z);
  }
  // in a base: by the beds of the barracks the first time in a battle, after that in the hangar; there the place where most room is
  bunk(fort, p) {
    const { map } = this.game.current, y = heightAt(map, fort.x, fort.z) + 1; let best = null, most = -1; const places = yard(fort)[p && !this.awake.has(p) ? 'wakes' : 'drops']; if (p) this.awake.add(p); for (const q of places) { let d = 3 + this.luck(); for (const e of this.game.players.values()) if (e.alive && !e.s.dead && Math.abs(e.s.y - y) < 3) d = Math.min(d, Math.hypot(e.s.x - q.x, e.s.z - q.z)); if (d > most) { most = d; best = q; } }
    return { x: best.x, z: best.z, y, indoors: true };
  }
  // on deck round the HQ flag of a ship, where a defender begins: a free place, and as far from the others as there is room
  guards(f) {
    const { map } = this.game.current, h = shipAt(map, f.x, f.z), y = h.y + DECK; let best = null, most = -1;
    for (let k = 0; k < 14; k++) { const a = this.luck() * Math.PI * 2, r = 4 + this.luck() * 16, x = f.x + Math.sin(a) * r, z = f.z + Math.cos(a) * r; if (!onDeck(map, h, x, z)) continue; let d = 6 + this.luck(); for (const e of this.game.players.values()) if (e.alive && !e.s.dead && Math.abs(e.s.y - y) < 2) d = Math.min(d, Math.hypot(e.s.x - x, e.s.z - z)); if (d > most) { most = d; best = { x, z }; } }
    return { ...(best || { x: f.x, z: f.z }), y: y + 0.1, indoors: true };
  }
  // on a hangar ship: on deck by the helicopters, or down by the boats if only there something waits; there the place where most room is
  aboard(h, p, deck) {
    const { map } = this.game.current, ready = (kinds) => (map.cars || []).some((c) => kinds.includes(c.kind) && shipAt(map, c.x, c.z) === h && this.game.garage.ready(c)); deck ??= ready([1, 3]) || !ready([4]); let best = null, most = -1;
    for (const name of wakes(deck)) { const q = berth(h, name); let d = 3 + this.luck(); for (const e of this.game.players.values()) if (e.alive && e !== p && !e.s.dead && Math.abs(e.s.y - q.y) < 2) d = Math.min(d, Math.hypot(e.s.x - q.x, e.s.z - q.z)); if (d > most) { most = d; best = q; } } return { x: best.x, z: best.z, y: best.y + 0.1, indoors: true };
  }
  // just landed on his feet: he looks at the mate he asked for, or where there is something to do. The view is turned in the browser, by the same rule (main.js)
  face(p, mate) { const at = toFace(this, p.team, p.s, mate && this.squads.mates(p, mate) && !mate.s.ride ? mate.s : null); if (at) p.s.yaw = p.s.aimYaw = Math.fround(wrapAngle(facing(p.s, at))); }
  // Somebody has chosen where to drop in. A match that was just opened starts from scratch for him; one that goes on (game.keeps) goes on. Otherwise the first person of a match of Breakthrough: the round begins anew, so that he is there
  // when the plane comes, and doesn't find the fight half over
  arrived(p) { if (this.game.keeps) { if (p.bot || !this.game.begins) return; this.game.begins = false; return this.begin(); } if (p.bot || this.met || this.rest || !this.push) return; this.met = true; if (this.push.round === 1 && this.push.sector === 1 && !this.winner) this.begin(); }
  // told by combat.js: someone went down for good; someone was brought down
  died(p) { const by = p.felledBy; p.felledBy = null; if (by && this.game.players.get(by.id) === by) this.tell(by, WHY.KILLED, p.id); if (idle(this) || this.rest) return; p.lifeWork = null; if (p.st) p.st.life = 0; count(p, 'deaths'); p.falls = Math.min(255, p.falls + 1); if (!this.push || this.push.side === p.team) this.tickets[p.team] = Math.max(0, this.tickets[p.team] - 1); }
  felled(p, by, final, source) { p.felledBy = null; if (by && by !== p && !friends(by, p) && !idle(this)) { down(this, p, by, source); by.kills = Math.min(255, by.kills + 1); this.gain(by, POINTS.down, final ? WHY.KILLED : WHY.DOWN, p.id, source?.kit); if (!final) p.felledBy = by; } }
  helped(p, q) { q.felledBy = null; q.contributors = q.spotter = null; const mate = this.squads.mates(p, q); if (mate && !idle(this)) award(p, 'mates'); this.gain(p, mate ? POINTS.mate : POINTS.revive, WHY.HELPED, q.id); }
  gain(p, n, why, who, kit) { if (idle(this) || p.target) return; points(p, why, Math.min(n, 65535 - p.score), kit); p.score = Math.min(65535, p.score + n); this.tell(p, why, who, n); }
  tell(p, why, who, n = 0) { if (!p.bot) writePoints(p.events.push(), why, who, n); }
  update() {
    const { game } = this, now = game.tick; if (now % (TICK_RATE / 2) === 0) report(this); if (this.winner) { if (now % TICK_RATE === 0 && --this.left <= 0) this.again(); this.bots.update(); return; }
    if (now % LOOK === 0 && !this.rest) this.look(now); if (now % TICK_RATE === 0) this.fill(); this.squads.update(now); this.bots.update(); this.spotting.update(); if (this.rest) return;
    deployed(game); if (this.push) return this.push.update(now);
    const held = [0, 0, 0]; for (const f of this.flags) held[f.owner]++; const most = held[1] > held[2] ? 1 : held[2] > held[1] ? 2 : 0;   // (the side with fewer flags bleeds, faster the fewer it has)
    if (most && (this.bled += (held[most] - held[other(most)]) / TICK_RATE / 12) >= 1) { this.bled--; this.tickets[other(most)] = Math.max(0, this.tickets[other(most)] - 1); }
    for (const t of [1, 2]) if (!this.tickets[t] && !this.winner) this.end(other(t));
  }
  end(team) { const { game } = this; this.winner = team; this.left = OVER; finish(game.players.values()); recordBattle(this); report(this); game.log(`[game] ${SIDES[team]} won`); }
  look(now) {
    this.flags.forEach((f, i) => {
      const here = [0, 0, 0], who = []; for (const p of this.game.players.values()) if (p.alive && !p.target && p.s.hp > 0 && !p.s.air && inZone(f, p.s)) { here[p.team]++; who.push(p); } const net = here[2] - here[1]; f.here = here;
      if (this.push && !this.push.open(f)) { /* (nobody takes it now) */ }
      else if (net) { const was = f.hold, way = Math.sign(net); f.hold = Math.max(-100, Math.min(100, f.hold + way * (7 + 3 * Math.min(4, Math.abs(net))) * LOOK / TICK_RATE)); const team = way > 0 ? 2 : 1;
        if (f.owner === other(team) && f.hold * way >= 0) { f.owner = 0; writeFlag(this.game.events.push(), i, 0, team); } if (!f.owner && Math.abs(f.hold) === 100 && Math.abs(was) < 100) { f.owner = team; writeFlag(this.game.events.push(), i, team, team); for (const p of who) if (p.team === team) this.gain(p, POINTS.flag, WHY.FLAG, i); } }
      else if (!here[1] && !here[2] && f.owner && Math.abs(f.hold) < 100) f.hold += (f.owner === 2 ? 1 : -1) * 0.6; f.hold = Math.max(-100, Math.min(100, f.hold));
      // rounds, rockets and grenades at a flag of one's own
      if (now % (LOOK * 12) === 0) for (const p of who) if (p.team === f.owner && !here[other(p.team)] && p.s.hp > 0) for (const k of [1, 2, 3]) { const g = gunIn(p.s, k); if (k === 3 && p.s.smokes < classOf(p.s).smokes && now % (LOOK * 96) === 0) p.s.smokes++; if (!g) { if (p.s.nades < classOf(p.s).nades && now % (LOOK * 96) === 0) p.s.nades++; continue; } const n = k === 3 ? classOf(p.s).rockets : g.spare; if (p.s[SPARE[k]] < n && (k < 3 || now % (LOOK * 48) === 0)) p.s[SPARE[k]] = Math.min(n, p.s[SPARE[k]] + g.mag); if (k === 3 && p.s.nades < classOf(p.s).nades && now % (LOOK * 96) === 0) p.s.nades++; }
    });
  }
  // where cars stand at either base: a few places off the road but close to it, turned the way they drive out (garage.js keeps one there)
  park() {
    const { map } = this.game.current; if (!this.bots.motor.nav || !map.cars?.length || !this.game.garage.on) return;
    this.game.garage.settle(this.bases.map((q) => { const fort = fortAt(map, q); return fort ? yard(fort).cars.map((p) => ({ ...p, near: 4 })) : this.lot(q); }), this.bases);
  }
  // the places for cars round q (a base, or a flag where the attackers of Breakthrough have theirs), the best first
  lot(q) {
    const { map } = this.game.current, { motor } = this.bots, { nav } = motor, { roads } = map.meta, level = (x, z) => [[2, 0], [-2, 0], [0, 2], [0, -2]].every(([p, q]) => Math.abs(heightAt(map, x + p, z + q) - heightAt(map, x, z)) < 0.7);
    const all = [], spots = []; for (let b = -44; b <= 44; b += 4) for (let a = -44; a <= 44; a += 4) { const x = q.x + a, z = q.z + b, k = nav.at(x, z), d = Math.hypot(a, b); if (d < 10 || !nav.open(x, z) || !level(x, z) || Math.min(...motor.ways.map((w) => w?.[k] ?? Infinity)) > 1e5) continue; const off = roads ? offRoad(roads, x, z) : 0; if (roads && off < 1.5) continue; all.push({ x, z, v: Math.abs(d - 24) + Math.min(40, Math.max(0, off - 3) * 1.5) }); }
    for (const o of all.sort((m, n) => m.v - n.v)) { if (spots.length === PARKED) break; if (spots.some((p) => Math.hypot(p.x - o.x, p.z - o.z) < 7.5)) continue; const way = motor.ways.reduce((m, w) => (w && (!m || w[nav.at(o.x, o.z)] < m[nav.at(o.x, o.z)]) ? w : m), null), to = nav.next(way, o.x, o.z, 3) || [0, 0]; spots.push({ x: o.x, z: o.z, yaw: Math.atan2(to[0] - o.x, to[1] - o.z) }); }
    return spots;
  }
  // Breakthrough: the sector half way (parksOf) is the attackers', and from now on their cars and tank come there, by whichever of its flags has most room for
  // them (the one further from the enemy, if it is all the same). Helicopters and boats stay at the base, and so does all that the defenders have
  forward(team) {
    const { garage } = this.game; if (!garage.on || !garage.bases || !this.bots.motor.nav) return; const foe = this.bases[other(team) - 1], half = parksOf(this); let best = null, most = 0;
    for (const f of this.flags) { if (f.sector !== half) continue; const spots = this.lot(f), v = spots.length + Math.hypot(f.x - foe.x, f.z - foe.z) / 1e4; if (spots.length && v > most) { most = v; best = { f, spots }; } } if (best) garage.forward(team, best.f, best.spots);
  }
  // the sides change ends: one base is always a little better than the other
  again() {
    // Readers remain in the roster without spawning a vulnerable soldier.
    // Enter game uses the same server-validated READY as the first deployment.
    for (const p of this.game.players.values()) if (p.review) {
      p.alive = false;
      p.review = false;
    }
    const next = this.game.next?.(); if (next) this.mode = next.mode;
    if (next?.current) return this.game.setMap(next.current);
    this.game.commander.begins(); this.turnRound(); this.bots.motor.relist(); this.bots.craft.lookouts.map = null; this.swap(false); }
  // to the other end of the map. going: the same match goes on (the second round), with everyone's score
  swap(going = true) {
    this.bases = [this.bases[1], this.bases[0]]; if (going && this.push) this.push.round = 2; this.begin(going); for (const h of this.game.current.map.houses?.list || []) h.dark = false; }
  begin(going = false) { if (going) this.lay(); else this.fresh(); const { game } = this; resetFixtures(game.current.map); game.combat.bullets = []; game.combat.nades = []; game.strikes.clear(); game.sentries.clear(); game.charges.clear(); game.screens.clear(); game.ruins.mendAll(); game.packs.clear(); game.packs.open(); game.garage.open(); this.park(); game.guns?.open(); game.fire.open(); for (const p of game.players.values()) { p.s.ride = 0; if (p.alive && !p.target) game.spawn(p, null); } }
  // as many bots as there are empty places, evenly
  fill() {
    if (!this.game.commander.bots) {
      for (const p of [...this.bots.all()]) this.bots.leave(p);
      return;
    }
    if (this.rest === 'away') { for (const p of [...this.bots.all()]) if (!p.bot.called || (p.s.dead && this.game.tick - p.deadAt > 5 * TICK_RATE)) this.bots.leave(p); return; }
    const humans = [this.count(1, false), this.count(2, false)], targets = [0, 0];
    const total = this.size - humans[0] - humans[1];
    for (let i = 0; i < total; i++) {
      const team = humans[0] + targets[0] <= humans[1] + targets[1] ? 0 : 1;
      targets[team]++;
    }
    const have = [0, 0];
    for (const p of this.bots.all()) have[p.team - 1]++;
    // Make room before filling it so the capacity applies even when the teams have changed.
    for (const t of [1, 2]) {
      while (have[t - 1] > targets[t - 1]) {
        this.bots.drop(t);
        have[t - 1]--;
      }
    }
    for (const t of [1, 2]) {
      while (have[t - 1] < targets[t - 1]) {
        this.bots.add(t);
        have[t - 1]++;
      }
    }
  }
}

