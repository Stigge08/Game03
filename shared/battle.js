// The battle: two sides, flags to take, tickets to lose. The server decides (server/battle.js); this is what both ends know.
export const SIDES = ['', 'Iron Division', 'Rebels'], ZONE = 14, TICKETS = 250, OVER = 15;   // SIDES: their names (on the screen ours is blue and theirs red, whichever we are); ZONE: how near a flag counts (m); OVER: seconds between two battles
export const other = (team) => 3 - team, letter = (i) => 'ABCDEFGH'[i];
// on one side? Without a battle nobody is (team 0), and everyone can hurt everyone
// What is worth how much, and what the one who earned it is told (EV.POINTS)
export const POINTS = { down: 100, revive: 100, mate: 125, flag: 250, supply: 20, repair: 20, sentry: 50, gun: 150, depot: 200 };
export const WHY = { DOWN: 1, KILLED: 2, HELPED: 3, FLAG: 4, HEALED: 5, SUPPLIED: 6, REPAIRED: 7, SENTRY: 8, GUN: 9, DEPOT: 10 };   // KILLED: for good. With no points: the one he shot down before
export const friends = (a, b) => !!a && !!b && a !== b && a.team > 0 && a.team === b.team;
// An enemy base is no place for a tank or a helicopter: with a crew in it, within KEEP_OUT m of it, there are GRACE s to turn
// round; after that it is shot to pieces, LOSES of 100 each second. at: { x, z }
export const KEEP_OUT = 75, GRACE = 8, LOSES = 6;
// (a military base has guns for that: emplacement.js)
export const trespass = (bases, team, at, guns = null) => { if (guns) return false; const b = team > 0 && bases?.[other(team) - 1]; return !!b && (at.x - b.x) ** 2 + (at.z - b.z) ** 2 < KEEP_OUT * KEEP_OUT; };
export const inZone = (f, s) => (s.x - f.x) ** 2 + (s.z - f.z) ** 2 < ZONE * ZONE;
// Told with every snapshot; bytes that don't change cost next to nothing. hold: -100 all side 1's to 100 all side 2's
export function writeBattle(w, b) {
  w.u8(b ? 1 : 0); if (!b) return w; w.u8(b.winner).u8(Math.max(0, b.left)).u16(b.tickets[1]).u16(b.tickets[2]).u8(b.flags.length); for (const f of b.flags) w.pos(f.x).pos(f.z).u8(f.owner).i8(Math.round(f.hold));
  for (const q of b.bases) w.pos(q.x).pos(q.z); return w;
}
export function readBattle(r) {
  if (!r.u8()) return null; const b = { winner: r.u8(), left: r.u8(), tickets: [0, r.u16(), r.u16()], flags: [] }; for (let n = r.u8(); n > 0; n--) b.flags.push({ x: r.pos(), z: r.pos(), owner: r.u8(), hold: r.i8() });
  b.bases = [{ x: r.pos(), z: r.pos() }, { x: r.pos(), z: r.pos() }]; return b;
}
// where a side may drop in: its base, and flags that are all its own with nobody taking them
export const drops = (b, team) => [{ ...b.bases[team - 1], base: true }, ...b.flags.filter((f) => f.owner === team && Math.abs(f.hold) > 60)];
export const nearest = (list, p) => list.reduce((a, q) => ((q.x - p.x) ** 2 + (q.z - p.z) ** 2 < (a.x - p.x) ** 2 + (a.z - p.z) ** 2 ? q : a));
// Where someone who has just dropped in looks, so that he knows where to go. mate: the one he dropped in on, or null, and
// only while near him; at a flag that flag; at our base the nearest flag that isn't ours. null: nowhere in particular
export function toFace(b, team, s, mate) {
  if (mate && Math.hypot(mate.x - s.x, mate.z - s.z) < 25) return mate; const at = nearest(drops(b, team), s); if (!at.base) return at;
  const to = b.flags.filter((f) => f.owner !== team); return to.length ? nearest(to, s) : null;
}
// The way he turns for it: a little to the left of it, so that it stands clear of his own back in the view over his right shoulder
export const facing = (s, at) => { const x = at.x - s.x, z = at.z - s.z, l = Math.hypot(x, z); return Math.atan2(x, z) + Math.asin(Math.min(0.5, 0.8 / Math.max(l, 0.1))); };
