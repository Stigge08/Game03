import test from 'node:test';
import assert from 'node:assert/strict';
import { Reader, Writer } from '../fieldkit/wire/codec.js';
import { prepareCareer, roundUnlocks } from '../server/statistics.js';
import { readStats, writeStats } from '../shared/statistics.js';
import { achievements, career } from '../shared/career.js';
import { ribbons } from '../shared/awards.js';
import { serviceRibbon } from '../public/js/medals.js';

test('live, podium and saved career agree on newly crossed tiers across kits', async () => {
  const prior = { matches:9, wins:9, totals:{ revives:24, heads:50 } };
  const b = { game:{ profiles:{ pending:Promise.resolve(), read:async()=>prior } } };
  const p = { key:'secret', id:1, team:1, played:true, kills:0, stats:{ 0:{revives:1},1:{revives:25} } };
  await prepareCareer(b,p);
  const names = indices => indices.map(i=>achievements[i].id);
  assert.deepEqual(names(roundUnlocks(b,p)),['lifesaver','lifesaver-1']);
  b.winner = 1;
  p.unlocks = roundUnlocks(b,p);
  const expected = career({matches:10,wins:10,totals:{revives:50,heads:50}}).earned.filter(id=>!career(prior).earned.includes(id));
  assert.deepEqual(names(p.unlocks),expected);
  const wire = writeStats(new Writer(),[p],Array(5)).bytes();
  const entry = readStats(new Reader(wire)).players.get(1);
  assert.deepEqual(names(entry.unlocks),expected);
  assert.equal(entry.remaining,undefined);
  b.practiceResult = true;
  assert.deepEqual(roundUnlocks(b,p),[]);
  b.practiceResult = false;
  p.played = false;
  assert.deepEqual(roundUnlocks(b,p),[]);
});

test('each medal threshold grants its XP once and existing awards stay credited', () => {
  assert.ok(achievements.length <= 255);
  assert.equal(new Set(achievements.map(g=>g.id)).size,achievements.length);
  for (const { id,stat,target } of achievements) {
    const at = n => career({ [stat]:n, totals:{[stat]:n} });
    assert.ok(!at(target-1).earned.includes(id));
    assert.ok(at(target).earned.includes(id));
    assert.equal(at(target).xp-at(target-1).xp,100+(stat==='wins'?200:0));
  }
});

test('each ribbon has artwork at feed and collection sizes', () => {
  for (const r of ribbons) for (const width of [112,216]) assert.match(serviceRibbon(r.id,width,30),/^<svg/);
});
