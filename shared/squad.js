// Squads: four soldiers who go together. Who is in which, who leads and where it is going is the server's
// (server/squads.js); each player is told of their own squad only, in their own part of the snapshot.
export const SQUAD = 4;
const CALLSIGNS = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf', 'Hotel'];
export function squadName(team, index) {
  const faction = team === 1 ? 'Iron' : team === 2 ? 'Rebel' : '';
  return [faction, CALLSIGNS[index]].filter(Boolean).join(' ') || 'Squad';
}

// how a mate is doing, and so whether one can drop in on them: at READY beside them, at SEAT into the car they ride in
export const MATE = { READY: 0, DEAD: 1, DOWN: 2, AIR: 3, RIDING: 4, FIRE: 5, NEAR: 6, SEAT: 7, WRECK: 8, HELD: 9 };   // RIDING: no seat is free; FIRE: hurt or shot at just now, or the car; NEAR: an enemy close by; WRECK: the car burns or lies on its side; HELD: a defender in the base that is fought for (Breakthrough), where they only begin
export const canJoin = (state) => state === MATE.READY || state === MATE.SEAT;
// why not, for the screen where one chooses; and what they are doing, for the list
export const NOT = { [MATE.DEAD]: 'Dead', [MATE.DOWN]: 'Down', [MATE.AIR]: 'In the air', [MATE.RIDING]: 'No free seat', [MATE.FIRE]: 'Under fire', [MATE.NEAR]: 'Enemy near', [MATE.WRECK]: 'The car is burning or on its side', [MATE.HELD]: 'In the base: nobody can join there' };
// why one can't drop in on this mate of the squad as told, or ''
export function whyNot(squad, id) { const m = squad?.mates.find((q) => q.id === id); return !m ? 'No longer in the squad' : squad.first ? 'You start at the base' : NOT[m.state] || (squad.wait ? `Wait ${squad.wait} s` : ''); }
// The place chosen beforehand for someone about to drop in: the mate farthest from any enemy, else the place of ours nearest
// to `from`. squad: as told; others: everyone as drawn; places: drops() in battle.js. { mate, x, z }, one of `places` or null
export function firstChoice(squad, others, team, places, from) {
  let best = null, most = -1; if (squad && !squad.wait && !squad.first) for (const m of squad.mates) { const o = canJoin(m.state) && others.find((q) => q.id === m.id); if (!o) continue; let d = 1e4; for (const e of others) if (e.team && e.team !== team && !e.dead && e.air !== 1) d = Math.min(d, Math.hypot(e.x - o.x, e.z - o.z)); if (d > most) { most = d; best = { mate: m.id, x: o.x, z: o.z }; } } if (best) return best;
  for (const p of places) if (!best || Math.hypot(p.x - from.x, p.z - from.z) < Math.hypot(best.x - from.x, best.z - from.z)) best = p; return best;
}
// What is said in a squad: one table. POINT is what a player asks for with a flag; the server makes an order of it from the
// leader and a suggestion from anyone else, to attack or defend by whose the flag is. The rest are what the squad hears.
// text ({flag}: its letter); sound: a line in RADIO (public/js/sound.js); mark: a class round the flag's letter, or a sign beside who said it;
// lasts: s the mark stays; wait: s before the same person may say one of its kind (turn) again; loud: in the middle of the screen; ask: a player may ask for it by its number
export const SAY = { POINT: 0, ATTACK: 1, DEFEND: 2, TRY_ATTACK: 3, TRY_DEFEND: 4, YES: 5, NO: 6, WAIT: 7,
  CONTEXT: 8, LIGHT: 9, SPOT: 10, MEDIC: 11, AMMO: 12, RIDE: 13, SPOTTED: 14, MISS: 15, HELP: 16, BUSY: 17, AUTO: 18, OFF: 19, BROKEN: 20 };
export const FIELD_MESSAGES = {
  [SAY.MEDIC]: 'I need some healing!', [SAY.AMMO]: 'Get me some ammo!', [SAY.RIDE]: 'I need a ride!',
  [SAY.SPOTTED]: 'Enemy spotted on the minimap', [SAY.MISS]: 'No enemy in sight',
  [SAY.HELP]: 'Aim at a medic, support soldier, friendly car or flag', [SAY.BUSY]: 'Teammate unavailable',
  [SAY.AUTO]: 'Flashlight automatic · On after sunset', [SAY.OFF]: 'Lights out, go stealth!', [SAY.BROKEN]: 'Flashlight destroyed · Replaced on respawn',
};
export const SAYS = {
  [SAY.ATTACK]: { turn: 'order', text: 'Attack {flag}', sound: 'order', voice: 'attack', mark: 'goal', wait: 0.5, loud: true },
  [SAY.DEFEND]: { turn: 'order', text: 'Defend {flag}', sound: 'order', voice: 'defend', mark: 'goal', wait: 0.5, loud: true },
  [SAY.TRY_ATTACK]: { turn: 'idea', text: 'Let’s attack {flag}', sound: 'idea', voice: 'try_attack', mark: 'idea', lasts: 15, wait: 10 },
  [SAY.TRY_DEFEND]: { turn: 'idea', text: 'Let’s defend {flag}', sound: 'idea', voice: 'try_defend', mark: 'idea', lasts: 15, wait: 10 },
  [SAY.YES]: { turn: 'reply', text: 'Confirm', sound: 'yes', voice: 'yes', mark: '✓', lasts: 4, wait: 2, ask: true },
  [SAY.NO]: { turn: 'reply', text: 'Negative', sound: 'no', voice: 'no', mark: '✕', lasts: 4, wait: 2, ask: true },
};
// how long after a change of squad he can neither change again nor drop in beside a mate, s: so that nobody goes through the squads for the nearest way to the front
export const SETTLE = 15;
// { no: 1 to 8, lead: the leader's id (0: only bots), flag: where to, or -1, picked: the leader chose it, defend: it is ours, ideas: a bit for each flag suggested, mates: [{ id, hp, state }], wait: seconds left of SETTLE, first: a defender's first drop of a round of Breakthrough, for which there is only the base that is attacked,
//   open: squads on a side, side: everyone on ours: [{ id, squad: 0 to 7, bot, lead }] } or null
export function writeSquad(w, q) { w.u8(q ? q.no : 0); if (!q) return w; w.u8(q.lead).u8(q.flag + 1 | (q.picked ? 128 : 0) | (q.defend ? 64 : 0)).u16(q.ideas || 0).u8(q.mates.length); for (const m of q.mates) w.u8(m.id).u8(m.hp).u8(m.state); w.u8(q.wait | (q.first ? 128 : 0)).u8(q.open).u8(q.side.length); for (const m of q.side) w.u8(m.id).u8(m.squad | (m.bot ? 8 : 0) | (m.lead ? 16 : 0)); return w; }
export function readSquad(r) { const no = r.u8(); if (!no) return null; const q = { no, lead: r.u8(), flag: 0, picked: false, defend: false, ideas: 0, mates: [] }, f = r.u8(); q.flag = (f & 63) - 1; q.picked = f > 127; q.defend = !!(f & 64); q.ideas = r.u16(); for (let n = r.u8(); n > 0; n--) q.mates.push({ id: r.u8(), hp: r.u8(), state: r.u8() }); q.wait = r.u8(); q.first = q.wait > 127; q.wait &= 127; q.open = r.u8(); q.side = []; for (let n = r.u8(); n > 0; n--) { const id = r.u8(), k = r.u8(); q.side.push({ id, squad: k & 7, bot: !!(k & 8), lead: !!(k & 16) }); } return q; }
// how many people are in a squad: a bot's place is free to them
export const taken = (q, squad) => q.side.filter((m) => m.squad === squad && !m.bot).length;
// Changing side, from the map one drops in on. What the server answers (server/squads.js, `cross`), with one or two numbers; AGAIN: s before he may change once more
export const SIDE = { DONE: 0, WAIT: 1, FIGHT: 2, OVER: 3, FULL: 4, UNEVEN: 5 }, AGAIN = 60;
export function whyNoSide(why, a, b, name) {
  if (why === SIDE.UNEVEN) return `Without bots the sides are kept even, and that would make it ${a} against ${b}.`;
  if (why === SIDE.WAIT) return `You just changed side. You can change again in ${a} s.`;
  return { [SIDE.FIGHT]: 'You can’t change side in the middle of a fight.', [SIDE.OVER]: 'The battle is over. Change side in the next one.', [SIDE.FULL]: `${name}: every place is taken.` }[why] || '';
}
// how good the enemy's bots are: chosen by whoever starts a match
export const LEVELS = ['Easy', 'Normal', 'Hard'];
