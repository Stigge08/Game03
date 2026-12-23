import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from '../server/index.js';
import { versionOf } from '../server/version.js';
import { MapStore } from '../server/maps.js';
import { generate, encodeMap, decodeMap } from '../shared/terrain.js';
import { CMD, BTN, EXACT, landing } from '../shared/sim.js';
import { ID } from '../shared/clips.js';
import { Client } from '../public/js/net.js';
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (f, ms = 6000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error(`timed out: ${f}`); await wait(10); } };
const H = { 'x-game03-editor': '1' };
async function setup(dev) {
  const dir = mkdtempSync(join(tmpdir(), 'g3-')), bytes = encodeMap(generate({ size: 512, seedLand: 5 })); new MapStore(dir).save('one', bytes); new MapStore(dir).save('two', bytes);
  const srv = await createServer({ port: 0, host: '127.0.0.1', dev, map: 'one', mapsDir: dir }), base = `http://127.0.0.1:${srv.port}`;
  const join1 = async (name) => { const c = new Client({ url: `ws://127.0.0.1:${srv.port}/ws`, onMap: async (h) => c.ready(h, decodeMap(await (await fetch(`${base}/map/${h}`)).arrayBuffer())) }); c.connect(name); await until(() => c.alive); return c; };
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
    const sw = await (await fetch(`${t.base}/sw.js`)).text(); for (const u of ['/index.html', '/js/controls.js', '/fieldkit/client/pwa.js']) assert.ok(sw.includes(`"${u}"`), u); assert.ok(/"bypass":\["\/ws","\/api","\/healthz","\/map\/"/.test(sw));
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
    assert.equal((await post('three', t.bytes)).status, 200); assert.deepEqual((await (await fetch(`${t.base}/api/editor/maps`, { headers: H })).json()).maps, ['one', 'three', 'two']);
    assert.equal((await post('three', t.bytes, {})).status, 404); assert.equal((await post('..%2Fx', t.bytes)).status, 400); assert.equal((await post('bad', new Uint8Array(50))).status, 400);
  } finally { await t.end(); }
  t = await setup(false); try { assert.equal((await post('three', t.bytes)).status, 404); } finally { await t.end(); }
});
