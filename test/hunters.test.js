// Bots against vehicles and bases (server/hunters.js): that they do it, and that it stays fun to drive
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blankMap, decodeMap, heightAt } from '../shared/terrain.js';
import { CELL_TREES } from './trees-at.js';
import { aloft, newHeli } from '../shared/heli.js';
import { newTank } from '../shared/tank.js';
import { PACE } from '../server/hunters.js';
import { Game } from '../server/game.js';

const dice = (n = 11) => () => { n = (n * 1103515245 + 12345) & 0x7fffffff; return n / 0x7fffffff; }, ASSAULT = 0, SUPPORT = 2;
function field(seed = 11) {
  const map = blankMap(1024); map.meta.course = null; map.meta.spawn = { x: 0, z: 0 }; map.meta.battle = { bases: [{ x: -300, z: 0 }, { x: 300, z: 0 }], flags: [0, 60, -60, 120, -120].map((x) => ({ x, z: 60 })) }; map.trees = CELL_TREES(map, []);
  const g = new Game({ hash: 'x', map }, { cars: false, battle: 2, luck: dice(seed) }); g.battle.fill = () => {}; map.cars = [newTank(map, 0, 0, 0)]; g.garage.told(); g.battle.open(); map.cars.length = 0; const shots = [], shoot = g.combat.shoot.bind(g.combat); g.combat.shoot = (p, b, k) => { if (p.s.weapon === 3) shots.push(g.tick); return shoot(p, b, k); };
  const add = (c) => { c.idle = c.alone = 0; map.cars.push(c); g.garage.told(); return c; }, bot = (kit, x, z) => { g.battle.bots.kit = () => kit; const p = g.battle.bots.add(2); Object.assign(p.s, { x, z, y: 0 }); p.safeTill = 0; p.bot.yaw = Math.atan2(-x, -z); p.bot.bold = 0.9; return p; };
  const person = (c) => { const p = g.add('Ada', null); p.team = p.s.team = 1; g.battle.clean(p); g.spawn(p, null); p.safeTill = 0; c.seats[0] = p.id; Object.assign(p.s, { ride: map.cars.indexOf(c) + 1, seat: 0, weapon: c.kind === 1 ? 6 : 8 }); return p; };
  return { g, map, add, bot, person, shots, run: (s, each) => { for (let i = 0; i < s * 60; i++) { g.update(); if (each?.()) return true; } return false; } };
}
test('a rocket launcher is used against a tank: not at once, and it does hit in the end', () => {
  const { g, add, bot, person, shots, run } = field(), c = add(newTank(field().map, 0, 0, 0)); person(c); const p = bot(SUPPORT, 5, 58); run(60, () => { p.s.hp = 100; return c.hp < 90; }); assert.ok(shots.length && shots[0] - 0 > PACE({ kind: 2 }).first * 60, `first after ${shots[0]} ticks`); assert.ok(c.hp < 90, `${shots.length} rockets, ${c.hp} left`);
});
test('six of them are hardly worse than one: they share a clock, and a tank that only stands there lives a while', () => {
  let lived = []; for (const seed of [3, 7, 12]) { const { map, add, bot, person, shots, run } = field(seed), c = add(newTank(map, 0, 0, 0)); person(c); const all = [0, 1, 2, 3, 4, 5].map((k) => bot(SUPPORT, k * 9 - 22, 58)); let t = 0; run(120, () => { for (const p of all) p.s.hp = 100; t++; return c.hp <= 0; }); lived.push(t / 60); for (let k = 1; k < shots.length; k++) assert.ok(shots[k] - shots[k - 1] > 300, `${shots[k] - shots[k - 1]} ticks between two`); } assert.ok(Math.min(...lived) > 30, `lived ${lived}`);
});
test('a helicopter that keeps moving is hardly ever hit', () => {
  let hits = 0, n = 0; for (const seed of [3, 4, 5, 6]) { const { map, add, bot, person, shots, run } = field(seed), c = add(aloft(map, newHeli(map, 0, 0, 0), 0, 32, 0, 0)); person(c); for (let k = 0; k < 4; k++) bot(SUPPORT, k * 12 - 18, 60).bot.skill = 1; let a = 0, was = 100; run(60, () => { a += 0.0083; Object.assign(c, { x: Math.sin(a) * 50, z: Math.cos(a) * 50, y: 32, vx: Math.cos(a) * 25, vz: -Math.sin(a) * 25, vy: 0, down: 0 }); if (c.hp < was - 20) hits++; was = c.hp = 100; }); n += shots.length; } assert.ok(n > 5, `${n} rockets`); assert.ok(hits <= n * 0.34, `${hits} of ${n}`);
});
test('Assault puts a breach pack on a tank that stands still, gets away and sets it off', () => {
  let done = 0, alive = 0; for (const seed of [3, 4, 5]) { const { map, add, bot, person, run } = field(seed), c = add(newTank(map, 0, 0, 0)); person(c); const p = bot(ASSAULT, 6, -20); if (run(35, () => c.hp < 60)) { done++; if (p.s.hp > 0) alive++; } } assert.ok(done >= 2, `${done} of 3`); assert.ok(alive >= 2, `${alive} got away`);
});
test('with nothing but a flag far away on his mind he still goes for a tank close by, and does not stick it on before it has stood a while', () => {
  for (const seed of [3, 6, 9]) { const { g, map, add, bot, person, run } = field(seed), c = add(newTank(map, 200, -100, 0)); person(c); const p = bot(ASSAULT, 206, -122); p.bot.bold = 0.4; let laid = 0; const put = g.charges.put.bind(g.charges); g.charges.put = (...a) => { laid = g.tick; return put(...a); }; assert.ok(run(20, () => c.hp < 60), `seed ${seed}: ${c.hp} left, he is ${Math.hypot(p.s.x - 200, p.s.z + 100) | 0} m off`); assert.ok(laid > 3.8 * 60, `after ${laid} ticks`); }
});
test('and leaves one alone that drives', () => { const { map, add, bot, person, run } = field(), c = add(newTank(map, 0, 0, 0)); person(c); const p = bot(ASSAULT, 6, -20); run(12, () => { c.vz = 6; return p.bot.creep; }); assert.ok(!p.bot.creep); });
test('two go out and shoot a gun of the enemy’s base to pieces, on the real map', () => {
  const raw = readFileSync(new URL('./maps/valley.g3map', import.meta.url)), map = decodeMap(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), g = new Game({ hash: 'x', map }, { battle: 2, luck: dice(5) }), { bots } = g.battle, H = bots.hunters; g.battle.fill = () => {}; bots.kit = () => SUPPORT; for (const p of [...bots.all()]) bots.leave(p); const who = [bots.add(1), bots.add(1)], base = g.battle.bases[1], l = Math.hypot(base.x, base.z);
  g.update(); who.forEach((p, k) => { const x = base.x * (1 - 150 / l) + k * 4, z = base.z * (1 - 150 / l); Object.assign(p.s, { x, z, y: heightAt(map, x, z), ride: 0, air: 0 }); }); H.raids[1].depots = 1; const O = H.send(1, who, H.raids[1], g.tick, 200); assert.ok(O, 'a place to fire from'); let t = 0; while (t++ < 200 * 60 && H.raids[1].on) g.update(); assert.equal(map.guns.filter((q) => q.team === 2 && q.hp <= 0).length, 1, `${JSON.stringify(O.spot)} ${who.map((p) => [p.s.x | 0, p.s.z | 0])}`);
});
