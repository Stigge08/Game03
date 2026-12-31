// Swimming: in, under, up, out; breath, dying, the wire, and bots that cross water
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BTN, CMD, groundAt, newSoldier, perish, step } from '../shared/sim.js';
import { blankMap, decodeMap, heightAt, waterAt } from '../shared/terrain.js';
import { Game } from '../server/game.js';
import { Nav } from '../server/nav.js';
import * as W from '../shared/swim.js';
import { Reader, Writer } from '../fieldkit/wire/codec.js';
import { readPlayers, readSelf, writePlayer, writeSelf } from '../shared/protocol.js';

const manifest = JSON.parse(readFileSync(new URL('../assets/animations/male_operator/manifest.json', import.meta.url))), list = [...manifest.clips, ...(manifest.later || [])], clip = (n) => list.find((c) => c.name === n);
// a lake: dry for x < 0, then the bottom falls by `slope` to `deep` under the water; from x = 40 on land again, steep, `bank` over the water
const lake = ({ slope = 0.25, deep = 6, bank = 0.4 } = {}) => { const m = blankMap(256); m.meta.course = null; for (let j = 0; j < m.n; j++) for (let i = 0; i < m.n; i++) { const x = i * 2 - 128, k = j * m.n + i; m.h[k] = x >= 40 ? 10 + bank : x > 0 ? 10 + Math.max(-deep, 0.3 - x * slope) : 10.3; if (x > -4 && x < 44) m.w[k] = 10; } return m; };
const at = (m, x, z = 0, o = {}) => Object.assign(newSoldier(0), { x, z, y: groundAt(m, x, z, 1e4), yaw: Math.PI / 2, aimYaw: Math.PI / 2, grounded: true, hp: 100, ...o });
const run = (m, s, n, input = {}, until) => { for (let i = 0; i < n; i++) { step(m, s, { seq: 0, mx: 0, mz: 0, yaw: Math.PI / 2, pitch: 0, buttons: 0, cmd: 0, ...(typeof input === 'function' ? input(i) : input) }); if (until?.(s)) return i; } return n; };

test('the measures are the clips’', () => {
  for (const [n, P, line] of [['dive_down', W.PATHS.down], ['dive_up', W.PATHS.up], ['swim_climb', W.PATHS.climb]]) for (const [t, f, , u] of clip(n).rootPath.keys) { const [a, b] = W.along(P, t); assert.ok(Math.abs(a - f) < 0.03 && Math.abs(b - u) < 0.05, `${n} at ${t}: ${a} ${f}, ${b} ${u}`); }
  for (const n of ['swim_idle', 'swim_slow', 'swim_fast']) assert.equal(clip(n).surface, W.LINE);
});
test('he walks in, swims with empty hands, and walks out with his gun again', () => {
  const m = lake(), s = at(m, -3); run(m, s, 100, { cmd: CMD.MEDIUM }); assert.equal(s.weapon, 1); run(m, s, 900, { mz: 1 }, () => s.swim); assert.equal(s.swim, W.FLOATS); assert.equal(s.weapon, 0);
  run(m, s, 300, { mz: 1 }); assert.ok(Math.abs(s.y - (10 - W.LINE)) < 0.06, `afloat at ${s.y}`); assert.ok(Math.abs(s.vx - W.PACE.swim) < 0.05); const x = s.x; run(m, s, 120, { mz: 1, buttons: BTN.SPRINT }); assert.ok(s.x - x > 4);
  const n = run(m, s, 3000, { mz: -1 }, () => !s.swim); assert.ok(n < 3000 && s.grounded); run(m, s, 300, { mz: -1 }); assert.ok(s.x < 4); assert.equal(s.weapon, 1); assert.ok(!s.swim && !s.act);
});
test('dives, swims where he looks, comes up by jumping or letting go; his breath runs down and comes back', () => {
  const m = lake(), s = at(m, 30, 0, { y: 8.6 }); run(m, s, 60); assert.equal(s.swim, W.FLOATS); run(m, s, 120, { mz: 1, buttons: BTN.CROUCH }, () => s.swim === W.UNDER); assert.equal(s.swim, W.UNDER); assert.ok(W.below(s));
  const y = s.y; run(m, s, 90, { mz: 1, pitch: -0.9, yaw: 0, buttons: BTN.CROUCH }); assert.ok(s.y < y - 0.8, `down ${y} ${s.y}`); run(m, s, 400, { mz: 1, pitch: -1.2, yaw: 0, buttons: BTN.CROUCH }); assert.ok(s.y + 1 > heightAt(m, s.x, s.z) + 0.3, 'not into the ground'); assert.ok(s.lung > 400);
  const n = run(m, s, 900, {}, () => s.swim === W.FLOATS); assert.ok(n < 500, `up after ${n}`); assert.ok(Math.abs(s.y - 8.65) < 0.15); run(m, s, 300); assert.equal(s.lung, 0);
});
test('no diving where it is shallow, and nothing is thrown, crouched or lain down in the water', () => {
  const m = lake({ deep: 1.7 }), s = at(m, 20, 0, { y: 8.6 }); run(m, s, 60); assert.equal(s.swim, W.FLOATS); run(m, s, 60, (i) => ({ buttons: i % 2 ? BTN.CROUCH | BTN.PRONE | BTN.FIRE : 0, cmd: CMD.GRENADE })); assert.equal(s.swim, W.FLOATS); assert.ok(!s.crouch && !s.prone && !s.act);
});
test('out over a low edge, but not over a high one', () => {
  for (const [bank, out] of [[0.1, true], [0.5, true], [0.85, true], [2.4, false]]) { const m = lake({ bank }), s = at(m, 34, 0, { y: 8.6 }); let climbed = false; run(m, s, 900, { mz: 1 }, () => { climbed ||= s.swim === W.CLIMBS; return s.x > 43; }); assert.equal(climbed, out, `${bank}: climbed ${climbed}, ${s.x} ${s.y} ${s.swim}`); assert.equal(s.x > 40 && s.grounded, out, `${bank}: ${s.x} ${s.y}`); }
});
test('falling into the water he goes in and comes up; dead he stays', () => {
  const m = lake(), s = at(m, 30, 0, { y: 25, grounded: false }); let low = 99; run(m, s, 400, {}, () => { low = Math.min(low, s.y); }); assert.equal(s.swim, W.FLOATS); assert.ok(low < 8.5 && low > 6, `${low}`); assert.ok(Math.abs(s.y - 8.65) < 0.05);
  s.hp = 0; perish(m, s); const x = s.x; run(m, s, 300, { mz: 1 }); assert.ok(s.dead && s.swim && Math.abs(s.x - x) < 1.5);
});
test('both ends work out the same, and everyone is told', () => {
  for (const what of ['float', 'under', 'climb']) {
    const m = lake(), s = at(m, what === 'climb' ? 38 : 30, 0, { y: 8.6 }); run(m, s, 60); const go = { mz: 1, buttons: what === 'under' ? BTN.CROUCH : 0, pitch: -0.3 }; if (what === 'climb') run(m, s, 200, go, () => s.swim === W.CLIMBS); else run(m, s, 130, go); assert.equal(s.swim, { float: 1, under: 3, climb: 5 }[what]);
    const p = { s, id: 3, alive: true, lastSeq: 9, told: null, name: 'A', team: 1 }; let r; for (const told of [null, undefined, { squad: 0, mates: [] }]) { try { p.told = told; const w = new Writer(500); writeSelf(w, p); r = readSelf(new Reader(w.bytes())); break; } catch { r = null; } }
    assert.ok(r, "read back"); { const twin = Object.assign(newSoldier(0), s, r.s); for (let i = 0; i < 150; i++) { run(m, s, 1, go); run(m, twin, 1, go); } for (const k of ['x', 'y', 'z', 'swim', 'swimT', 'lung']) assert.equal(twin[k], s[k], `${what} ${k}`); }
    const v = new Writer(500).u8(1); writePlayer(v, p); const o = readPlayers(new Reader(v.bytes())).get(3); assert.equal(o.swim, s.swim); assert.equal(o.swimT, s.swimT); assert.equal(o.seat, 0); assert.equal(o.ride, 0); assert.equal(o.name, 'A');
  }
});
test('the ways of the official maps go through water, and "open" stays dry', () => {
  const b = readFileSync(new URL('../maps/official/valley.g3map', import.meta.url)), map = decodeMap(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), nav = new Nav(map), f = map.meta.battle.flags[0], way = nav.field(f.x ?? f[0], f.z ?? f[1]); nav.rescue(way); let wet = 0, lost = 0;
  for (let k = 0; k < nav.cost.length; k++) if (nav.cost[k] < 0) { wet++; const [x, z] = nav.mid(k); assert.ok(!nav.open(x, z)); if (!(way[k] < Infinity) && nav.out[k] < 0) lost++; } assert.ok(wet > 1000, `${wet}`); assert.ok(lost < wet * 0.01, `${lost} of ${wet} without a way out`);
});
test('a mate stays quietly beside a leader who floats, follows him through the water, and one sent ashore gets there', () => {
  const m = lake({ slope: 0.2, deep: 5 }); m.meta.battle = { bases: [{ x: -80, z: -60 }, { x: -80, z: 80 }], flags: [{ x: -60, z: 60 }] }; const g = new Game({ hash: 'x', map: m }, { cars: false, battle: 2, luck: () => 0.4 }), b = g.battle; b.fill = () => {}; const add = (bot, x, z) => { const p = bot ? b.bots.add(1) : g.add('A', null); p.team = p.s.team = 1; p.squad = 0; if (!p.alive) g.spawn(p, null); Object.assign(p.s, at(m, x, z, { y: 8.65 }), { y: 8.65, id: p.id, team: 1 }); p.safeTill = 1e9; return p; };
  const lead = add(false, 30, 0), mate = add(true, 26, 4); for (const q of [...b.bots.all()]) if (q !== mate) b.bots.leave(q); const go = (n, input, f) => { for (let i = 0; i < n; i++) { run(m, lead.s, 1, input); g.update(); f?.(); } };
  go(600); let way = 0, x = mate.s.x, z = mate.s.z; go(600, {}, () => { way += Math.hypot(mate.s.x - x, mate.s.z - z); x = mate.s.x; z = mate.s.z; }); assert.equal(mate.s.swim, W.FLOATS); assert.ok(Math.hypot(x - lead.s.x, z - lead.s.z) < 12, `beside him: ${Math.hypot(x - lead.s.x, z - lead.s.z)}`); assert.ok(way < 3, `${way} m in 10 s`);
  mate.bot.ashore = [-3, 0]; go(1800); assert.ok(!mate.s.swim && Math.hypot(mate.s.x + 3, mate.s.z) < 2, `${mate.s.x} ${mate.s.z}`);
});
