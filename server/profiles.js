import { leaders } from './statistics.js';
import { serviceStats } from './service.js';
import { sectorsIn } from '../shared/battle.js';
import { ribbons } from '../shared/awards.js';
import { readdir } from 'node:fs/promises';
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
  // Adapted from sittzon/gridline f28df3a server/leaders.js: all-time rows on this server.
  // Cache public aggregates only. The file hash is never returned to a browser.
  async leaderboard(key) {
    await this.pending;
    if (!this.board) this.board = this.scan().catch(error => { this.board = null; throw error; });
    const mine = profileKey(key) && this.file(key);
    return (await this.board).map(({ file, ...row }) => ({ ...row, me: file === mine })).sort((a,b) => b.xp-a.xp || b.matches-a.matches);
  }
  async scan() {
    const rows = [];
    const files = await readdir(this.dir).catch(e => { if (e.code === 'ENOENT') return []; throw e; });
    for (const name of files.sort()) {
      if (!/^[a-f0-9]{64}\.json$/.test(name)) continue;
      const file = join(this.dir, name);
      try {
        const p = JSON.parse(await readFile(file, 'utf8'));
        if (!p.matches) continue;
        const { xp, level, rank } = career(p);
        const { score = 0, kills = 0, deaths = 0 } = p.totals;
        rows.push({ file, name:p.name, matches:p.matches, wins:p.wins, score, kills, deaths, xp, level, rank });
      } catch { this.log('[profiles] Skipped unreadable leaderboard entry'); }
    }
    return rows;
  }
  record(key, match) {
    if (!profileKey(key)) return;
    this.pending = this.pending.then(async () => {
      const profile = await this.read(key);
      if (profile.history.some((entry) => entry.id === match.id)) return;
      if (!match.test || !profile.name) profile.name = match.name;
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
        profile.trackedSince ||= match.at;
        for (const group of ['weapons', 'vehicles', 'maps']) {
          const rows = profile[group] ||= {};
          for (const [id, stats] of Object.entries(match[group] || {})) {
            if (!Object.hasOwn(rows, id)) Object.defineProperty(rows, id, { value:{}, enumerable:true });
            add(rows[id], stats);
          }
        }
        const details = profile.ribbonInfo ||= {};
        for (const [id, n] of Object.entries(match.ribbons)) {
          if (!n) continue;
          const entry = details[id] ||= { first:match.at, best:0 };
          entry.last = match.at;
          entry.best = Math.max(entry.best, n);
        }
        const after = career(profile);
        match = { ...match, unlocked: after.earned.filter(id => !before.earned.includes(id)),
          xp: after.xp - before.xp, level: after.level, promoted: after.level > before.level };
        profile.dates ||= {};
        for (const id of match.unlocked) profile.dates[id] = match.at;
      }
      const { maps, weapons, vehicles, ...summary } = match;
      profile.history.unshift(summary);
      profile.history.length = Math.min(profile.history.length, 20);
      await mkdir(this.dir, { recursive: true, mode: 0o700 });
      const file = this.file(key);
      await writeFile(file + '.tmp', JSON.stringify(profile), { mode: 0o600 });
      await rename(file + '.tmp', file);
      this.board = null;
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
  const winners = leaders([...game.players.values()].filter(p => p.team && p.stats));
  for (const [key, p] of players) {
    if (!p.played || !p.team) continue;
    const classes = structuredClone(p.stats || {});
    const { seconds, weapons, vehicles } = structuredClone(serviceStats(p, classes));
    const totals = {};
    for (const stats of Object.values(classes)) add(totals, stats);
    Object.assign(totals, { score: p.score, kills: p.kills, deaths: p.falls });
    const earned = { ...p.awards?.earned };
    const map = game.current.map.meta.name;
    Object.assign(totals, { seconds, timedScore: seconds ? p.score : 0,
      bestClass: winners.filter(q => q === p).length, mvp: earned[ribbons.findIndex(r => r.key === 'mvp')] || 0 });
    const maps = { [map]: { ...totals, matches:1, wins:Number(battle.winner === p.team) } };
    game.profiles.record(key, {
      id: battle.roundId, test: !!battle.practiceResult, at, map: game.current.map.meta.name, name: p.name,
      winner: battle.winner, team: p.team, tickets: battle.tickets.slice(1),
      ...(battle.push && { mode: 1, sectors: sectorsIn(battle), rounds: battle.push.told() }),
      totals, classes, ribbons:earned, weapons, vehicles, maps,
      records: {
        vehicles: totals.vehicles || 0, support: totals.support || 0, objective: totals.objective || 0, seconds,
        score: p.score, kills: p.kills, revives: totals.revives || 0,
        captures: totals.captures || 0, healed: totals.healed || 0,
        repaired: totals.repaired || 0, longest: p.st?.longest || 0,
        streak: p.st?.bestLife || 0, ribbons: Object.values(earned).reduce((a,b) => a+b,0)
      }
    });
  }
}
