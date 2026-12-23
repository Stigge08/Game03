// Calling in fire: a soldier looks through the binoculars, picks a spot, and marks it with a flare. The flare's colour
// says who answers and with what. The server drops the shells (server/strikes.js); this is what both ends know.
import { GRAVITY, meet, shoulder } from './bullets.js';
import { BOOM } from './blast.js';

export const RECON = 5, SEES = 650, RAISED = 40, LOWERED = 80;   // the slot; how far a spot can be; ticks until the flare leaves, and until the hands are free
// shells: how many, blast: what each is (blast.js); wide: metres round the spot (long: along the way it flies in);
// after: seconds from the flare's landing to the first; every: seconds between them; wait: seconds until the next call;
// steep: how they come down, 0 flat to 1 straight; colour: the flare's
export const CALLS = [null,
  { name: 'Tank', text: '3 light shells', blast: BOOM.light, shells: 3, wide: 4, long: 0, after: 2.5, every: 1.3, wait: 40, steep: 0.12, colour: [0.15, 1, 0.25] },
  { name: 'Artillery', text: '10 light shells', blast: BOOM.light, shells: 10, wide: 20, long: 0, after: 5, every: 0.65, wait: 60, steep: 0.85, colour: [1, 0.72, 0.1] },
  { name: 'Heavy artillery', text: '5 heavy shells', blast: BOOM.heavy, shells: 5, wide: 17, long: 0, after: 7, every: 1.6, wait: 90, steep: 0.9, colour: [1, 0.12, 0.08] },
  { name: 'Plane', text: '6 heavy bombs in a line', blast: BOOM.heavy, shells: 6, wide: 3, long: 34, after: 7, every: 0.22, wait: 120, steep: 0.6, colour: [0.3, 0.45, 1] },
];
// what he looks at, or null: only sky, or too far
export function spotted(map, s) { const [x, y, z] = shoulder(s), c = Math.cos(s.aimPitch) * SEES; return meet(map, x, y, z, x + Math.sin(s.aimYaw) * c, y + Math.sin(s.aimPitch) * SEES, z + Math.cos(s.aimYaw) * c); }
// the flare, from the hand to the spot in a high arc: lasts so many seconds
export const lastsOf = (x, z, tx, tz) => Math.min(5, 1.3 + Math.hypot(tx - x, tz - z) / 130);
export function flareOf(s) { const x = s.x + Math.sin(s.aimYaw) * 0.5, y = s.y + 1.95, z = s.z + Math.cos(s.aimYaw) * 0.5; return { flare: true, call: s.call, x, y, z, tx: s.ex, ty: s.ey, tz: s.ez, lasts: lastsOf(x, z, s.ex, s.ez) }; }
export function flareAt(f, t) { const T = f.lasts, k = Math.min(1, t / T), up = 0.5 * GRAVITY * T * T * k * (1 - k); return [f.x + (f.tx - f.x) * k, f.y + (f.ty - f.y) * k + up, f.z + (f.tz - f.z) * k]; }
