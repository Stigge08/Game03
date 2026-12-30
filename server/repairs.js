import { track } from './service.js';
import { count } from './statistics.js';
// The Engineer at work (shared/repair.js). A vehicle gets a little of its health back with every stroke. In a house one piece after
// another goes back in, each only where something already carries it, so a wall is built up from what still stands. A house that
// has come down stays down.
import { AT, REPAIRS, STROKE, atHand } from '../shared/repair.js';
import { TOOL } from '../shared/packs.js';
import { classOf } from '../shared/classes.js';
import { GONE, WHOLE, bit, gridOf, kindOf, toHouse } from '../shared/houses.js';
import { POINTS, WHY } from '../shared/battle.js';
import { falling } from './stands.js';
import { TYRE, setTyre, toWorld, tyre, CAR } from '../shared/car.js';

// strokes for a tyre, flat or off; for a piece, and for what goes back as a whole (stairs, a gate); how much earns points once: health, or pieces
const RUBBER = [0, 12, 20], PIECE = 7, LARGE = 24, WORTH = { car: 25, pieces: 6 }, TRIES = 12, CLEAR = 0.32, LATE = STROKE + 6;
export class Repairs {
  constructor(game) { this.game = game; }
  // what p has in reach now: { what, h, n, c, car }
  find(p) {
    const { map } = this.game.current, { falls } = this.game.ruins, o = atHand(map, p.s); if (!o) return { what: AT.NOTHING };
    const wheel = o.car && this.wheel(p, o.car, o.met.wheel); if (o.car) return wheel >= 0 ? { what: AT.TYRE, car: o.car, n: wheel, need: RUBBER[tyre(o.car, wheel)] } : { what: o.car.hp <= 0 || o.car.doom ? AT.WRECK : o.car.hp >= 100 ? AT.WHOLE : AT.CAR, car: o.car };
    if (falls.has(o.h)) return { what: AT.FALLEN }; if (!o.list.length) return { what: AT.WHOLE }; let why = AT.LOOSE;
    let tries = TRIES;
    for (const { n, c, box } of o.list) { if (!this.touches(o.h, n, c)) continue; if (!tries--) break; if (!this.carried(o.h, n, c)) continue; if (this.taken(o.h, box)) { why = AT.BLOCKED; continue; } return { what: AT.PIECE, h: o.h, n, c }; } return { what: why };
  }
  // which tyre of car c he is at: the bad one he holds the tool on, or once the rest is whole the nearest; -1: none
  wheel(p, c, on) {
    if (c.kind || c.hp <= 0 || !c.tyres) return -1; if (on !== undefined && tyre(c, on)) return on; if (c.hp < 100) return -1;
    let best = -1, near = 1e9; CAR.wheels.forEach((w, i) => { if (!tyre(c, i)) return; const q = toWorld(c, w), d = Math.hypot(q[0] - p.s.x, q[2] - p.s.z); if (d < near) { near = d; best = i; } }); return best;
  }
  // block n with piece c in it again, as `change` wants it
  with(h, n, c) { const g = gridOf(h.b[n], h.m); if (c < 0 || !g) return [n, WHOLE, 0]; const m = (this.game.ruins.gone(h, n) & ~(1 << c) & ~g.none) >>> 0; return m ? this.game.ruins.left(h, n, m) : [n, WHOLE, 0]; }
  // is there anything at all it could rest on or hang by? (asked first, since it costs next to nothing)
  touches(h, n, c) {
    if (kindOf(h.b[n]) === 'fuel') return true;   // (the tanks of a depot stand on the ground, each by itself)
    const all = this.game.ruins.frame(h), at = (all.pieces ??= new Map(all.map((q) => [q.n * 64 + q.c + 1, q]))), o = at.get(n * 64 + c + 1), here = (q) => (q.c < 0 ? h.b[q.n].st !== GONE : !bit(this.game.ruins.gone(h, q.n), q.c)); return !!o && (o.ground || o.under.some(here) || o.side.some((l) => l.some(here)));
  }
  // would it stay there?
  carried(h, n, c) { if (kindOf(h.b[n]) === 'fuel') return true; const b = h.b[n], { st, m } = b, [, a, k] = this.with(h, n, c); b.st = a; b.m = k; const out = falling(h, this.game.ruins.frame(h)).get(n); b.st = st; b.m = m; return out === undefined || (out !== -1 && c >= 0 && !bit(out, c)); }
  // does somebody stand there, or a vehicle?
  taken(h, q) {
    const { game } = this, inside = (x, y, z, r, tall) => { const [u, w] = toHouse(h, x, z), v = y - h.y; return u > q.x0 - r && u < q.x1 + r && w > q.z0 - r && w < q.z1 + r && v < q.y1 - 0.05 && v + tall > q.y0 + 0.05; };
    for (const p of game.players.values()) if (p.alive && !p.s.air && !p.s.ride && inside(p.s.x, p.s.y, p.s.z, CLEAR, p.s.crouch ? 1.3 : 1.86)) return true;
    return !!game.current.map.cars?.some((c) => inside(c.x, c.y - 0.9, c.z, 1.6, 2)) || game.sentries.list.some((g) => inside(g.x, g.y, g.z, CLEAR, 1));
  }
  // a stroke of p's tool
  work(p) { p.strokeAt = this.game.tick; }
  update() {
    const now = this.game.tick; for (const p of this.game.players.values()) {
      const s = p.s, out = p.alive && (!p.bot || p.bot.mend) && s.weapon === TOOL && classOf(s).tool === REPAIRS && !s.dead && s.hp > 0 && !s.ride && !s.air; if (!out) { if (p.fix) p.fix = null; continue; }
      const busy = now - (p.strokeAt ?? -99) < LATE, stroke = p.strokeAt === now - 1; if (!stroke && (now + p.id) % STROKE) continue;
      const to = this.find(p), was = p.fix, same = was && was.what === to.what && was.h === to.h && was.car === to.car && was.n === to.n && was.c === to.c; to.done = same && busy ? was.done : 0; p.fix = to; if (!stroke) continue;
      if (to.what === AT.CAR) this.mend(p, to.car); else if (to.what === AT.TYRE) { if (++to.done >= to.need) { setTyre(to.car, to.n, TYRE.WHOLE); if (to.car.worn) to.car.worn[to.n] = 0; to.done = 0; this.earned(p, 0.5, 'repaired'); } } else if (to.what === AT.PIECE && ++to.done >= (to.c < 0 ? LARGE : PIECE)) { this.piece(p, to); to.done = 0; }
    }
  }
  mend(p, c) {
    if (p.service && !(p.service.mended ||= new WeakSet()).has(c)) {
      p.service.mended.add(c);
      track(p, 'classes', p.s.kit, 'repairs');
    }
    c.hp = Math.min(100, c.hp + 1); c.dent = 0; this.earned(p, 1 / WORTH.car, 'repaired'); }
  piece(p, { h, n, c }) {
    const { ruins } = this.game, v = ruins.of(h, n), sound = ruins.sound(h, n); if (c < 0 || !v?.length) ruins.hurt.get(h)[n] = sound; else for (let i = 0; i < v.length; i++) v[i] = i === c ? sound : Math.min(sound, Math.max(v[i], 0) + sound * 0.15);   // (what is beside it holds better too)
    ruins.tell(h, [this.with(h, n, c)], 6); this.earned(p, 1 / WORTH.pieces, 'pieces');
  }
  earned(p, k, key) { if (!this.game.battle || this.game.battle.winner) return; count(p, key); if ((p.mended = (p.mended || 0) + k) < 1 - 1e-6) return; p.mended = 0; this.game.battle.gain(p, POINTS.repair, WHY.REPAIRED, p.id); }
  // for his own part of the snapshot: how far, of 100, and which piece; h: the house, or the vehicle's number
  told(p) { const f = p.fix; if (!f) return null; return { what: f.what, done: f.what === AT.CAR ? f.car.hp : f.what === AT.TYRE ? Math.round(f.done / f.need * 100) : f.what === AT.PIECE ? Math.round(f.done / (f.c < 0 ? LARGE : PIECE) * 100) : 0, h: f.what === AT.PIECE ? this.game.current.map.houses.list.indexOf(f.h) : f.what === AT.CAR || f.what === AT.TYRE ? this.game.current.map.cars.indexOf(f.car) : 0, n: f.n || 0, c: f.c ?? 0 }; }
}
