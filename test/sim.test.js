import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankMap } from '../shared/terrain.js';
import { LIE, newSoldier, spawnSoldier, step, BTN, MOVE, CMD, isDown, stairAt } from '../shared/sim.js';
import { CLIPS, ID } from '../shared/clips.js';
import { Reader, Writer } from '../fieldkit/wire/codec.js';
import { readSelf, writeSelf } from '../shared/protocol.js';
const flat = () => { const m = blankMap(512); m.meta.course = { x: 0, y: 0, z: 0 }; return m; };
const at = (x, z, yaw = 0) => Object.assign(newSoldier(), { x, z, yaw });
const run = (m, s, n, i = {}, each) => { for (let t = 0; t < n; t++) { step(m, s, { seq: 0, mx: 0, mz: 0, yaw: 0, pitch: 0, buttons: 0, cmd: 0, ...i, ...(t ? { cmd: 0 } : {}) }); each?.(s); } };
test('walls stop you; vaults carry you over', () => {
  const m = flat(); let s = at(1.5, 0); run(m, s, 240, { mz: 1 }); assert.ok(s.z < 1.75, `stopped at ${s.z}`);
  for (const [buttons, clip, z0] of [[BTN.WALK, 'vault_low', 0], [0, 'vault_low_run', -2], [0, 'vault_medium', 2.7]]) { s = at(1.5, z0); const seen = new Set(); run(m, s, 200, { mz: 1, buttons: buttons | BTN.JUMP }, () => seen.add(s.act)); assert.ok(seen.has(ID[clip]), clip); if (z0 > 0) assert.ok(s.z > 5.6, `over the wall at ${s.z}`); else assert.ok(s.z > 2.6, `${clip}: over at ${s.z}`); }
});
test('up the stairs, across and down, with the feet on the line the clips use', () => {
  const m = flat(), s = at(-1.5, 0); let top = 0, stairs = 0, air = 0; run(m, s, 900, { mz: 1, buttons: BTN.WALK }, () => { top = Math.max(top, s.y); if (stairAt(m, s.x, s.z)) stairs++; if (!s.grounded) air++; });
  assert.ok(Math.abs(top - 1.05) < 0.01); assert.ok(stairs > 100); assert.equal(air, 0); assert.ok(s.z > 8 && s.y === 0);
});
test('stairs: 2.8 m/s at a run or a sprint, up and down; never faster than on the flat', () => {
  const pace = (buttons) => { const m = flat(), s = at(-1.5, 0), v = []; run(m, s, 700, { mz: 1, buttons }, () => { if (stairAt(m, s.x, s.z)) v.push(Math.hypot(s.vx, s.vz)); assert.ok(s.grounded); }); assert.ok(s.z > 8); return [Math.max(...v.slice(8)), v.sort((a, b) => a - b)[v.length >> 1]]; };
  for (const b of [0, BTN.SPRINT]) { const [most, half] = pace(b); assert.ok(Math.abs(half - 2.8) < 0.03, `${half}`); assert.ok(most < 3.2, `${most}`); } assert.ok(pace(BTN.WALK)[0] < 1.42); assert.ok(pace(BTN.CROUCH)[0] < 1.37);
});
test('the 1.35 m bar needs a crouch, and you stay down under it', () => {
  const m = flat(); let s = at(4.5, 13.5); run(m, s, 200, { mz: 1 }); assert.ok(s.z < 14.3);
  s = at(4.5, 13.6); run(m, s, 30, { mz: 1, buttons: BTN.CROUCH }); run(m, s, 1); while (s.z < 14.5) run(m, s, 1, { mz: 1, buttons: BTN.CROUCH }); run(m, s, 30); assert.ok(s.crouch); run(m, s, 120, { mz: 1 }); assert.ok(!s.crouch && s.z > 15);
});
test('weapons: draw, swap, reload, stow; downed, asks for help, revived', () => {
  const m = flat(), s = at(7.5, 0); run(m, s, 100, { cmd: CMD.MEDIUM }); assert.equal(s.weapon, 1); run(m, s, 200, { cmd: CMD.LIGHT }); assert.equal(s.weapon, 2);
  run(m, s, 5, { cmd: CMD.RELOAD }); assert.equal(s.act, 0, 'it is full'); s.mag2 = 3; run(m, s, 5, { cmd: CMD.RELOAD }); assert.equal(s.act, ID.reload_light); run(m, s, 140); assert.equal(s.act, 0); run(m, s, 100, { cmd: CMD.LIGHT }); assert.equal(s.weapon, 2, 'asking for what is in hand keeps it'); run(m, s, 100, { cmd: CMD.HANDS }); assert.equal(s.weapon, 0);
  run(m, s, 60, { cmd: CMD.DOWN, mz: 1 }); assert.ok(isDown(s)); const z = s.z; run(m, s, 400, { mz: 1 }); assert.equal(s.act, ID.downed_wave); assert.ok(Math.abs(s.z - z - LIE) < 1e-6, 'sat up where the hips lay, and stays there'); run(m, s, 60, { cmd: CMD.USE, mz: 1 }); assert.ok(s.z > z + LIE);
});
test('changing weapon: quick, the last choice counts, and it breaks off a reload; the tool too', () => {
  const m = flat(), s = Object.assign(newSoldier(4), { x: 7.5 }); run(m, s, 60, { cmd: CMD.MEDIUM }); assert.equal(s.weapon, 1); run(m, s, 90, { cmd: CMD.LIGHT }); assert.equal(s.weapon, 2, 'a swap within 1.5 s');
  run(m, s, 10, { cmd: CMD.MEDIUM }); run(m, s, 120, { cmd: CMD.HEAVY }); assert.equal(s.weapon, 3); run(m, s, 120, { cmd: CMD.MEDIUM }); s.mag = 3; run(m, s, 30, { cmd: CMD.RELOAD }); assert.equal(s.act, ID.reload_medium);
  run(m, s, 120, { cmd: CMD.TOOL }); assert.equal(s.weapon, 4); assert.equal(s.act, 0); run(m, s, 5, { buttons: BTN.AIM }); assert.equal(s.aim, false); run(m, s, 200, { cmd: CMD.GRENADE }); assert.equal(s.weapon, 4); assert.equal(s.next, 0); run(m, s, 100, { cmd: CMD.LIGHT }); assert.equal(s.weapon, 2);
  run(m, s, 5, { buttons: BTN.FIRE }); assert.ok(s.aim, 'fire brings the weapon up');
});
test('what hangs on his thigh is taken and put back with clips; straight to the detonator, and with none left, nothing plays', () => {
  const m = flat(), get = (kit, cmd) => { const s = Object.assign(newSoldier(kit), { x: 7.5 }); run(m, s, 60, { cmd: CMD.MEDIUM }); run(m, s, 1, { cmd }); const seen = new Set(); for (let i = 0; i < 110; i++) { run(m, s, 1); seen.add(s.act); } return { s, seen }; };
  for (const [kit, cmd, slot] of [[0, CMD.GADGET, 10], [3, CMD.GADGET, 10], [4, CMD.TOOL, 4]]) { const { s, seen } = get(kit, cmd); assert.ok(seen.has(ID.draw_breach), `class ${kit}`); assert.deepEqual([s.weapon, s.act, s.next], [slot, 0, 0]); run(m, s, 1, { cmd: CMD.LIGHT }); assert.equal(s.act, ID.stow_breach); run(m, s, 110); assert.equal(s.weapon, 2); }
  const { s } = get(0, CMD.GADGET); run(m, s, 1, { cmd: CMD.TOOL }); assert.equal(s.weapon, 4, 'the detonator at once'); run(m, s, 1, { cmd: CMD.GADGET }); assert.equal(s.act, ID.draw_breach); run(m, s, 60); s.laid = 3; run(m, s, 1, { cmd: CMD.LIGHT }); assert.notEqual(s.act, ID.stow_breach);
});
test('gun switches finish in both directions on the expected tick, before firing', () => {
  const m = flat();
  for (const [a, b, ticks] of [[1, 2, 56], [1, 3, 71], [2, 3, 67]]) {
    for (const [from, to] of [[a, b], [b, a]]) {
      const s = at(7.5, 0);
      s.weapon = from;
      run(m, s, ticks - 1, { cmd: CMD.HANDS + to, buttons: BTN.FIRE });
      assert.equal(s.weapon, 0);
      assert.equal(s.next, to);
      assert.equal(s.shots, 0);
      run(m, s, 1);
      assert.equal(s.weapon, to);
      assert.equal(s.next, 0);
      assert.equal(s.act, 0);
      run(m, s, to === 3 ? 16 : 4, { buttons: BTN.FIRE });
      assert.equal(s.shots, 1);
    }
  }
});
test('a snapshot during a swap keeps the predicted animation clock in step', () => {
  const m = flat(), s = Object.assign(at(7.5, 0), { weapon: 1 });
  run(m, s, 12, { cmd: CMD.LIGHT });
  assert.equal(s.actT, 36);
  const w = new Writer(300);
  writeSelf(w, { id: 1, s, lastSeq: 12, alive: true });
  const predicted = readSelf(new Reader(w.bytes())).s;
  for (let tick = 13; tick <= 56; tick++) {
    run(m, s, 1);
    run(m, predicted, 1);
    assert.deepEqual(predicted, s);
    if (tick === 39) assert.equal(s.actT, 27, 'pistol reaches the hand at the clip marker');
  }
  assert.equal(predicted.weapon, 2);
});
test('launcher reload, grenade preparation and standalone draws keep their original pace', () => {
  const m = flat(), s = at(7.5, 0);
  run(m, s, 44, { cmd: CMD.MEDIUM });
  assert.equal(s.act, ID.draw_medium);
  run(m, s, 1);
  assert.equal(s.weapon, 1);
  run(m, s, 44, { cmd: CMD.GRENADE });
  assert.equal(s.act, ID.stow_medium);
  run(m, s, 1);
  assert.equal(s.act, ID.grenade_throw);
  const launcher = Object.assign(at(7.5, 0), { kit: 2, weapon: 3, mag3: 0 });
  run(m, launcher, 142, { cmd: CMD.RELOAD });
  assert.equal(launcher.mag3, 0);
  run(m, launcher, 1);
  assert.equal(launcher.mag3, 1);
  assert.equal(launcher.weapon, 3);
});
test('a grenade: weapon away, throw, the same weapon out again, also when a vault gets in between', () => {
  const m = flat(), s = at(7.5, 0), seen = []; run(m, s, 100, { cmd: CMD.MEDIUM }); run(m, s, 320, { cmd: CMD.GRENADE }, () => { if (seen.at(-1) !== s.act) seen.push(s.act); });
  assert.deepEqual(seen, [ID.stow_medium, ID.grenade_throw, ID.draw_medium, 0]); assert.equal(s.weapon, 1); assert.equal(s.next, 0);
  const e = at(7.5, 0); run(m, e, 200, { cmd: CMD.GRENADE }); assert.equal(e.act, 0); assert.equal(e.weapon, 0);
  for (const wait of [30, 120]) { const q = at(1.5, 0.95); run(m, q, 100, { cmd: CMD.MEDIUM }); run(m, q, wait, { cmd: CMD.GRENADE }); let over = false; run(m, q, 40, { mz: 1, buttons: BTN.WALK | BTN.JUMP }, () => { over ||= q.act === ID.vault_low || q.act === ID.vault_low_run; }); run(m, q, 300); assert.ok(over, 'vaulted'); assert.equal(q.weapon, 1); assert.equal(q.next, 0); }
});
test('every clip can be played, and lets go again', () => {
  const m = flat();
  for (let id = 1; id <= CLIPS.length; id++) { const s = at(7.5, 0), c = CLIPS[id - 1]; run(m, s, 2, { cmd: id }); if (c.car) { assert.equal(s.act, 0, 'only in a car'); continue; } if (c.add) assert.equal(s.hitN, 1); else assert.equal(s.act, id, c.name); run(m, s, 700); run(m, s, 5, { cmd: CMD.USE }); run(m, s, 90, { mz: 1 }); assert.ok(Math.hypot(s.vx, s.vz) > 2, `${c.name} still holds`); assert.ok(Number.isFinite(s.x + s.y + s.z)); }
});
test('steep ground and deep water stop you', () => {
  const m = blankMap(512); for (let j = 0; j < m.n; j++) for (let i = 0; i < m.n; i++) { const x = i * 2 - 256; m.h[j * m.n + i] = x > 20 ? (x - 20) * 1.6 : x < -20 ? (x + 20) * 0.3 : 0; if (x < -18) m.w[j * m.n + i] = -0.1; }
  let s = at(0, 0); run(m, s, 900, { mx: -1 }); assert.ok(s.x < 26, `climbed to ${s.x}`); s = at(0, 0); run(m, s, 1500, { mx: 1 }); assert.ok(s.x < -20 && s.y > -1.5, `waded to ${s.x} ${s.y}`);
});
test('aiming, the body keeps to the aim: aside, back and in between; without aiming he turns the way he goes', () => {
  const m = flat(); m.meta.course = null; const deg = (s) => Math.round(s.yaw * 180 / Math.PI), go = (mx, mz, buttons) => { const s = at(0, 0); run(m, s, 60, { cmd: CMD.MEDIUM }); run(m, s, 60, { mx, mz, buttons }); return s; }, A = BTN.AIM;
  let s = go(1, 0, A); assert.ok(Math.abs(deg(s)) <= 1 && s.x < 0, `aside: ${deg(s)}`); assert.ok(Math.abs(Math.hypot(s.vx, s.vz) - 1.1) < 0.02); s = go(0, -1, A); assert.ok(Math.abs(deg(s)) <= 1 && s.z < 0, `back: ${deg(s)}`);
  s = go(-1, 1, A); assert.equal(deg(s), 45); assert.ok(Math.abs(Math.hypot(s.vx, s.vz) - 1.4062) < 0.02); s = go(-1, -1, A); assert.equal(deg(s), -45); s = go(-1, 0, 0); assert.equal(deg(s), 90);
});
test('spawning puts the feet on the ground', () => { const m = flat(); m.h.fill(12); m.meta.course = null; const s = newSoldier(); spawnSoldier(s, m); assert.equal(s.y, 12); });

test('crouched he moves almost as fast as walking, never faster than standing', () => {
  const pace = (i) => { const m = flat(), s = newSoldier(); spawnSoldier(s, m); Object.assign(s, { x: 40, z: 40 }); run(m, s, 90, i); return Math.hypot(s.vx, s.vz); }, down = BTN.CROUCH || 0;
  const s = newSoldier(), m = flat(); spawnSoldier(s, m); Object.assign(s, { x: 40, z: 40 }); run(m, s, 90, { mz: 1, buttons: down }); if (s.crouch) { const v = Math.hypot(s.vx, s.vz); assert.ok(v > 1.2 && v < MOVE.walk, `${v} m/s`); } else assert.fail('not crouched');
  for (const [mx, mz] of [[0, 1], [1, 0], [0, -1]]) assert.ok(pace({ mx, mz, buttons: down | BTN.AIM }) <= pace({ mx, mz, buttons: BTN.AIM }) + 1e-3, `aiming, ${mx} ${mz}`);
});

test('high and unmarked ledges accept a vault with a clear landing', () => {
  for (const z of [8, 11]) {
    const m = flat(), s = at(1.5, z - 1.2);
    run(m, s, 1, { mz: 1, buttons: BTN.JUMP });
    assert.equal(s.act, ID.vault_medium);
    run(m, s, 70);
    assert.ok(s.z > z + 1);
  }
});
