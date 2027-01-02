import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import '../server/game.js';
import { Testing } from '../server/testing.js';
import { directory } from '../public/js/test-directory.js';

const things = new Testing().list();
const { categories, find } = directory(things);
const ids = list => list.map(t => t.id);
test('each server test has one home, independent of shortcuts and review flags', () => {
  const home = categories.filter(a => !['Quick access', 'Review'].includes(a));
  assert.deepEqual(ids(home.flatMap(a => find(a))).sort(), ids(things.filter(t => !t.id.startsWith('class_'))).sort());
  assert.equal(find('Quick access')[0].id, 'range');
  assert.ok(!categories.includes('Review'));
  assert.equal(things.filter(t => t.id.startsWith('class_')).length, 5);
  for (const id of 'ch_tank ch_car ch_walls range_0 range_2 range_3 t_medic t_support t_engineer ch_assault ch_recon'.split(' '))
    assert.ok(!ids(things).includes(id));
  assert.equal(directory([{ id: 'later', group: 'New', name: 'New test' }]).find('Other').length, 1);
});
test('search spans categories, combines words and recognizes common names', () => {
  for (const [query, id] of [['  GRENADE range', 'range'], ['end game', 'finishRound'], ['fuel depot', 'f_boom'], ['ammo', 'full'], ['proximity mine', 'range']])
    assert.ok(ids(find('Vehicles', query)).includes(id), query);
  assert.deepEqual(find('Quick access', 'notfoundxyz'), []);
});
test('no method of the testing list is written twice (the later one would take the place of the first)', () => { const all = [...readFileSync(new URL('../server/testing.js', import.meta.url), 'utf8').matchAll(/^  (?:get |set |async |\*)?([a-zA-Z0-9]+)\(.*\{/gm)].map((m) => m[1]).filter((n) => !['if', 'for', 'while', 'switch'].includes(n)); assert.deepEqual(all.filter((n, k) => all.indexOf(n) !== k), []); });

test('Last Resort is featured and searchable from the testing directory', () => {
  assert.ok(ids(find('Quick access')).includes('lastResort'));
  assert.ok(ids(find('Match & tools')).includes('lastResort'));
  assert.ok(ids(find('Vehicles', 'nuke')).includes('lastResort'));
});
