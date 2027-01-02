// Breakthrough authorization and warnings. Input belongs to the selected local seat, even during deployment.
import { OFFER, FLIGHT, IMPACT, RESORT } from '/shared/last-resort.js';
import { TICK_RATE } from '/shared/sim.js';
import { controllers } from './local-seats.js';
import { LaunchSites } from './render/last-resort.js';

const HOLD = 750;
export class LastResort {
  constructor() {
    const panel = this.panel = document.createElement('section');
    panel.id = 'lastResort';
    panel.hidden = true;
    panel.innerHTML = '<small></small><strong></strong><span></span><div><button>Hold Y · Yes</button><button>N · No</button></div>';
    document.body.append(panel);
    [this.title, this.heading, this.note, this.actions] = panel.children;
    const [yes, no] = this.actions.children;
    yes.onpointerdown = e => {
      if (!this.player || e.button !== 0) return;
      yes.setPointerCapture(e.pointerId);
      this.holding = true;
    };
    yes.onlostpointercapture = () => { this.holding = false; };
    no.onclick = () => this.reply(false);
    const key = e => {
      if (!this.player || !this.keyboard || !['KeyY', 'KeyN'].includes(e.code)) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      if (e.code === 'KeyY') this.holding = e.type === 'keydown';
      else if (e.type === 'keydown' && !e.repeat) this.reply(false);
    };
    addEventListener('keydown', key, true);
    addEventListener('keyup', key, true);
    addEventListener('blur', () => { this.holding = false; this.since = null; });
  }
  reply(yes) {
    if (!this.player) return;
    this.player.authorize(this.began, yes);
    this.sent = this.began;
    this.player = null;
    this.panel.hidden = true;
  }
  preview(client, input) {
    const began = performance.now() * TICK_RATE / 1000;
    const at = began + (RESORT.flight + 2) * TICK_RATE;
    const battle = { bases: client.map.meta.battle.bases, push: { side: 1, began, resort: { phase: FLIGHT, at } } };
    this.demo = { map: client.map, battle, input, follow: true };
  }
  cancelPreview() {
    this.demo = null;
  }
  follow(age, camera, client) {
    const demo = this.demo, { input } = demo;
    if (!demo.follow) return;
    if (demo.last && (Math.abs(input.yaw - demo.last.yaw) > 0.015 || Math.abs(input.pitch - demo.last.pitch) > 0.015 ||
        input.mouse.l || client.s.ride || client.s.dead || Math.hypot(client.s.vx, client.s.vz) > 1)) {
      demo.follow = false;
      return;
    }
    demo.last = { yaw: input.yaw, pitch: input.pitch };
    this.view.track(camera, age);
  }
  update(world, client, pair, now, sound, camera) {
    const eye = camera.position, live = client.battle?.push?.resort;
    if (this.demo && (this.demo.map !== client.map || live?.phase === OFFER || live?.phase === FLIGHT)) this.cancelPreview();
    if (this.demo) {
      const r = this.demo.battle.push.resort;
      const elapsed = now / 1000 - r.at / TICK_RATE;
      if (elapsed >= 0) r.phase = IMPACT;
      if (elapsed >= 30) this.cancelPreview();
    }
    const b = this.demo?.battle || client.battle, p = b?.push, r = p?.resort;
    if (p && !this.view) this.view = new LaunchSites(world.scene);
    const tick = this.demo ? now * TICK_RATE / 1000 : client.net.serverTick();
    this.view?.update(world.map, b, tick);
    if (this.demo) this.follow((tick - r.at) / TICK_RATE, camera, client);
    const offer = r?.phase === OFFER && tick < r.at && this.sent !== p.began;
    const active = r && !p.turn && !b.winner;
    const player = active && offer && [client, pair?.guest].find(c => c && c.id === r.recipient);
    if (this.player !== player || this.began !== p?.began) {
      this.player = player;
      this.began = p?.began;
      this.since = null;
      this.holding = false;
    }
    const age = r ? (tick - r.at) / TICK_RATE : 0;
    const flight = active && r.phase === FLIGHT, hit = active && r.phase === IMPACT;
    const panel = this.panel;
    panel.hidden = !player && !flight && !(hit && age < 7);
    if (panel.hidden) return;
    const title = Math.max(0, Math.ceil(-age)).toString().padStart(2, '0');
    panel.classList.toggle('preview', !!this.demo);
    this.actions.hidden = !player;
    if (player) {
      const guest = player !== client;
      this.keyboard = !pair || (!guest && !pair.twoPads);
      const pad = pair ? (guest ? pair.two : pair.one) : controllers()[0];
      this.title.textContent = (pair ? (guest ? 'PLAYER 2   /   ' : 'PLAYER 1   /   ') : '') + 'LAST RESORT    /    00:' + title;
      this.heading.textContent = 'Authorize nuclear strike?';
      this.note.textContent = 'Destroy enemy HQ and stop vehicle reinforcements. Vehicles outside the blast survive.';
      const [yes, no] = this.actions.children;
      yes.textContent = pad ? 'Hold both bumpers · Yes' : 'Hold Y · Yes';
      no.textContent = pad ? 'D-pad down · No' : 'N · No';
      const held = this.holding || (pad?.buttons[4]?.pressed && pad.buttons[5]?.pressed);
      this.since = held ? this.since ?? now : null;
      const progress = held ? (now - this.since) / HOLD : 0;
      yes.style.setProperty('--hold', Math.min(100, progress * 100) + '%');
      if (pad?.buttons[13]?.pressed) this.reply(false);
      else if (progress >= 1) this.reply(true);
      return;
    }
    const incoming = client.team === p.side;
    this.title.textContent = flight ? 'NUCLEAR STRIKE   /   IMPACT IN 00:' + title : 'LAST RESORT   /   IMPACT';
    this.heading.textContent = flight ? (incoming ? 'Evacuate headquarters' : 'Missile away') : 'Headquarters destroyed';
    if (this.demo) {
      this.heading.textContent = flight ? 'Last Resort · Preview' : 'Strike preview complete';
      this.note.textContent = flight ? 'Look around to take control.' : 'No damage applied.';
    } else this.note.textContent = flight ? 'Clear the marked blast zone.' : 'Attacker vehicle reinforcements disabled for this round.';
    if (flight && this.alarm !== r.at && sound.ctx && sound.master) {
      this.alarm = r.at;
      const ctx = sound.ctx, osc = ctx.createOscillator(), gain = ctx.createGain(), start = ctx.currentTime;
      osc.connect(gain).connect(sound.master);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.055, start + 0.1);
      gain.gain.linearRampToValueAtTime(0, start + 3);
      for (let i = 0; i <= 6; i++) osc.frequency.linearRampToValueAtTime(i % 2 ? 740 : 380, start + i / 2);
      osc.start();
      osc.stop(start + 3);
    }
    if (hit && this.boom !== r.at) {
      const q = this.view.target, d = eye.distanceTo(q);
      if (age >= d / 340) {
        this.boom = r.at;
        if (sound.ctx && age < d / 340 + 1) sound.boom(q.x, q.y, q.z, 5, d);
      }
    }
  }
}
