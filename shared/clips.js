// Every clip of animations.male_operator 1.15.0, in a fixed order: a clip's number (its index + 1) is its action id on
// the wire. Durations come from the GLB, the rest from its manifest; test/clips.test.js checks this table against both,
// so a new asset version that changes something fails a test instead of drifting.
//   dur     seconds                        loop    repeats until something ends it
//   upper   plays on the upper body: the legs keep walking
//   soft    moving ends it                 slot    the weapon it needs in hand (1 medium, 2 light, 3 heavy, 4 the tool, 10 a charge)
//   travel  metres forward over the clip   turn    degrees added to the heading when it ends
//   ref     m/s the clip was made for      entry   where it starts, metres before the obstacle (or first step)
//   add     additive hit reaction          marks   { marker: seconds }
//   rate    played so many times as fast as it was made (its marks and dur are the clip's own)
//   car     plays in the driver's seat or at his door, in the car's own space (car.js, soldier.js)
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
  { name: 'draw_heavy', dur: 2.03, upper: true, slot: 3, marks: { attach_hand_r: 0.36, attach_hand_l: 1, attach_hand: 1.2 } },
  { name: 'stow_heavy', dur: 2.03, upper: true, slot: 3, marks: { attach_hand_l: 0.85, attach_hand_r: 1.05, attach_stow: 1.69 } },
  { name: 'grenade_throw', dur: 2.1, upper: true, marks: { grenade_spawn: 0.333, grenade_pin: 0.76, grenade_release: 1.22 } },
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
  { name: 'stairs_up', dur: 1.2, loop: true, soft: true, ref: 0.467, entry: 0.26 },
  { name: 'stairs_down', dur: 1.1, loop: true, soft: true, ref: 0.509, entry: 0.22 },
  { name: 'crouch_idle', dur: 3, loop: true, soft: true },
  { name: 'stand_to_crouch', dur: 0.5, soft: true },
  { name: 'crouch_to_stand', dur: 0.53, soft: true },
  { name: 'crouch_walk', dur: 1.13, loop: true, soft: true, ref: 0.838 },
  { name: 'downed_recover', dur: 1.6, marks: { downed_elbow: 1.15 } },
  { name: 'downed_wave', dur: 2.4, loop: true },
  { name: 'sprint', dur: 0.63, loop: true, soft: true, ref: 5.1995 },
  { name: 'walk_back', dur: 1.13, loop: true, soft: true, ref: 0.9706 },
  { name: 'run_back', dur: 0.67, loop: true, soft: true, ref: 2.5005 },
  { name: 'walk_strafe_l', dur: 0.6, loop: true, soft: true, ref: 0.9333 },
  { name: 'walk_strafe_r', dur: 0.6, loop: true, soft: true, ref: 0.9333 },
  { name: 'run_strafe_l', dur: 0.5, loop: true, soft: true, ref: 2.4 },
  { name: 'run_strafe_r', dur: 0.5, loop: true, soft: true, ref: 2.4 },
  { name: 'ready_light', dur: 3, loop: true, upper: true, slot: 2 },
  { name: 'vehicle_enter_driver', dur: 4.6, car: true, marks: { foot_l_step: 1.9, gear_stow: 2.2, door_latch: 3.76 } },
  { name: 'vehicle_drive', dur: 4, loop: true, car: true },
  { name: 'vehicle_exit_driver', dur: 3.47, car: true, marks: { gear_unstow: 1.74 } },
  { name: 'revive_other_enter', dur: 0.9, marks: { knee_down: 0.6, hands_on: 0.87 } },
  { name: 'revive_other_loop', dur: 2.4, loop: true },
  { name: 'revive_other_exit', dur: 1.1, marks: { hands_off: 0.08 } },
  { name: 'prone_idle', dur: 4, loop: true, soft: true },
  { name: 'aim_prone_medium', dur: 3, loop: true, soft: true },
  { name: 'prone_crawl', dur: 1, loop: true, soft: true, ref: 0.5, marks: { elbow_r_down: 0, elbow_l_down: 0.5 } },
  { name: 'crouch_to_prone', dur: 1.4, marks: { hand_l_down: 0.4, prone_down: 1.06 } },
  { name: 'prone_to_crouch', dur: 1.33, marks: { hand_l_down: 0.24, foot_l_down: 1.05 } },
  { name: 'reload_prone_medium', dur: 2.7, slot: 1, marks: { mag_out: 0.5, mag_in: 2.05 } },
  { name: 'downed_get_up', dur: 2.4, rate: 1.4, marks: { hand_l_down: 0.36, knee_down: 1.2, foot_l_down: 1.98, foot_r_down: 2.14 } },
  { name: 'fire_heavy', dur: 0.9, upper: true, slot: 3 },
  { name: 'reload_heavy', dur: 4.7, upper: true, slot: 3, marks: { attach_hand_l: 0.58, breech_open: 1.02, rocket_take: 1.66, rocket_in: 2.42, rocket_home: 2.98, breech_shut: 3.42, attach_grip: 3.8 } },
  { name: 'fire_pump', dur: 1, upper: true, slot: 3, marks: { pump_back: 0.5, pump_forward: 0.7 } },
  { name: 'reload_shell_start', dur: 0.67, upper: true, slot: 3 },
  { name: 'reload_shell_load', dur: 0.9, upper: true, slot: 3, marks: { round_take: 0, round_in: 0.46 } },
  { name: 'reload_shell_end', dur: 1.17, upper: true, slot: 3, marks: { pump_back: 0.56, pump_forward: 0.76 } },
  { name: 'prone_idle_heavy', dur: 4, loop: true, soft: true },
  { name: 'aim_prone_heavy', dur: 3, loop: true, soft: true },
  { name: 'prone_crawl_heavy', dur: 1, loop: true, soft: true, ref: 0.5, marks: { elbow_r_down: 0, elbow_l_down: 0.5 } },
  { name: 'crouch_to_prone_heavy', dur: 1.4, marks: { hand_l_down: 0.4, prone_down: 1.06 } },
  { name: 'prone_to_crouch_heavy', dur: 1.33, marks: { hand_l_down: 0.24, foot_l_down: 1.05 } },
  { name: 'fire_prone_heavy', dur: 0.77, slot: 3 },
  { name: 'reload_prone_heavy', dur: 4.8, slot: 3, marks: { attach_hand_l: 0.46, breech_open: 1.02, rocket_take: 1.74, rocket_in: 2.52, rocket_home: 3.08, breech_shut: 3.52, attach_grip: 4.2 } },
  { name: 'fire_prone_pump', dur: 0.97, slot: 3, marks: { pump_back: 0.5, pump_forward: 0.7 } },
  { name: 'reload_prone_shell_start', dur: 0.73, slot: 3 },
  { name: 'reload_prone_shell_load', dur: 1.13, slot: 3, marks: { round_take: 0, round_in: 0.6 } },
  { name: 'reload_prone_shell_end', dur: 1.27, slot: 3, marks: { pump_back: 0.62, pump_forward: 0.82 } },
  { name: 'prone_idle_light', dur: 4, loop: true, soft: true },
  { name: 'aim_prone_light', dur: 3, loop: true, soft: true },
  { name: 'prone_crawl_light', dur: 1, loop: true, soft: true, ref: 0.5, marks: { elbow_r_down: 0, elbow_l_down: 0.5 } },
  { name: 'crouch_to_prone_light', dur: 1.4, marks: { hand_l_down: 0.4, prone_down: 1.06 } },
  { name: 'prone_to_crouch_light', dur: 1.33, marks: { hand_l_down: 0.24, foot_l_down: 1.05 } },
  { name: 'reload_prone_light', dur: 2.1, slot: 2, marks: { mag_out: 0.4, mag_in: 1.65 } },
  { name: 'fire_prone_light', dur: 0.43, slot: 2 },   // (never played: the game makes the pistol's kick itself)
  { name: 'draw_prone_light', dur: 1.5, slot: 2, marks: { attach_hand: 0.6 } },
  { name: 'stow_prone_light', dur: 1.5, slot: 2, marks: { attach_stow: 0.9 } },
  { name: 'ready_repair', dur: 4, loop: true, upper: true, slot: 4 },
  { name: 'aim_repair', dur: 4, loop: true, upper: true, slot: 4 },
  { name: 'use_repair', dur: 3, loop: true, upper: true, slot: 4 },
  { name: 'ready_detonator', dur: 4, loop: true, upper: true, slot: 4 },
  { name: 'press_detonator', dur: 1.8, rate: 2.5, upper: true, slot: 4, marks: { detonate: 0.733 } },
  { name: 'ready_charge', dur: 4, loop: true, upper: true, slot: 10 },
  { name: 'aim_charge', dur: 4, loop: true, upper: true, slot: 10 },
  { name: 'stick_charge_wall', dur: 2.33, rate: 2.2, upper: true, slot: 10, marks: { charge_stick: 0.733 } },
  { name: 'stick_charge_ground', dur: 2.6, rate: 2.2, upper: true, slot: 10, marks: { charge_stick: 0.933 } },   // (made on the legs of crouch_idle: he crouches for it, sim.js)
  // (made: no clip of the workbench's yet. `as`: played as that one; without it the pose is made in code, render/soldier.js)
  { name: 'smoke_throw', made: true, as: 'grenade_throw', dur: 2.1, upper: true, marks: { grenade_spawn: 0.333, grenade_pin: 0.76, grenade_release: 1.22 } },
  // lying down: the gun goes to his left hand and back. Smoke is thrown alike
  { name: 'grenade_throw_prone', dur: 2.8, marks: { attach_hand_l: 0.3, grenade_spawn: 0.7, grenade_pin: 1.1, grenade_release: 1.7, attach_grip: 2.4 } },
  { name: 'smoke_throw_prone', made: true, as: 'grenade_throw_prone', dur: 2.8, marks: { attach_hand_l: 0.3, grenade_spawn: 0.7, grenade_pin: 1.1, grenade_release: 1.7, attach_grip: 2.4 } },
  // a pack, with the left hand; what the right one holds stays there
  { name: 'throw_pack_medium', dur: 1.8, rate: 2, upper: true, marks: { pack_take: 0.5, pack_release: 1.067 } },
  { name: 'throw_pack_prone', dur: 2, rate: 2, marks: { pack_take: 0.667, pack_release: 1.233 } },
  // what hangs on his left thigh (breach pack, proximity bomb, repair tool): the left hand takes it and gives it to the right one, and back.
  // These two stand for all of them on the wire; which one is played goes by what he has and whether he crouches (`thighClip`)
  { name: 'draw_breach', dur: 1.7, upper: true, slot: 10, marks: { attach_hand_l: 0.5, attach_hand: 1.2 } },
  { name: 'stow_breach', dur: 1.7, upper: true, slot: 10, marks: { attach_hand_l: 0.5, attach_stow: 1.2 } },
  // in and out by a window (windows.js); the blows end in the pose the first one starts in
  { name: 'vault_window', dur: 2.4, rate: 1.35, travel: 2.24, ref: 1.4, entry: 0.9, marks: { hand_l_down: 0.54 } },
  { name: 'vault_window_run', dur: 0.97, rate: 1.15, travel: 3.383, ref: 3.5, entry: 1.42, marks: { window_break: 0.267 } },
  { name: 'break_window', dur: 1.67, rate: 1.3, marks: { window_break: 0.467, window_clear: 0.933 } },
];
export const ID = Object.fromEntries(CLIPS.map((c, i) => [c.name, i + 1]));
export const throws = (id) => id !== 0 && (id === ID.grenade_throw || id === ID.smoke_throw || id === ID.grenade_throw_prone || id === ID.smoke_throw_prone);   // (a grenade or a smoke grenade)
export const smokes = (id) => id === ID.smoke_throw || id === ID.smoke_throw_prone;
export const tosses = (id) => id !== 0 && (id === ID.throw_pack_medium || id === ID.throw_pack_prone);   // (a pack)
// Clips that only the picture knows: played in place of another, with the pistol in his hand or crouched. The match runs by the
// other one, whose length and markers they share (test/clips.test.js), so they need no number on the wire
export const SEEN = { throw_pack_light: 'throw_pack_medium', throw_pack_crouch_medium: 'throw_pack_medium', throw_pack_crouch_light: 'throw_pack_medium', throw_pack_prone_light: 'throw_pack_prone', grenade_throw_prone_light: 'grenade_throw_prone',
  ...Object.fromEntries(['draw', 'stow'].flatMap((w) => ['crouch_breach', 'bomb', 'crouch_bomb', 'repair', 'crouch_repair'].map((n) => [`${w}_${n}`, `${w}_breach`]))) };
export const THIGH_DRAW = ID.draw_breach, THIGH_STOW = ID.stow_breach, fromThigh = (id) => id !== 0 && (id === THIGH_DRAW || id === THIGH_STOW);
// what: 'breach', 'bomb' or 'repair'
export const thighClip = (id, what, crouch) => `${id === THIGH_DRAW ? 'draw' : 'stow'}_${crouch ? 'crouch_' : ''}${what}`;
// Shot down, sitting, with the pistol: played by the picture alone, going by what everyone is told anyway (weapon, aim, shots; `sidearm`
// in soldier.js). How long they last counts in the match too (`lastStand` in sim.js). rate: played that many times as fast
export const DOWNED = {
  draw_downed_light: { dur: 1.5, rate: 1.25, marks: { attach_hand: 0.66 } }, stow_downed_light: { dur: 1.5, marks: { attach_stow: 0.84 } }, reload_downed_light: { dur: 2.366667, marks: { mag_out: 0.4, mag_in: 1.65 } },
  aim_downed_light: { dur: 3, loop: true }, aim_downed_light_up: { dur: 3, loop: true }, aim_downed_light_down: { dur: 3, loop: true }, aim_downed_light_l: { dur: 3, loop: true }, aim_downed_light_r: { dur: 3, loop: true }, fire_downed_light: { dur: 0.5, add: true },
};
export const clipOf = (id) => CLIPS[id - 1] || null;
// What the hands can hold, by number: 0 nothing, 1 medium (rifle), 2 light (pistol), 3 heavy (launcher), 4 the tool, 5 the binoculars.
// A 0 below is a clip that doesn't exist yet: that slot changes hands at once or can't be aimed.
export const DRAW = [0, ID.draw_medium, ID.draw_light, ID.draw_heavy, 0, 0];
export const STOW = [0, ID.stow_medium, ID.stow_light, ID.stow_heavy, 0, 0];
// Reloading: how each kind begins, on his feet and lying down (a gun's `loads` in weapons.js; 0: only on his feet). Shells go in one
// by one: AFTER says which clip follows which, and a round is in at ROUND_IN of the middle one (sim.js)
export const RELOADS = { magazine: [ID.reload_medium, ID.reload_prone_medium], pistol: [ID.reload_light, ID.reload_prone_light], rocket: [ID.reload_heavy, ID.reload_prone_heavy], shells: [ID.reload_shell_start, ID.reload_prone_shell_start] };
export const AFTER = { [ID.reload_shell_start]: ID.reload_shell_load, [ID.reload_shell_load]: ID.reload_shell_end, [ID.reload_prone_shell_start]: ID.reload_prone_shell_load, [ID.reload_prone_shell_load]: ID.reload_prone_shell_end };
const SHELLS = new Set([...Object.keys(AFTER), ...Object.values(AFTER)].map(Number)), ALL = new Set([...Object.values(RELOADS).flat(), ...SHELLS].filter(Boolean));
export const reloads = (id) => ALL.has(id), shells = (id) => SHELLS.has(id);
// when what he loads is in the gun, in the clip's own seconds (undefined: not in this clip)
export const loadedAt = (c) => c.marks?.mag_in ?? c.marks?.rocket_home ?? c.marks?.round_in;
// Lying down only the pistol has clips for coming out and going away; the long guns slide to and from his back (soldier.js)
export const LOW_DRAW = ID.draw_prone_light, LOW_STOW = ID.stow_prone_light;
// Putting a charge in its place, and the press of the detonator: it counts at the clip's own mark
export const sticks = (id) => id !== 0 && (id === ID.stick_charge_wall || id === ID.stick_charge_ground), counts = (id) => { const c = CLIPS[id - 1], m = c?.marks?.charge_stick ?? c?.marks?.detonate; return m === undefined ? 0 : Math.round(m / c.rate * 60); };
export const CARRY = [0, ID.ready_medium, ID.ready_light, ID.aim_heavy, 0, 0];   // in hand, but not aimed
export const AIM = [0, ID.aim_medium, ID.aim_light, ID.aim_heavy, 0, 0];
// Down the rope from the transport helicopter: only the picture knows these too, and picks them by how far down he is (soldier.js, `tied`)
export const ROPED = 'rappel_hook rappel_slide rappel_land rappel_stop rappel_hang rappel_aim'.split(' ');
// Falling, under the parachute and landing with it, and letting go of the rope: the picture's own as well (soldier.js, `jumps`)
export const JUMPED = 'skydive_idle skydive_dive parachute_open parachute_idle parachute_turn_l parachute_turn_r parachute_flare parachute_land rappel_let_go'.split(' ');
// On the grappling hook (grapple.js): also the picture's alone
export const HOOKED = 'draw_grapple grapple_start grapple_climb grapple_hang grapple_side_l grapple_side_r grapple_aim_r grapple_aim_ahead grapple_aim_half_l grapple_aim_l grapple_aim_up grapple_aim_down grapple_pistol_draw grapple_pistol_stow grapple_pistol_reload grapple_window grapple_roof'.split(' ');
// and swimming (shared/swim.js, render/swimmer.js)
export const SWUM = 'swim_enter swim_idle swim_slow swim_fast swim_shot swim_exit swim_climb dive_down dive_idle dive_swim dive_up'.split(' ');
// In the workbench's file already, but not used yet: each gets its line in CLIPS with the job that needs it
export const LATER = 'stow_grapple rappel_shot stow_prone_medium draw_prone_medium ready_prone_charge stick_prone_charge_wall stick_prone_charge_ground ready_prone_repair aim_prone_repair use_prone_repair ready_prone_detonator press_prone_detonator raise_prone_binoculars look_prone_binoculars lower_prone_binoculars draw_prone_breach stow_prone_breach draw_prone_bomb stow_prone_bomb draw_prone_repair stow_prone_repair'.split(' ');
