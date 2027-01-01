import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from '../server/index.js';
import { CLOSES, MAIN, Matches, draw, matchName } from '../server/matches.js';
import { MapStore } from '../server/maps.js';
import { TICK_RATE } from '../shared/sim.js';
import { decodeMap } from '../shared/terrain.js';
import { Client } from '../public/js/net.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (f, ms = 15000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error(`timed out: ${f}`); await wait(10); } };
async function setup(over = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'g3m-')); mkdirSync(join(dir, 'official')); cpSync(fileURLToPath(new URL('./maps/valley.g3map', import.meta.url)), join(dir, 'official/valley.g3map'));
  const srv = await createServer({ port: 0, host: '127.0.0.1', mapsDir: dir, battle: 32, keeps: true, ...over }), base = `http://127.0.0.1:${srv.port}`, all = [];
  const come = async (name, match = '', key = '') => { let why = ''; const c = new Client({ url: `ws://127.0.0.1:${srv.port}/ws`, onKick: (w) => { why = w; }, onMap: async (h) => c.ready(h, decodeMap(await (await fetch(`${base}/map/${h}`)).arrayBuffer())) }); all.push(c); c.connect(name, 1, 0, match); c.net.key = key; await until(() => c.alive || why); return why || c; };
  const make = (o, headers = { 'x-game03-match': '1' }) => fetch(`${base}/api/matches`, { method: 'POST', headers, body: JSON.stringify(o) }).then(async (r) => ({ status: r.status, ...await r.json() }));
  return { srv, M: srv.matches, come, make, stats: async () => (await fetch(`${base}/api/stats`)).json(), end: async () => { for (const c of all) c.close(); await srv.close(); rmSync(dir, { recursive: true, force: true }); } };
}
test('the next battle by lot: every map in every mode, never the same a third time', () => {
  let n = 7; const dice = () => (n = (n * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, last = [], seen = new Set(); let run = 0, most = 0;
  for (let i = 0; i < 400; i++) { const q = draw(['a', 'b'], last, dice), k = q.map + q.mode; run = last.length && last.at(-1).map + last.at(-1).mode === k ? run + 1 : 1; most = Math.max(most, run); seen.add(k); last.push(q); } assert.equal(seen.size, 4); assert.equal(most, 2);
  const same = { map: 'a', mode: 0 }; assert.equal(draw(['a'], [same, same], () => 0).mode, 1); assert.equal(matchName(' <b>Ann’s   match</b> '), 'bAnn’s matchb'); assert.equal(matchName('x'.repeat(90)).length, 28);
});
test('the main battle runs without anybody, goes on when somebody comes, and draws the next by lot', async () => {
  const t = await setup({ luck: undefined }); try {
    const { game } = t.M.main, b = game.battle; await until(() => game.tick > 30); assert.equal((await t.stats()).matches[0].name, MAIN); b.tickets[1] = 77; const round = b.roundId, a = await t.come('Ada'); assert.equal(a.match, MAIN); assert.equal(b.roundId, round, 'nothing starts anew'); assert.ok(b.tickets[1] <= 77);
    t.M.lot = () => ({ map: 'valley', mode: b.mode ? 0 : 1 }); const was = b.mode; b.end(1); b.left = 1; await until(() => b.roundId !== round); assert.notEqual(b.mode, was); assert.equal(!!b.push, b.mode === 1); await until(() => a.alive && !!a.battle?.push === !!b.push);
    t.M.lot = () => ({ map: 'valley', mode: 0 }); const cur = game.current; t.M.fresh = () => ({ ...cur, map: decodeMap(cur.bytes) }); game.next = () => ({ mode: 0, current: t.M.fresh() }); b.end(1); b.left = 1; await until(() => game.current !== cur); await until(() => a.alive); assert.equal(b.push, null);
  } finally { await t.end(); }
});
test('the very first battle is drawn by lot too, unless a map is asked for', () => {
  const dir = mkdtempSync(join(tmpdir(), 'g3m-')); mkdirSync(join(dir, 'official')); for (const n of ['one', 'two']) cpSync(fileURLToPath(new URL('./maps/valley.g3map', import.meta.url)), join(dir, `official/${n}.g3map`));
  try {
    const store = new MapStore(dir), first = (luck, map = null) => { const read = []; store.read = (n) => { read.push(n); return MapStore.prototype.read.call(store, n); }; const m = new Matches(store, { map, keeps: true, luck: () => luck, battle: 32 }); assert.equal(m.main.game.battle.mode, 1); return read[0]; };
    assert.equal(first(0), 'one'); assert.equal(first(0.99), 'two'); assert.equal(first(0.99, 'one'), 'one');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('the scoreboard of a match, for the menu: both sides, the best first, nothing secret', async () => {
  const t = await setup(); try {
    const ada = await t.come('Ada'), { port } = t.srv, ask = (id) => fetch(`http://127.0.0.1:${port}/api/scoreboard?match=${id}`), p = [...t.M.main.game.players.values()].find((q) => q.name === 'Ada'); p.score = 900; p.kills = 4;
    const { sides } = await (await ask('main')).json(), own = sides[p.team - 1]; assert.equal(sides.length, 2); assert.equal(own[0].name, 'Ada'); assert.equal(own[0].bot, false); assert.equal(own[0].kills, 4);
    assert.deepEqual(Object.keys(own[0]).sort(), ['bot', 'deaths', 'kills', 'kit', 'name', 'score']); assert.ok(own.every((q, i) => !i || own[i - 1].score >= q.score)); assert.equal((await ask('nowhere')).status, 404);
    const m = (await t.stats()).matches[0]; assert.ok(m.hour >= 0 && m.hour < 24); assert.ok(m.weather); ada.leave(() => {});
  } finally { await t.end(); }
});
test('a match of one’s own: its name, from scratch, commanded by who opened it, then by the next; it closes when empty', async () => {
  const t = await setup(); try {
    assert.equal((await t.make({}, {})).status, 404); assert.equal((await t.make({ mode: 9, level: 1 })).status, 400); assert.equal((await t.make({ mode: 0, level: 1, map: 'nowhere' })).status, 400);
    const key = 'a'.repeat(32), made = await t.make({ name: '', player: 'Ada', mode: 1, level: 2, map: 'valley' }, { 'x-game03-match': '1', authorization: `Bearer ${key}` }); assert.equal(made.name, 'Ada’s match'); const m = t.M.list[1], { game } = m; assert.ok(game.battle.push); assert.equal(game.battle.level, 2); assert.notEqual(game.current.map, t.M.main.game.current.map);
    const round = game.battle.roundId, bo = await t.come('Bo', made.id); assert.notEqual(game.battle.roundId, round, 'from scratch for the first'); const again = game.battle.roundId, ada = await t.come('Ada', made.id, key); assert.equal(game.battle.roundId, again); assert.equal(game.commander.leader.name, 'Ada', 'hers, though Bo was quicker');
    assert.equal(game.commander.occupied, 2); assert.equal(t.M.main.game.commander.occupied, 0); assert.equal((await t.stats()).matches[0].id, made.id, 'people first'); const cy = await t.come('Cy'); assert.equal(cy.match, 'Ada’s match', 'the first in the list');
    ada.leave(() => {}); await until(() => game.commander.leader?.name === 'Bo'); for (const c of [bo, cy]) c.leave(() => {}); await until(() => !game.commander.occupied); assert.ok(t.M.list.includes(m)); m.empty = CLOSES * TICK_RATE - 5; await until(() => !t.M.list.includes(m)); assert.equal(await t.come('Di', made.id), 'match over');
  } finally { await t.end(); }
});
test('no more matches than the server may have; in dev the main one can wait', async () => {
  const t = await setup({ most: 2, pauses: true }); try {
    assert.equal((await t.make({ mode: 0, level: 1 })).status, 200); const no = await t.make({ mode: 0, level: 1 }); assert.equal(no.status, 400); assert.match(no.error, /No room/); assert.equal((await t.stats()).full, true); assert.equal(t.M.main.game.tick, 0); await t.come('Ada', 'main'); assert.ok(t.M.main.game.tick > 0);
  } finally { await t.end(); }
});
