import { career } from '../shared/career.js';
// Per-browser careers. Only the match server writes results.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const profileKey = (key) => typeof key === 'string' && /^[0-9a-f]{32}$/.test(key);
const empty = () => ({ version: 1, matches: 0, wins: 0, totals: {}, classes: {}, ribbons: {}, records: {}, history: [] });
const add = (target, values) => {
  for (const [key, value] of Object.entries(values)) target[key] = (target[key] || 0) + value;
};

export class Profiles {
  constructor(dir, log) {
    this.dir = dir;
    this.log = log;
    this.pending = Promise.resolve();
  }
  file(key) {
    return join(this.dir, createHash('sha256').update(key).digest('hex') + '.json');
  }
  async read(key) {
    if (!profileKey(key)) return null;
    try {
      return JSON.parse(await readFile(this.file(key), 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return empty();
      throw error;
    }
  }
  record(key, match) {
    if (!profileKey(key)) return;
    this.pending = this.pending.then(async () => {
      const profile = await this.read(key);
      if (profile.history.some((entry) => entry.id === match.id)) return;
      profile.name = match.name;
      if (!match.test) {
        const before = career(profile);
        profile.matches++;
        if (match.team === match.winner) profile.wins++;
        add(profile.totals, match.totals);
        add(profile.ribbons, match.ribbons);
        for (const [kit, stats] of Object.entries(match.classes)) add(profile.classes[kit] ||= {}, stats);
        for (const [key, value] of Object.entries(match.records)) {
          if (value > (profile.records[key]?.value || 0)) profile.records[key] = { value, map: match.map, at: match.at };
        }
        const after = career(profile);
        match = { ...match, unlocked: after.earned.filter(id => !before.earned.includes(id)),
          xp: after.xp - before.xp, level: after.level, promoted: after.level > before.level };
      }
      profile.history.unshift(match);
      profile.history.length = Math.min(profile.history.length, 20);
      await mkdir(this.dir, { recursive: true, mode: 0o700 });
      const file = this.file(key);
      await writeFile(file + '.tmp', JSON.stringify(profile), { mode: 0o600 });
      await rename(file + '.tmp', file);
    }).catch((error) => this.log('[profiles] Could not save match: ' + error.message));
    return this.pending;
  }
}

export function recordBattle(battle) {
  const { game } = battle;
  if (!game.profiles) return;
  const at = new Date().toISOString();
  const players = new Map(battle.kept);
  for (const p of game.players.values()) if (p.key && !p.bot) players.set(p.key, p);
  for (const [key, p] of players) {
    if (!p.played || !p.team) continue;
    const classes = structuredClone(p.stats || {});
    const totals = {};
    for (const stats of Object.values(classes)) add(totals, stats);
    Object.assign(totals, { score: p.score, kills: p.kills, deaths: p.falls });
    const ribbons = { ...p.awards?.earned };
    game.profiles.record(key, {
      id: battle.roundId, test: !!battle.practiceResult, at, map: game.current.map.meta.name, name: p.name,
      winner: battle.winner, team: p.team, tickets: battle.tickets.slice(1),
      totals, classes, ribbons,
      records: {
        score: p.score, kills: p.kills, revives: totals.revives || 0,
        captures: totals.captures || 0, healed: totals.healed || 0,
        repaired: totals.repaired || 0, longest: p.st?.longest || 0,
        streak: p.st?.bestLife || 0, ribbons: Object.values(ribbons).reduce((a,b) => a+b,0)
      }
    });
  }
}
