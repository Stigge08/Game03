// What a fight tells the player on the screen: the crosshair and how wide shots go, hits, health, rounds, where a shot
// came from, who fell, and what can be done while down.
const el = (cls, html = '') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; return d; };
import { FUSE, nearGrenade } from '/shared/blast.js';
import { MAG, SPARE } from '/shared/weapons.js';
import { CLASSES } from '/shared/classes.js';
import { armed } from '/shared/sim.js';
import { kitIcon } from './kits.js';
import { reticle } from './scope.js';
export class FightHud {
  constructor(root, state = document.body) {
    this.state = state;
    this.root = root; this.cross = el('cross', '<i></i><i></i><i></i><i></i>'); this.mark = el('mark', '<svg viewBox="0 0 40 40"><path d="M6 6l8 8M34 6l-8 8M6 34l8-8M34 34l-8-8"/><path class="cap" d="M9 -6a11 10 0 0 1 22 0v3H9zM6 -3h28"/></svg>'); this.red = el('red'); this.arcs = el('arcs'); this.feed = el('feed'); this.vital = el('vital', '<div class="who"></div><div class="rounds"><b></b><span></span></div><div class="bare" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 14a8 8 0 0 1 16 0v2H4zM2 16h20M4 21L20 4"/></svg> No helmet</div><div class="life" aria-label="Your health"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.500 4 12.700a5 5 0 0 1 7.200-6.900l.8.8.8-.8a5 5 0 0 1 7.200 6.900z"/></svg><strong></strong><div class="bar"><i></i></div></div>');
    this.rounds = this.vital.children[1]; this.life = this.vital.querySelector('.life'); this.sight = el('sight', '<div class="glass"></div><svg viewBox="-50 -50 100 100" aria-hidden="true"></svg><div class="frame"></div><div class="breath"><p></p><div class="bar"><i></i></div></div>'); this.small = el('reticle', '<svg viewBox="-50 -50 100 100" aria-hidden="true"></svg>'); this.small.hidden = true; this.cross.append(this.small); this.sight.hidden = true;
    this.low = el('low', '<p></p><div class="bar"><i></i></div>'); this.who = el('foe', '<b></b><span></span><small></small>'); this.who.hidden = true; root.append(this.sight, this.red, this.cross, this.mark, this.arcs, this.feed, this.vital, this.low, this.who); this.was = {}; this.pain = 0; this.from = [];
  }
  // something from a pack has reached him (good: health)
  fed(good) { const e = good ? this.life : this.rounds; e.classList.remove('fed'); void e.offsetWidth; e.classList.add('fed'); }
  once(k, v, f) { if (this.was[k] !== v) { this.was[k] = v; f(v); } }
  // the model's own eyepiece round the glass (render/eyepiece.js)
  frame(canvas) { this.sight.querySelector('.frame').replaceChildren(canvas); this.sight.classList.add('framed'); }
  // sighted: he looks through the sight of his gun; gun: what is in hand can shoot; gap: pixels from the middle to where shots may go
  // scope: the sight that is up (scope.js), or null; fov: what it shows, degrees; trail: how far the glass is behind the eye; breath: how much is left, 0 to 1
  warn(s,grenades,yaw) {
    let danger=null;
    for (const q of grenades) {
      const g=q.g;
      if (!q.o.visible || !nearGrenade(s,g)) continue;
      // Suppress the normal first half-second of an outgoing throw.
      if ((this.owner == null ? q.own : q.id === this.owner) && g.t<.55 && (g.x-s.x)*g.vx+(g.z-s.z)*g.vz>2) continue;
      if (!danger || g.t>danger.t) danger=g;
    }
    if (!danger) { if (this.warning) this.warning.hidden=true; return; }
    if (!this.warning) {
      this.warning=el('grenade-warning','<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="20"/><circle class="fuse" cx="24" cy="24" r="20" pathLength="1" transform="rotate(-90 24 24)"/><path fill="currentColor" d="M19 11h10l6 9-2 2-6-8h-2v3h-6zM17 18h10q5 3 5 10t-10 9q-10-1-10-9t5-10"/></svg><i></i><b></b>');
      this.root.append(this.warning);
    }
    const w=this.warning, x=danger.x-s.x, z=danger.z-s.z, left=FUSE-danger.t;
    w.hidden=false;
    const bearing=yaw-Math.atan2(x,z);
    w.style.setProperty('--bearing', bearing+'rad');
    w.classList.toggle('behind',Math.cos(bearing)<-.5);
    w.classList.toggle('urgent',left<1.2);
    w.querySelector('.fuse').style.strokeDashoffset=1-left/FUSE;
    const label=Math.round(Math.hypot(x,z))+' m';
    if (w.lastChild.textContent!==label) w.lastChild.textContent=label;
  }
  update(s, { grenades=[], night = 0, gun, sighted = false, scope = null, fov, trail, breath = 1, holds = false, tips = '', gap, yaw, blood, helped, helping, dead, hold, draw = '', dt }) {
    this.warn(s, dead || s.air === 1 ? [] : grenades, yaw);
    this.once('kit', s.kit, (k) => { this.vital.firstChild.replaceChildren(kitIcon(k), ` ${CLASSES[k].name}`); }); this.once('sight', sighted, (v) => { this.sight.hidden = !v; this.cross.classList.toggle('gone', v); this.state.classList.toggle('sighted', v); }); this.once('shape', gun?.cross || 'plain', (c) => { for (const q of ['plain', 'dot', 'wide', 'thin']) this.cross.classList.toggle(q, q === c); });
    this.once('reticle', scope ? `${s.kit} ${fov} ${sighted}` : '', () => { this.small.hidden = !scope || sighted; this.cross.classList.toggle('up', !!scope); if (!scope) return; const box = sighted ? this.sight : this.small; box.querySelector('svg').innerHTML = reticle(scope, gun, fov); this.sight.classList.toggle('open', !scope.through); });
    if (sighted) { this.once('dim', Math.round(night * 5) / 5, (v) => { this.sight.querySelector('.frame').style.filter = v ? `brightness(${1 - v * 0.8})` : ''; }); this.once('trail', `${trail.x.toFixed(1)}vh, ${trail.y.toFixed(1)}vh`, (v) => { this.sight.firstChild.style.transform = `translate(${v})`; this.sight.querySelector('.frame').style.transform = `translate(${(trail.x * 0.35).toFixed(1)}vh, ${(trail.y * 0.35).toFixed(1)}vh)`; }); this.once('breath', Math.round(breath * 100), (v) => { this.sight.querySelector('.bar').style.opacity = v < 100 ? 1 : 0; this.sight.querySelector('.bar i').style.width = `${v}%`; }); this.once('holds', holds, (v) => this.sight.classList.toggle('holds', v)); this.once('tips', tips, (t) => { this.sight.querySelector('p').textContent = t; }); }
    this.once('gun', !!gun && !dead && (s.hp > 0 || (armed(s) && s.aim)), (on) => { this.cross.hidden = !on; }); if (gun) { this.wide = (this.wide ?? gap) + (gap - (this.wide ?? gap)) * Math.min(1, dt * 22); this.once('gap', Math.round(this.wide * 2) / 2, (v) => this.cross.style.setProperty('--gap', `${v}px`)); } this.once('fade', s.act > 0 && !s.aim, (v) => this.cross.classList.toggle('busy', v));
    const mag = gun ? s[MAG[s.weapon]] : -1; this.once('mag', mag * 1000 + s.weapon, () => { const n = mag; this.rounds.hidden = n < 0; this.vital.querySelector('b').textContent = n; this.vital.classList.toggle('few', n >= 0 && n <= gun?.mag * 0.27); }); this.once('spare', gun ? s[SPARE[s.weapon]] : 0, (n) => { this.vital.querySelector('span').textContent = `/ ${n}`; });
    this.once('bare', !s.helmet && CLASSES[s.kit].helmet && !dead, (v) => { this.vital.querySelector('.bare').hidden = !v; }); this.once('hp', s.hp, (h) => { this.vital.querySelector('.bar i').style.width = `${h}%`; this.life.querySelector('strong').textContent = h; this.vital.classList.toggle('hurt', h < 40); }); this.pain = Math.max(0, this.pain - dt * 1.6); const red = dead ? 0.85 : s.hp === 0 ? (armed(s) ? 0.4 : 0.75) : Math.min(1, Math.max(0, (55 - s.hp) / 70) + this.pain * 0.5); this.once('red', Math.round(red * 50) / 50, (v) => { this.red.style.opacity = v; });
    for (const f of this.from) { f.t -= dt; f.e.style.transform = `rotate(${Math.atan2(-(f.x - s.x) * Math.cos(yaw) + (f.z - s.z) * Math.sin(yaw), (f.x - s.x) * Math.sin(yaw) + (f.z - s.z) * Math.cos(yaw))}rad)`; f.e.style.opacity = Math.min(1, f.t * 1.4); if (f.t <= 0) f.e.remove(); } this.from = this.from.filter((f) => f.t > 0);
    const text = dead ? 'You died' : s.hp === 0 ? (helped ? 'Someone is helping you up' : `You’re down. ${draw ? `${draw}: draw your pistol. ` : ''}Hold ${hold} to give up`) : helping && helped ? 'Helping up' : ''; this.once('text', text, (t) => { this.low.hidden = !t; this.low.firstChild.textContent = t; }); this.once('bar', dead ? -1 : helped || (s.hp === 0 ? blood : -1), (v) => { this.low.lastChild.hidden = v < 0; this.low.lastChild.firstChild.style.width = `${v}%`; this.low.classList.toggle('good', helped > 0); });
  }
  // whom the death camera is with (name, class, what they hold, m off) and the key for it; null: nobody
  foe(f) {
    const key = f ? `${f.name || ''}|${f.kit}|${f.what}|${f.m}|${f.hint}` : ''; if (this.was.foe === key) return; this.was.foe = key; this.who.hidden = !f; this.state.classList.toggle('watching', !!f?.name); if (!f) return;
    const [b, w, h] = this.who.children; b.hidden = w.hidden = !f.name; if (f.name) { b.replaceChildren(kitIcon(f.kit), ` ${f.name}`); w.textContent = `${CLASSES[f.kit].name} · ${f.what} · ${f.m} m`; } h.textContent = f.hint;
  }
  // mate: it was the helmet of one of his own side
  hit(flags, mate = false) { const m = this.mark; m.className = `mark ${flags & 6 ? 'fell' : flags & 128 ? (mate ? 'helm mate' : 'helm') : flags & 1 ? 'head' : ''}`; void m.offsetWidth; m.classList.add('show'); }
  // his shots do nothing to what he fires at
  glance() { const m = this.none ??= this.root.appendChild(el('none', '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l8 3v6c0 5-3.4 9-8 11-4.6-2-8-6-8-11V5z"/><path d="M5 20L19 4"/></svg><span>Armour: rocket, shell or breach pack</span>')); m.classList.add('show'); clearTimeout(this.noneT); this.noneT = setTimeout(() => m.classList.remove('show'), 1100); }
  hurt(e) { this.pain = Math.min(1, this.pain + e.amount / 40); const a = el('arc'); this.arcs.append(a); this.from.push({ e: a, x: e.x, z: e.z, t: 1.4 }); if (this.from.length > 5) this.from.shift().e.remove(); }
  // names are other people's words: always as text
  fell(by, who, flags, mine, [byCls = '', whoCls = ''] = []) { const d = el(`line ${mine ? 'mine' : ''}`), n = (t) => { const b = document.createElement('b'); b.textContent = t; b.className = t === by && !(by === who) ? byCls : whoCls; return b; }; if (by === who) d.append(n(who), flags & 8 ? ' was run over' : flags & 32 ? ' burned to death' : flags & 16 ? ' blew themselves up' : ' bled out'); else d.append(n(by), flags & 32 ? ' burned ' : flags & 16 ? ' blew up ' : flags & 8 ? ' ran over ' : flags & 4 ? (flags & 1 ? ' shot in the head ' : ' killed ') : ' shot down ', n(who), flags & 64 ? ' with a sentry gun' : ''); this.feed.append(d); while (this.feed.children.length > 5) this.feed.firstChild.remove(); setTimeout(() => d.remove(), 6000); }
}
