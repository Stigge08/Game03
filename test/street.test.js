import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Reader, Writer } from '../fieldkit/wire/codec.js';
import { decodeMap } from '../shared/terrain.js';
import { offRoad } from '../shared/trees.js';
import { fixtures, readFixtures, resetFixtures, tellFixtures, wiring, writeFixtures } from '../shared/lights.js';
import { houseDusk, streetOn, streetPower } from '../shared/street.js';
import { sunAt } from '../shared/weather.js';
import { collide, MOVE } from '../shared/sim.js';
import { shootLights, blastLights } from '../server/lighting.js';
import { BLASTS, BOOM } from '../shared/blast.js';
import { Game } from '../server/game.js';
import { Testing } from '../server/testing.js';

const file = readFileSync(new URL('../maps/official/valley.g3map',import.meta.url));
const load = () => decodeMap(new Uint8Array(file));

test('Valley streetlights are deterministic, beside roads and at both bases and every flag', () => {
  const map = load(), { streets } = fixtures(map);
  assert.deepEqual(streets,fixtures(load()).streets);
  const close = (at,d) => streets.filter(f => Math.hypot(f.px-at.x,f.pz-at.z)<d).length;
  for (const p of map.meta.battle.flags) assert.ok(close(p,9)>=2);
  for (const p of map.meta.battle.bases) assert.ok(close(p,75)>=3);
  for (const lamp of streets) assert.ok(offRoad(map.meta.roads,lamp.px,lamp.pz) >= .55);
  for (const road of map.meta.roads.slice(1)) {
    for (let i=1;i<road.length;i+=2) assert.ok(close({x:road[i],z:road[i+1]},40), 'unlit route at '+road[i]+','+road[i+1]);
  }
});

test('streetlights sequence outward before homes and go dark by sunrise', () => {
  const map = load(), {streets} = fixtures(map);
  const times = map.houses.list.filter(wiring).map(houseDusk);
  assert.ok(new Set(times).size > 10);
  assert.ok(Math.min(...times)>streets.at(-1).dusk);
  for (let i=1;i<streets.length;i++) {
    assert.ok(streets[i-1].distance<=streets[i].distance);
    assert.ok(streets[i-1].dusk<streets[i].dusk);
  }
  const count = hour => streets.filter(f=>streetOn(f,sunAt(hour)[1])).length;
  assert.equal(count(12),0);
  assert.ok(count(20.74)>0 && count(20.74)<streets.length);
  assert.equal(count(23),streets.length);
  assert.equal(count(5.5),0);
});

test('a destroyed streetlight removes exposure, stays out for late joiners and returns next round', () => {
  const map=load(), game=new Game({hash:'x',map},{battle:8}), bots=game.battle.bots;
  const {streets} = fixtures(map), f=streets[0];
  const s = {x:f.x+f.dx*1.6,z:f.z+f.dz*1.6,y:f.ground};
  bots.sunY = sunAt(23)[1];
  assert.ok(streetPower(f,s.x,s.z)>.99);
  assert.ok(bots.exposure(s)>1.3);
  shootLights(map,s.x,s.y+1,s.z,f.x,f.y,f.z,1);
  assert.ok(f.broken && !streets[1].broken);
  assert.equal(bots.exposure(s),1);
  const remote=load();
  tellFixtures(remote,readFixtures(new Reader(writeFixtures(new Writer(128),map).bytes())));
  assert.ok(fixtures(remote).streets[0].broken);
  resetFixtures(map);
  assert.ok(streetOn(f,bots.sunY));
  blastLights(map,BLASTS[BOOM.grenade],f.x,f.y-.5,f.z);
  assert.ok(f.broken);
  const [x,z]=collide(map,s,f.px,f.pz,1.8);
  assert.ok(Math.hypot(x-f.px,z-f.pz)>MOVE.radius);
  const t=new Testing(game);
  assert.ok(t.streetTest({s:{hp:100}},true).dusk);
  assert.ok(!f.broken);
});

import { newCar } from '../shared/car.js';
import { newTank } from '../shared/tank.js';
import { knockPosts } from '../server/garage.js';
import { advanceFall } from '../public/js/render/falling.js';

test('car bumper and reversing tank flatten posts, including a shot-out lamp', () => {
  const map=load(), remote=load(), f=fixtures(map).streets[0];
  const sync = () => tellFixtures(remote,readFixtures(new Reader(writeFixtures(new Writer(256),map).bytes())));
  for (const [make,d,v,dir] of [[newCar,2.7,6,0],[newTank,-3.74,-2,128]]) {
    const c=make(map,f.px,f.pz-d,0);
    knockPosts(map,c);
    assert.ok(f.down==null);
    if (dir) shootLights(map,f.x,f.y-1,f.z,f.x,f.y,f.z,1);
    c.vz=v;
    knockPosts(map,c);
    assert.equal(f.down,dir);
    assert.ok(f.broken);
    sync();
    assert.equal(fixtures(remote).streets[0].down,dir);
    const [x,z]=collide(map,{y:f.ground},f.px,f.pz,1.8);
    assert.equal(x,f.px);
    assert.equal(z,f.pz);
    resetFixtures(map);
    sync();
    assert.ok(fixtures(remote).streets[0].down==null);
  }
});

test('falling streetlight lands once and settles after the bounce', () => {
  const f={a:.02,v:1.15,tall:6.4,end:Math.PI/2};
  let hits=0;
  for(let i=0;i<240;i++) if(advanceFall(f,1/60)) hits++;
  assert.equal(hits,1);
  assert.ok(f.still);
  assert.equal(f.a,f.end);
});
