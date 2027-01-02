import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankMap } from '../shared/terrain.js';
import { newCar } from '../shared/car.js';
import { CANNON, aimsAt, newTank } from '../shared/tank.js';
import { newHeli } from '../shared/heli.js';
import { guestRide } from '../public/js/local-ride.js';

test('local driver supplies only their own vehicle to the shared render list', () => {
  const map = blankMap();
  map.cars = [newCar(map, 0, 0, 0), newTank(map, 14, 0, 0), newHeli(map, 30, 0, 0), newHeli(map, 60, 0, 0, 3)];
  for (const [i, vehicle] of map.cars.entries()) {
    vehicle.seats[0] = 4;
    const before = structuredClone(vehicle);
    const list = map.cars.map(c => ({ ...c, x: -40 }));
    const guest = { map, alive: true, id: 4, s: { ride: i + 1, seat: 0 } };
    assert.equal(guestRide(list, guest, 0), i);
    assert.equal(list[i].x, vehicle.x);
    assert.deepEqual(vehicle, before);
    assert.ok(list.every((v, j) => i === j || v.x === -40));
    guest.alive = false;
    assert.equal(guestRide(list, guest, 0), -1);
  }
});

test('local gunner lays the cannon without replacing driver position or modifying snapshots', () => {
  const map = blankMap(), tank = newTank(map, 0, 0, 0);
  map.cars = [tank];
  const s = { ride: 1, seat: 1, weapon: CANNON, oz: 1, aimYaw: .6, aimPitch: .12, cool: 20 };
  const host = { ...tank, x: 7 }, list = [host], guest = { s, map, alive: true, id: 3 };
  assert.equal(guestRide(list, guest, .01), -1);
  assert.equal(list[0], host);
  tank.seats[1] = 3;
  const before = structuredClone(tank);
  assert.equal(guestRide(list, guest, .01), -1);
  assert.equal(list[0].x, 7);
  assert.deepEqual([list[0].gy, list[0].gp], aimsAt(host, .6, .12));
  assert.equal(list[0].load, 20);
  assert.deepEqual(tank, before);
});

test('driver prediction keeps the hull current while a remote cannon interpolates across the yaw wrap', async () => {
  const { Client } = await import('../public/js/net.js');
  const map = blankMap(), tank = newTank(map, 20, 0, 0);
  map.cars = [tank];
  tank.seats[1] = 9;
  const shot = (gy, gp) => ({ cars: [{ ...tank, x: 17, gy, gp }] });
  const a = shot(3.1, 0), b = shot(-3.1, 0.2);
  const c = { alive: true, s: { ride: 1, seat: 0 }, map, seen: () => 0, net: { sample: () => [a, b, 0.5] } };
  const [v] = Client.prototype.cars.call(c);
  assert.equal(v.x, tank.x);
  assert.ok(Math.abs(Math.abs(v.gy) - Math.PI) < 1e-5);
  assert.equal(v.gp, 0.1);
  assert.equal(tank.gp, 0);
  tank.seats[1] = 0;
  assert.equal(Client.prototype.cars.call(c)[0].gy, tank.gy);
});
