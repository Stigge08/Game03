import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apart, markOf, once, share } from '../public/js/render/load.js';

// a model file whose pictures the loader gives away as soon as it reads them, as KTX2Loader does: their memory is gone after that
function file(pictures, textures) {
  const views = pictures.map((p) => new Uint8Array(p).buffer), read = [];
  return { json: { textures: textures.map((source) => ({ source })), images: pictures.map((_, i) => ({ name: 'cloth', bufferView: i })) }, read, async getDependency(type, i) { if (type === 'bufferView') return views[i]; read.push(i); structuredClone(views[textures[i]], { transfer: [views[textures[i]]] }); return { of: this, i }; } };
}
test('the same picture in several files is unpacked once, also when the first one has been given away long ago', async () => {
  const a = file([[1, 2, 3, 4, 5], [9, 9, 9, 9, 9]], [0, 1, 0]), b = file([[1, 2, 3, 4, 5], [1, 2, 3, 4, 6]], [0, 1]); share(); once(a); once(b); apart();
  const first = await a.getDependency('texture', 0), other = await a.getDependency('texture', 1), again = await a.getDependency('texture', 2); assert.equal(again, first); assert.notEqual(other, first); assert.deepEqual(a.read, [0, 1]);
  assert.equal(await b.getDependency('texture', 0), first); assert.notEqual(await b.getDependency('texture', 1), first, 'one byte differs'); assert.deepEqual(b.read, [1]);
});
test('a picture is known by all of its bytes', () => {
  const base = Array.from({ length: 23 }, (_, i) => i), seen = new Set([markOf(new Uint8Array(base).buffer)]); for (let i = 0; i < 23; i++) { const n = base.slice(); n[i] ^= 128; seen.add(markOf(new Uint8Array(n).buffer)); } assert.equal(seen.size, 24);
});
