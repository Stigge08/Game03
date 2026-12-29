// The controls screen, the same in the main menu (menu.js) and in the game (main.js): a drawing of the keyboard, the gamepad or
// the touch screen that says what everything does, the choices that go with it, and the list where a key or button is changed.
// What is set is kept at once (bindings.js, input-settings.js); in the game it holds from that moment.
import { ACTION, CTRL, GROUPS, keyName, learnLayout, padName, save } from './bindings.js';
import { INPUT_MODES, STEPS, helpStep, keepHelp, preferenceKey, preferences } from './input-settings.js';
import { ICONS, NAMES, TEXT } from './touch.js';
import { HINTS, hintsOn } from './focus.js';

const el = (tag, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }, button = (cls, text) => { const b = el('button', cls, text); b.type = 'button'; return b; };
const K = (s) => s.split(' ').map((k) => { const [code, wide] = k.split('*'); return [/^[A-Z]$/.test(code) ? `Key${code}` : /^\d$/.test(code) ? `Digit${code}` : code, Number(wide || 1)]; });
const BOARD = [K('Escape*1 1 2 3 4 5 6 7 8 9 0 Minus Equal Backspace*1.6'), K('Tab*1.5 Q W E R T Y U I O P BracketLeft BracketRight Enter*1.1'), K('CapsLock*1.8 A S D F G H J K L Semicolon Quote Backslash*1.8'), K('ShiftLeft*1.3 IntlBackslash Z X C V B N M Comma Period Slash ShiftRight*2.3'), K('ControlLeft*1.5 AltLeft*1.5 Space*5.6 AltRight*1 ControlRight*1 ArrowLeft ArrowUp ArrowDown ArrowRight')];
const MOUSE = ['Mouse0', 'Mouse2', 'WheelUp', 'WheelDown', 'Mouse1', 'Mouse3', 'Mouse4'], LEFT = [6, 4, 10, 12, 14, 15, 13, 8], RIGHT = [7, 5, 3, 1, 0, 2, 11, 9];
const PAD_ART = `<svg viewBox="0 0 220 150" aria-hidden="true"><path class="body" d="M62 26h96c26 0 40 22 47 58 6 32-1 52-17 52-17 0-24-22-40-28H72c-16 6-23 28-40 28-16 0-23-20-17-52 7-36 21-58 47-58z"/><path d="M52 24c2-10 8-14 20-14h12v14M168 24c-2-10-8-14-20-14h-12v14"/><circle cx="66" cy="52" r="14"/><circle cx="66" cy="52" r="7"/><circle cx="134" cy="86" r="14"/><circle cx="134" cy="86" r="7"/><path d="M80 78h10v9h9v10h-9v9H80v-9h-9V87h9z"/><circle cx="156" cy="38" r="6"/><circle cx="170" cy="52" r="6"/><circle cx="156" cy="66" r="6"/><circle cx="142" cy="52" r="6"/><path d="M94 50h8M118 50h8"/></svg>`;

// root: an empty element. map: Bindings; input: the game's Controls, if it runs. mode: 'kbm', 'pad' or 'touch' to begin with; style: whose
// gamepad; second(): the controls of the other player in split screen; test: can things be put down for testing here? ctrl(): 'on', 'full' or '' (Controls.ctrl)
export function controlsScreen(root, { map, input = null, mode = 'kbm', style = 'xbox', test = false, ctrl = () => 'on', onHints = () => {}, second = () => null }) {
  root.classList.add('cs'); let tab = mode, wait = null, freed = 0, lit = null; const own = input?.preferences ?? preferences(), groups = GROUPS.filter(([g]) => test || g !== 'Testing'), rows = [];
  const tabs = el('div', 'tabs'), art = el('div', 'art'), picks = el('div', 'picks'), say = el('p', 'said'), list = el('div', 'groups'), foot = el('div', 'foot'), again = button('', ''); say.setAttribute('role', 'status'); foot.append(again); root.replaceChildren(tabs, art, picks, say, list, foot);
  for (const { device, label } of INPUT_MODES) { const b = button('', label); b.dataset.tab = device; b.onclick = () => { stop(); tab = device; draw(); }; tabs.append(b); }
  const names = (b) => Object.keys(map.pad).filter((id) => map.pad[id] === b).map((id) => ACTION[id].onPad?.[1] ?? ACTION[id].short).join(', ') || 'Nothing yet', tint = (id) => `g${GROUPS.findIndex(([g]) => g === ACTION[id].group)}`;
  const called = (a) => (tab === 'pad' && a.onPad?.[0]) || a.name;   // (a button may do more than the key)
  const get = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, put = (k, v) => { try { localStorage.setItem(k, v); } catch { /* (it holds until the page is closed) */ } };

  // ---- the drawings ----
  function key(code, wide) { const id = code === 'Escape' ? '' : map.of(code), live = id && (test || ACTION[id].group !== 'Testing'), k = el('div', `key ${live ? tint(id) : ''}`); k.dataset.code = code; k.style.flexGrow = wide; k.append(el('b', '', code === 'Escape' ? 'Esc' : code === 'CapsLock' ? '' : keyName(code).replace(/^Right (?=[SCA])/, 'R ').replace(/ mouse$/, '')), el('span', '', code === 'Escape' ? 'Menu' : live ? ACTION[id].short : '')); if (live) k.title = ACTION[id].name; return k; }
  function picture() {
    if (tab === 'kbm') { const board = el('div', 'board'); for (const line of BOARD) { const r = el('div', 'line'); r.append(...line.map(([c, w]) => key(c, w))); board.append(r); } const mouse = el('div', 'mouse'); mouse.append(...MOUSE.filter((c, i) => i < 5 || map.of(c)).map((c) => key(c, 1))); art.replaceChildren(board, mouse); }
    else if (tab === 'pad') { const side = (l, cls) => { const d = el('div', `side ${cls}`); for (const b of l) { const r = el('div', 'call'), id = Object.keys(map.pad).find((q) => map.pad[q] === b); r.dataset.pad = b; if (id) r.classList.add(tint(id)); r.append(el('kbd', '', padName(b, style)), el('span', '', b === 9 ? 'Menu' : names(b))); d.append(r); } const s = el('div', 'call'); s.append(el('kbd', '', cls === 'l' ? 'Left stick' : 'Right stick'), el('span', '', cls === 'l' ? 'Move' : 'Look')); d.prepend(s); return d; }, m = el('div', 'pic'); m.innerHTML = PAD_ART; art.replaceChildren(side(LEFT, 'l'), m, side(RIGHT, 'r')); }
    else { const f = el('div', 'fingers'), row = (html, text) => { const r = el('div', 'finger'), i = el('i'); i.innerHTML = html; r.append(i, el('span', '', text)); f.append(r); }; row('◐', 'Left part of the screen: move. Push far up to sprint'); row('↔', 'Right part of the screen: look around'); for (const k in NAMES) if (!['use'].includes(k)) row(ICONS[k] || TEXT[k] || '', NAMES[k]); row('Use', 'Use, get in or out, hold to help someone up'); art.replaceChildren(f); }
    art.className = `art ${tab}`;
  }
  // ---- the choices ----
  function choose() {
    picks.replaceChildren(); const speed = el('label', 'pick', 'Look speed '), out = el('output'), bar = el('input'); bar.type = 'range'; bar.min = 0.2; bar.max = 3; bar.step = 0.05; bar.value = input ? input.sens : get('game03.sens', 1); out.textContent = Number(bar.value).toFixed(2); bar.oninput = () => { out.textContent = Number(bar.value).toFixed(2); put('game03.sens', bar.value); if (input) input.sens = Number(bar.value); }; speed.append(out, bar); picks.append(speed);
    const pair = (label, options, now, set) => { const d = el('div', options.length > 2 ? 'pick three' : 'pick'); d.setAttribute('role', 'group'); d.setAttribute('aria-label', label); d.append(el('span', '', label)); const show = (v) => { for (const b of d.querySelectorAll('button')) { b.setAttribute('aria-pressed', b.textContent === v); b.classList.toggle('on', b.textContent === v); } }; for (const o of options) { const b = button('', o); b.onclick = () => { set(o); show(o); }; d.append(b); } show(now); picks.append(d); };
    pair('Look up by', ['Pushing up', 'Pushing down'], (input ? input.invertY : get('game03.invert', '0') === '1') ? 'Pushing down' : 'Pushing up', (v) => { const on = v === 'Pushing down'; put('game03.invert', on ? '1' : '0'); if (input) input.invertY = on; });
    for (const [a, label] of [['aim', 'Aim'], ['sprint', 'Sprint']]) pair(label, ['Hold', 'Toggle'], own[tab][a] ? 'Toggle' : 'Hold', (v) => { own[tab][a] = v === 'Toggle'; put(preferenceKey(tab, a), v); input?.clearActions(); });
    if (tab === 'pad') for (const [q, guest] of [[input, false], [second(), true]]) if (q || !guest) pair(guest ? 'Aim help, player 2' : 'Aim help', STEPS.map((s) => s.name), STEPS[helpStep(guest)].name, (v) => { const k = STEPS.findIndex((s) => s.name === v); keepHelp(k, guest); if (q?.aimHelp) q.aimHelp.step = k; });
    pair('Button hints', ['On', 'Off'], hintsOn() ? 'On' : 'Off', (v) => { put(HINTS, v === 'On' ? '1' : '0'); onHints(); });
  }
  // ---- the list ----
  function build() {
    rows.length = 0; list.hidden = foot.hidden = tab === 'touch'; list.replaceChildren(); if (tab === 'touch') { tell('The buttons on a touch screen stay where they are.'); return; }
    for (const [name, all] of groups) { const some = all.filter((a) => tab === 'kbm' || a.pad !== null); if (!some.length) continue; const g = el('section', `g${GROUPS.findIndex(([q]) => q === name)}`); g.append(el('h3', '', name)); for (const a of some) { const r = el('div', 'act'), what = el('div', 'what', called(a)), box = el('div', 'keys'); if (a.note && (tab === 'pad' || !/gamepad/.test(a.note))) what.append(el('small', '', a.note)); if (a.id === 'duck') what.append(el('small', 'ctrl'));
      const keys = (tab === 'kbm' ? [0, 1] : [0]).map((i) => { const b = button('bind'); b.onclick = () => ask(a, i, b); b.onfocus = b.onmouseenter = () => light(tab === 'kbm' ? map.keys[a.id][i] : map.pad[a.id]); b.onblur = b.onmouseleave = () => light(null); return b; }); box.append(...keys); r.append(what, box); g.append(r); rows.push({ a, r, keys, note: what.querySelector('.ctrl') }); } list.append(g); }
    tell(tab === 'kbm' ? 'Choose a key to change it. Each action can have two.' : 'Choose a button to change it. Two actions always trade places.');
  }
  const light = (what) => { lit?.classList.remove('lit'); lit = what === null || what === undefined ? null : art.querySelector(tab === 'kbm' ? `[data-code="${what}"]` : `[data-pad="${what}"]`); lit?.classList.add('lit'); };
  const tell = (t, bad = false) => { say.textContent = t; say.classList.toggle('bad', bad); };
  // the names on the keys, in place: whoever goes through them with a gamepad keeps their place
  function label() {
    for (const { a, r, keys, note } of rows) { keys.forEach((b, i) => { const text = tab === 'kbm' ? keyName(map.keys[a.id][i]) : padName(map.pad[a.id], style); b.textContent = text || (i ? '+' : 'None'); b.classList.toggle('empty', !text); b.setAttribute('aria-label', `${called(a)}: ${text || 'no key'}${i ? ', second key' : ''}. Change`); }); r.classList.toggle('none', tab === 'kbm' && !map.keys[a.id][0]); if (note) note.textContent = map.keys[a.id].some((c) => CTRL.includes(c)) ? { on: '', full: 'Ctrl works in full screen only', '': 'Ctrl is not free in this browser: choose another key' }[ctrl()] : ''; }
    again.textContent = tab === 'pad' ? 'Back to the standard buttons' : 'Back to the standard keys'; again.classList.remove('sure'); picture();
  }
  function draw() { for (const b of tabs.children) { b.classList.toggle('on', b.dataset.tab === tab); b.setAttribute('aria-pressed', b.dataset.tab === tab); } choose(); build(); label(); }
  const keep = () => { save(map); input?.remap(); label(); };
  again.onclick = () => { if (!again.classList.contains('sure')) { again.classList.add('sure'); again.textContent = 'Press once more to set everything back'; return; } map.reset(tab === 'pad' ? 'pad' : 'keys'); keep(); tell('Everything is as it was at first.'); };

  // ---- waiting for a key ----
  function ask(a, i, b) { stop(); wait = { a, i, b, pad: tab === 'pad', free: false, until: performance.now() + 10000 }; b.classList.add('wait'); b.textContent = '…'; tell(wait.pad ? `${called(a)}: press a button on the gamepad. Menu or Esc keeps it as it was.` : `${a.name}: press a key or a mouse button, or turn the wheel. Esc keeps it as it was, Delete leaves it empty.`); requestAnimationFrame(look); }
  function stop(text = '', bad = false) { if (!wait) return; wait.b.classList.remove('wait'); wait = null; freed = performance.now(); label(); if (text) tell(text, bad); }
  function done({ ok, from, got }, code) {
    const { a, pad } = wait, name = (c) => (pad ? padName(c, style) : keyName(c)); if (!ok) { tell(CTRL.includes(code) ? 'Ctrl can only be for “Crouch while held”: together with W it would close the page. Try another key.' : 'The browser or the computer keeps that one for itself. Try another.', true); return; }
    stop(); keep(); tell(`“${called(a)}” is now on ${name(code)}.` + (from ? got === null ? ` “${ACTION[from].name}” has no key now.` : ` “${called(ACTION[from])}” is on ${name(got)}.` : ''), from !== undefined && got === null);
  }
  function look() {   // the gamepad, while a key is waited for: whatever is held must be let go first
    if (!wait) return; if (performance.now() > wait.until || !root.isConnected || !root.getClientRects().length) return stop('Nothing was pressed: it is as it was.'); const g = [...(navigator.getGamepads?.() || [])].find((p) => p?.connected), on = g ? g.buttons.findIndex((b) => b.pressed) : -1;
    if (on < 0) wait.free = true; else if (wait.free) { if (!wait.pad ? on === 1 : on === 9) stop('It is as it was.'); else if (wait.pad) { wait.free = false; done(map.setPad(wait.a.id, on), on); } } requestAnimationFrame(look);
  }
  const mine = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
  const hear = {
    keydown(e) { if (!wait) return; mine(e); if (e.repeat) return; if (e.code === 'Escape') return stop('It is as it was.'); if (wait.pad) return; if (e.code === 'Delete') { map.clear(wait.a.id, wait.i); const { a } = wait; stop(); keep(); if (!map.keys[a.id][0]) tell(`“${a.name}” has no key now.`, true); return; } done(map.setKey(wait.a.id, wait.i, e.code), e.code); },
    mousedown(e) { if (!wait) return; mine(e); if (wait.pad) return stop('It is as it was.'); hear.swallow = performance.now() + 500; const c = `Mouse${e.button}`; done(map.setKey(wait.a.id, wait.i, c), c); },
    wheel(e) { if (!wait || wait.pad || !e.deltaY) return; mine(e); const c = e.deltaY > 0 ? 'WheelDown' : 'WheelUp'; done(map.setKey(wait.a.id, wait.i, c), c); },
    touchstart() { stop('It is as it was.'); },
  }, late = (e) => { if (wait || performance.now() < (hear.swallow || 0)) mine(e); };   // (the click, and the page's own menu, that follow the button)
  for (const t of ['keydown', 'mousedown', 'wheel', 'touchstart']) addEventListener(t, hear[t], { capture: true, passive: false }); for (const t of ['click', 'contextmenu', 'auxclick', 'mouseup']) addEventListener(t, (e) => { if (t !== 'mouseup' || e.button > 2) late(e); }, true);
  learnLayout(() => { if (!wait && root.isConnected) label(); }); draw();
  // busy: a key is waited for, or was a moment ago: what is pressed is not for the menus
  return { draw(m, s = style) { stop(); style = s; if (m) tab = m; draw(); }, stop, get waiting() { return !!wait; }, get busy() { return !!wait || performance.now() - freed < 250; } };
}
