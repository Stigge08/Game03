import test from 'node:test';
import assert from 'node:assert/strict';
import { SAY, MATE } from '../shared/squad.js';
import { sendSquad, fieldLabel, joinable } from '../public/js/teamwork.js';

test('local squad commands follow the sender’s aim and connection', () => {
  const calls = [];
  const seat = id => ({ alive: true, squad: {}, s: { x: 0, z: 0 },
    battle: { flags: [{ x: 0, z: 60 }, { x: 60, z: 0 }] },
    say: (...args) => calls.push([id, ...args]) });
  const a = seat(1), b = seat(2);
  sendSquad(a, { yaw: 0 }, SAY.POINT);
  sendSquad(b, { yaw: Math.PI / 2 }, SAY.POINT);
  sendSquad(b, { yaw: Math.PI }, SAY.POINT);
  sendSquad(b, {}, SAY.YES);
  sendSquad(a, {}, SAY.SPOT);
  b.s.dead = true;
  sendSquad(b, {}, SAY.NO);
  assert.deepEqual(calls, [[1, SAY.CONTEXT, 0], [2, SAY.CONTEXT, 1], [2, SAY.CONTEXT, 255], [2, SAY.YES], [1, SAY.SPOT]]);
});

test('each half sees the correct caller and recipient', () => {
  const event = { by: 2, n: 1 }, name = id => ['','Host','Guest'][id];
  assert.equal(fieldLabel(event, { id: 2 }, name), 'To Host · ');
  assert.equal(fieldLabel(event, { id: 1 }, name), 'Guest · ');
  assert.equal(fieldLabel({ by: 2, kind: SAY.OFF }, { id: 2 }, name), 'You · ');
});

test('deploy offers ready mates and occupied vehicles with room only when eligible', () => {
  const squad = { mates: [MATE.DOWN, MATE.READY, MATE.FIRE, MATE.SEAT, MATE.NEAR, MATE.DEAD].map((state, id) => ({ id, state })) };
  assert.deepEqual(joinable(squad), [{ mate: 1 }, { mate: 3 }]);
  assert.deepEqual(joinable({ ...squad, wait: 1 }), []);
  assert.deepEqual(joinable(null), []);
});
