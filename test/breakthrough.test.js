import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decodeMap } from '../shared/terrain.js';
import { PUSH, TICKETS, drops, flagName, decides, homeless, idle, inOrder, inPlay, other, parksAt, parksOf, readBattle, sectorsOf, shutWhy, toFace, waveOf, writeBattle } from '../shared/battle.js';
import { planeAt, planesOf, soonest } from '../shared/plane.js';
import { inside } from '../shared/fort.js';
import { seatFor, shut } from '../shared/car.js';
import { MATE, SAY, whyNot } from '../shared/squad.js';
import { Reader, Writer } from '../fieldkit/wire/codec.js';
import { Game } from '../server/game.js';

const dice = (n = 11) => () => { n = (n * 1103515245 + 12345) & 0x7fffffff; return n / 0x7fffffff; };
const valley = () => { const raw = readFileSync(new URL('./maps/valley.g3map', import.meta.url)); return decodeMap(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)); };
// base: with the military bases, so that the attack begins with the attackers' own (its HQ flag); otherwise as on a map without any
const match = (base = false) => {
  const map = valley(); if (!base) map.meta = { ...map.meta, forts: [] }; const g = new Game({ hash: 'x', map }, { cars: false, battle: 32, luck: dice() }), b = g.battle; b.fill = () => {}; b.start(1, 1);
  const add = (team, f) => { const p = g.add(`p${g.players.size}`, null); p.team = p.s.team = team; p.squad = 0; b.clean(p); g.spawn(p, null); if (f !== true && p.s.air) Object.assign(p.s, { air: 0, x: b.bases[team - 1].x, z: b.bases[team - 1].z, y: 60 }); if (f?.x) Object.assign(p.s, { x: f.x, z: f.z }); p.safeTill = 0; return p; };
  const own = (f, team) => { f.owner = team; f.hold = team === 1 ? -100 : 100; };
  return { g, b, P: b.push, add, own, take: (n) => { for (const f of b.flags) if (f.sector === n) own(f, b.push.side); }, run: (s) => { for (let i = 0; i < s * 60; i++) g.update(); } };
};
test('the five flags of the valley lie in three sectors, from the attackers’ base on', () => {
  const { bases, flags } = valley().meta.battle; assert.deepEqual(sectorsOf(flags, bases[0], bases[1]), [1, 2, 2, 3, 3]); assert.deepEqual(sectorsOf(flags, bases[1], bases[0]).length, 5); assert.equal(sectorsOf(flags.slice(0, 2), bases[0], bases[1]), null);
  const from = { x: 0, z: 0 }, to = { x: 0, z: 800 }, at = (...z) => z.map((v) => ({ x: 0, z: v })); assert.deepEqual(sectorsOf(at(100, 350, 600), from, to), [1, 2, 2]); assert.deepEqual(sectorsOf(at(600, 100, 350, 700), from, to), [2, 1, 1, 2], 'two at a time, wherever they stand in the list'); assert.deepEqual(sectorsOf(at(100, 200, 300, 400, 500, 600), from, to), [1, 1, 2, 2, 3, 3]); assert.deepEqual(inOrder(at(600, 100, 350), from, to).map((f) => f.z), [100, 350, 600]);
});
test('only the sector that is fought for can be taken, and only once it is open', () => {
  const { b, P, add, run } = match(); assert.ok(b.flags.every((f) => f.owner === other(P.side))); assert.deepEqual(b.flags.map((f) => inPlay(b, f)), [true, false, false, false, false]);
  const p = add(P.side, b.flags[0]), q = add(P.side, b.flags[1]); run(PUSH.lands - 1); assert.equal(Math.abs(b.flags[0].hold), 100, 'not open yet');
  run(26); assert.equal(P.sector, 2); assert.equal(b.flags[0].owner, P.side); assert.equal(b.flags[1].owner, other(P.side), 'he stood there in vain'); assert.equal(b.tickets[P.side], PUSH.tickets + PUSH.gain); assert.ok(p.score >= 250); assert.equal(q.score, 0);
});
test('both flags of a sector at the same time; the defenders may take one back, but not a sector', () => {
  const { b, P, own, take, run } = match(), foe = other(P.side); run(PUSH.lands + 1); take(1); run(0.1); assert.equal(P.sector, 2); run(PUSH.opens + 1); own(b.flags[1], P.side); run(1); assert.equal(P.sector, 2);
  own(b.flags[1], foe); own(b.flags[2], P.side); run(1); assert.equal(P.sector, 2); take(2); run(0.1); assert.equal(P.sector, 3); assert.ok(!P.open(b.flags[0]) && !P.open(b.flags[1]));
});
test('only the attackers lose tickets; without any it is over, but for a last fight at a flag', () => {
  const { g, b, P, add, run } = match(), a = add(P.side), d = add(other(P.side)); run(PUSH.lands + 1); g.combat.harm(a, d, 200, 0); g.combat.harm(a, d, 200, 0); assert.equal(b.tickets[P.side], PUSH.tickets - 1); g.combat.harm(d, a, 200, 0); g.combat.harm(d, a, 200, 0); assert.equal(b.tickets[other(P.side)], 0); assert.equal(b.winner, 0);
  const l = add(P.side, b.flags[0]), m = add(other(P.side), b.flags[0]); m.s.x += 2; l.s.hp = m.s.hp = 100; run(0.5); b.tickets[P.side] = 0; run(5); assert.ok(P.late && !P.turn, 'the last fight'); l.s.x += 150; run(0.5); assert.ok(P.turn, 'the round is over');
});
test('two rounds: the sides change ends and jobs, the scores stay, and who got further wins', () => {
  const { b, P, add, take, run } = match(), first = P.side, p = add(first); p.score = 500; const home = b.bases[first - 1]; run(PUSH.lands + 1); take(1); run(0.1); run(PUSH.opens + 1); b.tickets[first] = 0; run(0.1); assert.ok(P.turn); assert.equal(b.winner, 0); assert.ok(P.results[first].reach >= 80);
  run(PUSH.turn + 1); assert.equal(b.push, P); assert.equal(P.round, 2); assert.equal(P.side, other(first)); assert.equal(b.bases[P.side - 1], home, 'the attack comes from the same end'); assert.equal(P.sector, 1); assert.equal(p.score, 500); assert.equal(b.tickets[P.side], PUSH.tickets);
  run(PUSH.lands + 1); b.tickets[P.side] = 0; run(0.1); assert.equal(b.winner, first); run(31); assert.equal(b.winner, 0); assert.notEqual(b.push, P); assert.equal(b.push.round, 1); assert.equal(p.score, 0);
});
test('when a round begins the defenders are at their flags, and the attackers in the plane', () => {
  const { b, P, add } = match(), far = (p, q) => Math.hypot(p.s.x - q.x, p.s.z - q.z); let near = 0; for (let i = 0; i < 12; i++) { const d = add(other(P.side)), a = add(P.side, true); assert.ok(b.flags.slice(0, 3).some((f) => far(d, f) < 40)); near += far(d, b.flags[0]) < 40; assert.equal(a.s.air, 1); } assert.ok(near >= 7, `${near} of 12 at A, though nobody may drop in there later on`);
  const late = add(P.side, true); late.s.air = 0; b.game.spawn(late, null); assert.equal(late.s.air, 0, 'once'); assert.ok(far(late, b.bases[P.side - 1]) < 90); const d = add(other(P.side)); b.game.spawn(d, { plane: true }); assert.equal(d.s.air, 0, 'it is not theirs');
});
test('the attackers’ plane: green in a moment, close by the first flag, then along their edge, without a jump in its way', () => {
  for (const round of [1, 2]) {
    const { g, b, P } = match(); if (round === 2) b.swap(); const { map } = g.current, A = b.flags[0], home = b.bases[P.side - 1], at = (t) => planeAt(P.began + t, map.half, map.wave); assert.ok(Math.abs(at(0).wait - 3.5) < 0.1); assert.ok(at(6 * 60).green);
    let o = null, near = 1e9, edge = 1e9; for (let t = 0; t < 60 * 180; t++) { const p = at(t); if (o) assert.ok(Math.hypot(p.x - o.x, p.z - o.z) < 1.2, `${t}: ${Math.hypot(p.x - o.x, p.z - o.z)}`); if (p.green) assert.ok(Math.max(Math.abs(p.x), Math.abs(p.z)) < 500); if (!p.k && p.green) near = Math.min(near, Math.hypot(p.x - A.x, p.z - A.z)); if (p.k) edge = Math.min(edge, Math.hypot(p.x - home.x, p.z - home.z)); o = p; }
    assert.ok(near < 60, `${near}`); assert.ok(edge < 40, `${edge}`); const told = readBattle(new Reader(writeBattle(new Writer(256), b).bytes())); assert.deepEqual(waveOf(told, told.push.began), map.wave, 'the browser works out the same');
  } const { g, b } = match(); b.start(1, 0); assert.equal(g.current.map.wave, null);
});
test('the first wave jumps and lands by the first flag; the first person to come begins the round anew', () => {
  const { b, P, add, run } = match(), bots = []; b.size = 32; for (let i = 0; i < 16; i++) bots.push(b.bots.add(P.side)); b.begin(); const all = [...b.bots.all()], up = all.filter((p) => p.s.air); assert.equal(up.length, 12); assert.ok(all.filter((p) => !p.s.air).every((p) => Math.hypot(p.s.x - b.bases[P.side - 1].x, p.s.z - b.bases[P.side - 1].z) < 90), 'one squad for the vehicles');
  run(45); assert.ok(up.every((p) => !p.s.air), 'all down'); assert.ok(up.filter((p) => Math.hypot(p.s.x - b.flags[0].x, p.s.z - b.flags[0].z) < 70).length >= 6, up.map((p) => Math.hypot(p.s.x - b.flags[0].x, p.s.z - b.flags[0].z) | 0).join());
  const was = b.push.began; b.push.sector = 1; const me = add(P.side); b.arrived(me); assert.equal(b.push.began, b.game.tick); assert.ok(b.push.began > was); assert.equal(me.s.air, 1); run(3); b.arrived(me); assert.ok(b.push.began < b.game.tick, 'only once');
});
test('where one drops in, and where he looks then', () => {
  const { b, P, take, run } = match(), foe = other(P.side), at = (team) => drops(b, team).filter((q) => !q.base).map((q) => b.flags.indexOf(q)); assert.deepEqual(at(P.side), []); assert.deepEqual(at(foe), [0], 'only where they defend'); b.flags[0].hold *= 0.9; assert.deepEqual(at(foe), [], 'not while somebody takes the only flag'); b.flags[0].hold /= 0.9; assert.equal(toFace(b, P.side, b.bases[P.side - 1], null), b.flags[0]);
  run(PUSH.lands + 1); take(1); run(0.1); assert.deepEqual(at(P.side), [0]); assert.deepEqual(at(foe), [1, 2]); assert.ok(inPlay(b, toFace(b, P.side, b.flags[0], null)), 'onwards, not at the flag he stands by'); assert.equal(toFace(b, foe, b.flags[1], null), b.flags[1]);
});
test('bots go where the fight is, and an order for another sector is none', () => {
  const { g, b, P, add, take, run } = match(); b.size = 8; for (const t of [1, 2]) for (let i = 0; i < 4; i++) b.bots.add(t); const all = [...b.bots.all()]; assert.equal(all.length, 8); for (const p of all) assert.ok(P.serves(b.flags[b.bots.goal(p)], p));
  for (const team of [1, 2]) for (const squad of [0, 1, 2, 3]) {
    assert.ok(!P.serves(b.flags[1], { team, squad }));
  }
  const p = add(P.side); p.squad = 2; b.squads.say(p, SAY.POINT, 3); assert.equal(b.squads.ordered(p), -1); b.squads.say(p, SAY.POINT, 0); assert.equal(b.squads.ordered(p), 0);
  run(PUSH.lands + 1); take(1); run(1); assert.equal(b.squads.ordered(p), -1); for (const q of all) assert.ok(inPlay(b, b.flags[b.bots.goal(q)])); assert.ok(g.players.size);
});
test('over the wire, and Conquest as it was', () => {
  const { b, P } = match(), told = () => readBattle(new Reader(writeBattle(new Writer(256), b).bytes())); P.results[1] = { reach: 131, tickets: 7, took: 431 * 60 }; const t = told(); assert.deepEqual(t.flags.map((f) => [f.sector, f.owner]), b.flags.map((f) => [f.sector, f.owner])); assert.deepEqual(t.push, { side: P.side, round: 1, sector: 1, opens: P.opens, turn: 0, late: 0, began: P.began, reach: 0, results: [null, { reach: 131, tickets: 7, secs: 431 }, null] });
  b.start(1, 0); assert.equal(b.push, null); assert.deepEqual(b.tickets, [0, TICKETS, TICKETS]); assert.equal(told().push, undefined); assert.ok(told().flags.every((f) => f.sector === undefined && f.owner === 0));
});
// ---- with military bases: the attackers' own comes first ----
test('the base is the first of four sectors; the defenders begin in it and never drop in there again', () => {
  const { g, b, P, add, run } = match(true), foe = other(P.side), hq = b.flags.at(-1), fort = g.current.map.shut, far = (p, q) => Math.hypot(p.s.x - q.x, p.s.z - q.z); assert.ok(hq.hq); assert.equal(flagName(b, 5), 'HQ'); assert.equal(flagName(b, 0), 'A'); assert.deepEqual(b.flags.map((f) => f.sector), [2, 3, 3, 4, 4, 1]); assert.ok(inside(fort, hq.x, hq.z));
  const list = Array.from({ length: 8 }, () => add(foe)); assert.ok(list.every((p) => far(p, hq) < 40)); const picky = add(foe); b.awake.delete(picky); g.spawn(picky, { x: b.flags[0].x, z: b.flags[0].z }); assert.ok(far(picky, hq) < 40, 'whatever he asked for');
  for (const place of [null, hq, b.flags[0]]) { g.spawn(list[0], place && { x: place.x, z: place.z }); assert.ok(far(list[0], hq) > 100); } assert.ok(!drops(b, foe).some((f) => f.hq)); const mate = list[1]; assert.equal(b.squads.state(mate), MATE.HELD, 'nor beside a mate in there'); g.spawn(list[0], { mate: mate.id }); assert.ok(far(list[0], hq) > 100); run(PUSH.lands + 1); const late = add(foe); assert.ok(far(late, hq) < 40, 'he starts there too, with the fight on');
  // whatever a person asks for the first time, they start in the base, and are told so; after that never again, nor once it has fallen
  const next = g.add('n', null); next.team = next.s.team = foe; next.squad = 0; b.clean(next); assert.equal(b.squads.told(next).first, true); assert.deepEqual(drops(b, foe, true), [hq]); const told = b.squads.told(next); assert.equal(whyNot(told, told.mates[0].id), 'You start at the base'); const why = (first) => b.flags.map((f) => shutWhy(b, foe, f, first)); assert.deepEqual(why(true), ['Next life', 'When A falls', 'When A falls', 'When B + C fall', 'When B + C fall', '']); assert.deepEqual(why(false), ['', 'When A falls', 'When A falls', 'When B + C fall', 'When B + C fall', 'Under attack']); assert.ok(b.flags.every((f) => !shutWhy(b, P.side, f))); const free = g.add('f', null); free.team = free.s.team = foe; free.squad = 0; b.clean(free); g.spawn(free, { x: b.flags[0].x, z: b.flags[0].z }); assert.ok(far(free, hq) < 40); g.spawn(free, { x: b.flags[0].x, z: b.flags[0].z }); assert.ok(far(free, hq) > 100); free.hurtAt = free.shotAt = -1e9; assert.equal(b.squads.state(free), MATE.READY); g.spawn(next, { mate: free.id }); assert.ok(far(next, hq) < 40, 'not beside a mate either'); assert.equal(b.squads.told(next).first, false);
  const attacker = add(P.side); assert.equal(b.squads.told(attacker).first, false); P.fall(); const last = add(foe); assert.ok(far(last, hq) > 100, 'it is lost by then');
});
test('until it falls the attackers have the plane and their mates only; then it is theirs, guns, packs and vehicles with it', () => {
  const g = new Game({ hash: 'x', map: valley() }, { battle: 32, luck: dice() }), b = g.battle; b.fill = () => {}; b.start(1, 1); const P = b.push, foe = other(P.side), { map } = g.current, hq = b.flags.at(-1), mine = map.guns.filter((q) => q.base === map.guns.reduce((a, o) => (Math.hypot(o.x - hq.x, o.z - hq.z) < Math.hypot(a.x - hq.x, a.z - hq.z) ? o : a)).base);
  const p = g.add('p', null); p.team = p.s.team = P.side; p.squad = 0; b.clean(p); assert.ok(homeless(b, P.side) && !homeless(b, foe)); assert.deepEqual(drops(b, P.side), []); for (const place of [null, { x: hq.x, z: hq.z }, { plane: true }, { x: 0, z: 0 }, { mate: 99 }]) { p.s.air = 0; g.spawn(p, place); assert.equal(p.s.air, 1); }
  assert.ok(mine.length === 8 && mine.every((o) => o.team === foe)); assert.ok(g.packs.own.some((o) => inside(map.shut, o.x, o.z) && o.team === foe));
  const cars = map.cars.filter((c) => shut(map, c)); assert.ok(cars.length >= 4, `${cars.length}`); g.garage.told(); const c = cars.find((o) => !o.kind), by = () => ({ ...p.s, air: 0, grounded: true, x: c.box.x + 1.6 * c.box.cos, y: c.box.y - 0.6, z: c.box.z - 1.6 * c.box.sin }), s = by(); assert.equal(seatFor(map, s), null); for (const o of cars) { g.garage.hurt(o, 500, p); assert.equal(o.hp, 100, 'whole until then'); }
  for (let i = 0; i < 60 * (PUSH.lands + 1); i++) g.update(); hq.owner = P.side; hq.hold = P.side === 1 ? -100 : 100; g.update(); assert.equal(P.sector, 2); assert.equal(map.shut, null); assert.ok(!homeless(b, P.side)); assert.ok(mine.every((o) => o.team === P.side)); assert.ok(g.packs.own.every((o) => o.team === (Math.hypot(o.x - hq.x, o.z - hq.z) < 90 ? P.side : foe)));
  g.garage.told(); assert.ok(seatFor(map, by()), 'now he may'); p.s.air = 0; g.spawn(p, null); assert.equal(p.s.air, 0); assert.ok(Math.hypot(p.s.x - b.bases[P.side - 1].x, p.s.z - b.bases[P.side - 1].z) < 60); assert.ok(drops(b, P.side)[0].base && !drops(b, P.side).some((f) => f.hq));
});
test('all four sectors taken is as far as one can get, and the browser is told the same', () => {
  const { g, b, P, take, run } = match(true), told = () => readBattle(new Reader(writeBattle(new Writer(256), b).bytes())); const t = told(); assert.deepEqual(t.flags.map((f) => [f.sector, f.owner, f.hq]), b.flags.map((f) => [f.sector, f.owner, !!f.hq])); assert.ok(homeless(t, P.side)); assert.deepEqual(waveOf(t, t.push.began), g.current.map.wave);
  run(PUSH.lands + 1); for (let n = 1; n < 4; n++) { take(n); run(0.1); assert.equal(P.sector, n + 1); assert.equal(P.reach, n * 60); run(PUSH.opens + 1); } take(4); run(0.1); assert.ok(P.turn); assert.equal(P.results[P.side].reach, 240);
  run(PUSH.turn + 1); assert.equal(P.round, 2); assert.ok(g.current.map.shut && homeless(b, P.side)); assert.ok(g.current.map.guns.every((o) => o.team === other(P.side)), 'both bases are the defenders’'); b.start(1, 0); assert.equal(b.flags.length, 5); assert.equal(g.current.map.shut, null); assert.deepEqual([1, 2].map((n) => g.current.map.guns.filter((o) => o.team === n).length), [8, 8]);
});
test('two planes over the base, so that one is always near', () => {
  const { g, b, P } = match(true), { map } = g.current, hq = b.flags.at(-1); assert.equal(planesOf(map.wave), 2); assert.equal(planesOf(null), 1); let longest = 0; const near = [1e9, 1e9];
  for (let t = 60 * 4; t < 60 * 240; t += 6) { const at = P.began + t; longest = Math.max(longest, soonest(at, map.half, map.wave).wait); for (const n of [0, 1]) { const p = planeAt(at, map.half, map.wave, n); if (p.green) near[n] = Math.min(near[n], Math.hypot(p.x - hq.x, p.z - hq.z)); } } assert.ok(longest < 15, `${longest}`); assert.ok(near.every((d) => d < 40), near.join());
});
test('between the rounds nobody is hurt and nothing counts', () => {
  const { g, b, P, add, run } = match(), a = add(P.side), d = add(other(P.side)); run(PUSH.lands + 1); P.over(); assert.ok(idle(b)); const was = [a.score, a.kills, d.falls, d.s.hp]; d.safeTill = 0; g.combat.harm(d, a, 200, 0); b.gain(a, 100, 1, d.id); assert.deepEqual([a.score, a.kills, d.falls, d.s.hp], was);
  run(PUSH.turn + 1); assert.equal(P.round, 2); assert.ok(!idle(b)); d.safeTill = 0; g.combat.harm(d, a, 200, 0); assert.ok(a.score > was[0]);
});
test('who has won, and what decided it: how far, then the tickets left, then the time', () => {
  const r = (reach, tickets, took) => ({ reach, tickets, took }); assert.deepEqual(decides(r(100, 0, 9000), r(90, 40, 60)), { by: 'reach', winner: 1 }); assert.deepEqual(decides(r(240, 3, 60), r(240, 9, 9000)), { by: 'tickets', winner: 2 }); assert.deepEqual(decides(r(60, 0, 9000), r(60, 0, 6000)), { by: 'time', winner: 2 });
});
test('both rounds go into the career', () => {
  const { g, b, P, add, run } = match(true), p = add(P.side), kept = []; p.key = 'a'.repeat(32); p.played = true; g.profiles = { pending: Promise.resolve(), read: async () => null, record: (key, m) => kept.push(m) };
  P.reach = 90; P.took = 600; P.over(); run(PUSH.turn + 1); p.played = true; P.reach = 60; P.took = 1200; P.over(); const [m] = kept; assert.equal(kept.length, 1); assert.equal(m.mode, 1); assert.equal(m.sectors, 4); assert.equal(m.winner, p.team); assert.equal(m.rounds.length, 2); assert.equal(m.rounds[p.team - 1].reach, 90); assert.equal(m.rounds[2 - p.team].secs, 20);
});
test('once they are half way the attackers’ cars and tank come there; helicopters, the defenders and Conquest keep to the base', () => {
  const g = new Game({ hash: 'x', map: valley() }, { battle: 32, luck: dice() }), b = g.battle; b.fill = () => {}; b.start(1, 1); const P = b.push, me = P.side, foe = other(me), { map } = g.current, G = () => g.garage.bases, far = (p, q) => Math.hypot(p.x - q.x, p.z - q.z), home = b.bases[me - 1], theirs = b.bases[foe - 1], run = (s) => { for (let i = 0; i < s * 60; i++) g.update(); };
  const of = (kind, q) => map.cars.find((c) => (c.kind || 0) === kind && far(c.home, q) < 130), tank = of(2, home), air = [1, 3].map((k) => of(k, home)), other2 = of(2, theirs); assert.ok(tank && air.every(Boolean) && other2); P.opens = 0; P.fall(); assert.ok(far(G()[me - 1], home) < 1, 'not yet'); run(1);
  P.opens = 0; P.fall(); assert.ok(far(G()[me - 1], home) < 1, 'the first flag outside the base is not half way'); P.opens = 0; P.fall(); assert.equal(P.sector, 4); assert.equal(parksOf(b), 3); const f = b.flags.filter((q) => q.sector === 3), lot = G()[me - 1]; assert.ok(f.some((q) => far(q, lot) < 1)); assert.ok(lot.spots.length >= 2); assert.ok(far(G()[foe - 1], theirs) < 1); run(30);
  assert.ok(map.cars.some((c) => !c.kind && far(c, lot) < 48), 'a car is there'); assert.ok(far(tank, lot) < 150 && far(tank, tank.home) < 5, `the tank too: ${far(tank, lot) | 0}`); assert.ok(air.every((c) => far(c, home) < 130)); assert.ok(far(other2, theirs) < 130); assert.ok(map.cars.filter((c) => !c.kind && far(c, theirs) < 100).length >= 1);
  assert.ok(f.every((q) => drops(b, me).includes(q))); assert.ok(!drops(b, foe).some((q) => q.sector === 3));
  b.swap(); assert.ok(far(G()[P.side - 1], b.bases[P.side - 1]) < 1, 'the second round begins at the base again'); b.start(1, 0); assert.ok([1, 2].every((t) => far(G()[t - 1], b.bases[t - 1]) < 1));
});
test('half way, on a map with any number of flags, and one still drops in there later on', () => {
  const from = { x: 0, z: 0 }, to = { x: 0, z: 900 }, of = (n, hq) => { const all = Array.from({ length: n }, (_, i) => ({ x: 0, z: 100 * (i + 1), owner: 1, hold: -100 })); if (hq) all.push({ x: 0, z: 0, hq: true }); const s = sectorsOf(all, from, to); return { bases: [from, to], flags: all.map((f, i) => ({ ...f, sector: s[i] })) }; };
  assert.deepEqual([3, 4, 5, 6, 7, 8].map((n) => parksOf(of(n, false))), [1, 1, 2, 2, 2, 2]); assert.deepEqual([3, 5, 7].map((n) => parksOf(of(n, true))), [2, 3, 3]); const b = { ...of(7, true), push: { side: 1, sector: 5 } }; assert.deepEqual(drops(b, 1).filter((q) => !q.base).map((q) => q.sector).sort(), [3, 3, 4, 4]); b.push.sector = 3; assert.ok(!b.flags.some((f) => parksAt(b, 1, f)));
});
test('the next battle on a map is fought from the other end, with A by the base that is attacked first; both rounds of one from the same', () => {
  const g = new Game({ hash: 'x', map: valley() }, { battle: 32, luck: dice() }), b = g.battle; b.fill = () => {}; b.start(1, 1); const first = b.home, A = b.flags.slice(0, 5).map((f) => f.x), hq = b.flags.at(-1), far = (p, q) => Math.hypot(p.x - q.x, p.z - q.z), ways = [...b.ways]; b.swap(); assert.equal(b.home, first, 'the second round'); assert.deepEqual(b.flags.slice(0, 5).map((f) => f.x), A);
  b.again(); assert.notEqual(b.home, first); assert.equal(b.push.round, 1); assert.equal(b.bases[b.push.side - 1], b.home); assert.deepEqual(b.flags.slice(0, 5).map((f) => f.x), [...A].reverse()); assert.ok(far(b.flags.at(-1), b.home) < 80 && far(b.flags.at(-1), hq) > 200); assert.ok(inside(g.current.map.shut, b.flags.at(-1).x, b.flags.at(-1).z)); assert.equal(b.ways[0], ways[4]); assert.equal(b.ways[0][b.nav.at(b.flags[0].x, b.flags[0].z)], 0); assert.ok(b.bots.motor.left(0, b.flags[0].x, b.flags[0].z) < 40); assert.deepEqual(b.flags.map((f) => f.sector), [2, 3, 3, 4, 4, 1]);
  for (let i = 0; i < 300; i++) g.update(); b.again(); assert.equal(b.home, first); const h = new Game({ hash: 'x', map: valley() }, { battle: 32, luck: dice(), ends: g.ends }); assert.notEqual(h.battle.home.x, first.x, 'also in a match of its own, and after another map');
});

test('custom sectors stay together and reverse as units with the attack direction', () => {
  const bases = [{ x: 0, z: 0 }, { x: 0, z: 500 }];
  const flags = [1, 2, 1, 3, 2, 3, 1, 3].map((group, i) => ({ x: i * 5, z: group * 100, group }));
  for (const ends of [bases, [...bases].reverse()]) {
    const ordered = inOrder(flags, ...ends);
    assert.deepEqual(sectorsOf([...ordered, { hq: true }], ...ends), [2, 2, 2, 3, 3, 4, 4, 4, 1]);
    assert.deepEqual(ordered.slice(0, 3).map(f => f.group), Array(3).fill(ends[0] === bases[0] ? 1 : 3));
  }
});

test('all eight individual flag sectors plus HQ fit in the battle snapshot', () => {
  const { b } = match(true);
  b.flags = Array.from({ length: 8 }, (_, i) => ({ ...b.flags[0], sector: i + 2, hq: false }));
  b.flags.push({ ...b.flags[0], sector: 1, hq: true });
  const told = readBattle(new Reader(writeBattle(new Writer(256), b).bytes()));
  assert.deepEqual(told.flags.map(f => f.sector), [2, 3, 4, 5, 6, 7, 8, 9, 1]);
  assert.deepEqual(told.flags.filter(f => f.hq).map(f => f.sector), [1]);
});

test('Last Resort is offered to a human defender once and cannot be accepted by an attacker or a stale round', async () => {
  const { decide } = await import('../server/last-resort.js');
  const { OFFER, FLIGHT, IMPACT, RESORT, headquarters } = await import('../shared/last-resort.js');
  const { g, b, P, add } = match(true);
  const a = add(P.side), d = add(other(P.side));
  a.conn = d.conn = { send() {} };
  P.opens = 0;
  P.sector = P.last;
  P.update(g.tick);
  assert.ok(!P.resort);
  for (const f of P.fought) f.hold = P.side === 1 ? -50 : 50;
  P.update(g.tick);
  assert.equal(P.resort.phase, OFFER);
  assert.equal(P.resort.player, d);
  const wire = new Writer(1024);
  writeBattle(wire, b);
  assert.equal(readBattle(new Reader(wire.bytes())).push.resort.recipient, d.id);
  decide(P, a, P.began, true);
  decide(P, d, P.began + 1, true);
  assert.equal(P.resort.phase, OFFER);
  decide(P, d, P.began, true);
  decide(P, d, P.began, false);
  assert.equal(P.resort.phase, FLIGHT);
  const map = g.current.map, q = headquarters(map, b.bases[P.side - 1]);
  const { newCar } = await import('../shared/car.js');
  map.cars = [0, RESORT.radius + 1].map(offset => newCar(map, q.x + offset, q.z, 0));
  const hp = map.cars[1].hp;
  g.tick = P.resort.at;
  P.update(g.tick);
  assert.equal(P.resort.phase, IMPACT);
  assert.equal(map.cars[0].hp, 0);
  assert.equal(map.cars[1].hp, hp);
  assert.ok(g.garage.blocked(P.side));
  assert.ok(!g.garage.blocked(other(P.side)));
  assert.equal(b.winner, 0);
  b.lay();
  assert.ok(!P.resort && !g.garage.blocked(P.side));
});

test('Last Resort transfers a disconnected offer, closes on decline or timeout and never asks a bot', async () => {
  const { advance, decide } = await import('../server/last-resort.js');
  const { CLOSED, OFFER } = await import('../shared/last-resort.js');
  const bot = { id: 1, bot: {}, conn: {}, team: 2 }, human = { id: 2, conn: {}, team: 2 };
  const game = { tick: 20, players: new Map([[1, bot], [2, human]]) };
  const push = { battle: { game, luck: () => 0 }, side: 1, sector: 2, last: 3, began: 1 };
  advance(push, 0.9, game.tick);
  assert.ok(!push.resort);
  push.sector = 3;
  advance(push, 0.8, game.tick);
  const end = push.resort.at;
  assert.equal(push.resort.player, human);
  human.away = true;
  advance(push, 0.8, ++game.tick);
  assert.equal(push.resort.player, null);
  const next = { id: 3, conn: {}, team: 2 };
  game.players.set(next.id, next);
  advance(push, 0.8, ++game.tick);
  assert.equal(push.resort.player, next);
  assert.equal(push.resort.at, end);
  decide(push, next, 1, false);
  advance(push, 0.9, ++game.tick);
  assert.equal(push.resort.phase, CLOSED);
  push.resort = null;
  advance(push, 0.9, ++game.tick);
  assert.equal(push.resort.phase, OFFER);
  game.tick = push.resort.at;
  decide(push, next, 1, true);
  advance(push, 0.9, game.tick);
  assert.equal(push.resort.phase, CLOSED);
  assert.doesNotThrow(() => decide(null, next, 1, true));
});
