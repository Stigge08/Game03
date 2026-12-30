// The height meter of the helicopters: a scale that slides past a pointer, as in a cockpit. The number is metres over what is
// under it (ground, roof or water); beside it how fast it climbs or sinks. Red: coming down too hard, this close to the ground.
const STEP = 10, SLOW = 0.4;   // metres from one number to the next; m/s that counts as level
const el = (cls, text = '') => { const e = document.createElement('div'); e.className = cls; e.textContent = text; return e; };
// what the meter says for a height, a speed upwards and how hard it may land (m/s)
export const reading = (high, up, hard = 5) => ({ metres: Math.max(0, Math.round(high)), climb: Math.abs(up) < SLOW ? 0 : Math.round(up) || Math.sign(up), danger: up < -hard && high / -up < 2.2 });
export class HeightMeter {
  constructor(root) {
    this.root = root; this.was = {}; this.y = 0; this.up = 0; this.top = 0; this.tape = el('tape'); const scale = el('scale'); scale.append(this.tape); this.now = el('now'); this.now.append((this.number = el('number')), el('unit', 'm')); this.rate = el('rate'); root.append((this.lamp = el('name', 'Height')), scale, this.now, this.rate);
  }
  once(k, v, f) { if (this.was[k] !== v) { this.was[k] = v; f(v); } }
  // top: as high as it goes; jump: from where a parachute has time to open; light: from where the green light is on
  // ropes: up to where they reach the ground, 0 without any
  build(top, jump, light, ropes) {
    this.top = top; this.tape.replaceChildren(el('ground')); this.tape.style.setProperty('--top', top); for (let m = 0; m <= top; m += STEP) { const e = el(m === jump ? 'step leap' : 'step', m === jump ? `${m} Safe` : m === ropes ? '' : m); e.style.setProperty('--at', m); this.tape.append(e); }
    const e = el('step leap', 'Light'); e.style.setProperty('--at', light); this.tape.append(e);
    this.zone = null; if (ropes) { this.zone = el('ropes', `${ropes} Ropes`); this.zone.style.setProperty('--at', ropes); this.tape.append(this.zone); this.was.near = undefined; }
  }
  // high: metres under it, up: m/s upwards; null: not in a helicopter
  update(high, up, dt, { top, jump, light, ropes = 0 }) {
    const on = high !== null; this.once('on', on, (v) => { this.root.hidden = !v; if (v) this.fresh = true; }); if (!on) return; this.once('kind', `${top} ${jump} ${light} ${ropes}`, () => this.build(top, jump, light, ropes)); if (this.zone) this.once('near', high <= ropes, (v) => this.zone.classList.toggle('on', v)); if (high > light + 1) this.go = true; else if (high < light - 1) this.go = false; this.once('go', !!this.go, (v) => this.lamp.classList.toggle('go', v));
    // (over a house or a cliff the ground jumps: the scale runs there, it never leaps)
    const k = this.fresh ? 1 : 1 - Math.exp(-dt * 14); this.y += (high - this.y) * k; this.up += (up - this.up) * (this.fresh ? 1 : 1 - Math.exp(-dt * 8)); this.fresh = false; const r = reading(this.y, this.up);
    this.once('at', this.y.toFixed(2), (v) => this.tape.style.setProperty('--high', v)); this.once('metres', r.metres, (v) => { this.number.textContent = v; }); this.once('climb', r.climb, (v) => { this.rate.textContent = v ? `${v > 0 ? '▲' : '▼'} ${Math.abs(v)} m/s` : 'Level'; }); this.once('danger', r.danger, (v) => this.root.classList.toggle('danger', v));
  }
}
