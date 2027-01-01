// Every kind of vehicle has said all there is to say of itself (shared/vehicles.js), and the browser has a picture of it
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import '../shared/car.js';
import { allKinds, kindOf } from '../shared/vehicles.js';

const NUMBERS = ['room', 'over', 'bump', 'under', 'bullet', 'shell', 'wide', 'ring', 'crew', 'lasts', 'call', 'aim'], DOES = ['slot', 'stand', 'drive', 'knock', 'plates', 'muzzle', 'tell', 'hear'];
test('there are six kinds, and each has said everything: a number left out is how helicopters once flew through boats', () => {
  const all = allKinds(); assert.equal(all.length, 6); assert.equal(new Set(all.map((k) => k.name)).size, 6); assert.throws(() => kindOf({ kind: 5 }), /no vehicle/);
  for (const k of all) {
    for (const n of NUMBERS) assert.ok(Number.isFinite(k[n]), `${k.name}: ${n}`); for (const n of DOES) assert.equal(typeof k[n], 'function', `${k.name}: ${n}`); assert.ok(k.spec.mass > 0 && k.spec.cog > 0 && k.exact.length && k.along.length && Array.isArray(k.blend), k.name);
    assert.ok(k.flies || k.body?.box, `${k.name}: what runs into things`); assert.deepEqual([...k.fill].sort(), [...new Set(k.fill)].sort(), 'no seat twice'); assert.ok(k.fill.every((n) => k.seats[n]), `${k.name}: seats`); assert.ok(k.crew <= k.seats.length && (k.ring < 0 || (k.seats[k.ring] && k.roof)));
    for (const n of ['first', 'then', 'more', 'spared', 'reach']) assert.ok(k.hunted[n] > 0, `${k.name}: hunted.${n}`); for (let n = 0; n < k.seats.length; n++) assert.ok(Number.isInteger(k.slot(n)), `${k.name}: what seat ${n} holds`);
  }
});
test('the small map draws each, and the game has a view for each', () => {
  const map = readFileSync(new URL('../public/js/minimap.js', import.meta.url), 'utf8'), views = readFileSync(new URL('../public/js/render/views.js', import.meta.url), 'utf8');
  for (const k of allKinds()) { assert.match(map, new RegExp(`\\b${k.sign}\\(`), k.name); assert.match(views, new RegExp(`\\b${k.kind}: \\{ view: `), k.name); }
});
