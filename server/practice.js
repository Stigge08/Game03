// Practice soldiers, until there are real bots: a few stand, walk or crouch in front of the spawn to be shot at, and one
// shoots back, badly. They are ordinary soldiers driven by made-up input. PRACTICE=0 leaves them out.
import { BTN, CMD, landing, spawnSoldier, step } from '../shared/sim.js';
import { meet, shoulder } from '../shared/bullets.js';
import { wrapAngle, clamp } from '../fieldkit/core/math.js';
import { WAIT } from './combat.js';

const POSTS = [[-6, 38, 'still'], [9, 55, 'strafe'], [-16, 75, 'pace'], [4, 28, 'crouch'], [24, 85, 'fight'], [-30, 130, 'still'], [18, 180, 'pace'], [0, 260, 'still']];
export class Practice {
  constructor(game, n) { this.game = game; this.list = []; for (let i = 0; i < Math.min(n, POSTS.length); i++) { const p = game.add(`Practice ${i + 1}`, null); p.bot = { post: POSTS[i], t: i * 40, yaw: Math.PI, pitch: 0, rest: 0 }; this.list.push(p); this.place(p); } }
  place(p) { const { map } = this.game.current, c = map.meta.spawn, [x, z] = p.bot.post; this.game.spawn(p, null); spawnSoldier(p.s, map, [0, 0], landing(map, c.x + x, c.z + z)); p.bot.yaw = Math.PI; p.bot.home = { x: p.s.x, z: p.s.z }; }
  update() {
    const { game } = this, now = game.tick, map = game.current.map;
    for (const p of this.list) {
      const b = p.bot, s = p.s, kind = b.post[2]; if (!p.alive || (s.dead && now - p.deadAt > WAIT + 60)) { this.place(p); continue; } b.t++;
      const i = { seq: 0, mx: 0, mz: 0, yaw: b.yaw, pitch: b.pitch, buttons: 0, cmd: 0 }; if (s.hp === 0) { if (now - p.downAt > 480) i.buttons = BTN.USE; } else if (!s.weapon && !s.act) i.cmd = CMD.MEDIUM;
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
