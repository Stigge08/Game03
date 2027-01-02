import { mountDirectory } from './test-directory.js';
// Local development only. The test binding resets the current shooting range.
const H = { 'x-game03-editor': '1' };
export async function testing(client, input, G, radio, solo, launch, openTab, resort) {
  const URL = solo ? '/api/test/sandbox' : '/api/test/things';
  const r = await fetch(URL, { headers: H }); if (!r.ok) return null;
  let { rest, things, models, marks } = await r.json();
  let twilight, timer, props = null, turn = 0, raining = false;
  const box = document.createElement('div'), label = document.createElement('div');
  box.id = 'testing'; label.id = 'testname'; box.className = label.className = 'panel'; box.hidden = label.hidden = true;
  box.setAttribute('role', 'status');
  box.style.cssText = 'position:fixed;right:12px;top:50%;width:270px;padding:12px;pointer-events:none';
  label.style.cssText = 'position:fixed;left:50%;top:64px;transform:translateX(-50%);padding:6px 12px;pointer-events:none;white-space:nowrap';
  document.body.append(box, label);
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
  // Classes stay available while browsing. Changing equipment never reruns a scenario.
  let note, refresh;
  const tab = (root, done) => {
    const top = document.createElement('div'), all = document.createElement('div');
    top.className = 'test-toolbar';
    top.innerHTML = '<div class="test-kits" role="group" aria-label="Class"></div><div class="test-actions"><span></span><button type="button"></button><button type="button" class="range-reset"></button></div>';
    const kits = top.firstElementChild, text = top.querySelector('span'), [sw, reset] = top.querySelectorAll('button');
    note = document.createElement('p');
    note.setAttribute('role', 'status');
    const run = async (id, options, stay = false) => {
      const a = await ask(id, options);
      note.textContent = a.said || a.error || '';
      if (a.ok && client.alive && !stay) done();
    };
    for (const t of things.filter(t => t.id.startsWith('class_'))) {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = t.name; b.dataset.kit = t.id.slice(6);
      b.onclick = () => run(t.id, {}, true);
      kits.append(b);
    }
    refresh = () => {
      for (const b of kits.children) b.setAttribute('aria-pressed', String(Number(b.dataset.kit) === client.kit));
      reset.textContent = 'Reset test · ' + input.cap('test', 'Unbound');
    };
    reset.onclick = () => run('range', { reset: true });
    sw.onclick = async () => { note.textContent = (await hold(rest !== 'still')).said || ''; };
    bar = () => {
      text.textContent = rest === 'still' ? 'Bots frozen' : rest === 'away' ? (solo ? 'Solo field' : 'Bots away') : 'Bots active';
      sw.textContent = rest === 'still' ? 'Resume bots' : 'Freeze bots';
      sw.hidden = rest === 'away';
      refresh();
    };
    bar();
    mountDirectory(all, things, run, launch?.options);
    root.replaceChildren(top, note, all);
  };
  const selected = async () => {
    refresh();
    note.textContent = 'Switch class without moving targets. Reset restores the range and refills ammo.';
    if (rest !== 'still') { const a = await hold(true); if (!a.ok) note.textContent = a.said; }
  };
  const tell = text => {
    box.textContent = text; box.hidden = false; clearTimeout(timer);
    timer = setTimeout(() => { box.hidden = true; }, 2200);
  };
  const ask = async (what, options = {}) => {
    const a = await post({ what, yaw: input.yaw, pitch: input.pitch, ...options }); state(a.rest);
    if (a.kit !== undefined) { client.kit = a.kit; refresh(); localStorage.setItem('game03.kit', String(a.kit)); for (const t of targets) { t.n = 0; t.fell = ''; t.e.textContent = `${t.m} m`; } }   // (and so it stays at the next drop)
    if (a.fire) { const { yaw, pitch } = input, till = performance.now() + a.fire * 1000, hold = setInterval(() => { const on = performance.now() < till && client.alive; input.mouse.l = on; input.yaw = yaw; input.pitch = pitch; if (!on) clearInterval(hold); }, 16); }   // (his own rifle, held on that spot)
    if (Number.isFinite(a.yaw)) { input.yaw = a.yaw; input.pitch = a.pitch ?? 0; }   // (put somewhere, looking that way)
    if (a.ok && a.previewStrike) resort.preview(client, input);
    else if (a.ok && what === 'range') resort.cancelPreview();
    if (a.minimap) { const q = G.small.next(); a.said = `Small map: ${q.name.toLowerCase()}. Also in the menu under Graphics, and in Settings on the launch page`; }
    if (a.take) setTimeout(() => input.orders.take(a.take), 400);   // (when the new class has come)
    if (a.clothes) a.said = G.swap() ? 'You wear the other side’s clothes (only you see it)' : 'Your own side’s clothes again';
    if (a.indoors) a.said = G.indoors();
    if (a.sights) { G.sights.all = !G.sights.all; a.said = G.sights.all ? 'Every class’s gun: through its sight' : 'Only the long rifle through its sight'; }
    if (a.rain) { raining = !raining; G.weather?.(raining ? 'rain' : null); a.said = raining ? 'Rain (only you see it)' : 'The weather of the match again'; }
    if (a.hour) clearInterval(twilight);
    if (a.dusk) {
      const start = performance.now();
      G.hour(20.45);
      G.night = true;
      twilight = setInterval(() => {
        const t = (performance.now()-start)/1000;
        if (t >= 24) { clearInterval(twilight); G.hour(23); }
        else G.hour(20.45 + t*.04);
      }, 120);
    } else if (a.hour) { const night = a.hour > 0 || !G.night; G.hour(night ? 23 : null); G.night = night; if (a.hour < 0) a.said = night ? 'Night (only you see it)' : 'The hour of the match again'; }
    if (a.sounds) ['weapons', 'vehicles', 'around', 'radio', 'screen'].forEach((id, i) => setTimeout(() => { if (id === 'radio') radio.hear('yes', { who: 1 }); else G.sound.example(id); }, i * 1700));
    if (a.radio) { const n = radio.demo(([id, k], left) => tell(`${id}, wording ${k + 1} (${left} left)`)); if (!n) a.said = 'No voices: they are turned down, or not here yet'; }
    tell(a.said || a.error || ''); try { aims(a.marks); await lay(a.models); } catch (e) { console.error(e); tell('That model could not be shown'); } return a;
  };
  const first = setInterval(async () => {
    if (!G.world || !client.alive) return;
    clearInterval(first);
    aims(marks); lay(models).catch(console.error);
    if (!solo) return;
    if (launch?.what === 'field') return;
    if (!launch || !things.some(t => t.id === launch.what)) return openTab();
    const result = await ask(launch.what, launch.options);
    if (!result.ok) {
      openTab();
      note.textContent = result.said || result.error || 'Select a test to retry.';
    }
  }, 100);
  return Object.assign(() => ask('range', { reset: true }), { hit, tab, selected, again, field: () => solo && rest === 'away' });
}
