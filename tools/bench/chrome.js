// Headless Chrome, driven over its debugging socket. CHROME names the browser if it isn't found.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SIZE = [480, 270];   // the picture when it is only counted: the same on every computer, or triangles can't be compared
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const within = async (what, ms, f) => { const t = Date.now(); for (;;) { const v = await f(); if (v) return v; if (Date.now() - t > ms) throw new Error(`${what}: nothing after ${ms / 1000} s`); await wait(50); } };
export function findChrome() { const c = [process.env.CHROME, '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find((p) => p && existsSync(p)); if (!c) throw new Error('Chrome not found: set CHROME to its path'); return c; }
// real: on this computer's own graphics chip, at the size of its screen; otherwise drawn by the processor, very small, which counts the same.
// then(page) is given { go(url), run(code), call(method, params), picture() }; the browser is closed when it is done, whatever happens.
export async function withChrome({ real = false }, then) {
  const dir = mkdtempSync(join(tmpdir(), 'g3-bench-')), size = real ? ['--window-size=1440,900', '--force-device-scale-factor=2'] : [`--window-size=${SIZE}`, '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
  const ch = spawn(findChrome(), ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', ...size, ...(process.env.CI ? ['--no-sandbox'] : []), 'about:blank'], { stdio: 'ignore' }), gone = new Promise((r) => ch.once('exit', r));
  try {
    const file = join(dir, 'DevToolsActivePort'), dbg = await within('Chrome', 20000, () => existsSync(file) && readFileSync(file, 'utf8').split('\n')[0]);
    const page = (await (await fetch(`http://127.0.0.1:${dbg}/json`)).json()).find((t) => t.type === 'page'), ws = new WebSocket(page.webSocketDebuggerUrl), calls = new Map(); let n = 0;
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('no debugging socket')); }); ws.onmessage = (e) => { const m = JSON.parse(e.data); calls.get(m.id)?.(m.result); calls.delete(m.id); };
    const call = (method, params = {}) => new Promise((r) => { calls.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
    const run = async (expression) => { const r = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r?.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r?.result?.value; };
    // the window asked for is not the picture one gets (500x183 on a Mac, another on Linux), and its shape decides how much is in view: so it is set here
    if (!real) await call('Emulation.setDeviceMetricsOverride', { width: SIZE[0], height: SIZE[1], deviceScaleFactor: 1, mobile: false });
    const out = await then({ call, go: (url) => call('Page.navigate', { url }), run, picture: async () => Buffer.from((await call('Page.captureScreenshot', { format: 'jpeg', quality: 85 })).data, 'base64') }); ws.close(); return out;
  } finally { ch.kill(); await Promise.race([gone, wait(5000)]); try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* the system's temp folder clears it */ } }
}
