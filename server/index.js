// The server: the page, the maps and the match on one port.
//   npm run dev     on this computer only, files fresh from disk, the map editor on (http://localhost:8080/editor.html)
//   npm start       for others to join; no editor
//   PORT (8080), HOST, MAP (a name in maps/official/ or maps/custom/, otherwise an official one drawn by lot), TRUST_PROXY=1 behind a reverse proxy, MAX_CONN_PER_IP (8),
//   BOTS (32): soldiers in the battle, people and bots together; 0: no sides, no flags, and you may drop in anywhere
//   MATCHES (4): matches at once, the one that is always there included; KEEP=1: with --dev that one goes on while nobody is in it (else it waits)
//   MAPS_DIR: where the editor keeps its maps (maps.js, sharedMaps)
//   PRACTICE (8 without a battle): soldiers to shoot at in front of the spawn, 0 to 8
import http from 'node:http';
import { EventEmitter } from 'node:events';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStaticHost } from '../fieldkit/server/static.js';
import { attachWebSockets } from '../fieldkit/server/sockets.js';
import { startLoop } from '../fieldkit/server/loop.js';
import { sendJson, requestPath, fromLoopback, lanAddresses } from '../fieldkit/server/http.js';
import { CAPACITIES, LIMIT } from '../shared/commander.js';
import { TICK_RATE } from '../shared/sim.js';
import { Profiles, profileKey } from './profiles.js';
import { Game } from './game.js';
import { readyFor } from '../shared/modes.js';
import { MOST, Matches } from './matches.js';
import { Skies } from './skies.js';
import { MapStore, prepare, sharedMaps } from './maps.js';
import { Strain } from './strain.js';
import { Testing } from './testing.js';
import { trial } from './trial.js';
import { versionOf } from './version.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const VERSION_LABEL = versionOf(ROOT);
const MAX_MAP = 1.5 * 1024 * 1024;

// which modes a map the editor sends can be played in; it must be ready for one
function prepared(bytes) { const modes = readyFor(prepare(bytes).map).reverse(); if (!modes.length) throw new Error('The bots can’t play it yet: see what is missing under Ready to play.'); return { modes }; }

export async function createServer({ port = 8080, host, dev = false, map = 'valley', mapsDir = join(ROOT, 'maps'), yours, trustProxy = false, maxPerIp = 8, profilesDir, practice = 0, harmless = false, battle = 0, keeps = false, pauses = false, most = MOST, skies = false, log = () => {} } = {}) {
  const store = new MapStore(mapsDir, undefined, yours), profiles = profilesDir ? new Profiles(profilesDir, log) : null;
  const matches = new Matches(store, { map, dev, most, keeps, pauses, profiles, log, practice, harmless, battle, skies: skies ? new Skies() : null, guarded: true }), { game, testing } = matches.main;
  let sandbox = null, trying = null;
  const strain = dev ? new Strain() : null;
  const dirs = (list, base) => list.map((d) => [`/${base ? base + '/' : ''}${d}/`, join(ROOT, base || '', d)]);
  const statics = createStaticHost({
    mounts: [...dirs(['core', 'wire', 'client', 'input', 'quality', 'gfx', 'audio', 'devtools'], 'fieldkit'), ...dirs(['shared', 'assets', 'vendor']), ['/', join(ROOT, 'public')]],
    dev, log, cacheDir: join(ROOT, '.static-cache'),
    // the worker that makes it an app (public/js/app.js); in dev there is none, so files are always fresh
    sw: dev ? null : { name: 'game03', lazy: ['/assets/', '/music/'], bypass: ['/ws', '/api', '/healthz', '/map/', '/editor.html', '/bench.html', '/play.html'] },   // (the worker answers every page it knows with the launch page, so the game's own must go past it)
    headers: { 'X-Content-Type-Options': 'nosniff' },
  });
  // The editor's calls: only in dev, only from this machine, and only from our own page (another site can't send the header)
  const editor = (req) => dev && fromLoopback(req) && req.headers['x-game03-editor'] === '1';
  const body = (req) => new Promise((ok, no) => { const parts = []; let n = 0; req.on('data', (d) => { n += d.length; if (n > MAX_MAP) { no(new Error('too big')); req.destroy(); } else parts.push(d); }); req.on('end', () => ok(new Uint8Array(Buffer.concat(parts)))); req.on('error', no); });
  const server = http.createServer(async (req, res) => {
    const path = requestPath(req); if (path === null) { res.writeHead(400); return res.end(); }
    try {
      if (path === '/healthz') return sendJson(res, 200, { ok: true });
      if (path === '/api/leaderboard' && req.method === 'GET') {
        res.setHeader('Cache-Control', 'no-store');
        const key = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
        return sendJson(res, 200, game.profiles ? await game.profiles.leaderboard(key) : []);
      }
      if (path === '/api/profile' && req.method === 'GET') {
        res.setHeader('Cache-Control', 'no-store');
        const key = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
        if (!profileKey(key)) return sendJson(res, 401, { error: 'Player key required' });
        if (!game.profiles) return sendJson(res, 503, { error: 'Profiles unavailable' });
        await game.profiles.pending;
        const profile = await game.profiles.read(key);
        const latest = profile.history[0];
        return sendJson(res, 200, { ...profile, currentResult: !!latest && matches.list.some((m) => m.game.battle?.roundId === latest.id) });
      }
      if (path === '/api/version') return sendJson(res, 200, { version: VERSION_LABEL, ...(dev && fromLoopback(req) ? { testing: true } : {}) });
      if (path === '/api/stats') return sendJson(res, 200, { tick: game.tick, players: game.players.size, capacity: game.commander.capacity, bots: game.commander.bots, ...(game.battle ? { people: game.battle.people(), level: game.battle.level, mode: game.battle.push ? 1 : 0, ...(game.battle.push ? { push: { side: game.battle.push.side, sector: game.battle.push.sector, round: game.battle.push.round } } : {}), tickets: game.battle.tickets.slice(1) } : {}), map: game.current.map.meta.name, battle: !!game.battle, loop: loop.live(), maps: store.names('official'), ready: store.ready(), full: matches.full, matches: matches.stats() });
      if (path === '/api/scoreboard') {
        const sides = matches.board(new URL(req.url, 'http://x').searchParams.get('match')); return sendJson(res, sides ? 200 : 404, sides ? { sides } : {});
      }
      if (path === '/api/matches' && req.method === 'POST') {   // a player starts a match (the header keeps other sites from doing it)
        if (req.headers['x-game03-match'] !== '1') return sendJson(res, 404, {}); const m = matches.create(JSON.parse(Buffer.from(await body(req)).toString()), req.headers.authorization?.match(/^Bearer (.+)$/)?.[1]); return sendJson(res, 200, { id: m.id, name: m.name });
      }
      if (path === '/map/current') { res.writeHead(302, { Location: `/map/${game.current.hash}`, 'Cache-Control': 'no-store' }); return res.end(); }   // (the benchmark page)
      const current = path.startsWith('/map/') && matches.list.find((m) => path === `/map/${m.game.current.hash}`)?.game.current; if (current) { const gz = /\bgzip\b/.test(req.headers['accept-encoding'] || ''); res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'public, max-age=31536000, immutable', ...(gz ? { 'Content-Encoding': 'gzip' } : {}) }); return res.end(gz ? current.gz : current.bytes); }
      if (path === '/api/test/things' || path === '/api/test/sandbox') {   // things to put down for testing: behind the same door as the editor
        if (!editor(req)) { res.writeHead(404); return res.end(); }
        const asked = req.method === 'POST' ? JSON.parse(Buffer.from(await body(req)).toString()) : null, tools = path === '/api/test/sandbox' ? sandbox : matches.holds(asked?.token)?.testing || testing;   // (the match he is in)
        if (path === '/api/test/sandbox' && req.method === 'GET') return sendJson(res, 200, { things: testing.list(), rest: sandbox?.resting || 'away', models: sandbox?.models || [], marks: sandbox?.marks || [] });
        if (!tools) return sendJson(res, 409, { said: 'Testing session is not connected' });
        return sendJson(res, 200, req.method === 'POST' ? { ...await tools.ask(asked), rest: tools.resting, models: tools.models, marks: tools.marks } : { things: tools.list(), rest: tools.resting, models: tools.models, marks: tools.marks });
      }
      if (path === '/api/test/strain') {   // what else this computer is busy with (?from=&to=, ms)
        if (!editor(req)) { res.writeHead(404); return res.end(); } const q = new URL(req.url, 'http://x').searchParams; return sendJson(res, 200, strain.between(Number(q.get('from')) || 0, Number(q.get('to')) || Date.now()));
      }
      if (path.startsWith('/api/editor/')) {
        if (!editor(req)) { res.writeHead(404); return res.end(); }
        const [, , , what, name, as] = path.split('/');
        if (what === 'maps' && !name) return sendJson(res, 200, { ...store.list(), ...store.more(), sent: store.sent(), folder: store.yours, playing: game.current.map.meta.name });
        if (what === 'maps' && req.method === 'GET') { const b = store.read(name); res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' }); return res.end(b); }
        if (what === 'maps' && req.method === 'POST') { store.save(name, await body(req)); return sendJson(res, 200, { ok: true }); }
        if (what === 'maps' && req.method === 'DELETE') { store.remove(name); return sendJson(res, 200, { ok: true }); }
        if (what === 'drafts') { if (req.method === 'GET') { const b = store.readDraft(name); res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' }); return res.end(b); } if (req.method === 'DELETE') store.dropDraft(name); else store.draft(name, await body(req)); return sendJson(res, 200, { ok: true }); }
        if (what === 'trial') {   // the map is played by bots, twice at once: Breakthrough for how it goes, Conquest for where all of it is used (trial.js)
          if (req.method === 'POST') { const bytes = await body(req), { modes } = prepared(bytes); trying?.runs.forEach((r) => r.stop()); const t = (trying = { share: modes.map(() => 0), runs: [] }); t.runs = modes.map((mode, i) => trial(bytes, { mode, seed: 1 + i, minutes: 8 }, (v) => { t.share[i] = v; })); Promise.all(t.runs.map((r) => r.done)).then((all) => { t.result = all; }, (e) => { t.error = String(e.message || e); }); }
          if (req.method === 'DELETE') { trying?.runs.forEach((r) => r.stop()); trying = null; }
          return sendJson(res, 200, trying ? { share: trying.share.reduce((a, v) => a + v, 0) / Math.max(1, trying.share.length), result: trying.result, error: trying.error } : {});
        }
        if (what === 'official' && req.method === 'POST') { store.promote(name, as || name); return sendJson(res, 200, { ok: true }); }
        if (what === 'play' && req.method === 'POST') { const next = prepare(store.read(name)); game.setMap(next); sandbox?.game.setMap(prepare(next.bytes)); return sendJson(res, 200, { ok: true }); }
        res.writeHead(404); return res.end();
      }
    } catch (e) { return sendJson(res, 400, { ok: false, error: e.code === 'ENOENT' ? 'no such map' : String(e.message || e) }); }
    statics.serve(req, res, path);
  });
  // fieldkit accepts one path per upgrade listener. Route the dev-only socket
  // separately so practice has its own map, players, timer and no profile store.
  const live = dev ? new EventEmitter() : server, lab = new EventEmitter();
  if (dev) server.on('upgrade', (req, socket, head) => {
    const local = requestPath(req) === '/ws/testing' && fromLoopback(req);
    (local ? lab : live).emit('upgrade', req, socket, head);
  });
  const sockets = attachWebSockets(live, { path: '/ws', maxPerIp, trustProxy, maxPayload: 4096, onConnection: (ws) => matches.connect(ws) });
  const practiceSockets = dev && attachWebSockets(lab, {
    path: '/ws/testing', maxPerIp: 1, maxPayload: 4096,
    verify: req => !req.headers.origin || ['http://', 'https://'].some(prefix => req.headers.origin === prefix + req.headers.host),
    onConnection(ws) {
      const session = new Game(prepare(game.current.bytes), { log, battle: battle || 16, guarded: true });
      sandbox = new Testing(session);
      sandbox.solo();
      session.connect(ws);
      ws.on('close', () => { if (sandbox?.game === session) sandbox = null; });
    },
  });
  const loop = startLoop({ rate: TICK_RATE, step: () => {
    // Solo practice should not also simulate an empty server's bot battle.
    if (!sandbox || sockets.conns.size || matches.list.some((m) => matches.people(m))) matches.update();
    sandbox?.game.update();
  }, bytes: () => matches.list.reduce((n, m) => n + m.game.stats.bytesTotal, 0), log });
  await new Promise((ok, no) => { server.once('error', no); server.listen(port, host, ok); });
  return { game, matches, server, port: server.address().port, close: () => new Promise((done) => { trying?.runs.forEach((r) => r.stop()); loop.stop(); strain?.stop(); for (const c of sockets.conns) c.terminate(); if (practiceSockets) for (const c of practiceSockets.conns) c.terminate(); server.close(done); server.closeAllConnections?.(); }) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const dev = process.argv.includes('--dev'), E = process.env;
  const srv = await createServer({ port: Number(E.PORT) || 8080, yours: sharedMaps(ROOT), host: E.HOST || (dev ? '127.0.0.1' : undefined), dev, keeps: true, skies: true, pauses: dev && E.KEEP !== '1', most: Math.max(1, Number(E.MATCHES) || MOST), profilesDir: E.PROFILES_DIR || join(ROOT, '.profiles'), map: E.MAP || null, trustProxy: E.TRUST_PROXY === '1', maxPerIp: Number(E.MAX_CONN_PER_IP) || 8, battle: Number(E.BOTS ?? LIMIT) ? CAPACITIES.find((n) => n >= Number(E.BOTS ?? LIMIT)) ?? LIMIT : 0, practice: Number(E.PRACTICE ?? (Number(E.BOTS ?? 32) ? 0 : 8)), log: console.log });
  console.log(`Game03: http://localhost:${srv.port}${dev ? `\nMap editor: http://localhost:${srv.port}/editor.html\nFrame rate test: http://localhost:${srv.port}/bench.html` : ''}`);
  if (!dev) for (const a of lanAddresses(srv.port)) console.log(`On your network: ${a.url}`);
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => srv.close().then(() => process.exit(0)));
}
