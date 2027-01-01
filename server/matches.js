// The matches that run on this server. The first is always there and goes on whether anybody plays or not; when a battle is
// over the next one has a mode and a map drawn by lot. The others were started by players: they belong to whoever commands them
// (commander.js, the next human inherits it) and end when nobody has been in them for CLOSES seconds.
import { randomBytes } from 'node:crypto';
import { decodeMap } from '../shared/terrain.js';
import { Reader } from '../fieldkit/wire/codec.js';
import { BREAKTHROUGH, MODES } from '../shared/battle.js';
import { LEVELS } from '../shared/squad.js';
import { C, VERSION } from '../shared/protocol.js';
import { CLASSES } from '../shared/classes.js';
import { hourAt, weatherAt, weatherOn } from '../shared/weather.js';
import { TICK_RATE } from '../shared/sim.js';
import { Game } from './game.js';
import { prepare } from './maps.js';
import { Testing } from './testing.js';

export const CLOSES = 120, MOST = 4, LONGEST = 28, MAIN = 'Main battle';   // CLOSES: s an empty match of a player's stays; MOST: matches at once, the first included, if nothing else is said
export const matchName = (text) => String(text ?? '').replace(/[^\p{L}\p{N} ._'’-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, LONGEST).trim();
// what comes next: any map in any mode it is ready for (modes(map): their numbers), but never the same for a third time in a row. last: the ones before, the newest last
export function draw(maps, last, luck = Math.random, modes = () => MODES.map((_, mode) => mode)) {
  const all = maps.flatMap((map) => modes(map).map((mode) => ({ map, mode }))), same = (a, b) => a && b && a.map === b.map && a.mode === b.mode, [x, y] = last.slice(-2), open = all.length > 1 && same(x, y) ? all.filter((q) => !same(q, y)) : all;
  return open[Math.min(open.length - 1, Math.floor(luck() * open.length))];
}
export class Matches {
  // options: for each Game; keeps: the first match goes on as it is when somebody comes, and is drawn by lot (otherwise the first person there starts it);
  // pauses: it stands still while nobody is in it (npm run dev)
  constructor(store, { map, dev = false, most = MOST, keeps = false, pauses = false, profiles = null, luck = Math.random, log = () => {}, ...options }) {
    Object.assign(this, { store, dev, most, keeps, pauses, profiles, luck, log, options }); this.list = []; this.last = []; this.ends = new Map();
    const first = map || !keeps || !store.names('official').length ? null : this.lot();   // (no map asked for: the first battle is drawn by lot, as those after it)
    this.main = this.open(MAIN, prepare(store.read(first?.map || map || store.names('official')[0])), true);
    if (keeps && this.main.game.battle) { this.main.game.keeps = true; this.main.game.next = () => this.next(); const q = first || this.lot(); this.main.game.battle.start(1, q.mode); }
  }
  open(name, current, main = false) {
    const game = new Game(current, { ...this.options, ends: this.ends, log: main ? this.log : (text, ...more) => this.log(`${name}: ${text}`, ...more) }); if (this.profiles) game.profiles = this.profiles;
    const m = { id: main ? 'main' : randomBytes(4).toString('hex'), name, main, game, empty: 0, testing: this.dev ? new Testing(game) : null }; this.list.push(m); return m;
  }
  // the same map for a match of its own: what is packed is shared, what breaks is not
  fresh(name) { const bytes = this.store.read(name), had = this.list.find((m) => Buffer.compare(m.game.current.bytes, bytes) === 0)?.game.current; return had ? { ...had, map: decodeMap(bytes) } : prepare(bytes); }
  // (none that is ready: the map that is being played goes on)
  // (the first match plays Breakthrough, the main mode, on every map that is ready for it; Conquest is for matches one starts oneself)
  lot() { const { store } = this, q = draw(store.names('official'), this.last, this.luck, (n) => { const m = store.modes(n); return m.includes(BREAKTHROUGH) ? [BREAKTHROUGH] : m; }) || draw([this.main?.game.current.map.meta.name || store.names('official')[0]], this.last, this.luck); this.last = [...this.last.slice(-1), q]; return q; }
  // the first match's battle is over (called by battle.js): gives the mode, and the map if it is another one
  next() { const { map, mode } = this.lot(); this.log(`[game] next: ${MODES[mode]} on ${map}`); return { mode, current: map === this.main.game.current.map.meta.name ? null : this.fresh(map) }; }
  get full() { return this.list.length >= this.most; }
  // key: the player's secret one, so that he commands it even if a friend is there before him
  create({ name, mode, level, map, player }, key = '') {
    if (!this.main.game.battle) throw new Error('no battles on this server'); if (this.full) throw new Error('No room for another match on this server right now');
    if (!MODES[mode] || !LEVELS[level]) throw new Error('unknown mode or difficulty'); if (map !== undefined && !this.store.official(map)) throw new Error('no such map');
    if (map !== undefined && !this.store.modes(map).includes(mode)) throw new Error(`${map} is not ready for ${MODES[mode]}`);
    const title = matchName(name) || matchName(`${matchName(player) || 'Soldier'}’s match`), m = this.open(title, this.fresh(map ?? this.main.game.current.map.meta.name)), { game } = m;
    game.keeps = game.begins = true; game.level = level; game.owner = /^[0-9a-f]{32}$/.test(key) ? key : ''; game.battle.start(level, mode); this.log(`[matches] "${title}" opened (${this.list.length})`); return m;
  }
  close(m) { this.list = this.list.filter((q) => q !== m); for (const p of m.game.players.values()) p.conn?.close(4005, 'match over'); this.log(`[matches] "${m.name}" closed (${this.list.length})`); }
  people(m) { return m.game.commander.occupied; }
  // as the menu shows them: where people are first, then the one that is always there
  shown() { return [...this.list].sort((a, b) => this.people(b) - this.people(a) || b.main - a.main); }
  // which match a newcomer is for. id: the one he chose; otherwise the one he was in (token), or the first with room
  find(id, token) { return id ? this.list.find((m) => m.id === id) : (token && this.list.find((m) => [...m.game.players.values()].some((p) => p.token === token))) || this.shown().find((m) => this.people(m) < m.game.commander.capacity) || this.main; }
  holds(token) { return this.list.find((m) => [...m.game.players.values()].some((p) => p.token === token)); }
  // his first message says which match he wants; from then on that match has him
  connect(conn) {
    const wait = setTimeout(() => conn.close(4001, 'no hello'), 8000); let given = false; conn.on('close', () => clearTimeout(wait));
    conn.on('message', (data, binary) => {
      if (given) return; given = true; clearTimeout(wait); let m = this.main;
      if (binary) try { const r = new Reader(data); if (r.u8() === C.HELLO && r.u8() === VERSION) { const token = r.str(); r.str(); r.u8(); r.u8(); r.str(); m = this.find(r.str(), token); } } catch { /* (the match itself says what is wrong with it) */ }
      if (!m) return this.main.game.refuse(conn, 'match over', 4005);
      m.game.connect(conn, m); conn.emit('message', data, binary);
    });
  }
  update() {
    for (const m of [...this.list]) {
      const people = this.people(m); if (m.main && this.pauses && !people) continue;
      m.game.update(); if (m.main) continue; m.empty = people ? 0 : m.empty + 1; if (m.empty > CLOSES * TICK_RATE) this.close(m);
    }
  }
  // the hour and the weather of a match, for the menu
  sky({ commander, tick, current }) {
    const t = tick / TICK_RATE, w = weatherOn(current.map, weatherAt(t, null, commander.sky)), dull = w.cloud > 0.6 ? 'cloudy' : 'clear';
    return { hour: Math.floor(hourAt(t, commander.day, commander.lag)), weather: w.storm > 0.3 ? 'storm' : w.snow > 0.15 ? 'snow' : w.rain > 0.15 ? 'rain' : dull };
  }
  // who is in a match and how they do, the best first, one list for each side: asked for only while somebody looks at it in the menu. null: no such match
  board(id) {
    const m = this.list.find((q) => q.id === id); if (!m) return null; const all = [...m.game.players.values()].filter((p) => p.team);
    return [1, 2].map((team) => all.filter((p) => p.team === team).sort((a, b) => b.score - a.score || b.kills - a.kills || a.id - b.id)
      .map((p) => ({ name: p.name, kit: CLASSES[p.kit]?.name || '', kills: p.kills || 0, deaths: p.falls || 0, score: p.score || 0, bot: !!p.bot })));
  }
  stats() {
    return this.shown().map((m) => {
      const { game } = m, b = game.battle, P = b?.push; return { id: m.id, name: m.name, main: m.main, people: this.people(m), size: game.players.size, capacity: game.commander.capacity, bots: game.commander.bots, map: game.current.map.meta.name, ...this.sky(game), battle: !!b, ...(b && { level: b.level, mode: P ? BREAKTHROUGH : 0, winner: b.winner, tickets: b.tickets.slice(1), ...(P && { push: { side: P.side, sector: P.sector, round: P.round } }) }) };
    });
  }
}
