// Run one GPU fight at a time so the two bases do not compete for the same frame.
import { demolition } from './village.js';
import { decodeMap } from '../../shared/terrain.js';
import { fork } from 'node:child_process';
import { withChrome, within } from './chrome.js';

const seconds = Number(process.argv[2] ?? 30);
// (MAP=<name> before the command: another map)  both bases; everyone and four cars close together; a wood on fire by lamplight in a night storm; split screen; four full cars side by side
const cases = ['base=1&hour=9&weather=snow', 'base=2&hour=23&weather=storm', 'crowd=0.35', 'at=village&fire=120&street&hour=23&weather=storm', 'split=vertical&timed', 'full'];
const selected = process.argv[3] === 'village' ? ['village'] : process.argv[3] === undefined ? cases : [cases[Number(process.argv[3]) - 1]];
if (![30, 300, 600].includes(seconds) || !selected[0]) throw new Error('Expected duration (30, 300 or 600 seconds) and optional scenario (1 to 6, or village)');
const child = fork(new URL('./server-child.js', import.meta.url), { env: { ...process.env, MAP: process.env.MAP || 'valley' } });
let port;
child.on('message', (m) => { port = m.port; });
try {
  await within('server', 15000, () => port);
  for (const scene of selected) await withChrome({ real: true }, async ({ go, run, call }) => {
    await call('Page.enable');
    await call('Page.addScriptToEvaluateOnNewDocument', { source: `
      window.faults = [];
      addEventListener('error', e => faults.push(e.message));
      addEventListener('unhandledrejection', e => faults.push(String(e.reason)));
      const report = console.error;
      console.error = (...args) => { faults.push(args.join(' ')); report(...args); };
    ` });
    const check = (expression) => run(`window.BENCH?.error || window.faults?.[0] || (${expression})`).then((value) => {
      if (typeof value === 'string') throw new Error(value);
      return value;
    });
    await go(`http://127.0.0.1:${port}/bench.html?war=1&${scene}`);
    const button = `document.querySelector('[data-s="${seconds}"]')`;
    await within('loading', 150000, () => check(`${button}?.disabled === false`));
    if (scene === 'village') {
      const map = decodeMap(await (await fetch(`http://127.0.0.1:${port}/map/current`)).arrayBuffer());
      const { events, ...timing } = demolition(map);
      console.log(JSON.stringify(timing));
      await run(`window.demolition = ${JSON.stringify(events)}; void 0`);
    }
    await run(`${button}.click()`);
    const result = await within(scene, (seconds + 90) * 1000, () => check('window.RESULT'));
    console.log(JSON.stringify({ scene, ...result }));
    if (result.hidden) throw new Error('Chrome hid the benchmark during the run');
    if (scene === 'village' && (result.village?.frames !== 360 || result.village.pending)) throw new Error('Incomplete demolition replay');
  });
} finally { if (child.connected) child.send('quit'); }
