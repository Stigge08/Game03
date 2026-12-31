import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';
import { createServer } from '../server/index.js';
import { versionOf } from '../server/version.js';
import { MapStore } from '../server/maps.js';
import { Game } from '../server/game.js';
import { Writer } from '../fieldkit/wire/codec.js';
import { heightAt, waterAt, blankMap, generate, encodeMap, decodeMap } from '../shared/terrain.js';
import { CMD, BTN, EXACT, landing } from '../shared/sim.js';
import { ID } from '../shared/clips.js';
import { Client } from '../public/js/net.js';
import { AUTO_TIME, COMMAND, ENV_FADE, WEATHER, matchWeatherAt } from '../shared/commander.js';
import { Testing } from '../server/testing.js';
import { secret } from '../public/js/net.js';
import { C, EV, LEFT, VERSION } from '../shared/protocol.js';
import { MOST_CARS } from '../server/testing.js';
import { sit, speedOf } from '../shared/car.js';
import { CLASSES } from '../shared/classes.js';
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (f, ms = 6000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error(`timed out: ${f}`); await wait(10); } };
const H = { 'x-game03-editor': '1' };
async function setup(dev) {
  const dir = mkdtempSync(join(tmpdir(), 'g3-')), bytes = encodeMap(generate({ size: 512, seedLand: 5 })); new MapStore(dir).save('one', bytes); new MapStore(dir).save('two', bytes);
  const srv = await createServer({ port: 0, host: '127.0.0.1', dev, map: 'one', mapsDir: dir }), base = `http://127.0.0.1:${srv.port}`;
  const join1 = async (name, onEvent) => { const c = new Client({ onEvent, url: `ws://127.0.0.1:${srv.port}/ws`, onMap: async (h) => c.ready(h, decodeMap(await (await fetch(`${base}/map/${h}`)).arrayBuffer())) }); c.connect(name); await until(() => c.alive); return c; };
  return { srv, base, bytes, join1, end: async (...cs) => { cs.forEach((c) => c.close()); await srv.close(); rmSync(dir, { recursive: true, force: true }); } };
}
test('two players: prediction lands exactly on the server, and each sees what the other does', async () => {
  const t = await setup(true), a = await t.join1('Ada'), b = await t.join1('Bo');
  try {
    const seen = new Set();
    for (let i = 0; i < 260; i++) { a.input({ mx: Math.sin(i / 30) * 0.6, mz: 1, yaw: i / 60, pitch: 0.1, buttons: i > 200 ? BTN.AIM : i > 120 ? BTN.SPRINT : 0, cmd: i === 20 ? CMD.MEDIUM : 0 }); for (const o of b.others()) if (o.name === 'Ada') seen.add(o.act); await wait(1000 / 60); }
    await until(() => a.pending.length === 0); const p = t.srv.game.players.get(a.id).s; for (const k of EXACT) assert.equal(a.s[k], p[k], k); assert.equal(p.weapon, 1);
    assert.ok(seen.has(ID.draw_medium), 'the other player saw the rifle drawn'); const o = [...b.others()].find((q) => q.name === 'Ada'); await wait(200); assert.ok(o);
    assert.ok(a.error < 0.01, `correction ${a.error}`);
  } finally { await t.end(a, b); }
});
test('dropping in: where asked, or the nearest place to stand; and again while playing', async () => {
  const t = await setup(true), a = await t.join1('Ada'), near = (x, z, r = 1) => Math.hypot(a.s.x - x, a.s.z - z) < r;
  try {
    const m = a.map, dry = landing(m, 120, -90); await wait(600); a.drop(dry); await until(() => near(dry.x, dry.z)); let deep = null; for (let k = 0; k < m.w.length && !deep; k++) if (m.w[k] - m.h[k] > 2) deep = { x: (k % m.n) * 2 - m.half, z: Math.floor(k / m.n) * 2 - m.half };
    assert.ok(deep); const shore = landing(m, deep.x, deep.z); assert.ok(Math.hypot(shore.x - deep.x, shore.z - deep.z) > 1); await wait(600); a.drop(deep); await until(() => near(shore.x, shore.z)); await wait(600); a.drop({ x: 511, z: 511 }); await until(() => a.s.x > 200 && a.s.z > 200);
    for (let i = 0; i < 40; i++) { a.input({ mx: 0, mz: 1, yaw: 3.9, pitch: 0, buttons: 0, cmd: 0 }); await wait(1000 / 60); } await until(() => a.pending.length === 0); assert.ok(a.error < 0.01, `correction ${a.error}`);
  } finally { await t.end(a); }
});
test('for others to join the game is an app: manifest, icons and a worker; in dev there is no worker', async () => {
  let t = await setup(true); try { assert.equal((await fetch(`${t.base}/sw.js`)).status, 404); } finally { await t.end(); }
  t = await setup(false); try {
    const m = await (await fetch(`${t.base}/manifest.webmanifest`)).json(); for (const i of m.icons) { const r = await fetch(t.base + i.src); assert.equal(r.status, 200, i.src); assert.equal(r.headers.get('content-type'), 'image/png'); }
    const sw = await (await fetch(`${t.base}/sw.js`)).text(); for (const u of ['/index.html', '/js/controls.js', '/fieldkit/client/pwa.js']) assert.ok(sw.includes(`"${u}"`), u); assert.ok(/"bypass":\["\/ws","\/api","\/healthz","\/map\/"/.test(sw)); assert.match(sw, /"bypass":\[[^\]]*"\/play\.html"/, 'the worker must not answer it with the launch page');
    const page = async (u) => (await fetch(t.base + u)).text(); assert.match(await page('/'), /js\/menu\.js/); assert.match(await page('/play.html'), /js\/main\.js/);
  } finally { await t.end(); }
});
test('the game says which version it is, also where there is no git', async () => {
  const t = await setup(true), { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  try { const v = (await (await fetch(`${t.base}/api/version`)).json()).version; assert.ok(v === version || v.startsWith(`${version} · `), v); assert.equal(versionOf(tmpdir()), '?'); } finally { await t.end(); }
});
test('changing the map moves everyone to it', async () => {
  const t = await setup(true), a = await t.join1('Ada');
  try { const h = a.hash; assert.equal((await fetch(`${t.base}/api/editor/play/two`, { method: 'POST', headers: H })).status, 200); await until(() => a.alive && a.hash !== h); assert.equal(a.map.meta.name, 'two'); } finally { await t.end(a); }
});
test('the editor: saves and lists maps in dev, from our own page only; bad names and files are refused; off otherwise', async () => {
  let t = await setup(true); const post = (n, body, headers = H) => fetch(`${t.base}/api/editor/maps/${n}`, { method: 'POST', headers, body });
  try {
    assert.equal((await post('three', t.bytes)).status, 200); assert.deepEqual((await (await fetch(`${t.base}/api/editor/maps`, { headers: H })).json()).custom, ['one', 'three', 'two']);
    assert.equal((await post('three', t.bytes, {})).status, 404); assert.equal((await post('..%2Fx', t.bytes)).status, 400); assert.equal((await post('bad', new Uint8Array(50))).status, 400);
  } finally { await t.end(); }
  t = await setup(false); try { assert.equal((await post('three', t.bytes)).status, 404); } finally { await t.end(); }
});
test('map folders: official maps are never saved over, what is replaced is kept, and a map is made official on purpose', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'g3-')), m = generate({ size: 512, seedLand: 5 }), of = (x) => { m.meta.spawn = { x, z: 0 }; return encodeMap(m); }, at = (b) => decodeMap(b).meta.spawn.x; let clock = 0; const store = new MapStore(dir, () => new Date(2026, 11, 23, 23, 0, clock++));
  try {
    store.save('mine', of(1)); store.save('mine', of(1)); assert.deepEqual(store.list(), { official: [], custom: ['mine'], backups: [] }, 'the same again needs no backup');
    store.save('mine', of(2)); assert.deepEqual(store.list().backups, ['mine@2026-12-23-230000']); assert.equal(at(store.read('mine')), 2); assert.equal(at(store.read('mine@2026-12-23-230000')), 1);
    store.promote('mine', 'hill'); assert.deepEqual([store.list().official, store.list().custom], [['hill'], []]); assert.equal(decodeMap(store.read('hill')).meta.name, 'hill'); assert.throws(() => store.save('hill', of(3)), /official/); assert.equal(at(store.read('hill')), 2);
    store.save('next', of(4)); store.promote('next', 'hill'); assert.equal(at(store.read('hill')), 4); assert.equal(at(store.read(store.list().backups.find((b) => b.startsWith('hill@')))), 2); assert.throws(() => store.promote('hill'), /already/); assert.throws(() => store.promote('nothing'));
    for (let i = 0; i < 14; i++) store.save('many', of(i)); const kept = store.list().backups.filter((b) => b.startsWith('many@')); assert.equal(kept.length, 10); assert.equal(at(store.read(kept[0])), 12); for (const bad of ['../x', 'mine@../../x', 'a@b']) assert.throws(() => store.read(bad), /bad map name/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('another class from the testing list: at once, told to the page, and kept at the next drop', async () => {
  const t = await setup(true), a = await t.join1('Ada'), p = t.srv.game.players.get(a.id), ask = async (what) => (await fetch(`${t.base}/api/test/things`, { method: 'POST', headers: H, body: JSON.stringify({ token: a.net.token, what, yaw: 0, pitch: 0 }) })).json();
  try { const at = [p.s.x, p.s.z]; for (const k of [3, 1, 2, 0]) { const r = await ask(`class_${k}`); assert.ok(r.ok, r.said); assert.equal(r.kit, k); assert.equal(p.kit, k); await until(() => a.s.kit === k && a.s.weapon === 1); } assert.ok(Math.hypot(p.s.x - at[0], p.s.z - at[1]) < 0.5); p.s.hp = 0; assert.equal((await ask('class_1')).ok, false); assert.equal(p.s.kit, 0); } finally { await t.end(a); }
});
test('targets from the testing list: they stand still, tell what each shot did, never fall, and go away', async () => {
  const t = await setup(true), told = [], a = await t.join1('Ada', (e) => { if (e.type === EV.HIT) told.push(e); }), g = t.srv.game, p = g.players.get(a.id), ask = async (what, yaw = 0) => (await fetch(`${t.base}/api/test/things`, { method: 'POST', headers: H, body: JSON.stringify({ token: a.net.token, what, yaw, pitch: 0 }) })).json();
  try {
    let r; for (let k = 0; k < 9; k++) { r = await ask('targets', k * 0.7); if (r.marks.length > 1) break; } assert.ok(r.marks.length > 1, r.said); assert.equal(g.players.size, 1 + r.marks.length); const q = g.players.get(r.marks[0].id), at = [q.s.x, q.s.z]; assert.ok(Math.abs(Math.hypot(q.s.x - p.s.x, q.s.z - p.s.z) - r.marks[0].m) < 1); p.s.mag = 1; p.s.nades = 0; assert.ok((await ask('full')).ok); assert.deepEqual([p.s.mag, p.s.nades], [30, 3]);
    for (let k = 0; k < 4; k++) g.combat.harm(q, p, 27, 0, k ? 0 : 1); await until(() => told.length === 4); assert.deepEqual(told.map((e) => [e.id, e.n, e.flags]), [[q.id, 27, 1], [q.id, 27, 0], [q.id, 27, 0], [q.id, 27, 2]]); assert.equal(q.s.hp, 100); await wait(200); assert.deepEqual([q.s.x, q.s.z, q.s.dead], [...at, false]);
    assert.ok((await ask('undo')).ok); assert.equal(g.players.size, 1);
  } finally { await t.end(a); }
});
test('things put down for testing: a real car in front of whoever asks, taken away again; only in dev, only from our own page', async () => {
  let t = await setup(true); const url = () => `${t.base}/api/test/things`, a = await t.join1('Ada'), g = t.srv.game, m = g.current.map, p = g.players.get(a.id), dry = landing(m, 60, 40), ask = async (what, more) => (await fetch(url(), { method: 'POST', headers: H, body: JSON.stringify({ token: a.net.token, what, yaw: 0.5, pitch: -0.3, ...more }) })).json();
  try {
    assert.equal((await fetch(url())).status, 404, 'without the header'); assert.equal((await (await fetch(`${t.base}/api/version`)).json()).testing, true); assert.ok((await (await fetch(url(), { headers: H })).json()).things.some((q) => q.id === 'car'));
    const n = m.cars.length; await wait(600); a.drop(dry); await until(() => Math.hypot(a.s.x - dry.x, a.s.z - dry.z) < 1); let yaw = 0, r; for (; yaw < 6; yaw += 0.7) if ((r = await ask('car', { yaw })).ok) break; assert.ok(r.ok, r.said); assert.equal(m.cars.length, n + 1); const c = m.cars[n]; assert.ok(Math.hypot(c.x - a.s.x, c.z - a.s.z) < 15); await until(() => a.map.cars.length === n + 1);
    sit(m, p.s, { car: n + 1, seat: 0 }); await until(() => a.s.ride === n + 1); for (let i = 0; i < 40; i++) { a.input({ mx: 0, mz: 1, yaw: 0, pitch: 0, buttons: 0, cmd: 0 }); await wait(1000 / 60); } assert.ok(Math.abs(speedOf(c)) > 0.5, 'it drives'); assert.ok(a.error < 0.01, `correction ${a.error}`);
    g.garage.hurt(c, 40); assert.ok((await ask('repair')).ok); assert.equal(c.hp, 100); assert.ok((await ask('undo')).ok); await until(() => m.cars.length === n && a.map.cars.length === n && !a.s.ride); assert.equal((await ask('undo')).ok, false, 'the map’s own cars stay');
    for (let k = 0; k < 40; k++) await ask('car', { yaw: k * 0.7 }); assert.ok(m.cars.length > n && m.cars.length <= MOST_CARS); await ask('clear'); await until(() => m.cars.length === n); for (const bad of [{ token: '' }, { token: 'x' }, { what: 'constructor' }, { yaw: null }]) assert.equal((await ask('car', bad)).ok, false);
  } finally { await t.end(a); }
  t = await setup(false); try { assert.equal((await fetch(url(), { headers: H })).status, 404); assert.equal((await fetch(url(), { method: 'POST', headers: H, body: '{}' })).status, 404); assert.equal('testing' in (await (await fetch(`${t.base}/api/version`)).json()), false); } finally { await t.end(); }
});

test('models to look at: put down in front of whoever asks, told to every page, taken away in turn with the cars; their files are there', async () => {
  const t = await setup(true); let a; try {
    const url = `${t.base}/api/test/things`; a = await t.join1('Ada'); const g = t.srv.game, m = g.current.map, p = g.players.get(a.id), dry = landing(m, 60, 40), ask = async (what) => (await fetch(url, { method: 'POST', headers: H, body: JSON.stringify({ token: p.token, what, yaw: 0.5, pitch: 0 }) })).json(); Object.assign(p.s, { x: dry.x, y: dry.y, z: dry.z });
    const { things } = await (await fetch(url, { headers: H })).json(), kinds = things.filter((q) => ['Trees and plants', 'Rocks', 'Weapons'].includes(q.group)).concat(things.find((q) => q.id === 'burnt')), cars = m.cars.length; assert.equal(kinds.length, 21);
    for (const [group, n] of Object.entries(things.reduce((o, q) => ({ ...o, [q.group]: (o[q.group] || 0) + 1 }), {}))) assert.ok(n <= 9, `${group}: a number for each`);
    for (const k of kinds) { const r = await ask(k.id), l = r.models.at(-1); assert.ok(r.ok, k.id); assert.equal(l.name, k.name); assert.equal((await fetch(`${t.base}${l.model.dir}manifest.json`)).status, 200, l.model.dir); if (l.model.variant && l.model.kind !== 'tree') assert.ok((await (await fetch(`${t.base}${l.model.dir}manifest.json`)).json()).variants.some((v) => v.id === l.model.variant), l.model.variant); }
    { const l = (await ask('lineup')).models.filter((q) => q.model.kind === 'soldier'); assert.deepEqual(l.map((q) => [q.model.kit, q.model.team]), CLASSES.flatMap((_, k) => [[k, 1], [k, 2]])); const again = (await ask('aiming')).models.filter((q) => q.model.kind === 'soldier'); assert.equal(again.length, l.length, 'the new line in place of the old'); assert.ok(again.every((q) => q.model.act === 'aim')); assert.equal((await ask('undo')).models.length, 21, 'the whole line goes at once'); }
    const f = (await ask('fern')).models.at(-1); assert.ok(Math.abs(Math.hypot(f.x - p.s.x, f.z - p.s.z) - Math.hypot(3, 1.3)) < 0.05 && (f.x - p.s.x) * Math.sin(0.5) + (f.z - p.s.z) * Math.cos(0.5) > 2.9); assert.equal(f.yaw, 0.5); assert.equal(m.cars.length, cars);
    assert.equal((await ask('undo')).models.length, 21); assert.equal((await (await fetch(url, { headers: H })).json()).models.length, 21); assert.equal((await ask('clear')).models.length, 0); assert.equal((await ask('undo')).ok, false);
  } finally { await t.end(a); }
});
test('who leaves for good is gone at once; who only loses the connection keeps his place a while', async () => {
  const t = await setup(true), a = await t.join1('Ada'), b = await t.join1('Bo'), { players } = t.srv.game;
  try { assert.equal(players.size, 2); await new Promise((done) => a.leave(done)); await until(() => players.size === 1, 1500); b.close(); await wait(400); assert.equal(players.size, 1); } finally { await t.end(a, b); }
});
test('a fault that a message sets off is written in the log, not only shut away with the connection', () => {
  const said = [], g = new Game({ hash: 'x', map: blankMap(512) }, { log: (t) => said.push(t) }), on = {}; let code = 0; g.connect({ open: true, bufferedAmount: 0, on: (k, f) => { on[k] = f; }, send() {}, close: (c) => { code = c; } });
  on.message(new Writer(64).u8(C.HELLO).u8(VERSION).str('').str('Ada').u8(1).u8(0).str('').bytes(), true); g.spawn = () => { throw new Error('no ground'); }; on.message(new Writer(64).u8(C.READY).str('x').u8(0).u8(0).bytes(), true); assert.equal(code, 4000); assert.match(said.at(-1), /Ada.*no ground/); on.close(4000);
});

test('match settings, bot fill, capacity, and command succession are server-owned', () => {
  const map = blankMap(512);
  const game = new Game({ hash: 'x', map }, { battle: 8, cars: false });
  const authority = game.commander;
  const join = (name) => {
    const conn = Object.assign(new EventEmitter(), {
      send() {},
      close(code, reason) { this.reason = reason; this.emit('close', code); },
    });
    game.connect(conn);
    conn.emit('message', new Writer().u8(C.HELLO).u8(VERSION).str('').str(name).u8(1).u8(0).str('').bytes(), true);
    return conn;
  };
  const id = (conn) => [...game.players.values()].find((p) => p.conn === conn).id;
  const send = (conn, kind, target = 0, settings) => {
    const w = new Writer().u8(C.COMMAND).u8(kind).u8(target);
    if (settings) w.u8(settings.level).u8(settings.bots).u8(settings.capacity).u16(settings.minute).u8(settings.day);
    conn.emit('message', w.bytes(), true);
  };
  const countBots = () => [...game.battle.bots.all()].length;
  const a = join('Ada'), b = join('Bo'), c = join('Casey');
  assert.equal(authority.leader.id, id(a));
  const rain = WEATHER.indexOf('rain');
  const settings = { level: 2, bots: true, capacity: 4, minute: 23 * 60 + 15, day: 48 };
  send(b, COMMAND.OPTIONS, rain, settings);
  assert.equal(authority.weather, 0);
  send(b, COMMAND.REQUEST);
  send(a, COMMAND.OPTIONS, rain, settings);
  assert.equal(authority.weather, rain);
  assert.equal(game.battle.level, 2);
  assert.equal(authority.capacity, 4);
  assert.equal(authority.day, 48);
  send(a, COMMAND.OPTIONS, rain, { ...settings, day: 25 });
  assert.equal(authority.day, 48, 'only the lengths there are');
  assert.equal(countBots(), 1);
  assert.equal(matchWeatherAt(authority.at, authority).rain, authority.from.rain);
  assert.equal(matchWeatherAt(authority.at + ENV_FADE, authority).hour, 23.25);
  assert.equal(matchWeatherAt(authority.at + ENV_FADE, authority).rain, 0.6);

  const d = join('Devon');
  assert.equal(countBots(), 0, 'humans take the bot places');
  assert.equal(join('Eli').reason, 'full');
  d.close(LEFT, 'left');
  assert.equal(countBots(), 1);
  send(a, COMMAND.OPTIONS, rain, { ...settings, capacity: 8, bots: false });
  assert.equal(authority.capacity, 8);
  assert.equal(countBots(), 0);
  send(a, COMMAND.OPTIONS, rain, { ...settings, capacity: 8 });
  assert.equal(countBots(), 5);
  send(a, COMMAND.TRANSFER, id(b));
  assert.equal(authority.leader.id, id(b));
  send(c, COMMAND.PROPOSE, id(c));
  assert.equal(authority.vote.yes.size, 1);
  send(a, COMMAND.VOTE, 1);
  assert.equal(authority.leader.id, id(c));
  c.close(LEFT, 'left');
  assert.equal(authority.leader.id, id(a));
});

test('when the last person has left for good, what the commander chose goes back to normal', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const game = new Game({ hash: 'x', map: blankMap(512) }, { battle: 8, cars: false }), who = game.commander, rain = WEATHER.indexOf('rain');
  const join = (name) => { const conn = Object.assign(new EventEmitter(), { send() {}, close(code) { this.emit('close', code); } }); game.connect(conn); conn.emit('message', new Writer().u8(C.HELLO).u8(VERSION).str('').str(name).u8(1).u8(0).str('').bytes(), true); return conn; };
  const choose = (conn) => conn.emit('message', new Writer().u8(C.COMMAND).u8(COMMAND.OPTIONS).u8(rain).u8(2).u8(0).u8(4).u16(60).u8(96).bytes(), true), bots = () => [...game.battle.bots.all()].length, people = () => [...game.players.values()].filter((p) => !p.bot).length;
  const chosen = () => { assert.deepEqual([who.weather, who.minute, who.day, who.capacity, who.bots, game.battle.level, bots()], [rain, 60, 96, 4, false, 2, 0]); }, normal = () => { assert.deepEqual([who.weather, who.minute, who.day, who.capacity, who.bots, game.battle.level, game.battle.size, bots(), people()], [0, AUTO_TIME, 24, 8, true, 1, 8, 8, 0]); assert.equal(who.leader, undefined); assert.equal(who.vote, null); };
  const a = join('Ada'), b = join('Bo'); choose(a); chosen(); a.close(LEFT); chosen(); assert.equal(people(), 1, 'his place is free at once');   // someone is still there
  b.close(1006); chosen(); t.mock.timers.tick(9900); chosen(); assert.equal(people(), 1); t.mock.timers.tick(200); normal();   // a lost connection has ten seconds
  const c = join('Casey'); choose(c); chosen(); c.close(LEFT); normal();   // left by the menu: at once
  assert.deepEqual(matchWeatherAt(1000, who), matchWeatherAt(1000, new Game({ hash: 'x', map: blankMap(512) }, {}).commander));
  const d = join('Devon'); assert.equal(who.leader.conn, d); assert.equal(bots(), 7);
});

test('whoever comes back to the same battle has his side and score again, by a secret key and never by name; two tabs are two soldiers', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const said = [], game = new Game({ hash: 'x', map: blankMap(512) }, { battle: 8, cars: false, log: (s) => said.push(s) }), A = 'a1'.repeat(16), B = 'b2'.repeat(16), sent = [];
  const join = (name, key) => { const conn = Object.assign(new EventEmitter(), { open: true, bufferedAmount: 0, send(m) { sent.push(Buffer.from(m).toString('latin1')); }, close(code) { this.emit('close', code); } }); game.connect(conn); conn.emit('message', new Writer().u8(C.HELLO).u8(VERSION).str('').str(name).u8(1).u8(0).str(key).bytes(), true); return conn; }, of = (conn) => [...game.players.values()].find((p) => p.conn === conn), has = (p) => [p.kills, p.falls, p.score];
  join('Bo', B); const a = join('Ada', A), p = of(a), { team, squad } = p; Object.assign(p, { kills: 7, falls: 3, score: 950 }); a.close(LEFT); assert.equal(of(a), undefined);
  const thief = join('Ada', ''); assert.deepEqual(has(of(thief)), [0, 0, 0], 'the name alone gives nothing'); thief.close(LEFT);
  const b = join('Ada again', A), q = of(b); assert.deepEqual([q.team, q.squad, ...has(q)], [team, squad, 7, 3, 950]);
  const tab = join('Ada', A); assert.notEqual(of(tab), q); assert.equal(of(b), q, 'the first tab goes on'); assert.deepEqual(has(of(tab)), [0, 0, 0]); tab.close(LEFT); assert.equal(game.battle.kept.size, 0, 'and the second keeps nothing under that key');
  b.close(1006); const c = join('Ada', A); assert.equal(of(c), q, 'within ten seconds it is the same soldier'); assert.deepEqual(has(q), [7, 3, 950]); t.mock.timers.tick(11000); assert.equal(of(c), q);
  b.emit('close', 1006); c.close(1006); t.mock.timers.tick(11000); assert.equal(game.battle.kept.size, 1); game.battle.again(); const d = join('Ada', A); assert.deepEqual(has(of(d)), [0, 0, 0], 'a new battle starts from zero');
  of(d).score = 500; for (const o of [...game.players.values()]) o.conn?.close(LEFT); assert.equal(game.battle.kept.size, 0, 'all gone: that was the match'); assert.deepEqual(has(of(join('Ada', A))), [0, 0, 0]);
  game.update(); game.update(); game.update(); assert.ok(sent.length > 5 && !sent.some((m) => m.includes(A) || m.includes(B)) && !said.some((m) => m.includes(A)), 'nobody is told the key');
  assert.equal(of(join('Eve', 'not a key'.repeat(9))).key, '');
});
test('the browser makes its secret key once and keeps it', () => {
  const kept = new Map(), store = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }, k = secret(store); assert.match(k, /^[0-9a-f]{32}$/); assert.equal(secret(store), k); kept.clear(); assert.notEqual(secret(store), k); assert.equal(secret({ getItem() { throw new Error('no'); } }), '');
});
test('the switch in the testing tab freezes every bot until it is turned on again, also over the end of a battle', () => {
  const game = new Game({ hash: 'x', map: blankMap(512) }, { battle: 8, cars: false }), test = new Testing(game), b = game.battle, bots = () => [...b.bots.all()], run = (n) => { for (let i = 0; i < n; i++) game.update(); }; run(200); const free = bots()[0]; free.bot.free = true;
  assert.ok(test.ask({ hold: true }).ok); assert.equal(test.resting, 'still'); assert.ok(bots().length === 8 && bots().every((p) => b.bots.still(p)), 'those called for something too'); run(60); const at = bots().map((p) => [p.s.x, p.s.z]), tickets = [...b.tickets]; run(300); bots().forEach((p, i) => assert.ok(Math.hypot(p.s.x - at[i][0], p.s.z - at[i][1]) < 0.05, 'stands still')); assert.deepEqual(b.tickets, tickets);
  assert.ok(test.ask({ hold: true }).ok, 'twice is no harm'); assert.equal(test.resting, 'still'); b.winner = 1; b.left = 1; assert.ok(test.ask({ hold: true }).ok); run(61); assert.equal(b.winner, 0); assert.equal(test.resting, 'still');
  assert.ok(test.ask({ hold: false }).ok); assert.equal(test.resting, ''); assert.ok(!bots().some((p) => b.bots.still(p))); b.rest = 'away'; b.fill(); test.ask({ hold: true }); assert.equal(test.resting, 'away', 'sent away they stay away'); assert.equal(test.ask({ token: 'x', what: 'freeze' }).ok, false);
});

test('solo testing keeps the live roster and map unchanged and closes on disconnect', async () => {
  const t = await setup(true), url = t.base + '/api/test/sandbox';
  const client = new Client({
    url: 'ws://127.0.0.1:' + t.srv.port + '/ws/testing',
    onMap: hash => client.ready(hash, decodeMap(t.bytes)),
  });
  const post = what => fetch(url, { method: 'POST', headers: H, body: JSON.stringify({ token: client.net.token, what, yaw: 0, pitch: 0 }) });
  try {
    assert.equal((await fetch(url)).status, 404);
    assert.ok((await (await fetch(url, { headers: H })).json()).things.some(t => t.id === 'range'));
    assert.equal((await post('full')).status, 409);
    const live = t.srv.game, n = live.current.map.cars.length;
    client.connect('Solo');
    await until(() => client.alive);
    const { x, y, z } = client.s;
    assert.equal(client.last.players.size, 1);
    assert.ok(Math.abs(heightAt(client.map, x, z) - y) < 0.1);
    assert.ok((waterAt(client.map, x, z) ?? -Infinity) < y);
    const tick = live.tick;
    const result = await (await post('car')).json();
    assert.equal(result.rest, 'away');
    const range = await (await fetch(url, { method: 'POST', headers: H, body: JSON.stringify({
      token: client.net.token, what: 'range', target: 'group', distance: 25, yaw: 0, pitch: 0,
    }) })).json();
    assert.ok(range.ok, range.said);
    await until(() => client.last.players.size === 4);
    await wait(1100);
    assert.equal(client.last.players.size, 4);
    assert.equal(live.tick, tick);
    assert.ok(result.ok, result.said);
    assert.equal(live.players.size, 0);
    assert.equal(live.current.map.cars.length, n);
    client.close();
    await wait(150);
    assert.equal((await post('full')).status, 409);
  } finally { await t.end(client); }
});

test('split screen testing lines move the other half, and nobody else', () => {
  const game = new Game({ hash: 'x', map: blankMap(512) }, { battle: 8, cars: false }), t = new Testing(game), man = (name, x) => ({ name, s: { x, y: 0, z: 0, hp: 100, ride: 0 } });
  const host = man('Ada', 0), guest = man('Ada-Guest', 5), stranger = man('Bo', 9); game.players = new Map([host, guest, stranger].map((p, i) => [i + 1, p]));
  assert.equal(t.half(host), guest); assert.equal(t.half(guest), host); assert.equal(t.half(stranger), undefined);
  guest.s.x = 200; assert.ok(t.half(host) && t.go(guest, host.s).ok); assert.ok(Math.hypot(guest.s.x - host.s.x, guest.s.z - host.s.z) < 20); assert.equal(stranger.s.x, 9);
});
