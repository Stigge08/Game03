import { CHARGES } from '/shared/charges.js';
import { CALLS } from '/shared/strike.js';
import { career } from '/shared/career.js';
import { CLASSES } from '/shared/classes.js';
import { GUNS } from '/shared/weapons.js';
import { ribbons } from '/shared/awards.js';
import { labels } from '/shared/statistics.js';
import { MODES, REACH } from '/shared/battle.js';
import { clock, farOf } from './rounds.js';
import { TICK_RATE } from '/shared/sim.js';
import { medalSvg, serviceRibbon } from './medals.js';

const date = at => at ? new Date(at).toLocaleDateString() : '—';
const number = n => (n || 0).toLocaleString(undefined, { maximumFractionDigits: 1 });
const percent = (n,d) => d ? number(100*n/d) + '%' : '—';
const duration = s => s ? [Math.floor(s/3600), Math.floor(s/60)%60, Math.floor(s)%60].map(n=>String(n).padStart(2,'0')).join(':') : '—';
const kd = p => ((p.kills || 0)/Math.max(1,p.deaths || 0)).toFixed(2);
const vehicles = ['Car','Attack helicopter','Tank','Transport helicopter'];
const titles = { ...labels, uses:'Uses', matches:'Matches', wins:'Wins', shots:'Shots fired', hits:'Enemy hits',
  orders:'Squad orders completed', repairs:'Vehicles repaired', bestClass:'Best in Class', mvp:'MVP awards',
  longest:'Longest kill (m)', streak:'Kill streak', ribbons:'Ribbons earned', seconds:'Time deployed' };
const tabs = ['Overview','Achievements','Ribbons','Statistics','Records','Leaderboard'];
const categories = ['All','Combat','Objectives','Teamwork',...CLASSES.map(c=>c.name),'Vehicles','Special','Completed','In progress'];

function add(root, tag, text = '', cls = '') {
  const el = document.createElement(tag);
  el.textContent = text;
  if (cls) el.className = cls;
  root.append(el);
  return el;
}
function button(root, text, click) {
  const el = add(root,'button',text);
  el.type = 'button';
  el.onclick = click;
  return el;
}
function select(root, label, options, change) {
  const field = add(root,'label',label + ' ', 'serviceFilter');
  const menu = add(field,'select');
  for (const option of options) add(menu,'option',option);
  menu.onchange = () => change(menu.value);
}
function meter(root, value, max, label) {
  const bar = add(root,'progress');
  bar.max = max;
  bar.value = value;
  bar.setAttribute('aria-label', label);
}
function facts(root, pairs) {
  const grid = add(root,'dl','','serviceFacts');
  for (const [label,value] of pairs) {
    const cell = add(grid,'div');
    add(cell,'dt',label);
    add(cell,'dd',typeof value === 'number' ? number(value) : value);
  }
}
function medal(root, g, size = 48) {
  add(root,'span').innerHTML = medalSvg(g.art,size,g.id);
}
async function request(path, storageKey) {
  const key = localStorage.getItem(storageKey);
  const res = await fetch('/api/' + path,{ headers:key ? { Authorization:'Bearer ' + key } : {} });
  if (!res.ok) throw Error(path);
  return res.json();
}
export async function showProfile(root, guest = false) {
  const storageKey = guest ? 'game03.guest.player' : 'game03.player';
  root.textContent = 'Loading service record…';
  let p;
  try {
    p = localStorage.getItem(storageKey) ? await request('profile', storageKey) : {};
  } catch {
    root.textContent = 'Career data is temporarily unavailable.';
    return;
  }
  p = { matches:0, wins:0, totals:{}, ribbons:{}, classes:{}, records:{}, history:[], ...p };
  const rank = career(p);
  root.replaceChildren();
  if (localStorage.getItem('game03.guest.player')) {
    const seats = add(root,'nav','','serviceTabs');
    seats.setAttribute('aria-label','Local player');
    for (const [i,label] of ['P1 · Host','P2 · Guest'].entries()) {
      button(seats,label,()=>showProfile(root,!!i)).setAttribute('aria-pressed',String(guest === !!i));
    }
  }
  const head = add(root,'div','','serviceHead');
  const insignia = add(head,'div','','rankBadge');
  add(insignia,'strong',rank.level);
  const identity = add(head,'div');
  add(identity,'h2',guest ? p.name || 'Guest' : localStorage.getItem('game03.name') || p.name || 'Soldier');
  add(identity,'small',rank.rank);
  const level = add(head,'div','','serviceLevel');
  const maxed = rank.level === 250;
  add(level,'small','Level ' + rank.level + ' · ' + (maxed ? 'Maximum' : percent(rank.xp-rank.from,rank.to-rank.from)));
  meter(level,maxed ? 1 : rank.into,1,'Level progress');
  if (!maxed) add(level,'span',number(rank.to-rank.xp) + ' XP to level ' + (rank.level+1));
  facts(root,[['Total XP',rank.xp],['Score',p.totals.score || 0],['Matches',p.matches],['Wins',p.wins],
    ['Losses',p.matches-p.wins],['Win rate',percent(p.wins,p.matches)]]);
  const nav = add(root,'nav','','serviceTabs'), panel = add(root,'section');
  nav.setAttribute('aria-label','Service record');
  const views = [overview,gallery,collection,statistics,records,leaderboard];
  function open(i) {
    [...nav.children].forEach((el,j)=>el.setAttribute('aria-pressed',String(i===j)));
    panel.replaceChildren();
    views[i](add(panel,'div'),p,rank,storageKey);
  }
  tabs.forEach((name,i)=>button(nav,name,()=>open(i)));
  open(0);
}

function overview(root,p,rank,storageKey) {
  const favourite = Object.entries(p.classes).filter(([,s])=>s.ticks).sort((a,b)=>b[1].ticks-a[1].ticks)[0];
  facts(root,[['Time played',duration(p.totals.seconds)],['Favourite class',favourite ? CLASSES[favourite[0]].name : '—'],
    ['Ribbons',Object.values(p.ribbons).reduce((a,b)=>a+b,0)]]);
  const n = rank.earned.length, total = rank.goals.length;
  add(root,'h3','Achievements · ' + n + ' / ' + total + ' unlocked · ' + percent(n,total));
  meter(root,n,total,'Overall achievement progress');
  add(root,'h3','Recently earned');
  const recent = rank.goals.filter(g=>g.date).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,5);
  const shelf = add(root,'div','','serviceShelf');
  for (const g of recent) {
    const award = add(shelf,'div');
    medal(award,g,58);
    add(award,'strong',g.name);
    add(award,'div',date(g.date));
  }
  if (!recent.length) add(root,'p','New medals will appear here after a regular match.');
  add(root,'h3','Close to unlocking');
  const next = new Map();
  for (const g of rank.goals) if (!g.earned && !next.has(g.art)) next.set(g.art,g);
  const near = [...next.values()].sort((a,b)=>b.value/b.target-a.value/a.target).slice(0,3);
  if (!near.length) add(root,'p','All achievements unlocked.');
  for (const g of near) {
    const line = add(root,'div','','serviceNear');
    const title = add(line,'div');
    add(title,'strong',g.name);
    add(title,'div',g.description,'nearText');
    meter(line,g.value,g.target,g.description);
    add(line,'span',number(g.value) + ' / ' + number(g.target));
    line.title = g.description;
  }
  add(root,'h3','Latest match report');
  const guest = storageKey === 'game03.guest.player';
  if (guest && localStorage.getItem('game03.guest.lastReport')) {
    button(root,'Open last match report',()=>location.assign('/play.html?report&guest'));
  } else if (!guest && localStorage.getItem('game03.lastReport')) button(root,'Open last match report').dataset.action = 'report';
  if (!p.history.length) add(root,'p','No matches saved yet.');
  for (const [i,m] of p.history.entries()) {
    if (i===1) add(root,'h3','Earlier matches');
    const row = add(root,'details');
    row.open = i === 0;
    add(row,'summary',[date(m.at),m.map,...(m.mode ? [MODES[m.mode]] : []),m.test ? 'Test round' : m.winner===m.team ? 'Victory' : 'Defeat',
      m.rounds?.[0] && m.rounds[1] ? m.rounds.map(r=>(r.reach/REACH*m.sectors).toFixed(1)).join('–')+' sectors' : m.tickets.join('–'),number(m.totals.score)+' pts'].join(' · '));
    if (m.rounds) m.rounds.forEach((r,k)=>{ if (r) add(row,'p',(k+1===m.team ? 'Your attack' : 'Their attack')+': '+farOf(r.reach,m.sectors)+' · '+clock(r.secs)+' · '+r.tickets+' tickets left'); });
    if (m.test) add(row,'p','Test rounds are saved to history only.');
    else if (m.xp != null) add(row,'p',m.xp+' XP'+(m.promoted ? ' · Reached level '+m.level : ''));
    for (const g of rank.goals) if (m.unlocked?.includes(g.id)) add(row,'p','Unlocked · '+g.name);
    add(row,'p',Object.entries(m.totals).filter(([k,v])=>titles[k] && v).map(([k,v])=>titles[k]+' '+(k==='seconds'?duration(v):number(v))).join(' · '));
    for (const [id,n] of Object.entries(m.ribbons)) add(row,'span',ribbons[id].name+' ×'+n+'  ');
  }
}
function gallery(root,p,rank) {
  add(root,'p','Earn 100 XP per tier, 200 XP per win and one XP per score point. Test rounds are excluded.');
  select(root,'Filter',categories,draw);
  const count = add(root,'h3'), grid = add(root,'div','','medalGrid');
  function draw(filter) {
    grid.replaceChildren();
    const list = rank.goals.filter(g=>filter==='All' || g.groups.includes(filter) ||
      (filter==='Completed' && g.earned) || (filter==='In progress' && !g.earned));
    count.textContent = list.filter(g=>g.earned).length+' / '+list.length+' unlocked';
    if (!list.length) add(grid,'p','No achievements in this filter yet.');
    for (const g of list) {
      const card = add(grid,'article','',g.earned?'unlocked':'locked');
      medal(card,g);
      const body = add(card,'div');
      add(body,'strong',g.name);
      add(body,'div',g.description);
      meter(body,g.value,g.target,g.name);
      add(body,'small',(g.earned ? (g.date ? 'Unlocked '+date(g.date) : 'Unlocked · date unknown') : 'Locked')+' · 100 XP');
      add(body,'div',number(g.value)+' / '+number(g.target));
    }
  }
  draw('All');
}

function collection(root,p) {
  add(root,'h3','Service ribbons · '+Object.keys(p.ribbons).length+' / '+ribbons.length);
  const detail = add(root,'div','','ribbonDetail'), grid = add(root,'div','','ribbonGrid');
  function choose(r) {
    detail.replaceChildren();
    [...grid.children].forEach((el,i)=>el.setAttribute('aria-pressed',String(i===r.id)));
    add(detail,'span').innerHTML = serviceRibbon(r.id,216,54);
    add(detail,'h3',r.name);
    add(detail,'p',r.desc+' · Repeatable during a match');
    const info = p.ribbonInfo?.[r.id];
    facts(detail,[['Lifetime',p.ribbons[r.id] || 0],['First recorded',date(info?.first)],
      ['Most recent',date(info?.last)],['Best in one match',info?.best ?? '—']]);
  }
  for (const r of ribbons) {
    const item = button(grid,'',()=>{
      choose(r);
      if (detail.getBoundingClientRect().top < 0) detail.scrollIntoView({block:'start'});
    });
    item.title = r.desc;
    item.innerHTML = serviceRibbon(r.id,112,30);
    add(item,'span',r.name+' ×'+(p.ribbons[r.id] || 0));
  }
  choose(ribbons.find(r=>p.ribbons[r.id]) || ribbons[0]);
}
function statistics(root,p) {
  const t = p.totals;
  function group(name,keys,extra) {
    add(root,'h3',name);
    facts(root,[...keys.map(k=>[titles[k],t[k] || 0]),...extra]);
  }
  group('General',['mvp','bestClass'],[['Time played',duration(t.seconds)],
    ['Score / min',t.seconds ? number(t.timedScore*60/t.seconds) : '—']]);
  group('Combat',['kills','deaths','assists','heads','helmets','damage','vehicles','equipment'],[
    ['K/D',kd(t)],['Accuracy',percent(t.hits||0,t.shots)],['Longest kill (m)',p.records.longest?.value ?? '—'],
    ['Kill streak',p.records.streak?.value ?? '—']]);
  group('Teamwork',['revives','healed','supplies','repairs','repaired','pieces','spots','orders','captures','support','objective'],[]);
  add(root,'p','Accuracy counts direct hits on enemy soldiers with non-explosive rounds. Repairs count each vehicle once per match. Time counts while deployed.');
  add(root,'h3','Breakdown');
  select(root,'Group by',['Class','Weapon','Vehicle','Map'],draw);
  const list = add(root,'div');
  function draw(key) {
    list.replaceChildren();
    const rows = {
      Class:CLASSES.map((c,i)=>[c.name,p.classes[i]]),
      Weapon:[
        ...GUNS.map((g,i)=>g && [g.name+(i===15?' (mounted)':''),p.weapons?.[i]]).filter(Boolean),
        ['Grenade',p.weapons?.grenade],
        ...CHARGES.map((c,i)=>c && [c.name,p.weapons?.['charge'+i]]).filter(Boolean),
        ...CALLS.map((c,i)=>c && [c.name+' strike',p.weapons?.['strike'+i]]).filter(Boolean)
      ],
      Vehicle:vehicles.map((name,i)=>[name,p.vehicles?.[i]]),
      Map:Object.entries(p.maps || {})
    }[key];
    for (const [name,stats] of rows) {
      const row = add(list,'details');
      add(row,'summary',name+' · '+(stats ? number(stats.kills)+' kills' : 'No activity recorded'));
      const values = Object.entries(stats || {}).filter(([k])=>titles[k]).map(([k,v])=>[titles[k],k==='seconds'?duration(v):v]);
      if (stats?.ticks) values.unshift(['Time played',duration(stats.ticks/TICK_RATE)]);
      if (stats?.shots && key==='Class') values.push(['Accuracy',percent(stats.hits||0,stats.shots)]);
      if (values.length) facts(row,values);
      else add(row,'p','No activity recorded.');
    }
    if (!rows.length) add(list,'p','Complete a regular match to record your first map.');
  }
  draw('Class');
  add(root,'p','New statistics and score per minute use tracked matches only'+(p.trackedSince?' from '+date(p.trackedSince):'')+'.');
}
function records(root,p) {
  add(root,'h3','Personal bests · single match');
  const grid = add(root,'div','','recordGrid');
  for (const k of ['score','kills','streak','longest','revives','healed','vehicles','captures','ribbons','support','objective','seconds','repaired']) {
    const record = p.records[k], card = add(grid,'article');
    add(card,'small',titles[k]);
    add(card,'strong',record ? (k==='seconds'?duration(record.value):number(record.value)) : '—');
    add(card,'div',record ? record.map+' · '+date(record.at) : 'No record yet');
  }
}
async function leaderboard(root, profile, rank, storageKey) {
  add(root,'h3','Server leaderboard · All time');
  const status = add(root,'p','Loading standings…');
  let rows;
  try { rows = await request('leaderboard', storageKey); }
  catch { status.textContent = 'Standings are temporarily unavailable.'; return; }
  if (!rows.length) { status.textContent = 'No regular matches recorded on this server yet.'; return; }
  const sorts = { XP:r=>r.xp, Score:r=>r.score, Wins:r=>r.wins, 'Win rate':r=>r.wins/r.matches,
    Kills:r=>r.kills, 'K/D':r=>r.kills/Math.max(1,r.deaths), Matches:r=>r.matches };
  select(root,'Sort by',Object.keys(sorts),draw);
  const wrap = add(root,'div','','standings');
  function draw(key) {
    const value = sorts[key];
    rows.sort((a,b)=>value(b)-value(a) || b.matches-a.matches || a.name.localeCompare(b.name));
    const mine = rows.findIndex(r=>r.me);
    status.textContent = mine<0 ? 'Finish a regular match to join the rankings.' : 'Your position · '+(mine+1)+' / '+rows.length;
    wrap.replaceChildren();
    const table = add(wrap,'table'), header = add(add(table,'thead'),'tr');
    for (const label of ['#','Player','Level',...Object.keys(sorts)]) add(header,'th',label);
    const body = add(table,'tbody');
    rows.forEach((r,i)=>{
      const tr = add(body,'tr','',r.me?'mine':'');
      for (const v of [i+1,r.name,r.level,number(r.xp),number(r.score),r.wins,percent(r.wins,r.matches),r.kills,kd(r),r.matches]) add(tr,'td',v);
    });
  }
  draw('XP');
}
