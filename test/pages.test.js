import { test } from 'node:test';
import { readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
// the page's modules can't run here, but a typing mistake in one shouldn't reach a browser
test('every page module parses', () => { for (const d of ['../public/js/', '../public/js/render/']) for (const f of readdirSync(new URL(d, import.meta.url))) if (f.endsWith('.js')) execFileSync(process.execPath, ['--check', fileURLToPath(new URL(d + f, import.meta.url))], { stdio: 'pipe' }); });
