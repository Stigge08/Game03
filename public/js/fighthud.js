// What a fight tells the player on the screen: the crosshair and how wide shots go, hits, health, rounds, where a shot
// came from, who fell, and what can be done while down.
const el = (cls, html = '') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; return d; };
import { MAG, SPARE } from '/shared/weapons.js';
export class FightHud {
  constructor(root) {
    this.root = root; this.cross = el('cross', '<i></i><i></i><i></i><i></i>'); this.mark = el('mark', '<svg viewBox="0 0 40 40"><path d="M6 6l8 8M34 6l-8 8M6 34l8-8M34 34l-8-8"/></svg>'); this.red = el('red'); this.arcs = el('arcs'); this.feed = el('feed'); this.vital = el('vital', '<div class="rounds"><b></b><span></span></div><div class="bar"><i></i></div>');
    this.low = el('low', '<p></p><div class="bar"><i></i></div>'); root.append(this.red, this.cross, this.mark, this.arcs, this.feed, this.vital, this.low); this.was = {}; this.pain = 0; this.from = [];
  }
  once(k, v, f) { if (this.was[k] !== v) { this.was[k] = v; f(v); } }
  // gun: what is in hand can shoot; gap: pixels from the middle to where shots may go
  update(s, { gun, gap, yaw, blood, helped, helping, dead, hold, dt }) {
    this.once('gun', !!gun && !dead && s.hp > 0, (on) => { this.cross.hidden = !on; }); if (gun) { this.wide = (this.wide ?? gap) + (gap - (this.wide ?? gap)) * Math.min(1, dt * 22); this.once('gap', Math.round(this.wide * 2) / 2, (v) => this.cross.style.setProperty('--gap', `${v}px`)); } this.once('fade', s.act > 0 && !s.aim, (v) => this.cross.classList.toggle('busy', v));
    const mag = gun ? s[MAG[s.weapon]] : -1; this.once('mag', mag * 1000 + s.weapon, () => { const n = mag; this.vital.firstChild.hidden = n < 0; this.vital.querySelector('b').textContent = n; this.vital.classList.toggle('few', n >= 0 && n <= gun?.mag * 0.27); }); this.once('spare', gun ? s[SPARE[s.weapon]] : 0, (n) => { this.vital.querySelector('span').textContent = `/ ${n}`; });
    this.once('hp', s.hp, (h) => { this.vital.querySelector('.bar i').style.width = `${h}%`; this.vital.classList.toggle('hurt', h < 40); }); this.pain = Math.max(0, this.pain - dt * 1.6); const red = dead ? 0.85 : s.hp === 0 ? 0.75 : Math.min(1, Math.max(0, (55 - s.hp) / 70) + this.pain * 0.5); this.once('red', Math.round(red * 50) / 50, (v) => { this.red.style.opacity = v; });
    for (const f of this.from) { f.t -= dt; f.e.style.transform = `rotate(${Math.atan2(-(f.x - s.x) * Math.cos(yaw) + (f.z - s.z) * Math.sin(yaw), (f.x - s.x) * Math.sin(yaw) + (f.z - s.z) * Math.cos(yaw))}rad)`; f.e.style.opacity = Math.min(1, f.t * 1.4); if (f.t <= 0) f.e.remove(); } this.from = this.from.filter((f) => f.t > 0);
    const text = dead ? 'You died' : s.hp === 0 ? (helped ? 'Someone is helping you up' : `You’re down. Hold ${hold} to give up`) : helping && helped ? 'Helping up' : ''; this.once('text', text, (t) => { this.low.hidden = !t; this.low.firstChild.textContent = t; }); this.once('bar', dead ? -1 : helped || (s.hp === 0 ? blood : -1), (v) => { this.low.lastChild.hidden = v < 0; this.low.lastChild.firstChild.style.width = `${v}%`; this.low.classList.toggle('good', helped > 0); });
  }
  hit(flags) { const m = this.mark; m.className = `mark ${flags & 6 ? 'fell' : flags & 1 ? 'head' : ''}`; void m.offsetWidth; m.classList.add('show'); }
  hurt(e) { this.pain = Math.min(1, this.pain + e.amount / 40); const a = el('arc'); this.arcs.append(a); this.from.push({ e: a, x: e.x, z: e.z, t: 1.4 }); if (this.from.length > 5) this.from.shift().e.remove(); }
  // names are other people's words: always as text
  fell(by, who, flags, mine, [byCls = '', whoCls = ''] = []) { const d = el(`line ${mine ? 'mine' : ''}`), n = (t) => { const b = document.createElement('b'); b.textContent = t; b.className = t === by && !(by === who) ? byCls : whoCls; return b; }; if (by === who) d.append(n(who), flags & 8 ? ' was run over' : flags & 32 ? ' burned to death' : flags & 16 ? ' blew themselves up' : ' bled out'); else d.append(n(by), flags & 32 ? ' burned ' : flags & 16 ? ' blew up ' : flags & 8 ? ' ran over ' : flags & 4 ? (flags & 1 ? ' shot in the head ' : ' killed ') : ' shot down ', n(who)); this.feed.append(d); while (this.feed.children.length > 5) this.feed.firstChild.remove(); setTimeout(() => d.remove(), 6000); }
}
