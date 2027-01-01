// Bots play whole battles on several maps at once, as fast as the computer can, and the referee (server/referee.js) tells what a player would call broken.
//   npm run battles                     every official map three times, and two maps made fresh (islands, and land alone), about two minutes
//   npm run battles -- valley-4 ocean   these maps only, by name, official or your own
//   npm run battles -- --seed 7         other luck, other fresh maps; --minutes 12   longer ones
// Ends with 1 if anything was found. Run it after any change to bots, vehicles, physics of movement, modes or maps
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
// maps made from a seed, so that what is built is never tried on known land alone
const FRESH = { islands: { kind: 'islands' }, land: { kind: 'inland' } };

if (isMainThread) {
  const args = process.argv.slice(2), names = [], opt = { seed: 1, minutes: 7 }; for (let i = 0; i < args.length; i++) { if (args[i].startsWith('--')) { const k = args[i].slice(2), v = Number(args[++i]); if (!(k in opt) || !(v > 0)) throw new Error(`unknown: ${args[i - 1]} ${args[i] ?? ''}`); opt[k] = v; } else names.push(args[i]); }
  const { sharedMaps } = await import('../server/maps.js'), yours = sharedMaps(ROOT), find = (n) => { const p = [join(ROOT, 'maps/official'), ...(yours ? [join(yours, 'custom')] : []), join(ROOT, 'maps/custom')].map((d) => join(d, `${n}.g3map`)).find(existsSync); if (!p) throw new Error(`there is no map ${n}`); return p; };
  const official = readdirSync(join(ROOT, 'maps/official')).filter((n) => n.endsWith('.g3map')).map((n) => n.slice(0, -6)), jobs = []; for (const n of names.length ? names : official) for (const [k, mode] of [[0, 1], [1, 1], [2, 0]]) jobs.push({ name: n, file: find(n), mode, seed: opt.seed + k });
  if (!names.length) for (const n of Object.keys(FRESH)) jobs.push({ name: `fresh ${n}`, fresh: n, mode: 1, seed: opt.seed });
  const t0 = Date.now(), out = []; let bad = 0; const one = (job) => new Promise((ok) => { let res = null; const w = new Worker(fileURLToPath(import.meta.url), { workerData: { ...job, minutes: opt.minutes } }); w.on('message', (m) => { res = m; }); w.on('error', (e) => { res = { found: [{ what: `it stopped: ${e.message}`, x: 0, z: 0, s: 0, more: '' }] }; }); w.on('exit', () => { const r = res || { found: [{ what: 'it stopped without a word', x: 0, z: 0, s: 0, more: '' }] }; out.push(r); bad += r.found.length;
    console.log(`${r.found.length ? '✗' : '✓'} ${job.name}, ${job.mode ? 'Breakthrough' : 'Conquest'}, seed ${job.seed}${r.mins ? `: ${r.mins} min, ${r.falls} falls, ${r.flags} flags, ${r.drops} rope stops with ${r.ropes} down, ${r.roofs} roofs, ${r.windows} windows, lost ${Object.entries(r.lost).map(([k, v]) => `${v} ${k}`).join(', ') || 'nothing'}` : ''}`); for (const f of r.found) console.log(`    ${f.s} s: ${f.what} at ${f.x}, ${f.z}${f.more ? ` (${f.more})` : ''}`); ok(); }); });
  const queue = [...jobs]; await Promise.all(Array.from({ length: Math.min(4, Math.max(1, availableParallelism() - 3)) }, async () => { while (queue.length) await one(queue.shift()); }));
  console.log(`${jobs.length} battles in ${Math.round((Date.now() - t0) / 1000)} s: ${bad ? `${bad} things to look at` : 'nothing wrong'}`); process.exit(bad ? 1 : 0);
} else {
  const { Game } = await import('../server/game.js'), { prepare } = await import('../server/maps.js'), { Referee } = await import('../server/referee.js'), { TICK_RATE } = await import('../shared/sim.js'), { fresh, file, mode, minutes, seed } = workerData; let bytes;
  if (fresh) { const { generate, encodeMap, quantize } = await import('../shared/terrain.js'), { arrange } = await import('../shared/lay.js'), { readyFor } = await import('../shared/modes.js'); for (let t = 0; t < 6 && !bytes; t++) { const k = seed * 101 + t * 7919, m = generate({ ...FRESH[fresh], seedLand: k, seedSea: k + 1, seedPlace: k + 2 }); quantize(m); arrange(m, m.meta.params); if (readyFor(m).includes(mode)) bytes = encodeMap(m); } if (!bytes) throw new Error('no land fit for a battle in six tries'); } else bytes = readFileSync(file);
  let n = seed; const luck = () => { n = (n * 1103515245 + 12345) & 0x7fffffff; return n / 0x7fffffff; }, faults = new Set(), g = new Game(prepare(new Uint8Array(bytes)), { battle: 32, luck, guarded: true, log: (t, e) => { if (/fault/.test(t)) faults.add(`${t.replace(/\(\d+ times\)/, '').trim()}: ${e?.stack?.split('\n').slice(0, 2).join(' ') || ''}`); } });
  g.battle.start(1, mode); const ref = new Referee(g); for (let i = 0, end = minutes * 60 * TICK_RATE; i < end && !g.battle.winner; i++) { g.update(); ref.look(); }
  for (const f of faults) ref.say('a fault', { x: 0, z: 0 }, f); parentPort.postMessage(ref.end()); g.close?.(); setTimeout(() => process.exit(0), 50);
}
