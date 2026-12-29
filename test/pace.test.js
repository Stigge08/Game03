import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Pace } from '../public/js/render/pace.js';

// cost: how long a frame takes at a given sharpness, on a screen that shows 60 a second
const run = (p, secs, cost) => { let t = 0, n = 0; const seen = []; while (t < secs * 1000) { const ms = Math.max(16.7, cost(p.scale)); t += ms; n++; if (p.frame(ms)) seen.push(p.scale); } return { n, seen }; };
test('smooth: the picture stays sharp', () => { const p = new Pace(); run(p, 30, () => 12); assert.equal(p.scale, 1); assert.equal(p.busy, false); });
test('a slow graphics chip gets fewer points within two seconds, and keeps 60', () => { const p = new Pace(); run(p, 2.5, (s) => 26 * s * s); assert.ok(26 * p.scale ** 2 < 19, `scale ${p.scale}`); assert.ok(p.scale > 0.7); });
test('when the smoke has gone, it is sharp again', () => { const p = new Pace(); run(p, 3, (s) => 30 * s * s); assert.ok(p.scale < 0.85); run(p, 60, (s) => 11 * s * s); assert.equal(p.scale, 1); });
test('it does not swing back and forth where full sharpness is too much', () => { const p = new Pace(); const { seen } = run(p, 300, (s) => 24 * s * s); assert.ok(seen.length < 24, `${seen.length} changes`); });
test('a slow processor: fewer points do not help, so they come back', () => { const p = new Pace(); run(p, 10, () => 27); assert.equal(p.scale, 1); assert.equal(p.busy, true); });
test('single hitches change nothing', () => { const p = new Pace(); for (let i = 0; i < 900; i++) p.frame(i % 40 ? 16.7 : 70); assert.equal(p.scale, 1); });
test('told how long the graphics chip takes, it knows at once which of the two is slow', () => {
  const a = new Pace(); a.gpu = 5; run(a, 10, () => 27); assert.equal(a.scale, 1); assert.equal(a.busy, true);
  const b = new Pace(); let least = 1; run(b, 20, (s) => { b.gpu = 26 * s * s; least = Math.min(least, s); return b.gpu; }); assert.ok(b.gpu < 17); assert.ok(least > 0.65);
});
test('some frames that just miss the screen, with a loaded graphics chip: a little less sharp until none do', () => {
  const p = new Pace(); let n = 0; for (let i = 0; i < 3000; i++) { const need = 17.6 * p.scale ** 2, miss = need > 16.7 && n++ % 5 === 0; p.gpu = need > 16.7 ? 33 : need; p.frame(miss ? 33.4 : 16.7); } assert.ok(p.scale < 0.98 && p.scale > 0.85, `${p.scale}`);
  const q = new Pace(); q.gpu = 9; for (let i = 0; i < 3000; i++) q.frame(i % 5 ? 16.7 : 33.4); assert.equal(q.scale, 1, 'not when the chip has time left');
});
test('a chip grown warm, one picture in eight late: it reacts within two seconds; two late ones in half a second change nothing', () => {
  const p = new Pace(); p.gpu = 33; let at = 0; for (let i = 0; i < 240 && !at; i++) { p.frame(i % 8 ? 16.7 : 33.4); if (p.scale < 1) at = i; } assert.ok(at > 0 && at < 120, `after ${at} pictures`);
  const q = new Pace(); q.gpu = 16; for (let i = 0; i < 900; i++) q.frame(i % 30 < 2 ? 33.4 : 16.7); assert.equal(q.scale, 1);
});
