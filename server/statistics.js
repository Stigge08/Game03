import { achievements } from '../shared/career.js';
import { track } from './service.js';
import { activity, award } from './awards.js';
import { Writer } from '../fieldkit/wire/codec.js';
import { S } from '../shared/protocol.js';
import { WHY, idle, inZone } from '../shared/battle.js';
import { TICK_RATE } from '../shared/sim.js';
import { classScore, duties, writeStats } from '../shared/statistics.js';

export function count(p, key, amount = 1, kit = p.s.kit) {
  if (!p.stats || p.target) return;
  const row = p.stats[kit] ||= {};
  row[key] = (row[key] || 0) + amount;
  activity(p, key, amount);
}

export function points(p, why, amount, kit) {
  count(p, 'score', amount, kit);
  if (why === WHY.FLAG) {
    count(p, 'captures', 1, kit);
    count(p, 'objective', amount, kit);
  } else if ([WHY.HELPED, WHY.HEALED, WHY.SUPPLIED, WHY.REPAIRED].includes(why)) {
    count(p, 'support', amount, kit);
    if (why === WHY.HELPED) count(p, 'revives', 1, kit);
  } else if ([WHY.SENTRY, WHY.GUN, WHY.DEPOT].includes(why)) count(p, 'equipment', 1, kit);
}

// Adapted from sittzon/gridline f28df3a server/game.js (damage, wreck and
// kill) and shared/constants.js BONUS. Keep object identity across id reuse.
// Only one assist per teammate even if a spot and damage both qualify.
const BONUS = { assistMin: 20, assistWindow: 10, vehAssistMin: 0.15, vehAssistWindow: 20 };
export function damage(victim, attacker, amount, tick, kit, vehicle = false) {
  const window = (vehicle ? BONUS.vehAssistWindow : BONUS.assistWindow) * TICK_RATE;
  const h = (victim.contributors ||= new Map()), was = h.get(attacker.id);
  h.set(attacker.id, { d: (was?.by === attacker && tick - was.t <= window ? was.d : 0) + amount, t: tick, by: attacker, kit });
}
export function contribute(game, victim, by, amount, until, kit = by.s.kit) {
  if (!victim.stats || !by.stats || victim === by || victim.team === by.team || idle(game.battle)) return;
  if (amount > 0) {
    count(by, 'damage', amount, kit);
    damage(victim, by, amount, game.tick, kit);
  } else if (until) victim.spotter = { by, until, kit };
}
export function assists(game, victim, attacker, vehicle = false) {
  const spot = victim.spotter;
  const spotter = spot?.until > game.tick && spot.by.team === attacker.team && game.players.get(spot.by.id) === spot.by ? spot.by : null;
  if (spotter && spotter !== attacker) {
    count(spotter, 'spots', 1, spot.kit);
    count(spotter, 'assists', 1, spot.kit);
  }
  const min = vehicle ? BONUS.vehAssistMin * 100 : BONUS.assistMin;
  const window = (vehicle ? BONUS.vehAssistWindow : BONUS.assistWindow) * TICK_RATE;
  for (const [id, h] of victim.contributors || []) {
    const q = id !== attacker.id && game.players.get(id);
    if (!q || q !== h.by || q === spotter || q.team !== attacker.team || h.d < min || game.tick - h.t > window) continue;
    count(q, vehicle ? 'vehicleAssists' : 'assists', 1, h.kit);
  }
  victim.contributors = victim.spotter = null;
}

export function down(battle, victim, by, source = {}) {
  const { game } = battle, kit = source.kit ?? by.s.kit;
  count(by, 'kills', 1, kit);
  if (source.service && source.service.round === by.service) {
    track(by, 'weapons', source.service.gun, 'kills');
    track(by, 'vehicles', source.service.vehicle, 'kills');
    if (source.head) track(by, 'weapons', source.service.gun, 'heads');
  }
  const flag = battle.places?.find((f) => inZone(f, victim.s));
  if (flag) count(by, battle.flags[battle.places.indexOf(flag)].owner === by.team ? 'defences' : 'attacks', 1, kit);
  if (source.distance >= 150) count(by, 'long', 1, kit);
  if (source.head) count(by, 'heads', 1, kit);
  if (source.sentry) count(by, 'sentries', 1, kit);
  if (source.strike) count(by, 'strikes', 1, kit);
  assists(game, victim, by);
  // Gridline's kill streak and four-second burst counters, shared across kits.
  const st = by.st ||= { bestLife: 0, life: 0, bestBurst: 0, burst: [], longest: 0 };
  const now = game.tick / TICK_RATE;
  st.bestLife = Math.max(st.bestLife, ++st.life);
  st.burst = st.burst.filter((t) => now - t <= 4); st.burst.push(now); st.bestBurst = Math.max(st.bestBurst, st.burst.length);
  if (st.life % 5 === 0) award(by, 'rampage');
  if (st.life % 10 === 0) award(by, 'unstoppable');
  st.triple = (st.triple || []).filter((t) => now - t <= 4);
  st.triple.push(now);
  if (st.triple.length >= 3) { award(by, 'triple'); st.triple = []; }
  if (source.distance >= 250) award(by, 'longshot');
  const vehicle = by.s.ride && game.current.map.cars?.[by.s.ride - 1];
  if (vehicle && !source.sentry && !source.strike) {
    if (vehicle.kind === 2) award(by, 'tank');
    if (vehicle.kind === 1 || vehicle.kind === 3) award(by, 'heli');
  }
  st.longest = Math.max(st.longest, Math.round(source.distance || 0));
}

export function leaders(players) {
  return duties.map((_, kit) => {
    let best, high = 0;
    for (const p of players) {
      const value = classScore(kit, p.stats[kit]);
      if (!value || p.target) continue;
      if (!best || (!!best.bot !== !!p.bot ? !p.bot : value > high || (value === high && p.id < best.id))) {
        best = p;
        high = value;
      }
    }
    return best;
  });
}

// Read once per enlistment, after the previous round has been saved. A second
// clean (map change or restart) invalidates any outstanding read.
export function prepareCareer(battle, p) {
  p.unlocks = [];
  p.remaining = null;
  const db = battle.game.profiles;
  if (!db || !p.key || p.bot || p.target) return;
  const token = p.unlocks;
  return db.pending.then(() => db.read(p.key)).then(profile => {
    if (!profile || token !== p.unlocks) return;
    const before = { ...profile.totals, matches:profile.matches, wins:profile.wins };
    p.remaining = achievements.map(({ stat, target }) => target - (before[stat] || 0));
  }).catch(error => battle.game.log?.('[profiles] Live progress unavailable: ' + error.message));
}

// Only newly crossed thresholds go on the wire. Lifetime totals stay private.
// A testing shortcut can discard provisional progress before the final report.
export function roundUnlocks(battle, p) {
  if (!p.remaining || !p.played || battle.practiceResult) return [];
  const totals = {};
  for (const row of Object.values(p.stats)) {
    for (const [stat, n] of Object.entries(row)) totals[stat] = (totals[stat] || 0) + n;
  }
  totals.kills = p.kills;
  totals.matches = Number(!!battle.winner);
  totals.wins = Number(!!battle.winner && battle.winner === p.team);
  const indices = [];
  for (let i=0; i<p.remaining.length; i++) {
    if (p.remaining[i] > 0 && totals[achievements[i].stat] >= p.remaining[i]) indices.push(i);
  }
  return indices;
}

// Share one reliable report across connections, only when changed or newly connected.
export function report(battle) {
  const players = [...battle.game.players.values()].filter((p) => p.team && !p.target && p.stats);
  if (!players.some((p) => p.conn)) return;
  for (const p of players) if (p.remaining) p.unlocks = roundUnlocks(battle, p);
  const data = writeStats(new Writer().u8(S.STATS), players, leaders(players)).bytes();
  const last = battle.lastReport;
  if (!last || data.length !== last.length || data.some((v, i) => last[i] !== v)) battle.lastReport = data;
  for (const p of players) if (p.conn && (p.reportConn !== p.conn || p.report !== battle.lastReport)) {
    p.conn.send(battle.lastReport);
    p.report = battle.lastReport;
    p.reportConn = p.conn;
  }
}
