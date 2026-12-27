import { career } from '/shared/career.js';
import { medalSvg } from './medals.js';
import { CLASSES } from '/shared/classes.js';
import { labels } from '/shared/statistics.js';
import { collection } from './awards.js';

const recordLabels = { longest: 'Longest kill (m)', streak: 'Kill streak', ribbons: 'Ribbons in one match' };
function append(root, tag, text) {
  const element = document.createElement(tag);
  element.textContent = text;
  root.append(element);
  return element;
}
export async function showProfile(root) {
  try {
    const key = localStorage.getItem('game03.player');
    let profile = { history: [] };
    if (key) {
      root.textContent = 'Loading career…';
      const response = await fetch('/api/profile', { headers: { Authorization: 'Bearer ' + key } });
      if (!response.ok) throw new Error('Profile unavailable');
      profile = await response.json();
    }
    root.replaceChildren();
    const rank = career(profile);
    append(root, 'small', 'Level ' + rank.level + ' · ' + rank.rank);
    append(root, 'h2', rank.xp.toLocaleString() + ' XP · ' + (profile.totals?.score || 0).toLocaleString() + ' points');
    if (rank.level < 250) {
      meter(root, rank.xp - rank.from, rank.to - rank.from, 'Level progress');
      append(root, 'p', (rank.to - rank.xp).toLocaleString() + ' XP to level ' + (rank.level + 1));
    }
    append(root, 'h3', 'Achievements · ' + rank.earned.length + ' / ' + rank.goals.length);
    append(root, 'p', 'Earn XP from score, plus 200 per win and 100 per achievement. Test rounds only count in history.');
    const grid = append(root, 'div', '');
    grid.className = 'medalGrid';
    for (const goal of rank.goals) {
      const card = append(grid, 'article', '');
      card.className = goal.earned ? 'unlocked' : 'locked';
      append(card, 'span', '').innerHTML = medalSvg(goal.id, 48);
      const body = append(card, 'div', '');
      append(body, 'strong', goal.name);
      append(body, 'div', goal.description);
      meter(body, goal.value, goal.target, goal.name);
      append(body, 'small', goal.earned ? 'Unlocked' : 'Locked · ' + goal.value + ' / ' + goal.target);
    }
    if (!profile.history.length) { append(root, 'p', 'Finish a match to start your career.'); return; }
    append(root, 'h3', profile.name + ' · ' + profile.matches + ' matches · ' + profile.wins + ' wins');
    const stats = (values) => Object.entries(values).filter(([,n]) => n)
      .map(([k,n]) => (labels[k] || k) + ' ' + n.toLocaleString()).join(' · ');
    append(root, 'p', stats(profile.totals));
    append(root, 'h3', 'Career ribbons');
    root.append(Object.keys(profile.ribbons).length ? collection(profile.ribbons) : document.createTextNode('No ribbons earned yet.'));
    append(root, 'h3', 'Class statistics');
    for (const [kit, values] of Object.entries(profile.classes)) {
      if (CLASSES[kit]) append(root, 'p', CLASSES[kit].name + ' · ' + stats(values));
    }
    append(root, 'h3', 'Personal records');
    for (const [key, record] of Object.entries(profile.records)) {
      append(root, 'p', (recordLabels[key] || labels[key]) + ' · ' + record.value + ' · ' + record.map + ' · ' + new Date(record.at).toLocaleDateString());
    }
    append(root, 'h3', 'Recent matches');
    if (profile.history.some((match) => match.test)) append(root, 'p', 'Test rounds appear in history. Finish a regular match to earn career progress.');
    for (const match of profile.history) {
      const matchDetails = append(root, 'details', '');
      append(matchDetails, 'summary', [new Date(match.at).toLocaleDateString(), match.map,
        match.test ? 'Test round' : match.winner === match.team ? 'Victory' : 'Defeat', match.tickets.join('–'), match.totals.score + ' pts'].join(' · '));
      if (match.xp != null) append(matchDetails, 'p', match.xp + ' XP' + (match.promoted ? ' · Reached level ' + match.level : ''));
      for (const goal of rank.goals) if (match.unlocked?.includes(goal.id)) append(matchDetails, 'p', 'Unlocked · ' + goal.name);
      append(matchDetails, 'p', stats(match.totals));
      matchDetails.append(collection(match.ribbons));
    }
  } catch {
    root.textContent = 'Career data is temporarily unavailable.';
  }
}

function meter(root, value, max, label) {
  const bar = append(root, 'progress', '');
  bar.max = max;
  bar.value = value;
  bar.setAttribute('aria-label', label);
}
