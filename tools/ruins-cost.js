// What broken houses cost without a browser: boxes, bytes and server time, for one house and for many walls that were hit.
//   node tools/ruins-cost.js [hits]
import { blankMap } from '../shared/terrain.js';
import { mulberry32 } from '../fieldkit/core/math.js';
import { Game } from '../server/game.js';
import { BOOM } from '../shared/blast.js';
import { groundAt, collide } from '../shared/sim.js';
import { K, M, houseHit, packHouses, spot, toWorld } from '../shared/houses.js';
import { place } from '../shared/build.js';

const want = Number(process.argv[2]) || 40, r = mulberry32(4), map = blankMap(512); map.h.fill(20); map.meta.spawn = { x: 240, z: 240 }; map.houses = null; const list = [];
for (let j = 0; j < 4; j++) for (let i = 0; i < 5; i++) { const h = place(map, { type: ['house', 'cottage', 'barn', 'tall'][(i + j) % 4], seed: i * 31 + j * 7 + 1, x: -80 + i * 40, z: -60 + j * 40, t: (i * 3 + j) & 15, m: (i + j) % 3 }); if (h) list.push(h); }
const game = new Game({ hash: 'x', map }, { cars: false, luck: r }); game.build(list); let sent = 0; const plain = game.breakMessage.bind(game), sizes = []; game.breakMessage = (...a) => { const m = plain(...a); sizes.push(m.length); sent += m.length; return m; };
const time = (n, f) => { const t = []; for (let k = 0; k < n; k++) { const a = performance.now(); f(k); t.push(performance.now() - a); } t.sort((a, b) => a - b); return `${t[n >> 1].toFixed(3)} ms, worst ${t[n - 1].toFixed(3)}`; }, boxes = () => map.houses.list.reduce((n, h) => n + h.solids.length, 0);
const walls = map.houses.list.flatMap((h) => h.b.filter((b) => b.f === 0 && (b.k === K.wall || b.k === K.window)).map((b) => [h, b])), spots = Array.from({ length: 4000 }, () => { const h = map.houses.list[Math.floor(r() * map.houses.list.length)]; return [h.x + (r() - 0.5) * 14, h.y + 0.1, h.z + (r() - 0.5) * 14, (r() - 0.5) * 16, (r() - 0.5) * 16]; });
// (the same places each time and the middle of 25 rounds: the first rounds after a change are slow, while the engine compiles again)
const probe = () => { const A = [], B = [], mid = (t) => t.sort((a, b) => a - b)[t.length >> 1].toFixed(2); for (let k = 0; k < 25; k++) { const a = performance.now(); for (const [x, y, z] of spots) { groundAt(map, x, z, y); collide(map, { y }, x, z, 1.86); } const b = performance.now(); for (const [x, y, z, u, v] of spots) houseHit(map, x, y + 1.3, z, u, 0, v); A.push((b - a) / 4); B.push((performance.now() - b) / 4); } return `a soldier's step ${mid(A)} us, a bullet's ${mid(B)} us`; };
console.log(`${map.houses.list.length} houses, ${map.houses.list.reduce((n, h) => n + h.b.length, 0)} blocks, ${boxes()} boxes, ${packHouses(map.houses.list).length} bytes for who joins`); probe(); console.log(`whole: ${probe()}`);
console.log(`a rocket on a wall: ${time(want, () => { const [h, b] = walls.splice(Math.floor(r() * walls.length), 1)[0], [x, y, z] = spot(h, b), [u, v] = [[0, 1], [1, 0], [0, -1], [-1, 0]][b.s], [X, Z] = toWorld(h, x + u * (M.cell / 2 + 0.3), z + v * (M.cell / 2 + 0.3)); game.combat.blast(BOOM.rocket, X, h.y + y + 0.5 + r() * 1.7, Z, null); })}`);
const hit = map.houses.list.flatMap((h) => h.b.map((b, n) => (b.m && b.st === 1 ? h.made[n].parts.length : 0))).filter(Boolean); console.log(`${hit.length} blocks hit: ${boxes()} boxes in all, ${(hit.reduce((a, b) => a + b, 0) / hit.length).toFixed(1)} each, at most ${Math.max(...hit)}; ${(sent / sizes.length).toFixed(0)} bytes a message, at most ${Math.max(...sizes)}; ${packHouses(map.houses.list).length} bytes for who joins`); console.log(`hit: ${probe()}`);
const h = map.houses.list.find((q) => q.n === 3) || map.houses.list[0]; sizes.length = 0; console.log(`a house of ${h.b.length} blocks coming down: ${time(1, () => game.ruins.down(h))}, ${sizes.at(-1)} bytes`);
