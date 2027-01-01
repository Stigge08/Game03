import test from 'node:test';
import assert from 'node:assert/strict';
import { CELL, DRY, blankMap } from '../shared/terrain.js';
import { setDown } from '../shared/lay.js';
import { yard } from '../shared/fort.js';
import { Nav } from '../shared/nav.js';
import { routes, wayFrom } from '../shared/routes.js';

function field(f = () => 5, bases = [{ x: 0, z: -150, t: 0, walls: true }, { x: 0, z: 150, t: 8, walls: true }], flags = [{ x: 0, z: -30 }, { x: 60, z: 0 }, { x: 0, z: 30 }]) { const m = blankMap(512), { n, half } = m; for (let k = 0; k < m.h.length; k++) m.h[k] = f((k % n) * CELL - half, Math.floor(k / n) * CELL - half); m.meta.woods = [1, 0]; setDown(m, m.h.slice(), { bases, flags, houses: [] }); return m; }
test('out of a base by its gates, however it is turned and wherever it stands', () => {
  for (let t = 0; t < 16; t++) { const x = (t * 7) % 5, z = (t * 3) % 4, m = field(undefined, [{ x, z, t, walls: true }, { x: 190, z: 190, t: 0, walls: false }], [{ x: -200, z: 0 }]), f = { x, z, t }; for (const car of [true, false]) { const nav = new Nav(m, car), q = wayFrom(nav, yard(f).cars[0], { x: -200, z: 0 }); assert.ok(q.ok, `turn ${t}, ${car ? 'car' : 'foot'}: ${q.block?.why}`); } }
});
test('open land is open to all, and what stops them is named where it is', () => {
  const m = field(), all = routes(m); assert.deepEqual(all.out.filter((q) => !q.ok).map((q) => q.text), []); assert.ok(all.none.includes('boat'));
  const w = field((x, z) => (Math.abs(z - 15) < 6 ? 40 : 5)), no = routes(w).out.filter((q) => !q.ok && q.who === 'foot' && q.side === 1); assert.equal(no.length, 1); assert.match(no[0].text, /flag C, it is too steep/); assert.ok(Math.abs(no[0].block.z - 15) < 14);
  const r = field(); for (let k = 0; k < r.h.length; k++) { const z = Math.floor(k / r.n) * CELL - r.half; if (Math.abs(z - 15) < 9) { r.h[k] = 1; r.w[k] = 4.6; } else if (Math.abs(z - 15) < 13) r.w[k] = 4.6; } const q = routes(r).out; assert.match(q.find((o) => o.who === 'car' && !o.ok).text, /too deep|too steep/);
});
