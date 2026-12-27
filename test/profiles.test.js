import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Profiles, recordBattle } from '../server/profiles.js';

test('completed careers survive a restart and reconnects do not double count', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'game03-career-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const profiles = new Profiles(dir, (error) => assert.fail(error));
  const key = 'a'.repeat(32);
  const player = { key, name: 'Rook', played: true, team: 1, score: 125, kills: 2, falls: 1,
    stats: { 1: { revives: 3 } }, awards: { earned: { 0: 2 } } };
  const battle = {
    game: { profiles, current: { map: { meta: { name: 'Valley' } } }, players: new Map([[1, player]]) },
    kept: new Map([[key, player]]), roundId: 'round-1', winner: 1, tickets: [0, 25, 0]
  };
  recordBattle(battle);
  recordBattle(battle);
  battle.roundId = 'practice';
  battle.practiceResult = true;
  recordBattle(battle);
  await profiles.pending;
  const restarted = new Profiles(dir, console.error);
  const result = await restarted.read(key);
  assert.equal(result.matches, 1);
  assert.equal(result.wins, 1);
  assert.equal(result.totals.revives, 3);
  assert.equal(result.classes[1].revives, 3);
  assert.equal(result.ribbons[0], 2);
  assert.equal(result.records.score.value, 125);
  assert.equal(result.history.length, 2);
  assert.equal(result.history[0].test, true);
  assert.equal(result.history[1].map, 'Valley');
  assert.equal(await restarted.read('../invalid'), null);
});

import { career } from '../shared/career.js';
import { MEDAL_LOOK } from '../public/js/medals.js';

test('existing totals earn medals and Gridline XP without a migration', () => {
  const fresh = career({});
  assert.equal(fresh.level, 1);
  assert.equal(fresh.earned.length, 0);
  for (const goal of fresh.goals) assert.ok(MEDAL_LOOK[goal.id]);
  const veteran = career({ matches: 1, wins: 1, totals: { score: 100, heads: 60 } });
  assert.equal(veteran.xp, 500);
  assert.equal(veteran.level, 2);
  assert.deepEqual(veteran.earned, ['unstoppable', 'headhunter']);
});

test('only the first eligible match grants an unlock and bonus', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'game03-unlocks-'));
  t.after(() => rm(dir, { recursive:true, force:true }));
  const db = new Profiles(dir, assert.fail), key = 'b'.repeat(32);
  for (const id of [1,2,3]) await db.record(key, { id, test:id === 1, team:1, winner:2,
    totals:{ score:300, revives:25 }, classes:{}, ribbons:{}, records:{} });
  const [last, first, practice] = (await db.read(key)).history;
  assert.equal(practice.xp, undefined);
  assert.deepEqual(first.unlocked, ['unstoppable','lifesaver']);
  assert.equal(first.xp, 500);
  assert.equal(first.promoted, true);
  assert.deepEqual(last.unlocked, []);
  assert.equal(last.xp, 300);
});
