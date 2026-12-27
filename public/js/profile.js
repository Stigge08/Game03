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
    if (!key) { root.textContent = 'Play a match to start your career.'; return; }
    root.textContent = 'Loading career…';
    const response = await fetch('/api/profile', { headers: { Authorization: 'Bearer ' + key } });
    if (!response.ok) throw new Error('Profile unavailable');
    const profile = await response.json();
    root.replaceChildren();
    if (!profile.history.length) { root.textContent = 'Finish a match to start your career.'; return; }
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
      append(matchDetails, 'p', stats(match.totals));
      matchDetails.append(collection(match.ribbons));
    }
  } catch {
    root.textContent = 'Career data is temporarily unavailable.';
  }
}
