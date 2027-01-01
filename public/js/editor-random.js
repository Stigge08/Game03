// Six maps to choose from: made side by side in workers, drawn from above, and put in the editor with a click. One may look at all of them in turn
import { decodeMap } from '/shared/terrain.js';
const SIZE = 192, MANY = 6, HANDS = 3;   // HANDS: how many are made at once (an M1 has four quick cores)
export class Choices {
  // box: the panel. roll() gives what one is to be made of: { params, keep, land, bare, fixed }; take(map, bare, choice): he chose one
  constructor(box, roll, take) { this.box = box; this.roll = roll; this.take = take; this.cards = box.querySelector('.six'); this.job = 0; this.workers = []; this.waiting = []; box.querySelector('[data-more]').onclick = () => this.open(); box.querySelector('[data-done]').onclick = () => this.close(); }
  get shown() { return !this.box.hidden; }
  open() {
    const job = ++this.job; this.box.hidden = false; this.stop(); this.found = []; this.cards.replaceChildren(); this.waiting = [];
    for (let i = 0; i < MANY; i++) { const b = document.createElement('button'), c = document.createElement('canvas'), t = document.createElement('span'); c.width = c.height = SIZE; t.textContent = 'Making…'; b.disabled = true; b.append(c, t); b.onclick = () => this.choose(i); this.cards.append(b); this.waiting.push({ i, job, ...this.roll(i) }); }
    for (let k = 0; k < HANDS; k++) this.next(k); this.note();
  }
  next(k) {
    const q = this.waiting.shift(); if (!q) return; const w = (this.workers[k] ||= new Worker('/js/generate-worker.js', { type: 'module' })), b = this.cards.children[q.i], no = (t) => { b.lastChild.textContent = t; this.note(); this.next(k); }; w.onerror = () => no('Did not work');
    w.onmessage = ({ data }) => { if (data.text || q.job !== this.job) return; this.found[q.i] = { ...data, text: q.text }; const c = b.firstChild.getContext('2d'); c.putImageData(new ImageData(data.picture, SIZE, SIZE), 0, 0); b.disabled = false; b.classList.toggle('poor', data.lacks.length > 0); b.title = data.lacks.join('. '); no(q.text); };
    w.postMessage({ id: q.i, params: q.params, keep: q.keep, land: q.land, bare: q.bare, look: q.look, draw: { size: SIZE, fixed: q.fixed } });
  }
  note() { const n = this.found.filter(Boolean).length; this.box.querySelector('p').textContent = n < MANY ? `Making six maps: ${n} done` : 'Click one to see it. Nothing is lost: Undo brings your map back'; }
  choose(i) { const q = this.found[i]; if (!q) return; [...this.cards.children].forEach((b, k) => b.classList.toggle('on', k === i)); this.take(decodeMap(q.bytes), q.bare.slice(), q); }
  stop() { for (const w of this.workers) w?.terminate(); this.workers = []; }   // (what is half done is not wanted any more)
  close() { this.job++; this.stop(); this.box.hidden = true; this.cards.replaceChildren(); this.found = []; this.closed?.(); }
}
