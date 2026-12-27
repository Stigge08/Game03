// The battle on the screen: tickets and flags at the top, the letters over the flags and the marks over one's own side
// out in the world, what is being taken, and the score. "Us" is always blue and "them" always red, whichever side we are.
import * as THREE from 'three';
import { kitIcon } from './kits.js';
import { SIDES, WHY, ZONE, inZone, letter, other } from '/shared/battle.js';

const el = (cls, text) => { const d = document.createElement('div'); d.className = cls; if (text !== undefined) d.textContent = text; return d; }, V = new THREE.Vector3(), MARKS = 24;
export const whose = (team, owner) => (!owner ? '' : owner === team ? 'us' : 'them');
export class BattleHud {
  constructor(root, board) {
    this.root = root; this.board = board; this.was = {}; this.top = el('battle'); this.us = el('side us'); this.them = el('side them'); for (const e of [this.us, this.them]) e.append(el('', ''), document.createElement('small')); this.row = el('flags'); this.top.append(this.us, this.row, this.them); this.zone = el('zone'); this.zone.append(el('', ''), el('bar')); this.zone.lastChild.append(document.createElement('i')); this.news = el('news'); this.world = el('marks'); this.gains = el('gains'); this.gains.setAttribute('role', 'status'); root.append(this.world, this.top, this.zone, this.news, this.gains); this.pins = []; this.boxes = [];
    this.tags = Array.from({ length: MARKS }, () => { const e = el('tag'); e.hidden = true; e.append(el('v'), el('n', '')); this.world.append(e); return e; }); for (const e of [this.top, this.zone, this.news]) e.hidden = true;
  }
  once(k, v, f) { if (this.was[k] !== v) { this.was[k] = v; f(v); } }
  // the mate he just landed by: marked clearly for a moment
  point(id) { this.pointed = id; this.pointedTill = performance.now() + 3500; }
  // at the point on the screen where (x, y, z) is; false when it is behind
  place(e, x, y, z, camera) { V.set(x, y, z).project(camera); const on = V.z < 1 && Math.abs(V.x) < 1.05 && Math.abs(V.y) < 1.05; if (e.hidden === on) e.hidden = !on; if (on) e.style.transform = `translate3d(${((V.x + 1) / 2 * innerWidth).toFixed(1)}px, ${((1 - V.y) / 2 * innerHeight).toFixed(1)}px, 0)`; return on; }
  // b: the battle; team: ours; s: us; others: everyone else as drawn; ground(x, z); squad: ours, as told (shared/squad.js)
  update(b, team, s, others, camera, ground, dt, squad) {
    this.once('on', !!b && !!team, (on) => { this.top.hidden = this.world.hidden = !on; this.zone.hidden = true; if (!on) this.news.hidden = true; }); if (!b || !team) return; const n = b.flags.length;
    this.once('us', b.tickets[team], (v) => { this.us.firstChild.textContent = v; }); this.once('them', b.tickets[other(team)], (v) => { this.them.firstChild.textContent = v; }); this.once('names', team, (t) => { this.us.lastChild.textContent = SIDES[t]; this.them.lastChild.textContent = SIDES[other(t)]; });
    while (this.boxes.length < n) { const i = this.boxes.length, e = el('flag', letter(i)), p = el('pin'); p.append(el('flag', letter(i)), el('m', '')); this.boxes.push(e); this.row.append(e); this.pins.push(p); this.world.append(p); } let mine = -1;
    b.flags.forEach((f, i) => {
      const own = whose(team, f.owner), full = Math.abs(f.hold), look = `flag ${own}${full < 100 && (f.owner || full) ? ' move' : ''}${squad?.flag === i ? ' goal' : squad?.ideas >> i & 1 ? ' idea' : ''}`; if (!s.air && inZone(f, s) && s.hp > 0) mine = i; const d = Math.hypot(f.x - s.x, f.z - s.z); this.once(`f${i}`, look, (c) => { this.boxes[i].className = c; this.pins[i].firstChild.className = c; });
      if (this.place(this.pins[i], f.x, ground(f.x, f.z) + 7.4, f.z, camera)) this.once(`d${i}`, d > ZONE ? `${Math.round(d)} m` : '', (t) => { this.pins[i].lastChild.textContent = t; });
    });
    // what we stand in: whose it is, and how far along
    this.once('zone', mine, (i) => { this.zone.hidden = i < 0; }); if (mine >= 0) { const f = b.flags[mine], h = f.hold * (team === 2 ? 1 : -1), here = [s, ...others].filter((o) => !o.dead && !o.air && o.act !== undefined && inZone(f, o)), foes = here.some((o) => o !== s && o.team !== team), text = f.owner === team && h >= 100 ? `You hold ${letter(mine)}` : foes ? `${letter(mine)} is contested` : f.owner === team ? `Securing ${letter(mine)}` : f.owner ? `Clearing ${letter(mine)}` : `Taking ${letter(mine)}`; this.once('zt', text, (t) => { this.zone.firstChild.textContent = t; }); this.once('zh', Math.round(h), (v) => { const i = this.zone.lastChild.firstChild; i.style.width = `${Math.abs(v)}%`; i.className = v >= 0 ? 'us' : 'them'; }); }
    // our own side: a small mark over the head; the name close by or when looked at; a cross for those who need help. Mates in green, with
    // their names, however far off (a mark is never hidden by hills)
    let k = 0; const mates = new Set(squad?.mates.map((m) => m.id)), look = camera.getWorldDirection(new THREE.Vector3()), ours = others.filter((o) => o.team === team && !o.dead).map((o) => { const x = o.x - camera.position.x, y = o.y + 1.4 - camera.position.y, z = o.z - camera.position.z, d = Math.hypot(x, y, z); return { o, d, c: (x * look.x + y * look.y + z * look.z) / d, mate: mates.has(o.id) }; }).filter((q) => (q.mate ? !(s.ride && q.o.ride === s.ride) : q.d < 150) && q.c > 0.4).sort((a, c) => c.mate - a.mate || a.d - c.d);
    for (const { o, d, c, mate } of ours.slice(0, MARKS)) { const e = this.tags[k++], down = o.act && o.down, here = o.id === this.pointed && performance.now() < this.pointedTill, name = mate ? (d > 25 && !here ? `${o.name} ${Math.round(d)} m` : o.name) : d < 14 || (c > 0.9985 && d < 120) ? o.name : ''; if (!this.place(e, o.x, o.y + (down ? 0.9 : o.prone ? 0.9 : o.crouch ? 1.45 : 1.96) + Math.min(d, 400) * 0.004, o.z, camera)) continue; const cls = `tag${mate ? ' mate' : ''}${down ? ' down' : ''}${here ? ' here' : ''}`; if (e.className !== cls) e.className = cls; if (e.lastChild.textContent !== name) e.lastChild.textContent = name; e.style.opacity = name || down ? 1 : Math.max(0.35, 1 - d / 170).toFixed(2); }
    for (; k < MARKS; k++) if (!this.tags[k].hidden) this.tags[k].hidden = true;
    if (this.newsFor > 0 && (this.newsFor -= dt) <= 0) { this.news.hidden = true; const q = this.waiting?.shift(); if (q) this.say(...q, 4); } if (b.winner) this.say(b.winner === team ? `${SIDES[team]} won: your side. The next battle starts in ${b.left} s` : `${SIDES[b.winner]} won. Your side lost. The next battle starts in ${b.left} s`, b.winner === team ? 'us' : 'them', 1.5);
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
  flag(e, team) { const l = letter(e.flag); if (e.team) this.say(e.team === team ? `We took ${l}` : `They took ${l}`, whose(team, e.team)); else this.say(e.by === team ? `${l} is no longer theirs` : `We are losing ${l}`, whose(team, e.by), 2); }
  // everyone, by side and score. people: from the last snapshot
  score(people, team, me, squad) {
    const mates = new Set(squad?.mates.map((m) => m.id));
    this.board.replaceChildren(...[team, other(team)].map((t) => { const box = el(`half ${t === team ? 'us' : 'them'}`), list = [...people.values()].filter((p) => p.team === t).sort((a, c) => c.score - a.score || a.id - c.id), row = (cls, cells, kit) => { const r = el(`row ${cls}`); r.append(...cells.map((c) => el('', c))); if (kit !== undefined) r.firstChild.prepend(kitIcon(kit)); return r; }; box.append(row('head', [`${SIDES[t]}, ${t === team ? 'your side' : 'the enemy'}`, 'Down', 'Died', 'Score']), ...list.map((p) => row(`${p.id === me ? 'me' : p.alive && !p.dead ? '' : 'gone'}${mates.has(p.id) ? ' mate' : ''}`, [p.name, p.kills, p.falls, p.score], p.kit))); return box; }));
  }
}
