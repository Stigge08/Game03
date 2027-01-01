// Match authority and ballots. Keep player objects in ballots so reused wire IDs cannot inherit votes.
import { Writer } from '../fieldkit/wire/codec.js';
import { COMMAND, WEATHER, LIMIT, CAPACITIES, AUTO_TIME, ENV_FIELDS, matchWeatherAt } from '../shared/commander.js';
import { DAY, DAYS, lagFor } from '../shared/weather.js';
import { LEVELS } from '../shared/squad.js';
import { S } from '../shared/protocol.js';
import { TICK_RATE } from '../shared/sim.js';

export class Commander {
  constructor(game) {
    this.game = game;
    this.people = new Set();
    this.requests = new Set();
    this.weather = 0;
    this.minute = AUTO_TIME;
    this.day = DAY;   // minutes a day and night take, and what is put on the clock so that a change makes no jump
    this.lag = 0;
    this.sky = null;   // what this battle began with (skies.js)
    this.capacity = game.battle?.size ?? LIMIT;
    this.bots = !!game.battle;
    this.vote = null;
    this.nextVote = 0;
  }
  join(p) {
    this.people.add(p);
    this.leader ??= p;
    this.tell();
  }
  leave(p) {
    this.people.delete(p);
    this.requests.delete(p);
    if (p === this.leader) this.assign(this.people.values().next().value);
    if (p === this.vote?.candidate) this.vote = null;
    this.vote?.yes.delete(p);
    if (!this.people.size) {
      this.nextVote = 0;
    }
    this.resolve();
    this.tell();
  }
  // a battle begins: another hour and other weather, if this server draws them (game.skies). What the commander has chosen stays
  begins(skies = this.game.skies) {
    const { game } = this; if (!skies) return;
    this.sky = skies.next(game.current.map.meta.look, game.tick / TICK_RATE, this.day); this.lag = this.sky.lag; this.from = null; if (game.fire) game.fire.weather = null; this.tell();
    game.log(`[game] begins with ${this.sky.first}${this.sky.cold ? ', snow on the ground' : ''}, at ${Math.floor((this.sky.hour + 24) % 24)} o'clock`);
  }
  // the last one has left for good: whoever comes next finds everything as it is without a commander
  reset() {
    this.weather = 0;
    this.minute = AUTO_TIME;
    this.lag = this.sky ? lagFor(this.game.tick / TICK_RATE, this.day, this.lag, DAY) : 0;
    this.day = DAY;
    this.from = null;
    this.at = 0;
    this.capacity = this.game.battle?.full ?? LIMIT;
    this.bots = !!this.game.battle;
    this.nextVote = 0;
    this.game.fire.weather = null;
    const { battle } = this.game;
    if (!battle) return;
    battle.size = this.capacity;
    battle.level = this.game.level ?? 1;
    battle.rest = '';
    if (!this.game.keeps) battle.kept.clear();   // (a battle that goes on knows them again)
    battle.fill();
    for (const bot of battle.bots.all()) battle.bots.tune(bot);
  }
  assign(p) {
    this.leader = p;
    this.requests.clear();
    this.vote = null;
  }
  get occupied() {
    let count = 0;
    for (const p of this.game.players.values()) if (!p.bot) count++;
    return count;
  }
  get needed() {
    return Math.max(2, Math.floor(this.people.size / 2) + 1);
  }
  resolve() {
    if (this.vote?.yes.size >= this.needed) this.assign(this.vote.candidate);
  }
  update() {
    if (this.vote && this.game.tick >= this.vote.until) {
      this.vote = null;
      this.tell();
    }
  }
  message(p, r) {
    if (!this.people.has(p)) return;
    const action = r.u8(), target = r.u8();
    if (action === COMMAND.OPTIONS && p === this.leader) {
      const battle = this.game.battle;
      const level = r.u8(), bots = r.u8(), capacity = r.u8(), minute = r.u16(), day = r.u8();
      if (WEATHER[target] === undefined || !DAYS.includes(day) || !LEVELS[level] || bots > 1 ||
        !CAPACITIES.includes(capacity) || capacity < this.occupied || (minute >= 24 * 60 && minute !== AUTO_TIME)) return;
      if (target !== this.weather || minute !== this.minute) {
        const now = this.game.tick / TICK_RATE;
        this.from = matchWeatherAt(now, this);
        this.at = now;
        this.weather = target;
        this.minute = minute;
        this.game.fire.weather = null;
      }
      if (day !== this.day) {
        this.lag = lagFor(this.game.tick / TICK_RATE, this.day, this.lag, day);
        this.day = day;
      }
      const refill = capacity !== this.capacity || !!bots !== this.bots;
      this.capacity = capacity;
      this.bots = !!battle && !!bots;
      if (battle) {
        battle.size = capacity;
        battle.level = level;
        if (refill) battle.fill();
        for (const bot of battle.bots.all()) battle.bots.tune(bot);
      }
    } else if (action === COMMAND.REQUEST && p !== this.leader) {
      this.requests.add(p);
    } else if (action === COMMAND.CANCEL && p !== this.leader) {
      this.requests.delete(p);
    } else if (action === COMMAND.TRANSFER && p === this.leader) {
      const candidate = [...this.requests].find((q) => q.id === target);
      if (!candidate) return;
      this.assign(candidate);
    } else if (action === COMMAND.PROPOSE && p !== this.leader && !this.vote &&
      this.people.size >= 3 && this.game.tick >= this.nextVote) {
      const candidate = [...this.people].find((q) => q !== this.leader && q.id === target);
      if (!candidate) return;
      this.vote = { candidate, yes: new Set([p]), until: this.game.tick + 30 * TICK_RATE };
      this.nextVote = this.game.tick + 60 * TICK_RATE;
    } else if (action === COMMAND.VOTE && this.vote && p !== this.leader && target < 2) {
      if (target) this.vote.yes.add(p);
      else this.vote.yes.delete(p);
      this.resolve();
    } else return;
    this.tell();
  }
  tell() {
    const { battle } = this.game, v = this.vote;
    const w = new Writer(128).u8(S.COMMANDER).u8(this.leader?.id || 0).u8(this.weather)
      .u16(this.minute).u8(battle?.level ?? 1).u8(this.bots).u8(this.capacity).u8(this.occupied).u8(!!battle).u8(this.day).f64(this.lag)
      .u8(this.sky ? WEATHER.indexOf(this.sky.first) | (this.sky.cold ? 128 : 0) : 0).u32(this.sky?.seed || 0).f64(this.sky?.since || 0)
      .u8(!!this.from);
    if (this.from) {
      w.f64(this.at);
      for (const field of ENV_FIELDS) w.f32(this.from[field]);
    }
    w.u8(v?.candidate.id || 0).u8(v?.yes.size || 0).u8(this.needed)
      .u32(v?.until || 0).u32(this.nextVote).u8(this.people.size);
    for (const p of this.people) {
      w.u8(p.id).str(p.name).u8((this.requests.has(p) ? 1 : 0) | (v?.yes.has(p) ? 2 : 0));
    }
    const message = w.bytes();
    for (const p of this.people) p.conn?.send(message);   // (made-up people of the testing list have none)
  }
}
