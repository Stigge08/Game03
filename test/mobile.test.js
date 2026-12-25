import test from 'node:test';
import assert from 'node:assert/strict';
import { mobileProfile, mobileQuality } from '../public/js/mobile.js';
import { Controls } from '../public/js/controls.js';
import { Meter } from '../public/js/laglog.js';

test('mobile phase averages follow the same settling period and rolling window as CPU', () => {
  const phases = new Float32Array(6), meter = new Meter(phases);
  for (let i = 0; i < 700; i++) {
    phases[2] = i;
    meter.frame(17, i, null);
  }
  const f = meter.read();
  assert.equal(f.n, 600);
  assert.equal(f.cpu, 399.5);
  assert.deepEqual(f.phases, [0, 0, f.cpu, 0, 0, 0]);
  meter.clear();
  for (let i = 0; i < 40; i++) meter.frame(100, 100, null);
  phases.fill(2);
  for (let i = 0; i < 20; i++) meter.frame(16, 12, null);
  assert.deepEqual(meter.read().phases, [2, 2, 2, 2, 2, 2]);
});

test('mobile graphics ignore desktop touchscreens and tolerate missing hardware hints', () => {
  const touch = { maxTouchPoints: 5 };
  assert.equal(mobileProfile({ ...touch, platform: 'Win32' }, true), null);
  assert.equal(mobileProfile({ platform: 'MacIntel', maxTouchPoints: 0 }, false), null);
  assert.equal(mobileProfile({ ...touch, platform: 'MacIntel' }, true).level, 2);
  assert.equal(mobileProfile({ ...touch, userAgent: 'iPhone' }, false).pixels, 920000);
  assert.deepEqual(mobileProfile({ ...touch, userAgent: 'Android', deviceMemory: 4 }, true), { pixels: 650000, level: 2 });
});

test('a gamepad that is gone: fire is let go, touch or the keyboard takes over, and the game is told once', () => {
  const told = [], c = Object.assign(Object.create(Controls.prototype), { mobile: true, pad: { fire: true }, gpPrev: [true], on: (what) => told.push(what) });
  const g = { id: 'DualSense', mapping: 'standard', connected: true };
  c.connectPad(g);
  assert.equal(c.mode, 'pad');
  assert.equal(c.padStyle, 'ps');
  c.padGone();
  assert.equal(c.mode, 'touch');
  assert.equal(c.pad.fire, false);
  assert.deepEqual(c.gpPrev, []);
  c.connectPad(g);
  c.mobile = false;
  c.padGone();
  c.padGone();
  assert.equal(c.mode, 'kbm');
  assert.deepEqual(told, ['lost', 'lost'], 'once for each time');
});
test('only the lowest mobile Auto tier tightens detail distances and shadow budget', () => {
  const q = { grass: 1, shadows: [2048, 42] };
  mobileQuality(q, 0);
  assert.deepEqual(q, { grass: 1, shadows: [2048, 42] });
  mobileQuality(q, 2);
  assert.deepEqual(q, { grass: 2.8, trees: 2.6, soldiers: 3, shadows: [512, 22] });
});
