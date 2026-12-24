// How much is drawn: the player's own choice, or the computer's. What draws reads Q; the numbers in Q mean the full
// picture until somebody chooses otherwise, so a page that never does (bench, editor) draws everything.
// Nothing here may give an advantage: enemies, cars and flags are drawn as far away as ever, only simpler, and smoke
// that hides somebody gets fewer and denser puffs, never thinner ones. No DOM and no Three.js: tests run it.
export const Q = {
  sharp: 0,      // points across the picture, 1 the most; 0: by how fast the computer is (pace.js)
  grass: 1,      // how much nearer each level of the grass begins: 2 is half as far
  trees: 1,      // the same for the trees' models. The flat ones behind them stand as far away as ever
  small: 1,      // birds, insects, leaves in the wind: how many of them
  effects: 1,    // fire, smoke, splinters: how much may lie over the picture
  soldiers: 1,   // how much nearer soldiers, weapons and cars get simpler
  weather: 1,    // drops and flakes, and the war in the distance
  prints: true,  // footprints, and snow and mud that give way
  shadows: null, // [points across the shadow map, metres it reaches]; null: as the page made it
  off: {},       // parts switched off to see what they cost (PARTS); only where the server is run for testing
};
// each setting's steps, the full picture first; the three ready-made choices are the first, second and third step of each
export const SETTINGS = [
  { id: 'sharp', name: 'Sharpness', steps: [['Auto', 0], ['Full', 1], ['85%', 0.85], ['70%', 0.7]], ready: [0, 0, 0] },
  { id: 'grass', name: 'Grass', steps: [['Far', 1], ['Medium', 1.45], ['Near', 2.1]] },
  { id: 'trees', name: 'Trees in detail', steps: [['Far', 1], ['Medium', 1.4], ['Near', 2]] },
  { id: 'small', name: 'Birds, insects and leaves', steps: [['All', 1], ['Some', 0.5], ['None', 0]] },
  { id: 'shadows', name: 'Shadows', steps: [['High', [2048, 42]], ['Medium', [1024, 42]], ['Low', [1024, 26]]] },
  { id: 'effects', name: 'Fire, smoke and splinters', steps: [['High', 1], ['Medium', 0.65], ['Low', 0.4]] },
  { id: 'soldiers', name: 'Soldiers and cars', steps: [['High', 1], ['Medium', 1.5], ['Low', 2.2]] },
  { id: 'weather', name: 'Weather and distant war', steps: [['High', 1], ['Medium', 0.6], ['Low', 0.3]] },
  { id: 'prints', name: 'Footprints', steps: [['On', true], ['Off', false]], ready: [0, 0, 1] },
];
export const READY = ['High', 'Medium', 'Low'];
// what can be switched off for testing: its name in Q.off, and on the screen
export const PARTS = [['land', 'Land detail'], ['grass', 'Grass'], ['trees', 'Trees'], ['houses', 'Houses'], ['soldiers', 'Soldiers'], ['weapons', 'Weapons'], ['cars', 'Cars'], ['shadows', 'Shadows'], ['water', 'Water'], ['sky', 'Sky and clouds'], ['films', 'Explosions and smoke'], ['wildfire', 'Fire in the grass'], ['prints', 'Footprints'], ['life', 'Birds and insects'], ['weather', 'Weather and distant war'], ['sound', 'Sound']];

const step = (s, i) => (Number.isInteger(i) && i >= 0 && i < s.steps.length ? i : 0);
// choice: { ready: 'auto' | 0 | 1 | 2 | 'own', level: where automatic is, own: { id: step } }
export function readChoice(text) {
  let c = null; try { c = JSON.parse(text); } catch { /* as if nothing was chosen */ } const own = {}; for (const s of SETTINGS) own[s.id] = step(s, c?.own?.[s.id]);
  return { ready: [0, 1, 2, 'own'].includes(c?.ready) ? c.ready : 'auto', level: [0, 1, 2].includes(c?.level) ? c.level : 0, own };
}
// which step each setting is on
export const stepsOf = (c) => Object.fromEntries(SETTINGS.map((s) => [s.id, c.ready === 'own' ? c.own[s.id] : (s.ready || [0, 1, 2])[c.ready === 'auto' ? c.level : c.ready]]));
export function choose(c) { const at = stepsOf(c); for (const s of SETTINGS) Q[s.id] = s.steps[at[s.id]][1]; }

// Automatic: starts at High. When sharpness alone does not keep 60 fps, or the processor is the slow one, it goes a step
// down; after a long smooth time a step up again, and if that was too much it waits twice as long before the next try.
export class Auto {
  constructor(level = 0) { this.level = level; this.n = this.late = this.t = this.bad = this.good = 0; this.rest = 60; this.since = 1e9; this.up = false; }
  // a frame that took ms, with the picture this sharp; busy: pace knows the processor is the slow one. True: the level changed
  frame(ms, scale, busy) {
    this.n++; this.t += ms; if (ms > 19) this.late++; if (this.t < 1000) return false; const late = this.late / this.n, s = this.t / 1000; this.n = this.late = this.t = 0; this.since += s;
    if (late > 0.25 && (busy || scale < 0.82)) { this.bad += s; this.good = 0; } else { this.bad = Math.max(0, this.bad - s / 2); this.good = late < 0.05 && scale > 0.98 ? this.good + s : 0; }
    if (this.bad > 5 && this.level < 2) { if (this.up && this.since < 45) this.rest = Math.min(960, this.rest * 2); return this.to(this.level + 1, false); }
    if (this.good > this.rest && this.level > 0) return this.to(this.level - 1, true); return false;
  }
  to(l, up) { this.level = l; this.up = up; this.bad = this.good = this.since = 0; return true; }
}
