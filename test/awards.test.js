import test from 'node:test';
import assert from 'node:assert/strict';
import { ribbons } from '../shared/awards.js';
import { count, down, leaders } from '../server/statistics.js';
import { finish, supply } from '../server/awards.js';
import { Reader, Writer } from '../fieldkit/wire/codec.js';
import { readStats, writeStats } from '../shared/statistics.js';
const player = (id) => ({ id, team: 1, stats: {}, s: { kit: 1 }, score: 100 });
const earned = (p, key) => p.awards.earned[ribbons.find((r) => r.key === key).id];

test('repeat ribbons and MVP survive the scoreboard wire without adding score', () => {
  const p = player(1), q = player(2);
  count(p, 'revives', 16);
  count(p, 'healed', 299);
  assert.equal(earned(p, 'healed'), undefined);
  count(p, 'healed');
  finish([q,p]);
  assert.equal(earned(p,'revives'),3);
  assert.equal(earned(p,'guardian'),1);
  assert.equal(earned(p,'healed'),1);
  assert.equal(earned(p,'mvp'),1);
  assert.equal(p.score,100);
  const bytes = writeStats(new Writer(), [q,p], leaders([q,p])).bytes();
  assert.deepEqual(readStats(new Reader(bytes)).players.get(1).earned,p.awards.earned);
});
test('distinct recipients, non-overlapping bursts and streak thresholds', () => {
  const p = player(1), game = { tick: 0 };
  for (const id of [1,1,2,3,4,5]) {
    count(p,'supplies');
    supply(p,{ id });
  }
  assert.equal(earned(p,'quartermaster'),1);
  for (let i=0;i<10;i++) down({game},{},p);
  assert.equal(earned(p,'triple'),3);
  assert.equal(earned(p,'rampage'),2);
  assert.equal(earned(p,'unstoppable'),1);
});

test('team player recognises assists and support, squad totals stay on one side', () => {
  const a = player(1), b = player(2), c = player(3);
  a.squad = b.squad = c.squad = 0;
  c.team = 2;
  c.score = 180;
  count(a, 'assists', 3);
  count(b, 'support', 125);
  count(c, 'objective', 100);
  finish([a,b,c]);
  assert.equal(earned(a,'teamPlayer'),1);
  assert.equal(earned(b,'teamPlayer'),undefined);
  assert.equal(earned(a,'bestSquad'),1);
  assert.equal(earned(b,'bestSquad'),1);
  assert.equal(earned(c,'bestSquad'),undefined);
  assert.equal(earned(c,'mvp'),1);
});
test('each headshot earns a ribbon and five still earn Headhunter', () => {
  const a = player(1);
  count(a,'heads',5);
  for (const r of ribbons.filter((r) => r.key==='heads')) assert.equal(a.awards.earned[r.id],5/r.step);
});
