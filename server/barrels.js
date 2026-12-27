// The red barrels of a military base (shared/fort.js, `barrels`: one red between two green): three bullets into the red one, or any
// blast near by, and all three go up, and with them whatever stands close, other barrels too. New ones are there two minutes
// later, once nobody is near to see them come.
import { BLASTS, BOOM, fades } from '../shared/blast.js';
import { GONE, K, WHOLE, quarter, spot, toHouse, toWorld } from '../shared/houses.js';
import { TICK_RATE } from '../shared/sim.js';

const HITS = 3, RED = [-0.75, -0.2, 0.5], BACK = 120 * TICK_RATE, ALONE = 40, FELT = 0.12;   // RED: where it stands in its block, and how far from its middle a bullet may strike; FELT: how strong a blast has to be there
export class Barrels {
  constructor(game) { this.game = game; this.open(); }
  open() { this.of = null; this.hits = new Map(); this.goes = []; this.gone = []; }
  // all on the map: { h, n, x, y, z: the middle of the red one }
  all() {
    const list = this.game.current.map.houses?.list; if (this.of === list) return this.list; this.of = list; this.list = [];
    for (const h of list || []) h.b.forEach((b, n) => { if (b.k !== K.barrels) return; const [u, v, w] = spot(h, b), [a, c] = quarter(b.s, RED[0], RED[1]), [x, z] = toWorld(h, u + a, w + c); this.list.push({ h, n, x, y: h.y + v + 0.5, z }); }); return this.list;
  }
  there(q) { return q.h.b[q.n].st !== GONE; }
  light(q, by, wait) { if (this.there(q) && !this.goes.some((g) => g.q === q)) this.goes.push({ q, by, at: this.game.tick + wait }); }
  // a bullet struck block b of house h at x, z
  bullet(h, b, x, z, by) { if (b.k !== K.barrels) return; const q = this.all().find((o) => o.h === h && h.b[o.n] === b); if (!q || Math.hypot(x - q.x, z - q.z) > RED[2]) return; const n = (this.hits.get(q) || 0) + 1; this.hits.set(q, n); if (n >= HITS) this.light(q, by, 1); }
  blast(kind, x, y, z, by) { const B = BLASTS[kind]; for (const q of this.all()) if (fades(B, Math.hypot(q.x - x, q.y - y, q.z - z)) > FELT) this.light(q, by, 5 + Math.round(Math.hypot(q.x - x, q.z - z))); }
  update() {
    const { game } = this, now = game.tick; if (this.goes.length) { const off = this.goes.filter((g) => now >= g.at); this.goes = this.goes.filter((g) => now < g.at); for (const { q, by } of off) { if (!this.there(q)) continue; this.hits.delete(q); game.ruins.tell(q.h, [[q.n, GONE, 0]], 0, [q.x, q.y, q.z]); this.gone.push({ q, at: now + BACK }); game.combat.blast(BOOM.barrel, q.x, q.y, q.z, by); } }
    if (now % TICK_RATE || !this.gone.length) return; this.gone = this.gone.filter(({ q, at }) => { if (this.there(q)) return false; if (now < at || [...game.players.values()].some((p) => p.alive && Math.hypot(p.s.x - q.x, p.s.z - q.z) < ALONE)) return true; game.ruins.tell(q.h, [[q.n, WHOLE, 0]], 4); return false; });
  }
}
