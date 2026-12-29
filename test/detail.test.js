import test from 'node:test';
import assert from 'node:assert/strict';
import { PLACES, Places, person, vehicle } from '../public/js/render/detail.js';

test('only the nearest get a place, and keep it until somebody is clearly nearer', () => {
  const p = new Places(2), at = (who, away, t = 0) => p.ask(who, away, t);
  assert.ok(at('a', 5) && at('b', 8)); assert.ok(!at('c', 9)); assert.ok(!at('c', 7.5), 'hardly nearer: nobody changes places');
  assert.ok(at('c', 4), 'clearly nearer than the farthest'); assert.ok(!at('b', 8)); assert.ok(at('a', 5));
});
test('whoever no longer asks loses the place', () => {
  const p = new Places(1); assert.ok(p.ask('gone', 2, 0)); assert.ok(!p.ask('b', 5, 300)); assert.ok(p.ask('b', 5, 900));
});
test('a crowd: four at the finest, eight at the next, the others simpler, and never finer than the distance allows', () => {
  const who = Array.from({ length: 20 }, (_, i) => ({ i })), l = who.map((w, i) => person(w, 0, 1 + i)), n = (k) => l.filter((v) => v === k).length;
  assert.deepEqual([n(0), n(1), n(2)], [4, 8, 8]); assert.equal(person(who[0], 3, 60), 3); assert.equal(person(who[19], 0, 1), 0, 'the place he left is free');
  assert.equal(vehicle('x', 0, 5), 0); assert.equal(vehicle('y', 0, 6), 1); assert.equal(vehicle('y', 2, 6), 2); for (const p of Object.values(PLACES)) p.held.clear();
});
