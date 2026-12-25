import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
test('every sound is of a kind that has a volume, and each kind names sounds that are there', async () => {
  const kept = new Map(); globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }; const { VOLUMES, gain, volume, keep, shown } = await import('../public/js/volumes.js');
  const text = read('../public/js/sound.js'), OF = eval(`({${/const OF = \{([\s\S]*?)\n\};/.exec(text)[1]}})`), named = Object.values(OF).flat(), ids = VOLUMES.map((v) => v.id); for (const k of Object.keys(OF)) assert.ok(ids.includes(k), k); assert.equal(new Set(named).size, named.length); assert.equal(new Set(VOLUMES.map((v) => v.key)).size, VOLUMES.length);
  const own = ['_chain', '_voiceOut', '_rec', 'ready', 'clack', 'as', 'blame', 'example'], methods = [...text.matchAll(/^  (?!if|for|while)([a-zA-Z_]\w*)\(.*\{([\s\S]*?)(?=^  (?:\/\/|get |[a-zA-Z_]\w*\(.*\{)|^\}$)/gm)]; assert.ok(methods.length > 40); for (const n of named) assert.ok(methods.some((m) => m[1] === n), `no ${n}`);
  for (const [all, n] of methods) if (/this\._(chain|voiceOut)\(/.test(all) && !own.includes(n)) assert.ok(named.includes(n), `${n} is of no kind (OF in sound.js)`);
  assert.equal(volume('all'), 0.7); assert.equal(volume('war'), 0); assert.equal(volume('radio'), 0.7); keep('radio', 0); assert.equal(volume('radio'), 0); kept.set('game03.volume', 'x'); assert.equal(volume('all'), 0.7); kept.set('game03.volume', '4'); assert.equal(volume('all'), 1); assert.deepEqual([gain('radio', 1), gain('weapons', 1), gain('radio', 0)], [1.5, 1, 0]); assert.deepEqual([shown(0), shown(0.35)], ['off', '35%']); delete globalThis.localStorage;
});
