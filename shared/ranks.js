// Reused from sittzon/gridline f28df3a, shared/ranks.js. Game03 counts lifetime achievements as medals.
export const XP = { win: 200, medal: 100, step: 500 };

// a record's (or any totals') XP: { score, wins, medals }
export const xpOf = (t) => Math.max(0, (t?.score || 0) + (t?.wins || 0) * XP.win + (t?.medals || 0) * XP.medal);
// the XP a level starts at
export const xpFor = (level) => XP.step * (Math.max(1, level) - 1) ** 2;
export const levelOf = (xp) => Math.min(250, 1 + Math.floor(Math.sqrt(Math.max(0, xp) / XP.step)));

// the ranks, each from its level on
export const RANKS = [
  [1, 'Recruit'], [2, 'Private'], [3, 'Private First Class'], [5, 'Lance Corporal'], [7, 'Corporal'], [9, 'Sergeant'],
  [12, 'Staff Sergeant'], [15, 'Sergeant First Class'], [18, 'Master Sergeant'], [21, 'Sergeant Major'],
  [25, 'Second Lieutenant'], [29, 'First Lieutenant'], [33, 'Captain'], [38, 'Major'], [44, 'Lieutenant Colonel'],
  [50, 'Colonel'], [60, 'Brigadier'], [75, 'Major General'], [90, 'Lieutenant General'], [110, 'General'],
];
export const rankOf = (level) => { let name = RANKS[0][1]; for (const [from, n] of RANKS) if (level >= from) name = n; return name; };

// where a player stands: { xp, level, rank, from, to, into } (from / to: the XP their level starts and the next one
// does; into: how far between, 0..1)
export function standing(t) {
  const xp = xpOf(t), level = levelOf(xp), from = xpFor(level), to = xpFor(level + 1);
  return { xp, level, rank: rankOf(level), from, to, into: to > from ? (xp - from) / (to - from) : 1 };
}
