// Record a simultaneous failure of the village's houses. Use the server's own
// rubble, timing and direction, with repeatable damage and no live players.
import { Game } from '../../server/game.js';
import { mulberry32 } from '../../fieldkit/core/math.js';
import { army } from '../../shared/houses.js';
import { PARISH, villageOf } from '../../shared/places.js';

export function demolition(map) {
  const events = [], game = new Game({ hash: 'village', map }, { cars: false, luck: mulberry32(7) });
  const { ruins } = game;
  game.broken = (bytes) => events.push({ tick: game.tick, bytes });
  const at = villageOf(map); if (!at) throw new Error('No village on this map');
  const houses = map.houses.list.filter((h) => !army(h.m) && !h.works && Math.hypot(h.x - at.x, h.z - at.z) < PARISH);
  for (const h of houses) ruins.frame(h);
  const start = performance.now();
  for (const h of houses) ruins.give(h);
  if (!ruins.falls.size) throw new Error('No houses to demolish');
  game.tick = [...ruins.falls.values()][0];
  const fall = performance.now();
  ruins.update();
  const collapseMs = performance.now() - fall;
  return { events: events.map(({ tick, bytes }) => ({ tick, bytes: [...bytes] })), houses: ruins.falls.size, creakMs: fall - start, collapseMs };
}
