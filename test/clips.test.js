import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CLIPS } from '../shared/clips.js';
const dir = new URL('../assets/characters/rugged_operator/', import.meta.url), manifest = JSON.parse(readFileSync(new URL('manifest.json', dir)));
test('the clip table agrees with the asset: names, durations, travel, turns, speeds, entries, markers', () => {
  const b = readFileSync(new URL(manifest.files.animations, dir)), j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)));
  assert.deepEqual(CLIPS.map((c) => c.name).sort(), manifest.clips.map((c) => c.name).sort());
  for (const m of manifest.clips) {
    const c = CLIPS.find((q) => q.name === m.name), a = j.animations.find((q) => q.name === m.name), dur = Math.max(...a.samplers.map((s) => j.accessors[s.input].max[0]));
    assert.ok(Math.abs(c.dur - dur) < 0.01, `${m.name} lasts ${dur}`); assert.equal(!!c.loop, !!m.loop, m.name); assert.equal(c.travel, m.travel?.forward, m.name); assert.equal(c.turn, m.turnDeg, m.name);
    if (c.ref) assert.equal(c.ref, m.referenceSpeed, m.name); if (c.entry) assert.equal(c.entry, m.traversal?.entryDistance ?? m.stairs?.entryDistance, m.name);
    for (const [k, t] of Object.entries(c.marks || {})) assert.equal(m.markers.find((q) => q.name === k)?.time, t, `${m.name} ${k}`);
  }
});
