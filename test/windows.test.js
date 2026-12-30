// In and out through windows (shared/windows.js, sim.js), and the bots' way in by one (server/rooms.js, fieldcraft.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decodeMap } from '../shared/terrain.js';
import { CLIPS } from '../shared/clips.js';
import { GONE, K, M, army, quarter, spot, toHouse, toWorld } from '../shared/houses.js';
import { BTN, CMD, groundAt, newSoldier, step, windowFor } from '../shared/sim.js';
import { BREAK, IN, RUN_IN, goesIn } from '../shared/windows.js';
import { Rooms } from '../server/rooms.js';
import { Game } from '../server/game.js';
const valley = () => { const b = readFileSync(new URL('../maps/official/valley.g3map', import.meta.url)); return decodeMap(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const m = JSON.parse(readFileSync(new URL('../assets/animations/male_operator/manifest.json', import.meta.url)));
function* windows(map, floor = 0) { for (const h of map.houses.list) if (!army(h.m)) for (const [n, b] of h.b.entries()) if (b.k === K.window && b.st !== GONE && b.f === floor) { const [sx, sy, sz] = spot(h, b); yield { h, n, b, y: h.y + sy, at: (w) => { const [u, v] = quarter(b.s, 0, w); return toWorld(h, sx + u, sz + v); } }; } }
const beyond = (q, s) => { const [a, c] = toHouse(q.h, s.x, s.z), [sx, , sz] = spot(q.h, q.b); return quarter((4 - q.b.s) & 3, a - sx, c - sz)[1] - 1.5; };
const put = (map, q, w, to) => { const [x, z] = q.at(w), [a, c] = q.at(to), s = { ...newSoldier(), id: 1, x, z, y: groundAt(map, x, z, q.y + 0.3), grounded: true, yaw: Math.atan2(a - x, c - z) }; return s; };
const keys = (s, buttons, mz = 1, cmd = 0) => ({ seq: 1, mx: 0, mz, yaw: s.yaw, pitch: 0, buttons, cmd, see: 0 });

test('the clips are made for the kit\'s window', () => { for (const id of [IN, RUN_IN]) { const c = m.clips.find((q) => q.name === CLIPS[id - 1].name).traversal; assert.deepEqual([c.obstacleHeight, c.obstacleDepth, c.openingWidth, c.openingTop], [M.window.y0, M.wall, M.window.w, M.window.y1]); } });
test('in and out, running and standing, through every window of the village that lets one', () => {
  const map = valley(); let n = 0, none = 0;
  for (const q of windows(map)) for (const [from, inside] of [[4.5, false], [2.6, false], [0.4, true]]) {
    const s = put(map, q, from, 1.5), yaw = s.yaw, runs = from > 4; if (Math.abs(s.y - q.y) > 0.65) continue; let went = 0, high = 0, last = s.y;
    for (let t = 0; t < 260; t++) { step(map, s, { ...keys(s, runs || !went ? BTN.JUMP : 0, went ? 0 : runs || t > 5 ? 1 : 0), yaw }); if (goesIn(s.act)) { went = s.act; high = Math.max(high, Math.abs(s.y - last)); } else if (went) break; last = s.y; }
    if (!went) { none++; continue; } n++; assert.equal(went, runs ? RUN_IN : IN); assert.ok(high < 0.06, `no leap of ${high} m`); assert.equal(s.act, 0); assert.ok(inside ? beyond(q, s) > 0.4 : beyond(q, s) < -0.4, `on the other side: ${beyond(q, s)}`); for (let t = 0; t < 40; t++) step(map, s, keys(s, 0, 0)); assert.ok(s.grounded);
  }
  assert.ok(n > 40 && none < n / 3, `${n} went, ${none} did not`);
});
test('glass: two blows first, then in from the same place; the rifle stays in his hands', () => {
  const map = valley(); for (const q of windows(map)) { const s = put(map, q, 2.4, 1.5); s.weapon = 1; if (!windowFor(map, s, keys(s, 0, 0))) continue; step(map, s, keys(s, 0, 0, CMD.SMASH)); assert.equal(s.act, BREAK); let ticks = 0; while (s.act === BREAK && ticks < 200) { step(map, s, keys(s, 0, 0)); ticks++; } assert.equal(s.act, IN); assert.ok(ticks < 75); while (s.act) step(map, s, keys(s, 0, 0)); assert.ok(beyond(q, s) < -0.4); assert.equal(s.weapon, 1); return; } assert.fail('no window');
});
test('from upstairs he falls to the ground outside', () => {
  const map = valley(); let n = 0; for (const q of windows(map, 1)) { const s = put(map, q, 0.3, 1.5); if (Math.abs(s.y - q.y) > 0.1 || !windowFor(map, s, keys(s, 0, 0))) continue; let air = false; for (let t = 0; t < 400; t++) { step(map, s, keys(s, t < 2 ? BTN.JUMP : 0, 0)); air ||= !s.grounded; } assert.ok(air && s.grounded && beyond(q, s) > 0.4 && s.y < q.y - 1, `${s.y} ${q.y} ${beyond(q, s)}`); if (++n > 5) break; } assert.ok(n > 2);
});
test('no window: jumping is jumping', () => { const map = valley(), s = { ...newSoldier(), id: 1, x: 0, z: 0, grounded: true }; s.y = groundAt(map, 0, 0, 1e4); assert.equal(windowFor(map, s, keys(s, 0)), null); });
test('bots know the windows, and take one when it is the shorter way', () => {
  const map = valley(), rooms = new Rooms(); let wins = 0, by = 0, n = 0;
  for (const h of map.houses.list) { if (army(h.m)) continue; let plan; for (let k = 0; k < 900 && !(plan = rooms.of(map, h, k)); k++) rooms.update(); wins += plan.wins.length; for (const w of plan.wins) for (const o of plan.posts) { n++; const l = rooms.by(plan, o.n, w.out); if (l[0].win !== undefined) by++; for (let k = 2; k < l.length; k++) assert.ok(Math.hypot(l[k].x - l[k - 1].x, l[k].z - l[k - 1].z) < 0.8, 'no gap'); assert.equal(l.at(-1), plan.at[o.n]); } }
  assert.ok(wins > 20 && by > n * 0.3, `${wins} windows, ${by} of ${n} by one`);
});
test('a Recon goes in by a window to his place, and comes out again', () => {
  const map = valley(), g = new Game({ hash: 'x', map }, { battle: 2, cars: false, luck: (() => { let a = 5; return () => (a = (a * 16807) % 2147483647) / 2147483647; })() }), { bots } = g.battle; g.battle.fill = () => {}; for (const p of [...bots.all()]) bots.leave(p); map.cars.length = 0; g.battle.rest = 'still';
  const near = (o) => map.houses.list.find((h) => !army(h.m) && Math.hypot(h.x - o.x, h.z - o.z) < 24), f = g.battle.flags.findIndex(near), h = near(g.battle.flags[f]); bots.kit = () => 3; const p = bots.add(1); g.update(); let at = null; for (let k = 0; k < 40 && !at; k++) { const x = h.x + Math.sin(k) * (h.r + 4), z = h.z + Math.cos(k) * (h.r + 4); if (g.battle.nav.open(x, z)) at = [x, z]; }
  Object.assign(p.s, { x: at[0], z: at[1], y: groundAt(map, ...at, 0), air: 0 }); bots.squads.set(g.battle.squads.key(p), { flag: f, till: Infinity, took: Infinity }); Object.assign(p.bot, { free: true, climbs: true, wants: { f, window: true, till: Infinity } });
  const run = (s, each) => { for (let i = 0; i < s * 60; i++) { g.update(); if (each()) return true; } return false; }, seen = new Set(); assert.ok(run(70, () => { seen.add(p.s.act); return p.bot.house?.phase === 'at'; }), 'at his window'); assert.ok(seen.has(IN) || seen.has(RUN_IN), 'by a window');
  seen.clear(); p.bot.house.till = 0; assert.ok(run(40, () => { seen.add(p.s.act); return !p.bot.house; }), 'out again'); assert.ok(seen.has(IN) || seen.has(RUN_IN)); assert.ok(!bots.craft.rooms.house(map, p.s), 'outside');
});
