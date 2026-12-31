// Going between the places one can drop in on, on the map for that (mapview.js), as in Battlefield: a push of the stick, the cross
// or an arrow key goes to the next place that way, never a marker of one's own to be moved. No page here: tests run it.
// Points are { x, y }: across and down the picture, in pixels.
export const keyOf = (q) => !q ? '' : q.mate ? `m${q.mate}` : q.plane ? 'plane' : `${q.x},${q.z}`;
// The number of the place to go to from `from`, pushing (dx, dy), or -1. What lies in the way he pushes comes first; what is only roughly that way when there is nothing else
export function stepTo(points, from, dx, dy) {
  const l = Math.hypot(dx, dy); if (!l) return -1; dx /= l; dy /= l; let best = -1, least = Infinity;
  for (const wide of [1.2, Infinity]) { points.forEach((p, i) => { const x = p.x - from.x, y = p.y - from.y, on = x * dx + y * dy, off = Math.abs(x * dy - y * dx); if (on < 3 || off > on * wide) return; const v = on + off * 1.6; if (v < least) { least = v; best = i; } }); if (best >= 0) return best; }
  return -1;
}
// Mates beside a place, or beside each other, are moved apart, so that each can be seen and hit: `fixed` stay, `loose` ([{ x, y, id }]) give way. Changes loose
export function spread(fixed, loose, room = 34, apart = 28) {
  for (let n = 0; n < 6; n++) loose.forEach((p, i) => { const away = (q, d, share) => { let x = p.x - q.x, y = p.y - q.y, l = Math.hypot(x, y); if (l >= d) return; if (l < 0.5) { const a = p.id * 2.4; x = Math.sin(a); y = Math.cos(a); l = 1; } p.x += x / l * (d - Math.min(l, d)) * share; p.y += y / l * (d - Math.min(l, d)) * share; };
    loose.forEach((q, k) => { if (k !== i) away(q, apart, 0.6); }); for (const q of fixed) away(q, room, 1); });
  return loose;
}
// A stick or cross held: one step at once, then on at an easy pace. read(x, y, dt) gives [dx, dy] when there is a step to take
export class Steps {
  constructor() { this.t = 0; this.on = false; }
  read(x, y, dt) { const l = Math.hypot(x, y); if (l < (this.on ? 0.35 : 0.55)) { this.on = false; return null; } if (!this.on) { this.on = true; this.t = 0.42; return [x / l, y / l]; } if ((this.t -= dt) > 0) return null; this.t = 0.2; return [x / l, y / l]; }
}
