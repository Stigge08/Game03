// Watches a battle of bots from outside and says what a player would call broken: a helicopter that hangs over a flag for ever, a car that stands against a
// wall, a soldier who walks on the spot or falls through the ground. It only reads, never changes anything, and knows no map. Asked by `npm run battles`
// (tools/battles.js), by tests and by the editor's trial. A new vehicle or a new thing bots do gets its line here in the same job
import { OFFER } from '../shared/last-resort.js';
import { kindOf } from '../shared/vehicles.js';
import { heightAt } from '../shared/terrain.js';
import { TICK_RATE } from '../shared/sim.js';
import { flies } from '../shared/car.js';
import { clear } from '../shared/heli.js';
import { idle } from '../shared/battle.js';

const EVERY = 15;   // looked at four times a second
// seconds until it counts, and how far (m) something has to get in that time
export const LIMITS = { hover: 45, stuck: 60, walks: 45, room: 4, dry: 420 };
export const nameOf = (c) => kindOf(c).name;

// what a bot is at, for whoever has to find out why
export const doing = ({ s, bot: b }) => [s.swim && 'swimming', s.prone && 'lying', b.climb && `climbing: ${b.climb.phase}`, b.house && `house: ${b.house.phase}`, b.watch && 'lookout', b.mend && 'mending', b.post && 'sentry gun', b.charge && 'breach pack', b.lie && 'lies', b.tyre && 'tyre', b.foe && 'sees somebody', b.stuck && `stuck ${b.stuck}`].filter(Boolean).join(', ') || 'on the way';
export class Referee {
  constructor(game) { this.game = game; this.b = game.battle; this.found = []; this.cars = new Map(); this.people = new Map(); this.n = { ropes: 0, drops: 0, trips: 0, rides: 0, flags: 0, falls: 0, lost: {}, roofs: 0, windows: 0 }; this.owners = null; this.at = 0; this.quiet = 0; }
  say(what, p, more = '') { this.found.push({ what, x: Math.round(p.x), z: Math.round(p.z), s: Math.round(this.at / TICK_RATE), more }); }
  // once after every update of the game
  look() {
    this.at++; if (this.at % EVERY) return; const { map } = this.game.current, { players } = this.game;
    const r = this.b?.push?.resort;
    if (r?.phase === OFFER && r.player?.bot) this.say('a bot was asked to authorize Last Resort', r.player.s);
    for (const c of map.cars) this.car(map, c, players); for (const c of this.cars.keys()) if (!map.cars.includes(c)) this.cars.delete(c);
    for (const p of players.values()) this.person(map, p); this.flags();
    if (this.at === EVERY * 8) for (const c of map.cars) if (!c.seats.some(Boolean) && clear(map, c) > 3) this.say('a vehicle stands in the air', c, `${nameOf(c)}, ${clear(map, c).toFixed(1)} m up`);
  }
  // has it stayed within `room` m of where it was for `secs`? Says so once, then again only after it has moved
  still(o, p, secs, counts, floors = false) {
    // A soldier can descend several floors without leaving the same horizontal area.
    if (!counts || !o.p || Math.hypot(p.x - o.p.x, p.z - o.p.z) > LIMITS.room || (floors && Math.abs(p.y - o.p.y) > LIMITS.room)) {
      o.p = { x: p.x, y: p.y, z: p.z };
      o.t = this.at;
      o.told = false;
      return false;
    }
    if (o.told || this.at - o.t < secs * TICK_RATE) return false;
    o.told = true;
    return true;
  }
  car(map, c, players) {
    const o = this.cars.get(c) || { hp: c.hp, phase: '' }; this.cars.set(c, o); const q = players.get(c.seats[0]), I = q?.bot?.in, phase = (c.hp > 0 && I?.phase) || ''; if (c.hp <= 0 && o.hp > 0) this.n.lost[nameOf(c)] = (this.n.lost[nameOf(c)] || 0) + 1; o.hp = c.hp;
    if (!Number.isFinite(c.x + c.y + c.z)) { if (!o.nan) this.say('a vehicle has no place', { x: 0, z: 0 }, nameOf(c)); o.nan = true; return; }
    if (c.kind === 3) { if (phase === 'drop' && o.phase !== 'drop') this.n.drops++; if (phase === 'go' && o.phase === 'load') this.n.trips++; } o.phase = phase; const live = c.hp > 0 && q?.bot && !idle(this.b);
    if (flies(c)) { const up = clear(map, c); if (this.still(o, c, LIMITS.hover, live && up > 3)) this.say('hangs in the air', c, `${nameOf(c)}, ${phase}, ${up.toFixed()} m up, ${c.seats.filter(Boolean).length} aboard`); }
    else if (this.still(o, c, LIMITS.stuck, live && this.drives(q))) this.say('a vehicle is stuck', c, `${nameOf(c)}, ${phase}`);
  }
  // is its driver trying to get somewhere?
  drives(q) { return Math.abs(q.bot.sent?.mz || 0) > 0.3; }
  person(map, p) {
    const o = this.people.get(p.id) || {}, { s } = p; this.people.set(p.id, o); const up = p.alive && s.hp > 0; if (o.up && !up) this.n.falls++; o.up = up; const hang = up && s.hang > 0; if (hang && !o.hang) this.n.ropes++; o.hang = hang; const roof = p.bot?.climb?.phase === 'on'; if (roof && !o.roof) this.n.roofs++; o.roof = roof; const at = p.bot?.house?.phase === 'at'; if (at && !o.at) this.n.windows++; o.at = at;
    if (!up || !p.bot) { o.p = null; return; } if (!Number.isFinite(s.x + s.y + s.z)) { if (!o.nan) this.say('a soldier has no place', { x: 0, z: 0 }); o.nan = true; return; }
    if (!s.ride && !s.air && s.y < heightAt(map, s.x, s.z) - 3) { if (!o.under) this.say('a soldier is under the ground', s); o.under = true; } else o.under = false;
    const goes = !s.ride && !s.air && !s.man && !s.grap && !p.bot.foe && !idle(this.b) && Math.hypot(p.bot.sent?.mx || 0, p.bot.sent?.mz || 0) > 0.5; o.w = (o.w || 0) * 0.98 + (goes ? 0.02 : 0);   // (walking most of the time, and yet he gets nowhere; to and fro before an enemy is as it should be)
    if (this.still(o, s, LIMITS.walks, !s.ride && !s.air && !s.man && !idle(this.b), true)) {
      if (o.w > 0.5) this.say('a soldier walks on the spot', s, doing(p));
      else { o.told = false; o.t += 5 * TICK_RATE; }
    }
  }
  flags() {
    const now = (this.b.flags || []).map((f) => f.owner).join(), push = this.b.push, key = `${now}/${push ? `${push.round}.${push.sector}` : ''}`; if (this.owners !== null && key !== this.owners) this.n.flags++; if (key !== this.owners || idle(this.b)) this.quiet = this.at; this.owners = key;
    if (this.at - this.quiet > LIMITS.dry * TICK_RATE) { this.say('no flag was taken for a long time', this.b.flags[0]); this.quiet = this.at; }
  }
  // what the whole battle should have shown, if it was long enough
  end() { const { n } = this, mins = this.at / TICK_RATE / 60; if (n.drops >= 3 && n.ropes < n.drops) this.say('helicopters stop over a flag, but hardly anybody goes down the ropes', { x: 0, z: 0 }, `${n.drops} stops, ${n.ropes} on ropes`); if (mins >= 5 && !n.flags) this.say('no flag was ever taken', { x: 0, z: 0 }); if (mins >= 5 && n.falls < mins) this.say('hardly anybody meets an enemy', { x: 0, z: 0 }, `${n.falls} falls`); return { mins: +mins.toFixed(1), ...n, found: this.found }; }
}
