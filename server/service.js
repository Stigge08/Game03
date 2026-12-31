// Career-only counters stay out of the match snapshot.
import { idle } from '../shared/battle.js';
import { TICK_RATE } from '../shared/sim.js';

export function track(p, group, id, key, amount = 1) {
  if (!p?.service || id == null) return;
  const rows = p.service[group] ||= {};
  const stats = rows[id] ||= {};
  stats[key] = (stats[key] || 0) + amount;
}

export function deployed(game) {
  for (const p of game.players.values()) {
    if (!p.service || !p.conn || !p.played || !p.alive || p.s.dead || p.away) continue;
    track(p, 'classes', p.s.kit, 'ticks');
    if (p.s.ride) track(p, 'vehicles', game.current.map.cars?.[p.s.ride - 1]?.kind ?? 0, 'ticks');
  }
}

export function explosiveUse(game, p, gun) {
  if (!p.service || idle(game.battle)) return;
  track(p, 'weapons', gun, 'uses');
  return { gun, round:p.service };
}

export function fired(game, p, b, explosive) {
  if (!p.service || idle(game.battle)) return;
  const vehicle = !b.from && p.s.ride ? game.current.map.cars?.[p.s.ride - 1]?.kind ?? 0 : null;
  b.service = { gun: b.gun, vehicle, round: p.service };
  track(p, 'weapons', b.gun, 'shots');
  track(p, 'vehicles', vehicle, 'shots');
  if (!explosive && !b.from) track(p, 'classes', b.kit, 'shots');
}

export function hitEnemy(p, b) {
  if (!b.service || b.service.round !== p.service) return;
  track(p, 'weapons', b.gun, 'hits');
  track(p, 'vehicles', b.service.vehicle, 'hits');
  if (!b.from) track(p, 'classes', b.kit, 'hits');
}

export function serviceStats(p, classes) {
  let ticks = 0;
  for (const [kit, stats] of Object.entries(p.service?.classes || {})) {
    Object.assign(classes[kit] ||= {}, stats);
    ticks += stats.ticks || 0;
  }
  return { seconds: ticks / TICK_RATE, weapons: p.service?.weapons || {}, vehicles: p.service?.vehicles || {} };
}
