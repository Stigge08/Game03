// What the repo is checked for. Each rule is given the project (see `look` in ../check.js) and gives back findings:
//   { say, at, sure }   sure: false is a hint only, it never stops anybody. Hints are for whoever does maintenance; they are never a reason to delete by themselves.
// RULES run every time and take a second or two; REPORT is the longer look of the maintenance agent (npm run check:report).
import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fingerprint } from '../sources.js';
import { known, resolve, world } from './code.js';

const at = (file, line) => (line ? `${file}:${line}` : file);
const mb = (n) => `${(n / 1e6).toFixed(1)} MB`;
const OURS = /^(shared|server|public\/js)\//;
const LONG = 240, MOST = 3e6, PAGE = 12500;   // letters in a line; the largest file outside assets/; the most AGENTS.md may hold, since every session reads it whole

// ---- every time ----
const syntax = ({ broken }) => broken.map((b) => ({ say: `cannot be read: ${b.say}`, at: at(b.file, b.line), sure: true }));

function missingNames({ code }) {
  const out = [];
  for (const [file, a] of code) for (const q of a.lacks) if (!known(q.name, world(file))) out.push({ say: `\`${q.name}\` is used but is neither imported nor defined${world(file) === 'both' ? ' (shared/ has neither page nor Node)' : ''}`, at: at(file, q.line), sure: true });
  return out;
}

function brokenImports({ root, code, has }) {
  const out = [];
  for (const [file, a] of code) for (const i of [...a.imports, ...a.dynamic.map((d) => ({ ...d, what: [] }))]) {
    const to = resolve(file, i.from); if (!to || to.startsWith('vendor/')) continue;
    if (!has(to)) { out.push({ say: `imports ${i.from}, which is not there`, at: at(file, i.line), sure: true }); continue; }
    const other = code.get(to); if (!other || other.passes) continue;
    for (const w of i.what) if (w !== '*' && !other.exports.has(w)) out.push({ say: `imports \`${w}\`, which ${to} does not export`, at: at(file, i.line), sure: true });
  }
  return out;
}

// who may ask whom. What runs in both places asks only its own kind; the pictures are Three.js's only home
function layers({ code }) {
  const out = [], no = (file, line, say) => out.push({ say, at: at(file, line), sure: true });
  for (const [file, a] of code) for (const i of [...a.imports, ...a.dynamic]) {
    const to = resolve(file, i.from);
    if (/^shared\//.test(file)) { if (to ? !/^(shared|fieldkit)\//.test(to) : !/^@dimforge\//.test(i.from)) no(file, i.line, `shared/ may not use ${i.from}: it runs in both server and browser`); }
    else if (/^server\//.test(file)) { if (to && /^public\//.test(to)) no(file, i.line, `the server may not use ${i.from}: move what both need to shared/`); if (/^three/.test(i.from)) no(file, i.line, 'no Three.js on the server'); }
    else if (/^public\//.test(file)) { if (to && /^(server|tools|test)\//.test(to)) no(file, i.line, `the browser may not use ${i.from}`); if (!to && /^node:/.test(i.from)) no(file, i.line, 'no Node in the browser'); }
  }
  return out;
}

// nothing may be written for one map. The server alone names the one it begins with when nobody says which
const FIRST = 'server/index.js';
function oneMap({ code, files }) {
  const maps = new Set(files.filter((f) => /^maps\/official\/.*\.g3map$/.test(f)).map((f) => basename(f, '.g3map'))), out = [];
  for (const [file, a] of code) if (OURS.test(file) && file !== FIRST) for (const s of a.strings) if (s.whole && maps.has(s.text)) out.push({ say: `names the map "${s.text}": nothing may be made for one map (say it in the map's own data, or ask the list of maps)`, at: at(file, s.line), sure: true });
  return out;
}

// fieldkit/ and assets/ come from other repos, as pinned in sources.json
function foreign({ root, changed, files }) {
  const out = [], src = JSON.parse(readFileSync(join(root, 'sources.json'), 'utf8'));
  if (fingerprint(join(root, 'fieldkit')) !== src.fieldkit.content) out.push({ say: 'edited here: change it in its own repo, then npm run update-engine', at: 'fieldkit/', sure: true });
  for (const to of Object.values(src.assets.packages)) if (!existsSync(join(root, to))) out.push({ say: `${to} is not there`, at: 'sources.json', sure: true });
  const touched = changed.filter((f) => /^assets\//.test(f) && !/AGENTS\.md$/.test(f)); if (touched.length && !changed.includes('sources.json')) out.push({ say: `${touched.length} files changed but sources.json did not: assets come only by npm run update-assets`, at: touched[0], sure: true });
  for (const f of files) if (/^(shared|public)\/.*\.md$/.test(f)) out.push({ say: 'players download everything in here: instructions go in docs/rules/', at: f, sure: true });
  return out;
}

function assets({ root, code, files, pages, has }) {
  const out = [], there = (p) => existsSync(join(root, p));
  for (const [file, a] of code) if (!/^(test|tools)\//.test(file)) for (const s of a.strings) {
    const m = /^\/?(assets\/[^\0?#]*)(\0)?/.exec(s.text); if (!m || (s.text[0] !== '/' && !/^(server|shared)\//.test(file))) continue; const path = m[2] ? m[1].slice(0, m[1].lastIndexOf('/') + 1) : m[1]; if (!there(path)) out.push({ say: `/${path} is not there`, at: at(file, s.line), sure: true });
  }
  // what a package's own manifest says it holds
  for (const f of files.filter((q) => /^assets\/.*manifest\.json$/.test(q))) {
    const list = JSON.parse(readFileSync(join(root, f), 'utf8')).files; if (!list || typeof list !== 'object') continue;
    for (const v of Object.values(list).flat()) if (typeof v === 'string' && /\.[a-z0-9]{2,5}$/.test(v) && !there(join(dirname(f), v))) out.push({ say: `names ${v}, which is not there`, at: f, sure: true });
  }
  for (const [file, text] of pages) for (const m of text.matchAll(/(?:src|href)="(\/[^"?#]+)/g)) { const to = /^\/(assets|shared|fieldkit|vendor)\//.test(m[1]) ? m[1].slice(1) : `public${m[1]}`; if (!to.startsWith('vendor/') && /\.[a-z0-9]+$/.test(to) && !has(to) && !/\/sw\.js$/.test(to)) out.push({ say: `${m[1]} is not there`, at: file, sure: true }); }
  return out;
}

const DOCS = /^(AGENTS|README)\.md$|^docs\/(rules\/|WORKFLOW)|(^|\/)AGENTS\.md$|^\.claude\/agents\//;
function docs({ root, files, docs: all, pack }) {
  const out = [], there = (p) => existsSync(join(root, p)), list = all.get('docs/rules/files.md') || '';
  for (const [file, text] of all) {
    for (const m of text.matchAll(/\]\((?!https?:|#|mailto:)([^)#\s]+)/g)) if (!there(join(dirname(file), m[1]))) out.push({ say: `links to ${m[1]}, which is not there`, at: file, sure: true });
    if (!DOCS.test(file)) continue;   // (the plan also tells of what once was)
    for (const m of text.matchAll(/`((?:shared|server|public|tools|test|docs)\/[\w./-]+\.\w+)`/g)) if (!there(m[1])) out.push({ say: `tells of ${m[1]}, which is not there`, at: file, sure: true });
    for (const m of text.matchAll(/npm run ([a-z][\w:-]*)/g)) if (!pack.scripts[m[1]]) out.push({ say: `tells of npm run ${m[1]}, which does not exist`, at: file, sure: true });
  }
  for (const f of files) if (/^(shared|server|tools|public\/js)\/.*\.js$/.test(f) && !list.includes(basename(f))) out.push({ say: `has no line in docs/rules/files.md: say what it is for, or nobody finds it`, at: f, sure: true });
  const long = (all.get('AGENTS.md') || '').length; if (long > PAGE) out.push({ say: `${long} letters, at most ${PAGE}: every session reads it whole. Put details in the page for their area (docs/rules/)`, at: 'AGENTS.md', sure: true });
  return out;
}

function fileNames({ files }) {
  const out = [];
  for (const f of files) {
    if (/^(fieldkit|assets|docs|\.github|\.claude)\//.test(f)) continue; const b = basename(f);
    if (/\.(js|mjs|css|html)$/.test(f) && !/^[a-z0-9]+(-[a-z0-9]+)*(\.test)?\.(js|mjs|css|html)$/.test(b)) out.push({ say: 'names are lower case with dashes (squad-hud.js)', at: f, sure: true });
    if (/(^|[-_. ])(old|new|copy|backup|final|temp|tmp|v\d+)\.(js|css|html|md)$/i.test(b)) out.push({ say: 'looks like a second version of something: keep one, git has the rest', at: f, sure: true });
  }
  const seen = new Map(); for (const f of files) { const k = f.toLowerCase(); if (seen.has(k)) out.push({ say: `differs from ${seen.get(k)} only in capitals: the same file on a Mac`, at: f, sure: true }); seen.set(k, f); }
  return out;
}

const TEXT = /\.(js|mjs|css|html|md|json|yml|webmanifest)$/;
function tidy({ root, files }) {
  const out = [];
  for (const f of files) {
    if (/^(fieldkit|assets)\//.test(f)) continue; if (/(^|\/)(\.DS_Store|Thumbs\.db)$|\.(log|orig|rej)$/.test(f)) out.push({ say: 'does not belong in git', at: f, sure: true });
    if (!/^(maps)\//.test(f)) { const n = statSync(join(root, f)).size; if (n > MOST) out.push({ say: `${mb(n)}: large files come from the workbench, or stay out of git`, at: f, sure: true }); }
    if (!TEXT.test(f)) continue; const text = readFileSync(join(root, f), 'utf8'), n = text.search(/^(<{7}|>{7}) /m); if (n >= 0) out.push({ say: 'a merge was left half done', at: at(f, text.slice(0, n).split('\n').length), sure: true });
    if (/\.json$|\.webmanifest$/.test(f)) try { JSON.parse(text); } catch (e) { out.push({ say: `is not JSON: ${e.message}`, at: f, sure: true }); }
  }
  return out;
}

// what only the difference to main can tell
function difference({ changed, added }) {
  const out = [], rules = changed.filter((f) => /^shared\/(protocol|sim|clips)\.js$/.test(f));
  if (rules.length && !added.some((q) => q.file === 'shared/protocol.js' && /VERSION = \d/.test(q.text))) out.push({ say: 'changed, but VERSION in shared/protocol.js did not: needed if messages, movement or the order of animations changed', at: rules.join(', '), sure: false });
  const long = added.filter((q) => OURS.test(q.file) && q.text.length > LONG); if (long.length) out.push({ say: `${long.length} new or changed lines are longer than ${LONG} letters: two agents can't change one line without a conflict`, at: at(long[0].file), sure: false });
  const code = changed.filter((f) => OURS.test(f)), told = changed.some((f) => /\.md$/.test(f)); if (code.length > 3 && !told) out.push({ say: `${code.length} files of the game changed and no page of docs/: is there a rule, a known gap or a file to tell of?`, at: 'docs/', sure: false });
  return out;
}

const unusedImports = ({ code }) => [...code].flatMap(([file, a]) => a.unused.map((q) => ({ say: `\`${q.name}\` is imported and never used`, at: at(file, q.line), sure: false })));

export const RULES = { 'Code can be read': syntax, 'Names exist': missingNames, 'Imports lead somewhere': brokenImports, 'Nothing imported in vain': unusedImports, 'Who may use whom': layers, 'Nothing for one map only': oneMap, 'Engine and assets as pinned': foreign, 'Assets are there': assets, 'Pages are right': docs, 'File names': fileNames, 'Tidy files': tidy, 'Compared with main': difference };

// ---- the longer look ----
function unusedCode({ code, pages, pack, files }) {
  const out = [], used = new Map(), words = [...code.values()].flatMap((a) => a.strings.map((s) => s.text)).join('\n') + [...pages.values()].join('\n') + JSON.stringify(pack.scripts), reached = new Set();
  const mark = (f, w, by) => { const k = `${f} ${w}`; if (!used.has(k)) used.set(k, new Set()); used.get(k).add(by); };
  for (const [file, a] of code) { for (const i of a.imports) { const to = resolve(file, i.from); if (to) { reached.add(to); i.what.forEach((w) => mark(to, w, file)); } } for (const d of a.dynamic) { const to = resolve(file, d.from); if (to) { reached.add(to); mark(to, '*', file); } } }
  for (const [file, a] of code) {
    if (/^(test|tools)\//.test(file)) continue;
    if (!reached.has(file) && !words.includes(basename(file))) { out.push({ say: 'nobody imports or names this file', at: file }); continue; }
    if (used.has(`${file} *`)) continue;
    for (const [name, line] of a.exports) { const by = used.get(`${file} ${name}`); if (!by) out.push({ say: `\`${name}\` is exported and nobody imports it`, at: at(file, line) }); else if ([...by].every((f) => /^test\//.test(f))) out.push({ say: `\`${name}\` is exported for tests only`, at: at(file, line), small: true }); }
  }
  return out;
}

function unusedAssets({ root, code, files, pages }) {
  const words = [...code].filter(([f]) => !/^test\//.test(f)).flatMap(([, a]) => a.strings.map((s) => s.text)).join('\n') + [...pages.values()].join('\n');
  const near = new Map(), out = [], sizes = new Map();
  for (const f of files.filter((q) => /^(assets|public\/(music|icons))\//.test(q))) {
    const name = basename(f); if (/\.(json|md|txt)$/.test(name)) continue; const pack = f.split('/').slice(0, 3).join('/');
    if (!near.has(pack)) near.set(pack, files.filter((q) => q.startsWith(`${pack}/`) && /\.(json|webmanifest)$/.test(q)).map((q) => readFileSync(join(root, q), 'utf8')).join('\n'));
    const stem = name.replace(/\.\w+$/, ''), plain = stem.replace(/[_-]?\d+$/, ''), told = near.get(pack); if (words.includes(stem) || words.includes(plain) || told.includes(stem)) continue;
    const q = sizes.get(dirname(f)) || { n: 0, size: 0, some: [] }; q.n++; q.size += statSync(join(root, f)).size; q.some.push(name); sizes.set(dirname(f), q);
  }
  for (const [dir, q] of sizes) out.push({ say: `${q.n} files (${mb(q.size)}) that neither code nor manifest names, such as ${q.some.slice(0, 3).join(', ')}. The name may be put together while running`, at: dir });
  return out;
}

function twins({ hashes }) { const by = new Map(); for (const { hash, file } of hashes) by.set(hash, [...(by.get(hash) || []), file]); return [...by.values()].filter((l) => l.length > 1).map((l) => ({ say: `the same file as ${l.slice(1).join(', ')}`, at: l[0] })); }

function sizes({ root, files, code }) {
  const out = [], by = new Map(); for (const f of files) { const k = f.includes('/') ? f.split('/')[0] : '(root)'; by.set(k, (by.get(k) || 0) + statSync(join(root, f)).size); }
  out.push({ say: [...by].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, n]) => `${k} ${mb(n)}`).join(' · '), at: 'size of what is in git' });
  const big = [...code.keys()].filter((f) => OURS.test(f)).map((f) => [f, statSync(join(root, f)).size]).sort((a, b) => b[1] - a[1]).slice(0, 8);
  for (const [f, n] of big) if (n > 60000) out.push({ say: `${Math.round(n / 1000)} KB of code: when you work in it anyway, move one whole part out into a file of its own`, at: f }); return out;
}

function untested({ code, files }) {
  const seen = new Set(), todo = files.filter((f) => /^test\//.test(f)); while (todo.length) { const f = todo.pop(); if (seen.has(f)) continue; seen.add(f); for (const i of code.get(f)?.imports || []) { const to = resolve(f, i.from); if (to) todo.push(to); } }
  const out = [...code.keys()].filter((f) => /^(shared|server)\//.test(f) && !seen.has(f)); return out.map((f) => ({ say: 'no test reaches it', at: f }));
}

export const REPORT = { 'Code nobody uses': unusedCode, 'Assets nobody names': unusedAssets, 'The same file twice': twins, 'Without a test': untested, 'Size': sizes };
