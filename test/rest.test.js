// For testing (P): the match without bots, or with bots that stand still. What is put down for it still brings whom it needs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankMap } from '../shared/terrain.js';
import { Game } from '../server/game.js';
import { Testing } from '../server/testing.js';
import { SQUAD } from '../shared/squad.js';
import { newCar, sit, speedOf } from '../shared/car.js';
import { BOOM } from '../shared/blast.js';

const field = () => {
  const map = blankMap(1024), flag = (x, z) => ({ x, z }); map.meta.course = null; map.meta.spawn = { x: 0, z: 0 }; map.meta.battle = { bases: [flag(-300, 0), flag(300, 0)], flags: [flag(0, 200), flag(0, 100), flag(0, 0), flag(0, -100), flag(0, -200)] };
  let a = 77; const luck = () => { a = (a * 16807) % 2147483647; return a / 2147483647; }, g = new Game({ hash: 'x', map }, { battle: 32, luck }), t = new Testing(g), run = (s) => { for (let i = 0; i < s * 60; i++) g.update(); }; run(1.1);
  const p = g.add('Ada', { send() {}, bufferedAmount: 0, open: true }); g.battle.enlist(p); g.spawn(p, null); p.token = 'ada'; const ask = (what, o) => t.ask({ token: 'ada', what, yaw: 0, pitch: 0, ...o }), bots = () => [...g.battle.bots.all()]; run(1.1); return { g, b: g.battle, p, run, ask, bots, map };
};
test('all bots away: none comes back by itself, the match stands still, and back means 32 again', () => {
  const { g, b, p, run, ask, bots } = field(); assert.equal(g.players.size, 32); b.flags[0].owner = b.flags[1].owner = 2; b.flags[0].hold = b.flags[1].hold = 100; const { tickets } = b, was = [...tickets];
  assert.ok(ask('away').ok); assert.equal(bots().length, 0); Object.assign(p.s, { x: 0, z: 200, hp: 100 }); run(20); assert.equal(g.players.size, 1); assert.deepEqual(b.tickets, was); assert.equal(b.flags[0].owner, 2); assert.equal(b.flags[0].hold, 100); assert.equal(b.winner, 0);
  assert.ok(ask('back').ok); run(1.1); assert.equal(g.players.size, 32); run(20); assert.ok(b.tickets[1] < was[1] || b.tickets[2] < was[2] || b.flags.some((f) => f.here), 'it goes on');
});
test('with the bots away a line brings only those it needs', () => {
  const { b, p, run, ask, bots } = field(); ask('away'); p.s.hp = 100;
  assert.ok(ask('enemy').ok); assert.equal(bots().length, 1); assert.notEqual(bots()[0].team, p.team); run(2); assert.equal(bots().length, 1);
  ask('away'); assert.equal(bots().length, 0); p.s.hp = 100; p.alive = true; assert.ok(ask('wounded').ok); assert.equal(bots().length, 1); assert.equal(bots()[0].s.hp, 0); assert.ok(b.squads.mates(p, bots()[0]));
  ask('away'); const r = ask('gather'); assert.ok(r.ok, r.said); assert.equal(bots().length, SQUAD - 1); assert.ok(bots().every((q) => b.squads.mates(p, q)));
  ask('away'); for (const what of ['onfoot', 'idea', 'follow', 'ferry']) { const o = ask(what); assert.ok(o.ok, `${what}: ${o.said}`); assert.equal(bots().length, 1, what); }
});
test('the lines for the helmet and the death camera bring theirs too', () => {
  for (let i = 0; i < 6; i++) { const { p, ask, bots } = field(); ask('away'); p.s.hp = 100; const r = ask('friend'); assert.ok(r.ok, r.said); assert.equal(bots().length, 1); assert.equal(bots()[0].team, p.team); }
  for (const what of ['foe', 'recon', 'shot', 'driver']) { const { p, ask, bots, run } = field(); ask('away'); p.s.hp = 100; const r = ask(what); assert.ok(r.ok, `${what}: ${r.said}`); assert.equal(bots().length, 1); assert.notEqual(bots()[0].team, p.team); clearInterval(p.spare); if (what !== 'shot') continue;
    assert.ok(p.s.hp <= 0); const m = ask('medic'); assert.ok(m.ok, m.said); assert.equal(bots().length, 2); run(12); assert.ok(p.s.hp > 0, 'helped up'); }
});
test('all bots freeze: none moves, turns or shoots, they can be shot and drop in again, and go on when let loose', () => {
  const { g, b, p, run, ask, bots, map } = field(); run(6); const driver = bots().find((q) => q.alive && !q.s.ride && !q.s.air && q.s.hp > 0), c = newCar(map, 40, 40, 0); map.cars.push(c); Object.assign(driver.s, { act: 0 }); sit(map, driver.s, { car: map.cars.length, seat: 0 }); c.vz = 12; c.still = 0;
  assert.ok(ask('freeze').ok); run(5); const at = bots().filter((q) => q.alive && !q.s.dead && !q.s.air).map((q) => ({ q, x: q.s.x, z: q.s.z, yaw: q.s.yaw })), was = [...b.tickets]; assert.ok(at.length > 25); assert.ok(Math.abs(speedOf(c)) < 0.3, `the car still does ${speedOf(c)}`); g.combat.bullets = [];
  const victim = at.find((o) => !o.q.s.ride && o.q !== driver).q; g.combat.harm(victim, p, 500, 0); run(10); assert.equal(g.combat.bullets.length, 0); assert.equal(g.combat.nades.length, 0); for (const o of at) if (o.q !== victim && o.q !== driver) { assert.ok(Math.hypot(o.q.s.x - o.x, o.q.s.z - o.z) < 0.05, `${o.q.name} moved`); assert.ok(Math.abs(o.q.s.yaw - o.yaw) < 0.02, `${o.q.name} turned`); }
  run(30); assert.ok(victim.alive && !victim.s.dead, 'dropped in again'); assert.deepEqual(b.tickets, was); assert.equal(g.players.size, 32); const X = victim.s.x; run(3); assert.ok(Math.abs(victim.s.x - X) < 0.05);
  assert.ok(ask('freeze').ok); run(5); assert.ok(at.filter((o) => Math.hypot(o.q.s.x - o.x, o.q.s.z - o.z) > 1).length > 15, 'they go on');
});
test('frozen, the one asked for still acts', () => {
  const { p, run, ask, bots } = field(); run(3); ask('freeze'); run(2); p.s.hp = 100; assert.ok(ask('enemy').ok); const free = bots().filter((q) => q.bot.free); assert.equal(free.length, 1); assert.notEqual(free[0].team, p.team); assert.ok(ask('gather').ok); assert.equal(bots().filter((q) => q.bot.free).length, SQUAD);
});
test('frozen or absent bots spot nobody, and a shot is still heard', () => {
  const { g, p, run, ask, bots } = field(); run(3); const all = bots().filter((q) => q.team !== p.team && q.alive && !q.s.dead && !q.s.air); assert.ok(all.length); p.s.hp = 100; ask('freeze'); for (const q of all) q.bot.foe = p;
  p.spottedTill = 0; Object.assign(p.s, { x: 400, z: 400, air: 0 }); run(2); assert.equal(p.spotted, false, 'by the frozen'); ask('freeze'); ask('away'); run(5); assert.equal(p.spotted, false); assert.equal([...g.players.values()].filter((q) => q.spotted).length, 0);
  p.s.hp = 100; const r = ask('mini_behind'); assert.ok(r.ok, r.said); run(0.5); assert.equal(bots().length, 1); assert.equal(bots()[0].spotted, true, 'heard');
});

test('explosives range freezes four enemies, takes real damage and resets in place', () => {
  const { g, p, run, ask, bots, map } = field();
  ask('away');
  const n = map.cars.length;
  const a = ask('range');
  assert.ok(a.ok, a.said);
  run(1);
  const foes = bots(), spots = foes.map(q => [q.s.x, q.s.z]);
  assert.equal(foes.length, 4);
  assert.ok(foes.every(q => q.team !== p.team && !q.s.shots));
  assert.deepEqual(map.cars.slice(n).map(c => c.kind || 0), [2, 0, 1]);
  const s = foes[0].s;
  g.combat.blast(BOOM.grenade, s.x, s.y + 0.1, s.z, p);
  assert.deepEqual(foes.map(q => q.s.hp), [0, 0, 0, 100]);
  map.cars[n].hp = 10;
  p.s.nades = 0;
  assert.ok(ask('range').ok);
  run(2);
  assert.equal(map.cars.length, n + 3);
  assert.equal(map.cars[n].hp, 100);
  assert.ok(p.s.nades > 0);
  assert.deepEqual(bots().map(q => [q.s.x, q.s.z]), spots);
  assert.ok(bots().every(q => q.s.hp === 100 && !q.s.shots));
  assert.equal(map.houses.list.length, 1);
  assert.ok(ask('undo').ok);
  assert.equal(map.houses, null);
});

test('shooting range switches layouts and distances, patrols, and resets without losing the kit', () => {
  const { ask, run, map, bots, p } = field();
  ask('away');
  const n = map.cars.length;
  assert.equal(ask('range', { reset: true }).ok, false);
  assert.equal(ask('range', { target: 'invalid' }).ok, false);
  assert.equal(ask('range', { distance: 23 }).ok, false);
  for (const [target, distance, cars, men] of [['mix', 50, 3, 4], ['tank', 100, 1, 0], ['car', 10, 1, 0], ['heli', 25, 1, 0], ['house', 200, 0, 0], ['group', 25, 0, 3], ['soldier', 50, 0, 1]]) {
    const result = ask('range', { target, distance, moving: true });
    assert.ok(result.ok, result.said);
    assert.equal(map.cars.length, n + cars);
    assert.equal(bots().length, men);
    const q = bots()[0]?.s || map.cars[n] || map.houses.list.at(-1);
    const depth = (q.x - p.s.x) * Math.sin(result.yaw) + (q.z - p.s.z) * Math.cos(result.yaw);
    assert.ok(Math.abs(depth - distance) < 0.1, target);
  }
  const s = bots()[0].s, origin = s.x;
  run(1); assert.ok(s.x > origin + 1);
  const positions = Array.from({ length: 16 }, () => { run(0.5); return s.x - origin; });
  assert.ok(Math.min(...positions) < -1, positions.join(', '));
  assert.equal(s.shots, 0);
  ask('class_3');
  assert.ok(ask('range', { reset: true }).ok);
  assert.equal(p.s.kit, 3);
  assert.equal(s.x, origin);
  assert.ok(ask('range', { target: 'soldier', distance: 50, moving: false }).ok);
  run(1); assert.equal(s.x, origin);
  assert.ok(ask('undo').ok);
  assert.equal(bots().length, 0);
});
