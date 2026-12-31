import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankMap } from '../shared/terrain.js';
import { MATE, SAY, SAYS, SETTLE, firstChoice, readSquad, taken, writeSquad } from '../shared/squad.js';
import { EV, readEvent, readPlace, writePlace } from '../shared/protocol.js';
import { knock } from '../shared/sim.js';
import { drops, facing, toFace } from '../shared/battle.js';
import { meet } from '../shared/bullets.js';
import { wrapAngle } from '../fieldkit/core/math.js';
import { newCar, sit, toWorld } from '../shared/car.js';
import { Reader, Writer } from '../fieldkit/wire/codec.js';
import { Game } from '../server/game.js';
import { Testing } from '../server/testing.js';

const dice = (n = 11) => () => { n = (n * 1103515245 + 12345) & 0x7fffffff; return n / 0x7fffffff; };
const flat = () => { const m = blankMap(1024), flag = (x, z) => ({ x, z }); m.meta.course = null; m.meta.spawn = { x: 0, z: 0 }; m.meta.battle = { bases: [{ x: -300, z: 0 }, { x: 300, z: 0 }], flags: [flag(0, 300), flag(0, 150), flag(0, 0), flag(0, -150), flag(0, -300)] }; return m; };
const match = ({ battle = 32, cars = [], seed = 5 } = {}) => {
  const map = flat(), g = new Game({ hash: 'x', map }, { cars: false, battle, luck: dice(seed) }), b = g.battle; map.cars = cars.map(([x, z, yaw = 0]) => newCar(map, x, z, yaw)); g.garage.told(); const each = [];
  return { g, b, map, each, run: (s, f) => { for (let i = 0; i < s * 60; i++) { g.update(); f?.(i); } }, join: (name = 'Ada') => { const p = g.add(name, null); b.enlist(p); g.spawn(p, null); return p; }, leave: (p) => g.players.delete(p.id) };
};
const near = (p, q) => Math.hypot(p.s.x - q.s.x, p.s.z - q.s.z), safe = (p) => { p.safeTill = 1e9; };
test('people fill one squad after another on the same side; in bots’ places, and nobody is moved', () => {
  const { g, b, join, leave, run } = match(); run(1.1); const a = Array.from({ length: 9 }, (_, i) => { const p = join(`P${i}`); run(1.1); return p; }); const of = (p) => `${p.team}.${p.squad}`; assert.equal(new Set(a.slice(0, 4).map(of)).size, 1); assert.equal(new Set(a.slice(4, 8).map(of)).size, 1); assert.equal(new Set(a.map((p) => p.team)).size, 1, 'all together'); assert.notEqual(of(a[8]), of(a[0])); assert.notEqual(of(a[8]), of(a[4]));
  const check = () => { for (const team of [1, 2]) { assert.equal(b.count(team), 16); assert.deepEqual(b.squads.sizes(team).all.slice(0, 4), [4, 4, 4, 4]); } }; check(); const was = a.map(of); leave(a[1]); run(2.2); check(); const n = join('New'); run(1.1); check(); assert.equal(of(n), was[0], 'into the place that came free'); assert.deepEqual(a.map(of), was);
});
test('whoever comes first is on either side by chance; a side that is behind comes first', () => {
  const sides = [0, 0, 0]; for (let seed = 1; seed <= 40; seed++) { const { b, join } = match({ battle: 16 }); let n = seed * 7919; b.luck = () => { n = (n * 1103515245 + 12345) & 0x7fffffff; return n / 0x7fffffff; }; sides[join().team]++; }
  assert.equal(sides[1] + sides[2], 40); assert.ok(sides[1] > 5 && sides[2] > 5, `${sides}`);
  const { b, join } = match(); b.tickets = [0, 200, 100]; assert.equal(join().team, 2, 'the side that is behind comes before chance');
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
test('one who sees two of ours down helps the mate up first, and drop in again beside the leader when he is safe', () => {
  const { g, b, map, p, bots, run } = alone({ battle: 16 }); p.s.x = -200; p.s.z = 200; run(40); const other = [...b.bots.all()].find((q) => q.squad !== p.squad); Object.assign(other.s, { x: -200, z: 206 }); Object.assign(bots[0].s, { x: -200, z: 225 }); Object.assign(bots[1].s, { x: -195, z: 212 });  for (const q of [other, bots[0]]) { knock(map, q.s); q.blood = 100; q.downAt = g.tick; } for (const q of [...b.bots.all()]) if (q !== other && q !== bots[0] && q !== bots[1]) g.players.delete(q.id); let first = null; run(20, () => { if (!first) first = bots[0].s.hp > 0 ? 'mate' : other.s.hp > 0 ? 'other' : null; }); assert.equal(first, 'mate');
  const q = bots[1]; assert.equal(b.squads.state(p), MATE.READY); g.combat.die(q); run(12); assert.ok(!q.s.dead && near(p, q) < 25, `${near(p, q)} m off`);
});
test('dropping in on a mate: only while he is safe, and behind him', () => {
  const { g, b, map, p, bots } = alone(), q = bots[0], S = b.squads; q.s.x = 100; q.s.z = 100; q.hurtAt = -1e9; q.shotAt = -1e9; q.s.aimYaw = 0; assert.equal(S.state(q), MATE.READY); for (let k = 0; k < 20; k++) { const at = b.where(p, { mate: q.id }); assert.ok(Math.hypot(at.x - 100, at.z - 100) < 12 && at.z < 101.5, `${at.x} ${at.z}`); }
  const away = () => { const at = b.where(p, { mate: q.id }); return Math.hypot(at.x - 100, at.z - 100) > 60; }; q.hurtAt = g.tick; assert.equal(S.state(q), MATE.FIRE); assert.ok(away()); q.hurtAt = -1e9; const e = b.bots.add(3 - p.team); e.s.x = 100; e.s.z = 130; assert.equal(S.state(q), MATE.READY, 'an enemy 30 m off is no hindrance'); e.s.z = 110; assert.equal(S.state(q), MATE.NEAR); g.players.delete(e.id); knock(map, q.s); assert.equal(S.state(q), MATE.DOWN); assert.ok(away()); assert.ok(b.where(p, { mate: 200 })); const foe = b.bots.add(3 - p.team); assert.ok(!S.mates(p, foe)); assert.deepEqual(readPlace(new Reader(writePlace(new Writer(4), { mate: 7 }).bytes())), { mate: 7 });
});
test('his own squad has the first right to the seats, and stays in while he does', () => {
  const m = alone({ battle: 16, cars: [[-200, 100, 0]] }), { g, b, map, p, bots, run } = m, c = map.cars[0]; p.s.x = c.x; p.s.z = c.z; c.seats[0] = p.id; p.s.ride = 1; p.s.seat = 0; const others = [...b.bots.all()].filter((q) => !bots.includes(q)); others.forEach((q, i) => { Object.assign(q.s, { x: c.x + 7 + i, z: c.z - 6 }); }); bots.forEach((q, i) => Object.assign(q.s, { x: c.x - 24, z: c.z + i * 3 })); run(14); for (const q of bots) assert.equal(q.s.ride, 1, 'aboard'); run(20); for (const q of bots) assert.equal(q.s.ride, 1, 'still aboard, though it stands'); c.seats[0] = 0; p.s.ride = 0; p.s.x = c.x - 3; run(5); for (const q of bots) assert.equal(q.s.ride, 0, 'out with him');
});
test('difficulty is the enemy’s; with people on both sides all bots are alike; the first person starts the match', () => {
  const { b, join, run } = match(); run(1.1); b.tickets[1] = 9; b.start(2); assert.equal(b.tickets[1], 250); const p = join('A'); run(1.1); assert.equal(b.levelOf(p.team), 1); assert.equal(b.levelOf(3 - p.team), 2); const skill = (t) => [...b.bots.all()].filter((q) => q.team === t).reduce((s, q) => s + q.bot.skill / q.bot.gift, 0) / b.count(t, true); assert.ok(Math.abs(skill(p.team) - 1) < 1e-9); assert.ok(skill(3 - p.team) > 1.3); for (let i = 0; i < 4; i++) { const q = join(`B${i}`); assert.equal(q.team, p.team); q.hurtAt = -1e9; b.squads.cross(q, 3 - p.team); } run(1.1); assert.equal(b.levelOf(1), 2); assert.equal(b.levelOf(2), 2); b.start(9); assert.equal(b.level, 1);
});
const count16 = (b) => { for (const t of [1, 2]) { assert.equal(b.count(t), 16); assert.deepEqual(b.squads.sizes(t).all.slice(0, 4), [4, 4, 4, 4]); } };
test('changing squad: a bot gives way, every squad stays as large, and he himself is as he was', () => {
  const { g, b, join, run } = match(); run(1.1); const p = join('A'); run(1.1); const q = join('B'); run(1.1); const S = b.squads, old = p.squad, to = 2; assert.equal(S.lead(q), p); p.s.hp = 37; p.blood = 5; const was = JSON.stringify(p.s), at = p.alive; S.order(p, 3);
  assert.ok(S.change(p, to)); assert.equal(JSON.stringify(p.s), was); assert.equal(p.alive, at); assert.equal(p.squad, to); count16(b); assert.equal(S.lead(p), p, 'only bots there: he leads'); assert.equal(S.lead(q), q, 'the next one leads where he was'); assert.equal(S.ordered(q), 3, 'and the flag stands'); assert.equal(S.ordered(p), -1); run(3); count16(b); assert.equal(p.squad, to); assert.equal(q.squad, old);
  for (const k of [to, 4, 7, 200]) assert.equal(S.change(p, k), false); const bot = [...b.bots.all()][0]; assert.equal(S.change(bot, (bot.squad + 1) % 4), false);
  S.order(q, 1); assert.equal(S.ordered(q), 1); assert.ok(S.change(q, to)); assert.equal(S.lead(q), p, 'the newest does not lead'); assert.equal(S.orders.size, 0, 'nobody is left to have picked it');
});
test('the last place goes to whoever asks first, and a full squad takes nobody', () => {
  const { b, join, run } = match(); run(1.1); const a = Array.from({ length: 5 }, (_, i) => { const p = join(`P${i}`); run(0.2); return p; }), S = b.squads, side = a.filter((p) => p.team === a[0].team); assert.equal(side.length, 5); const lone = side.find((p) => p.squad !== a[0].squad); assert.equal(S.change(lone, a[0].squad), false, 'full'); assert.ok(S.change(a[1], 3)); assert.ok(S.change(lone, a[0].squad)); assert.equal(S.change(a[1], a[0].squad), false); run(7); count16(b); assert.equal(S.sizes(a[0].team).people[a[0].squad], 4); const T = S.told(lone); assert.equal(taken(T, a[0].squad), 4); assert.equal(T.open, 4); assert.equal(T.side.length, 16); assert.equal(T.side.filter((m) => m.lead).length, 2);
});
test('after a change he waits, before the next and before he drops in beside a mate; not before his first drop', () => {
  const { g, b, map, join, run } = match({ battle: 16 }); run(1.1); const p = join('A'); run(1); const q = join('B'); run(1); assert.ok(b.squads.change(p, 1 - p.squad)); assert.equal(b.squads.told(p).wait, SETTLE); assert.equal(b.squads.change(p, 1 - p.squad), false); q.settled = 0; assert.ok(b.squads.change(q, p.squad)); q.settled = 0;
  for (const o of [...b.bots.all()]) if (o.team !== p.team) g.players.delete(o.id); b.fill = () => {}; safe(p); safe(q); Object.assign(q.s, { x: 100, z: 100 }); q.hurtAt = q.shotAt = -1e9; const off = () => { const at = b.where(p, { mate: q.id }); return Math.hypot(at.x - 100, at.z - 100); }; assert.ok(off() > 60, 'too soon'); p.settled = g.tick; assert.equal(b.squads.state(q), MATE.READY); assert.ok(off() < 13);
  const n = g.add('New', null); b.enlist(n); assert.equal(n.dropAt, undefined); assert.ok(b.squads.change(n, 1 - n.squad)); assert.equal(b.squads.wait(n), 0); assert.equal(b.squads.change(n, 1 - n.squad), false, 'but not many times a second');
});
test('one side fills with people before the other gets any', () => {
  const { b, join, run } = match(); run(1.1); const a = Array.from({ length: 4 }, (_, i) => join(`P${i}`)); a.slice(1).forEach((p, i) => assert.ok(b.squads.change(p, i + (i >= a[0].squad ? 1 : 0)))); for (let i = 0; i < 12; i++) join(`Q${i}`); assert.equal(b.count(a[0].team, false), 16); assert.equal(join('R').team, 3 - a[0].team, 'no place left'); run(12); count16(b);
});
test('over the wire', () => { for (const q of [null, { no: 3, lead: 9, flag: -1, picked: false, defend: false, ideas: 0, mates: [], wait: 0, first: true, open: 4, side: [] }, { no: 1, lead: 0, flag: 4, picked: true, defend: true, ideas: 0x8011, mates: [{ id: 3, hp: 55, state: 2 }, { id: 200, hp: 0, state: 1 }], wait: 15, first: false, open: 4, side: [{ id: 3, squad: 0, bot: false, lead: true }, { id: 200, squad: 7, bot: true, lead: false }] }]) { const w = new Writer(60); writeSquad(w, q); assert.deepEqual(readSquad(new Reader(w.bytes())), q); } });
test('dropping in on a mate in a car: straight into a free seat, unless shot at, burning, on its side or full of humans', () => {
  const { g, b, map, run, join } = match({ cars: [[100, 100]] }); run(1.1); const p = join('A'); run(0.2); const S = b.squads, q = [...S.members(p)].find((o) => o !== p), c = map.cars[0]; for (const o of [...b.bots.all()]) if (o !== q) g.players.delete(o.id); b.fill = () => {}; b.bots.update = () => {}; safe(p); safe(q);
  sit(map, q.s, { car: 1, seat: 0 }); q.hurtAt = q.shotAt = c.shotAt = -1e9; assert.equal(S.state(q), MATE.SEAT); g.spawn(p, { mate: q.id }); assert.deepEqual([p.s.ride, p.s.seat, c.seats[p.s.seat]], [1, 1, p.id]); run(0.2); assert.equal(p.s.ride, 1);
  const lands = () => { g.garage.out(p); g.spawn(p, { mate: q.id }); return p.s.ride; }; c.shotAt = g.tick; assert.equal(S.state(q), MATE.FIRE); assert.equal(lands(), 0); c.shotAt = -1e9; assert.equal(lands(), 1); g.garage.out(p); c.hp = 20; assert.equal(S.state(q), MATE.WRECK); assert.equal(lands(), 0); c.hp = 100; const was = [c.qx, c.qy, c.qz, c.qw]; Object.assign(c, { qx: 0, qy: 0, qz: 1, qw: 0 }); assert.equal(S.state(q), MATE.WRECK); [c.qx, c.qy, c.qz, c.qw] = was;
  c.seats = [q.id, 201, 202, 203, 204];
  const bot = q.bot;
  q.bot = null;
  assert.equal(S.state(q), MATE.RIDING);
  assert.equal(lands(), 0, 'no bots to yield a seat');
  assert.ok(p.alive);
  q.bot = bot;
  assert.equal(S.state(q), MATE.SEAT);
  assert.equal(lands(), 1, 'a bot driver makes room even if every passenger is human');
  assert.equal(q.s.ride,0);
  assert.equal(c.seats[0],p.id);
  g.garage.out(p);
  c.seats.fill(0);
  sit(map,q.s,{car:1,seat:0});
  const e = b.bots.add(3 - p.team); g.combat.shoot(e, { gun: 1, x: 80, y: c.y + 0.5, z: 97, vx: 800, vy: 0, vz: 0, t: 0, gone: 0 }, 0); run(0.2); assert.equal(S.state(q), MATE.FIRE, 'a bullet close by the car');
});
test('the place chosen beforehand: the mate farthest from any enemy, else what is ours nearest by', () => {
  const at = (id, x, team = 1, more) => ({ id, x, z: 0, team, ...more }), all = [at(2, 0), at(3, 100), at(4, 300), at(9, 40, 2), at(8, 310, 2, { dead: true })], m = (id, state) => ({ id, state, hp: 100 }), q = (...mates) => ({ wait: 0, mates }), places = [{ x: -300, z: 0 }, { x: 50, z: 50 }], from = { x: 60, z: 0 };
  assert.equal(firstChoice(q(m(2, MATE.READY), m(3, MATE.SEAT), m(4, MATE.FIRE)), all, 1, places, from).mate, 3); assert.equal(firstChoice(q(m(4, MATE.READY), m(3, MATE.SEAT)), all, 1, places, from).mate, 4); assert.deepEqual(firstChoice(q(m(4, MATE.DOWN)), all, 1, places, from), { x: 50, z: 50 }); assert.deepEqual(firstChoice({ ...q(m(3, MATE.READY)), wait: 5 }, all, 1, places, from), { x: 50, z: 50 }); assert.equal(firstChoice(null, all, 1, [], from), null);
});
test('points, and what the one who earned them is told: down, dead later, dead at once, helped up', () => {
  const { g, b, map, run, join } = match(); run(1.1); const p = join('A'); run(0.2); const foes = [...b.bots.all()].filter((o) => o.team !== p.team), mate = [...b.squads.members(p)].find((o) => o !== p), other = [...b.bots.all()].find((o) => o.team === p.team && o.squad !== p.squad), told = () => { const r = new Reader(p.events.bytes().slice()), out = []; for (let n = p.events.n; n > 0; n--) { const e = readEvent(r); if (e.type === EV.POINTS) out.push([e.why, e.who, e.n]); } p.events.reset(); return out; };
  told(); p.score = 0; for (const f of foes) f.safeTill = 0; g.combat.harm(foes[0], p, 200, 0); assert.deepEqual(told(), [[1, foes[0].id, 100]]); g.combat.die(foes[0]); assert.deepEqual(told(), [[2, foes[0].id, 0]]); g.combat.harm(foes[1], p, 200, 0, 1); assert.deepEqual(told(), [[2, foes[1].id, 100]]);
  g.combat.harm(foes[2], p, 200, 0); told(); b.helped(foes[3], foes[2]); g.combat.die(foes[2]); assert.deepEqual(told(), [], 'helped up in between: not his any more'); b.helped(p, mate); b.helped(p, other); assert.deepEqual(told(), [[3, mate.id, 125], [3, other.id, 100]]); assert.equal(p.score, 525); p.score = 65500; b.helped(p, mate); assert.equal(p.score, 65535);
});
test('landing by a mate: close behind him, looking at him, with nothing in between', () => {
  const { g, b, map, p, bots } = alone(), q = bots[0], turn = (a, c) => Math.abs(wrapAngle(a - c)); Object.assign(q.s, { x: 100, z: 100 }); q.hurtAt = q.shotAt = -1e9; for (const o of bots.slice(1)) Object.assign(o.s, { x: -200, z: 0 });
  const land = () => { g.spawn(p, { mate: q.id }); const x = q.s.x - p.s.x, z = q.s.z - p.s.z, l = Math.hypot(x, z), yaw = p.s.aimYaw; return { l, round: turn(Math.atan2(x, z), q.s.aimYaw), off: turn(Math.atan2(x, z), yaw), right: -x * Math.cos(yaw) + z * Math.sin(yaw), clear: !meet(map, p.s.x, p.s.y + 1.58, p.s.z, q.s.x, q.s.y + 1.35, q.s.z) }; };
  for (const yaw of [0, 1, 2.5, -2, 3.1]) { q.s.aimYaw = yaw; const a = land(); assert.ok(a.l > 4 && a.l < 5 && a.round < 0.25, `${a.l} ${a.round}`); assert.ok(a.off < 0.25 && a.right > 0.6 && a.right < 1, 'he looks at him, past his own right shoulder'); assert.ok(turn(p.s.yaw, p.s.aimYaw) < 1e-6 && a.clear); }
  q.s.aimYaw = 0; map.cars = [newCar(map, 100, 96.4, Math.PI / 2)]; const a = land(); assert.ok(a.clear && a.l < 10, 'a car close behind him: beside it, where he can be seen'); assert.ok(a.off < 0.3); map.cars = [];
  Object.assign(bots[1].s, { x: p.s.x, z: p.s.z }); const c = land(); assert.ok(Math.hypot(p.s.x - bots[1].s.x, p.s.z - bots[1].s.z) >= 1.2 && c.clear, 'not on top of someone');
});
test('elsewhere he looks where there is something to do: at the flag, from the base at the nearest one that is not ours', () => {
  const { g, b, p } = alone(), base = b.bases[p.team - 1], t = p.team; g.spawn(p, null); const to = toFace(b, t, p.s, null); assert.ok(b.flags.includes(to) && to.owner !== t); assert.ok(b.flags.every((f) => f.owner === t || Math.hypot(f.x - p.s.x, f.z - p.s.z) >= Math.hypot(to.x - p.s.x, to.z - p.s.z))); assert.ok(Math.abs(wrapAngle(p.s.aimYaw - facing(p.s, to))) < 1e-5);
  const f = b.flags[1]; f.owner = t; f.hold = t === 1 ? -100 : 100; g.spawn(p, { x: f.x, z: f.z }); assert.equal(toFace(b, t, p.s, null), f); assert.ok(Math.abs(wrapAngle(p.s.aimYaw - facing(p.s, f))) < 1e-5); for (const o of b.flags) o.owner = t; assert.equal(toFace(b, t, base, null), null); assert.equal(toFace(b, t, p.s, { x: 400, z: 400 }), f, 'a mate far away: he did not land by him'); assert.ok(drops(b, t).length);
});

const two = (o) => { const m = match(o); m.run(1.1); const p = m.join('A'); m.run(0.2); const q = m.join('B'); m.run(0.2); safe(p); safe(q); assert.ok(m.b.squads.mates(p, q)); m.b.squads.think = () => {}; const said = []; m.b.squads.tell = ((was) => function (by, kind, n) { said.push([by, kind, n]); was.call(this, by, kind, n); })(m.b.squads.tell); return { ...m, p, q, said, S: m.b.squads }; };
test('a tap is the leader’s order and anyone else’s suggestion, to attack or defend by whose the flag is', () => {
  const { b, p, q, S, said, run } = two(); b.flags[1].owner = p.team; b.flags[1].hold = p.team === 1 ? -100 : 100; b.flags[2].owner = 0; S.say(p, SAY.POINT, 1); assert.deepEqual(said.at(-1), [p, SAY.DEFEND, 1]); assert.equal(S.told(q).defend, true); run(0.6); S.say(p, SAY.POINT, 2); assert.deepEqual(said.at(-1), [p, SAY.ATTACK, 2]); assert.equal(S.told(q).defend, false);
  run(3); const yes = said.filter(([by, k]) => by.bot && k === SAY.YES); assert.equal(yes.length, 1, 'one bot answers for them'); said.length = 0; const n = S.told(p).ideas; assert.equal(n, 0);
  S.say(q, SAY.POINT, 4); assert.deepEqual(said, [[q, SAY.TRY_ATTACK, 4]]); assert.equal(S.told(p).ideas, 16); assert.equal(S.ordered(p), 2, 'only a suggestion'); S.say(q, SAY.POINT, 3); assert.equal(said.length, 1, 'one every 10 s'); run(10.1); S.say(q, SAY.POINT, 3); assert.equal(said.length, 2); assert.equal(S.told(p).ideas, 8, 'his latest'); run(15.1); assert.equal(S.told(p).ideas, 0, 'gone after 15 s');
  S.say(q, SAY.POINT, 2); assert.deepEqual(said.at(-1), [q, SAY.YES, 2], 'it is where they go already');
});
test('the leader’s yes makes a suggestion the order, his no takes it away; an answer needs a wait too', () => {
  const { p, q, S, said, run } = two(); S.say(q, SAY.POINT, 4); S.say(p, SAY.NO); assert.deepEqual(said.at(-1), [p, SAY.NO, 4]); assert.equal(S.told(p).ideas, 0); assert.equal(S.ordered(p), -1); const n = said.length; S.say(p, SAY.YES); assert.equal(said.length, n); run(10.1);
  S.say(q, SAY.POINT, 0); S.say(p, SAY.YES); assert.equal(S.ordered(q), 0); assert.equal(S.told(p).ideas, 0); for (const bad of [SAY.ATTACK, SAY.WAIT, 99]) { const k = said.length; S.say(q, bad, 1); assert.equal(said.length, k); } S.say(p, SAY.POINT, 77); assert.equal(S.ordered(p), 0);
});
test('a bot suggests a flag now and then, only where a person leads and has picked none', () => {
  const m = match(); m.run(1.1); const p = m.join('A'); safe(p); const S = m.b.squads, said = []; S.tell = (by, kind, n) => said.push([by, kind, n]); Object.assign(p.s, { x: -450, z: 0 }); m.run(240); const ideas = said.filter(([by, k]) => by.bot && SAYS[k].turn === 'idea'); assert.ok(ideas.length >= 1 && ideas.length <= 3, `${ideas.length} in 4 minutes`);
});
test('for testing: a mate suggests a flag, and one leads in a person’s place and says yes', () => {
  const m = match(); m.run(1.1); const p = m.join('A'); m.run(0.2); safe(p); const S = m.b.squads, t = new Testing(m.g); assert.ok(t.idea(p).ok); assert.notEqual(S.told(p).ideas, 0); S.say(p, SAY.NO); assert.equal(S.told(p).ideas, 0);
  assert.ok(t.follow(p).ok); const q = S.lead(p); assert.ok(q.bot); assert.equal(S.told(p).lead, q.id); assert.equal(t.idea(p).ok, false); S.say(p, SAY.POINT, 4); assert.equal(S.ordered(p), -1); m.run(3); assert.equal(S.ordered(p), 4, 'he said yes'); assert.ok(t.follow(p).ok); assert.equal(S.lead(p), p); t.follow(p); m.leave(p); assert.equal(S.lead(q), null, 'nobody left to stand in for');
});
test('an order: they say yes, go to the flag together without the leader, take it, and come back to him', () => {
  const { g, b, p, bots, run } = alone(), S = b.squads, said = []; S.tell = (by, kind) => said.push([by, kind, g.tick]); run(20); for (const q of bots) assert.ok(near(p, q) < 14); const at = [p.s.x, p.s.z], k = 1, f = b.flags[k]; assert.notEqual(f.owner, p.team); S.order(p, k);
  let went = 0, wide = 0, came = 0, t = 0; run(110, () => { t++; if (!went && bots.some((q) => near(p, q) > 20)) went = g.tick; if (went && !came) for (const q of bots) for (const o of bots) if (Math.hypot(q.s.x - f.x, q.s.z - f.z) > 40) wide = Math.max(wide, near(q, o)); if (!came && bots.every((q) => Math.hypot(q.s.x - f.x, q.s.z - f.z) < 14)) came = t / 60; });
  const yes = said.find(([by, w]) => by.bot && w === SAY.YES); assert.ok(yes && went > yes[2], 'yes first'); assert.ok(came > 0 && came < 90, `there after ${came} s`); assert.ok(wide < 32, `spread over ${wide} m`); assert.deepEqual([p.s.x, p.s.z], at); assert.equal(f.owner, p.team, 'taken'); assert.equal(S.ordered(p), -1); run(90); for (const q of bots) assert.ok(near(p, q) < 14, `back, ${near(p, q)} m off`);
});
test('an order taken back calls them in from far away; one who falls out there goes back to the others, and a flag of ours is held', () => {
  const { g, b, p, bots, run } = alone(), S = b.squads, off = (q, f) => Math.hypot(q.s.x - f.x, q.s.z - f.z), f = b.flags[0]; run(20); S.order(p, 0); run(40); for (const q of bots) assert.ok(near(p, q) > 110, `${near(p, q)}`); S.order(p, 0); assert.equal(S.ordered(p), -1); run(75); for (const q of bots) assert.ok(near(p, q) < 14, `${near(p, q)}`);
  f.owner = p.team; f.hold = p.team === 1 ? -100 : 100; S.order(p, 0); run(100); for (const q of bots) assert.ok(off(q, f) < 20, 'they hold it'); assert.equal(S.ordered(p), 0); g.combat.die(bots[2]); run(25); assert.ok(off(bots[2], f) < 60, `${off(bots[2], f)}`);
});
test('a leader who goes the same way has them with him, and one who goes down far off has the two nearest back', () => {
  const { g, b, map, p, bots, run } = alone(), S = b.squads; run(20); S.order(p, 2); let far = 0; run(20, () => { p.s.vx = p.team === 1 ? 3.4773 : -3.4773; p.s.x += p.s.vx / 60; far = Math.max(far, ...bots.map((q) => near(p, q))); }); assert.ok(far < 22, `${far}`); p.s.vx = 0; run(18); const d = bots.map((q) => near(p, q)); assert.ok(d.every((l) => l > 45 && l < 115), `they go on: ${d}`);
  knock(map, p.s); p.blood = 100; p.downAt = g.tick; run(24); assert.ok(p.s.hp > 0, 'helped up'); assert.equal(S.ordered(p), 2, 'and the order stands');
});
test('sent off from his car, they get out when it only stands there, and stay in while he drives', () => {
  const { g, b, map, p, bots, run } = alone({ cars: [[-200, 100, 0]] }), S = b.squads, c = map.cars[0]; c.seats[0] = p.id; Object.assign(p.s, { x: c.x, z: c.z, ride: 1, seat: 0 }); bots.forEach((q, i) => Object.assign(q.s, { x: c.x - 20, z: c.z + i * 3 })); run(14); for (const q of bots) assert.equal(q.s.ride, 1); S.order(p, 1); run(7); for (const q of bots) assert.equal(q.s.ride, 1, 'he may be about to drive'); run(8); for (const q of bots) assert.equal(q.s.ride, 0); run(12); for (const q of bots) assert.ok(q.s.ride === 0 && near(p, q) > 30, 'on foot, on their way');
});
