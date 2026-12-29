// Choosing and changing side: a bot gives way, the score stays, and people may gather on one side.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankMap } from '../shared/terrain.js';
import { AGAIN, SIDE, whyNoSide } from '../shared/squad.js';
import { C, S } from '../shared/protocol.js';
import { TICK_RATE } from '../shared/sim.js';
import { Reader, Writer } from '../fieldkit/wire/codec.js';
import { Game } from '../server/game.js';
const flat = () => { const m = blankMap(1024), flag = (x, z) => ({ x, z }); m.meta.course = null; m.meta.spawn = { x: 0, z: 0 }; m.meta.battle = { bases: [{ x: -300, z: 0 }, { x: 300, z: 0 }], flags: [flag(0, 300), flag(0, 0), flag(0, -300)] }; return m; };
function match(size = 16) {
  const g = new Game({ hash: 'x', map: flat() }, { cars: false, battle: size }), b = g.battle, run = (s) => { for (let i = 0; i < s * 60; i++) g.update(); }; run(1.1); let n = 0;
  const join = (team, land = true) => { const p = g.add(`P${++n}`, null); b.enlist(p); if (team) { p.team = p.s.team = team; p.squad = 0; } b.fill(); if (land) { g.spawn(p, null); p.hurtAt = -1e9; } return p; };
  const even = () => { assert.equal(b.count(1), size / 2); assert.equal(b.count(2), size / 2); }; even(); return { g, b, S: b.squads, run, join, even };
}
const other = (t) => 3 - t;
test('alone he goes where he likes; the sides stay as large, his score goes with him, and then he waits', () => {
  const { g, S, run, join, even } = match(), p = join(); Object.assign(p, { score: 700, kills: 4 }); const was = p.team; assert.deepEqual(S.cross(p, other(was)), [SIDE.DONE, other(was), 1]); assert.equal(p.team, other(was)); assert.equal(p.s.team, p.team); assert.equal(p.alive, false); even(); assert.deepEqual([p.score, p.kills], [700, 4]);
  g.spawn(p, null); p.hurtAt = -1e9; const [why, s] = S.cross(p, was); assert.equal(why, SIDE.WAIT); assert.ok(s > AGAIN - 3 && s <= AGAIN); assert.match(whyNoSide(why, s, 0, ''), /again in \d+ s/); g.tick += AGAIN * TICK_RATE; assert.equal(S.cross(p, was)[0], SIDE.DONE); run(1.1); even();
});
test('before he drops in he may change as often as he likes, or leave it to chance', () => {
  const { S, join, even } = match(), p = join(0, false); for (let i = 0; i < 6; i++) { assert.equal(S.cross(p, 1 + i % 2)[0], SIDE.DONE); assert.equal(p.team, 1 + i % 2); even(); } const got = new Set(); for (let i = 0; i < 60; i++) { assert.equal(S.cross(p, 0)[0], SIDE.DONE); got.add(p.team); } assert.equal(got.size, 2, 'truly by chance when all is even');
});
test('people may gather on one side, in squads of people, till it is full', () => {
  const { S, join, even } = match(8), all = [join(1), join(1), join(2), join(2)]; assert.equal(S.cross(all[0], 2)[0], SIDE.DONE); assert.equal(S.cross(all[1], 2)[0], SIDE.DONE); assert.ok(all.every((p) => p.team === 2 && p.squad === all[0].squad)); even();
  const late = join(1); assert.deepEqual(S.cross(late, 2), [SIDE.FULL, 0, 0]); assert.match(whyNoSide(SIDE.FULL, 0, 0, 'Rebels'), /Rebels/);
});
test('chance puts him with the people who are there', () => { const { S, join } = match(), a = join(2), p = join(1, false); for (let i = 0; i < 20; i++) { S.cross(p, 0); assert.deepEqual([p.team, p.squad], [2, a.squad]); } });
test('without bots people are kept even: when they join and when they change', () => {
  const { g, b, S, join } = match(); g.commander.bots = false; b.fill(); assert.equal([...g.players.values()].length, 0); const all = Array.from({ length: 6 }, () => join()); assert.equal(b.count(1), 3); assert.equal(b.count(2), 3); assert.deepEqual([1, 2].map((t) => new Set(all.filter((p) => p.team === t).map((p) => p.squad)).size), [1, 1], 'each side in one squad');
  const p = all.find((q) => q.team === 1); assert.deepEqual(S.cross(p, 2), [SIDE.UNEVEN, 4, 2]); assert.match(whyNoSide(SIDE.UNEVEN, 4, 2, ''), /4 against 2/); g.players.delete(all.find((q) => q.team === 2).id); assert.equal(S.cross(p, 2)[0], SIDE.DONE);
});
test('not in the middle of a fight, nor when it is over; shot dead he may', () => {
  const { g, b, S, join } = match(), p = join(), to = other(p.team); p.hurtAt = g.tick; assert.equal(S.cross(p, to)[0], SIDE.FIGHT); p.hurtAt = -1e9; p.s.hp = 0; assert.equal(S.cross(p, to)[0], SIDE.FIGHT); g.combat.die(p); assert.equal(S.cross(p, to)[0], SIDE.DONE); assert.equal(p.alive, false); b.winner = 1; assert.equal(S.cross(p, other(to))[0], SIDE.OVER);
});
test('coming back to the match he has the same side, and the wait goes on', () => {
  const { g, b, S, join } = match(), p = join(), to = other(p.team); p.key = 'k'; S.cross(p, to); g.spawn(p, null); b.remember(p); g.players.delete(p.id); b.fill(); const q = g.add('P', null); q.key = 'k'; b.enlist(q); assert.equal(q.team, to); g.spawn(q, null); q.hurtAt = -1e9; assert.equal(S.cross(q, other(to))[0], SIDE.WAIT);
});
test('asked for over the wire, and answered', () => {
  const { g, join } = match(), p = join(), got = []; p.conn = { send: (m) => got.push(new Reader(m)) }; const to = other(p.team); g.message(p, new Writer(2).u8(C.SIDE).u8(to).bytes()); const r = got[0]; assert.deepEqual([r.u8(), r.u8(), r.u8(), r.u8()], [S.SIDE, SIDE.DONE, to, 1]); g.message(p, new Writer(2).u8(C.SIDE).u8(9).bytes()); assert.equal(p.team, to);
});
