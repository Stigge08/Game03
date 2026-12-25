import { INPUT_MODES, preferenceKey } from './input-settings.js';
// The launch page: who you are, your settings, the match that runs on this server and starting one. Play opens the game
// itself (play.html, main.js), which reads the name, the settings and the difficulty from what is kept here.
import { LEVELS } from '/shared/squad.js';
import { SETTINGS, READY, readChoice, stepsOf } from './render/quality.js';
import { mobileProfile } from './mobile.js';
import { worker } from './app.js';
import { VOLUMES, keep, shown, volume } from './volumes.js';
import { SIZES, keepSize, mapSize } from './mapsize.js';
const $ = selector => document.querySelector(selector);
const dialog = $('dialog');
const PLAY = '/play.html';
worker(() => location.reload());   // a new version has come: nothing here is lost by reloading
fetch('/api/version', { cache:'no-store' }).then(response => response.json()).then(info => {
  $('#version').textContent = 'v' + info.version;
  if (info.testing !== true) return;   // the editor is for this computer only, where the server is run with --dev
  const editor = document.createElement('button');
  editor.dataset.action = 'editor';
  editor.textContent = 'Map editor';
  $('header nav').append(editor);
}).catch(() => {});
// What the server is doing, asked again every few seconds. A match is running when there are people in it: until then its
// bots only wait, and whoever comes first starts it and chooses how good the enemy's bots are.
let status = null, lost = false, match = null, seen = '';
let level = Number(localStorage.getItem('game03.level') ?? 1);
if (!LEVELS[level]) level = 1;
async function refresh() {
  try {
    const from = performance.now(), response = await fetch('/api/stats', { cache:'no-store' });
    if (!response.ok) throw Error('no status');
    status = await response.json();
    lost = false;
    const ping = Math.round(performance.now() - from), people = status.people ?? status.players;
    match = people ? { map:status.map, people, size:status.players, battle:status.battle, bots:status.bots, level:LEVELS[status.level], tickets:status.tickets, ping } : null;
  } catch { lost = true; match = null; }
  const now = JSON.stringify([lost, status?.map, status?.battle, match && { ...match, ping:Math.round(match.ping/10) }]);
  if (now === seen) return;   // (what has the focus is only drawn again when something changed)
  seen = now;
  layout();
  if (page==='browse') again(() => act('browse'));
}
setInterval(() => { if (!document.hidden) refresh(); }, 3000);
// draws something anew and gives the focus back to the button that had it
function again(draw) {
  const had = document.activeElement?.dataset?.action;
  draw();
  if (had && !document.activeElement?.dataset?.action) (dialog.open ? dialog : document).querySelector(`[data-action=${had}]:enabled`)?.focus();
}
const title = name => { const text = String(name ?? 'valley'); return text[0].toUpperCase() + text.slice(1); };
const some = n => n===1 ? '1 person' : n + ' people';
function escapeText(value) {
  return String(value).replace(/[&<>"]/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[char]));
}
// What is planned (Maps.md, GameModes.md) and what the server can't do yet: shown, but not to be chosen
const upcoming = {
  Map: ['Ravine / Narrow Valley', 'Beach Assault', 'Air Assault', 'Archipelago', 'Open Hills & Villages', 'Compact City'],
  Mode: ['Set Pieces', 'Base Destruction', 'Rush', 'Convoy Protection'],
  Players: ['8', '16', '24', 'Humans only', 'Bots only']
};
// ---- settings: the same as in the game (quality.js, and the keys main.js reads) ----
const settings = {};
const inputChoices = INPUT_MODES.flatMap(({ device, label, aim, sprint }) => [
  { key: preferenceKey(device, 'aim'), label: `${label} aim`, fallback: aim },
  { key: preferenceKey(device, 'sprint'), label: `${label} sprint`, fallback: sprint },
]);
for (const { key, label, fallback } of inputChoices) settings[label] = localStorage.getItem(key) || fallback;
const graphicsKey = mobileProfile(navigator, matchMedia('(pointer: coarse)').matches) ? 'game03.graphics.mobile' : 'game03.graphics';
const saved = readChoice(localStorage.getItem(graphicsKey));
function preset(target, choice) {
  const steps = stepsOf(choice);
  for (const { id, name, steps:options } of SETTINGS) target[name] = options[steps[id]][0];
}
settings.Graphics = READY[saved.ready] ?? (saved.ready==='own' ? 'Custom' : 'Auto');
preset(settings, saved);
for (const { id, name } of VOLUMES) settings[name] = Math.round(volume(id)*100);
settings['Small map'] = mapSize().name;
settings['Look speed'] = Number(localStorage.getItem('game03.sens') ?? 1);
settings['Invert look'] = localStorage.getItem('game03.invert')==='1' ? 'On' : 'Off';
settings['Performance overlay'] = localStorage.getItem('game03.figures')==='1' ? 'On' : 'Off';
$('#name').textContent = localStorage.getItem('game03.name') || 'Soldier';
function savePreferences(before) {
  if (settings.Graphics!==before.Graphics || SETTINGS.some(({ name }) => settings[name]!==before[name])) {
    saved.ready = settings.Graphics==='Custom' ? 'own' : settings.Graphics==='Auto' ? 'auto' : READY.indexOf(settings.Graphics);
    if (saved.ready==='own') saved.own = Object.fromEntries(SETTINGS.map(({ id, name, steps }) => [id, steps.findIndex(([label]) => label===settings[name])]));
    localStorage.setItem(graphicsKey, JSON.stringify(saved));   // (level, where Auto has come to, is kept)
  }
  for (const { id, name } of VOLUMES) if (settings[name]!==before[name]) keep(id, settings[name]/100);
  keepSize(SIZES.find(({ name }) => name===settings['Small map']).id);
  for (const { key, label } of inputChoices) localStorage.setItem(key, settings[label]);
  localStorage.setItem('game03.sens', String(settings['Look speed']));
  localStorage.setItem('game03.invert', settings['Invert look']==='On' ? '1' : '0');
  localStorage.setItem('game03.figures', settings['Performance overlay']==='On' ? '1' : '0');
}
function slider(label,min,max,step) {
  return `<label class="slider">${label}<output>${format(label)}</output>
    <input type="range" min="${min}" max="${max}" step="${step}" data-slider="${label}" value="${draft[label]}"></label>`;
}
function format(label) { return VOLUMES.some(({ name }) => name===label) ? shown(draft[label]/100) : draft[label].toFixed(2); }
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
let page = '', returnTo, draft;

function list() {
  const none = lost ? 'The server can’t be reached. Trying again…' : !status ? 'Looking for matches…' : `No match is running. Press Play or Start a match, and you begin one on ${escapeText(title(status.map))}.`;
  return '<div class="bar"><h2>Running matches</h2></div>' + (!match ? `<p class="empty">${none}</p>` :
    `<div class="row labels"><span>Map</span><span>Mode</span><span>People / Bots</span><span>Enemy bots</span><span>Tickets</span><span>Ping</span></div>
      <div class="row">
        <strong>${escapeText(title(match.map))}</strong><span>${match.battle ? 'Conquest' : 'Free practice'}</span>
        <span>${some(match.people)} <em>· ${match.size-match.people} bots</em></span>
        <span>${match.battle ? match.level : '—'}</span><span>${match.tickets ? match.tickets.join(' – ') : '—'}</span>
        <span class="ping"><i data-icon="ping"></i>${match.ping} ms</span>
        <button data-action="play" aria-label="Join ${escapeText(title(match.map))}">Join</button>
      </div>`);
}
function home(layout) {
  document.body.classList.toggle('alt',layout === 'command');
  for (const button of document.querySelectorAll('[data-layout]')) {
    button.setAttribute('aria-pressed',button.dataset.layout === layout);
  }
  const battle = status?.battle !== false;
  $('#map').textContent = title(status?.map);
  $('#mode').textContent = battle ? 'Conquest' : 'Free practice';
  $('#size').textContent = battle ? (status?.capacity || 32) + ' player slots' : 'No sides';
  $('#goal').textContent = battle ? 'Capture and hold the flags to drain enemy tickets.' : 'Drop in anywhere and try things out.';
  $('[data-action=create]').disabled = !!match || lost || !battle;   // (one match a server: whoever comes now joins it)
  $('#hint').textContent = lost ? 'The server can’t be reached. Trying again…' : !status ? '' : !battle ? '' :
    match ? `Play joins the match that is running: ${some(match.people)}, ${match.bots ? match.level.toLowerCase() + ' enemy bots' : 'bots off'}` : `Play starts a match with ${status.bots ? LEVELS[level].toLowerCase() + ' enemy bots' : 'bots off'}`;
  again(() => { $('#matches').innerHTML = list(); });
  icons();
}
function modal(title, content, wide=false) {
  if (!dialog.open) returnTo = document.activeElement===document.body ? $('[data-action=play]') : document.activeElement;
  dialog.classList.toggle('wide',wide);
  dialog.innerHTML = `<div class="bar"><h2 id="title">${title}</h2>
    <button data-action="back" aria-label="Back"><i data-icon="close"></i></button></div>${content}`;
  icons();
  if (!dialog.open) dialog.showModal();
  (dialog.querySelector('input:not([type=range]), [aria-pressed=true], .row button, button.primary') || dialog.querySelector('button')).focus();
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
function play() { location.assign(PLAY); }
function act(action) {
  if (action==='editor') return location.assign('/editor.html');
  if (action==='back') return close();
  if (action==='play') return play();
  if (action==='start') {
    level = LEVELS.indexOf(draft.Difficulty);
    localStorage.setItem('game03.level', String(level));   // (main.js sends it; if someone was quicker, their match is as they chose)
    return play();
  }
  if (action==='save') { const before = { ...settings }; Object.assign(settings,draft); savePreferences(before); return close(); }
  page = action;
  if (page==='browse') modal('Match browser',list(),true);
  if (page==='create') {
    const map = title(status?.map), players = `${status?.capacity || 32} player slots${status?.bots ? ', bots fill the empty places' : ''}`;
    draft = { Map:map, Mode:'Conquest', Players:players, Difficulty:LEVELS[level] };
    modal('Start a match',choices('Difficulty',LEVELS) + '<p>How good the enemy’s bots are. It holds for everyone who joins.</p>' +
      choices('Map',[map]) + choices('Mode',['Conquest']) + choices('Players',[players]) +
      '<button class="primary" data-action="start">Start match</button>');
  }
  if (page==='settings') {
    draft = {...settings};
    modal('Settings',`<p>Settings apply when you enter the game.</p>
      <div class="preferences">
        <section><h3>Sound</h3>
          ${VOLUMES.map(({ name }) => slider(name,0,100,5)).join('')}
          <h3>Controls</h3>
          ${slider('Look speed',0.2,3,0.05)}
          ${choices('Invert look',['Off','On'])}
          ${inputChoices.map(({ label }) => choices(label, ['Hold', 'Toggle'])).join('')}
          ${choices('Small map',SIZES.map(({ name }) => name))}
          ${choices('Performance overlay',['Off','On'])}
        </section>
        <section><h3>Graphics</h3>
          ${choices('Graphics',['Auto',...READY])}
          <p id="preset">${draft.Graphics==='Custom'?'Custom settings':''}</p>
          ${SETTINGS.map(({ name, steps }) => choices(name, steps.map(([label]) => label))).join('')}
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
      localStorage.setItem('game03.name',field.value.trim());
      close();
    };
  }
}
document.addEventListener('click',event=>{
  const button = event.target.closest('button');
  if (!button) return;
  const {layout,action,choice,char} = button.dataset;
  if (layout) location.hash = layout;
  if (action) act(action);
  if (choice) {
    draft[choice] = button.textContent;
    if (choice==='Graphics') preset(draft,{ ...saved, ready:draft.Graphics==='Auto' ? 'auto' : READY.indexOf(draft.Graphics) });
    if (SETTINGS.some(({ name }) => name===choice)) draft.Graphics='Custom';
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
layout();
refresh();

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
