// trees where a test wants them: [x, z, kind], as plant() in shared/trees.js would list them
import { KINDS } from '../shared/trees.js';
export function CELL_TREES(map, list) {
  const CELL = 8, w = Math.ceil(map.size / CELL), T = { x: [], y: [], z: [], scale: [], turn: [], kind: [], r: [], n: list.length, w, cells: new Map(), down: new Map() };
  list.forEach(([x, z, kind], k) => { T.x.push(x); T.y.push(0); T.z.push(z); T.scale.push(1); T.turn.push(0); T.kind.push(kind); T.r.push(KINDS[kind].trunk); const q = Math.floor((z + map.half) / CELL) * w + Math.floor((x + map.half) / CELL); T.cells.set(q, [...(T.cells.get(q) || []), k]); }); return T;
}
