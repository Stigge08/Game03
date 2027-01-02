import { flies } from '/shared/car.js';
import { collection } from './awards.js';
import { CLASSES } from '/shared/classes.js';
import { classScore, duties, labels } from '/shared/statistics.js';
// The battle on the screen: tickets and flags at the top, the letters over the flags and the marks over one's own side
// out in the world, what is being taken, and the score. "Us" is always blue and "them" always red, whichever side we are.
import * as THREE from 'three';
import { kitIcon } from './kits.js';
import { Break, farOf } from './rounds.js';
import { SIDES, WHY, ZONE, flagName, inPlay, inZone, other, sectorsIn } from '/shared/battle.js';

const el = (cls, text) => { const d = document.createElement('div'); d.className = cls; if (text !== undefined) d.textContent = text; return d; }, V = new THREE.Vector3(), MARKS = 24;
export const whose = (team, owner) => (!owner ? '' : owner === team ? 'us' : 'them');
// how far an attack got, in words, and the letters of the sector that is fought for
const far = (r, b) => (!r ? 'nothing' : farOf(r.reach, sectorsIn(b))), letters = (b) => b.flags.map((f, i) => (inPlay(b, f) ? (f.hq ? (f.deck ? 'the ship (HQ)' : 'the base (HQ)') : flagName(b, i)) : '')).filter(Boolean).join(' and ');
export class BattleHud {
  constructor(root, board) {
    this.root = root; this.board = board; this.was = {}; this.top = el('battle'); this.us = el('side us'); this.them = el('side them'); for (const e of [this.us, this.them]) e.append(el('', ''), document.createElement('small')); this.row = el('flags'); this.stage = el('stage'); this.stage.hidden = true; this.top.append(this.us, this.row, this.them, this.stage); this.zone = el('zone'); this.zone.append(el('', ''), el('bar')); this.zone.lastChild.append(document.createElement('i')); this.news = el('news'); this.world = el('marks'); this.gains = el('gains'); this.gains.setAttribute('role', 'status'); root.append(this.world, this.top, this.zone, this.news, this.gains); this.pause = new Break(root); this.pins = []; this.boxes = [];
    this.tags = Array.from({ length: MARKS }, () => { const e = el('tag'); e.hidden = true; e.append(el('v'), el('n', '')); this.world.append(e); return e; }); for (const e of [this.top, this.zone, this.news]) e.hidden = true;
  }
  once(k, v, f) { if (this.was[k] !== v) { this.was[k] = v; f(v); } }
  // the mate he just landed by: marked clearly for a moment
  point(id) { this.pointed = id; this.pointedTill = performance.now() + 3500; }
  // at the point on the screen where (x, y, z) is; false when it is behind
  place(e, x, y, z, camera) { V.set(x, y, z).project(camera); const on = V.z < 1 && Math.abs(V.x) < 1.05 && Math.abs(V.y) < 1.05; if (e.hidden === on) e.hidden = !on; if (on) e.style.transform = `translate3d(${((V.x + 1) / 2 * innerWidth * (this.widthScale ?? 1)).toFixed(1)}px, ${((1 - V.y) / 2 * innerHeight).toFixed(1)}px, 0)`; return on; }
  // b: the battle; team: ours; s: us; others: everyone else as drawn; ground(x, z); squad: ours, as told (shared/squad.js)
  teammates(team, s, others, camera, squad, zoomed, cars = []) {
    let k = 0;
    const mates = new Set(squad?.mates.map((m) => m.id)), look = camera.getWorldDirection(new THREE.Vector3());
    const air = new Set(), ours = [];
    for (const o of others) {
      if (o.team !== team || o.dead) continue;
      const vehicle = o.ride && cars[o.ride - 1];
      if (vehicle && flies(vehicle) && vehicle.hp > 0) {
        if (o.ride !== s.ride) air.add(vehicle);
        continue;
      }
      const x = o.x - camera.position.x, y = o.y + 1.4 - camera.position.y, z = o.z - camera.position.z;
      const d = Math.hypot(x, y, z), c = (x * look.x + y * look.y + z * look.z) / d, mate = mates.has(o.id);
      if (c > 0.4 && (mate ? !(s.ride && o.ride === s.ride) : zoomed || d < 150)) ours.push({ o, d, c, mate });
    }
    const labels = [];
    for (const h of air) {
      if (k >= MARKS) break;
      const e = this.tags[k], d = camera.position.distanceTo(h);
      if (!this.place(e, h.x, h.y + 3.6 + Math.min(d, 650) * 0.012, h.z, camera)) continue;
      const x = V.x * innerWidth * (this.widthScale ?? 1) / 2, y = (1 - V.y) * innerHeight / 2;
      let top = y;
      while (labels.some(p => Math.abs(x - p.x) < 132 && Math.abs(top - p.top) < 26)) top -= 28;
      labels.push({ x, top });
      e.lastChild.style.bottom = 13 + y - top + 'px';
      k++;
      const label = 'ALLY  ·  HELI  ' + Math.round(d) + ' m';
      if (e.className !== 'tag aircraft') e.className = 'tag aircraft';
      if (e.lastChild.textContent !== label) e.lastChild.textContent = label;
      e.style.opacity = 1;
    }
    ours.sort((a, c) => (zoomed ? c.c - a.c : c.mate - a.mate) || a.d - c.d);
    for (const { o, d, c, mate } of ours.slice(0, MARKS - k)) {
      const e = this.tags[k++], down = o.act && o.down, here = o.id === this.pointed && performance.now() < this.pointedTill;
      const name = mate ? (d > 25 && !here ? `${o.name} ${Math.round(d)} m` : o.name) : d < 14 || (c > 0.9985 && d < 120) ? o.name : '';
      if (e.className === 'tag aircraft') e.lastChild.style.bottom = '';
      const height = down || o.prone ? 0.9 : o.crouch ? 1.45 : 1.96;
      if (!this.place(e, o.x, o.y + height + Math.min(d, 400) * (zoomed ? 0.001 : 0.004), o.z, camera)) continue;
      const cls = `tag${mate ? ' mate' : ''}${down ? ' down' : ''}${here ? ' here' : ''}`;
      if (e.className !== cls) e.className = cls;
      if (e.lastChild.textContent !== name) e.lastChild.textContent = name;
      e.style.opacity = zoomed || name || down ? 1 : Math.max(0.35, 1 - d / 170).toFixed(2);
    }
    for (; k < MARKS; k++) if (!this.tags[k].hidden) this.tags[k].hidden = true;
  }
  update(b, team, s, others, camera, ground, dt, squad, zoomed, cars) {
    this.world.hidden = !team;
    if (team) this.teammates(team, s, others, camera, squad, zoomed, cars);
    this.once('on', !!b && !!team, (on) => { this.top.hidden = !on; if (!on) for (const pin of this.pins) pin.hidden = true; this.zone.hidden = true; if (!on) { this.news.hidden = true; this.pause.update(null); } }); if (!b || !team) return; const n = b.flags.length;
    this.push(b, team); const count = (t) => (b.push && b.push.side !== t ? '■'.repeat(sectorsIn(b) + 1 - b.push.sector) + '□'.repeat(b.push.sector - 1) : b.tickets[t]);   // (the defenders have no tickets, but sectors)
    this.once('us', count(team), (v) => { this.us.firstChild.textContent = v; }); this.once('them', count(other(team)), (v) => { this.them.firstChild.textContent = v; }); this.once('names', team, (t) => { this.us.lastChild.textContent = SIDES[t]; this.them.lastChild.textContent = SIDES[other(t)]; });
    while (this.boxes.length < n) { const e = el('flag', ''), p = el('pin'); p.append(el('flag', ''), el('m', '')); this.boxes.push(e); this.row.append(e); this.pins.push(p); this.world.append(p); } let mine = -1; this.once('count', n, () => this.boxes.forEach((e, i) => { e.hidden = i >= n; if (i >= n) this.pins[i].hidden = true; }));
    b.flags.forEach((f, i) => {
      this.once(`name${i}`, flagName(b, i), (v) => { this.boxes[i].textContent = this.pins[i].firstChild.textContent = v; this.boxes[i].style.order = f.hq ? -1 : 0; });   // (the base comes first)
      const on = inPlay(b, f), before = f.hq ? null : b.flags[i - 1] || b.flags.find((q) => q.hq);
      const own = whose(team, f.owner), full = Math.abs(f.hold), look = `flag ${on ? '' : 'shut '}${b.push && before && f.sector !== before.sector ? 'next ' : ''}${own}${full < 100 && (f.owner || full) ? ' move' : ''}${squad?.flag === i ? ' goal' : squad?.ideas >> i & 1 ? ' idea' : ''}`; if (!s.air && inZone(f, s) && s.hp > 0 && on && !b.push?.turn) mine = i; const d = Math.hypot(f.x - s.x, f.z - s.z); this.once(`f${i}`, look, (c) => { this.boxes[i].className = c; this.pins[i].firstChild.className = c; });
      if (!on) this.pins[i].hidden = true; else if (this.place(this.pins[i], f.x, (f.deck ?? ground(f.x, f.z)) + 7.4, f.z, camera)) {
        // V still holds this flag's projection. Leave the crosshair clear.
        if (this.widthScale === 0.5) {
          const close = Math.abs(V.x) * innerWidth / 4 < 39 && Math.abs(V.y) * innerHeight / 2 < 48;
          this.pins[i].classList.toggle('nearAim', close);
        }
        this.once(`d${i}`, d > ZONE ? `${Math.round(d)} m` : '', (t) => { this.pins[i].lastChild.textContent = t; });
      }
    });
    // what we stand in: whose it is, and how far along
    this.once('zone', mine, (i) => { this.zone.hidden = i < 0; }); if (mine >= 0) { const f = b.flags[mine], h = f.hold * (team === 2 ? 1 : -1), here = [s, ...others].filter((o) => !o.dead && !o.air && o.act !== undefined && inZone(f, o)), foes = here.some((o) => o !== s && o.team !== team), text = f.owner === team && h >= 100 ? `You hold ${flagName(b, mine)}` : foes ? `${flagName(b, mine)} is contested` : f.owner === team ? `Securing ${flagName(b, mine)}` : f.owner ? `Clearing ${flagName(b, mine)}` : `Taking ${flagName(b, mine)}`; this.once('zt', text, (t) => { this.zone.firstChild.textContent = t; }); this.once('zh', Math.round(h), (v) => { const i = this.zone.lastChild.firstChild; i.style.width = `${Math.abs(v)}%`; i.className = v >= 0 ? 'us' : 'them'; }); }
    // our own side: a small mark over the head; the name close by or when looked at; a cross for those who need help. Mates in green, with
    this.tickNews(dt); if (b.winner && b.push) this.say(`${b.winner === team ? 'Your side won' : 'Your side lost'}: ${far(b.push.results[team], b)} against ${far(b.push.results[other(team)], b)}. The next battle starts in ${b.left} s`, b.winner === team ? 'us' : 'them', 1.5); else if (b.winner) this.say(b.winner === team ? `${SIDES[team]} won: your side. The next battle starts in ${b.left} s` : `${SIDES[b.winner]} won. Your side lost. The next battle starts in ${b.left} s`, b.winner === team ? 'us' : 'them', 1.5);
  }
  // Breakthrough: which sector and round, what to do there, and the news of it, worked out from what everyone is told
  push(b, team) {
    const P = b.push; this.pause.update(b, team); this.once('stageOn', !!P, (on) => { this.stage.hidden = !on; }); if (!P) { this.pushed = ''; return; }
    const attack = P.side === team, list = letters(b), first = P.results[other(P.side)], key = [P.round, P.sector, team].join(), was = this.pushed;
    this.once('attackRole', attack, on => this.stage.classList.toggle('attacking', on));
    const goal = P.turn ? 'Round over' : P.late ? `Last chance · ${list}` : P.opens ? `${list} can be taken in ${P.opens} s` : `${attack ? 'Take' : 'Hold'} ${list}`;
    const stage = `${attack ? 'ATTACKING' : 'DEFENDING'} · Sector ${P.sector} of ${sectorsIn(b)} · Round ${P.round} of 2 · ${goal}${P.round === 2 && first ? ` · To beat: ${far(first, b)}` : ''}`;
    this.once('stage', stage, t => { this.stage.textContent = t; });
    if (b.winner) return;
    if (key !== was) {
      this.pushed = key; const [round, sector] = (was || '0,0').split(',').map(Number), on = round === P.round && was.endsWith(`,${team}`) && P.sector > sector, taken = b.flags.find((f) => f.hq && f.sector === sector), what = taken ? (taken.deck ? 'The ship' : 'The base') : `Sector ${sector}`;
      if (on) this.tell(attack ? `${what} is ours. Next: take ${list}` : `We lost ${what.replace(/^[TS]/, (l) => l.toLowerCase())}. Fall back and hold ${list}`, attack ? 'us' : 'them'); else this.tell(attack ? `Attack: take ${list}` : `Defend: hold ${list}`, 'us');
    }
    this.once('late', P.late, (v) => { if (v) this.tell(attack ? 'No tickets left: take it now' : 'They are out of tickets: hold on', attack ? 'them' : 'us'); });
    if (P.turn && this.waiting) this.waiting.length = 0; if (P.turn) this.newsFor = Math.min(this.newsFor || 0, 0.01);   // (the panel says it all)
  }
  tickNews(dt) {
    if (this.newsFor > 0 && (this.newsFor -= dt) <= 0) { this.news.hidden = true; const q = this.waiting?.shift(); if (q) this.say(...q, 4); }
  }
  say(text, cls, secs = 3) { this.news.hidden = false; this.newsFor = secs; if (this.news.textContent !== text) this.news.textContent = text; if (this.news.className !== `news ${cls}`) this.news.className = `news ${cls}`; }
  // what we earned, under the tickets. who: a name, or the flag's letter. Someone shot down whose end comes later: his line changes
  earned({ why, who: id, n }, who) {
    const text = { [WHY.DOWN]: 'Down: ', [WHY.KILLED]: 'Killed ', [WHY.HELPED]: 'Helped up ', [WHY.FLAG]: 'Took ', [WHY.HEALED]: 'Healed ', [WHY.SUPPLIED]: 'Ammunition to ', [WHY.REPAIRED]: 'Repaired', [WHY.SENTRY]: 'Sentry gun of ', [WHY.GUN]: 'Destroyed an ', [WHY.DEPOT]: 'Destroyed the fuel for ' }[why]; if (why === WHY.REPAIRED) who = ''; if (!text) return; let e = why === WHY.KILLED && !n && [...this.gains.children].find((q) => q.dataset.down === String(id));
    if (!e) { e = el('gain'); e.append(el('t'), el('p', n ? `+${n}` : '')); this.gains.prepend(e); while (this.gains.children.length > 3) this.gains.lastChild.remove(); } e.firstChild.replaceChildren(text, Object.assign(document.createElement('b'), { textContent: who })); if (why === WHY.DOWN) e.dataset.down = id; else delete e.dataset.down;
    e.classList.toggle('final', why === WHY.KILLED); clearTimeout(e.t); e.t = setTimeout(() => e.remove(), 4500);
  }
  // news that must not push each other off the screen: one after another
  tell(text, cls) { if (this.newsFor > 0) (this.waiting ??= []).push([text, cls]); else this.say(text, cls, 4); }
  flag(e, team, b) { const l = flagName(b, e.flag); if (e.team) this.say(e.team === team ? `We took ${l}` : `They took ${l}`, whose(team, e.team)); else this.say(e.by === team ? `${l} is no longer theirs` : `We are losing ${l}`, whose(team, e.by), 2); }
  // Team columns, human/bot totals and viewport sizing adapted from
  // sittzon/gridline f28df3a public/js/hud.js showScore.
  score(people, team, me, squad, report, battle) {
    const board = this.board, root = board.parentElement;
    const mates = new Set(squad?.mates.map((m) => m.id));
    mates.add(me);
    const all = [...people.values()].filter((p) => p.team).map((p) => {
      const entry = report?.players.get(p.id);
      return { ...p, earned: entry?.earned, bot: entry?.bot, stats: entry?.stats, ...pickTotals(entry?.total) };
    });
    if (battle) {
      const match = root.querySelector('h1');
      root.classList.toggle('match-over', !!battle.winner && !!battle.push);
      root.classList.toggle('won', battle.winner === team);
      match.textContent = battle.winner ? (battle.winner === team ? 'Victory' : 'Defeat') : 'Score';
      for (const t of [team, other(team)]) match.append(el(whose(team, t), SIDES[t] + '  ' + (!battle.push ? battle.tickets[t] : battle.push.results[t] ? far(battle.push.results[t], battle) : battle.push.side === t ? battle.tickets[t] + ' tickets' : 'defends')));

    }
    const sort = root.querySelector('#sortScore'), key = sort.value;
    const signature = JSON.stringify([team, me, this.combined, key, [...mates],
      all.map((p) => [p.id, p.name, p.team, p.kit, p.alive, p.dead, p.score, p.kills, p.falls])]);
    if (signature === this.boardKey && report === this.report) return;
    this.boardKey = signature;
    this.report = report;
    const humans = all.filter((p) => !p.bot).length, bots = all.length - humans;
    const most = Math.max(1, ...[1, 2].map((t) => all.filter((p) => p.team === t).length));
    root.style.setProperty('--rows', most);
    root.querySelector('#population').textContent = report ? `${all.length} players · ${humans} human · ${bots} bots` : '';
    const group = root.querySelector('#groupScore');
    const refresh = () => this.score(people, team, me, squad, report, battle);
    group.textContent = this.combined ? 'Split teams' : 'Combine teams';
    group.onclick = () => { this.combined = !this.combined; refresh(); };
    sort.onchange = refresh;
    const inspect = (id) => {
      this.selected = id;
      const player = all.find((p) => p.id === id);
      const details = root.querySelector('#breakdown');
      details.replaceChildren(el('subject', player ? player.name + ' · ' + SIDES[player.team] : ''));
      details.append(collection(player?.earned));
      for (const [k, row] of Object.entries(player?.stats || {})) {
        const numbers = Object.entries(row).map(([key, n]) => n + ' ' + labels[key].toLowerCase());
        details.append(el('', CLASSES[k].name + ' · ' + classScore(k, row) + ' class points · ' + numbers.join(' · ')));
      }
      if (!player?.stats || !Object.keys(player.stats).length) details.append(el('', 'No contributions yet'));
    };
    const choose = (node, p, key) => {
      node.dataset.player = key;
      node.onclick = () => { if (root.comparePlayer) return root.comparePlayer(p.id); inspect(p.id); root.querySelector('#breakdown').scrollIntoView({ block: 'nearest' }); };
    };
    const focus = document.activeElement?.dataset.player;
    const leaders = CLASSES.map(({ name }, kit) => {
      const p = all.find((q) => q.id === report?.leaders[kit]), row = p?.stats?.[kit];
      const card = document.createElement('button');
      card.className = 'leader ' + (p ? whose(team, p.team) : '') + (mates.has(p?.id) ? ' mate' : '');
      const title = el('', name);
      title.prepend(kitIcon(kit));
      card.append(title, el('winner', p ? p.name + (p.bot ? ' · BOT' : '') : 'Unclaimed'));
      if (row) {
        const key = Object.keys(duties[kit]).sort((a,b) => (row[b] || 0) * duties[kit][b] - (row[a] || 0) * duties[kit][a])[0];
        card.append(el('reason', row[key] + ' · ' + (key === 'repaired' ? 'Repair HP' : labels[key])));
        choose(card, p, 'leader' + kit);
      } else card.disabled = true;
      return card;
    });
    root.querySelector('#leaders').replaceChildren(...leaders);
    all.sort((a,b) => b[key] - a[key] || b.score - a.score || a.id - b.id);
    board.classList.toggle('combined', !!this.combined);
    const cols = (this.combined ? [0] : [team, other(team)]).map((t) => {
      const ps = all.filter((p) => !t || p.team === t);
      const box = el('half ' + (t ? whose(team,t) : ''));
      const header = el('row head');
      header.append(...[t ? SIDES[t] : 'Both teams', 'K', 'D', 'A', 'OBJ', 'SUP', 'Score'].map((v) => el('',v)));
      box.append(header);
      for (const [rank, p] of ps.entries()) {
        const row = document.createElement('button');
        row.className = 'row ' + whose(team,p.team) + (p.id === me ? ' me' : p.alive && !p.dead ? '' : ' gone') + (mates.has(p.id) ? ' mate' : '');
        const who = el('', (rank + 1) + '  ' + p.name + (p.bot ? ' · BOT' : ''));
        who.prepend(kitIcon(p.kit));
        row.setAttribute('aria-label', [p.name, SIDES[p.team], CLASSES[p.kit]?.name, p.kills + ' kills', p.falls + ' deaths', p.assists + ' assists', p.score + ' points'].join(', '));
        if (!t) who.title = SIDES[p.team];
        if (Object.keys(p.earned || {}).length) who.append(collection(p.earned, 2));
        row.append(who, ...[p.kills,p.falls,p.assists,p.objective,p.support,p.score].map((v) => el('',v)));
        choose(row, p, 'row' + p.id);
        box.append(row);
      }
      return box;
    });
    board.replaceChildren(...cols);
    inspect(all.some((p) => p.id === this.selected) ? this.selected : me);
    root.redrawPortraits?.();
    if (focus) root.querySelector('[data-player="' + focus + '"]')?.focus({ preventScroll: true });
  }
}
function pickTotals({ assists = 0, objective = 0, support = 0 } = {}) {
  return { assists, objective, support };
}
