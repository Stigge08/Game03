// Squads: four soldiers who go together. Who is in which, who leads and where it is going is the server's
// (server/squads.js); each player is told of their own squad only, in their own part of the snapshot.
export const SQUAD = 4;
// how a mate is doing, and so whether one can drop in on them: at READY beside them, at SEAT into the car they ride in
export const MATE = { READY: 0, DEAD: 1, DOWN: 2, AIR: 3, RIDING: 4, FIRE: 5, NEAR: 6, SEAT: 7, WRECK: 8 };   // RIDING: no seat is free; FIRE: hurt or shot at just now, or the car; NEAR: an enemy close by; WRECK: the car burns or lies on its side
export const canJoin = (state) => state === MATE.READY || state === MATE.SEAT;
// why not, for the screen where one chooses; and what they are doing, for the list
export const NOT = { [MATE.DEAD]: 'Dead', [MATE.DOWN]: 'Down', [MATE.AIR]: 'In the air', [MATE.RIDING]: 'No free seat', [MATE.FIRE]: 'Under fire', [MATE.NEAR]: 'Enemy near', [MATE.WRECK]: 'The car is burning or on its side' };
// why one can't drop in on this mate of the squad as told, or ''
export function whyNot(squad, id) { const m = squad?.mates.find((q) => q.id === id); return !m ? 'No longer in the squad' : NOT[m.state] || (squad.wait ? `Wait ${squad.wait} s` : ''); }
// The place chosen beforehand for someone about to drop in: the mate farthest from any enemy, else the place of ours nearest
// to `from`. squad: as told; others: everyone as drawn; places: drops() in battle.js. { mate, x, z }, one of `places` or null
export function firstChoice(squad, others, team, places, from) {
  let best = null, most = -1; if (squad && !squad.wait) for (const m of squad.mates) { const o = canJoin(m.state) && others.find((q) => q.id === m.id); if (!o) continue; let d = 1e4; for (const e of others) if (e.team && e.team !== team && !e.dead && e.air !== 1) d = Math.min(d, Math.hypot(e.x - o.x, e.z - o.z)); if (d > most) { most = d; best = { mate: m.id, x: o.x, z: o.z }; } } if (best) return best;
  for (const p of places) if (!best || Math.hypot(p.x - from.x, p.z - from.z) < Math.hypot(best.x - from.x, best.z - from.z)) best = p; return best;
}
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
