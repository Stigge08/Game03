// In a helicopter: for the pilot where the rockets will land, for the gunner the sight; how it is doing, rockets left or how
// hot the gun is, and what to do when it is badly hurt. How fast stands in the panel all vehicles have (main.js), how high on the meter (height.js).
import { HELI, NOSE, muzzle } from '../../shared/heli.js';
import { CHUTE } from '../../shared/transport.js';
import { GUNS } from '../../shared/weapons.js';
import { heightAt } from '../../shared/terrain.js';

const el = (cls, html = '') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; return d; };
const POD = GUNS[10], G = 9.81;
// Where the pilot's next rockets come down, or how far they get in LONGEST s: flown as they fly (bullets.js), its own speed
// included. The exact moment they meet the ground, so the ring glides over it; dt: and where the ground suddenly lies farther
// off or nearer (past a ridge) it runs there along their path within a few pictures. out: kept from picture to picture
const LONGEST = 2.4;
export function lands(map, c, out = {}, dt = 1) {
  const s = { weapon: 6 }, starts = [0, 1].map((i) => muzzle(c, s, i)), [x, y, z] = [0, 1, 2].map((i) => (starts[0][i] + starts[1][i]) / 2), yaw = starts[0][3] + Math.atan2(Math.sin(starts[1][3] - starts[0][3]), Math.cos(starts[1][3] - starts[0][3])) / 2, pitch = starts[0][4], k = Math.cos(pitch), vx = Math.sin(yaw) * k * POD.speed + c.vx, vy = Math.sin(pitch) * POD.speed + c.vy, vz = Math.cos(yaw) * k * POD.speed + c.vz;
  const high = (t) => y + vy * t - G * POD.falls * t * t / 2, over = (t) => high(t) - heightAt(map, x + vx * t, z + vz * t); let t = LONGEST; out.hits = false;
  for (let b = 0.05; b < LONGEST + 0.01; b += 0.05) if (over(b) < 0) { let a = b - 0.05; for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (over(m) < 0) b = m; else a = m; } t = b; out.hits = true; break; }
  out.t = out.t === undefined ? t : out.t + (t - out.t) * (1 - Math.exp(-dt * 18)); out.x = x + vx * out.t; out.y = high(out.t); out.z = z + vz * out.t; return out;
}
export class HeliHud {
  constructor(root) {
    this.root = root; this.nose = el('nose', '<svg viewBox="-30 -30 60 60" aria-hidden="true"><circle r="15"/><path d="M-26 0h11M15 0h11M0 -26v11M0 15v11"/><circle class="dot" r="1.6"/></svg>'); this.sight = el('gunner', '<svg viewBox="-100 -60 200 120" aria-hidden="true"><path d="M-34 0h22M12 0h22M0 -26v16M0 10v26M-4 22h8M-3 30h6M-90 -48v-8h14M90 -48v-8h-14M-90 48v8h14M90 48v8h-14"/><circle class="dot" r="1"/></svg>');
    this.state = el('state', '<p class="alarm" role="status" hidden></p><div class="row ammo"><span></span><b></b><div class="bar"><i></i></div></div><div class="row hull"><span>Helicopter</span><b></b><div class="bar"><i></i></div></div>'); root.append(this.nose, this.sight, this.state); this.was = {}; this.at = {};
  }
  once(k, v, f) { if (this.was[k] !== v) { this.was[k] = v; f(v); } }
  // c: the helicopter as it is drawn, or null; to(p): where a place in the world is on the screen, in pixels, or null; keys: { up }
  update(s, c, map, to, high, out, dt) {
    this.once('on', !!c, (v) => { this.root.hidden = !v; }); if (!c) { this.at.t = undefined; return; } const gun = s.weapon === NOSE; this.once('gun', gun, (v) => { this.nose.hidden = v; this.sight.hidden = !v; this.state.querySelector('.ammo span').textContent = v ? 'Gun heat' : 'Rockets'; });
    if (!gun) { const p = c.doom ? null : to(lands(map, c, this.at, dt)); this.once('nose', p ? `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px)` : '', (v) => { this.nose.style.visibility = v ? '' : 'hidden'; if (v) this.nose.style.transform = v; }); this.once('near', this.at.hits, (v) => this.nose.classList.toggle('near', v)); }
    const [text, part] = gun ? [s.up ? 'Too hot' : `${s.heat}%`, s.heat / 100] : c.pods ? [`${c.pods}`, c.pods / HELI.pods] : ['Loading', c.load > 1 ? 1 - c.load / HELI.reload : 0.5];
    this.once('ammo', text, (v) => { this.state.querySelector('.ammo b').textContent = v; }); this.once('part', Math.round(part * 100), (v) => { this.state.querySelector('.ammo i').style.width = `${v}%`; }); this.once('stop', gun ? !!s.up : !c.pods, (v) => this.state.querySelector('.ammo').classList.toggle('stop', v));
    this.once('hull', c.hp, (v) => { this.state.querySelector('.hull b').textContent = v; this.state.querySelector('.hull i').style.width = `${v}%`; this.state.querySelector('.hull').classList.toggle('stop', v < 30); });
    const alarm = c.doom ? `Shot down${high >= CHUTE && out ? `: jump out with ${out}` : ''}` : c.hp < 30 ? 'Badly hit: land it' : !c.seats[0] && !c.down ? 'Nobody is flying' : c.rev < 0.75 && c.seats[0] && !gun ? 'Starting up' : ''; this.once('alarm', alarm, (v) => { const p = this.state.firstChild; p.hidden = !v; p.textContent = v; p.classList.toggle('bad', !!c.doom || c.hp < 30); });
  }
}
