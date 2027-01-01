// What the editor keeps: its own folder for maps, drafts, and bots trying a map out
import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MapStore, sharedMaps } from '../server/maps.js';
import { trial } from '../server/trial.js';
import { blankMap, encodeMap } from '../shared/terrain.js';

const VALLEY = new URL('../maps/official/valley.g3map', import.meta.url);
test('maps of one’s own lie in the shared folder, official ones in the project, and a draft ends when it is saved', () => {
  const root = mkdtempSync(join(tmpdir(), 'g3-')), dir = join(root, 'game', 'maps'), yours = join(root, 'Game03-maps'); mkdirSync(join(dir, 'official'), { recursive: true }); cpSync(VALLEY, join(dir, 'official', 'valley.g3map')); assert.equal(sharedMaps(join(root, 'game'), {}), undefined); mkdirSync(yours); assert.equal(sharedMaps(join(root, 'game'), {}), yours); assert.equal(sharedMaps(root, { MAPS_DIR: '/x' }), '/x');
  const s = new MapStore(dir, undefined, yours), b = encodeMap(blankMap(512)); s.draft('hill', b); assert.deepEqual(s.more().drafts.map((d) => d.name), ['hill']); assert.ok(s.readDraft('hill').length); assert.throws(() => s.draft('../x', b)); assert.throws(() => s.draft('bad', new Uint8Array(20)));
  s.save('hill', b); assert.ok(existsSync(join(yours, 'custom', 'hill.g3map')) && !existsSync(join(dir, 'custom', 'hill.g3map'))); assert.deepEqual(s.more().drafts, []); assert.throws(() => s.save('valley', b), /official/); assert.throws(() => s.draft('no/good', b));
  s.promote('hill'); assert.ok(existsSync(join(dir, 'official', 'hill.g3map')) && !existsSync(join(yours, 'custom', 'hill.g3map')));
});
test('bots try a map out in a thread of their own, and it can be stopped', async () => {
  const bytes = new Uint8Array(readFileSync(VALLEY)), shares = [], t = trial(bytes, { mode: 1, minutes: 1, seed: 3 }, (v) => shares.push(v)), r = await t.done; assert.ok(shares.length); assert.ok(r.visits.reduce((a, v) => a + v, 0) > 100 && r.falls >= 0 && r.fighting >= 0);
  const u = trial(bytes, { minutes: 8 }); u.stop(); await assert.rejects(u.done);
});
