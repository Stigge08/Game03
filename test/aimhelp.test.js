// The aim help of gamepads (public/js/aimhelp.js): slows the stick near an enemy, goes along with him, and never aims by itself
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankMap } from '../shared/terrain.js';
import { SMOKE } from '../shared/smoke.js';
import { newCar } from '../shared/car.js';
import { AimHelp, HELP, counts, helpAim, inSight } from '../public/js/aimhelp.js';
import { STEPS } from '../public/js/input-settings.js';

const flat = () => { const m = blankMap(512); m.meta.course = null; return m; }, eye = { x: 0, y: 1.6, z: 0 }, foe = (x, z, more) => ({ id: 7, team: 2, x, y: 0, z, act: 0, ...more }), me = { team: 1 };
const dt = 1 / 60, find = (h, map, people, yaw = 0, pitch = 0, zoom = 1, smokes = []) => h.find(map, me, eye, yaw, pitch, people, zoom, smokes);

test('only an enemy on his feet counts: no mates, nobody down, dead, riding or in the air', () => {
  assert.ok(counts(me, foe(0, 20))); assert.ok(!counts(me, foe(0, 20, { team: 1 }))); assert.ok(counts({ team: 0 }, foe(0, 20, { team: 0 })), 'a target of the shooting range');
  for (const more of [{ dead: true }, { ride: 1 }, { air: 2 }]) assert.ok(!counts(me, foe(0, 20, more)));
});
test('strongest on him, nothing far beside him, and fading with the distance', () => {
  const m = flat(), h = new AimHelp(), k = (z, yaw = 0) => find(h, m, [foe(0, z)], yaw)?.k || 0;
  assert.equal(k(20), 1); assert.ok(k(20, 0.03) > 0 && k(20, 0.03) < 1); assert.equal(k(20, 0.2), 0); assert.ok(k(80) < 0.7 && k(80) > 0.3); assert.equal(k(HELP.none + 5), 0);
});
test('not through a hill, smoke or a car, and not at one lying in the grass', () => {
  const m = flat(), o = foe(0, 30); assert.ok(inSight(m, eye, o, 30, []));
  assert.ok(!inSight(m, eye, o, 30, [{ at: -SMOKE.blooms - 60, clouds: [[0, 1.5, 15]] }])); assert.ok(inSight(m, eye, o, 30, [{ at: -SMOKE.lasts - 1, clouds: [[0, 1.5, 15]] }]), 'it has thinned');
  assert.ok(!inSight(m, eye, foe(0, 30, { prone: true }), 30, []));
  const b = flat(); b.cars = [newCar(b, 0, 26, Math.PI / 2)]; assert.ok(!inSight(b, eye, foe(0, 30, { crouch: true }), 30, []));
});
test('the stick turns slower on him, at once as before beside him, and never by itself', () => {
  const m = flat(), h = new AimHelp(), v = { yaw: 0, pitch: 0 }, turn = (people, by) => { const { yaw, pitch } = v; v.yaw += by; h.apply(dt, v, yaw, pitch, by !== 0, find(h, m, people, v.yaw, v.pitch)); return v.yaw - yaw; };
  for (let i = 0; i < 60; i++) assert.equal(turn([foe(0.5, 20)], 0), 0, 'nobody touches the stick: nothing moves'); v.yaw = 0;
  for (let i = 0; i < 60; i++) { v.yaw = 0; turn([foe(0, 20)], 0.0001); } v.yaw = 0; assert.ok(Math.abs(turn([foe(0, 20)], 0.001) - 0.001 * (1 - STEPS[2].slow)) < 2e-5);
  h.step = 0; v.yaw = 0; assert.ok(Math.abs(turn([foe(0, 20)], 0.001) - 0.001) < 1e-12, 'off is off');
});
test('it goes a part of the way with one who runs past, only while the player moves, and lets go of him', () => {
  const m = flat(), run = (moves, step) => { const h = new AimHelp(); h.step = step; const v = { yaw: 0, pitch: 0 }; let x = 0; for (let i = 0; i < 20; i++) { x += 4.5 / 60; h.apply(dt, v, v.yaw, v.pitch, moves, find(h, m, [foe(x, 20)], v.yaw, v.pitch)); } return v.yaw / Math.atan2(x, 20); };
  assert.equal(run(false, 2), 0); const light = run(true, 1), normal = run(true, 2); assert.ok(light > 0.05 && light < 0.2, `${light}`); assert.ok(normal > light && normal < STEPS[2].follow, `${normal}`);
  const h = new AimHelp(), v = { yaw: 0, pitch: 0 }; for (let i = 0; i < 60; i++) h.apply(dt, v, v.yaw, v.pitch, true, find(h, m, [foe(0, 20)])); h.apply(dt, v, v.yaw, v.pitch, true, find(h, m, [foe(0.4, 20, { id: 8 })])); assert.equal(v.yaw, 0, 'another one there: no jump to him');
});
test('gamepads only, on foot, with a gun in his hands', () => {
  const m = flat(), s = { x: 0, y: 0, z: 0, eye: 1.6, side: 0, hp: 100, weapon: 1, dead: false, ride: 0, man: 0, air: 0 }, client = { s, map: m, alive: true, team: 1, offset: [0, 0, 0], others: () => [foe(0, 20)] }, input = { device: 'pad', yaw: 0, pitch: 0, gp: { mx: 0, mz: 0 } };
  helpAim(input, client, { fov: () => 62 }); const on = () => { input.yaw = 0; for (let i = 0; i < 30; i++) input.assist(dt, 0, 0); return input.aimHelp.k > 0.9; };
  assert.ok(on()); for (const [o, k, v] of [[input, 'device', 'kbm'], [input, 'still', true], [s, 'ride', 1], [s, 'man', 1], [s, 'weapon', 3], [s, 'hp', 0], [s, 'air', 3]]) { const was = o[k]; o[k] = v; assert.ok(!on(), k); o[k] = was; assert.ok(on()); }
});
