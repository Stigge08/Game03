// Where boats can go on a map, and where they lie: asked by the match when it puts them out, and by the editor (routes.js)
import { floats } from './boat.js';
import { Nav } from './nav.js';
import { moorings } from './works.js';

const LEAST = 500;         // squares of water that hang together: less than that is a pond, and no boat is put on it
// Where a boat can go on this map. It takes some 100 ms, so it is made once, when the boats are put out, never in the middle of a battle
const known = new WeakMap();
export const waters = (map) => { let nav = known.get(map); if (!nav) known.set(map, (nav = new Nav(map, false, true))); return nav; };
// The water a base's boat lies on: the nearest to it with room, from which one gets somewhere. { x, z, yaw }, or null
export function harbour(map, b, but = []) {
  const nav = waters(map), done = new Map(); for (let r = 8; r < 230; r += 6) for (let k = 0; k < 24; k++) {
    const x = Math.round(b.x + Math.sin(k * 0.2618) * r), z = Math.round(b.z + Math.cos(k * 0.2618) * r), at = nav.at(x, z); if (at < 0 || !nav.cost[at] || but.some((q) => q && Math.hypot(q.x - x, q.z - z) < 30)) continue; let yaw = null; for (let a = 0; a < 8 && yaw === null; a++) if (floats(map, x, z, a * Math.PI / 4)) yaw = a * Math.PI / 4; if (yaw === null) continue;
    let wide = done.get(at); if (wide === undefined) { const f = nav.field(x, z); wide = 0; for (const v of f) if (v < Infinity) wide++; for (let i = 0; i < f.length; i++) if (f[i] < Infinity) done.set(i, wide); } if (wide < LEAST) continue;
    const out = [0, 1, 2, 3, 4, 5, 6, 7].map((a) => a * Math.PI / 4).filter((a) => floats(map, x, z, a)).sort((p, q) => room(nav, x, z, q) - room(nav, x, z, p))[0]; return { x, z, yaw: out };   // (its bow to the open water)
  } return null;
}
// The jetties of each base (the nearest to it has it, and it is no further than 400 m): [[mooring, …], …], the nearest first
export function jetties(map, bases) { const out = bases.map(() => []); for (const q of moorings(map)) { const d = bases.map((b) => Math.hypot(b.x - q.x, b.z - q.z)), i = d.indexOf(Math.min(...d)); if (d[i] < 400 && floats(map, q.x, q.z, q.yaw, 0.2)) out[i].push({ ...q, far: d[i] }); } for (const l of out) l.sort((a, b) => a.far - b.far); return out; }
const room = (nav, x, z, a) => { let d = 0; while (d < 120 && nav.open(x + Math.sin(a) * d, z + Math.cos(a) * d)) d += 4; return d; };

