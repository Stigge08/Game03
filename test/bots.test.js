import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blankMap, decodeMap } from '../shared/terrain.js';
import { CELL_TREES } from './trees-at.js';
import { newCar } from '../shared/car.js';
import { BTN, knock, outfit } from '../shared/sim.js';
import { CLASSES } from '../shared/classes.js';
import { BOOM } from '../shared/blast.js';
import { Game } from '../server/game.js';

const dice = (n = 11) => () => { n = (n * 1103515245 + 12345) & 0x7fffffff; return n / 0x7fffffff; };
// flat land, five flags far away, nobody but those put there. cars: [x, z, yaw]; trees: [x, z, kind]
function field({ cars = [], trees = [], seed = 11 } = {}) {
  const map = blankMap(1024); map.meta.course = null; map.meta.spawn = { x: 0, z: 0 }; const flag = (x, z) => ({ x, z }); map.meta.battle = { bases: [{ x: -300, z: 0 }, { x: 300, z: 0 }], flags: [flag(0, 300), flag(60, 300), flag(-60, 300), flag(120, 300), flag(-120, 300)] }; map.trees = CELL_TREES(map, trees);
  const g = new Game({ hash: 'x', map }, { cars: false, battle: 2, luck: dice(seed) }); map.cars = cars.map(([x, z, yaw = 0]) => newCar(map, x, z, yaw)); g.garage.told(); g.battle.fill = () => {}; g.battle.open();
  const put = (p, team, x, z, yaw = 0) => { p.team = p.s.team = team; g.battle.clean(p); if (!p.bot) g.spawn(p, null); else g.battle.bots.wake(p, null); Object.assign(p.s, { x, z, y: 0, yaw }); if (p.bot) p.bot.yaw = yaw; p.safeTill = 0; return p; };
  return { g, map, person: (team, x, z, yaw) => put(g.add('Ada', null), team, x, z, yaw), bot: (team, x, z, yaw) => put(g.battle.bots.add(team), team, x, z, yaw), run: (s, each) => { for (let i = 0; i < s * 60; i++) { g.update(); each?.(i); } } };
}
const sit = (map, p, car, seat = 0) => { map.cars[car].seats[seat] = p.id; p.s.ride = car + 1; p.s.seat = seat; };
const still = (p, x = p.s.x, z = p.s.z) => { p.s.x = x; p.s.z = z; };

test('one spruce with branches to the ground hides someone, a bare trunk to the side of the line does not', () => {
  const sees = (trees) => { const { bot, g } = field({ trees }), a = bot(1, 0, 0, 0), e = bot(2, 0, 35); let n = 0; for (let k = 0; k < 40; k++) { g.battle.bots.see(a, 1000 + k * 10); if (a.bot.foe === e) n++; } return n; };
  assert.ok(sees([]) > 30, 'in the open'); assert.equal(sees([[0.5, 18, 0]]), 0, 'behind one tree'); assert.equal(sees([[0.7, 18, 1]]), 0); assert.ok(sees([[0.9, 18, 2]]) > 30, 'past a bare trunk'); assert.ok(sees([[4, 18, 0]]) > 30, 'beside a tree');
});
test('someone far off, low and still takes longer to make out than one who runs close by', () => {
  const wait = (d, set) => { const { bot, g } = field(), a = bot(1, 0, 0, 0), e = bot(2, 0, d); Object.assign(e.s, set); let k = 0; for (; k < 60; k++) { g.battle.bots.see(a, 1000 + k * 10); if (a.bot.foe === e) break; } return k; };
  assert.ok(wait(45, { crouch: true }) > wait(20, { vx: 4 }) + 1);
});
test('far off they leave people alone until they are shot at; then they answer or hide', () => {
  const { g, bot, person, run } = field(), a = bot(1, 0, 0, 0), e = person(2, 0, 82); a.bot.range = 60; let shots = 0; const shoot = g.combat.shoot.bind(g.combat); g.combat.shoot = (p, b, k) => { if (p === a) shots++; return shoot(p, b, k); };
  run(6, () => { still(a, 0, 0); still(e, 0, 82); }); assert.equal(shots, 0, 'left alone'); g.combat.harm(a, e, 5, 0); assert.ok(g.tick); run(6, (i) => { still(a, 0, 0); still(e, 0, 82); if (i % 100 === 0 && a.s.hp > 20) g.combat.harm(a, e, 1, 0); }); assert.ok(shots > 0, 'shoots back');
});
test('shot at, it runs for what hides it from there', () => {
  const trees = [[6, 2, 0], [-6, -3, 0], [5, -6, 0], [-5, 5, 0]]; let hid = 0; for (let seed = 1; seed <= 8; seed++) { const { g, bot, person, run } = field({ trees, seed }), a = bot(1, 0, 0, 0), e = person(2, 0, 60); a.bot.bold = 0.2; g.combat.harm(a, e, 10, 0); let got = false; run(4, () => { still(e, 0, 60); if (a.bot.cover) got = true; }); if (got) hid++; } assert.ok(hid >= 6, `${hid} of 8`);
});
test('bullets that pass close by are noticed', () => {
  const { g, bot, person, run } = field(), a = bot(1, 0, 0, 3.1), e = person(2, 0, 50); run(0.5, () => still(a, 0, 0)); g.combat.bullets.push({ by: e, x: 1, y: 1.4, z: 6, vx: 0, vy: 0, vz: -820, gun: 1, back: 0, gone: 44, t: 0 }); g.battle.bots.whiz(g.tick); g.combat.bullets[0].z = -5; g.battle.bots.whiz(g.tick); assert.ok(a.bot.under > g.tick); assert.ok(a.bot.seen?.rough);
});
test('a car draws one rocket at a time, with a long pause, not one from everybody', () => {
  const { g, map, bot, person, run } = field({ cars: [[0, 40, 1.57]] }), p = person(2, 0, 40), all = [-9, -3, 3, 9].map((x) => bot(1, x, 0, 0)); sit(map, p, 0); let n = 0, first = 0; const at = []; const shoot = g.combat.shoot.bind(g.combat); g.combat.shoot = (q, b, k) => { if (q.s.weapon === 3 && q.s.kit === 2) { n++; at.push(g.tick); first ||= g.tick; } return shoot(q, b, k); };
  run(40, () => { p.s.hp = 100; map.cars[0].hp = 100; all.forEach((q, i) => still(q, -9 + i * 6, 0)); }); assert.ok(n >= 1 && n <= 4, `${n} rockets in 40 s`); for (let k = 1; k < at.length; k++) assert.ok(at[k] - at[k - 1] > 6 * 60, `${at}`);
});
test('friends get into a person’s car, and the horn calls them from further off', () => {
  const ride = (d, horn) => { const { map, bot, person, run } = field({ cars: [[0, 0, 0]] }), p = person(1, 0, 0), all = [0, 1, 2].map((k) => bot(1, d, k * 3 - 3, 0)); sit(map, p, 0); run(12, () => { map.cars[0].horn = horn; }); return all.filter((q) => q.s.ride === 1 && q.s.seat).length; };
  assert.equal(ride(15, false), 3); assert.equal(ride(42, true), 3); assert.equal(ride(42, false), 0);
});
test('the enemy’s car is not got into, and people have the first right to an empty one', () => {
  const { map, bot, person, run } = field({ cars: [[0, 0, 0]] }), p = person(2, 0, 0), q = bot(1, 12, 0); sit(map, p, 0); q.bot.range = 0; run(6, () => { p.s.hp = q.s.hp = 100; }); assert.equal(q.s.ride, 0);
  const f = field({ cars: [[0, 0, 0]] }), h = f.person(1, 6, 0), b = f.bot(1, 12, 0); f.run(4, () => still(h, 6, 0)); assert.equal(b.s.ride, 0);
});
test('a bot drives to the flag, stops short of it and gets out there', () => {
  const { map, bot, run, g } = field({ cars: [[0, 0, 2.5]] }), a = bot(1, 6, 0), b = bot(1, 9, 3); let most = 0; run(75, () => { most = Math.max(most, map.cars[0].seats.filter(Boolean).length); }); const c = map.cars[0]; assert.equal(most, 2, 'together'); assert.ok(c.z > 230, `the car stands at ${c.x} ${c.z}`); assert.ok(!a.s.ride && !b.s.ride, 'both out'); assert.ok(g.battle.flags.some((f) => f.owner === 1), 'and took a flag');
});
test('a person is helped up before a bot that lies closer', () => {
  const { g, map, bot, person, run } = field(), a = bot(1, 0, 0), near = bot(1, 6, 0), far = person(1, 0, -28); for (const q of [near, far]) { knock(map, q.s); q.blood = 100; q.downAt = g.tick; } let first = null; run(14, () => { if (!first && far.s.hp > 0) first = 'person'; if (!first && near.s.hp > 0) first = 'bot'; }); assert.equal(first, 'person'); assert.ok(a.s.hp > 0);
});
test('bots reckon with how long it takes: the medic goes, or takes over; nobody sets out too late; hit half way he lets go, a medic doesn’t', () => {
  const lie = (g, map, q, blood = 100) => { knock(map, q.s); q.blood = blood; q.downAt = g.tick; };
  { const { g, map, bot, person, run } = field(), a = bot(1, 0, 0), m = bot(1, 0, 9), q = person(1, 0, -14); a.s.kit = a.kit = 0; m.s.kit = m.kit = 1; lie(g, map, q); let who = null; run(9, () => { if (!who && q.s.hp > 0) who = q; }); assert.ok(who, 'up within 9 s'); assert.ok(m.whom === q, 'by the medic'); }
  { const { g, map, bot, person, run } = field(), a = bot(1, 0, 0), q = person(1, 0, -45); a.s.kit = a.kit = 0; lie(g, map, q, 20); run(0.4); assert.equal(a.bot.aid, null, '45 m, and five seconds left'); }
  for (const kit of [0, 1]) { const { g, map, bot, person, run } = field(), a = bot(1, 0, 0), foe = bot(2, 0, 90), q = person(1, 1.4, 1); g.players.get(foe.id).bot.skill = 0; a.s.kit = a.kit = kit; lie(g, map, q); run(1.5); assert.ok(a.s.aid, 'at it'); a.safeTill = 0; g.combat.harm(a, foe, 5, 0); foe.s.x = 400; run(0.5); assert.equal(!!a.s.aid, kit === 1, `class ${kit}`); }
});
test('on the real map each side has a car at its base, from which a flag can be driven to', () => {
  const raw = readFileSync(new URL('../maps/official/valley.g3map', import.meta.url)), map = decodeMap(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), g = new Game({ hash: 'x', map }, { battle: 2, luck: dice() }), M = g.battle.bots.motor;
  const check = () => g.battle.bases.forEach((q, i) => { const c = map.cars[2 + i]; assert.ok(Math.hypot(c.x - q.x, c.z - q.z) < 60, `${c.x} ${c.z}`); assert.ok(M.ways.some((w, k) => M.left(k, c.x, c.z) < 600)); }); check(); g.battle.again(); check();
});

// ---- the class tools (shared/packs.js) and the glint of a scope (shared/glint.js) ----
const as = (p, kit) => { p.kit = kit; outfit(p.s, kit); return p; };
test('a medic and a Support put their packs down for whoever needs them, and the one who needs it goes there', () => {
  for (const kit of [1, 2]) { const { g, bot, run } = field(), helper = as(bot(1, 0, 0), kit), mate = as(bot(1, 4, 0), 0); if (kit === 1) mate.s.hp = 30; else Object.assign(mate.s, { spare: 0, spare2: 0, spare3: 0, nades: 0 }); mate.hurtAt = kit === 1 ? 0 : -1e9; let laid = 0; run(12, () => { if (kit === 1 && !laid) mate.s.hp = 30; laid = Math.max(laid, g.packs.list.length); still(helper, 0, 0); if (!laid) still(mate, 4, 0); }); assert.ok(laid, CLASSES[kit].name); assert.equal(helper.s.weapon, 1); if (kit === 1) assert.ok(mate.s.hp > 60, `${mate.s.hp}`); else assert.ok(mate.s.spare > 100, `${mate.s.spare}`); }
});
test('a bot lobs a grenade at someone who went behind something, and hits near him', () => {
  const { g, bot, person, run } = field(), p = person(2, 0, 55), q = as(bot(1, 0, 0), 0), at = []; const blast = g.combat.blast; g.combat.blast = function (...a) { if (a[0] === BOOM.launched) at.push([a[1], a[3]]); return blast.apply(this, a); }; q.bot.shell = { x: 0, y: 0.3, z: 55, till: g.tick + 420, had: q.s.mag3 + q.s.spare3 }; run(8, () => { p.s.hp = 100; still(q, 0, 0); still(p, 0, 55); }); assert.ok(at.length >= 1); assert.ok(Math.hypot(at[0][0], at[0][1] - 55) < 6, `${at[0]}`);
});
test('a bot notices a scope that points at him, far out of sight, and not one that points elsewhere', () => {
  for (const off of [0, 0.4]) { const { bot, person, run } = field(), p = as(person(2, 0, 260), 3), q = as(bot(1, 0, 0), 0); Object.assign(p.s, { weapon: 1, aim: true, up: 30, buttons: BTN.AIM, aimYaw: Math.PI + off, aimPitch: 0 }); let saw = false; run(10, () => { still(q, 0, 0); q.bot.yaw = 0; if (q.bot.seen?.who === p) saw = true; }); assert.equal(saw, off === 0); }
});

test('night sight loses a distant dark target but respects close range, flashlights and gunfire', () => {
  const {bot,person,g}=field(), guard=bot(1,0,0), target=person(2,0,50);
  const bots=g.battle.bots;
  guard.s.kit=0;
  guard.bot.yaw=0;
  bots.sight=69;
  bots.sunY=-.3;
  const sees=()=>{
    for(let i=0;i<12;i++) bots.see(guard,1000+i*10);
    return guard.bot.foe===target;
  };
  target.s.lightOff=true;
  assert.ok(!sees());
  target.s.lightOff=false;
  target.s.aimYaw=Math.PI;
  assert.ok(sees());
  target.s.lightBroken=true;
  assert.ok(!sees());
  target.fired=1100;
  assert.ok(sees());
  target.fired=0;
  target.s.z=25;
  assert.ok(sees());
  target.s.z=50;
  bots.sunY=.4;
  assert.ok(sees());
});
