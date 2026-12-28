// Fixed order on the wire. Only nonzero counters travel, outside movement snapshots.
export const labels = {
  kills: 'Kills', deaths: 'Deaths', assists: 'Assists', objective: 'Objective points', support: 'Support points',
  captures: 'Captures', attacks: 'Attack kills', defences: 'Defence kills', revives: 'Revives', healed: 'HP restored',
  supplies: 'Resupplies', repaired: 'Vehicle HP repaired', pieces: 'Building pieces repaired', vehicles: 'Vehicles destroyed',
  spots: 'Spot assists', long: 'Kills at 150 m+', strikes: 'Fire support kills', sentries: 'Sentry kills', equipment: 'Equipment destroyed',
  vehicleAssists: 'Vehicle assists', score: 'Score', damage: 'Damage dealt', heads: 'Headshot kills', helmets: 'Helmets shot off'
};
const fields = Object.keys(labels);
export function writeStats(w, players, leaders) {
  w.u8(players.length);
  for (const p of players) {
    const rows = Object.entries(p.stats);
    const earned = Object.entries(p.awards?.earned || {});
    w.u8(p.id).u8(+!!p.bot).u8(p.squad ?? 255).u8(earned.length);
    for (const [id, n] of earned) w.u8(+id).u16(n);
    const unlocks = p.unlocks || [];
    w.u8(unlocks.length);
    for (const index of unlocks) w.u8(index);
    w.u8(rows.length);
    for (const [kit, row] of rows) {
      let mask = 0;
      fields.forEach((key, i) => { if (row[key]) mask |= 1 << i; });
      w.u8(+kit).u32(mask);
      for (const key of fields) if (row[key]) w.u16(row[key]);
    }
  }
  for (const leader of leaders) w.u8(leader?.id || 0);
  return w;
}
export function readStats(r) {
  const players = new Map();
  for (let n = r.u8(); n; n--) {
    const id = r.u8(), bot = !!r.u8(), squad = r.u8(), stats = {}, total = {}, earned = {};
    for (let k = r.u8(); k; k--) earned[r.u8()] = r.u16();
    const unlocks = Array.from({ length:r.u8() }, () => r.u8());
    for (let k = r.u8(); k; k--) {
      const row = stats[r.u8()] = {}, mask = r.u32();
      fields.forEach((key, i) => {
        if (mask & (1 << i)) total[key] = (total[key] || 0) + (row[key] = r.u16());
      });
    }
    players.set(id, { bot, squad, stats, total, earned, unlocks });
  }
  return { players, leaders: Array.from({ length: 5 }, () => r.u8()) };
}

// Approximate one full unit of role work per capture, revive, 100 HP, etc.
// Combat alone never qualifies. Weights affect the class gallery only.
const weights = [[40,35,25], [65,20,15], [60,20,20], [60,15,25], [65,20,15]];
export const duties = [
  { captures: 1, attacks: 1, defences: 1, equipment: 1 },
  { revives: 1, healed: .01 },
  { supplies: .25, vehicles: 2, defences: .5 },
  { spots: 1, long: 1, strikes: 1 },
  { repaired: .01, pieces: .2, vehicles: 2, sentries: .5 }
];
export function classScore(kit, row) {
  if (!row) return 0;
  const [role, objective, combat] = weights[kit];
  const work = Object.entries(duties[kit]).reduce((sum, [key, rate]) => sum + (row[key] || 0) * rate, 0);
  if (work < .5) return 0;
  // Objective and combat bonuses together cannot outweigh doing the job.
  const objectives = ((row.captures || 0) + ((row.attacks || 0) + (row.defences || 0)) / 2) * objective;
  const fighting = ((row.kills || 0) + (row.assists || 0) / 2) * combat;
  return Math.round(work * role + Math.min(work * role * .75, objectives + fighting));
}
