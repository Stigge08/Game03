// The small map's sizes, and its sums (no DOM: tests run them). The sizes are one list for the game (the menu) and the launch
// screen (Settings), and where the browser keeps the choice. px: the side of its square on the screen; touch: on a phone;
// reach: metres from the middle to the edge, on foot.
export const SIZES = [
  { id: 'off', name: 'Off' },
  { id: 'small', name: 'Small', px: 150, touch: 96, reach: 65 },
  { id: 'medium', name: 'Medium', px: 200, touch: 120, reach: 80 },
  { id: 'large', name: 'Large', px: 270, touch: 150, reach: 105 },
];
const KEY = 'game03.minimap';
export function mapSize() { const kept = globalThis.localStorage?.getItem(KEY); return SIZES.find((s) => s.id === kept) || SIZES[2]; }
export function keepSize(id) { globalThis.localStorage?.setItem(KEY, id); }

const FADE = 0.6;   // seconds until one who is no longer spotted is gone
// where a place is on the small map: pixels right of and below the middle, for one who stands at s and looks along yaw. k: pixels a metre
export function onMap(s, yaw, k, x, z) { const u = (s.x - x) * k, v = (s.z - z) * k, C = Math.cos(yaw), S = Math.sin(yaw); return [u * C - v * S, u * S + v * C]; }
// moved in to the edge of a square that reaches `half` from the middle
export function held(x, y, half) { const far = Math.max(Math.abs(x), Math.abs(y)) / half; return far > 1 ? [x / far, y / far] : [x, y]; }
// Marks at the edge that would lie on each other are moved apart along it. Each is { x, y }; those further in stay where they are
export function apart(list, half, room) {
  const round = half * 8, on = list.filter((p) => Math.max(Math.abs(p.x), Math.abs(p.y)) > half - 0.01).map((p) => ({ p, d: p.y <= -half + 0.01 ? half + p.x : p.x >= half - 0.01 ? half * 3 + p.y : p.y >= half - 0.01 ? half * 5 - p.x : half * 7 - p.y }));
  for (let n = 0; n < 12; n++) { let moved = false; on.sort((a, b) => a.d - b.d); on.forEach((a, i) => { const b = on[(i + 1) % on.length]; if (a === b) return; const gap = ((b.d - a.d) % round + round) % round; if (gap < room - 0.01) { const by = (room - gap) / 2; a.d = (a.d - by + round) % round; b.d = (b.d + by) % round; moved = true; } }); if (!moved) break; }
  for (const { p, d } of on) { const side = Math.floor(d / half / 2) % 4, e = d - side * half * 2 - half; [p.x, p.y] = side === 0 ? [e, -half] : side === 1 ? [half, e] : side === 2 ? [-e, half] : [-half, -e]; } return list;
}
// which of the enemy are shown, and how clearly (0 to 1): seen now, or fading where he was last. marks: a Map kept between calls
export function traces(marks, others, team, dt) {
  for (const m of marks.values()) m.now = false;
  for (const o of others) if (team && o.team && o.team !== team && o.spotted && !o.dead) { const m = marks.get(o.id) || {}; marks.set(o.id, Object.assign(m, { x: o.x, z: o.z, ride: o.ride, a: 1, now: true })); }
  for (const [id, m] of marks) if (!m.now && (m.a -= dt / FADE) <= 0) marks.delete(id); return marks;
}
