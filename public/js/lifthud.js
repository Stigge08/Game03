// In the transport helicopter: how it is doing, how its ramp and side doors stand and whether one can jump; at a gun how hot it is. How fast
// stands in the panel all vehicles have (main.js), how high on the meter (height.js).
import { CHUTE, CREW, ROPE, SAFE, STEP, atHand, dangles, hooks, isOpen, slidOpen } from '../../shared/transport.js';

const el = (cls, html = '') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; return d; };
// what the light says about a jump from so high up: [text, how it looks]
export const verdict = (high, go = high >= SAFE, sides = false) => (high < STEP ? ['Low enough to step out', 'go'] : sides && high <= ROPE + 1 ? ['Green light: out by a side door, down the rope', 'go'] : go ? ['Green light: jump', 'go'] : high >= CHUTE ? [`Safe to jump; green from ${SAFE} m`, 'near'] : [sides ? 'Red light: no rope, no parachute; the door shuts again' : `Too low: ${CHUTE} m to jump`, 'stop']);
// what Use would do for him here, in words
const doing = (at, s, c, keys) => { const say = !s.seat || !keys.use ? '' : s.seat < CREW ? 'back into the hold' : at === 'rope' ? 'down the rope' : at === 'doors' ? `${c.sides ? 'close' : 'open'} the side doors` : at === 'ramp' ? `${c.open ? 'close' : 'open'} the ramp` : at === 0 ? 'take the pilot’s seat' : at ? 'take the gun' : ''; return say && `${keys.use}: ${say}`; };
export class LiftHud {
  constructor(root) {
    this.root = root; this.sight = el('gunner', '<svg viewBox="-100 -60 200 120" aria-hidden="true"><path d="M-30 0h20M10 0h20M0 10v18"/><circle class="dot" r="1.4"/></svg>');
    this.state = el('state', '<p class="alarm" role="status" hidden></p><div class="row light"><span>Ramp</span><b></b></div><div class="row slide"><span>Side doors</span><b></b></div><p class="jump"></p><div class="row ammo"><span>Gun heat</span><b></b><div class="bar"><i></i></div></div><div class="row hull"><span>Helicopter</span><b></b><div class="bar"><i></i></div></div><p class="tip"></p>'); root.append(this.sight, this.state); this.was = {}; this.go = false;
  }
  // on a rope: how far to go, or that it ends in the air and what letting go would mean. high: his own height
  rope(s, high) { return hooks(s) ? ['Hooking on', 'go'] : !dangles(s) ? [`On the rope: ${Math.round(high)} m to go`, 'go'] : high < 4 ? ['The rope ends here. Low enough to let go', 'go'] : high >= CHUTE ? ['The rope ends here. High enough for the parachute', 'go'] : [`The rope ends ${Math.round(high)} m up. Hang on, or you fall`, 'stop']; }
  once(k, v, f) { if (this.was[k] !== v) { this.was[k] = v; f(v); } }
  // c: the helicopter as it is drawn, or null; high: metres under it; keys: { use, ramp, doors }, '' where there is none to name
  update(s, c, high, keys) {
    this.once('on', !!c, (v) => { this.root.hidden = !v; }); if (!c) return; const q = (n) => this.state.querySelector(n), gun = s.seat === 1 || s.seat === 2; this.once('gun', gun, (v) => { this.sight.hidden = !v; q('.ammo').hidden = !v; });
    if (gun) { this.once('heat', s.up ? 'Too hot' : `${s.heat}%`, (v) => { q('.ammo b').textContent = v; }); this.once('part', s.heat, (v) => { q('.ammo i').style.width = `${v}%`; }); this.once('stop', !!s.up, (v) => q('.ammo').classList.toggle('stop', v)); }
    this.once('hull', Math.max(0, c.hp), (v) => { q('.hull b').textContent = v; q('.hull i').style.width = `${v}%`; q('.hull').classList.toggle('stop', v < 30); });
    this.once('ramp', isOpen(c) ? 'Open' : c.open ? 'Opening' : c.ramp > 0.02 ? 'Closing' : 'Closed', (v) => { q('.light b').textContent = v; }); this.once('slid', slidOpen(c) && c.sides ? 'Open' : c.sides ? 'Opening' : c.slid > 0.02 ? 'Closing' : 'Closed', (v) => { q('.slide b').textContent = v; }); if (high > SAFE + 1) this.go = true; else if (high < SAFE - 1) this.go = false;
    const [say, look] = (c.open || c.sides) && !c.down && !gun ? (s.hang > 0 ? this.rope(s, high) : verdict(high, this.go, slidOpen(c) && !!s.seat || !!c.sides)) : ['', '']; this.once('say', say, (v) => { const p = q('.jump'); p.hidden = !v; p.textContent = v; }); this.once('look', look, (v) => { const p = q('.jump'); p.classList.toggle('go', v === 'go'); p.classList.toggle('no', v === 'stop'); });
    const at = s.seat >= CREW && !(s.hang > 0) ? atHand(c, s, high) : null, tip = s.hang > 0 ? (dangles(s) && keys.jump ? `${keys.jump}: let go` : '') : [doing(at, s, c, keys), keys.ramp && at !== 'ramp' && `${keys.ramp}: ${c.open ? 'close' : 'open'} the ramp`, s.seat && keys.doors && at !== 'doors' && `${keys.doors}: ${c.sides ? 'close' : 'open'} the side doors`].filter(Boolean).join(' · '); this.once('tip', tip, (v) => { q('.tip').hidden = !v; q('.tip').textContent = v; });
    const alarm = c.doom ? 'Shot down' : c.hp < 30 ? 'Badly hit: land it' : !c.seats[0] && !c.down ? `Nobody is flying${c.vy < -0.3 ? ': it comes down by itself' : ''}` : c.rev < 0.75 && c.seats[0] && !s.seat ? 'Starting up' : ''; this.once('alarm', alarm, (v) => { const p = q('.alarm'); p.hidden = !v; p.textContent = v; p.classList.toggle('bad', !!c.doom || c.hp < 30); });
  }
}
