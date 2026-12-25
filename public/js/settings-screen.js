// The settings the main menu (menu.js) and the menu in the game (main.js, graphics.js) share: one list, drawn the same in both,
// as the controls are (controls-screen.js). What is chosen holds and is kept at once.
import { READY, SETTINGS, stepsOf } from './render/quality.js';
import { SIZES } from './mapsize.js';
import { VOLUMES, shown } from './volumes.js';

export const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; if (tag === 'button') e.type = 'button'; return e; };
// one line with a few choices beside each other. mark(i): which one is lit
export function pickRow(name, names, pick, cls = '') {
  const r = el('div', `opt ${cls}`), s = el('div', 'steps'), all = names.map((n, i) => { const b = el('button', '', n); b.onclick = () => pick(i); s.append(b); return b; }); s.setAttribute('role', 'group'); s.setAttribute('aria-label', name); r.append(el('span', '', name), s);
  return { r, mark(k) { all.forEach((b, i) => { b.classList.toggle('on', i === k); b.setAttribute('aria-pressed', i === k); }); } };
}
// one line with a slider from 0 to 1. set(v) while it moves, done() when it is let go
export function slideRow(name, value, set, done = () => {}) {
  const r = el('label', 'opt slide'), out = el('output', '', shown(value)), bar = el('input'); Object.assign(bar, { type: 'range', min: 0, max: 1, step: 0.05 }); bar.value = value; bar.oninput = () => { const v = Number(bar.value); out.textContent = shown(v); set(v); }; bar.onchange = done; r.append(el('span', '', name), bar, out); return r;
}
// How much is drawn. choice: as quality.js keeps it; changed(): it is another now; now(): the step Auto stands on
export function graphicsRows(box, { choice, changed, now = () => choice.level }) {
  const ways = ['auto', 0, 1, 2], main = pickRow('Everything', ['Auto', ...READY], (i) => { choice.ready = ways[i]; changed(); draw(); }, 'wide'), said = el('p', 'hint'), rows = SETTINGS.map((s) => pickRow(s.name, s.steps.map((q) => q[0]), (i) => { choice.own = { ...stepsOf(choice), [s.id]: i }; choice.ready = 'own'; changed(); draw(); }));
  const tell = () => { const t = choice.ready === 'auto' ? `As much as this computer keeps at 60 frames a second: ${READY[now()].toLowerCase()} right now.` : choice.ready === 'own' ? 'Your own mix.' : 'Sharpness still follows how fast the computer is.'; if (said.textContent !== t) said.textContent = t; };
  function draw() { const at = stepsOf(choice); main.mark(ways.indexOf(choice.ready)); SETTINGS.forEach((s, i) => rows[i].mark(at[s.id])); tell(); }
  box.append(main.r, said, ...rows.map((q) => q.r)); draw(); return { draw, tell };
}
// What lies over the picture, and the war on the horizon. Each is { get, set }: size is the small map's (mapsize.js), figures: on or off, war: 0 to 1
export const WAR = 'game03.war', FIGURES = 'game03.figures';
export const warLevel = () => { const v = Number(localStorage.getItem(WAR) ?? 0.6); return v >= 0 && v <= 1 ? v : 0.6; };
export function screenRows(box, { size, figures, war }) {
  const map = pickRow('Small map', SIZES.map((s) => s.name), (i) => { size.set(SIZES[i].id); draw(); }), perf = pickRow('Performance figures', ['Off', 'On'], (i) => { figures.set(!!i); draw(); });
  function draw() { map.mark(SIZES.findIndex((s) => s.id === size.get())); perf.mark(figures.get() ? 1 : 0); }
  box.append(map.r, perf.r, slideRow('War on the horizon', war.get(), war.set)); draw(); return { draw };
}
// The volumes. tried(id): one was let go, for an example of it
export function soundRows(box, { get, set, tried }) { box.append(...VOLUMES.map(({ id, name }) => slideRow(name, get(id), (v) => set(id, v), () => tried?.(id)))); }
