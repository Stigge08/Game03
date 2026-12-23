// The list of things to put down for testing (server/testing.js). main.js loads this only when the server says it may be
// used, which is with --dev on this computer: other players never get it. P opens the list, a number chooses, and P again does the last thing once more.
const H = { 'x-game03-editor': '1' }, URL = '/api/test/things';
export async function testing(client, input) {
  const r = await fetch(URL, { headers: H }); if (!r.ok) return null; const { things } = await r.json(), box = document.createElement('div'), said = document.createElement('p'), rows = document.createElement('div'); let last = localStorage.getItem('game03.test'), timer = 0;
  if (!things.some((t) => t.id === last)) last = things[0].id; box.id = 'testing'; box.className = 'panel'; box.hidden = true; box.style.cssText = 'position:fixed;right:12px;top:50%;transform:translateY(-50%);width:260px;display:grid;gap:8px'; box.innerHTML = '<h1 style="margin:0">Put down</h1>'; said.style.cssText = 'margin:0;color:var(--dim)'; said.setAttribute('role', 'status'); rows.className = 'keylist'; box.append(rows, said); document.body.append(box);
  const show = (list) => { rows.hidden = !list; box.firstChild.hidden = !list; box.hidden = false; clearTimeout(timer); }, close = () => { box.hidden = true; clearTimeout(timer); }, open = () => !box.hidden && !rows.hidden;
  const draw = () => { rows.replaceChildren(...[...things.map((t, i) => [t.name, `${i + 1}`]), [`Again: ${things.find((t) => t.id === last).name}`, 'P'], ['Close', '0']].map(([name, key]) => { const d = document.createElement('div'), a = document.createElement('span'), k = document.createElement('kbd'); a.textContent = name; k.textContent = key; d.append(a, k); return d; })); };
  const ask = async (what) => {
    if (what !== 'undo' && what !== 'clear') { last = what; localStorage.setItem('game03.test', what); } let a; try { a = await (await fetch(URL, { method: 'POST', headers: H, body: JSON.stringify({ token: client.net.token, what, yaw: input.yaw, pitch: input.pitch }) })).json(); } catch { a = { said: 'The server didn’t answer' }; }
    said.textContent = a.said || a.error || ''; show(false); timer = setTimeout(close, 1800);
  };
  // while the list is open its numbers are its own: caught before the game takes them for weapons
  addEventListener('keydown', (e) => { if (!open() || e.repeat) return; const n = /^(?:Digit|Numpad)(\d)$/.exec(e.code)?.[1]; if (n === undefined && e.code !== 'Escape') return; e.stopImmediatePropagation(); e.preventDefault(); if (n > 0 && things[n - 1]) ask(things[n - 1].id); else if (!(n > 0)) close(); }, true);
  return () => { if (open()) return ask(last); said.textContent = ''; draw(); show(true); };
}
