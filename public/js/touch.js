// The buttons on a touch screen. The stick and looking around are the engine's (setupTouch); this adds what a finger
// can press. Fire also looks around while held, so one thumb can do both.
import { CMD } from '../../shared/sim.js';
import { HELD } from './controls.js';

const svg = (d, fill = '') => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/>${fill ? `<path class="f" d="${fill}"/>` : ''}</svg>`;
export const ICONS = {
  fire: svg('M12 2v5M12 17v5M2 12h5M17 12h5', 'M12 9.4a2.6 2.6 0 1 0 0 5.2 2.6 2.6 0 0 0 0-5.2z'),
  aim: svg('M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 1.5v6M12 16.5v6M1.5 12h6M16.5 12h6'),
  jump: svg('M5 13l7-7 7 7M5 19l7-7 7 7'), crouch: svg('M5 5l7 7 7-7M5 11l7 7 7-7'),
  reload: svg('M19.5 9A8 8 0 1 0 20 13.5M20 4v5.5h-5.5'),
  grenade: svg('M12 8.500a5.500 6 0 1 0 0 12 5.500 6 0 0 0 0-12zM10 8.500V5.500h4v3M14 5.500l4 1.500v5'),
  talk: svg('M6 21V4M6 4h11l-2.500 4 2.500 4H6'),
  menu: svg('M4 7h16M4 12h16M4 17h16'), map: svg('M3 6l6-2.5 6 2.5 6-2.5v14.5l-6 2.5-6-2.5-6 2.5zM9 3.5V18M15 6v14.5'),
};
// (what they say, also on the controls screen)
export const TEXT = { sprint: 'Run', breath: 'Steady', seat: 'Seat', stow: 'Stow', last: 'Last', zoom: 'Zoom', ramp: 'Ramp', doors: 'Doors' };
export const NAMES = { sprint: 'Sprint', breath: 'Hold breath', seat: 'Next seat', stow: 'Put away weapon', last: 'Last weapon', zoom: 'Change scope zoom', ramp: 'Ramp of the helicopter', doors: 'Side doors of the helicopter', fire: 'Fire', aim: 'Aim', jump: 'Jump, hold to vault', crouch: 'Crouch, hold to lie down', reload: 'Reload', grenade: 'Throw a grenade, hold for smoke', menu: 'Menu', map: 'Map', use: 'Use', talk: 'Request help or select a squad flag. Hold to answer' };
const HOLD = ['fire', 'aim', 'sprint', 'breath', 'jump', 'use', 'talk'];

export function touchButtons(root, input, { menu }) {
  const act = {
    seat: () => input.do('turn', 1), stow: () => input.do('take', 0), last: () => input.do('last'), zoom: () => input.do('zoom', 0), ramp: () => input.do('gadget'), doors: () => input.do('cmd', CMD.DOORS), crouch: () => input.do('crouch'), reload: () => input.do('cmd', CMD.RELOAD), grenade: () => input.do('cmd', CMD.GRENADE),
    menu, map: () => input.do('map'), use: () => input.do('cmd', CMD.USE),
  };
  const text = TEXT, names = NAMES, all = {}; let hold = 0;   // (the grenade button: let go soon a grenade, held a smoke grenade)
  for (const k in names) {
    const b = (all[k] = document.createElement('button')); b.type = 'button'; b.className = `t ${k}`; b.setAttribute('aria-label', names[k]); b.innerHTML = ICONS[k] || text[k] || ''; root.append(b); b.classList.toggle('order', k === 'talk'); if (['use', 'talk', 'breath', 'seat', 'zoom', 'ramp', 'doors'].includes(k)) b.hidden = true;
    b.addEventListener('touchstart', (e) => { e.preventDefault(); b.classList.add('down'); if (HOLD.includes(k)) input.finger[k] = true; else if (k === 'grenade') hold = setTimeout(() => { hold = 0; input.do('cmd', CMD.SMOKE); }, HELD); else if (k !== 'menu' && k !== 'map') act[k](); if (k === 'crouch') input.finger.low = true; if (k === 'use') act.use(); if (k === 'fire' || k === 'aim' || k === 'talk') input.startTouchLook({ changedTouches: e.targetTouches }); }, { passive: false });
    const up = (e) => { b.classList.remove('down'); if (k === 'grenade' && hold) { clearTimeout(hold); hold = 0; if (e.type === 'touchend') act.grenade(); } if (k === 'crouch') input.finger.low = false; if (HOLD.includes(k)) input.finger[k] = false; if (k === 'talk' && e.type === 'touchcancel') input.talk.drop(); else if (e.type === 'touchend' && (k === 'menu' || k === 'map')) act[k](); };   // (a menu opens as the finger leaves: it shouldn't land on something in it)
    b.addEventListener('touchend', (e) => { e.preventDefault(); up(e); }); b.addEventListener('touchcancel', up); b.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  all.grenade.onclick = act.grenade;
  input.setupTouch(root); input.canvas.addEventListener('touchend', (e) => e.preventDefault());   // (no made-up mouse click after a tap)
  const was = {};
  return { all, show(state) { for (const k in state) if (was[k] !== state[k]) { was[k] = state[k]; if (k === 'use') { all.use.hidden = !state.use; all.use.textContent = state.use || ''; } else if (k === 'talk') all.talk.hidden = !state.talk; else if (['breath', 'seat', 'zoom', 'ramp', 'doors'].includes(k)) all[k].hidden = !state[k]; else all[k].classList.toggle('on', state[k]); } }, let: () => { Object.assign(input.finger, { jump: false, fire: false, aim: false, sprint: false, breath: false, use: false, low: false, talk: false }); } };
}
