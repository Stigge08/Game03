// The animation test course: the fixtures of the Game Asset Workbench's traversal testbed, same places and sizes (the
// clips are authored against them), minus the ladder and rope, which have no clips yet. Local frame: metres, the lanes
// run along +Z, y 0 is the pad. `DRAWN` is what you see, `SOLID` what you walk on and bump into: a flight of stairs is
// drawn as steps but walked as the line through the middle of its treads, which is how the stair clips move.
const RISE = 0.175, GOING = 0.28;
const LANE = { drops: -7.5, slopes: -4.5, steps: -1.5, vaults: 1.5, low: 4.5 };
const TOP = 0.529, DOWN = 1.974;   // the slopes' top: 3 m at 10 degrees, down again at 15
export const PAD = { x0: -10, x1: 9, z0: -8, z1: 19 };
export const STAIRS = { rise: RISE, going: GOING, perCycle: 2 };

export const DRAWN = [], SOLID = [];
// a box: x, z its near edge's middle, width, depth, top, bottom
const box = (name, x, z, w, d, h, y0 = 0, extra = {}) => { DRAWN.push({ name, x, z, w, d, h0: h, h1: h, y0 }); SOLID.push({ name, x0: x - w / 2, x1: x + w / 2, z0: z, z1: z + d, h0: h, h1: h, y0, ...extra }); };
const ramp = (name, x, z, w, d, h0, h1) => { DRAWN.push({ name, x, z, w, d, h0, h1, y0: 0 }); SOLID.push({ name, x0: x - w / 2, x1: x + w / 2, z0: z, z1: z + d, h0, h1, y0: 0 }); };
// n steps from `base`, up (dir 1) or down (dir -1) along +Z. std: the standard stair the clips fit
function flight(name, x, z, w, n, rise, going, base, dir, std) {
  for (let i = 0; i < (dir > 0 ? n : n - 1); i++) DRAWN.push({ name: `${name}_${i + 1}`, x, z: z + i * going, w, d: going, h0: base + dir * rise * (i + 1), h1: base + dir * rise * (i + 1), y0: 0 });
  // z is the first riser (or nosing); the line meets the floors half a tread before each end
  SOLID.push({ name, x0: x - w / 2, x1: x + w / 2, z0: z - going / 2, z1: z + (n - 0.5) * going, h0: base, h1: base + dir * n * rise, y0: 0, ...(std ? { stairs: dir, n, up0: dir > 0 ? z : z + (n - 1) * going, dn0: dir > 0 ? z + (n - 1) * going : z } : {}) });
}
flight('shallow_step', LANE.drops, 2, 1.6, 3, 0.1, 0.4, 0, 1);
box('step_landing', LANE.drops, 3, 1.6, 1, 0.3);
flight('stair_steep', LANE.drops, 4, 1.6, 5, 0.18, 0.28, 0.3, 1);
box('stair_top', LANE.drops, 5.26, 1.6, 1.74, 1.2);
box('drop_0.25', LANE.drops, 7, 1.6, 1, 0.95);
box('drop_0.45', LANE.drops, 8, 1.6, 1, 0.5);
ramp('slope_up_10deg', LANE.slopes, 2, 1.8, 3, 0, TOP);
box('slope_top', LANE.slopes, 5, 1.8, 2, TOP);
ramp('slope_down_15deg', LANE.slopes, 7, 1.8, DOWN, TOP, 0);
[0.03, 0.05, 0.02, 0.06, 0.04, 0.03, 0.05, 0.02, 0.04, 0.06, 0.03, 0.05].forEach((h, i) => box(`uneven_${i + 1}`, LANE.slopes - 0.6 + (i % 3) * 0.6, 10 + Math.floor(i / 3) * 0.75, 0.5, 0.6, h));
flight('stair_up', LANE.steps, 2, 1.6, 6, RISE, GOING, 0, 1, true);
box('stair_landing', LANE.steps, 2 + 5.5 * GOING, 1.6, 1.5 + 0.5 * GOING, 6 * RISE); SOLID.at(-1).z1 -= GOING / 2;   // (walked on only to where the line down begins)
flight('stair_down', LANE.steps, 2 + 6 * GOING + 1.5, 1.6, 6, RISE, GOING, 6 * RISE, -1, true);
box('vault_low', LANE.vaults, 2, 2, 0.25, 0.5, 0, { vault: 'low' });
box('vault_medium', LANE.vaults, 5, 2, 0.3, 1, 0, { vault: 'medium' });
box('vault_high', LANE.vaults, 8, 2, 0.3, 1.3);
box('mantle_ledge', LANE.vaults, 11, 2, 0.6, 1.5);
box('narrow_ledge', LANE.low, 8, 0.2, 4, 0.3);
box('clearance_1.60', LANE.low, 13, 2, 0.08, 1.68, 1.6);
box('clearance_1.35', LANE.low, 14.5, 2, 0.08, 1.43, 1.35);

export const LABELS = [
  ['Steps and drops', LANE.drops, 1.2], ['Slopes and uneven ground', LANE.slopes, 1.2], ['Stairs', LANE.steps, 1.2],
  ['Vaults (Space)', LANE.vaults, 1.2], ['Crouch under (C)', LANE.low, 12.2],
];
export const topAt = (f, z) => f.h0 + (f.h1 - f.h0) * Math.min(1, Math.max(0, (z - f.z0) / (f.z1 - f.z0)));
