// Clearing away after a merge (tools/clean.js) may never lose anybody's work
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { clean } from '../tools/clean.js';

test('what is on main goes with its copy; what holds work stays', () => {
  const top = realpathSync(mkdtempSync(join(tmpdir(), 'g3-clean-'))), from = join(top, 'main'); mkdirSync(from);
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: from, encoding: 'utf8', stdio: 'pipe' });
  const copy = (name) => { git('worktree', 'add', '-q', '-b', name, join(top, name)); return join(top, name); }, go = (name) => clean(name, { from, base: 'main' });
  try {
    git('init', '-q', '-b', 'main'); writeFileSync(join(from, '.gitignore'), 'vendor\nnode_modules\nbackups/\n'); git('add', '.'); git('commit', '-qm', 'one');
    const keep = join(top, 'packages'); mkdirSync(keep); writeFileSync(join(keep, 'a'), 'a');
    const done = copy('done'); symlinkSync(keep, join(done, 'node_modules')); assert.equal(go('done'), ''); assert.ok(!existsSync(done)); assert.ok(existsSync(join(keep, 'a')), 'what a link leads to stays');
    const open = copy('open'); writeFileSync(join(open, 'new.js'), '1'); assert.match(go('open'), /would be lost: new\.js/); assert.ok(existsSync(join(open, 'new.js')));
    const maps = copy('maps'); mkdirSync(join(maps, 'backups')); writeFileSync(join(maps, 'backups/a'), '1'); assert.match(go('maps'), /backups/, 'ignored files count too');
    const ahead = copy('ahead'); execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'two'], { cwd: ahead }); assert.match(go('ahead'), /not on main/); assert.ok(existsSync(ahead));
    assert.match(go('main'), /say which/); assert.match(go('nothing'), /no such/);
  } finally { rmSync(top, { recursive: true, force: true }); }
});
