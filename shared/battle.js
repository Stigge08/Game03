// The battle: two sides, flags to take, tickets to lose. The server decides (server/battle.js); this is what both ends know.
export const OFFER = 1, FLIGHT = 2, IMPACT = 3, CLOSED = 4;   // Last Resort phases on the wire
export const SIDES = ['', 'Iron Division', 'Rebels'], ZONE = 14, TICKETS = 250, OVER = 30;   // SIDES: their names (on the screen ours is blue and theirs red, whichever we are); ZONE: how near a flag counts (m); OVER: seconds between two battles
// The ways to play a match, chosen by whoever starts it (a number on the wire)
export const MODES = ['Conquest', 'Breakthrough'], BREAKTHROUGH = 1;
// Breakthrough. tickets: the attackers' at the start; gain: more for each sector they take (after: where their base is the first of four); opens: s before the next sector can
// be taken, so that the defenders can fall back; lands: the same for the first, until those from the plane are down; turn: s between the two rounds; late: s the last fight at a flag may go on
// without tickets
export const PUSH = { tickets: 55, gain: 25, after: 16, beach: 32, lands: 24, opens: 10, turn: 15, late: 60 };
// The flags in the order one meets them from one base to the other: so they are lettered, A first, and so Breakthrough takes them
// Explicit group numbers identify members only. Sort whole groups by depth from the attacking base.
export function flagGroups(flags, from, to) {
  const depth = f => (f.x - from.x) * (to.x - from.x) + (f.z - from.z) * (to.z - from.z);
  const groups = new Map(), manual = flags.some(f => f.group);
  const rank = f => Math.hypot(f.x - from.x, f.z - from.z) - Math.hypot(f.x - to.x, f.z - to.z);
  const ordered = [...flags].sort((a, b) => rank(a) - rank(b));
  ordered.forEach((f, i) => {
    const id = manual ? f.group || f : Math.floor((i + flags.length % 2) / 2);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(f);
  });
  const result = [...groups.values()];
  const mean = g => g.reduce((sum, f) => sum + depth(f), 0) / g.length;
  return manual ? result.sort((a, b) => mean(a) - mean(b)) : result;
}
export const inOrder = (flags, from, to) => flagGroups(flags, from, to).flat();
export function sectorsOf(flags, from, to) {
  const hq = flags.at(-1)?.hq, field = hq ? flags.slice(0, -1) : flags;
  if (field.length < 3) return null;
  const groups = flagGroups(field, from, to);
  return flags.map(f => f.hq ? 1 : groups.findIndex(g => g.includes(f)) + (hq ? 2 : 1));
}
// how many sectors there are, and the most an attack can reach (a number of 240, whatever they are)
export const sectorsIn = (b) => b.flags.reduce((n, f) => Math.max(n, f.sector || 0), 0), REACH = 240;
// The attackers' base while it isn't theirs yet: its flag, or null. Until it falls they have nowhere to drop in but the plane and a
// squad mate, its guns are the defenders', and nobody gets into the vehicles there (`shut` in car.js)
export const untaken = (b) => (b?.push?.sector === 1 && b.flags.find((f) => f.hq)) || null;
export const homeless = (b, team) => b?.push?.side === team && !!untaken(b);
// How the attackers' planes fly (planeAt in plane.js), from what both ends know: whole metres, so that they work out the same.
// b: the battle; at: the tick the round began. first: a point on its first way over, a little before the first sector; edge: on all later ones
export function waveOf(b, at) {
  const P = b.push, from = b.bases[P.side - 1], to = b.bases[other(P.side) - 1], one = b.flags.filter((f) => f.sector === 1), r = Math.round, x = r(to.x) - r(from.x), z = r(to.z) - r(from.z), l = Math.sqrt(x * x + z * z), u = x / l, v = z / l;
  const fx = one.reduce((n, f) => n + r(f.x), 0) / one.length, fz = one.reduce((n, f) => n + r(f.z), 0) / one.length, short = one[0].hq ? 0 : 45, sea = one[0].hq && Math.hypot(fx - from.x, fz - from.z) > 60;   // (sea: a ship, and `from` is only its landing place: all their planes come over the ship)
  return { at, s: -v, c: u, first: [fx - u * short, fz - v * short], edge: sea ? [fx, fz] : [r(from.x) + u * 30, r(from.z) + v * 30] };
}
// Nothing counts now: the battle is over, or the sides are about to change ends
export const idle = (b) => !!(b?.winner || b?.push?.turn);
// Who got further, by results of two rounds, and what decided it: 'reach', then 'tickets', then 'time'
export function decides(a, b) {
  const time = (q) => q.secs ?? Math.round(q.took / 60), k = a.reach !== b.reach ? 'reach' : a.tickets !== b.tickets ? 'tickets' : 'time', d = k === 'time' ? time(b) - time(a) : a[k] - b[k]; return { by: k, winner: d >= 0 ? 1 : 2 };
}
// is this flag fought for now? In Conquest all are
export const inPlay = (b, f) => !!f && (!b.push || f.sector === b.push.sector);
export const other = (team) => 3 - team, letter = (i) => 'ABCDEFGH'[i];
// what flag i is called on the screen
export const flagName = (b, i) => (b?.flags[i]?.hq ? 'HQ' : letter(i));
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
export const inZone = (f, s) => (s.x - f.x) ** 2 + (s.z - f.z) ** 2 < ZONE * ZONE && !(s.y < f.deck - 1.5 || s.y > f.deck + 2.5);   // (deck: only a flag on a ship has one, and only those on its deck count)
// Told with every snapshot; bytes that don't change cost next to nothing. hold: -100 all side 1's to 100 all side 2's
export function writeBattle(w, b) {
  w.u8(b ? (b.push ? 2 : 1) : 0);
  if (!b) return w;
  w.u8(b.winner).u8(Math.max(0, b.left)).u16(b.tickets[1]).u16(b.tickets[2]).u8(b.flags.length);
  for (const f of b.flags) w.pos(f.x).pos(f.z).u8(f.owner | (f.sector || 0) << 2 | (f.hq ? 64 : 0)).i8(Math.round(f.hold));
  for (const q of b.bases) w.pos(q.x).pos(q.z);
  const P = b.push;
  if (P) {
    w.u8(P.side).u8(P.round).u8(P.sector).u8(P.opens).u8(P.turn).u8(P.late ? 1 : 0).u32(P.began).u8(P.reach);
    for (const t of [1, 2]) {
      const q = P.results[t];
      w.u8(q?.reach ?? 255);
      if (q) w.u8(q.tickets).u16(Math.round(q.took / 60));
    }
    const a = P.resort;
    w.u8(a?.phase || 0);
    if (a) w.u32(a.at).u8(a.player?.id ?? a.recipient ?? 255);
  }
  return w;
}
export function readBattle(r) {
  const mode = r.u8();
  if (!mode) return null;
  const b = { winner: r.u8(), left: r.u8(), tickets: [0, r.u16(), r.u16()], flags: [] };
  for (let n = r.u8(); n > 0; n--) {
    const f = { x: r.pos(), z: r.pos(), owner: r.u8(), hold: r.i8() };
    if (mode === 2) { f.sector = f.owner >> 2 & 15; f.hq = !!(f.owner & 64); }
    f.owner &= 3;
    b.flags.push(f);
  }
  b.bases = [{ x: r.pos(), z: r.pos() }, { x: r.pos(), z: r.pos() }];
  if (mode === 2) {
    const far = n => n === 255 ? null : { reach: n, tickets: r.u8(), secs: r.u16() };
    b.push = { side: r.u8(), round: r.u8(), sector: r.u8(), opens: r.u8(), turn: r.u8(), late: r.u8(), began: r.u32(),
      reach: r.u8(), results: [null, far(r.u8()), far(r.u8())] };
    const phase = r.u8();
    if (phase) b.push.resort = { phase, at: r.u32(), recipient: r.u8() };
  }
  return b;
}
// where a side may drop in: its base, and flags that are all its own with nobody taking them
// In Breakthrough only where the fight is. The defenders: the flags of the sector that is fought for, a single one only as long as nobody is taking it, or it never falls;
// while that is the HQ, where nobody drops in again, the sector behind it. The attackers: the sector they took last, and nowhere until their base is taken (homeless)
// first: a defender who begins (squad.js): only the base that is attacked
const hqFought = (b) => b.flags.some((f) => f.hq && f.sector === b.push.sector);
// Breakthrough: once the attackers have taken the sector half way their cars and tank come there and no more at the base, so it stays a place to drop
// in at, however far the fight has moved on (the owner's wish). Of the sectors with flags: the second of three or four, the third of five or six;
// the base, if it is fought for, comes before them. 0: too few for that
export const parksOf = (b) => { const base = b.flags.some((f) => f.hq) ? 1 : 0, n = sectorsIn(b) - base; return n > 1 ? base + Math.ceil(n / 2) : 0; };
export const parksAt = (b, team, f) => { const half = b.push?.side === team ? parksOf(b) : 0; return half > 0 && b.push.sector > half && f.sector === half; };
export function drops(b, team, first = false) {
  const P = b.push; if (first && P) return b.flags.filter((f) => f.hq); const here = P && (P.side === team ? P.sector - 1 : P.sector + (hqFought(b) ? 1 : 0)), alone = P && P.side !== team && b.flags.filter((f) => f.sector === here).length === 1;
  const forward = b.flags.filter(f => !f.hq && f.owner === team && Math.abs(f.hold) > (alone ? 99 : 60)
    && (!P || f.sector === here || parksAt(b, team, f)));
  if (homeless(b, team) || (P?.resort?.phase === IMPACT && P.side === team && forward.length)) return forward;
  return [{ ...b.bases[team - 1], base: true }, ...forward];
}
// For the map to drop in on: why the defenders of Breakthrough can't drop in at flag f of theirs now, in a few words, or ''
export function shutWhy(b, team, f, first = false) {
  const P = b?.push; if (!P || P.side === team || !f.sector || f.owner !== team || drops(b, team, first).includes(f)) return ''; if (f.sector <= P.sector) return 'Under attack'; if (f.sector === P.sector + 1 && hqFought(b)) return first ? 'Next life' : '';
  const names = b.flags.map((q, i) => (q.sector === f.sector - 1 ? flagName(b, i) : '')).filter(Boolean); return `When ${names.join(' + ')} ${names.length > 1 ? 'fall' : 'falls'}`;
}
export const nearest = (list, p) => list.reduce((a, q) => (!a || (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < (a.x - p.x) ** 2 + (a.z - p.z) ** 2 ? q : a), null);
// Where someone who has just dropped in looks, so that he knows where to go. mate: the one he dropped in on, or null, and
// only while near him; at a flag that flag; at our base the nearest flag that isn't ours. null: nowhere in particular
export function toFace(b, team, s, mate) {
  if (mate && Math.hypot(mate.x - s.x, mate.z - s.z) < 25) return mate; const at = nearest(drops(b, team), s); if (at && !at.base && inPlay(b, at)) return at; if (b.push) return nearest(b.flags.filter((f) => inPlay(b, f)), s);
  const to = b.flags.filter((f) => f.owner !== team); return to.length ? nearest(to, s) : null;
}
// The way he turns for it: a little to the left of it, so that it stands clear of his own back in the view over his right shoulder
export const facing = (s, at) => { const x = at.x - s.x, z = at.z - s.z, l = Math.hypot(x, z); return Math.atan2(x, z) + Math.asin(Math.min(0.5, 0.8 / Math.max(l, 0.1))); };
