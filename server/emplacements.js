// The guns of the military bases (shared/emplacement.js): whom each sees, how it turns and fires while nobody is at it, and what
// destroys it. A gun that is gone stays gone until the next battle.
import { clamp, wrapAngle } from '../fieldkit/core/math.js';
import { ARMOUR, KINDS, NOBODY, gunBullet, gunsOf, limit, muzzleOf } from '../shared/emplacement.js';
import { holderOf } from '../shared/fort.js';
import { POINTS, WHY, friends } from '../shared/battle.js';
import { BLASTS, BOOM, fades } from '../shared/blast.js';
import { GRAVITY, meet } from '../shared/bullets.js';
import { TICK_RATE, groundAt } from '../shared/sim.js';
import { veiled } from '../shared/smoke.js';
import { heightAt } from '../shared/terrain.js';
import { GUNS } from '../shared/weapons.js';

const LOOK = 10, ON = 0.03, MOST = 0.6;   // ticks between two looks round; how exactly it points before it fires; how much of a whole one a single blast takes, but for the two that end it at once
export class Emplacements {
  constructor(game) { this.game = game; this.list = []; this.open(); }
  // whole again, for a new map or a new battle; each belongs to the side whose base it stands in
  open() {
    const { map } = this.game.current; this.list = map.meta?.forts?.length ? gunsOf(map) : []; map.guns = this.list.length ? this.list : null;
    this.list.forEach((g, i) => { g.id = i; g.foe = null; g.on = g.cool = g.fired = 0; g.by = this.nobody(g); }); this.sides();
  }
  // Whose each is: his whose base it stands in, but the attackers' base is the defenders' until it is taken (Breakthrough). Called again then
  sides() {
    const { map } = this.game.current, B = this.game.battle; for (const g of this.list) { const was = g.team, [x, z] = map.meta.forts[g.base], at = { x, z }; g.team = holderOf(map, B, at); g.by.team = g.team; g.foe = null; if (was !== g.team) for (const p of this.game.players.values()) if (p.s.man === g.id + 1 && p.team !== g.team) p.s.man = 0; }
  }
  // whoever is asked who fired it gets this: a soldier nobody sees, who counts for nothing
  nobody(g) { return { id: NOBODY, bot: true, team: g.team, alive: false, name: KINDS[g.kind].name, kills: 0, falls: 0, score: 0, s: { id: 0, x: g.x, y: g.y0, z: g.z } }; }
  crew(c) { for (const id of c.seats) { const p = id && this.game.players.get(id); if (p) return p; } return null; }
  // is c something gun g fires at by itself, and can it reach it? How far off, or 0
  foe(g, c) {
    const K = KINDS[g.kind], { map } = this.game.current; if (c.hp <= 0 || c.doom) return 0; if (g.kind === ARMOUR ? c.kind % 2 : !(c.kind === 1 || c.kind === 3) || c.down) return 0;
    const d = Math.hypot(c.x - g.x, c.z - g.z); if (d > g.reach || d < 4) return 0; const p = this.crew(c); if (!p || friends(p, g) || !g.team) return 0; if (K.high && c.y - heightAt(map, c.x, c.z) > K.high) return 0;
    const yaw = Math.atan2(c.x - g.x, c.z - g.z), pitch = Math.atan2(c.y + 0.5 - g.y, d), [a, b] = limit(g, yaw, pitch); if (Math.abs(wrapAngle(a - yaw)) > 0.01 || Math.abs(b - pitch) > 0.01) return 0;
    if (veiled(map.smokes, this.game.tick, g.x, g.y, g.z, c.x, c.y + 0.5, c.z)) return 0;
    const m = meet(map, ...muzzleOf(g, yaw, pitch), c.x, c.y + 0.5, c.z); return m && m.of !== c ? 0 : d;
  }
  // where to point to hit it as it moves
  lead(g, c) {
    const G = GUNS[KINDS[g.kind].gun]; let x = c.x, y = c.y + (g.kind === ARMOUR ? 0.3 : 0.6), z = c.z, t = 0; for (let n = 0; n < 3; n++) { t = Math.hypot(x - g.x, y - g.y, z - g.z) / G.speed; x = c.x + c.vx * t; z = c.z + c.vz * t; y = c.y + (g.kind === ARMOUR ? 0.3 : 0.6 + c.vy * t) + GRAVITY * (G.falls ?? 1) * t * t / 2; }
    return [Math.atan2(x - g.x, z - g.z), Math.atan2(y - g.y, Math.hypot(x - g.x, z - g.z))];
  }
  update() {
    const { game } = this, now = game.tick, { map } = game.current; if (!this.list.length) return; if (map.guns !== this.list) map.guns = this.list;
    const at = new Map(); for (const p of game.players.values()) { const k = p.alive && p.s.man; if (!k) continue; if (at.has(k) || !this.list[k - 1]) p.s.man = 0; else at.set(k, p); }
    this.list.forEach((g, i) => {
      if (g.hp <= 0) { g.who = 0; g.up = false; return; } if (g.kind === ARMOUR && (now + i) % 30 === 0 && groundAt(map, g.x, g.z, g.y0 + 0.5) < g.y0 - 1) return this.hurt(g, g.hp, null); const K = KINDS[g.kind], p = at.get(i + 1); g.who = p?.id || 0; if (g.cool) g.cool--; if (p) { [g.yaw, g.pitch] = limit(g, p.s.aimYaw, p.s.aimPitch); g.foe = null; g.up = false; g.on = 0; return; }
      if ((now + i) % LOOK === 0) { let best = null, far = 1e9; for (const c of map.cars || []) { const d = this.foe(g, c), v = d * (c === g.foe ? 0.7 : 1); if (d && v < far) { far = v; best = c; } } if (best !== g.foe) g.on = 0; g.foe = best; } g.up = !!g.foe;
      let to = g.face + Math.sin((now + i * 97) / 150) * Math.min(0.9, K.arc * 0.7), up = g.kind === ARMOUR ? 0 : 0.35, pace = K.turn * 0.3; if (g.foe) { [to, up] = this.lead(g, g.foe); pace = K.turn; } [to, up] = limit(g, to, up); pace /= TICK_RATE;
      const off = g.kind === ARMOUR ? wrapAngle(to - g.face) - wrapAngle(g.yaw - g.face) : wrapAngle(to - g.yaw); g.yaw = wrapAngle(g.yaw + clamp(off, -pace, pace)); g.pitch += clamp(up - g.pitch, -pace, pace); if (!g.foe) return;
      if (Math.abs(off) < ON + pace && Math.abs(up - g.pitch) < ON + pace) g.on++; if (g.on < K.locks || g.cool || Math.abs(off) > ON + pace) return;
      g.fired++; g.cool = GUNS[K.gun].every + (K.rest && g.fired % K.burst === 0 ? K.rest : 0); g.shots = (g.shots + 1) & 255; const b = gunBullet(g, g.shots + i * 97); b.by = g.by; b.from = g.by.s; b.back = 0; game.combat.bullets.push(b);
    });
  }
  // a player at gun k fired it: the others see it by its count
  manned(p) { const g = this.list[p.s.man - 1]; if (g) { g.shots = (g.shots + 1) & 255; g.cool = GUNS[KINDS[g.kind].gun].every; } }
  hurt(g, n, by, silent = false) {
    if (g.hp <= 0 || (by && friends(by, g))) return false; g.hp = Math.max(0, g.hp - n); if (g.hp > 0) { if (by && !by.bot) this.game.combat.mark(by); return true; }
    g.foe = null; g.who = 0; g.up = false; for (const p of this.game.players.values()) if (p.s.man === g.id + 1) p.s.man = 0;
    if (by && this.game.battle && by.id !== NOBODY) this.game.battle.gain(by, POINTS.gun, WHY.GUN, g.kind);
    if (!silent) this.game.combat.blast(BOOM.sentry, g.x, g.y - 0.3, g.z, by);
    return true;
  }
  // Only what goes off inside its tower, or against its dome, reaches it. A soldier's rocket or breach pack against either ends it at once
  blast(kind, x, y, z, by) {
    const B = BLASTS[kind], ends = kind === BOOM.rocket || kind === BOOM.charge || kind === BOOM.near; if (kind === BOOM.sentry || !B.damage) return; for (const g of this.list) { const K = KINDS[g.kind]; if (g.hp <= 0 || y < g.y0 - 0.5 || y > g.y0 + K.lid) continue; const dx = x - g.cx, dz = z - g.cz, s = Math.sin(g.face), c = Math.cos(g.face), box = K.box + (ends ? 0.8 : 0); if (Math.abs(dx * c - dz * s) > box || Math.abs(dx * s + dz * c) > box) continue; if (ends) { this.hurt(g, g.hp, by); continue; }
      const near = clamp(y, g.y0 + 0.4, g.y), k = fades(B, Math.max(0, Math.hypot(g.x - x, near - y, g.z - z) - (g.kind === ARMOUR ? 0 : 1.5))); if (k > 0.05) this.hurt(g, Math.min(K.hp * MOST, B.damage * k), by); }
  }
}
