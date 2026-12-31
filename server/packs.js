import { supply } from './awards.js';
import { count } from './statistics.js';
// The packs that lie about (shared/packs.js): who gets what from them, and when they are gone. Those a military base has of its own
// (fort.js) lie there for good: one that is used up is back a while later.
import { HAS, MEDPACK, PACKS, inReach } from '../shared/packs.js';
import { TICK_RATE, groundAt } from '../shared/sim.js';
import { MAG, SPARE, gunIn } from '../shared/weapons.js';
import { classOf, gadgetOf } from '../shared/classes.js';
import { POINTS, WHY, friends } from '../shared/battle.js';
import { fortsOf, holderOf, yard } from '../shared/fort.js';
import { heightAt } from '../shared/terrain.js';

const BACK = 60, OWN = 240;   // seconds until one of a base's own is there again; their numbers begin here
const FULLER = 3, WORTH = { hp: 40, fills: 3 };   // every so many handfuls a round for the launcher, a grenade, and a breach pack or a proximity bomb; how much given to others earns points once
export class Packs {
  constructor(game) { this.game = game; this.list = []; this.own = []; this.next = 1; }
  clear() { this.list = []; this.own = []; }
  // those of the bases, whole
  open() {
    const { map } = this.game.current, B = this.game.battle; if (!B?.bases) return;
    this.own = fortsOf(map).flatMap((f) => { const team = holderOf(map, B, f), y = heightAt(map, f.x, f.z) + 1; return yard(f).packs.map((q) => ({ kind: q.kind, x: q.x, y: groundAt(map, q.x, q.z, y), z: q.z, by: { id: 0, bot: true, team }, team, till: Infinity, given: 0, left: PACKS[q.kind].holds, own: true, back: 0, fort: f })); }); this.own.forEach((q, i) => { q.id = OWN + i; }); this.list.push(...this.own);
  }
  // a base has changed hands (Breakthrough)
  sides() { for (const q of this.own) q.team = q.by.team = holderOf(this.game.current.map, this.game.battle, q.fort); }
  // each has HAS lying at a time: the last ones
  drop(p, b) {
    const now = this.game.tick; const mine = this.list.filter((q) => q.by === p); if (mine.length >= HAS) this.list.splice(this.list.indexOf(mine[0]), 1); const id = this.next; this.next = this.next % (OWN - 1) + 1;
    this.list.push({ id, kit: p.s.kit, kind: b.pack, x: b.x, y: b.y, z: b.z, by: p, team: p.team || 0, left: PACKS[b.pack].holds, till: now + PACKS[b.pack].lasts * TICK_RATE, given: 0 });
  }
  // may p have of it: his own, or one of his side's
  for(q, p) { return p === q.by || friends(p, q); }
  update() {
    const { game } = this, now = game.tick, { map } = game.current; for (const q of this.own) if (q.left <= 0) { if (!q.back) q.back = now + BACK * TICK_RATE; else if (now >= q.back) { q.back = 0; q.left = PACKS[q.kind].holds; if (!this.list.includes(q)) this.list.push(q); } } if (!this.list.length) return;
    this.list = this.list.filter((q) => now < q.till && q.left > 0 && (q.by.bot || game.players.get(q.by.id) === q.by));
    for (const q of this.list) {
      const P = PACKS[q.kind]; if (now % 30 === 0) q.y = groundAt(map, q.x, q.z, q.y);   // (the floor under it may have been shot away)
      for (const p of game.players.values()) {
        const s = p.s; if (!p.alive || p.target || s.dead || s.hp <= 0 || s.air || s.ride || q.left <= 0 || !this.for(q, p) || !inReach(q, s)) continue;
        if (q.kind === MEDPACK) { if (s.hp >= 100 || now - p.hurtAt < P.calm * TICK_RATE || now % Math.round(TICK_RATE / P.heals) || p.healedAt === now) continue; p.healedAt = now; s.hp++; q.left--; this.given(q, p, 1 / WORTH.hp, WHY.HEALED); }
        else { if (now - (p.filledAt ?? -1e9) < P.every * TICK_RATE) continue; const n = (p.fills || 0) + 1; if (!this.fill(p, n)) continue; p.fills = n; p.filledAt = now; q.left--; this.given(q, p, 1 / WORTH.fills, WHY.SUPPLIED); }
      }
    }
  }
  // a handful: a magazine for each gun, now and then a round for the launcher, a grenade and what he sticks on (charges.js). True if there was room for any of it
  fill(p, n) {
    const { s } = p, C = classOf(s); let some = false;
    for (const k of [1, 2, 3]) { const g = gunIn(s, k); if (!g) continue; const most = k === 3 ? C.rockets : g.spare, has = s[SPARE[k]]; if (has >= most) continue; some = true; if (k < 3 || n % FULLER === 0) s[SPARE[k]] = Math.min(most, has + g.mag); }
    if (s.nades < C.nades) { some = true; if (n % FULLER === 0) s.nades++; } if (s.smokes < C.smokes) { some = true; if (n % FULLER === 0) s.smokes++; } if (gadgetOf(s) > 1 && s.laid > 0) { some = true; if (n % FULLER === 0) s.laid--; } return some;
  }
  given(q, p, k, why) { if (p === q.by || !this.game.battle || this.game.battle.winner || q.own) return;
    count(q.by, why === WHY.HEALED ? 'healed' : 'supplies', 1, q.kit);
    if (why === WHY.SUPPLIED) supply(q.by, p);
    if ((q.given += k) < 1) return; q.given = 0; this.game.battle.gain(q.by, POINTS.supply, why, p.id, q.kit); }
  // how badly p needs one of this kind, 0 to 1 (for the bots: bots.js)
  need(p, kind) {
    const { s } = p; if (!p.alive || s.dead || s.hp <= 0 || s.air || s.ride) return 0; if (kind === MEDPACK) return 1 - s.hp / 100;
    const G = gunIn(s, 1), g = gunIn(s, 3); return Math.max(1 - (s[MAG[1]] + s[SPARE[1]]) / (G.mag + G.spare), g ? (s.mag3 + s.spare3 ? 0 : 0.75) : 0, s.nades ? 0 : 0.6);
  }
  // the nearest one of p's side, within so many metres
  near(p, kind, far) { let best = null; for (const q of this.list) { if (q.kind !== kind || !this.for(q, p) || q.left < 5) continue; const d = Math.hypot(q.x - p.s.x, q.z - p.s.z); if (d < far && Math.abs(q.y - p.s.y) < 5) { far = d; best = q; } } return best; }
}
