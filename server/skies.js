// The weather and the hour each battle begins with. They are drawn like cards: each kind comes up once before any comes again, so
// nobody has to play for weeks to see snow. One pack for all matches of the server. How it goes on from there: shared/weather.js
import { COLD_LOOKS, KINDS, WARM_LOOKS, lagTo } from '../shared/weather.js';

// [kind, cold]: on a cold day snow lies all the time and it never rains; on any other it never snows
const FIRST = [...Object.keys(KINDS).filter((k) => !KINDS[k].snow).map((k) => [k, false]), ['snow', true], ['snow', true], ['blizzard', true], ['clear', true]];
const HOURS = [4, 6.2, 8, 10, 12.5, 15, 17.5, 19.5, 22];   // before dawn to night; most of them by day
export class Skies {
  constructor(luck = Math.random) { this.luck = luck; this.kinds = []; this.hours = []; this.last = ''; }
  // the next card that fits; the others stay in the pack
  draw(pack, all, fits = () => true) {
    if (!pack.some(fits)) pack.push(...all); const open = pack.filter(fits), other = open.filter((q) => String(q) !== this.last), from = other.length ? other : open, q = from[Math.floor(this.luck() * from.length)]; pack.splice(pack.indexOf(q), 1); return q;
  }
  // for a battle that begins at `since` (seconds on the match's clock) on a map that looks so; minutes: how long its day and night are
  next(look, since, minutes) {
    const [first, cold] = this.draw(this.kinds, FIRST, (q) => (WARM_LOOKS.has(look) ? !q[1] : COLD_LOOKS.has(look) ? q[1] : true)); this.last = String([first, cold]);
    const hour = this.draw(this.hours, HOURS) + this.luck() - 0.5; return { since, seed: Math.floor(this.luck() * 4294967296), first, cold, lag: lagTo(since, minutes, hour), hour };
  }
}
