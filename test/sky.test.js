import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankMap, heightAt } from '../shared/terrain.js';
import { BTN, CMD, TICK_RATE, newSoldier, step } from '../shared/sim.js';
import { AIR, above, board } from '../shared/sky.js';
import { CABIN, SHOVE, planeAt } from '../shared/plane.js';
import { CALLS, LOWERED, RECON, flareAt } from '../shared/strike.js';
import { EV, readEvent, readPlace, readPlayers, readSelf, writeFlare, writePlace, writePlayer, writeSelf, writeShell } from '../shared/protocol.js';
import { Reader, Writer } from '../fieldkit/wire/codec.js';
import { Game } from '../server/game.js';

const dice = (n = 11) => () => { n = (n * 1103515245 + 12345) & 0x7fffffff; return n / 0x7fffffff; };
const flat = () => { const m = blankMap(1024); m.meta.course = null; m.meta.spawn = { x: 0, z: 0 }; return m; };
const none = (o = {}) => ({ mx: 0, mz: 0, yaw: 0, pitch: 0, buttons: 0, cmd: 0, ...o });
const aboard = (map, tick) => { const s = Object.assign(newSoldier(), { id: 3, team: 1 }); board(map, s, tick); return s; };
const until = (map, s, tick, stop, input = () => none()) => { for (let n = 0; n < 60 * 120 && !stop(); n++) { tick++; step(map, s, { ...input(tick), at: tick }); } return tick; };

test('the plane never jumps, and is over the map more than half of the time', () => {
  let o = null, over = 0, n = 0; for (let t = 0; t < 60 * 900; t++) { const p = planeAt(t, 512); if (o) assert.ok(Math.hypot(p.x - o.x, p.z - o.z) < 1, `${t}`); if (Math.max(Math.abs(p.x), Math.abs(p.z)) < 512) over++; if (p.green) assert.ok(Math.max(Math.abs(p.x), Math.abs(p.z)) < 500); o = p; n++; } assert.ok(over / n > 0.5, `${over / n}`);
});
test('nobody gets out before the green light; then one runs for the ramp, falls, and lands with the parachute', () => {
  const m = flat(), s = aboard(m, 0); let t = until(m, s, 0, () => planeAt(s.t = (s.t || 0) + 1, 512).green, () => none({ yaw: planeAt(0, 512).yaw + Math.PI, mz: 1, buttons: BTN.JUMP })); assert.equal(s.air, AIR.RIDE); assert.ok(s.oz > CABIN.edge);
  t = until(m, s, t, () => s.air === AIR.FALL, () => none({ cmd: CMD.USE })); assert.ok(planeAt(t, 512).left > 5, 'out in time'); let fast = 0; t = until(m, s, t, () => { fast = Math.max(fast, -s.vy); return s.air === AIR.CHUTE; }); assert.ok(fast > 40 && fast < 50, `${fast}`); assert.ok(above(m, s) > 58 && above(m, s) < 61, `opened by itself at ${above(m, s)} m`);
  until(m, s, t, () => { fast = -s.vy; return !s.air; }); assert.ok(s.grounded && s.hp === 100 && s.y === heightAt(m, s.x, s.z));
});
test('whoever stays gets a shove, runs out over the ramp, and is gone by the end of the pass; whoever boards late has until the next', () => {
  const m = flat(), s = aboard(m, 0), t = until(m, s, 0, () => s.air === AIR.FALL); assert.ok(planeAt(t, 512).left < SHOVE - 0.5 && planeAt(t, 512).left > -0.1, `${planeAt(t, 512).left}`); assert.ok(Math.max(Math.abs(s.x), Math.abs(s.z)) < 500);
  const q = aboard(m, t - 60); until(m, q, t - 60, () => q.air === AIR.FALL); assert.ok(q.leg === 1); const old = aboard(m, 0); step(m, old, none({ at: 60 * 50 })); assert.equal(old.air, AIR.FALL, 'long gone');
});
test('a jumper steers, dives faster, and brakes', () => {
  const m = flat(), run = (input) => { const s = aboard(m, 0); s.air = AIR.FALL; Object.assign(s, { x: 0, z: 0, y: 440, vx: 0, vz: 0, up: 0 }); for (let i = 0; i < 300; i++) step(m, s, none(input)); return s; };
  assert.ok(run({ mz: 1, pitch: -1.2 }).y < run({}).y - 6); assert.ok(run({ mz: 1, yaw: 0 }).z > 40); assert.ok(run({ mx: 1, yaw: 0 }).x < -25, 'right is -x');
});
test('deep water: he lands in it and swims', () => {
  const m = flat(); for (let j = 0; j < m.n; j++) for (let i = 0; i < m.n; i++) { const x = i * 2 - m.half, z = j * 2 - m.half; if (Math.hypot(x, z) < 40) { m.h[j * m.n + i] = -6; m.w[j * m.n + i] = -0.3; } } const s = aboard(m, 0); s.air = AIR.CHUTE; Object.assign(s, { x: 5, z: 0, y: 12, vx: 0, vz: 0, up: 200, ox: 0, oz: 0 }); until(m, s, 0, () => !s.air); assert.ok(!s.air && s.swim === 1 && Math.hypot(s.x, s.z) < 34, `${s.swim} ${s.x} ${s.z}`);
});
test('binoculars: a spot is marked with a flare, and the shells come', () => {
  const m = flat(), g = new Game({ hash: 'x', map: m }, { cars: false, battle: 2, luck: dice() }), b = g.battle; b.fill = () => {}; const add = (team, x, z) => { const p = g.add(`p${team}`, null); p.team = p.s.team = team; p.kit = 3; g.spawn(p, null); Object.assign(p.s, { x, z, y: heightAt(m, x, z) }); p.safeTill = 0; p.bot = null; return p; }, a = add(1, 0, 0), c = add(2, 0, 90), s = a.s;
  const go = (o, n = 1) => { for (let i = 0; i < n; i++) { step(m, s, none({ yaw: 0, pitch: -0.018, ...o, cmd: i ? 0 : o.cmd || 0 }), (q) => g.combat.shoot(a, q, 0)); g.update(); } };
  go({ cmd: CMD.RECON }); assert.equal(s.weapon, RECON); go({ cmd: CMD.CALL + 1 }); assert.equal(s.call, 1); go({ buttons: BTN.AIM }, 20); assert.ok(s.aim); go({ buttons: BTN.AIM | BTN.FIRE }); assert.equal(s.flare, 1); assert.ok(s.wait > 0); assert.ok(Math.abs(s.ez - 88) < 12, `${s.ez}`);
  go({ buttons: BTN.AIM | BTN.FIRE }, LOWERED + 2); assert.equal(s.flare, 0); assert.equal(g.strikes.shells.length, CALLS[1].shells); go({}, 60 * 9); assert.equal(g.strikes.shells.length, 0); assert.ok(c.s.hp < 100); assert.equal(s.hp, 100); go({ buttons: BTN.AIM }, 20); go({ buttons: BTN.AIM | BTN.FIRE }); assert.equal(s.flare, 0, 'not again so soon');
});
test('over the wire', () => {
  const m = flat(), s = aboard(m, 0), p = { id: 3, s, alive: true, name: 'A', team: 1, lastSeq: 1 }; Object.assign(s, { call: 4, wait: 7200, flare: 12 }); const w = new Writer(400); writeSelf(w, p); const o = readSelf(new Reader(w.bytes())).s; for (const k of ['air', 'leg', 'call', 'flare', 'wait', 'seat', 'ox', 'oz']) assert.equal(o[k], s[k], k);
  const v = new Writer(200).u8(1); writePlayer(v, p); const q = readPlayers(new Reader(v.bytes())).get(3); assert.equal(q.air, 1); assert.equal(q.flare, 1); assert.ok(Math.abs(q.x - s.ox) < 0.02 && Math.abs(q.z - s.oz) < 0.02);
  assert.deepEqual(readPlace(new Reader(writePlace(new Writer(8), { plane: true }).bytes())), { plane: true }); const f = { call: 2, x: 1, y: 2, z: 3, tx: 40, ty: 5, tz: 60, lasts: 2 }, e = new Writer(40); writeFlare(e, 7, f); assert.equal(readEvent(new Reader(e.bytes())).tz, 60); const h = new Writer(40); writeShell(h, 3, 1, 2, 3, -1, 90); const k = readEvent(new Reader(h.bytes())); assert.equal(k.type, EV.SHELL); assert.equal(k.ticks, 90); assert.deepEqual(flareAt(f, 2).map(Math.round), [40, 5, 60]);
});
test('bots jump too, and reach the ground alive', () => {
  let landed = 0; const flew = new Set(); for (let seed = 5; seed < 8 && landed < 3; seed++) { const g = new Game({ hash: 'x', map: flat() }, { cars: false, battle: 16, luck: dice(seed) }); for (let i = 0; i < TICK_RATE * 240; i++) { const was = new Map([...g.players.values()].map((p) => [p, p.s.air])); g.update(); for (const p of g.players.values()) { if (p.s.air === AIR.CHUTE) flew.add(p); if (was.get(p) === AIR.CHUTE && !p.s.air && p.s.hp > 0) landed++; } } } assert.ok(landed > 2, `${flew.size} ${landed}`);
});
test('the testing list drops people and bots, and all land unhurt', () => {
  const m = flat(), s = aboard(m, 0); for (const [air, up] of [[AIR.FALL, 350], [AIR.CHUTE, 45]]) { Object.assign(s, { x: 0, z: 0, y: heightAt(m, 0, 0) + up, air, up: air === AIR.CHUTE ? 100 : 0, vx: 0, vz: 9, vy: air === AIR.CHUTE ? -5 : -20, hp: 100, ey: 0 }); until(m, s, 0, () => !s.air); assert.ok(s.grounded && s.hp === 100 && !s.fell); }
});
test('every outfit has a harness, with a place on the chest for its gun', async () => {
  const { readFileSync } = await import('node:fs'), kit = JSON.parse(readFileSync(new URL('../assets/equipment/parachute_generic/manifest.json', import.meta.url))), src = readFileSync(new URL('../public/js/render/outfits.js', import.meta.url), 'utf8'), { OUTFITS, ARMS } = await import('data:text/javascript,' + encodeURIComponent(src.replace(/^import .*$/gm, '')));
  for (const n of OUTFITS) { const w = kit.wearers[`character.${n}`]; assert.ok(w, n); for (const g of ARMS) assert.ok(w.chest.places[`weapon.${g}`], `${n} ${g}`); }
});
