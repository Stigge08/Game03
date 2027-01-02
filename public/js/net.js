import { KIND as TANK } from '../../shared/tank.js';
import { kindOf } from '../../shared/vehicles.js';
import { readDepotHealth } from '../../shared/fuel.js';
import { readStats } from '../../shared/statistics.js';
// The player's side of the match, on fieldkit's Connection: predicts the own soldier, corrects it from snapshots and
// hands out the others interpolated. No page code here: the tests run it headless.
import { Connection } from '../../fieldkit/client/connection.js';
import { InputQueue, absorbError, decayError } from '../../fieldkit/client/predict.js';
import { Writer } from '../../fieldkit/wire/codec.js';
import { lerp, lerpAngle } from '../../fieldkit/core/math.js';
import { BTN, CMD, isDown, newSoldier, person, step, windowFor, TICK_RATE } from '../../shared/sim.js';
import { ID } from '../../shared/clips.js';
import { IN } from '../../shared/windows.js';
import { travels } from '../../shared/car.js';
import { standing } from '../../shared/transport.js';
import { outside, planeAt } from '../../shared/plane.js';
import { waveOf } from '../../shared/battle.js';
import { shutOf } from '../../shared/fort.js';
import { decked } from '../../shared/ships.js';
import { ENV_FIELDS, WEATHER } from '../../shared/commander.js';
import { alter, change, setHouses, unpackHouses } from '../../shared/houses.js';
import { readDark, tellDark, readFixtures, tellFixtures } from '../../shared/lights.js';
import { LEFT, VERSION, SNAPSHOT_EVERY, C, S, quantizeInput, writeInput, writePlace, readSelf, readPlayers, readCars, readDown, readFire, readBattle, readPacks, readEvent } from '../../shared/protocol.js';
import { readSentries } from '../../shared/sentry.js';
import { readGuns, tellGuns } from '../../shared/emplacement.js';
import { readCharges } from '../../shared/charges.js';
import { secret } from './secret.js';
export { secret };

class Net extends Connection {
  constructor(h, o) { super(h, { types: { welcome: S.WELCOME, snapshot: S.SNAPSHOT, delta: S.DELTA, pong: S.PONG }, tickMs: 1000 / TICK_RATE, snapshotEvery: SNAPSHOT_EVERY, tokenKey: 'game03.token', ...o }); }
  hello() { return new Writer(64).u8(C.HELLO).u8(VERSION).str(this.token).str(this.name).u8(this.level ?? 1).u8(this.mode ?? 0).str(this.key || '').str(this.match || '').bytes(); }
  readWelcome(r) { return { id: r.u8(), tick: r.u32(), token: r.str(), match: r.str(), matchName: r.str() }; }
  ackMessage(t) { return new Writer(5).u8(C.ACK).u32(t).bytes(); }
  pingMessage() { return new Writer(9).u8(C.PING).f64(performance.now()).bytes(); }
  message(type, r) { if (type === S.SIDE) this.h.side(r.u8(), r.u8(), r.u8()); else if (type === S.STATS) this.h.stats(readStats(r)); else if (type === S.MAP) this.h.map(r.str(), r.str()); else if (type === S.COMMANDER) this.h.commander(r); else if (type === S.HOUSES) this.h.houses(unpackHouses(r.u.subarray(r.o))); else if (type === S.BREAK) { const o = { house: r.u8(), why: r.u8(), x: r.pos(), y: r.pos(), z: r.pos(), list: [] }; for (let n = r.u8(); n > 0; n--) { const b = r.u8(), st = r.u8(); o.list.push([b, st & 3, st & 128 ? r.u32() : 0]); } this.h.broke(o); } else if (type === S.EVENTS) { r.u32(); for (let n = r.u16(); n > 0; n--) this.h.event(readEvent(r)); } else if (type === S.KICK) { this.h.kicked?.(r.str()); this.fail(); } }
}
export class Client {
  // onMap(hash, name): load that map, then call ready(hash, map)
  // onHouses(): other houses on the map than before (shared/houses.js); also when those the server told of take the place of the
  // map file's own, or the picture would go on showing houses that nothing ever hits
  // onBroke(o): blocks of a house were broken: { house, why, x, y, z, list: [[number, state, pieces gone], …], was: [[state, pieces gone] before, …] }
  // onShot(bullet or grenade, soldier): the own soldier fires (predicted); onEvent(e): protocol.js EV
  constructor({ url = null, testing = false, guest = false, onMap, onKick, onStatus, onShot, onEvent, onHouses, onBroke, onSwitch, onLamp, onCommander } = {}) {
    this.kit = 0;   // the class he wants from the next drop on
    this.blood = 0; this.helped = 0; this.squad = null; this.packs = []; this.sentries = []; this.charges = []; this.mends = null; this.onShot = onShot;
    this.onHouses = onHouses; this.onSwitch = onSwitch; this.onLamp = onLamp;   // onSwitch(h): the light in house h was turned on or off
    this.s = newSoldier(); this.map = null; this.alive = false; this.id = 0; this.seq = 0; this.offset = [0, 0, 0]; this.pending = new InputQueue(180); this.last = null; this.hash = null; this.place = null; this.waits = false;   // waits: joined, but he hasn't chosen yet where to drop in; place: where to drop in when the map is ready (null: at its spawn)
    this.guest = guest;
    this.net = new Net({
      side: (why, a, b) => this.sided(why, a, b),
      stats: (data) => { this.statistics = data; },
      welcome: (w) => { this.id = this.s.id = w.id; this.net.match = w.match; this.match = w.matchName; this.seq = 0; this.alive = false; this.pending.clear(); },
      commander: (r) => {
        const state = { leader: r.u8(), weather: r.u8(), minute: r.u16(), level: r.u8(),
          bots: !!r.u8(), capacity: r.u8(), occupied: r.u8(), battle: !!r.u8(), day: r.u8(), lag: r.f64() };
        const first = r.u8(), seed = r.u32(), since = r.f64(); state.sky = first ? { first: WEATHER[first & 127], cold: first > 127, seed, since } : null;
        if (r.u8()) {
          state.at = r.f64();
          state.from = Object.fromEntries(ENV_FIELDS.map((field) => [field, r.f32()]));
        }
        Object.assign(state, { candidate: r.u8(), yes: r.u8(), needed: r.u8(), until: r.u32(), nextVote: r.u32(), people: [] });
        for (let n = r.u8(); n > 0; n--) state.people.push({ id: r.u8(), name: r.str(), flags: r.u8() });
        this.commander = state;
        onCommander?.(state);
      },
      map: (hash, name) => { this.alive = false; this.pending.clear(); if (this.hash === hash && this.map) this.ready(hash, this.map); else { this.map = null; onMap(hash, name); } },
      houses: (list) => { this.built = list; if (this.map) { setHouses(this.map, list); onHouses?.(); } },
      broke: (o) => { const h = this.map?.houses?.list[o.house], b = (h || this.built?.[o.house])?.b; if (!b) return; o.was = o.list.map(([n]) => [b[n]?.st ?? 0, b[n]?.m ?? 0]); if (!h) { alter(b, o.list); return; } o.h = h; change(this.map, h, o.list); onBroke?.(o); },
      snapshot: (r) => this.snapshot(r), event: (e) => onEvent?.(e), kicked: onKick, status: onStatus, disconnected: () => { this.alive = false; this.pending.clear(); },
    }, guest ? { tokenKey: 'game03.guest.token' } : url ? { url } : testing ? { path: '/ws/testing', tokenKey: 'game03.testing.token' } : {});
  }
  // match: the id of the match to join ('': the server chooses); after the welcome this.match is its name
  // level: how good the enemy's bots are to be, if this starts a match (shared/squad.js)
  connect(name, level = 1, mode = 0, match = '') { this.net.match = match; this.net.level = level; this.net.mode = mode; this.net.key = this.guest ? secret(undefined, 'game03.guest.player') : secret(); this.net.connect(name); }
  close() { this.net.close(); }
  // for good: his place is free at once, instead of kept a while for him to come back. then(): the server knows, or it takes too long
  leave(then) { const { ws } = this.net; let gone = false; const go = () => { if (!gone) { gone = true; then(); } }; if (!ws || ws.readyState !== 1) return go(); ws.onclose = go; setTimeout(go, 600); ws.close(LEFT, 'left'); }
  ready(hash, map) { this.hash = hash; this.map = map; if (this.built) { setHouses(map, this.built); this.onHouses?.(); } if (this.waits) return; this.net.send(writePlace(new Writer(32).u8(C.READY).str(hash).u8(this.kit), this.place).bytes()); this.place = null; }
  review() { this.net.send(new Writer(1).u8(C.REVIEW).bytes()); }
  // the first time: he has chosen
  land(place) { this.waits = false; this.landed = true; this.place = place; if (this.map) this.ready(this.hash, this.map); }
  drop(place) { if (this.alive) this.net.send(writePlace(new Writer(8).u8(C.DROP).u8(this.kit), place).bytes()); }
  input(raw) {   // once a tick
    if (!this.alive || !this.map || this.net.state !== 'open') return false;
    if (raw.buttons & BTN.JUMP && !raw.cmd && this.glass) { const w = windowFor(this.map, this.s, raw); if (w?.id === IN && this.glass(w.h, w.n)) raw = { ...raw, cmd: CMD.SMASH }; }   // (a window he can't run through is knocked in first. glass(house, block): only the picture knows)
    const see = Math.round(this.seen() * 4), i = quantizeInput({ ...raw, seq: ++this.seq, see }); i.at = see / 4; step(this.map, this.s, i, this.onShot); this.pending.push(i);
    const l = this.pending.list.slice(-3), w = new Writer(40).u8(C.INPUT).u8(l.length); for (const q of l) writeInput(w, q); this.net.send(w.bytes()); return true;
  }
  say(what, flag = 255) { if (this.alive) this.net.send(new Writer(3).u8(C.ORDER).u8(what).u8(flag).bytes()); }   // (to the squad: SAY in shared/squad.js, and the flag it is about)
  command(action, target = 0, settings) {
    const w = new Writer(8).u8(C.COMMAND).u8(action).u8(target);
    if (settings) w.u8(settings.level).u8(settings.bots).u8(settings.capacity).u16(settings.minute).u8(settings.day);
    this.net.send(w.bytes());
  }
  authorize(began, yes) { this.net.send(new Writer(6).u8(C.RESORT).u32(began).u8(+yes).bytes()); }
  joinSquad(k) { this.net.send(new Writer(2).u8(C.SQUAD).u8(k).bytes()); }   // (would rather be in that one, 0 to 7: the server decides)
  chooseSide(team) { this.asked = team; this.refused = null; this.net.send(new Writer(2).u8(C.SIDE).u8(team).bytes()); }   // (1 or 2, or 0: by chance)
  // the server's answer: taken out of the field, he chooses anew where to drop in
  sided(why, a, b) { this.refused = why ? { why, a, b, at: performance.now() } : null; if (!why && b && !this.waits) { this.waits = true; this.alive = false; this.pending.clear(); } this.onSide?.(why); }
  seen() { return Math.max(0, this.net.serverTick() - this.net.interpDelay()); }   // the tick the others are drawn at
  snapshot(r) {
    const tick = r.u32(), me = readSelf(r), players = readPlayers(r), cars = readCars(r), down = readDown(r), fire = readFire(r), battle = readBattle(r); this.packs = readPacks(r); this.sentries = readSentries(r); this.charges = readCharges(r); const guns = readGuns(r), dark = readDark(r), damage = readFixtures(r); this.depotHealth = readDepotHealth(r); if (this.map) { const was = !this.lit; this.lit = true; for (const h of tellDark(this.map, dark)) if (!was) this.onSwitch?.(h); tellFixtures(this.map, damage, was ? null : this.onLamp); tellGuns(this.map, guns); this.map.sentries = this.sentries; this.map.charges = this.charges; } this.mends = me.mends; this.last = { tick, players, cars, down, battle }; this.battle = battle; this.team = this.s.team = players.get(this.id)?.team || 0; this.net.pushSnapshot(this.last);
    if (!this.map) return;
    this.map.wave = battle?.push ? waveOf(battle, battle.push.began) : null;   // (how the planes fly)
    if (battle) decked(this.map, battle.flags); this.map.shut = shutOf(this.map, battle);
    const riders = new Set();
    for (const car of cars) car.seats.forEach((id, seat) => { if (car.botSeats & (1 << seat)) riders.add(id); });
    this.map.isBot = (id) => riders.has(id);
    this.map.cars = cars.map((c) => ({ ...c, seats: [...c.seats], load: c.kind ? c.load : [...c.load] })); if (this.map.trees) this.map.trees.down = new Map(down); this.map.fire = fire; this.map.teamOf = (id) => players.get(id)?.team || 0; const near = [...players.values()].filter((p) => p.alive && !p.dead && !p.air && !p.ride).map((p) => person(p.id, p.team, p, isDown(p))); this.map.people = () => near;   // (to walk into, and to drive on from here)
    const was = this.alive, { x, y, z } = this.s; this.alive = me.alive; this.squad = me.squad; if (!me.alive) { this.pending.clear(); return; }
    this.pending.ack(me.lastSeq); this.blood = me.blood; this.helped = me.helped; Object.assign(this.s, me.s); if (me.car) Object.assign(this.map.cars[me.s.ride - 1], me.car); this.pending.replay((i) => step(this.map, this.s, i));
    if (was) { absorbError(this.offset, x - this.s.x, y - this.s.y, z - this.s.z, 3); this.error = Math.hypot(x - this.s.x, y - this.s.y, z - this.s.z); } else this.offset.fill(0);
  }
  frame(dt) { decayError(this.offset, Math.exp(-dt * 12)); }
  // the cars as they are drawn: the one we drive as predicted, the rest as the others are, a moment ago
  cars() {
    const pair = this.net.sample(this.seen()); if (!pair || !this.map?.cars) return []; const [a, b, k] = pair, own = this.alive && this.s.ride && !this.s.seat ? this.s.ride - 1 : -1;
    return b.cars.map((q, i) => {
      const p = a.cars[i], continuous = p && p.kind === q.kind && Math.hypot(p.x - q.x, p.z - q.z) <= 6;
      if (i === own && this.map.cars[i]) {
        const c = this.map.cars[i];
        // The hull is predicted locally. A different gunner's aim arrives only at snapshot rate.
        if (continuous && c.kind === TANK && c.seats[1] && p.seats[1] === c.seats[1] && q.seats[1] === c.seats[1]) {
          return { ...c, gy: lerpAngle(p.gy, q.gy, k), gp: lerp(p.gp, q.gp, k) };
        }
        c.travel = travels(c);
        return c;
      }
      if (!continuous) return q;
      const s = p.qx * q.qx + p.qy * q.qy + p.qz * q.qz + p.qw * q.qw < 0 ? -k : k, j = 1 - k, o = { ...q };
      for (const f of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'steer', ...kindOf(q).blend]) o[f] = lerp(p[f], q[f], k);
      for (const f of ['qx', 'qy', 'qz', 'qw']) o[f] = p[f] * j + q[f] * s;
      const l = Math.hypot(o.qx, o.qy, o.qz, o.qw) || 1;
      for (const f of ['qx', 'qy', 'qz', 'qw']) o[f] /= l;
      if (q.kind === TANK) o.gy = lerpAngle(p.gy, q.gy, k);
      if (!q.kind) o.travel = q.travel.map((t, w) => lerp(p.travel[w], t, k)); return o;
    });
  }
  // the trees that lie, as they are drawn: those we run down fall at once, the others' with their cars
  felled() {
    const T = this.map?.trees, pair = T && this.net.sample(this.seen()); if (!pair) return null; const own = this.alive && this.s.ride && !this.s.seat, out = new Map(pair[0].down); for (const [k, b] of T.down) if (own || this.lay?.has(k)) out.set(k, b); return (this.lay = out);
  }
  *others() {   // everyone else as they were a moment ago
    const t = this.seen(), pair = this.net.sample(t); if (!pair) return; const [a, b, k] = pair; const P = []; let cars = null;
    // those in the plane are told by where in it they stand; they are drawn with the plane, and are where it is
    const aboard = (o) => { if (o.hold) { cars ??= this.cars(); const c = cars[o.ride - 1], ox = o.x, oz = o.z; if (!c || c.kind !== 3) return o; const [x, y, z] = standing(c, { ox, oz, hang: o.y }); return { ...o, x, y, z, ox, oz, hang: o.y }; } if (o.air !== 1) return o; const n = o.y > 0.5 ? 1 : 0; P[n] ??= planeAt(t, this.map.half, this.map.wave, n); const ox = o.x, oz = o.z; return { ...o, ...outside(P[n], ox, oz), ox, oz, plane: n }; };   // (y: which plane)
    for (const [id, q] of b.players) {
      if (id === this.id || !q.alive) continue; const p = a.players.get(id); if (!p || !p.alive || (p.air === 1) !== (q.air === 1) || p.hold !== q.hold || Math.hypot(p.x - q.x, p.z - q.z) > (q.air > 1 ? 30 : 5)) { yield aboard(q); continue; }
      const o = { ...p, x: lerp(p.x, q.x, k), y: lerp(p.y, q.y, k), z: lerp(p.z, q.z, k), vx: lerp(p.vx, q.vx, k), vz: lerp(p.vz, q.vz, k), yaw: lerpAngle(p.yaw, q.yaw, k), aimYaw: lerpAngle(p.aimYaw, q.aimYaw, k), aimPitch: lerp(p.aimPitch, q.aimPitch, k) };
      // a clip that turned the soldier hands over in one frame: no sliding between the two headings
      if (p.act !== q.act && (p.act === 17 || p.act === 18)) o.yaw = p.yaw;
      if (p.act !== q.act && (p.act === ID.downed || q.act === ID.downed)) { o.x = p.x; o.y = p.y; o.z = p.z; o.yaw = p.yaw; }   // (nor when he falls, or turns over to sit)
      if (p.act === q.act && q.actT >= p.actT) o.actT = lerp(p.actT, q.actT, k); else if (p.act) o.actT = p.actT + k * (b.tick - a.tick);
      yield aboard(o);
    }
  }
}
