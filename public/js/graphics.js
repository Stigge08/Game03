// The graphics panel (O, or the menu): how much is drawn, with live figures beside it so each change shows what it does.
// main.js loads this when it is first opened. Where the server is run for testing it also has a switch for each part of
// the picture, and the slow moments the lag log kept (laglog.js). What can be chosen is in render/quality.js.
import { PARTS, READY, SETTINGS, stepsOf } from './render/quality.js';
import { Meter, tell, whole } from './laglog.js';
import { TAKES } from './recorded.js';
const later = (...list) => list.forEach((f, i) => setTimeout(f, i * 900));   // (one after another)
// what is played when a group of sounds is switched
const TRY = {
  handling: (S, e) => later(() => S.click('out'), () => S.click('in'), () => S.pin(), () => S.clink(e.x + 3, e.y - 1, e.z, 'land', 0.8)), car: (S, e) => later(() => S.door(e.x + 3, e.y, e.z), () => S.crash(e.x + 5, e.y, e.z, 5), () => S.clang(e.x + 6, e.y, e.z, 0.6, false)),
  weapons: (S) => later(() => S.shot(0, 0, 0, true, 0, 2), () => S.launch(0, 0, 0, true)), world: (S) => later(() => S.marked(0), () => S.marked(1), () => S.marked(2), () => S.struck(), () => S.flag(true), () => S.flag(false)), ambience: (S, e) => later(() => S.happen('thunder', e.x + 300, e.y + 100, e.z, 1)),
};
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; if (tag === 'button') e.type = 'button'; return e; };
const FIGURES = [['Frames a second', (f) => f.fps.toFixed(0), (f) => f.fps < 58], ['In the slowest 1%', (f) => f.low.toFixed(0), (f) => f.low < 50], ['Late frames', (f) => `${f.late} of ${f.n}`, (f) => f.late > f.n * 0.02], ['Processor', (f) => `${f.cpu.toFixed(1)} ms`, (f) => f.cpu > 12], ['Graphics chip', (f) => (f.gpu === null ? 'not known' : `${f.gpu.toFixed(1)} ms`), (f) => f.gpu > 14], ['Draw calls', (f) => f.draws.toLocaleString('en'), () => false], ['Triangles', (f) => f.tris.toLocaleString('en'), () => false], ['Sharpness', (f) => `${Math.round(f.sharp * 100)}%`, (f) => f.sharp < 0.8]];

export function graphics(box, { G, choice, auto, watching, log, use }) {
  const { Q } = G, meter = new Meter(G.phases); let before = null, timer = 0, on = false;
  const frame = (now, raw, cpu) => { if (!document.hidden) meter.frame(raw, cpu, G.chip.ms); };
  const read = () => { const f = meter.read(); return f && Object.assign(f, { draws: G.renderer.info.render.calls, tris: G.renderer.info.render.triangles, sharp: Q.sharp || G.pace.scale }); };
  // ---- the figures: now, and before the last change. One table in the panel, and one that may stay on the screen ----
  const split = (start) => (f) => f.phases.slice(start, start + 3).map((t) => t.toFixed(1)).join(' / ');
  const rowsToShow = G.phases ? [...FIGURES, ['Sim / physics / actors (ms)', split(0), () => false],
    ['FX / scene / draw (ms)', split(3), () => false]] : FIGURES;
  const table = (old) => { const t = el('table', 'figures'), cells = rowsToShow.map(([name]) => { const r = el('tr'), a = el('td', '', '…'), b = el('td'); r.append(el('td', '', name), a); if (old) r.append(b); t.append(r); return [a, b]; }); if (old) { const h = el('tr'); h.append(el('th'), el('th', '', 'now'), el('th', '', 'before')); t.prepend(h); } return { t, fill(f) { rowsToShow.forEach(([, say, bad], i) => { const [a, b] = cells[i]; a.textContent = f ? say(f) : '…'; a.classList.toggle('bad', !!f && bad(f)); b.textContent = before ? say(before) : ''; }); } }; };
  const big = table(true), stay = el('div', 'panel'), little = table(false); stay.id = 'figures'; stay.hidden = true; stay.append(little.t); document.body.append(stay);
  const watch = () => { const want = !box.hidden || !stay.hidden; if (want === on) return; on = want; if (on) { meter.clear(); watching.push(frame); timer = setInterval(show, 500); } else { watching.splice(watching.indexOf(frame), 1); clearInterval(timer); } };
  const show = () => { if (box.hidden && stay.hidden) return watch();
    const f = read(); if (!stay.hidden) little.fill(f); if (!box.hidden) { big.fill(f); level(); lags(); } };
  const changed = () => { before = read() || before; meter.clear(); use(); draw(); big.fill(null); };
  // ---- what can be chosen ----
  const row = (name, names, pick, cls = '') => { const r = el('div', `row ${cls}`), s = el('div', 'steps'), b = names.map((n, i) => { const q = el('button', '', n); q.onclick = () => { pick(i); q.blur(); }; s.append(q); return q; }); s.setAttribute('role', 'group'); s.setAttribute('aria-label', name); r.append(el('span', '', name), s); return { r, mark(k) { b.forEach((q, i) => { q.classList.toggle('on', i === k); q.setAttribute('aria-pressed', i === k); }); } }; };
  const ways = ['auto', 0, 1, 2], main = row('Everything', ['Auto', ...READY], (i) => { choice.ready = ways[i]; changed(); }, 'wide'), said = el('p'), rows = SETTINGS.map((s) => row(s.name, s.steps.map((q) => q[0]), (i) => { choice.own = { ...stepsOf(choice), [s.id]: i }; choice.ready = 'own'; changed(); }));
  const level = () => { said.textContent = choice.ready === 'auto' ? `As much as this computer keeps at 60 frames a second: ${READY[auto.level].toLowerCase()} right now.` : choice.ready === 'own' ? 'Your own mix.' : 'Sharpness still follows how fast the computer is.'; };
  const draw = () => { const at = stepsOf(choice); main.mark(ways.indexOf(choice.ready)); SETTINGS.forEach((s, i) => rows[i].mark(at[s.id])); for (const [id, b] of parts) { b.className = Q.off[id] ? 'off' : ''; b.setAttribute('aria-pressed', !Q.off[id]); } level(); };
  const keep = el('label', 'check'), tick = el('input'); tick.type = 'checkbox'; keep.append(tick, ' Keep the figures on the screen'); tick.onchange = () => { stay.hidden = !tick.checked; localStorage.setItem('game03.figures', tick.checked ? '1' : '0'); watch(); };
  // ---- only for testing ----
  const parts = [], slow = el('ul', 'slow'), copy = el('button', '', 'Copy the whole list'); let told = '';
  const lags = () => { const l = log(); if (!l) return; const lines = l.lines.slice(-12).reverse().map(tell), t = lines.join('\n'); if (t === told && slow.firstChild) return; told = t; slow.replaceChildren(...(lines.length ? lines : ['None so far.']).map((q) => el('li', '', q))); };
  box.append(big.t, keep, main.r, said, ...rows.map((r) => r.r));
  if (G.testing) {
    const grid = el('div', 'parts'), reset = el('button', '', 'Reset'); for (const [id, name] of PARTS) { const b = el('button', '', name); b.onclick = async () => { b.blur(); if (id === 'land') await G.world.land.prepare(G.renderer, G.camera, G.world.scene); Q.off[id] = !Q.off[id]; changed(); }; parts.push([id, b]); grid.append(b); }
    reset.onclick = () => { Q.off = Object.assign(Q.off, Object.fromEntries(PARTS.map(([id]) => [id, false]))); choice.ready = 'auto'; reset.blur(); changed(); };
    copy.onclick = async () => { const c = G.renderer.domElement, l = log(); try { await navigator.clipboard.writeText(whole(l?.lines || [], `Game03 lag log, ${document.querySelector('#version').textContent}, ${c.width}x${c.height}, ${navigator.hardwareConcurrency} cores, the computer now at ${Math.round(100 / (l?.tired || 1))}% of its best speed`)); copy.textContent = 'Copied'; } catch { copy.textContent = 'The browser said no'; } setTimeout(() => { copy.textContent = 'Copy the whole list'; }, 1500); };
    // the recorded sounds: which take, or those made in code as before. Each choice is heard at once
    const S = G.sound, R = S.rec, heard = [['Sounds', ['New', 'Old'], () => (R.on ? 0 : 1), (i) => R.choose('on', !i), 'rifle'], ['Rifle', TAKES.rifle.map((t) => t[0]), () => R.take.rifle, (i) => R.choose('rifle', i), 'rifle'], ['Rockets, light shells', TAKES.blast.map((t) => t[0]), () => R.take.blast, (i) => R.choose('blast', i), 'blast'], ...[['handling', 'Reloads, grenades'], ['car', 'Cars'], ['weapons', 'Pistol, launcher'], ['world', 'Fire, hits, flags'], ['ambience', 'Wind, rain, thunder']].map(([id, name]) => [name, ['New', 'Old'], () => (R.off.has(id) ? 1 : 0), (i) => R.choose(id, !i), id]), ['Ringing ears', TAKES.ears.map((t) => t[0]), () => R.take.ears, (i) => R.choose('ears', i), 'ears']].map(([name, names, at, set, what]) => { const r = row(name, names, (i) => { set(i); marks(); if (what === 'blast') { const e = G.camera.position; S.boom(e.x + 14, e.y, e.z, 1.25, 14); } else if (what === 'ears') S.deafen(0.8); else if (TRY[what]) TRY[what](S, G.camera.position); else S.shot(0, 0, 0, true, 0, 1); }); return { r: r.r, mark: () => r.mark(at()) }; }), marks = () => { for (const q of heard) q.mark(); }; marks();
    box.append(el('h2', '', 'Sounds'), el('p', '', 'New: recorded, in place of those made in code. What you choose is played at once.'), ...heard.map((q) => q.r));
    box.append(el('h2', '', 'Switch parts off'), el('p', '', 'To see what each part costs. All are on again when the page is reloaded.'), grid, reset, el('h2', '', 'When it was slow'), slow, copy);
  }
  if (localStorage.getItem('game03.figures') === '1') { tick.checked = true; stay.hidden = false; } draw(); show();
  return { open() { before = null; draw(); setTimeout(() => { watch(); show(); }); } };
}
