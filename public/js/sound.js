// What the world sounds like: wind, rain, thunder, guns far off, falling water, birds by day and
// crickets by night, and everyone's footsteps. All of it is made in code on fieldkit's AudioCore (which places a sound,
// dulls it and delays it by its distance). Where there is a recorded sound (recorded.js) that is heard instead, through the
// same places, limits and distances. Nothing here decides anything.
import { AudioCore } from '/fieldkit/audio/core.js';
import { Voices, ENGINE, Recorded } from './recorded.js';
import { VOLUMES, gain as loud, keep, volume } from './volumes.js';
import { toWorld } from '/shared/houses.js';
import { wiring } from '/shared/lights.js';
import { GUNS } from '/shared/weapons.js';

const rnd = (a, b) => a + Math.random() * (b - a), clamp01 = (v) => Math.min(1, Math.max(0, v)), FAR = 9000, blend = (d, a, b) => { const t = clamp01((d - a) / (b - a)); return t * t * (3 - 2 * t); };   // (0 at a, 1 at b)
// How many sounds may play at once: faint ones stop being let in first, then loud ones, and your own last. (amb: birds, thunder, explosions)
const ENGINES = 5;   // (recorded engines heard at once)
const ROOM = { faint: 48, loud: 72, own: 96, amb: 30 };
const VOICE = 0.21;   // (how loud the voices are. With the slider where it begins, 0.7, about as one's own rifle; `most` in volumes.js lets it go 3 dB over that)
const RADIO = { order: [660, 880, 880], idea: [700, 700], yes: [620, 830], no: [520, 390] };   // (Hz)
// Which kind each sound is of, for the volumes (volumes.js): by the method that makes it. What isn't here is of the
// surroundings; test/volumes.test.js asks for a line for every new one. (the war far off: distant, by its own level)
const OF = {
  weapons: ['shot', 'crack', 'impact', 'boom', 'ring', 'launch', 'cannon', 'breech', 'rocket', 'pin', 'clink', 'flare', 'whistle', 'casing', 'draw', 'struck', 'helmetOff', 'helmetLands', 'click', 'crumble', 'breaks', 'glass', 'slam', 'creak', 'sentry', 'mend', 'placed', 'stick', 'beep', 'glance', 'smoke', 'hiss'],
  vehicles: ['motors', 'motor', 'clatter', 'rotor', 'clang', 'crash', 'burst', 'rim', 'door', 'servo', 'aloft', 'slide', 'buzzer', 'jet'],
  around: ['swim', 'grapple', 'flick', 'happen', 'step', 'fall', 'landed', 'canopy', 'rustle', 'snap', 'thud', 'song', 'owl', 'blaze', 'burn', 'weather', 'update'],
  radio: ['speak', 'radio', 'flag'], screen: ['marked', 'pick'],
};
export class Sound extends AudioCore {
  constructor() { super({ maxVoices: { placed: Infinity, flat: Infinity, amb: Infinity } }); this.playing = []; this.level = Object.fromEntries(VOLUMES.map(({ id }) => [id, volume(id)])); this.kind = 'around'; this.moving = []; this.beds = null; this.under = 0; this.spoken = new Voices(); this.next = { bird: 0, look: 0, owl: 0 }; this.falls = []; this.rec = new Recorded(); }
  ready() {
    // One value that is no number stays in a filter for good, and the browser then plays nothing at all. The engine's muffling
    // filter lies in the way of every sound and the game never closes it, so it is left out; tend() watches the rest.
    this.ear = this.ctx.createAnalyser(); this.ear.fftSize = 32; this.master.connect(this.ear); this.master.disconnect(this.muffler); this.open = this.ctx.createGain(); this.sunk = this.ctx.createBiquadFilter(); this.sunk.type = 'lowpass'; this.sunk.Q.value = 0.3; this.sunk.frequency.value = 20000; this.under_ = false; this.master.connect(this.open).connect(this.sunk).connect(this.mix); this.deaf = null; this.clock = null;
    // filters and places worked out 375 times a second instead of 48,000: it can't be heard, and it is much less work
    const slow = (o, keys) => { for (const k of keys) if (o[k]) try { o[k].automationRate = 'k-rate'; } catch { /* (not in every browser) */ } return o; }, x = this.ctx, B = x.createBiquadFilter.bind(x), P = x.createPanner.bind(x), where = ['positionX', 'positionY', 'positionZ'];
    x.createBiquadFilter = () => slow(B(), ['frequency', 'Q', 'gain', 'detune']); x.createPanner = () => slow(P(), where); slow(x.listener, [...where, 'forwardX', 'forwardY', 'forwardZ', 'upX', 'upY', 'upZ']);
    this.setVolume(this.level.all); const c = this.ctx; this.bus = {}; for (const id of Object.keys(OF)) { const g = (this.bus[id] = c.createGain()); g.gain.value = loud(id, this.level[id]); g.connect(this.master); }
    const bed = (buffer, type, freq, q, out = this.bus.around) => { const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; const g = c.createGain(); g.gain.value = 0; f.connect(g).connect(out); this._loop(buffer, f); return { f, g }; };
    this.made = this.made?.rate === c.sampleRate ? this.made : { rate: c.sampleRate, long: this.buffer(7, (d) => { let a = 0, b = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; a += (w - a) * 0.02; b += (w - b) * 0.25; d[i] = a * 2.2 + b * 0.35; } }), white: this.buffer(5, (d) => { for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * 0.5; }), crickets: this.crickets(), drips: this.buffer(6, (d, r) => { for (let k = 0; k < 420; k++) { const at = Math.floor(Math.random() * d.length), f = rnd(900, 4200), v = Math.random() ** 3 * 0.5; for (let i = 0; i < r * 0.02; i++) d[(at + i) % d.length] += Math.sin(i / r * f * 6.283) * v * Math.exp(-i / r * 260); } }) };
    const v = this._voiceOut(9), M = this.made; this.beds = { low: bed(M.long, 'lowpass', 260, 0.4), high: bed(M.white, 'bandpass', 900, 0.8), whistle: bed(M.white, 'bandpass', 640, 9), rain: bed(M.white, 'highpass', 1900, 0.3), drum: bed(M.white, 'bandpass', 520, 0.5), drips: bed(M.drips, 'highpass', 500, 0.3), grass: bed(M.white, 'bandpass', 3400, 0.6), crickets: bed(M.crickets, 'highpass', 1500, 0.3), fall: bed(M.white, 'lowpass', 1500, 0.3, v.out), roar: bed(M.long, 'lowpass', 340, 0.3, v.out) }; this.fallAt = v; v.out.gain.value = 1; this.beds.planes = bed(M.long, 'lowpass', 110, 0.5, this.master); this.beds.blaze = bed(M.long, 'bandpass', 320, 0.5);
    const n = Math.floor(c.sampleRate * 5), ir = c.createBuffer(2, n, c.sampleRate); for (let k = 0; k < 2; k++) { const q = ir.getChannelData(k); let a = 0, b2 = 0; for (let i = 0; i < n; i++) { const u = i / n; a += ((Math.random() * 2 - 1) - a) * (0.03 * (1 - u) + 0.008); b2 += (a - b2) * 0.08; q[i] = b2 * (1 - u) ** 2.2 * Math.min(1, i / (c.sampleRate * 0.12)) * (1 + 0.5 * Math.sin(u * 40 + k)); } }
    const far = c.createConvolver(), into = c.createGain(), wet = c.createGain(), dry = c.createGain(); far.buffer = ir; wet.gain.value = 1.5; dry.gain.value = 0.6; into.connect(dry).connect(this.master); into.connect(far); wet.connect(this.master); this.roll = { in: into, far, wet, on: false, busy: 0 }; this.rolls();
  }
  forget() { this.playing = []; this.deaf = this.open = this.sunk = null; this.beds = null; this.bus = null; this.moving = []; this.sky = null; this.engines = null; this.turned = null; this.hearth = this.air = null; this.flying = 0; }
  buffer(secs, fill) { const r = this.ctx.sampleRate, b = this.ctx.createBuffer(1, Math.floor(secs * r), r), d = b.getChannelData(0); fill(d, r); const n = Math.floor(r * 0.05); for (let i = 0; i < n; i++) d[i] = d[i] * (i / n) + d[d.length - n + i] * (1 - i / n); return b; }   // (the seam is blended, so a loop doesn't click)
  crickets() { return this.buffer(8, (d, r) => { for (let k = 0; k < 7; k++) { const f = 3300 + k * 230 + rnd(-60, 60), rate = rnd(1.1, 2.3), v = rnd(0.02, 0.075), off = Math.random(); for (let i = 0; i < d.length; i++) { const t = i / r, p = (t * rate + off) % 1; if (p > 0.34) continue; const trill = Math.max(0, Math.sin(p * rate ** -1 * 6.283 * 34)); d[i] += Math.sin(t * f * 6.283) * trill * trill * v * Math.sin(p / 0.34 * 3.1416); } } }); }
  get war() { return this.level.war; }
  // one of the volumes is moved. What goes on all the time follows at once, what happens once the next time
  turn(id, v) {
    this.level[id] = v; keep(id, v); if (id === 'all') this.setVolume(v); if (id === 'war') this.rolls(); if (!this.ctx) return; const t = this.ctx.currentTime;
    this.bus?.[id]?.gain.setTargetAtTime(loud(id, v), t, 0.03); for (const m of this.moving) if (m.kind === id) m.g.deref()?.gain.setTargetAtTime(v, t, 0.03);
  }
  // an example of that kind, close by, so one hears what one has chosen
  example(id) {
    const { x, y, z } = this.listener, a = this.facing || 0, at = [x + 3 * Math.sin(a), y - 1, z + 3 * Math.cos(a)]; if (id === 'weapons') this.shot(x, y, z, true, 0); else if (id === 'vehicles') this.door(...at); else if (id === 'around') for (const k of [0, 330, 660]) setTimeout(() => this.step(at[0], at[2], 4, 'grass', at[1]), k); else if (id === 'screen') this.marked(0);
  }
  // a voice that moves about goes through its kind's volume too, on its way to where it is
  _voiceOut(ref) { const o = super._voiceOut(ref), g = this.ctx.createGain(), { kind } = this; g.gain.value = this.level[kind]; o.out.disconnect(); o.out.connect(g).connect(o.pan); this.moving = this.moving.filter((m) => m.g.deref()); this.moving.push({ g: new WeakRef(g), kind }); return o; }

  // The engine sends a placed sound to the echo at full strength however far off it is, so a battle 500 m away roared as
  // loudly as one next door. Here the echo fades with distance too, only slower than the sound itself: what is far off is
  // mostly echo, but quiet. Thunder (heard to FAR) keeps the engine's way: it is meant to fill the valley.
  _head(placed, echo) { return (this.head = super._head(placed, echo)); }
  // The engine counts every sound for 2.5 s, so footsteps and crackling fire filled all places and half of a battle went
  // unheard. Here a sound holds its place only until its last layer ends (_until), and its nodes are free again soon after.
  // What plays is never cut short: when it is crowded, what would hardly be heard is left out.
  _chain(pos, gain, maxDist = 400, echo = 0, amb = false, air = 1) {
    const level = this.level[this.kind]; if (!level || !this._live()) return null; const L = this.listener, now = this.ctx.currentTime, d = pos ? Math.hypot(pos[0] - L.x, pos[1] - L.y, pos[2] - L.z) : 0; if (pos && d > maxDist) return null;
    const near = 4 / (4 + 1.1 * Math.max(0, d - 4)), kind = amb ? 'amb' : !pos ? 'own' : gain * near > 0.5 ? 'loud' : 'faint'; let n = 0, k = 0; for (const v of this.playing) if (v.end > now) { this.playing[k++] = v; if (v.amb === amb) n++; } this.playing.length = k; if (n >= (this.thin && !amb && pos ? ROOM[kind] / 3 : ROOM[kind])) return null;
    const c = super._chain(pos, gain * loud(this.kind, level), maxDist, echo, amb, air); if (!c) return null; const v = c.out.voice = { amb, end: c.when, head: this.head }; this.playing.push(v); this.head.what = `${gain.toFixed(1)} at ${d.toFixed(0)} of ${maxDist} m`;
    if (pos && maxDist !== FAR) this.head.send.gain.value *= near ** 0.8;
    return c;
  }
  _until(out, t) { const v = out.voice; if (v && t > v.end) { v.end = t; v.head.free = t + 0.5; } }
  _noise(dst, when, dur, o) { super._noise(dst, when, dur, o); this._until(dst, when + dur + 0.05); }
  _tone(dst, when, dur, ...o) { super._tone(dst, when, dur, ...o); this._until(dst, when + dur + 0.05); }
  // Sound that stops must come back by itself. Once a second: a context the browser has paused is started again; one that
  // is closed, whose clock stands still, or with a value in it that is no number is made anew. thin: it can't keep up, so
  // faint sounds are left out until it does. trouble: what happened last, shown in the corner.
  tend() {
    const c = this.ctx, now = performance.now(), gap = now - (this.tended || 0); if (!c || this.offline || !this.enabled || gap < 1000) return; this.tended = now; if (gap > 3000) this._clk = this.clock = null;   // (the page was hidden)
    if (c.state !== 'running' && c.state !== 'closed') { this.clock = null; this.trouble = `sound was ${c.state}`; c.resume().catch(() => {}); return; }
    const t = c.currentTime, pace = this.clock ? (t - this.clock.t) * 1000 / (now - this.clock.now) : 1; this.clock = { t, now }; this.thin = pace < 0.93; if (this.thin) this.late = (this.late || 0) + 1;
    this.ear.getFloatTimeDomainData(this.heard ??= new Float32Array(32)); const why = c.state === 'closed' ? 'closed' : !this.heard.every(Number.isFinite) ? 'broken' : this.clockStuck(now) ? 'stuck' : null; if (!why || now < (this.again || 0)) return;
    this.again = now + 5000; const anew = (by) => { this.trouble = `sound was ${why}${by ? ` by ${by}` : ''}, restarted`; console.warn(this.trouble); if (this.ctx === c) this.rebuild(); }; if (why === 'broken') this.blame(anew); else anew('');
  }
  // a recorded sound into a chain, `at` seconds after it begins; false: there is none
  _rec(c, id, gain = 1, at = 0, rate = 1, pick = -1) { const end = this.rec.play(this.ctx, c.out, c.when + at, id, gain, rate, pick); if (end) this._until(c.out, end); return end > 0; }
  // which part the broken value is in: a filter that has had one keeps it
  blame(then) {
    const list = []; for (const k in this.beds) list.push([k, this.beds[k].g]); (this.engines || []).forEach((m, i) => m && list.push([`engine ${i}`, m.o.out], [`engine ${i} tone`, m.f])); if (this.sky) list.push(['plane', this.sky.o.out], ['rush', this.sky.rush.g], ['roar', this.sky.roar.g], ['cloth', this.sky.cloth.g]);
    for (const h of (this._pools || []).flat()) if (h.lp) list.push([`a sound (${h.what})`, h.lp]); list.push(['echo', this.echoIn], ['reverb', this.revGain]);
    const ears = list.map(([name, node]) => { const a = this.ctx.createAnalyser(); a.fftSize = 32; node.connect(a); return [name, a]; }), d = new Float32Array(32); setTimeout(() => then(ears.filter(([, a]) => { a.getFloatTimeDomainData(d); return !d.every(Number.isFinite); }).map(([n]) => n).slice(0, 4).join(', ') || 'something gone again'), 150);
  }
  // (the long echo of the far war costs as much as a dozen shots at once: only while there is a war to hear)
  rolls() { const R = this.roll; if (R && R.on !== this.war > 0) { R.on = this.war > 0; if (R.on) R.far.connect(R.wet); else R.far.disconnect(); } }
  // The far war. What reaches you from kilometres away has lost everything but its low end, and comes as a soft push that
  // rolls on between the mountains: no crack, only weight. Its own echo is long and dark. Silent unless it is turned up.
  distant(name, x, z, d, power) {
    const c = this.ctx, R = this.roll; if (!this.war || !R || R.busy > c.currentTime + 14) return; const t = c.currentTime + Math.min(12, d / 343), p = c.createStereoPanner(), g = c.createGain(), yaw = this.facing || 0; p.pan.value = 0.75 * Math.sin(Math.atan2(this.listener.x - x, z - this.listener.z) + yaw); g.gain.value = this.war * power * Math.min(1, 1900 / d) * (name === 'flak' ? 0.25 : 0.65); g.connect(p).connect(R.in); R.busy = Math.max(R.busy, c.currentTime) + 0.35;
    if (name === 'flak') this._noise(g, t, 0.5, { type: 'lowpass', freq: 170, q: 0.3, gain: 0.8, attack: 0.03, sweepTo: 70, buffer: this.brown }); else { this._noise(g, t, 1.7, { type: 'lowpass', freq: rnd(75, 120), q: 0.4, gain: 1, attack: 0.05, sweepTo: 38, buffer: this.brown }); this._tone(g, t, 0.7, rnd(44, 56), 27, 0.35); }
    setTimeout(() => { g.disconnect(); p.disconnect(); }, (t - c.currentTime + 3) * 1000);
  }

  // ---- things that happen once (render/front.js, render/life.js) ----
  happen(name, x, y, z, power) {
    if (!this._live()) return; const at = [x, y, z], d = Math.hypot(x - this.listener.x, z - this.listener.z);
    if (name === 'shell' || name === 'flak') return this.distant(name, x, z, d, power);
    if (name === 'thunder') {
      const near = clamp01(1 - (d - 400) / 1500), c = this._chain(at, 25 + 60 * power, FAR, 0, true, 1.5); if (!c) return; if (this.rec.has('thunder_far')) { if (near > 0) this._rec(c, 'thunder_near', Math.sin(near * Math.PI / 2)); if (near < 1) this._rec(c, 'thunder_far', Math.cos(near * Math.PI / 2)); return; } if (near > 0.35) { this._noise(c.out, c.when, 0.35, { type: 'highpass', freq: 900, q: 0.3, gain: near, attack: 0.002 }); this._noise(c.out, c.when + 0.06, 0.8, { type: 'bandpass', freq: 420, q: 0.4, gain: near, attack: 0.004, sweepTo: 110 }); }
      let t = c.when + 0.08; const n = 5 + Math.floor(Math.random() * 5); for (let i = 0; i < n; i++) { this._noise(c.out, t, rnd(1.2, 2.8), { type: 'lowpass', freq: rnd(90, 260), q: 0.4, gain: rnd(0.35, 1) * (1 - i / n * 0.6), attack: rnd(0.03, 0.3), buffer: this.brown }); t += rnd(0.2, 0.9); }
    } else if (name === 'wings') { const c = this._chain(at, 26 * power, 60, 0, true); if (!c) return; for (let i = 0; i < 16; i++) this._noise(c.out, c.when + i * 0.052 + rnd(0, 0.02), 0.045, { type: 'bandpass', freq: rnd(700, 1500), q: 0.9, gain: Math.exp(-i * 0.13), attack: 0.008 }); }
  }
  // a foot came down; on: what on (World.under). The gear of who runs is only just heard under it, and one rattle at a
  // time, however many run together
  step(x, z, speed, on, y) {
    const id = this.rec.has(`step_${on}`) ? `step_${on}` : 'step_grass'; if (this.rec.has(id)) { const c = this._chain([x, y, z], 0.4 + Math.min(1, speed / 6) * 0.85, 45); if (c) { this._rec(c, id); if (speed > 4.2 && c.d < 10 && !(Math.abs(c.when - this.rattled) < 0.24)) { this.rattled = c.when; this._rec(c, 'run_gear', 1, rnd(0, 0.05)); } } return; }
    const v = 0.1 + Math.min(1, speed / 6) * 0.22, c = this._chain([x, y, z], v * 3.6, 45, 0, false); if (!c) return; const t = c.when, N = (o) => this._noise(c.out, t + (o.at || 0), o.dur, { q: 0.8, attack: 0.004, ...o });
    if (on === 'snow') { for (let i = 0; i < 6; i++) N({ at: i * 0.022 + rnd(0, 0.012), dur: 0.045, freq: rnd(1100, 3400), q: 1.6, gain: rnd(0.35, 0.8) }); N({ dur: 0.16, type: 'lowpass', freq: 420, gain: 0.7, attack: 0.03 }); }
    else if (on === 'water') { N({ dur: 0.3, freq: 1300, gain: 0.9, attack: 0.02, sweepTo: 520 }); for (let i = 0; i < 4; i++) this._tone(c.out, t + 0.05 + rnd(0, 0.18), 0.05, rnd(500, 900), rnd(1000, 1700), 0.12); }
    else if (on === 'mud') { N({ dur: 0.14, type: 'lowpass', freq: 520, gain: 1, attack: 0.012, sweepTo: 170 }); N({ at: 0.11, dur: 0.09, freq: 950, q: 3, gain: 0.45, sweepTo: 1700 }); }
    else if (on === 'rock') { N({ dur: 0.05, freq: 2100, gain: 0.8 }); N({ dur: 0.09, type: 'lowpass', freq: 380, gain: 0.8 }); N({ at: rnd(0.03, 0.08), dur: 0.03, freq: rnd(2500, 4500), q: 2, gain: 0.3 }); }
    else if (on === 'sand') { N({ dur: 0.13, freq: 1500, q: 0.5, gain: 0.6, attack: 0.02 }); N({ dur: 0.1, type: 'lowpass', freq: 260, gain: 0.8 }); }
    else { N({ dur: 0.15, freq: 2900, q: 0.5, gain: 0.42, attack: 0.03 }); N({ dur: 0.09, type: 'lowpass', freq: 230, gain: 0.9 }); N({ at: 0.07, dur: 0.08, freq: 4200, q: 0.8, gain: 0.2, attack: 0.02 }); }
  }
  // ---- shooting ----  A report is a crack, a body and a thump, then what the land gives back. The recorded
  // rifle is dry and close, with hardly any echo; from some way off it turns into what carries that far.
  shot(x, y, z, own, d, gun = 1) {
    const G = GUNS[gun], take = gun === 1 ? this.rec.rifle : G?.take;   // (each class's gun has a take and a pitch of its own, so one can hear who is shooting)
    if (take && this.rec.has(take)) {
      const f = own ? 0 : blend(d, 45, 190), c = own ? this._chain(null, 1.5, 0, 0.1) : this._chain([x, y, z], 11, 1500, 0.15 + 0.2 * f, false, 1 + 1.5 * f); if (!c) return;
      if (f < 1) this._rec(c, take, Math.cos(f * Math.PI / 2) * (G.loud ?? 1), 0, G.rate ?? 1); if (f > 0) this._rec(c, 'rifle_far', Math.sin(f * Math.PI / 2) * (G.loud ?? 1), 0, G.rate ?? 1); return;
    }
    if (gun === 2 && this.rec.has('pistol_shot')) { const f = own ? 0 : blend(d, 40, 170), c = own ? this._chain(null, 2.3, 0, 0.2) : this._chain([x, y, z], 13.5, 1000, 0.15 + 0.2 * f, false, 1 + 1.5 * f); if (!c) return; if (f < 1) { this._rec(c, 'pistol_shot', Math.cos(f * Math.PI / 2), 0, 0.94); if (d < 60) { this._noise(c.out, c.when, 0.014, { type: 'highpass', freq: 2600, gain: 0.35, attack: 0.0005 }); this._tone(c.out, c.when, 0.12, 165, 46, 0.72); this._noise(c.out, c.when, 0.13, { type: 'lowpass', freq: 560, gain: 0.6, attack: 0.001, sweepTo: 100 }); } }   // (a snap and a thump under the take, which is thin by itself)
      if (f > 0) this._rec(c, 'pistol_far', Math.sin(f * Math.PI / 2)); return; }
    if (gun === 2) { const c = own ? this._chain(null, 0.5, 0, 0.3) : this._chain([x, y, z], 7, 900, 0.35); if (!c) return; const t = c.when, v = rnd(0.94, 1.06); this._noise(c.out, t, 0.022, { type: 'highpass', freq: 2900 * v, q: 0.4, gain: 0.9, attack: 0.0005 }); this._noise(c.out, t, 0.09, { type: 'lowpass', freq: 2700 * v, q: 0.8, gain: 0.9, attack: 0.001, sweepTo: 420 }); this._tone(c.out, t, 0.06, 230 * v, 90, 0.6); if (d < 30) this._noise(c.out, t + 0.04, 0.016, { freq: 3300, q: 4, gain: 0.25 }); this._noise(c.out, t + 0.04, 0.32, { type: 'lowpass', freq: 800, q: 0.3, gain: 0.14, attack: 0.03, sweepTo: 200, buffer: this.brown }); return; }
    const c = own ? this._chain(null, 0.62, 0, 0.35) : this._chain([x, y, z], 10, 1500, 0.4); if (!c) return; const t = c.when, far = clamp01(d / 350), v = rnd(0.92, 1.08);
    if (far < 0.8) this._noise(c.out, t, 0.035, { type: 'highpass', freq: 2300 * v, q: 0.4, gain: 0.85 * (1 - far), attack: 0.0006 }); this._noise(c.out, t, 0.13, { type: 'lowpass', freq: 2100 * v * (1 - far * 0.6), q: 0.7, gain: 1, attack: 0.001, sweepTo: 240 }); this._tone(c.out, t, 0.1, 165 * v, 46, 0.8);
    if (d < 30) { this._noise(c.out, t + 0.028, 0.02, { freq: 3900, q: 3, gain: 0.2 }); this._noise(c.out, t + 0.058, 0.018, { freq: 2700, q: 4, gain: 0.16 }); }   // (the bolt)
    this._noise(c.out, t + 0.05, 0.5 + far * 0.5, { type: 'lowpass', freq: 620, q: 0.3, gain: 0.16 + far * 0.2, attack: 0.05, sweepTo: 130, buffer: this.brown });
  }
  crack(x, y, z, d) { const c = this._chain([x, y, z], 1.5 * clamp01(1.2 - d / 9), 40, 0.1); if (!c || this._rec(c, 'bullet_pass')) return; this._noise(c.out, c.when, 0.018, { type: 'highpass', freq: 3200, q: 0.5, gain: 1, attack: 0.0004 }); this._noise(c.out, c.when + 0.012, 0.13, { freq: 2600, q: 2.2, gain: 0.3, attack: 0.004, sweepTo: 900 }); }
  impact(x, y, z, on, d) {
    if (d > 130) return; const c = this._chain([x, y, z], 1.7, 130, 0.05); if (!c) return; const hard = on === 'rock' || on === 'solid' || on === 'metal'; if (this._rec(c, on === 'solid' ? 'impact_rock' : this.rec.has(`impact_${on}`) ? `impact_${on}` : 'impact_earth')) { if (hard && Math.random() < 0.25) this._rec(c, 'ricochet', 1, 0.015); return; } const t = c.when, N = (o) => this._noise(c.out, t + (o.at || 0), o.dur, { q: 0.8, attack: 0.001, ...o });
    if (on === 'body') { N({ dur: 0.07, type: 'lowpass', freq: 750, gain: 1, sweepTo: 200 }); N({ dur: 0.03, freq: 1700, gain: 0.35 }); } else if (on === 'rock' || on === 'solid' || on === 'metal') { N({ dur: 0.03, freq: 3400, gain: 0.9 }); N({ dur: 0.08, type: 'lowpass', freq: 800, gain: 0.7 }); if (Math.random() < 0.3) this._tone(c.out, t + 0.01, 0.38, rnd(2300, 3600), rnd(900, 1500), 0.1); }   // (now and then one glances off)
    else if (on === 'wood') { N({ dur: 0.05, type: 'lowpass', freq: 1500, gain: 1, sweepTo: 420 }); N({ dur: 0.03, freq: 2300, gain: 0.45 }); this._tone(c.out, t, 0.07, rnd(260, 340), 170, 0.45); }
    else if (on === 'water') { N({ dur: 0.16, freq: 1200, gain: 0.8, attack: 0.005, sweepTo: 420 }); } else { N({ dur: 0.09, type: 'lowpass', freq: 640, gain: 1, sweepTo: 170 }); N({ at: 0.03, dur: 0.16, freq: 2600, q: 0.5, gain: 0.16, attack: 0.02 }); }
  }
  // ---- what explodes ----  size: about 1. Close by a crack and a blow in the chest; far off only the roll of it, and late
  // (by size: a grenade, a rocket or light shell, a heavy shell or a car). low: on the ground, so earth comes down after it
  boom(x, y, z, size, d, low = true) {
    const id = size < 1.1 ? 'blast_small' : size < 1.6 ? this.rec.blast : 'blast_large'; if (this.rec.has(id)) {
      const f = blend(d, 90, 380), c = this._chain([x, y, z], 26 * size, 2600, 0.15 + 0.3 * f, true, 2 + 1.5 * f); if (!c) return;
      if (f < 1) { this._rec(c, id, Math.cos(f * Math.PI / 2)); if (low && d < 70) this._rec(c, 'debris', 1 - d / 90, 0.45); } if (f > 0) this._rec(c, 'blast_far', Math.sin(f * Math.PI / 2)); return;
    }
    const c = this._chain([x, y, z], 24 * size, 2600, 0.5, true, 2); if (!c) return; const t = c.when, far = clamp01(d / 500), v = rnd(0.92, 1.08) / Math.sqrt(size);
    if (far < 0.9) { this._noise(c.out, t, 0.05, { type: 'highpass', freq: 1500, q: 0.3, gain: 1 - far, attack: 0.0005 }); this._noise(c.out, t, 0.42, { type: 'lowpass', freq: 2600 * (1 - far * 0.8), q: 0.5, gain: 1, attack: 0.001, sweepTo: 110 }); }
    this._tone(c.out, t, 0.75, 88 * v, 24, 1); this._noise(c.out, t + 0.02, 1.5, { type: 'lowpass', freq: 240 * v, q: 0.4, gain: 1, attack: 0.01, sweepTo: 45, buffer: this.brown }); for (let i = 0, at = 0.25; i < 4; i++, at += rnd(0.2, 0.55)) this._noise(c.out, t + at, rnd(0.8, 1.7), { type: 'lowpass', freq: rnd(120, 340), q: 0.4, gain: 0.5 * (1 - i * 0.2) * (0.5 + far * 0.5), attack: rnd(0.04, 0.2), buffer: this.brown });
    if (d < 90) for (let i = 0; i < 16; i++) this._noise(c.out, t + rnd(0.5, 2.1), rnd(0.015, 0.05), { type: 'bandpass', freq: rnd(500, 2600), q: 1.4, gain: rnd(0.02, 0.09) });   // (what it threw up comes down)
  }
  // masonry coming down: a rumble as long as there is much of it, and single stones in it. size: 0.5 a hole in a wall, 3 a whole house
  crumble(x, y, z, size, d) {
    const c = this._chain([x, y, z], 7 * size, 200 + 250 * size, 0.2, size > 2, 1.5); if (!c) return; const t = c.when + 0.03, long = 0.5 + size * 0.75; this._noise(c.out, t, long, { type: 'lowpass', freq: 420, q: 0.4, gain: 0.9, attack: 0.05 + size * 0.06, sweepTo: 90, buffer: this.brown }); this._noise(c.out, t, long * 0.9, { type: 'bandpass', freq: 900, q: 0.5, gain: 0.3, attack: 0.08, sweepTo: 350 });
    if (size > 2) this._tone(c.out, t + 0.3, 0.9, 62, 26, 0.9); if (d < 120) for (let i = 0; i < 6 + size * 9; i++) { const at = rnd(0.02, long * 1.15), f = rnd(280, 2100); this._noise(c.out, t + at, rnd(0.02, 0.07), { type: 'bandpass', freq: f, q: 1.6, gain: rnd(0.1, 0.45) * (1 - at / long * 0.5), attack: 0.001 }); }
  }
  // a wall breaks where it was hit: a hard crack, stones grinding after it. What falls is heard when it lands (slam)
  breaks(x, y, z, size, d) {
    const c = this._chain([x, y, z], 6 + size * 5, 300, 0.25, false, 1.3); if (!c) return; const t = c.when; this._noise(c.out, t, 0.05, { type: 'highpass', freq: 1500, q: 0.5, gain: 1, attack: 0.0005 }); this._noise(c.out, t + 0.012, 0.2, { type: 'bandpass', freq: 620, q: 0.8, gain: 0.9, attack: 0.001, sweepTo: 170 });
    if (d < 140) for (let i = 0; i < 4 + size * 5; i++) this._noise(c.out, t + 0.03 + Math.random() ** 2 * 0.5, rnd(0.015, 0.05), { type: 'bandpass', freq: rnd(500, 2600), q: 1.8, gain: rnd(0.15, 0.6), attack: 0.0008 });
  }
  // a window pane: the crack, the shards ringing, and again when they land
  glass(x, y, z, d) {
    if (d > 110) return; const c = this._chain([x, y, z], 2.6, 110, 0.12, false, 1.2); if (!c) return; const t = c.when; this._noise(c.out, t, 0.03, { type: 'highpass', freq: 3200, q: 0.5, gain: 0.9, attack: 0.0004 }); this._noise(c.out, t + 0.006, 0.16, { type: 'bandpass', freq: 5200, q: 0.7, gain: 0.5, attack: 0.001, sweepTo: 3000 });
    for (let i = 0; i < 9; i++) { const at = i < 4 ? rnd(0.005, 0.12) : 0.32 + Math.random() ** 1.5 * 0.35, f = rnd(2600, 7400); this._tone(c.out, t + at, rnd(0.04, 0.16), f, f * 0.985, rnd(0.03, 0.1)); this._noise(c.out, t + at, 0.012, { type: 'highpass', freq: 4200, q: 0.6, gain: rnd(0.08, 0.28), attack: 0.0004 }); }
  }
  // a heavy part lands. force: its size in cubic metres times its speed (a wall's panel: 10 to 20)
  slam(x, y, z, force, d) {
    const k = Math.min(1, force / 14), c = this._chain([x, y, z], 4 + 16 * k, 160 + 260 * k, 0.25, false, 1.4); if (!c) return; const t = c.when; this._tone(c.out, t, 0.18 + 0.3 * k, 92 - 34 * k, 28, 1); this._noise(c.out, t, 0.16 + 0.3 * k, { type: 'lowpass', freq: 520 - 200 * k, q: 0.4, gain: 1, attack: 0.002, sweepTo: 70, buffer: this.brown }); this._noise(c.out, t, 0.07, { type: 'bandpass', freq: 1300, q: 0.6, gain: 0.55, attack: 0.0008 });
    if (d < 110) for (let i = 0; i < 3 + k * 8; i++) this._noise(c.out, t + 0.04 + Math.random() ** 1.6 * (0.3 + k * 0.7), rnd(0.015, 0.06), { type: 'bandpass', freq: rnd(350, 2300), q: 1.6, gain: rnd(0.08, 0.35), attack: 0.001 });
  }
  // a house about to give way: beams that bend and crack
  creak(x, y, z, d) {
    const c = this._chain([x, y, z], 8, 160, 0.2, true); if (!c) return; const t = c.when; for (let i = 0; i < 4; i++) { const at = i * 0.19 + rnd(0, 0.08), f = rnd(110, 210); this._tone(c.out, t + at, rnd(0.12, 0.3), f, f * rnd(0.72, 1.3), 0.3); this._noise(c.out, t + at, 0.16, { type: 'bandpass', freq: f * 5, q: 7, gain: 0.8, attack: 0.02, sweepTo: f * 3.4 }); } for (let i = 0; i < 6; i++) this._noise(c.out, t + rnd(0.1, 0.8), 0.018, { type: 'highpass', freq: rnd(900, 2400), q: 0.6, gain: rnd(0.3, 0.8), attack: 0.0005 });
  }
  // Something went off d metres away, `wide` as big as a rocket: close by, the ears ring for a moment
  ring(d, wide = 1) {
    if (this.rec.ready) { const reach = 7 + 6 * wide; if (d < reach) this.deafen(1 - d / reach); return; } if (d >= 9) return; const k = 1 - d / 9, c = this._chain(null, 0.09 * k, 0); if (c) { this._tone(c.out, c.when, 2.6 * k + 0.4, 3900, 3850, 0.6); this._tone(c.out, c.when, 2 * k + 0.4, 5230, 5190, 0.3); }
  }
  // With the recorded sounds the rest of the world goes dull too, and clears again over some seconds. The dull way round is
  // made anew each time and taken out after: it costs nothing otherwise, and can't stay broken (see ready)
  deafen(k) {
    if (!this._live() || !this.open) return; const c = this.ctx, t = c.currentTime, secs = 1.2 + 4.3 * k, was = this.deaf; if (was && was.k * clamp01((was.till - t) / was.secs) > k) return;   // (still worse from the last one)
    let D = was; if (!D) { D = this.deaf = { f: c.createBiquadFilter(), g: c.createGain(), ring: c.createGain() }; D.f.type = 'lowpass'; D.f.Q.value = 0.4; D.f.frequency.value = 9000; D.g.gain.value = 0; this.master.connect(D.f).connect(D.g).connect(this.sunk); D.ring.connect(this.mix); }
    D.ring.gain.value = this.level.weapons; Object.assign(D, { k, secs, till: t + secs }); const on = t + 0.09,   // (the blow itself is heard first)
      hold = secs * 0.3, to = (p, v, at, tau) => p.setTargetAtTime(v, at, tau); for (const p of [this.open.gain, D.g.gain, D.f.frequency]) p.cancelScheduledValues(t);
    to(this.open.gain, 1 - Math.min(1, 0.55 + k), on, 0.03); to(D.g.gain, Math.min(1, 0.55 + k) * 0.85, on, 0.03); to(D.f.frequency, 1500 - 1080 * k, on, 0.03); to(D.f.frequency, 7000, t + hold, secs * 0.35); to(this.open.gain, 1, t + secs * 0.75, secs * 0.12); to(D.g.gain, 0, t + secs * 0.75, secs * 0.12);
    if (this.rec.ears && this.rec.play(c, D.ring, t + 0.03, this.rec.ears, k)) { /* (recorded) */ } else this._tone(D.ring, t + 0.03, secs, 3900, 3850, 0.045 * k), this._tone(D.ring, t + 0.03, secs * 0.8, 5230, 5190, 0.02 * k);
    clearTimeout(D.off); D.off = setTimeout(() => { if (this.deaf !== D) return; this.deaf = null; this.master.disconnect(D.f); D.g.disconnect(); D.ring.disconnect(); }, (secs * 1.5 + 0.3) * 1000);
  }
  launch(x, y, z, own, small = false, pod = false) { const c = own ? this._chain(null, 0.75, 0, 0.4) : this._chain([x, y, z], 20, 1300, 0.4); if (!c || this._rec(c, 'launcher_fire', small ? 0.6 : pod ? 0.75 : 1, 0, small ? 1.45 : pod ? 1.18 : 1)) return; const t = c.when; this._noise(c.out, t, 0.06, { type: 'highpass', freq: 1300, q: 0.4, gain: 0.8, attack: 0.001 }); this._tone(c.out, t, 0.22, 130, 40, 0.9); this._noise(c.out, t, 0.3, { type: 'lowpass', freq: 1900, q: 0.5, gain: 1, attack: 0.002, sweepTo: 200 }); this._noise(c.out, t + 0.05, 1.3, { type: 'bandpass', freq: 1700, q: 0.5, gain: 0.5, attack: 0.03, sweepTo: 420 }); }
  // a tank's main gun: a crack, a blow in the chest and a long roll over the hills; and a new shell going home in the breech
  cannon(x, y, z, own, d) {
    const f = blend(d, 110, 420), c = own ? this._chain(null, 1.15, 0, 0.3, true, 2) : this._chain([x, y, z], 34, 2800, 0.15 + 0.35 * f, true, 2 + 2 * f); if (!c) return; const t = c.when, near = 1 - f; if (this.rec.has('blast_small') && near > 0) this._rec(c, 'blast_small', near, 0, 0.78); if (this.rec.has('blast_far')) this._rec(c, 'blast_far', 0.35 + 0.65 * f, 0.04, 0.85);
    if (near > 0) { this._noise(c.out, t, 0.05, { type: 'highpass', freq: 1700, q: 0.4, gain: 0.9 * near, attack: 0.0004 }); this._noise(c.out, t, 0.32, { type: 'lowpass', freq: 1900, q: 0.6, gain: 0.8 * near, attack: 0.001, sweepTo: 130 }); } this._tone(c.out, t, 0.55, 96, 27, 1.1); this._noise(c.out, t + 0.05, 1.8, { type: 'lowpass', freq: 300, q: 0.3, gain: 0.5, attack: 0.05, sweepTo: 60, buffer: this.brown });
  }
  breech() { const c = this._chain(null, 0.5, 0, 0.05); if (!c) return; const t = c.when, N = (at, dur, freq, gain, q = 2) => this._noise(c.out, t + at, dur, { type: 'bandpass', freq, q, gain, attack: 0.001 }); N(0, 0.07, 900, 0.5); N(0.02, 0.05, 2600, 0.3, 4); N(0.17, 0.1, 520, 0.9); N(0.17, 0.04, 3100, 0.35, 5); this._tone(c.out, t + 0.17, 0.16, 190, 120, 0.5); this._tone(c.out, t + 0.18, 0.3, 1240, 1220, 0.05); }
  // a rocket on its way: a voice to move along with it, or null (few at a time)
  rocket() {
    if (!this._live() || !this.rec.has('rocket_fly') || (this.flying || 0) >= 4) return null; const c = this.ctx, o = this._voiceOut(12), src = this.rec.loop(c, o.out, 'rocket_fly'); this.flying = (this.flying || 0) + 1; o.out.gain.setTargetAtTime(1, c.currentTime + 0.05, 0.05);
    return { at: (x, y, z) => { const t = c.currentTime; o.pan.positionX.setTargetAtTime(x, t, 0.02); o.pan.positionY.setTargetAtTime(y, t, 0.02); o.pan.positionZ.setTargetAtTime(z, t, 0.02); }, end: () => { this.flying--; o.out.gain.setTargetAtTime(0, c.currentTime, 0.02); src.stop(c.currentTime + 0.15); setTimeout(() => o.pan.disconnect(), 400); } };
  }
  pin() { const c = this._chain(null, 0.22, 0); if (c && !this._rec(c, 'grenade_pin')) { this._noise(c.out, c.when, 0.02, { freq: 4200, q: 6, gain: 0.6 }); this._tone(c.out, c.when, 0.08, 3100, 2800, 0.15); this._noise(c.out, c.when, 0.2, { type: 'bandpass', freq: 900, q: 0.6, gain: 0.3, attack: 0.05 }); } }
  clink(x, y, z, on, k) { const c = this._chain([x, y, z], 1.4 * k, 60, 0.05); if (!c || (on === 'land' ? this._rec(c, 'grenade_bounce_earth') : this._rec(c, 'grenade_bounce_rock'))) return; const t = c.when; if (on === 'land') { this._noise(c.out, t, 0.07, { type: 'lowpass', freq: 520, gain: 1, sweepTo: 150 }); this._tone(c.out, t, 0.04, 1500, 1300, 0.12); } else { this._tone(c.out, t, 0.12, rnd(1900, 2300), 1700, 0.35); this._noise(c.out, t, 0.025, { freq: 3200, q: 2, gain: 0.8 }); } }
  // ---- cars ----  An engine is a few tones at the pace the pistons fire, roughened, with the road and the wind over it.
  motors(cars, own, dt) {
    if (!this.beds || !this._live()) return; const c = this.ctx, t = c.currentTime; this.engines ??= []; for (const m of this.engines.splice(cars.length)) this.scrap(m); const real = this.rec.has('engine_mid');   // (cars that are gone)
    cars.forEach((v) => { if (v.hot?.size && Math.random() < dt * 14) { const p = v.group.position, q = this._chain([p.x, p.y + 1, p.z], 1.6, 60, 0.05); if (q) this._noise(q.out, q.when, rnd(0.01, 0.12), { freq: rnd(500, 3200), q: 1.2, gain: rnd(0.2, 0.8) }); } });
    cars.forEach((v, i) => {
      if (!v.c) return; const on = !!v.c.seats[0], p = v.group.position, far = Math.hypot(p.x - this.listener.x, p.y - this.listener.y, p.z - this.listener.z), speed = Math.abs(v.speed); let m = this.engines[i]; if (m && (!!m.rotor !== (v.kind === 1 || v.kind === 3) || !!m.heavy !== (v.kind === 2) || !!m.boat !== (v.kind === 4 || v.kind === 6))) { this.scrap(m); m = this.engines[i] = null; } if (v.kind === 3 && !v.burnt) { const { open, sides } = v.c, now = `${open} ${sides}`; if (v.told && v.told !== now) { const at = (d) => v.group.localToWorld(v.ear.set(0, 1.2, d)), was = v.told.split(' '); if (was[0] !== `${open}`) this.servo(...at(-5.6), 1.6, true); if (was[1] !== `${sides}`) this.servo(...at(1.2), 1.4); } v.told = now; }
      if (v.kind === 6 && !v.burnt) { if (v.told !== undefined && v.told !== v.c.open) { const q = v.group.localToWorld(v.ear ??= v.group.position.clone().set(0, 1, 3.6)); this.servo(q.x, q.y, q.z, 1.6, true); v.ear = null; } v.told = v.c.open; }   // (its ramp)
      if (v.kind === 1 || v.kind === 3) return this.rotor(v, i, own, p, far, speed); if (m && !!m.real !== real) { this.scrap(m); m = this.engines[i] = null; } if (real) return this.motor(v, i, own, dt, on, p, far, speed); if (!m) { if (!on || far > 260) return;
        const all = [], o = this._voiceOut(7), mix = c.createGain(), f = c.createBiquadFilter(), shape = c.createWaveShaper(), curve = new Float32Array(257); for (let k = 0; k < 257; k++) curve[k] = Math.tanh((k / 128 - 1) * 2.6); shape.curve = curve; f.type = 'lowpass'; f.Q.value = 0.8; mix.connect(shape).connect(f).connect(o.out);
        const tones = [[0.5, 'sawtooth', 0.5], [1, 'sawtooth', 0.45], [1.5, 'triangle', 0.35], [2, 'square', 0.1]].map(([k, type, g]) => { const q = c.createOscillator(), a = c.createGain(); q.type = type; a.gain.value = g; q.connect(a).connect(mix); q.start(); all.push(q); return { q, k }; }), noise = (type, freq) => { const g = c.createGain(), b = c.createBiquadFilter(); g.gain.value = 0; b.type = type; b.frequency.value = freq; b.Q.value = 0.5; b.connect(g).connect(o.out); all.push(this._loop(this.made.white, b)); return { g, b }; };
        const horn = c.createGain(); horn.gain.value = 0; horn.connect(o.out); for (const k of [392, 494]) { const q = c.createOscillator(); q.type = 'sawtooth'; q.frequency.value = k; q.connect(horn); q.start(); all.push(q); } m = this.engines[i] = { heavy: v.kind === 2, boat: v.kind === 4 || v.kind === 6, all, o, f, mix, tones, road: noise('bandpass', 700), hiss: noise('bandpass', 2600), skid: noise('bandpass', 520), horn, rev: 0, was: 0 }; }
      // gears: the engine climbs through each and drops back
      const gear = speed < 4 ? 4.6 : speed < 9 ? 9.6 : speed < 16 ? 16.6 : speed < 24 ? 25 : 33, pull = clamp01((speed - m.was) / Math.max(dt, 0.004) / 3 + 0.35); m.was += (speed - m.was) * Math.min(1, dt * 6); const want = on ? 0.2 + 0.72 * Math.min(1, speed / gear) + (pull - 0.35) * 0.12 : 0; m.rev += (want - m.rev) * Math.min(1, dt * (want < m.rev ? 7 : 3.4)); const hz = 24 + m.rev * 92 + Math.sin(t * 31) * 0.5;
      for (const q of m.tones) q.q.frequency.setTargetAtTime(hz * q.k, t, 0.03); m.f.frequency.setTargetAtTime(260 + m.rev * 900 + pull * 500, t, 0.06); m.mix.gain.setTargetAtTime(on ? 0.34 + 0.3 * pull : 0, t, on ? 0.12 : 0.3); const roll = clamp01(speed / 22); m.road.g.gain.setTargetAtTime(roll * 0.5, t, 0.15); m.road.b.frequency.setTargetAtTime(420 + 500 * roll, t, 0.2); { const k = (on || speed > 1) && v.on !== 'water' ? v.skid || 0 : 0, hard = v.on === 'rock'; m.skid.g.gain.setTargetAtTime(k * (hard ? 11 : 6), t, k > 0.1 ? 0.05 : 0.12); m.skid.b.frequency.setTargetAtTime((hard ? 1150 : v.on === 'snow' || v.on === 'sand' ? 900 : 430) + speed * (hard ? 22 : 12) + 60 * Math.sin(t * 17), t, 0.05); m.skid.b.Q.setTargetAtTime(hard ? 5 : 0.6, t, 0.1); }   // (tyres sliding: a howl on rock, tearing on soft ground)
      m.hiss.g.gain.setTargetAtTime(v.c.hand && speed > 3 ? 0.35 : roll * roll * 0.12, t, 0.1); m.horn.gain.setTargetAtTime(v.c.horn && on ? 0.16 : 0, t, 0.02);
      m.o.out.gain.setTargetAtTime(far > 300 ? 0 : i === own ? 0.5 : 0.9, t, 0.1); const P = m.o.pan; P.positionX.setTargetAtTime(p.x, t, 0.03); P.positionY.setTargetAtTime(p.y + 0.8, t, 0.03); P.positionZ.setTargetAtTime(p.z, t, 0.03); const doors = v.doors.some((d) => d > 0.05); if (m.doors && !doors) this.door(p.x, p.y + 1, p.z); m.doors = doors;
    });
  }
  // A helicopter: each blade that comes by is a blow of air, harder when it climbs or goes fast; over it the whine of its turbine.
  // Far off only the blows are left. Made in code until there is a recording. v.aboard: he sits in it (the alarm is for him)
  rotor(v, i, own, p, far, speed) {
    const c = this.ctx, t = c.currentTime, { rev, vy, hp, doom } = v.c, on = hp > 0 && rev > 0.02; let m = this.engines[i]; if (!m) {
      if (!on || far > 900) return; const all = [], o = this._voiceOut(16), blows = (b, type, freq, q) => { const f = c.createBiquadFilter(), beat = c.createGain(), g = c.createGain(); f.type = type; f.frequency.value = freq; f.Q.value = q; beat.gain.value = 0.1; g.gain.value = 0; f.connect(beat).connect(g).connect(o.out); all.push(this._loop(b, f)); pulse.connect(beat.gain); return { f, g }; }, saw = c.createOscillator(), pulse = c.createWaveShaper(), curve = new Float32Array(257); for (let k = 0; k < 257; k++) { const u = k / 256; curve[k] = Math.min(1, u * 9) * Math.exp(-u * 4.2) * 1.5; } pulse.curve = curve; saw.type = 'sawtooth'; saw.frequency.value = 2; saw.connect(pulse); saw.start(); all.push(saw);
      const body = c.createOscillator(), thud = c.createGain(), tg = c.createGain(); body.type = 'sine'; body.frequency.value = 58; thud.gain.value = 0; pulse.connect(thud.gain); tg.gain.value = 0; body.connect(thud).connect(tg).connect(o.out); body.start(); all.push(body); const low = blows(this.made.long || this.made.white, 'lowpass', 210, 0.6), slap = blows(this.made.white, 'bandpass', 950, 0.7), hiss = c.createBiquadFilter(), hg = c.createGain(); hiss.type = 'bandpass'; hiss.Q.value = 1.2; hg.gain.value = 0; hiss.connect(hg).connect(o.out); all.push(this._loop(this.made.white, hiss));
      const whine = c.createGain(); whine.gain.value = 0; whine.connect(o.out); const tones = [[1, 0.5], [1.503, 0.3], [2.76, 0.16]].map(([k, a]) => { const q = c.createOscillator(), g = c.createGain(); q.type = 'triangle'; g.gain.value = a; q.connect(g).connect(whine); q.start(); all.push(q); return { q, k }; }), bell = c.createOscillator(), alarm = c.createGain(); bell.type = 'square'; bell.frequency.value = 880; alarm.gain.value = 0; bell.connect(alarm).connect(o.out); bell.start(); all.push(bell); m = this.engines[i] = { rotor: true, all, o, saw, tg, low, slap, hiss, hg, whine, tones, alarm, bell };
    }
    m.far = far; m.own = i === own; if (!on || far > 1000) { this.scrap(m); this.engines[i] = null; return; } const near = clamp01(1 - far / 260), work = clamp01(0.35 + vy * 0.05 + speed / 70), k = rev * rev, S = (a, x, q = 0.08) => a.setTargetAtTime(x, t, q); S(m.saw.frequency, 0.5 + 18.8 * k); S(m.tg.gain, k * (0.9 + 0.7 * work)); S(m.low.g.gain, k * (2.1 + work)); S(m.slap.g.gain, k * (0.12 + 0.55 * work * work) * (0.35 + 0.65 * near)); S(m.slap.f.frequency, 700 + 600 * work);
    S(m.hiss.frequency, 1500 + 2600 * rev); S(m.hg.gain, rev * 0.13 * near * near); S(m.whine.gain, rev * 0.06 * near * near); for (const q of m.tones) S(q.q.frequency, (260 + 640 * rev) * q.k * (doom ? 0.8 : 1)); S(m.alarm.gain, v.aboard && (doom || hp < 30) && (t * (doom ? 5 : 2.2)) % 1 < 0.5 ? 0.05 : 0, 0.01); S(m.o.out.gain, v.aboard ? 0.42 : 1.15);
    const P = m.o.pan; S(P.positionX, p.x, 0.03); S(P.positionY, p.y + 3, 0.03); S(P.positionZ, p.z, 0.03);
  }
  scrap(m) { if (!m) return; for (const q of m.all) q.stop(); m.o.out.disconnect(); m.o.pan.disconnect(); }
  // The recorded engine: three loops of one engine, idling to racing, blended by the revs and each played at its share of
  // them. Only the ENGINES nearest cars with someone at the wheel have one at all; tyres and horn begin when first heard
  motor(v, i, own, dt, on, p, far, speed) {
    const heavy = v.kind === 2, run = heavy ? Math.max(...v.belts.map((b) => Math.abs(b.v || 0))) : 0, boat = v.kind === 4 || v.kind === 6, sails = boat && !v.grounded, low = heavy ? 0.56 : boat ? 0.72 : 1; if (heavy) speed = run; const c = this.ctx, t = c.currentTime, burnt = (v.c.hp ?? 100) <= 0, was = this.turned?.[i]; (this.turned ??= [])[i] = on; let m = this.engines[i];
    if (!m) {
      if ((!on && speed < 1) || burnt || far > 220) return; const busy = this.engines.filter(Boolean); if (i !== own && busy.length >= ENGINES) { const last = busy.reduce((a, b) => (b.far > a.far ? b : a)); if (last.far < far + 15 || last.own) return; this.scrap(last); this.engines[this.engines.indexOf(last)] = null; }
      const all = [], o = this._voiceOut(7), f = c.createBiquadFilter(), mix = c.createGain(); f.type = 'lowpass'; f.Q.value = 0.4; f.frequency.value = 1500; mix.gain.value = 0; mix.connect(f).connect(o.out); m = this.engines[i] = { real: true, heavy: v.kind === 2, boat, all, o, f, mix, rev: 0.55, was: speed, on: false, loops: ENGINE.map(([id, revs]) => ({ ...this.round(id, mix, all), revs })), more: {} };
    }
    m.far = far; m.own = i === own; m.idle = on || speed > 1 ? 0 : (m.idle || 0) + dt; if (far > 250 || burnt || m.idle > 4) { this.scrap(m); this.engines[i] = null; return; }
    if (on !== m.on) { const y = p.y + 1; if (was === !on) { const q = this._chain([p.x, y, p.z], 2.6, 120, 0.1); if (q) { if (on) this._rec(q, 'engine_start', 1, 0, low + (heavy ? 0.1 : 0)); else this._rec(q, 'engine_stop', 1, 0, low + (heavy ? 0.1 : 0)); } } m.on = on; m.late = on && was === false ? 0.75 : 0; } m.late = Math.max(0, m.late - dt);   // (the starter first, then the engine)
    // gears: it climbs through each and drops back
    const gear = speed < 4 ? 4.6 : speed < 9 ? 9.6 : speed < 16 ? 16.6 : speed < 24 ? 25 : 33, pull = clamp01((speed - m.was) / Math.max(dt, 0.004) / 3 + 0.35); m.was += (speed - m.was) * Math.min(1, dt * 6); const want = on ? (sails ? 0.55 + 0.85 * (v.work || 0) : 0.55 + 0.95 * Math.min(1, speed / gear) * clamp01(0.35 + speed / 9) + (pull - 0.35) * 0.12) : 0.4;   // (a boat has no gears: its jets just turn faster)
    m.rev += (want - m.rev) * Math.min(1, dt * (want < m.rev ? 7 : 3.4)); const rev = m.rev * (1 + 0.006 * Math.sin(t * 9));
    m.loops.forEach((q, k) => { const L = m.loops, lo = L[k - 1], hi = L[k + 1], x = rev <= q.revs ? (lo ? clamp01((rev - lo.revs) / (q.revs - lo.revs)) : 1) : hi ? clamp01((hi.revs - rev) / (hi.revs - q.revs)) : 1; if (q.src) q.src.playbackRate.setTargetAtTime(rev / q.revs * low, t, 0.03); q.g.gain.setTargetAtTime(Math.sin(x * Math.PI / 2), t, 0.04); });   // (equally loud all the way between two of them)
    m.mix.gain.setTargetAtTime(on && !m.late ? (0.7 + 0.3 * pull) * (heavy ? 1.5 : boat ? 1.25 : 1) : 0, t, on ? 0.12 : 0.1); m.f.frequency.setTargetAtTime(1500 + 3800 * pull + 2500 * clamp01(rev - 0.55), t, 0.08);
    const tone = (id, k, rate, tau) => { let q = m.more[id]; if (!q) { if (k < 0.01) return; q = m.more[id] = this.round(id, m.o.out, m.all); } q.g.gain.setTargetAtTime(k, t, tau); q.src?.playbackRate.setTargetAtTime(rate, t, 0.08); }, roll = clamp01(speed / 20), skid = (on || speed > 1) && v.on !== 'water' ? v.skid || 0 : 0, hard = v.on === 'rock';
    if (boat) this.rush(m, v, speed, t); if (heavy) this.clatter(m, v, run, t, clamp01(1 - far / 160)); tone('tyres_roll', heavy || sails || v.kind === 4 ? 0 : roll ** 0.8 * (1 - 0.5 * skid), 0.75 + 0.45 * roll, 0.12); tone('skid_rock', hard ? skid : 0, 0.85 + 0.25 * roll, skid > 0.1 ? 0.05 : 0.12); tone('skid_earth', hard ? 0 : skid, 0.8 + 0.4 * roll, skid > 0.1 ? 0.05 : 0.12); tone('horn', v.c.horn && on ? 1 : 0, 1, 0.02);
    m.o.out.gain.setTargetAtTime(far > 220 ? 0 : i === own ? 0.5 : 0.9, t, 0.1); const P = m.o.pan; P.positionX.setTargetAtTime(p.x, t, 0.03); P.positionY.setTargetAtTime(p.y + 0.8, t, 0.03); P.positionZ.setTargetAtTime(p.z, t, 0.03); const doors = v.doors.some((d) => d > 0.05); if (m.doors && !doors) this.door(p.x, p.y + 1, p.z); m.doors = doors;
  }
  // A boat: water torn from its jets, and the hull cutting and slapping over it, the harder the faster
  rush(m, v, speed, t) {
    const c = this.ctx; if (!m.water) { const bed = (type, freq, q, b) => { const f = c.createBiquadFilter(), g = c.createGain(); f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0; f.connect(g).connect(m.o.out); m.all.push(this._loop(b, f)); return { f, g }; }; m.water = { jet: bed('bandpass', 900, 0.5, this.made.white), hull: bed('lowpass', 420, 0.5, this.made.long || this.made.white) }; }
    const { jet, hull } = m.water, k = v.grounded ? 0 : clamp01(speed / 15), work = v.wet === null || v.grounded ? 0 : v.work || 0, slap = 0.75 + 0.25 * Math.sin(t * 7.3) * Math.sin(t * 4.1 + 1); jet.g.gain.setTargetAtTime((v.grounded ? 0 : 0.03) + 0.34 * work, t, 0.15); jet.f.frequency.setTargetAtTime(700 + 900 * work, t, 0.15); hull.g.gain.setTargetAtTime((v.grounded ? 0 : 0.05) + 1.1 * k * slap, t, 0.08); hull.f.frequency.setTargetAtTime(260 + 520 * k, t, 0.1);
  }
  // Under a tank: links slapping down one after the other, their squeal, and the whine of the turret's drive for whoever sits in it
  clatter(m, v, run, t, near) {
    const c = this.ctx; if (!m.links) { const saw = c.createOscillator(), shape = c.createWaveShaper(), curve = new Float32Array(257), beat = c.createGain(), slap = c.createBiquadFilter(), g = c.createGain(), low = c.createBiquadFilter(), lg = c.createGain(), sq = c.createBiquadFilter(), sg = c.createGain(), drive = c.createOscillator(), dg = c.createGain(); for (let k = 0; k < 257; k++) curve[k] = Math.exp(-k / 256 * 5); shape.curve = curve; saw.type = 'sawtooth'; saw.frequency.value = 1; saw.connect(shape).connect(beat.gain); beat.gain.value = 0.12; slap.type = 'bandpass'; slap.frequency.value = 1250; slap.Q.value = 0.9; slap.connect(beat).connect(g).connect(m.o.out); low.type = 'lowpass'; low.frequency.value = 150; low.connect(lg).connect(m.o.out); sq.type = 'bandpass'; sq.frequency.value = 2300; sq.Q.value = 14; sq.connect(sg).connect(m.o.out); drive.type = 'triangle'; drive.frequency.value = 300; drive.connect(dg).connect(m.o.out); for (const q of [g, lg, sg, dg]) q.gain.value = 0; saw.start(); drive.start(); m.all.push(saw, drive, this._loop(this.made.white, slap), this._loop(this.made.long || this.made.white, low), this._loop(this.made.white, sq)); m.links = { saw, g, lg, sq, sg, drive, dg }; }
    const L = m.links, k = clamp01(run / 12), S = (a, x, q = 0.08) => a.setTargetAtTime(x, t, q), gy = v.c.gy || 0, r = Math.abs(gy - (m.gy ?? gy)); m.gy = gy; m.slew = (m.slew || 0) + ((r > 3 ? 0 : clamp01(r * 60 / 0.7)) - (m.slew || 0)) * 0.2; S(L.saw.frequency, 0.5 + run / 0.162 / 2); S(L.g.gain, k ** 0.7 * (0.35 + 0.65 * near)); S(L.lg.gain, k * 1.6); S(L.sq.frequency, 1900 + 700 * k + 260 * Math.sin(t * 2.3)); S(L.sg.gain, near * k * (0.7 + 0.5 * Math.sin(t * 1.7))); S(L.drive.frequency, 240 + 220 * m.slew); S(L.dg.gain, v.aboard ? 0.05 * m.slew : 0);
  }
  round(id, dst, all) { const g = this.ctx.createGain(); g.gain.value = 0; g.connect(dst); const src = this.rec.loop(this.ctx, g, id); if (src) all.push(src); return { g, src }; }
  // a piece of a car comes down
  // a shot that glances off armour: a hard, bright ping, heard by whoever fired it however far off
  glance(x, y, z) { const { listener: l } = this, d = Math.hypot(x - l.x, y - l.y, z - l.z), c = this._chain(null, 0.62 * (1 - clamp01(d / 400) * 0.45), 0, 0.1); if (!c) return; const t = c.when + Math.min(0.25, d / 340 * 0.4), f = rnd(1500, 1900); this._noise(c.out, t, 0.018, { type: 'highpass', freq: 3800, gain: 0.8, attack: 0.0005 }); this._metal(c.out, t, [f, f * 1.52, f * 2.34, f * 3.1], 0.24, 0.42); this._tone(c.out, t + 0.02, 0.22, f * 1.9, f * 1.1, 0.12); }
  // a tank's smoke pots: a row of dull thumps, and the hiss of them
  hiss(x, y, z) { const c = this._chain([x, y, z], 1.6, 90, 0.2); if (!c) return; this._noise(c.out, c.when, 0.07, { type: 'lowpass', freq: 1400, q: 0.7, gain: 0.7, attack: 0.001, sweepTo: 300 }); this._noise(c.out, c.when + 0.04, 6, { type: 'bandpass', freq: 3600, q: 0.5, gain: 0.3, attack: 0.08, sweepTo: 2200 }); }   // (a smoke grenade going off)
  smoke(x, y, z, own) { const c = own ? this._chain(null, 0.7, 0, 0.2) : this._chain([x, y, z], 6, 400, 0.3); if (!c) return; for (let i = 0; i < 5; i++) { const t = c.when + i * 0.045; this._noise(c.out, t, 0.11, { type: 'lowpass', freq: 900, q: 0.6, gain: 0.8, attack: 0.001, sweepTo: 150 }); this._tone(c.out, t, 0.1, 150, 60, 0.6); } this._noise(c.out, c.when + 0.25, 2.2, { freq: 3000, q: 0.4, gain: 0.16, attack: 0.15, sweepTo: 1200 }); }
  clang(x, y, z, k, wheel) { const c = this._chain([x, y, z], 1 + 4 * k, 160, 0.15); if (!c || (!wheel && this._rec(c, 'metal_part_lands'))) return; const t = c.when; this._noise(c.out, t, 0.09, { type: 'lowpass', freq: 700, gain: 1, attack: 0.001, sweepTo: 130 }); if (wheel) { this._tone(c.out, t, 0.16, 120, 58, 0.8); return; } const f = rnd(210, 330); this._metal(c.out, t, [f, f * 1.72, f * 2.63, f * 4.1, f * 5.9], rnd(0.35, 0.7), 0.3); this._noise(c.out, t + 0.02, 0.12, { freq: rnd(2400, 3600), q: 2, gain: 0.35 }); }
  // ---- in the air ----  plane: its PlaneView; inside: in its cabin; rush: the air past the ears, 0..1; cloth: a parachute overhead
  aloft(plane, inside, rush, cloth, dt) {
    if (!this.beds || !this._live() || !plane?.P) return; const c = this.ctx, t = c.currentTime; if (!this.sky) { const o = this._voiceOut(45), f = c.createBiquadFilter(), dull = c.createBiquadFilter(), hum = c.createGain(), room = c.createGain(), mix = c.createGain(); f.type = dull.type = 'lowpass'; f.frequency.value = 700; dull.frequency.value = 420; hum.gain.value = 0.16; room.gain.value = 0; for (const hz of [67, 68.3, 134.6, 203]) { const q = c.createOscillator(); q.type = 'sawtooth'; q.frequency.value = hz; q.connect(hum); q.start(); } const n = c.createGain(); n.gain.value = 0.9; this._loop(this.made.long, n); n.connect(mix); hum.connect(mix); mix.connect(f).connect(o.out); mix.connect(dull).connect(room).connect(this.bus.vehicles);
      const bed = (buffer, type, freq, q) => { const b = c.createBiquadFilter(), g = c.createGain(); b.type = type; b.frequency.value = freq; b.Q.value = q; g.gain.value = 0; b.connect(g).connect(this.bus.around); this._loop(buffer, b); return { b, g }; }; this.sky = { o, room, rush: bed(this.made.white, 'bandpass', 620, 0.4), roar: bed(this.made.long, 'lowpass', 300, 0.3), cloth: bed(this.made.white, 'bandpass', 1500, 0.8) }; }
    const K = this.sky, p = plane.P; K.o.pan.positionX.setTargetAtTime(p.x, t, 0.05); K.o.pan.positionY.setTargetAtTime(p.y + 2, t, 0.05); K.o.pan.positionZ.setTargetAtTime(p.z, t, 0.05); K.o.out.gain.setTargetAtTime(inside ? 0 : 1.5, t, 0.15); K.room.gain.setTargetAtTime(inside ? 0.42 : 0, t, 0.12); const door = inside ? inside * 0.16 : 0, flap = 0.6 + 0.4 * Math.sin(t * 23) * Math.sin(t * 7.1);
    K.rush.g.gain.setTargetAtTime(0.34 * rush ** 1.4 + door, t, 0.12); K.rush.b.frequency.setTargetAtTime(420 + 900 * rush, t, 0.15); K.roar.g.gain.setTargetAtTime(1.1 * rush ** 1.6 + door, t, 0.12); K.cloth.g.gain.setTargetAtTime(cloth ? 0.035 * flap : 0, t, 0.03);
  }
  // gloves on a rope, a short piece for as long as he slides; v: how fast
  slide(x, y, z, own, v) { const k = clamp01(v / 6), c = own ? this._chain(null, 0.35 * k, 0) : this._chain([x, y, z], 1.4 * k, 45, 0, false); if (c) this._noise(c.out, c.when, 0.26, { type: 'bandpass', freq: 900 + 900 * k + rnd(-90, 90), q: 0.9, gain: 0.7, attack: 0.07 }); }
  canopy(x, y, z, own) { const c = own ? this._chain(null, 0.7, 0) : this._chain([x, y, z], 7, 400); if (!c) return; const t = c.when; for (let i = 0; i < 9; i++) this._noise(c.out, t + i * 0.045, 0.05, { type: 'bandpass', freq: rnd(700, 1900), q: 0.8, gain: 0.2 + i * 0.05, attack: 0.006 }); this._noise(c.out, t + 0.42, 0.3, { type: 'lowpass', freq: 900, q: 0.4, gain: 1, attack: 0.004, sweepTo: 130 }); this._tone(c.out, t + 0.42, 0.2, 95, 42, 0.8); }
  buzzer(go) { const c = this._chain(null, 0.16, 0); if (c) for (let i = 0; i < (go ? 3 : 1); i++) { this._tone(c.out, c.when + i * 0.24, 0.17, go ? 880 : 440, go ? 880 : 440, 0.5); this._tone(c.out, c.when + i * 0.24, 0.17, go ? 1320 : 660, go ? 1320 : 660, 0.2); } }
  flare(x, y, z) { const c = this._chain([x, y, z], 9, 700, 0.3); if (!c) return; const t = c.when; this._noise(c.out, t, 0.05, { type: 'highpass', freq: 900, q: 0.4, gain: 0.7, attack: 0.001 }); this._tone(c.out, t, 0.14, 210, 60, 0.9); this._noise(c.out, t + 0.03, 1.9, { type: 'bandpass', freq: 2600, q: 0.7, gain: 0.3, attack: 0.05, sweepTo: 1200 }); }
  // a shell on its way down, landing in t seconds: a falling whistle. steep: flat ones are too fast to hear for long
  whistle(x, y, z, secs, steep, big) { const l = steep < 0.3 ? Math.min(0.35, secs) : secs, c = this._chain([x, y + 12, z], 9, 420, 0.2); if (!c) return; const t = c.when + Math.max(0, secs - l), hi = big === 4 ? 1500 : 2300; this._tone(c.out, t, l, hi, hi * 0.42, 0.16); this._tone(c.out, t, l, hi * 1.01, hi * 0.43, 0.1); this._noise(c.out, t, l, { type: 'bandpass', freq: hi, q: 2.4, gain: 0.7, attack: l * 0.8, sweepTo: hi * 0.4 }); }
  // a jet: a voice to move along with it
  jet() { if (!this._live() || !this.made) return null; const c = this.ctx, o = this._voiceOut(70), f = c.createBiquadFilter(), n = c.createGain(); f.type = 'lowpass'; f.frequency.value = 1500; n.gain.value = 1.1; const a = this._loop(this.made.white, n), b = this._loop(this.made.long, n); n.connect(f).connect(o.out); o.out.gain.setTargetAtTime(3.2, c.currentTime, 0.7); return { at: (x, y, z) => { const t = c.currentTime; o.pan.positionX.setTargetAtTime(x, t, 0.04); o.pan.positionY.setTargetAtTime(y, t, 0.04); o.pan.positionZ.setTargetAtTime(z, t, 0.04); }, end: () => { o.out.gain.setTargetAtTime(0, c.currentTime, 0.4); setTimeout(() => { a.stop(); b.stop(); o.pan.disconnect(); }, 2500); } }; }
  // a flag changed hands: two notes up for us, down for them
  flag(good) { const c = this._chain(null, 0.35, 0); if (c && !(good ? this._rec(c, 'flag_taken') : this._rec(c, 'flag_lost'))) (good ? [392, 587] : [392, 294]).forEach((f, i) => { this._tone(c.out, c.when + i * 0.16, 0.5, f, f, 0.5); this._tone(c.out, c.when + i * 0.16, 0.3, f * 2, f * 2, 0.16); }); }
  // a fire near by: a low roar and crackling. f: the nearest burning square (wildfire.js) or null
  blaze(f, dt) {
    if (!this.beds || !this._live()) return; const near = f ? clamp01(1.15 - f.far / 55) * Math.min(1, f.power + 0.3) : 0, real = this.rec.has('fire_loop'); this.burn(real ? f : null, near, dt); this.beds.blaze.g.gain.setTargetAtTime(real ? 0 : 0.55 * near * near, this.ctx.currentTime, 0.4);
    if (f && f.far < 70 && Math.random() < dt * (f.wood ? 26 : 15) * (real ? 0.4 : 1)) { const q = this._chain([f.x + rnd(-3, 3), f.y + 0.5, f.z + rnd(-3, 3)], f.wood ? 2.2 : 1.3, 70, 0.05); if (q && !this._rec(q, 'fire_crackle', rnd(0.3, 1))) this._noise(q.out, q.when, Math.random() < 0.15 ? rnd(0.08, 0.2) : rnd(0.006, 0.03), { freq: rnd(700, 4600), q: 1.3, gain: rnd(0.15, 0.9), attack: 0.0006 }); }
  }
  // the recorded flames, from where the nearest fire is; taken out again when there has been none for a while
  burn(f, near, dt) {
    let h = this.hearth; if (!h) { if (!f || near < 0.02) return; const o = this._voiceOut(10), src = this.rec.loop(this.ctx, o.out, 'fire_loop'); h = this.hearth = { o, src, quiet: 0 }; } const t = this.ctx.currentTime;
    if (f) { h.o.pan.positionX.setTargetAtTime(f.x, t, 0.4); h.o.pan.positionY.setTargetAtTime(f.y + 0.7, t, 0.4); h.o.pan.positionZ.setTargetAtTime(f.z, t, 0.4); } h.o.out.gain.setTargetAtTime(f ? near : 0, t, 0.4); h.quiet = f && near > 0.02 ? 0 : h.quiet + dt; if (h.quiet > 3) { h.src?.stop(); h.o.pan.disconnect(); this.hearth = null; }
  }
  // someone goes down, or lands after a jump: his weight on the ground
  fall(x, y, z) { const c = this._chain([x, y, z], 2.6, 60, 0.05); if (c) this._rec(c, 'body_fall'); }
  landed(x, y, z) { const c = this._chain([x, y, z], 1.4, 45); if (c) this._rec(c, 'land_jump'); }
  door(x, y, z) { const c = this._chain([x, y, z], 2.4, 60, 0.1); if (!c || this._rec(c, 'door')) return; this._noise(c.out, c.when, 0.09, { type: 'lowpass', freq: 420, gain: 1, attack: 0.001, sweepTo: 110 }); this._noise(c.out, c.when, 0.025, { freq: 1900, q: 1.5, gain: 0.4 }); this._tone(c.out, c.when, 0.11, 105, 62, 0.6); }
  // the motor of a ramp or a sliding door, for so many seconds, and the thud as it stops
  servo(x, y, z, sec, low = false) {
    const c = this._chain([x, y, z], 1.6, 60, 0.15); if (!c) return; const t = c.when, f = low ? 0.7 : 1; this._tone(c.out, t, sec, 210 * f, 236 * f, 0.13); this._tone(c.out, t, sec, 424 * f, 470 * f, 0.05); this._noise(c.out, t, sec, { type: 'bandpass', freq: 1500 * f, q: 0.8, gain: 0.2, attack: 0.1 });
    this._noise(c.out, t + sec, 0.12, { type: 'lowpass', freq: 460 * f, gain: 1, attack: 0.001, sweepTo: 100 }); this._tone(c.out, t + sec, 0.13, 118 * f, 60, 0.6);
  }
  // a tyre bursts, or its rubber is torn off; one that slaps the road, or a bare rim on it
  burst(x, y, z, off) { const c = this._chain([x, y, z], 4.5, 240, 0.25); if (!c) return; const t = c.when; this._noise(c.out, t, 0.12, { type: 'lowpass', freq: 1900, q: 0.6, gain: 1, attack: 0.0008, sweepTo: 220 }); this._tone(c.out, t, 0.13, 170, 52, 0.9); this._noise(c.out, t + 0.03, off ? 0.35 : 1.1, { type: 'bandpass', freq: 4200, q: 0.6, gain: 0.32, attack: 0.01, sweepTo: 1700 }); if (off) for (let i = 0; i < 4; i++) this._noise(c.out, t + 0.05 + i * rnd(0.04, 0.09), 0.06, { type: 'lowpass', freq: rnd(500, 900), gain: 0.6, attack: 0.001, sweepTo: 160 }); }
  rim(x, y, z, bare, k) { const c = this._chain([x, y, z], bare ? 1.5 + k : 0.9 + k * 0.6, 60, 0.05); if (!c) return; const t = c.when; if (bare) { this._noise(c.out, t, 0.1, { type: 'bandpass', freq: rnd(1500, 2600), q: 1.4, gain: 0.35 + 0.3 * k, attack: 0.012 }); this._tone(c.out, t, 0.06, rnd(240, 300), 170, 0.2); } else { this._noise(c.out, t, 0.07, { type: 'lowpass', freq: 420, q: 0.7, gain: 0.8, attack: 0.004, sweepTo: 130 }); this._tone(c.out, t, 0.07, 84, 50, 0.4); } }
  crash(x, y, z, hard) { const c = this._chain([x, y, z], Math.min(9, 1.5 + hard), 300, 0.2); if (!c) return; const t = c.when, k = clamp01(hard / 9); if (this._rec(c, 'crash', 1, 0, 1, Math.min(3, Math.floor(k * 4)))) return; this._noise(c.out, t, 0.22 + 0.2 * k, { type: 'lowpass', freq: 900, gain: 1, attack: 0.001, sweepTo: 90 }); this._tone(c.out, t, 0.2, 92, 38, 0.9); for (let i = 0; i < 3 + 6 * k; i++) this._noise(c.out, t + 0.03 + rnd(0, 0.35), rnd(0.03, 0.09), { freq: rnd(1500, 4600), q: 5, gain: rnd(0.1, 0.5) * (0.4 + k) }); }
  // ---- a tree goes down: the trunk splits, the crown rushes through the air, and it lands ----
  snap(x, y, z, r) {
    const c = this._chain([x, y, z], 7 + r * 20, 380, 0.3); if (!c) return; const t = c.when; for (let i = 0; i < 7; i++) { const a = t + (i ? rnd(0.02, 0.5) : 0), g = i ? rnd(0.15, 0.5) : 1; this._noise(c.out, a, rnd(0.02, 0.07), { freq: rnd(900, 2600), q: 1.3, gain: g, attack: 0.001 }); this._tone(c.out, a, 0.07, rnd(170, 300), 80, g * 0.5); }
    this._noise(c.out, t + 0.25, 1.5, { type: 'bandpass', freq: 1100, q: 0.4, gain: 0.3, attack: 0.9, sweepTo: 2600 });
  }
  // cloth and webbing: someone kneels, or has their hands full with someone
  rustle(x, y, z, knee) { const c = this._chain([x, y, z], 0.9, 30, 0, false); if (!c) return; for (let i = 0; i < (knee ? 2 : 4); i++) this._noise(c.out, c.when + i * 0.13 + rnd(0, 0.06), rnd(0.07, 0.16), { freq: rnd(1400, 3200), q: 0.6, gain: rnd(0.25, 0.6), attack: 0.03 }); if (!knee && Math.random() < 0.5) this._noise(c.out, c.when + rnd(0.1, 0.4), 0.02, { freq: rnd(3200, 5200), q: 5, gain: 0.35 }); }
  thud(x, y, z, r) { const c = this._chain([x, y, z], 8 + r * 34, 420, 0.3); if (!c) return; const t = c.when; this._tone(c.out, t, 0.4, 74, 30, 1); this._noise(c.out, t, 0.5, { type: 'lowpass', freq: 380, gain: 0.9, attack: 0.004, sweepTo: 60 }); this._noise(c.out, t, 0.9, { type: 'highpass', freq: 1800, q: 0.3, gain: 0.35, attack: 0.01 }); for (let i = 0; i < 6; i++) this._noise(c.out, t + rnd(0, 0.5), 0.03, { freq: rnd(1200, 3400), q: 2, gain: rnd(0.1, 0.35) }); }
  // a sentry gun: it unfolds, or has found someone (two high notes, for whoever is near: a warning too)
  sentry(what, x, y, z) {
    const c = this._chain([x, y, z], what === 'up' ? 2.4 : 3, 90, 0.12); if (!c) return; const t = c.when; if (what === 'found') { for (const k of [0, 0.1]) this._tone(c.out, t + k, 0.07, 1760, 1760, 0.35); return; }
    for (const [k, f] of [[0, 900], [0.11, 1300], [0.24, 700]]) { this._noise(c.out, t + k, 0.045, { freq: f * 2.4, q: 2.5, gain: 0.7, attack: 0.001 }); this._tone(c.out, t + k, 0.06, f, f * 0.6, 0.25); } this._tone(c.out, t + 0.3, 0.22, 420, 980, 0.12);
  }
  // a charge is pressed against something: canvas and a click. And the proximity bomb that has woken: k 0 to 1, higher towards the end
  stick(x, y, z, own) { const c = own ? this._chain(null, 0.5, 0) : this._chain([x, y, z], 1.6, 45, 0.05); if (!c) return; const t = c.when; this._noise(c.out, t, 0.09, { type: 'lowpass', freq: 700, gain: 0.9, attack: 0.002, sweepTo: 180 }); this._noise(c.out, t + 0.14, 0.016, { freq: 3300, q: 3, gain: 0.7, attack: 0.0005 }); this._tone(c.out, t + 0.3, 0.05, 1500, 1500, 0.18); }
  // the grappling hook: 'shot' (a puff of gas, and the thin rope running out), 'caught' (steel on stone), 'foot' (a boot against the wall)
  grapple(what, x, y, z) {
    const c = this._chain([x, y, z], what === 'foot' ? 0.9 : what === 'shot' ? 3 : 2.6, what === 'foot' ? 25 : 90, 0.06); if (!c) return; const t = c.when;
    if (what === 'shot') { this._noise(c.out, t, 0.07, { type: 'lowpass', freq: 1500, q: 0.5, gain: 1, attack: 0.001, sweepTo: 240 }); this._tone(c.out, t, 0.08, 190, 70, 0.8); this._noise(c.out, t + 0.03, 0.34, { type: 'bandpass', freq: 3400, q: 1.6, gain: 0.22, attack: 0.03, sweepTo: 2100 }); }
    else if (what === 'caught') { this._noise(c.out, t, 0.02, { type: 'highpass', freq: 2400, q: 0.6, gain: 0.8, attack: 0.0004 }); for (const [f, g] of [[1260, 0.4], [2130, 0.28], [3480, 0.16]]) this._tone(c.out, t, 0.12, f * rnd(0.97, 1.03), f * 0.98, g); this._noise(c.out, t + 0.09, 0.11, { type: 'bandpass', freq: 1700, q: 1.2, gain: 0.35, attack: 0.02, sweepTo: 900 }); }
    else { this._noise(c.out, t, 0.05, { type: 'lowpass', freq: 420, q: 0.6, gain: 0.8, attack: 0.002, sweepTo: 140 }); this._noise(c.out, t + 0.02, 0.09, { type: 'bandpass', freq: rnd(1300, 2100), q: 0.8, gain: 0.16, attack: 0.015 }); }
  }
  // his ears are under water: all the rest is dull and far
  below(on) { if (!this.sunk || !this._live() || on === this.under_) return; this.under_ = on; this.sunk.frequency.cancelScheduledValues(this.ctx.currentTime); this.sunk.frequency.setTargetAtTime(on ? 420 : 20000, this.ctx.currentTime, on ? 0.05 : 0.12); }
  // swimming: 'stroke' (an arm through the water), 'under' (the same down there), 'in', 'down' (he dives), 'up' (head out, and a breath), 'out'
  swim(what, x, y, z) {
    const big = what === 'in' || what === 'up' || what === 'out' || what === 'down', c = this._chain([x, y, z], big ? 1.5 : what === 'under' ? 0.8 : 0.7, big ? 50 : 28, 0.04); if (!c) return; const t = c.when, N = (at, dur, o) => this._noise(c.out, t + at, dur, { q: 0.6, ...o });
    if (what === 'under') { N(0, 0.6, { type: 'lowpass', freq: 380, gain: 0.8, attack: 0.18, sweepTo: 160 }); for (let i = 0; i < 4; i++) { const f = rnd(180, 420); this._tone(c.out, t + rnd(0.1, 0.6), 0.07, f, f * 1.9, 0.16); } return; }
    N(0, big ? 0.55 : 0.42, { type: 'bandpass', freq: rnd(700, 1000), gain: big ? 0.9 : 0.5, attack: big ? 0.015 : 0.1, sweepTo: 380 }); N(0.05, big ? 0.7 : 0.35, { type: 'highpass', freq: 2600, gain: big ? 0.28 : 0.12, attack: 0.06 });
    for (let i = 0; i < (big ? 9 : 4); i++) { const f = rnd(420, 1100); this._tone(c.out, t + rnd(0.08, big ? 0.8 : 0.45), 0.045, f, f * rnd(1.4, 2), rnd(0.05, 0.13)); }
    if (what === 'up') N(0.25, 0.5, { type: 'bandpass', freq: 1500, q: 1.1, gain: 0.32, attack: 0.16, sweepTo: 2300 });
  }
  beep(x, y, z, k) { const c = this._chain([x, y, z], 5, 70, 0.08, false); if (!c) return; const t = c.when, f = 2050 + 420 * k; this._tone(c.out, t, 0.055, f, f, 0.55); this._tone(c.out, t, 0.055, f * 2, f * 2, 0.14); }
  // a stroke of the repair tool: the hiss of the flame, and its crackle where it is held on something (at)
  mend(x, y, z, own, at) {
    const c = own ? this._chain(null, 0.34, 0) : this._chain([x, y, z], 2, 60, 0.05); if (!c) return; const t = c.when;
    this._noise(c.out, t, 0.2, { type: 'highpass', freq: 2600, q: 0.4, gain: at ? 0.22 : 0.12, attack: 0.03 }); if (at) for (let i = 0; i < 3; i++) this._noise(c.out, t + rnd(0, 0.16), 0.012, { freq: rnd(3000, 6500), q: 2, gain: rnd(0.2, 0.55), attack: 0.0005 });
  }
  // a piece of a wall set in its place
  placed(x, y, z) { const c = this._chain([x, y, z], 3, 60, 0.1); if (!c) return; const t = c.when; this._noise(c.out, t, 0.08, { type: 'lowpass', freq: 900, gain: 1, attack: 0.001, sweepTo: 200 }); this._tone(c.out, t, 0.09, 190, 90, 0.8); }
  casing(x, y, z, on) { const hard = on === 'rock', c = this._chain([x, y, z], hard ? 0.5 : 0.16, 14); if (c && !(hard ? this._rec(c, 'casing_rock') : this._rec(c, 'casing_earth'))) for (const k of [0, 0.09]) this._tone(c.out, c.when + k, 0.07, rnd(4300, 5600), 4200, hard ? 0.3 : 0.14); }
  marked(flags) { const c = this._chain(null, 0.3, 0); if (!c) return; if (flags & 128) { const t = c.when; this._noise(c.out, t, 0.02, { freq: 4200, q: 2, gain: 0.7 }); this._metal(c.out, t, [1180, 1890, 2960, 4430], 0.28, 0.5); return; } if (this.rec.has('hit_marker')) { if (flags & 6) this._rec(c, 'kill_marker'); else if (flags & 1) this._rec(c, 'head_marker'); else this._rec(c, 'hit_marker'); return; } this._noise(c.out, c.when, 0.025, { freq: flags & 1 ? 4600 : 3100, q: 3, gain: 0.9 }); if (flags & 6) { this._tone(c.out, c.when + 0.03, 0.12, 880, 860, 0.3); this._tone(c.out, c.when + 0.1, 0.16, 1175, 1160, 0.3); } else if (flags & 1) this._tone(c.out, c.when, 0.09, 2100, 2050, 0.35); }
  // a helmet: struck off somebody's head (own: his own, which rings in his ears), what the one who hit it hears, and the helmet on the ground
  helmetOff(x, y, z, own) { const c = own ? this._chain(null, 0.75, 0) : this._chain([x, y, z], 1.6, 90, 0.15); if (!c) return; const t = c.when, f = rnd(640, 720); this._noise(c.out, t, 0.03, { freq: 3400, q: 0.9, gain: 1 }); this._metal(c.out, t, [f, f * 1.58, f * 2.41, f * 3.76, f * 5.2], own ? 0.55 : 0.34, 0.34); this._noise(c.out, t, 0.08, { type: 'lowpass', freq: 600, gain: 0.8, sweepTo: 150 }); if (own) this._tone(c.out, t + 0.03, 0.9, 5200, 5150, 0.05); }
  helmetLands(x, y, z, k) { const c = this._chain([x, y, z], 0.25 + 0.6 * k, 40, 0.1); if (!c) return; const t = c.when, f = rnd(430, 540); this._noise(c.out, t, 0.05, { type: 'lowpass', freq: 900, gain: 0.9, sweepTo: 200 }); this._metal(c.out, t, [f, f * 1.61, f * 2.5, f * 3.9], 0.16, 0.22); }
  struck() { const c = this._chain(null, 0.6, 0); if (c && !this._rec(c, 'hit_taken') && !this._rec(c, 'impact_body', 3)) { this._noise(c.out, c.when, 0.09, { type: 'lowpass', freq: 520, gain: 1, sweepTo: 140 }); this._tone(c.out, c.when, 0.12, 110, 55, 0.6); } }
  draw() { const c = this._chain(null, 0.3, 0); if (c) this._rec(c, 'draw'); }   // (a weapon comes into your hands)
  // the squad's radio: a click of the set, then a tone or two for what was said (SAYS in shared/squad.js), where there is no voice for it (radio below).
  // The voices (radio.js) are heard in both ears, a little over the battle and under one's own gun
  get speaks() { return this.spoken.ready && this.rec.on; }
  // k: which wording. Gives about how long it takes, and tells `said` the exact time once it begins (0: it can't be heard)
  speak(id, k, said) {
    if (!this.ctx || !this.spoken.has(id)) return 0;
    this.spoken.buffer(id, k).then((b) => { const c = b && this.as('radio', () => this._chain(null, VOICE, 0)); if (!c) return said(0); const src = this.ctx.createBufferSource(); src.buffer = b; src.connect(c.out); src.start(c.when); this._until(c.out, c.when + b.duration); said(b.duration); }); return this.spoken.sounds[id].seconds;
  }
  radio(what) { const tones = RADIO[what], c = tones && this._chain(null, 0.22, 0); if (!c) return; this._noise(c.out, c.when, 0.03, { freq: 2400, q: 1.5, gain: 0.5 }); tones.forEach((f, i) => this._tone(c.out, c.when + 0.05 + i * 0.09, 0.09, f, f, 0.3)); this._noise(c.out, c.when + 0.08 + tones.length * 0.09, 0.05, { freq: 1700, q: 1, gain: 0.35 }); }
  // a small click: a weapon's, or made in code for what is chosen on the screen ("pick": an order, a squad)
  click(what) { if (what === 'pick') this.pick(); else this.clack(what); }
  pick() { this.clack('pick'); }
  // a light switch in house h, heard at the one nearest to s
  flick(h, s) { const w = wiring(h)?.switches.map((q) => { const [x, z] = toWorld(h, q.x, q.z); return { x, y: h.y + q.y, z, d: Math.hypot(x - s.x, z - s.z) }; }).sort((a, b) => a.d - b.d)[0]; if (!w || w.d > 20) return; const c = this._chain([w.x, w.y, w.z], 0.8, 20, 0.1); if (!c) return; this._noise(c.out, c.when, 0.012, { freq: 2600, q: 1.8, gain: 0.9 }); this._noise(c.out, c.when + 0.022, 0.02, { freq: 1500, q: 2, gain: 0.7 }); }
  clack(what) { const c = this._chain(null, 0.3, 0); if (!c) return; if (what === 'dry' ? this._rec(c, 'dry_fire') : what === 'out' ? this._rec(c, 'reload_out') : what === 'in' ? this._rec(c, 'reload_in') && this._rec(c, 'bolt', 1, 0.34) : what === 'round' ? this._rec(c, 'reload_in', 0.8, 0, 1.25) : what === 'pump' ? this._rec(c, 'bolt', 1, 0, 0.82) : what === 'shut' ? this._rec(c, 'bolt', 1, 0, 0.92) : false) return; const t = c.when, N = (at, freq, gain, dur = 0.03) => this._noise(c.out, t + at, dur, { freq, q: 2.5, gain }); if (what === 'dry') N(0, 3000, 0.7, 0.015); else if (what === 'zoom') { N(0, 2500, 0.3, 0.012); N(0.045, 3400, 0.25, 0.012); } else if (what === 'out') { N(0, 1900, 0.8); N(0.04, 900, 0.5, 0.05); } else { N(0, 1300, 1, 0.05); N(0.05, 2700, 0.7); N(0.34, 2100, 0.8); N(0.42, 3100, 0.7); } }
  song() {   // a bird somewhere round you
    const a = rnd(0, 6.28), d = rnd(14, 60), c = this._chain([this.listener.x + Math.sin(a) * d, this.listener.y + rnd(0, 7), this.listener.z + Math.cos(a) * d], rnd(0.5, 1.1), 90, 0, true, 2); if (!c) return; let t = c.when; const kind = Math.floor(Math.random() * 4), f = rnd(2300, 4300);
    if (kind === 0) for (let i = 0; i < 3 + Math.random() * 5; i++) { this._tone(c.out, t, 0.09, f * 1.25, f * 0.85, 0.3); t += 0.14; } else if (kind === 1) for (let i = 0; i < 2; i++) { this._tone(c.out, t, 0.2, f, f * 1.3, 0.24); this._tone(c.out, t + 0.22, 0.26, f * 0.9, f * 0.8, 0.24); t += 0.75; }
    else if (kind === 2) for (let i = 0; i < 14; i++) { this._tone(c.out, t, 0.04, f * rnd(0.8, 1.3), f * rnd(0.8, 1.3), 0.2); t += rnd(0.045, 0.085); } else { this._tone(c.out, t, 0.5, f * 0.8, f * 0.83, 0.2); this._tone(c.out, t + 0.55, 0.16, f, f * 1.05, 0.2); this._tone(c.out, t + 0.75, 0.16, f, f * 1.05, 0.2); }
  }
  owl() { const a = rnd(0, 6.28), d = rnd(50, 120), c = this._chain([this.listener.x + Math.sin(a) * d, this.listener.y + 8, this.listener.z + Math.cos(a) * d], 5, 200, 0, true, 2); if (!c) return; for (const [at, l] of [[0, 0.32], [0.75, 0.16], [1, 0.16], [1.25, 0.55]]) this._tone(c.out, c.when + at, l, 392, 352, 0.35); }

  // the recorded wind and rain, all round you: true while they are what is heard. Rain begins to play when it first rains
  weather(w, roof, t) {
    const on = this.rec.has('wind_low'), rain = w.rain ** 0.7 * (1 - 0.6 * this.under); if (!on) { if (this.air) { for (const q of Object.values(this.air)) q.src?.stop(); this.air = null; } return false; } const A = (this.air ??= {}), k = clamp01((roof - 0.25) / 0.6), all = [];
    for (const [id, v] of [['wind_low', (0.15 + 1.1 * roof) * Math.cos(k * Math.PI / 2)], ['wind_high', (0.15 + 1.1 * roof) * Math.sin(k * Math.PI / 2)], ['rain', rain]]) { if (!A[id] && v < 0.004) continue; (A[id] ??= this.round(id, this.bus.around, all)).g.gain.setTargetAtTime(v, t, 0.4); } return true;
  }
  // ---- what goes on all the time ----  world: the World; speed: how fast you move yourself
  update(world, camera, yaw, time, dt) {
    this.tend(); if (!this.beds || !this._live()) return; const e = camera.position, w = world.air.w, t = this.ctx.currentTime, B = this.beds, set = (b, v) => b.g.gain.setTargetAtTime(v, t, 0.25); this.setListener(e.x, e.y, e.z, yaw + Math.PI); this.facing = yaw;
    const high = clamp01((e.y - 30) / 90), gust = 0.5 + 0.28 * Math.sin(time * 0.31) + 0.22 * Math.sin(time * 0.83 + 2) * Math.sin(time * 0.17), wind = clamp01(w.wind * (0.7 + 0.5 * high) + 0.2 * high), roof = wind * (0.55 + 0.75 * gust), night = clamp01(world.nightNow), dry = 1 - clamp01(w.rain * 3 + w.snow * 2), made = this.weather(w, roof, t) ? 0 : 1;
    set(B.low, made * (0.1 + 1.15 * roof ** 1.5)); B.low.f.frequency.setTargetAtTime(170 + 420 * roof, t, 0.4); set(B.high, made * (0.012 + 0.22 * roof ** 2)); B.high.f.frequency.setTargetAtTime(500 + 900 * roof, t, 0.4); set(B.whistle, made * 0.16 * Math.max(0, roof - 0.72)); B.whistle.f.frequency.setTargetAtTime(480 + 460 * roof, t, 0.5); set(B.grass, 0.05 * roof * (1 - w.lying) * (1 - high));
    const out = 1 - 0.75 * this.under; set(B.rain, made * 0.17 * w.rain ** 0.8 * out); set(B.drum, made * 0.2 * w.rain ** 1.3); set(B.drips, made * 0.55 * w.rain ** 0.6 * out); set(B.crickets, 0.55 * night * dry * clamp01(1.3 - wind * 2) * (1 - w.lying) * (1 - high));
    if (time > this.next.look || time < this.next.look - 2) {   // falling water: the nearest, and whether rivers are near
      this.next.look = time + 0.5; let best = null, d2 = 220 * 220, n = 0; for (const f of world.water.falls) { const q = (f.x - e.x) ** 2 + (f.y - e.y) ** 2 + (f.z - e.z) ** 2; if (q < 90 * 90) n += Math.min(1, f.fall); if (f.fall > 0.2 && q < d2) { d2 = q; best = f; } }
      const v = best ? 0.5 + Math.min(1.6, n * 0.012) : 0; this.pour = v; if (best) { const p = this.fallAt.pan; p.positionX.setTargetAtTime(best.x, t, 0.3); p.positionY.setTargetAtTime(best.y, t, 0.3); p.positionZ.setTargetAtTime(best.z, t, 0.3); }
    }
    set(B.fall, 0.75 * (this.pour || 0)); set(B.roar, 1.5 * (this.pour || 0));
    if (time < this.next.bird - 40) this.next.bird = this.next.owl = 0; if (time > this.next.bird) { this.next.bird = time + rnd(0.8, 4.5) * (1 + wind * 2); if (night < 0.3 && dry > 0.5 && e.y < 80 && w.storm < 0.3 && wind < 0.75) this.song(); } if (time > this.next.owl) { this.next.owl = time + rnd(25, 70); if (night > 0.7 && dry > 0.5 && wind < 0.6) this.owl(); }
    set(B.planes, this.war * 0.3 * (world.front?.level || 0)); B.planes.f.frequency.setTargetAtTime(105 + 30 * Math.sin(time * 0.21) + 18 * Math.sin(time * 0.57), t, 0.4);
  }
}
// while one of these runs, what it plays is of its kind
Sound.prototype.as = function (kind, f) { const was = this.kind; this.kind = kind; try { return f(); } finally { this.kind = was; } };
for (const [kind, names] of Object.entries(OF)) for (const name of names) { const f = Sound.prototype[name]; Sound.prototype[name] = function (...a) { return this.as(kind, () => f.apply(this, a)); }; }
