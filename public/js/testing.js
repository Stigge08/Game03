// The list of things to put down for testing (server/testing.js). main.js loads this only when the server says it may be
// used, which is with --dev on this computer: other players never get it. P opens the
// list, a number opens a group and chooses in it, and P again does the last thing once more.
const H = { 'x-game03-editor': '1' }, URL = '/api/test/things';
export async function testing(client, input, G, radio) {
  const r = await fetch(URL, { headers: H }); if (!r.ok) return null; let { rest } = await r.clone().json(); const { things, models, marks } = await r.json(), box = document.createElement('div'), title = document.createElement('h1'), rows = document.createElement('div'), said = document.createElement('p'), label = document.createElement('div'); let page = 0, last = localStorage.getItem('game03.test'), timer = 0, group = '', props = null, turn = 0, raining = false;
  if (!things.some((t) => t.id === last)) last = things[0].id; box.id = 'testing'; box.className = label.className = 'panel'; box.hidden = label.hidden = true; box.style.cssText = 'position:fixed;right:12px;top:50%;transform:translateY(-50%);width:270px;display:grid;gap:8px'; label.style.cssText = 'position:fixed;left:50%;top:64px;transform:translateX(-50%);padding:6px 12px;pointer-events:none;white-space:nowrap'; label.id = 'testname'; title.style.margin = '0'; said.style.cssText = 'margin:0;color:var(--dim)'; said.setAttribute('role', 'status'); rows.className = 'keylist'; box.append(title, rows, said); document.body.append(box, label);
  const show = (list) => { rows.hidden = title.hidden = !list; said.hidden = list; box.hidden = false; clearTimeout(timer); }, close = () => { box.hidden = true; clearTimeout(timer); }, open = () => !box.hidden && !rows.hidden, groups = [...new Set(things.map((t) => t.group).filter(Boolean))];
  // what the numbers mean now: the groups and what belongs to none, or what is in the open group
  const all = () => (group ? things.filter((t) => t.group === group).map((t) => ({ name: t.name, id: t.id })) : [...groups.map((g) => ({ name: `${g} …`, group: g })), ...things.filter((t) => !t.group).map((t) => ({ name: t.name, id: t.id }))]);
  // more than nine: the ninth turns the page
  const lines = () => { const l = all(); if (l.length <= 9) return l; const n = Math.ceil(l.length / 8), at = page % n * 8; return [...l.slice(at, at + 8), { name: `More … (${page % n + 1} of ${n})`, more: true }]; };
  const pick = (n) => {
    const t = n > 0 && lines()[n - 1];
    if (t?.more) { page++; draw(); }
    else if (t?.group) { group = t.group; page = 0; draw(); }
    else if (t) ask(t.id);
    else if (n === 0 && group) { group = ''; page = 0; draw(); }
    else if (n === 0) close();
  };
  const draw = () => {
    title.textContent = group || 'Put down';
    const items = [...lines().map((t, i) => [t.name, String(i + 1), () => pick(i + 1)]),
      [`Again: ${things.find((t) => t.id === last).name}`, 'P', () => ask(last)],
      [group ? 'Back' : 'Close', '0', () => pick(0)]];
    rows.replaceChildren(...items.map(([name, key, run]) => {
      const button = document.createElement('button'), hint = document.createElement('kbd');
      button.type = 'button';
      button.textContent = name;
      button.onclick = run;
      hint.textContent = key;
      button.append(hint);
      return button;
    }));
  };
  // the models that lie there; what draws them is loaded with the first
  const lay = async (list) => { if (!list || (!list.length && !props)) return; const n = ++turn, P = (props ??= import('./render/props.js').then((m) => new m.Props(G, label))), p = await P; if (n === turn && G.world) await p.set(list); };
  // over each target: how far off it is, what the last hit did, and how many hits and seconds it took to bring one down
  let targets = [], drawing = 0; const V = G.camera.position.clone();
  const frame = () => { drawing = targets.length ? requestAnimationFrame(frame) : 0; for (const t of targets) { V.set(t.x, t.y + 2.15, t.z).project(G.camera); const on = V.z < 1 && Math.abs(V.x) < 1 && Math.abs(V.y) < 1; t.e.hidden = !on; if (on) t.e.style.transform = `translate(${((V.x + 1) / 2 * innerWidth).toFixed(1)}px,${((1 - V.y) / 2 * innerHeight).toFixed(1)}px) translate(-50%,calc(-100% - 12px))`; } };
  const aims = (list = []) => { if (list.length === targets.length && list.every((t, i) => t.id === targets[i].id && t.x === targets[i].x && t.z === targets[i].z)) return; for (const t of targets) t.e.remove(); targets = list.map((t) => { const e = document.createElement('div'); e.className = 'panel aimed'; e.style.cssText = 'position:fixed;left:0;top:0;padding:3px 8px;pointer-events:none;white-space:pre;text-align:center;font-size:12px;line-height:1.3'; e.textContent = `${t.m} m`; document.body.append(e); return { ...t, e, n: 0, from: 0, last: 0, fell: '' }; }); if (targets.length && !drawing) frame(); };
  const hit = ({ id, flags, n }) => {
    const t = targets.find((q) => q.id === id); if (!t) return; const now = performance.now(); if (!t.n || now - t.last > 2000) { t.n = 0; t.from = now; } t.n++; t.last = now; if (flags & 2) { t.fell = `Down: ${t.n} ${t.n === 1 ? 'hit' : 'hits'}, ${((now - t.from) / 1000).toFixed(2)} s`; t.n = 0; }
    t.e.textContent = `${t.m} m   ${flags & 128 ? 'helmet off' : `${n}${flags & 1 ? ' head' : ''}`}${t.fell ? `\n${t.fell}` : ''}`;
  };
  // the bots of the whole match: '' as always, 'still' frozen, 'away' (battle.js, rest). While they are frozen the screen says so
  const sign = document.createElement('div'); sign.id = 'frozen'; sign.textContent = 'Bots are frozen'; sign.setAttribute('role', 'status'); document.body.append(sign); let bar = null;
  const state = (v) => { if (v !== undefined) rest = v; sign.hidden = rest !== 'still'; bar?.(); }; state();
  const post = async (o) => { try { return await (await fetch(URL, { method: 'POST', headers: H, body: JSON.stringify({ token: client.net.token, ...o }) })).json(); } catch { return { said: 'The server didn’t answer' }; } };
  const hold = async (on) => { const a = await post({ hold: on }); state(a.rest); return a; };
  const again = () => fetch(URL, { headers: H }).then((q) => q.json()).then((q) => state(q.rest)).catch(() => {});   // (after a new start of the server or the match)
  // the tab in the menu: the switch for the bots, and everything the list has. done(): back to the game, where it was put down
  let note = null; const tab = (root, done) => {
    const top = document.createElement('div'), text = document.createElement('strong'), sw = document.createElement('button'), all = document.createElement('div'); note = document.createElement('p'); note.setAttribute('role', 'status'); top.className = 'freeze'; all.className = 'things'; sw.type = 'button'; top.append(text, sw);
    sw.onclick = async () => { note.textContent = (await hold(rest !== 'still')).said || ''; }; bar = () => { const on = rest === 'still'; top.classList.toggle('on', on); text.textContent = on ? 'All bots are frozen, and the match stands still' : rest === 'away' ? 'All bots are away, and the match stands still' : 'The bots play as always'; sw.textContent = on ? 'Turn the bots on again' : 'Freeze all bots'; sw.hidden = rest === 'away'; }; bar();
    for (const g of [...groups, '']) { const l = things.filter((t) => t.group === g && t.id !== 'freeze'); if (!l.length) continue; const s = document.createElement('section'), h = document.createElement('h2'); h.textContent = g || 'Other'; s.append(h, ...l.map((t) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t.name; b.onclick = async () => { const a = await ask(t.id); note.textContent = a.said || a.error || ''; if (a.ok && client.alive) done(); }; return b; })); all.append(s); }
    root.replaceChildren(top, note, all);
  };
  const selected = async () => { if (note) note.textContent = 'What you choose is put down where you look, and the menu closes.'; if (rest !== 'still') { const a = await hold(true); if (!a.ok && note) note.textContent = a.said; } };
  const tell = (text) => { said.textContent = text; show(false); timer = setTimeout(close, 1800); };
  const ask = async (what) => {
    if (what !== 'undo' && what !== 'clear' && what !== 'finishRound') { last = what; localStorage.setItem('game03.test', what); } const a = await post({ what, yaw: input.yaw, pitch: input.pitch }); state(a.rest);
    if (a.kit !== undefined) { client.kit = a.kit; localStorage.setItem('game03.kit', String(a.kit)); for (const t of targets) { t.n = 0; t.fell = ''; t.e.textContent = `${t.m} m`; } }   // (and so it stays at the next drop)
    if (a.fire) { const { yaw, pitch } = input, till = performance.now() + a.fire * 1000, hold = setInterval(() => { const on = performance.now() < till && client.alive; input.mouse.l = on; input.yaw = yaw; input.pitch = pitch; if (!on) clearInterval(hold); }, 16); }   // (his own rifle, held on that spot)
    if (Number.isFinite(a.yaw)) { input.yaw = a.yaw; input.pitch = 0; }   // (put somewhere, looking that way)
    if (a.minimap) { const q = G.small.next(); a.said = `Small map: ${q.name.toLowerCase()}. Also in the menu under Graphics, and in Settings on the launch page`; }
    if (a.clothes) a.said = G.swap() ? 'You wear the other side’s clothes (only you see it)' : 'Your own side’s clothes again';
    if (a.indoors) a.said = G.indoors();
    if (a.sights) { G.sights.all = !G.sights.all; a.said = G.sights.all ? 'Every class’s gun: through its sight' : 'Only the long rifle through its sight'; }
    if (a.rain) { raining = !raining; G.weather?.(raining ? 'rain' : null); a.said = raining ? 'Rain (only you see it)' : 'The weather of the match again'; }
    if (a.hour) { const night = a.hour > 0 || !G.night; G.hour(night ? 23 : null); G.night = night; if (a.hour < 0) a.said = night ? 'Night (only you see it)' : 'The hour of the match again'; }
    if (a.sounds) ['weapons', 'vehicles', 'around', 'radio', 'screen'].forEach((id, i) => setTimeout(() => { if (id === 'radio') radio.hear('yes', { who: 1 }); else G.sound.example(id); }, i * 1700));
    if (a.radio) { const n = radio.demo(([id, k], left) => tell(`${id}, wording ${k + 1} (${left} left)`)); if (!n) a.said = 'No voices: they are turned down, or not here yet'; }
    tell(a.said || a.error || ''); try { aims(a.marks); await lay(a.models); } catch (e) { console.error(e); tell('That model could not be shown'); } return a;
  };
  const first = setInterval(() => { if (G.world && client.alive) { clearInterval(first); aims(marks); lay(models).catch(console.error); } }, 500);   // (what lay there before the page was loaded)
  // while the list is open its numbers are its own: caught before the game takes them for weapons
  addEventListener('keydown', (e) => { if (!open() || e.repeat) return; const n = /^(?:Digit|Numpad)(\d)$/.exec(e.code)?.[1]; if (n === undefined && e.code !== 'Escape') return; e.stopImmediatePropagation(); e.preventDefault(); if (n === undefined) close(); else pick(n); });
  return Object.assign(() => { if (open()) return ask(last); group = ''; page = 0; draw(); show(true); }, { hit, root: box, open, close, tab, selected, again });
}
