import { standing } from './ranks.js';

// Stable medal identifiers match the Gridline artwork. Only completed career counters count.
const goals = [
  ['unstoppable', 'First Tour', 'Finish a match', 'matches', 1],
  ['mvp', 'Winning Ways', 'Win 10 matches', 'wins', 10],
  ['runner', 'Flag Bearer', 'Capture 25 objectives', 'captures', 25],
  ['teamplayer', 'Wingman', 'Earn 50 assists', 'assists', 50],
  ['lifesaver', 'Second Wind', 'Revive 25 teammates', 'revives', 25],
  ['medic', 'Field Hospital', 'Restore 2,500 HP', 'healed', 2500],
  ['mechanic', 'Motor Pool', 'Repair 2,000 vehicle HP', 'repaired', 2000],
  ['supplier', 'Supply Line', 'Resupply teammates 50 times', 'supplies', 50],
  ['spotter', 'Overwatch', 'Earn 25 spot assists', 'spots', 25],
  ['buster', 'Armour Breaker', 'Destroy 10 vehicles', 'vehicles', 10],
  ['headhunter', 'Dead Centre', 'Earn 50 headshot kills', 'heads', 50],
  ['marksman', 'Far Horizon', 'Earn 20 kills at 150 m or more', 'long', 20],
  ['rampage', 'Helmet Collector', 'Shoot off 25 helmets', 'helmets', 25],
  ['demolition', 'Reconstruction', 'Repair 100 building pieces', 'pieces', 100],
  ['triple', 'Front Line', 'Earn 100 kills', 'kills', 100]
];

export function career(profile) {
  const { matches = 0, wins = 0, totals = {} } = profile;
  const counters = { ...totals, matches, wins };
  const goalsNow = goals.map(([id, name, description, stat, target]) => {
    const value = Math.min(target, counters[stat] || 0);
    return { id, name, description, target, value, earned: value === target };
  });
  const earned = goalsNow.filter(g => g.earned).map(g => g.id);
  return { goals: goalsNow, earned, ...standing({ score: totals.score, wins, medals: earned.length }) };
}
