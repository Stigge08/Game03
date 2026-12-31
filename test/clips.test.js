import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CLIPS, DOWNED, HOOKED, ID, JUMPED, LATER, ROPED, SEEN, SWUM } from '../shared/clips.js';
import { DOORSTEP, SEATS } from '../shared/car.js';
const dir = new URL('../assets/animations/male_operator/', import.meta.url), manifest = JSON.parse(readFileSync(new URL('manifest.json', dir)));
test('the clip table agrees with the asset: names, durations, travel, turns, speeds, entries, markers', () => {
  const read = (f) => { const b = readFileSync(new URL(f, dir)); return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12))); }, files = { animations: read(manifest.files.animations), animationsLater: read(manifest.files.animationsLater) };
  assert.deepEqual([...CLIPS.filter((c) => !c.made).map((c) => c.name), ...LATER, ...ROPED, ...HOOKED, ...JUMPED, ...SWUM, ...Object.keys(SEEN), ...Object.keys(DOWNED)].sort(), manifest.clips.map((c) => c.name).sort());
  for (const m of manifest.clips) {
    if (LATER.includes(m.name) || ROPED.includes(m.name) || HOOKED.includes(m.name) || JUMPED.includes(m.name) || SWUM.includes(m.name)) continue;
    const c = DOWNED[m.name] || CLIPS.find((q) => q.name === (SEEN[m.name] || m.name)), j = files[m.file || 'animations'], a = j.animations.find((q) => q.name === m.name), dur = Math.max(...a.samplers.map((s) => j.accessors[s.input].max[0]));
    assert.ok(Math.abs(c.dur - dur) < 0.01, `${m.name} lasts ${dur}`); assert.equal(!!c.loop, !!m.loop, m.name); assert.equal(!!c.car, !!m.vehicle, m.name); if (!c.car) { assert.equal(c.travel, m.travel?.forward, m.name); assert.equal(c.turn, m.turnDeg, m.name); }
    if (c.ref) assert.equal(c.ref, m.referenceSpeed, m.name); if (c.entry) assert.equal(c.entry, m.traversal?.entryDistance ?? m.stairs?.entryDistance, m.name);
    for (const [k, t] of Object.entries(c.marks || {})) assert.equal(m.markers.find((q) => q.name === k)?.time, t, `${m.name} ${k}`);
  }
  // getting in and out: where he stands beside the car, and where he sits
  for (const [id, end] of [[ID.vehicle_enter_driver, 'start'], [ID.vehicle_exit_driver, 'end']]) { const p = manifest.clips.find((c) => c.name === CLIPS[id - 1].name).vehicle[end], D = DOORSTEP[id]; assert.deepEqual([D.at[2], D.at[1], D.at[0]], p.fwdUpLeft); assert.ok(Math.abs(D.turn - p.headingDeg * Math.PI / 180) < 1e-9); }
  const e = manifest.clips.find((c) => c.name === 'vehicle_enter_driver'); assert.ok(Math.abs(DOORSTEP[ID.vehicle_enter_driver].at[0] - e.travel.forward - SEATS[0].at[0]) < 1e-9 && Math.abs(e.travel.up - SEATS[0].at[1]) < 1e-9);
});
