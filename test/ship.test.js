import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { decodeMap, encodeMap, generate, heightAt } from '../shared/terrain.js';
import { arrange } from '../shared/lay.js';
import { houseHit, packHouses, toHouse, toWorld } from '../shared/houses.js';
import { DECK, berth, homeAt, shipAt, shipBy, wakes } from '../shared/ships.js';
import { PARTS, PLACES } from '../shared/ship-parts.js';
import { BTN, CMD, collide, groundAt, hookFor, intoWater, newSoldier, step } from '../shared/sim.js';
import { meet } from '../shared/bullets.js';
import { WALL, beside, openings } from '../shared/grapple.js';
import { LINE } from '../shared/swim.js';
import { drive, speedOf } from '../shared/car.js';
import { newBoat } from '../shared/boat.js';
import { newHeli } from '../shared/heli.js';
import { Game } from '../server/game.js';
import { PUSH, drops, flagName, homeless, inZone, other, readBattle, sectorsIn, waveOf, writeBattle } from '../shared/battle.js';
import { Reader, Writer } from '../fieldkit/wire/codec.js';
import { decked } from '../shared/ships.js';
import { shutOf } from '../shared/fort.js';
import { shut } from '../shared/car.js';
import { toDeck } from '../server/shipways.js';
import { planeAt } from '../shared/plane.js';

const near = (a, b, e, what) => assert.ok(Math.abs(a - b) <= e, `${what}: ${a}, not ${b}`);
const made = (() => { const m = generate({ kind: 'island', seedLand: 3, seedMountains: 15, seedWater: 21, seedSea: 93, seedPlace: 8, seedWoods: 8, villages: 1, sea: 0.65, base1: 2, base2: 2 }); assert.deepEqual(arrange(m, m.meta.params), []); return encodeMap(m); })(), sea = () => { const m = decodeMap(made); m.cars ??= []; return m; };

test('what is solid of the ship was made from the package that is here', () => {
  const dir = new URL('../assets/ships/hangar_ship_generic/', import.meta.url), man = JSON.parse(readFileSync(new URL('manifest.json', dir))); for (const f of [...man.files.lods.map((l) => l.file), man.files.walk, ...Object.values(man.files.textures)]) assert.ok(existsSync(new URL(f, dir)), f);
  assert.ok(readFileSync(new URL('../shared/ship-parts.js', import.meta.url), 'utf8').includes(`ship ${man.version}:`), 'run node tools/make-ship.js'); assert.equal(man.floors.deck, DECK); for (const [k, { position }] of Object.entries(man.places)) assert.deepEqual(PLACES[k].slice(0, 3), position, k); assert.ok(PARTS.length < 660);
});
test('a map keeps its ships; they are no houses of the list, and are found from their base', () => {
  const m = sea(), { hulls, list, all } = m.houses; assert.equal(hulls.length, 2); assert.equal(all.length, list.length + 2); assert.ok(!list.includes(hulls[0])); assert.equal(packHouses(list).length, packHouses(decodeMap(made).houses.list).length);
  const [a, b] = m.meta.battle.bases; assert.equal(shipBy(m, a).side, 1); assert.equal(shipBy(m, b).side, 2); assert.equal(homeAt(m, a), hulls[0]); const flag = m.meta.battle.flags[0]; assert.equal(homeAt(m, flag), flag); assert.equal(shipAt(m, hulls[1].x, hulls[1].z), hulls[1]); assert.equal(shipAt(m, a.x, a.z), null);
});
test('at every place on board there is a floor, and room to stand', () => {
  const m = sea(); for (const h of m.houses.hulls) for (const [k, [x, y, z]] of Object.entries(PLACES)) { if (/^place_boat/.test(k)) continue; const [X, Z] = toWorld(h, x, z), [a, b] = collide(m, { y: h.y + y }, X, Z, 1.86); near(groundAt(m, X, Z, h.y + y + 0.2) - h.y, y, 0.03, k); near(Math.hypot(a - X, b - Z), 0, 0.01, `${k} pushed`); }
  const h = m.houses.hulls[0], [x, z] = toWorld(h, -6.8, 45); near(groundAt(m, x, z, h.y + 12.3) - h.y, DECK, 0.01, 'the lift closes its hole');
});
test('one walks from the boats up to the deck, into the aircraft hangar, along the quay to the stern, and up to the bridge', () => {
  const m = sea(), h = m.houses.hulls[0], go = (from, way) => { const s = newSoldier(1), [X, Z] = toWorld(h, from[0], from[2]); Object.assign(s, { x: X, y: h.y + from[1], z: Z, grounded: true }); let t = 0; for (const [x, z, y] of way) { const [wx, wz] = toWorld(h, x, z); let n = 0; while (Math.hypot(s.x - wx, s.z - wz) > 0.35 && n++ < 900) step(m, s, { mx: 0, mz: 1, buttons: 0, yaw: Math.atan2(wx - s.x, wz - s.z), pitch: 0, cmd: 0, see: t++ }, []); assert.ok(n < 900, `stuck on the way to ${x}, ${z}`); near(s.y - h.y, y, 0.2, `height at ${x}, ${z}`); } };
  go(PLACES.spawn_boats_1, [[-9, -32.5, 1], [-12.7, -32.5, 1], [-12.7, -24, 5.2], [-12.7, -12, 12], [-8, -5, 12]]); go(PLACES.spawn_boats_8, [[11, -31, 1], [12.9, -31, 1], [12.9, -22, 5.2], [4, -14, 5.2]]);
  go(PLACES.spawn_boats_8, [[9, -34, 1], [9, -63, 1], [12.2, -63, 1], [12.2, -74, 6.6], [12.2, -85, 12]]); go(PLACES.spawn_deck_1, [[-10.5, -5.8, 12], [-13, -5.8, 12], [-18, -9, 12], [-20, -9, 12], [-20, -2, 15.5], [-18.3, -2, 15.5], [-18.3, -9, 19], [-20, -9, 19], [-20, -2, 22.5], [-14, 5, 22.5]]);
});
test('its hull stops a bullet, and is no house that breaks', () => { const m = sea(), h = m.houses.hulls[0], [ax, az] = toWorld(h, 60, 0), [bx, bz] = toWorld(h, -60, 0), hit = houseHit(m, ax, h.y + 9, az, bx - ax, 0, bz - az); assert.ok(hit); assert.equal(hit.house, null); assert.equal(hit.ship, h); near(Math.abs(toHouse(h, hit.x, hit.z)[0]), 17, 4, 'at its side'); });
test('one shoots and looks through the windows of the tower, both ways, but nobody walks out', () => {
  const m = sea(), windows = [[-12, 3, 24, 1, 0], [-20.8, 3, 24, -1, 0], [-16, 12.8, 24, 0, 1], [-16, -8.6, 24, 0, -1], [-13.5, 6, 17.3, 1, 0], [-16, 12.8, 17.3, 0, 1]];
  for (const h of m.houses.hulls) {
    const met = ([a, b, y, u, v], up, back) => { const p = toWorld(h, a, b), q = toWorld(h, a + u * 3, b + v * 3), [f, g] = back ? [q, p] : [p, q]; return meet(m, f[0], h.y + y + up, f[1], g[0], h.y + y + up, g[1]); };
    for (const w of windows) for (const back of [false, true]) { assert.equal(met(w, 0, back), null, `open at ${w}`); assert.ok(met(w, w[2] > 20 ? 1.3 : 1.2, back)?.ship, `wall over ${w}`); assert.ok(met(w, w[2] > 20 ? -1.7 : -1.2, back)?.ship, `wall under ${w}`); }
    for (const [a, b, , u, v] of windows.slice(0, 4)) { const [x, z] = toWorld(h, a, b), s = newSoldier(1), yaw = Math.atan2(u * h.c + v * h.s, -u * h.s + v * h.c); Object.assign(s, { x, y: h.y + 22.5, z, grounded: true }); for (let i = 0; i < 240; i++) step(m, s, { mx: 0, mz: 1, buttons: i % 60 < 5 ? BTN.JUMP : BTN.SPRINT, yaw, pitch: 0, cmd: 0, see: i }, []); const [p, q] = toHouse(h, s.x, s.z); assert.ok(p > -21.8 && p < -11 && q > -9.4 && q < 13.8 && s.y > h.y + 22.4, `still inside at ${a}, ${b}: ${p.toFixed(1)}, ${q.toFixed(1)}, ${(s.y - h.y).toFixed(1)}`); }
  }
});
test('a boat lies in its place, drives out astern, and may go round the ship but not through it', () => {
  const m = sea(), h = m.houses.hulls[0], q = berth(h, 'place_boat_1'), c = newBoat(m, q.x, q.z, q.yaw); m.cars.push(c); for (let i = 0; i < 120; i++) drive(m, c, null); near(speedOf(c), 0, 0.1, 'lies still'); near(Math.hypot(c.x - q.x, c.z - q.z), 0, 0.5, 'where it was put');
  for (let i = 0; i < 360; i++) drive(m, c, { seq: 0, mx: 0, mz: 1, yaw: q.yaw, pitch: 0, buttons: 0, cmd: 0 }); assert.ok(toHouse(h, c.x, c.z)[1] < -100, 'out by the stern'); assert.ok(c.hp > 95);
});
test('a helicopter stands level on its pad', () => { const m = sea(), h = m.houses.hulls[1], q = berth(h, 'place_pad_1'), c = newHeli(m, q.x, q.z, q.yaw); m.cars.push(c); for (let i = 0; i < 200; i++) drive(m, c, null); near(Math.hypot(c.x - q.x, c.z - q.z), 0, 0.3, 'stays'); assert.ok(c.y > h.y + DECK && c.y < h.y + DECK + 4, `at ${c.y - h.y}`); });
test('in a battle a person drops in aboard, helicopters and a boat wait there, cars ashore', () => {
  let n = 5; const map = sea(), g = new Game({ hash: 'x', map }, { battle: 16, luck: () => { n = (n * 1103515245 + 12345) & 0x7fffffff; return n / 0x7fffffff; } }); for (let i = 0; i < 60; i++) g.update(); g.battle.start(1, 0);
  for (const h of map.houses.hulls) { const on = map.cars.filter((c) => shipAt(map, c.x, c.z) === h); assert.deepEqual(on.map((c) => c.kind || 0).sort(), [1, 3, 4, 6], 'on board'); }
  for (const c of map.cars) if (!c.kind || c.kind === 2) assert.ok(!shipAt(map, c.x, c.z) && heightAt(map, c.x, c.z) > map.meta.sea.level, 'on land');
  const h = shipBy(map, g.battle.bases[0]), at = g.battle.where({ id: 99, team: 1, s: newSoldier(1) }, { ...g.battle.bases[0], base: true }); assert.equal(shipAt(map, at.x, at.z), h); assert.ok(wakes(true).concat(wakes(false)).some((k) => { const q = berth(h, k); return Math.hypot(q.x - at.x, q.z - at.z) < 0.1; }));
});
test('nothing on board lets one through: a floor all over each deck, and the posts of the big guns are solid', () => {
  const m = sea(), h = m.houses.hulls[0]; for (const [dy, x0, x1, z0, z1] of [[22.5, -21.4, -11.4, -9, 13.4], [12, -9, 19, -75, 75], [5.2, -10, 10, -10, 34]]) for (let a = x0; a <= x1; a += 0.35) for (let b = z0; b <= z1; b += 0.35) { if (dy === 22.5 && ((a < -18.8 && b < -2.4) || (a > -11.9 && (Math.abs(b - 2) < 1 || Math.abs(b - 7) < 1)))) continue; const [x, z] = toWorld(h, a, b), y = groundAt(m, x, z, h.y + dy + 0.3) - h.y; assert.ok(y > dy - 0.05, `a hole at ${a.toFixed(1)}, ${dy}, ${b.toFixed(1)}: ${y}`); }
  for (const z of [2, 7]) { const s = newSoldier(1), [x, y0] = toWorld(h, -13, z), [tx, tz] = toWorld(h, -9, z); Object.assign(s, { x, y: h.y + 22.5, z: y0, grounded: true }); for (let t = 0; t < 240; t++) step(m, s, { mx: 0, mz: 1, buttons: 0, yaw: Math.atan2(tx - x, tz - y0), pitch: 0, cmd: 0, see: t }, []); near(s.y - h.y, 22.5, 0.05, 'still on the bridge'); assert.ok(toHouse(h, s.x, s.z)[0] < -11.7, 'stopped by the post'); }
});
test('whoever fell in gets up with the hook, from every side, and lands on the deck', () => {
  const m = sea(); for (const h of m.houses.hulls) for (const o of openings(h)) for (const side of [0, o.wide * 0.8]) {
    const s = newSoldier(1), [x, z] = beside(o, side, WALL + 3.6); Object.assign(s, { x, y: h.y - LINE, z, grounded: false }); intoWater(s); s.y = h.y - LINE; const I = (more) => ({ seq: 0, mx: 0, mz: 0, buttons: 0, yaw: o.yaw, pitch: Math.atan2(o.y - s.y - 1.5, 4.4), cmd: 0, see: 0, ...more }); for (let t = 0; t < 60; t++) step(m, s, I(), []);
    assert.ok(hookFor(m, s), `it holds at ${o.n}`); step(m, s, I({ cmd: CMD.HOOK }), []); let t = 0; while (t++ < 2400 && !(s.grounded && !s.grap)) step(m, s, I({ mz: s.swim ? 0 : 1 }), []); near(s.y - h.y, DECK, 0.05, `on deck at ${o.n}`); assert.equal(s.swim, 0); assert.ok(shipAt(m, s.x, s.z) === h);
  }
});
test('a bot in the water by its own ship goes up to a helicopter that waits there', () => {
  let n = 9; const map = sea(), g = new Game({ hash: 'x', map }, { battle: 16, luck: () => { n = (n * 1103515245 + 12345) & 0x7fffffff; return n / 0x7fffffff; } }); for (let i = 0; i < 60; i++) g.update(); g.battle.start(1, 0); for (let i = 0; i < 60; i++) g.update();
  const h = shipBy(map, g.battle.bases[0]), p = [...g.battle.bots.all()].find((q) => q.team === 1), o = openings(h)[14], [x, z] = beside(o, 0, WALL + 9); for (const c of map.cars) if (shipAt(map, c.x, c.z)) c.alone = 0;
  Object.assign(p.s, { x, y: h.y - LINE, z, air: 0, ride: 0, hp: 100, dead: false, act: 0, next: 0 }); p.alive = true; intoWater(p.s); p.bot.trip = p.bot.with = null; let up = false; for (let i = 0; i < 2700 && !up; i++) { g.update(); up = p.s.grounded && p.s.y > h.y + 11.9; } assert.ok(up, `at ${p.s.y - h.y}, grap ${p.s.grap}, swim ${p.s.swim}`);
});

test('Breakthrough begins on the attackers’ ship: its defenders on deck, everything on it locked, the planes right over it', () => {
  let n = 5; const luck = () => (n = (n * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, m = sea(), g = new Game({ hash: 'x', map: m }, { battle: 32, luck }), b = g.battle; b.fill = () => {}; b.start(1, 1); const P = b.push, foe = other(P.side), hq = b.flags.at(-1), h = shipBy(m, b.bases[P.side - 1]);
  assert.equal(flagName(b, b.flags.length - 1), 'HQ'); assert.equal(shipAt(m, hq.x, hq.z), h); assert.equal(hq.deck, h.y + DECK); assert.equal(hq.sector, 1); assert.equal(sectorsIn(b), 4); assert.ok(homeless(b, P.side)); assert.deepEqual(drops(b, P.side), []);
  const add = (team) => { const p = g.add(`p${g.players.size}`, null); p.team = p.s.team = team; p.squad = 0; b.clean(p); g.spawn(p, null); return p; }, ds = Array.from({ length: 16 }, () => add(foe)), a = add(P.side); assert.equal(a.s.air, 1);
  for (const p of ds) { near(p.s.y, hq.deck, 0.2, 'on deck'); { const [u, v] = toHouse(h, p.s.x, p.s.z); assert.ok(u > -8.6 || Math.abs(v - 2.2) > 14.9, 'not in its tower'); } assert.ok(Math.hypot(p.s.x - hq.x, p.s.z - hq.z) < 21); } for (const p of ds) for (const q of ds) assert.ok(p === q || Math.hypot(p.s.x - q.s.x, p.s.z - q.s.z) > 0.6, 'none on another');
  assert.ok(inZone(hq, { x: hq.x, y: hq.deck, z: hq.z }) && !inZone(hq, { x: hq.x, y: h.y + 1, z: hq.z }), 'not from the deck below');
  const own = m.cars.filter((c) => shipAt(m, c.x, c.z) === h); assert.ok(own.length >= 3 && own.every((c) => shut(m, c))); assert.ok(m.cars.some((c) => !shut(m, c)), 'the defenders keep theirs');
  const t = readBattle(new Reader(writeBattle(new Writer(256), b).bytes())); decked(m, t.flags); assert.equal(t.flags.at(-1).deck, hq.deck); assert.deepEqual(waveOf(t, t.push.began), m.wave); assert.deepEqual(shutOf(m, t), m.shut);
  for (const k of [0, 1]) { let least = 1e9; for (let i = 0; i < 60 * 200; i += 6) { const q = planeAt(P.began + i, m.half, m.wave, k); if (q.green) least = Math.min(least, Math.hypot(q.x - hq.x, q.z - hq.z)); } assert.ok(least < 40, `plane ${k}: ${least}`); }
  for (let i = 0; i < 60 * (PUSH.lands + 1); i++) g.update(); hq.owner = P.side; hq.hold = P.side === 1 ? -100 : 100; g.update(); assert.equal(P.sector, 2); assert.equal(m.shut, null); assert.ok(own.every((c) => !shut(m, c))); a.s.air = 0; g.spawn(a, null); assert.equal(shipAt(m, a.s.x, a.s.z), h, 'now it is their base');
});

test('a bot finds its way to the open deck from every floor of the ship', () => {
  const m = sea(), h = m.houses.hulls[1]; for (const k of ['place_commander', 'post_1', 'spawn_boats_1', 'spawn_boats_8', 'hangar_floor']) {
    const s = newSoldier(1), [x, y, z] = PLACES[k], [X, Z] = toWorld(h, x, z); Object.assign(s, { x: X, y: h.y + y, z: Z, grounded: true }); let to = [0, 0], n = 0; for (; n < 60 * 90; n++) { if (n % 10 === 0) to = toDeck(m, h, s); if (!to) break; const dx = to[0] - s.x, dz = to[1] - s.z, l = Math.hypot(dx, dz); step(m, s, { mx: 0, mz: Math.min(0.8, l / 0.35), buttons: 0, yaw: Math.atan2(dx, dz), pitch: 0, cmd: 0, see: n }, []); }
    assert.equal(to, null, k); near(s.y - h.y, DECK, 0.1, k); assert.ok(toHouse(h, s.x, s.z)[0] > -1, k);
  }
});
test('the squad comes together aboard: one drops in by a mate on deck, in the hangar and in the sea, and bots come and stay with their person', () => {
  let n = 5; const map = sea(), g = new Game({ hash: 'x', map }, { battle: 16, luck: () => { n = (n * 1103515245 + 12345) & 0x7fffffff; return n / 0x7fffffff; } }), run = (s) => { for (let i = 0; i < s * 60; i++) g.update(); }; run(1); const b = g.battle, p = g.add('A', null); b.enlist(p); g.spawn(p, null); b.arrived(p); run(1.1); b.fill = () => {}; const h = shipBy(map, b.bases[p.team - 1]), S = b.squads, bots = [...S.members(p)].filter((q) => q.bot);
  for (const q of [...b.bots.all()]) if (q.team !== p.team) g.players.delete(q.id); assert.equal(shipAt(map, p.s.x, p.s.z), h); assert.equal(bots.length, 3);
  const q = bots[0]; for (const [name, floor] of [['spawn_deck_1', DECK], ['spawn_deck_4', DECK], ['spawn_boats_2', null]]) { const at = berth(h, name); Object.assign(p.s, { x: at.x, y: at.y, z: at.z, vx: 0, vz: 0, grounded: true, ride: 0, air: 0, hp: 100 }); p.hurtAt = p.shotAt = -1e9; g.combat.die(q); g.spawn(q, { mate: p.id }); assert.ok(Math.hypot(q.s.x - p.s.x, q.s.z - p.s.z) < 10, `${name}: ${Math.hypot(q.s.x - p.s.x, q.s.z - p.s.z)} m off`); near(q.s.y, p.s.y, 0.5, name); if (floor) near(q.s.y - h.y, floor, 0.2, name); }
  const [x, z] = toWorld(h, 60, 0); Object.assign(p.s, { x, z, y: h.y - LINE, grounded: false }); intoWater(p.s); g.spawn(q, { mate: p.id }); assert.ok(q.s.swim && Math.hypot(q.s.x - x, q.s.z - z) < 10, 'swims beside him');
  const at = berth(h, 'spawn_deck_1'); g.spawn(p, null); Object.assign(p.s, { x: at.x, y: at.y, z: at.z, swim: 0, vx: 0, vz: 0, grounded: true }); for (const o of bots) { o.s.ride = 0; g.combat.die(o); } run(16); for (const o of bots) { assert.ok(!o.s.dead && shipAt(map, o.s.x, o.s.z) === h && Math.hypot(o.s.x - p.s.x, o.s.z - p.s.z) < 16, `${o.name}: ${Math.hypot(o.s.x - p.s.x, o.s.z - p.s.z)} m off, ride ${o.s.ride}`); }
});
