// The grappling hook: where it holds, up the wall, hanging with the pistol, in by a window and over the edge of a roof
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { BTN, CMD, groundAt, hookFor, knock, newSoldier, spawnSoldier, step } from '../shared/sim.js';
import { blankMap, decodeMap, heightAt } from '../shared/terrain.js';
import { GONE, K, PROPS, toWorld, change, indoors, setHouses } from '../shared/houses.js';
import { place } from '../shared/build.js';
import { Game } from '../server/game.js';
import * as H from '../shared/grapple.js';
import { Reader, Writer } from '../fieldkit/wire/codec.js';
import { readPlayers, readSelf, writePlayer, writeSelf } from '../shared/protocol.js';

const manifest = JSON.parse(readFileSync(new URL('../assets/animations/male_operator/manifest.json', import.meta.url))), clip = (n) => manifest.clips.find((c) => c.name === n);
const land = (slope = 0) => { const m = blankMap(256); for (let j = 0; j < m.n; j++) for (let i = 0; i < m.n; i++) m.h[j * m.n + i] = 20 + slope * (i - j * 0.5); m.meta.spawn = { x: 100, z: 100 }; return m; };
const idle = { mx: 0, mz: 0, yaw: 0, pitch: 0, buttons: 0, cmd: 0 };
// a house of two storeys, and somebody 4 m before one of its openings, looking at it
function scene(roof, t = 3) {
  const map = land(), y = groundAt(map, 0, 0, 1e4); setHouses(map, [place(map, { type: 'house', seed: 5, x: 0, z: 0, t })]); const h = map.houses.list[0];
  for (const o of H.openings(h)) {
    if (o.roof !== roof || o.y - y < 3) continue; for (const off of [4, 5, 3]) { const s = newSoldier(0), [x, z] = H.beside(o, 0, H.WALL + off); Object.assign(s, { x, z, y: groundAt(map, x, z, 1e4), yaw: o.yaw, aimYaw: o.yaw }); s.aimPitch = Math.atan2(o.y + (roof ? 0 : 0.5) - s.y - 1.58, Math.hypot(o.x - x, o.z - z)); const at = hookFor(map, s); if (at && at.o.n === o.n) return { map, h, o, s, at }; }
  }
  throw new Error('no such opening in reach');
}
const run = (q, n, input, until) => { for (let i = 0; i < n; i++) { step(q.map, q.s, { ...idle, yaw: q.s.aimYaw, pitch: q.s.aimPitch, ...(typeof input === 'function' ? input(i) : input) }); if (until?.(q.s)) return i; } return n; };
const hang = (q) => { run(q, 1, { cmd: CMD.HOOK }); assert.equal(q.s.grap, H.SHOOTS); const n = run(q, 400, {}, (s) => s.grap === H.HANGS); assert.ok(n < 330, `on the rope after ${n} ticks`); };

test('the measures are the clips’', () => {
  for (const [n, P] of [['grapple_window', H.PATHS.window], ['grapple_roof', H.PATHS.roof]]) { const c = clip(n), mark = (m) => c.markers.find((q) => q.name === m)?.time; assert.equal(P.free, mark('feet_down')); if (mark('window_break')) assert.equal(P.breaks, mark('window_break')); for (const [t, f, l, u] of c.rootPath.keys) { const p = H.along(P, t); [f, l, u].forEach((v, i) => assert.ok(Math.abs(v - p[i]) < 0.03, `${n} ${t}`)); } }
  assert.equal(clip('grapple_window').sillAbove, H.BELOW); assert.equal(clip('grapple_roof').edgeAbove, H.BELOW); assert.equal(-clip('grapple_window').windowLeft, H.ASIDE); assert.ok(Math.abs(clip('grapple_climb').wallAhead + H.FACE - H.WALL) < 1e-9);
});
for (const roof of [false, true]) for (const t of [0, 3, 6]) test(`${roof ? 'over the edge of a roof' : 'in by a window'}, house turned ${t}`, () => {
  const q = scene(roof, t); hang(q); const y0 = q.s.y; run(q, 60, { mz: 1 }); assert.ok(q.s.y > y0 + 0.9, 'he climbs'); const n = run(q, 900, { mz: 1 }, (s) => !s.grap); assert.ok(n < 900, `up after ${n}`); assert.ok(q.s.grounded && q.s.grapC > H.AGAIN - 60);
  run(q, 30, {}); assert.ok(q.s.y > q.h.y + 2.8, `he is up: ${q.s.y - q.h.y}`); if (!roof) assert.ok(indoors(q.map, q.s.x, q.s.y, q.s.z)); assert.equal(hookFor(q.map, q.s), null, 'not again at once');
});
test('hanging still he has his pistol; moving on he puts it away', () => {
  const q = scene(true); hang(q); run(q, 50, { mz: 1 }); const y = q.s.y, mag = q.s.mag2; run(q, 150, { buttons: BTN.AIM }); assert.equal(q.s.weapon, 2); assert.ok(q.s.aim); run(q, 20, (i) => ({ buttons: BTN.AIM | (i % 10 < 3 ? BTN.FIRE : 0) })); assert.ok(q.s.mag2 < mag); assert.ok(Math.abs(q.s.y - y) < 0.05);
  run(q, 200, {}); run(q, 90, { mz: 1 }); assert.equal(q.s.weapon, 0); assert.ok(q.s.y > y);
});
test('to the side he runs along the wall, and swings back', () => { const q = scene(true); hang(q); run(q, 60, { mz: 1 }); const x = q.s.x, z = q.s.z; run(q, 40, { mx: 1 }); const far = Math.hypot(q.s.x - x, q.s.z - z); assert.ok(far > 0.25, `${far}`); run(q, 500, {}); assert.ok(Math.hypot(q.s.x - x, q.s.z - z) < 0.1); assert.equal(q.s.grap, H.HANGS); });
test('he lets go, comes down by himself, or falls when what holds it breaks', () => {
  for (const end of ['off', 'down', 'break']) { const q = scene(true); hang(q); run(q, 90, { mz: 1 }); if (end === 'break') { change(q.map, q.h, [[q.o.n, GONE, 0]]); run(q, 1, {}); } else if (end === 'off') run(q, 1, { buttons: BTN.CROUCH }); else run(q, 400, { mz: -1 }, (s) => !s.grap); assert.equal(q.s.grap, 0, end); run(q, 90, {}); assert.ok(q.s.grounded && Math.abs(q.s.y - q.h.y) < 0.3, end); }
});
test('both ends work out the same, and everyone is told', () => {
  const q = scene(false); hang(q); run(q, 30, { mz: 1, mx: 0.5 }); const p = { s: q.s, id: 3, alive: true, lastSeq: 9, told: null, name: 'A', team: 1 }, w = new Writer(400); let r; try { writeSelf(w, p); r = readSelf(new Reader(w.bytes())); } catch (e) { p.told = undefined; throw e; }
  const twin = Object.assign(newSoldier(0), q.s, r.s); for (let i = 0; i < 200; i++) { const input = { ...idle, mz: 1, yaw: q.s.aimYaw }; step(q.map, q.s, input); step(q.map, twin, input); } for (const k of ['x', 'y', 'z', 'grap', 'grapT']) assert.equal(twin[k], q.s[k], k);
  const a = scene(true); hang(a); const v = new Writer(400).u8(1); writePlayer(v, { ...p, s: a.s }); const o = readPlayers(new Reader(v.bytes())).get(3); assert.equal(o.grap, H.HANGS); assert.equal(o.ride, 0); assert.equal(o.seat, 0); assert.ok(Math.abs(o.ex - a.s.ex) < 0.02 && o.name === 'A');
});
test('shot down on the rope he falls to the foot of the wall, outside', () => {
  for (const way of [0, Math.PI, 1.5]) { const q = scene(true); hang(q); run(q, 90, { mz: 1 }); q.s.hp = 0; knock(q.map, q.s, q.s.yaw + way); run(q, 200, {}); assert.equal(q.s.grap, 0); assert.ok(q.s.grounded); assert.ok(Math.abs(q.s.y - q.map.houses.list[0].y) < 1.5, `on the ground: ${q.s.y}`); assert.ok(!indoors(q.map, q.s.x, q.s.y, q.s.z), 'not in the house'); }
});
test('every building of the official maps can be climbed, and he stands on its roof', () => {
  for (const f of readdirSync(new URL('../maps/official/', import.meta.url)).filter((n) => n.endsWith('.g3map'))) {
    const b = readFileSync(new URL(`../maps/official/${f}`, import.meta.url)), map = decodeMap(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), done = new Set(), none = []; let n = 0;
    for (const h of map.houses?.list || []) {
      if (h.works || h.b.every((q) => PROPS.has(q.k) || [K.rampart, K.pave, K.helipad, K.fuel].includes(q.k))) continue; n++; let at = null;   // (what stands about, walls, paving, jetties, bridges and fences are no buildings)
      for (const o of H.openings(h)) { if (at || !o.roof) continue; for (const off of [4, 6, 8, 3]) { const [x, z] = H.beside(o, 0, H.WALL + off), s = Object.assign(newSoldier(0), { x, z, y: groundAt(map, x, z, h.y + 1.5), yaw: o.yaw, aimYaw: o.yaw, grounded: true }); s.aimPitch = Math.atan2(o.y - s.y - 1.58, H.WALL + off - o.out); if (hookFor(map, s)?.h === map.houses.list.indexOf(h)) { at = { map, s, o, h }; break; } } }
      if (!at) { none.push(`${h.b.length} blocks at ${h.x.toFixed()}, ${h.z.toFixed()}`); continue; } const kind = `${h.m} ${h.b.length}`; if (done.has(kind)) continue; done.add(kind);
      hang(at); const k = run(at, 900, { mz: 1 }, (s) => !s.grap); assert.ok(k < 900, `${kind}: over the edge`); const { s } = at, x = s.x, z = s.z; run(at, 90, {}); assert.ok(s.grounded && s.y > at.o.y - 0.3, `${kind}: stands on it (${(s.y - at.o.y).toFixed(2)} over the edge)`); assert.ok(Math.hypot(s.x - x, s.z - z) < 0.1, `${kind}: stays there`);
    }
    assert.deepEqual(none, [], `${f}: no way up`); assert.ok(!n || done.size > 0);
  }
});
test('bots: a Recon watches from a roof and comes down, another goes in by a high window and out again', () => {
  const b = readFileSync(new URL('./maps/valley.g3map', import.meta.url)); let n = 3; const luck = () => { n = (n * 1103515245 + 12345) & 0x7fffffff; return n / 0x7fffffff; }, g = new Game({ hash: 'x', map: decodeMap(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)) }, { battle: 2, luck }), K = g.battle.bots.craft.climbers, { map } = g.current;
  for (let i = 0; i < 400; i++) g.update(); for (let i = 0; i < 9000; i++) K.update(); const spots = [...K.of.values()].flatMap((q) => q.list), [p, ...rest] = [...g.battle.bots.all()]; assert.ok(spots.some((s) => s.sees) && spots.some((s) => !s.o.roof), 'there are places');
  for (const [why, at] of [['watch', spots.find((s) => s.sees)], ['window', spots.find((s) => !s.o.roof)]]) {
    spawnSoldier(p.s, map, [0, 0], { x: at.x + at.o.ox * 3, z: at.z + at.o.oz * 3 }); p.alive = true; p.s.y = groundAt(map, p.s.x, p.s.z, at.y + 1); for (const o of rest) { o.bot.free = true; o.bot.hold = Infinity; o.s.x = o.s.z = 400; } Object.assign(p.bot, { climb: null, house: null, watch: null, foe: null, seen: null, trip: null, run: null });
    K.send(p, at, why, g.tick, at.sees ? +Object.keys(at.sees)[0] : 0); let high = 0, watched = false, down = false; for (let t = 0; t < 60 * 150 && !down; t++) { g.update(); p.s.hp = 100; high = Math.max(high, p.s.y - at.h.y); watched ||= !!p.bot.watch?.there || p.bot.house?.phase === 'at'; down = high > 2.5 && !p.bot.climb && !p.bot.house && !p.s.grap && p.s.grounded && p.s.y < at.h.y + 1.5; }
    assert.ok(high > 2.5, `${why}: up ${high}`); assert.ok(watched, `${why}: he takes his place`); assert.ok(down, `${why}: down again`);
  }
});
// is there a doorway or a gate under it
const overDoor = (h, o) => { const b = h.b[o.n]; return h.b.some((q) => (q.k === K.door || q.k === K.gate) && q.st !== GONE && q.i === b.i && q.j === b.j && q.s === b.s && q.f <= b.f); };
test('never up through the air before a doorway or the open gate of a hangar', () => {
  const b = readFileSync(new URL('./maps/valley.g3map', import.meta.url)), map = decodeMap(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); let doors = 0, gates = 0;
  for (const h of map.houses.list) for (const d of h.b) {
    if ((d.k !== K.door && d.k !== K.gate) || d.st === GONE || d.f) continue; const o = H.openings(h).find((q) => { const e = h.b[q.n]; return e.s === d.s && (e.i === d.i && e.j === d.j); }); if (!o) continue; if (d.k === K.gate) gates++; else doors++;
    for (const off of [1.5, 4, 7]) for (const side of [-0.3, 0, 0.3]) { const [x, z] = H.beside(o, side, H.WALL + off), s = Object.assign(newSoldier(0), { x, z, y: groundAt(map, x, z, h.y + 1.5), grounded: true, aimYaw: o.yaw, side: 0 });
      for (let p = 0.1; p <= 1.35; p += 0.05) { const at = hookFor(map, { ...s, aimPitch: p }); if (at && map.houses.list[at.h] === h && at.o.ox * o.ox + at.o.oz * o.oz > 0.9) { const [mx, mz] = [at.foot[0] - o.x, at.foot[1] - o.z], u = Math.abs(-mx * o.oz + mz * o.ox); assert.ok(u > 0.6, `${d.k === K.gate ? 'gate' : 'door'}: ${u.toFixed(2)} m from its middle`); } } }
  }
  assert.ok(doors > 5, `${doors} doors`); assert.ok(gates > 1, `${gates} gates`);
});
test('it goes where the crosshair is: a window, the edge over it, and nothing for one who only walks by', () => {
  const map = land(); setHouses(map, [place(map, { type: 'house', seed: 5, x: 0, z: 0, t: 3 })]); const h = map.houses.list[0], n = { window: [0, 0], roof: [0, 0], under: 0, street: 0 };
  const from = (o, side, off) => { const [x, z] = H.beside(o, side, H.WALL + off), y = groundAt(map, x, z, h.y + 0.5); return Object.assign(newSoldier(0), { x, z, y, grounded: true }); };
  // (turned until the line of the crosshair, which passes over his shoulder, meets that point)
  const at = (s, [x, z], y) => { for (let i = 0; i < 6; i++) { const a = s.x - Math.cos(s.aimYaw) * s.side, c = s.z + Math.sin(s.aimYaw) * s.side; s.aimYaw = Math.atan2(x - a, z - c); s.aimPitch = Math.min(1.35, Math.atan2(y - s.y - s.eye, Math.hypot(x - a, z - c))); } return hookFor(map, s); };
  for (const o of H.openings(h)) for (const side of [-2, 0, 2]) for (const off of [2.5, 4, 7]) {
    const s = from(o, side, off), kind = o.roof ? 'roof' : 'window'; if (Math.abs(s.y - groundAt(map, s.x, s.z, -1e4)) > 0.3) continue; const mid = H.beside(o, 0, o.out), front = Object.assign({}, s, { aimYaw: o.yaw });
    for (const pitch of [-0.2, 0, 0.08]) if (hookFor(map, { ...front, aimPitch: pitch })) n.street++; if (o.y - s.y < 3 || overDoor(h, o)) continue;
    const got = at(s, mid, o.y + (o.roof ? 0 : 0.6)); if (got) { n[kind][1]++; if (o.roof ? got.o.roof : got.o === o) n[kind][0]++; } else n[kind][1] += side ? 0 : 1;
    if (!o.roof && off < 5 && at(s, mid, o.y - 0.9)) n.under++;
  }
  assert.equal(n.street, 0); assert.equal(n.under, 0, 'the wall under a window is no window'); for (const k of ['window', 'roof']) assert.ok(n[k][1] > 10 && n[k][0] / n[k][1] > 0.93, `${k}: ${n[k]}`);
});
test('right up against a wall he looks up, and it is there', () => {
  const map = land(); setHouses(map, [place(map, { type: 'house', seed: 5, x: 0, z: 0, t: 3 })]); const h = map.houses.list[0]; let all = 0, on = 0;
  for (const off of [0.5, 1.5]) for (const [len, at] of [[h.d * 1.5, (u) => [-h.w * 1.5 - off, u, 1, 0]], [h.d * 1.5, (u) => [h.w * 1.5 + off, u, -1, 0]], [h.w * 1.5, (u) => [u, -h.d * 1.5 - off, 0, 1]], [h.w * 1.5, (u) => [u, h.d * 1.5 + off, 0, -1]]]) for (let u = -len + 0.6; u < len - 0.5; u += 1.1) {
    const [a, c, da, dc] = at(u), [x, z] = toWorld(h, a, c), [X, Z] = toWorld(h, a + da, c + dc), y = groundAt(map, x, z, h.y + 0.5); if (Math.abs(y - groundAt(map, x, z, -1e4)) > 0.3) continue; all++; if ([1.15, 1.25, 1.35].some((aimPitch) => hookFor(map, Object.assign(newSoldier(0), { x, z, y, grounded: true, aimYaw: Math.atan2(X - x, Z - z), aimPitch })))) on++;
  }
  assert.ok(on / all > 0.85, `${on} of ${all}`);   // (all but before the doors)
});
