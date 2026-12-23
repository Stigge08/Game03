// Every clip of animations.male_operator 1.0.0, in a fixed order: a clip's number (its index + 1) is its action id on
// the wire. Durations come from the GLB, the rest from its manifest; test/clips.test.js checks this table against both,
// so a new asset version that changes something fails a test instead of drifting.
//   dur     seconds                        loop    repeats until something ends it
//   upper   plays on the upper body: the legs keep walking
//   soft    moving ends it                 slot    the weapon it needs in hand (1 medium, 2 light, 3 heavy)
//   travel  metres forward over the clip   turn    degrees added to the heading when it ends
//   ref     m/s the clip was made for      entry   where it starts, metres before the obstacle (or first step)
//   add     additive hit reaction          marks   { marker: seconds }
export const CLIPS = [
  { name: 'idle', dur: 6.67, loop: true, soft: true },
  { name: 'walk', dur: 1.07, loop: true, soft: true, ref: 1.4062 },
  { name: 'run', dur: 0.73, loop: true, soft: true, ref: 3.4773 },
  { name: 'ready_medium', dur: 3, loop: true, upper: true, slot: 1 },
  { name: 'aim_medium', dur: 3, loop: true, upper: true, slot: 1 },
  { name: 'draw_medium', dur: 1.5, upper: true, slot: 1, marks: { attach_hand: 0.55 } },
  { name: 'stow_medium', dur: 1.5, upper: true, slot: 1, marks: { attach_stow: 0.95 } },
  { name: 'reload_medium', dur: 2.7, upper: true, slot: 1, marks: { mag_out: 0.5, mag_in: 2.05 } },
  { name: 'aim_light', dur: 3, loop: true, upper: true, slot: 2 },
  { name: 'draw_light', dur: 1.3, upper: true, slot: 2, marks: { attach_hand: 0.45 } },
  { name: 'stow_light', dur: 1.3, upper: true, slot: 2, marks: { attach_stow: 0.85 } },
  { name: 'reload_light', dur: 2.1, upper: true, slot: 2, marks: { mag_out: 0.4, mag_in: 1.65 } },
  { name: 'aim_heavy', dur: 3, loop: true, upper: true, slot: 3 },
  { name: 'draw_heavy', dur: 2.03, upper: true, slot: 3, marks: { attach_hand_l: 0.36, attach_hand: 0.82 } },
  { name: 'stow_heavy', dur: 2.03, upper: true, slot: 3, marks: { attach_hand_l: 1.23, attach_stow: 1.69 } },
  { name: 'grenade_throw', dur: 2.1, upper: true, marks: { grenade_spawn: 0.45, grenade_pin: 0.76, grenade_release: 1.22 } },
  { name: 'turn_l_90', dur: 1.1, soft: true, turn: 90 },
  { name: 'turn_r_90', dur: 1.1, soft: true, turn: -90 },
  { name: 'jump_start', dur: 0.5, marks: { takeoff: 0.4 } },
  { name: 'fall', dur: 0.8, loop: true, soft: true },
  { name: 'land', dur: 0.7, soft: true },
  { name: 'downed', dur: 1.7, hold: true, marks: { downed_ground: 1.25 } },
  { name: 'hit_head', dur: 0.53, add: true },
  { name: 'hit_torso', dur: 0.53, add: true },
  { name: 'hit_arm_l', dur: 0.53, add: true },
  { name: 'hit_arm_r', dur: 0.53, add: true },
  { name: 'vault_low', dur: 2, travel: 2.8, ref: 1.4, entry: 1.1 },
  { name: 'vault_low_run', dur: 1, travel: 3.5, ref: 3.5, entry: 1.5 },
  { name: 'vault_medium', dur: 0.97, travel: 3.383, ref: 3.5, entry: 1.42 },
  { name: 'stairs_up', dur: 1.2, loop: true, soft: true, ref: 0.467, entry: 0.258 },
  { name: 'stairs_down', dur: 1.1, loop: true, soft: true, ref: 0.509, entry: 0.218 },
  { name: 'crouch_idle', dur: 3, loop: true, soft: true },
  { name: 'stand_to_crouch', dur: 0.5, soft: true },
  { name: 'crouch_to_stand', dur: 0.53, soft: true },
  { name: 'crouch_walk', dur: 1.13, loop: true, soft: true, ref: 0.838 },
  { name: 'downed_recover', dur: 1.6 },
  { name: 'downed_wave', dur: 2.4, loop: true },
];
export const ID = Object.fromEntries(CLIPS.map((c, i) => [c.name, i + 1]));
export const clipOf = (id) => CLIPS[id - 1] || null;
// What the hands can hold, by number: 0 nothing, 1 medium (rifle), 2 light (pistol), 3 heavy (launcher), 4 the tool, 5 the binoculars.
// A 0 below is a clip that doesn't exist yet: that slot changes hands at once, can't be aimed or isn't reloaded.
export const DRAW = [0, ID.draw_medium, ID.draw_light, ID.draw_heavy, 0, 0];
export const STOW = [0, ID.stow_medium, ID.stow_light, ID.stow_heavy, 0, 0];
export const RELOAD = [0, ID.reload_medium, ID.reload_light, 0, 0, 0];
export const AIM = [0, ID.aim_medium, ID.aim_light, ID.aim_heavy, 0, 0];
