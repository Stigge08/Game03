import { Client } from './net.js';
import { Controls } from './controls.js';
import { decodeMap, heightAt } from '/shared/terrain.js';
import { houseHit } from '/shared/houses.js';
import { carHit } from '/shared/car.js';
import { MAG, SPARE } from '/shared/weapons.js';
import { renderPair } from './render/split.js';

// Keep the normal action bindings, latches and tick logic. Only this player's
// selected pad may drive them. The detached canvas never takes pointer lock.
class GuestControls extends Controls {
  down() { return false; }
  keyDown() {}
  wheel() {}
}

// Same dead zone and response curve as fieldkit/input/devices.js, with an
// explicit pad instead of the first device returned by the browser.
export function readPad(input, pad, dt, blocked) {
  input.gp.mx = input.gp.mz = 0;
  if (!pad || blocked) {
    input.clearActions();
    input.gpPrev.length = 0;
    return;
  }
  input.connectPad(pad);
  const axis = i => {
    const v = pad.axes[i] || 0;
    return Math.abs(v) <= 0.15 ? 0 : (v - Math.sign(v) * 0.15) / 0.85;
  };
  const x = axis(2), y = axis(3);
  const speed = input.opt.padLook * input.sens * dt * (1 - input.adsAmount * input.opt.adsLook.pad);
  input.gp.mx = axis(0);
  input.gp.mz = -axis(1);
  input.addLook(x * Math.abs(x) * speed, y * Math.abs(y) * speed * (input.invertY ? -1 : 1));
  const held = i => !!pad.buttons[i]?.pressed;
  input.padGame(pad, held, i => held(i) && !input.gpPrev[i]);
  for (let i = 0; i < 17; i++) input.gpPrev[i] = held(i);
}

export class LocalPair {
  constructor(first, controls, camera, twoPads) {
    this.first = first;
    this.controls = controls;
    this.twoPads = twoPads;
    this.camera = camera.clone();
    this.message = 'Connecting…';
    this.guest = new Client({
      guest: true,
      onMap: async hash => {
        this.loading = hash;
        try {
          const response = await fetch('/map/' + hash);
          if (!response.ok) throw Error();
          const map = decodeMap(await response.arrayBuffer());
          if (this.loading === hash) this.guest.ready(hash, map);
        } catch { this.message = 'Map unavailable · reload to retry'; }
      },
      onStatus: state => { this.message = state === 'open' ? 'Deploying…' : 'Connecting…'; },
      onKick: () => { this.message = 'Disconnected · reload to retry'; },
    });
    this.pad = new GuestControls(document.createElement('canvas'), this.guest.s, () => {});
    this.pad.enabled = true;
    this.hud = document.createElement('div');
    this.hud.id = 'pairHUD';
    this.hud.hidden = true;
    this.hud.innerHTML = '<section><i></i><strong></strong></section>'.repeat(2);
    document.body.append(this.hud);
    this.labels = this.hud.querySelectorAll('strong');
    this.indices = [];
    addEventListener('pagehide', () => this.guest.leave(() => {}));
  }
  poll(dt, blocked) {
    const pads = Array.from(navigator.getGamepads?.() || []).filter(p => p?.connected && p.mapping === 'standard');
    const start = this.twoPads ? 0 : 1;
    for (let i = start; i < 2; i++) {
      if (this.indices[i] == null) this.indices[i] = pads.find(p => !this.indices.includes(p.index))?.index;
    }
    const selected = i => pads.find(p => p.index === this.indices[i]);
    this.one = selected(0);
    this.two = selected(1);
    if (this.twoPads) {
      // Preserve fieldkit's menu navigation when the primary pad is present.
      if (this.one && this.one === pads[0]) this.controls.pollGamepad(dt, { menuKey: 'PadMenu' });
      else readPad(this.controls, this.one, dt, blocked);
    }
    const { guest, pad } = this;
    const playing = guest.alive && !guest.s.dead;
    if (playing && !this.playing) {
      pad.orders.reset();
      pad.yaw = Math.atan2(-guest.s.x, -guest.s.z);
      pad.pitch = 0;
    }
    this.playing = playing;
    pad.still = blocked || !this.two;
    pad.adsAmount = guest.s.aim ? 1 : 0;
    readPad(pad, this.two, dt, blocked);
    guest.frame(dt);
    pad.endFrame();
    for (const c of [this.first, guest]) {
      if (c.alive && c.s.dead && !c.battle?.winner && performance.now() > (c.retryAt || 0)) {
        c.retryAt = performance.now() + 750;
        c.drop(null);
      }
    }
  }
  tick() {
    if (this.guest.input(this.pad.tick())) this.pad.orders.sent();
  }
  draw(renderer, world, firstCamera) {
    const { guest, camera, pad } = this;
    const s = guest.s;
    if (guest.alive && guest.map && guest.hash === this.first.hash) {
      const a = pad.yaw, p = pad.pitch, side = s.side;
      const x = s.x + guest.offset[0] - Math.cos(a) * side;
      const y = s.y + guest.offset[1] + s.eye;
      const z = s.z + guest.offset[2] + Math.sin(a) * side;
      const dx = Math.sin(a) * Math.cos(p), dy = Math.sin(p), dz = Math.cos(a) * Math.cos(p);
      let d = s.ride ? 7 : s.aim ? 1.6 : 3.3;
      for (const hit of [houseHit, carHit]) {
        if (s.ride && hit === carHit) continue;
        const wall = hit(guest.map, x, y, z, -dx * d, -dy * d, -dz * d);
        if (wall) d = Math.max(0.1, d * wall.t - 0.2);
      }
      while (d > 0.2 && y - dy * d < heightAt(guest.map, x - dx * d, z - dz * d) + 0.2) d -= 0.15;
      camera.position.set(x - dx * d, y - dy * d, z - dz * d);
      camera.lookAt(x + dx, y + dy, z + dz);
      camera.aspect = firstCamera.aspect;
      camera.fov = s.aim ? 42 : 62;
      camera.updateProjectionMatrix();
    } else camera.copy(firstCamera);
    this.labels.forEach((label, i) => {
      const c = i ? guest : this.first, player = c.s, k = player.weapon;
      const missing = i ? !this.two : this.twoPads && !this.one;
      const ammo = MAG[k] ? '   •   ' + player[MAG[k]] + ' / ' + player[SPARE[k]] : '';
      const state = !c.alive ? (i ? this.message : 'Connecting…') : missing ? 'Press a controller button' :
        player.dead ? 'Redeploying…' : player.hp ? player.hp + ' HP' + ammo : 'Downed';
      const text = 'P' + (i + 1) + '   /   ' + state;
      if (label.textContent !== text) label.textContent = text;
    });
    world.prepareFrame(renderer, firstCamera);
    renderPair(renderer, world.scene, firstCamera, camera, 'vertical', innerWidth, innerHeight);
  }
}
