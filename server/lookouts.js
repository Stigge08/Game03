// Where a Recon bot watches a flag from: places on higher ground, 45 to 115 m off, from where one sees it lying down or on one knee.
// Looked for once for each flag, a little in each tick, with the way there from round about; after that a bot only picks one.
// Windows are fieldcraft.js, roofs climbers.js (his place there comes here as `at.roof`).
import { BTN, TICK_RATE } from '../shared/sim.js';
import { inZone } from '../shared/battle.js';
import { meet } from '../shared/bullets.js';
import { classOf } from '../shared/classes.js';
import { fits, inGrass } from '../shared/prone.js';
import { heightAt, waterAt } from '../shared/terrain.js';
import { near } from '../shared/trees.js';

const FAR = [45, 58, 72, 86, 100, 115], ROUND = 24, APART = 20, MOST = 6, REACH = 190;   // m from the flag; directions; m between two places; how many for a flag; how far off the way there is known (m of walking)
const LYING = 0.55, KNEELING = 1.05, SEES = 0.5;                                        // m: where his eyes are; how much of the flag's ground he must see
const COMES = 150, STAYS = [50, 60], QUIET = 30, A_SIDE = 2;                            // m: from where he sets out; s he stays, and up to so many more; s without anybody in sight before he follows his squad; for each side at one flag
export class Lookouts {
  constructor(craft) { this.craft = craft; this.bots = craft.bots; this.game = craft.game; this.battle = craft.battle; this.luck = craft.luck; this.places = []; this.run = null; this.map = null; }
  update() { const { map } = this.game.current; if (this.map !== map) { this.map = map; this.places = this.battle.flags.map(() => []); this.run = this.search(map); } if (this.run?.next().done) this.run = null; }
  // how much of the ground about the flag is seen from eyes at height y
  view(map, x, y, z, f) { let n = 0; for (let k = 0; k < 7; k++) { const a = k * Math.PI / 3, r = k === 6 ? 0 : 9, X = f.x + Math.sin(a) * r, Z = f.z + Math.cos(a) * r, Y = heightAt(map, X, Z) + 1.2; if (!meet(map, x, y, z, X, Y, Z) && this.bots.clear(map, { x, y, z }, { x: X, y: Y, z: Z }, Math.hypot(X - x, Z - z), y, Y) > 0.5) n++; } return n / 7; }
  *search(map) {
    const { nav, flags, bases } = this.battle; for (let n = 0; n < flags.length; n++) {
      const f = flags[n], y0 = heightAt(map, f.x, f.z), all = []; for (const r of FAR) for (let k = 0; k < ROUND; k++) {
        const a = (k + (r % 2) / 2) * Math.PI * 2 / ROUND, x = f.x + Math.sin(a) * r, z = f.z + Math.cos(a) * r; yield; if (!nav.open(x, z) || Math.max(Math.abs(x), Math.abs(z)) > map.half - 30 || waterAt(map, x, z) !== null || flags.some((o) => Math.hypot(o.x - x, o.z - z) < 30) || bases.some((o) => Math.hypot(o.x - x, o.z - z) < 90)) continue;
        const y = heightAt(map, x, z), yaw = Math.atan2(f.x - x, f.z - z), flat = fits(map, { x, y, z, id: -1 }, x, z, yaw), low = flat ? this.view(map, x, y + LYING, z, f) : 0, sees = low >= SEES ? low : this.view(map, x, y + KNEELING, z, f); if (sees < SEES) continue;
        let trees = 0; for (const i of near(map, x, z, 9)) if (Math.hypot(map.trees.x[i] - x, map.trees.z[i] - z) < 9) trees++;   // (some behind and beside him, so that he doesn't stand out against the sky)
        all.push({ x, z, yaw, r, lies: low >= SEES, v: sees * 8 + Math.max(-4, Math.min(16, y - y0)) * 0.55 + (low >= SEES ? 3 : 0) + (inGrass(map, x, z) ? 1.5 : 0) + Math.min(3, trees) * 0.7 });
      }
      all.sort((a, b) => b.v - a.v); for (const o of all) { const list = this.places[n]; if (list.length >= MOST) break; if (list.some((q) => Math.hypot(q.x - o.x, q.z - o.z) < APART)) continue; const flood = nav.flood(o.x, o.z, REACH, 300); let d = null; while (!(d = flood.next().value)) yield; if (!(d[nav.at(f.x, f.z)] < Infinity)) continue; o.field = d; o.f = n; list.push(o); yield; }
    }
  }
  // ---- b.watch: { at: the place, there, till, since, seen } ----  a few times a second (bots.js, consider); f: the flag his squad is for
  look(p, f, flag, now) {
    const b = p.bot, s = p.s, W = b.watch, busy = b.with || b.trip || b.house || b.raid || b.hunt || this.battle.squads.party(p);
    if (W && b.aid) return;   // (first whoever is down, then on)
    if (W) {
      if (b.foe) W.seen = now; const quiet = now - Math.max(W.seen, W.since) > QUIET * TICK_RATE; const why = busy ? 'busy' : now > W.till ? 'time' : W.stays && W.at.f !== f && quiet ? 'quiet' : W.there && b.foe && b.far < 12 ? 'close' : ''; if (why) { b.watch = null; b.left = why; b.lookAt = now + (busy ? 4 : 12) * TICK_RATE; return; }
      const d = Math.hypot(W.at.x - s.x, W.at.z - s.z); if (W.there ? d > 3.5 : d < 1.3) { W.there = !W.there; if (W.there && !W.stays) { W.stays = true; W.since = now; W.till = now + (STAYS[0] + this.luck() * STAYS[1]) * TICK_RATE; } } b.spot = null; if (W.there || d < 6 || W.at.roof) b.way = [W.at.x, W.at.z]; else { const { nav } = this.battle, w = nav.next(W.at.field, s.x, s.z, 3); b.way = w || [W.at.x, W.at.z]; } return;
    }
    if (busy || b.aid || b.run || b.cover || b.leaves || now < (b.lookAt || 0) || !(this.luck() < (classOf(s).bot.watches || 0))) return; const { nav } = this.battle, k = nav.at(s.x, s.z), d = Math.hypot(flag.x - s.x, flag.z - s.z); if (k < 0 || d > COMES || (inZone(flag, s) && flag.owner !== p.team && !flag.here?.[p.team])) return;
    if (b.wants?.f !== f) b.wants = { f, window: this.craft.windows(flag) && this.luck() < 0.5, till: now + 60 * TICK_RATE }; if (b.wants.window && now < b.wants.till) return;   // (half of them would rather have a window, where there are houses)
    const taken = new Set(); let n = 0; for (const q of this.bots.all()) if (q !== p && q.alive && q.bot.watch) { taken.add(q.bot.watch.at); if (q.team === p.team && q.bot.watch.at.f === f) n++; } if (n >= A_SIDE) return;
    let best = null, most = -Infinity; for (const o of this.places[f] || []) { const l = o.field[k]; if (taken.has(o) || o === b.watched || !(l < REACH)) continue; const v = o.v - l * 0.12 + this.luck() * 4; if (v > most) { most = v; best = o; } } if (!best) return;
    this.send(p, best, now);
  }
  send(p, at, now) { const b = p.bot; b.watched = at; b.watch = { at, there: false, stays: false, since: now, seen: now, till: now + (at.field[this.battle.nav.at(p.s.x, p.s.z)] / 2 + 25) * TICK_RATE }; }
  // where he looks: over the flag and what is about it; now and then through the glass, and whoever is in front of him may see it glint
  gaze(p, i, now) { const W = p.bot.watch; if (!W?.there) return null; const s = p.s, f = this.battle.flags[W.at.f], t = now + p.bot.off; W.glass = t % 660 < 260; if (W.glass) i.buttons |= BTN.AIM; return [Math.atan2(f.x - s.x, f.z - s.z) + Math.sin(t * 0.006) * (W.glass ? 0.12 : 0.45), Math.atan2((f.deck ?? heightAt(this.map, f.x, f.z)) + 1 - s.y - s.eye, Math.hypot(f.x - s.x, f.z - s.z))]; }
}
