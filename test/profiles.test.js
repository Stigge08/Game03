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
  for (const goal of fresh.goals) assert.ok(MEDAL_LOOK[goal.art]);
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
  assert.deepEqual(last.unlocked, ['unstoppable-1', 'lifesaver-1']);
  assert.equal(last.xp, 500);
});

import { deployed, fired, hitEnemy } from '../server/service.js';
import { TICK_RATE } from '../shared/sim.js';
import { writeFile } from 'node:fs/promises';

test('new tracking preserves legacy totals and records only verified dates and timed score', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'g03-upgrade-'));
  t.after(() => rm(dir, { recursive:true, force:true }));
  const db = new Profiles(dir, assert.fail), key = 'c'.repeat(32);
  const old = await db.read(key);
  old.matches = 1;
  old.totals.score = 950;
  old.ribbons[6] = 15;
  await writeFile(db.file(key), JSON.stringify(old));
  const p = { key, name:'Medic', id:1, team:1, conn:{}, played:true, alive:true, s:{kit:1,ride:1},
    service:{}, stats:{1:{revives:25,support:100}}, kills:0, falls:0, score:50, awards:{earned:{6:5}} };
  const game = { profiles:db, current:{map:{meta:{name:'Valley'},cars:[{kind:2}]}}, players:new Map([[1,p]]) };
  for (let i=0;i<TICK_RATE;i++) deployed(game);
  p.s.dead = true;
  deployed(game);
  p.s.dead = false;
  const shot = { gun:15, kit:1 };
  fired(game,p,shot,false);
  hitEnemy(p,shot);
  const sentry = { gun:13, from:{} };
  fired(game,p,sentry,false);
  hitEnemy(p,sentry);
  const battle = { game, kept:new Map(), roundId:'one', winner:1, tickets:[0,2,0] };
  recordBattle(battle);
  await db.pending;
  const saved = await db.read(key);
  assert.equal(saved.totals.score,1000);
  assert.equal(saved.totals.timedScore,50);
  assert.equal(saved.totals.seconds,1);
  assert.equal(saved.totals.bestClass,1);
  assert.equal(saved.totals.shots,1);
  assert.equal(saved.maps.Valley.wins,1);
  assert.equal(saved.vehicles[2].hits,1);
  assert.equal(saved.weapons[13].hits,1);
  assert.equal(saved.weapons[15].shots,1);
  assert.equal(saved.records.support.value,100);
  assert.equal(saved.dates.unstoppable,undefined);
  assert.equal(saved.dates.lifesaver,saved.history[0].at);
  assert.equal(saved.ribbons[6],20);
  assert.equal(saved.ribbonInfo[6].best,5);
});

test('server board isolates private data, ignores test rounds and refreshes after writes', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'g03-leaders-'));
  t.after(() => rm(dir, { recursive:true, force:true }));
  const db = new Profiles(dir, assert.fail), a = 'a'.repeat(32), b = 'b'.repeat(32);
  const match = { id:1, name:'A', at:'2026-01-01', team:1, winner:1, totals:{score:10}, ribbons:{0:3}, classes:{}, records:{} };
  await db.record(a, match);
  await db.record(b, {...match,name:'B',test:true});
  assert.equal((await db.leaderboard(b)).length,1);
  await db.record(b,{...match,name:'B',id:2,totals:{score:80}});
  const board = await db.leaderboard(a);
  assert.deepEqual(board.map(r=>[r.name,r.me]),[['B',false],['A',true]]);
  assert.ok(!JSON.stringify(board).includes(a));
  for (const r of board) for (const k of ['file','key','history','classes','dates']) assert.ok(!(k in r));
  await db.record(a,{...match,id:3,at:'2026-01-02',ribbons:{0:1}});
  assert.deepEqual((await db.read(a)).ribbonInfo[0],{first:'2026-01-01',last:'2026-01-02',best:3});
});

test('local teammates retain independent scores, awards and XP from the same match', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'game03-pair-'));
  t.after(() => rm(dir, { recursive:true, force:true }));
  const profiles = new Profiles(dir, error => assert.fail(error));
  const player = { key:'a'.repeat(32), name:'Rook', played:true, team:1, score:50, kills:0, falls:0,
    stats:{}, awards:{ earned:{} } };
  const guest = { ...player, key:'b'.repeat(32), name:'Rook-Guest', score:450, awards:{ earned:{ 0:1 } } };
  const game = { profiles, current:{ map:{ meta:{ name:'Valley' } } }, players:new Map([[1,player],[2,guest]]) };
  recordBattle({ game, kept:new Map(), roundId:'shared-round', winner:1, tickets:[0,80,0] });
  await profiles.pending;
  const [a,b] = await Promise.all([profiles.read(player.key), profiles.read(guest.key)]);
  assert.equal(a.name, player.name);
  assert.equal(b.name, guest.name);
  assert.equal(a.history[0].id, b.history[0].id);
  assert.equal(b.history[0].xp - a.history[0].xp, 400);
  assert.equal(a.ribbons[0] || 0, 0);
  assert.equal(b.ribbons[0], 1);
});
