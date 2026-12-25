// The glass in the windows (public/js/render/panes.js): which pane a shot goes through
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PANE, middle, through, windowOf } from '../public/js/render/panes.js';

test('a shot breaks the pane it goes through, from either side, and no other', () => {
  const w = windowOf(3, new THREE.Matrix4().makeRotationY(0.7).setPosition(40, 5, -12)), at = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(w.at).toArray(), shot = (x, y, a = 2, b = -2) => through(w, ...at(x, y, a), ...at(x, y, b));
  assert.deepEqual([[-0.3, 1.3], [0.3, 1.3], [-0.3, 2], [0.3, 2]].map(([x, y]) => shot(x, y)), [0, 1, 2, 3]); assert.equal(shot(0.3, 2, -2, 2), 3, 'from inside');
  assert.equal(shot(0, 1.4), -1, 'the bar in the middle'); assert.equal(shot(0.7, 1.4), -1, 'the wall beside it'); assert.equal(shot(0.3, 0.8), -1, 'under the sill'); assert.equal(shot(0.3, 1.4, 3, 1), -1, 'it stops before the glass'); assert.equal(shot(0.3, 1.4, 1, 1), -1, 'it goes nowhere');
  for (let k = 0; k < 4; k++) { const m = middle(w, k), out = new THREE.Vector3().setFromMatrixColumn(w.at, 2); assert.equal(through(w, ...m.clone().add(out).toArray(), ...m.clone().sub(out).toArray()), k); }
  assert.ok(PANE.y0 < PANE.bar && PANE.bar < PANE.y1);
});
