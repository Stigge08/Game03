// The recorded sounds (assets/sounds/combat, from the workbench): fetched and decoded behind the loading screen, played by
// sound.js in place of the ones made in code. What is missing, not there yet or switched off is simply not here (has), and
// the one made in code is heard. Which take of a sound is used can be chosen while playing (graphics.js, under testing).
import { SampleBank } from '../../fieldkit/audio/samples.js';

const RATE = 48000;   // (as the files are; a context at another rate converts as it plays, so they are decoded only once)
// the takes to choose between: name, id
export const TAKES = { rifle: [['Raw', 'rifle_shot'], ['Loud', 'rifle_shot_loud'], ['Heavy', 'rifle_shot_heavy']], blast: [['Raw', 'blast_medium'], ['Heavy', 'blast_medium_heavy']] };
// The files of one sound are equally loud, the sounds among themselves are not: this makes each as loud as it should be
// at the same place in the world
export const LEVEL = {
  rifle_shot: 1, rifle_shot_loud: 0.42, rifle_shot_heavy: 0.5, rifle_far: 0.65, bullet_pass: 0.8, ricochet: 0.3, blast_small: 1, blast_medium: 1, blast_medium_heavy: 0.7, blast_large: 0.85, blast_far: 0.8, debris: 0.3,
  impact_earth: 0.45, impact_rock: 0.45, impact_wood: 0.5, impact_metal: 0.35, impact_water: 0.5, impact_body: 0.45, step_grass: 0.42, step_rock: 0.35, step_snow: 0.42, step_mud: 0.45, step_sand: 0.5, step_water: 0.7, run_gear: 0.055,
};
const KEY = 'game03.takes', kept = () => { try { return JSON.parse(globalThis.localStorage?.getItem(KEY)) || {}; } catch { return {}; } };
export class Recorded {
  constructor() { this.bank = new SampleBank(); this.lists = null; this.was = {}; const k = kept(); this.on = k.on !== false; this.take = { rifle: TAKES.rifle[k.rifle] ? k.rifle : 0, blast: TAKES.blast[k.blast] ? k.blast : 0 }; }
  // resolves when they can be played, or can't be had. (An offline context decodes before the page may make a sound)
  async load(url = '/assets/sounds/combat/manifest.json') {
    try { const x = new OfflineAudioContext(1, 1, RATE); await this.bank.load(url); await this.bank.decode(x); this.lists = this.bank.decoded.get(RATE) || null; this.bank.bytes.clear(); } catch (e) { console.warn('no recorded sounds:', e?.message || e); }
    this.megabytes = [...(this.lists?.values() || [])].flat().reduce((s, b) => s + b.length * b.numberOfChannels * 4 / 1e6, 0); return this;
  }
  // which: 'on' (true, false), 'rifle' or 'blast' (a number in TAKES)
  choose(which, v) { if (which === 'on') this.on = v; else this.take[which] = v; globalThis.localStorage?.setItem(KEY, JSON.stringify({ on: this.on, ...this.take })); }
  get ready() { return this.on && !!this.lists?.size; }
  has(id) { return this.on && !!this.lists?.get(id); }
  get rifle() { return TAKES.rifle[this.take.rifle][1]; }
  get blast() { return TAKES.blast[this.take.blast][1]; }
  // one of id's files into dst, never the same twice in a row; returns when it ends, or 0
  play(ctx, dst, when, id, gain = 1, rate = 1) {
    if (!this.has(id)) return 0; const list = this.lists.get(id), n = list.length; if (!this.bank.decoded.has(ctx.sampleRate)) this.bank.decoded.set(ctx.sampleRate, this.lists);
    let pick = Math.floor(Math.random() * n); if (n > 1 && pick === this.was[id]) pick = (pick + 1 + Math.floor(Math.random() * (n - 1))) % n; this.was[id] = pick;
    return this.bank.play(ctx, dst, when, id, { gain: gain * (LEVEL[id] ?? 1), rate, pick }) ? when + list[pick].duration / rate * 1.08 : 0;   // (each is played a little faster or slower)
  }
}
