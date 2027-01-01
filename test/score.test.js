import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchCue, MatchMusic, Score } from '../public/js/score.js';

test('music follows the local side and keeps its report until dismissed', () => {
  assert.equal(matchCue(true, '', 0, 1, true), 'loadout');
  assert.equal(matchCue(true, '', 0, 1, false, false, true), '');
  assert.equal(matchCue(true, '', 2, 1, true), 'defeat_theme');
  assert.equal(matchCue(true, '', 2, 2, false), 'victory_theme');
  assert.equal(matchCue(true, 'victory_theme', 0, 1, true), 'victory_theme');
  assert.equal(matchCue(false, 'victory_theme', 2, 2), '');
});

function context() {
  const starts = [];
  return { currentTime: 0, starts,
    createGain: () => ({ connect() {}, gain: { cancelScheduledValues() {}, setTargetAtTime() {} } }),
    createBufferSource: () => ({ connect: node => node, start: (_, offset) => starts.push(offset), stop() {} }),
    decodeAudioData: async () => ({ duration: 10 }) };
}
const response = { ok: true, arrayBuffer: async () => new ArrayBuffer(0) };
test('a late decode cannot restart music over the battlefield', async t => {
  t.mock.method(globalThis, 'fetch', async () => response);
  const ctx = context(), score = new Score(ctx, {});
  const old = score.play('menu_deployment');
  await score.play(null);
  await old;
  assert.deepEqual(ctx.starts, []);
});
test('loadout repeats once per buffer, deploy uses its tail without another download', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => response);
  const ctx = context(), music = new MatchMusic(), sound = { ctx, level: { all: 1, music: 0 } };
  music.update(sound, 'loadout');
  assert.equal(fetch.mock.callCount(), 0);
  sound.level.music = 0.7;
  music.update(sound, 'loadout');
  await new Promise(resolve => setImmediate(resolve));
  music.update(sound, 'loadout');
  assert.equal(music.score.voice.source.loopEnd, 8);
  music.update(sound, '');
  music.update(sound, '');
  assert.deepEqual(ctx.starts, [0, 8]);
  assert.equal(fetch.mock.callCount(), 1);
});
