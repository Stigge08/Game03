// The list of things to put down for testing (server/testing.js). main.js loads this only when the server says it may be
// used, which is with --dev on this computer: other players never get it. P opens the
// list, a number opens a group and chooses in it, and P again does the last thing once more.
const H = { 'x-game03-editor': '1' }, URL = '/api/test/things';
export async function testing(client, input, G) {
  const r = await fetch(URL, { headers: H }); if (!r.ok) return null; const { things, models } = await r.json(), box = document.createElement('div'), title = document.createElement('h1'), rows = document.createElement('div'), said = document.createElement('p'), label = document.createElement('div'); let last = localStorage.getItem('game03.test'), timer = 0, group = '', props = null, turn = 0;
  if (!things.some((t) => t.id === last)) last = things[0].id; box.id = 'testing'; box.className = label.className = 'panel'; box.hidden = label.hidden = true; box.style.cssText = 'position:fixed;right:12px;top:50%;transform:translateY(-50%);width:270px;display:grid;gap:8px'; label.style.cssText = 'position:fixed;left:50%;top:64px;transform:translateX(-50%);padding:6px 12px;pointer-events:none;white-space:nowrap'; label.id = 'testname'; title.style.margin = '0'; said.style.cssText = 'margin:0;color:var(--dim)'; said.setAttribute('role', 'status'); rows.className = 'keylist'; box.append(title, rows, said); document.body.append(box, label);
  const show = (list) => { rows.hidden = title.hidden = !list; said.hidden = list; box.hidden = false; clearTimeout(timer); }, close = () => { box.hidden = true; clearTimeout(timer); }, open = () => !box.hidden && !rows.hidden, groups = [...new Set(things.map((t) => t.group).filter(Boolean))];
  // what the numbers mean now: the groups and what belongs to none, or what is in the open group
  const lines = () => (group ? things.filter((t) => t.group === group).map((t) => ({ name: t.name, id: t.id })) : [...groups.map((g) => ({ name: `${g} …`, group: g })), ...things.filter((t) => !t.group).map((t) => ({ name: t.name, id: t.id }))]);
  const draw = () => { title.textContent = group || 'Put down'; rows.replaceChildren(...[...lines().map((t, i) => [t.name, `${i + 1}`]), [`Again: ${things.find((t) => t.id === last).name}`, 'P'], [group ? 'Back' : 'Close', '0']].map(([name, key]) => { const d = document.createElement('div'), a = document.createElement('span'), k = document.createElement('kbd'); a.textContent = name; k.textContent = key; d.append(a, k); return d; })); };
  // the models that lie there; what draws them is loaded with the first
  const lay = async (list) => { if (!list || (!list.length && !props)) return; const n = ++turn, P = (props ??= import('./render/props.js').then((m) => new m.Props(G, label))), p = await P; if (n === turn && G.world) await p.set(list); };
  const tell = (text) => { said.textContent = text; show(false); timer = setTimeout(close, 1800); };
  const ask = async (what) => {
    if (what !== 'undo' && what !== 'clear') { last = what; localStorage.setItem('game03.test', what); } let a; try { a = await (await fetch(URL, { method: 'POST', headers: H, body: JSON.stringify({ token: client.net.token, what, yaw: input.yaw, pitch: input.pitch }) })).json(); } catch { a = { said: 'The server didn’t answer' }; }
    tell(a.said || a.error || ''); try { await lay(a.models); } catch (e) { console.error(e); tell('That model could not be shown'); }
  };
  const first = setInterval(() => { if (G.world && client.alive) { clearInterval(first); lay(models).catch(console.error); } }, 500);   // (what lay there before the page was loaded)
  // while the list is open its numbers are its own: caught before the game takes them for weapons
  addEventListener('keydown', (e) => { if (!open() || e.repeat) return; const n = /^(?:Digit|Numpad)(\d)$/.exec(e.code)?.[1]; if (n === undefined && e.code !== 'Escape') return; e.stopImmediatePropagation(); e.preventDefault(); const t = n > 0 && lines()[n - 1]; if (t?.group) { group = t.group; draw(); } else if (t) ask(t.id); else if (n === '0' && group) { group = ''; draw(); } else if (!(n > 0)) close(); }, true);
  return () => { if (open()) return ask(last); group = ''; draw(); show(true); };
}
