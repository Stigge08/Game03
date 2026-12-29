// Choosing one's side, on the map one drops in on: either side by name, with how many people are on it, or by chance as long as he
// hasn't dropped in yet. The server decides, and says why not (SIDE in shared/squad.js).
import { SIDES } from '/shared/battle.js';
import { SIDE, whyNoSide } from '/shared/squad.js';

export const SHOWN = 7000;   // ms the reason stays
// how many people are on each side, as told by the server: [_, side 1, side 2]
export function peopleOn(client) {
  const n = [0, 0, 0]; for (const p of client.commander?.people || []) n[(p.id === client.id ? client.team : client.last?.players.get(p.id)?.team) || 0]++; return n;
}
// why he is still where he was, or ''
export function refusal(client, now = performance.now()) {
  const r = client.refused; return !r || now - r.at > SHOWN ? '' : whyNoSide(r.why, r.why === SIDE.WAIT ? Math.max(1, r.a - Math.floor((now - r.at) / 1000)) : r.a, r.b, SIDES[client.asked] || '');
}
export class SidePicker {
  // onPick(team): 1, 2, or 0 for by chance
  constructor(onPick) {
    this.box = document.createElement('div'); this.box.className = 'sides'; const h = document.createElement('h2'); h.textContent = 'Your side'; this.row = document.createElement('div'); this.row.className = 'row'; this.note = document.createElement('p'); this.note.setAttribute('aria-live', 'polite'); this.box.append(h, this.row, this.note); this.key = '';
    this.buttons = ['Random', SIDES[1], SIDES[2]].map((name, k) => { const b = document.createElement('button'), t = document.createElement('b'), n = document.createElement('small'); b.type = 'button'; t.textContent = name; b.append(t, n); b.onclick = () => onPick(k); this.row.append(b); return b; });
  }
  // fresh: he hasn't dropped in yet in this match
  update(client, fresh) {
    const on = !!client.battle && client.team > 0 && !client.battle.winner; if (this.box.hidden === on) this.box.hidden = !on; if (!on) return;
    const people = peopleOn(client), why = refusal(client), key = [client.team, fresh, people, why].join('|'); if (key === this.key) return; this.key = key;
    this.buttons.forEach((b, k) => { b.classList.toggle('on', k === client.team); b.setAttribute('aria-pressed', String(k === client.team)); b.hidden = !k && !fresh; b.lastChild.textContent = !k ? (client.commander?.bots && people[1] + people[2] > 1 ? 'With people' : 'By chance') : k === client.team ? people[k] > 1 ? `You and ${people[k] - 1} more` : 'You' : people[k] === 1 ? '1 person' : people[k] ? `${people[k]} people` : client.commander?.bots ? 'Only bots' : 'Nobody'; });
    this.note.textContent = why || ''; this.note.classList.toggle('no', !!why);
  }
}
