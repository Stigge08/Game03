import { HookHint } from './hook-hint.js';
import { Breath } from './swim-view.js';
import { heightAt } from '/shared/terrain.js';
import { SquadHud } from './squadhud.js';
import { FIELD_MESSAGES } from '/shared/squad.js';
import { fieldLabel } from './teamwork.js';
import { BattleHud } from './battlehud.js';
import { FightHud } from './fighthud.js';
import { DeathCam, DEATHCAM } from './deathcam.js';
import { Sway, scopeOf, slowing, recoilState, kickView, settleView } from './scope.js';
import { EV } from '/shared/protocol.js';
import { CLASSES, GADGETS, helpTime } from '/shared/classes.js';
import { CHARGE, carried } from '/shared/charges.js';
import { PACKS, TOOL } from '/shared/packs.js';
import { RECON, spotted } from '/shared/strike.js';
import { BTN, REACH, TICK_RATE, isDown, armed, sits, toFallen } from '/shared/sim.js';
import { reloads } from '/shared/clips.js';
import { MAG, SPARE, gunOf, spreadOf } from '/shared/weapons.js';
import { NOBODY, gunBy } from '/shared/emplacement.js';
import { byShut, seatFor } from '/shared/car.js';
import { flagName } from '/shared/battle.js';
import { atHand, seated } from '/shared/transport.js';
import { clear } from '/shared/heli.js';
import { switchAt } from '/shared/lights.js';

function set(node, value) {
  if (node.textContent !== value) node.textContent = value;
}

export class LocalCombat {
  constructor(section, client, input) {
    this.client = client;
    this.input = input;
    this.deathcam = new DeathCam();
    this.kept = {};
    this.ownView = {};
    this.sway = new Sway();
    this.zoom = 0;
    this.recoil = recoilState();
    this.root = document.createElement('div');
    this.root.className = 'local-combat';
    this.hooks = new HookHint();
    this.root.innerHTML = '<div class="binocular"></div><div class="equipment"></div><div class="prompt"></div>';
    [this.glass, this.equipment, this.prompt] = this.root.children;
    section.append(this.root);
    this.breath = new Breath(this.root);
    this.fight = new FightHud(this.root, this.root);
    this.markers = new BattleHud(this.root);
    this.nameOf = id => client.last?.players.get(id)?.name || 'Someone';
    this.kitOf = id => client.last?.players.get(id)?.kit ?? 0;
    this.notice = document.createElement('div');
    this.notice.className = 'local-call';
    this.notice.hidden = true;
    this.root.append(this.notice);
    this.squad = new SquadHud(this.root, (text, seconds) => this.say(text, seconds)); this.squad.flagOf = (i) => flagName(this.client.battle, i);
    const stack = document.createElement('div');
    stack.className = 'local-status';
    stack.append(this.squad.box, this.equipment);
    this.root.append(stack);
    this.ground = (x, z) => heightAt(client.map, x, z);
    this.markers.widthScale = 0.5;
  }
  say(text, seconds) {
    this.notice.textContent = text;
    this.notice.hidden = false;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.notice.hidden = true; }, seconds * 1000);
  }
  event(e) {
    const { client: c, fight } = this;
    if (e.type === EV.SAID) {
      if (FIELD_MESSAGES[e.kind]) {
        const label = fieldLabel(e, c, this.nameOf);
        this.say(label + FIELD_MESSAGES[e.kind], label ? 4.5 : 2);
      } else this.squad.heard(e, this.nameOf(e.by), e.by === c.id);
    }
    if (e.type === EV.HIT) fight.hit(e.flags, !!c.team && c.last?.players.get(e.id)?.team === c.team);
    if (e.type === EV.HURT) fight.hurt(e);
    if (e.type === EV.GLANCE) fight.glance();
    if (e.type === EV.FELL && e.id === c.id && e.by !== c.id && e.by !== NOBODY && e.flags & 6) {
      this.deathcam.start(e.by, matchMedia('(prefers-reduced-motion: reduce)').matches);
      this.deathcam.killed = !!(e.flags & 4);
      this.deathcam.sentry = !!(e.flags & 64);
    }
  }
  // Give the downed player time to watch the attacker before offering deployment.
  watching(dt, deathcam) {
    const { client: c } = this;
    if (!c.alive || !c.s.dead) { this.elapsed = 0; this.skip = false; return false; }
    this.elapsed = (this.elapsed || 0) + dt;
    if (this.elapsed > .3 && this.input.jumping) this.skip = true;
    return !this.skip && this.elapsed < (deathcam?.on && deathcam.killed ? DEATHCAM.first : 1.6);
  }
  shot(b, s) {
    const gun = gunOf(s);
    if (!seated(s) && b.gun != null && gun?.kick) kickView(this.recoil, this.input, s, gun);
  }
  aim(dt) {
    const { client: c, input, sway } = this, s = c.s, scope = scopeOf(s);
    settleView(this.recoil, input, dt);
    if (this.scope !== scope) { this.scope = scope; this.zoom = 0; }
    const aiming = c.alive && s.hp > 0 && !s.air && !seated(s) && s.aim && (s.buttons & BTN.AIM);
    this.binocular = !!aiming && s.weapon === RECON;
    this.through = !!aiming && !!scope.through;
    this.fov = this.binocular ? 11 : aiming ? scope.zoom[this.zoom] : 62;
    input.opt.adsLook = this.binocular ? { pad: .86 } : slowing(this.fov, scope.look);
    const [y, p] = sway.step(dt, scope, { on: this.through && !input.still, hold: input.steadying,
      rest: (s.prone ? .25 : s.crouch ? .55 : 1) * (Math.hypot(s.vx, s.vz) > .5 ? 1.8 : 1) });
    input.yaw += y;
    this.recoil.was += p;
    input.pitch = Math.max(-1.35, Math.min(1.35, input.pitch + p));
  }
  update(camera, dt, grenades, night, sighted, binocular, sway, deathcam) {
    const { client: c, input, root, fight } = this, s = c.s;
    root.hidden = !c.alive || !c.map;
    if (root.hidden) return;
    this.squad.answers(c.squad && !s.dead ? input.talk.pick : -1);
    this.squad.update(c.squad, c.id, this.nameOf, input.cap('talk', 'Squad'), this.kitOf, c.team);
    const people = [...c.others()], scope = scopeOf(s), gun = seated(s) ? null : gunOf(s);
    this.people = people;
    const aiming = (s.hp > 0 || armed(s)) && s.aim && !!(s.buttons & BTN.AIM);
    const watching = deathcam.watching;
    this.glass.hidden = !binocular || watching;
    root.classList.toggle('local-optics', sighted || binocular);
    if (!watching) {
      for (const o of people) o.down = isDown(o);
      this.markers.update(c.battle, c.team, s, people, camera, this.ground, dt, c.squad, sighted || binocular, c.map.cars);
    } else this.markers.world.hidden = true;
    this.breath.update(c.map, c.alive ? s : {}, dt, true, (k, n) => input.cap(k, n));
    const use = input.cap('use');
    fight.owner = c.id;
    fight.update(s, { grenades, gun, night, sighted: sighted && !watching,
      scope: scope.reticle && aiming ? scope : null, fov: camera.fov, trail: { x: 0, y: 0 },
      breath: sway.left, holds: sway.held, tips: sighted && scope.breath ? input.cap('sprint') + ' Hold breath   ·   ' + input.cap(input.mode === 'pad' ? 'last' : 'next') + ' Zoom' : '',
      gap: gun ? Math.tan(spreadOf(gun, s, aiming)) * innerHeight / 2 / Math.tan(camera.fov * Math.PI / 360) + 5 : 0,
      yaw: input.yaw, blood: c.blood, helped: c.helped, helping: s.hp > 0, dead: s.dead, hold: use, draw: s.hp === 0 && sits(s) && !armed(s) && s.mag2 + s.spare2 > 0 ? input.cap('fire', 'Fire') : '', dt });
    const kit = CLASSES[s.kit], gadget = kit.gadget, tool = PACKS[kit.tool];
    const held = s.weapon === RECON ? 'Binoculars' : s.weapon === CHARGE ? GADGETS[gadget]?.name :
      s.weapon === TOOL ? tool?.name : gun?.name;
    const gear = gadget ? GADGETS[gadget].name + ' ' + (gadget > 1 ? carried(s, gadget) : s.wait ? '…' : '1') : tool?.name;
    const cooldown = s.wait && !s.packs ? ' ' + Math.ceil(s.wait / TICK_RATE) + 's' : '';
    set(this.equipment, [held || 'Hands', 'Grenades ' + s.nades, 'Smoke ' + s.smokes, tool?.holds ? tool.name + ' ' + s.packs : gear && gear + cooldown].filter(Boolean).join('   ·   '));
    const help = s.hp > 0 && !s.ride && people.some(o => o.team === c.team && !o.dead && isDown(o) && toFallen(o, s.x, s.z) < REACH);
    let action = s.dead ? '' : !s.hp ? 'Hold to give up' : isDown(s) ? 'Get up' : help ? 'Revive · ' + helpTime(s) + 's' :
      s.air ? '' : s.hang > 0 ? '' : s.hold && atHand(c.map.cars[s.ride - 1], s, clear(c.map, c.map.cars[s.ride - 1])) === 'rope' ? 'Down the rope' : s.ride ? 'Get out' : s.man ? 'Leave gun' : gunBy(c.map, s) ? 'Use gun' :
      seatFor(c.map, s) ? 'Get in' : s.grounded && switchAt(c.map, s) ? 'Switch light' : byShut(c.map, s) ? 'Locked until the base is taken' : '';
    const grips = this.hooks.see(c.map, s, this.clips?.(), !!action);
    if (grips) action = grips.text;
    input.hook = !!grips?.shoots;
    input.helping = help;
    input.near = !!action && !input.hook;
    const hit = binocular && spotted(c.map, s);
    const range = hit ? Math.round(Math.hypot(hit.x - s.x, hit.y - s.y, hit.z - s.z)) + ' m   ·   ' : '';
    set(this.prompt, watching ? '' : binocular ? range + use + '  Spot' : reloads(s.act) ? 'Reloading…' :
      action && s.hp ? (input.hook && input.mode === 'pad' ? 'Hold ' : '') + use + '  ' + action : gun && s[MAG[s.weapon]] === 0 && s[SPARE[s.weapon]] > 0 ? (input.mode === 'pad' ? use : input.cap('reload')) + '  Reload' : '');
  }
}
