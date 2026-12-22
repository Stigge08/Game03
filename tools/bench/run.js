// The 32-player benchmark:  npm run bench  [-- --out result.json --compare other.json --summary file.md --seconds 15]
//   server   a real server with 32 connected players in the scripted fight: work per tick, bandwidth, prediction
//   browser  the same fight drawn in headless Chrome: draw calls, triangles, time to animate (not fps: that needs a
//            real graphics card, so open /bench.html on the computer in question)
// Fails when a number breaks its budget (budgets.json). CHROME names the browser if it isn't found.
import { fork, spawn } from 'node:child_process';
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir, cpus } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeMap } from '../../shared/terrain.js';
import { Client } from '../../public/js/net.js';
import { SOLDIERS, orders } from '../../public/js/bench-script.js';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; }, wait = (ms) => new Promise((r) => setTimeout(r, ms)), here = fileURLToPath(new URL('.', import.meta.url));
const within = async (what, ms, f) => { const t = Date.now(); for (;;) { const v = await f(); if (v) return v; if (Date.now() - t > ms) throw new Error(`${what}: nothing after ${ms / 1000} s`); await wait(50); } };
const child = fork(join(here, 'server-child.js'), { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] }), said = {}; child.on('message', (m) => Object.assign(said, m)); child.on('exit', (c) => { said.dead = `the server stopped (${c})`; });

async function serverTest(port, seconds) {
  const base = `127.0.0.1:${port}`; let map = null; const team = [];
  for (let i = 0; i < SOLDIERS; i++) { const c = new Client({ url: `ws://${base}/ws`, onMap: async (h) => { map ??= fetch(`http://${base}/map/${h}`).then((r) => r.arrayBuffer()).then(decodeMap); c.ready(h, await map); } }); c.connect(`Bench ${i + 1}`); team.push(c); }
  await within('32 players joining', 20000, () => team.every((c) => c.alive));
  let tick = 0, worst = 0, next = performance.now(), on = true, watch = false;
  const drive = async () => { while (on) { const now = performance.now(); if (now - next > 250) next = now; while (next <= now) { team.forEach((c, i) => c.input(orders(i, tick))); if (watch) for (const c of team) worst = Math.max(worst, c.error || 0); tick++; next += 1000 / 60; } await wait(4); } }, driving = drive();
  await wait(3000); watch = true; child.send('start'); await wait(seconds * 1000); child.send('stop'); const r = await within('the server', 5000, () => said.result); on = false; await driving; team.forEach((c) => c.close());
  return { ...r, correctionCm: worst * 100 };
}
function findChrome() { const c = [process.env.CHROME, '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find((p) => p && existsSync(p)); if (!c) throw new Error('Chrome not found: set CHROME to its path'); return c; }
async function browserTest(port) {   // driven over Chrome's debugging socket
  const dir = mkdtempSync(join(tmpdir(), 'g3-bench-')), ch = spawn(findChrome(), ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--window-size=480,270', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', ...(process.env.CI ? ['--no-sandbox'] : []), 'about:blank'], { stdio: 'ignore' }), gone = new Promise((r) => ch.once('exit', r));
  try {
    const file = join(dir, 'DevToolsActivePort'), dbg = await within('Chrome', 20000, () => existsSync(file) && readFileSync(file, 'utf8').split('\n')[0]);
    const page = (await (await fetch(`http://127.0.0.1:${dbg}/json`)).json()).find((t) => t.type === 'page'), ws = new WebSocket(page.webSocketDebuggerUrl), calls = new Map(); let n = 0;
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('no debugging socket')); }); ws.onmessage = (e) => { const m = JSON.parse(e.data); calls.get(m.id)?.(m.result); calls.delete(m.id); };
    const call = (method, params = {}) => new Promise((r) => { calls.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
    await call('Page.navigate', { url: `http://127.0.0.1:${port}/bench.html?frames=24` });
    const r = await within('the page', 150000, async () => (await call('Runtime.evaluate', { expression: 'window.BENCH', returnByValue: true }))?.result?.value); ws.close(); if (r.error) throw new Error(r.error); return r;
  } finally { ch.kill(); await Promise.race([gone, wait(5000)]); try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* the system's temp folder clears it */ } }
}

const result = { machine: `${cpus()[0]?.model.trim()} x${cpus().length}, Node ${process.versions.node}` }; let failed = false;
try {
  const port = await within('the server', 15000, () => { if (said.dead) throw new Error(said.dead); return said.port; });
  // one after the other: together they would slow each other down and the timings would mean nothing
  result.server = await serverTest(port, Number(arg('seconds', 15))); result.browser = await browserTest(port);
} finally { if (child.connected) child.send('quit'); }
for (const part of ['server', 'browser']) for (const [k, v] of Object.entries(result[part])) if (typeof v === 'number') result[part][k] = Math.round(v * 1000) / 1000;

const { budgets } = JSON.parse(readFileSync(join(here, 'budgets.json'), 'utf8')), cmp = arg('compare'), old = cmp && existsSync(cmp) ? JSON.parse(readFileSync(cmp, 'utf8')) : null, show = (v) => (v === undefined ? '-' : v >= 1000 ? Math.round(v).toLocaleString('en') : String(Math.round(v * 100) / 100));
const rows = budgets.map((b) => { const v = result[b.part][b.key], o = old?.[b.part]?.[b.key], ok = b.min !== undefined ? v >= b.min : v <= b.max; if (!ok) failed = true; return [ok ? 'ok' : '**over budget**', b.what, show(v), b.min !== undefined ? `at least ${show(b.min)}` : `at most ${show(b.max)}`, ...(old ? [show(o), o ? `${v >= o ? '+' : ''}${((v / o - 1) * 100).toFixed(0)}%` : '-'] : [])]; });
const head = ['', 'Measure', 'Now', 'Budget', ...(old ? ['main', 'Change'] : [])], md = `## 32-player benchmark: ${failed ? 'over budget' : 'within budget'}\n\n${[head, head.map(() => '---'), ...rows].map((r) => `| ${r.join(' | ')} |`).join('\n')}\n\nMeasured on ${result.machine}. Counts are exact; times vary by machine, so compare them only within one run. Real frame rates: open \`/bench.html\` on the computer you care about.\n`;
console.log(md); if (arg('out')) writeFileSync(arg('out'), JSON.stringify(result, null, 2)); if (arg('summary')) appendFileSync(arg('summary'), md);
process.exit(failed ? 1 : 0);
