// Clears away a branch that is on main, and the copy of the project (worktree) it was worked on in:  npm run clean -- feature/<what>
// Run it after the merge is pushed, from another copy than the one that goes. It takes only what is named, since a branch somebody has
// just begun looks merged too. It refuses when something would be lost: work not on main, files not committed, map backups, profiles.
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, rmSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const MADE = /^(vendor|node_modules|\.static-cache)\/?$|(^|\/)\.DS_Store$/;   // made again by npm install, or by the Mac

// what would be lost with the copy in `dir`: files not committed, and ignored ones that nobody can make again
export const leftIn = (status) => status.split('\n').filter((l) => l && !MADE.test(l.slice(3)));

export function clean(branch, { from = process.cwd(), base = 'origin/main' } = {}) {
  const git = (...a) => execFileSync('git', a, { cwd: from, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trimEnd();
  const is = (...a) => { try { git(...a); return true; } catch { return false; } };
  if (!branch || branch === 'main') return 'say which branch: npm run clean -- feature/<what>';
  if (!is('show-ref', '--verify', '--quiet', `refs/heads/${branch}`)) return 'there is no such branch here';
  if (!is('merge-base', '--is-ancestor', `refs/heads/${branch}`, base)) return `has work that is not on ${base}`;

  const trees = git('worktree', 'list', '--porcelain').split('\n\n').map((t) => ({ dir: /^worktree (.*)/.exec(t)?.[1], on: /^branch refs\/heads\/(.*)/m.exec(t)?.[1] }));
  const main = trees[0].dir, tree = trees.find((t) => t.on === branch);
  if (tree) {
    const { dir } = tree;
    if (dir === main) return 'is open in the main copy: git switch main there first';
    if (`${resolve(from)}${sep}`.startsWith(`${dir}${sep}`)) return 'is the copy you are in: run this from another';
    if (!existsSync(dir)) return `its copy ${dir} is not there: git worktree prune, if it is gone for good`;
    const left = leftIn(execFileSync('git', ['status', '--porcelain', '--ignored'], { cwd: dir, encoding: 'utf8' }).trimEnd());
    if (left.length) return `its copy ${dir} holds ${left.length} that would be lost: ${left.slice(0, 4).map((l) => l.slice(3)).join(', ')}`;
    if (busy(dir)) return `a program is running in ${dir}`;
    for (const f of ['vendor', 'node_modules']) if (lstatSync(join(dir, f), { throwIfNoEntry: false })?.isSymbolicLink()) rmSync(join(dir, f));   // (the link, never what it leads to)
    for (const f of ['.DS_Store', 'public/.DS_Store']) rmSync(join(dir, f), { force: true });
    git('worktree', 'remove', dir);   // (without --force: git looks once more)
  }
  git('branch', '-D', branch);   // (that it is on main was asked above; -d would ask an old remote branch instead)
  return '';
}

function busy(dir) {
  let said = ''; try { said = execFileSync('lsof', ['-d', 'cwd', '-Fn'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { said = e.stdout || ''; }
  return said.split('\n').some((l) => l === `n${dir}` || l.startsWith(`n${dir}/`));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const list = process.argv.slice(2); let kept = 0; if (!list.length) list.push('');
  try { execFileSync('git', ['fetch', '--quiet'], { stdio: 'ignore' }); } catch { /* then what is known here counts */ }
  for (const b of list) { let why; try { why = clean(b); } catch (e) { why = String(e.stderr || e.message).trim(); } if (why) kept++; console.log(why ? `kept ${b}: ${why}` : `gone: ${b}`); }
  process.exitCode = kept ? 1 : 0;
}
