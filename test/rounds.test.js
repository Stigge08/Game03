import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assignment, because, clock, farOf, roundsOf, toBeat } from '../public/js/rounds.js';

const b = (over = {}, more = {}) => ({ winner: 0, tickets: [0, 0, 0], flags: [], push: { side: 2, round: 1, turn: 9, results: [null, null, { reach: 144, tickets: 0, secs: 500 }], ...over }, ...more });
test('the rounds in the order they were played, whoever attacked first', () => {
  assert.deepEqual(roundsOf(null), []); assert.deepEqual(roundsOf({ winner: 1 }), []); assert.deepEqual(roundsOf(b()).map((r) => [r.round, r.side]), [[1, 2]]);
  assert.deepEqual(roundsOf(b({ side: 1, round: 2, results: [null, { reach: 90, tickets: 0, secs: 400 }, { reach: 144, tickets: 0, secs: 500 }] })).map((r) => [r.round, r.side, r.reach]), [[1, 2, 144], [2, 1, 90]]);
});
test('how far, how long, and what is to be beaten', () => {
  assert.equal(farOf(144, 4), '2.4 of 4 sectors'); assert.equal(farOf(240, 4), 'all 4 sectors'); assert.equal(clock(431), '7:11'); assert.equal(clock(60), '1:00');
  assert.match(toBeat({ reach: 144 }, 4, true), /further than 2\.4/); assert.match(toBeat({ reach: 144 }, 4, false), /Stop them/); assert.match(toBeat({ reach: 240, tickets: 12 }, 4, true), /more than 12 tickets/);
});
test('what decided it; nothing for a match that goes on or an old report', () => {
  const end = (x, y, winner) => because(b({ round: 2, results: [null, x, y] }, { winner })); assert.equal(because(b()), ''); assert.equal(end({ reach: 1 }, { reach: 2 }, 2), '');
  assert.match(end({ reach: 90, tickets: 0, secs: 4 }, { reach: 144, tickets: 0, secs: 5 }, 2), /Rebels got further/); assert.match(end({ reach: 240, tickets: 9, secs: 4 }, { reach: 240, tickets: 3, secs: 5 }, 1), /more tickets/); assert.match(end({ reach: 60, tickets: 0, secs: 4 }, { reach: 60, tickets: 0, secs: 5 }, 1), /faster/);
});

test('both teams see the same active objectives with opposite roles', () => {
  const match = b({ turn: 0, sector: 2 }, { flags: [{ sector: 2 }, { sector: 2 }, { sector: 3 }, { hq: true, sector: 1 }] });
  assert.equal(assignment(match, 1), 'Defending · Sector 2 · A + B');
  assert.equal(assignment(match, 2), 'Attacking · Sector 2 · A + B');
  match.push.sector = 1;
  assert.equal(assignment(match, 2), 'Attacking · Sector 1 · HQ');
  assert.equal(assignment({}, 1), '');
});
