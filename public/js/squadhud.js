import { squadName } from '/shared/squad.js';
// The player's squad on the screen: a small list with who leads, how each is doing and which flag it goes for, and a
// line when any of that changes. What the squad says to each other (SAYS) comes above the list, and the answers one
// can give while the key is held in the middle. What it shows is told by the server (shared/squad.js). The marks over the mates' heads
// are drawn with the others in battlehud.js. SquadList is what one changes squad by, beside the map to drop in on.
import { MATE, SAY, SAYS, SQUAD, taken, whyNot } from '/shared/squad.js';
import { letter } from '/shared/battle.js';
import { ANSWERS } from './controls.js';
import { kitIcon } from './kits.js';

const el = (cls, text) => { const d = document.createElement('div'); d.className = cls; if (text !== undefined) d.textContent = text; return d; };
const DOING = { [MATE.DEAD]: 'Dead', [MATE.DOWN]: 'Down', [MATE.AIR]: 'In the air', [MATE.RIDING]: 'In a vehicle', [MATE.FIRE]: 'Under fire', [MATE.NEAR]: 'Enemy near', [MATE.SEAT]: 'In a vehicle', [MATE.WRECK]: 'In a wreck', [MATE.HELD]: '' };
export class SquadHud {
  // say(text): a line in the middle of the screen
  flagOf = letter;   // what a flag is called: set by whoever knows the battle (flagName in battle.js)
  constructor(root, say) { this.box = el('squad'); this.box.hidden = true; this.head = el('head', ''); this.list = el('list'); this.box.append(this.head, this.list); this.lines = el('said'); this.lines.setAttribute('role', 'status'); this.box.append(this.lines); this.reply = el('reply'); this.reply.hidden = true; this.reply.append(...ANSWERS.map((k) => el('', `${SAYS[k].mark} ${SAYS[k].text}`)), el('how', 'Turn to choose, let go to say it')); root.append(this.box, this.reply); this.signs = new Map(); this.picked = -1; this.say = say; this.rows = []; this.was = null; }
  row(i) { while (this.rows.length <= i) { const r = { e: el('mate'), star: el('star', ''), name: el('name', ''), doing: el('doing', ''), bar: el('bar'), key: '' }; r.bar.append(document.createElement('i')); r.e.append(r.star, r.name, r.doing, r.bar); this.list.append(r.e); this.rows.push(r); } return this.rows[i]; }
  // which answer is picked while the key is held; -1: none is asked for
  answers(k) { if (k === this.picked) return; this.picked = k; this.reply.hidden = k < 0; ANSWERS.forEach((_, i) => this.reply.children[i].classList.toggle('on', i === k)); }
  // something was said in the squad (EV.SAID). who: a name; own: we said it ourselves
  heard({ kind, by, n }, who, own) {
    if (kind === SAY.WAIT) { this.say(`You can suggest a flag again in ${n} s`, 2.5); return; } const what = SAYS[kind]; if (!what) return; const text = what.text.replace('{flag}', n === 255 ? '' : this.flagOf(n));
    if (what.loud) this.say(own ? `Your squad: ${text.toLowerCase().replace(/ (\w|hq)$/, (l) => l.toUpperCase())}` : `${who}: ${text}`, 3); if (what.mark.length === 1) this.signs.set(by, { sign: what.mark, till: performance.now() + what.lasts * 1000 });
    const e = el(own ? 'own' : ''); e.append(Object.assign(document.createElement('b'), { textContent: own ? 'You' : who }), ` ${text}`); this.lines.append(e); while (this.lines.children.length > 3) this.lines.firstChild.remove(); setTimeout(() => e.remove(), 6000);
  }
  // q: the squad as told, or null; me: our id; nameOf(id); key: what picks a flag, in the words of the device in use
  update(q, me, nameOf, key, kitOf, team) {
    if (this.box.hidden !== !q) this.box.hidden = !q; if (!q) { this.was = null; return; }
    const lead = q.lead === me, title = `${squadName(team, q.no - 1)}${lead ? ' · you lead' : ''}${q.flag >= 0 ? ` · ${q.picked ? (q.defend ? 'defend' : 'attack') : 'to'} ${this.flagOf(q.flag)}` : ''}`; if (this.head.textContent !== title) this.head.textContent = title;
    for (const [id, o] of this.signs) if (performance.now() > o.till) this.signs.delete(id); q.mates.forEach((m, i) => { const sign = this.signs.get(m.id)?.sign || '', r = this.row(i), k = `${sign} ${m.id} ${m.hp} ${m.state} ${m.id === q.lead} ${nameOf(m.id)} ${kitOf(m.id)}`; if (r.key === k) return; r.key = k; r.e.className = `mate${m.state === MATE.DOWN ? ' down' : m.state === MATE.DEAD ? ' dead' : ''}`; r.star.textContent = m.id === q.lead ? '★' : ''; r.name.replaceChildren(kitIcon(kitOf(m.id)), nameOf(m.id)); r.doing.textContent = sign ? `${sign} ${DOING[m.state] || ''}` : DOING[m.state] || ''; r.bar.firstChild.style.width = `${m.hp}%`; r.bar.classList.toggle('low', m.hp < 35); });
    this.rows.forEach((r, i) => { const off = i >= q.mates.length; if (r.e.hidden !== off) { r.e.hidden = off; r.key = ''; } });
    const was = this.was; if (!was || was.no !== q.no || was.lead !== q.lead) this.say(lead ? `You lead ${squadName(team, q.no - 1)}. ${key[0].toUpperCase()}${key.slice(1)} sends it to the flag you look at` : q.lead ? `You are in ${squadName(team, q.no - 1)}. ${nameOf(q.lead)} leads. ${key[0].toUpperCase()}${key.slice(1)} suggests the flag you look at` : `You are in ${squadName(team, q.no - 1)}`, 5);
    else if (was.picked && !q.picked) this.say('No flag picked: the squad goes where it is needed', 3);
    this.was = { no: q.no, lead: q.lead, flag: q.flag, picked: q.picked };
  }
}
// Render the choices supplied by the game. Keep nodes stable while snapshots arrive.
function deploymentRow() {
  const button = document.createElement('button');
  button.type = 'button';
  const label = el('deploy-name');
  const status = el('deploy-status');
  button.append(label, status);
  return { button, label, status };
}

function present(rows, choices) {
  rows.forEach(({button,label,status}, index) => {
    const choice = choices[index];
    if (!choice) {
      if (!button.hidden) button.hidden = true;
      button.onclick = null;
      return;
    }
    if (button.hidden) button.hidden = false;
    const hint = choice.reason || choice.seat || choice.detail || '';
    if (label.textContent !== choice.name) label.textContent = choice.name;
    if (status.textContent !== hint) status.textContent = hint;
    if (button.onclick !== (choice.select ?? null)) button.onclick = choice.select ?? null;
    const disabled = !choice.select;
    if (button.disabled !== disabled) button.disabled = disabled;
    const pressed = String(!!choice.selected);
    if (button.getAttribute('aria-pressed') !== pressed) button.setAttribute('aria-pressed', pressed);
    button.classList.toggle('vehicle-seat', !!choice.seat && !choice.reason);
    button.classList.toggle('unavailable', !!choice.reason);
  });
}

function deploymentGroup(title, count, cls) {
  const box = el('deploy-group ' + cls);
  const heading = document.createElement('h2');
  heading.textContent = title;
  const rows = Array.from({length:count}, deploymentRow);
  box.append(heading, ...rows.map(row => row.button));
  box.hidden = true;
  return { box, rows };
}

// All the squads of our side, with who is in each: people first, bots after them. One click asks for a place there
export class SquadList {
  // onJoin(k): he would rather be in squad k, 0 to 7
  constructor(onJoin) { this.onJoin = onJoin; this.box = el('squads'); this.box.hidden = true; this.title = document.createElement('h2'); this.title.textContent = 'Squads on your side'; this.list = el('all'); this.note = document.createElement('p'); this.note.setAttribute('aria-live', 'polite'); this.mates = deploymentGroup('Squad deployment', SQUAD - 1, 'deploy-mates');
    this.box.append(this.mates.box, this.title, this.list, this.note); this.cards = []; this.asked = null; this.lost = null; }
  // Each option supplies name, optional detail/seat/reason, selected and a select callback.
  showMates(choices) {
    this.mates.box.hidden = !choices.length;
    present(this.mates.rows, choices);
  }
  card(k) {
    while (this.cards.length <= k) { const i = this.cards.length, b = document.createElement('button'), c = { b, no: el('no', ''), room: el('room'), who: el('who'), key: '' }; b.type = 'button'; b.append(c.no, c.room, c.who); b.onclick = () => { this.asked = { k: i, at: performance.now() }; this.lost = null; this.onJoin(i); }; this.list.append(b); this.cards.push(c); } return this.cards[k];
  }
  update(q, me, nameOf, kitOf, selected, selectMate, team) {
    if (this.box.hidden !== !q) this.box.hidden = !q; if (!q) return; const mine = q.no - 1, now = performance.now();
    if (this.mateSnapshot !== q.mates || this.selected !== selected) {
      this.selected = selected;
      this.mateSnapshot = q.mates;
      this.showMates(q.mates.map(m => ({
        name: nameOf(m.id),
        selected: selected === m.id,
        select: () => selectMate(m.id),
        detail: 'Ready',
        seat: m.state === MATE.SEAT ? 'Free seat' : '',
        reason: whyNot(q, m.id)
      })));
    }
    if (this.asked) { if (mine === this.asked.k) this.asked = null; else if (now - this.asked.at > 1000) { this.lost = { k: this.asked.k, at: now, full: taken(q, this.asked.k) >= SQUAD }; this.asked = null; } } if (this.lost && now - this.lost.at > 5000) this.lost = null;
    for (let k = 0; k < q.open; k++) {
      const c = this.card(k), who = q.side.filter((m) => m.squad === k).sort((a, b) => a.bot - b.bot || b.lead - a.lead || a.id - b.id), free = SQUAD - taken(q, k), key = JSON.stringify([team, k === mine, q.wait > 0, free, who.map((m) => [m.id, m.lead, nameOf(m.id), kitOf(m.id)])]); if (c.key === key) continue; c.key = key;
      c.no.textContent = squadName(team, k); c.b.className = k === mine ? 'mine' : ''; c.b.disabled = k === mine || !free || q.wait > 0; c.room.textContent = k === mine ? `Your squad, ${free} free` : free ? `Join, ${free} free` : 'Full'; c.b.setAttribute('aria-current', String(k === mine));
      c.who.replaceChildren(...who.map((m) => { const e = document.createElement('span'); e.className = m.bot ? 'bot' : m.id === me ? 'me' : ''; e.append(kitIcon(kitOf(m.id)), `${m.lead ? '★ ' : ''}${nameOf(m.id)}`); if (m.bot) { const t = document.createElement('small'); t.textContent = 'bot'; e.append(' ', t); } return e; }));
    }
    const text = this.lost ? (this.lost.full ? `${squadName(team, this.lost.k)} filled up before you.` : `You couldn’t join ${squadName(team, this.lost.k)}. Try again.`) : q.wait ? `You just changed squads. In ${q.wait} s you can change again, or drop in beside a mate.` : 'Bots give up their places to people. ★ leads.'; if (this.note.textContent !== text) this.note.textContent = text;
  }
}
