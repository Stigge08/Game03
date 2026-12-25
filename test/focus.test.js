// Going through menus by gamepad or arrow keys (public/js/focus.js): what comes next, what a gamepad says, and the hints
import test from 'node:test';
import assert from 'node:assert/strict';
import { PadKeys, footOf, nextTo, styleOf } from '../public/js/focus.js';

const box = (x, y, w = 100, h = 40) => ({ x, y, w, h });
test('the nearest thing that way comes next, straight ahead before aside, and nothing where there is nothing', () => {
  //  0 1 2
  //  3   4      5 is a wide one under them all
  const all = [box(0, 0), box(110, 0), box(220, 0), box(0, 50), box(220, 50), box(0, 100, 320)], go = (i, way) => { const rest = all.filter((_, k) => k !== i), n = nextTo(rest, all[i], way); return n < 0 ? -1 : all.indexOf(rest[n]); };
  assert.deepEqual([go(0, 'right'), go(1, 'right'), go(2, 'right'), go(2, 'left')], [1, 2, -1, 1]); assert.deepEqual([go(0, 'down'), go(2, 'down'), go(3, 'down'), go(5, 'down')], [3, 4, 5, -1]); assert.equal(go(1, 'down'), 3, 'the next row, though a little aside, and not past it'); assert.equal(go(4, 'up'), 2); assert.equal(go(0, 'up'), -1); assert.equal(go(3, 'right'), 4);
  // a column can be gone through both ways, each one once
  const col = Array.from({ length: 9 }, (_, i) => box(i % 3 * 4, i * 46, 120 + i * 9)), order = [0]; for (let i = 0; i < 8; i++) order.push(nextTo(col, col[order.at(-1)], 'down')); assert.deepEqual(order, [0, 1, 2, 3, 4, 5, 6, 7, 8]); for (let i = 8; i > 0; i--) assert.equal(nextTo(col, col[i], 'up'), i - 1);
});
test('a gamepad in menus: a button counts once, a direction held repeats after a moment', () => {
  const pad = (on = [], axes = [0, 0, 0, 0]) => ({ buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: on.includes(i) })), axes }), k = new PadKeys(), run = (g, s) => { const out = []; for (let t = 0; t < s - 1e-9; t += 1 / 60) out.push(...k.read(g, 1 / 60)); return out; };
  assert.deepEqual(run(pad([0]), 1), ['ok']); assert.deepEqual(run(pad(), 0.1), []); assert.deepEqual(run(pad([1]), 0.1), ['back']); assert.deepEqual(run(pad([4]), 0.1), ['before']); assert.deepEqual(run(pad([5]), 0.1), ['after']); assert.deepEqual(run(pad([13]), 0.3), ['down']); assert.ok(run(pad([13]), 1).length >= 6); assert.deepEqual(run(pad(), 0.1), []);
  assert.deepEqual(run(pad([], [0.9, 0, 0, 0]), 0.2), ['right']); assert.deepEqual(run(pad([], [0.3, -0.3, 0, 0]), 0.2), [], 'a stick a little off its middle is nothing'); assert.ok(!PadKeys.used(pad([], [0.2, 0, 0, 0]))); assert.ok(PadKeys.used(pad([7])));
});
test('the hints are those of the device in use, and only for what works there', () => {
  const keys = (o) => footOf(o).map((r) => r[0]), says = (o) => footOf(o).map((r) => r[1]), slider = { type: 'range' };
  assert.deepEqual(footOf({ mode: 'touch', e: {} }), []); assert.ok(keys({ mode: 'pad', e: {} }).includes('A')); assert.ok(!keys({ mode: 'pad', style: 'ps', e: {} }).some((k) => /^[AB]$|LB/.test(k)), 'a PlayStation pad has no A'); assert.ok(keys({ mode: 'kbm', e: {} }).includes('Enter')); assert.ok(!keys({ mode: 'kbm', e: {}, tabs: true }).join().includes('LB'));
  assert.deepEqual(says({ mode: 'pad', e: {}, tabs: true, back: '' }), ['Move', 'Choose', 'Tabs']); assert.deepEqual(says({ mode: 'pad', e: slider }), ['Move', 'Change', 'Back']); assert.equal(styleOf('DualSense Wireless Controller (054c)'), 'ps'); assert.equal(styleOf('Xbox Wireless Controller (045e)'), 'xbox');
});
