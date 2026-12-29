// Who gets the finest models. Distance alone (NEXT in soldier.js, car.js, ...) says what would be enough for one; when many
// are close by at once, only the nearest few get it and the others are drawn one step simpler, or a crowd and two cars at a
// flag would cost more triangles than all the rest of the picture. Whoever has a place keeps it until somebody is clearly
// nearer, so nothing flickers between two models as people move about.
// (no DOM, no Three.js)
const KEEPS = 0.8, FORGOTTEN = 400;   // how much nearer one has to be to take a place; ms until one that no longer asks has lost it (gone, or far away)
export class Places {
  constructor(n) { this.n = n; this.held = new Map(); this.on = true; }
  // may `who`, so far away, have one of the places? Asked again every time it is drawn anew
  ask(who, away, now = performance.now()) {
    const { held } = this, mine = held.get(who); if (!this.on) return true; if (mine) { mine.away = away; mine.at = now; return true; }
    let last = null, most = -1; for (const [o, q] of held) { if (now - q.at > FORGOTTEN) held.delete(o); else if (q.away > most) { most = q.away; last = o; } }
    if (held.size >= this.n) { if (away > most * KEEPS) return false; held.delete(last); } held.set(who, { away, at: now }); return true;
  }
  leave(who) { this.held.delete(who); }
}
// people at the finest, people at the one after it, vehicles of all kinds at the finest
export const PLACES = { finest: new Places(4), fine: new Places(8), vehicle: new Places(1) };
// the level for a person or a vehicle that by distance would have level l
export function person(who, l, away) {
  if (l > 0 || !PLACES.finest.ask(who, away)) { PLACES.finest.leave(who); l = Math.max(1, l); }
  if (l > 1 || l === 1 && !PLACES.fine.ask(who, away)) { PLACES.fine.leave(who); l = Math.max(2, l); } else if (!l) PLACES.fine.leave(who);
  return l;
}
export function vehicle(who, l, away) { if (l > 0 || !PLACES.vehicle.ask(who, away)) { PLACES.vehicle.leave(who); return Math.max(1, l); } return 0; }
