// The guns of the military bases: whom they fire at, what destroys them, and a player at one
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../server/game.js';
import { decodeMap, heightAt } from '../shared/terrain.js';
import { fortsOf } from '../shared/fort.js';
import { AIR, ARMOUR, KINDS, gunBy, readGuns, tellGuns, writeGuns } from '../shared/emplacement.js';
import { BOOM } from '../shared/blast.js';
import { BTN, CMD, step } from '../shared/sim.js';
import { aloft, newHeli } from '../shared/heli.js';
import { newTank } from '../shared/tank.js';
import { newCar } from '../shared/car.js';
import { SMOKE } from '../shared/smoke.js';
import { EV, readEvent, readSelf, writeGlance, writeSelf, writeSmoke } from '../shared/protocol.js';
import { Reader, Writer } from '../fieldkit/wire/codec.js';

const load = () => decodeMap(new Uint8Array(readFileSync(new URL('../maps/official/valley.g3map', import.meta.url))));
const begun = () => { let n = 99; const luck = () => { n = (n * 16807) % 2147483647; return n / 2147483647; }, g = new Game({ hash: 'x', map: load() }, { battle: 32, luck }); for (let k = 0; k < 400; k++) g.update(); return g; };
const man = (g, team) => [...g.players.values()].find((p) => p.team === team && p.alive && !p.s.dead && p.s.hp > 0 && !p.s.ride);
// `up` m over the ground or a tank, `d` m out from the first base, with somebody of `team` in it, until it is lost or `secs` have gone
function under(g, { kind, d, up = 0, team, secs, aside = 0 }) {
  const { map } = g.current, f = fortsOf(map)[0], x = f.x + aside, z = f.z - d, p = man(g, team); map.cars.length = 0; const c = kind === AIR ? newHeli(map, x, z, 0, 1) : newTank(map, x, z, 0); if (up) aloft(map, c, x, heightAt(map, x, z) + up, z, 0); const { y } = c; map.cars.push(c); p.s.ride = 1; p.s.seat = 0;
  for (let t = 0; t < secs * 60; t++) { c.seats[0] = p.id; if (up) Object.assign(c, { x, y, z, vx: 0, vy: 0, vz: 0, down: 0 }); g.guns.update(); g.combat.update(); g.tick++; if (c.hp <= 0 || c.doom) return t / 60; } return null;
}
test('eight guns for each base, four of either kind, each on its base’s side; and told as they are', () => {
  const g = begun(), { map } = g.current; assert.equal(map.guns.length, 16); for (const base of [0, 1]) for (const kind of [AIR, ARMOUR]) assert.equal(map.guns.filter((q) => q.base === base && q.kind === kind).length, 4); assert.notEqual(map.guns[0].team, map.guns[8].team); assert.ok(map.guns.every((q) => q.team === 1 || q.team === 2));
  map.guns[3].hp = 0; map.guns[5].who = 7; const w = new Writer(256); writeGuns(w, map.guns); const far = load(); tellGuns(far, readGuns(new Reader(w.bytes()))); assert.equal(far.guns[3].hp, 0); assert.equal(far.guns[5].who, 7); assert.ok(Math.abs(far.guns[9].yaw - map.guns[9].yaw) < 0.001 || Math.abs(Math.abs(far.guns[9].yaw - map.guns[9].yaw) - Math.PI * 2) < 0.001);
});
test('helicopters low over a base are shot down, above 150 m they are safe, and our own are left alone', () => {
  const g = begun(), ours = g.current.map.guns[0].team; const t = under(g, { kind: AIR, d: 120, up: 60, team: 3 - ours, secs: 20 }); assert.ok(t > 3 && t < 14, `${t} s`); const h = begun(), us = h.current.map.guns[0].team;
  assert.equal(under(h, { kind: AIR, d: 100, up: 165, team: 3 - us, secs: 8 }), null); assert.equal(h.current.map.cars[0].hp, 100); assert.equal(under(h, { kind: AIR, d: 100, up: 60, team: us, secs: 8 }), null); assert.equal(h.current.map.cars[0].hp, 100);
});
test('a tank before the wall is stopped, one out of reach is not', () => {
  const g = begun(), foe = 3 - g.current.map.guns[0].team, t = under(g, { kind: ARMOUR, d: 100, team: foe, secs: 25 }); assert.ok(t > 2 && t < 12, `${t} s`); const h = begun(); under(h, { kind: ARMOUR, d: 185, team: 3 - h.current.map.guns[0].team, secs: 6 }); assert.equal(h.current.map.cars[0].hp, 100);
});
test('no gun reaches anybody at a flag by itself, a helicopter over it neither, with 25 m to spare', () => {
  const { map } = begun().current; for (const q of map.guns) for (const f of map.meta.battle.flags) { const d = Math.hypot(f.x - q.x, f.z - q.z); assert.ok(q.reach + 25 <= d + 1e-6, `gun at ${q.x | 0}, ${q.z | 0}: reaches ${q.reach}, flag ${d} m away`); assert.ok(q.reach > 60, `still of use: ${q.reach}`); }
  const g = begun(), q = g.current.map.guns.filter((o) => o.kind === AIR).reduce((a, b) => (Math.min(...map.meta.battle.flags.map((f) => Math.hypot(f.x - a.x, f.z - a.z))) < Math.min(...map.meta.battle.flags.map((f) => Math.hypot(f.x - b.x, f.z - b.z))) ? a : b)), foe = man(g, 3 - q.team);
  for (const f of map.meta.battle.flags) { const c = newHeli(g.current.map, f.x, f.z, 0, 1); aloft(g.current.map, c, f.x, heightAt(map, f.x, f.z) + 40, f.z, 0); c.down = 0; c.seats[0] = foe.id; for (const o of g.current.map.guns) assert.equal(g.guns.foe(o, c), 0); }
});
test('a rocket or a breach pack on its dome or tower ends a gun at once, for good, and it pays; shells and the helicopter’s rockets do not', () => {
  for (const [boom, ends] of [[BOOM.rocket, true], [BOOM.charge, true], [BOOM.shell, false], [BOOM.pod, false]]) {
    const g = begun(), { guns } = g.current.map; for (const kind of [AIR, ARMOUR]) { const q = guns.find((o) => o.kind === kind), by = man(g, 3 - q.team), was = by.score, s = Math.sin(q.face), c = Math.cos(q.face), d = kind === AIR ? 3.8 : 2.6; const hit = (who) => g.combat.blast(boom, q.cx + s * d, q.y0 + 1.6, q.cz + c * d, who); hit(man(g, q.team)); assert.equal(q.hp, KINDS[kind].hp, 'their own do nothing'); hit(by); assert.equal(q.hp <= 0, ends, `${boom} on kind ${kind}: ${q.hp}`); if (ends) assert.equal(by.score - was, 150); }
    if (ends) { for (let k = 0; k < 300; k++) g.update(); assert.ok(guns.some((o) => o.hp === 0)); }
  }
  const g = begun(), q = g.current.map.guns[0]; g.combat.blast(BOOM.rocket, q.cx + Math.sin(q.face) * 9, q.y0 + 1, q.cz + Math.cos(q.face) * 9, man(g, 3 - q.team)); assert.equal(q.hp, KINDS[q.kind].hp, 'beside it');
});
test('a player takes a gun, fires it, and leaves it; nobody takes the enemy’s, or one that is taken', () => {
  const g = begun(), { map } = g.current, n = map.guns.findIndex((o) => o.kind === ARMOUR) + 1, q = map.guns[n - 1], p = man(g, q.team), { s } = p; s.team = p.team; const at = (o) => Object.assign(o, { x: Math.fround(q.x - Math.sin(q.face) * 1.3), y: Math.fround(q.y0), z: Math.fround(q.z - Math.cos(q.face) * 1.3), act: 0, next: 0, grounded: true, crouch: false, prone: false, cool: 0 }); at(s); const inp = (o) => ({ seq: 5, mx: 0, mz: 0, yaw: q.face, pitch: 0, buttons: 0, cmd: 0, ...o });
  assert.equal(gunBy(map, s), n); step(map, s, inp({ cmd: CMD.USE })); assert.equal(s.man, n); const x = s.x; let shots = 0; for (let k = 0; k < 30; k++) step(map, s, inp({ mz: 1, yaw: q.face + 2, buttons: BTN.FIRE }), (b) => { shots++; assert.equal(b.gun, 17); assert.equal(b.base, n); }); assert.equal(shots, 1); assert.equal(s.x, x, 'he stays'); assert.ok(Math.abs(Math.atan2(Math.sin(s.aimYaw - q.face), Math.cos(s.aimYaw - q.face))) <= KINDS[1].arc + 1e-3, 'as far as it turns');
  const w = new Writer(512); writeSelf(w, p); assert.equal(readSelf(new Reader(w.bytes())).s.man, n); const o = man(g, 3 - q.team).s; o.team = 3 - q.team; at(o); assert.equal(gunBy(map, o), 0, 'not theirs'); const m = [...g.players.values()].find((v) => v.team === q.team && v !== p && v.alive).s; m.team = q.team; m.hp = 100; m.dead = false; m.ride = m.air = 0; at(m); assert.equal(gunBy(map, m), 0, 'taken');
  step(map, s, inp({ cmd: CMD.USE })); assert.equal(s.man, 0); assert.equal(gunBy(map, m), n); at(s); step(map, s, inp({ cmd: CMD.USE })); q.hp = 0; step(map, s, inp({})); assert.equal(s.man, 0, 'when it is gone he is free');
});
test('a tank’s smoke hides it from the guns until it thins, and comes again only after a while', () => {
  const g = begun(), { map } = g.current, q = map.guns.find((o) => o.kind === ARMOUR), foe = man(g, 3 - q.team); map.cars.length = 0; let c = null; for (let d = 60; d < 120 && !c; d += 5) { const o = newTank(map, q.x + Math.sin(q.face) * d, q.z + Math.cos(q.face) * d, q.face); map.cars.push(o); o.seats[0] = foe.id; if (g.guns.foe(q, o)) c = o; else map.cars.length = 0; }
  assert.ok(c, 'one is in sight'); assert.ok(g.screens.throw(c)); assert.ok(!g.screens.throw(c), 'not again at once'); assert.ok(g.guns.foe(q, c), 'not thick yet'); g.tick += 60; assert.equal(g.guns.foe(q, c), 0); g.tick += SMOKE.lasts; g.screens.update(); assert.ok(g.guns.foe(q, c)); g.tick += SMOKE.again; assert.ok(g.screens.throw(c));
});
test('what is told of smoke and of a shot that does nothing reads the same', () => { const w = new Writer(64); writeSmoke(w, 3, 10, 5, -20, 1.2); writeGlance(w, 1, 2, 3); const r = new Reader(w.bytes()), a = readEvent(r), b = readEvent(r); assert.equal(a.car, 3); assert.ok(Math.abs(a.yaw - 1.2) < 1e-3 && Math.abs(a.z + 20) < 0.05); assert.ok(Math.abs(b.y - 2) < 0.05); });
test('a rifle does nothing to a tank, and whoever fires is told so; it does to a helicopter', () => {
  const g = begun(), { map } = g.current; map.cars.length = 0; const f = fortsOf(map)[0], p = man(g, map.guns[0].team), told = []; p.bot = null; p.events = { push: () => { const w = new Writer(64); told.push(w); return w; } }; const fire = (c) => { map.cars.length = 0; map.cars.push(c); g.combat.bullets.push({ x: c.x, y: c.y + 0.2, z: c.z - 12, vx: 0, vy: 0, vz: 700, t: 0, gone: 0, gun: 1, met: null, by: p, back: 0 }); for (let k = 0; k < 6; k++) { g.combat.update(); g.tick++; } return told.splice(0).map((w) => readEvent(new Reader(w.bytes())).type); };
  const t = newTank(map, f.x, f.z - 80, 1); assert.deepEqual(fire(t), [EV.GLANCE]); assert.equal(t.hp, 100); assert.deepEqual(fire(newHeli(map, f.x, f.z - 80, 1, 1)), [EV.HIT]);
});
test('the guns against tanks take down enemy cars too, and leave empty ones and our own', () => {
  const run = (side) => { const g = begun(), { map } = g.current, f = fortsOf(map)[0], c = newCar(map, f.x, f.z - 90, 0), p = side && man(g, side === 'foe' ? 3 - map.guns[0].team : map.guns[0].team); map.cars.length = 0; map.cars.push(c); if (p) { p.s.ride = 1; p.s.seat = 0; } for (let t = 0; t < 8 * 60 && c.hp > 0; t++) { if (p) c.seats[0] = p.id; g.guns.update(); g.combat.update(); g.tick++; } return c.hp; };
  assert.equal(run('foe'), 0); assert.equal(run('ours'), 100); assert.equal(run(null), 100);
});
