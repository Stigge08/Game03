import { podiumKit } from './podium-kit.js';
import { achievements, career } from '/shared/career.js';
import { medalSvg } from './medals.js';
import { CLASSES } from '/shared/classes.js';
import { SIDES } from '/shared/battle.js';
import { collection } from './awards.js';
import { portrait } from './render/podium.js';

import { roundsOf, roundRow, because } from './rounds.js';
import { node, compare, distinctions, rain } from './report.js';

export function results(client, renderer, assets, map, saved = null, soloTesting = false, guest = null) {
  const board = document.querySelector('#board'), section = document.createElement('section');
  section.id = 'results';
  board.querySelector('.boardTop').after(section);
  const people = new Map([...client.last.players].filter(([,p]) => p.team).map(([id,p]) => [id,{...p}]));
  const report = client.statistics, team = client.team, me = client.id;
  const ranked = [...people.values()].sort((a,b) => b.score-a.score || a.id-b.id);
  const top = ranked.slice(0,3), cards = node('podium',''), cache = new Map();
  // Breakthrough: how both rounds went, over the podium
  const rounds = roundsOf(client.battle);
  if (rounds.length) {
    const box = node('rounds'), why = because(client.battle);
    if (why) box.append(node('why', why));
    box.append(...rounds.map((r) => roundRow(r, client.battle, team)));
    section.append(box);
  }
  section.append(cards);
  const pictures = saved?.pictures || {};
  const data = { version:2, people:[...people], players:[...report.players], leaders:report.leaders, team, me, battle:client.battle, squad:client.squad, pictures };
  const second = saved?.guest ?? guest?.id;
  const duo = second !== me && people.has(second) && report.players.has(second) && report.players.has(me);
  const seats = duo ? [me, second] : null;
  if (duo) data.guest = second;
  function save() {
    if (soloTesting) return;
    const payload = JSON.stringify(data);
    for (const key of duo ? ['game03.lastReport','game03.guest.lastReport'] : ['game03.lastReport']) {
      try { localStorage.setItem(key,payload); }
      catch {
        try { localStorage.setItem(key,JSON.stringify({...data,pictures:{}})); } catch { /* storage disabled */ }
      }
    }
  }
  const personal = node('personal');
  const mine = report.players.get(me);
  const squadIds = new Set([me, ...(client.squad?.mates || []).map((p) => p.id)]);
  const jump = document.createElement('button');
  jump.textContent = 'Full scoreboard ↓';
  jump.className = 'jumpBoard';
  jump.hidden = !saved;
  jump.onclick = () => board.querySelector('.halves').scrollIntoView({block:'start'});
  board.querySelector('.boardTools').append(jump);
  const choose = (id) => {
    compare(personal,ranked,report,focus,id,seats);
    personal.scrollIntoView({block:'center'});
  };
  board.comparePlayer = choose;
  let focus = me;
  const tabs = node('seatReports');
  if (duo) {
    for (const id of seats) {
      const button = document.createElement('button');
      button.textContent = (id === me ? 'P1 · ' : 'P2 · ') + people.get(id).name;
      button.onclick = () => select(id);
      tabs.append(button);
    }
  }
  const honours = distinctions(ranked,report,choose,squadIds);
  board.querySelector('#leaders').after(personal,honours);
  const progress = node('roundProgress');
  progress.setAttribute('role', 'status');
  if (duo) personal.before(tabs);
  personal.after(progress);
  function select(id) {
    focus = id;
    const other = duo ? (id === me ? second : me) : me;
    compare(personal,ranked,report,focus,other,seats);
    [...tabs.children].forEach((button,i) => button.setAttribute('aria-pressed',String(seats[i] === id)));
    progress.replaceChildren();
    progress.classList.remove('promotion');
    showProgress(id === me ? data.progress : data.guestProgress);
  }
  function showProgress(result) {
    if (!result) return;
    progress.append(node('xp', result.text));
    if (!saved && result.promoted) progress.classList.add('promotion');
    for (const goal of achievements) {
      if (!result.unlocked?.includes(goal.id)) continue;
      const badge = node('roundMedal', 'Unlocked · ' + goal.name);
      badge.insertAdjacentHTML('afterbegin', medalSvg(goal.art, 32, goal.id));
      progress.append(badge);
    }
  }
  if (saved) {
    data.progress = saved.progress;
    data.guestProgress = saved.guestProgress;
  } else if (soloTesting) data.progress = { text: 'Solo testing · Career progress is off' };
  select(duo && saved?.focusGuest ? second : me);
  if (!saved && !soloTesting) for (const id of seats || [me]) {
    loadProgress(id === me ? 'game03.player' : 'game03.guest.player').then(result => {
      if (!result || !progress.isConnected) return;
      data[id === me ? 'progress' : 'guestProgress'] = result;
      if (id === focus) showProgress(result);
      save();
    }).catch(() => {});
  } // The scoreboard remains available if career storage is offline.
  const layer = !saved && rain(mine?.earned,mine?.unlocks);
  if (!saved) {
    save();
    board.classList.add('revealing');
    board.querySelector('.halves').inert = true;
  }
  const reveal = () => {
    jump.hidden = false;
    board.classList.remove('revealing');
    board.querySelector('.halves').inert = false;
  };
  const timer = saved ? null : setTimeout(reveal,4000);
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const live = [];
  let nextFrame = 0, turn = 0;
  const picture = (card, p, kit, place = 0) => {
    const key = place && (!saved || saved.version >= 2) ? 'player-' + p.id : p.team + '-' + kit;
    if (card.querySelector('canvas')) return;
    if (saved) {
      if (pictures[key]) {
        const image = new Image();
        image.onload = () => canvas.getContext('2d').drawImage(image,0,0);
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 320;
        card.prepend(canvas);
        image.src = pictures[key];
      }
      return;
    }
    let canvas;
    if (place) {
      const actor = portrait(renderer,assets,map,p.team,podiumKit(p),place);
      canvas = actor.canvas;
      if (motion.matches) actor.dispose();
      else live.push(actor);
    } else {
      if (!cache.has(key)) {
        const still = portrait(renderer,assets,map,p.team,{kit});
        cache.set(key,still.canvas);
        still.dispose();
      }
      canvas = document.createElement('canvas');
      canvas.width = canvas.height = 320;
      canvas.getContext('2d').drawImage(cache.get(key),0,0);
    }
    card.prepend(canvas);
    pictures[key] ||= canvas.toDataURL('image/webp',.8);
  };
  const jobs = [];
  for (const [i,p] of top.entries()) {
    const entry = report.players.get(p.id);
    const best = saved?.version === 1 && Object.entries(entry?.stats || {}).sort(([,a],[,b]) => (b.score||0)-(a.score||0))[0];
    const kit = best ? Number(best[0]) : p.kit;
    const loadout = saved?.version === 1 ? '' : ' · ' + podiumKit(p).label;
    const card = node(squadIds.has(p.id) ? 'place mate' : 'place');
    card.append(node('placing', ['1st' + (p.score ? ' · MVP' : ''), '2nd', '3rd'][i]), node('handle',p.name),
      node('role',CLASSES[kit].name + ' · ' + SIDES[p.team] + loadout), node('points',p.score + ' pts'),
      node('numbers',p.kills + ' K   ' + p.falls + ' D   ' + (entry?.total.assists || 0) + ' A'), collection(entry?.earned,4));
    for (const index of entry?.unlocks || []) {
      const goal = achievements[index];
      if (!goal) continue;
      const badge = node('podiumMedal', goal.name);
      badge.title = goal.description;
      badge.insertAdjacentHTML('afterbegin', medalSvg(goal.art,20,'podium-'+p.id+'-'+goal.id));
      card.append(badge);
    }
    card.setAttribute('role','button');
    card.tabIndex = 0;
    card.onclick = () => choose(p.id);
    card.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(p.id); } };
    cards.append(card);
    jobs.push(() => picture(card,p,kit,i+1));
  }
  board.scrollTop = 0;
  let queued = false, stored = false;
  return { people, report, team, me, squad: client.squad, battle: client.battle, update() {
    if (!queued) {
      queued = true;
      board.querySelectorAll('.leader').forEach((card,kit) => {
        const p = people.get(report.leaders[kit]);
        if (p) jobs.push(() => picture(card,p,kit));
      });
    }
    if (saved) while (jobs.length) jobs.shift()();
    else jobs.shift()?.();
    if (!jobs.length && !saved && !stored) { save(); stored = true; }
    // Stagger the three rigs. Never wait for a GPU readback in the animation loop.
    const now = performance.now();
    if (live.length && stored && !motion.matches && !document.hidden && now >= nextFrame) {
      const interval = 1000 / (innerWidth < 740 ? 24 : 48);
      nextFrame = Math.max(now,nextFrame + interval);
      const actor = live[turn++ % live.length];
      if (actor.canvas.getBoundingClientRect().bottom > 0) actor.draw(now);
    }
    if (!jobs.length) board.querySelectorAll('.leader:not(:disabled):not(:has(canvas))').forEach((card) => {
      const kit = Number(card.dataset.player.slice(6)), p = people.get(report.leaders[kit]);
      if (p) picture(card,p,kit);
    });
  }, close() {
    for (const actor of live) actor.dispose();
    clearTimeout(timer);
    reveal();
    board.comparePlayer = null;
    if (layer) layer.remove();
    tabs.remove();
    progress.remove();
    personal.remove();
    honours.remove();
    jump.remove();
    section.remove();
    board.querySelectorAll('.leader canvas').forEach((c) => c.remove());
  }};
}

async function loadProgress(storageKey) {
  const key = localStorage.getItem(storageKey);
  if (!key) return;
  const response = await fetch('/api/profile', { headers: { Authorization: 'Bearer ' + key } });
  if (!response.ok) return;
  const profile = await response.json();
  if (!profile.currentResult) return;
  const match = profile.history[0];
  if (match.test) return { text: 'Test round · Saved to history only' };
  const rank = career(profile);
  const title = match.promoted ? 'Promoted to level ' : 'Level ';
  return { promoted:match.promoted, text: '+' + match.xp + ' XP · ' + title + rank.level + ' · ' + rank.rank, unlocked: match.unlocked };
}
