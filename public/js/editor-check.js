// How the map is doing: fast enough, all ways open, and fun? The first two are looked at by themselves a moment after each change; for the
// third bots play it. What is wrong is marked on the land, and a click goes there
import * as THREE from 'three';
import { encodeMap, heightAt, waterAt } from '/shared/terrain.js';
import { LIMIT, colour } from '/shared/weight.js';
import { NAMES, WHO, uneven } from '/shared/routes.js';
import { placesOf } from '/shared/places.js';
import { reportOf } from './editor-report.js';

const $ = (s) => document.querySelector(s), RED = 0xff5a45, AMBER = 0xffb43c, GREEN = 0x7be08a, BLUE = 0x6fc3ff, INK = { foot: GREEN, car: 0xffe08a, tank: 0xd9b25a, boat: BLUE, heli: 0xffffff };
// what valley, the map we like best, gives in the same trial
const VALLEY = { first: [19, 37], falls: [22, 27], fighting: [40, 46] };
const el = (tag, text, o = {}) => Object.assign(document.createElement(tag), { textContent: text, ...o });
export class Check {
  constructor(ctx) {   // ctx: { map(), scene, api(path, o), go(x, z), say(text, bad), mend(what, at), busy() }
    this.ctx = ctx; this.job = 0; this.group = new THREE.Group(); this.lines = new THREE.Group(); this.heat = null; this.group.add(this.lines); this.weight = this.ways = this.fun = null; this.shown = ''; this.fresh = false;
    for (const b of document.querySelectorAll('[data-check]')) b.onclick = () => this.show(this.shown === b.dataset.check ? '' : b.dataset.check); $('#measure').onclick = () => this.measure(); for (const b of document.querySelectorAll('[data-report]')) b.onclick = () => this.report(); $('#trial').onclick = () => (this.trying ? this.stop() : this.trial()); $('#heat').onclick = () => { this.hot = this.hot === 'where' ? 'visits' : this.hot === 'visits' ? '' : 'where'; this.paint(); };
  }
  show(what) { this.shown = what; for (const b of document.querySelectorAll('[data-check]')) b.setAttribute('aria-expanded', String(b.dataset.check === what)); for (const d of document.querySelectorAll('[data-more]')) if (d.dataset.more) d.hidden = d.dataset.more !== what; this.mark(); }
  // the map is another than before
  changed() { clearTimeout(this.timer); this.old = this.late = true; if (this.measured) { this.measured = null; } this.fresh = false; this.timer = setTimeout(() => this.look(), 900); this.paint(); this.tell(); }
  look() { if (this.ctx.busy()) return void (this.timer = setTimeout(() => this.look(), 900)); const id = ++this.job; this.worker ||= Object.assign(new Worker('/js/check-worker.js', { type: 'module' }), { onmessage: ({ data }) => { if (data.id !== this.job) return; if (data.weight) { this.weight = data.weight; this.late = false; } else { this.ways = data.routes; this.old = false; } this.tell(); this.mark(); } }); this.worker.postMessage({ id, bytes: encodeMap(this.ctx.map()) }); }
  lamp(what, colour, text) { const b = $(`[data-check=${what}]`); b.dataset.lamp = colour; b.querySelector('span').textContent = text; }
  // ---- what the panel says ----
  tell() {
    const w = this.weight, m = this.measured, r = this.ways, list = (id, all) => { const u = $(id); u.replaceChildren(...all); u.hidden = !all.length; }, row = (text, x, z, c, fix) => { const li = el('li', ''), b = el('button', text, { onclick: () => this.ctx.go(x, z) }); b.dataset.lamp = c; li.append(b); if (fix) li.append(el('button', fix[0], { className: 'fix', onclick: fix[1] })); return li; };
    if (m) { const top = m[0]; this.lamp('speed', colour(top.share), `Speed: ${colour(top.share) === 'green' ? 'good' : colour(top.share) === 'yellow' ? 'getting heavy' : 'too heavy'} (measured)`); list('#heavy', m.slice(0, 6).map((o) => row(`${o.name}: ${Math.round(o.share * 100)}% of what we allow, ${o.ms} ms`, o.x, o.z, colour(o.share), colour(o.share) !== 'green' && this.fixOf(o)))); }
    else if (w) { const c = colour(w.share); this.lamp('speed', c, `Speed: ${c === 'green' ? 'looks good' : c === 'yellow' ? 'getting heavy' : 'looks too heavy'}`); list('#heavy', w.spots.filter((o) => colour(o.share) !== 'green').map((o) => row(`About ${Math.round(o.share * 100)}% of what we allow: ${o.trees > o.blocks * 0.06 ? `${Math.round(o.trees)} trees close by` : 'many houses close by'}`, o.x, o.z, colour(o.share), this.fixOf(o)))); }
    $('#speedNote').textContent = m ? 'Measured on this computer with 32 soldiers fighting there. Below 90% is green.' : 'An estimate. Measure draws a whole fight at each place, and takes about a minute.';
    if (r) {
      const bad = r.out.filter((q) => !q.ok), poor = r.out.filter((q) => q.poor), said = new Map(); for (const q of [...bad, ...poor]) { const k = `${q.who}${q.side}${q.block ? `${q.block.x},${q.block.z}` : q.to}`, o = said.get(k); if (o) o.to.push(q.to); else said.set(k, { q, to: [q.to] }); }
      this.lamp('ways', bad.length ? 'red' : poor.length ? 'yellow' : r.out.length ? 'green' : '', bad.length ? `Ways: ${said.size - new Set(poor.map((q) => q.who + q.side + q.to)).size || bad.length} blocked` : r.out.length ? poor.length ? poor.some((q) => q.apart) ? 'Ways: open, some only over the sea' : 'Ways: open, but some have to swim' : 'Ways: all open' : 'Ways: no battle yet');
      list('#blocked', [...said.values()].map(({ q, to }) => row(q.ok || to.length < 2 ? q.text : q.text.replace(q.to, `${to.length} places (${to.map((t) => t.replace('the water by ', '').replace('flag ', '')).join(', ')})`), q.block?.x ?? q.line[0][0], q.block?.z ?? q.line[0][1], q.ok ? 'yellow' : 'red', !q.ok && q.who !== 'boat' && q.bad?.length ? ['Open it', () => this.ctx.mend('way', q)] : null)));
      $('#who').replaceChildren(...WHO.map((k) => { const all = r.out.filter((q) => q.who === k), n = all.filter((q) => !q.ok).length, s = el('button', `${NAMES[k]} ${r.none.includes(k) ? '–' : n ? '✗' : '✓'}`, { onclick: () => { this.only = this.only === k ? null : k; this.tell(); this.mark(); }, title: r.none.includes(k) ? 'None on this map' : n ? `${n} of ${all.length} ways are blocked` : `All ${all.length} ways are open. Click to see them` }); s.className = r.none.includes(k) ? '' : n ? 'no' : 'yes'; s.setAttribute('aria-pressed', String(this.only === k)); return s; }));
    }
    this.funny();
  }
  // All of it in a few lines, for whoever is about to make the map official: [{ c: 'green', 'yellow', 'red' or '' while it is being looked at, text, x, z }]
  verdict() {
    const all = [], add = (c, text, at) => all.push({ c, text, ...at }), { ways: r, weight: w } = this;
    if (this.old || !r) add('', 'Looking whether everybody gets to every flag…'); else {
      const groups = new Map(); for (const q of r.out) if (!q.ok) { const k = `${q.who}${q.side}`, o = groups.get(k); if (o) o.to.add(q.to); else groups.set(k, { q, to: new Set([q.to]) }); } const bad = [...groups.values()].map(({ q, to }) => ({ text: to.size < 2 ? q.text : q.text.replace(q.to, `${to.size} places (${[...to].map((t) => t.replace('the water by ', '').replace('flag ', '')).join(', ')})`), block: q.block })), far = Object.entries(uneven(r.out)); if (bad.length) for (const q of bad.slice(0, 4)) add('red', q.text, q.block); else add('green', 'Everybody gets to every flag'); if (bad.length > 4) add('red', `and ${bad.length - 4} more of the kind`);
      for (const [who, [a, b]] of far) add('yellow', `Not fair: the nearest flag is ${a} m from base 1 and ${b} m from base 2 (${NAMES[who].toLowerCase()})`); if (!far.length && !bad.length) add('green', 'The way to the nearest flag is about as far for both sides');
    }
    if (this.late || !w) add('', 'Looking whether it is fast enough…'); else { const c = colour(w.share), at = w.spots.find((o) => colour(o.share) !== 'green'); add(c, c === 'green' ? 'Fast enough, by our estimate' : c === 'yellow' ? 'It is getting heavy here' : 'Too heavy here: it will run slowly', c === 'green' ? {} : at); }
    if (this.trying) add('', `Bots are trying it, ${Math.round((this.share || 0) * 100)}%`); else if (this.fun && this.fresh) { const poor = this.fun.says.filter((q) => q.c && q.c !== 'green'); if (poor.length) for (const q of poor.slice(0, 5)) add(q.c, q.text, q); else add('green', 'Bots have fun on it, and nothing odd happened'); } else add('yellow', 'Bots have not tried it');
    return all;
  }
  // all of it in a file, for whoever is to put the map right
  report() {
    const map = this.ctx.map(), text = reportOf(map, { verdict: this.verdict(), says: this.fun?.says || [], fresh: this.fresh, runs: this.runs || [], ways: this.ways, weight: this.weight, measured: this.measured });
    const a = el('a', '', { href: URL.createObjectURL(new Blob([text], { type: 'text/plain' })), download: `${map.meta.name || 'map'}-report.txt` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    this.ctx.say(`${a.download} is in your downloads. Save the map too, then give the file to Claude.`);
  }
  // what would make a heavy place lighter
  fixOf(o) { return o.trees === undefined || o.trees > 24 ? ['Thin the wood', () => this.ctx.mend('wood', o)] : null; }
  // ---- marks on the land ----
  y(x, z) { const m = this.ctx.map(), w = waterAt(m, x, z); return Math.max(heightAt(m, x, z), w ?? -1e9) + 1.6; }
  line(pts, color, width = 1.6) { const P = [], I = []; pts.forEach(([x, z], i) => { const [a, b] = pts[Math.max(0, i - 1)], [c, d] = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(c - a, d - b) || 1, u = (d - b) / l * width, v = -(c - a) / l * width, y = this.y(x, z); P.push(x + u, y, z + v, x - u, y, z - v); if (i) I.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1); }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); const o = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.75, side: THREE.DoubleSide, toneMapped: false })); o.renderOrder = 8; o.frustumCulled = false; this.lines.add(o); return o; }
  spot(x, z, r, color) { const g = new THREE.RingGeometry(r * 0.86, r, 48).rotateX(-Math.PI / 2), o = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.9, side: THREE.DoubleSide, toneMapped: false })); o.position.set(x, this.y(x, z), z); o.renderOrder = 8; this.lines.add(o); return o; }
  mark() {
    for (const o of this.lines.children) { o.geometry.dispose(); o.material.dispose(); } this.lines.clear(); const r = this.ways;
    if (r) for (const q of r.out) { if (this.only && this.only !== q.who) continue; if (!q.ok) { if (q.line.length && (this.shown === 'ways' || this.only)) this.line(q.line, RED); for (const [x, z] of q.bad.slice(0, 40)) this.spot(x, z, 4, RED); if (q.block) this.spot(q.block.x, q.block.z, 11, RED); } else if (this.only && q.line.length) this.line(q.line, INK[q.who]); }
    const heavy = (this.measured || this.weight?.spots || []).filter((o) => colour(o.share) !== 'green').slice(0, this.shown === 'speed' ? 8 : 1); for (const o of heavy) this.spot(o.x, o.z, 40, colour(o.share) === 'red' ? RED : AMBER);
  }
  // ---- measuring ----  the real picture of a fight, drawn in a page of its own over the editor
  async measure() {
    if (this.measuring) return; const map = this.ctx.map(), box = $('#measuring'), f = document.createElement('iframe'), note = box.querySelector('p'); this.measuring = true; let off = false; const stop = () => { off = true; }; box.querySelector('button').onclick = stop; box.hidden = false; box.prepend(f); note.textContent = 'Getting ready…'; document.body.classList.add('measuring'); this.ctx.rest(true);
    try {
      await this.ctx.api('drafts/measured', { method: 'POST', body: encodeMap(map) }); f.src = '/bench.html?tour&draft=measured'; const t0 = performance.now(), win = f.contentWindow; for (;;) { await new Promise((r) => setTimeout(r, 200)); if (off) return; if (f.contentWindow?.BENCH) break; if (performance.now() - t0 > 90000) throw new Error('It took too long to get ready. Try again when the computer is quiet.'); } if (f.contentWindow.BENCH.error) throw new Error('The measuring page could not start.');
      const places = placesOf(map).filter((p) => !p.up), rows = []; for (const [i, p] of places.entries()) { if (off) return; note.textContent = `${p.name}, ${i + 1} of ${places.length}`; const o = await f.contentWindow.tour.visit(p, true); rows.push({ name: p.name, x: p.x, z: p.z, ms: Math.round(o.ms * 10) / 10, draws: o.drawsMax, tris: o.tris * 1.06, share: o.tris * 1.06 / LIMIT }); }
      this.measured = rows.sort((a, b) => b.share - a.share); this.show('speed'); this.tell(); this.ctx.say(`Measured at ${rows.length} places. Heaviest: ${rows[0].name}, ${Math.round(rows[0].share * 100)}% of what we allow.`, rows[0].share > 1);
    } catch (e) { this.ctx.say(e.message, true); } finally { f.remove(); box.hidden = true; document.body.classList.remove('measuring'); this.measuring = false; this.ctx.rest(false); this.ctx.api('drafts/measured', { method: 'DELETE' }).catch(() => {}); }
  }
  // ---- bots play it ----
  async trial() {
    try { await this.ctx.api('trial', { method: 'POST', body: encodeMap(this.ctx.map()) }); } catch (e) { return this.ctx.say(e.message, true); } this.trying = true; this.fun = null; this.hot = ''; this.paint(); this.show('fun'); this.funny(0);
    while (this.trying) { await new Promise((r) => setTimeout(r, 1000)); let q; try { q = await (await this.ctx.api('trial')).json(); } catch { continue; } if (!this.trying) return; if (q.error) { this.trying = false; this.funny(); return this.ctx.say(`The bots could not play it: ${q.error}`, true); } if (q.result) { this.trying = false; this.fun = sumUp(q.result, this.ctx.map()); this.runs = q.result; this.fresh = true; this.hot = 'where'; this.paint(); this.funny(); this.ctx.say(this.fun.says[0]?.text || 'The bots have played.'); } else this.funny(q.share || 0); }
  }
  async stop() { this.trying = false; await this.ctx.api('trial', { method: 'DELETE' }).catch(() => {}); this.funny(); }
  funny(share) {
    if (share !== undefined) this.share = share; queueMicrotask(() => this.ctx.news?.());
    const q = this.fun, n = $('#funNote'), L = $('#funList'); $('#trial').textContent = this.trying ? 'Stop' : q ? 'Let them play again' : 'Let bots play'; $('#heat').hidden = !q; $('#heat').textContent = this.hot === 'where' ? 'Map: where they fall' : this.hot === 'visits' ? 'Map: where they go' : 'Map: nothing'; if (this.trying) { if (share !== undefined) { this.lamp('fun', '', `Fun: bots play, ${Math.round(share * 100)}%`); n.textContent = 'Two battles at once, 8 minutes each, as fast as this computer can. It takes about a minute; you can go on building.'; L.replaceChildren(); } return; }
    if (!q) { this.lamp('fun', '', 'Fun: not tried yet'); n.textContent = 'Bots play the map, and you see how soon they fight, where, and where nobody goes.'; L.replaceChildren(); return; }
    this.lamp('fun', q.colour, `Fun: ${q.colour === 'green' ? 'lively, like Valley' : q.colour === 'yellow' ? 'could be livelier' : 'too quiet'}${this.fresh ? '' : ' (before your last change)'}`); n.textContent = ''; L.replaceChildren(...q.says.map(({ text, x, z, c }) => { const li = el('li', ''), b = el('button', text); b.dataset.lamp = c || ''; if (x !== undefined) b.onclick = () => this.ctx.go(x, z); else b.disabled = true; li.append(b); return li; }));
  }
  // where they fell, or where they went, laid over the land
  paint() {
    if (this.heat) { this.group.remove(this.heat); this.heat.geometry.dispose(); this.heat.material.dispose(); this.heat = null; } const q = this.fun; if (!q || !this.hot) return; const v = q[this.hot], { wide: w, cell: c } = q, half = this.ctx.map().half, top = [...v].sort((a, b) => b - a)[Math.floor(w * w * 0.02)] || 1, P = [], C = [], I = [], k = new THREE.Color();
    const S = 4, at = (i, j) => { const f = (a) => Math.min(w - 1, Math.max(0, a)), x = i / S - 0.5, z = j / S - 0.5, a = Math.floor(x), b = Math.floor(z), u = x - a, t = z - b, g = (p, r) => v[f(r) * w + f(p)]; return (g(a, b) * (1 - u) + g(a + 1, b) * u) * (1 - t) + (g(a, b + 1) * (1 - u) + g(a + 1, b + 1) * u) * t; };
    for (let j = 0; j <= w * S; j++) for (let i = 0; i <= w * S; i++) { const x = i * c / S - half, z = j * c / S - half, s = Math.min(1, at(i, j) / top); P.push(x, this.y(x, z) + 0.8, z); k.setHSL(0.6 - 0.6 * s, 0.95, 0.55); C.push(k.r, k.g, k.b, s < 0.02 ? (this.hot === 'visits' ? 0.28 : 0) : 0.2 + 0.5 * s); if (s < 0.02 && this.hot === 'visits') { C[C.length - 4] = C[C.length - 3] = C[C.length - 2] = 0.03; } if (i < w * S && j < w * S) { const o = j * (w * S + 1) + i; I.push(o, o + w * S + 1, o + 1, o + 1, o + w * S + 1, o + w * S + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 4)); g.setIndex(I); this.heat = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false })); this.heat.renderOrder = 7; this.group.add(this.heat);
  }
}
// what the two battles say together, the most important first
export function sumUp(runs, map) {
  const push = runs.find((r) => r.mode === 1), open = runs.find((r) => r.mode === 0) || push, main = push || open, add = (k) => runs.reduce((a, r) => a.map((v, i) => v + r[k][i]), new Array(main.visits.length).fill(0)), mean = (k) => runs.reduce((n, r) => n + (r[k] ?? 480), 0) / runs.length, first = mean('first'), falls = mean('falls'), fighting = mean('fighting'), says = [], say = (text, c, at) => says.push({ text, c, ...at }), grade = (v, good, poor) => ((good > poor ? v >= good : v <= good) ? 'green' : (good > poor ? v >= poor : v <= poor) ? 'yellow' : 'red');
  const a = grade(first, 50, 90), b = grade(falls, 19, 12), c = grade(fighting, 36, 24); say(`The first one falls after ${Math.round(first)} s (Valley: ${VALLEY.first.join(' to ')})`, a); say(`${Math.round(fighting)}% of the time an enemy is near (Valley: ${VALLEY.fighting.join(' to ')}%)`, c); say(`${Math.round(falls)} fall each minute (Valley: ${VALLEY.falls.join(' to ')})`, b);
  const quiet = open.flags.filter((f) => f.visits < 3), most = Math.max(...open.flags.map((f) => f.visits)); for (const f of quiet) say(`Hardly anybody goes to flag ${f.letter}`, 'yellow', f); for (const f of open.flags) if (f.visits === most && most > 3 * open.flags.reduce((n, q) => n + q.visits, 0) / open.flags.length * 0.72 && open.flags.length > 2) say(`Most of the fight is at flag ${f.letter}`, 'yellow', f);
  const calm = mean('calm'); if (calm > 60) say(`Once nobody fell for ${Math.round(calm)} s`, 'yellow'); const both = runs.length > 1 ? runs[0].lonely.filter((q) => runs[1].lonely.some((o) => Math.hypot(o.x - q.x, o.z - q.z) < 20)) : main.lonely; for (const q of both) say(`Nobody visits the ${q.houses} houses here`, 'yellow', q);
  if (push) { const s = push.rounds > 1 ? 'all of it' : `sector ${push.sector + 1}`; say(push.rounds > 1 ? 'Breakthrough: the attackers took the whole map in 8 minutes' : push.sector ? `Breakthrough: the attackers got to ${s} in 8 minutes` : 'Breakthrough: the attackers never took the first sector', push.sector || push.rounds > 1 ? 'green' : 'yellow'); } const wrong = runs.flatMap((r) => r.faults); if (wrong.length) say('A fault in the game itself, not in your map: save the report and give it to Claude', 'red'); const odd = new Map(); for (const r of runs) for (const f of r.found || []) { const o = odd.get(f.what); if (o) o.n++; else odd.set(f.what, { f, n: 1 }); } for (const { f, n } of odd.values()) say(`${f.what[0].toUpperCase()}${f.what.slice(1)}${n > 1 ? `, ${n} times` : ''}${f.more ? ` (${f.more})` : ''}`, 'yellow', f.x || f.z ? f : {});
  const all = [a, b, c]; return { colour: all.includes('red') ? 'red' : all.filter((v) => v === 'yellow').length + (quiet.length ? 1 : 0) > 1 ? 'yellow' : all.includes('yellow') ? 'yellow' : 'green', says, where: add('where'), visits: add('visits'), wide: main.wide, cell: main.cell };
}
