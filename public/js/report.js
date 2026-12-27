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

export function compare(root, ranked, report, me, selected) {
  const rows = [me, selected].filter((id,i) => (!i || id !== me) && report.players.has(id))
    .map((id) => {
      const index = ranked.findIndex((p) => p.id === id), p = ranked[index];
      const entry = report.players.get(id);
      return { p, rank:index+1, values:total(p,entry), earned:entry.earned };
    });
  const keys = [...Object.keys(caption), ...Object.keys(labels).filter((k) => !(k in caption) && rows.some((r) => r.values[k]))];
  root.replaceChildren();
  rows.forEach(({p,rank,values,earned}, i) => {
    const title = (p.id === me ? 'Your report · ' : 'Compared with · ') + p.name + ' · #' + rank;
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

export function rain(earned) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const layer = node('awardRain');
  layer.setAttribute('aria-hidden','true');
  let i = 0;
  for (const [id,n] of Object.entries(earned || {})) {
    for (let k=0;k<n && i<32;k++,i++) {
      const bar = ribbonBar(id,1);
      bar.style.left = (5 + (i*37+21)%88) + '%';
      bar.style.animationDelay = (i%12)*.12 + 's';
      bar.style.setProperty('--tilt', (i%2 ? 28 : -32) + 'deg');
      layer.append(bar);
    }
  }
  if (i) {
    document.body.append(layer);
    setTimeout(() => layer.remove(),4000);
  }
  return layer;
}
