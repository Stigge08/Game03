import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blankMap, decodeMap } from '../shared/terrain.js';
import { TICKETS, drops, friends, readBattle, writeBattle } from '../shared/battle.js';
import { knock, spawnSoldier } from '../shared/sim.js';
import { asTold, newCar, seatFor } from '../shared/car.js';
import { C, EV, readEvent, writeFlag, writePlace } from '../shared/protocol.js';
import { Reader, Writer } from '../fieldkit/wire/codec.js';
import { Game } from '../server/game.js';
import { Nav } from '../server/nav.js';

const dice = (n = 11) => () => { n = (n * 1103515245 + 12345) & 0x7fffffff; return n / 0x7fffffff; };
const flat = () => { const m = blankMap(1024); m.meta.course = null; m.meta.spawn = { x: 0, z: 0 }; return m; };
const match = (battle = 2, map = flat()) => { const g = new Game({ hash: 'x', map }, { cars: false, battle, luck: dice() }); g.battle.fill = () => {}; const add = (team, x, z) => { const p = g.add(`p${g.players.size}`, null); p.team = p.s.team = team; g.battle.clean(p); g.spawn(p, null); Object.assign(p.s, { x, z, y: 0 }); p.safeTill = 0; return p; }; return { g, b: g.battle, map, add, run: (s) => { for (let i = 0; i < s * 60; i++) g.update(); } }; };
test('the way there goes round water and never through it', () => {
  const m = flat(); for (let j = 0; j < m.n; j++) for (let i = 0; i < m.n; i++) { const x = i * 2 - m.half, z = j * 2 - m.half; if (Math.abs(z - 40) < 9 && x < 60) { m.h[j * m.n + i] = -4; m.w[j * m.n + i] = 0; } }
  const nav = new Nav(m), f = nav.field(0, 100); assert.ok(!nav.open(0, 40)); let x = 0, z = 0, far = 0; for (let k = 0; k < 200; k++) { const n = nav.next(f, x, z, 1); if (!n) break; [x, z] = n; far = Math.max(far, x); assert.ok(nav.open(x, z)); } assert.ok(Math.hypot(x, z - 100) < 6, `${x} ${z}`); assert.ok(far > 56, 'round the end of it');
});
test('friends can’t hurt each other; the enemy can, and one’s own grenade', () => {
  const { g, add } = match(), a = add(1, 0, 0), b = add(1, 2, 0), c = add(2, -2, 0); assert.ok(friends(a, b) && !friends(a, c) && !friends(a, a)); assert.ok(!friends({ team: 0 }, { team: 0 }), 'no sides: everyone for himself');
  g.combat.blast(1, 0, 0.2, 0.5, a); assert.equal(b.s.hp, 100); assert.ok(c.s.hp < 100); assert.ok(a.s.hp < 100);
});
test('bringing down an enemy counts once, and only a death costs a ticket', () => {
  const { g, b, add } = match(), a = add(1, 0, 0), c = add(2, 9, 0); g.combat.harm(c, a, 120, 0); assert.equal(a.kills, 1); assert.equal(b.tickets[2], TICKETS); g.combat.harm(c, a, 200, 0); assert.equal(a.kills, 1); assert.equal(c.falls, 1); assert.equal(b.tickets[2], TICKETS - 1);
  const d = add(1, 20, 0); knock(g.current.map, d.s); assert.equal(g.combat.fallen(Object.assign(c, { alive: true })), null, 'nobody helps the enemy up');
});
test('a flag: taken by standing at it, lost to the other side, not taken while both are there', () => {
  const { b, add, run } = match(), f = b.flags[2], a = add(1, f.x, f.z); run(12); assert.equal(f.owner, 1); assert.equal(f.hold, -100); assert.equal(a.score, 250); assert.equal(drops(b, 1).length, 2); assert.equal(drops(b, 2).length, 1);
  const c = add(2, f.x + 200, f.z); c.s.x = f.x; run(3); assert.equal(f.owner, 1, 'both there'); a.s.x += 200; run(24); assert.equal(f.owner, 2);
  const p = b.where(c, { x: f.x, z: f.z }), q = b.where(a, { x: f.x, z: f.z }); assert.ok(Math.hypot(p.x - f.x, p.z - f.z) < 30); assert.ok(Math.hypot(q.x - b.bases[0].x, q.z - b.bases[0].z) < 30, 'only where one’s own side is');
});
test('the side without tickets loses, and a new battle begins', () => { const { b, add, run } = match(); add(1, 0, 0); const [north, south] = b.bases; b.tickets[2] = 0; run(0.1); assert.equal(b.winner, 1); run(31); assert.equal(b.winner, 0); assert.equal(b.tickets[2], TICKETS); assert.deepEqual(b.bases, [south, north], 'the sides change ends'); });
test('bots fill the empty places, make room for people, and fight a battle', () => {
  const g = new Game({ hash: 'x', map: flat() }, { cars: false, battle: 16, luck: dice(5) }), b = g.battle; for (let i = 0; i < 61; i++) g.update(); assert.deepEqual([b.count(1), b.count(2)], [8, 8]); const p = g.add('Ada', null); b.enlist(p); for (let i = 0; i < 121; i++) g.update(); assert.equal(b.count(p.team), 8); assert.equal(b.count(p.team, true), 7);
  for (let i = 0; i < 60 * 150; i++) g.update(); assert.ok(b.flags.filter((f) => f.owner).length >= 3, 'flags taken'); assert.ok(b.tickets[1] + b.tickets[2] < TICKETS * 2 - 5, 'someone died');
  for (const q of g.players.values()) for (const k of ['x', 'y', 'z', 'yaw']) assert.ok(Number.isFinite(q.s[k]));
});
test('the enemy’s car is shut; over the wire', () => {
  const m = flat(), c = newCar(m, 0, 0, 0); m.cars = [c]; m.teamOf = (id) => (id === 7 ? 2 : 1); const s = { id: 1, team: 1, x: 1.8, y: 0, z: 0.2 };
    c.box = asTold(c); assert.ok(seatFor(m, s)); c.seats[0] = 7; assert.equal(seatFor(m, s), null); c.seats[0] = 5; assert.ok(seatFor(m, s));
    const b = { winner: 2, left: 9, tickets: [0, 250, 3], bases: [{ x: 1, z: 2 }, { x: 3, z: 4 }], flags: [{ x: 8, z: -8, owner: 1, hold: -100 }] }, w = new Writer(99); writeBattle(w, b); assert.deepEqual(readBattle(new Reader(w.bytes())), b); assert.equal(readBattle(new Reader(writeBattle(new Writer(4), null).bytes())), null);
    const e = new Writer(9); writeFlag(e, 2, 0, 1); assert.deepEqual(readEvent(new Reader(e.bytes())), { type: EV.FLAG, flag: 2, team: 0, by: 1 });
});

test('bots who land in a mountain stream or on a river bank find the way back', async () => {   // (none sees another, or they lie there shot)
  let a = 5; const luck = () => { a = (a * 16807) % 2147483647; return a / 2147483647; }, b = readFileSync(new URL('../maps/official/valley.g3map', import.meta.url)), map = await decodeMap(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), g = new Game({ hash: 'x', map }, { battle: 8, luck }), { nav, ways } = g.battle;
  for (let t = 0; t < 70; t++) g.update();
  const spots = [[368, -251], [372, -248], [270, -303], [-43, -258]], who = [...g.players.values()].slice(0, 8); assert.equal(who.length, 8);
  g.battle.bots.see = () => {}; who.forEach((p, i) => { const [x, z] = spots[i % 4]; g.spawn(p, null); spawnSoldier(p.s, map, [0, 0], { x, z, yaw: 0 }); });
  for (let t = 0; t < 2400; t++) { g.update(); who.forEach((p, i) => { const [x, z] = spots[i % 4]; if (Math.hypot(p.s.x - x, p.s.z - z) > 25 && ways[0][nav.at(p.s.x, p.s.z)] < Infinity) p.out = true; }); }
  who.forEach((p, i) => assert.ok(p.out, `one is still near ${spots[i % 4]}: ${p.s.x.toFixed(0)} ${p.s.z.toFixed(0)}`));
});

test('live contributions survive a class change and a return but end with the battle', () => {
  const { g, b, add } = match(4);
  const a = add(1, 0, 0), helper = add(1, 2, 0), victim = add(2, 9, 0);
  helper.key = 'returning';
  helper.s.kit = 3;
  g.combat.harm(victim, helper, 30, 0);
  helper.s.kit = 1;
  g.combat.harm(victim, a, 80, 0);
  g.combat.harm(victim, a, 200, 0);
  assert.equal(helper.stats[3].assists, 1);
  assert.equal(a.stats[0].kills, 1);
  assert.equal(victim.stats[0].deaths, 1);
  b.remember(helper);
  g.players.delete(helper.id);
  const returning = g.add('returned', null);
  returning.key = helper.key;
  b.enlist(returning);
  assert.equal(returning.stats[3].assists, 1);
  b.fresh();
  assert.deepEqual(returning.stats, {});
});

test('reviewing the podium holds only the reader out of combat until READY', () => {
  const { g, b, add } = match();
  const reader = add(1,0,0), other = add(2,10,0);
  const review = new Writer().u8(C.REVIEW).bytes();
  g.message(other,review);
  assert.ok(!other.review, 'cannot use review in a live round');
  b.winner = 1;
  g.message(reader,review);
  b.again();
  assert.equal(reader.alive,false);
  assert.equal(other.alive,true);
  assert.equal(b.winner,0);
  g.message(reader,writePlace(new Writer().u8(C.READY).str(g.current.hash).u8(1),null).bytes());
  assert.equal(reader.alive,true);
  assert.equal(reader.s.kit,1);
  b.again();
  assert.equal(reader.alive,true,'review applies once');
});

test('enemy helmet and headshot earn separate ribbons, friendly helmet earns neither', () => {
  const { g,add } = match(4);
  const a = add(1,0,0), friend = add(1,1,1), enemy = add(2,8,0);
  const hit = (p) => g.combat.wound(p,a,{},8,{part:'head',arm:0},{vx:1,vz:0});
  friend.s.helmet = enemy.s.helmet = true;
  hit(friend);
  assert.deepEqual(a.stats,{});
  hit(enemy);
  assert.equal(a.stats[0].helmets,1);
  assert.equal(a.kills,0);
  hit(enemy);
  assert.equal(a.stats[0].heads,1);
  assert.equal(a.kills,1);
  assert.equal(Object.keys(a.awards.earned).length,2);
});
