import { joinable } from './teamwork.js';
import { CLASSES } from '/shared/classes.js';
import { assignment } from './rounds.js';
import { drops, flagName, homeless, SIDES } from '/shared/battle.js';
import { peopleOn, refusal } from './sides.js';
import { kitIcon } from './kits.js';

export class LocalDeploy {
  constructor(root, client, input, number) {
    this.client = client;
    this.input = input;
    this.number = number;
    this.flag = -1;
    this.chosen = false;   // he picked a place himself: until then a squad mate comes first
    this.previous = [];
    this.panel = document.createElement('div');
    this.panel.className = 'local-deploy';
    this.panel.hidden = true;
    this.panel.innerHTML = '<header></header><h2>Deploy</h2><nav></nav><p></p><b></b><p class="side"></p><footer></footer>';
    root.append(this.panel);
    this.cards = CLASSES.map((kit, k) => {
      const card = document.createElement('span');
      card.append(kitIcon(k), kit.name);
      this.panel.querySelector('nav').append(card);
      return card;
    });
  }
  update(gamepad, keyboard, blocked, watching = false) {
    const { client: c, input, panel } = this;
    const choosing = c.waits || c.alive && c.s.dead;
    if (watching) {
      panel.hidden = true;
      this.previous = [false, false, false, false, true, true];
      return false;
    }
    if (!choosing || c.battle?.winner || c.battle?.push?.turn && !c.waits) {   // (between two rounds nobody chooses: the next one puts everyone in)
      panel.hidden = true;
      this.retry = 0;
      this.chosen = false;
      this.previous = [];
      return false;
    }
    const pad = i => !!gamepad?.buttons[i]?.pressed;
    const keys = keyboard ? ['left', 'right', 'forward', 'back', 'jump', 'use'].map(k => input.down(k)) :
      [pad(14), pad(15), pad(12), pad(13), pad(input.map.pad.jump), pad(input.map.pad.use)];
    const edge = keys.map((down, i) => !blocked && down && !this.previous[i]);
    this.previous = keys;
    if (!c.map || !c.last || (c.battle && !c.team)) return true;
    const b = c.battle;
    const places = b ? drops(b, c.team, c.squad?.first) : [null];
    if (homeless(b, c.team)) places.push({ plane: true });   // (their base isn't theirs yet)
    if (b) places.unshift(...joinable(c.squad));
    const ids = places.map(p => p?.mate != null ? 'mate-' + p.mate : p && !p.base && !p.plane ? b.flags.indexOf(p) : -1);
    let lost = !ids.includes(this.flag);
    if (lost) { this.flag = -1; this.retry = 0; this.chosen = false; }
    if (!this.chosen && !this.retry && this.flag === -1 && ids.length && ids[0] !== -1) { this.flag = ids[0]; lost = true; }   // (the squad first)
    const move = Number(edge[1]) - Number(edge[0]), shift = Number(edge[3]) - Number(edge[2]);
    if (move || shift) this.retry = 0;
    if (shift) this.chosen = true;
    c.kit = (c.kit + move + CLASSES.length) % CLASSES.length;
    this.flag = ids[(ids.indexOf(this.flag) + shift + ids.length) % ids.length];
    if (edge[5] && b) { c.chooseSide(3 - c.team); this.retry = 0; }
    const on = b ? peopleOn(c)[3 - c.team] : 0, why = b ? refusal(c) : '', other = b ? SIDES[3 - c.team] + '   ·   ' + (on ? on + (on > 1 ? ' people' : ' person') : c.commander?.bots ? 'only bots' : 'nobody') : '';
    const kit = CLASSES[c.kit], place = places[ids.indexOf(this.flag)];
    if (!lost && edge[4] || this.retry && performance.now() >= this.retry) {
      if (c.waits) c.land(place);
      else { c.drop(place); this.retry = performance.now() + 500; }
      input.orders.reset();
    }
    panel.hidden = !c.waits && !c.s.dead;
    const caption = keyboard ? input.cap('jump') : gamepad ? input.cap('jump') : '';
    const location = place?.mate != null ? 'Squad · ' + (c.last.players.get(place.mate)?.name || 'Soldier') :
      this.flag === -1 ? (place?.plane ? 'The plane' : 'Home base') : b.flags[this.flag]?.hq ? 'The attacked base' : 'Objective ' + flagName(b, this.flag);
    const role = assignment(b, c.team);
    const signature = [role, location, c.team, c.kit, this.flag, ids.join(','), caption, !!this.retry, c.net.name, why, other].join('|');
    if (this.signature !== signature) {
      this.signature = signature;
      panel.querySelector('h2').textContent = role || 'Deploy';
      panel.querySelector('header').textContent = 'P' + this.number + '   /   ' + c.net.name + '   ·   ' + (SIDES[c.team] || 'Training');
      this.cards.forEach((card, k) => card.classList.toggle('selected', k === c.kit));
      panel.querySelector('p').textContent = kit.gunName + '  ·  ' + kit.text;
      panel.querySelector('b').textContent = '↕   ' + location + '   ·   ' + (ids.indexOf(this.flag) + 1) + ' / ' + ids.length;
      panel.querySelector('.side').textContent = why || (caption && other ? input.cap('use') + ' Change side to the ' + other : '');
      panel.querySelector('.side').classList.toggle('no', !!why);
      panel.querySelector('footer').textContent = this.retry ? 'Waiting for redeployment…' : !caption ? 'Press a controller button to join' :
        (keyboard ? input.cap('left') + '/' + input.cap('right') + ' Class    ' + input.cap('forward') + '/' + input.cap('back') + ' Spawn' : 'D-pad ← → Class    ↑ ↓ Spawn') + '    ' + caption + ' Deploy';
    }
    return true;
  }
}
