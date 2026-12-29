import { achievements } from '/shared/career.js';
import { medalSvg } from './medals.js';
import { labels } from '/shared/statistics.js';
import { ribbons, teamwork } from '/shared/awards.js';
import { squadName } from '/shared/squad.js';
import { collection, ribbonBar } from './awards.js';

export const node = (cls, text = '') => {
  const e = document.createElement('div');
  e.className = cls;
  e.textContent = text;
  return e;
};
const caption = { kills:'Kills', deaths:'Deaths', assists:'Assists', objective:'Objective', support:'Support', score:'Score', awards:'Ribbons' };
const total = (p, entry) => ({
  ...entry.total, kills:p.kills, deaths:p.falls, assists:entry.total.assists || 0,
  objective:entry.total.objective || 0, support:entry.total.support || 0, score:p.score,
  awards:Object.values(entry.earned).reduce((s,n) => s+n,0)
});

export function compare(root, ranked, report, me, selected, seats = null) {
  const rows = [me, selected].filter((id,i) => (!i || id !== me) && report.players.has(id))
    .map((id) => {
      const index = ranked.findIndex((p) => p.id === id), p = ranked[index];
      const entry = report.players.get(id);
      return { p, rank:index+1, values:total(p,entry), earned:entry.earned };
    });
  const keys = [...Object.keys(caption), ...Object.keys(labels).filter((k) => !(k in caption) && rows.some((r) => r.values[k]))];
  root.replaceChildren();
  rows.forEach(({p,rank,values,earned}, i) => {
    const title = (seats?.includes(p.id) ? 'P' + (seats.indexOf(p.id) + 1) + ' report · ' : p.id === me ? 'Your report · ' : 'Compared with · ') + p.name + ' · #' + rank;
    const card = node('recap',title), grid = node('metrics');
    const other = rows[1-i];
    for (const k of keys) {
      const value = values[k] || 0, diff = other ? (value - (other.values[k] || 0)) * (k === 'deaths' ? -1 : 1) : 0;
      const item = node(diff > 0 ? 'better' : diff < 0 ? 'worse' : '', caption[k] || labels[k]);
      item.append(node('metricValue', (diff > 0 ? '▲ ' : diff < 0 ? '▼ ' : '') + value));
      grid.append(item);
    }
    card.append(grid, collection(earned));
    root.append(card);
  });
}

export function distinctions(ranked, report, choose, squadIds) {
  const wrap = node('honours');
  const has = (key) => {
    const id = ribbons.find((r) => r.key === key).id;
    return ranked.filter((p) => report.players.get(p.id)?.earned[id]);
  };
  const [best] = has('teamPlayer'), squad = has('bestSquad');
  const tile = (title, names, desc) => {
    const item = node('honour',title);
    const line = node('honourNames');
    for (const p of names) {
      const button = document.createElement('button');
      button.textContent = p.name;
      if (squadIds.has(p.id)) button.className = 'mate';
      button.onclick = () => choose(p.id);
      line.append(button);
    }
    item.append(line, node('reason',names.length ? desc : 'Unclaimed'));
    wrap.append(item);
  };
  tile('Best team player',best ? [best] : [],best && teamwork(report.players.get(best.id).stats) + ' teamwork points');
  const first = squad[0];
  tile('Best squad',squad,first && squadName(first.team, report.players.get(first.id).squad) + ' · ' + squad.reduce((s,p) => s+p.score,0) + ' pts');
  return wrap;
}

export function rain(earned, unlocked = []) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const layer = node('awardRain');
  layer.setAttribute('aria-hidden','true');
  function drop(item) {
    const i = layer.childElementCount;
    // Leave the central MVP and report clear. Alternate each wave between the flanks.
    const inset = 2 + (i*13)%26;
    item.style[i%2 ? 'right' : 'left'] = inset + '%';
    item.style.animationDelay = (i%10)*.105 + 's';
    item.style.animationDuration = (2.1+(i%5)*.14) + 's';
    item.style.setProperty('--tilt', (i%2 ? 32 : -32) + 'deg');
    item.style.setProperty('--drift', (i%2 ? -3 : 3) + 'vw');
    layer.append(item);
  }
  for (const index of unlocked.slice(0,8)) {
    const goal = achievements[index];
    if (!goal) continue;
    const medal = node('fallingMedal');
    medal.innerHTML = medalSvg(goal.art,32,'rain-'+goal.id);
    drop(medal);
  }
  const bars = Object.entries(earned || {});
  // Show different ribbons before repeats, even in a very high-scoring round.
  for (let n=0; n<32 && layer.childElementCount<32; n++) {
    const before = layer.childElementCount;
    for (const [id,count] of bars) {
      if (count>n && layer.childElementCount<32) drop(ribbonBar(id,1));
    }
    if (before===layer.childElementCount) break;
  }
  if (!layer.childElementCount) return;
  document.body.append(layer);
  setTimeout(() => layer.remove(),4000);
  return layer;
}
