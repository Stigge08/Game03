// One defender decision per Breakthrough round. Keep the decision bound to the connection that received it.
import { OFFER, FLIGHT, IMPACT, CLOSED, RESORT, headquarters, inBlast } from '../shared/last-resort.js';
import { other } from '../shared/battle.js';
import { TICK_RATE } from '../shared/sim.js';
import { GONE, gridOf } from '../shared/houses.js';

const eligible = (p, side) => p.conn && !p.away && !p.bot && !p.target && !p.review && p.team === other(side);

export function decide(push, player, began, yes) {
  const r = push?.resort;
  if (r?.phase !== OFFER || r.player !== player || !eligible(player, push.side) || push.began !== began) return;
  const { game, winner } = push.battle;
  if (push.turn || winner || game.tick >= r.at) return;
  r.phase = yes ? FLIGHT : CLOSED;
  r.at = game.tick + RESORT.flight * TICK_RATE;
  r.player = null;
}

export function advance(push, share, now) {
  const { battle, side } = push, { game } = battle;
  let r = push.resort;
  if (!r) {
    if (push.sector !== push.last || share < RESORT.trigger) return;
    r = push.resort = { phase: OFFER, at: now + RESORT.decision * TICK_RATE };
  }
  if (r.phase === OFFER) {
    if (now >= r.at) { r.phase = CLOSED; r.player = null; return; }
    if (r.player && game.players.get(r.player.id) === r.player && eligible(r.player, side)) return;
    const pool = [...game.players.values()].filter(p => eligible(p, side));
    r.player = pool.length ? pool[Math.floor(battle.luck() * pool.length)] : null;
    return;
  }
  if (r.phase === FLIGHT && now >= r.at) {
    r.phase = IMPACT;
    const { map } = game.current, center = headquarters(map, battle.bases[side - 1]);
    const near = p => inBlast(center, p);
    r.ruins = (map.houses?.list || []).filter(h => !h.works && near(h));
    // Suppress secondary vehicle and gun blasts so the radius is a hard boundary.
    for (const c of map.cars || []) if (c.hp > 0 && near(c)) game.garage.hurt(c, 10000, null, true, undefined, true);
    for (const g of game.guns?.list || []) if (near(g)) game.guns.hurt(g, 10000, null, true);
    for (const p of game.players.values()) {
      if (p.alive && !p.s.dead && !p.s.ride && near(p.s)) game.combat.harm(p, p, 255, 0, 16, center);
    }
  }
  // Limit structural edits per tick. The usual break messages and round repair own collision and replication.
  for (let i = 0; i < 3 && r.ruins?.length; i++) {
    const h = r.ruins.pop();
    game.ruins.tell(h, h.b.map((b, n) => [n, GONE, gridOf(b, h.m)?.all || 0]), 7);
  }
}
