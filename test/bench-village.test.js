import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { demolition } from '../tools/bench/village.js';
import { Client } from '../public/js/net.js';
import { Reader } from '../fieldkit/wire/codec.js';
import { decodeMap } from '../shared/terrain.js';
import { army, packHouses } from '../shared/houses.js';

test('village benchmark replays all the server collapses and leaves both forts intact', () => {
  const data = readFileSync(new URL('../maps/official/valley.g3map', import.meta.url));
  const map = decodeMap(data), { events, houses } = demolition(map);
  const warnings = new Set(), falls = new Set();
  const client = new Client({ onBroke(o) {
    assert.equal(army(o.h.m), false);
    if (o.why === 3) warnings.add(o.house);
    else {
      assert.equal(o.why, 2);
      assert.ok(warnings.has(o.house));
      assert.ok(o.list.length);
      falls.add(o.house);
    }
  } });
  client.map = decodeMap(data);
  assert.ok(houses >= 12);
  for (const { bytes } of events) {
    const r = new Reader(bytes);
    client.net.message(r.u8(), r);
    assert.equal(r.left, 0);
  }
  assert.equal(falls.size, houses);
  assert.deepEqual(falls, warnings);
  assert.deepEqual(packHouses(client.map.houses.list), packHouses(map.houses.list));
});
