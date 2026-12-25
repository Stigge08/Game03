// The buttons on a touch screen. The stick and looking around are the engine's (setupTouch); this adds what a finger
// can press. Fire also looks around while held, so one thumb can do both.
import { CMD } from '../../shared/sim.js';

const svg = (d, fill = '') => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/>${fill ? `<path class="f" d="${fill}"/>` : ''}</svg>`;
const ICONS = {
  fire: svg('M12 2v5M12 17v5M2 12h5M17 12h5', 'M12 9.4a2.6 2.6 0 1 0 0 5.2 2.6 2.6 0 0 0 0-5.2z'),
  aim: svg('M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 1.5v6M12 16.5v6M1.5 12h6M16.5 12h6'),
  jump: svg('M5 13l7-7 7 7M5 19l7-7 7 7'), crouch: svg('M5 5l7 7 7-7M5 11l7 7 7-7'),
  reload: svg('M19.5 9A8 8 0 1 0 20 13.5M20 4v5.5h-5.5'),
  talk: svg('M6 21V4M6 4h11l-2.500 4 2.500 4H6'),
  menu: svg('M4 7h16M4 12h16M4 17h16'), map: svg('M3 6l6-2.5 6 2.5 6-2.5v14.5l-6 2.5-6-2.5-6 2.5zM9 3.5V18M15 6v14.5'),
};
const HOLD = ['fire', 'jump', 'use', 'talk'];

export function touchButtons(root, input, { menu }) {
  const act = {
    aim: () => { input.finger.aim = !input.finger.aim; }, crouch: () => input.do('crouch'), reload: () => input.do('cmd', CMD.RELOAD), grenade: () => input.do('cmd', CMD.GRENADE),
    menu, map: () => input.do('map'), use: () => input.do('cmd', CMD.USE),
  };
  const names = { fire: 'Fire', aim: 'Aim', jump: 'Jump, hold to vault', crouch: 'Crouch, hold to lie down', reload: 'Reload', grenade: 'Throw a grenade', menu: 'Menu', map: 'Map', use: 'Use', talk: 'To your squad: the flag you look at. Hold to answer' }, all = {};
  for (const k in names) {
    const b = (all[k] = document.createElement('button')); b.type = 'button'; b.className = `t ${k}`; b.setAttribute('aria-label', names[k]); b.innerHTML = ICONS[k] || ''; root.append(b); b.classList.toggle('order', k === 'talk'); if (k === 'use' || k === 'talk') b.hidden = true;
    b.addEventListener('touchstart', (e) => { e.preventDefault(); b.classList.add('down'); if (HOLD.includes(k)) input.finger[k] = true; else if (k !== 'menu' && k !== 'map') act[k](); if (k === 'crouch') input.finger.low = true; if (k === 'use') act.use(); if (k === 'fire' || k === 'talk') input.startTouchLook({ changedTouches: e.targetTouches }); }, { passive: false });
    const up = (e) => { b.classList.remove('down'); if (k === 'crouch') input.finger.low = false; if (HOLD.includes(k)) input.finger[k] = false; else if (e.type === 'touchend' && (k === 'menu' || k === 'map')) act[k](); };   // (a menu opens as the finger leaves: it shouldn't land on something in it)
    b.addEventListener('touchend', (e) => { e.preventDefault(); up(e); }); b.addEventListener('touchcancel', up); b.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  all.grenade.onclick = act.grenade;
  input.setupTouch(root); input.canvas.addEventListener('touchend', (e) => e.preventDefault());   // (no made-up mouse click after a tap)
  const was = {};
  return { all, show(state) { for (const k in state) if (was[k] !== state[k]) { was[k] = state[k]; if (k === 'use') { all.use.hidden = !state.use; all.use.textContent = state.use || ''; } else if (k === 'talk') all.talk.hidden = !state.talk; else all[k].classList.toggle('on', state[k]); } }, let: () => { Object.assign(input.finger, { jump: false, fire: false, aim: false, use: false, low: false, talk: false }); } };
}
