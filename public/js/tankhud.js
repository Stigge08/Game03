// In a tank: where the shell or the machine gun will strike, how far the reload is, how hot the gun is, how the hull is doing,
// which way the turret stands on the hull, and what to do when something is wrong. Also the warning at an enemy base, which a
// helicopter gets too. Speed and seats stand in the panel all vehicles have (main.js).
import { CANNON, HATCH, TANK, mans, muzzle, toHit } from '../../shared/tank.js';
import { KIND as BOAT, TWIN, TWIN_GUN, trunnion } from '../../shared/boat.js';
import { KIND as WADER } from '../../shared/amphib.js';
import { SMOKE } from '../../shared/smoke.js';
import { GUNS } from '../../shared/weapons.js';
import { GRACE, trespass } from '../../shared/battle.js';
import { heightAt } from '../../shared/terrain.js';

const el = (cls, html = '') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; return d; };
const G = 9.81;
export { toHit };
// Where a shell fired now would come by at `range` m, or strike the ground before that. out: kept from picture to picture
export function lands(map, c, s, range, out = {}, dt = 1) {
  const boat = c.kind === BOAT, SHELL = GUNS[boat ? TWIN_GUN : 14], [x, y, z] = boat ? trunnion(c) : muzzle(c, s), yaw = s.aimYaw, pitch = s.aimPitch, k = Math.cos(pitch), vx = Math.sin(yaw) * k * SHELL.speed + c.vx, vy = Math.sin(pitch) * SHELL.speed + c.vy, vz = Math.cos(yaw) * k * SHELL.speed + c.vz, high = (t) => y + vy * t - G * SHELL.falls * t * t / 2, over = (t) => high(t) - heightAt(map, x + vx * t, z + vz * t);
  const most = Math.max(0.03, (range - 6) / SHELL.speed); let t = most; for (let i = 1; i <= 30; i++) { let b = most * i / 30; if (over(b) >= 0) continue; let a = most * (i - 1) / 30; for (let j = 0; j < 9; j++) { const m = (a + b) / 2; if (over(m) < 0) b = m; else a = m; } t = b; break; }
  out.t = out.t === undefined ? t : out.t + (t - out.t) * (1 - Math.exp(-dt * 16)); out.x = x + vx * out.t; out.y = high(out.t); out.z = z + vz * out.t; return out;
}
export class TankHud {
  constructor(root) {
    this.root = root; this.mark = el('nose', '<svg viewBox="-30 -30 60 60" aria-hidden="true"><circle r="11"/><path d="M-20 0h9M11 0h9M0 11v9"/><circle class="dot" r="1.6"/></svg>'); this.sight = el('gunner', '<svg viewBox="-100 -60 200 120" aria-hidden="true"><path d="M-40 0h28M12 0h28M0 12v24M-5 18h10M-4 24h8M-3 30h6M-92 -46v-10h16M92 -46v-10h-16M-92 46v10h16M92 46v10h-16"/></svg>'); this.dot = el('ring', '<svg viewBox="-30 -30 60 60" aria-hidden="true"><path d="M-18 0h10M8 0h10M0 -18v10M0 8v10"/><circle class="dot" r="1.4"/></svg>');
    this.state = el('state', '<p class="alarm" role="status" hidden></p><div class="row ammo"><span></span><b></b><div class="bar"><i></i></div></div><div class="row smoke"><span>Smoke</span><b></b><div class="bar"><i></i></div></div><div class="row ramp" hidden><span>Ramp</span><b></b></div><div class="row hull"><span>Tank</span><b></b><div class="bar"><i></i></div></div>'); this.dial = el('dial', '<svg viewBox="-20 -24 40 48" aria-hidden="true"><path d="M-9 -13h18v26h-18z"/><g><circle r="5.5"/><path d="M0 -5.5v-15"/></g></svg>'); root.append(this.mark, this.sight, this.dot, this.dial, this.state); this.was = {}; this.at = {}; this.near = 0;
  }
  // the tank he sits in has thrown its smoke
  smoked() { this.puffed = performance.now(); }
  once(k, v, f) { if (this.was[k] !== v) { this.was[k] = v; f(v); } }
  // c: the vehicle he sits in as it is drawn, or null (kind 1: only the warning); aim: { range }; sighted: through the glass
  update(s, c, { map, to, bases, team, sighted, range, dt, loaded, key = '', ramp = '' }) {
    this.once('on', !!c, (v) => { this.root.hidden = !v; }); if (!c) { this.at.t = undefined; this.near = 0; return; } const boat = c.kind === BOAT, wader = c.kind === WADER, tank = c.kind === 2 || boat || wader, top = s.weapon === HATCH, gun = tank && !wader && (s.weapon === CANNON || s.weapon === TWIN) && mans(c, s);
    this.near = trespass(bases, team, c, map.guns) ? this.near + dt : Math.max(0, this.near - 2 * dt); const left = Math.max(0, Math.ceil(GRACE - this.near)), base = this.near > 0 && trespass(bases, team, c, map.guns);
    const alarm = base ? (left ? `Their base: turn back, ${left} s` : 'Under fire from their base: turn back') : !tank ? '' : c.hp < 30 ? 'On fire: get out' : ''; this.once('alarm', alarm, (v) => { const p = this.state.firstChild; p.hidden = !v; p.textContent = v; p.classList.toggle('bad', !!v); });
    const roof = !c.kind && top; this.once('tank', wader ? 3 : tank ? 1 : roof ? 2 : 0, (v) => { this.state.classList.toggle('bare', !v); this.state.classList.toggle('roof', v === 2); this.dial.hidden = v !== 1 || wader; }); const p = gun ? to(lands(map, c, s, range, this.at, dt)) : null; if (!gun) this.at.t = undefined; this.once('mark', p ? `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px)` : '', (v) => { this.mark.hidden = !v; if (v) this.mark.style.transform = v; });
    this.once('sight', gun && sighted, (v) => { this.sight.hidden = !v; }); this.once('dot', top, (v) => { this.dot.hidden = !v; }); if (!tank && !roof) return; if (tank && !wader) this.once('turret', Math.round(-c.gy * 180 / Math.PI), (v) => this.dial.querySelector('g').setAttribute('transform', `rotate(${v})`));
    const has = gun || top, load = s.seat ? c.load : Math.max(c.load, 0), hot = top || boat, [text, part] = hot ? [s.up ? 'Too hot' : `${s.heat}%`, s.heat / 100] : load > 0 ? [`${(load / 60).toFixed(1)} s`, 1 - load / TANK.reload] : ['Ready', 1];
    this.once('has', has, (v) => { this.state.querySelector('.ammo').hidden = !v; }); this.once('name', hot, (v) => { this.state.querySelector('.ammo span').textContent = v ? 'Gun heat' : 'Main gun'; }); this.once('what', c.kind, (v) => { this.state.querySelector('.hull span').textContent = v === BOAT ? 'Boat' : v === WADER ? 'Transport' : 'Tank'; this.state.querySelector('.ramp').hidden = v !== WADER; }); if (wader) this.once('ramp', `${c.open ? (c.ramp > 0.97 ? 'Down' : 'Going down') : c.ramp > 0.03 ? 'Going up' : 'Up'}${!s.seat && ramp ? `: ${ramp}` : ''}`, (v) => { this.state.querySelector('.ramp b').textContent = v; }); this.once('ammo', text, (v) => { this.state.querySelector('.ammo b').textContent = v; }); this.once('part', Math.round(part * 200) / 2, (v) => { this.state.querySelector('.ammo i').style.width = `${v}%`; }); this.once('stop', hot ? !!s.up : load > 0, (v) => { this.state.querySelector('.ammo').classList.toggle('stop', v); this.mark.classList.toggle('stop', v); if (!v && gun && !boat && this.fed !== undefined) loaded?.(); this.fed = 1; }); if (roof) return;
    const wait = Math.max(0, SMOKE.again / 60 - (performance.now() - (this.puffed ?? -1e9)) / 1000); this.once('smoke', wait ? `${Math.ceil(wait)} s` : `Ready: ${key}`, (v) => { this.state.querySelector('.smoke b').textContent = v; this.state.querySelector('.smoke').classList.toggle('stop', wait > 0); }); this.once('puff', Math.round((1 - wait * 60 / SMOKE.again) * 100), (v) => { this.state.querySelector('.smoke i').style.width = `${v}%`; });
    this.once('hull', c.hp, (v) => { this.state.querySelector('.hull b').textContent = v; this.state.querySelector('.hull i').style.width = `${v}%`; this.state.querySelector('.hull').classList.toggle('stop', v < 30); });
  }
}
