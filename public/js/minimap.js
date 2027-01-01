// The small map in the corner: the land round him with its roads and houses, turned so that up is where he looks. On it are
// the flags, the cars, his own side, and those of the enemy who are spotted. Who is spotted the server says (server/spotting.js).
// The land is painted once; each picture copies the part of it that shows and draws the marks on top.
import { K, M, PROPS, toWorld } from '/shared/houses.js';
import { heading } from '/shared/car.js';
import { flagName, inPlay } from '/shared/battle.js';
import { paint } from './mapview.js';
import { SIZES, apart, held, keepSize, mapSize, onMap, traces } from './mapsize.js';
const FLAT = (k) => PROPS.has(k) || k === K.pave || k === K.helipad;   // (paving and what stands about a base are no houses)

const FINE = 2048, DARK = '#161b18', US = '#6fbcff', THEM = '#ff5a45', MATE = '#9be36f';   // (FINE: pixels along the whole map)
const TURN = Math.PI * 2, MARGIN = 9;
export class Minimap {
  constructor(root) {
    this.box = document.createElement('div'); this.box.className = 'minimap'; this.box.hidden = true; this.canvas = document.createElement('canvas'); this.canvas.setAttribute('role', 'img'); this.canvas.setAttribute('aria-label', 'Small map'); this.box.append(this.canvas); root.append(this.box);
    this.c = this.canvas.getContext('2d'); this.land = document.createElement('canvas'); this.under = document.createElement('canvas'); this.marks = new Map(); this.reach = 0; this.size = mapSize();
  }
  set(id) { keepSize(id); this.size = mapSize(); this.fit(); }
  next() { const i = SIZES.indexOf(this.size); this.set(SIZES[(i + 1) % SIZES.length].id); return this.size; }
  // as large as chosen, sharp on this screen. --mini tells the squad's list how much room to leave
  fit() {
    const touch = document.body.dataset.mode === 'touch', px = (touch ? this.size.touch : this.size.px) || 0, dpr = Math.min(2, globalThis.devicePixelRatio || 1), n = Math.round(px * dpr); this.px = px; this.dpr = dpr; this.mode = document.body.dataset.mode; this.seen = globalThis.devicePixelRatio;
    if (n && this.canvas.width !== n) this.canvas.width = this.canvas.height = n; this.canvas.style.width = this.canvas.style.height = `${px}px`; this.room();
  }
  room() { const shown = this.px && this.shown ? `${this.px + 8}px` : '0px'; if (this.told !== shown) document.body.style.setProperty('--mini', (this.told = shown)); }
  // another map, or other houses on it
  open(map) { this.map = map; paint(this.under, { ...map, trees: null, houses: null, meta: { look: map.meta?.look } }); this.marks.clear(); this.build(); }
  build() {
    const { map, land } = this; if (!map) return; const k = FINE / map.size, U = (v) => (map.half - v) * k, T = map.trees; land.width = land.height = FINE; const c = land.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(this.under, 0, 0, FINE, FINE); c.lineJoin = c.lineCap = 'round';
    // roads are [half width, x, z, x, z, …] (map.meta.roads): a dark edge under a light middle, never so thin that it can't be seen
    for (const [style, more] of [['rgba(52,46,34,.7)', 1.2], ['#c9b98f', 0]]) { c.strokeStyle = style; for (const q of map.meta?.roads || []) { c.lineWidth = (Math.max(2.4, q[0] * 2) + more) * k; c.beginPath(); for (let i = 1; i + 1 < q.length; i += 2) c.lineTo(U(q[i]), U(q[i + 1])); c.stroke(); } }
    if (T) for (const [style, half] of [['rgba(34,54,34,.6)', true], ['rgba(50,74,42,.6)', false]]) { c.fillStyle = style; c.beginPath(); for (let i = 0; i < T.n; i++) if (T.turn[i] < 0.5 === half) { const r = 2 * T.scale[i] * k, x = U(T.x[i]), y = U(T.z[i]); c.moveTo(x + r, y); c.arc(x, y, r, 0, TURN); } c.fill(); }
    c.fillStyle = '#7d8a92'; c.strokeStyle = '#2a2723'; c.lineWidth = 0.7 * k; for (const h of map.houses?.hulls || []) { c.beginPath(); for (const [i, j] of [[-16, -90], [16, -90], [20, -80], [20, 62], [9, 90], [-9, 90], [-20, 62], [-20, -80]]) { const [x, z] = toWorld(h, i, j); c.lineTo(U(x), U(z)); } c.closePath(); c.fill(); c.stroke(); }   // (the hangar ships)
    c.fillStyle = '#e4ded0'; for (const h of map.houses?.list || []) { if (h.b.every((b) => FLAT(b.k))) continue; const a = h.w * M.cell / 2, b = h.d * M.cell / 2; c.beginPath(); for (const [i, j] of [[-a, -b], [a, -b], [a, b], [-a, b]]) { const [x, z] = toWorld(h, i, j); c.lineTo(U(x), U(z)); } c.closePath(); c.fill(); c.stroke(); }
  }
  // s: he; yaw: where he looks; others: everyone else as drawn; b: the battle; team: ours; squad: ours, as told; cars: as drawn
  update({ s, yaw, others, b, team, squad, cars, sentries = [], charges = [], shown, dt }) {
    shown = !!(shown && this.map && this.size.px); if (shown !== this.shown) { this.shown = shown; this.box.hidden = !shown; this.fit(); } if (!shown) { this.marks.clear(); return; } if (this.mode !== document.body.dataset.mode || this.seen !== globalThis.devicePixelRatio) this.fit();
    const { c, dpr, map } = this, half = this.px / 2, want = this.size.reach * (s.air ? 2.6 : s.ride ? 1.6 : 1); this.reach = this.reach ? this.reach + (want - this.reach) * Math.min(1, dt * 3) : want; const k = half / this.reach, C = Math.cos(yaw), S = Math.sin(yaw), at = (x, z) => onMap(s, yaw, k, x, z), inside = ([x, y]) => Math.abs(x) < half + 6 && Math.abs(y) < half + 6;
    // the land: only the square of it that can show is copied
    c.setTransform(dpr, 0, 0, dpr, half * dpr, half * dpr); c.fillStyle = DARK; c.fillRect(-half, -half, half * 2, half * 2); const f = FINE / map.size, cx = (map.half - s.x) * f, cz = (map.half - s.z) * f, r = this.reach * 1.45 * f, x0 = Math.max(0, cx - r), y0 = Math.max(0, cz - r), x1 = Math.min(FINE, cx + r), y1 = Math.min(FINE, cz + r), q = k / f;
    if (x1 > x0 && y1 > y0) { c.save(); c.rotate(yaw); c.drawImage(this.land, x0, y0, x1 - x0, y1 - y0, (x0 - cx) * q, (y0 - cz) * q, (x1 - x0) * q, (y1 - y0) * q); c.restore(); }
    // what he sees of it: the width of the picture
    c.fillStyle = 'rgba(255,255,255,.1)'; c.beginPath(); c.moveTo(0, 0); c.lineTo(-half * 0.9, -half * 1.5); c.lineTo(half * 0.9, -half * 1.5); c.fill();
    // flags: their ring on the ground, and the letter, at the edge when they are further off
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '700 11px "Segoe UI", system-ui, sans-serif'; c.lineWidth = 1.5;
    if (b && team) apart(b.flags.map((g, i) => { const p = at(g.x, g.z), [x, y] = held(p[0], p[1], half - MARGIN); return { g, i, x, y }; }), half - MARGIN, 18).forEach(({ g, i, x, y }) => { const own = !g.owner ? 0 : g.owner === team ? 1 : 2, goal = squad?.flag === i; c.globalAlpha = inPlay(b, g) ? 1 : 0.45; c.fillStyle = ['rgba(20,25,22,.85)', '#1f5fae', '#a5301f'][own]; c.strokeStyle = goal ? MATE : ['#fff', '#9ccbff', '#ffb3a6'][own]; c.lineWidth = goal ? 2.5 : 1.5; c.beginPath(); c.rect(x - 7.5, y - 7.5, 15, 15); c.fill(); c.stroke(); c.fillStyle = '#fff'; c.fillText(flagName(b, i), x, y + 0.5, 14); }); c.globalAlpha = 1;
    // cars: ours blue, empty ones white. Theirs show as the soldiers in them do, when they are spotted
    const sides = new Map(others.map((o) => [o.id, o.team])); for (const v of cars || []) { if (v.hp <= 0) continue; const who = v.seats.find((id) => id && sides.has(id)), foe = who && team && sides.get(who) !== team; if (foe || (s.ride && cars[s.ride - 1] === v)) continue; const p = at(v.x, v.z); if (inside(p)) this[['car', 'heli', 'tank', 'lift', 'boat', '', 'wader'][v.kind || 0]](p, yaw - heading(v), who ? US : '#e9ece6'); }
    for (const q of sentries) { const p = at(q.x, q.z); if (!inside(p)) continue; c.fillStyle = US; c.strokeStyle = '#0c1a2a'; c.lineWidth = 1; c.beginPath(); for (let i = 0; i < 3; i++) c.lineTo(p[0] + Math.sin(i * 2.094) * 5.5, p[1] - Math.cos(i * 2.094) * 5.5); c.closePath(); c.fill(); c.stroke(); }   // (our sentry guns)
    for (const q of charges) { const p = at(q.x, q.z); if (!inside(p)) continue; c.fillStyle = US; c.strokeStyle = '#0c1a2a'; c.lineWidth = 1; c.beginPath(); c.arc(p[0], p[1], 3.2, 0, TURN); c.fill(); c.stroke(); }   // (our breach packs and proximity bombs)
    // the enemy, as far as they are spotted
    for (const m of traces(this.marks, others, team, dt).values()) { const p = at(m.x, m.z); if (!inside(p)) continue; const z = m.ride ? 7 : 5.4; c.globalAlpha = m.a; c.fillStyle = THEM; c.strokeStyle = '#2b0d08'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(p[0], p[1] - z); c.lineTo(p[0] + z, p[1]); c.lineTo(p[0], p[1] + z); c.lineTo(p[0] - z, p[1]); c.closePath(); c.fill(); c.stroke(); c.globalAlpha = 1; }
    // our own side; the squad in green, over the others and kept at the edge
    const mates = new Set(squad?.mates.map((m) => m.id)), ours = team ? others.filter((o) => o.team === team && !o.dead && o.air !== 1) : []; for (const mate of [false, true]) for (const o of ours) { if (mates.has(o.id) !== mate || (o.ride && (!mate || o.ride === s.ride))) continue; let p = at(o.x, o.z); if (!mate && !inside(p)) continue; if (mate) p = held(p[0], p[1], half - 5); if (o.act && o.down) this.cross(p); else this.arrow(p, yaw - o.aimYaw, mate ? MATE : US, 4.4); }
    this.arrow([0, 0], 0, '#fff', 6); const n = held(-S * -half * 2, C * -half * 2, half - MARGIN); c.font = '700 10px "Segoe UI", system-ui, sans-serif'; c.fillStyle = '#fff'; c.strokeStyle = 'rgba(0,0,0,.75)'; c.lineWidth = 3; c.strokeText('N', n[0], n[1]); c.fillText('N', n[0], n[1]);
  }
  arrow([x, y], turn, style, r) { const { c } = this; c.save(); c.translate(x, y); c.rotate(turn); c.beginPath(); c.moveTo(0, -r * 1.35); c.lineTo(r, r); c.lineTo(0, r * 0.45); c.lineTo(-r, r); c.closePath(); c.fillStyle = style; c.strokeStyle = 'rgba(10,14,12,.9)'; c.lineWidth = 1.3; c.stroke(); c.fill(); c.restore(); }
  cross([x, y]) { const { c } = this; c.fillStyle = '#d8402c'; c.fillRect(x - 5.5, y - 5.5, 11, 11); c.fillStyle = '#fff'; c.fillRect(x - 3.8, y - 1.2, 7.6, 2.4); c.fillRect(x - 1.2, y - 3.8, 2.4, 7.6); }
  tank([x, y], turn, style) { const { c } = this; c.save(); c.translate(x, y); c.rotate(turn); c.fillStyle = style; c.strokeStyle = 'rgba(10,14,12,.9)'; c.lineWidth = 1.3; c.beginPath(); c.rect(-4.6, -6.5, 9.2, 13); c.fill(); c.stroke(); c.beginPath(); c.arc(0, 0.6, 2.7, 0, 6.3); c.stroke(); c.lineWidth = 1.8; c.beginPath(); c.moveTo(0, -2); c.lineTo(0, -9.5); c.stroke(); c.restore(); }
  wader([x, y], turn, style) { const { c } = this; c.save(); c.translate(x, y); c.rotate(turn); c.fillStyle = style; c.strokeStyle = 'rgba(10,14,12,.9)'; c.lineWidth = 1.3; c.beginPath(); c.moveTo(-2.6, -8.5); c.lineTo(2.6, -8.5); c.lineTo(4.2, -6); c.lineTo(4.2, 8); c.lineTo(-4.2, 8); c.lineTo(-4.2, -6); c.closePath(); c.fill(); c.stroke(); c.strokeRect(-2.1, -5, 4.2, 6.5); c.restore(); }   // (blunt at the bow, with its open well)
  boat([x, y], turn, style) { const { c } = this; c.save(); c.translate(x, y); c.rotate(turn); c.fillStyle = style; c.strokeStyle = 'rgba(10,14,12,.9)'; c.lineWidth = 1.3; c.beginPath(); c.moveTo(0, -10); c.quadraticCurveTo(4.4, -5, 4, 1); c.lineTo(3.6, 8); c.lineTo(-3.6, 8); c.lineTo(-4, 1); c.quadraticCurveTo(-4.4, -5, 0, -10); c.fill(); c.stroke(); c.beginPath(); c.arc(0, -2.6, 2, 0, 6.3); c.stroke(); c.restore(); }
  lift(p, turn, style) { const { c } = this; c.save(); c.translate(p[0], p[1]); c.scale(1.35, 1.35); this.heli([0, 0], turn, style); c.restore(); }   // (the transport: larger)
  heli([x, y], turn, style) { const { c } = this; c.save(); c.translate(x, y); c.rotate(turn); c.lineCap = 'round'; for (const [w, s] of [[4.6, 'rgba(10,14,12,.9)'], [2, style]]) { c.lineWidth = w; c.strokeStyle = s; c.beginPath(); c.moveTo(-6, -7); c.lineTo(6, 3); c.moveTo(6, -7); c.lineTo(-6, 3); c.moveTo(0, -6); c.lineTo(0, 9); c.moveTo(-2.5, 9); c.lineTo(2.5, 9); c.stroke(); } c.fillStyle = style; c.beginPath(); c.ellipse(0, -2, 2.6, 5, 0, 0, 6.3); c.fill(); c.restore(); }
  car([x, y], turn, style) { const { c } = this; c.save(); c.translate(x, y); c.rotate(turn); c.fillStyle = style; c.strokeStyle = 'rgba(10,14,12,.9)'; c.lineWidth = 1.3; c.beginPath(); c.roundRect(-3.4, -6, 6.8, 12, 2); c.fill(); c.stroke(); c.fillStyle = 'rgba(10,14,12,.75)'; c.fillRect(-2.2, -3, 4.4, 2.4); c.restore(); }
}
