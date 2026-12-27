import { teamwork } from '../shared/awards.js';
// Gridline f28df3a server/game.js checkMedals, adapted for repeat counts
// and per-life conditions. Reports carry totals so reconnects need no replay.
import { ribbons } from '../shared/awards.js';
const rules = new Map();
for (const rule of ribbons) {
  if (!rules.has(rule.key)) rules.set(rule.key, []);
  rules.get(rule.key).push(rule);
}
export function award(p, key, n = 1) {
  if (!p?.stats || p.target) return;
  const matches = rules.get(key);
  if (!matches) return;
  const a = p.awards ||= { progress: {}, earned: {}, supplied: new Set() };
  const total = a.progress[key] = (a.progress[key] || 0) + n;
  for (const rule of matches) if (total >= rule.step) a.earned[rule.id] = Math.floor(total / rule.step);
}
export function activity(p, key, n) {
  award(p, key, n);
  if (!['kills', 'captures', 'support', 'revives'].includes(key)) return;
  const life = p.lifeWork ||= {};
  life[key] = (life[key] || 0) + n;
  if (key === 'revives' && !life.guardian && life.revives >= 3) { life.guardian = true; award(p, 'guardian'); }
  if (life.kills && life.captures && life.support && !life.combined) {
    life.combined = true;
    award(p, 'combined');
  }
}
export function supply(p, recipient) {
  const seen = p.awards?.supplied;
  if (!seen) return;
  seen.add(recipient.key || recipient.id);
  if (seen.size >= 5) { seen.clear(); award(p, 'quartermaster'); }
}
export function finish(players) {
  const ranked = [...players].filter((p) => p.team && !p.target && p.stats)
    .sort((a,b) => b.score - a.score || a.id - b.id);
  if (ranked[0]?.score) award(ranked[0], 'mvp');
  const squads = new Map();
  let best, high = 0;
  for (const p of ranked) {
    const work = teamwork(p.stats);
    if (work > high) { best = p; high = work; }
    if (!Number.isInteger(p.squad)) continue;
    const id = p.team * 8 + p.squad;
    if (!squads.has(id)) squads.set(id, { id, score: 0, members: [] });
    const squad = squads.get(id);
    squad.score += p.score;
    squad.members.push(p);
  }
  if (best) award(best, 'teamPlayer');
  const top = [...squads.values()].sort((a,b) => b.score - a.score || a.id - b.id)[0];
  if (top?.score) for (const p of top.members) award(p, 'bestSquad');
}
