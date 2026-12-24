import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { LEVEL, Recorded, TAKES } from '../public/js/recorded.js';

const dir = new URL('../assets/sounds/combat/', import.meta.url), { sounds, formats } = JSON.parse(readFileSync(new URL('manifest.json', dir), 'utf8'));
test('every recorded sound the game asks for is there, in every format, and has a level', () => {
  for (const id of Object.values(TAKES).flat().map((t) => t[1])) assert.ok(sounds[id], id); assert.deepEqual(Object.keys(LEVEL).sort(), Object.keys(sounds).sort());
  for (const s of Object.values(sounds)) for (const f of s.files) for (const x of formats) assert.ok(existsSync(new URL(`${f}.${x}`, dir)), `${f}.${x}`);
  const text = readFileSync(new URL('../public/js/sound.js', import.meta.url), 'utf8'); for (const [, id] of text.matchAll(/_rec\(c, '(\w+)'/g)) assert.ok(sounds[id], `sound.js asks for ${id}`);
});
test('no take twice in a row, nothing when switched off or not loaded, and the choice is kept', () => {
  const r = new Recorded(), node = () => ({ gain: { value: 0 }, playbackRate: { value: 1 }, connect: (o) => o, start() {} }), src = [], ctx = { sampleRate: 44100, currentTime: 0, createGain: node, createBufferSource: () => { const n = node(); src.push(n); return n; } };
  assert.equal(r.play(ctx, {}, 0, 'rifle_shot'), 0, 'not loaded'); const list = [1, 2, 3].map((n) => ({ n, duration: 0.6 })); r.lists = new Map([['rifle_shot', list]]); r.bank.sounds.set('rifle_shot', { gain: 1, offset: 0, rate: 0.04, spread: 0.1 });
  for (let i = 0; i < 60; i++) assert.ok(r.play(ctx, {}, 5, 'rifle_shot') > 5.6); for (let i = 1; i < src.length; i++) assert.notEqual(src[i].buffer, src[i - 1].buffer); assert.equal(new Set(src.map((s) => s.buffer)).size, 3);
  assert.equal(r.play(ctx, {}, 5, 'debris'), 0, 'missing'); r.choose('rifle', 2); assert.equal(r.rifle, 'rifle_shot_heavy'); r.choose('on', false); assert.equal(r.has('rifle_shot'), false); assert.equal(r.play(ctx, {}, 5, 'rifle_shot'), 0);
});
