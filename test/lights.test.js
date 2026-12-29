// The light in the houses (shared/lights.js) and the red barrels (server/barrels.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Reader, Writer } from '../fieldkit/wire/codec.js';
import { Game } from '../server/game.js';
import { BOOM } from '../shared/blast.js';
import { GONE, K, WHOLE, change, toHouse, toWorld } from '../shared/houses.js';
import { lights, powered, readDark, switchAt, tellDark, wiring, writeDark } from '../shared/lights.js';
import { CMD, step } from '../shared/sim.js';
import { decodeMap } from '../shared/terrain.js';

const file = readFileSync(new URL('../maps/official/valley.g3map', import.meta.url)), load = () => decodeMap(new Uint8Array(file));
const begun = () => { const g = new Game({ hash: 'x', map: load() }, { battle: 8 }); for (let k = 0; k < 60; k++) g.update(); return g; }, by = (h, w, m = 0.8) => { const [x, z] = toWorld(h, w.x + w.nx * m, w.z + w.nz * m); return { x, z, y: h.y + w.y - 1.2, hp: 100, ride: 0, air: 0 }; };
test('every house one can go into has light, and a switch by each door that can be reached from inside, not from outside', () => {
  const map = load(), all = map.houses.list.filter(wiring); assert.equal(all.length, 33);
  for (const h of all) { const W = wiring(h); assert.ok(W.lamps.length && lights(h)); for (const l of W.lamps) assert.ok(Math.abs(l.x) < h.w * 1.5 && Math.abs(l.z) < h.d * 1.5); for (const w of W.switches) { const s = by(h, w), [u, v] = toHouse(h, s.x, s.z); assert.ok(Math.abs(u) < h.w * 1.5 && Math.abs(v) < h.d * 1.5); assert.equal(switchAt(map, s)?.h, h); assert.equal(switchAt(map, by(h, w, -0.9))?.w === w, false); } }
});
test('Use beside a switch turns the light of the house off and on, for everyone; bots leave it alone', () => {
  const g = begun(), { map } = g.current, h = map.houses.list.find((q) => wiring(q) && q.m < 3), p = [...g.players.values()][0]; Object.assign(p.s, by(h, wiring(h).switches[0]), { grounded: true, dead: false, act: 0, id: p.id }); map.cars.length = 0; const use = () => step(map, p.s, { mx: 0, mz: 0, yaw: 0, pitch: 0, buttons: 0, cmd: CMD.USE, at: 0 });
  use(); assert.ok(!h.dark, 'a bot'); p.bot = null; use(); assert.equal(h.dark, true); assert.ok(!lights(h));
  const there = load(), told = () => tellDark(there, readDark(new Reader(writeDark(new Writer(64), map).bytes()))); assert.equal(told().length, 1); assert.equal(told().length, 0); assert.ok(there.houses.list[map.houses.list.indexOf(h)].dark); p.s.act = 0; use(); assert.ok(!h.dark); assert.equal(told().length, 1);
});
test('a house of which too much is gone has no power', () => {
  const map = load(), h = map.houses.list.find(wiring); assert.ok(powered(h)); change(map, h, h.b.map((_, n) => [n, GONE, 0]).filter((_, n) => n % 2)); assert.ok(!powered(h) && !lights(h)); change(map, h, h.b.map((_, n) => [n, WHOLE, 0])); assert.ok(lights(h));
});
test('three bullets into the red barrel, or a blast, and it goes up, with the ones beside it; later they are back', () => {
  const g = begun(), q = g.barrels.all(); assert.equal(q.length, 4); const [a] = q, b = q.find((o) => o !== a && Math.hypot(o.x - a.x, o.z - a.z) < 5), run = (n) => { for (let t = 0; t < n; t++) { g.tick++; g.barrels.update(); } }; for (const p of g.players.values()) p.alive = false;
  g.barrels.bullet(a.h, a.h.b[a.n], a.x + 1.5, a.z, null); for (let k = 0; k < 2; k++) g.barrels.bullet(a.h, a.h.b[a.n], a.x, a.z, null); run(30); assert.ok(g.barrels.there(a)); g.barrels.bullet(a.h, a.h.b[a.n], a.x, a.z, null); run(30); assert.ok(!g.barrels.there(a) && !g.barrels.there(b)); run(121 * 60); assert.ok(g.barrels.there(a) && g.barrels.there(b));
  const c = q.find((o) => o !== a && o !== b); g.combat.blast(BOOM.grenade, c.x + 1, c.y, c.z, null); run(30); assert.ok(!g.barrels.there(c));
});

import { fixtures, roomLighting, readFixtures, setBroken, tellFixtures, writeFixtures } from '../shared/lights.js';
import { blastLights, shootLights } from '../server/lighting.js';
import { BLASTS } from '../shared/blast.js';
import { newCar, toWorld as carPoint } from '../shared/car.js';
import { readCars, writeCars } from '../shared/protocol.js';
import { blankMap } from '../shared/terrain.js';
import { spawnSoldier } from '../shared/sim.js';

test('individual fixture damage survives switches and late joins, then clears on a new battle', () => {
  const g = begun(), map = g.current.map, { list } = fixtures(map);
  const a = list.find(f => f.h && wiring(f.h).lamps.length > 1), b = list.find(f => f !== a && f.h === a.h);
  shootLights(map, a.x,a.y-1,a.z, a.x,a.y,a.z, .5);
  assert.ok(!a.broken, 'stopped before the fixture');
  shootLights(map, a.x,a.y-1,a.z, a.x,a.y,a.z, 1);
  a.h.dark = true;
  a.h.dark = false;
  assert.ok(a.lamp.broken && !b.lamp.broken && lights(a.h));
  const remote = load(), snapshot = () => readFixtures(new Reader(writeFixtures(new Writer(256), map).bytes()));
  let flashes = 0;
  for (let i=0; i<2; i++) tellFixtures(remote, snapshot(), () => flashes++);
  assert.equal(flashes, 1);
  assert.ok(fixtures(remote).list[list.indexOf(a)].broken);
  g.battle.begin();
  tellFixtures(remote, snapshot());
  assert.ok(!a.broken && !fixtures(remote).list[list.indexOf(a)].broken);
});
test('a bullet takes out only one head on a pole, a nearby blast can break both', () => {
  const g = begun(), map = g.current.map, pole = fixtures(map).floods[5], [a,b] = pole.heads;
  g.combat.bullets.push({ by: [...g.players.values()][0], gun: 1, back: 0, t: 0, gone: 0,
    x:a.x+pole.dx*3, y:a.y, z:a.z+pole.dz*3, vx:-pole.dx*300, vy:0, vz:-pole.dz*300 });
  g.combat.update();
  assert.ok(a.broken && !b.broken);
  setBroken(a,false);
  blastLights(map, BLASTS[BOOM.grenade], a.x, a.y-.8, a.z);
  assert.ok(a.broken && b.broken);
});
test('headlights use the car pose and replicate independently of occupied seats', () => {
  const map = blankMap(512), g = new Game({map,hash:'x'}), c = newCar(map,0,0,Math.PI/2);
  map.cars = [c];
  const p = g.add('Ada', null), [x,y,z] = carPoint(c,[.78,.99,2.36]);
  g.combat.bullets.push({ by:p, gun:1, back:0, t:0, gone:0, x:x+4,y,z,vx:-400,vy:0,vz:0 });
  g.combat.update();
  assert.equal(c.brokenLights,1);
  c.seats[0] = 4;
  const [copy] = readCars(new Reader(writeCars(new Writer(128),[c], id=>id===4).bytes()));
  assert.equal(copy.botSeats,1);
  assert.equal(copy.brokenLights,1);
});
test('a shot at the shoulder lamp breaks it until respawn', () => {
  const map = blankMap(512), g = new Game({map,hash:'x'}), p = g.add('Ada',null), q = g.add('Bo',null);
  g.combat.fresh(q); q.alive = true;
  Object.assign(q.s,{x:0,y:0,z:0,yaw:0,weapon:4});
  g.combat.bullets.push({by:p,gun:1,back:0,t:0,gone:0,x:-.175,y:1.44,z:5,vx:0,vy:0,vz:-400});
  g.combat.update();
  assert.ok(q.s.lightBroken);
  spawnSoldier(q.s,map);
  assert.ok(!q.s.lightBroken);
});

test('stacked village lamps light only their own storey', () => {
  const map = load(), h = map.houses.list.find(h => h.n === 3 && wiring(h)?.lamps.length === 3);
  const bulbs = fixtures(map).list.filter(f => f.h === h);
  const { x, z } = bulbs[0].lamp;
  for (let i = 0; i < 3; i++) {
    setBroken(bulbs[i], true);
    const room = roomLighting(h);
    for (let level = 0; level < 3; level++) assert.equal(room.intensity(level, x, z), level > i ? 1 : 0);
    assert.equal(room.openings.length, 0);
  }
  setBroken(bulbs[1], false);
  assert.equal(roomLighting(h).intensity(1, x, z), 1);
  assert.equal(roomLighting(h).intensity(0, x, z), 0);
});

test('a working lamp across an interior partition cannot keep a broken lamp’s room lit', () => {
  const map = load(), h = map.houses.list.find(h => h.n === 1 && h.b.some(b => b.k === K.inner_wall));
  const [a,b] = fixtures(map).list.filter(f => f.h === h);
  setBroken(a, true);
  const room = roomLighting(h);
  assert.equal(room.intensity(0, a.lamp.x, a.lamp.z), 0);
  assert.equal(room.intensity(0, b.lamp.x, b.lamp.z), 1);
  assert.ok(room.openings.every(o => o.x >= 0));
  const removed = h.b.flatMap((block,i) => [K.inner_wall,K.inner_door].includes(block.k) ? [[i,GONE,0]] : []);
  change(map, h, removed);
  assert.ok(roomLighting(h).intensity(0, a.lamp.x, a.lamp.z) > 0);
});

test('night visibility follows room power, bulb damage and both floodlight heads', () => {
  const g=begun(), map=g.current.map, bots=g.battle.bots;
  bots.sunY=-.3;
  const {list,floods}=fixtures(map);
  const a=list.find(f=>f.h?.m<3 && f.lamp.y<3);
  const s={x:a.x,y:a.h.y,z:a.z};
  const lit=bots.exposure(s);
  assert.ok(lit>1.3);
  a.h.dark=true;
  assert.ok(bots.exposure(s)<lit);
  a.h.dark=false;
  setBroken(a,true);
  assert.ok(bots.exposure(s)<lit);
  setBroken(a,false);
  assert.equal(bots.exposure(s),lit);
  const f=floods[5], at={x:f.x+f.dx*4,z:f.z+f.dz*4,y:f.y-9.7};
  const full=bots.exposure(at);
  setBroken(f.heads[0],true);
  const half=bots.exposure(at);
  setBroken(f.heads[1],true);
  const off=bots.exposure(at);
  assert.ok(full>half && half>off,JSON.stringify({full,half,off}));
});
