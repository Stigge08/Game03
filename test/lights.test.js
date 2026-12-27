// The light in the houses (shared/lights.js) and the red barrels (server/barrels.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Reader, Writer } from '../fieldkit/wire/codec.js';
import { Game } from '../server/game.js';
import { BOOM } from '../shared/blast.js';
import { GONE, WHOLE, change, toHouse, toWorld } from '../shared/houses.js';
import { lights, powered, readDark, switchAt, tellDark, wiring, writeDark } from '../shared/lights.js';
import { CMD, step } from '../shared/sim.js';
import { decodeMap } from '../shared/terrain.js';

const file = readFileSync(new URL('../maps/official/valley.g3map', import.meta.url)), load = () => decodeMap(new Uint8Array(file));
const begun = () => { const g = new Game({ hash: 'x', map: load() }, { battle: 8 }); for (let k = 0; k < 60; k++) g.update(); return g; }, by = (h, w, m = 0.8) => { const [x, z] = toWorld(h, w.x + w.nx * m, w.z + w.nz * m); return { x, z, y: h.y + w.y - 1.2, hp: 100, ride: 0, air: 0 }; };
test('every house one can go into has light, and a switch by each door that can be reached from inside, not from outside', () => {
  const map = load(), all = map.houses.list.filter(wiring); assert.equal(all.length, 33);
  for (const h of all) { const W = wiring(h); assert.ok(W.lamps.length && lights(h)); for (const l of W.lamps) assert.ok(Math.abs(l.x) < h.w * 1.5 && Math.abs(l.z) < h.d * 1.5); for (const w of W.switches) { const s = by(h, w), [u, v] = toHouse(h, s.x, s.z); assert.ok(Math.abs(u) < h.w * 1.5 && Math.abs(v) < h.d * 1.5); assert.equal(switchAt(map, s)?.h, h); assert.equal(switchAt(map, by(h, w, -0.9))?.w === w, false); } }
});
test('Use beside a switch turns the light of the house off and on, for everyone; bots leave it alone', () => {
  const g = begun(), { map } = g.current, h = map.houses.list.find((q) => wiring(q) && q.m < 3), p = [...g.players.values()][0]; Object.assign(p.s, by(h, wiring(h).switches[0]), { grounded: true, dead: false, act: 0, id: p.id }); map.cars.length = 0; const use = () => step(map, p.s, { mx: 0, mz: 0, yaw: 0, pitch: 0, buttons: 0, cmd: CMD.USE, at: 0 });
  use(); assert.ok(!h.dark, 'a bot'); p.bot = null; use(); assert.equal(h.dark, true); assert.ok(!lights(h));
  const there = load(), told = () => tellDark(there, readDark(new Reader(writeDark(new Writer(64), map).bytes()))); assert.equal(told().length, 1); assert.equal(told().length, 0); assert.ok(there.houses.list[map.houses.list.indexOf(h)].dark); p.s.act = 0; use(); assert.ok(!h.dark); assert.equal(told().length, 1);
});
test('a house of which too much is gone has no power', () => {
  const map = load(), h = map.houses.list.find(wiring); assert.ok(powered(h)); change(map, h, h.b.map((_, n) => [n, GONE, 0]).filter((_, n) => n % 2)); assert.ok(!powered(h) && !lights(h)); change(map, h, h.b.map((_, n) => [n, WHOLE, 0])); assert.ok(lights(h));
});
test('three bullets into the red barrel, or a blast, and it goes up, with the ones beside it; later they are back', () => {
  const g = begun(), q = g.barrels.all(); assert.equal(q.length, 4); const [a] = q, b = q.find((o) => o !== a && Math.hypot(o.x - a.x, o.z - a.z) < 5), run = (n) => { for (let t = 0; t < n; t++) { g.tick++; g.barrels.update(); } }; for (const p of g.players.values()) p.alive = false;
  g.barrels.bullet(a.h, a.h.b[a.n], a.x + 1.5, a.z, null); for (let k = 0; k < 2; k++) g.barrels.bullet(a.h, a.h.b[a.n], a.x, a.z, null); run(30); assert.ok(g.barrels.there(a)); g.barrels.bullet(a.h, a.h.b[a.n], a.x, a.z, null); run(30); assert.ok(!g.barrels.there(a) && !g.barrels.there(b)); run(121 * 60); assert.ok(g.barrels.there(a) && g.barrels.there(b));
  const c = q.find((o) => o !== a && o !== b); g.combat.blast(BOOM.grenade, c.x + 1, c.y, c.z, null); run(30); assert.ok(!g.barrels.there(c));
});
