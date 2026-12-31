import { dry, waterSide } from './swim-view.js';
import { AwardFeed } from './awards.js';
import { helpAim } from './aimhelp.js';
import { sendSquad } from './teamwork.js';
import { LocalDeploy } from './local-deploy.js';
import { controllers, assignSeats } from './local-seats.js';
import { Minimap } from './minimap.js';
import { Client } from './net.js';
import { Controls, Orders } from './controls.js';
import { decodeMap, heightAt } from '/shared/terrain.js';
import { houseHit } from '/shared/houses.js';
import { carHit } from '/shared/car.js';
import { MAG, SPARE } from '/shared/weapons.js';
import { renderPair } from './render/split.js';
import { vehicleCamera } from './vehicle-camera.js';
import { newSail, skyCamera } from './sky-camera.js';
import { facing, toFace } from '/shared/battle.js';
import { seated } from '/shared/transport.js';
import { LocalVehicles } from './local-vehicles.js';
import { LocalCombat } from './local-combat.js';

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
    input.aimHelp?.drop();
    input.clearActions();
    input.gpPrev.length = 0;
    return;
  }
  input.connectPad(pad);
  const axis = i => {
    const v = pad.axes[i] || 0;
    return Math.abs(v) <= 0.15 ? 0 : (v - Math.sign(v) * 0.15) / 0.85;
  };
  const x = axis(2), y = axis(3), { yaw, pitch } = input;
  const speed = input.opt.padLook * input.sens * dt * (1 - input.adsAmount * input.opt.adsLook.pad);
  input.gp.mx = axis(0);
  input.gp.mz = -axis(1);
  input.addLook(x * Math.abs(x) * speed, y * Math.abs(y) * speed * (input.invertY ? -1 : 1));
  const held = i => !!pad.buttons[i]?.pressed;
  input.padGame(pad, held, i => held(i) && !input.gpPrev[i]);
  for (let i = 0; i < 17; i++) input.gpPrev[i] = held(i);
  input.assist?.(dt, yaw, pitch);
}

// Fieldkit installs page-lifetime input listeners, so reuse the detached input.
let guestInput;
export class LocalPair {
  constructor(first, controls, camera, twoPads, smokes) {
    this.first = first;
    this.controls = controls;
    this.twoPads = twoPads;
    this.camera = camera.clone();
    this.message = 'Connecting…';
    this.guest = new Client({
      guest: true,
      onEvent: e => this.second.event(e),
      onShot: (b, s) => this.second.shot(b, s),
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
    this.guest.waits = true;
    this.pad = guestInput ??= new GuestControls(document.createElement('canvas'), this.guest.s, () => {});
    this.pad.orders = new Orders(this.guest.s);
    this.pad.clearActions();
    this.pad.gpPrev.length = 0;
    this.pad.gp.mx = this.pad.gp.mz = 0;
    controls.clearActions();
    controls.gp.mx = controls.gp.mz = 0;
    if (!twoPads) { controls.device = 'kbm'; controls.onDevice?.('kbm'); }
    this.pad.enabled = true;
    this.hud = document.createElement('div');
    this.hud.id = 'pairHUD';
    this.hud.hidden = true;
    this.hud.innerHTML = '<section><strong></strong></section>'.repeat(2);
    document.body.append(this.hud);
    this.feeds = [...this.hud.children].map(section => new AwardFeed(section));
    this.labels = this.hud.querySelectorAll('strong');
    this.deploy = [new LocalDeploy(this.hud.children[0], first, controls, 1),
      new LocalDeploy(this.hud.children[1], this.guest, this.pad, 2)];
    this.host = new LocalCombat(this.hud.children[0], first, controls);
    this.second = new LocalCombat(this.hud.children[1], this.guest, this.pad);
    this.vehicle = vehicleCamera(this.guest, this.pad, this.camera);
    this.instruments = [...this.hud.children].map(section => new LocalVehicles(section));
    helpAim(this.pad, this.guest, { guest: true, fov: () => this.camera.fov, smokes });
    this.pad.on = (what, arg) => {
      if (what === 'zoom') this.second.zoom = (this.second.zoom + 1) % (this.second.scope?.zoom.length || 1);
      if (what === 'order') sendSquad(this.guest, this.pad, arg);
    };
    this.indices = [];
    this.sail = newSail();
    this.leave = () => this.guest.leave(() => this.guest.close());
    addEventListener('pagehide', this.leave);
  }
  stop() {
    removeEventListener('pagehide', this.leave);
    this.loading = null;
    this.leave();
    this.mapParent.append(this.firstMap.box);
    this.firstMap.fit();
    this.hud.remove();
    this.controls.clearActions();
    this.controls.gp.mx = this.controls.gp.mz = 0;
    this.pad.enabled = false;
    this.pad.on = () => {};
  }
  maps(first) {
    this.firstMap = first;
    this.mapParent = first.box.parentNode;
    this.hud.children[0].append(first.box);
    this.secondMap = new Minimap(this.hud.children[1]);
  }
  updateMap(dt) {
    const c = this.guest, mini = this.secondMap;
    if (mini.map !== this.firstMap.map) {
      mini.map = this.firstMap.map;
      mini.land = this.firstMap.land;
      mini.marks.clear();
    }
    mini.size = this.firstMap.size;
    mini.update({ s: c.s, yaw: this.pad.yaw, others: this.second.people || [], b: c.battle,
      team: c.team, squad: c.squad, cars: c.map?.cars, shown: c.alive && !c.s.dead, dt });
  }
  poll(dt, blocked, deathcam) {
    const pads = controllers();
    [this.one, this.two] = assignSeats(this.indices, pads, this.twoPads);
    if (this.twoPads && this.one) this.controls.connectPad(this.one);
    if (this.two) this.pad.connectPad(this.two);
    const hostPicker = this.deploy[0].update(this.one, !this.twoPads, blocked, this.host.watching(dt, deathcam));
    const guestPicker = this.deploy[1].update(this.two, false, blocked, this.second.watching(dt, this.second.deathcam));
    if (hostPicker) this.controls.still = this.controls.blockGame = true;
    if (this.twoPads) {
      // Preserve fieldkit's menu navigation when the primary pad is present.
      if (this.one && this.one === pads[0]) this.controls.pollGamepad(dt, { menuKey: 'PadMenu' });
      else readPad(this.controls, this.one, dt, blocked || hostPicker);
    }
    const { guest, pad } = this;
    const playing = guest.alive && !guest.s.dead;
    // (a new round puts him somewhere else without his having died: he looks where there is something to do there too)
    const round = guest.battle?.push?.began ?? 0, moved = playing && round !== this.round;
    if (playing) this.round = round;
    if (playing && !this.playing || moved) {
      const at = guest.battle && guest.team && !guest.s.air ? toFace(guest.battle, guest.team, guest.s, null) : null;
      pad.orders.reset();
      pad.yaw = at ? facing(guest.s, at) : Math.atan2(-guest.s.x, -guest.s.z);
      pad.pitch = 0;
    }
    this.playing = playing;
    pad.still = blocked || guestPicker || !this.two;
    pad.pilots = !!(guest.map?.cars?.[guest.s.ride - 1]?.kind & 1);
    pad.adsAmount = seated(guest.s) ? this.vehicle.state.aim : guest.s.aim ? 1 : 0;
    readPad(pad, this.two, dt, pad.still);
    this.second.aim(dt);
    guest.frame(dt);
    pad.endFrame();
  }
  tick() {
    if (this.guest.input(this.vehicle.laid(this.pad.tick()))) this.pad.orders.sent();
  }
  position(firstCamera, dt, watch, rides, time, hostState, plane, body) {
    const { guest, camera, pad } = this;
    const s = guest.s;
    const ready = guest.alive && guest.map && guest.hash === this.first.hash;
    this.hostState = hostState;
    this.hostRide = this.first.alive && rides[this.first.s.ride - 1];
    this.guestRide = ready && rides[s.ride - 1];
    if (camera.aspect !== firstCamera.aspect) {
      camera.aspect = firstCamera.aspect;
      camera.updateProjectionMatrix();
    }
    if (!s.air) this.sail.in = 0;
    const driving = this.vehicle.look(this.guestRide, rides, dt, time);
    if (this.guestRide?.c && !driving.foot) {
      pad.opt.adsLook = { pad: driving.aim ? .72 : .55 };
    } else if (ready && s.air && plane) {
      skyCamera(camera, pad, this.sail, { s, off: guest.offset, plane, down: body?.down || 0, map: guest.map, dt, time });
    } else if (ready) {
      const a = pad.yaw, p = pad.pitch, side = s.side, at = driving.foot || s, off = driving.foot ? [0, 0, 0] : guest.offset;
      const x = at.x + off[0] - Math.cos(a) * side;
      let y = at.y + off[1] + s.eye;
      const z = at.z + off[2] + Math.sin(a) * side;
      const dx = Math.sin(a) * Math.cos(p), dy = Math.sin(p), dz = Math.cos(a) * Math.cos(p);
      const focus = { x, y, z }, wet = waterSide(guest.map, s, focus);
      y = focus.y;
      let d = this.second.through || this.second.binocular ? .05 : s.aim ? 1.6 : 3.3;
      for (const hit of [houseHit, carHit]) {
        if (seated(s) && hit === carHit) continue;
        const wall = hit(guest.map, x, y, z, -dx * d, -dy * d, -dz * d);
        if (wall) d = Math.max(0.1, d * wall.t - 0.2);
      }
      while (d > 0.2 && y - dy * d < heightAt(guest.map, x - dx * d, z - dz * d) + 0.2) d -= 0.15;
      if (s.swim) while (d > 0.2 && !dry(guest.map, wet, x - dx * d, y - dy * d, z - dz * d)) d -= 0.15;
      camera.position.set(x - dx * d, y - dy * d, z - dz * d);
      camera.lookAt(x + dx, y + dy, z + dz);
      camera.aspect = firstCamera.aspect;
      camera.fov = this.second.fov;
      camera.updateProjectionMatrix();
    } else camera.copy(firstCamera);
    watch(s, dt, this.second, camera);
    camera.updateMatrixWorld();
    this.zoom = Math.tan(31 * Math.PI / 180) / Math.tan(camera.fov * Math.PI / 360);
  }
  draw(renderer, world, firstCamera, dt, fight, deathcam, sighted, scoped, sway, mine, other) {
    const { guest, camera } = this;
    this.host.update(firstCamera, dt, fight.nades, world.nightNow, sighted, scoped, sway, deathcam);
    this.second.update(camera, dt, fight.nades, world.nightNow, this.second.through, this.second.binocular, this.second.sway, this.second.deathcam);
    this.instruments[0].update(this.first, this.controls, firstCamera, this.hostRide, this.hostState, dt);
    this.instruments[1].update(guest, this.pad, camera, this.guestRide, this.vehicle.state, dt);
    this.labels.forEach((label, i) => {
      const c = i ? guest : this.first, player = c.s, k = player.weapon;
      const missing = i ? !this.two : this.twoPads && !this.one;
      const ammo = MAG[k] ? '   •   ' + player[MAG[k]] + ' / ' + player[SPARE[k]] : '';
      const state = !c.alive ? (i ? this.message : 'Connecting…') : missing ? 'Press a controller button' :
        player.dead ? 'Killed' : player.hp ? player.hp + ' HP' + ammo : 'Downed';
      const text = 'P' + (i + 1) + '   /   ' + state;
      if (label.textContent !== text) label.textContent = text;
    });
    world.prepareFrame(renderer, firstCamera);
    const hostVisible = mine.group.visible, guestVisible = other?.group.visible;
    const hostHull = this.hostState.hidden && this.hostRide?.group;
    const guestHull = this.vehicle.state.hidden && this.guestRide?.group;
    const hostWas = hostHull?.visible, guestWas = guestHull?.visible;
    try {
      if (hostHull) hostHull.visible = false;
      renderPair(renderer, world.scene, firstCamera, camera, 'vertical', innerWidth, innerHeight, () => {
        world.again(camera);
        if (hostHull) hostHull.visible = hostWas;
        if (guestHull) guestHull.visible = false;
        if (this.first.alive && (sighted || scoped || this.hostRide?.kind & 1)) mine.group.visible = true;
        if (other && this.guestRide && !this.vehicle.state.visible) other.group.visible = false;
        if (other && (this.second.through || this.second.binocular)) other.group.visible = false;
      });
    } finally {
      if (hostHull) hostHull.visible = hostWas;
      if (guestHull) guestHull.visible = guestWas;
      mine.group.visible = hostVisible;
      if (other) other.group.visible = guestVisible;
    }
  }
}
