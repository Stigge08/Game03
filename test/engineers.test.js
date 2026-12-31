// Bots who are Engineers (server/engineers.js): mending, and sentry guns
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blankMap, decodeMap, heightAt } from '../shared/terrain.js';
import { CELL_TREES } from './trees-at.js';
import { newCar, setTyre, TYRE } from '../shared/car.js';
import { newTank } from '../shared/tank.js';
import { BOOM } from '../shared/blast.js';
import { depotsOf, sideOf, stock } from '../shared/fuel.js';
import { place } from '../shared/build.js';
import { Game } from '../server/game.js';

const dice = (n = 11) => () => { n = (n * 1103515245 + 12345) & 0x7fffffff; return n / 0x7fffffff; }, ENGINEER = 4, ASSAULT = 0;
function field(seed = 11) {
  const map = blankMap(1024); map.meta.course = null; map.meta.spawn = { x: 0, z: 0 }; map.meta.battle = { bases: [{ x: -300, z: 0 }, { x: 300, z: 0 }], flags: [0, 90, -90, 180, -180].map((x) => ({ x, z: 60 })) }; map.trees = CELL_TREES(map, []);
  const g = new Game({ hash: 'x', map }, { cars: false, battle: 2, luck: dice(seed) }); g.battle.fill = () => {}; map.cars = [newTank(map, 0, 0, 0)]; g.garage.told(); g.battle.open(); map.cars.length = 0; for (const p of [...g.battle.bots.all()]) g.battle.bots.leave(p);
  const add = (c, hp = 100) => { c.idle = c.alone = 0; c.hp = hp; map.cars.push(c); g.garage.told(); return c; }, bot = (team, kit, x, z) => { g.battle.bots.kit = () => kit; const p = g.battle.bots.add(team); Object.assign(p.s, { x, z, y: 0 }); p.safeTill = 0; return p; }, sit = (p, c, seat) => { c.seats[seat] = p.id; Object.assign(p.s, { ride: map.cars.indexOf(c) + 1, seat, weapon: 0, act: 0, next: 0 }); };
  const person = (team, x, z) => { const p = g.add('Ada', null); p.team = p.s.team = team; g.battle.clean(p); g.spawn(p, null); p.safeTill = 0; Object.assign(p.s, { x, z, y: 0 }); return p; };
  return { g, map, add, bot, person, sit, run: (s, each) => { for (let i = 0; i < s * 60; i++) { g.update(); if (each?.(i)) return true; } return false; } };
}
test('he comes and mends a person’s tank until it is whole, and not an enemy’s', () => {
  const { map, add, bot, person, sit, run } = field(), c = add(newTank(map, 0, 0, 0), 40), p = person(1, 0, 0); sit(p, c, 0); bot(1, ENGINEER, 18, -25); assert.ok(run(45, () => c.hp === 100), `${c.hp}`);
  const f = field(), d = f.add(newTank(f.map, 0, 0, 0), 40), q = f.person(2, 0, 0); f.sit(q, d, 0); const e = f.bot(1, ENGINEER, 18, -25); f.run(10); assert.ok(!e.bot.mend && d.hp <= 40);
});
test('a car gets its tyres back as well', () => { const { map, add, bot, person, sit, run } = field(), c = add(newCar(map, 0, 0, 0), 70), p = person(1, 0, 0); sit(p, c, 0); setTyre(c, 1, TYRE.FLAT); setTyre(c, 2, TYRE.OFF); bot(1, ENGINEER, -14, 10); assert.ok(run(50, () => c.hp === 100 && !c.tyres), `${c.hp}, tyres ${c.tyres}`); });
test('riding along in a broken car that stops, he gets out, mends it, and gets in again', () => {
  const { map, g, add, bot, person, sit, run } = field(), c = add(newCar(map, 0, -40, 0), 45), p = person(1, 0, -40), q = bot(1, ENGINEER, 3, -40); q.squad = p.squad = 0; g.battle.squads.lead = () => p; g.battle.squads.guide = (o) => (o === p ? null : p); sit(p, c, 0); sit(q, c, 1); assert.ok(run(60, () => c.hp === 100), `${c.hp}, riding ${q.s.ride}`); assert.ok(run(30, () => q.s.ride), 'he comes along again');
});
test('with an enemy close by he lets go of the tool and fights', () => { const { map, add, bot, person, sit, run } = field(), c = add(newTank(map, 0, 0, 0), 20), p = person(1, 0, 0); sit(p, c, 0); const q = bot(1, ENGINEER, 5, -8); assert.ok(run(20, () => q.s.weapon === 4 && c.hp > 22)); const e = bot(2, ASSAULT, 16, 34); e.bot.hold = Infinity; assert.ok(run(12, () => !q.bot.mend && q.s.weapon !== 4), `weapon ${q.s.weapon}`); });
test('a sentry gun by the flag, towards the enemy; never more than two of the bots’ on a side, well apart', () => {
  const { g, bot, run } = field(); const theirs = g.battle.flags.find((f) => f.x === 90); theirs.owner = 2; theirs.hold = -100; const all = [0, 1, 2, 3].map((k) => bot(1, ENGINEER, k * 3, 50)); let most = 0, first = null; run(70, () => { const l = g.sentries.list; first ??= l[0] && { yaw: l[0].home, x: l[0].x, z: l[0].z }; most = Math.max(most, l.length); for (const a of l) for (const b of l) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 27); }); assert.ok(first, 'one stands'); assert.ok(Math.sin(first.yaw) > 0.3, `looks ${first.yaw}`); assert.ok(most <= 2 && all.length, `${most}`);
});
test('a hole in a house by a quiet flag is built up again', () => {
  const { g, map, bot, run } = field(4), h = place(map, { type: 'house', seed: 3, x: 12, z: 72, t: 0, face: 0 }); assert.ok(h); g.build([h]); const H = map.houses.list[0]; for (const f of g.battle.flags) { f.owner = 1; f.hold = 100; } bot(1, ENGINEER, 0, 58); run(1); g.ruins.blast(BOOM.rocket, H.x - H.w * 1.5 - 0.3, H.y + 1.2, H.z, null); const out = () => H.b.reduce((n, b) => n + (b.f ? 0 : b.st || b.m ? 1 : 0), 0); run(2); const was = out(); assert.ok(was > 0, 'a hole'); assert.ok(run(110, () => out() < was), `still ${out()} of ${was}`);
});
test('on the real map the fuel of his base is built up again', () => {
  const raw = readFileSync(new URL('../maps/official/valley.g3map', import.meta.url)), map = decodeMap(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), g = new Game({ hash: 'x', map }, { battle: 2, luck: dice(5) }), { bots } = g.battle; g.battle.fill = () => {}; for (const p of [...bots.all()]) bots.leave(p); g.update();
  for (const team of [1, 2]) { bots.kit = () => ENGINEER; const d = depotsOf(map).find((q) => sideOf(map)(q.base) === team); g.depots.end(d); g.update(); assert.equal(stock(d), 0); const p = bots.add(team), b = g.battle.bases[team - 1]; g.update(); let t = 0; while (t++ < 120 * 60 && stock(d) < 1) { p.s.hp = 100; g.update(); } assert.equal(stock(d), 1, `side ${team}: ${stock(d)}, he is at ${p.s.x | 0} ${p.s.z | 0}, depot ${d.x | 0} ${d.z | 0}, ${b.x | 0} ${b.z | 0}, ${heightAt(map, p.s.x, p.s.z) | 0}`); bots.leave(p); }
});
