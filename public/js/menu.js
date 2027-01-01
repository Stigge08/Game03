import { browseMusic, joinMusic, menuVolume, padOpening } from "./menu-music.js";
import { controllers, localMode, splitButton } from './local-seats.js';
import { showProfile } from './profile.js';
// The launch page: who you are, your settings, the match that runs on this server and starting one. Play opens the game
// itself (play.html, main.js), which reads the name, the settings and the difficulty from what is kept here.
import { LEVELS } from '/shared/squad.js';
import { BREAKTHROUGH, MODES, SIDES } from '/shared/battle.js';
import { readChoice } from './render/quality.js';
import { mobileProfile } from './mobile.js';
import { worker } from './app.js';
import { secret } from './secret.js';
import { load } from './bindings.js';
import { Focus, PadKeys, footOf, hintsOn, showFoot, styleOf } from './focus.js';
import { onMac } from './controls.js';
import { controlsScreen } from './controls-screen.js';
import { volume } from './volumes.js';
import { keepSize, mapSize } from './mapsize.js';
import { FIGURES, WAR, graphicsRows, screenRows, soundRows, warLevel } from './settings-screen.js';
const $ = selector => document.querySelector(selector);
const dialog = $('dialog');
const PLAY = '/play.html';
let testing = false, keys = null;   // keys: the controls screen, while it is open
worker(() => location.reload());   // a new version has come: nothing here is lost by reloading
fetch('/api/version', { cache:'no-store' }).then(response => response.json()).then(info => {
  $('#version').textContent = 'v' + info.version;
  testing = info.testing === true;
  if (!testing) return;   // the editor is for this computer only, where the server is run with --dev
  $('#testingTab').hidden = false;
  const editor = document.createElement('button');
  editor.dataset.action = 'editor';
  editor.textContent = 'Map editor';
  $('.profile').prepend(editor);
}).catch(() => {});
// What the server is doing, asked again every few seconds: its matches, as they are played (server/matches.js). One is always
// there; players start others. The first in the list is where the big button goes: people first.
let status = null, lost = false, match = null, matches = [], ping = 0, seen = '';
let level = Number(localStorage.getItem('game03.level') ?? 1);
if (!LEVELS[level]) level = 1;
let mode = Number(localStorage.getItem('game03.mode2') ?? BREAKTHROUGH);   // (mode2: what was kept before Breakthrough became the main mode doesn't count)
if (!MODES[mode]) mode = BREAKTHROUGH;
async function refresh() {
  try {
    const from = performance.now(), response = await fetch('/api/stats', { cache:'no-store' });
    if (!response.ok) throw Error('no status');
    status = await response.json();
    lost = false;
    ping = Math.round(performance.now() - from);
    matches = status.matches || [];
    match = matches.find(m => m.people < m.capacity) || matches[0] || null;
  } catch { lost = true; match = null; matches = []; }
  const now = JSON.stringify([lost, status?.full, matches, Math.round(ping/10)]);
  if (now === seen) return;   // (what has the focus is only drawn again when something changed)
  seen = now;
  home();
  if (page==='browse') again(() => act('browse'));
}
setInterval(() => { if (!document.hidden) refresh(); }, 3000);
// draws something anew and gives the focus back to the button that had it
function again(draw) {
  const had = document.activeElement?.dataset?.action, which = document.activeElement?.dataset?.match, top = dialog.scrollTop;
  draw();
  if (which) { const same = [...dialog.querySelectorAll('[data-match]:enabled')].find(b => b.dataset.match === which); if (same) { same.focus(); dialog.scrollTop = top; return; } }
  if (had && !document.activeElement?.dataset?.action) (dialog.open ? dialog : document).querySelector(`[data-action=${had}]:enabled`)?.focus();
}
const title = name => { const text = String(name ?? ''); return text.charAt(0).toUpperCase() + text.slice(1); };
const some = n => n===1 ? '1 person' : n + ' people';
function escapeText(value) {
  return String(value).replace(/[&<>"]/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[char]));
}
// What is planned (Maps.md, GameModes.md) and what the server can't do yet: shown, but not to be chosen
const upcoming = {
  Map: ['Ravine / Narrow Valley', 'Beach Assault', 'Air Assault', 'Open Hills & Villages', 'Compact City'],
  Mode: ['Set Pieces', 'Base Destruction', 'Convoy Protection'],
  Players: ['8', '16', '24', 'Humans only', 'Bots only']
};
// ---- settings: the list is the game's own (settings-screen.js) ----
const graphicsKey = mobileProfile(navigator, matchMedia('(pointer: coarse)').matches) ? 'game03.graphics.mobile' : 'game03.graphics';
function store(key, value) { try { localStorage.setItem(key, value); } catch { /* (it holds until the page is closed) */ } }
$('#name').textContent = localStorage.getItem('game03.name') || 'Soldier';
const paths = {
  user:'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M4 21a8 7 0 0 1 16 0',
  settings:'M3 5h4m4 0h10M3 12h10m4 0h4M3 19h4m4 0h10 M7 3h4v4H7z M13 10h4v4h-4z M7 17h4v4H7z',
  flag:'M5 22V3q4-2 8 0t7 0v11q-3 2-7 0t-8 0',
  play:'M6 3l14 9-14 9z', arrow:'M3 12h18m-7-7 7 7-7 7',
  plus:'M4 12h16M12 4v16', list:'M4 5h16M4 12h16M4 19h16',
  keys:'M2 6h20v12H2z M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10', exit:'M14 4h6v16h-6M3 12h12m-5-5 5 5-5 5',
  ping:'M3 20v-3m5 3v-7m5 7V9m5 11V5', close:'M5 5l14 14M5 19 19 5'
};
function icons() {
  for (const i of document.querySelectorAll('i[data-icon]:empty')) {
    i.innerHTML = `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[i.dataset.icon]}"/></svg>`;
  }
}
let page = '', returnTo, draft;

const howFar = m => !m.battle ? '—' : m.winner ? 'Between two battles' : m.push ? `Round ${m.push.round}, sector ${m.push.sector} · ${m.tickets[m.push.side-1]} tickets` :
  `${SIDES[1]} ${m.tickets[0]} – ${m.tickets[1]} ${SIDES[2]}`;
const modeOf = m => m.battle ? MODES[m.mode] || MODES[0] : 'Free practice';
function list() {
  const none = lost ? 'The server can’t be reached. Trying again…' : 'Looking for matches…';
  return '<div class="bar"><h2>Running matches</h2></div>' + (!matches.length ? `<p class="empty">${none}</p>` :
    `<div class="matches"><div class="row labels"><span>Match</span><span>Mode / Map</span><span>People / Bots</span><span>Enemy bots</span><span>Score</span><span>Ping</span></div>` +
    matches.map(m => {
      const full = m.people >= m.capacity;
      return `<div class="row">
        <strong>${escapeText(m.name)}</strong><span>${modeOf(m)} <em>· ${escapeText(title(m.map))}</em></span>
        <span>${some(m.people)} <em>· ${m.size-m.people} bots</em></span>
        <span>${m.battle ? LEVELS[m.level] : '—'}</span><span>${howFar(m)}</span>
        <span class="ping"><i data-icon="ping"></i>${ping} ms</span>
        <button data-action="join" data-match="${escapeText(m.id)}" aria-label="Play ${escapeText(m.name)}"${full ? ' disabled' : ''}>${full ? 'Full' : 'Play'}</button>
      </div>`;
    }).join('') + '</div>');
}
function home() {
  const battle = status?.battle !== false, how = match ? modeOf(match) : MODES[mode];
  $('#map').textContent = title(match?.map ?? status?.map);
  $('#mode').textContent = battle ? how : 'Free practice';
  $('#size').textContent = battle ? (match?.capacity || 32) + ' player slots' : 'No sides';
  $('#goal').textContent = battle && how === 'Breakthrough' ? `${SIDES[1]} against ${SIDES[2]}. One side attacks sector by sector, the other holds. Then they swap.` : battle ? `${SIDES[1]} against ${SIDES[2]}. Capture and hold the flags to drain enemy tickets.` : 'Drop in anywhere and try things out.';
  $('[data-action=create]').disabled = lost || !battle || !!status?.full;
  $('#hint').textContent = lost ? 'The server can’t be reached. Trying again…' : !match ? '' :
    status.full ? 'No room for another match right now.' : '';
  joining();
  icons();
}
// ---- what Play takes one into: its details under the button, and its scoreboard while one points at either ----
const skies = { clear:'Clear', cloudy:'Cloudy', rain:'Rain', snow:'Snow', storm:'Storm' };
function joining() {
  const box = $('#joining'); box.hidden = !match; if (!match) return look(false);
  const lines = [['Battle', `${modeOf(match)} · ${title(match.map)}`], ['Now', howFar(match)], ['Players', `${some(match.people)} · ${match.size-match.people} bots`]];
  if (match.battle) lines.push(['Enemy bots', match.bots ? LEVELS[match.level] : 'Off']);
  if (match.weather) lines.push(['Weather', `${skies[match.weather]}, ${String(match.hour).padStart(2, '0')}:00`]);
  lines.push(['Ping', `${ping} ms`]);
  box.innerHTML = `<strong>${escapeText(match.name)}</strong>` + lines.map(([k, v]) => `<span><em>${k}</em>${escapeText(v)}</span>`).join('');
}
let looks = false, asked = 0, timer = 0;   // (asked for only while it is seen)
function look(on) {
  on &&= !!match?.battle && !dialog.open; if (on === looks) return; looks = on; clearInterval(timer);
  $('#joining').setAttribute('aria-expanded', String(on)); if (!on) { asked++; $('#scores').hidden = true; document.body.classList.remove('looks'); return; }
  scores(); timer = setInterval(() => { if (!document.hidden) scores(); }, 3000);
}
async function scores() {
  const mine = ++asked; let sides; try { const r = await fetch('/api/scoreboard?match=' + encodeURIComponent(match.id), { cache:'no-store' }); if (r.ok) ({ sides } = await r.json()); } catch { /* (the menu says so itself) */ }
  if (mine !== asked || !looks || !sides || !match) return;
  const role = n => !match.push ? `${match.tickets[n]} tickets` : match.push.side === n + 1 ? 'Attacks' : 'Defends';
  $('#scores').innerHTML = sides.map((side, n) => `<table><caption>${SIDES[n+1]} <em>${role(n)}</em></caption>
    <thead><tr><th>Name</th><th>Class</th><th>Kills</th><th>Deaths</th><th>Score</th></tr></thead><tbody>` +
    side.map(p => `<tr${p.bot ? '' : ' class="person"'}><td>${escapeText(p.name)}</td><td>${escapeText(p.kit)}</td><td>${p.kills}</td><td>${p.deaths}</td><td>${p.score}</td></tr>`).join('') + '</tbody></table>').join('');
  $('#scores').hidden = false; document.body.classList.add('looks');
}
let pinned = false; const point = { play:false, box:false, focus:false }, sees = () => look(pinned || point.play || point.box || point.focus);
for (const [key, what] of [['play', '[data-action=play]'], ['box', '#joining']]) {
  $(what).addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') { point[key] = true; sees(); } });
  $(what).addEventListener('pointerleave', () => { point[key] = false; sees(); });
}
$('#joining').addEventListener('focus', e => { point.focus = e.target.matches(':focus-visible'); sees(); });
$('#joining').addEventListener('blur', () => { point.focus = pinned = false; sees(); });
function modal(title, content, wide=false) {
  look(false);
  if (!dialog.open) returnTo = document.activeElement===document.body ? $('[data-action=play]') : document.activeElement;
  dialog.classList.toggle('wide',wide);
  dialog.innerHTML = `<div class="bar"><h2 id="title">${title}</h2>
    <button data-action="back" aria-label="Back"><i data-icon="close"></i></button></div>${content}<div class="foot"></div>`;
  icons();
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  (dialog.querySelector('input:not([type=range]), [aria-pressed=true], .row button, button.primary') || dialog.querySelector('button')).focus();
}
function close() {
  if (keys?.busy) return;
  keys?.stop();
  keys = null;
  page = '';
  browseMusic(false);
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
let pairMode = null;
function play(id = match?.id) {
  const q = new URLSearchParams();
  if (id) q.set('match', id);
  if (pairMode) q.set('split', pairMode);
  joinMusic();
  location.assign(PLAY + (q.size ? '?' + q : ''));
}
// asks the server for a match of our own, and goes there. The key is the one the server knows this browser by (net.js): the match is commanded by it
async function start() {
  const note = dialog.querySelector('#startNote'), button = dialog.querySelector('[data-action=start]'), field = dialog.querySelector('#matchTitle');
  button.disabled = true;
  note.textContent = 'Starting…';
  try {
    const response = await fetch('/api/matches', { method:'POST', headers:{ 'x-game03-match':'1', Authorization:'Bearer ' + secret() },
      body:JSON.stringify({ name:field.value, player:$('#name').textContent, mode, level, map:mapNames().find(name => title(name) === draft.Map) }) });
    const made = await response.json();
    if (!response.ok) throw Error(made.error || 'The match could not be started');
    play(made.id);
  } catch (error) {
    note.textContent = error.message;
    button.disabled = false;
    button.focus();
  }
}
// the maps, or those that are ready for a mode (shared/modes.js, asked by the server)
const mapNames = (mode) => { const all = status?.maps?.length ? status.maps : [status?.map ?? '']; return mode === undefined || !status?.ready ? all : all.filter(m => status.ready[m]?.includes(mode)); };
function fitMaps() {
  const fits = mapNames(MODES.indexOf(draft.Mode)).map(title), items = [...dialog.querySelectorAll('[data-choice=Map]')];
  for (const item of items) item.disabled = !fits.includes(item.textContent);
  if (!fits.includes(draft.Map) && fits.length) draft.Map = fits[0];
  for (const item of items) item.setAttribute('aria-pressed',item.textContent===draft.Map);
  dialog.querySelector('[data-action=start]').disabled = !fits.length;
  $('#startNote').textContent = fits.length ? '' : `No map is ready for ${draft.Mode} yet.`;
}
// A page may only close a window that was opened for it, as an installed game's is. Anywhere else the browser refuses without
// saying so: then the game leaves the full screen and says that it is over, with a way back
function quit() {
  close();
  window.close();
  setTimeout(() => {
    if (window.closed) return;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    document.body.classList.add('gone');
    $('#gone button').focus();
  }, 250);
}
try { $('[data-action=report]').hidden = !localStorage.getItem('game03.lastReport'); } catch { /* no storage */ }
async function showTesting() {
  const panel = $('#testingPanel'), note = $('#testingNote');
  if (panel.dataset.ready) return;
  panel.dataset.ready = 'loading';
  try {
    const [module, response] = await Promise.all([
      import('./test-directory.js'),
      fetch('/api/test/sandbox', { headers: { 'x-game03-editor': '1' }, cache: 'no-store' }),
    ]);
    if (!response.ok) throw Error();
    const { things } = await response.json();
    const kits = panel.querySelector('.test-kits');
    kits.replaceChildren();
    let kit = Number(localStorage.getItem('game03.kit')) || 0;
    for (const t of things.filter(t => t.id.startsWith('class_'))) {
      const button = document.createElement('button');
      button.type = 'button'; button.textContent = t.name; button.value = t.id.slice(6);
      button.setAttribute('aria-pressed', String(Number(button.value) === kit));
      button.onclick = () => {
        kit = Number(button.value);
        for (const b of kits.children) b.setAttribute('aria-pressed', String(b === button));
      };
      kits.append(button);
    }
    const launch = (what, options = {}) => {
      sessionStorage.setItem('game03.launchTest', JSON.stringify({ what, options, kit }));
      location.assign('/play.html?testing');
    };
    module.mountDirectory($('#testingDirectory'), things, launch);
    $('#openField').onclick = () => launch('field');
    $('#openField').disabled = false;
    note.textContent = 'Start alone or choose a test below. Only requested targets spawn. Career progress is off.';
    panel.dataset.ready = 'yes';
  } catch {
    delete panel.dataset.ready;
    note.textContent = 'Could not load tests. Select Testing again to retry.';
  }
}
function act(action, id) {
  if (['play-tab', 'achievements-tab', 'testing-tab'].includes(action)) {
    if (action === 'testing-tab' && !testing) return;
    for (const tab of document.querySelectorAll('.launchTabs button')) {
      const active = tab.dataset.action === action;
      tab.setAttribute('aria-selected', String(active));
      document.getElementById(tab.getAttribute('aria-controls')).hidden = !active;
    }
    if (action === 'achievements-tab') showProfile($('#career'));
    if (action === 'testing-tab') showTesting();
    return;
  }
  if (action==='report') {
    const record = localStorage.getItem('game03.lastReport');
    if (record?.startsWith('{')) return location.assign('/play.html?report');
    modal('Last match report','<p style="white-space:pre-line" id="lastReport"></p>');
    $('#lastReport').textContent = record;
    return;
  }
  if (action==='editor') return location.assign('/editor.html');
  if (action==='back') return close();
  if (action==='pair') {
    if (!mobileMenu) {
      pairMode = pairMode ? null : localMode(controllers());
      splitButton(pairButton, !!pairMode, !!localMode(controllers()));
    }
    return;
  }
  if (action==='play') return play();
  if (action==='scores') { pinned = !pinned; return sees(); }   // (a finger has nothing to point with)
  if (action==='join') return play(id);
  if (action==='start') {
    level = LEVELS.indexOf(draft.Difficulty);
    mode = Math.max(0, MODES.indexOf(draft.Mode));
    localStorage.setItem('game03.mode2', String(mode));
    localStorage.setItem('game03.level', String(level));
    return start();
  }
  if (action==='bye') return quit();
  if (action==='stay') { document.body.classList.remove('gone'); return $('[data-action=play]').focus(); }
  page = action;
  browseMusic(page === 'create' || page === 'browse');
  if (page==='controls') {
    modal('Controls','<div id="keymap"></div>',true);
    keys = controlsScreen(dialog.querySelector('#keymap'), { map:load(), mode:device, style, test:testing, onHints:hints,
      ctrl:() => onMac() ? 'on' : navigator.keyboard?.lock ? 'full' : '' });
    dialog.querySelector('.cs .tabs .on').focus();
  }
  if (page==='quit') {
    modal('Quit the game?','<p>Your name, settings and controls are kept.</p><div class="choices"><button data-action="back">Stay</button><button data-action="bye">Quit game</button></div>');
    dialog.querySelector('.choices button').focus();
  }
  if (page==='browse') modal('Match browser',list(),true);
  if (page==='create') {
    const players = '32 player slots, bots fill the empty places', maps = mapNames().map(title);
    draft = { Map:maps[0], Mode:MODES[mode], Players:players, Difficulty:LEVELS[level] };
    modal('Start a match','<p>It starts from scratch and you command it. If you leave, the next player takes over.</p>' +
      '<fieldset><legend>Name</legend><input id="matchTitle" aria-label="Match name" maxlength="28" autocomplete="off"></fieldset>' +
      choices('Mode',[MODES[BREAKTHROUGH], ...MODES.filter((_, i) => i !== BREAKTHROUGH)]) + choices('Difficulty',LEVELS) + '<p>How good the enemy’s bots are. It holds for everyone who joins.</p>' +
      choices('Map',maps) + choices('Players',[players]) +
      '<p id="startNote" role="status"></p><button class="primary" data-action="start">Start match</button>');
    dialog.querySelector('#matchTitle').value = `${$('#name').textContent.trim() || 'Soldier'}’s match`;
    dialog.querySelector('#matchTitle').onkeydown = e => { if (e.key==='Enter') { e.preventDefault(); act('start'); } };
    fitMaps();
    dialog.querySelector('[data-choice=Mode][aria-pressed=true]').focus();
  }
  if (page==='settings') {
    modal('Settings',`<div class="preferences"><section><h3>Graphics</h3><div class="set" id="look"></div></section>
      <section><h3>Sound</h3><div class="set" id="volumes"></div><h3>On the screen</h3><div class="set" id="screen"></div></section>
      </div><button class="primary" data-action="back">Done</button>`,true);
    const choice = readChoice(localStorage.getItem(graphicsKey));
    graphicsRows($('#look'), { choice, changed:() => store(graphicsKey, JSON.stringify(choice)) });
    soundRows($('#volumes'), { get:volume, set:menuVolume });
    screenRows($('#screen'), { size:{ get:() => mapSize().id, set:keepSize }, war:{ get:warLevel, set:v => store(WAR, String(v)) },
      figures:{ get:() => localStorage.getItem(FIGURES)==='1', set:on => store(FIGURES, on ? '1' : '0') } });
    dialog.querySelector('.set button.on').focus();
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
  const {action,choice,char} = button.dataset;
  if (action) act(action, button.dataset.match);
  if (choice) {
    draft[choice] = button.textContent;
    for (const item of dialog.querySelectorAll('[data-choice]')) {
      item.setAttribute('aria-pressed',draft[item.dataset.choice]===item.textContent);
    }
    if (page==='create') fitMaps();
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
if (location.hash) history.replaceState(null,'',location.pathname + location.search);   // (an old address: there were two layouts once)
home();
refresh();

// ---- without a mouse: the arrow keys and a gamepad, by the same rules as in the game (focus.js) ----
// device: what was used last, which the hints at the foot go by; style: whose gamepad
let device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'kbm', style = 'xbox', last = performance.now();
const nav = new Focus(() => { if (dialog.open) act('back'); }), buttons = new PadKeys(), first = () => (dialog.open ? null : document.body.classList.contains('gone') ? $('#gone button') : $('[data-action=play]'));
const rootNow = () => (dialog.open ? dialog : document.body.classList.contains('gone') ? $('#gone') : document.body);
function use(now) { if (now !== device) { device = now; hints(); } }
function hints() {
  const root = rootNow(), rows = hintsOn() && !keys?.busy ? footOf({ mode:device, style, e:nav.now(root), back:dialog.open ? 'Back' : '' }) : [];
  showFoot($('#keys'), rows); const foot = dialog.querySelector('.foot'); if (foot) showFoot(foot, rows);
}
document.addEventListener('focusin', hints);
document.addEventListener('pointerdown', e => use(e.pointerType==='touch' ? 'touch' : 'kbm'));
document.addEventListener('pointermove', e => { if (e.pointerType==='mouse' && (e.movementX || e.movementY)) use('kbm'); });
const arrows = { ArrowLeft:'left', ArrowRight:'right', ArrowDown:'down', ArrowUp:'up' };
document.addEventListener('keydown', e => {
  use('kbm');
  const way = arrows[e.key];
  if (!way || keys?.busy || (e.target.matches('input:not([type=range])') && way.length>4)) return;   // (left and right in a text are the text's own)
  e.preventDefault();
  nav.go(rootNow(), way, first());
  hints();
});
document.addEventListener('keydown', e => { if (e.key==='Enter' && e.target===document.body && !$('#playPanel').hidden) act('play'); });
const mobileMenu = mobileProfile(navigator, matchMedia('(pointer: coarse)').matches);
const pairButton = $('[data-action="pair"]');
pairButton.hidden = !!mobileMenu;
function poll(now) {
  if (!mobileMenu) splitButton(pairButton, !!pairMode, !!localMode(controllers()));
  const pad = Array.from(navigator.getGamepads?.() || []).find(p=>p?.connected), dt = Math.min(.1, (now - last) / 1000 || 0);
  last = now;
  if (pad) {
    if (PadKeys.used(pad)) { if (styleOf(pad.id)!==style) { style = styleOf(pad.id); device = ''; } use('pad'); }
    const pressed = buttons.read(pad, dt);
    if (!(pressed.length && padOpening()) && !keys?.busy) for (const key of pressed) { nav.go(rootNow(), key, first()); hints(); }   // (or the button is for the controls screen)
  } else if (device==='pad') use('kbm');
  requestAnimationFrame(poll);
}
hints();
requestAnimationFrame(poll);
