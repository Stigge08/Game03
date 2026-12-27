import { explosiveUse } from './service.js';
// The breach packs and proximity bombs that lie about (shared/charges.js): what wakes and sets them off, and what they
// do when what they hang on goes away. What the blast then does is combat.js's, as for any other.
import { BLASTS, fades } from '../shared/blast.js';
import { meet } from '../shared/bullets.js';
import { BREACH, CHARGES, NEAR, inOf, placeOf } from '../shared/charges.js';
import { friends } from '../shared/battle.js';
import { gadgetOf } from '../shared/classes.js';
import { TICK_RATE, groundAt } from '../shared/sim.js';
import { AIR } from '../shared/sky.js';
import { alongOf, toWorld } from '../shared/car.js';

const MOST = 40, HOLDS = 12, SIZE = 0.17;   // HOLDS: ticks between two looks whether what it hangs on is still there; SIZE: how near a bullet has to pass (m)
export class Charges {
  constructor(game) { this.game = game; this.list = []; this.next = 1; }
  clear() { this.list = []; this.tell(); }
  tell() { this.game.current.map.charges = this.list; }
  put(p, b) {
    const C = CHARGES[b.charge], own = this.list.filter((q) => q.by === p && q.kind === b.charge); if (own.length >= C.most) this.drop(own[0]); if (this.list.length >= MOST) this.drop(this.list[0]); do { this.next = this.next % 255 + 1; } while (this.list.some((q) => q.id === this.next));
    const now = this.game.tick, q = { id: this.next, kind: b.charge, by: p, owner: p.id, team: p.team || 0, x: b.x, y: b.y, z: b.z, nx: b.nx, ny: b.ny, nz: b.nz, yaw: b.yaw, on: b.on, from: now, till: now + C.lasts * TICK_RATE, armed: false, lit: 0 };
    q.service = explosiveUse(this.game, p, "charge" + b.charge);
    if (b.on) { [q.lx, q.ly, q.lz] = inOf(b.on, b.x - b.on.x, b.y - b.on.y, b.z - b.on.z); [q.lnx, q.lny, q.lnz] = inOf(b.on, b.nx, b.ny, b.nz); } this.list.push(q); this.tell(); return q;
  }
  drop(q) { this.list = this.list.filter((o) => o !== q); this.tell(); }
  // the detonator: all of his that are ready, at once
  setOff(p) { const all = this.list.filter((q) => q.by === p && q.kind === BREACH && q.armed); this.list = this.list.filter((q) => !all.includes(q)); this.tell(); for (const q of all) this.game.part('a blast', () => this.boom(q)); }
  // (out of the list before it goes off: blast() below meets the others)
  go(q) { if (!this.list.includes(q)) return; this.drop(q); this.boom(q); }
  boom(q) { const d = CHARGES[q.kind].thick + 0.03; this.game.combat.blast(CHARGES[q.kind].boom, q.x + q.nx * d, q.y + q.ny * d, q.z + q.nz * d, q.by, !!q.on, { service:q.service }); }
  update() {
    const { game } = this, now = game.tick, { map } = game.current; if (!this.list.length) return; const off = [];
    for (const q of [...this.list]) {
      const C = CHARGES[q.kind], p = q.by; if (now >= q.till || (p.team || 0) !== q.team || gadgetOf(p.s) !== q.kind || !(p.bot || game.players.get(p.id) === p) || (q.on && !map.cars?.includes(q.on))) { this.drop(q); continue; }
      if (q.on) Object.assign(q, placeOf(q, q.on)); else if ((now + q.id) % HOLDS === 0) this.holds(q, map); q.armed = now - q.from >= C.arms * TICK_RATE; if (!q.armed) continue;
      if (q.kind === BREACH) continue; if (q.lit) { if (--q.lit === 0) off.push(q); } else if ((now + q.id) % 3 === 0 && this.woken(q, map)) q.lit = Math.round(C.beeps * TICK_RATE);
    }
    for (const q of off) this.go(q); this.tell();
  }
  // is the wall, trunk or floor still there? If not it falls to whatever is below
  holds(q, map) {
    const a = 0.1, b = 0.14; if (q.ny > 0.7) { const y = groundAt(map, q.x, q.z, q.y + 0.2); if (Math.abs(y - q.y) > 0.03) q.y = y; return; } if (meet(map, q.x + q.nx * a, q.y + q.ny * a, q.z + q.nz * a, q.x - q.nx * b, q.y - q.ny * b, q.z - q.nz * b, true)) return;
    q.x += q.nx * 0.2; q.z += q.nz * 0.2; q.y = groundAt(map, q.x, q.z, q.y); q.nx = q.nz = 0; q.ny = 1;
  }
  foe(q, id) { const o = id && this.game.players.get(id); return !!o && o !== q.by && !friends(o, q); }
  // somebody of the other side near it, with nothing solid between: on foot, or in a vehicle on the ground
  woken(q, map) {
    const { near } = CHARGES[NEAR], x0 = q.x + q.nx * 0.2, y = q.y + 0.1 + q.ny * 0.2, z0 = q.z + q.nz * 0.2; for (const c of map.cars || []) if (c.hp > 0 && c.seats.some((id) => this.foe(q, id)) && Math.abs(c.y - q.y) < 3 && Math.min(...alongOf(c).map((o) => toWorld(c, o)).map((o) => Math.hypot(o[0] - q.x, o[2] - q.z))) < near) return true;
    for (const o of this.game.players.values()) { const s = o.s; if (!o.alive || o === q.by || o.target || s.dead || s.hp <= 0 || s.ride || s.air === AIR.RIDE || this.game.tick < o.safeTill || friends(o, q) || Math.abs(s.y - q.y) > 2.4 || Math.hypot(s.x - q.x, s.z - q.z) > near) continue; if (!meet(map, x0, y, z0, s.x, s.y + (s.prone ? 0.3 : 0.9), s.z)) return true; } return false;
  }
  // a bullet that flew from a to b, against a proximity bomb: whoever is no friend of his sets it off, and he himself
  shot(ax, ay, az, bx, by, bz, who) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, l = dx * dx + dy * dy + dz * dz || 1; for (const q of this.list) { if (q.kind !== NEAR || (who !== q.by && friends(who, q))) continue; const x = q.x + q.nx * 0.05, y = q.y + q.ny * 0.05, z = q.z + q.nz * 0.05, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / l)); if (Math.hypot(ax + dx * t - x, ay + dy * t - y, az + dz * t - z) < SIZE) return q; } return null;
  }
  // so does another blast near by, a moment later. (Breach packs wait for the detonator, whatever happens round them)
  blast(kind, x, y, z) { const B = BLASTS[kind]; if (B.damage) for (const q of this.list) if (q.kind === NEAR && fades(B, Math.hypot(q.x - x, q.y - y, q.z - z)) > 0.25) q.lit = q.lit ? Math.min(q.lit, 6) : 6; }
}
