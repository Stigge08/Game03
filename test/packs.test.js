import test from 'node:test';
import assert from 'node:assert/strict';
import { blankMap } from '../shared/terrain.js';
import { Game } from '../server/game.js';
import { BTN, CMD, canTake, newSoldier, outfit, spawnSoldier, step } from '../shared/sim.js';
import { AMMO, MEDPACK, PACKS, TOOL, readPacks } from '../shared/packs.js';
import { CLASSES } from '../shared/classes.js';
import { GUNS, LOBS, gunId, gunIn } from '../shared/weapons.js';
import { BLASTS, BOOM } from '../shared/blast.js';
import { bulletOf, fly, lost } from '../shared/bullets.js';
import { glassUp, shines } from '../shared/glint.js';
import { newCar } from '../shared/car.js';
import { readPlayers, readSelf, writePacks, writePlayer, writeSelf } from '../shared/protocol.js';
import { Orders } from '../public/js/controls.js';
import { Reader, Writer } from '../fieldkit/wire/codec.js';

const flat = () => { const m = blankMap(1024); m.meta.course = null; m.meta.spawn = { x: 0, z: 0 }; return m; };
const idle = { seq: 0, mx: 0, mz: 0, yaw: 0, pitch: 0, buttons: 0, cmd: 0 }, dice = (s = 7) => () => (s = (s * 16807) % 2147483647) / 2147483647;
// a match without bots: people of two sides where we want them
function match(...who) {
  const map = flat(), g = new Game({ hash: 'x', map }, { cars: false, luck: dice() }), all = who.map(([team, kit, x, z]) => { const p = g.add('A', null); p.team = p.s.team = team; p.kit = kit; g.spawn(p, null); outfit(p.s, kit); Object.assign(p.s, { x, z, y: 0 }); p.safeTill = 0; return p; });
  const run = (n, inputs = []) => { for (let t = 0; t < n; t++) { g.update(); all.forEach((p, i) => { if (p.alive && !p.s.dead) step(map, p.s, { ...idle, ...inputs[i], ...(typeof inputs[i] === 'function' ? inputs[i](t) : {}) }, (b) => g.combat.shoot(p, b, 0)); }); } }; return { g, map, all, run };
}
const lay = (t) => ({ cmd: t === 0 ? CMD.TOOL : 0, buttons: t > 60 && t % 20 < 10 ? BTN.FIRE : 0 });

test('each class has its own launcher and tool, or none, and the wheel passes only what he has', () => {
  assert.deepEqual(CLASSES.map((c) => c.launcher), [LOBS, LOBS, 3, 0, 3]); assert.deepEqual(CLASSES.map((c) => c.tool), [4, MEDPACK, AMMO, 0, 3]);
  CLASSES.forEach((c, k) => { const s = Object.assign(newSoldier(k), { weapon: 1 }); assert.equal(canTake(s, 3), k !== 3); assert.equal(canTake(s, 4), k !== 3); assert.equal(gunIn(s, 3)?.name, k === 3 ? undefined : k === 2 || k === 4 ? 'Rocket launcher' : 'Grenade launcher'); assert.equal(gunId({ ...s, weapon: 3 }), c.launcher); const o = new Orders(s), seen = new Set(); for (let n = 0; n < 7; n++) { o.turn(1); seen.add(o.want); s.weapon = o.want; o.want = null; } assert.deepEqual([...seen].sort(), [[1, 10, 2, 3, 4], [1, 2, 3, 4], [1, 2, 3, 4], [1, 10, 2, 5], [1, 2, 3, 4]][k]); });
});
test('five classes fit on the wire, with the call, the helmet and the glint beside them', () => {
  for (const kit of [0, 3, 4, 7]) for (const helmet of [true, false]) { const p = { id: 1, lastSeq: 0, alive: true, name: 'A', spotted: helmet, s: Object.assign(newSoldier(), { kit, helmet, call: 4, air: 3 }) }, w = new Writer(400); writeSelf(w, p); const s = readSelf(new Reader(w.bytes())).s; assert.deepEqual([s.kit, s.helmet, s.call, s.air], [kit, helmet, 4, 3]); const v = new Writer(200).u8(1); writePlayer(v, p); const q = readPlayers(new Reader(v.bytes())).get(1); assert.deepEqual([q.kit, q.helmet, q.spotted, q.air, q.glass], [kit, helmet, helmet, 3, false]); }
});
test('the medpack: put down with fire, the gun comes back, and only his own side is healed, up to what it holds', () => {
  const { g, all: [medic, mate, foe], run } = match([1, 1, 0, 0], [1, 0, 2, 0], [2, 0, -2, 0]); mate.s.hp = foe.s.hp = 40; mate.hurtAt = foe.hurtAt = 1e9; run(100, [lay]); assert.equal(g.packs.list.length, 1); assert.equal(g.packs.list[0].kind, MEDPACK); assert.ok(medic.s.wait > 0); run(90); assert.equal(medic.s.weapon, 1, 'the gun is back');
  assert.equal(mate.s.hp, 40, 'not while he is being shot at'); mate.hurtAt = g.tick - 70; foe.hurtAt = 1e9; run(120); assert.ok(mate.s.hp > 60 && mate.s.hp < 68, `${mate.s.hp}`); assert.equal(foe.s.hp, 40); run(400, [lay]); assert.equal(g.packs.list.length, 1, 'not before it is ready again');
  g.packs.list[0].left = 3; mate.s.hp = 50; mate.hurtAt = g.tick - 70; run(60); assert.equal(g.packs.list.length, 0, 'empty'); assert.ok(mate.s.hp <= 54);
});
test('the ammo pack fills all he carries, the launcher and grenades more slowly, and never past what he may have', () => {
  const { g, all: [, mate], run } = match([1, 2, 0, 0], [1, 0, 2, 0]), s = mate.s; Object.assign(s, { spare: 0, spare2: 0, spare3: 0, nades: 0 }); run(100, [lay]); run(60); assert.equal(g.packs.list[0]?.kind, AMMO); assert.ok(s.spare >= 30 && s.spare3 === 0); run(75 * 24); assert.deepEqual([s.spare, s.spare2, s.spare3, s.nades], [CLASSES[0].gun.spare, GUNS[2].spare, CLASSES[0].rockets, CLASSES[0].nades]);
  const w = new Writer(200); writePacks(w, [{ id: 3, kind: AMMO, team: 2, x: 1, y: 5, z: -4, left: 15 }]); const [q] = readPacks(new Reader(w.bytes())); assert.deepEqual([q.id, q.kind, q.team, q.left], [3, AMMO, 2, 50]); assert.ok(PACKS[AMMO].lasts > PACKS[AMMO].wait);
});
test('the grenade launcher: an arc, weaker than a rocket, and several hits for a car', () => {
  const m = flat(), s = Object.assign(newSoldier(0), { weapon: 3, y: 0, aimPitch: 0.1 }), b = bulletOf(m, s, 1, true); assert.equal(b.gun, LOBS); let met = null, top = 0; while (!met && !lost(m, b)) { met = fly(m, b, 1 / 60); top = Math.max(top, b.y); } assert.ok(met && met.z > 70 && met.z < 140 && top > 3, `${met?.z} ${top}`);
  const r = BLASTS[BOOM.rocket], n = BLASTS[BOOM.launched]; assert.equal(GUNS[LOBS].blast, BOOM.launched); assert.ok(n.damage < r.damage && n.reach < r.reach && n.breaks[1] < r.breaks[1] / 1.8);
  const { g, map, all: [p] } = match([1, 0, 40, 40]); map.cars.push(newCar(map, 0, 0, 0)); const c = map.cars[0]; let hits = 0; while (c.hp > 0 && hits < 20) { g.combat.blast(BOOM.launched, c.x, c.y + 0.9, c.z, p, true); hits++; } assert.ok(hits >= 3 && hits <= 6, `${hits} hits`);
});
test('the glint: only looking through the long rifle, only near its line, and never close by', () => {
  const m = flat(), s = newSoldier(3); s.id = 1; spawnSoldier(s, m); s.weapon = 1; for (let t = 0; t < 40; t++) step(m, s, { ...idle, buttons: BTN.FIRE }); assert.ok(!glassUp(s), 'from the hip'); for (let t = 0; t < 40; t++) step(m, s, { ...idle, buttons: BTN.AIM }); assert.ok(glassUp(s)); const o = newSoldier(0); Object.assign(o, { weapon: 1, aim: true, up: 60, buttons: BTN.AIM }); assert.ok(!glassUp(o));
  const at = (d, deg) => shines(s, s.x + Math.sin(deg * Math.PI / 180) * d, s.y + 1.6, s.z + Math.cos(deg * Math.PI / 180) * d); assert.equal(at(200, 0), 1); assert.equal(at(400, 1), 1); assert.ok(at(200, 4) > 0.2 && at(200, 4) < 0.8); assert.equal(at(200, 9), 0); assert.equal(at(200, 180), 0); assert.equal(at(15, 0), 0);
  const v = new Writer(200).u8(1); writePlayer(v, { id: 1, name: 'A', alive: true, s }); assert.equal(readPlayers(new Reader(v.bytes())).get(1).glass, true);
});

import { Controls } from '../public/js/controls.js';
import { nearGrenade, FUSE } from '../shared/blast.js';
import { evadeGrenades } from '../server/bots.js';

test('slot four immediately drops the correct pack in front and keeps the selected weapon', () => {
  for (const [kit,weapon] of [[1,2],[2,3]]) {
    const {g,all:[p],run}=match([1,kit,0,0]);
    const s=p.s, orders=new Orders(s);
    run(100,[t=>({cmd:t ? 0 : CMD.HANDS+weapon})]);
    assert.equal(s.weapon,weapon);
    Controls.prototype.do.call({orders},'take',4);
    const cmd=orders.input(idle).cmd;
    assert.equal(cmd,CMD.DROP_PACK);
    run(1,[{cmd,yaw:Math.PI/2}]);
    const q=g.packs.list[0];
    assert.equal(q.kind,kit);
    assert.ok(Math.abs(q.x-s.x-.9)<.01 && Math.abs(q.z-s.z)<.01);
    assert.equal(s.weapon,weapon);
    run(10,[{cmd}]);
    assert.equal(g.packs.list[0].id,q.id);
    assert.equal(s.weapon,weapon);
  }
  for(const kit of [0,3,4]) {
    const {g,run}=match([1,kit,0,0]);
    run(60,[{cmd:CMD.DROP_PACK}]);
    assert.equal(g.packs.list.length,0);
  }
});

test('grenade warning precedes bot evasion even when an old grenade just entered range', () => {
  const p={id:1,bot:{},s:{x:0,y:0,z:0,yaw:0}}, g={x:10,y:0,z:0,t:1.5};
  assert.equal(nearGrenade(p.s,g),false);
  assert.equal(evadeGrenades(p,[g],0),null);
  g.x=4;
  assert.ok(nearGrenade(p.s,g));
  assert.equal(evadeGrenades(p,[g],100),null);
  assert.equal(evadeGrenades(p,[g],145),null);
  assert.deepEqual(evadeGrenades(p,[g],190),[-4,0]);
  g.t=FUSE;
  assert.equal(evadeGrenades(p,[g],191),null);
});
