// What holds for every official map, whoever made it. Tests that need a certain place, house or distance use test/maps/valley.g3map, the valley as it was
// before 1 January 2027: that one never changes, so a new official map breaks nothing but what is really wrong with it
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { decodeMap, heightAt, waterAt } from '../shared/terrain.js';
import { readyFor } from '../shared/modes.js';
import { routes } from '../shared/routes.js';
import { fixtures, lights, switchAt, wiring } from '../shared/lights.js';
import { toHouse, toWorld } from '../shared/houses.js';
import { FORT, fortsOf, inside } from '../shared/fort.js';
import { offRoad } from '../shared/trees.js';
import { Game } from '../server/game.js';

const dir = new URL('../maps/official/', import.meta.url), names = readdirSync(dir).filter((n) => n.endsWith('.g3map')), load = (n) => decodeMap(new Uint8Array(readFileSync(new URL(n, dir))));
test('there is an official map', () => assert.ok(names.length));
for (const n of names) {
  test(`${n}: ready for both ways to play, and everybody gets where they should`, () => {
    const map = load(n); assert.deepEqual(readyFor(map), [0, 1]); const { out } = routes(map); assert.ok(out.length); assert.deepEqual(out.filter((q) => !q.ok).map((q) => q.text), []);
    for (const who of ['foot', 'car']) { const near = [1, 2].map((side) => Math.min(...out.filter((q) => q.who === who && q.side === side).map((q) => q.length))); assert.ok(Math.abs(near[0] - near[1]) < 60, `${who}: nearest flag ${near}`); }
  });
  test(`${n}: bases are level and dry, lamps stand beside the roads and at every flag, switches can be reached`, () => {
    const map = load(n), { streets } = fixtures(map), { battle, roads } = map.meta;
    for (const f of fortsOf(map)) { const y = heightAt(map, f.x, f.z); for (let u = -FORT.halfX; u <= FORT.halfX; u += 6) for (let v = -FORT.halfX; v <= FORT.halfX; v += 6) { if (!inside(f, f.x + u, f.z + v)) continue; assert.ok(Math.abs(heightAt(map, f.x + u, f.z + v) - y) < 0.1, `level at ${u} ${v}`); const w = waterAt(map, f.x + u, f.z + v); assert.ok(w === null || w < y, `dry at ${u} ${v}`); } }
    for (const q of streets) assert.ok(offRoad(roads, q.px, q.pz) >= 0.55); for (const f of battle.flags) assert.ok(streets.some((q) => Math.hypot(q.px - f.x, q.pz - f.z) < 9), `no lamp at ${f.x}, ${f.z}`);
    for (const h of map.houses.list.filter(wiring)) { const W = wiring(h); assert.ok(W.lamps.length && lights(h)); for (const w of W.switches) { const [x, z] = toWorld(h, w.x + w.nx * 0.8, w.z + w.nz * 0.8), [u, v] = toHouse(h, x, z); assert.ok(Math.abs(u) < h.w * 1.5 && Math.abs(v) < h.d * 1.5); assert.equal(switchAt(map, { x, z, y: h.y + w.y - 1.2, hp: 100, ride: 0, air: 0 })?.h, h, `a switch at ${x.toFixed()}, ${z.toFixed()}`); } }
  });
  test(`${n}: every vehicle stands whole on the ground or floats, and a battle begins`, () => {
    const g = new Game({ hash: 'x', map: load(n) }, { battle: 32 }); for (let k = 0; k < 300; k++) g.update(); const { map } = g.current; assert.ok(map.cars.length >= 4);
    for (const c of map.cars) { if (c.seats.some(Boolean)) continue; const y = Math.max(heightAt(map, c.x, c.z), waterAt(map, c.x, c.z) ?? -Infinity); assert.equal(c.hp, 100); assert.ok(c.y - y < 3, `kind ${c.kind || 0} at ${c.x.toFixed()}, ${c.z.toFixed()}: ${(c.y - y).toFixed(1)} m up`); }
  });
}
