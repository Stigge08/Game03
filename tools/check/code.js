// Reads all our JavaScript and says what each file imports, exports, and uses without having it. The parser is the one inside Node itself (acorn), so nothing has to be
// installed; that is why Node is started with --expose-internals (npm run check does it).
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';

let acorn = null;
try { acorn = createRequire(import.meta.url)('internal/deps/acorn/acorn/dist/acorn'); } catch { /* told by readCode */ }

const BROWSER = new Set(`window document navigator location history localStorage sessionStorage indexedDB screen self top parent name
  requestAnimationFrame cancelAnimationFrame requestIdleCallback addEventListener removeEventListener dispatchEvent getComputedStyle matchMedia getSelection alert confirm prompt open close focus
  Image Audio AudioContext OfflineAudioContext webkitAudioContext AudioBuffer GainNode Worker Option HTMLElement HTMLCanvasElement HTMLInputElement HTMLSelectElement HTMLTextAreaElement HTMLButtonElement
  Element Node NodeFilter Event KeyboardEvent MouseEvent PointerEvent CustomEvent InputEvent DOMParser DOMRect Path2D ImageData OffscreenCanvas createImageBitmap ImageBitmap FileReader File
  ResizeObserver IntersectionObserver MutationObserver PerformanceObserver GPUBufferUsage WebGL2RenderingContext innerWidth innerHeight devicePixelRatio visualViewport isSecureContext scrollTo caches
  onmessage postMessage importScripts Notification SpeechSynthesisUtterance speechSynthesis CSS URL registration clients skipWaiting CompressionStream DecompressionStream`.split(/\s+/));
const NODE = new Set(['process', 'Buffer', 'global', 'setImmediate', 'clearImmediate', 'require', 'module']);
const EVERYWHERE = new Set([...Object.getOwnPropertyNames(globalThis).filter((n) => !NODE.has(n) && !BROWSER.has(n)), 'URL', 'arguments', 'undefined', 'CompressionStream', 'DecompressionStream']);

function names(p, out = []) {
  if (!p) return out;
  if (p.type === 'Identifier') out.push(p.name);
  else if (p.type === 'ObjectPattern') p.properties.forEach((q) => names(q.type === 'RestElement' ? q.argument : q.value, out));
  else if (p.type === 'ArrayPattern') p.elements.forEach((q) => names(q, out));
  else if (p.type === 'AssignmentPattern') names(p.left, out);
  else if (p.type === 'RestElement') names(p.argument, out);
  return out;
}
const isFunction = (n) => /Function(Declaration|Expression)$/.test(n.type);
const children = (n) => Object.entries(n).filter(([k]) => k !== 'type').flatMap(([, v]) => (Array.isArray(v) ? v : [v])).filter((v) => v && typeof v.type === 'string');

// what one file has and lacks
export function analyse(source, file = '') {
  const ast = acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'module', locations: true, allowHashBang: true });
  const out = { file, imports: [], exports: new Map(), lacks: [], strings: [], dynamic: [], unused: [] }, imported = new Map();
  const top = { has: new Set(), up: null };

  const vars = (n, scope) => { // `var` belongs to the whole function
    if (isFunction(n) || n.type === 'StaticBlock') return;
    if (n.type === 'VariableDeclaration' && n.kind === 'var') n.declarations.forEach((d) => names(d.id).forEach((x) => scope.has.add(x)));
    children(n).forEach((c) => vars(c, scope));
  };
  const declare = (list, scope) => {
    for (const s of list) {
      const n = s.type === 'ExportNamedDeclaration' || s.type === 'ExportDefaultDeclaration' ? s.declaration : s;
      if (!n) continue;
      if (n.type === 'VariableDeclaration') n.declarations.forEach((d) => names(d.id).forEach((x) => scope.has.add(x)));
      else if (/^(Function|Class)Declaration$/.test(n.type) && n.id) scope.has.add(n.id.name);
      else if (n.type === 'ImportDeclaration') n.specifiers.forEach((x) => scope.has.add(x.local.name));
    }
  };
  const inner = (up) => ({ has: new Set(), up });
  const use = (name, scope, line) => {
    for (let s = scope; s; s = s.up) if (s.has.has(name)) { if (s === top && imported.has(name)) imported.get(name).used = true; return; }
    out.lacks.push({ name, line });
  };
  const visit = (n, scope) => {
    if (!n) return;
    const line = n.loc.start.line, all = (list, s = scope) => list.forEach((c) => visit(c, s));
    switch (n.type) {
      case 'Identifier': use(n.name, scope, line); return;
      case 'Literal': if (typeof n.value === 'string') out.strings.push({ text: n.value, line, whole: true }); return;
      case 'TemplateLiteral': out.strings.push({ text: n.quasis.map((q) => q.value.cooked).join('\0'), line, whole: !n.expressions.length }); all(n.expressions); return;
      case 'MemberExpression': visit(n.object, scope); if (n.computed) visit(n.property, scope); return;
      case 'Property': case 'MethodDefinition': case 'PropertyDefinition':
        if (n.computed) visit(n.key, scope); visit(n.value, scope); return;
      case 'UnaryExpression': if (n.operator === 'typeof' && n.argument.type === 'Identifier') return; visit(n.argument, scope); return;
      case 'LabeledStatement': visit(n.body, scope); return;
      case 'BreakStatement': case 'ContinueStatement': case 'MetaProperty': case 'ImportDeclaration': case 'ExportAllDeclaration': return;
      case 'ExportNamedDeclaration': if (n.declaration) visit(n.declaration, scope); else if (!n.source) n.specifiers.forEach((s) => use(s.local.name, scope, line)); return;
      case 'ImportExpression': if (typeof n.source.value === 'string') out.dynamic.push({ from: n.source.value, line }); visit(n.source, scope); return;
      case 'FunctionDeclaration': case 'FunctionExpression': case 'ArrowFunctionExpression': {
        const s = inner(scope); if (n.id) s.has.add(n.id.name); n.params.forEach((p) => names(p).forEach((x) => s.has.add(x)));
        if (n.body.type === 'BlockStatement') { vars(n.body, s); declare(n.body.body, s); } all(n.params, s);
        if (n.body.type === 'BlockStatement') all(n.body.body, s); else visit(n.body, s); return;
      }
      case 'ClassDeclaration': case 'ClassExpression': { const s = inner(scope); if (n.id) s.has.add(n.id.name); visit(n.superClass, scope); all(n.body.body, s); return; }
      case 'BlockStatement': case 'StaticBlock': { const s = inner(scope); declare(n.body, s); all(n.body, s); return; }
      case 'SwitchStatement': { const s = inner(scope); visit(n.discriminant, scope); n.cases.forEach((c) => declare(c.consequent, s)); all(n.cases, s); return; }
      case 'ForStatement': case 'ForInStatement': case 'ForOfStatement': { const s = inner(scope), first = n.init || n.left; if (first) declare([first], s); all(children(n), s); return; }
      case 'CatchClause': { const s = inner(scope); names(n.param).forEach((x) => s.has.add(x)); if (n.param) visit(n.param, s); visit(n.body, s); return; }
      default: all(children(n));
    }
  };

  for (const n of ast.body) {
    if (n.type === 'ImportDeclaration') {
      const from = n.source.value, line = n.loc.start.line, what = n.specifiers.map((s) => (s.type === 'ImportSpecifier' ? s.imported.name : s.type === 'ImportDefaultSpecifier' ? 'default' : '*'));
      out.imports.push({ from, line, what }); n.specifiers.forEach((s) => imported.set(s.local.name, { line, used: false }));
    } else if (n.type === 'ExportNamedDeclaration') {
      const d = n.declaration, line = n.loc.start.line;
      if (d) (d.id ? [d.id.name] : d.declarations.flatMap((q) => names(q.id))).forEach((x) => out.exports.set(x, line)); else n.specifiers.forEach((s) => out.exports.set(s.exported.name, line));
      if (n.source) out.imports.push({ from: n.source.value, line, what: n.specifiers.map((s) => s.local.name) });
    } else if (n.type === 'ExportDefaultDeclaration') out.exports.set('default', n.loc.start.line);
    else if (n.type === 'ExportAllDeclaration') { out.imports.push({ from: n.source.value, line: n.loc.start.line, what: ['*'] }); out.passes = true; }
  }
  vars(ast, top); declare(ast.body, top); ast.body.forEach((n) => visit(n, top));
  for (const [name, q] of imported) if (!q.used) out.unused.push({ name, line: q.line });
  return out;
}

// where `from` in `file` leads: a path from the project's root, or null for a package
export function resolve(file, from) {
  const clean = from.split('?')[0];
  if (clean.startsWith('.')) return normalize(join(dirname(file), clean));
  if (/^\/(shared|fieldkit|assets|vendor)\//.test(clean)) return clean.slice(1);
  return clean.startsWith('/') ? `public${clean}` : null;
}

export const world = (file) => (/^public\//.test(file) ? 'browser' : /^shared\//.test(file) ? 'both' : 'node');
export const known = (name, where) => EVERYWHERE.has(name) || (where === 'browser' ? BROWSER.has(name) : where === 'node' && NODE.has(name));

export function readCode(root, files) {
  if (!acorn) throw new Error('Start it with `npm run check` (or node --expose-internals): it uses the parser inside Node.');
  const all = new Map(), broken = [];
  for (const f of files) try { all.set(f, analyse(readFileSync(join(root, f), 'utf8'), f)); } catch (e) { if (!(e instanceof SyntaxError)) throw e; broken.push({ file: f, line: e.loc?.line, say: e.message }); }
  return { all, broken };
}
