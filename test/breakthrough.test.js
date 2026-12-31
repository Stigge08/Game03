import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decodeMap } from '../shared/terrain.js';
import { PUSH, TICKETS, drops, inPlay, other, readBattle, sectorsOf, toFace, writeBattle } from '../shared/battle.js';
import { SAY } from '../shared/squad.js';
import { Reader, Writer } from '../fieldkit/wire/codec.js';
import { Game } from '../server/game.js';

const dice = (n = 11) => () => { n = (n * 1103515245 + 12345) & 0x7fffffff; return n / 0x7fffffff; };
const valley = () => { const raw = readFileSync(new URL('../maps/official/valley.g3map', import.meta.url)); return decodeMap(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)); };
const match = () => {
  const g = new Game({ hash: 'x', map: valley() }, { cars: false, battle: 32, luck: dice() }), b = g.battle; b.fill = () => {}; b.start(1, 1);
  const add = (team, f) => { const p = g.add(`p${g.players.size}`, null); p.team = p.s.team = team; p.squad = 0; b.clean(p); g.spawn(p, null); if (f) Object.assign(p.s, { x: f.x, z: f.z }); p.safeTill = 0; return p; };
  const own = (f, team) => { f.owner = team; f.hold = team === 1 ? -100 : 100; };
  return { g, b, P: b.push, add, own, take: (n) => { for (const f of b.flags) if (f.sector === n) own(f, b.push.side); }, run: (s) => { for (let i = 0; i < s * 60; i++) g.update(); } };
};
test('the five flags of the valley lie in three sectors, from the attackers’ base on', () => {
  const { bases, flags } = valley().meta.battle; assert.deepEqual(sectorsOf(flags, bases[0], bases[1]), [1, 2, 2, 3, 3]); assert.deepEqual(sectorsOf(flags, bases[1], bases[0]).length, 5); assert.equal(sectorsOf(flags.slice(0, 2), bases[0], bases[1]), null);
});
test('only the sector that is fought for can be taken, and only once it is open', () => {
  const { b, P, add, run } = match(); assert.ok(b.flags.every((f) => f.owner === other(P.side))); assert.deepEqual(b.flags.map((f) => inPlay(b, f)), [true, false, false, false, false]);
  const p = add(P.side, b.flags[0]), q = add(P.side, b.flags[1]); run(PUSH.opens - 1); assert.equal(Math.abs(b.flags[0].hold), 100, 'not open yet');
  run(26); assert.equal(P.sector, 2); assert.equal(b.flags[0].owner, P.side); assert.equal(b.flags[1].owner, other(P.side), 'he stood there in vain'); assert.equal(b.tickets[P.side], PUSH.tickets + PUSH.gain); assert.ok(p.score >= 250); assert.equal(q.score, 0);
});
test('both flags of a sector at the same time; the defenders may take one back, but not a sector', () => {
  const { b, P, own, take, run } = match(), foe = other(P.side); run(PUSH.opens + 1); take(1); run(0.1); assert.equal(P.sector, 2); run(PUSH.opens + 1); own(b.flags[1], P.side); run(1); assert.equal(P.sector, 2);
  own(b.flags[1], foe); own(b.flags[2], P.side); run(1); assert.equal(P.sector, 2); take(2); run(0.1); assert.equal(P.sector, 3); assert.ok(!P.open(b.flags[0]) && !P.open(b.flags[1]));
});
test('only the attackers lose tickets; without any it is over, but for a last fight at a flag', () => {
  const { g, b, P, add, run } = match(), a = add(P.side), d = add(other(P.side)); run(PUSH.opens + 1); g.combat.harm(a, d, 200, 0); g.combat.harm(a, d, 200, 0); assert.equal(b.tickets[P.side], PUSH.tickets - 1); g.combat.harm(d, a, 200, 0); g.combat.harm(d, a, 200, 0); assert.equal(b.tickets[other(P.side)], 0); assert.equal(b.winner, 0);
  const l = add(P.side, b.flags[0]), m = add(other(P.side), b.flags[0]); m.s.x += 2; l.s.hp = m.s.hp = 100; run(0.5); b.tickets[P.side] = 0; run(5); assert.ok(P.late && !P.turn, 'the last fight'); l.s.x += 150; run(0.5); assert.ok(P.turn, 'the round is over');
});
test('two rounds: the sides change ends and jobs, the scores stay, and who got further wins', () => {
  const { b, P, add, take, run } = match(), first = P.side, p = add(first); p.score = 500; const home = b.bases[first - 1]; run(PUSH.opens + 1); take(1); run(0.1); run(PUSH.opens + 1); b.tickets[first] = 0; run(0.1); assert.ok(P.turn); assert.equal(b.winner, 0); assert.ok(P.results[first].reach >= 80);
  run(PUSH.turn + 1); assert.equal(b.push, P); assert.equal(P.round, 2); assert.equal(P.side, other(first)); assert.equal(b.bases[P.side - 1], home, 'the attack comes from the same end'); assert.equal(P.sector, 1); assert.equal(p.score, 500); assert.equal(b.tickets[P.side], PUSH.tickets);
  run(PUSH.opens + 1); b.tickets[P.side] = 0; run(0.1); assert.equal(b.winner, first); run(31); assert.equal(b.winner, 0); assert.notEqual(b.push, P); assert.equal(b.push.round, 1); assert.equal(p.score, 0);
});
test('when a round begins the defenders are at their flags, and the attackers at their base', () => {
  const { b, P, add } = match(), far = (p, q) => Math.hypot(p.s.x - q.x, p.s.z - q.z); for (let i = 0; i < 12; i++) { const d = add(other(P.side)), a = add(P.side); assert.ok(b.flags.slice(0, 3).some((f) => far(d, f) < 40)); assert.ok(far(a, b.bases[P.side - 1]) < 90); }
});
test('where one drops in, and where he looks then', () => {
  const { b, P, take, run } = match(), foe = other(P.side), at = (team) => drops(b, team).filter((q) => !q.base).map((q) => b.flags.indexOf(q)); assert.deepEqual(at(P.side), []); assert.deepEqual(at(foe), [1, 2], 'not at the only flag'); assert.equal(toFace(b, P.side, b.bases[P.side - 1], null), b.flags[0]);
  run(PUSH.opens + 1); take(1); run(0.1); assert.deepEqual(at(P.side), [0]); assert.deepEqual(at(foe), [1, 2, 3, 4]); assert.ok(inPlay(b, toFace(b, P.side, b.flags[0], null)), 'onwards, not at the flag he stands by'); assert.equal(toFace(b, foe, b.flags[1], null), b.flags[1]);
});
test('bots go where the fight is, and an order for another sector is none', () => {
  const { g, b, P, add, take, run } = match(); b.size = 8; for (const t of [1, 2]) for (let i = 0; i < 4; i++) b.bots.add(t); const all = [...b.bots.all()]; assert.equal(all.length, 8); for (const p of all) assert.ok(P.serves(b.flags[b.bots.goal(p)], p.team, p.squad)); assert.ok(P.serves(b.flags[1], other(P.side), 3) && !P.serves(b.flags[1], other(P.side), 2) && !P.serves(b.flags[1], P.side, 3));
  const p = add(P.side); p.squad = 2; b.squads.say(p, SAY.POINT, 3); assert.equal(b.squads.ordered(p), -1); b.squads.say(p, SAY.POINT, 0); assert.equal(b.squads.ordered(p), 0);
  run(PUSH.opens + 1); take(1); run(1); assert.equal(b.squads.ordered(p), -1); for (const q of all) assert.ok(inPlay(b, b.flags[b.bots.goal(q)])); assert.ok(g.players.size);
});
test('over the wire, and Conquest as it was', () => {
  const { b, P } = match(), told = () => readBattle(new Reader(writeBattle(new Writer(256), b).bytes())); P.results[1] = { reach: 131 }; const t = told(); assert.deepEqual(t.flags.map((f) => [f.sector, f.owner]), b.flags.map((f) => [f.sector, f.owner])); assert.deepEqual(t.push, { side: P.side, round: 1, sector: 1, opens: P.opens, turn: 0, late: 0, reach: 0, results: [null, { reach: 131 }, null] });
  b.start(1, 0); assert.equal(b.push, null); assert.deepEqual(b.tickets, [0, TICKETS, TICKETS]); assert.equal(told().push, undefined); assert.ok(told().flags.every((f) => f.sector === undefined && f.owner === 0));
});
