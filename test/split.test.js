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

import { localMode, guestName } from '../public/js/local-seats.js';

test('desktop drop-in needs a controller and reserves the second pad for the guest', () => {
  assert.equal(localMode([]), null);
  assert.equal(localMode([{}]), 'keyboard');
  assert.equal(localMode([{}, {}]), 'pads');
});

test('guest names preserve a full host name and the Guest suffix', () => {
  assert.equal(guestName('  Stigge08 '), 'Stigge08-Guest');
  assert.equal(guestName('SixteenLettersAB'), 'SixteenLettersAB-Guest');
  assert.equal(guestName('!!!'), 'Soldier-Guest');
});

import { assignSeats, splitButton } from '../public/js/local-seats.js';

test('disconnecting a pad keeps the other player in their seat', () => {
  const host = { index: 0 }, guest = { index: 1 }, returned = { index: 3 }, ids = [];
  assert.deepEqual(assignSeats(ids, [host, guest], true), [host, guest]);
  assert.deepEqual(assignSeats(ids, [guest], true), [undefined, guest]);
  assert.deepEqual(assignSeats(ids, [guest, returned], true), [returned, guest]);
  assert.deepEqual(assignSeats(ids, [returned], true), [returned, undefined]);
  assert.deepEqual(assignSeats(ids, [host, returned], true), [returned, host]);
  assert.equal(assignSeats([], [guest], false)[1], guest);
});

test('split-screen stop remains available without a connected controller', () => {
  const button = { nextElementSibling: {} };
  splitButton(button, false, false);
  assert.equal(button.textContent, 'Activate 2-player splitscreen');
  assert.equal(button.disabled, true);
  assert.equal(button.nextElementSibling.hidden, false);
  splitButton(button, false, true);
  assert.equal(button.disabled, false);
  splitButton(button, true, false);
  assert.equal(button.textContent, 'Stop 2-player splitscreen');
  assert.equal(button.disabled, false);
  assert.equal(button.nextElementSibling.hidden, true);
});

import { recoilState, kickView, settleView } from '../public/js/scope.js';

test('a guest shot only moves the guest camera', () => {
  const view = () => ({ pitch: 0, yaw: 0, pad: { aim: true }, finger: {}, mouse: {} });
  const first = view(), guest = view(), a = recoilState(), b = recoilState();
  kickView(b, guest, { prone: false }, { kick: [1, 0] });
  settleView(a, first, 1 / 60);
  settleView(b, guest, 1 / 60);
  assert.equal(first.pitch, 0);
  assert.ok(guest.pitch > 0);
  assert.equal(a.owed, 0);
});

test('the split renderer prepares guest visibility only between passes', () => {
  const order = [];
  const renderer = { shadowMap: {}, info: { render: { calls: 0, triangles: 0 } },
    setViewport() {}, render(_, camera) { order.push(camera); } };
  renderPair(renderer, {}, 'host', 'guest', 'vertical', 900, 600, () => order.push('prepare'));
  assert.deepEqual(order, ['host', 'prepare', 'guest']);
});

test('both cameras use one world transform pass, even when guest rendering fails', () => {
  for (const enabled of [true, false]) {
    const scene = { matrixWorldAutoUpdate: enabled };
    let updates = 0;
    const renderer = {
      shadowMap: {}, info: { render: { calls: 0, triangles: 0 } },
      setViewport() {},
      render(world, camera) {
        if (world.matrixWorldAutoUpdate) updates++;
        if (camera === 'guest') throw Error('interrupted');
      },
    };
    assert.throws(() => renderPair(renderer, scene, 'host', 'guest', 'vertical', 900, 600), /interrupted/);
    assert.equal(updates, Number(enabled));
    assert.equal(scene.matrixWorldAutoUpdate, enabled);
  }
});
