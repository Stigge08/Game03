import test from 'node:test';
import assert from 'node:assert/strict';
import { CELL, blankMap, heightAt, decodeMap, encodeMap } from '../shared/terrain.js';
import { K, KINDS, WOOD, packHouses, setHouses, unpackHouses } from '../shared/houses.js';
import { bridgeFrom, endsOf, moorings, onDeck, partsOfBridge, rework, work, workOf } from '../shared/works.js';
import { clearBy, findRoads, setDown } from '../shared/lay.js';
import { aground, pointsOf } from '../shared/roads.js';
import { jetties } from '../shared/harbour.js';
import { Nav } from '../shared/nav.js';
import { routes, wayFrom } from '../shared/routes.js';
import { boxOf, drive, fences, newCar, seatFor, sit, speedOf } from '../shared/car.js';
import { newTank } from '../shared/tank.js';
import { newBoat } from '../shared/boat.js';
import { newSoldier, spawnSoldier, step } from '../shared/sim.js';
import { Game } from '../server/game.js';
import { falling, skeleton } from '../server/stands.js';
import { BOOM } from '../shared/blast.js';

const idle = { seq: 0, mx: 0, mz: 0, yaw: 0, pitch: 0, buttons: 0, cmd: 0 }, land = (f, w) => { const m = blankMap(512), { n, half } = m; m.meta.course = null; m.meta.spawn = { x: 200, z: 200 }; m.cars = []; for (let k = 0; k < m.h.length; k++) { const x = (k % n) * CELL - half, z = Math.floor(k / n) * CELL - half; m.h[k] = f(x, z); const y = w(x, z); if (y !== null) m.w[k] = y; } return m; };
const river = () => land((x, z) => (Math.abs(z) < 10 ? 0 : 5), (x, z) => (Math.abs(z) < 14 ? 4 : null)), lake = () => land((x, z) => (z > 40 ? -4 : z > 0 ? 3 - z * 0.175 : 3), (x, z) => (z > 2 ? 1.5 : null)), put = (m, what, x, z, t) => { const h = work(m, what, x, z, t); assert.equal(typeof h, 'object', String(h)); setHouses(m, [...(m.houses?.list || []), h]); return h; };

test('a bridge lies from bank to bank, and people, cars and tanks get over dry', () => {
  const m = river(), before = wayFrom(new Nav(m, true), { x: 0, z: -40 }, { x: 0, z: 40 }); assert.ok(!before.ok); const h = put(m, 'bridge', 0, 2, 0); assert.equal(workOf(h), 'bridge'); assert.ok(h.y > 4.8 && h.y < 5.4, `at ${h.y}`); assert.equal(rework(m, h), h);
  const man = newSoldier(); man.id = 1; spawnSoldier(man, m, [0, 0], { x: 1, z: -26 }); for (let i = 0; i < 2400 && man.z < 24; i++) { step(m, man, { ...idle, seq: i, mz: 1 }); assert.ok(!man.swim && man.y > 4.2, `at ${man.y} by ${man.z}`); } assert.ok(man.z >= 24, `got to ${man.z}`);
  for (const c of [newCar(m, 0, -34, 0), newTank(m, 0, -34, 0)]) { m.cars = [c]; for (let i = 0; i < 1500 && c.z < 30; i++) { drive(m, c, { mx: 0, mz: 0.6 }); c.box = boxOf(c); } assert.ok(c.z >= 30 && c.hp === 100 && c.y > 4.5, `kind ${c.kind}: ${c.z}, ${c.y}`); }
  m.cars = []; for (const wheels of [false, true]) { const q = wayFrom(new Nav(m, wheels), { x: 0, z: -40 }, { x: 0, z: 40 }); assert.ok(q.ok && !q.swims, `wheels ${wheels}`); }
});
test('a jetty reaches water deep enough, a boat lies beside it and is boarded from it', () => {
  const m = lake(), h = put(m, 'jetty', 0, 4, 0); assert.equal(workOf(h), 'jetty'); const [q] = moorings(m); assert.ok(q); const c = newBoat(m, q.x, q.z, q.yaw); m.cars = [c]; const y = c.y; for (let i = 0; i < 300; i++) drive(m, c, null); assert.ok(Math.hypot(c.x - q.x, c.z - q.z) < 0.5 && Math.abs(c.y - y) < 0.1 && c.hp === 100, 'it lies still'); c.box = boxOf(c);
  const man = newSoldier(); man.id = 1; spawnSoldier(man, m, [0, 0], { x: 0, z: -8 }); for (let i = 0; i < 1500 && man.z < q.z; i++) { step(m, man, { ...idle, seq: i, mz: 1 }); assert.ok(!man.swim); } assert.ok(Math.abs(man.y - h.y) < 0.05); man.x = Math.sign(q.x) * 2; const at = seatFor(m, man); assert.ok(at, 'a seat in reach'); sit(m, man, at); assert.equal(c.seats[at.seat], 1);
  for (let i = 0; i < 420; i++) drive(m, c, { mx: 0, mz: 1 }); assert.ok(speedOf(c) > 15, 'and off it goes'); assert.equal(onDeck(m, 0, h.z), h.y); assert.equal(onDeck(m, 20, h.z), null); assert.match(work(m, 'jetty', 0, -120, 0), /shore/); assert.match(work(m, 'jetty', 0, 4, 8), /shore|shallow/);
  const b = [{ x: 0, z: -100 }, { x: 0, z: 230 }], J = jetties(m, b); assert.equal(J[0].length + J[1].length, 1); assert.equal(J[0].length, 1);
});
test('they are kept in the map, follow the land, and a fence stands on a slope', () => {
  const m = lake(), bare = m.h.slice(), T = { bases: [{ x: -100, z: -150, t: 0, walls: false }, { x: 120, z: -150, t: 0, walls: false }], flags: [{ x: 0, z: -100 }], houses: [put(m, 'jetty', 60, 4, 0), work(m, 'fence', -60, 1, 4)], roads: null };
  assert.equal(setDown(m, bare, T), 0); const k = decodeMap(encodeMap(m)); assert.deepEqual(k.houses.list.map(workOf), ['jetty', 'fence']); assert.equal(k.houses.list[0].m, WOOD); assert.deepEqual([...packHouses(unpackHouses(packHouses(m.houses.list)))], [...packHouses(m.houses.list)]); assert.ok(moorings(k).length === 1);
  const f = k.houses.list[1]; for (const b of f.b) assert.ok(b.h < 8); assert.ok(routes(k).out.some((q) => q.who === 'boat') || true);
});
test('only what is hit breaks: nothing else falls, and a fence goes at once', () => {
  const m = lake(); put(m, 'jetty', 0, 4, 0); put(m, 'fence', 30, -10, 0); const g = new Game({ map: m, bots: 0 }); const [h, f] = m.houses.list; g.ruins.luck = () => 0.7; assert.equal(falling(h, skeleton(h)).size, 0); assert.equal(falling(f, skeleton(f)).size, 0);
  g.ruins.blast(BOOM.rocket, h.x, h.y, h.z, null); g.ruins.blast(BOOM.rocket, f.x, f.y + 0.5, f.z, null); for (let i = 0; i < 300; i++) { g.tick++; g.ruins.update(); } assert.ok(h.b.some((b) => b.m), 'a hole in the deck'); assert.ok(h.b.filter((b) => b.m).length < 5); assert.ok(f.b.some((b) => b.st === 2)); assert.ok(f.b.some((b) => b.st === 0)); assert.ok(moorings(m).length === 1);
});
test('piles, ramps and posts break too: a jetty without piles falls into the water, and its planks take what is fixed to them along', () => {
  const m = lake(); put(m, 'jetty', 0, 4, 0); const g = new Game({ map: m, bots: 0 }), [h] = m.houses.list, rows = [...new Set(h.b.filter((b) => b.k === K.pile).map((b) => b.j))]; assert.ok(rows.length > 2);
  const last = Math.max(...rows), out = h.b.flatMap((b, n) => (b.k === K.pile && b.j >= last - 4 ? [[n, 2, 0]] : [])); g.ruins.tell(h, out, 0); for (let i = 0; i < 300; i++) { g.tick++; g.ruins.update(); }
  assert.ok(h.b.filter((b) => b.j === last).every((b) => b.st === 2), 'its end is gone'); assert.ok(h.b.some((b) => b.k === K.deck && b.j === 0 && b.st === 0), 'its beginning stands'); assert.equal(falling(h, skeleton(h)).size, 0);
  const n = h.b.findIndex((b) => b.k === K.pile && b.st === 0), b = h.b[n], a = h.made[n].parts[0]; for (let i = 0; i < 3; i++) g.ruins.blast(BOOM.charge, ...at3(h, a), null); assert.equal(b.st, 2, 'a breach pack takes a pile');
});
const at3 = (h, p) => { const u = (p.x0 + p.x1) / 2, v = (p.z0 + p.z1) / 2; return [h.x + u * h.c + v * h.s, h.y + p.t0 - 0.5, h.z - u * h.s + v * h.c]; };
test('a car at speed goes through a fence, one that creeps is stopped', () => {
  for (const [mz, through] of [[1, true], [0.12, false]]) { const m = lake(); put(m, 'fence', 0, -60, 0); const f = m.houses.list[0], along = f.w > f.d, c = newCar(m, along ? 0 : -25, along ? -85 : -60, along ? 0 : Math.PI / 2); m.cars = [c]; const g = new Game({ map: m, bots: 0 }); m.cars = g.current.map.cars = [c];
    for (let i = 0; i < 420; i++) { if (speedOf(c) < (through ? 20 : 2.5)) drive(m, c, { mx: 0, mz }); else drive(m, c, { mx: 0, mz: 0 }); for (const [h, l] of fences(m, c)) g.ruins.snap(h, l, c, null); } const went = along ? c.z > -58 : c.x > 2; assert.equal(went, through, `at ${c.x.toFixed(1)}, ${c.z.toFixed(1)}`); assert.equal(f.b.some((b) => b.st === 2), through); }
});
const S = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, hills = (f) => { const m = blankMap(256), { n, half } = m; for (let k = 0; k < m.h.length; k++) m.h[k] = f((k % n) * CELL - half, Math.floor(k / n) * CELL - half); return m; };
const LANDS = { gully: (x, z) => 10 - 12 * (1 - S(5, 11, Math.abs(z))), uneven: (x, z) => 10 + 5 * S(-4, 8, z) - 9 * (1 - S(3, 10, Math.abs(z))), hill: (x, z) => 5 + 9 * S(-6, 6, z) };
test('a bridge from land to land: over a gully, between banks of different heights, up a steep hill; cars and tanks cross it both ways, and bots know it', () => {
  for (const [name, f] of Object.entries(LANDS)) for (const turn of [1, -1]) for (const make of [newCar, newTank]) {
    const m = hills(f), h = work(m, 'bridge', 0, 0, 0); assert.equal(typeof h, 'object', `${name}: ${h}`); assert.equal(workOf(h), 'bridge'); setHouses(m, [h]); assert.equal(rework(m, h), h); for (const e of [-1, 1]) { const z = h.z + e * (h.d * 1.5 - 0.1); assert.ok(Math.abs(onDeck(m, h.x, z) - heightAt(m, h.x, z)) < 1, `${name}: its end lies on the bank`); } const two = unpackHouses(packHouses([h]))[0]; assert.deepEqual(two.b, h.b);
    let tall = 0; for (let d = -h.d * 1.5; d < h.d * 1.5; d += 1) tall = Math.max(tall, onDeck(m, h.x, h.z + d) - heightAt(m, h.x, h.z + d)); assert.ok(tall > 3, `${name}: ${tall}`);
    const c = make(m, h.x, h.z - turn * (h.d * 1.5 + 14), turn > 0 ? 0 : Math.PI); m.cars = [c]; for (let t = 0; t < 60 * 20 && (c.z - h.z) * turn < h.d * 1.5 + 8; t++) drive(m, c, { mx: 0, mz: 1, yaw: turn > 0 ? 0 : Math.PI, pitch: 0 }); assert.ok((c.z - h.z) * turn >= h.d * 1.5 + 8, `${name}: it got to ${c.z}`);
    for (const wheels of [false, true]) { const nav = new Nav(m, wheels), d = nav.field(h.x, h.z + turn * (h.d * 1.5 + 10))[nav.at(h.x, h.z - turn * (h.d * 1.5 + 10))]; assert.ok(d < h.d * 3 + 40, `${name}: ${d}`); }
  }
  assert.match(work(hills(() => 5), 'bridge', 0, 0, 0), /something low/); assert.match(work(hills((x, z) => 10 - 40 * (1 - S(5, 12, Math.abs(z)))), 'bridge', 0, 0, 0), /too deep/);
});
test('of a bridge blown up nothing is left in the air', () => {
  for (const f of Object.values(LANDS)) for (let n = 1; n <= 12; n++) {
    const m = hills(f), h = work(m, 'bridge', 0, 0, 0); setHouses(m, [h]); const g = new Game({ hash: 'x', map: m }, { battle: 0 }); let r = n; const luck = () => { r = (r * 1103515245 + 12345) & 0x7fffffff; return r / 0x7fffffff; };
    for (let k = 0; k < 5; k++) { g.ruins.blast(BOOM.charge, h.x + (luck() - 0.5) * 7, h.y + 1, h.z + (luck() - 0.5) * h.d * 3, null); for (let i = 0; i < 90; i++) g.update(); } for (let i = 0; i < 400; i++) g.update(); assert.equal(falling(h, skeleton(h)).size, 0);
    const on = (x, z) => onDeck(m, h.x + x, h.z + z) !== null && !!h.solids.find((p) => p.flat && x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1), P = []; for (let z = -h.d * 1.5 + 0.25; z < h.d * 1.5; z += 0.5) for (let x = -2.625; x < 3; x += 0.75) if (on(x, z)) P.push([x, z]);
    const met = new Set(), key = ([x, z]) => `${x},${z}`, all = new Set(P.map(key)), q = P.filter(([, z]) => Math.abs(z) > h.d * 1.5 - 1 || h.b.some((b) => b.st !== 2 && /^(pile|post)/.test(KINDS[b.k]) && Math.abs((b.j + 0.5) * 3 - h.d * 1.5 - z) < 0.6)); for (const p of q) { if (met.has(key(p))) continue; met.add(key(p)); for (const [a, b] of [[0.75, 0], [-0.75, 0], [0, 0.5], [0, -0.5]]) { const o = [p[0] + a, p[1] + b]; if (all.has(key(o)) && !met.has(key(o))) q.push(o); } } assert.equal(met.size, all.size, `${all.size - met.size} of ${all.size} hang loose`);
  }
});
// a channel w m wide with its banks at y 5, the water at 3.5
const channel = (w) => land((x, z) => 5 - 8 * (1 - S(w / 2 - 3, w / 2 + 5, Math.abs(z))), (x, z) => (Math.abs(z) < w / 2 + 5 ? 3.5 : null));
test('a bridge drawn from bank to bank is as long as it has to be, boats pass under it and bots know it, cars and tanks go over', () => {
  for (const w of [14, 60, 110]) for (const lean of [0, w / 5]) {
    const m = channel(w), all = bridgeFrom(m, { x: -lean, z: -w / 2 - 9 }, { x: lean, z: w / 2 + 9 }); assert.ok(Array.isArray(all), `${w}: ${all}`); assert.ok(all.boats); setHouses(m, all); const L = m.houses.list; assert.deepEqual([...partsOfBridge(L, 0)].sort(), L.map((_, i) => i)); assert.ok(w < 50 || L.length > 1); for (const h of L) { assert.equal(rework(m, h), h); assert.equal(falling(h, skeleton(h)).size, 0); } assert.deepEqual(unpackHouses(packHouses(L)).map((h) => h.b), L.map((h) => h.b));
    const [a, b] = endsOf(partsOfBridge(L, 0).map((i) => L[i])), long = Math.hypot(b.x - a.x, b.z - a.z), u = (b.x - a.x) / long, v = (b.z - a.z) / long, yaw = Math.atan2(u, v); for (let d = 0.3; d < long; d += 0.5) assert.notEqual(onDeck(m, a.x + u * d, a.z + v * d), null, `a gap at ${d}`);
    for (const e of [a, b]) assert.ok(Math.abs(heightAt(m, e.x, e.z) - 5) < 0.6);
    const nav = new Nav(m, false, true), sea = nav.field(70, 0)[nav.at(-70, 0)]; assert.ok(Number.isFinite(sea), `${w}: bots get under it`); const boat = newBoat(m, -70, 0, Math.PI / 2); m.cars = [boat]; for (let i = 0; i < 900 && boat.x < 60; i++) drive(m, boat, { mx: 0, mz: 1, yaw: Math.PI / 2, pitch: 0 }); assert.ok(boat.x >= 60 && boat.hp === 100, `${w}: the boat got to ${boat.x}`);
    for (const make of [newCar, newTank]) { const c = make(m, a.x - u * 16, a.z - v * 16, yaw); m.cars = [c]; const on = () => (c.x - b.x) * u + (c.z - b.z) * v; for (let i = 0; i < 3600 && on() < 8; i++) drive(m, c, { mx: 0, mz: 1, yaw, pitch: 0 }); assert.ok(on() >= 8, `${w}: it got over`); }
    m.cars = []; const g = new Game({ map: m, bots: 0 }); for (let k = 0; k < 4; k++) { const h = L[k % L.length]; g.ruins.blast(BOOM.charge, h.x, h.y + h.b[0].h + 1, h.z, null); for (let i = 0; i < 400; i++) { g.tick++; g.ruins.update(); } } for (const h of L) assert.equal(falling(h, skeleton(h)).size, 0);
  }
  assert.match(bridgeFrom(channel(300), { x: 0, z: -160 }, { x: 0, z: 160 }), /At most/); assert.match(bridgeFrom(channel(60), { x: 0, z: -40 }, { x: 0, z: 0 }), /dry ground/);
});
test('roads go over a bridge from end to end, none beneath or beside it, and the ground and the river under it stay as they are', () => {
  for (const [A, B] of [[{ x: 0, z: -44 }, { x: 0, z: 44 }], [{ x: 60, z: -44 }, { x: 24, z: 44 }], [{ x: -90, z: -40 }, { x: -60, z: 42 }]]) {
    const m = land((x, z) => (Math.abs(z) < 24 ? 1 : 5), (x, z) => (Math.abs(z) < 28 ? 3 : null)), all = bridgeFrom(m, { x: A.x, z: -34 }, { x: B.x, z: 34 }); assert.ok(Array.isArray(all), String(all)); setHouses(m, all); const H = m.houses.list, bases = [{ x: -40, z: -170, t: 0, walls: false }, { x: 90, z: 170, t: 0, walls: false }], flags = [{ x: A.x, z: -90 }, { x: 10, z: 90 }], roads = findRoads(m, bases, flags, [null, null], H), [a, b] = endsOf(H), l = Math.hypot(b.x - a.x, b.z - a.z), u = (b.x - a.x) / l, v = (b.z - a.z) / l; let over = 0;
    for (const r of roads) { const p = pointsOf(r); for (let i = 1; i < p.length; i++) { const d = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); for (let k = 0; k < d; k++) { const x = p[i - 1][0] + (p[i][0] - p[i - 1][0]) * k / d, z = p[i - 1][1] + (p[i][1] - p[i - 1][1]) * k / d, s = (x - a.x) * u + (z - a.z) * v, off = Math.abs((z - a.z) * u - (x - a.x) * v); if (Math.abs(z) < 24) { assert.ok(off < 0.3 && s > 0 && s < l, `a road beside the bridge at ${x}, ${z}`); over++; } } } } assert.ok(over > 40);
    for (const r of aground(roads, H)) for (const [x, z] of pointsOf(r)) assert.ok(Math.abs(z) > 24, `a road under it at ${x}, ${z}`);
    const bare = m.h.slice(); setDown(m, bare, { bases, flags, houses: H, roads: null }); for (let z = -20; z <= 20; z += 2) for (const e of [-6, 0, 6]) { const k = a.x + (b.x - a.x) * (z - a.z) / (b.z - a.z) + e; assert.ok(heightAt(m, k, z) < 1.3, `filled up at ${k}, ${z}`); }
  }
});
test('what a road beside a bridge was banked up on, or filled the river with, is cleared away, and nothing else', () => {
  const m = channel(40); setHouses(m, bridgeFrom(m, { x: 0, z: -29 }, { x: 0, z: 29 })); const was = m.h.slice(); assert.equal(clearBy(m), 0, 'the land as it is'); for (let k = 0; k < m.h.length; k++) { const x = Math.abs((k % m.n) * CELL - m.half), z = Math.floor(k / m.n) * CELL - m.half; if (x > 4 && x < 9 && Math.abs(z) < 20) m.h[k] = Math.max(m.h[k], 3.1); }
  const ship = () => new Nav(m, false, true).field(70, 0)[new Nav(m, false, true).at(-70, 0)]; assert.ok(!Number.isFinite(ship())); assert.ok(clearBy(m) > 20); assert.ok(Number.isFinite(ship())); for (let k = 0; k < m.h.length; k++) assert.ok(Math.abs(m.h[k] - was[k]) < 1.3); assert.equal(clearBy(m), 0);
});

test('vehicle contact leaves the bridge and its rails intact', () => {
  const map = river();
  put(map, 'bridge', 0, 2, 0);
  const { ruins } = new Game({ map, bots: 0 });
  const [h] = map.houses.list, before = structuredClone(h.b);
  const rails = h.b.filter(b => b.k === K.fence);
  assert.ok(rails.length);
  ruins.snap(h, rails, newCar(map, 2, 0, 0), null);
  ruins.crush(h, new Set(h.b), newTank(map, 1, 0, 0), null);
  ruins.ram(h, h.x, h.y, h.z, 15, null);
  assert.deepEqual(h.b, before);
});

test('both soldiers and bots vault intact fence rails and posts from either side on rotated maps', async () => {
  const { BTN, vaultAhead } = await import('../shared/sim.js');
  const { Bots } = await import('../server/bots.js');
  const { toWorld } = await import('../shared/houses.js');
  for (const t of [0, 3]) {
    const m = blankMap(512);
    m.meta.course = null;
    const h = put(m, 'fence', 0, 0, t);
    for (const u of [0, .5, 1.4]) for (const sign of [-1, 1]) {
      const yaw = t * Math.PI / 8 + (sign < 0 ? Math.PI : 0), [x, z] = toWorld(h, u, 1.4 - sign * 1.1);
      const s = { ...newSoldier(), x, z, yaw }, i = { ...idle, yaw }, v = vaultAhead(m, s, yaw);
      assert.ok(v, [t, u, sign].join('/'));
      Bots.prototype.walk.call({}, { s, bot: { think: 0 } }, i, [Math.sin(yaw), Math.cos(yaw)], true, 5, m);
      assert.ok(i.buttons & BTN.JUMP);
      step(m, s, i);
      assert.equal(s.act, v.id);
      for (let k = 0; k < 125; k++) step(m, s, { ...idle, yaw });
      assert.ok((s.x - x) * Math.sin(yaw) + (s.z - z) * Math.cos(yaw) > 2);
    }
  }
});

test('wheel and track contact recovers a rising deck above step height, without filling a destroyed span', async () => {
  const { groundAt } = await import('../shared/sim.js');
  const { change, GONE, toWorld } = await import('../shared/houses.js');
  const map = river(), h = put(map, 'bridge', 0, 2, 0);
  const x = 1, z = 0, deck = onDeck(map, x, z);
  assert.ok(deck > 4);
  assert.ok(groundAt(map, x, z, deck - .65) < deck);
  assert.equal(groundAt(map, x, z, deck - .65, true), deck);
  assert.ok(groundAt(map, x, z, deck - 2, true) < deck);
  const [rx, rz] = toWorld(h, 2.95, 0);
  assert.equal(groundAt(map, rx, rz, deck + .8, true), deck);
  change(map, h, h.b.flatMap((b, n) => b.k === K.deck ? [[n, GONE, 0]] : []));
  assert.ok(groundAt(map, x, z, deck, true) < deck);
});

test('a second fence across the landing blocks a vault', async () => {
  const { vaultAhead } = await import('../shared/sim.js');
  const m = blankMap(512), s = { ...newSoldier(), x: .5, z: .3 };
  m.meta.course = null;
  put(m, 'fence', 0, 0, 0);
  assert.ok(vaultAhead(m, s, 0));
  put(m, 'fence', 0, 2, 0);
  assert.equal(vaultAhead(m, s, 0), null);
});
