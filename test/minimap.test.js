import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankMap } from '../shared/terrain.js';
import { bulletOf } from '../shared/bullets.js';
import { readPlayers, writePlayer } from '../shared/protocol.js';
import { knock } from '../shared/sim.js';
import { Reader, Writer } from '../fieldkit/wire/codec.js';
import { Game } from '../server/game.js';
import { EARS } from '../server/spotting.js';
import { SIZES, apart, held, keepSize, mapSize, onMap, traces } from '../public/js/mapsize.js';

const flat = () => { const m = blankMap(1024); m.meta.course = null; m.meta.spawn = { x: 0, z: 0 }; return m; };
const match = () => { const map = flat(), g = new Game({ hash: 'x', map }, { cars: false, battle: 2, luck: () => 0.5 }); g.battle.fill = () => {}; const add = (team, x, z, yaw = 0) => { const p = g.add(`p${g.players.size}`, null); p.team = p.s.team = team; g.battle.clean(p); g.spawn(p, null); Object.assign(p.s, { x, z, y: 0, yaw, aimYaw: yaw, aimPitch: 0 }); return p; }; return { g, map, add, run: (n) => { for (let i = 0; i < n; i++) g.update(); } }; };
const near = (a, b) => assert.ok(Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6, `${a} is not ${b}`);

test('up on the small map is where he looks, and right is right', () => {
  const s = { x: 10, z: 20 }; for (const yaw of [0, 0.7, Math.PI / 2, 3, -2]) { const f = [Math.sin(yaw), Math.cos(yaw)]; near(onMap(s, yaw, 2, 10 + f[0] * 5, 20 + f[1] * 5), [0, -10]); near(onMap(s, yaw, 2, 10 - f[1] * 5, 20 + f[0] * 5), [10, 0]); }   // (to the right of +z is -x)
});
test('what is far off is kept at the edge, and marks there never lie on each other', () => {
  near(held(3, -4, 50), [3, -4]); near(held(100, -200, 50), [25, -50]);
  const H = 90, l = apart([[-88, -90], [-90, -89], [-85, -90], [90, 90], [90, 88], [0, 0]].map(([x, y]) => ({ x, y })), H, 18); near([l[5].x, l[5].y], [0, 0]);
  for (let i = 0; i < 5; i++) { assert.ok(Math.abs(Math.max(Math.abs(l[i].x), Math.abs(l[i].y)) - H) < 1e-6, 'at the edge'); for (let j = 0; j < i; j++) assert.ok(Math.max(Math.abs(l[i].x - l[j].x), Math.abs(l[i].y - l[j].y)) > 8.9, `${i} on ${j}`); }
  const one = apart([{ x: 90, y: 12 }], H, 18); near([one[0].x, one[0].y], [90, 12]);
});
test('only spotted enemies are shown, and they fade where they were last seen', () => {
  const marks = new Map(), o = [{ id: 1, team: 2, x: 5, z: 6, spotted: true }, { id: 2, team: 2, x: 1, z: 1 }, { id: 3, team: 1, x: 2, z: 2, spotted: true }, { id: 4, team: 2, x: 3, z: 3, spotted: true, dead: true }];
  assert.deepEqual([...traces(marks, o, 1, 0.1).keys()], [1]); o[0].spotted = false; o[0].x = 50; traces(marks, o, 1, 0.3); assert.equal(marks.get(1).x, 5); assert.ok(Math.abs(marks.get(1).a - 0.5) < 1e-6); traces(marks, o, 1, 0.4); assert.equal(marks.size, 0); o[0].spotted = true; assert.equal(traces(marks, o, 0, 0.1).size, 0, 'no sides, no enemies');
});
test('the size is kept, for the game and the launch screen alike', () => {
  const kept = new Map(); globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }; assert.equal(mapSize().id, 'medium'); keepSize('off'); assert.equal(mapSize().px, undefined); keepSize('nonsense'); assert.equal(mapSize().id, 'medium'); assert.deepEqual(SIZES.map((s) => s.name), ['Off', 'Small', 'Medium', 'Large']); delete globalThis.localStorage;
});
test('a person spots whom he keeps the crosshair on, for a few seconds, and not through a hill', () => {
  const { g, map, add, run } = match(), a = add(1, 0, 0, 0), e = add(2, 0, 60); run(1); assert.ok(!e.spotted); run(25); assert.ok(e.spotted); assert.ok(!a.spotted, 'he has not seen us');
  const told = () => { const w = new Writer(256).u8(1); writePlayer(w, e); return readPlayers(new Reader(w.bytes())).get(e.id); }; assert.equal(told().spotted, true); assert.equal(told().kit, e.s.kit);
  a.s.aimYaw = 1.5; run(200); assert.ok(e.spotted); run(60); assert.ok(!e.spotted); assert.equal(told().spotted, false);
  for (let j = 0; j < map.n; j++) for (let i = 0; i < map.n; i++) if (Math.abs(j * 2 - map.half - 30) < 5) map.h[j * map.n + i] = 8; a.s.aimYaw = 0; run(60); assert.ok(!e.spotted, 'behind a hill');
});
test('a shot gives one away to those who are near, a grenade does not, and the dead and the wounded are not shown', () => {
  const { g, map, add, run } = match(), e = add(2, 0, 0, 0), a = add(1, 0, -(EARS - 10), Math.PI); e.s.weapon = 1; const fire = () => g.combat.shoot(e, bulletOf(map, e.s, 1), 0);
  fire(); run(2); assert.ok(e.spotted); run(160); assert.ok(!e.spotted); a.s.z = -(EARS + 10); fire(); run(2); assert.ok(!e.spotted, 'too far off'); a.s.z = -30;
  g.combat.shoot(e, { nade: true, x: 200, y: 1, z: 200, vx: 0, vy: 0, vz: 0, t: 5 }, 0); run(2); assert.ok(!e.spotted, 'a grenade is silent'); fire(); run(2); assert.ok(e.spotted); knock(map, e.s); e.s.hp = 0; run(1); assert.ok(!e.spotted);
});
test('what a bot of theirs has in sight is spotted', () => { const { g, add, run } = match(), e = add(2, 0, 30), b = add(1, 0, 0); b.bot = { foe: e }; const { bots } = g.battle; bots.update = () => {}; run(12); assert.ok(e.spotted); b.bot.foe = null; run(260); assert.ok(!e.spotted); });
