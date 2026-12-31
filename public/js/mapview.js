// A map seen from above, to pick a place on. Up is where a new soldier faces (+z).
import { DRY } from '/shared/terrain.js';
import { landing } from '/shared/sim.js';
import { M, toWorld } from '/shared/houses.js';
import { drops, flagName, homeless, nearest } from '/shared/battle.js';
import { MATE, canJoin } from '/shared/squad.js';

const mixed = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), step = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
export function paint(canvas, { n, h, w, trees, size, half, houses, meta: { roads } }) {
  canvas.width = canvas.height = n; const c = canvas.getContext('2d'), img = c.createImageData(n, n), d = img.data;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, a = h[j * n + Math.max(0, i - 1)], b = h[j * n + Math.min(n - 1, i + 1)], e = h[Math.max(0, j - 1) * n + i], f = h[Math.min(n - 1, j + 1) * n + i], x = (a - b) / 4, z = (e - f) / 4, l = Math.hypot(x, 1, z), slope = 1 - 1 / l;
    let p = mixed([98, 120, 62], [128, 134, 84], step(-10, 50, h[k])); p = mixed(p, [134, 128, 116], Math.max(step(0.13, 0.3, slope), step(62, 98, h[k]))); p = mixed(p, [236, 240, 245], step(104, 128, h[k]) * (1 - step(0.35, 0.6, slope)));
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
  // onPick({ x, z }, moved): a place was chosen; moved: it wasn't one to stand on, so this is the nearest that is
  constructor(parent, onPick) {
    this.onPick = onPick; this.map = null; this.dots = []; const b = (this.box = document.createElement('div')); b.className = 'map'; b.tabIndex = 0; b.setAttribute('role', 'application'); b.setAttribute('aria-label', 'Map. Click where to land, or move the marker with the arrow keys and press Enter.'); this.canvas = document.createElement('canvas'); b.append(this.canvas); parent.append(b); this.spawn = this.dot('spawn'); this.mark = this.dot('pick'); this.selected = this.dot('selected'); this.me = this.dot('me'); this.wing = this.dot('plane'); this.wing.innerHTML = '<svg viewBox="-12 -12 24 24"><path d="M0-11 1.6-7 1.6-3 11 1 11 3.4 1.6 1.6 1.2 7 4 9.4 4 11 0 10-4 11-4 9.4-1.2 7-1.600 1.600-11 3.400-11 1-1.600-3-1.600-7Z"/></svg>'; this.wing2 = this.dot('plane'); this.wing2.innerHTML = this.wing.innerHTML;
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
      if (!drag) return;
      const dx = e.clientX-drag.x, dy = e.clientY-drag.y;
      if (Math.hypot(dx,dy)>5) drag.moved = true;
      if (drag.moved) this.center(drag.cx+dx*this.span/b.clientWidth,drag.cz+dy*this.span/b.clientWidth);
    };
    b.onpointercancel = () => { drag = null; };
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
      if (dir) this.nudge(dir[0]*12,dir[1]*12);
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
    if (!this.events.length && !this.activityVisible) return;
    this.activityVisible = this.events.length > 0;
    const ctx = this.overlay.getContext('2d');
    ctx.clearRect(0,0,768,768);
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
  battle(b, team) {
    this.activity(); this.b = b; this.team = team; this.pins ??= []; const list = b ? [...b.flags.map((f, i) => ({ f, text: flagName(b, i), cls: !f.owner ? '' : f.owner === team ? 'us' : 'them' })).filter((q) => !q.f.hq || homeless(b, team) || b.push.side !== team), ...(team && !homeless(b, team) ? [{ f: b.bases[team - 1], text: '▲', cls: 'us base' }] : [])] : []; this.spawn.hidden = !!b; const free = b && team ? drops(b, team) : [];
    while (this.pins.length < list.length) this.pins.push(this.dot('place')); this.pins.forEach((d, i) => { const q = list[i]; this.put(d, q?.f || null); if (!q) return; const blocked = !q.cls.includes('base') && !free.includes(q.f);
      const c = `place ${q.cls}${blocked?' blocked':''}${q.f.hold && Math.abs(q.f.hold)<100?' contested':''}`; if (d.className !== c) d.className = c; if (d.textContent !== q.text) d.textContent = q.text; });
  }
  // sure: only what one can drop in on now (by gamepad the marker can't tell a mate from the base under them)
  pick(x, z, sure = false) { if (this.b) { if (!this.team) return; const available = [...drops(this.b, this.team), ...(this.targets || []).filter((q) => q.open || !sure)];
    const p = nearest(available, { x, z }); if (!p) return;
    const blocked = this.b.flags.find(f => !available.includes(f) && Math.hypot(f.x-x,f.z-z)<this.span*0.025);
    if (blocked && Math.hypot(p.x-x,p.z-z)>this.span*0.025) {
      this.put(this.mark,blocked);
      this.mark.animate([{ opacity:0 },{ opacity:1 }],{duration:280,iterations:2});
      return;
    }
    this.cursor = p; this.put(this.mark, null); return this.onPick(p, false); } const p = landing(this.map, x, z); this.cursor = p; this.put(this.mark, p); this.onPick(p, Math.hypot(p.x - x, p.z - z) > 1.5); }
  // by gamepad: a stick moves the marker (metres right and down the page), then take() picks the place
  nudge(right, down) { if (!this.map || (!right && !down)) return; const c = this.cursor || this.from, H = this.map.half - 14; this.cursor = { x: Math.max(-H, Math.min(H, c.x - right/this.zoom)), z: Math.max(-H, Math.min(H, c.z - down/this.zoom)) }; this.put(this.mark, this.cursor);
    if (Math.abs(this.cursor.x-this.cx)>this.span*0.43 || Math.abs(this.cursor.z-this.cz)>this.span*0.43) this.center(this.cursor.x,this.cursor.z);
  }
  // the transport plane, on its way over
  plane(list) { if (!this.map) return; const H = this.map.half * 1.02; [this.wing, this.wing2].forEach((w, i) => { const P = list[i]; this.put(w, P && Math.abs(P.x) < H && Math.abs(P.z) < H ? P : null); if (P) w.firstChild.style.transform = `rotate(${-P.yaw}rad)`; }); }
  take() { const c = this.cursor || this.from; if (c) this.pick(c.x, c.z, true); }
  // squad: ours, as told: mates are green with their names, and can be chosen; whoever one can't drop in on is drawn hollow (canJoin)
  people(me, others, team = 0, squad = null) {
    const mates = new Map(squad?.mates.map((m) => [m.id, canJoin(m.state) && squad.wait ? MATE.NEAR : m.state])); this.targets = others.filter((o) => mates.has(o.id)).map((o) => ({ x: o.x, z: o.z, mate: o.id, open: canJoin(mates.get(o.id)) }));
    this.put(this.me, me); if (me) this.me.style.transform = `rotate(${-me.yaw}rad)`; while (this.dots.length < others.length) this.dots.push(this.dot('other')); this.dots.forEach((d, i) => { const o = others[i], state = o && mates.get(o.id); this.put(d, o); d.classList.toggle('us', !!team); d.classList.toggle('mate', state !== undefined); d.classList.toggle('ready', canJoin(state)); const name = state !== undefined ? o.name : ''; if ((d.dataset.name || '') !== name) d.dataset.name = name; }); }
}
