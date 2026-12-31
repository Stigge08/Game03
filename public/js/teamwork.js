import { wrapAngle } from '../../fieldkit/core/math.js';
import { inPlay, inZone } from '../../shared/battle.js';
import { SAY, canJoin } from '../../shared/squad.js';

export function sendSquad(client, input, what) {
  const q = client.squad, b = client.battle, s = client.s; if (!q || !b || !client.alive || client.s.dead) return; if (what !== SAY.POINT) { client.say(what); return; }
  let best = -1, least = 0.45; b.flags.forEach((f, i) => { const off = Math.abs(wrapAngle(Math.atan2(f.x - s.x, f.z - s.z) - input.yaw)); if (inPlay(b, f) && !inZone(f, s) && off < least) { least = off; best = i; } }); const at = b.flags.findIndex((f) => inPlay(b, f) && inZone(f, s)); if (at >= 0 && least > 0.2) best = at;
  client.say(SAY.CONTEXT, best < 0 ? 255 : best);
}

export function fieldLabel(e, client, nameOf) {
  return e.kind === SAY.OFF ? (e.by === client.id ? 'You · ' : `${nameOf(e.by)} · `) : e.n === 255 ? '' : e.by === client.id ? `To ${nameOf(e.n)} · ` : `${nameOf(e.by)} · `;
}

// Keep a stable selection as teammates enter and leave combat.
export function joinable(squad) {
  if (!squad || squad.wait || squad.first) return [];
  return squad.mates.filter(m => canJoin(m.state)).map(m => ({ mate: m.id }));
}
