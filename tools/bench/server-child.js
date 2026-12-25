// The server under test, in a process of its own: reports how long its work takes per tick when asked.
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { createServer } from '../../server/index.js';
const srv = await createServer({ port: 0, host: '127.0.0.1', maxPerIp: 64, dev: true, harmless: true, ...(process.env.MAP ? { map: process.env.MAP } : {}) }), { game } = srv, lag = monitorEventLoopDelay({ resolution: 5 });
let ms = 0, ticks = [], from = null;
const timed = (name, after) => { const f = game[name].bind(game); game[name] = (...a) => { const t = performance.now(); try { return f(...a); } finally { ms += performance.now() - t; after?.(); } }; };
timed('message'); timed('update', () => { if (from) ticks.push(ms); ms = 0; });   // (a tick's work: the inputs since the last, then the tick)
process.on('message', (m) => {
  if (m === 'start') { ticks = []; lag.enable(); lag.reset(); from = { at: performance.now(), tick: game.tick, bytes: game.stats.bytesTotal }; process.send({ started: true }); }
  if (m === 'stop') { const s = (performance.now() - from.at) / 1000, v = ticks.sort((a, b) => a - b); process.send({ result: { players: game.players.size, tickMs: v.reduce((a, b) => a + b, 0) / v.length, tickP99Ms: v[Math.floor(v.length * 0.99)], tickRate: (game.tick - from.tick) / s, kbPerPlayer: (game.stats.bytesTotal - from.bytes) / 1024 / s / game.players.size, loopLagP99Ms: lag.percentile(99) / 1e6, memoryMb: process.memoryUsage().rss / 1048576 } }); from = null; }
  if (m === 'quit') process.exit(0);
});
process.on('disconnect', () => process.exit(0)); process.send({ port: srv.port });
