// Which key, mouse button or gamepad button does what: the one list of actions, with what they are set to at first, and what the
// player has changed. The controls (controls.js), the help, every hint on the screen and the controls screen
// (controls-screen.js) all read it, so they can't say different things. No page needed: tests run it alone.
import { PAD } from '../../fieldkit/input/devices.js';

// keys: what the browser calls them (KeyboardEvent.code), or Mouse0 (left), Mouse1 (middle), Mouse2 (right), Mouse3 and on, WheelUp, WheelDown. At most two each.
// pad: the button's number (PAD in the engine); without one a gamepad has no button for it. short: what stands on the key in the drawing
// onPad: [name, short] where the button does more than the key, or something else. as: on a gamepad this is done with the button of that other action
const A = (id, name, short, keys, pad = null, note = '', { onPad = null, as = null } = {}) => ({ id, name, short, keys, pad, note, onPad, as });
export const GROUPS = [
  ['Moving', [A('forward', 'Forward', 'Forward', ['KeyW', 'ArrowUp']), A('back', 'Back', 'Back', ['KeyS', 'ArrowDown']), A('left', 'Left', 'Left', ['KeyA', 'ArrowLeft']), A('right', 'Right', 'Right', ['KeyD', 'ArrowRight']),
    A('sprint', 'Sprint, or hold your breath while aiming', 'Sprint', ['ShiftLeft', 'ShiftRight'], 10), A('jump', 'Jump, hold to vault', 'Jump', ['Space'], 0, 'Also the parachute, the handbrake in a car, and up in a helicopter'), A('crouch', 'Crouch, hold to lie down', 'Crouch', ['KeyC'], 1, 'Also down in a helicopter'), A('duck', 'Crouch while held', 'Crouch', ['ControlLeft', 'ControlRight']), A('lie', 'Lie down', 'Lie', ['KeyZ']), A('walk', 'Walk', 'Walk', ['AltLeft'])]],
  ['Fighting', [A('fire', 'Fire', 'Fire', ['Mouse0'], 7, 'On a gamepad also the gas in a car, and up when you fly a helicopter'), A('aim', 'Aim', 'Aim', ['Mouse2'], 6, 'Also changes between breach pack and detonator. On a gamepad also the brake in a car, and down when you fly a helicopter'), A('reload', 'Reload', 'Reload', ['KeyR'], null), A('grenade', 'Throw a grenade', 'Grenade', ['KeyG'], 4, 'On a gamepad hold it for a smoke grenade'), A('smoke', 'Throw a smoke grenade', 'Smoke', ['KeyJ'], null, '', { as: 'grenade' })]],
  ['Weapons and equipment', [A('next', 'Next weapon, or next seat in a car', 'Next', ['WheelDown'], null, '', { as: 'last' }), A('prev', 'Weapon before', 'Before', ['WheelUp']), A('doors', 'Side doors of a transport helicopter', 'Doors', ['KeyN'], null, 'For everyone aboard but the pilot', { as: 'grenade' }), A('last', 'Last weapon', 'Last', ['KeyQ'], 3, 'On a gamepad also the next seat in a car, and closer or back with the long rifle', { onPad: ['Last weapon used', 'Last weapon'] }), A('rifle', 'Your class’s gun', 'Gun', ['Digit1'], 14), A('pistol', 'Pistol', 'Pistol', ['Digit2'], 12), A('launcher', 'Launcher', 'Launcher', ['Digit3'], 15), A('tool', 'Throw a medpack or ammo pack, or take out the repair tool', 'Tool', ['Digit4'], 11, 'On a gamepad also the horn in a car', { onPad: ['Throw a medpack or ammo pack; repair tool or binoculars: take out, put away', 'Tool, binoculars'] }), A('binoculars', 'Binoculars', 'Binocs', ['Digit5', 'KeyB'], null, '', { as: 'tool' }), A('gadget', 'Breach pack and detonator, proximity bomb, or sentry gun; flying a transport helicopter, its ramp', 'Equipment', ['KeyV'], 13), A('stow', 'Put away', 'Put away', ['KeyX'])]],
  ['Together', [A('flashlight', 'Automatic night flashlight on or off', 'Flashlight', ['KeyL']), A('use', 'Use, spot with binoculars, hold to help up', 'Use', ['KeyE'], 2, 'On a gamepad it reloads when there is nothing to use'), A('talk', 'Request aid or a ride, order squad, hold to answer', 'Squad', ['KeyF'], 5, 'On a gamepad it fires the rockets when you fly a helicopter')]],
  ['Screens', [A('map', 'Map and squads', 'Map', ['KeyM'], 8), A('score', 'Score, while held', 'Score', ['Tab']), A('weather', 'Time and weather', 'Weather', ['KeyT']), A('graphics', 'Graphics', 'Graphics', ['KeyO']), A('help', 'Show or hide the help', 'Help', ['KeyH'])]],
  ['Testing', [A('test', 'Reset shooting range', 'Testing', ['KeyP']), A('down', 'Go down', 'Go down', ['KeyK'])]],
];
export const ACTIONS = GROUPS.flatMap(([group, list]) => list.map((a) => Object.assign(a, { group }))), ACTION = Object.fromEntries(ACTIONS.map((a) => [a.id, a]));
export const CTRL = ['ControlLeft', 'ControlRight'], STORE = 'game03.keys', isMouse = (code) => /^(Mouse\d|Wheel)/.test(code);
// Never to be chosen: what the browser or the computer keeps for itself. (Ctrl only ever crouches while held: with W it would close the page)
export const taken = (code, id) => !code || code === 'Escape' || /^(F\d+|Meta|OS|CapsLock|NumLock|ScrollLock|ContextMenu|PrintScreen|Pause|Power|Fn|Unidentified|Audio|Media|Browser|Launch)/.test(code) || (CTRL.includes(code) && id !== 'duck');
// The button of an action on a gamepad, also of one that has none of its own
export const padOf = (map, id) => map.pad[id] ?? map.pad[ACTION[id]?.as];
// (13, the cross down: the sentry gun, the breach pack and the proximity bomb, all as `gadget`; `aim` goes between the breach pack and its detonator)
const PADS = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15]);   // (Menu, 9, always opens the menu)

export class Bindings {
  // saved: what was kept (text or null). Whatever in it makes no sense is left out
  constructor(saved = null) {
    this.keys = {}; this.pad = {}; let own = {}; try { own = JSON.parse(saved) || {}; } catch { /* (not ours) */ } const used = new Set(), pads = new Set();
    for (const a of ACTIONS) { const k = own.keys?.[a.id]; if (Array.isArray(k)) this.keys[a.id] = [0, 1].map((i) => { const c = typeof k[i] === 'string' && !taken(k[i], a.id) && !used.has(k[i]) ? k[i] : null; if (c) used.add(c); return c; }); const p = own.pad?.[a.id]; if (a.pad !== null && PADS.has(p) && !pads.has(p)) { this.pad[a.id] = p; pads.add(p); } }
    for (const a of ACTIONS) this.keys[a.id] ??= [0, 1].map((i) => (a.keys[i] && !used.has(a.keys[i]) ? a.keys[i] : null));
    // (every button does one thing: whoever's own is taken gets one that is left)
    const wait = ACTIONS.filter((a) => a.pad !== null && this.pad[a.id] === undefined); for (const a of wait) if (!pads.has(a.pad)) { this.pad[a.id] = a.pad; pads.add(a.pad); } for (const a of wait) if (this.pad[a.id] === undefined) { const p = [...PADS].find((q) => !pads.has(q)); this.pad[a.id] = p; pads.add(p); }
    this.work();
  }
  work() { this.by = new Map(); for (const a of ACTIONS) for (const c of this.keys[a.id]) if (c) this.by.set(c, a.id); }
  text() { const keys = {}, pad = {}; for (const a of ACTIONS) { if ([0, 1].some((i) => (a.keys[i] ?? null) !== this.keys[a.id][i])) keys[a.id] = this.keys[a.id]; if (a.pad !== null && this.pad[a.id] !== a.pad) pad[a.id] = this.pad[a.id]; } return Object.keys(keys).length || Object.keys(pad).length ? JSON.stringify({ keys, pad }) : null; }
  get changed() { return this.text() !== null; }
  // the action a key does, or undefined
  of(code) { return this.by.get(code); }
  // Key `code` for action `id`, as its first (0) or other (1). Whoever had it gets what was there before, if anything. Returns
  // { ok, from: the action that lost it, got: what that one has instead, or null }
  setKey(id, i, code) {
    if (taken(code, id)) return { ok: false }; const mine = this.keys[id], had = mine[i], from = this.by.get(code); if (had === code) return { ok: true };
    if (from === id) { mine[1 - i] = had; mine[i] = code; this.work(); return { ok: true }; }
    let got = null; if (from) { const l = this.keys[from], k = l.indexOf(code); got = had && !taken(had, from) ? had : null; l[k] = got; if (!l[0] && l[1]) { [l[0], l[1]] = [l[1], null]; } got ??= l[0]; }
    mine[i] = code; this.work(); return { ok: true, from, got };
  }
  clear(id, i) { const l = this.keys[id]; l[i] = null; if (!l[0] && l[1]) [l[0], l[1]] = [l[1], null]; this.work(); }
  // on a gamepad two actions always change places, so none is ever without a button
  setPad(id, b) { if (!PADS.has(b) || this.pad[id] === undefined) return { ok: false }; const from = ACTIONS.find((a) => this.pad[a.id] === b)?.id, had = this.pad[id]; if (from === id) return { ok: true }; if (from) this.pad[from] = had; this.pad[id] = b; return { ok: true, from, got: had }; }
  // back to how it was at first. which: 'keys' or 'pad'
  reset(which) { const { keys, pad } = new Bindings(); if (which === 'keys') this.keys = keys; else this.pad = pad; this.work(); }
}
export const load = () => { let t = null; try { t = localStorage.getItem(STORE); } catch { /* no storage */ } return new Bindings(t); };
export const save = (b) => { const t = b.text(); try { if (t) localStorage.setItem(STORE, t); else localStorage.removeItem(STORE); } catch { /* (it holds until the page is closed) */ } };

// ---- names ----
const NAMES = { Mouse0: 'Left mouse', Mouse1: 'Middle mouse', Mouse2: 'Right mouse', WheelUp: 'Wheel up', WheelDown: 'Wheel down', Space: 'Space', Tab: 'Tab', Enter: 'Enter', Backspace: 'Backspace', Delete: 'Delete', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', ShiftLeft: 'Shift', ShiftRight: 'Right Shift', ControlLeft: 'Ctrl', ControlRight: 'Right Ctrl', AltLeft: 'Alt', AltRight: 'Right Alt',
  Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: '\'', Backquote: '`', Backslash: '\\', Comma: ',', Period: '.', Slash: '/', IntlBackslash: '<' };
// What is printed on the key: with another alphabet or layout than the American the browser may know it (Å, Ö, or Z where Y stands)
let layout = null; export const learnLayout = async (then) => { try { layout = await navigator.keyboard.getLayoutMap(); then?.(); } catch { /* (only some browsers) */ } };
export function keyName(code) { if (!code) return ''; const l = NAMES[code]?.length > 1 && !/^Arrow/.test(code) ? null : layout?.get?.(code); return l && l.trim() ? l.toUpperCase() : NAMES[code] ?? (/^Key./.test(code) ? code.slice(3) : /^Digit./.test(code) ? code.slice(5) : /^Numpad/.test(code) ? `Num ${code.slice(6)}` : /^Mouse/.test(code) ? `Mouse ${Number(code.slice(5)) + 1}` : code); }
export const padName = (b, style = 'xbox') => (typeof b === 'number' ? PAD[style][b] : b);
