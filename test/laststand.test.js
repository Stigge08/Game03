// Shot down and sitting up, he can draw the pistol: when, how far round, how it reloads, what he gets back when helped up, who minds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankMap } from '../shared/terrain.js';
import { BTN, CMD, TICK_RATE, armed, fights, isDown, knock, newSoldier, perish, revive, sits, spawnSoldier, step } from '../shared/sim.js';
import { readSelf, writeSelf } from '../shared/protocol.js';
import { Reader, Writer } from '../fieldkit/wire/codec.js';
import { Game } from '../server/game.js';
const flat = () => { const m = blankMap(1024); m.meta.course = null; m.meta.spawn = { x: 0, z: 0 }; return m; };
const run = (map, s, n, over = {}, shots = []) => { for (let i = 0; i < n; i++) step(map, s, { seq: i, mx: 0, mz: 0, yaw: s.yaw, pitch: 0, buttons: 0, cmd: 0, ...(typeof over === 'function' ? over(i) : over) }, (b) => shots.push(b)); return shots; };
function fallen() { const map = flat(), s = newSoldier(); spawnSoldier(s, map, [0, 0], { x: 0, z: 0 }); s.weapon = 1; run(map, s, 90); assert.equal(s.weapon, 1); knock(map, s, 0); return { map, s }; }
const sat = () => { const o = fallen(); while (!sits(o.s)) run(o.map, o.s, 1); return o; }, pulls = (i) => ({ buttons: BTN.AIM | (i % 20 < 3 ? BTN.FIRE : 0) });

test('not while he lies there; sitting up it comes out as he fires, and it takes a moment', () => {
  const { map, s } = fallen(); assert.equal(run(map, s, 100, pulls).length, 0); assert.ok(!armed(s)); while (!sits(s)) run(map, s, 1);
  const shots = []; let first = 0; for (let i = 0; i < 120; i++) { run(map, s, 1, pulls(i), shots); if (shots.length && !first) first = i; } assert.ok(first > 60 && first < 95, `first shot after ${first}`); assert.equal(shots[0].gun, 2); assert.ok(isDown(s) && armed(s) && s.hp === 0); assert.equal(s.mag2, 15 - shots.length);
});
test('it points only so far to the side, and he shuffles round after it, but not under a helper\'s hands', () => {
  const { map, s } = sat(), yaw = s.yaw + 2.6; run(map, s, 45, { buttons: BTN.AIM, yaw }); assert.equal(s.aim, false); run(map, s, 90, { buttons: BTN.AIM, yaw }); assert.equal(s.aim, true); assert.ok(Math.hypot(s.x, s.z) < 3);
  const { map: m2, s: t } = sat(), was = t.yaw; m2.people = () => [{ id: 9, act: 0, x: t.x, z: t.z }]; m2.people = () => [{ id: 9, act: helperAct(), x: t.x + 0.7, z: t.z }]; run(m2, t, 90, { buttons: BTN.AIM, yaw: was + 2 }); assert.equal(t.yaw, was);
});
import { ID } from '../shared/clips.js';
const helperAct = () => ID.revive_other_loop;
test('let be, it goes away again; no rounds, no pistol', () => {
  const { map, s } = sat(); run(map, s, 60, { buttons: BTN.AIM }); assert.ok(armed(s)); run(map, s, 5 * TICK_RATE); assert.ok(!armed(s) && s.weapon === 0); s.mag2 = s.spare2 = 0; run(map, s, 60, pulls); assert.ok(!armed(s));
});
test('empty, he loads it with one hand, which takes long', () => {
  const { map, s } = sat(); s.mag2 = 1; s.spare2 = 20; const at = [], shots = []; for (let i = 0; i < 400 && shots.length < 2; i++) { const n = shots.length; run(map, s, 1, pulls(i), shots); if (shots.length > n) at.push(i); } assert.ok(at[1] - at[0] > 2 * TICK_RATE, at.join()); assert.deepEqual([s.mag2, s.spare2], [14, 5]);
  const { map: m, s: t } = sat(); run(m, t, 90, { buttons: BTN.AIM }); t.mag2 = 9; run(m, t, 1, { cmd: CMD.RELOAD }); assert.equal(t.mag2, 15);
});
test('helped up he has his own gun again; dead, he shoots no more', () => {
  const { map, s } = sat(); run(map, s, 60, { buttons: BTN.AIM }); assert.ok(armed(s)); revive(map, s, 50); assert.equal(s.weapon, 0); run(map, s, 6 * TICK_RATE); assert.equal(s.weapon, 1);
  const { map: m, s: t } = sat(); run(m, t, 60, { buttons: BTN.AIM }); perish(m, t); assert.ok(!fights(t)); assert.equal(run(m, t, 60, pulls).length, 0);
});
test('both ends work it out alike from what the snapshot tells', () => {
  const { map, s } = sat(); run(map, s, 70, pulls); const w = new Writer(600); writeSelf(w, { s, id: 1, alive: true, lastSeq: 0 }); const t = readSelf(new Reader(w.bytes())).s, a = [], b = []; Object.assign(t, { id: s.id });
  for (let i = 0; i < 200; i++) { const inp = { ...pulls(i), yaw: s.yaw + 0.7 }; run(map, s, 1, inp, a); run(map, t, 1, inp, b); } assert.ok(a.length > 3); assert.deepEqual(b, a); for (const k of ['x', 'y', 'z', 'yaw', 'eye', 'mag2', 'cool', 'ready', 'weapon']) assert.equal(t[k], s[k], k);
});
test('it kills, and the shooter gets the points for it though he is down', () => {
  const g = new Game({ hash: 'x', map: flat() }), a = g.add('A', null), b = g.add('B', null); g.spawn(a, { x: 0, z: 0 }); g.spawn(b, { x: 0, z: 8 }); a.team = 1; b.team = 2; b.safeTill = a.safeTill = 0; const { map } = g.current; knock(map, a.s, Math.PI); a.blood = 100; a.downAt = g.tick; while (!sits(a.s)) step(map, a.s, { seq: 0, mx: 0, mz: 0, yaw: 0, pitch: 0, buttons: 0, cmd: 0 });
  const s = a.s; s.x = 0; s.z = 0; b.s.hp = 20; for (let i = 0; i < 200 && b.s.hp; i++) { const x = b.s.x - s.x, z = b.s.z - s.z; step(map, s, { seq: i, mx: 0, mz: 0, yaw: Math.atan2(x, z) + Math.asin(Math.min(1, s.side / Math.hypot(x, z))), pitch: 0.03, cmd: 0, ...pulls(i) }, (q) => g.combat.shoot(a, q, 0)); g.combat.update?.(g.tick); g.tick++; } assert.equal(b.s.hp, 0);
});
