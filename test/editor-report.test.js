import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blankMap } from '../shared/terrain.js';
import { reportOf } from '../public/js/editor-report.js';

const run = { mode: 1, seconds: 480, first: 18, wait: 27, late: 118, falls: 14.5, fighting: 27, calm: 25, flags: [{ letter: 'A', x: 5, z: -7, visits: 2, falls: 1, first: null }], faults: ['x is not a function (server/a.js:1:2), 3 times'], found: [{ what: 'a vehicle is stuck', x: 1, z: 2 }] };
test('the report says what is wrong, where, and with what numbers', () => {
  const map = blankMap(1024); map.meta.name = 'isle'; const t = reportOf(map, { verdict: [{ c: 'red', text: '12 fall each minute' }], says: [{ c: 'yellow', text: 'Hardly anybody goes to flag A', x: 5, z: -7 }], fresh: true, runs: [run], ways: { out: [{ ok: false, text: 'Tanks cannot pass', block: { x: 3, z: 4 } }] }, weight: { spots: [{ share: 0.5, x: 0, z: 0 }] } });
  for (const s of ['"isle"', 'WRONG: 12 fall each minute', 'flag A [at 5, -7]', 'x is not a function (server/a.js:1:2), 3 times', 'blocked: Tanks cannot pass [at 3, 4]', 'vehicle is stuck [at 1, 2]', '50% [at 0, 0] estimated']) assert.ok(t.includes(s), s);
});
test('a map nobody has looked at yet gives a report too', () => { const t = reportOf(blankMap(1024), { verdict: [], says: [], runs: [], ways: null, weight: null }); assert.match(t, /have not played/); assert.match(t, /not looked at yet/); });
test('bots climbing ask for lists in a way Node 20 knows', () => { assert.doesNotMatch(readFileSync(new URL('../server/climbers.js', import.meta.url), 'utf8'), /[^.]this\.bots\.all\(\)\.(some|filter|map|find)/); });
