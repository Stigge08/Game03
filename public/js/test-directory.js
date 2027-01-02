import { mobileProfile } from './mobile.js';
import { TARGETS, DISTANCES } from '../../shared/range.js';
// The server owns the actions and their groups. Keep unclassified
// additions reachable in Other until they have a permanent home here.
const areas = {
  'Explosives': ['Explosives range', 'Breach packs and bombs'],
  'Weapons': ['Firing range', 'Ammunition', 'Weapons', 'Launchers', 'Scopes', 'Base guns'],
  'Soldiers': ['Soldiers', 'Helmet', 'Classes', 'Class tools', 'Grapple hook', 'Grapple hook bots', 'Swimming', 'Tools in hand', 'Packs and grenades', 'Engineer', 'Engineer bots', 'Bots on foot', 'Windows', 'Parachute', 'Clothes and guns', 'Death camera', 'Changing side'],
  'Vehicles': ['Vehicles', 'Bot crews', 'Bots against vehicles', 'Roof gun', 'Tyres', 'Tank', 'Boats', 'Amphibious transport', 'Hangar ship', 'Helicopter', 'Transport helicopter', 'Transport doors and jumping', 'Ropes', 'Fuel'],
  'Environment': ['Weather', 'Lighting', 'Destruction', 'Trees and plants', 'Rocks', 'Houses', 'Village', 'Military base'],
  'Effects & audio': ['Fires', 'Blasts & fire', 'Effects', 'Breaking and effects'],
  'Match & tools': ['Match', 'Breakthrough', 'Small map', 'Remove'],
};
const sections = {
  lastResort: 'Breakthrough',
  targets: 'Firing range', far: 'Firing range', sights: 'Firing range', gun: 'Firing range',
  full: 'Ammunition', rain: 'Weather', dusk: 'Weather', inside: 'Houses',
  fall: 'Destruction', mend: 'Destruction', material: 'Destruction',
  blast: 'Blasts & fire', heavy: 'Blasts & fire', fire: 'Blasts & fire',
};
const aliases = {
  lastResort: 'nuke missile rocket mushroom cloud launch explosion center centre',
  range: 'proximity mine rockets breach packs moving patrol mixed group soldiers explosives grenade launcher tank car helicopter house enemies reset targets blast',
  finishRound: 'end game scoreboard scorecard results achievements',
  full: 'ammo refill reload', ch_come: 'proximity mine',
  f_boom: 'depot explosion', f_boom2: 'depot explosion',
};
const quick = ['range', 'lastResort', 'localPair', 'localPads', 'split', 'full', 'targets', 'undo', 'clear', 'finishRound'];
const normalize = s => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function directory(things) {
  const tests = things.filter(t => !t.id.startsWith('class_')).map(t => {
    const section = sections[t.id] || t.group || 'Other';
    const area = Object.keys(areas).find(a => areas[a].includes(section)) || 'Other';
    const name = t.id === 'range' ? 'Shooting range · All in front of me' : t.name;
    const words = normalize([name, area, section, t.group, t.id, aliases[t.id]].join(' '));
    return { ...t, name, section, area, words };
  });
  const featured = quick.map(id => tests.find(t => t.id === id)).filter(Boolean);
  const categories = ['Quick access', ...Object.keys(areas), 'Other'].filter(a =>
    a === 'Quick access' || tests.some(t => t.area === a));
  function find(area, query = '') {
    const words = normalize(query).split(' ').filter(Boolean);
    if (words.length) return tests.filter(t => words.every(w => t.words.includes(w)));
    if (area === 'Quick access') return featured;
    return tests.filter(t => t.area === area);
  }
  return { categories, find };
}

// Keep the selection when a player switches class, searches or returns after a shot.
function rangeControls(run, initial = {}) {
  const panel = document.createElement('div');
  panel.className = 'range-controls';
  panel.innerHTML = `
    <div role="group" aria-label="Range targets"></div>
    <div role="group" aria-label="Distance in metres"></div>
    <button type="button" class="patrol" aria-pressed="false">Moving targets · Infantry patrol</button>
    <button type="button" data-test="range">Start shooting range</button>
    <button type="button" data-test="preset">All in front of me<small>Original explosives layout · Infantry, vehicles and a house at staggered distances</small></button>`;
  const [targets, distances, patrol, launch, preset] = panel.children;
  function choices(row, items, initial) {
    const select = key => {
      row.dataset.value = key;
      for (const b of row.children) b.setAttribute('aria-pressed', String(b.value === key));
      launch.textContent = 'Spawn ' + targets.querySelector('[aria-pressed=true]').textContent + ' · ' + (distances.dataset.value || '25') + ' m';
    };
    for (const [key, name] of items) {
      const b = document.createElement('button');
      b.type = 'button'; b.value = key; b.textContent = name;
      b.onclick = () => select(key); row.append(b);
    }
    select(initial);
  }
  choices(targets, Object.entries(TARGETS), Object.hasOwn(TARGETS, initial.target) ? initial.target : 'soldier');
  choices(distances, DISTANCES.map(d => [String(d), d + ' m']), DISTANCES.includes(initial.distance) ? String(initial.distance) : '25');
  patrol.setAttribute('aria-pressed', String(initial.moving === true));
  const moving = () => patrol.getAttribute('aria-pressed') === 'true';
  patrol.onclick = () => patrol.setAttribute('aria-pressed', String(!moving()));
  launch.onclick = () => run('range', { moving: moving(), target: targets.dataset.value, distance: Number(distances.dataset.value) });
  preset.onclick = () => run('range', { target: 'preset', moving: moving() });
  return panel;
}

export function mountDirectory(root, things, run, initial) {
  if (!mobileProfile(navigator, matchMedia('(pointer: coarse)').matches)) {
    things = [...things,
      { id: 'localPair', name: 'Split screen · Keyboard + controller', group: 'Match' },
      { id: 'localPads', name: 'Split screen · Two controllers', group: 'Match' },
      { id: 'split', name: 'Split screen · Benchmark', group: 'Match' }];
  }
  const { categories, find } = directory(things);
  root.className = 'test-directory';
  root.innerHTML = `
    <div class="test-search"><input type="search" aria-label="Search all tests" placeholder="Search all tests · grenade, helicopter, fuel…" autocomplete="off" spellcheck="false">
    <button type="button" hidden>Clear search</button></div>
    <nav aria-label="Test categories"></nav>
    <div class="test-results"><strong role="status"></strong><div class="things"></div></div>`;
  const search = root.querySelector('input'), clear = root.querySelector('button'), nav = root.querySelector('nav');
  const status = root.querySelector('strong'), list = root.querySelector('.things');
  const range = rangeControls(run, initial);
  let current = categories[0];
  const button = (parent, label, action) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label; b.onclick = action; parent.append(b);
    return b;
  };
  function draw() {
    const query = search.value.trim(), matches = find(current, query);
    clear.hidden = !query;
    for (const b of nav.children) b.setAttribute('aria-pressed', String(!query && b.dataset.area === current));
    status.textContent = query ? matches.length ? `${matches.length} results across all categories` : 'No matches. Try a shorter search.' :
      current;
    list.replaceChildren();
    const groups = new Map();
    for (const t of matches) {
      const title = t.id === 'range' ? 'Shooting range' : !query && current === 'Quick access' && t.group !== 'Explosives range' ? 'Common actions' : t.section;
      if (!groups.has(title)) {
        const section = document.createElement('section'), heading = document.createElement('h2');
        heading.textContent = title;
        section.append(heading); list.append(section); groups.set(title, section);
      }
      if (t.id === 'range') { groups.get(title).append(range); continue; }
      const b = button(groups.get(title), t.name, () => t.id === 'localPair' || t.id === 'localPads'
        ? location.assign('/play.html?auto&split=' + (t.id === 'localPads' ? 'pads' : 'keyboard'))
        : t.id === 'split'
        ? window.open('/bench.html?split=vertical&base=2&hour=23', '_blank', 'noopener')
        : run(t.id));
      b.dataset.test = t.id;
    }
  }
  for (const area of categories) {
    const b = button(nav, area, () => {
      current = area; search.value = ''; draw();
      (root.closest('#menu') || document.scrollingElement).scrollTop = 0;
    });
    b.dataset.area = area;
    const count = document.createElement('span'); count.textContent = find(area).length; b.append(count);
  }
  search.oninput = draw;
  clear.onclick = () => { search.value = ''; draw(); search.focus(); };
  draw();
}
