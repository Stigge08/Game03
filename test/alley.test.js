// The way on foot out of narrow places between what is built, and onto a jetty only where it meets the land (nav.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CELL, blankMap, decodeMap, heightAt } from '../shared/terrain.js';
import { fortsOf } from '../shared/fort.js';
import { pushOut, setHouses } from '../shared/houses.js';
import { work } from '../shared/works.js';
import { Nav } from '../shared/nav.js';

const map = decodeMap(new Uint8Array(readFileSync(new URL('./maps/valley.g3map', import.meta.url)))), nav = new Nav(map);
const fits = (x, z) => { const g = heightAt(map, x, z), [u, v] = pushOut(map, x, z, g + 0.4, g + 1.8, 0.35); return Math.hypot(u - x, v - z) < 0.3; };

test('a way out of the narrow places of a base never leads through a wall', () => {
  let n = 0; for (const f of fortsOf(map)) for (let u = -60; u <= 60; u += 5) for (let v = -60; v <= 60; v += 5) {
    const x = f.x + u, z = f.z + v; if (nav.open(x, z) || !fits(x, z)) continue;
    const way = nav.creep(x, z, (X, Z) => nav.open(X, Z), 6000); if (!way) continue; n++;
    for (let k = 1; k < way.length; k++) { assert.ok(fits(...way[k]), `${way[k]}`); assert.ok(Math.hypot(way[k][0] - way[k - 1][0], way[k][1] - way[k - 1][1]) < 0.51); }
    assert.ok(nav.open(...way.at(-1)));
  }
  assert.ok(n > 20, `${n} places`);
});
test('nobody is sent up the side of a jetty: he gets on where it meets the land', () => {
  for (let turn = 0; turn < 4; turn++) {
    const m = blankMap(512), { n, half } = m, deep = (x, z) => [z, x, -z, -x][turn]; m.meta.course = null; m.meta.spawn = { x: 200, z: 200 }; m.cars = [];   // (a beach that slopes into a lake, each way round)
    for (let k = 0; k < m.h.length; k++) { const d = deep((k % n) * CELL - half, Math.floor(k / n) * CELL - half); m.h[k] = d > 40 ? -4 : d > 0 ? 3 - d * 0.175 : 3; if (d > 2) m.w[k] = 1.5; }
    const h = work(m, 'jetty', 0, 0, turn * 4); assert.equal(typeof h, 'object', String(h)); setHouses(m, [h]);
    const way = new Nav(m), far = [[0, 1], [1, 0], [0, -1], [-1, 0]][turn].map((v) => v * 24), field = way.field(...far); assert.ok(way.decks[way.at(...far)], 'the far end is a deck'); let sides = 0;
    for (const side of [-12, -8, 8, 12]) {
      let [x, z] = [[side, 8], [8, side], [side, -8], [-8, side]][turn], on = false;   // (beside it, on the beach)
      for (let s = 0; s < 60 && field[way.at(x, z)] > 4; s++) {
        const k = way.at(x, z), to = way.next(field, x, z, 1); if (!to) break; const q = way.at(...to);
        if (way.decks[k] !== way.decks[q]) assert.ok(!way.edge(k, q), `up the side at ${to}`); [x, z] = to; on ||= !!way.decks[q];
      }
      assert.ok(on, `turn ${turn}: never got onto it from ${side}`);
    }
    for (let k = 0; k < way.cost.length; k++) if (way.decks[k] && !way.decks[k + 1] && way.cost[k + 1] && way.edge(k, k + 1)) sides++;
    if (turn % 2 === 0) assert.ok(sides > 0, 'some of its sides are too high');
  }
});
