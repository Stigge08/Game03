// What a vehicle is, said once. Each kind describes itself at the end of its own file (car.js, heli.js, tank.js, transport.js, boat.js, amphib.js) with
// `describe`, and whoever needs to know asks `kindOf(c)`, never the number in c.kind. A new vehicle is a new file with a description, a view in
// public/js/render/views.js and, if it has to be driven in its own way, what its bots do in server/crews.js. test/vehicles.test.js says what is missing
//
//   name        what people call it · sign: how the small map draws it
//   flies, floats, turret, smokes   can it fly, is it at home on water, has it a turret with the main gun in seats 0 and 1, has it smoke
//   spec        its numbers (mass, cog and how it drives) · seats · exact: what its driver is sent whole · body: what runs into things (not if it flies)
//   along       places along it, for blasts · room: how near a wall must be to matter · over: how high over its root a wall still stops it
//   bump, under how near (m, squared) somebody on foot must be to touch it, and how far up under its root he still does · bullet, shell: the same for shots
//   wide        how far a helicopter keeps from it · slot(seat): the weapon that comes with the seat · ring: the seat with the roof gun, or -1 · roof: that gun
//   board       how one gets in: 'door', 'cockpit', 'hatch', 'side', 'rail' · fill: in which order seats are given to who drops in · crew: seats bots fill
//   stand, drive, knock   put on the ground; one tick of driving; thrown by a blast
//   plates(b), closed(b)  what of it is solid, in groups that turn together; the same with its windows shut (none: as plates)
//   muzzle(c, s, n)       where a shot leaves it · breech(c): where the long barrel begins (none: it can't be in a wall)
//   tell(w, c), hear(r, c, flags)   what the others are sent of it besides place and speed · blend: what of that is smoothed between two messages
//   lasts       seconds of fuel at full power, 0: it needs none · call, aim: from how far one may ask it for a ride, and how near its middle one must look
//   hunted      how patient bots with heavy weapons are with it (server/hunters.js)
const KINDS = [], READY = [];
// say: a function, called when it is first needed, since these files read each other while they load
export function describe(kind, say) { KINDS[kind] = say; }
const ready = (k) => { if (!KINDS[k]) throw new Error(`there is no vehicle of kind ${k}`); return (READY[k] = Object.freeze({ kind: k, ...KINDS[k]() })); };
export const kindOf = (c) => READY[c.kind || 0] || ready(c.kind || 0);
export const allKinds = () => KINDS.map((say, k) => say && kindOf({ kind: k })).filter(Boolean);
