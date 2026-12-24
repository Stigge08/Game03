// Squads: four soldiers who go together. Who is in which, who leads and where it is going is the server's
// (server/squads.js); each player is told of their own squad only, in their own part of the snapshot.
export const SQUAD = 4;
// how a mate is doing, and so whether one can drop in on them (only at READY)
export const MATE = { READY: 0, DEAD: 1, DOWN: 2, AIR: 3, RIDING: 4, FIRE: 5, NEAR: 6 };   // FIRE: hurt or shot at just now; NEAR: an enemy close by
// how long after a change of squad he can neither change again nor drop in beside a mate, s: so that nobody goes through the squads for the nearest way to the front
export const SETTLE = 15;
// { no: 1 to 8, lead: the leader's id (0: only bots), flag: where to, or -1, picked: the leader chose it, mates: [{ id, hp, state }], wait: seconds left of SETTLE,
//   open: squads on a side, side: everyone on ours: [{ id, squad: 0 to 7, bot, lead }] } or null
export function writeSquad(w, q) { w.u8(q ? q.no : 0); if (!q) return w; w.u8(q.lead).u8(q.flag + 1 | (q.picked ? 128 : 0)).u8(q.mates.length); for (const m of q.mates) w.u8(m.id).u8(m.hp).u8(m.state); w.u8(q.wait).u8(q.open).u8(q.side.length); for (const m of q.side) w.u8(m.id).u8(m.squad | (m.bot ? 8 : 0) | (m.lead ? 16 : 0)); return w; }
export function readSquad(r) { const no = r.u8(); if (!no) return null; const q = { no, lead: r.u8(), flag: 0, picked: false, mates: [] }, f = r.u8(); q.flag = (f & 127) - 1; q.picked = f > 127; for (let n = r.u8(); n > 0; n--) q.mates.push({ id: r.u8(), hp: r.u8(), state: r.u8() }); q.wait = r.u8(); q.open = r.u8(); q.side = []; for (let n = r.u8(); n > 0; n--) { const id = r.u8(), k = r.u8(); q.side.push({ id, squad: k & 7, bot: !!(k & 8), lead: !!(k & 16) }); } return q; }
// how many people are in a squad: a bot's place is free to them
export const taken = (q, squad) => q.side.filter((m) => m.squad === squad && !m.bot).length;
// how good the enemy's bots are: chosen by whoever starts a match
export const LEVELS = ['Easy', 'Normal', 'Hard'];
