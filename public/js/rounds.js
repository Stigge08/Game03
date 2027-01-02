// Breakthrough's two rounds in words and bars: between the rounds, at the end, in the saved report and in the career.
// No Three.js: the launch page reads it too.
import { REACH, SIDES, decides, flagName, other, sectorsIn } from '../../shared/battle.js';

export function assignment(b, team) {
  const p = b?.push;
  if (!p || !team || b.winner) return '';
  if (p.turn) return 'Round complete · Switching sides';
  const names = b.flags.flatMap((f, i) => f.sector === p.sector ? [flagName(b, i)] : []);
  return `${team === p.side ? 'Attacking' : 'Defending'} · Sector ${p.sector} · ${names.join(' + ')}`;
}

const el = (cls, text = '') => { const d = document.createElement('div'); d.className = cls; d.textContent = text; return d; };
export const clock = (secs) => `${Math.floor(secs / 60)}:${String(Math.round(secs) % 60).padStart(2, '0')}`;
// how far an attack got, in words. n: how many sectors there are
export const farOf = (reach, n) => (reach >= REACH ? `all ${n} sectors` : `${(reach / REACH * n).toFixed(1)} of ${n} sectors`);
// the rounds that are over, the first one first: { round, side: who attacked, reach, tickets, secs }
export function roundsOf(b) {
  const P = b?.push; if (!P) return []; const first = P.round === 1 ? P.side : other(P.side);
  return [first, other(first)].map((side, i) => P.results[side] && { ...P.results[side], round: i + 1, side }).filter(Boolean);
}
// what decided the match, in words; '' while it isn't over, or for a report saved before this was told
export function because(b) {
  const [, x, y] = b?.push?.results || []; if (!b?.winner || !x || !y || x.secs === undefined || y.secs === undefined) return '';
  const { by } = decides(x, y); return { reach: `${SIDES[b.winner]} got further`, tickets: `Both got equally far: ${SIDES[b.winner]} had more tickets left`, time: `Both got equally far: ${SIDES[b.winner]} was faster` }[by];
}
// what there is to do in the second round, for the side that attacks in it or holds
export function toBeat(r, n, attack) {
  if (r.reach < REACH) return attack ? `Get further than ${farOf(r.reach, n)}` : `Stop them before ${farOf(r.reach, n)}`;
  return attack ? `Take all ${n} sectors with more than ${r.tickets} tickets left` : `Hold any sector, or leave them fewer than ${r.tickets} tickets`;
}
// one round as a row: who attacked, a bar with a piece for each sector, and the numbers. team: ours
export function roundRow(r, b, team, short = false) {
  const n = sectorsIn(b), row = el(`round ${r.side === team ? 'us' : 'them'}`), bar = el('sectors'), facts = [farOf(r.reach, n)];
  for (let i = 1; i <= n; i++) {
    const part = el('sector', b.flags.map((f, k) => (f.sector === i ? flagName(b, k) : '')).filter(Boolean).join(' ')), fill = document.createElement('i');
    fill.style.width = `${Math.round(Math.max(0, Math.min(1, r.reach / REACH * n - i + 1)) * 100)}%`; part.prepend(fill); bar.append(part);
  }
  if (r.secs !== undefined) facts.push(clock(r.secs), `${r.tickets} tickets left`);
  row.append(el('who', `${short ? '' : `Round ${r.round} · `}${SIDES[r.side]} attacked`), bar, el('facts', facts.join(' · '))); return row;
}
// the panel between the two rounds
export class Break {
  constructor(root) { this.root = el('between'); this.root.hidden = true; this.root.setAttribute('role', 'status'); root.append(this.root); this.key = ''; }
  update(b, team) {
    const P = b?.push, on = !!P?.turn && !b.winner; if (this.root.hidden === on) this.root.hidden = !on; if (!on) { this.key = ''; return false; }
    const [r] = roundsOf(b); if (!r) return true; const key = [team, P.round, P.side].join();
    if (key !== this.key) {
      const attack = P.side !== team, hq = b.flags.find((f) => f.hq), base = hq?.deck ? 'ship' : 'base'; this.key = key; this.left = el('left');
      const how = attack ? (hq ? `You come by plane. Take the ${base} first` : 'You start at your base') : hq ? `You start ${hq.deck ? 'on' : 'in'} the ${base}. Hold it as long as you can` : 'You start at the first sector';
      this.root.replaceChildren(
        el('head', 'Round 1 complete'),
        el('outcome', r.reach === REACH ? 'All sectors captured' : 'Defence held'),
        roundRow(r, b, team, true),
        el('job', attack ? 'Now you attack' : 'Now you defend'),
        el('goal', toBeat(r, sectorsIn(b), attack)),
        el('how', how), this.left
      );
    }
    const text = `Round 2 starts in ${P.turn} s`; if (this.left.textContent !== text) this.left.textContent = text; return true;
  }
}
