// The recorded sounds (assets/sounds, from the workbench: one pack each for combat, handling a weapon, the car, the other weapons, the world and the weather): fetched and decoded behind the loading screen, played by
// sound.js in place of the ones made in code. What is missing, not there yet or switched off is simply not here (has), and
// the one made in code is heard. Which take of a sound is used can be chosen while playing (graphics.js, under testing).
import { SampleBank } from '../../fieldkit/audio/samples.js';

const RATE = 48000;   // (as the files are; a context at another rate converts as it plays, so they are decoded only once)
// the takes to choose between: name, id
export const TAKES = { rifle: [['Raw', 'rifle_shot'], ['Loud', 'rifle_shot_loud'], ['Heavy', 'rifle_shot_heavy']], blast: [['Raw', 'blast_medium'], ['Heavy', 'blast_medium_heavy']], ears: [['New', 'ears_ring'], ['Old', '']] };
// the packs, in the order they came; those after the first can each be switched off. The weather's are long and in stereo, so they
// are kept at a lower rate: nothing is heard above 16,000 swings a second, and they take a third less memory
export const PACKS = ['combat', 'handling', 'car', 'weapons', 'world', 'ambience'], RATES = { ambience: 32000 };
// the engine's three loops are one engine at these revs, of its middle ones
export const ENGINE = [['engine_idle', 0.55], ['engine_mid', 1], ['engine_high', 1.5]];
// The files of one sound are equally loud, the sounds among themselves are not: this makes each as loud as it should be
// at the same place in the world
export const LEVEL = {
  rifle_shot: 1, rifle_shot_loud: 0.42, rifle_shot_heavy: 0.5, rifle_far: 0.65, bullet_pass: 0.8, ricochet: 0.3, blast_small: 1, blast_medium: 1, blast_medium_heavy: 0.7, blast_large: 0.85, blast_far: 0.8, debris: 0.3,
  impact_earth: 0.45, impact_rock: 0.45, impact_wood: 0.5, impact_metal: 0.35, impact_water: 0.5, impact_body: 0.45, step_grass: 0.42, step_rock: 0.35, step_snow: 0.42, step_mud: 0.45, step_sand: 0.5, step_water: 0.7, run_gear: 0.11,
  reload_out: 0.45, reload_in: 0.4, bolt: 0.4, dry_fire: 0.45, draw: 0.22, casing_earth: 0.5, casing_rock: 0.47, grenade_pin: 0.55, grenade_bounce_earth: 0.19, grenade_bounce_rock: 0.8, ears_ring: 0.18,
  engine_idle: 1, engine_mid: 1, engine_high: 1, engine_start: 1, engine_stop: 1, tyres_roll: 1, skid_earth: 1, skid_rock: 1, door: 0.4, crash: 0.67, metal_part_lands: 0.8, horn: 0.75,
  pistol_shot: 0.65, pistol_far: 0.8, launcher_fire: 0.6, rocket_fly: 0.5, fire_loop: 0.75, fire_crackle: 1, hit_taken: 1, body_fall: 0.3, land_jump: 0.25, hit_marker: 1, head_marker: 1, kill_marker: 1.2, flag_taken: 0.48, flag_lost: 0.52,
  wind_low: 0.6, wind_high: 0.6, rain: 0.6, thunder_near: 0.65, thunder_far: 0.68,
};
const KEY = 'game03.takes', kept = () => { try { return JSON.parse(globalThis.localStorage?.getItem(KEY)) || {}; } catch { return {}; } };
export class Recorded {
  // on: all of them; off: the packs that are switched off
  constructor() { this.banks = PACKS.map(() => new SampleBank()); this.from = new Map(); this.lists = null; this.was = {}; const k = kept(); this.on = k.on !== false; this.off = new Set(Array.isArray(k.off) ? k.off : []); this.take = { ears: TAKES.ears[k.ears] ? k.ears : 0, rifle: TAKES.rifle[k.rifle] ? k.rifle : 0, blast: TAKES.blast[k.blast] ? k.blast : 0 }; }
  // resolves when they can be played, or can't be had. (An offline context decodes before the page may make a sound)
  async load(dir = '/assets/sounds/') {
    try { const lists = new Map(); await Promise.all(this.banks.map(async (b, i) => { await b.load(`${dir}${PACKS[i]}/manifest.json`); const rate = RATES[PACKS[i]] || RATE; await b.decode(new OfflineAudioContext(1, 1, rate)); for (const [id, l] of b.decoded.get(rate) || []) { lists.set(id, l); this.from.set(id, b); } b.bytes.clear(); })); this.lists = lists; } catch (e) { console.warn('no recorded sounds:', e?.message || e); }
    this.megabytes = [...(this.lists?.values() || [])].flat().reduce((s, b) => s + b.length * b.numberOfChannels * 4 / 1e6, 0); return this;
  }
  // which: 'on' or one of PACKS (true, false), or one of TAKES (a number in it)
  choose(which, v) { if (which === 'on') this.on = v; else if (PACKS.includes(which)) this.off[v ? 'delete' : 'add'](which); else this.take[which] = v; globalThis.localStorage?.setItem(KEY, JSON.stringify({ on: this.on, off: [...this.off], ...this.take })); }
  get ready() { return this.on && !!this.lists?.size; }
  has(id) { return this.on && !!this.lists?.get(id) && !this.off.has(PACKS[this.banks.indexOf(this.from.get(id))]); }
  get rifle() { return TAKES.rifle[this.take.rifle][1]; }
  get blast() { return TAKES.blast[this.take.blast][1]; }
  get ears() { return TAKES.ears[this.take.ears][1]; }
  bank(ctx, id) { const b = this.from.get(id); if (!b.decoded.has(ctx.sampleRate)) b.decoded.set(ctx.sampleRate, [...b.decoded.values()][0]); return b; }
  // one of id's files into dst, never the same twice in a row unless pick says which; returns when it ends, or 0
  play(ctx, dst, when, id, gain = 1, rate = 1, pick = -1) {
    if (!this.has(id)) return 0; const list = this.lists.get(id), n = list.length, own = pick >= 0; if (!own) pick = Math.floor(Math.random() * n); if (!own && n > 1 && pick === this.was[id]) pick = (pick + 1 + Math.floor(Math.random() * (n - 1))) % n; this.was[id] = pick;
    return this.bank(ctx, id).play(ctx, dst, when, id, { gain: gain * (LEVEL[id] ?? 1), rate, pick }) ? when + list[pick].duration / rate * 1.08 : 0;   // (each is played a little faster or slower)
  }
  // round and round into dst until its source is stopped; null: there is none. The caller sets how loud (LEVEL is in it already)
  loop(ctx, dst, id) { return this.has(id) ? this.bank(ctx, id).play(ctx, dst, ctx.currentTime, id, { gain: LEVEL[id] ?? 1, loop: true }) : null; }
}
// The voices on the radio (radio.js says when they are heard): a pack beside the others, fetched last. Decoded, all of them
// would take some 25 MB, so they are kept as they came and each is decoded when it is about to be heard; the last few stay
const KEPT = 6, VOICE_RATE = 24000;
export class Voices {
  constructor(dir = '/assets/sounds/radio/') { this.dir = dir; this.sounds = {}; this.bytes = new Map(); this.kept = new Map(); this.was = {}; this.ready = false; }
  async load() {
    if (this.asked) return; this.asked = true; try { const r = await fetch(`${this.dir}manifest.json`); if (!r.ok) return; const { sounds, formats } = await r.json(); this.formats = formats; const names = Object.values(sounds).flatMap((s) => s.files), next = async () => { for (let n; (n = names.shift());) this.bytes.set(n, await this.fetch(n, 0)); }; await Promise.all([next(), next(), next()]); this.sounds = sounds; this.ready = this.bytes.size > 0; } catch (e) { console.warn('no voices on the radio:', e?.message || e); }
  }
  async fetch(name, k) { try { const r = await fetch(`${this.dir}${name}.${this.formats[k]}`); return r.ok ? await r.arrayBuffer() : null; } catch { return null; } }
  // how many wordings there are of it
  has(id) { return this.sounds[id]?.files.length || 0; }
  pick(id) { const n = this.has(id); let k = Math.floor(Math.random() * n); if (n > 1 && k === this.was[id]) k = (k + 1) % n; this.was[id] = k; return k; }
  // one of them, ready to be played, or null
  async buffer(id, k = this.pick(id)) {
    const name = this.sounds[id]?.files[k]; if (!name) return null; let b = this.kept.get(name); this.kept.delete(name); const read = (x) => new OfflineAudioContext(1, 1, VOICE_RATE).decodeAudioData(x.slice(0)).catch(() => null);
    for (let f = 0; !b && f < this.formats.length; f++) { const x = f ? await this.fetch(name, f) : this.bytes.get(name); b = x && await read(x); if (b && f) this.bytes.set(name, x); }   // (a browser without Ogg)
    if (!b) return null; this.kept.set(name, b); if (this.kept.size > KEPT) this.kept.delete(this.kept.keys().next().value); return b;
  }
}
