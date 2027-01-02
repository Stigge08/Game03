// For testing (P): the match without bots, or with bots that stand still. What is put down for it still brings whom it needs
import { Reader, Writer } from '../fieldkit/wire/codec.js';
import { readEvent, readSelf, readPlayers, writePlayer, writeSelf } from '../shared/protocol.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankMap } from '../shared/terrain.js';
import { Game } from '../server/game.js';
import { Testing } from '../server/testing.js';
import { SAY, SQUAD } from '../shared/squad.js';
import { newCar, sit, speedOf } from '../shared/car.js';
import { BOOM } from '../shared/blast.js';

const field = () => {
  const map = blankMap(1024), flag = (x, z) => ({ x, z }); map.meta.course = null; map.meta.spawn = { x: 0, z: 0 }; map.meta.battle = { bases: [flag(-300, 0), flag(300, 0)], flags: [flag(0, 200), flag(0, 100), flag(0, 0), flag(0, -100), flag(0, -200)] };
  let a = 77; const luck = () => { a = (a * 16807) % 2147483647; return a / 2147483647; }, g = new Game({ hash: 'x', map }, { battle: 32, luck }), t = new Testing(g), run = (s) => { for (let i = 0; i < s * 60; i++) g.update(); }; run(1.1);
  const p = g.add('Ada', { send() {}, bufferedAmount: 0, open: true }); g.battle.enlist(p); g.spawn(p, null); p.token = 'ada'; const ask = (what, o) => t.ask({ token: 'ada', what, yaw: 0, pitch: 0, ...o }), bots = () => [...g.battle.bots.all()]; run(1.1); return { g, b: g.battle, p, run, ask, bots, map };
};
test('all bots away: none comes back by itself, the match stands still, and back means 32 again', () => {
  const { g, b, p, run, ask, bots } = field(); assert.equal(g.players.size, 32); b.flags[0].owner = b.flags[1].owner = 2; b.flags[0].hold = b.flags[1].hold = 100; const { tickets } = b, was = [...tickets];
  assert.ok(ask('away').ok); assert.equal(bots().length, 0); Object.assign(p.s, { x: 0, z: 200, hp: 100 }); run(20); assert.equal(g.players.size, 1); assert.deepEqual(b.tickets, was); assert.equal(b.flags[0].owner, 2); assert.equal(b.flags[0].hold, 100); assert.equal(b.winner, 0);
  assert.ok(ask('back').ok); run(1.1); assert.equal(g.players.size, 32); run(20); assert.ok(b.tickets[1] < was[1] || b.tickets[2] < was[2] || b.flags.some((f) => f.here), 'it goes on');
});
test('with the bots away a line brings only those it needs', () => {
  const { b, p, run, ask, bots } = field(); ask('away'); p.s.hp = 100;
  assert.ok(ask('enemy').ok); assert.equal(bots().length, 1); assert.notEqual(bots()[0].team, p.team); run(2); assert.equal(bots().length, 1);
  ask('away'); assert.equal(bots().length, 0); p.s.hp = 100; p.alive = true; assert.ok(ask('wounded').ok); assert.equal(bots().length, 1); assert.equal(bots()[0].s.hp, 0); assert.ok(b.squads.mates(p, bots()[0]));
  ask('away'); const r = ask('gather'); assert.ok(r.ok, r.said); assert.equal(bots().length, SQUAD - 1); assert.ok(bots().every((q) => b.squads.mates(p, q)));
  ask('away'); for (const what of ['onfoot', 'idea', 'follow', 'ferry']) { const o = ask(what); assert.ok(o.ok, `${what}: ${o.said}`); assert.equal(bots().length, 1, what); }
});
test('the lines for the helmet and the death camera bring theirs too', () => {
  for (let i = 0; i < 6; i++) { const { p, ask, bots } = field(); ask('away'); p.s.hp = 100; const r = ask('friend'); assert.ok(r.ok, r.said); assert.equal(bots().length, 1); assert.equal(bots()[0].team, p.team); }
  for (const what of ['foe', 'recon', 'shot', 'driver']) { const { p, ask, bots, run } = field(); ask('away'); p.s.hp = 100; const r = ask(what); assert.ok(r.ok, `${what}: ${r.said}`); assert.equal(bots().length, 1); assert.notEqual(bots()[0].team, p.team); clearInterval(p.spare); if (what !== 'shot') continue;
    assert.ok(p.s.hp <= 0); const m = ask('medic'); assert.ok(m.ok, m.said); assert.equal(bots().length, 2); run(12); assert.ok(p.s.hp > 0, 'helped up'); }
});
test('all bots freeze: none moves, turns or shoots, they can be shot and drop in again, and go on when let loose', () => {
  const { g, b, p, run, ask, bots, map } = field(); run(6); const driver = bots().find((q) => q.alive && !q.s.ride && !q.s.air && q.s.hp > 0), c = newCar(map, 40, 40, 0); map.cars.push(c); Object.assign(driver.s, { act: 0 }); sit(map, driver.s, { car: map.cars.length, seat: 0 }); c.vz = 12; c.still = 0;
  assert.ok(ask('freeze').ok); run(5); const at = bots().filter((q) => q.alive && !q.s.dead && !q.s.air).map((q) => ({ q, x: q.s.x, z: q.s.z, yaw: q.s.yaw })), was = [...b.tickets]; assert.ok(at.length > 25); assert.ok(Math.abs(speedOf(c)) < 0.3, `the car still does ${speedOf(c)}`); g.combat.bullets = [];
  const victim = at.find((o) => !o.q.s.ride && o.q !== driver).q; g.combat.harm(victim, p, 500, 0); run(10); assert.equal(g.combat.bullets.length, 0); assert.equal(g.combat.nades.length, 0); for (const o of at) if (o.q !== victim && o.q !== driver) { assert.ok(Math.hypot(o.q.s.x - o.x, o.q.s.z - o.z) < (map.cars[o.q.s.ride - 1]?.down === 0 ? 1 : 0.05), `${o.q.name} moved`); if (o.q.s.ride) assert.ok(Math.abs(speedOf(map.cars[o.q.s.ride - 1])) < 0.05, 'a helicopter brakes, and then hangs still'); assert.ok(Math.abs(o.q.s.yaw - o.yaw) < 0.02, `${o.q.name} turned`); }
  run(30); assert.ok(victim.alive && !victim.s.dead, 'dropped in again'); assert.deepEqual(b.tickets, was); assert.equal(g.players.size, 32); const X = victim.s.x; run(3); assert.ok(victim.s.air === 1 || Math.abs(victim.s.x - X) < 0.05);   // (he may have come back in the plane, which flies on)
  assert.ok(ask('freeze').ok); run(5); assert.ok(at.filter((o) => Math.hypot(o.q.s.x - o.x, o.q.s.z - o.z) > 1).length > 15, 'they go on');
});
test('frozen, the one asked for still acts', () => {
  const { p, run, ask, bots } = field(); run(3); ask('freeze'); run(2); p.s.hp = 100; assert.ok(ask('enemy').ok); const free = bots().filter((q) => q.bot.free); assert.equal(free.length, 1); assert.notEqual(free[0].team, p.team); assert.ok(ask('gather').ok); assert.equal(bots().filter((q) => q.bot.free).length, SQUAD);
});
test('frozen or absent bots spot nobody, and a shot is still heard', () => {
  const { g, p, run, ask, bots } = field(); run(3); const all = bots().filter((q) => q.team !== p.team && q.alive && !q.s.dead && !q.s.air); assert.ok(all.length); p.s.hp = 100; ask('freeze'); for (const q of all) q.bot.foe = p;
  p.spottedTill = 0; Object.assign(p.s, { x: 400, z: 400, air: 0 }); run(2); assert.equal(p.spotted, false, 'by the frozen'); ask('freeze'); ask('away'); run(5); assert.equal(p.spotted, false); assert.equal([...g.players.values()].filter((q) => q.spotted).length, 0);
  p.s.hp = 100; const r = ask('mini_behind'); assert.ok(r.ok, r.said); run(0.5); assert.equal(bots().length, 1); assert.equal(bots()[0].spotted, true, 'heard');
});

test('explosives range freezes four enemies, takes real damage and resets in place', () => {
  const { g, p, run, ask, bots, map } = field();
  ask('away');
  const n = map.cars.length;
  const a = ask('range');
  assert.ok(a.ok, a.said);
  run(1);
  const foes = bots(), spots = foes.map(q => [q.s.x, q.s.z]);
  assert.equal(foes.length, 4);
  assert.ok(foes.every(q => q.team !== p.team && !q.s.shots));
  assert.deepEqual(map.cars.slice(n).map(c => c.kind || 0), [2, 0, 1]);
  const s = foes[0].s;
  g.combat.blast(BOOM.grenade, s.x, s.y + 0.1, s.z, p);
  assert.deepEqual(foes.map(q => q.s.hp), [0, 0, 0, 100]);
  map.cars[n].hp = 10;
  p.s.nades = 0;
  assert.ok(ask('range').ok);
  run(2);
  assert.equal(map.cars.length, n + 3);
  assert.equal(map.cars[n].hp, 100);
  assert.ok(p.s.nades > 0);
  assert.deepEqual(bots().map(q => [q.s.x, q.s.z]), spots);
  assert.ok(bots().every(q => q.s.hp === 100 && !q.s.shots));
  assert.equal(map.houses.list.length, 1);
  assert.ok(ask('undo').ok);
  assert.equal(map.houses, null);
});

test('shooting range switches layouts and distances, patrols, and resets without losing the kit', () => {
  const { ask, run, map, bots, p } = field();
  ask('away');
  const n = map.cars.length;
  assert.equal(ask('range', { reset: true }).ok, false);
  assert.equal(ask('range', { target: 'invalid' }).ok, false);
  assert.equal(ask('range', { distance: 23 }).ok, false);
  for (const [target, distance, cars, men] of [['mix', 50, 3, 4], ['tank', 100, 1, 0], ['car', 10, 1, 0], ['heli', 25, 1, 0], ['house', 200, 0, 0], ['group', 25, 0, 3], ['soldier', 50, 0, 1]]) {
    const result = ask('range', { target, distance, moving: true });
    assert.ok(result.ok, result.said);
    assert.equal(map.cars.length, n + cars);
    assert.equal(bots().length, men);
    const q = bots()[0]?.s || map.cars[n] || map.houses.list.at(-1);
    const depth = (q.x - p.s.x) * Math.sin(result.yaw) + (q.z - p.s.z) * Math.cos(result.yaw);
    assert.ok(Math.abs(depth - distance) < 0.1, target);
  }
  const s = bots()[0].s, origin = s.x;
  run(1); assert.ok(s.x > origin + 1);
  const positions = Array.from({ length: 16 }, () => { run(0.5); return s.x - origin; });
  assert.ok(Math.min(...positions) < -1, positions.join(', '));
  assert.equal(s.shots, 0);
  ask('class_3');
  assert.ok(ask('range', { reset: true }).ok);
  assert.equal(p.s.kit, 3);
  assert.equal(s.x, origin);
  assert.ok(ask('range', { target: 'soldier', distance: 50, moving: false }).ok);
  run(1); assert.equal(s.x, origin);
  assert.ok(ask('undo').ok);
  assert.equal(bots().length, 0);
});

function callField(team = 1) {
  const f = field(), { ask, b, p } = f;
  ask('away');
  const q = b.bots.add(team === 1 ? p.team : 3 - p.team);
  q.bot.called = true;
  q.bot.calm = Infinity;
  for (const [o, z] of [[p, 0], [q, 14]]) Object.assign(o.s, { x: 0, z, y: 0, hp: 100, dead: false, act: 0, air: 0, aimYaw: 0, aimPitch: 0, wait: 0 });
  return { ...f, q };
}
for (const kit of [1, 2]) test('field call brings a real pack from kit ' + kit, () => {
  const { p, q, b, run } = callField();
  q.kit = q.s.kit = kit;
  q.s.packs = 2;
  p.s.hp = 30;
  p.s.spare = 0;
  b.squads.say(p, SAY.CONTEXT);
  assert.equal(q.bot.request?.caller.id, p.id);
  run(7);
  assert.ok(kit === 1 ? p.s.hp > 30 : p.s.spare > 0);
  assert.equal(q.bot.request, null);
});
test('field call makes a driver brake until boarding', () => {
  const { p, q, b, run, map } = callField();
  const c = newCar(map, 0, 15, 0);
  map.cars.push(c);
  sit(map, q.s, { car: map.cars.length, seat: 0 });
  c.vz = 10;
  q.bot.calm = 0;
  b.squads.say(p, SAY.CONTEXT);
  assert.equal(q.bot.request?.ride, q.s.ride);
  run(3);
  assert.ok(Math.abs(speedOf(c)) < 1);
  sit(map, p.s, { car: q.s.ride, seat: 1 });
  run(0.1);
  assert.equal(q.bot.request, null);
});
test('field call rejects enemies, binoculars spot them immediately', () => {
  const { p, q, b, g } = callField(2);
  q.s.kit = 1;
  b.squads.say(p, SAY.CONTEXT);
  assert.ok(!q.bot.request);
  Object.assign(p.s, { kit: 3, weapon: 5, aim: true });
  b.squads.say(p, SAY.SPOT);
  assert.ok(q.spottedTill > g.tick);
});
test('field call to another human identifies both people across squads', () => {
  const { p, q, b } = callField();
  q.bot = null;
  q.s.kit = 2;
  q.squad = p.squad + 1;
  const w = new Writer(8);
  q.events.push = () => w;
  b.squads.say(p, SAY.CONTEXT);
  const event = readEvent(new Reader(w.bytes()));
  assert.deepEqual([event.kind, event.by, event.n], [SAY.AMMO, p.id, q.id]);
});
test('field call flashlight override reaches both snapshots without changing the weapon', () => {
  const { p, b } = callField();
  p.s.weapon = 5;
  b.squads.say(p, SAY.LIGHT);
  const self = new Writer(400), others = new Writer(200).u8(1);
  writeSelf(self, p);
  writePlayer(others, p);
  for (const s of [readSelf(new Reader(self.bytes())).s, readPlayers(new Reader(others.bytes())).get(p.id)]) {
    assert.equal(s.lightOff, true);
    assert.equal(s.weapon, 5);
  }
});
test('field call testing shortcuts wait for the player', () => {
  for (const what of ['request_medic', 'request_ammo']) {
    const { ask, b, run, p } = field();
    ask('away');
    Object.assign(p.s, { x: 0, y: 0, z: 0, aimYaw: 0, aimPitch: 0 });
    assert.ok(ask(what).ok);
    run(1);
    const target = b.squads.requestTarget(p);
    assert.equal(target?.kind, what === 'request_medic' ? SAY.MEDIC : SAY.AMMO);
    assert.ok(!target.q.bot.request);
    b.squads.say(p, SAY.CONTEXT);
    run(7);
    assert.ok(what === 'request_medic' ? p.s.hp > 30 : p.s.spare > 0);
  }
});

test('both take-the-wheel shortcuts provide the requested friendly crew in solo testing', async () => {
  const {p,ask,map,run}=field();
  ask('away');
  Object.assign(p.s,{x:0,z:0,hp:100});
  for (const [what,yaw,count] of [['yieldDriver',0,1],['yieldFull',Math.PI,5]]) {
    assert.ok((await ask(what,{yaw})).ok);
    run(.3);
    const car=map.cars.at(-1);
    assert.equal(car.seats.filter(Boolean).length,count);
    assert.ok(map.isBot(car.seats[0]));
  }
});

test('lights out reaches human squadmates but only squad bots automatically follow the caller', () => {
  const {p,q,b,g}=callField(), squads=b.squads;
  q.squad=p.squad;
  const other=b.bots.add(p.team), enemy=b.bots.add(3-p.team), mate=b.bots.add(p.team);
  other.squad=p.squad+1;
  enemy.squad=mate.squad=p.squad;
  mate.bot=null;
  const w=new Writer(64);
  mate.events.push=()=>w;
  squads.say(p,SAY.LIGHT);
  const event=readEvent(new Reader(w.bytes()));
  assert.deepEqual([event.kind,event.by],[SAY.OFF,p.id]);
  assert.ok(!q.s.lightOff);
  g.tick+=100;
  squads.syncStealth();
  assert.deepEqual([q,other,enemy,mate].map(o=>o.s.lightOff),[true,false,false,false]);
  q.s.lightOff=false;
  squads.update(++g.tick);
  assert.ok(q.s.lightOff,'still dark after a bot respawns');
  g.tick+=7;
  squads.say(p,SAY.LIGHT);
  assert.ok(q.s.lightOff);
  g.tick+=100;
  squads.syncStealth();
  assert.ok(!q.s.lightOff);
  squads.say(p,SAY.LIGHT);
  g.tick+=100;
  squads.syncStealth();
  assert.ok(q.s.lightOff);
  p.s.dead=true;
  squads.syncStealth();
  g.tick+=100;
  squads.syncStealth();
  assert.ok(!q.s.lightOff);
});

test('squad stealth survives another caller switching on and ends when the last caller leaves', () => {
  const {p,q,b,g}=callField(), mate=b.bots.add(p.team);
  mate.bot=null;
  q.squad=mate.squad=p.squad;
  b.squads.say(p,SAY.LIGHT);
  b.squads.say(mate,SAY.LIGHT);
  g.tick+=100;
  b.squads.say(p,SAY.LIGHT);
  assert.ok(q.s.lightOff);
  g.players.delete(mate.id);
  b.squads.syncStealth();
  g.tick+=100;
  b.squads.syncStealth();
  assert.ok(!q.s.lightOff);
});

test('three squad bots stagger flashlight changes in both directions and cancel a quick reversal', () => {
  const {p,q,b,g}=callField(), crew=[q,b.bots.add(p.team),b.bots.add(p.team)];
  for (const bot of crew) bot.squad=p.squad;
  const observe=()=>{
    const changes=[];
    let count=crew.filter(o=>o.s.lightOff).length;
    for(let i=1;i<=100;i++){
      g.tick++;
      b.squads.syncStealth();
      const next=crew.filter(o=>o.s.lightOff).length;
      if(next!==count) changes.push([i,next]);
      count=next;
    }
    return changes;
  };
  b.squads.say(p,SAY.LIGHT);
  g.tick+=7;
  b.squads.say(p,SAY.LIGHT);
  assert.deepEqual(observe(),[]);
  for (const counts of [[1,2,3],[2,1,0]]) {
    b.squads.say(p,SAY.LIGHT);
    const changes=observe();
    assert.deepEqual(changes.map(c=>c[1]),counts);
    assert.ok(changes[0][0]>=20 && changes[2][0]<=80);
    assert.ok(changes.slice(1).every(([t],i)=>t-changes[i][0]>=12));
  }
});

test('bots go down the ropes of a helicopter that hovers low, and all reach the ground unhurt', () => {
  const { p, ask, bots, run, map } = field(); ask('away'); Object.assign(p.s, { x: 0, z: 0, hp: 100 }); const r = ask('r_bots'); assert.ok(r.ok, r.said); const c = map.cars.at(-1), men = bots().filter((q) => q.s.ride); assert.ok(men.length >= 4, `${men.length}`);
  let most = 0; for (let k = 0; k < 40; k++) { run(0.5); most = Math.max(most, men.filter((q) => q.s.hang > 0).length); } assert.ok(most >= 2, `${most} at once`); assert.ok(men.every((q) => !q.s.ride && q.s.hp === 100), men.map((q) => [q.s.ride, q.s.hang.toFixed(1), q.s.hp, q.s.ox.toFixed(1), q.s.oz.toFixed(1)].join()).join(' ')); assert.ok(!c.hung);
});
test('the line for a pilot who flies off: up with whoever hangs there, and down again', () => {
  const { p, ask, run, map } = field(); ask('away'); Object.assign(p.s, { x: 0, z: 0, hp: 100 }); assert.ok(ask('r_flee').ok); const c = map.cars.at(-1), y = c.y; run(3); assert.ok(Math.abs(c.y - y) < 1, 'waits for him');
  p.s.hang = 21.8; p.s.ox = 1.8; p.s.oz = 1.85; run(30); assert.ok(c.y - y > 60, `${c.y - y}`); assert.ok(p.s.ride && p.s.hang > 20); run(45); assert.ok(c.y - y < 5 || !p.s.ride, `${c.y - y}`);
});

test('a new test ends the one before it: its vehicles and soldiers go, he stands on the ground whole; what follows on it or adds to a scene ends nothing', async () => {
  const { g, map, p, ask, bots, run } = field(); ask('away'); run(1); const n = map.cars.length; let a = await ask('car'); assert.ok(a.ok, a.said); a = await ask('car', { yaw: 1.5 }); assert.ok(a.ok, a.said); assert.equal(map.cars.length, n + 2, 'single things add up');
  a = await ask('h_fly'); assert.ok(a.ok, a.said); assert.equal(map.cars.length, n + 1, 'only the helicopter'); assert.equal(p.s.ride, n + 1); p.s.hp = 40;
  a = await ask('h_hurt'); assert.ok(a.ok, a.said); assert.equal(map.cars[n].hp, 28, 'this one follows on it'); a = await ask('h_side'); assert.ok(a.ok, a.said); assert.equal(p.s.ride, n + 1, 'and so does a rocket into its side');
  a = await ask('foe'); assert.ok(a.ok, a.said); assert.equal(map.cars.length, n, 'it is gone'); assert.ok(!p.s.ride && p.s.hp === 100 && p.s.grounded, 'on his feet'); assert.equal(bots().length, 1);
  const was = bots()[0]; a = await ask('foe'); assert.ok(a.ok, a.said); assert.equal(bots().length, 1); assert.notEqual(bots()[0], was, 'a new enemy, not two'); g.players.get(p.id).s.hp = 0; a = await ask('enemy'); assert.ok(a.ok, a.said); assert.equal(p.s.hp, 100, 'shot down he can begin again');
});
test('the lines for bots against vehicles put him in the vehicle and them ahead of it, and they do shoot', async () => {
  const { g, map, p, ask, bots, run } = field(); ask('away'); run(1); for (const [id, kind, n] of [['bv_tank', 2, 3], ['bv_car', 0, 3], ['bv_heli', 1, 3], ['bv_pack', 2, 1]]) { Object.assign(p.s, { hp: 100 }); const a = await ask(id); assert.ok(a.ok, `${id}: ${a.said}`); const c = map.cars[p.s.ride - 1]; assert.equal(c?.kind || 0, kind, id); assert.equal(bots().length, n, id); let did = false; for (let k = 0; k < 60 && !did; k++) { run(0.5); did = bots().some((q) => q.bot.hunt || q.bot.creep); } assert.ok(did, `${id}: nobody does anything`); }
});

test('Last Resort preview places the tester at center without firing a live strike', async () => {
  const { p, b, ask, map } = field();
  const cars = map.cars.map(c => c.hp), push = b.push;
  const result = await ask('lastResort');
  assert.equal(result.previewStrike, true);
  assert.equal(p.s.x, 0);
  assert.equal(p.s.z, 0);
  assert.ok(Number.isFinite(result.yaw) && Number.isFinite(result.pitch));
  assert.equal(b.push, push);
  assert.ok(!b.push?.resort);
  assert.deepEqual(map.cars.map(c => c.hp), cars);
});
