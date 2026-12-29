import test from 'node:test';
import assert from 'node:assert/strict';
import { Part } from '../public/js/render/part.js';

test('a less sharp picture: the canvas keeps its size, everything lands in its lower left part, which is stretched to fill the page', () => {
  const seen = [], canvas = { width: 2018, height: 1139, style: {} }, r = { domElement: canvas, setViewport: (...a) => { seen.push(a); }, getViewport: () => null }, p = new Part(r), last = () => seen.at(-1);
  p.set(1, 1440, 813); assert.deepEqual(last(), [0, 0, 1440, 813]); assert.equal(canvas.style.transform, '');
  p.set(0.8, 1440, 813); assert.equal(canvas.width, 2018); const [, , w, h] = last(), points = [w * 2018 / 1440, h * 1139 / 813]; for (const v of points) assert.ok(Math.abs(v - Math.round(v)) < 1e-6, 'whole points');
  const [x, y] = canvas.style.transform.match(/[\d.]+/g).map(Number); assert.ok(Math.abs(x * w - 1440) < 1e-6 && Math.abs(y * h - 813) < 1e-6);
  r.setViewport(720, 0, 720, 813); assert.ok(Math.abs(last()[0] - w / 2) < 1e-9, 'the right half of a split screen');
  const kept = r.getViewport({ set(...a) { this.isVector4 = true; [this.x, this.y, this.z, this.w] = a; return this; } }); assert.equal(kept.x, 720); r.setViewport(kept); assert.ok(Math.abs(last()[0] - w / 2) < 1e-9, 'put back as it was, not made smaller twice');
});
