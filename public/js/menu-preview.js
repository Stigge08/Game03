// Standalone design preview. All state lasts only until reload.
const $ = selector => document.querySelector(selector);
import { SETTINGS, READY, readChoice, stepsOf } from './render/quality.js';
const live = location.pathname === '/';
const dialog = $('dialog');
// The server exposes testing only to local requests in development.
fetch('/api/version', { cache:'no-store' })
  .then(response => response.ok ? response.json() : null)
  .then(info => {
    if (info?.testing !== true) return;
    const editor = document.createElement('button');
    editor.dataset.action = 'editor';
    editor.textContent = 'Map editor';
    $('header nav').append(editor);
  })
  .catch(() => {}); // The standalone preview also runs without a game server.
const examples = [
  { map:'Valley', people:24, level:'Normal', left:'18:42', ping:18 },
  { map:'Valley', people:16, level:'Hard', left:'12:08', ping:32 },
  { map:'Valley', people:8, level:'Easy', left:'24:51', ping:46 },
];
let matches = live ? [] : examples;
function loadMatch() {
  fetch('/api/stats', {cache:'no-store'}).then(response => {
    if (!response.ok) throw Error('Match status unavailable');
    return response.json();
  }).then(stats => {
    matches = stats.players ? [{
      map:String(stats.map), people:stats.people ?? stats.players,
      capacity:stats.players, level:['Easy','Normal','Hard'][stats.level] ?? 'Normal',
      mode:stats.battle ? 'Conquest' : 'Practice', left:'—', ping:null
    }] : [];
    layout();
    if (page==='browse') act('browse');
  }).catch(() => { $('#hint').textContent = 'Match status unavailable'; });
}
function escapeText(value) {
  return String(value).replace(/[&<>"]/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[char]));
}
// Planned entries from Maps.md and GameModes.md.
const upcoming = {
  Map: ['Ravine / Narrow Valley', 'Beach Assault', 'Air Assault', 'Archipelago', 'Open Hills & Villages', 'Compact City'],
  Mode: ['Set Pieces', 'Base Destruction', 'Rush', 'Convoy Protection']
};
const playerOptions = {
  'Humans + bots':'Bots fill empty slots until players join.',
  'Humans only':'Empty slots stay open for other players.',
  'Bots only':'You spectate while bots fill both teams.'
};
const setup = { Map:'Valley', Mode:'Conquest', Difficulty:'Normal', 'Max players':'32', Players:'Humans + bots' };
// Preview copies of the player-facing choices in render/quality.js.
const quality = ['High','Medium','Low'];
const detail = {
  Sharpness:['Auto','Full','85%','70%'],
  Grass:['Far','Medium','Near'],
  'Trees in detail':['Far','Medium','Near'],
  'Birds, insects and leaves':['All','Some','None'],
  Shadows:quality, 'Fire, smoke and splinters':quality,
  'Soldiers and cars':quality, 'Weather and distant war':quality,
  Footprints:['On','Off']
};
const settings = { Volume:80, 'Look speed':1, Graphics:'Auto', 'Invert look':'Off', 'Performance overlay':'Off' };
function preset(target, level) {
  const index = Math.max(0,quality.indexOf(level));
  for (const [label,values] of Object.entries(detail)) {
    target[label] = values[label==='Sharpness' ? 0 : label==='Footprints' ? Number(index===2) : index];
  }
}
preset(settings,'Auto');
const graphicsKey = matchMedia('(pointer: coarse)').matches ? 'game03.graphics.mobile' : 'game03.graphics';
if (live) {
  const saved = readChoice(localStorage.getItem(graphicsKey));
  const steps = stepsOf(saved);
  settings.Graphics = READY[saved.ready] ?? (saved.ready==='own' ? 'Custom' : 'Auto');
  for (const {id,name,steps:options} of SETTINGS) settings[name] = options[steps[id]][0];
  settings.Volume = Math.round(Number(localStorage.getItem('game03.volume') ?? 0.7)*100);
  settings['Look speed'] = Number(localStorage.getItem('game03.sens') ?? 1);
  settings['Invert look'] = localStorage.getItem('game03.invert')==='1'?'On':'Off';
  settings['Performance overlay'] = localStorage.getItem('game03.figures')==='1'?'On':'Off';
  $('#name').textContent = localStorage.getItem('game03.name') || 'Soldier';
}
function savePreferences() {
  const ready = settings.Graphics==='Custom' ? 'own' : settings.Graphics==='Auto' ? 'auto' : READY.indexOf(settings.Graphics);
  const own = Object.fromEntries(SETTINGS.map(({id,name,steps})=>[id,steps.findIndex(([label])=>label===settings[name])]));
  localStorage.setItem(graphicsKey,JSON.stringify({ready,own}));
  localStorage.setItem('game03.volume',String(settings.Volume/100));
  localStorage.setItem('game03.sens',String(settings['Look speed']));
  localStorage.setItem('game03.invert',settings['Invert look']==='On'?'1':'0');
  localStorage.setItem('game03.figures',settings['Performance overlay']==='On'?'1':'0');
}
function slider(label,min,max,step) {
  return `<label class="slider">${label}<output>${format(label)}</output>
    <input type="range" min="${min}" max="${max}" step="${step}" data-slider="${label}" value="${draft[label]}"></label>`;
}
function format(label) { return label==='Volume' ? draft[label]+'%' : draft[label].toFixed(2); }
dialog.addEventListener('input',({target})=>{
  const label = target.dataset.slider;
  if (!label) return;
  draft[label] = Number(target.value);
  target.previousElementSibling.textContent = format(label);
});
const paths = {
  user:'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M4 21a8 7 0 0 1 16 0',
  settings:'M3 5h4m4 0h10M3 12h10m4 0h4M3 19h4m4 0h10 M7 3h4v4H7z M13 10h4v4h-4z M7 17h4v4H7z',
  flag:'M5 22V3q4-2 8 0t7 0v11q-3 2-7 0t-8 0',
  play:'M6 3l14 9-14 9z', arrow:'M3 12h18m-7-7 7 7-7 7',
  plus:'M4 12h16M12 4v16', list:'M4 5h16M4 12h16M4 19h16',
  ping:'M3 20v-3m5 3v-7m5 7V9m5 11V5', close:'M5 5l14 14M5 19 19 5'
};
function icons() {
  for (const i of document.querySelectorAll('i[data-icon]:empty')) {
    i.innerHTML = `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[i.dataset.icon]}"/></svg>`;
  }
}
let empty = false, page = '', returnTo, draft, selected, scoreBack;

function list() {
  return `<div class="bar"><h2>Running matches</h2>
    <button data-action="toggle" ${live?'hidden':''}>${empty ? 'Show matches' : 'Preview empty list'}</button></div>` +
    ((empty || !matches.length) ? '<p class="empty">No matches running. Press Play to start a new Conquest match on Valley.</p>' :
    `<div class="row labels"><span>Map</span><span>Mode</span><span>People / Bots</span><span>Difficulty</span><span>Time left</span><span>Ping</span></div>` +
    matches.map(({map,people,level,left,ping,mode,capacity=32},i) => `
      <div class="row">
        <strong>${escapeText(map)}</strong><span>${mode ?? 'Conquest'}</span>
        <span>${people} people <em>· ${capacity-people} bots</em></span>
        <span>${level}</span><span>${left}</span>
        <span class="ping"><i data-icon="ping"></i>${ping===null?'—':ping+' ms'}</span>
        <div class="match-actions">
          <button data-action="score" ${live?'disabled':''} data-index="${i}" aria-label="Scorecard for ${escapeText(map)}, ${level}">${live?'Scorecard · Coming later':'Scorecard'}</button>
          <button data-action="join" data-index="${i}" aria-label="Join ${escapeText(map)}, ${level}">Join</button>
        </div>
      </div>`).join(''));
}
function home(layout) {
  document.body.classList.toggle('alt',layout === 'command');
  for (const button of document.querySelectorAll('[data-layout]')) {
    button.setAttribute('aria-pressed',button.dataset.layout === layout);
  }
  $('#hint').textContent = live ? (matches.length ? 'Join the current match' : 'Play opens the current server') : empty ? 'Start a fresh match on Valley' : 'Best match  ·  24 people  ·  18 ms';
  $('#matches').innerHTML = list();
  icons();
}
function modal(title, content, wide=false) {
  if (!dialog.open) returnTo = document.activeElement===document.body ? $('[data-action=play]') : document.activeElement;
  dialog.classList.toggle('wide',wide);
  dialog.innerHTML = `<div class="bar"><h2 id="title">${title}</h2>
    <button data-action="back" aria-label="Back"><i data-icon="close"></i></button></div>${content}`;
  icons();
  if (!dialog.open) dialog.showModal();
  dialog.querySelector('input, [aria-pressed=true], button.primary, [data-action=toggle]')?.focus();
}
function close() {
  page = '';
  dialog.close();
  (returnTo?.isConnected ? returnTo : $('[data-action=play]')).focus();
}
function choices(label, options) {
  const planned = upcoming[label];
  return `<fieldset><legend>${label}</legend><div class="choices">` +
    options.map(value => `<button data-choice="${label}" aria-pressed="${draft[label]===value}">${value}</button>`).join('') +
    '</div>' + (planned ? `<div class="later">Coming later</div><div class="planned">${planned.map(value=>
      `<button disabled>${value}</button>`).join('')}</div>` : '') + '</fieldset>';
}
function result(match, created=false) {
  selected = { match, created };
  const capacity = match.capacity ?? 32;
  const spectating = match.players==='Bots only';
  const humansOnly = match.players==='Humans only';
  const people = spectating ? 0 : created ? 1 : match.people + 1;
  const bots = humansOnly ? 0 : capacity-people;
  page = 'result';
  modal(created?'Match started':'Match joined',
    `<p>${match.map} · Conquest · ${humansOnly?'Humans only':match.level}</p>
    <h3>${people} ${people===1?'person':'people'} · ${bots} bots · ${capacity} max</h3>
    ${spectating?'<p>You are spectating.</p>':''}
    <p>Preview only. No game session was opened.</p>
    <button class="primary" data-action="score">Scorecard</button>
    <button data-action="back">Back to menu</button>`);
}
async function scorecard(match, from) {
  scoreBack = from;
  page = 'score';
  modal('Score', `<p>${match.map} · Conquest · ${match.level}${match.left ? ' · '+match.left+' left' : ''}</p>
    <div class="scorecard"><div class="halves"></div></div>
    <p>Example results</p><button class="primary" data-action="back">Back</button>`,true);
  const board = dialog.querySelector('.halves');
  try {
    const { BattleHud } = await import('./battlehud.js');
    const names = ['Ranger','Atlas','Scout','Kestrel','Cedar','Sparrow','Flint','Hawk'];
    const offset = Math.max(0,matches.indexOf(match));
    const people = new Map(names.map((name,index) => {
      const id = index + 1;
      const kills = match.left ? (id * 3 + offset) % 11 : 0;
      const falls = match.left ? (id + offset) % 7 : 0;
      return [id,{ id, name, kills, falls, score:kills * 100, team:index < 4 ? 1 : 2, alive:true }];
    }));
    BattleHud.prototype.score.call({board},people,1,from==='result' ? 1 : 0);
  } catch {
    board.textContent = 'Scoreboard unavailable. Open the preview through Game03.';
  }
}
function act(action,button) {
  if (action==='editor') return location.assign(live ? '/editor.html?live' : '/editor.html');
  if (action==='back' && page==='score') {
    if (scoreBack==='result') return result(selected.match,selected.created);
    if (scoreBack==='browse') return act('browse');
  }
  if (action==='back') return close();
  if (action==='score') {
    const from = page;
    return scorecard(from==='result' && selected.created ? {...selected.match} :
      from==='result' ? selected.match : matches[button.dataset.index],from);
  }
  if (action==='toggle') {
    empty = !empty;
    layout();
    if (page==='browse') act('browse');
    (dialog.open ? dialog : $('#matches')).querySelector('[data-action=toggle]').focus();
    return;
  }
  if (live && (action==='join' || action==='play')) return location.assign('/index.html?deploy');
  if (action==='join') return result(matches[button.dataset.index]);
  if (action==='play') return result(matches[0],empty);
  if (action==='start') {
    Object.assign(setup,draft);
    return result({map:setup.Map,level:setup.Difficulty,capacity:Number(setup['Max players']),players:setup.Players},true);
  }
  if (action==='save') { Object.assign(settings,draft); if (live) savePreferences(); return close(); }
  page = action;
  if (page==='browse') modal('Match browser',list(),true);
  if (page==='create') {
    draft = {...setup};
    modal('Start a match',choices('Map',['Valley']) +
      choices('Mode',['Conquest']) +
      choices('Max players',['8','16','24','32']) +
      choices('Players',Object.keys(playerOptions)) +
      '<p id="playersHint"></p>' + choices('Difficulty',['Easy','Normal','Hard']) +
      '<button class="primary" data-action="start">Start match</button>');
    updatePlayers();
  }
  if (page==='settings') {
    draft = {...settings};
    modal('Settings',`<p>${live?'Settings apply when you enter the game.':'Preview only · Changes last until you reload.'}</p>
      <div class="preferences">
        <section><h3>Sound & controls</h3>
          ${slider('Volume',0,100,5)}${slider('Look speed',0.2,3,0.05)}
          ${choices('Invert look',['Off','On'])}
          ${choices('Performance overlay',['Off','On'])}
        </section>
        <section><h3>Graphics</h3>
          ${choices('Graphics',['Auto',...quality])}
          <p id="preset">${draft.Graphics==='Custom'?'Custom settings':''}</p>
          ${Object.entries(detail).map(([label,options])=>choices(label,options)).join('')}
        </section>
      </div><button class="primary" data-action="save">Apply settings</button>`,true);
  }
  if (page==='name') {
    modal('Your name',`<form><input aria-label="Player name" maxlength="16" required autocomplete="off">
      <div class="pad">${[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',' ','⌫'].map(k=>
        `<button type="button" data-char="${k}">${k===' '?'␣':k}</button>`).join('')}</div>
      <button class="primary">Save name</button></form>`);
    const field = dialog.querySelector('input');
    field.value = $('#name').textContent;
    field.select();
    dialog.querySelector('form').onsubmit = event => {
      event.preventDefault();
      if (!field.value.trim()) return field.focus();
      $('#name').textContent = field.value.trim();
      if (live) localStorage.setItem('game03.name',field.value.trim());
      close();
    };
  }
}
function updatePlayers() {
  $('#playersHint').textContent = playerOptions[draft.Players];
  $('[data-choice="Difficulty"]').closest('fieldset').hidden = draft.Players==='Humans only';
}
document.addEventListener('click',event=>{
  const button = event.target.closest('button');
  if (!button) return;
  const {layout,action,choice,char} = button.dataset;
  if (layout) location.hash = layout;
  if (action) act(action,button);
  if (choice) {
    draft[choice] = button.textContent;
    if (choice==='Players') updatePlayers();
    if (choice==='Graphics') preset(draft,draft.Graphics);
    if (choice in detail) draft.Graphics='Custom';
    if (page==='settings') $('#preset').textContent = draft.Graphics==='Custom'?'Custom settings':'';
    for (const item of dialog.querySelectorAll('[data-choice]')) {
      item.setAttribute('aria-pressed',draft[item.dataset.choice]===item.textContent);
    }
  }
  if (char) {
    const field = dialog.querySelector('input');
    const end = field.selectionEnd;
    const start = field.selectionStart;
    if (char==='⌫') field.setRangeText('',start===end ? Math.max(0,start-1) : start,end,'end');
    else if (field.value.length-(end-start)<16) field.setRangeText(char,start,end,'end');
  }
});
dialog.oncancel = e=>{ e.preventDefault(); act('back'); };
function layout() { home(location.hash==='#field'?'field':'command'); }
window.addEventListener('hashchange',layout);
if (live) {
  const create = $('[data-action=create]');
  create.disabled = true;
  create.append(' · Coming later');
  document.title = 'Game03';
  loadMatch();
}
layout();

// Prefer the closest control in the same row or column, even after reflow.
function move(dx,dy) {
  const active = document.activeElement;
  const controls = [...(dialog.open?dialog:document).querySelectorAll('button:enabled,input')].filter(el=>el.offsetWidth);
  if (!controls.includes(active)) return (dialog.open ? controls[0] : $('[data-action=play]')).focus();
  const a = active.getBoundingClientRect();
  let best, score = Infinity;
  for (const el of controls) {
    const b = el.getBoundingClientRect();
    const x = (b.left+b.right-a.left-a.right)/2, y = (b.top+b.bottom-a.top-a.bottom)/2;
    const forward = x*dx+y*dy, across = Math.abs(x*dy-y*dx);
    if (forward<2) continue;
    const cost = forward + across*2 + (across>forward*4 ? 5000 : 0);
    if (cost<score) { best=el; score=cost; }
  }
  best?.focus();
}
const arrows = { ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowDown:[0,1],ArrowUp:[0,-1] };
document.addEventListener('keydown',e=>{
  if (e.target.matches('input') && ['ArrowLeft','ArrowRight'].includes(e.key)) return;
  if (arrows[e.key]) { e.preventDefault(); move(...arrows[e.key]); }
  if (e.key==='Enter' && e.target===document.body) act('play');
});
let previous = [], controller = false;
function poll() {
  const pad = Array.from(navigator.getGamepads?.() || []).find(p=>p?.connected);
  if (!!pad!==controller) {
    controller = !!pad;
    $('#keys').textContent = controller ? 'D-pad   Navigate　 A   Select　 B   Back' : '↑ ↓ ← →   Navigate　 Enter   Select　 Esc   Back';
  }
  if (pad) {
    const down = i=>pad.buttons[i]?.pressed;
    const [x,y] = pad.axes;
    const now = [down(14)||x<-.6,down(15)||x>.6,down(13)||y>.6,down(12)||y<-.6,down(0),down(1),down(4),down(5)];
    const edge = now.findIndex((v,i)=>v&&!previous[i]);
    if (edge>=0) document.body.classList.add('controller');
    if (edge===6 || edge===7) {
      const items = [...(dialog.open?dialog:document).querySelectorAll('button:enabled,input')].filter(el=>el.offsetWidth);
      const index = items.indexOf(document.activeElement);
      items[(index+items.length+(edge===6?-1:1))%items.length].focus();
    }
    const active = document.activeElement;
    if ((edge===0 || edge===1) && active.type==='range') {
      if (edge===0) active.stepDown(); else active.stepUp();
      active.dispatchEvent(new Event('input',{bubbles:true}));
    } else if (edge>=0 && edge<4) move(...Object.values(arrows)[edge]);
    if (edge===4) {
      if (document.activeElement===document.body) act('play');
      else document.activeElement.click();
    }
    if (edge===5 && dialog.open) act('back');
    previous = now;
  } else previous = [];
  requestAnimationFrame(poll);
}
document.addEventListener('pointerdown',()=>document.body.classList.remove('controller'));
poll();
