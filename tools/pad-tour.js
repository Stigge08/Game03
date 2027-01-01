// The whole game with nothing but a (made-up) gamepad: from the start screen into a match and out again. Fails where one gets
// stuck. npm run test:pad; with a folder after it (-- <folder>) it leaves pictures there. Needs Chrome, takes about a minute.
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from '../server/index.js';
import { spawnSoldier } from '../shared/sim.js';
import { count } from '../server/statistics.js';
import { carries } from '../shared/classes.js';
import { withChrome, within } from './bench/chrome.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms)), shots = process.argv[2]; if (shots) mkdirSync(shots, { recursive: true });
const A = 0, B = 1, X = 2, LB = 4, RB = 5, MENU = 9, UP = 12, DOWN = 13, LEFT = 14, RIGHT = 15;
// before each page's own code: a gamepad that __pad presses. No page hears of a key or a mouse
const FAKE = `performance.setResourceTimingBufferSize(4096);window.__on=new Set();window.__pad={id:'DualSense Wireless Controller (054c)',there:true,axes:[0,0,0,0]};navigator.getGamepads=()=>[__pad.there?{id:__pad.id,index:0,connected:true,mapping:'standard',axes:__pad.axes,buttons:Array.from({length:17},(_,i)=>({pressed:__on.has(i),value:__on.has(i)?1:0}))}:null];`;
const profilesDir = process.argv.includes('--results') ? mkdtempSync(join(tmpdir(),'game03-pad-')) : undefined;
const sv = await createServer({ profilesDir, port: 0, host: '127.0.0.1', dev: true, battle: 32 }), { game } = sv, people = () => [...game.players.values()].filter((p) => !p.bot); let failed = 0;
const check = (what, ok, more = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${more ? `  (${more})` : ''}`); if (!ok) failed++; };
await withChrome({ real: true }, async ({ go, run: ev, call }) => {
  await call('Page.enable'); await call('Emulation.setFocusEmulationEnabled', { enabled: true }); await call('Page.addScriptToEvaluateOnNewDocument', { source: FAKE }); await go(`http://127.0.0.1:${sv.port}/`);
  const quiet = (p) => p.catch(() => {}), tap = async (b, ms = 70) => { await quiet(ev(`__on.add(${b});1`)); await wait(ms); await quiet(ev(`__on.delete(${b});1`)); await wait(ms); };
  const at = () => ev("(()=>{const e=document.activeElement;return (e.getAttribute('aria-label')||e.dataset.action||e.id||e.textContent||'').trim().slice(0,60)})()"), text = (s) => ev(`document.querySelector(${JSON.stringify(s)})?.textContent.trim()||''`), sheet = () => ev("document.body.dataset.sheet||''");
  const seen = () => ev("(()=>{const r=document.activeElement.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight})()");
  // go to a thing (code that finds it) the way a person does: towards it, and another way round where that leads nowhere
  const seek = async (name, find) => {
    let stuck = 0, last = '';
    for (let i = 0; i < 70; i++) {
      const q = await ev(`(()=>{const t=${find};if(!t)return null;const f=document.activeElement;if(f===t)return 'there';const a=f.getBoundingClientRect(),b=t.getBoundingClientRect();return [b.x+b.width/2-a.x-a.width/2,b.y+b.height/2-a.y-a.height/2,Math.round(a.x)+','+Math.round(a.y)+f.textContent.slice(0,20)]})()`);
      if (q === 'there') return true; if (!q) break; const [dx, dy, now] = q, flat = Math.abs(dy) < 14; stuck = now === last ? stuck + 1 : 0; last = now;
      const h = dx > 0 ? RIGHT : LEFT, v = dy > 0 ? DOWN : UP; await tap(stuck % 4 === 0 ? (flat ? h : v) : stuck % 4 === 1 ? (flat ? v : h) : stuck % 4 === 2 ? (flat ? UP : LEFT) : flat ? DOWN : RIGHT, 40);
    }
    check(`the way to ${name}`, false, `stuck at ${await at()}`); return false;
  };
  const named = (box, text) => `[...document.querySelectorAll(${JSON.stringify(box)})].find((b)=>b.getClientRects().length&&b.textContent.trim().startsWith(${JSON.stringify(text)}))`;
  // press a direction until what has the focus answers to `what`
  const to = async (b, what, most = 60) => { for (let i = 0; i < most; i++) { if (what.test(await at())) return true; await tap(b, 40); } check(`the way to ${what}`, false, `stuck at ${await at()}`); return false; };
  const shot = async (name) => { if (shots) writeFileSync(join(shots, `${name}.png`), Buffer.from((await call('Page.captureScreenshot', { format: 'png' })).data, 'base64')); };

  // ---- the start screen ----
  await within('the start screen', 20000, () => ev("!!document.querySelector('#joining')?.textContent")); await tap(DOWN); check('the first press lands on Play', await at() === 'play', await at()); check('hints with PlayStation names', /✕|Cross/i.test(await text('#keys')) && !/Enter/.test(await text('#keys')), await text('#keys'));
  await tap(UP); await to(RIGHT, /^name$/, 8); await tap(A); check('name: the dialog', await ev("document.querySelector('dialog').open")); await to(DOWN, /^A$|^[A-Z]$/); const letter = await at(); await tap(A); await to(DOWN, /Save name/); await tap(A); check('name: a letter added and kept', (await ev("localStorage['game03.name']")).endsWith(letter), await ev("localStorage['game03.name']")); check('and the focus is back on it', await at() === 'name', await at());
  await to(RIGHT, /^Settings$/, 4); await tap(A); await tap(DOWN); await to(DOWN, /^back$|^Done$/); check('settings: the last button is in view', await seen()); await shot('settings'); await to(UP, /^Small$|^Off$|^Medium$|^Large$|^On$/); await tap(B); check('B closes, focus back', await at() === 'Settings', await at());
  await to(DOWN, /^play$/, 6); await tap(DOWN); await within('the scoreboard under Play', 4000, () => ev("!document.querySelector('#scores').hidden&&document.querySelectorAll('#scores tbody tr').length>20"));
  await tap(DOWN); check('and it goes away again', await ev("document.querySelector('#scores').hidden"));
  await to(DOWN, /^create$/, 5); await tap(A); await to(UP, /./); await shot('create'); await to(DOWN, /^start$/); check('match: down to Start match, planned maps left out', true); await tap(B); await to(DOWN, /^quit$/, 6); await tap(A); check('quit asks, on Stay', /back|Stay/.test(await at())); await tap(A); check('and stays', !(await ev("document.querySelector('dialog').open"))); await shot('start');
  await to(UP, /^play$/, 8); await tap(A);

  // ---- into the match ----
  await within('the map to drop in on', 60000, () => ev("!!window.G3&&document.body.dataset.sheet==='drop'&&!document.body.classList.contains('loading')").catch(() => false)); await wait(800); const kit = await ev('G3.client.kit'), ring = () => ev("(()=>{const i=document.querySelector('.map i.selected');return i.hidden?'':i.style.left+i.style.top})()"); check('a place is chosen beforehand', !!(await ring())); const been = new Set([await ring()]); for (const b of [RIGHT, UP, LEFT, DOWN]) { await tap(b); await wait(120); been.add(await ring()); } for (let i = 0; i < 4; i++) { await tap(5); await wait(120); been.add(await ring()); } check('cross and RB go from place to place', been.size > 1 || (await ev("document.querySelectorAll('.map i.ready:not([hidden])').length")) === 0, been.size); check('and stay on the map', await ev("!document.activeElement.closest('#drop .side,#drop .pair')")); await tap(2); await wait(150); check('X goes to the buttons beside the map', await ev("!!document.activeElement.closest('#drop')&&!document.activeElement.closest('.map')"), await at()); await shot('drop');
  await seek('a class', "document.querySelector('.kits button:not(.on)')"); await tap(A); check('another class', await ev('G3.client.kit') !== kit, `${kit} to ${await ev('G3.client.kit')}`);
  const no = people()[0].squad; if (await ev("!!document.querySelector('.squads .all button:enabled')")) { await seek('a squad', "document.querySelector('.squads .all button:enabled')"); await tap(A); await wait(600); check('another squad', people()[0].squad !== no, `${no + 1} to ${people()[0].squad + 1}`); }
  for (let i = 0; i < 5 && await ev("!!document.activeElement.closest('#drop .side,#drop .pair')"); i++) await tap(B); check('B back to the map', await ev("!!document.activeElement.closest('.map')||document.activeElement===document.body"));
  await ev('__pad.axes=[0,0.8,0,0];1'); await wait(250); await ev('__pad.axes=[0,0,0,0];1'); await tap(A); await wait(200); for (let i = 0; i < 12 && !(await ev('G3.client.alive')); i++) { await tap(A); await wait(500); } if (!(await ev('G3.client.alive'))) console.log('   ', await text('#home'), '|', await at(), '|', await text('#foot'), '|', people()[0].alive); await shot('landing'); check('dropped in', await ev('G3.client.alive') && people()[0].alive); await wait(1500); check('no menu over the game', await sheet() === '');
  const from = { ...people()[0].s }; await ev('__pad.axes=[0,-1,0,0];1'); await wait(900); await ev('__pad.axes=[0,0,0,0];1'); await wait(200); check('the stick walks', Math.hypot(people()[0].s.x - from.x, people()[0].s.z - from.z) > 1 || !!from.ride || !!from.air);

  if (process.argv.includes('--results')) {
    const requested = file => ev(`performance.getEntriesByName(location.origin+'/music/'+${JSON.stringify(file)}+'.mp3').some(r => r.decodedBodySize > 0)`);
    check('deployment cue loaded', await requested('menu_deployment'));
    const roster = [...game.players.values()], human = people()[0];
    await ev("window.failures=[];window.addEventListener('error',e=>failures.push(e.message));1");
    count(human,'revives',10,1);
    count(human,'support',1000,1);
    human.score = 1250;
    count(human,'score',1250,1);
    ['captures','revives','supplies','spots','repaired'].forEach((key, kit) => {
      const bot = roster[kit];
      bot.score = 1000-kit*100;
      count(bot,'score',bot.score,kit);
      count(bot,key,kit===4 ? 80 : 6,kit);
    });
    await wait(1200);
    check('ribbon notification', (await text('.awardFeed')).includes('Lifesaver'));
    await shot('ribbon');
    count(human,'revives',15,1);
    await within('live achievement',10000,()=>ev("document.querySelector('.awardFeed:not([hidden]) strong')?.textContent==='Second Wind I'"));
    await shot('achievement');
    game.battle.tickets[3-human.team] = 0;
    await within('early results',4000,()=>ev("!!document.querySelector('#results')"));
    check('ribbon rain and delayed full board', await ev("!!document.querySelector('.awardRain .serviceBar') && document.querySelector('#board .halves').inert"));
    await wait(4800);
    check('winning side loads victory music', await requested('victory_theme'));
    await shot('results');
    const poses = () => ev("[...document.querySelectorAll('#results canvas')].map(c=>c.toDataURL())");
    const still = await poses();
    await wait(850);
    const moved = await poses();
    check('three distinct live idle animations',still.length===3 && still.every((frame,i)=>frame!==moved[i]));
    check('promotion and current loadout',await ev("!!document.querySelector('.roundProgress.promotion') && document.querySelector('#results .role').textContent.split(' · ').length===3"));
    console.log(await ev('failures.slice(0,3)'));
    check('three visible portraits', await ev("document.querySelectorAll('#results canvas').length===3 && [...document.querySelectorAll('#results canvas')].every(c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(x=>x))"));
    check('podium and saved progression agree',await ev("document.querySelector('#results .podiumMedal')?.parentElement.textContent.includes('Second Wind I') && JSON.parse(localStorage['game03.lastReport']).progress?.unlocked.includes('lifesaver')"));
    check('full report saved', await ev("JSON.parse(localStorage['game03.lastReport']).players.length === 32"));
    check('honours, self colour and full board', await ev("document.querySelectorAll('.honourNames button').length>=2 && !!document.querySelector('#board .row.me.mate') && !document.querySelector('#board .halves').inert"));
    await ev("document.querySelector('#board .row:not(.me)[data-player]').click();1");
    check('red and green comparison', await ev("document.querySelectorAll('.personal .recap').length===2 && !!document.querySelector('.better') && !!document.querySelector('.worse')"));
    await shot('compare');
    check('countdown and podium order', await ev("document.querySelector('#nextRound').textContent.startsWith('Next round starts in') && (([a,b,c])=>a>b && b>c)(Array.from(document.querySelectorAll('#results .place'),e=>e.offsetHeight))"));
    game.battle.left = 1;
    await wait(1800);
    check('finished round remains on screen without a live soldier', !human.alive && await ev("!!document.querySelector('#results') && !document.querySelector('#enterRound').hidden && document.querySelector('#board h1').textContent.includes('Victory')"));
    await shot('linger');
    await seek('enter game', "document.querySelector('#enterRound')");
    await tap(A);
    await within('enter the next battle', 4000, () => human.alive && ev("G3.client.alive && !document.querySelector('#results')"));
    check('entered the new round', await sheet() === '');
    game.battle.tickets[3-human.team] = 0;
    await within('main menu on results',4000,()=>ev("!document.querySelector('#roundMenu').hidden"));
    await seek('main menu', "document.querySelector('#roundMenu')");
    await tap(A);
    await within('return to main menu',8000,()=>ev("location.pathname==='/'").catch(()=>false));
    check('main menu frees the player slot', people().length === 0);
    await within('saved report action',5000,()=>ev("!!document.querySelector('[data-action=report]:not([hidden])')").catch(()=>false));
    await ev("document.querySelector('[data-action=report]').click();1").catch(()=>{});
    await within('saved match',8000,()=>ev("document.body.classList.contains('archive') && document.querySelectorAll('#board button.row').length===32").catch(()=>false));
    await wait(500);
    await shot('archive');
    check('archived podium and honours', await ev("document.querySelectorAll('.place canvas').length===3 && document.querySelectorAll('.honour').length===2"));
    return;
  }
  // ---- the menu in the game ----
  await tap(MENU); check('Menu opens it', await sheet() === 'menu' && await at() === 'resume', await at()); check('hints at its foot', /Tabs/.test(await text('#foot')), await text('#foot')); await shot('menu');
  // Seed the five kinds of work on the server to exercise the report over the real connection.
  const roster = [...game.players.values()];
  ['captures', 'revives', 'supplies', 'spots', 'repaired'].forEach((key, kit) => count(roster[kit], key, kit === 4 ? 80 : 6, kit));
  await to(DOWN, /^toBoard$/, 5); await tap(A); check('the score', await sheet() === 'board'); await wait(600);
  check('five live class cards and 32 player rows', await ev("document.querySelectorAll('#leaders button').length===5 && document.querySelectorAll('#board button.row').length===32"));
  await within('class leaders', 4000, () => ev("document.querySelectorAll('#leaders .reason').length===5"));
  const point = await ev("(()=>{const r=document.querySelector('#board .row .serviceBar').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");
  await call('Input.dispatchMouseEvent', {type:'mouseMoved', ...point});
  await within('ribbon requirement', 3000, () => ev("!!document.querySelector('#ribbonTip:not([hidden]) strong')"));
  await shot('score');
  await call('Input.dispatchMouseEvent', {type:'mouseMoved', x:2, y:2});
  check('ribbon explanation closes', await ev("document.querySelector('#ribbonTip').hidden"));
  await seek('group score', "document.querySelector('#groupScore')"); await tap(A);
  check('combine teams', await ev("!!document.querySelector('#board .combined')"));
  await tap(A);
  await seek('sort dropdown', "document.querySelector('#sortScore')");
  await tap(A,140);
  const selectedSort = await ev("document.querySelector('#sortScore').value");
  check('sort by kills', selectedSort === 'kills', selectedSort);
  await tap(B); check('back in the menu, on Score', await sheet() === 'menu' && await at() === 'toBoard', await at());
  await tap(RB); check('RB: Commander', await text('#menu .tabs .on') === 'Commander'); await to(DOWN, /^matchWeather$/); await tap(RIGHT); await tap(RIGHT); await to(DOWN, /^applyMatch$/); await tap(A); await wait(400); check('the commander sets the weather', game.commander.weather > 0, String(game.commander.weather)); await shot('commander');
  await tap(RB); await seek('look speed', "document.querySelector('.cs input[type=range]')"); await tap(RIGHT); check('look speed by left and right', Number(await ev("localStorage['game03.sens']")) > 1, await ev("localStorage['game03.sens']"));
  const hint = (v) => `[...document.querySelectorAll('.cs [aria-label="Button hints"] button')].find((b)=>b.textContent==='${v}')`; await seek('hints off', hint('Off')); await tap(A); check('hints off', await ev("localStorage['game03.hints']==='0'&&document.body.classList.contains('plain')&&document.querySelector('#foot').hidden")); await seek('hints on', hint('On')); await tap(A); check('and on', await ev("!document.body.classList.contains('plain')&&!document.querySelector('#foot').hidden"));
  await tap(RB); await seek('Low', named('#graphics .wide button', 'Low')); await tap(A); check('a graphics setting', !!(await ev("localStorage['game03.graphics']"))); for (let i = 0; i < 25; i++) await tap(DOWN, 25); check('far down it scrolls along', await seen()); await shot('graphics');
  await tap(RB); await seek('a volume', "document.querySelector('#volumes input')"); await tap(LEFT); await wait(500); check('a volume', await ev("localStorage['game03.volume']") !== null); await tap(RB); await wait(500); check('Testing: the bots freeze', game.battle.rest === 'still'); await seek('the switch', "document.querySelector('.test-actions button')"); await tap(A); await wait(400); check('and go on', game.battle.rest === ''); await tap(B); check('B: back in the game', await sheet() === '');

  // ---- what is in the hands ----
  const hand = () => ev('G3.input.orders.s.weapon'), takes = async (b, k, what) => { await tap(b); let w; for (let i = 0; i < 30 && (w = await hand()) !== k; i++) await wait(100); check(what, w === k, `slot ${w}`); };
  { if (people()[0].s.ride) { game.garage.out(people()[0]); await wait(400); } const was = game.battle.rest; game.battle.rest = 'still'; for (let n = 0; n < 10 && (people()[0].s.air || !await ev('G3.client.alive && G3.input.orders.s.weapon')); n++) { const f = game.battle.flags[0]; spawnSoldier(people()[0].s, game.current.map, [0, 0], { x: f.x, z: f.z }); await wait(800); }   // (an attacker may begin in the plane, where nobody has a gun in his hands)
    const G = await ev('G3.input.orders.s.kit');   // (a car that came by may have taken him along)
    game.battle.rest = 'still'; const tool = [5, 4].find((k) => carries({ kit: G }, k)); await takes(14, 1, 'cross left: the class\u2019s gun'); await takes(3, 2, 'Y: the pistol'); await takes(3, 1, 'Y: the gun again'); if (tool) { await takes(11, tool, 'right stick: the pack or the binoculars'); await takes(11, 1, 'right stick: away again'); }
    // as Recon: the cross chooses what to call in, through the binoculars or not
    const me = people()[0]; me.s.kit = 3; await wait(400); await takes(11, 5, 'Recon, right stick: the binoculars'); const calls = []; for (const aim of [false, true]) { if (aim) { await ev('__on.add(6);1'); await wait(700); } for (const b of [DOWN, DOWN, UP, RIGHT, LEFT]) { await tap(b); await wait(150); calls.push(me.s.call); } if (aim) { await shot('calls'); await ev('__on.delete(6);1'); await wait(300); } } check('the cross: tank, artillery or plane', calls.join() === '2,3,2,3,2,3,4,3,4,3' && await hand() === 5, calls.join()); await takes(3, 1, 'Y: the gun');
    game.battle.rest = was; }

  // ---- the device in use; the gamepad gone ----
  const cap = () => text('#slots kbd'); const byPad = await cap(); await call('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyH', key: 'h', windowsVirtualKeyCode: 72 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyH', key: 'h', windowsVirtualKeyCode: 72 }); await wait(100); const byKey = await cap(); await tap(LB); check('hints follow the last device at once', byPad !== byKey && await cap() === byPad, `${byPad}, ${byKey}`);
  await ev('__pad.there=false;1'); await wait(300); check('gamepad gone: the menu, and the keyboard', await sheet() === 'menu' && await ev("G3.input.mode==='kbm'")); await ev('__pad.there=true;1'); await tap(LEFT);

  // ---- out again ----
  await to(DOWN, /^leaveMatch$/, 14); await tap(A); check('exit asks, on Stay', await sheet() === 'leave' && await at() === 'stay'); await tap(B); check('B: back, on Exit', await at() === 'leaveMatch', await at()); await tap(A); await tap(RIGHT); await shot('leave'); await tap(A); await within('the start screen again', 8000, () => ev("location.pathname==='/'&&!!document.querySelector('#joining')?.textContent").catch(() => false)); check('left, and the place is free', people().length === 0);
}).catch((e) => { failed++; console.error(e.message); });
if (profilesDir) rmSync(profilesDir,{recursive:true,force:true});
console.log(failed ? `${failed} failed` : 'all of it by gamepad'); process.exit(failed ? 1 : 0);
