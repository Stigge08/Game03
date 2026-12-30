// The five classes, and all that makes one differ from another: to tune a class, change a number here and nothing else.
// A soldier's class is `kit`, its number in this table (3 bits on the wire, so there is room for more). It is chosen before dropping in and holds until the
// next time (server/game.js). Everyone also has the pistol and grenades (weapons.js).
//   gun      what is in slot 1; what the numbers mean is told in weapons.js. id: its place in GUNS
//     take     which recording is heard (sound.js), rate: how high it is played, loud: how loud
//     cross    the shape of its crosshair (style.css)
//     scope    aiming with it (public/js/scope.js). zoom: degrees seen, one or more steps to choose between; through: he looks through
//              the glass, otherwise over his shoulder from dist metres behind; lift: how quickly it comes up; reticle: what is
//              drawn in the middle; look: how fast the view turns, 1 as the zoom gives; sway: degrees his hands are off; breath: seconds he can hold it
//     reload   how fast it is reloaded (1: as the clip was made)       pace    how fast he goes with it in his hands
//     steady   what is left of its spread crouched and lying down      warms   how much one shot heats it
//   helps    seconds it takes to help someone up (HELPS for those who have none)
//   calls    has the binoculars, and may call in fire
//   helmet   wears one: the first hit in the head only knocks it off (server/combat.js)
//   launcher what is in slot 3: its number in GUNS (weapons.js), 0: none
//   tool     what is in slot 4: its number in PACKS (packs.js; 3: the repair tool, repair.js; 4: the detonator, charges.js), 0: nothing yet
//   gadget   what V, or the cross down on a gamepad, puts down or takes in hand: its number in GADGETS below, 0: nothing yet
//   nades, smokes, rockets   carried (smokes: smoke grenades, two at most: there are two places for them on the body); rockets: rounds for the launcher, besides what is loaded
//   bot      how bots fight with it: from: metres, how far off they open fire; close: nearer than this they take the pistol; hold: ticks in a burst;
//            low: how often they crouch; sees: how much farther they see; shakes: how much of the usual shaking of their hands is left;
//            watches: how readily they look for a place to watch a flag from (server/lookouts.js); posted, rests: there and at a window, how far off they shoot (m) and how much of the shaking is left
export const CLASSES = [{
  name: 'Assault', gunName: 'Rifle', text: 'Good at every distance. A grenade launcher, and breach packs that stick to vehicles and walls, with a detonator', launcher: 9, tool: 4, gadget: 2, nades: 3, smokes: 1, rockets: 3, calls: false, helmet: true, bot: { from: [44, 70], hold: [14, 34], shakes: 0.93 },
  gun: { id: 1, name: 'Rifle', every: 5, mag: 30, spare: 210, speed: 820, drag: 0.0009, damage: [27, 17], near: 60, far: 250, legs: 0.85,
    aimed: 0.05, hip: 1.1, moving: 0.8, heat: 0.75, kick: [0.42, 0.24], take: 'rifle_shot', cross: 'plain', reload: 1.23,
    scope: { zoom: [40], dist: 1.5, lift: 13, reticle: 'chevron' } },
}, {
  name: 'Medic', gunName: 'Light gun', text: 'Quick on the move, strong close by. Helps up three times as fast. A medpack for those near by, and a grenade launcher', helps: 2.5, launcher: 9, tool: 1, nades: 3, smokes: 2, rockets: 3, calls: false, helmet: true, bot: { from: [34, 50], hold: [22, 48], shakes: 0.9 },
  gun: { id: 6, name: 'Light gun', every: 4, mag: 30, spare: 240, speed: 480, drag: 0.0016, damage: [24, 12], near: 30, far: 130, legs: 0.9,
    aimed: 0.12, hip: 0.75, moving: 0.35, heat: 0.7, kick: [0.26, 0.3], take: 'rifle_shot', rate: 1.32, loud: 0.8, cross: 'dot', reload: 1.25, pace: 1.06,
    scope: { zoom: [50], dist: 1.7, lift: 19, reticle: 'dot' } },
}, {
  name: 'Support', gunName: 'Machine gun', text: 'A hundred rounds. Steady lying down, slow to reload. An ammo pack, and rockets for cars', launcher: 3, tool: 2, nades: 3, smokes: 1, rockets: 5, calls: false, helmet: true, bot: { from: [50, 85], hold: [35, 80], low: 0.7 },
  gun: { id: 7, name: 'Machine gun', every: 6, mag: 100, spare: 200, speed: 820, drag: 0.0008, damage: [25, 17], near: 60, far: 300, legs: 0.9,
    aimed: 0.17, hip: 2.4, moving: 1.4, heat: 0.4, kick: [0.5, 0.36], raise: 11, warms: 14, steady: [0.5, 0.2], take: 'rifle_shot_heavy', rate: 0.92, loud: 1.1, cross: 'wide', reload: 0.52, pace: 0.9,
    scope: { zoom: [43], dist: 1.5, lift: 7.5, reticle: 'bars' } },
}, {
  name: 'Recon', gunName: 'Long rifle', text: 'One shot at a time, far away. Calls in fire. A proximity bomb that beeps before it goes off. No launcher', launcher: 0, tool: 0, gadget: 3, nades: 2, smokes: 1, rockets: 0, calls: true, helmet: false, bot: { from: [95, 140], close: 14, hold: [1, 1], low: 0.75, watches: 0.7, posted: 150, rests: 0.4, sees: 1.25, shakes: 0.64 },
  gun: { id: 8, name: 'Long rifle', once: true, every: 32, mag: 10, spare: 50, speed: 900, drag: 0.0005, damage: [62, 54], near: 120, far: 450, legs: 0.8,
    aimed: 0.012, hip: 3.4, moving: 2.6, heat: 0.25, kick: [1.9, 0.5], raise: 15, take: 'rifle_shot_loud', rate: 0.86, loud: 1.25, cross: 'thin', reload: 0.85, pace: 0.98,
    scope: { zoom: [15, 7.5], through: true, lift: 9, reticle: 'marks', look: 1.1, sway: 0.24, breath: 4 } },
}, {
  name: 'Engineer', gunName: 'Carbine', text: 'Repairs vehicles, and houses piece by piece. A sentry gun against people, and rockets for cars', launcher: 3, tool: 3, gadget: 1, nades: 2, smokes: 1, rockets: 5, calls: false, helmet: true, bot: { from: [38, 58], hold: [14, 32], shakes: 0.93 },
  gun: { id: 12, name: 'Carbine', every: 5, mag: 25, spare: 175, speed: 640, drag: 0.0013, damage: [25, 14], near: 42, far: 180, legs: 0.87,
    aimed: 0.09, hip: 0.9, moving: 0.55, heat: 0.75, kick: [0.36, 0.28], take: 'rifle_shot', rate: 1.14, loud: 0.9, cross: 'plain', reload: 1.2, pace: 1.02,
    scope: { zoom: [45], dist: 1.6, lift: 15, reticle: 'dot' } },
}];
export const GADGETS = [null, { name: 'Sentry gun' }, { name: 'Breach pack' }, { name: 'Proximity bomb' }];   // (sentry.js; 2 and 3: charges.js)
export const classOf = (s) => CLASSES[s.kit] || CLASSES[0];
// has his class anything in slot k? (5: the binoculars, strike.js; 10: a breach pack or a proximity bomb, charges.js)
// (4: only a tool he holds. Medpacks and ammo packs, 1 and 2, are thrown straight from the body)
export const carries = (s, k) => { const C = classOf(s); return k === 3 ? !!C.launcher : k === 4 ? C.tool > 2 : k === 5 ? !!C.calls : k === 10 ? C.gadget > 1 : true; }, gadgetOf = (s) => classOf(s).gadget || 0;
export const kitFrom = (n) => (CLASSES[n] ? n : 0);   // (as a browser sent it)
const HELPS = 7.5; export const helpTime = (s) => classOf(s).helps ?? HELPS;
