// What the screen tells whoever is in the air (how long to the green light, how high, how fast) and whoever looks
// through the binoculars (how far, what he can call in, how long until the next), and the warning when shells are coming.
import { CALLS, RECON } from '/shared/strike.js';

const el = (cls, html = '') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; return d; }, css = (c) => `rgb(${c.map((v) => Math.round(255 * Math.min(1, v * 0.8 + 0.2))).join()})`;
export class AirHud {
  constructor(root) {
    this.was = {}; this.air = el('air', '<p></p><div class="nums"><span><b></b> m up</span><span><b></b> km/h down</span></div><div class="alt"><i></i></div>'); this.scope = el('scope', '<svg viewBox="-100 -100 200 200" aria-hidden="true"><path d="M-46 0H-8M8 0H46M0 8V34M0 -8V-16M-40 -3V3M-30 -5V5M-20 -3V3M20 -3V3M30 -5V5M40 -3V3M-3 16H3M-5 24H5"/></svg><p class="range"></p>'); this.calls = el('calls', '<h3></h3>'); this.warn = el('incoming', 'Shells incoming. Get away from the marked spot!');
    this.rows = CALLS.slice(1).map((c, i) => { const r = el('call', '<kbd></kbd><i></i><b></b><span></span>'); r.children[0].textContent = i + 1; r.children[1].style.background = css(c.colour); r.children[2].textContent = c.name; r.children[3].textContent = c.text; this.calls.append(r); return r; }); this.tip = el('tip'); this.calls.append(this.tip); root.append(this.scope, this.air, this.calls, this.warn); for (const e of [this.scope, this.air, this.calls, this.warn]) e.hidden = true;
  }
  once(k, v, f) { if (this.was[k] !== v) { this.was[k] = v; f(v); } }
  // P: the plane; up: metres over the ground; down: m/s; seen: metres to what is looked at (null: nothing); danger: metres to where shells fall
  update(s, { P, up, down, scoped, seen, danger, mode, keys }) {
    this.once('air', s.air && !s.dead ? s.air : 0, (a) => { this.air.hidden = !a; this.air.className = `air k${a}`; });
    if (s.air && !s.dead) {
      const t = s.air === 1 ? (P.green ? (s.ey ? 'Go!' : `Green light. ${mode === 'touch' ? 'Tap Jump' : `${keys.jump} to jump`}. ${Math.max(0, Math.ceil(P.left))} s left`) : P.wait > 0 ? `Green light in ${Math.ceil(P.wait)} s. You can walk about` : 'Hold on') : s.air === 2 && s.ey ? 'No parachute' : s.air === 2 ? (up > 400 ? 'Look down and go forward to dive' : `${keys.jump} opens the parachute`) : up > 14 ? 'Left and right turn. Forward is faster, back is slower' : 'Landing'; this.once('text', t, (v) => { this.air.firstChild.textContent = v; });
      this.once('go', s.air === 1 && P.green, (v) => this.air.classList.toggle('go', v)); if (s.air > 1) { const n = this.air.querySelectorAll('b'); this.once('up', up > 60 ? Math.round(up / 5) * 5 : Math.max(0, Math.round(up)), (v) => { n[0].textContent = v; }); this.once('down', Math.round(down * 3.6), (v) => { n[1].textContent = Math.max(0, v); }); this.once('bar', Math.round(Math.min(100, up / 4.4)), (v) => { this.air.lastChild.firstChild.style.height = `${v}%`; }); }
    }
    this.once('scope', scoped, (v) => { this.scope.hidden = !v; document.body.classList.toggle('scoped', v); }); const wait = Math.ceil(s.wait / 60); if (scoped) this.once('range', seen === null ? 'Out of range' : wait ? `${Math.round(seen)} m. Ready in ${wait} s` : `${Math.round(seen)} m`, (t) => { this.scope.lastChild.textContent = t; });
    const list = s.weapon === RECON && !s.dead && s.hp > 0 && !s.air; this.once('calls', list, (v) => { this.calls.hidden = !v; }); if (list) { this.once('caps', (keys.calls || []).join(), () => this.rows.forEach((r, i) => { r.children[0].textContent = keys.calls?.[i] || ''; r.children[0].hidden = !keys.calls?.[i]; })); this.once('call', s.call, (k) => this.rows.forEach((r, i) => r.classList.toggle('on', i + 1 === k))); this.once('wait', wait, (v) => { this.calls.classList.toggle('busy', v > 0); this.calls.firstChild.textContent = v ? `Next call in ${v} s` : 'Call in fire'; }); this.once('tip', `${mode}${scoped}${keys.use}${keys.next}${s.flare > 0}`, () => { this.tip.textContent = s.flare ? 'Firing the flare' : scoped ? `${keys.use} spot enemy · ${keys.fire} call fire · ${keys.next} change` : `${keys.aim} looks through. ${keys.next} changes the call`; }); }
    this.once('warn', danger < 14 && !s.dead && s.hp > 0 && !s.air, (v) => { this.warn.hidden = !v; });
  }
}
