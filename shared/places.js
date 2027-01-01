// Where a map is likely to be heaviest to draw, found from the map itself, so that a new map needs nothing written down:
// its spawn, bases and flags, the middle of its houses, the thickest woods, the widest views, the water, and the air over the thickest wood.
import { heightAt, waterAt } from './terrain.js';
import { Nav, lay } from './nav.js';
import { army } from './houses.js';

const WOODS = 4, VIEWS = 2, NEAR = 70;   // NEAR: trees within so many metres count (beyond it they are drawn with few triangles)
// the best few of a list, no two within `apart` metres of each other
const best = (list, n, apart) => { const out = []; for (const o of list.sort((a, b) => b.score - a.score)) { if (out.length >= n) break; if (out.every((q) => Math.hypot(q.x - o.x, q.z - o.z) > apart)) out.push(o); } return out; };
// where most houses stand together (no base's): { x, z, houses }, or null on a map without any
export const PARISH = 70;
export function villageOf(map) { const H = (map.houses?.list || []).filter((h) => !army(h.m) && !h.works); let best = null; for (const c of [...(map.meta.battle?.flags || []), ...H]) { const houses = H.filter((h) => Math.hypot(h.x - c.x, h.z - c.z) < PARISH).length; if (houses && houses > (best?.houses || 0)) best = { x: c.x, z: c.z, houses }; } return best; }
export function placesOf(map) {
  const nav = new Nav(map), at = lay(map, nav), T = map.trees, S = 10, w = Math.ceil(map.size / S), trees = new Uint16Array(w * w), out = [], add = (name, x, z, more) => out.push({ name, x, z, ...more });
  for (let k = 0; k < (T?.n || 0); k++) trees[Math.floor((T.z[k] + map.half) / S) * w + Math.floor((T.x[k] + map.half) / S)]++;
  const woods = [], views = [], shores = [], R = Math.ceil(NEAR / S); for (let j = 1; j < w - 1; j++) for (let i = 1; i < w - 1; i++) {
    const x = (i + 0.5) * S - map.half, z = (j + 0.5) * S - map.half; if (!nav.open(x, z)) continue; const y = heightAt(map, x, z); let n = 0, wet = 0;
    for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) { if (a * a + b * b > R * R || i + a < 0 || j + b < 0 || i + a >= w || j + b >= w) continue; n += trees[(j + b) * w + i + a]; if (!(a & 1) && !(b & 1)) { const u = x + a * S, v = z + b * S, h = waterAt(map, u, v); if (h !== null && h > heightAt(map, u, v)) wet++; } }
    woods.push({ x, z, score: n }); views.push({ x, z, score: y }); shores.push({ x, z, score: wet });
  }
  add('Spawn', map.meta.spawn.x, map.meta.spawn.z); at?.bases.forEach((b, i) => add(`Base ${i + 1}`, b.x, b.z)); at?.flags.forEach((f, i) => add(`Flag ${'ABCDEFGH'[i]}`, f.x, f.z));
  const H = map.houses?.list; if (H?.length) add('Village', H.reduce((n, h) => n + h.x, 0) / H.length, H.reduce((n, h) => n + h.z, 0) / H.length);
  const thick = best(woods, WOODS, 90).filter((o) => o.score); thick.forEach((o, i) => add(`Wood ${i + 1}`, o.x, o.z, { trees: o.score })); best(views, VIEWS, 200).forEach((o, i) => add(`View ${i + 1}`, o.x, o.z)); const shore = best(shores, 1, 0)[0]; if (shore?.score) add('Water', shore.x, shore.z);
  const over = thick[0] || at?.flags[0]; if (over) { add('Air, 60 m up', over.x, over.z, { up: 60, pitch: -0.5 }); add('Air, 200 m up', over.x, over.z, { up: 200, pitch: -0.6 }); }
  return out;
}
