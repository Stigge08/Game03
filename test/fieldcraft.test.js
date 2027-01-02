// Bots and the ground they fight on: lying down, windows, lookouts, tyres (server/fieldcraft.js, rooms.js, lookouts.js), and giving a ride (crews.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decodeMap, heightAt } from '../shared/terrain.js';
import { army } from '../shared/houses.js';
import { classOf } from '../shared/classes.js';
import { sit } from '../shared/car.js';
import { aloft, newHeli } from '../shared/heli.js';
import { newTank } from '../shared/tank.js';
import { Game } from '../server/game.js';
import { Rooms } from '../server/rooms.js';

const dice = (n = 11) => () => { n = (n * 1103515245 + 12345) & 0x7fffffff; return n / 0x7fffffff; }, RECON = 3, SUPPORT = 2, raw = readFileSync(new URL('./maps/valley.g3map', import.meta.url));
// the real map with nobody on it but those a test puts there
function valley(seed = 5) {
  const map = decodeMap(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), g = new Game({ hash: 'x', map }, { battle: 2, cars: false, luck: dice(seed) }), { bots } = g.battle; g.battle.fill = () => {}; for (const p of [...bots.all()]) bots.leave(p); map.cars.length = 0; g.battle.rest = 'still';
  const put = (p, x, z) => { Object.assign(p.s, { x, z, y: heightAt(map, x, z), air: 0 }); p.safeTill = 0; return p; };
  const bot = (team, kit, x, z) => { bots.kit = () => kit; const p = bots.add(team); g.update(); p.bot.free = true; return put(p, x, z); }, person = (team, x, z) => { const p = g.add('Ada', null); p.team = p.s.team = team; g.battle.clean(p); g.spawn(p, null); return put(p, x, z); };
  const run = (s, each) => { for (let i = 0; i < s * 60; i++) { g.update(); if (each?.(i)) return true; } return false; }, open = (x, z, r) => { for (let k = 0; k < 24; k++) { const X = x + Math.sin(k) * r, Z = z + Math.cos(k) * r; if (g.battle.nav.open(X, Z)) return [X, Z]; } return [x, z]; }; return { map, g, bots, bot, person, put, run, open, craft: bots.craft };
}
test('every house of the village has places at its windows, upstairs too, and a way to each without a gap', () => {
  const { map } = valley(), rooms = new Rooms(); let up = 0, n = 0; for (const h of map.houses.list) { if (army(h.m)) continue; n++; let plan = null; for (let k = 0; k < 400 && !(plan = rooms.of(map, h, k)); k++) rooms.update(); assert.ok(plan?.posts.length, `a house of ${h.w} by ${h.d}`); for (const q of plan.posts) { if (q.floor) up++; const way = rooms.way(plan, q.n); for (let k = 1; k < way.length; k++) assert.ok(Math.hypot(way[k].x - way[k - 1].x, way[k].z - way[k - 1].z) < 0.8 && Math.abs(way[k].y - way[k - 1].y) < 0.7); } } assert.ok(n > 15 && up > 10, `${n} ${up}`);
});
test('there are lookouts for every flag, most of them with room to lie, and all can be walked to', () => {
  const { g, craft, run } = valley(); run(40, () => craft.lookouts.map && !craft.lookouts.run); const { places } = craft.lookouts; assert.equal(places.length, g.battle.flags.length); let lies = 0, n = 0; places.forEach((l, f) => { assert.ok(l.length >= 2, `flag ${f}: ${l.length}`); for (const o of l) { n++; if (o.lies) lies++; const d = Math.hypot(o.x - g.battle.flags[f].x, o.z - g.battle.flags[f].z); assert.ok(d > 40 && d < 120); assert.ok(o.field[g.battle.nav.at(g.battle.flags[f].x, g.battle.flags[f].z)] < Infinity); } }); assert.ok(lies > n / 2, `${lies} of ${n}`);
});
test('Recon goes to a lookout, lies down there and shoots at an enemy by the flag; only Recon does', () => {
  const { g, bots, bot, person, open, craft, run } = valley(); run(40, () => craft.lookouts.map && !craft.lookouts.run); const f = 3, flag = g.battle.flags[f], at = craft.lookouts.places[f].find((o) => o.lies), p = bot(1, RECON, ...open(at.x, at.z, 8)); bots.squads.set(g.battle.squads.key(p), { flag: f, till: Infinity, took: Infinity }); craft.lookouts.send(p, at, g.tick); assert.ok(run(20, () => p.bot.watch?.there && p.s.prone), 'lies there');
  const q = person(2, flag.x, flag.z), shots = p.s.shots; assert.ok(run(40, () => { q.s.hp = 100; q.s.dead = false; return p.s.shots !== shots; }), 'shoots'); assert.ok(classOf({ kit: RECON }).bot.watches && ![0, 1, 2, 4].some((kit) => classOf({ kit }).bot.watches));
});
test('Recon goes up to a window and comes out again by himself', () => {
  const { g, map, bots, bot, open, run } = valley(), f = g.battle.flags.findIndex((o) => map.houses.list.some((h) => !army(h.m) && Math.hypot(h.x - o.x, h.z - o.z) < 24)), h = map.houses.list.find((o) => !army(o.m) && Math.hypot(o.x - g.battle.flags[f].x, o.z - g.battle.flags[f].z) < 24), p = bot(1, RECON, ...open(h.x, h.z, h.r + 4)); bots.squads.set(g.battle.squads.key(p), { flag: f, till: Infinity, took: Infinity }); Object.assign(p.bot, { wants: { f, window: true, till: Infinity } });
  assert.ok(run(70, () => p.bot.house?.phase === 'at'), 'at the window'); p.bot.house.till = 0; assert.ok(run(40, () => !p.bot.house), 'out again'); assert.ok(!bots.craft.rooms.house(map, p.s), 'outside');
});
test('Support lies down for an enemy far off, and gets up when one comes close', () => {
  const { g, map, bot, person, craft, run } = valley(); run(40, () => craft.lookouts.map && !craft.lookouts.run); const at = craft.lookouts.places[3].find((o) => o.lies), flag = g.battle.flags[3], k = 55 / at.r, x = at.x + (flag.x - at.x) * k, z = at.z + (flag.z - at.z) * k, p = bot(1, SUPPORT, at.x, at.z), q = person(2, x, z); p.bot.yaw = at.yaw; p.s.yaw = at.yaw; const keep = () => { q.s.hp = p.s.hp = 100; };
  assert.ok(run(30, () => { keep(); return p.s.prone && p.bot.lie?.why === 'foe'; }), 'down'); Object.assign(q.s, { x: p.s.x + 7, z: p.s.z, y: heightAt(map, p.s.x + 7, p.s.z) }); p.bot.yaw = Math.PI / 2; assert.ok(run(8, () => { keep(); return !p.s.prone && !p.bot.lie; }), 'up');
});
test('asked for a ride: a car and a tank stand still, a helicopter lands beside whoever asked, and one that is full of people is busy', () => {
  const { g, map, bots, person, run } = valley(), { crews } = bots.motor; for (const kind of [2, 1, 3]) {
    const f = g.battle.flags[3], p = person(1, f.x, f.z), at = kind === 2 ? [f.x + 25, f.z] : [f.x + 60, f.z], c = kind === 2 ? newTank(map, ...at, 0) : newHeli(map, ...at, 0, kind); if (kind !== 2) aloft(map, c, at[0], heightAt(map, ...at) + 30, at[1], 0); c.idle = c.alone = 0; c.put = true; c.fuel = 90; map.cars.push(c); g.garage.told(); bots.kit = () => 0; const q = bots.add(1); g.update(); Object.assign(q.s, { air: 0 }); q.bot.free = true; sit(map, q.s, { car: 1, seat: 0 }); g.update();
    const lift = crews.lift(q, p); assert.ok(lift, `kind ${kind}`); q.bot.request = { caller: p, ride: 1, kit: q.s.kit, spot: lift.spot, until: g.tick + lift.wait * 60 }; assert.ok(run(lift.wait, () => { p.s.hp = 100; return kind === 2 ? Math.hypot(c.vx, c.vz) < 0.3 : c.down; }), `kind ${kind}`); assert.ok(Math.hypot(c.x - p.s.x, c.z - p.s.z) < 75);
    const { seats } = c, was = [...seats]; c.seats = seats.map(() => p.id); assert.equal(crews.lift(q, p), null); c.seats = was; bots.leave(q); map.cars.length = 0; g.players.delete(p.id);
  }
});
test('shot at in the open from far off, with nothing to hide behind, he lies down for some seconds and gets up again; in a person’s squad too', () => {
  const { g, bots, bot, person, craft, run } = valley(); run(40, () => craft.lookouts.map && !craft.lookouts.run); const at = craft.lookouts.places[3].find((o) => o.lies); bots.cover = () => null;
  for (const led of [false, true]) {
    const p = bot(1, SUPPORT, at.x, at.z), from = { x: at.x + Math.sin(at.yaw) * 80, y: p.s.y, z: at.z + Math.cos(at.yaw) * 80 }, by = { id: 0, alive: true, s: { ...from, hp: 100, dead: false } }, lead = led && person(1, at.x + 3, at.z + 3); if (led) { p.squad = lead.squad = 0; g.battle.squads.lead = g.battle.squads.guide = (o) => (o === lead ? null : lead); }
    assert.ok(run(8, (i) => { if (i % 30 === 0) bots.shotAt(p, by, from, 1.1, g.tick); return p.s.prone; }), `down, led ${led}`); assert.ok(run(14, () => !p.s.prone && !p.bot.lie), `up again, led ${led}`); bots.leave(p);
  }
});

test('a scout gives up a distant window when repeated sightings interrupt stuck recovery', () => {
  const { bots } = valley(), h = {};
  const house = { h, path: [{ x: 100, z: 0 }], phase: 'to', seeks: true, straight: true, best: Infinity, moved: 0 };
  const p = { s: { x: 0, z: 0 }, bot: { house, foe: {} } };
  const craft = bots.craft;
  assert.deepEqual(craft.steps(p, {}, 1), [100, 0]);
  p.s.x = 6;
  assert.deepEqual(craft.steps(p, {}, 1001), [94, 0]);
  p.s.x = 7;
  assert.equal(craft.steps(p, {}, 2101), null);
  assert.equal(p.bot.house, null);
  assert.ok(craft.later.get(h) > 2101);
});
