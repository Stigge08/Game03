// The battle: two sides, flags to take, tickets to lose. The server decides (server/battle.js); this is what both ends know.
export const SIDES = ['', 'Blue', 'Red'], ZONE = 14, TICKETS = 250, OVER = 15;   // ZONE: how near a flag counts (m); OVER: seconds between two battles
export const other = (team) => 3 - team, letter = (i) => 'ABCDEFGH'[i];
// on one side? Without a battle nobody is (team 0), and everyone can hurt everyone
export const friends = (a, b) => !!a && !!b && a !== b && a.team > 0 && a.team === b.team;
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
