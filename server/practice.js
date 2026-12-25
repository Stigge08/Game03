// Practice soldiers, until there are real bots: a few stand, walk or crouch in front of the spawn to be shot at, and one
// shoots back, badly. They are ordinary soldiers driven by made-up input. PRACTICE=0 leaves them out.
// And targets, from the testing list (testing.js): they stand still at certain distances, belong to neither side (team 0, so no
// flag, ticket or score knows of them, and bots leave them alone), never fall, and tell who shoots them how much it was.
import { BTN, CMD, landing, spawnSoldier, step } from '../shared/sim.js';
import { meet, shoulder } from '../shared/bullets.js';
import { heightAt, waterAt } from '../shared/terrain.js';
import { writeHit } from '../shared/protocol.js';
import { wrapAngle, clamp } from '../fieldkit/core/math.js';
import { WAIT } from './combat.js';
import { CLASSES } from '../shared/classes.js';

const POSTS = [[-6, 38, 'still'], [9, 55, 'strafe'], [-16, 75, 'pace'], [4, 28, 'crouch'], [24, 85, 'fight'], [-30, 130, 'still'], [18, 180, 'pace'], [0, 260, 'still']];
const FORGETS = 120;   // ticks without a hit until a target is whole again
export class Practice {
  constructor(game, n) { this.game = game; this.targets = []; this.list = []; for (let i = 0; i < Math.min(n, POSTS.length); i++) { const p = game.add(`Practice ${i + 1}`, null); p.bot = { post: POSTS[i], t: i * 40, yaw: Math.PI, pitch: 0, rest: 0 }; this.list.push(p); this.place(p); } }
  place(p) { const { map } = this.game.current, c = map.meta.spawn, [x, z] = p.bot.post; this.game.spawn(p, null); spawnSoldier(p.s, map, [0, 0], landing(map, c.x + x, c.z + z)); p.bot.yaw = Math.PI; p.bot.home = { x: p.s.x, z: p.s.z }; }
  // targets at so many metres in front of p, as near to straight ahead as there is a clear view of them
  aim(p, yaw, metres) {
    this.clear(); const { game } = this, { map } = game.current, eye = p.s.y + 1.58, edge = map.half - 16, bots = game.battle?.bots; this.on = map;
    metres.forEach((d, n) => { let best = null;
      for (let k = 0; k <= (d < 200 ? 40 : 120) && !best; k++) { const a = yaw - 0.24 + n * 0.16 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.05, x = p.s.x + Math.sin(a) * d, z = p.s.z + Math.cos(a) * d; if (Math.max(Math.abs(x), Math.abs(z)) > edge) continue; const y = heightAt(map, x, z), w = waterAt(map, x, z), at = { x, y, z }; if ((w !== null && w > y + 0.3) || this.targets.some((t) => Math.abs(wrapAngle(Math.atan2(t.s.x - p.s.x, t.s.z - p.s.z) - a)) < 0.13)) continue;
        if ([0.5, 1.6].some((h) => meet(map, p.s.x, eye, p.s.z, x, y + h, z)) || (bots && bots.clear(map, p.s, at, d, eye, y + 1.2) < 0.8) || (d >= 200 && this.behind(map, p.s, at, eye, y))) continue; best = at; }
      if (!best) return; const t = game.add(`${d} m`, null); t.bot = {}; t.target = d; t.shots = 0; game.combat.fresh(t); t.safeTill = 0; const to = Math.atan2(p.s.x - best.x, p.s.z - best.z); Object.assign(t.s, { x: Math.fround(best.x), y: Math.fround(best.y), z: Math.fround(best.z), yaw: to, aimYaw: to, weapon: 1 }); t.alive = true; this.targets.push(t); });
    return this.targets.map((t) => t.target);
  }
  // far off, a single branch in front hides a whole man: is any tree in the way, or nearly?
  behind(map, s, at, y0, y1) {
    const T = map.trees; if (!T) return false; const x = at.x - s.x, z = at.z - s.z, l = Math.hypot(x, z), u = x / l, v = z / l; for (let k = 0; k < T.n; k++) { const a = T.x[k] - s.x, b = T.z[k] - s.z, on = a * u + b * v; if (on > 0 && on < l + 1 && Math.abs(a * v - b * u) < 4.2 * T.scale[k] && y0 + (y1 - y0) * on / l < T.y[k] + 22 * T.scale[k]) return true; } return false;
  }
  clear() { for (const t of this.targets) this.game.players.delete(t.id); this.targets = []; }
  // told by combat.js in place of the harm: only who plays hears of it. At nothing left it is whole again
  struck(t, by, n, flags) { if (by.bot || by === t || flags & 32) return; const { s } = t; t.hurtAt = this.game.tick; s.hp = Math.max(0, s.hp - n); if (!s.hp) { flags |= 2; s.hp = 100; s.helmet = CLASSES[s.kit].helmet; } writeHit(by.events.push(), t.id, flags, n); }
  update() {
    const { game } = this, now = game.tick, map = game.current.map; if (this.targets.length && this.on !== map) this.clear(); for (const t of this.targets) if (now - t.hurtAt > FORGETS) { t.s.hp = 100; t.s.helmet = CLASSES[t.s.kit].helmet; }
    for (const p of this.list) {
      const b = p.bot, s = p.s, kind = b.post[2]; if (!p.alive || (s.dead && now - p.deadAt > WAIT + 60)) { this.place(p); continue; } b.t++;
      const i = { seq: 0, mx: 0, mz: 0, yaw: b.yaw, pitch: b.pitch, buttons: 0, cmd: 0 }; if (now < b.hold && s.hp > 0) { step(map, s, i); continue; } if (s.hp === 0) { if (now - p.downAt > 480) i.buttons = BTN.USE; } else if (!s.weapon && !s.act) i.cmd = CMD.MEDIUM;
      else if (kind === 'strafe') { i.buttons = BTN.AIM; i.mx = b.t % 240 < 120 ? 1 : -1; } else if (kind === 'crouch') i.buttons = b.t % 500 < 250 ? BTN.CROUCH : 0; else if (kind === 'pace') { i.yaw = b.t % 480 < 240 ? Math.PI / 2 : -Math.PI / 2; i.mz = 1; } else if (kind === 'fight') this.fight(p, i, map);
      step(map, s, i, (q) => game.combat.shoot(p, q, 0));
    }
  }
  fight(p, i, map) {
    const b = p.bot, s = p.s; let to = null, d = 60;
    for (const q of this.game.players.values()) { if (q.bot || !q.alive || q.s.hp === 0) continue; const l = Math.hypot(q.s.x - s.x, q.s.z - s.z); if (l < d) { const [x, y, z] = shoulder(s); if (!meet(map, x, y, z, q.s.x, q.s.y + 1.2, q.s.z)) { d = l; to = q.s; } } }
    if (!to) { b.pitch *= 0.95; return; } if (s.mag === 0 || (s.mag < 8 && b.rest > 40)) i.cmd = CMD.RELOAD;
    const [x, y, z] = shoulder(s), off = Math.sin(b.t * 0.021) * 0.05, yaw = Math.atan2(to.x - x, to.z - z) + off, pitch = Math.atan2(to.y + 1.1 - y, d) + Math.sin(b.t * 0.034 + 1) * 0.026, turn = wrapAngle(yaw - b.yaw); b.yaw += clamp(turn, -0.05, 0.05); b.pitch += clamp(pitch - b.pitch, -0.03, 0.03);
    i.yaw = b.yaw; i.pitch = b.pitch; i.buttons = BTN.AIM; b.rest = b.t % 110; if (b.rest < 22 && Math.abs(turn) < 0.06) i.buttons |= BTN.FIRE; i.mx = b.t % 600 < 90 ? 0.8 : b.t % 600 > 300 && b.t % 600 < 390 ? -0.8 : 0;
  }
}
