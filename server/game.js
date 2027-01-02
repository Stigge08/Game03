// The match: who is here, each one's soldier, and what everyone is told. Clients send inputs, never positions.
import { randomBytes } from 'node:crypto';
import { Reader, Writer } from '../fieldkit/wire/codec.js';
import { EventQueue, SnapshotSession, createNetStats } from '../fieldkit/server/session.js';
import { packHouses, setHouses } from '../shared/houses.js';
import { writeDepotHealth } from '../shared/fuel.js';
import { writeDark, writeFixtures } from '../shared/lights.js';
import { CMD, intoWater, landing, newSoldier, person, spawnSoldier, step, TICK_RATE } from '../shared/sim.js';
import { Garage } from './garage.js';
import { Commander } from './commander.js';
import { Battle } from './battle.js';
import { Wildfire } from './wildfire.js';
import { CALM, Combat, WAIT, ticksBack } from './combat.js';
import { decide } from './last-resort.js';
import { Strikes } from './strikes.js';
import { Ruins } from './ruins.js';
import { board } from '../shared/sky.js';
import { Packs } from './packs.js';
import { Sentries } from './sentries.js';
import { Emplacements } from './emplacements.js';
import { writeGuns } from '../shared/emplacement.js';
import { Charges } from './charges.js';
import { Screens } from './screens.js';
import { Barrels } from './barrels.js';
import { Depots } from './depots.js';
import { Repairs } from './repairs.js';
import { writeSentries } from '../shared/sentry.js';
import { writeCharges } from '../shared/charges.js';
import { kitFrom } from '../shared/classes.js';
import { Practice } from './practice.js';
import { leave, movedTo, sit } from '../shared/car.js';
import { LEFT, VERSION, SNAPSHOT_EVERY, C, S, readInput, readPlace, writeSelf, writePlayer, writeCars, writeDown, writeFire, writeBattle, writePacks } from '../shared/protocol.js';

const TYPES = { events: S.EVENTS, snapshot: S.SNAPSHOT, delta: S.DELTA };

export class Game {
  // map: { hash, map } (server/maps.js)
  // guarded: a fault in one part of the match is written down and the rest goes on (tests leave it out, so that they fail)
  // practice: how many practice soldiers; harmless: see combat.js; battle: soldiers in all, in two sides (0: no sides)
  constructor(current, { log = () => {}, practice = 0, harmless = false, cars = true, battle = 0, luck = Math.random, guarded = false, ends = new Map(), skies = null } = {}) { this.current = current; this.skies = skies; this.ends = ends;   // (ends: from which end each map was last fought over: turnRound in battle.js)
    this.log = log; this.guarded = guarded; this.faults = new Map(); this.tick = 0; this.players = new Map(); this.events = new EventQueue(256); this.stats = createNetStats(); this.quiet = new Uint8Array(0); this.combat = new Combat(this, { harmless }); this.garage = new Garage(this, cars); this.practice = new Practice(this, practice); this.fire = new Wildfire(this, luck); this.strikes = new Strikes(this, luck); this.ruins = new Ruins(this, luck); this.packs = new Packs(this); this.sentries = new Sentries(this); this.charges = new Charges(this); this.screens = new Screens(this); this.depots = new Depots(this); this.barrels = new Barrels(this); this.repairs = new Repairs(this); this.battle = battle ? new Battle(this, battle, luck) : null; this.commander = new Commander(this); this.battle?.open(); this.packs.open(); this.guns = new Emplacements(this); this.riders(current.map);
    current.map.people = this.people = () => [...this.players.values()].filter((p) => p.alive && !p.s.dead && !p.s.air && !p.s.ride).map((p) => person(p.id, p.team, p.s, p.s.hp === 0));   // (whom one can help up: sim.js)
    }
  riders(map) {
    map.flick = (h, s) => { if (!this.players.get(s.id)?.bot) h.dark = !h.dark; };   // (a light switch, shared/lights.js: bots leave them alone)
    const opened = new WeakMap(); map.entered = (h, n) => { if (!opened.has(h)) opened.set(h, new Set()); opened.get(h).add(n); }; map.opened = (h, n) => !!opened.get(h)?.has(n);   // (windows somebody went through, windows.js: bots don't knock those in again)
    map.teamOf = (id) => this.players.get(id)?.team || 0;
    map.isBot = (id) => !!this.players.get(id)?.bot;
    map.moveRider = (id, seat) => {
      const p = this.players.get(id);
      if (!p?.bot) return;
      p.bot.trip = p.bot.in = p.bot.request = null;
      if (seat >= 0) movedTo(map,p.s,seat);
      else {
        const c = map.cars[p.s.ride-1];
        leave(map,p.s,true,!c.kind && Math.hypot(c.vx,c.vz)>1);
        p.bot.noCar = this.tick + 25*TICK_RATE;
        p.s.grab = 0;
      }
    };
  }
  setMap(current) { this.tellBroken();   // everyone loads it and starts again at its spawn
    this.current = current; this.log(`[game] map ${current.map.meta.name} (${current.hash})`);
    for (const p of this.players.values()) { p.alive = false; p.conn?.send(this.mapMessage()); p.conn?.send(this.housesMessage()); }
    this.combat.bullets = []; this.combat.nades = []; this.combat.later = []; this.strikes.clear(); this.packs.clear(); this.sentries.clear(); this.charges.clear(); this.screens.clear(); this.depots.open(); this.barrels.open(); this.ruins.open(); for (const p of this.players.values()) p.s.ride = p.s.air = 0; this.garage.open(); this.fire.open(); this.riders(current.map); current.map.people = this.people; this.battle?.open(); this.packs.open(); this.guns.open(); if (this.battle) for (const p of this.players.values()) if (p.bot) p.alive = false; this.commander.begins();
  }
  mapMessage() { return new Writer(64).u8(S.MAP).str(this.current.hash).str(this.current.map.meta.name).bytes(); }
  housesMessage() { return new Writer(64).u8(S.HOUSES).raw(packHouses(this.current.map.houses?.list || [])).bytes(); }
  breakMessage(n, list, why, [x, y, z]) { const w = new Writer(32 + list.length * 6).u8(S.BREAK).u8(n).u8(why).pos(x).pos(y).pos(z).u8(list.length); for (const [b, st, m] of list) { w.u8(b).u8(st | (m ? 128 : 0)); if (m) w.u32(m); } return w.bytes(); }   // (list: blocks of house n as they are now, shared/houses.js `change`; why: ruins.js)
  // (after the snapshot that tells of the blast: the wall is still there when the blast is drawn)
  broken(m) { (this.breaks ??= []).push(m); }
  tellBroken() { if (!this.breaks?.length) return; for (const p of this.players.values()) for (const m of p.conn ? this.breaks : []) p.conn.send(m); this.breaks.length = 0; }
  // other houses on the map than before: everyone is told, and the bots find their ways round them
  build(list) { this.tellBroken(); setHouses(this.current.map, list); this.battle?.rebuilt(); for (const p of this.players.values()) p.conn?.send(this.housesMessage()); }
  // His class (p.kit, what he last asked for) becomes the soldier's here and nowhere else.
  // place: where the player asked to drop in; null: at the map's spawn, a little apart from the others
  spawn(p, place) {
    if (this.solo && !p.bot && this.battle.rest === 'away' && !place) {
      p.dropAt = this.tick;
      p.s.kit = p.kit;
      this.combat.fresh(p);
      spawnSoldier(p.s, this.current.map, [0, 0], this.solo.field());
      p.alive = true;
      return;
    }
    if (!this.battle?.winner && !p.bot && !p.target) p.played = true;
    p.dropAt = this.tick; p.s.kit = p.kit; this.combat.fresh(p); const push = this.battle?.push; if (push && (place?.plane ? p.team !== push.side : !place && push.flies(p))) place = place ? null : { plane: true }; const asked = place?.mate && this.players.get(place.mate); if (this.battle && !place?.plane) place = this.battle.where(p, place); if (place?.plane) { const c = p.s.ride && this.current.map.cars?.[p.s.ride - 1]; if (c && c.seats[p.s.seat] === p.id) c.seats[p.s.seat] = 0; board(this.current.map, p.s, this.tick); p.alive = true; return; } if (!this.battle && place?.mate) place = null; if (place) { spawnSoldier(p.s, this.current.map, [0, 0], place.seat || place.indoors || place.swims ? place : landing(this.current.map, place.x, place.z)); if (place.swims) { p.s.y = Math.fround(place.y); intoWater(p.s); } if (place.seat) sit(this.current.map, p.s, place.seat); else this.battle?.face(p, asked); p.alive = true; return; }   // (straight into a mate's car: squads.js)
    const a = p.id * 2.4, r = p.id === 1 ? 0 : 1.2 + (p.id % 5) * 0.35; spawnSoldier(p.s, this.current.map, [Math.sin(a) * r, Math.cos(a) * r * 0.6]); p.alive = true;
  }
  add(name, conn) {
    let id = 1; while (this.players.has(id)) id++;
    const p = { id, name, conn, kit: 0, s: newSoldier(), alive: false, team: 0, kills: 0, falls: 0, score: 0, lastSeq: 0, budget: TICK_RATE, token: randomBytes(12).toString('hex'), events: new EventQueue(32), session: new SnapshotSession(conn, { types: TYPES, stats: this.stats }) }; p.s.id = id;
    this.players.set(id, p); return p;
  }
  // One part of the match's work. When it fails, everyone still gets to hear how the match goes: without that, one bad shot
  // that was tried again every tick kept out whoever joined, for ever
  part(name, work) {
    if (!this.guarded) return work(); try { return work(); } catch (e) { const f = this.faults.get(e.message) || { n: 0, at: -Infinity }; f.n++; this.faults.set(e.message, f); if (this.tick - f.at > TICK_RATE * 10) { f.at = this.tick; this.log(`[game] fault in ${name} (${f.n} times)`, e); } }
  }
  update() {
    this.tick++; for (const name of ['commander', 'garage', 'practice', 'battle', 'strikes', 'sentries', 'guns', 'screens', 'charges', 'combat', 'packs', 'repairs', 'ruins', 'depots', 'barrels', 'fire']) if (this[name]) this.part(name, () => this[name].update());
    for (const p of this.players.values()) p.budget = Math.min(TICK_RATE, p.budget + 1.05);   // (inputs carry a tick each: no more than time allows)
    for (const p of this.players.values()) if (p.alive && p.s.air && !p.bot && this.tick - (p.steppedAt || 0) > TICK_RATE / 2) step(this.current.map, p.s, { mx: 0, mz: 0, yaw: p.s.aimYaw, pitch: 0, buttons: 0, cmd: 0, at: this.tick });   // (nothing heard from him: he falls all the same)
    if (this.tick % SNAPSHOT_EVERY) return;
    const common = new Writer(1024).u8(this.players.size); for (const p of this.players.values()) writePlayer(common, p); this.garage.told(); writeCars(common, this.current.map.cars, this.current.map.isBot); writeDown(common, this.current.map.trees); writeFire(common, this.current.map.fire); writeBattle(common, this.battle); writePacks(common, this.packs.list); writeSentries(common, this.sentries.list); writeCharges(common, this.charges.list, this.current.map.cars); writeGuns(common, this.guns.list); writeDark(common, this.current.map); writeFixtures(common, this.current.map); writeDepotHealth(common, this.current.map, this.ruins);
    const body = common.bytes();
    for (const p of this.players.values()) if (p.conn) p.session.flush(this.tick, this.events, p.events, (w) => { p.told = this.battle?.squads.told(p); p.mends = this.repairs.told(p); p.car = this.current.map.cars[p.s.ride - 1]; writeSelf(w, p); }, body);
    this.events.reset(); this.tellBroken();
  }
  message(p, data) {
    const r = new Reader(data), type = r.u8();
    if (type === C.INPUT) {
      for (let n = r.u8(); n > 0; n--) { const i = readInput(r); if (i.seq <= p.lastSeq || p.budget < 1) continue; p.budget--; p.lastSeq = i.seq; i.at = this.tick - ticksBack(this.tick, i.see); p.steppedAt = this.tick; if (i.cmd === CMD.GRENADE && p.s.ride) this.screens.asked(p); if (p.alive) step(this.current.map, p.s, i, (b) => this.combat.shoot(p, b, ticksBack(this.tick, i.see))); }
    } else if (type === C.ACK) p.session.ack(r.u32());
    else if (type === C.PING) p.conn.send(new Writer(17).u8(S.PONG).f64(r.f64()).f64(this.tick).bytes());
    else if (type === C.REVIEW && this.battle?.winner) p.review = true;
    else if (type === C.READY && r.str() === this.current.hash && !p.alive) { p.kit = kitFrom(r.u8()); this.spawn(p, readPlace(r)); this.battle?.arrived(p); }
    else if (type === C.RESORT) decide(this.battle?.push, p, r.u32(), r.u8() === 1);
    else if (type === C.ORDER) this.battle?.squads.say(p, r.u8(), r.u8());
    else if (type === C.COMMAND) this.commander.message(p, r);
    else if (type === C.SQUAD) this.battle?.squads.change(p, r.u8());
    else if (type === C.SIDE && this.battle && !this.solo) p.conn.send(new Writer(4).u8(S.SIDE).raw(Uint8Array.from(this.battle.squads.cross(p, r.u8()))).bytes());
    else if (type === C.DROP && p.alive && (!p.s.air || p.s.dead) && this.tick - p.dropAt >= TICK_RATE / 2 && (p.s.dead ? this.tick - p.deadAt >= WAIT : p.s.hp > 0 && this.tick - p.hurtAt > CALM)) { p.kit = kitFrom(r.u8()); this.spawn(p, readPlace(r)); }   // (alive too, for trying the map, but not to get out of a fight)
  }
  refuse(conn, why, code) { conn.send(new Writer(32).u8(S.KICK).str(why).bytes()); conn.close(code, why); }
  // match: which of the server's it is (matches.js)
  // keeps: the battle goes on as it is when somebody comes, and nobody starts it by being the first; begins: it does start anew once, for the first one who drops in;
  // next(): what is played after this battle; owner: the key of the player who opened the match; level: how good its bots are without a commander's word
  connect(conn, match = null) {
    let p = null;
    const hello = setTimeout(() => { if (!p) conn.close(4001, 'no hello'); }, 8000);
    conn.on('message', (data, binary) => {
      if (!binary) return conn.close(1003, 'binary only');
      try {
        if (p) return p.conn === conn ? this.message(p, data) : undefined;
        const r = new Reader(data);
        if (r.u8() !== C.HELLO) return conn.close(4001, 'expected hello');
        if (r.u8() !== VERSION) { conn.send(new Writer(32).u8(S.KICK).str('out of date').bytes()); return conn.close(4002, 'version'); }
        const token = r.str(), clean = r.str().replace(/[^\p{L}\p{N} ._-]/gu, '').trim();
        const name = clean.endsWith('-Guest') && clean.length <= 22 ? clean : clean.slice(0, 16) || 'Soldier', level = r.u8(), mode = r.u8(), said = r.str(), key = /^[0-9a-f]{32}$/.test(said) ? said : '', all = [...this.players.values()];
        // the same page again (token), or the same player (key) whose place is still kept for ten seconds. A key someone is playing with counts for nothing: he gets a soldier of his own
        const known = key && all.find((q) => q.key === key); p = (token && all.find((q) => q.token === token)) || (known?.away ? known : null);
        if (p) { const old = p.conn; p.conn = conn; p.away = false; p.name = name; p.session = new SnapshotSession(conn, { types: TYPES, stats: this.stats }); p.alive = false; if (old && old !== conn) old.close(4003, 'resumed elsewhere'); }
        else if (this.commander.occupied >= this.commander.capacity) { conn.send(new Writer(32).u8(S.KICK).str('server full').bytes()); return conn.close(4004, 'full'); }
        else { p = this.add(name, conn); p.key = known ? '' : key; if (this.battle && !this.solo && !this.keeps && this.commander.occupied === 1) this.battle.start(level, mode); this.battle?.enlist(p); this.battle?.fill(); this.log(`[game] ${name} joined (${this.players.size})`); }
        p.lastSeq = 0; clearTimeout(hello);
        conn.send(new Writer(64).u8(S.WELCOME).u8(p.id).u32(this.tick).str(p.token).str(match?.id || '').str(match?.name || '').bytes()); conn.send(this.mapMessage()); conn.send(this.housesMessage()); this.commander.join(p); if (this.owner && p.key === this.owner) { this.owner = ''; if (this.commander.leader !== p) { this.commander.assign(p); this.commander.tell(); } }
      } catch (e) { this.log(`[game] closed on ${p?.name || 'someone new'}: ${e.stack}`); conn.close(4000, 'bad message'); }   // (what the message itself set off counts too: a fault in spawn, say)
    });
    conn.on('close', (code) => {   // ten seconds to come back, unless he left for good
      clearTimeout(hello); if (!p || p.conn !== conn || this.solo) return; const gone = p; gone.away = true; this.commander.leave(gone);
      const out = () => { if (gone.conn === conn && this.players.get(gone.id) === gone) { this.garage.out(gone); this.battle?.remember(gone); this.players.delete(gone.id); if (this.commander.occupied) this.battle?.fill(); else this.commander.reset(); this.commander.tell(); this.log(`[game] ${gone.name} left (${this.players.size})`); } }; if (code === LEFT) out(); else setTimeout(out, 10000).unref?.();
    });
  }
}
