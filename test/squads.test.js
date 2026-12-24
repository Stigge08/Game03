import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankMap } from '../shared/terrain.js';
import { MATE, SETTLE, readSquad, taken, writeSquad } from '../shared/squad.js';
import { readPlace, writePlace } from '../shared/protocol.js';
import { knock } from '../shared/sim.js';
import { newCar, toWorld } from '../shared/car.js';
import { Reader, Writer } from '../fieldkit/wire/codec.js';
import { Game } from '../server/game.js';

const dice = (n = 11) => () => { n = (n * 1103515245 + 12345) & 0x7fffffff; return n / 0x7fffffff; };
const flat = () => { const m = blankMap(1024), flag = (x, z) => ({ x, z }); m.meta.course = null; m.meta.spawn = { x: 0, z: 0 }; m.meta.battle = { bases: [{ x: -300, z: 0 }, { x: 300, z: 0 }], flags: [flag(0, 300), flag(0, 150), flag(0, 0), flag(0, -150), flag(0, -300)] }; return m; };
const match = ({ battle = 32, cars = [], seed = 5 } = {}) => {
  const map = flat(), g = new Game({ hash: 'x', map }, { cars: false, battle, luck: dice(seed) }), b = g.battle; map.cars = cars.map(([x, z, yaw = 0]) => newCar(map, x, z, yaw)); g.garage.told(); const each = [];
  return { g, b, map, each, run: (s, f) => { for (let i = 0; i < s * 60; i++) { g.update(); f?.(i); } }, join: (name = 'Ada') => { const p = g.add(name, null); b.enlist(p); g.spawn(p, null); return p; }, leave: (p) => g.players.delete(p.id) };
};
const near = (p, q) => Math.hypot(p.s.x - q.s.x, p.s.z - q.s.z), safe = (p) => { p.safeTill = 1e9; };
test('people fill a squad on one side, then one on the other; in bots’ places, and nobody is moved', () => {
  const { g, b, join, leave, run } = match(); run(1.1); const a = Array.from({ length: 9 }, (_, i) => { const p = join(`P${i}`); run(1.1); return p; }); const of = (p) => `${p.team}.${p.squad}`; assert.equal(new Set(a.slice(0, 4).map(of)).size, 1); assert.equal(new Set(a.slice(4, 8).map(of)).size, 1); assert.notEqual(a[0].team, a[4].team); assert.notEqual(of(a[8]), of(a[0])); assert.notEqual(of(a[8]), of(a[4]));
  const check = () => { for (const team of [1, 2]) { assert.equal(b.count(team), 16); assert.deepEqual(b.squads.sizes(team).all.slice(0, 4), [4, 4, 4, 4]); } }; check(); const was = a.map(of); leave(a[1]); run(2.2); check(); const n = join('New'); run(1.1); check(); assert.equal(of(n), was[0], 'into the place that came free'); assert.deepEqual(a.map(of), was);
});
test('the one who has been there longest leads; the next takes over, and a squad of bots has none', () => {
  const { b, join, leave, run } = match(); run(1.1); const p = join('A'); run(0.1); const q = join('B'); run(0.1); assert.equal(b.squads.lead(q), p); assert.equal(b.squads.told(q).lead, p.id); assert.equal(b.squads.told(q).mates.length >= 3, true); leave(p); assert.equal(b.squads.lead(q), q); const bot = [...b.bots.all()].find((o) => o.team !== q.team); assert.equal(b.squads.lead(bot), null); assert.equal(b.squads.told(bot).lead, 0);
});
test('the leader’s flag is the whole squad’s, and only the leader can choose', () => {
  const { b, join, run } = match(); run(1.1); const p = join('A'); run(1.1); const q = join('B'); run(1.1); safe(p); const bots = [...b.squads.members(p)].filter((o) => o.bot); assert.equal(bots.length, 2); b.squads.order(q, 3); assert.equal(b.squads.ordered(p), -1); for (const k of [3, 0]) { b.squads.order(p, k); for (const o of bots) assert.equal(b.bots.goal(o), k); assert.deepEqual([b.squads.told(q).flag, b.squads.told(q).picked], [k, true]); } b.squads.order(p, 0); assert.equal(b.squads.ordered(p), -1, 'the same again calls it off'); b.squads.order(p, 99); assert.equal(b.squads.ordered(p), -1);
  b.squads.order(p, 2); const f = b.flags[2]; for (let i = 0; i < 12 * 60; i++) { f.owner = p.team; f.hold = p.team === 1 ? -100 : 100; f.here = [0, 0, 0]; b.squads.update(i); } assert.equal(b.squads.ordered(p), -1, 'done, once it is ours'); b.squads.order(p, 2); for (let i = 0; i < 20 * 60; i++) b.squads.update(i); assert.equal(b.squads.ordered(p), 2, 'told to hold it, they hold it');
});
// a person who walks: enemies out of the way
const alone = (o) => { const m = match({ battle: 8, ...o }); m.run(1.1); const p = m.join('A'); m.run(1.1); m.b.fill = () => {}; for (const q of [...m.b.bots.all()]) if (q.team !== p.team) m.g.players.delete(q.id); safe(p); return { ...m, p, bots: [...m.b.squads.members(p)].filter((q) => q.bot) }; };
test('his bots come to him, walk with him and stop when he does', () => {
  const { p, bots, run } = alone(); assert.equal(bots.length, 3); p.s.x = -260; p.s.z = 40; run(25); for (const q of bots) assert.ok(near(p, q) < 14, `stands ${near(p, q)} m off`); const at = bots.map((q) => [q.s.x, q.s.z]); run(6); bots.forEach((q, i) => assert.ok(Math.hypot(q.s.x - at[i][0], q.s.z - at[i][1]) < 2.5, 'keeps still'));
  let far = 0; run(25, () => { p.s.vx = 0; p.s.vz = 3.4773; p.s.z += 3.4773 / 60; }); p.s.vz = 0; for (const q of bots) far = Math.max(far, near(p, q)); assert.ok(far < 18, `left behind by ${far} m`); for (const q of bots) for (const o of bots) if (q !== o) assert.ok(near(q, o) > 1, 'not in a heap');
});
test('they help a mate up before others, and drop in again beside the leader when he is safe', () => {
  const { g, b, map, p, bots, run } = alone({ battle: 16 }); p.s.x = -200; p.s.z = 200; run(40); const other = [...b.bots.all()].find((q) => q.squad !== p.squad); Object.assign(other.s, { x: -200, z: 206 }); Object.assign(bots[0].s, { x: -200, z: 225 }); for (const q of [other, bots[0]]) { knock(map, q.s); q.blood = 100; q.downAt = g.tick; } for (const q of [...b.bots.all()]) if (q !== other && !bots.includes(q)) g.players.delete(q.id); let first = null; run(20, () => { if (!first) first = bots[0].s.hp > 0 ? 'mate' : other.s.hp > 0 ? 'other' : null; }); assert.equal(first, 'mate');
  const q = bots[1]; assert.equal(b.squads.state(p), MATE.READY); g.combat.die(q); run(12); assert.ok(!q.s.dead && near(p, q) < 25, `${near(p, q)} m off`);
});
test('dropping in on a mate: only while he is safe, and behind him', () => {
  const { g, b, map, p, bots } = alone(), q = bots[0], S = b.squads; q.s.x = 100; q.s.z = 100; q.hurtAt = -1e9; q.shotAt = -1e9; q.s.aimYaw = 0; assert.equal(S.state(q), MATE.READY); for (let k = 0; k < 20; k++) { const at = b.where(p, { mate: q.id }); assert.ok(Math.hypot(at.x - 100, at.z - 100) < 12 && at.z < 101.5, `${at.x} ${at.z}`); }
  const away = () => { const at = b.where(p, { mate: q.id }); return Math.hypot(at.x - 100, at.z - 100) > 60; }; q.hurtAt = g.tick; assert.equal(S.state(q), MATE.FIRE); assert.ok(away()); q.hurtAt = -1e9; const e = b.bots.add(3 - p.team); e.s.x = 100; e.s.z = 120; assert.equal(S.state(q), MATE.NEAR); g.players.delete(e.id); knock(map, q.s); assert.equal(S.state(q), MATE.DOWN); assert.ok(away()); assert.ok(b.where(p, { mate: 200 })); const foe = b.bots.add(3 - p.team); assert.ok(!S.mates(p, foe)); assert.deepEqual(readPlace(new Reader(writePlace(new Writer(4), { mate: 7 }).bytes())), { mate: 7 });
});
test('his own squad has the first right to the seats, and stays in while he does', () => {
  const m = alone({ battle: 16, cars: [[-200, 100, 0]] }), { g, b, map, p, bots, run } = m, c = map.cars[0]; p.s.x = c.x; p.s.z = c.z; c.seats[0] = p.id; p.s.ride = 1; p.s.seat = 0; const others = [...b.bots.all()].filter((q) => !bots.includes(q)); others.forEach((q, i) => { Object.assign(q.s, { x: c.x + 7 + i, z: c.z - 6 }); }); bots.forEach((q, i) => Object.assign(q.s, { x: c.x - 24, z: c.z + i * 3 })); run(14); for (const q of bots) assert.equal(q.s.ride, 1, 'aboard'); run(20); for (const q of bots) assert.equal(q.s.ride, 1, 'still aboard, though it stands'); c.seats[0] = 0; p.s.ride = 0; p.s.x = c.x - 3; run(5); for (const q of bots) assert.equal(q.s.ride, 0, 'out with him');
});
test('difficulty is the enemy’s; with people on both sides all bots are alike; the first person starts the match', () => {
  const { b, join, run } = match(); run(1.1); b.tickets[1] = 9; b.start(2); assert.equal(b.tickets[1], 250); const p = join('A'); run(1.1); assert.equal(b.levelOf(p.team), 1); assert.equal(b.levelOf(3 - p.team), 2); const skill = (t) => [...b.bots.all()].filter((q) => q.team === t).reduce((s, q) => s + q.bot.skill / q.bot.gift, 0) / b.count(t, true); assert.ok(Math.abs(skill(p.team) - 1) < 1e-9); assert.ok(skill(3 - p.team) > 1.3); for (let i = 0; i < 4; i++) join(`B${i}`); run(1.1); assert.equal(b.levelOf(1), 2); assert.equal(b.levelOf(2), 2); b.start(9); assert.equal(b.level, 1);
});
const count16 = (b) => { for (const t of [1, 2]) { assert.equal(b.count(t), 16); assert.deepEqual(b.squads.sizes(t).all.slice(0, 4), [4, 4, 4, 4]); } };
test('changing squad: a bot gives way, every squad stays as large, and he himself is as he was', () => {
  const { g, b, join, run } = match(); run(1.1); const p = join('A'); run(1.1); const q = join('B'); run(1.1); const S = b.squads, old = p.squad, to = 2; assert.equal(S.lead(q), p); p.s.hp = 37; p.blood = 5; const was = JSON.stringify(p.s), at = p.alive; S.order(p, 3);
  assert.ok(S.change(p, to)); assert.equal(JSON.stringify(p.s), was); assert.equal(p.alive, at); assert.equal(p.squad, to); count16(b); assert.equal(S.lead(p), p, 'only bots there: he leads'); assert.equal(S.lead(q), q, 'the next one leads where he was'); assert.equal(S.ordered(q), 3, 'and the flag stands'); assert.equal(S.ordered(p), -1); run(3); count16(b); assert.equal(p.squad, to); assert.equal(q.squad, old);
  for (const k of [to, 4, 7, 200]) assert.equal(S.change(p, k), false); const bot = [...b.bots.all()][0]; assert.equal(S.change(bot, (bot.squad + 1) % 4), false);
  S.order(q, 1); assert.equal(S.ordered(q), 1); assert.ok(S.change(q, to)); assert.equal(S.lead(q), p, 'the newest does not lead'); assert.equal(S.orders.size, 0, 'nobody is left to have picked it');
});
test('the last place goes to whoever asks first, and a full squad takes nobody', () => {
  const { b, join, run } = match(); run(1.1); const a = Array.from({ length: 9 }, (_, i) => { const p = join(`P${i}`); run(0.2); return p; }), S = b.squads, side = a.filter((p) => p.team === a[0].team); assert.equal(side.length, 5); const lone = side.find((p) => p.squad !== a[0].squad); assert.equal(S.change(lone, a[0].squad), false, 'full'); assert.ok(S.change(a[1], 3)); assert.ok(S.change(lone, a[0].squad)); assert.equal(S.change(a[1], a[0].squad), false); run(7); count16(b); assert.equal(S.sizes(a[0].team).people[a[0].squad], 4); const T = S.told(lone); assert.equal(taken(T, a[0].squad), 4); assert.equal(T.open, 4); assert.equal(T.side.length, 16); assert.equal(T.side.filter((m) => m.lead).length, 2);
});
test('after a change he waits, before the next and before he drops in beside a mate; not before his first drop', () => {
  const { g, b, map, join, run } = match({ battle: 16 }); run(1.1); const p = join('A'); run(1); const q = join('B'); run(1); assert.ok(b.squads.change(p, 1 - p.squad)); assert.equal(b.squads.told(p).wait, SETTLE); assert.equal(b.squads.change(p, 1 - p.squad), false); q.settled = 0; assert.ok(b.squads.change(q, p.squad)); q.settled = 0;
  for (const o of [...b.bots.all()]) if (o.team !== p.team) g.players.delete(o.id); b.fill = () => {}; safe(p); safe(q); Object.assign(q.s, { x: 100, z: 100 }); q.hurtAt = q.shotAt = -1e9; const off = () => { const at = b.where(p, { mate: q.id }); return Math.hypot(at.x - 100, at.z - 100); }; assert.ok(off() > 60, 'too soon'); p.settled = g.tick; assert.equal(b.squads.state(q), MATE.READY); assert.ok(off() < 13);
  const n = g.add('New', null); b.enlist(n); assert.equal(n.dropAt, undefined); assert.ok(b.squads.change(n, 1 - n.squad)); assert.equal(b.squads.wait(n), 0); assert.equal(b.squads.change(n, 1 - n.squad), false, 'but not many times a second');
});
test('people spread over many squads do not draw everyone who joins to their side', () => {
  const { b, join, run } = match(); run(1.1); const a = Array.from({ length: 4 }, (_, i) => join(`P${i}`)); a.slice(1).forEach((p, i) => assert.ok(b.squads.change(p, i + (i >= a[0].squad ? 1 : 0)))); for (let i = 0; i < 12; i++) join(`Q${i}`); assert.ok(Math.abs(b.count(1, false) - b.count(2, false)) <= 4); run(12); count16(b);
});
test('over the wire', () => { for (const q of [null, { no: 3, lead: 9, flag: -1, picked: false, mates: [], wait: 0, open: 4, side: [] }, { no: 1, lead: 0, flag: 4, picked: true, mates: [{ id: 3, hp: 55, state: 2 }, { id: 200, hp: 0, state: 1 }], wait: 15, open: 4, side: [{ id: 3, squad: 0, bot: false, lead: true }, { id: 200, squad: 7, bot: true, lead: false }] }]) { const w = new Writer(60); writeSquad(w, q); assert.deepEqual(readSquad(new Reader(w.bytes())), q); } });
