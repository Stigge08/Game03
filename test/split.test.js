import test from 'node:test';
import assert from 'node:assert/strict';
import { renderPair } from '../public/js/render/split.js';

for (const layout of ['vertical', 'horizontal']) {
  test('split screen shares shadows and restores renderer state · ' + layout, () => {
    const passes = [], info = { render: {} };
    const renderer = {
      info, autoClear: true, shadowMap: { autoUpdate: true },
      setViewport(...args) { this.viewport = args; },
      render(scene, camera) {
        passes.push([camera, this.viewport, this.autoClear, this.shadowMap.autoUpdate]);
        info.render = { calls: 5, triangles: 10 };
      },
    };
    const draw = () => renderPair(renderer, {}, 1, 2, layout, 800, 600);
    draw();
    const vertical = layout === 'vertical';
    assert.deepEqual(passes, [
      [1, vertical ? [0, 0, 400, 600] : [0, 300, 800, 300], true, true],
      [2, vertical ? [400, 0, 400, 600] : [0, 0, 800, 300], false, false],
    ]);
    assert.deepEqual(info.render, { calls: 10, triangles: 20 });
    renderer.render = (_, camera) => { if (camera === 2) throw Error('failed'); };
    assert.throws(draw, /failed/);
    assert.deepEqual(renderer.viewport, [0, 0, 800, 600]);
    assert.ok(renderer.autoClear && renderer.shadowMap.autoUpdate);
  });
}

import { Client, secret } from '../public/js/net.js';

test('local players have independent persistent identities and reconnect tokens', () => {
  const values = new Map();
  const store = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
  const host = secret(store), guest = secret(store, 'game03.guest.player');
  assert.notEqual(host, guest);
  assert.equal(secret(store), host);
  assert.equal(secret(store, 'game03.guest.player'), guest);
  assert.notEqual(new Client().net.tokenKey, new Client({ guest: true }).net.tokenKey);
});
