// The two repos this game takes things from, pinned in sources.json:
//   npm run update-engine [-- <commit>]    fieldkit/ from its repo (newest, or that commit)
//   npm run update-assets [-- <commit>]    the finished exports from the Game Asset Workbench
//   npm run check-engine                   says whether fieldkit/ is exactly what was pinned
// Nothing is committed: look at `git diff`, run the tests, then commit. fieldkit/ is never edited here, so an update
// that would throw away edits stops instead.
import { readFileSync, writeFileSync, readdirSync, rmSync, mkdtempSync, cpSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), FILE = join(ROOT, 'sources.json');
// a fingerprint of a folder's text and names, the same whatever line endings git checked out
export function fingerprint(dir) {
  const h = createHash('sha256'), walk = (d, rel) => { for (const f of readdirSync(d).sort()) { if (f === '.git' || f === '.gitignore') continue; const p = join(d, f), r = `${rel}/${f}`; if (statSync(p).isDirectory()) walk(p, r); else h.update(r).update(readFileSync(p, 'latin1').replace(/\r\n/g, '\n'), 'latin1'); } };
  walk(dir, ''); return h.digest('hex').slice(0, 24);
}
const git = (...a) => execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
function main(what, commit) {
  const src = JSON.parse(readFileSync(FILE, 'utf8')), engine = join(ROOT, 'fieldkit'), save = () => writeFileSync(FILE, JSON.stringify(src, null, 2) + '\n');
  const clean = fingerprint(engine) === src.fieldkit.content;
  if (what === 'check') { console.log(clean ? `fieldkit/ is ${src.fieldkit.commit.slice(0, 8)}, unchanged` : 'fieldkit/ has been edited here'); process.exitCode = clean ? 0 : 1; return; }
  if (what === 'engine' && !clean) { console.error('fieldkit/ has been edited here: an update would lose that. Move the change to the fieldkit repo (or undo it), then try again.'); process.exitCode = 1; return; }
  const s = what === 'engine' ? src.fieldkit : src.assets, tmp = mkdtempSync(join(tmpdir(), 'game03-'));
  try {
    git('clone', '--quiet', '--branch', s.branch, s.repo, tmp); if (commit) git('-C', tmp, 'checkout', '--quiet', commit);
    const now = git('-C', tmp, 'rev-parse', 'HEAD'); console.log(now === s.commit ? `already at ${now.slice(0, 8)}` : `${s.commit.slice(0, 8)} -> ${now.slice(0, 8)}`);
    if (now !== s.commit) try { console.log(git('-C', tmp, 'log', '--format=  %ad %s', '--date=short', `${s.commit}..${now}`)); } catch { /* the pinned commit isn't an ancestor */ }
    const list = what === 'engine' ? [['', engine]] : Object.entries(s.packages).map(([a, b]) => [a, join(ROOT, b)]);
    for (const [from] of list) if (!existsSync(join(tmp, from))) throw new Error(`${from} is not in that version`);
    for (const [from, to] of list) { rmSync(to, { recursive: true, force: true }); cpSync(join(tmp, from), to, { recursive: true, filter: (p) => !/[\\/]\.git(ignore)?$/.test(p) && !/[\\/]\.git[\\/]/.test(p) }); }
    s.commit = now; if (what === 'engine') s.content = fingerprint(engine); save();
    console.log(`Now run: npm test${what === 'engine' ? ' && npm run test:engine' : ''}   (then git diff, and commit)`);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv[2], process.argv[3]);
