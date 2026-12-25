// The controls: keyboard and mouse, gamepad and touch, all turned into the same actions and one input a tick for
// shared/sim.js. The lists here are also what the help and the menu show, so they can't say something else.
import { SAY } from '../../shared/squad.js';
import { InputDevices, PAD } from '../../fieldkit/input/devices.js';
import { BTN, CMD, THROW, canTake, isDown } from '../../shared/sim.js';
import { CALLS, RECON } from '../../shared/strike.js';
import { carries } from '../../shared/classes.js';
import { DRAW, STOW } from '../../shared/clips.js';
import { preferences } from './input-settings.js';
import { scopeOf } from './scope.js';

// what can be taken in hand, in the wheel's order (numbers: shared/clips.js)
export const SLOTS = [{ slot: 1, name: 'Rifle', key: '1', pad: 14 }, { slot: 2, name: 'Pistol', key: '2', pad: 12 }, { slot: 3, name: 'Launcher', key: '3', pad: 15 }, { slot: 4, name: 'Tool', key: '4', pad: 11 }, { slot: 5, name: 'Binoculars', key: '5', pad: 13 }];
const KEYS = {
  Digit1: ['take', 1], Digit2: ['take', 2], Digit3: ['take', 3], Digit4: ['take', 4], Digit5: ['take', 5], KeyX: ['take', 0], KeyQ: ['last'], KeyR: ['cmd', CMD.RELOAD], KeyG: ['cmd', CMD.GRENADE], KeyE: ['cmd', CMD.USE], KeyC: ['crouch'], KeyZ: ['lie'], KeyB: ['take', 5],
  KeyK: ['cmd', CMD.DOWN], KeyM: ['map'], KeyT: ['weather'], KeyH: ['help'], KeyP: ['test'], KeyO: ['graphics'],
};
// for the help: what, on the keyboard and mouse, on a gamepad (button numbers as in PAD, or words)
export const HELP = [
  ['Move', ['W', 'A', 'S', 'D'], ['Left stick']], ['Look', ['Mouse'], ['Right stick']], ['Fire', ['Left mouse'], [7]], ['Aim', ['Right mouse'], [6]],
  ['Change weapon', ['Wheel'], [3]], ['Your class’s gun, pistol, launcher', ['1', '2', '3'], [14, 12, 15]], ['Medic: medpack. Support: ammo pack', ['4'], [11]], ['With it: put it down', ['Left mouse'], [7]], ['As Recon: binoculars, to call in fire', ['5', 'B'], [13]], ['With them: look through, mark a spot', ['Right mouse', 'Left mouse'], [6, 7]], ['With them: tank, artillery or plane', ['Wheel', 'R'], [2]], ['Long rifle, aiming: closer or back', ['Wheel'], [3]], ['Long rifle, aiming: hold your breath', ['Shift'], [10]], ['Last weapon', ['Q'], [4, 3]], ['Put away', ['X'], [4, 11]],
  ['Reload', ['R'], [2]], ['Throw a grenade', ['G'], [4]], ['Use, get in or out, hold to help someone up', ['E'], [2]],
  ['Your squad: send it to the flag you look at, or suggest it', ['F'], [5]], ['Answer your squad: Confirm or Negative', ['Hold F'], [5, 'hold']],
  ['Sprint', ['Shift'], [10]], ['Jump, hold to vault', ['Space'], [0]], ['Crouch', ['C'], [1]], ['Crouch while held', ['Ctrl']], ['Lie down, with your class’s gun', ['Z', 'Hold C'], [1, 'hold']], ['Walk', ['Alt'], ['Left stick, a little']],
  ['In a car: drive', ['W', 'A', 'S', 'D'], [7, 6, 'Left stick']], ['Handbrake', ['Space'], [0]], ['Horn', ['Left mouse'], [11]], ['Change seat', ['1–5', 'Q'], [3]],
  ['Shot down: back from the enemy to yourself, or to them again', ['Space'], [0]], ['In the plane or falling: jump, open the parachute', ['Space'], [0]], ['Drop in elsewhere', ['M'], [8]], ['Menu', ['Esc'], [9]], ['Score', ['Tab'], null], ['Time and weather', ['T'], null], ['Graphics', ['O'], null], ['Go down (test)', ['K'], null], ['Show or hide this', ['H'], null],
];
// (only where the server lets things be put down for testing, testing.js)
export const TESTING = [['Put things down (test)', ['P'], null]];
// ctrl: 'on' where Ctrl crouches, 'full' where it would in full screen (see Controls.ctrl)
export const helpFor = (mode, style = 'xbox', ctrl = '') => HELP.map(([what, keys, pad]) => [what, mode === 'pad' ? pad?.map((b) => (typeof b === 'number' ? PAD[style][b] : b)) : what === 'Crouch while held' ? ctrl && [ctrl === 'on' ? 'Ctrl' : 'Ctrl, in full screen'] : keys]).filter((r) => r[1]);
// Ctrl keeps him crouched for as long as it is held (duck in Orders). Where Ctrl+W closes the page (everywhere but on a Mac) only in full screen, with the keys locked to the game
const CTRL = ['ControlLeft', 'ControlRight'], LOCKED = [...CTRL, ...Object.keys(KEYS), 'KeyF', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyN', 'KeyJ', 'KeyL', 'KeyU', 'Tab', 'Space'];
export const onMac = (n = globalThis.navigator) => /mac/i.test(n?.userAgentData?.platform || n?.platform || '');

// the slot a soldier holds or is busy taking out
export function holding(s) {
  if (s.next) return s.next > THROW ? s.next - THROW : s.next; if (!s.act) return s.weapon;
  const k = DRAW.indexOf(s.act); return k > 0 ? k : STOW.includes(s.act) ? 0 : s.weapon;
}
// How the scroll wheel counts: the first movement after a pause is a step at once; what follows (a trackpad's long
// glide) needs more movement and time for each further one.
export class WheelSteps {
  constructor() { this.at = -1e9; this.stepAt = -1e9; this.sum = 0; }
  turn(dy, now) {
    if (!dy) return 0; const fresh = now - this.at > 160 || Math.sign(dy) !== Math.sign(this.dir); this.at = now; this.dir = dy;
    if (fresh) this.sum = 0; this.sum += dy; if (!fresh && (Math.abs(this.sum) < 90 || now - this.stepAt < 120)) return 0;
    this.sum = 0; this.stepAt = now; return Math.sign(dy);
  }
}
// The part without a page: what is asked for, and what of it can be sent this tick. Tests run it alone.
const HOLD = 20;   // ticks the crouch key is held before he goes on down
export class Orders {
  constructor(s) { this.s = s; this.cmd = 0; this.want = null; this.held = 0; this.prev = 2; this.crouch = false; this.prone = false; this.duck = false; this.lowFor = 0; this.stands = false; this.later = 0; this.asked = 0; this.spent = false; this.jumped = false; }
  reset(slot = 1) { this.cmd = this.later = 0; this.crouch = this.prone = this.duck = false; this.want = slot; }
  // the crouch key: down at once; held on, down on the front. Already crouching it stands him up as it is let go, so that
  // holding it can still mean lying down. From lying it brings him up to a crouch
  low() { this.lowFor = 1; this.stands = false; if (this.prone) { this.prone = false; this.lowFor = 0; } else if (this.crouch) this.stands = true; else this.crouch = true; }
  lie() { this.lowFor = 0; this.prone = !this.prone; this.crouch = true; this.asked = 0; if (this.prone && this.s.weapon !== 1) this.want = 1; }
  rise() { if (this.prone) { this.prone = false; this.crouch = true; } }
  has(k) { return carries(this.s, k); }   // (each class has its own launcher and tool, or none; only one has the binoculars)
  take(k) { if (!this.has(k)) return; if (k !== 1) this.rise(); this.want = k; }
  turn(d) { const all = SLOTS.filter((q) => this.has(q.slot)), now = all.findIndex((q) => q.slot === (this.want ?? holding(this.s))), n = all.length; this.take(all[now < 0 ? (d > 0 ? 0 : n - 1) : (now + d + n) % n].slot); }
  last() { this.take(this.prev); }   // (one that was in the hands, not one the wheel passed)
  // h: { mx, mz, jump, sprint, walk, aim, fire, use, low, duck } held now, from any device
  // duck (Ctrl): crouched while it is held, and neither sprinting nor jumping; let go he stands up, unless C asked for the
  // crouch. From lying it brings him up, to stand when it is let go. It never lies him down: C and Z still do, held or not
  input(h) {
    const duck = !!h.duck && !this.s.ride; if (duck && !this.duck && this.prone) this.crouch = this.prone = false; this.duck = duck; if (duck) { if (h.jump) this.spent = true; h = { ...h, sprint: false, jump: false }; }
    if (this.lowFor > 0) { if (!h.low) { if (this.stands) this.crouch = false; this.lowFor = 0; } else if (++this.lowFor > HOLD) { this.prone = false; this.lie(); } }
    if (h.use && h.near) this.rise(); if (this.prone && !this.s.prone && !this.s.act && ++this.asked > 40) this.prone = false;   // (no room to lie: he stays in the crouch)
    if (h.sprint && h.mz > 0.3) this.crouch = this.prone = false;   // sprinting and jumping stand you up
    if (h.jump && !this.jumped && this.crouch) { this.crouch = this.prone = false; this.spent = true; } this.jumped = h.jump; if (!h.jump && !duck) this.spent = false;
    if (this.s.ride) { this.rode = true; this.want = null; this.crouch = this.prone = false; } else if (this.rode) { this.rode = false; this.want = this.held || null; }   // (out again: what he held before)
    const has = this.s.weapon; if (has && has !== this.held) { if (this.held) this.prev = this.held; this.held = has; }
    if (this.cmd && this.s.prone && this.cmd !== CMD.RELOAD) { this.later = this.cmd; this.cmd = 0; this.rise(); } if (this.later && !this.s.prone) { this.cmd = this.later; this.later = 0; }   // (what he can't do lying down: up first)
    let cmd = this.cmd;   // a choice of weapon waits until the hands are free, and the latest choice counts
    if (!cmd && this.want !== null) { if (canTake(this.s, this.want)) cmd = CMD.HANDS + this.want; else if (isDown(this.s) || this.s.weapon === this.want) this.want = null; }
    return { mx: h.mx, mz: h.mz, cmd, buttons: (h.jump && !this.spent ? BTN.JUMP : 0) | (h.sprint ? BTN.SPRINT : 0) | (h.walk ? BTN.WALK : 0) | (this.crouch || this.prone || duck ? BTN.CROUCH : 0) | (this.prone ? BTN.PRONE : 0) | (h.aim ? BTN.AIM : 0) | (h.fire ? BTN.FIRE : 0) | (h.use ? BTN.USE : 0) };
  }
  sent() { this.cmd = 0; }
}

// Talking to the squad with one key: a tap is about the flag he looks at; held, the view stands still, turning it picks one of
// the answers, and letting go says it. Tests run it alone.
export const ANSWERS = [SAY.YES, SAY.NO];
export class Talk {
  constructor() { this.held = 0; this.at = 0; }
  get open() { return this.held > 16; }   // (ticks)
  get pick() { return this.open ? (this.at > 0.07 ? 1 : 0) : -1; }   // (the first unless he turns right)
  look(dx) { this.at = Math.max(-0.12, Math.min(0.16, this.at + dx)); }
  drop() { this.held = 0; this.at = 0; }
  // once a tick: is it down? What to say as it is let go, or null
  tick(down) { if (down) { this.held++; return null; } if (!this.held) return null; const say = this.open ? ANSWERS[this.pick] : SAY.POINT; this.drop(); return say; }
}

export class Controls extends InputDevices {
  // s: the player's soldier; on(name): the things that aren't the soldier's: map, weather, graphics, help, order (what to say to the squad, SAY)
  constructor(canvas, s, on) {
    super(canvas, { sensKey: 'game03.sens', invertKey: 'game03.invert', preventKeys: ['Tab', 'Space', 'AltLeft', 'ArrowUp', 'ArrowDown'], pitchLimit: 1.35, adsLook: { mouse: 0.45, pad: 0.55, touch: 0.45 } });
    this.orders = new Orders(s); this.on = on; this.talk = new Talk(); this.wheelSteps = new WheelSteps(); this.free = false;   // free: mouse buttons count without a captured mouse (tests)
    this.preferences = preferences();
    this.latches = { aim: false, sprint: false };
    this.held = { aim: false, sprint: false };
    this.wasHeld = { aim: false, sprint: false };
    addEventListener('blur', () => this.clearActions());
    this.still = true;   // nothing moves: a menu or the map is up
    this.pad = { jump: false, fire: false, aim: false, use: false, low: false, sprint: false, talk: false }; this.finger = { jump: false, fire: false, aim: false, use: false, low: false, talk: false };
    this.mac = onMac(); this.locksKeys = false; if (!this.mac && navigator.keyboard?.lock) addEventListener('fullscreenchange', () => { const full = !!document.fullscreenElement, set = (v) => { this.locksKeys = v; if (!v) for (const k of CTRL) this.keys.delete(k); this.onDevice?.(this.device); }; if (full) navigator.keyboard.lock(LOCKED).then(() => set(!!document.fullscreenElement), () => set(false)); else { navigator.keyboard.unlock(); set(false); } });
    addEventListener('wheel', (e) => { if (e.ctrlKey && this.locked) e.preventDefault(); }, { passive: false });   // (or the page would be zoomed)
    this.near = false;   // there is something here to use (a gamepad's X reloads otherwise)
    this.isTouch = matchMedia('(pointer: coarse)').matches;   // (a laptop with a touch screen still has a mouse: whichever was used last counts)
    addEventListener('pointerdown', (e) => { const t = e.pointerType === 'touch'; if (t === this.isTouch && !(t && this.device === 'pad')) return; if (e.pointerType === 'pen') return; this.isTouch = t; this.device = 'kbm'; this.onDevice?.(this.device); }, true);
  }
  get mode() { return this.device === 'pad' ? 'pad' : this.isTouch ? 'touch' : 'kbm'; }
  clearActions() {
    this.latches.aim = this.latches.sprint = false;
    this.talk.drop();
    for (const key of Object.keys(this.pad)) this.pad[key] = false;
  }
  action(name, down) {
    if (this.preferences[this.mode][name] && down && !this.wasHeld[name]) this.latches[name] = !this.latches[name];
    this.wasHeld[name] = down;
    return this.preferences[this.mode][name] ? this.latches[name] : down;
  }
  do(name, arg) {
    const o = this.orders; if (!['take', 'turn', 'last', 'cmd', 'crouch', 'lie'].includes(name)) return this.on(name, arg); if (this.still) return; if (this.orders.s.ride) { if (name === 'take' && arg) o.cmd = CMD.SEAT + arg - 1; else if (name === 'turn' || name === 'last') o.cmd = CMD.NEXT_SEAT; else if (name === 'cmd' && arg === CMD.USE) o.cmd = arg; return; } const s = o.s; if (s.weapon === RECON && !s.next && !s.flare) {   // the binoculars: what the flare will ask for
      const n = CALLS.length - 1, turn = name === 'cmd' && arg === CMD.RELOAD ? 1 : name === 'turn' && s.aim ? arg : 0; if (turn) { o.cmd = CMD.CALL + (s.call - 1 + turn + n) % n + 1; return; } if (name === 'take' && s.aim && arg && arg <= n) { o.cmd = CMD.CALL + arg; return; } }
    if (((name === 'turn') || (name === 'take' && arg === 1)) && s.weapon === 1 && s.aim && s.buttons & BTN.AIM && !s.air && scopeOf(s).zoom.length > 1) return this.on('zoom', name === 'take' || this.device === 'pad' ? 0 : arg);   // (aiming: closer or back, not another weapon)
    if (name === 'cmd' && arg === CMD.USE && this.helping) return;   // (E beside someone down helps him up, by holding)
    if (name === 'cmd') o.cmd = arg; else if (name === 'crouch' || name === 'lie') { if (name === 'lie') o.lie(); else o.low(); this.latches.sprint = false; } else o[name](arg);
  }
  addLook(dx, dy) { if (this.talk?.open) this.talk.look(dx); else super.addLook(dx, dy); }
  get jumping() { return this.keys.has('Space') || this.pad.jump || this.finger.jump; }   // (also while he can't: it is the key of the death camera, deathcam.js)
  get steadying() { return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.pad.sprint || this.finger.breath; }   // (looking through a sight: holds his breath, scope.js)
  get ctrl() { return this.mac || this.locksKeys; }
  keyDown(e) {
    if (!this.enabled || e.metaKey) return; if (CTRL.includes(e.code)) return;
    if (e.ctrlKey) { if (!this.ctrl) return; e.preventDefault(); } if (!e.repeat && KEYS[e.code]) this.do(...KEYS[e.code]);   // (Ctrl held is a crouch, and the other keys go on as ever)
  }
  wheel(dy) { const d = this.wheelSteps.turn(dy, performance.now()); if (d) this.do('turn', d); }
  padGame(g, b, edge) {
    const p = this.pad, ride = !!this.orders.s.ride, use = this.near || isDown(this.orders.s) || this.orders.s.ride > 0; if (!this.enabled) return;
    this.hadPad = true;
    if (this.padRide !== ride) {
      this.clearActions();
      this.padRide = ride;
    }
    for (const [k, i] of [['jump', 0], ['fire', 7], ['aim', 6], ['use', 2], ['low', 1], ['talk', 5], ['horn', 11], ['sprint', 10]]) {
      p[k] = b(i) && (p[k] || edge(i));
    }
    if (edge(4)) p.grenade = true;
    if (b(4) && (edge(3) || edge(11))) {
      p.grenade = false;
      this.do(edge(3) ? 'last' : 'take', 0);
    } else {
      if (edge(3)) this.do('turn', 1);
      if (!ride && edge(11)) this.do('take', 4);
    }
    if (!b(4) && p.grenade) {
      p.grenade = false;
      this.do('cmd', CMD.GRENADE);
    }
    if (edge(1)) this.do('crouch');
    if (edge(2)) this.do('cmd', use ? CMD.USE : CMD.RELOAD);
    if (edge(8)) this.do('map');
    for (const q of SLOTS) if (q.pad !== 11 && edge(q.pad)) this.do('take', q.slot);
  }
  connectPad(g) {
    if (!g?.connected || g.mapping !== 'standard' || this.device === 'pad') return;
    this.padStyle = !/xbox|xinput|045e/i.test(g.id) && /054c|playstation|dualsense|dualshock|wireless controller/i.test(g.id) ? 'ps' : 'xbox';
    this.device = 'pad';
    this.onDevice?.(this.device);
  }
  padGone() {
    if (this.device === 'pad' && this.hadPad) {
      this.clearActions();
      this.hadPad = false;
      this.gpPrev.length = 0;
    }
    for (const key of Object.keys(this.pad)) this.pad[key] = false;
    if (!this.mobile || this.device !== 'pad') return;
    this.gpPrev.length = 0;
    this.isTouch = true;
    this.device = 'kbm';
    this.onDevice?.(this.device);
  }
  // either stick, for moving a marker over a map
  sticks() { const g = [...(navigator.getGamepads?.() || [])].find((p) => p?.connected), z = (v) => (Math.abs(v) < 0.18 ? 0 : v); return g ? [z(g.axes[0] || 0) || z(g.axes[2] || 0), z(g.axes[1] || 0) || z(g.axes[3] || 0), z(g.axes[2] || 0), z(g.axes[3] || 0)] : [0, 0, 0, 0]; }
  // what to send this tick (yaw and pitch included)
  tick() {
    const o = this.orders, k = this.keys, d = (a, b) => (k.has(a) ? 1 : 0) - (k.has(b) ? 1 : 0), p = this.pad, f = this.finger, t = this.touch, mouse = this.locked || this.free, has = (c) => k.has(c);
    const aimDown = this.mode === 'pad' ? !!p.aim : this.mode === 'touch' ? !!f.aim : this.mouse.r && mouse;
    const sprintDown = this.mode === 'pad' ? !!p.sprint : this.mode === 'touch' ? !!f.sprint : has('ShiftLeft') || has('ShiftRight');
    if (this.still || this.inputMode !== this.mode || this.riding !== !!o.s.ride || this.dead !== !!o.s.dead) {
      this.latches.aim = this.latches.sprint = false;
      if (this.still || this.riding !== !!o.s.ride || this.dead !== !!o.s.dead) {
        this.wasHeld.aim = aimDown;
        this.wasHeld.sprint = sprintDown;
      }
      this.inputMode = this.mode;
      this.riding = !!o.s.ride;
      this.dead = !!o.s.dead;
    }
    if (this.still) { this.talk.drop(); return { ...o.input({ mx: 0, mz: 0 }), yaw: this.yaw, pitch: this.pitch }; } const say = this.talk.tick(has('KeyF') || p.talk || f.talk); if (say !== null) this.do('order', say);
    let mx = d('KeyD', 'KeyA') || d('ArrowRight', 'ArrowLeft'), mz = d('KeyW', 'KeyS') || d('ArrowUp', 'ArrowDown'); if (t.move) { mx = t.mx; mz = t.mz; } else if (this.gp.mx || this.gp.mz) { mx = this.gp.mx; mz = this.gp.mz; }
    if (o.s.ride && this.device === 'pad') { mz = (p.fire ? 1 : 0) - (p.aim ? 1 : 0) || mz; return { ...o.input({ mx, mz, jump: p.jump, fire: p.horn }), yaw: this.yaw, pitch: this.pitch }; }   // (the triggers are the pedals)
    const aim = !o.s.dead && !o.s.ride && this.action('aim', aimDown);
    const sprint = !o.s.dead && !o.s.ride && this.action('sprint', sprintDown);
    this.held.aim = aim;
    this.held.sprint = sprint;
    return { ...o.input({ mx, mz, jump: has('Space') || p.jump || f.jump, sprint, walk: has('AltLeft'), aim, fire: (this.mouse.l && mouse) || p.fire || f.fire, use: has('KeyE') || p.use || f.use, low: has('KeyC') || p.low || f.low, duck: this.ctrl && CTRL.some(has), near: this.helping }), yaw: this.yaw, pitch: this.pitch };
  }
}
