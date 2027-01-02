// The referee (server/referee.js) has to see what a player would call broken, and say nothing of what is as it should be
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankMap } from '../shared/terrain.js';
import { newCar } from '../shared/car.js';
import { newBoat } from '../shared/boat.js';
import { aloft, fly, newHeli } from '../shared/heli.js';
import { LIMITS, Referee } from '../server/referee.js';

function scene(c, phase, sent = { mx: 0, mz: 1 }) {
  const map = blankMap(1024); map.meta.course = null; map.cars = [c(map)]; const p = { id: 1, alive: true, bot: { in: { phase }, sent, foe: null }, s: { x: 0, y: 0, z: 0, hp: 100, ride: 1, air: 0 } }; map.cars[0].seats[0] = 1;
  const game = { current: { map }, players: new Map([[1, p]]), battle: { flags: [{ x: 0, z: 0, owner: 0 }], winner: 0, push: null } }, R = new Referee(game); return { map, p, R, c: map.cars[0], run: (s, each) => { for (let i = 0; i < s * 60; i++) { each?.(i); R.look(); } return R.found.map((f) => f.what); } };
}
test('a helicopter that hangs in one place is told of once; one that flies on is not', () => {
  const up = (map) => { const c = newHeli(map, 0, 0, 0); aloft(map, c, 0, 30, 0, 0); return c; }; assert.deepEqual(scene(up, 'drop').run(LIMITS.hover * 2), ['hangs in the air']);
  const { c, run } = scene(up, 'go'); assert.deepEqual(run(LIMITS.hover * 2, () => { c.x += 0.05; }), []);
});
test('a car whose driver gives gas and gets nowhere is stuck; one that waits is not', () => {
  assert.deepEqual(scene((map) => newCar(map, 0, 0, 0), '').run(LIMITS.stuck + 5), ['a vehicle is stuck']); assert.deepEqual(scene((map) => newCar(map, 0, 0, 0), '', { mx: 0, mz: 0 }).run(LIMITS.stuck + 5), []);
});
test('a soldier who walks on the spot, one under the ground and one without a place are told of', () => {
  const on = (o, sent) => { const S = scene((map) => newCar(map, 50, 50, 0), '', { mx: 0, mz: 0 }); S.c.seats[0] = 0; Object.assign(S.p.s, { ride: 0 }, o); S.p.bot.sent = sent; return S; };
  const go = { mx: 0, mz: 1 }; assert.deepEqual(on({}, go).run(LIMITS.walks + 20), ['a soldier walks on the spot']); assert.deepEqual(on({}, { mx: 0, mz: 0 }).run(LIMITS.walks + 20), []); assert.deepEqual(on({ y: -9 }, { mx: 0, mz: 0 }).run(2), ['a soldier is under the ground']); assert.deepEqual(on({ x: NaN }, go).run(2), ['a soldier has no place']);
});
test('a helicopter does not fly through a boat', () => {
  const map = blankMap(1024); map.meta.course = null; const b = newBoat(map, 0, 12, 0), c = newHeli(map, 0, 0, 0); map.cars = [b, c]; aloft(map, c, 0, 1.5, 0, 0); c.y = b.y + 1; let least = Infinity; for (let i = 0; i < 240; i++) { c.vz = 6; c.y = b.y + 1; fly(map, c, { buttons: 0, mx: 0, mz: 0, yaw: 0, pitch: 0 }); least = Math.min(least, Math.hypot(c.x - b.x, c.z - b.z)); } assert.ok(least > 4, `${least}`);
});

test('descending two floors counts as progress, then walking in place downstairs still triggers the referee', () => {
  const { c, p, run } = scene(map => newCar(map, 50, 50, 0), '');
  c.seats[0] = 0;
  Object.assign(p.s, { ride: 0, y: 6 });
  const descend = t => { p.s.y = Math.max(0, Math.min(6, (40 * 60 - t) / 60)); };
  assert.deepEqual(run(LIMITS.walks + 1, descend), []);
  assert.deepEqual(run(LIMITS.walks), ['a soldier walks on the spot']);
});
