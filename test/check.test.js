// The repo's own checks (npm run check) have to see the faults they are there for, and say nothing about sound code
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const CODE = pathToFileURL(fileURLToPath(new URL('../tools/check/code.js', import.meta.url))).href, RULES = new URL('../tools/check/rules.js', import.meta.url).href;
// runs in a Node of its own, since the parser inside Node is only there when asked for
const ask = (body) => JSON.parse(execFileSync(process.execPath, ['--expose-internals', '--input-type=module', '-e', `import { analyse, known, resolve } from ${JSON.stringify(CODE)}; import { RULES } from ${JSON.stringify(RULES)}; console.log(JSON.stringify((() => { ${body} })()))`], { encoding: 'utf8' }));
const lacks = (source, where = 'browser') => ask(`return analyse(${JSON.stringify(source)}).lacks.filter((q) => !known(q.name, ${JSON.stringify(where)})).map((q) => q.name)`);

test('a name that nobody defined or imported is found, wherever it hides', () => {
  assert.deepEqual(lacks('import { a } from "./x.js"; export function f({ b = 1, ...c }, [d]) { let e = a + b + c + d; { const g = e; } return g + CMD.USE; }'), ['g', 'CMD']);
  assert.deepEqual(lacks('class A extends B { #p = 1; static s = q; m() { return this.#p; } }'), ['B', 'q']);
});
test('sound code is left alone', () => {
  assert.deepEqual(lacks('const o = { a: 1, b() { return arguments.length; } }; for (const [k, v] of Object.entries(o)) console.log(k, v); try { f(); } catch { x(); } function f() { var z = 1; if (z) { var y = 2; } return y; } function x() {} label: for (;;) break label; export { f as default }; if (typeof Nowhere === "undefined") x();'), []);
});
test('shared/ has neither page nor Node', () => { assert.deepEqual(lacks('document.title; process.env; Math.max(1, 2)', 'both'), ['document', 'process']); assert.deepEqual(lacks('document.title', 'browser'), []); });
test('who may use whom, maps by name, and names nobody exports', () => {
  const said = ask(`const code = new Map(Object.entries({ 'shared/a.js': "import { b } from '../server/b.js'; export const a = b;", 'server/b.js': "import { a, gone } from '../shared/a.js'; export const b = [a, gone, 'ravine'];", 'public/js/c.js': "import '/shared/a.js'; import 'node:fs';" }).map(([f, t]) => [f, analyse(t, f)]));
    const project = { root: '/', code, files: [...code.keys(), 'maps/official/ravine.g3map'], has: (f) => code.has(f) }; return ['Who may use whom', 'Nothing for one map only', 'Imports lead somewhere'].map((r) => RULES[r](project).map((f) => f.at));`);
  assert.deepEqual(said, [['shared/a.js:1', 'public/js/c.js:1'], ['server/b.js:1'], ['server/b.js:1']]);
});
