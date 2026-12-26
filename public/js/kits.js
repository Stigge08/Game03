// The classes on the screen (shared/classes.js): their icons, and the cards beside the map where one chooses.
import { CLASSES } from '/shared/classes.js';

const PATHS = [
  'M12 3 20 9.500V13l-8-6-8 6V9.500zM12 10.500l8 6.500v3.500l-8-6-8 6V17z',   // two chevrons
  'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',   // a plus
  'M5 9.500 6.500 5 8 9.500V20H5zM10.500 9.500 12 5l1.500 4.500V20h-3zM16 9.500 17.500 5 19 9.500V20h-3z',   // three rounds
  'M11 2h2v3.100A7 7 0 0 1 18.900 11H22v2h-3.100A7 7 0 0 1 13 18.900V22h-2v-3.100A7 7 0 0 1 5.100 13H2v-2h3.100A7 7 0 0 1 11 5.100zM12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm0 3.500a1.500 1.500 0 1 1 0 3 1.500 1.500 0 0 1 0-3z',   // a sight
  'M21 6.200a5 5 0 0 1-6.600 5.600L7.200 19a2.100 2.100 0 0 1-3-3l7.200-7.200A5 5 0 0 1 17 2.200l-3 3 .6 2.600 2.600.6z',   // a spanner
];
const NS = 'http://www.w3.org/2000/svg';
export function kitIcon(k) {
  const e = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path'); e.setAttribute('viewBox', '0 0 24 24'); e.setAttribute('class', 'kit'); e.setAttribute('role', 'img'); e.setAttribute('aria-label', CLASSES[k]?.name || ''); p.setAttribute('d', PATHS[k] || PATHS[0]); p.setAttribute('fill-rule', 'evenodd'); e.append(p); return e;
}
export class KitPicker {
  // onPick(k): class k from the next drop on
  constructor(onPick) {
    this.box = document.createElement('div'); this.box.className = 'kits'; const h = document.createElement('h2'); h.textContent = 'Your class'; this.list = document.createElement('div'); this.list.className = 'four'; this.note = document.createElement('p'); this.note.setAttribute('aria-live', 'polite'); this.box.append(h, this.list, this.note); this.key = '';
    this.cards = CLASSES.map((c, k) => { const b = document.createElement('button'), t = document.createElement('b'), g = document.createElement('small'); b.type = 'button'; t.textContent = c.name; g.textContent = c.gunName; b.append(kitIcon(k), t, g); b.onclick = () => onPick(k); this.list.append(b); return b; });
  }
  // want: what he has chosen; now: what he is, or -1 when he isn't in the match; mates: how many of his squad are each class
  update(want, now, mates) {
    const key = `${want} ${now} ${mates}`; if (key === this.key) return; this.key = key;
    this.cards.forEach((b, k) => { b.classList.toggle('on', k === want); b.setAttribute('aria-pressed', String(k === want)); b.dataset.mates = mates[k] ? '●'.repeat(mates[k]) : ''; b.title = mates[k] ? `${mates[k]} in your squad` : ''; });
    this.note.textContent = now >= 0 && now !== want ? `You are ${CLASSES[now].name} now, and ${CLASSES[want].name} when you next drop in.` : `${CLASSES[want].text}.`;
  }
}
