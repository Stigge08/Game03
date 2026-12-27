// Adapted from sittzon/gridline f28df3a shared/constants.js MEDALS.
// IDs stay in this order on the wire. Game03 pays every completed threshold.
export const ribbons = [
  ['Headhunter', '5 headshot kills', 'heads', 5],
  ['Rampage', '5 kills in one life', 'rampage'],
  ['Unstoppable', '10 kills in one life', 'unstoppable'],
  ['Triple Kill', '3 kills within 4 seconds', 'triple'],
  ['Marksman', 'A kill from 150 m or more', 'long'],
  ['Tank Buster', 'Destroy 2 enemy vehicles', 'vehicles', 2],
  ['Lifesaver', 'Revive 5 teammates', 'revives', 5],
  ['Field Medic', 'Restore 300 teammate HP', 'healed', 300],
  ['Mechanic', 'Repair 300 vehicle HP', 'repaired', 300],
  ['Supplier', 'Resupply teammates 8 times', 'supplies', 8],
  ['Flag Runner', 'Capture 3 objectives', 'captures', 3],
  ['Spotter', 'Help down 5 spotted enemies', 'spots', 5],
  ['Hold the Line', '5 defence kills', 'defences', 5],
  ['Breakthrough', '5 attack kills', 'attacks', 5],
  ['Brothers in Arms', 'Earn 5 assists', 'assists', 5],
  ['Field Engineer', 'Restore 10 building pieces', 'pieces', 10],
  ['Automated Defence', '3 sentry kills', 'sentries', 3],
  ['Fire Mission', '3 fire support kills', 'strikes', 3],
  ['Demolition', 'Destroy 3 enemy installations', 'equipment', 3],
  ['Heavy Support', 'Assist in 2 vehicle kills', 'vehicleAssists', 2],
  ['Longshot', 'A kill from 250 m or more', 'longshot'],
  ['Front Line', '10 kills', 'kills', 10],
  ['Squad Guardian', 'Revive 3 squadmates', 'mates', 3],
  ['Guardian Angel', '3 revives in one life', 'guardian'],
  ['Steel Thunder', '5 tank kills', 'tank', 5],
  ['Death From Above', '5 helicopter kills', 'heli', 5],
  ['Air Defence', 'Destroy an enemy helicopter', 'air'],
  ['Combined Arms', 'Capture, kill and earn support points in one life', 'combined'],
  ['Quartermaster', 'Resupply 5 different teammates', 'quartermaster'],
  ['MVP', 'Top score at the end of the battle', 'mvp'],
  ['Dead Centre', 'Down an enemy with a headshot', 'heads'],
  ['Helmet Breaker', 'Shoot off an enemy helmet', 'helmets'],
  ['Best Team Player', 'Lead in support, objectives and assists combined', 'teamPlayer'],
  ['Best Squad', 'Finish in the highest-scoring squad', 'bestSquad']
].map(([name, desc, key, step = 1], id) => ({ id, name, desc, key, step }));

// Recognition only. No bonus points feed back into the match rankings.
export function teamwork(stats) {
  return Object.values(stats).reduce((sum, row) =>
    sum + (row.support || 0) + (row.objective || 0) + 50 * (row.assists || 0), 0);
}
