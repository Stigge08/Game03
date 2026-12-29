// Display exactly the saved scoreboard without connecting to a running game.
import { BattleHud } from './battlehud.js';
import { results } from './results.js';
import { Focus, PadKeys } from './focus.js';

function openReport() {
  const guest = new URLSearchParams(location.search).has('guest');
  const saved = JSON.parse(localStorage.getItem(guest ? 'game03.guest.lastReport' : 'game03.lastReport'));
  if (guest) saved.focusGuest = true;
  const { team, me, battle, squad, leaders } = saved;
  const people = new Map(saved.people), report = { players:new Map(saved.players), leaders };
  const board = document.querySelector('#board');
  document.body.className = 'archive';
  document.body.replaceChildren(board);
  board.hidden = false;
  const hud = new BattleHud(document.createElement('div'),board.querySelector('.halves'));
  const page = results({ team, id:me, battle, squad, statistics:report, last:{ players:people } },null,null,null,saved);
  hud.score(people,team,me,squad,report,battle);
  board.redrawPortraits = () => page.update();
  page.update();
  const back = document.createElement('button');
  back.textContent = 'Back to menu';
  back.onclick = () => location.assign('/');
  board.querySelector('.boardTop').append(back);
  back.focus();
  addEventListener('keydown', (e) => { if (e.key === 'Escape') back.click(); });
  const nav = new Focus(() => back.click()), buttons = new PadKeys();
  let last = performance.now();
  function tick(now) {
    const pad = Array.from(navigator.getGamepads?.() || []).find(Boolean);
    if (pad) for (const key of buttons.read(pad,(now-last)/1000)) nav.go(board,key,back);
    last = now;
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}
try { openReport(); } catch (error) {
  console.error(error);
  document.body.textContent = 'This match report could not be opened. ';
  const link = document.createElement('a');
  link.href = '/';
  link.textContent = 'Back to menu';
  document.body.append(link);
}
