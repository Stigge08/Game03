// Going through menus without a mouse: one way for the start screen (menu.js) and everything in the game (main.js), by gamepad and
// by the arrow keys. It moves the page's own focus, so any button, slider or list works as it is. Up, down, left and right go to the
// nearest thing that way; on a slider or list left and right change it, along tabs they go to the next one.
import { padName } from './bindings.js';

export const styleOf = (id) => (!/xbox|xinput|045e/i.test(id) && /054c|playstation|dualsense|dualshock|wireless controller/i.test(id) ? 'ps' : 'xbox');
const WAYS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
// Which of `boxes` ({ x, y, w, h }) lies next to `from` in a direction: its number, or -1. Straight ahead comes first, then
// what is only aside. No page here: tests run it
export function nextTo(boxes, from, way) {
  const [dx, dy] = WAYS[way], gap = (a, b, c, d) => Math.max(0, c - b, a - d); let best = -1, least = Infinity;
  boxes.forEach((b, i) => {
    const ahead = dx ? (dx > 0 ? b.x - (from.x + from.w) : from.x - (b.x + b.w)) : dy > 0 ? b.y - (from.y + from.h) : from.y - (b.y + b.h); if (ahead < -4) return;
    const aside = dx ? gap(from.y, from.y + from.h, b.y, b.y + b.h) : gap(from.x, from.x + from.w, b.x, b.x + b.w), off = dx ? Math.abs(b.y + b.h / 2 - from.y - from.h / 2) : Math.abs(b.x + b.w / 2 - from.x - from.w / 2);
    if (dx && aside > 0) return;   // (sideways only along the same line)
    const v = Math.max(0, ahead) + aside * 3 + off * 0.08; if (v < least) { least = v; best = i; }
  });
  return best;
}
// What a gamepad does in menus, by the names used here. Held directions repeat. Tests run it alone
export class PadKeys {
  constructor() { this.was = []; this.dir = ''; this.t = 0; }
  // anything pressed or pushed at all: this is the device in use
  static used(g) { return g.buttons.some((b) => b?.pressed) || g.axes.some((a) => Math.abs(a) > 0.4); }
  read(g, dt) {
    const b = (i) => !!g.buttons[i]?.pressed, [x = 0, y = 0] = g.axes, out = [], dir = b(12) || y < -0.6 ? 'up' : b(13) || y > 0.6 ? 'down' : b(14) || x < -0.6 ? 'left' : b(15) || x > 0.6 ? 'right' : '';
    if (dir !== this.dir) { this.dir = dir; this.t = 0.38; if (dir) out.push(dir); } else if (dir && (this.t -= dt) <= 0) { this.t = 0.11; out.push(dir); }
    for (const [i, name] of [[0, 'ok'], [1, 'back'], [4, 'before'], [5, 'after']]) { if (b(i) && !this.was[i]) out.push(name); this.was[i] = b(i); } return out;
  }
}
const THINGS = 'button:enabled, input:enabled, select:enabled, a[href]', seen = (e) => e.getClientRects().length > 0;
export class Focus {
  // onBack(root): B
  constructor(onBack = () => {}) { this.onBack = onBack; this.at = null; this.root = null; addEventListener('pointerdown', () => document.documentElement.classList.remove('bykeys'), true); }
  // what can be chosen in root. The big map has its own way (mapview.js)
  items(root) { return [...root.querySelectorAll(THINGS)].filter((e) => seen(e) && !e.closest('.map')); }
  now(root) { const e = document.activeElement; return e && e !== document.body && root.contains(e) && e.matches(THINGS) && seen(e) ? e : null; }
  // where it is on the whole page, what is scrolled away too. A head that stays put while the rest scrolls counts as above it all
  box(e, root) { const r = e.getBoundingClientRect(), head = e.closest('header') && root.contains(e.closest('header')); return { x: r.x, y: r.y + (head ? 0 : root.scrollTop), w: r.width, h: r.height }; }
  set(e, root) { if (!e) return; document.documentElement.classList.add('bykeys'); e.focus({ preventScroll: true }); e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); this.root = root; this.at = this.box(e, root); }
  // something must have the focus: `first` in a new menu; where it was, if what had it is gone or can't be chosen any more
  keep(root, first = null) {
    const e = this.now(root); if (e) { this.root = root; this.at = this.box(e, root); return e; } const all = this.items(root); if (!all.length) return null;
    let to = all.includes(first) ? first : all[0]; if (this.root === root && this.at) { const d = (q) => { const b = this.box(q, root); return Math.hypot(b.x - this.at.x, b.y - this.at.y); }; to = all.reduce((a, q) => (d(q) < d(a) ? q : a)); } this.set(to, root); return to;
  }
  go(root, key, first = null) {
    if (key === 'back') return this.onBack(root); if (key === 'before' || key === 'after') return this.tab(root.querySelector('.tabs'), key === 'after' ? 1 : -1, root);
    const had = this.now(root), e = this.keep(root, first); if (!e || !had) { if (key !== 'ok' || !e) return; } if (key === 'ok') return this.press(e);
    const side = key === 'left' ? -1 : key === 'right' ? 1 : 0; if (side && this.change(e, side)) return; if (side && e.closest('.tabs')) return this.tab(e.closest('.tabs'), side, root);
    const all = this.items(root).filter((q) => q !== e), i = nextTo(all.map((q) => this.box(q, root)), this.box(e, root), key); if (i >= 0) this.set(all[i], root); else if (!side) (root.querySelector('.scrolls') || root).scrollBy({ top: key === 'down' ? 140 : -140 });   // (only something to read there)
  }
  tab(bar, by, root) { if (!bar) return; const all = [...bar.querySelectorAll('button')].filter(seen), i = all.findIndex((b) => b.classList.contains('on')), to = all[(i + by + all.length) % all.length]; if (!to) return; to.click(); this.set(to, root); }
  press(e) { if (e.matches('select')) this.change(e, 1, true); else e.click(); }
  // left and right on a slider or a list
  change(e, by, round = false) {
    const say = (t) => e.dispatchEvent(new Event(t, { bubbles: true }));
    if (e.type === 'range') { const lo = Number(e.min || 0), hi = Number(e.max || 100), step = Number(e.step) || 1, to = Math.min(hi, Math.max(lo, Number(e.value) + by * Math.max(step, Math.round((hi - lo) / 20 / step) * step))); e.value = to; say('input'); clearTimeout(this.late); this.late = setTimeout(() => say('change'), 300); return true; }
    if (!e.matches('select')) return false;
    // A neighbouring button must remain reachable from the first option.
    if (!round && by < 0 && e.selectedIndex === 0 && e.hasAttribute('data-exit-left')) return false;
    const o = [...e.options]; for (let i = e.selectedIndex + by, n = 0; n < o.length; i += by, n++) { if (round) i = (i + o.length) % o.length; if (!o[i]) break; if (!o[i].disabled) { e.selectedIndex = i; say('input'); say('change'); break; } } return true;
  }
}
// ---- the row of hints at the foot of a menu: only what works there just now ----
export const HINTS = 'game03.hints', hintsOn = () => { try { return localStorage.getItem(HINTS) !== '0'; } catch { return true; } };
// mode: 'kbm', 'pad' or 'touch'; style: whose gamepad; e: what has the focus; tabs: can one change tab? back: what B does, or nothing
export function footOf({ mode, style = 'xbox', e = null, tabs = false, back = 'Back' }) {
  if (mode === 'touch') return []; const pad = mode === 'pad', b = (i) => padName(i, style), out = [], alters = e?.type === 'range' || e?.matches?.('select');
  out.push([pad ? '✚' : '↑ ↓ ← →', 'Move']); if (alters) out.push(['← →', 'Change']); if (e && e.type !== 'range') out.push([pad ? b(0) : 'Enter', 'Choose']); if (tabs) out.push([pad ? `${b(4)} ${b(5)}` : '', pad ? 'Tabs' : '']); if (back) out.push([pad ? b(1) : 'Esc', back]); return out.filter(([k]) => k);
}
export function showFoot(box, rows) { const key = rows.join('|'); if (box.dataset.key === key) return; box.dataset.key = key; box.hidden = !rows.length; box.replaceChildren(...rows.map(([k, what]) => { const s = document.createElement('span'), c = document.createElement('kbd'); c.textContent = k; s.append(c, ` ${what}`); return s; })); }
