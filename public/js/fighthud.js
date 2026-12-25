// What a fight tells the player on the screen: the crosshair and how wide shots go, hits, health, rounds, where a shot
// came from, who fell, and what can be done while down.
const el = (cls, html = '') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; return d; };
import { MAG, SPARE } from '/shared/weapons.js';
import { CLASSES } from '/shared/classes.js';
import { kitIcon } from './kits.js';
export class FightHud {
  constructor(root) {
    this.root = root; this.cross = el('cross', '<i></i><i></i><i></i><i></i>'); this.mark = el('mark', '<svg viewBox="0 0 40 40"><path d="M6 6l8 8M34 6l-8 8M6 34l8-8M34 34l-8-8"/><path class="cap" d="M9 -6a11 10 0 0 1 22 0v3H9zM6 -3h28"/></svg>'); this.red = el('red'); this.arcs = el('arcs'); this.feed = el('feed'); this.vital = el('vital', '<div class="who"></div><div class="rounds"><b></b><span></span></div><div class="bare" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 14a8 8 0 0 1 16 0v2H4zM2 16h20M4 21L20 4"/></svg> No helmet</div><div class="bar"><i></i></div>');
    this.rounds = this.vital.children[1]; this.sight = el('sight', '<svg viewBox="-50 -50 100 100" aria-hidden="true"><path d="M-49 0H-1M1 0H49M0 1V49M0 -1V-20M-1 4H1M-1.600 8H1.600M-1 12H1M-1.600 16H1.600M-8 -.7V.7M-4 -.7V.7M4 -.7V.7M8 -.7V.7"/><path class="thick" d="M-49 0H-20M20 0H49M0 20V49"/><circle r=".45"/></svg>'); this.sight.hidden = true;
    this.low = el('low', '<p></p><div class="bar"><i></i></div>'); this.who = el('foe', '<b></b><span></span><small></small>'); this.who.hidden = true; root.append(this.sight, this.red, this.cross, this.mark, this.arcs, this.feed, this.vital, this.low, this.who); this.was = {}; this.pain = 0; this.from = [];
  }
  once(k, v, f) { if (this.was[k] !== v) { this.was[k] = v; f(v); } }
  // sighted: he looks through the sight of his gun; gun: what is in hand can shoot; gap: pixels from the middle to where shots may go
  update(s, { gun, sighted = false, gap, yaw, blood, helped, helping, dead, hold, dt }) {
    this.once('kit', s.kit, (k) => { this.vital.firstChild.replaceChildren(kitIcon(k), ` ${CLASSES[k].name}`); }); this.once('sight', sighted, (v) => { this.sight.hidden = !v; this.cross.classList.toggle('gone', v); document.body.classList.toggle('sighted', v); }); this.once('shape', gun?.cross || 'plain', (c) => { for (const q of ['plain', 'dot', 'wide', 'thin']) this.cross.classList.toggle(q, q === c); });
    this.once('gun', !!gun && !dead && s.hp > 0, (on) => { this.cross.hidden = !on; }); if (gun) { this.wide = (this.wide ?? gap) + (gap - (this.wide ?? gap)) * Math.min(1, dt * 22); this.once('gap', Math.round(this.wide * 2) / 2, (v) => this.cross.style.setProperty('--gap', `${v}px`)); } this.once('fade', s.act > 0 && !s.aim, (v) => this.cross.classList.toggle('busy', v));
    const mag = gun ? s[MAG[s.weapon]] : -1; this.once('mag', mag * 1000 + s.weapon, () => { const n = mag; this.rounds.hidden = n < 0; this.vital.querySelector('b').textContent = n; this.vital.classList.toggle('few', n >= 0 && n <= gun?.mag * 0.27); }); this.once('spare', gun ? s[SPARE[s.weapon]] : 0, (n) => { this.vital.querySelector('span').textContent = `/ ${n}`; });
    this.once('bare', !s.helmet && CLASSES[s.kit].helmet && !dead, (v) => { this.vital.querySelector('.bare').hidden = !v; }); this.once('hp', s.hp, (h) => { this.vital.querySelector('.bar i').style.width = `${h}%`; this.vital.classList.toggle('hurt', h < 40); }); this.pain = Math.max(0, this.pain - dt * 1.6); const red = dead ? 0.85 : s.hp === 0 ? 0.75 : Math.min(1, Math.max(0, (55 - s.hp) / 70) + this.pain * 0.5); this.once('red', Math.round(red * 50) / 50, (v) => { this.red.style.opacity = v; });
    for (const f of this.from) { f.t -= dt; f.e.style.transform = `rotate(${Math.atan2(-(f.x - s.x) * Math.cos(yaw) + (f.z - s.z) * Math.sin(yaw), (f.x - s.x) * Math.sin(yaw) + (f.z - s.z) * Math.cos(yaw))}rad)`; f.e.style.opacity = Math.min(1, f.t * 1.4); if (f.t <= 0) f.e.remove(); } this.from = this.from.filter((f) => f.t > 0);
    const text = dead ? 'You died' : s.hp === 0 ? (helped ? 'Someone is helping you up' : `You’re down. Hold ${hold} to give up`) : helping && helped ? 'Helping up' : ''; this.once('text', text, (t) => { this.low.hidden = !t; this.low.firstChild.textContent = t; }); this.once('bar', dead ? -1 : helped || (s.hp === 0 ? blood : -1), (v) => { this.low.lastChild.hidden = v < 0; this.low.lastChild.firstChild.style.width = `${v}%`; this.low.classList.toggle('good', helped > 0); });
  }
  // whom the death camera is with (name, class, what they hold, m off) and the key for it; null: nobody
  foe(f) {
    const key = f ? `${f.name || ''}|${f.kit}|${f.what}|${f.m}|${f.hint}` : ''; if (this.was.foe === key) return; this.was.foe = key; this.who.hidden = !f; document.body.classList.toggle('watching', !!f?.name); if (!f) return;
    const [b, w, h] = this.who.children; b.hidden = w.hidden = !f.name; if (f.name) { b.replaceChildren(kitIcon(f.kit), ` ${f.name}`); w.textContent = `${CLASSES[f.kit].name} · ${f.what} · ${f.m} m`; } h.textContent = f.hint;
  }
  // mate: it was the helmet of one of his own side
  hit(flags, mate = false) { const m = this.mark; m.className = `mark ${flags & 6 ? 'fell' : flags & 128 ? (mate ? 'helm mate' : 'helm') : flags & 1 ? 'head' : ''}`; void m.offsetWidth; m.classList.add('show'); }
  hurt(e) { this.pain = Math.min(1, this.pain + e.amount / 40); const a = el('arc'); this.arcs.append(a); this.from.push({ e: a, x: e.x, z: e.z, t: 1.4 }); if (this.from.length > 5) this.from.shift().e.remove(); }
  // names are other people's words: always as text
  fell(by, who, flags, mine, [byCls = '', whoCls = ''] = []) { const d = el(`line ${mine ? 'mine' : ''}`), n = (t) => { const b = document.createElement('b'); b.textContent = t; b.className = t === by && !(by === who) ? byCls : whoCls; return b; }; if (by === who) d.append(n(who), flags & 8 ? ' was run over' : flags & 32 ? ' burned to death' : flags & 16 ? ' blew themselves up' : ' bled out'); else d.append(n(by), flags & 32 ? ' burned ' : flags & 16 ? ' blew up ' : flags & 8 ? ' ran over ' : flags & 4 ? (flags & 1 ? ' shot in the head ' : ' killed ') : ' shot down ', n(who)); this.feed.append(d); while (this.feed.children.length > 5) this.feed.firstChild.remove(); setTimeout(() => d.remove(), 6000); }
}
