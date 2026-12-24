// A map seen from above, to pick a place on. Up is where a new soldier faces (+z).
import { DRY } from '/shared/terrain.js';
import { landing } from '/shared/sim.js';
import { drops, letter, nearest } from '/shared/battle.js';
import { MATE } from '/shared/squad.js';

const mixed = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), step = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
function paint(canvas, { n, h, w, trees, size, half }) {
  canvas.width = canvas.height = n; const c = canvas.getContext('2d'), img = c.createImageData(n, n), d = img.data;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, a = h[j * n + Math.max(0, i - 1)], b = h[j * n + Math.min(n - 1, i + 1)], e = h[Math.max(0, j - 1) * n + i], f = h[Math.min(n - 1, j + 1) * n + i], x = (a - b) / 4, z = (e - f) / 4, l = Math.hypot(x, 1, z), slope = 1 - 1 / l;
    let p = mixed([98, 120, 62], [128, 134, 84], step(-10, 50, h[k])); p = mixed(p, [134, 128, 116], Math.max(step(0.13, 0.3, slope), step(62, 98, h[k]))); p = mixed(p, [236, 240, 245], step(104, 128, h[k]) * (1 - step(0.35, 0.6, slope)));
    const light = 0.45 + 0.75 * Math.max(0, (x * 0.64 + 0.5 + z * 0.44) / l / 0.92); p = p.map((v) => v * light); if (w[k] > DRY && w[k] > h[k]) p = mixed([92, 142, 158], [34, 78, 104], step(0, 3, w[k] - h[k]));
    const o = ((n - 1 - j) * n + (n - 1 - i)) * 4; d[o] = p[0]; d[o + 1] = p[1]; d[o + 2] = p[2]; d[o + 3] = 255;
  }
  c.putImageData(img, 0, 0);
  if (trees) for (let k = 0; k < trees.n; k++) { const u = (half - trees.x[k]) / size * n, v = (half - trees.z[k]) / size * n; c.fillStyle = trees.turn[k] < 0.5 ? 'rgba(38,58,36,.8)' : 'rgba(52,74,44,.8)'; c.beginPath(); c.arc(u, v, 1.35 * trees.scale[k], 0, 7); c.fill(); }
}
export class MapView {
  // onPick({ x, z }, moved): a place was chosen; moved: it wasn't one to stand on, so this is the nearest that is
  constructor(parent, onPick) {
    this.onPick = onPick; this.map = null; this.dots = []; const b = (this.box = document.createElement('div')); b.className = 'map'; b.tabIndex = 0; b.setAttribute('role', 'application'); b.setAttribute('aria-label', 'Map. Click where to land, or move the marker with the arrow keys and press Enter.'); this.canvas = document.createElement('canvas'); b.append(this.canvas); parent.append(b); this.spawn = this.dot('spawn'); this.mark = this.dot('pick'); this.me = this.dot('me'); this.wing = this.dot('plane'); this.wing.innerHTML = '<svg viewBox="-12 -12 24 24"><path d="M0-11 1.6-7 1.6-3 11 1 11 3.4 1.6 1.6 1.2 7 4 9.4 4 11 0 10-4 11-4 9.4-1.2 7-1.600 1.600-11 3.400-11 1-1.600-3-1.600-7Z"/></svg>';
    b.addEventListener('click', (e) => { if (!this.map) return; const r = b.getBoundingClientRect(), s = this.map.size; this.pick(this.map.half - (e.clientX - r.left) / r.width * s, this.map.half - (e.clientY - r.top) / r.height * s); });
    b.addEventListener('keydown', (e) => { const m = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [1, 0], ArrowRight: [-1, 0] }[e.code]; if (!this.map || (!m && e.code !== 'Enter')) return; e.preventDefault(); const c = this.cursor || this.from, H = this.map.half - 14; if (!m) return this.pick(c.x, c.z); this.cursor = { x: Math.max(-H, Math.min(H, c.x + m[0] * 12)), z: Math.max(-H, Math.min(H, c.z + m[1] * 12)) }; this.put(this.mark, this.cursor); });
  }
  dot(kind) { const i = document.createElement('i'); i.className = kind; i.hidden = true; this.box.append(i); return i; }
  put(i, p) { i.hidden = !p; if (p) { i.style.left = `${(this.map.half - p.x) / this.map.size * 100}%`; i.style.top = `${(this.map.half - p.z) / this.map.size * 100}%`; } }
  show(map, from = map.meta.spawn) {   // from: where the marker starts when it is moved by keys or a stick
    this.from = { x: from.x, z: from.z }; if (map !== this.map) { this.map = map; paint(this.canvas, map); this.put(this.spawn, map.meta.spawn); } this.cursor = null; this.put(this.mark, null); }
  // the battle: its flags and our base are the places to choose from. team 0: nothing to choose yet
  battle(b, team) {
    this.b = b; this.team = team; this.pins ??= []; const list = b ? [...b.flags.map((f, i) => ({ f, text: letter(i), cls: !f.owner ? '' : f.owner === team ? 'us' : 'them' })), ...(team ? [{ f: b.bases[team - 1], text: '▲', cls: 'us base' }] : [])] : []; this.spawn.hidden = !!b;
    while (this.pins.length < list.length) this.pins.push(this.dot('place')); this.pins.forEach((d, i) => { const q = list[i]; this.put(d, q?.f || null); if (!q) return; const c = `place ${q.cls}`; if (d.className !== c) d.className = c; if (d.textContent !== q.text) d.textContent = q.text; });
  }
  pick(x, z) { if (this.b) { if (!this.team) return; const p = nearest([...drops(this.b, this.team), ...(this.safe || [])], { x, z }); this.cursor = p; this.put(this.mark, p); return this.onPick(p, false); } const p = landing(this.map, x, z); this.cursor = p; this.put(this.mark, p); this.onPick(p, Math.hypot(p.x - x, p.z - z) > 1.5); }
  // by gamepad: a stick moves the marker (metres right and down the page), then take() picks the place
  nudge(right, down) { if (!this.map || (!right && !down)) return; const c = this.cursor || this.from, H = this.map.half - 14; this.cursor = { x: Math.max(-H, Math.min(H, c.x - right)), z: Math.max(-H, Math.min(H, c.z - down)) }; this.put(this.mark, this.cursor); }
  // the transport plane, on its way over
  plane(P) { if (!this.map) return; const H = this.map.half * 1.02; this.put(this.wing, Math.abs(P.x) < H && Math.abs(P.z) < H ? P : null); this.wing.firstChild.style.transform = `rotate(${-P.yaw}rad)`; }
  take() { const c = this.cursor || this.from; if (c) this.pick(c.x, c.z); }
  // squad: ours, as told: mates are green with their names, and those who are safe are places to drop in by
  people(me, others, team = 0, squad = null) {
    const mates = new Map(squad?.mates.map((m) => [m.id, m.state === MATE.READY && squad.wait ? MATE.NEAR : m.state])); this.safe = others.filter((o) => mates.get(o.id) === MATE.READY).map((o) => ({ x: o.x, z: o.z, mate: o.id }));
    this.put(this.me, me); while (this.dots.length < others.length) this.dots.push(this.dot('other')); this.dots.forEach((d, i) => { const o = others[i], state = o && mates.get(o.id); this.put(d, o); d.classList.toggle('us', !!team); d.classList.toggle('mate', state !== undefined); d.classList.toggle('ready', state === MATE.READY); const name = state !== undefined ? o.name : ''; if ((d.dataset.name || '') !== name) d.dataset.name = name; }); }
}
