// The controls: keyboard and mouse, gamepad and touch, all turned into the same actions and one input a tick for
// shared/sim.js. The lists here are also what the help and the menu show, so they can't say something else.
import { RISES } from '../../shared/swim.js';
import { dangles, seated } from '../../shared/transport.js';
import { SAY } from '../../shared/squad.js';
import { InputDevices } from '../../fieldkit/input/devices.js';
import { styleOf } from './focus.js';
import { BTN, CMD, THROW, armed, canTake, drawing, isDown, oneHand, staysLow } from '../../shared/sim.js';
import { BREACH, CHARGE, carried } from '../../shared/charges.js';
import { CALLS, RECON } from '../../shared/strike.js';
import { NOSE, PODS } from '../../shared/heli.js';
import { CANNON, HATCH } from '../../shared/tank.js';
import { TWIN } from '../../shared/boat.js';
import { isPack, TOOL } from '../../shared/packs.js';
import { carries, classOf, gadgetOf } from '../../shared/classes.js';
import { STOW, THIGH_STOW } from '../../shared/clips.js';
import { CTRL, isMouse, keyName, load, padName, padOf, Bindings } from './bindings.js';
import { preferences } from './input-settings.js';
import { scopeOf } from './scope.js';

// what can be taken in hand, in the wheel's order (numbers: shared/clips.js)
export const HELD = 320;   // ms from which a button counts as held (the grenade's: smoke)
export const SLOTS = [{ slot: 1, name: 'Rifle', act: 'rifle' }, { slot: 2, name: 'Pistol', act: 'pistol' }, { slot: 3, name: 'Launcher', act: 'launcher' }, { slot: 4, name: 'Tool', act: 'tool' }, { slot: 5, name: 'Binoculars', act: 'binoculars' }];
// what an action sets off as its key goes down (bindings.js says which key; the others are asked for while they are held)
const DOES = {
  rifle: ['take', 1], pistol: ['take', 2], launcher: ['take', 3], tool: ['take', 4], binoculars: ['take', 5], gadget: ['gadget'], stow: ['take', 0], last: ['last'], next: ['turn', 1], prev: ['turn', -1], reload: ['cmd', CMD.RELOAD], grenade: ['cmd', CMD.GRENADE], smoke: ['cmd', CMD.SMOKE], doors: ['cmd', CMD.DOORS], use: ['cmd', CMD.USE], crouch: ['crouch'], lie: ['lie'],
  flashlight: ['order', SAY.LIGHT], down: ['cmd', CMD.DOWN], map: ['map'], weather: ['weather'], help: ['help'], test: ['test'], graphics: ['graphics'],
};
// for the help: what, on the keyboard and mouse, on a gamepad. @name is the key or button of that action, @name+ all its keys
const HELP = [
  ['Move', ['@forward', '@left', '@back', '@right'], ['Left stick']], ['Look', ['Mouse'], ['Right stick']], ['Fire', ['@fire'], ['@fire']], ['Aim', ['@aim'], ['@aim']],
  ['Change weapon', ['@prev', '@next']], ['Your class’s gun, pistol, launcher', ['@rifle', '@pistol', '@launcher'], ['@rifle', '@pistol', '@launcher']], ['Medic / Support: throw a pack', ['@tool'], ['@tool']], ['Engineer: repair tool', ['@tool'], ['@tool']], ['With it: hold it on a vehicle or a hole in a wall', ['@fire'], ['@fire']], ['Engineer: put the sentry gun down', ['@gadget'], ['@gadget']], ['Assault: breach pack. Again: put it away', ['@gadget'], ['@gadget']], ['With it: change between pack and detonator', ['@aim'], ['@aim']], ['Recon: proximity bomb. Again: put it away', ['@gadget'], ['@gadget']], ['With one of them: stick it there, or set the packs off', ['@fire'], ['@fire']], ['As Recon: binoculars, to call in fire', ['@binoculars+'], ['@binoculars']], ['With them: look through, mark a spot', ['@aim', '@fire'], ['@aim', '@fire']], ['With them: tank, artillery or plane', ['@next', '@reload'], ['↑', '↓']], ['Long rifle, aiming: closer or back', ['@prev', '@next'], ['@last']], ['Long rifle, aiming: hold your breath', ['@sprint'], ['@sprint']], ['Last weapon', ['@last'], ['@last']], ['Put away', ['@stow'], ['@grenade', '@tool']],
  ['Reload', ['@reload'], ['@use']], ['Throw a grenade', ['@grenade'], ['@grenade']], ['Throw a smoke grenade (pad: hold)', ['@smoke'], ['@grenade']], ['Use, get in or out, hold to help someone up', ['@use'], ['@use']],
  ['Automatic night flashlight on or off', ['@flashlight']], ['Spot through binoculars', ['@use'], ['@use']],
  ['Aim at a friendly medic, support soldier or vehicle to request help', ['@talk'], ['@talk']],
  ['Your squad: send it to the flag you look at, or suggest it', ['@talk'], ['@talk']], ['Answer your squad: Confirm or Negative', ['Hold @talk'], ['@talk', 'hold']],
  ['Sprint', ['@sprint'], ['@sprint']], ['Jump, hold to vault', ['@jump'], ['@jump']], ['Crouch', ['@crouch'], ['@crouch']], ['Crouch while held', ['@duck']], ['Lie down, with your class’s gun', ['@lie', 'Hold @crouch'], ['@crouch', 'hold']], ['Walk', ['@walk'], ['Left stick, a little']],
  ['In a car: drive', ['@forward', '@left', '@back', '@right'], ['@fire', '@aim', 'Left stick']], ['Handbrake', ['@jump'], ['@jump']], ['Horn', ['@fire'], ['@tool']], ['In a tank: smoke', ['@grenade'], ['@grenade']], ['Change seat', ['@rifle', '@pistol', '@last'], ['@last']],
  ['Flying a helicopter: up, down', ['@jump', '@crouch'], ['@fire', '@aim']], ['Fly forward, back, sideways', ['@forward', '@left', '@back', '@right'], ['Left stick']], ['Turn, and aim its nose', ['Mouse'], ['Right stick']], ['Fire its rockets', ['@fire'], ['@talk']], ['Transport helicopter: its ramp, its side doors', ['@gadget', '@doors'], ['@gadget', '@doors']], ['Amphibious transport: its ramp', ['@gadget'], ['@gadget']], ['As its gunner: fire, look closer', ['@fire', '@aim'], ['@fire', '@aim']],
  ['Shot down: back from the enemy to yourself, or to them again', ['@jump'], ['@jump']], ['In the plane or falling: jump, open the parachute', ['@jump'], ['@jump']], ['Drop in elsewhere', ['@map'], ['@map']], ['Menu', ['Esc'], ['Menu']], ['Score', ['@score']], ['Time and weather', ['@weather']], ['Graphics', ['@graphics']], ['Go down (test)', ['@down']], ['Show or hide this', ['@help']],
];
// (only where the server lets things be put down for testing, testing.js)
const TESTING = ['Reset shooting range', ['@test']], FIRST = new Bindings();
// ctrl: 'on' where Ctrl crouches, 'full' where it would in full screen (see Controls.ctrl); test: can things be put down here?
export function helpFor(mode, style = 'xbox', ctrl = '', map = FIRST, test = false) {
  const pad = mode === 'pad', all = (id, more) => (pad ? [padName(padOf(map, id), style)] : map.keys[id].slice(0, more ? 2 : 1).filter((c) => c && (!CTRL.includes(c) || ctrl)).map((c) => (CTRL.includes(c) && ctrl === 'full' ? `${keyName(c)}, in full screen` : keyName(c))));
  return [...HELP, ...(test ? [TESTING] : [])].map(([what, keys, pads]) => [what, (pad ? pads || [] : keys).flatMap((k) => { const m = /^(.*)@(\w+)(\+?)$/.exec(k); return m ? all(m[2], m[3]).map((n) => m[1] + n) : k === 'Menu' ? padName(9, style) : k; })]).filter((r) => r[1].length);
}
// Ctrl keeps him crouched for as long as it is held (duck in Orders). Where Ctrl+W closes the page (everywhere but on a Mac) only in full screen, with the keys locked to the game
export const onMac = (n = globalThis.navigator) => /mac/i.test(n?.userAgentData?.platform || n?.platform || '');

// the slot a soldier holds or is busy taking out
export function holding(s) {
  if (armed(s)) return 2; if (s.next) return s.next > THROW ? s.next - THROW : s.next; if (!s.act) return s.weapon;
  return drawing(s) || (STOW.includes(s.act) || s.act === THIGH_STOW ? 0 : s.weapon);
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
  constructor(s) { this.s = s; this.cmd = 0; this.want = null; this.held = 0; this.prev = 2; this.arms = [1, 2]; this.crouch = false; this.prone = false; this.duck = false; this.lowFor = 0; this.stands = false; this.later = 0; this.asked = 0; this.spent = false; this.jumped = false; this.lying = this.none = 0; }
  reset(slot = 1) { this.cmd = this.later = 0; this.crouch = this.prone = this.duck = false; this.want = slot; this.arms = [1, 2]; }
  // the crouch key: down at once; held on, down on the front. Already crouching it stands him up as it is let go, so that
  // holding it can still mean lying down. From lying it brings him up to a crouch
  low() { this.lowFor = 1; this.stands = false; if (this.prone) { this.prone = false; this.lowFor = 0; } else if (this.crouch) this.stands = true; else this.crouch = true; }
  lie() { this.lowFor = 0; this.prone = !this.prone; this.crouch = true; this.asked = 0; if (this.prone && !(this.s.weapon >= 1 && this.s.weapon <= 3)) this.want = 1; }
  rise() { if (this.prone) { this.prone = false; this.crouch = true; } }
  has(k) { return carries(this.s, k); }   // (each class has its own launcher and tool, or none; only one has the binoculars)
  take(k) { if (!this.has(k)) return; if (this.s.prone ? !staysLow(holding(this.s), k) : k > 3 || k < 1) this.rise(); this.want = k; }
  turn(d) { const all = [...SLOTS, { slot: CHARGE }].filter((q) => this.has(q.slot) && (q.slot !== CHARGE || carried(this.s, gadgetOf(this.s)) > 0)), now = all.findIndex((q) => q.slot === (this.want ?? holding(this.s))), n = all.length; this.take(all[now < 0 ? (d > 0 ? 0 : n - 1) : (now + d + n) % n].slot); }
  last() { this.take(this.prev); }   // (one that was in the hands, not one the wheel passed)
  // A gamepad's two: between the two weapons used last (what is no weapon doesn't count), and the class's pack or binoculars out and away again
  swap() { const now = this.want ?? holding(this.s), k = this.arms[0] === now ? this.arms[1] : this.arms[0]; this.take(this.has(k) ? k : now === 1 ? 2 : 1); }
  gear() { const k = [5, 4].find((q) => this.has(q)); if (!k) return; if ((this.want ?? holding(this.s)) === k) this.swap(); else this.take(k); }
  // The sentry gun is put down at once. A breach pack or a proximity bomb comes in his hands, and goes away again
  gadget() {
    const g = gadgetOf(this.s), now = this.want ?? holding(this.s); if (!g) return; this.rise(); if (g === 1) { this.cmd = CMD.GADGET; return; }
    if (now === CHARGE || (g === BREACH && now === 4)) this.swap(); else if (carried(this.s, g) > 0) this.take(CHARGE); else if (g === BREACH && this.lying) this.take(4);
  }
  // Nothing left of it: from the last bomb to the weapon used last. After the last breach pack his hands stay empty, and he
  // changes to the detonator himself, or one press too many would blow him up. When none of his lies out there any more, the weapon used last. (A moment later: what he laid is told by the server)
  runsOut() {
    const { s } = this, g = gadgetOf(s); if (this.want !== null || s.next || s.ride || s.air || g < 2 || carried(s, g) > 0) { this.none = 0; return; }
    if (g !== BREACH) { if (s.weapon === CHARGE && !s.cool) this.swap(); } else if ((s.weapon !== CHARGE && s.weapon !== 4) || this.lying) this.none = 0; else if (++this.none > 30) { this.none = 0; this.swap(); }
  }
  // With a breach pack or its detonator in hand there is nothing to aim: that button goes between the two (to the detonator only, when no pack is left)
  get pair() { return !this.s.ride && !this.s.air && gadgetOf(this.s) === BREACH && [CHARGE, 4].includes(this.want ?? holding(this.s)); }
  flip() { if ((this.want ?? holding(this.s)) === CHARGE) this.take(4); else if (carried(this.s, BREACH) > 0) this.take(CHARGE); }
  // h: { mx, mz, jump, sprint, walk, aim, fire, use, low, duck, sink: down in a helicopter } held now, from any device
  // duck (Ctrl): crouched while it is held, and neither sprinting nor jumping; let go he stands up, unless C asked for the
  // crouch. From lying it brings him up, to stand when it is let go. It never lies him down: C and Z still do, held or not
  input(h) {
    if (this.s.swim) { if (!this.wet) { this.wet = true; this.crouch = false; } this.prone = false; this.lowFor = 0; if (this.stands) { this.stands = this.crouch = false; } if (this.s.swim === RISES) this.crouch = false; } else if (this.wet) { this.wet = false; this.crouch = this.prone = false; }   // (in the water that key is for diving, and again for coming up)
    const duck = !!h.duck && !this.s.ride; if (duck && !this.duck && this.prone) this.crouch = this.prone = false; this.duck = duck; if (duck) { if (h.jump) this.spent = true; h = { ...h, sprint: false, jump: false }; }
    if (this.lowFor > 0) { if (!h.low) { if (this.stands) this.crouch = false; this.lowFor = 0; } else if (++this.lowFor > HOLD) { this.prone = false; this.lie(); } }
    if (h.use && h.near) this.rise(); if (this.prone && !this.s.prone && !this.s.act && ++this.asked > 40) this.prone = false;   // (no room to lie: he stays in the crouch)
    if (h.sprint && h.mz > 0.3 && !this.s.swim) this.crouch = this.prone = false;   // sprinting and jumping stand you up
    if (h.jump && !this.jumped && this.crouch) { this.crouch = this.prone = false; this.spent = true; } this.jumped = h.jump; if (!h.jump && !duck) this.spent = false;
    if (dangles(this.s)) { this.crouch = this.prone = false; if (this.rode && !this.hung) this.want = this.held <= 2 ? this.held || null : null; this.rode = this.hung = true; } else if (this.s.ride) { this.rode = true; this.hung = false; this.want = null; this.crouch = this.prone = false; } else if (this.rode) { this.rode = false; this.want = this.held || null; }   // (out again: what he held before)
    const has = seated(this.s) ? 0 : this.s.weapon; if (has && has !== this.held) { if (this.held) this.prev = this.held; this.held = has; if (has <= 3) this.arms = [has, this.arms.find((k) => k !== has)]; }
    if (this.cmd && this.s.prone && this.cmd !== CMD.RELOAD && !([CMD.DROP_PACK, CMD.GRENADE, CMD.SMOKE].includes(this.cmd) && oneHand(this.s))) { this.later = this.cmd; this.cmd = 0; this.rise(); } if (this.later && !this.s.prone) { this.cmd = this.later; this.later = 0; }   // (what he can't do lying down: up first)
    this.lying = h.lying ?? 1; this.runsOut();
    let cmd = this.cmd;   // a choice of weapon waits until the hands are free, and the latest choice counts
    if (!cmd && this.want !== null) { if (canTake(this.s, this.want)) cmd = this.want === CHARGE ? CMD.GADGET : CMD.HANDS + this.want; else if (isDown(this.s) || this.s.weapon === this.want) this.want = null; }
    return { mx: h.mx, mz: h.mz, cmd, buttons: (h.jump && !this.spent ? BTN.JUMP : 0) | (h.sprint ? BTN.SPRINT : 0) | (h.walk ? BTN.WALK : 0) | (this.crouch || this.prone || duck || h.sink ? BTN.CROUCH : 0) | (this.prone ? BTN.PRONE : 0) | (h.aim ? BTN.AIM : 0) | (h.fire ? BTN.FIRE : 0) | (h.use ? BTN.USE : 0) };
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
    this.map = load(); this.pulse = 0;
    this.latches = { aim: false, sprint: false };
    this.held = { aim: false, sprint: false };
    this.wasHeld = { aim: false, sprint: false };
    addEventListener('blur', () => this.clearActions());
    this.still = true;   // nothing moves: a menu or the map is up
    this.pad = { jump: false, fire: false, aim: false, use: false, low: false, sprint: false, talk: false }; this.finger = { jump: false, fire: false, aim: false, use: false, low: false, talk: false };
    this.mac = onMac(); this.locksKeys = false; if (!this.mac && navigator.keyboard?.lock) addEventListener('fullscreenchange', () => { const full = !!document.fullscreenElement, set = (v) => { this.locksKeys = v; if (!v) for (const k of CTRL) this.keys.delete(k); this.onDevice?.(this.device); }; if (full) navigator.keyboard.lock(this.gameKeys()).then(() => set(!!document.fullscreenElement), () => set(false)); else { navigator.keyboard.unlock(); set(false); } });
    addEventListener('mouseup', (e) => { if (e.button === 0 || e.button === 2) return; this.keys.delete(`Mouse${e.button}`); if (this.locked) e.preventDefault(); }); canvas.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); });   // (the side buttons would go a page back, the middle one scroll)
    addEventListener('wheel', (e) => { if (e.ctrlKey && this.locked) e.preventDefault(); }, { passive: false });   // (or the page would be zoomed)
    this.hook = false;   // the grappling hook would hold where he looks, and Use has nothing else to do
    this.near = false;   // there is something here to use (a gamepad's X reloads otherwise)
    this.isTouch = matchMedia('(pointer: coarse)').matches;   // (a laptop with a touch screen still has a mouse: whichever was used last counts)
    addEventListener('pointerdown', (e) => { const t = e.pointerType === 'touch'; if (t === this.isTouch && !(t && this.device === 'pad')) return; if (e.pointerType === 'pen') return; this.isTouch = t; this.device = 'kbm'; this.onDevice?.(this.device); }, true);
  }
  // the keys the page keeps for itself in full screen, Ctrl with any of them too
  gameKeys() { return [...new Set([...CTRL, ...[...this.map.by.keys()].filter((c) => !isMouse(c)), ...'WASDNJLUTF'.split('').map((c) => `Key${c}`), 'Tab', 'Space'])]; }
  // the player changed what a key does (controls-screen.js)
  remap() { this.clearActions(); this.keys.clear(); if (this.locksKeys) navigator.keyboard.lock(this.gameKeys()).catch(() => {}); this.onDevice?.(this.device); }
  // is the key of this action down?
  down(id) { for (const c of (this.map || FIRST).keys[id]) if (c && (c === 'Mouse0' ? this.mouse.l && (this.locked || this.free) : c === 'Mouse2' ? this.mouse.r && (this.locked || this.free) : CTRL.includes(c) ? this.ctrl && this.keys.has(c) : this.keys.has(c))) return true; return false; }
  // what to call the key or button of an action, for hints; touch: what a finger presses instead
  cap(id, touch = '') { const m = this.map || FIRST; return this.mode === 'touch' ? touch : this.mode === 'pad' ? padName(padOf(m, id), this.padStyle) : keyName(m.keys[id][0]) || 'no key'; }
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
    const o = this.orders; if (!['take', 'turn', 'last', 'swap', 'gear', 'gadget', 'call', 'cmd', 'crouch', 'lie'].includes(name)) return this.on(name, arg); if (this.still) return; if (seated(this.orders.s)) { if (name === 'take' && arg) o.cmd = CMD.SEAT + arg - 1; else if (name === 'turn' || name === 'last' || name === 'swap') o.cmd = CMD.NEXT_SEAT; else if (name === 'cmd' && (arg === CMD.USE || arg === CMD.DOORS || arg === CMD.GRENADE || arg === CMD.SMOKE)) o.cmd = arg === CMD.SMOKE ? CMD.GRENADE : arg; else if (name === 'gadget') o.cmd = CMD.GADGET; return; } const s = o.s; if (name === 'call') { const n = CALLS.length - 1; if (!s.flare) o.cmd = CMD.CALL + (s.call - 1 + arg + n) % n + 1; return; } if (s.weapon === RECON && !s.next && !s.flare) {   // the binoculars: what the flare will ask for
      if (s.aim && name === 'cmd' && arg === CMD.USE) return this.on('order', SAY.SPOT);
      const n = CALLS.length - 1, turn = name === 'cmd' && arg === CMD.RELOAD && this.device !== 'pad' ? 1 : name === 'turn' && s.aim ? arg : 0; if (turn) { o.cmd = CMD.CALL + (s.call - 1 + turn + n) % n + 1; return; } if (name === 'take' && s.aim && arg && arg <= n) { o.cmd = CMD.CALL + arg; return; } }
    if (((name === 'turn') || (name === 'swap') || (name === 'take' && arg === 1)) && s.weapon === 1 && s.aim && s.buttons & BTN.AIM && !s.air && scopeOf(s).zoom.length > 1) return this.on('zoom', name === 'take' || this.device === 'pad' ? 0 : arg);   // (aiming: closer or back, not another weapon)
    if ((name === 'gear' || (name === 'take' && arg === TOOL)) && isPack(classOf(s).tool)) { if (s.packs && !s.air && !isDown(s)) o.cmd = CMD.DROP_PACK; return; }   // (thrown at once, whatever is in his hands)
    if (name === 'cmd' && arg === CMD.USE && this.helping) return;   // (E beside someone down helps him up, by holding)
    if (name === 'cmd' && arg === CMD.USE && this.hook) { o.cmd = CMD.HOOK; return; }   // (nothing else to use, and his grappling hook would hold there)
    if (name === 'gadget') { if (!gadgetOf(s) || s.hp <= 0 || s.dead || s.air) return; if (gadgetOf(s) === 1 || (!carried(s, gadgetOf(s)) && !(gadgetOf(s) === BREACH && this.lying))) this.on('gadget'); }   // (main.js says why not, if there is no room for it)
    if (name === 'cmd' && arg === CMD.DOORS) return; if (name === 'cmd') o.cmd = arg; else if (name === 'crouch' || name === 'lie') { if (name === 'lie') o.lie(); else o.low(); this.latches.sprint = false; } else o[name](arg);
  }
  addLook(dx, dy) { if (this.talk?.open) this.talk.look(dx); else super.addLook(dx, dy); }
  get jumping() { return this.down('jump') || this.pad.jump || this.finger.jump; }   // (also while he can't: it is the key of the death camera, deathcam.js)
  get steadying() { return this.down('sprint') || this.pad.sprint || this.finger.breath; }   // (looking through a sight: holds his breath, scope.js)
  get ctrl() { return this.mac || this.locksKeys; }
  keyDown(e) {
    if (!this.enabled || e.metaKey) return; if (CTRL.includes(e.code)) return;
    if (e.ctrlKey) { if (!this.ctrl) return; e.preventDefault(); } else if (this.locked && (this.map || FIRST).of(e.code)) e.preventDefault();   // (a key the browser has a use for, such as / or ')
    if (!e.repeat) this.press(e.code);   // (Ctrl held is a crouch, and the other keys go on as ever)
  }
  press(code) { const does = DOES[(this.map || FIRST).of(code)]; if (does) this.do(...does); }
  buttonDown(e) { if (!this.enabled) return; const code = `Mouse${e.button}`; if (e.button !== 0 && e.button !== 2) this.keys.add(code); this.press(code); }
  unlocked() { for (const c of this.keys) if (isMouse(c)) this.keys.delete(c); }
  wheel(dy) { const d = this.wheelSteps.turn(dy, performance.now()); if (!d || !this.enabled) return; const code = d > 0 ? 'WheelDown' : 'WheelUp'; this.press(code); if (!DOES[this.map.of(code)]) { this.keys.add(code); this.pulse = 4; } }   // (a turn of the wheel can't be held: it counts for a few ticks)
  // Binoculars in hand, or on their way there: the cross then only chooses what to call in (up and left the one before, down and
  // right the next), looking through them or not, whatever its buttons do otherwise
  get glassy() { const o = this.orders; return !o.s.ride && !o.s.air && (o.want ?? holding(o.s)) === RECON; }
  padGame(g, held0, edge0) {
    const glass = this.glassy, cross = (i) => i >= 12 && i <= 15, b = (i) => !(glass && cross(i)) && held0(i), edge = (i) => !(glass && cross(i)) && edge0(i);
    const p = this.pad, m = (this.map || FIRST).pad, held = b(m.grenade), ride = seated(this.orders.s), use = this.near || isDown(this.orders.s) || ride; if (!this.enabled) return;
    this.hadPad = true;
    if (this.padRide !== ride) {
      this.clearActions();
      this.padRide = ride;
    }
    for (const [k, i] of [['jump', m.jump], ['fire', m.fire], ['aim', m.aim], ['use', m.use], ['low', m.crouch], ['talk', m.talk], ['horn', m.tool], ['sprint', m.sprint]]) {
      p[k] = b(i) && (p[k] || edge(i));
    }
    if (edge(m.grenade)) { p.grenade = true; p.since = performance.now(); }   // (let go soon: a grenade; held: a smoke grenade)
    if (held && edge(m.tool)) {
      p.grenade = false;
      this.do('take', 0);
    } else if (!ride && edge(m.tool)) this.do('gear');
    if (edge(m.last)) this.do('swap'); if (edge(m.gadget)) this.do('gadget');
    if (p.grenade && (!held || performance.now() - p.since > HELD)) {
      p.grenade = false;
      this.do('cmd', ride && this.pilots ? CMD.DOORS : held ? CMD.SMOKE : CMD.GRENADE);   // (a helicopter has none: there it is the side doors)
    }
    if (glass) { const d = edge0(13) || edge0(15) ? 1 : edge0(12) || edge0(14) ? -1 : 0; if (d) this.do('call', d); }
    if (edge(m.crouch)) this.do('crouch');
    if (edge(m.use)) { if (this.hook && !use) p.hooks = performance.now(); else this.do('cmd', use || (this.glassy && this.orders.s.aim) ? CMD.USE : CMD.RELOAD); }
    if (p.hooks && (!b(m.use) || performance.now() - p.hooks > HELD)) { p.hooks = 0; this.do('cmd', b(m.use) && this.hook ? CMD.USE : CMD.RELOAD); }   // (where the grappling hook would hold: tapped it reloads, held it shoots the hook)
    if (edge(m.map)) this.do('map');
    for (const q of SLOTS) if (q.slot < 4 && edge(m[q.act])) this.do('take', q.slot);
  }
  connectPad(g) {
    if (!g?.connected || g.mapping !== 'standard' || this.device === 'pad') return;
    this.padStyle = styleOf(g.id);
    this.device = 'pad';
    this.onDevice?.(this.device);
  }
  // assist(dt, yaw, pitch): the aim help (aimhelp.js), told how he looked before the stick turned the view
  pollGamepad(dt, more) { const { yaw, pitch } = this; super.pollGamepad(dt, more); this.assist?.(dt, yaw, pitch); }
  padGone() {
    if (this.device === 'pad' && this.hadPad) {
      this.clearActions();
      this.hadPad = false;
      this.gpPrev.length = 0;
    }
    for (const key of Object.keys(this.pad)) this.pad[key] = false;
    if (this.device !== 'pad') return;
    this.gpPrev.length = 0;
    this.isTouch = !!this.mobile;
    this.device = 'kbm';
    this.onDevice?.(this.device);
    this.on?.('lost');
  }
  // either stick, for moving a marker over a map
  sticks() { const g = [...(navigator.getGamepads?.() || [])].find((p) => p?.connected), z = (v) => (Math.abs(v) < 0.18 ? 0 : v); return g ? [z(g.axes[0] || 0) || z(g.axes[2] || 0), z(g.axes[1] || 0) || z(g.axes[3] || 0), z(g.axes[2] || 0), z(g.axes[3] || 0)] : [0, 0, 0, 0]; }
  // on the map to drop in on: the way stick or cross is pushed (right and down), and the buttons pressed since last time
  mapPad() { const g = [...(navigator.getGamepads?.() || [])].find((p) => p?.connected), on = (i) => (g?.buttons[i]?.pressed ? 1 : 0), [x, y] = this.sticks(), was = this.mapWas || new Set(), now = new Set([2, 6, 7].filter(on)), hit = new Set([...now].filter((i) => !was.has(i))); this.mapWas = now; return { x: on(15) - on(14) || x, y: on(13) - on(12) || y, hit }; }
  // what to send this tick (yaw and pitch included)
  tick() {
    if (this.pulse > 0 && !--this.pulse) { this.keys.delete('WheelUp'); this.keys.delete('WheelDown'); }
    const o = this.orders, d = (a, b) => (this.down(a) ? 1 : 0) - (this.down(b) ? 1 : 0), p = this.pad, f = this.finger, t = this.touch;
    const aimDown = this.mode === 'pad' ? !!p.aim : this.mode === 'touch' ? !!f.aim : this.down('aim');
    const pressed = aimDown && !this.aimWas; this.aimWas = aimDown;
    const sprintDown = this.mode === 'pad' ? !!p.sprint : this.mode === 'touch' ? !!f.sprint : this.down('sprint');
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
    if (this.still) { this.talk.drop(); return { ...o.input({ mx: 0, mz: 0 }), yaw: this.yaw, pitch: this.pitch }; } const rockets = o.s.ride > 0 && o.s.weapon === PODS, flies = rockets || (o.s.ride > 0 && !o.s.seat && this.pilots), shoots = o.s.ride > 0 && [NOSE, CANNON, HATCH, TWIN].includes(o.s.weapon), say = this.talk.tick(this.down('talk') || (p.talk && !rockets) || f.talk);   // (at the stick of a helicopter with rockets that button fires them; pilots: it is a helicopter he sits in, main.js)
    if (say !== null) this.do('order', say);
    let mx = d('right', 'left'), mz = d('forward', 'back'); if (t.move) { mx = t.mx; mz = t.mz; } else if (this.gp.mx || this.gp.mz) { mx = this.gp.mx; mz = this.gp.mz; }
    if (flies) { const pad = this.device === 'pad'; return { ...o.input({ mx, mz, jump: this.down('jump') || f.jump || (pad && p.fire), sink: this.down('crouch') || this.down('duck') || f.low || (pad && p.aim), fire: this.down('fire') || f.fire || (pad && p.talk) }), yaw: this.yaw, pitch: this.pitch }; }   // (the triggers are up and down)
    if (seated(o.s) && !shoots && this.device === 'pad') { mz = (p.fire ? 1 : 0) - (p.aim ? 1 : 0) || mz; return { ...o.input({ mx, mz, jump: p.jump, fire: p.horn }), yaw: this.yaw, pitch: this.pitch }; }   // (the triggers are the pedals)
    const pair = o.pair; if (pair) { if (pressed && !o.s.dead && o.s.hp > 0) o.flip(); this.latches.aim = false; this.wasHeld.aim = aimDown; }
    const aim = !pair && !o.s.dead && (!seated(o.s) || shoots) && this.action('aim', aimDown);
    const sprint = !o.s.dead && !o.s.ride && this.action('sprint', sprintDown);
    this.held.aim = aim;
    this.held.sprint = sprint;
    return { ...o.input({ mx, mz, jump: this.down('jump') || p.jump || f.jump, sprint, walk: this.down('walk'), aim, fire: this.down('fire') || p.fire || f.fire, use: !(o.s.weapon === RECON && o.s.aim) && (this.down('use') || p.use || f.use), low: this.down('crouch') || p.low || f.low, duck: this.down('duck'), near: this.helping, lying: this.lying }), yaw: this.yaw, pitch: this.pitch };
  }
}
