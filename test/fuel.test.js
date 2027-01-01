// Fuel and the depots of the military bases
import { kindOf } from '../shared/vehicles.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../server/game.js';
import { decodeMap } from '../shared/terrain.js';
import { writeDepotHealth, readDepotHealth, FILLS, FLIERS, RESERVE, WHEELS, depotsOf, dry, reserve, sideOf, stock, tankAt } from '../shared/fuel.js';
import { BOOM } from '../shared/blast.js';
import { drive, newCar, speedOf } from '../shared/car.js';
import { aloft, clear, newHeli } from '../shared/heli.js';
import { newTank } from '../shared/tank.js';
import { fortsOf, yard } from '../shared/fort.js';
import { CLASSES } from '../shared/classes.js';
import { GONE } from '../shared/houses.js';
import { readCars, writeCars } from '../shared/protocol.js';
import { Reader, Writer } from '../fieldkit/wire/codec.js';

const load = (dir = '../test/maps/valley') => decodeMap(new Uint8Array(readFileSync(new URL(`../maps/${dir}.g3map`, import.meta.url))));
const begun = () => { let n = 99; const luck = () => { n = (n * 16807) % 2147483647; return n / 2147483647; }, g = new Game({ hash: 'x', map: load() }, { battle: 32, luck }); for (let k = 0; k < 60; k++) g.update(); return g; };
const man = (g, team) => [...g.players.values()].find((p) => p.team === team && p.alive && !p.s.ride), of = (g, base, kind) => depotsOf(g.current.map).find((d) => d.base === base && d.kind === kind), ruin = (g, d) => g.ruins.tell(d.h, d.h.b.map((_, n) => [n, GONE, 0]), 0, [d.x, d.h.y, d.z]);
test('two depots for each base; vehicles begin full, and a map without bases needs no fuel', () => {
  const g = begun(), { map } = g.current; assert.equal(depotsOf(map).length, 4); for (const b of [0, 1]) for (const k of [FLIERS, WHEELS]) assert.ok(of(g, b, k)); assert.ok(map.cars.every((c) => c.fuel > 90)); const o = new Game({ hash: 'y', map: load('custom/valley-old') }, { battle: 32 }); for (let k = 0; k < 60; k++) o.update(); assert.ok(o.current.map.cars.length && o.current.map.cars.every((c) => c.fuel === undefined && !dry(c)));
});
test('it lasts as long as it says, and an empty car, tank or helicopter stops, or sinks without harm', () => {
  const g = begun(), { map } = g.current, c = newCar(map, 0, 0, 0), h = newHeli(map, 0, 0, 0, 1); c.seats[0] = h.seats[0] = 1; c.fuel = h.fuel = 100; assert.equal(g.depots.effort({ ...h, down: 0 }), 1); assert.ok(g.depots.effort({ ...h, down: 1 }) < 0.2); assert.ok(g.depots.effort({ ...c, seats: [0, 0, 0, 0, 0] }) === 0); assert.ok([0, 1, 2, 3].map((kind) => kindOf({ kind }).lasts).every((s) => s >= 240));
  const f = fortsOf(map)[0], y = yard(f); map.cars.length = 0; for (const [make, k] of [[newCar, 0], [newTank, 2]]) { const p = y.cars[0], v = make(map, p.x, p.z, p.yaw); v.fuel = 0; for (let t = 0; t < 200; t++) drive(map, v, { mx: 0, mz: 1 }); assert.ok(Math.hypot(v.x - p.x, v.z - p.z) < 0.3, `kind ${k} stays`); }
  const p = y.pads[2], v = newHeli(map, p.x, p.z, 0, 1); aloft(map, v, p.x, v.y + 60, p.z, 0); v.fuel = 0; v.rev = 1; let hit = 0, t = 0; for (; t < 60 * 60 && !v.down; t++) { drive(map, v, { mx: 0, mz: 0, up: 1, yaw: 0, pitch: 0 }); hit = Math.max(hit, v.hit); } assert.ok(v.down, `still ${clear(map, v)} m up`); assert.ok(hit < 4.6, `lands at ${hit} m/s`); assert.ok(t > 180);
});
test('filled up only at the right depot, standing still, by its own side', () => {
  const g = begun(), { map } = g.current, side = sideOf(map), f = fortsOf(map)[0], y = yard(f), us = side(0), p = man(g, us), foe = man(g, 3 - us), run = (c, n, who) => { map.cars.length = 0; map.cars.push(c); c.fuel = 10; for (let t = 0; t < n; t++) { c.seats[0] = who?.id || 0; g.depots.update(); g.tick++; } return c.fuel; };
  const pad = () => newHeli(map, y.pads[0].x, y.pads[0].z, 0, 1), tank = () => newTank(map, y.tank.x, y.tank.z, y.tank.yaw); assert.ok(run(pad(), 300, p) > 40); assert.ok(run(pad(), FILLS * 60 + 60, p) >= 97); { const c = pad(); let turns = 0, was = false; run(c, FILLS * 60, p); for (let t = 0; t < 600; t++) { g.depots.update(); if (c.fills !== was) turns++; was = c.fills; } assert.ok(turns < 12, `the mark under it does not flicker: ${turns}`); } assert.ok(run(tank(), 300, null) > 40); assert.ok(run(pad(), 300, foe) <= 10, 'not the enemy’s'); const up = pad(); up.down = 0; assert.ok(run(up, 300, p) < 10, 'only when it has landed'); const moves = tank(); moves.vx = 5; assert.ok(run(moves, 300, p) < 10); assert.ok(run(newTank(map, y.pads[0].x, y.pads[0].z, 0), 300, null) <= 10, 'a tank not at the helicopters’');
});
test('a depot destroyed: no fuel there, new ones get the reserve, the other goes on; it pays; an Engineer builds it up again', () => {
  const g = begun(), { map } = g.current, side = sideOf(map), us = side(0), d = of(g, 0, FLIERS), w = of(g, 0, WHEELS), foe = man(g, 3 - us), was = foe.score; for (let k = 0; k < 12 && stock(d); k++) { g.combat.blast(BOOM.charge, d.x, d.h.y + 0.5, d.z, foe); for (let t = 0; t < 40; t++) { g.tick++; g.ruins.update(); g.depots.update(); } }
  assert.equal(stock(d), 0); assert.equal(stock(w), 1); assert.ok(foe.score - was >= 200); const y = yard(fortsOf(map)[0]), h = newHeli(map, y.pads[0].x, y.pads[0].z, 0, 1), t = newTank(map, y.tank.x, y.tank.z, 0); map.cars.length = 0; map.cars.push(h, t); g.depots.update(); assert.ok(Math.abs(h.fuel - RESERVE / kindOf({ kind: 1 }).lasts * 100) < 0.5, `${h.fuel}`); assert.equal(h.fuel, reserve(1)); assert.equal(t.fuel, 100); h.fuel = 5; g.depots.update(); assert.ok(h.fuel <= 5);
  const p = man(g, us); p.kit = p.s.kit = CLASSES.findIndex((c) => c.tool === 3); p.s.team = us; map.cars.length = 0; for (const q of g.players.values()) if (q !== p) q.alive = false; let n = 0; Object.assign(p.s, { x: d.x, z: d.z + 4.6, y: d.h.y, eye: 1.58, side: 0.6, aimYaw: Math.PI, aimPitch: -0.25, crouch: false, prone: false }); const to = g.repairs.find(p); assert.equal(to.what, 1, 'there is something to build up'); for (; n < 24 && stock(d) === 0; n++) g.repairs.piece(p, to); assert.ok(stock(d) > 0); map.cars.push(h); g.depots.update(); assert.ok(h.fuel > 5 && h.fills);
});
test('on the wire: how full, whether it fills, and no fuel at all', () => {
  const m = load(), a = newCar(m, 0, 0, 0), b = newCar(m, 9, 0, 0), c = newCar(m, 18, 0, 0); a.fuel = 41.2; b.fuel = 0; b.fills = true; const w = new Writer(512); writeCars(w, [a, b, c]); const [x, y, z] = readCars(new Reader(w.bytes())); assert.equal(x.fuel, 42); assert.ok(!x.fills && y.fills && dry(y)); assert.equal(z.fuel, undefined); assert.ok(speedOf(z) === 0);
});
test('one rocket or one breach pack sends a whole depot up in one gigantic explosion; a tank shell or the helicopter’s rocket does not', () => {
  for (const [boom, ends] of [[BOOM.rocket, true], [BOOM.charge, true], [BOOM.near, true], [BOOM.shell, false], [BOOM.pod, false]]) for (const kind of [FLIERS, WHEELS]) {
    const g = begun(), d = of(g, 0, kind), foe = man(g, 3 - sideOf(g.current.map)(0)), [x, y, z] = tankAt(d.h, 0), all = [], blast = g.combat.blast.bind(g.combat); g.combat.blast = (k, ...a) => { all.push(k); return blast(k, ...a); }; g.combat.blast(boom, x + 1.25, y, z, foe); for (let k = 0; k < 40; k++) g.update();
    assert.equal(stock(d) === 0, ends, `${boom} on ${kind}`); assert.equal(all.filter((k) => k === BOOM.fuel).length, ends ? 1 : 0);
  }
});

test('depot snapshots report partial tank health and clear after repairs', () => {
  const g = begun(), map = g.current.map, { h } = depotsOf(map)[0];
  const sample = () => readDepotHealth(new Reader(writeDepotHealth(new Writer(),map,g.ruins).bytes()));
  assert.equal(sample().length,0);
  g.ruins.hit(h,0,0,1,0,()=>65);
  assert.equal(sample()[0],75);
  g.ruins.mend(h);
  assert.equal(sample().length,0);
});
