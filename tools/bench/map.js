// A tour of a map:  npm run bench:map  [-- --map valley --hour 7 --weather storm --real --pictures folder --out result.json --summary file.md --only "Wood 1"]
// npm run bench draws the fight at the spawn. This draws the same 32 soldiers and four cars wherever the map is likely to be
// heaviest (places.js), looking all round. Where that is most, the whole fight is drawn as npm run bench does it, and its busiest
// picture is held against the limits in budgets.json.
//   --real       also how long a picture takes on this computer's graphics chip: close what else draws, and keep it short, it heats up
//   --hour 7 --weather storm   at that hour, in that weather; otherwise as npm run bench: the match's first minutes
//   --pictures   the heaviest view of each place, to see what it is
import { fork } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeMap } from '../../shared/terrain.js';
import { withChrome, within } from './chrome.js';
import { placesOf } from './places.js';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; }, has = (n) => process.argv.includes(`--${n}`), here = fileURLToPath(new URL('.', import.meta.url)), real = has('real'), pictures = arg('pictures'), n0 = (v) => Math.round(v).toLocaleString('en');
const { budgets } = JSON.parse(readFileSync(join(here, 'budgets.json'), 'utf8')), most = (key) => budgets.find((b) => b.part === 'browser' && b.key === key).max, TRIS = most('trianglesMax'), DRAWS = most('drawsMax');
const child = fork(join(here, 'server-child.js'), { stdio: ['ignore', 'ignore', 'inherit', 'ipc'], env: { ...process.env, MAP: arg('map', 'valley') } }); let port = 0, dead = null; child.on('message', (m) => { if (m.port) port = m.port; }); child.on('exit', (c) => { dead = `the server stopped (${c})`; });
let rows, parts, pixels, gpu; const fights = [], control = [], WORST = 4;   // control: the spawn's own time, again and again; when it wanders, the computer was busy and no time is worth anything
try {
  await within('the server', 15000, () => { if (dead) throw new Error(dead); return port; }); const map = decodeMap(await (await fetch(`http://127.0.0.1:${port}/map/current`)).arrayBuffer()), places = placesOf(map).filter((p) => !arg('only') || arg('only').split(',').includes(p.name)); if (pictures) mkdirSync(pictures, { recursive: true });
  await withChrome({ real }, async ({ go, run, picture }) => {
    await go(`http://127.0.0.1:${port}/bench.html?tour${['hour', 'weather'].map((k) => (arg(k) ? `&${k}=${arg(k)}` : '')).join('')}`); const r = await within('the page', 150000, () => run('window.BENCH')); if (r.error) throw new Error(r.error); rows = [];
    for (const [i, p] of places.entries()) { if (real && i % 4 === 0) control.push((await run(`tour.visit(${JSON.stringify({ name: 'Spawn', x: map.meta.spawn.x, z: map.meta.spawn.z })}, true)`)).ms); const o = await run(`tour.visit(${JSON.stringify(p)}, ${real})`); rows.push(o); console.error(`${o.name}: ${n0(o.tris)} triangles`); if (pictures) writeFileSync(join(pictures, `${o.name.replace(/\W+/g, '-').toLowerCase()}.jpg`), await picture()); }
    for (const o of [...rows].sort((a, b) => b.tris - a.tris).slice(0, WORST)) { const r = await run(`tour.battle(${JSON.stringify({ x: o.x, z: o.z, way: o.way })}, 24)`); fights.push({ name: o.name, ...r }); console.error(`${o.name}, the whole fight: ${n0(r.tris)} triangles`); } pixels = await run('tour.pixels()'); gpu = await run('tour.gpu()'); const top = rows.reduce((a, b) => (b.tris > a.tris ? b : a)); await run(`tour.visit(${JSON.stringify({ name: top.name, x: top.x, z: top.z, up: top.up, pitch: top.pitch })}, false)`); parts = { at: top.name, ...(await run('tour.parts()')) };
  });
} finally { if (child.connected) child.send('quit'); }
const over = [...fights.filter((o) => o.tris > TRIS || o.draws > DRAWS), ...rows.filter((o) => (o.tris > TRIS || o.drawsMax > DRAWS) && !fights.some((f) => f.name === o.name))], bad = (o) => over.some((q) => q.name === o.name) ? '**over**' : 'ok', steady = !real || Math.max(...control) < Math.min(...control) * 1.15, head = ['', 'Place', 'Triangles, heaviest way', 'lightest way', 'Draw calls', 'Looking', ...(real ? ['ms a picture', 'of it our own'] : []), 'Trees within 70 m'];
const md = `## A tour of ${arg('map', 'valley')}: ${over.length ? `over the limit at ${over.map((o) => o.name).join(', ')}` : 'within the limits everywhere'}\n\nLimits: ${n0(TRIS)} triangles, ${n0(DRAWS)} draw calls.\n\n### The whole fight, where the view is heaviest\n\n|  | Place | Triangles, busiest picture | Share of the limit | Draw calls |\n| --- | --- | --- | --- | --- |\n${fights.map((o) => `| ${[bad(o), o.name, n0(o.tris), `${Math.round(o.tris / TRIS * 100)}%`, o.draws].join(' | ')} |`).join('\n')}\n\n### One moment of it, looking all round\n\n| ${head.join(' | ')} |\n| ${head.map(() => '---').join(' | ')} |\n${[...rows].sort((a, b) => b.tris - a.tris).map((o) => `| ${[bad(o), o.name, n0(o.tris), n0(o.least), o.drawsMax, `${o.way}°`, ...(real ? [o.ms, o.own] : []), o.trees ?? ''].join(' | ')} |`).join('\n')}\n\nThe heaviest view (${parts.at}) without each part: ${Object.entries(parts).filter(([k]) => k !== 'at').map(([k, v]) => `${k} ${n0(v)}`).join(', ')}.\n\nMeasured on ${cpus()[0]?.model.trim()}, Node ${process.versions.node}${real ? `, ${gpu}, ${pixels}` : ''}. Counts are exact.${real ? ` The same view at the spawn took ${control.join(', ')} ms: ${steady ? 'steady, so the times can be compared' : '**the computer was busy with something else, so the times mean nothing**'}.` : ''}\n`;
console.log(md); if (arg('out')) writeFileSync(arg('out'), JSON.stringify({ map: arg('map', 'valley'), rows, fights, parts, ...(real ? { gpu, pixels, control } : {}) }, null, 2)); if (arg('summary')) appendFileSync(arg('summary'), md);
process.exit(over.length ? 1 : 0);
