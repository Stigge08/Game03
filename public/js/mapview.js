// A map seen from above, to pick a place on. Up is where a new soldier faces (+z).
import { FLIGHT, RESORT, headquarters } from '/shared/last-resort.js';
import { DRY } from '/shared/terrain.js';
import { landing } from '/shared/sim.js';
import { M, toWorld } from '/shared/houses.js';
import { drops, flagName, homeless, shutWhy } from '/shared/battle.js';
import { MATE, canJoin } from '/shared/squad.js';
import { homeAt } from '/shared/ships.js';
import { keyOf, spread, stepTo } from './spawns.js';

const mixed = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), step = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const GROUND = { northern: [[106, 108, 72], [130, 118, 90]], autumn: [[158, 130, 66], [170, 142, 88]], winter: [[204, 210, 216], [216, 221, 226]], tropical: [[78, 132, 58], [112, 142, 76]] };   // low and high land where a map has a look of its own (meta.look)
export function paint(canvas, { n, h, w, trees, size, half, houses, meta: { roads, look } }) {
  const [low, high] = GROUND[look] || [[98, 120, 62], [128, 134, 84]];
  canvas.width = canvas.height = n; const c = canvas.getContext('2d'), img = c.createImageData(n, n), d = img.data;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, a = h[j * n + Math.max(0, i - 1)], b = h[j * n + Math.min(n - 1, i + 1)], e = h[Math.max(0, j - 1) * n + i], f = h[Math.min(n - 1, j + 1) * n + i], x = (a - b) / 4, z = (e - f) / 4, l = Math.hypot(x, 1, z), slope = 1 - 1 / l;
    let p = mixed(low, high, step(-10, 50, h[k])); p = mixed(p, [134, 128, 116], Math.max(step(0.13, 0.3, slope), step(62, 98, h[k]))); p = mixed(p, [236, 240, 245], step(104, 128, h[k]) * (1 - step(0.35, 0.6, slope)));
    const light = 0.45 + 0.75 * Math.max(0, (x * 0.64 + 0.5 + z * 0.44) / l / 0.92); p = p.map((v) => v * light); if (w[k] > DRY && w[k] > h[k]) p = mixed([92, 142, 158], [34, 78, 104], step(0, 3, w[k] - h[k]));
    if (w[k] <= h[k] && Math.floor(h[k]/10) !== Math.floor(a/10)) p = p.map(v => v*0.8);
    const o = ((n - 1 - j) * n + (n - 1 - i)) * 4; d[o] = p[0]; d[o + 1] = p[1]; d[o + 2] = p[2]; d[o + 3] = 255;
  }
  c.putImageData(img, 0, 0); const U = (x) => (half - x) / size * n, scale = n / size;
  c.lineJoin = c.lineCap = 'round'; c.strokeStyle = 'rgba(196,180,138,.85)'; for (const q of roads || []) { c.lineWidth = q[0] * 2 * scale; c.beginPath(); for (let i = 1; i < q.length; i += 2) c.lineTo(U(q[i]), U(q[i + 1])); c.stroke(); }
  if (trees) for (let k = 0; k < trees.n; k++) { const u = (half - trees.x[k]) / size * n, v = (half - trees.z[k]) / size * n; c.fillStyle = trees.turn[k] < 0.5 ? 'rgba(38,58,36,.8)' : 'rgba(52,74,44,.8)'; c.beginPath(); c.arc(u, v, 1.35 * trees.scale[k], 0, 7); c.fill(); }
  c.fillStyle = 'rgb(222,216,204)'; c.strokeStyle = 'rgba(40,36,32,.9)'; c.lineWidth = 0.5; for (const h of houses?.list || []) { c.beginPath(); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const [x, z] = toWorld(h, a * h.w * M.cell / 2, b * h.d * M.cell / 2); c.lineTo(U(x), U(z)); } c.closePath(); c.fill(); c.stroke(); }
}
export class MapView {
  // onPick({ x, z }, moved): a place was chosen; moved: it wasn't one to stand on, so this is the nearest that is. onTake(): Enter, on what is chosen
  constructor(parent, onPick, onTake = () => {}) {
    this.onPick = onPick; this.onTake = onTake; this.chosen = null; this.choices = []; this.targets = []; this.map = null; this.dots = []; const b = (this.box = document.createElement('div')); b.className = 'map'; b.tabIndex = 0; b.setAttribute('role', 'application'); b.setAttribute('aria-label', 'Map. Click where to drop in, or go from place to place with the arrow keys and press Enter.'); this.canvas = document.createElement('canvas'); b.append(this.canvas); parent.append(b); this.spawn = this.dot('spawn'); this.mark = this.dot('pick'); this.selected = this.dot('selected'); this.over = this.dot('hover'); this.me = this.dot('me'); this.wing = this.dot('plane'); this.wing.innerHTML = '<svg viewBox="-12 -12 24 24"><path d="M0-11 1.6-7 1.6-3 11 1 11 3.4 1.6 1.6 1.2 7 4 9.4 4 11 0 10-4 11-4 9.4-1.2 7-1.600 1.600-11 3.400-11 1-1.600-3-1.600-7Z"/></svg>'; this.wing2 = this.dot('plane'); this.wing2.innerHTML = this.wing.innerHTML;
    this.events = [];
    this.activityVisible = false;
    this.zoom = 1;
    this.cx = this.cz = 0;
    this.overlay = document.createElement('canvas');
    this.overlay.className = 'activity';
    this.overlay.width = this.overlay.height = 768;
    b.append(this.overlay);
    const tools = document.createElement('div');
    tools.className = 'map-tools';
    tools.innerHTML = '<span>N ↑</span><output></output><button aria-label="Zoom out">−</button><button aria-label="Zoom in">+</button><button>Reset</button>';
    b.append(tools);
    this.scale = tools.querySelector('output');
    const [minus, plus, reset] = tools.querySelectorAll('button');
    minus.onclick = () => this.magnify(0.5);
    plus.onclick = () => this.magnify(2);
    reset.onclick = () => this.reset();
    b.addEventListener('wheel', e => {
      e.preventDefault();
      this.magnify(e.deltaY < 0 ? 1.25 : 0.8, this.point(e));
    }, { passive:false });
    let drag;
    b.onpointerdown = e => {
      if (tools.contains(e.target) || e.button !== 0) return;
      b.focus({preventScroll:true});
      b.setPointerCapture(e.pointerId);
      drag = { x:e.clientX, y:e.clientY, cx:this.cx, cz:this.cz, moved:false };
    };
    b.onpointermove = e => {
      if (!drag) { this.hover(tools.contains(e.target) ? null : this.near(this.point(e))); return; }
      const dx = e.clientX-drag.x, dy = e.clientY-drag.y;
      if (Math.hypot(dx,dy)>5) drag.moved = true;
      if (drag.moved) this.center(drag.cx+dx*this.span/b.clientWidth,drag.cz+dy*this.span/b.clientWidth);
    };
    b.onpointercancel = () => { drag = null; };
    b.onpointerleave = () => this.hover(null);
    b.onpointerup = e => {
      if (drag && !drag.moved) {
        const p = this.point(e);
        this.pick(p.x,p.z);
      }
      drag = null;
    };
    b.onkeydown = e => {
      if (e.target !== b) return;
      const dir = {ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];
      if (dir) this.go(...dir,12);
      else if (e.key==='Enter') this.take();
      else if (e.key==='+' || e.key==='=') this.magnify(2);
      else if (e.key==='-') this.magnify(0.5);
      else if (e.key==='0') this.reset();
      else return;
      e.preventDefault();
    };
  }
  get span() { return this.map.size / this.zoom; }
  point(e) {
    const r = this.box.getBoundingClientRect();
    return {x:this.cx+(0.5-(e.clientX-r.left)/r.width)*this.span,
      z:this.cz+(0.5-(e.clientY-r.top)/r.height)*this.span};
  }
  reset() {
    this.zoom = 1;
    this.cursor = null;
    this.put(this.mark,null);
    this.center(0,0);
  }
  magnify(factor, anchor = this.cursor || this.from) {
    const old = this.zoom;
    this.zoom = Math.max(1,Math.min(4,old*factor));
    this.center(anchor.x+(this.cx-anchor.x)*old/this.zoom,anchor.z+(this.cz-anchor.z)*old/this.zoom);
  }
  center(x,z) {
    const limit = this.map.half-this.span/2;
    this.cx = Math.max(-limit,Math.min(limit,x));
    this.cz = Math.max(-limit,Math.min(limit,z));
    this.canvas.style.transform = `translate(${100*this.cx/this.span}%,${100*this.cz/this.span}%) scale(${this.zoom})`;
    this.scale.textContent = Math.round(this.span/5)+' m';
    this.scale.style.width = this.box.clientWidth/5+'px';
    this.gather();
    this.put(this.spawn,this.b ? null : this.map.meta.spawn);
    this.put(this.mark,this.cursor);
  }
  activityAt(e, shot = false) {
    const now = performance.now();
    const nearby = this.events.find(event => event.shot===shot && now-event.time<400 && Math.hypot(event.x-e.x,event.z-e.z)<15);
    if (nearby) {
      this.events.splice(this.events.indexOf(nearby),1);
    }
    if (this.events.length>=48) this.events.shift();
    this.events.push({x:e.x,z:e.z,time:now,shot});
  }
  activity() {
    const now = performance.now();
    const push = this.b?.push, warning = push?.resort?.phase === FLIGHT;
    if (!warning && !this.events.length && !this.activityVisible) return;
    this.activityVisible = warning || this.events.length > 0;
    const ctx = this.overlay.getContext('2d');
    ctx.clearRect(0,0,768,768);
    if (warning) {
      const q = headquarters(this.map, this.b.bases[push.side - 1]), scale = 768 / this.span;
      ctx.save();
      ctx.beginPath();
      ctx.arc(384 + (this.cx - q.x) * scale, 384 + (this.cz - q.z) * scale, RESORT.radius * scale, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,66,21,.28)';
      ctx.fill();
      ctx.strokeStyle = '#ff6729';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
    }
    while (this.events.length && now-this.events[0].time>4000) this.events.shift();
    for (const e of this.events) {
      const age = (now-e.time)/1000;
      const x = 384+(this.cx-e.x)*768/this.span, y = 384+(this.cz-e.z)*768/this.span;
      if (e.shot) {
        if (age>1.2) continue;
        ctx.beginPath();
        ctx.arc(x,y,8+age*7,0,Math.PI*2);
        ctx.strokeStyle = `rgba(255,230,160,${1-age/1.2})`;
        ctx.lineWidth = 2;
        ctx.stroke();
        continue;
      }
      ctx.beginPath();
      ctx.arc(x,y,5+Math.min(age,1)*18,0,Math.PI*2);
      ctx.fillStyle = `rgba(255,132,34,${0.42*(1-age/4)})`;
      ctx.fill();
      if (age<1) {
        ctx.lineWidth = 3;
        ctx.strokeStyle = `rgba(255,220,130,${1-age})`;
        ctx.stroke();
      }
    }
  }
  dot(kind) { const i = document.createElement('i'); i.className = kind; i.hidden = true; this.box.append(i); return i; }
  put(i, p) { i.hidden = !p; if (p) { i.style.left = `${(0.5 + (this.cx - p.x) / this.span) * 100}%`; i.style.top = `${(0.5 + (this.cz - p.z) / this.span) * 100}%`; } }
  show(map, from = map.meta.spawn) {   // from: where the marker starts when it is moved by keys or a stick
    this.from = { x: from.x, z: from.z }; if (map !== this.map) { this.events.length = 0; this.map = map; paint(this.canvas, map); this.put(this.spawn, map.meta.spawn); } this.reset(); }
  // the battle: its flags and our base are the places to choose from. team 0: nothing to choose yet
  battle(b, team, first = false) {   // first: a defender begins, and there is only one place (drops)
    this.activity(); this.first = first; this.b = b; this.team = team; this.pins ??= []; const list = b ? [...b.flags.map((f, i) => ({ f, text: flagName(b, i), cls: !f.owner ? '' : f.owner === team ? 'us' : 'them' })).filter((q) => !q.f.hq || homeless(b, team) || b.push.side !== team), ...(team && !homeless(b, team) ? [{ f: b.bases[team - 1], text: '▲', cls: 'us base' }] : [])] : []; this.shown = list.map((q) => q.f); this.spawn.hidden = !!b; const free = b && team ? drops(b, team, first) : [];
    while (this.pins.length < list.length) this.pins.push(this.dot('place')); this.pins.forEach((d, i) => { const q = list[i]; this.put(d, q ? homeAt(this.map, q.f) : null); if (!q) return; const blocked = q.cls.includes('base') ? first : !free.includes(q.f);
      const active = b.push && q.f.sector === b.push.sector;
      const c = `place ${q.cls}${active ? ' active-sector' : ''}${blocked?' blocked':''}${q.f.hold && Math.abs(q.f.hold)<100?' contested':''}`;
      const why = !blocked ? '' : q.f.sector ? shutWhy(b, team, q.f, first) : first ? 'Next life' : '';
      if (d.className !== c + (why ? ' later' : '')) d.className = c + (why ? ' later' : '');
      if ((d.dataset.why || '') !== why) d.dataset.why = why; if (d.textContent !== q.text) d.textContent = q.text; });
  }
  // What can be chosen just now, and where it is seen: { q, key, x, z }, mates first. Only these take a click or a step, so nobody one can't join
  // is ever in the way; and mates beside a place are drawn a little aside of it (spread)
  gather() {
    if (!this.map) return; const m = this.span / (this.box.clientWidth || 700), P = (p) => ({ x: -p.x / m, y: -p.z / m }), free = this.b && this.team ? drops(this.b, this.team, this.first) : [], pins = (this.shown || []).map((q) => P(homeAt(this.map, q)));
    const mates = this.targets.filter((q) => q.open), at = spread(pins, mates.map((q) => ({ ...P(q), id: q.mate }))); this.choices = [...mates.map((q, i) => ({ q, key: keyOf(q), x: -at[i].x * m, z: -at[i].y * m })), ...free.map((q) => { const { x, z } = homeAt(this.map, q); return { q, key: keyOf(q), x, z }; })];
    if (this.b && this.team && homeless(this.b, this.team)) this.choices.push({ q: { plane: true }, key: 'plane', x: this.wingAt?.x ?? 0, z: this.wingAt?.z ?? this.map.half * 0.96 });
  }
  // the one under the pointer, or null
  near(p, reach = 26) { let best = null, least = reach * this.span / (this.box.clientWidth || 700); for (const c of this.choices) { const d = Math.hypot(c.x - p.x, c.z - p.z); if (d < least) { least = d; best = c; } } return best; }
  hover(c) { this.put(this.over, c); this.box.style.cursor = c ? 'pointer' : ''; }
  // what is chosen, by whoever keeps it (main.js): the ring goes round it as it is drawn
  select(q) { this.chosen = q; const k = keyOf(q), c = this.choices.find((o) => o.key === k); this.selected.classList.toggle('mated', !!q?.mate); this.put(this.selected, c || (q && !q.plane && q.x !== undefined ? homeAt(this.map, q) : null)); }
  pick(x, z) { if (this.b) { if (!this.team) return; const hit = this.near({ x, z }); if (hit) return this.choose(hit); const r = this.span * 0.025, no = this.b.flags.find((f) => { const h = homeAt(this.map, f); return Math.hypot(h.x - x, h.z - z) < r; });
    if (no) { this.put(this.mark, homeAt(this.map, no)); this.mark.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 280, iterations: 2 }).onfinish = () => this.put(this.mark, null); return; }   // (a flag that isn't ours: it blinks)
    const c = this.near({ x, z }, Infinity); return c ? this.choose(c) : undefined; }
    const p = landing(this.map, x, z); this.cursor = p; this.put(this.mark, p); this.onPick(p, Math.hypot(p.x - x, p.z - z) > 1.5); }
  choose(c) { this.put(this.mark, null); this.show1(c); this.onPick(c.q, false); }
  // moved into the picture, if it is zoomed in and lies outside
  show1(c) { if (Math.abs(c.x - this.cx) > this.span * 0.45 || Math.abs(c.z - this.cz) > this.span * 0.45) this.center(c.x, c.z); }
  // to the next place to drop in on in a direction, right and down the page; without a battle there are none, and a marker moves (far: metres)
  go(right, down, far) { if (!this.map) return; if (!this.b) return this.nudge(right * far, down * far); const k = keyOf(this.chosen), from = this.choices.find((c) => c.key === k), P = (c) => ({ x: -c.x, y: -c.z }); if (!from) { if (this.choices.length) this.choose(this.choices[0]); return; }
    const all = this.choices.filter((c) => c !== from), s = this.box.clientWidth / this.span || 1, i = stepTo(all.map(P).map((p) => ({ x: p.x * s, y: p.y * s })), { x: -from.x * s, y: -from.z * s }, right, down); if (i >= 0) this.choose(all[i]); }
  // the next or the one before, round and round: squad mates, the base, the flags
  cycle(by) { const n = this.choices.length, k = keyOf(this.chosen); if (!n) return; const i = this.choices.findIndex((c) => c.key === k); this.choose(this.choices[i < 0 ? 0 : (i + by + n) % n]); }
  nudge(right, down) { if (!this.map || (!right && !down)) return; const c = this.cursor || this.from, H = this.map.half - 14; this.cursor = { x: Math.max(-H, Math.min(H, c.x - right/this.zoom)), z: Math.max(-H, Math.min(H, c.z - down/this.zoom)) }; this.put(this.mark, this.cursor);
    if (Math.abs(this.cursor.x-this.cx)>this.span*0.43 || Math.abs(this.cursor.z-this.cz)>this.span*0.43) this.center(this.cursor.x,this.cursor.z);
  }
  // the transport plane, on its way over
  plane(list) { if (!this.map) return; const H = this.map.half * 1.02; this.wingAt = list.find((P) => P && Math.abs(P.x) < H && Math.abs(P.z) < H) || null; [this.wing, this.wing2].forEach((w, i) => { const P = list[i]; this.put(w, P && Math.abs(P.x) < H && Math.abs(P.z) < H ? P : null); if (P) w.firstChild.style.transform = `rotate(${-P.yaw}rad)`; }); }
  take() { if (this.b) return this.onTake(); const c = this.cursor || this.from; if (!this.mark.hidden && c) this.pick(c.x, c.z); this.onTake(); }
  // squad: ours, as told: mates are green with their names, and can be chosen; whoever one can't drop in on is a small ring under all else (canJoin)
  people(me, others, team = 0, squad = null) {
    const mates = new Map(squad?.mates.map((m) => [m.id, canJoin(m.state) && (squad.wait || squad.first) ? MATE.NEAR : m.state])); this.targets = others.filter((o) => mates.has(o.id)).map((o) => ({ x: o.x, z: o.z, mate: o.id, open: canJoin(mates.get(o.id)) })); this.gather();
    this.put(this.me, me); if (me) this.me.style.transform = `rotate(${-me.yaw}rad)`; while (this.dots.length < others.length) this.dots.push(this.dot('other')); this.dots.forEach((d, i) => { const o = others[i], state = o && mates.get(o.id); this.put(d, (o && this.choices.find((c) => c.q.mate === o.id)) || o); d.classList.toggle('us', !!team); d.classList.toggle('mate', state !== undefined); d.classList.toggle('ready', canJoin(state)); const name = canJoin(state) ? o.name : ''; if ((d.dataset.name || '') !== name) d.dataset.name = name; }); }
}
