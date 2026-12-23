// Which game this is, for people to read on the screen: "0.1.0 · 75a9977 · feature/smarter-bots · changed".
// The number is package.json's. The rest comes from git where there is one: the commit, the branch unless it is main, and
// "changed" when the files are not as committed. Worked out once, when the server starts.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

export function versionOf(root) {
  const git = (...a) => { try { return execFileSync('git', ['-C', root, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000 }).trim(); } catch { return ''; } };
  let number = '?'; try { number = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version || '?'; } catch { /* no number to show */ }
  const commit = git('rev-parse', '--short=7', 'HEAD'); if (!commit) return number;
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
  return [number, commit, branch !== 'main' && branch !== 'HEAD' && branch, git('status', '--porcelain', '--untracked-files=no') && 'changed'].filter(Boolean).join(' · ');
}
