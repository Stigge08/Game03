// One command for the health of the repo. Rules: tools/check/rules.js.
//   npm run check           the rules, and whether a server starts and hands out every page and module: a few seconds. After every change
//   npm run check:all       the same, then all tests, the engine's tests, battles of bots and the benchmark: about five minutes. Before a merge
//   npm run check:report    the maintenance agent's longer look: what nobody uses, twins, sizes, old branches. It never fails and never deletes
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readCode } from './check/code.js';
import { REPORT, RULES } from './check/rules.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const LOCK = process.platform === 'win32' ? join(tmpdir(), 'game03-gpu.lock') : '/tmp/game03-gpu.lock';   // (one heavy run at a time on a computer: everybody who works here takes it)
const git = (...a) => { try { return execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'ignore'] }).trimEnd(); } catch { return ''; } };
const lines = (t) => (t ? t.split('\n') : []);

// everything the rules ask about
export function look(root = ROOT) {
  const mine = (f) => !/^maps\/(custom|drafts|backups)\//.test(f) && existsSync(join(root, f)) && statSync(join(root, f)).isFile() && f !== 'vendor';
  const files = lines(git('ls-files', '-co', '--exclude-standard')).filter(mine), read = (f) => readFileSync(join(root, f), 'utf8'), set = new Set(files);
  const { all, broken } = readCode(root, files.filter((f) => /\.m?js$/.test(f) && !/^(fieldkit|assets)\//.test(f)));
  const engine = readCode(root, files.filter((f) => /^fieldkit\/.*\.js$/.test(f))); engine.all.forEach((a, f) => { a.lacks = a.unused = []; });
  const main = git('merge-base', 'HEAD', 'origin/main') || git('merge-base', 'HEAD', 'main'), fresh = lines(git('ls-files', '-o', '--exclude-standard')).filter((f) => set.has(f));
  const changed = main ? [...new Set([...lines(git('diff', '--name-only', main)), ...fresh])].filter((f) => !/^maps\/custom\//.test(f)) : [], added = []; let file = '';
  if (main) for (const l of lines(git('diff', '-U0', main, '--', '*.js'))) { if (l.startsWith('+++ ')) file = l.slice(6); else if (l[0] === '+') added.push({ file, text: l.slice(1) }); }
  for (const f of fresh) if (/\.js$/.test(f)) for (const text of read(f).split('\n')) added.push({ file: f, text });
  return { root, files, code: new Map([...all, ...engine.all]), broken, changed, added, has: (f) => set.has(f) || existsSync(join(root, f)), pack: JSON.parse(read('package.json')),
    pages: new Map(files.filter((f) => /^public\/.*\.(html|webmanifest|css)$/.test(f)).map((f) => [f, read(f)])), docs: new Map(files.filter((f) => /\.md$/.test(f) && !/^(fieldkit|assets)\/.+\/|^fieldkit\//.test(f)).map((f) => [f, read(f)])),
    hashes: lines(git('ls-files', '-s')).map((l) => ({ hash: l.split(' ')[1], file: l.split('\t')[1] })) };
}

function tell(list, project) {
  let bad = 0;
  for (const [name, rule] of Object.entries(list)) {
    const found = rule(project), sure = found.filter((f) => f.sure); bad += sure.length; console.log(`${sure.length ? '✗' : found.length ? '·' : '✓'} ${name}`);
    for (const f of found.slice(0, 40)) console.log(`    ${f.at}: ${f.say}`); if (found.length > 40) console.log(`    and ${found.length - 40} more`);
  }
  return bad;
}

// There is no build: what goes out is what lies here. So instead of a build, a server as it runs for players is started and asked for every page and every module they lead to
async function serves() {
  const { createServer } = await import('../server/index.js'), srv = await createServer({ port: 0, host: '127.0.0.1', battle: 32, keeps: true, skies: true, log: () => {} }), base = `http://127.0.0.1:${srv.port}`, seen = new Set(), bad = [];
  const ask = async (url, by) => {
    if (seen.has(url)) return; seen.add(url); const r = await fetch(base + url), text = await r.text(), type = r.headers.get('content-type') || '', code = /\.js$/.test(url);
    if (!r.ok || (code && !/javascript/.test(type))) { bad.push(`${url} (asked for by ${by}): ${r.status} ${type}`); return; }
    const next = code ? [...text.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1]) : [...text.matchAll(/(?:src|href)="(\/[^"?#]+\.(?:js|css|webmanifest))/g)].map((m) => m[1]);
    await Promise.all(next.filter((n) => /^[./]/.test(n)).map((n) => ask(new URL(n, base + url).pathname, url)));
  };
  try { for (const page of ['/', '/play.html', '/bench.html']) await ask(page, 'the check'); const s = await (await fetch(`${base}/api/stats`)).json(); if (!s.map) bad.push('/api/stats tells of no map'); } finally { await srv.close(); }
  console.log(`${bad.length ? '✗' : '✓'} A server starts and hands out ${seen.size} pages and modules`); bad.forEach((b) => console.log(`    ${b}`)); return bad.length;
}

const run = (name, args) => new Promise((done) => {
  const t = Date.now(), c = spawn(process.execPath, args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] }); let said = ''; c.stdout.on('data', (d) => { said += d; }); c.stderr.on('data', (d) => { said += d; });
  c.on('close', (code) => { const tap = lines(said), fails = tap.filter((l) => /^\s*not ok|^\s*error: /.test(l)), passed = tap.find((l) => /^# pass/.test(l)); console.log(`${code ? '✗' : '✓'} ${name}${passed ? `: ${passed.slice(7)} passed` : ''}, ${Math.round((Date.now() - t) / 1000)} s`); if (code) console.log((fails.length ? fails : tap.slice(-30)).map((l) => `    ${l}`).join('\n')); done(code ? 1 : 0); });
});

// the slow ones. Tests in three parts side by side; the benchmark alone, or its numbers are wrong
async function slow() {
  try { mkdirSync(LOCK); } catch { console.log(`✗ Somebody else is running something heavy on this computer (${LOCK}). Try again when it is gone.`); return 1; }
  const free = () => { try { rmdirSync(LOCK); } catch { /* gone */ } }; process.on('exit', free); for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(1));
  const part = (k) => run(`Tests, part ${k} of 3`, ['--test', `--test-shard=${k}/3`, '--test-concurrency=2', 'test/*.test.js']); let bad = (await Promise.all([part(1), part(2), part(3)])).reduce((a, b) => a + b);
  bad += await run('The engine’s tests', ['--test', 'fieldkit/test/*.test.js']); bad += await run('Battles of bots on every official map', ['tools/battles.js']); bad += await run('Benchmark, 32 players', ['tools/bench/run.js']); return bad;
}

// branches and copies of the project that are only in the way
function leftovers() {
  const merged = lines(git('branch', '--merged', 'main', '--format=%(refname:short)')).filter((b) => b !== 'main'), all = lines(git('branch', '--format=%(refname:short)')), open = all.filter((b) => b !== 'main' && !merged.includes(b));
  console.log(`· Branches: ${all.length}, of which ${merged.length} are on main already and can go (git branch -d)`); for (const b of open) console.log(`    not on main: ${b}, ${git('log', '-1', '--format=%cd, %s', '--date=short', b)}`);
  const trees = git('worktree', 'list', '--porcelain').split('\n\n').map((t) => ({ dir: /^worktree (.*)/.exec(t)?.[1], branch: /branch refs\/heads\/(.*)/.exec(t)?.[1] })).filter((t) => t.dir && existsSync(t.dir)).slice(1);
  console.log(`· Copies of the project (worktrees): ${trees.length}`); for (const t of trees) { let dirty = 0; try { dirty = lines(execFileSync('git', ['status', '--short'], { cwd: t.dir, encoding: 'utf8' }).trimEnd()).length; } catch { /* unreadable */ } console.log(`    ${t.dir}: ${t.branch ? (merged.includes(t.branch) ? 'on main' : 'NOT on main') : 'no branch'}${dirty ? `, ${dirty} files not committed: look before you remove it` : ''}`); }
}

async function main(how) {
  const t = Date.now(), project = look();
  if (how === 'report') { console.log('For somebody to judge: a name may be put together while running, or belong to work that is under way. Nothing here is a reason to delete by itself.\n'); tell(REPORT, project); leftovers(); return 0; }
  let bad = tell(RULES, project); if (!project.broken.length) bad += await serves(); console.log(`\n${bad ? `${bad} to put right` : 'All well'}, ${((Date.now() - t) / 1000).toFixed(1)} s`);
  if (how === 'all' && !bad) { console.log(''); bad = await slow(); console.log(`\n${bad ? 'Not ready to merge' : 'Ready to merge, once you have looked at it in the game'}`); } return bad ? 1 : 0;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(await main(process.argv[2]));
