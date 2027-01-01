import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blankMap, decodeMap } from '../shared/terrain.js';
import { CELL_TREES } from './trees-at.js';
import { heading } from '../shared/car.js';
import { aloft, clear, newHeli } from '../shared/heli.js';
import { newTank } from '../shared/tank.js';
import { CREW, KIND as LIFT } from '../shared/transport.js';
import { Game } from '../server/game.js';

const dice = (n = 11) => () => { n = (n * 1103515245 + 12345) & 0x7fffffff; return n / 0x7fffffff; };
// flat land, one flag 200 m ahead and four further off, only those put there
function field(seed = 11, tall = 0) {
  const map = blankMap(1024); map.meta.course = null; map.meta.spawn = { x: 0, z: 0 }; const flag = (x, z) => ({ x, z }); map.meta.battle = { bases: [{ x: -300, z: 0 }, { x: 300, z: 0 }], flags: [flag(0, 200), flag(60, 330), flag(-60, 330), flag(120, 330), flag(-120, 330)] }; map.trees = CELL_TREES(map, []);
  const g = new Game({ hash: 'x', map }, { cars: false, battle: 2, luck: dice(seed) }); g.battle.fill = () => {}; map.cars = [newTank(map, 0, 0, 0)]; g.garage.told(); g.battle.open(); map.cars.length = 0;
  const put = (p, team, x, z) => { p.team = p.s.team = team; g.battle.clean(p); if (!p.bot) g.spawn(p, null); else g.battle.bots.wake(p, null); Object.assign(p.s, { x, z, y: 0 }); p.safeTill = 0; return p; };
  const add = (c) => { c.idle = c.alone = 0; map.cars.push(c); g.garage.told(); return c; }, sit = (p, c, seat) => { c.seats[seat] = p.id; Object.assign(p.s, { ride: map.cars.indexOf(c) + 1, seat, weapon: c.kind === 2 ? [8, 8, 9][seat] : c.kind === 1 ? [6, 7][seat] : 0 }); };
  return { g, map, add, sit, person: (team, x, z) => put(g.add('Ada', null), team, x, z), bot: (team, x, z) => put(g.battle.bots.add(team), team, x, z), run: (s, each) => { for (let i = 0; i < s * 60; i++) { g.update(); if (each?.(i)) return true; } return false; } };
}
test('two bots walk to an empty tank, take driver and gunner, and drive it to the flag', () => {
  const { g, map, add, bot, run } = field(), c = add(newTank(map, 0, 0, 1)), a = bot(1, 20, 5), b = bot(1, 24, 9); assert.ok(run(70, () => c.seats[0] && c.seats[1] && Math.hypot(c.x, c.z - 200) < 16), `at ${c.x} ${c.z}, seats ${c.seats}`); assert.ok(a.s.ride && b.s.ride); assert.ok(run(20, () => g.battle.flags.find((f) => !f.x && f.z === 200).owner === 1), 'and hold it');
});
test('a tank’s crew shoots a tank to pieces, and not one of its own side', () => {
  const { map, add, sit, bot, person, run } = field(), c = add(newTank(map, 0, 0, 0)), foe = add(newTank(map, 20, 120, 2)), mate = add(newTank(map, -30, 90, 2)); sit(bot(1, 0, 0), c, 0); sit(bot(1, 0, 0), c, 1); const e = person(2, 200, 0), m = bot(1, 200, 9); sit(e, foe, 0); sit(m, mate, 2); assert.ok(run(90, () => { e.s.hp = 100; return foe.hp <= 0; }), `left ${foe.hp}`); assert.equal(mate.hp, 100);
});
test('the first shot takes a while: nobody is hit the moment he comes in sight', () => { const { g, map, add, sit, bot, run } = field(), c = add(newTank(map, 0, 0, 0)); sit(bot(1, 0, 0), c, 0); bot(2, 5, 90); let at = 0; const shoot = g.combat.shoot.bind(g.combat); g.combat.shoot = (p, b, k) => { if (p.s.weapon === 8) at ||= g.tick; return shoot(p, b, k); }; const from = g.tick; run(20, () => at); assert.ok(at - from > 60, `${at - from} ticks`); });
test('a person at the gun keeps it, and a person’s tank has a bot only in the hatch', () => {
  const { map, add, sit, bot, person, run } = field(), c = add(newTank(map, 0, 0, 0)), p = person(1, 0, 0); sit(p, c, 0); const a = bot(1, 9, 0); run(10); assert.deepEqual([c.seats[0], c.seats[1]], [p.id, 0]); assert.ok(!a.s.ride || a.s.seat === 2);
  const f = field(), t = f.add(newTank(f.map, 0, 0, 0)), q = f.person(1, 0, 0); f.sit(q, t, 1); const b = f.bot(1, 0, 0); f.sit(b, t, 0); f.run(4); assert.equal(t.seats[1], q.id); assert.ok(Math.hypot(t.x, t.z) > 5, 'the bot drives');
});
test('a helicopter’s crew takes off, attacks a car’s crew with rockets, and never touches the ground', () => {
  let hits = 0; for (const seed of [3, 4, 5]) { const { g, map, add, sit, bot, person, run } = field(seed), c = add(aloft(map, newHeli(map, 0, 0, 0), 0, 45, 0, 0)), foe = add(newTank(map, 0, 230, 1.5)); sit(bot(1, 0, 0), c, 0); const e = person(2, 200, 0); sit(e, foe, 2); let fired = 0, low = 99; const shoot = g.combat.shoot.bind(g.combat); g.combat.shoot = (p, b, k) => { if (p.s.weapon === 6) fired++; return shoot(p, b, k); }; run(45, () => { e.s.hp = 100; if (c.hp > 0) low = Math.min(low, clear(map, c)); return foe.hp <= 0; }); assert.ok(fired >= 5, `${fired} rockets`); assert.ok(low > 5, `down to ${low} m`); if (foe.hp < 100) hits++; } assert.ok(hits >= 2, `${hits} of 3`);
});
test('low on fuel a helicopter goes home, stands there until it is full, and on a stretch without fuel depots gets out', () => {
  const { map, add, sit, bot, run } = field(), c = add(newHeli(map, -200, 0, 0)); aloft(map, c, 0, 40, 100, 0); c.home = { x: -200, z: 0, yaw: 0 }; c.fuel = 12; const p = bot(1, 0, 0); sit(p, c, 0); assert.ok(run(40, () => c.down), `at ${c.x} ${c.y} ${c.z}`); assert.ok(Math.hypot(c.x + 200, c.z) < 3, `${c.x} ${c.z}`); assert.ok(c.hp > 95, `landed hard: ${c.hp}`); assert.ok(run(60, () => !p.s.ride));
});
test('two that come home together to pads side by side both get down', () => {
  const { map, add, sit, bot, run } = field(), all = [0, 24].map((z, k) => { const c = add(newHeli(map, -200, z, 0)); aloft(map, c, 0, 40, 100 + k * 12, 0); c.home = { x: -200, z, yaw: 0 }; c.fuel = 12; sit(bot(1, 0, 0), c, 0); return c; }); const down = new Set(); assert.ok(run(75, () => { all.forEach((c) => { if (c.down) down.add(c); }); return down.size === 2; }), all.map((c) => `${c.x.toFixed()} ${c.y.toFixed()} ${c.z.toFixed()}`).join(', ')); for (const c of all) assert.ok(c.hp > 90, `${c.hp}`);
});
test('it goes round the reach of their anti-air guns', () => {
  const { g, map, add, sit, bot, run } = field(), c = add(aloft(map, newHeli(map, 0, 0, 0), 0, 40, 0, 0)), p = bot(1, 0, 0); map.guns = [{ kind: 0, hp: 100, team: 2, x: 8, z: 100, reach: 60 }]; g.guns.list = map.guns; g.guns.update = () => {}; g.battle.bots.motor.crews.busiest = () => 1; sit(p, c, 0); let near = 999; run(25, () => { near = Math.min(near, Math.hypot(c.x - 8, c.z - 100)); }); assert.ok(near > 66, `${near} m from the gun`); assert.ok(c.z > 180, 'and beyond');
});
test('a bot flies the others to the flag, two at the door guns; the rest go down the ropes alive, and it comes back for more', () => {
  const { map, add, sit, bot, run } = field(), c = add(newHeli(map, 0, 0, 0, LIFT)), all = [0, 1, 2, 3, 4, 5].map((k) => { const q = bot(1, 30 + k, 0); sit(q, c, k ? CREW + k - 1 : 0); if (k) { q.s.hold = true; q.s.oz = -2; } return q; }); let ropes = new Set(); run(60, () => { for (const q of all) if (q.s.hang > 0) ropes.add(q.id); return ropes.size === 3 && !c.hung; }); assert.equal(ropes.size, 3); assert.ok(c.seats[1] && c.seats[2], 'the guns are manned'); run(3); for (const q of all.slice(1).filter((o) => ropes.has(o.id))) assert.ok(q.s.hp === 100 && !q.s.ride && Math.hypot(q.s.x, q.s.z - 200) < 130, `${q.s.hp} at ${q.s.x} ${q.s.z}`); assert.ok(run(40, () => c.down && Math.hypot(c.x, c.z) < 4), `back: ${c.x} ${c.z}`); assert.ok(c.hp > 95);
});
test('on the real map there is a way on foot to every tank and helicopter of either base, from where they wake', async () => {
  const { fortAt, yard } = await import('../shared/fort.js'), raw = readFileSync(new URL('./maps/valley.g3map', import.meta.url)), map = decodeMap(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), g = new Game({ hash: 'x', map }, { battle: 32, luck: dice() }), { crews } = g.battle.bots.motor;
  for (const c of map.cars) if (c.kind) { crews.yards.to(map, c); while (crews.yards.jobs.length) crews.yards.update(); const w = crews.yards.to(map, c), b = g.battle.bases.find((q) => Math.hypot(q.x - c.x, q.z - c.z) < 130), Y = yard(fortAt(map, b)); for (const q of [...Y.wakes, ...Y.drops]) assert.ok(crews.yards.left(w, q.x, q.z) < 170, `kind ${c.kind} from ${q.x} ${q.z}: ${crews.yards.left(w, q.x, q.z)}`); }
});
test('close to a house it comes low enough for the ropes, lets everybody down and leaves', () => {
  const b = readFileSync(new URL('./maps/valley.g3map', import.meta.url)), map = decodeMap(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), g = new Game({ hash: 'x', map }, { battle: 2, luck: dice(5) }); g.battle.fill = () => {}; for (let k = 0; k < 10; k++) g.update(); const { crews } = g.battle.bots.motor; let tried = 0;
  for (const h of map.houses.list) {
    if (tried === 4) break; if (h.works || h.n < 2) continue; const x = h.x + h.w * 2 + 7, z = h.z; if (!crews.hangs(map, x, z) || crews.ground(map, x, z) < h.y + 1) continue; tried++; map.cars.length = 0; const c = aloft(map, newHeli(map, x, z, 0, LIFT), x, h.y + 32, z, 0); map.cars.push(c); g.garage.told(); c.home = { x: x + 150, z, yaw: 0 };
    const men = [0, 1, 2].map((k) => { const p = g.battle.bots.add(1); g.battle.bots.wake(p, null); Object.assign(p.s, { air: 0, hp: 100 }); c.seats[k ? CREW + k - 1 : 0] = p.id; Object.assign(p.s, { ride: 1, seat: k ? CREW + k - 1 : 0, weapon: 0, hold: !!k, ox: 0, oz: -k }); p.bot.free = true; return p; }); men[0].bot.in = { phase: 'go', drop: { x, z }, sure: true, from: g.tick };
    let n = 0; while (n++ < 60 * 20 && !(men[1].s.ride === 0 && men[2].s.ride === 0)) g.update(); assert.ok(n < 60 * 20, `at ${x} ${z}: nobody out, ${clear(map, c)} m up, ${men[0].bot.in?.phase}`); for (let k = 0; k < 120; k++) g.update(); assert.equal(men[0].bot.in?.phase, 'home'); for (const p of men) g.battle.bots.leave(p);
  }
  assert.ok(tried >= 2, `${tried} places`);
});
