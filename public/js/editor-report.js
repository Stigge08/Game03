// What the checks of the editor and the bots' battles found, as a text to give to whoever is to put the map right:
// first in words, then the numbers behind them
const n1 = (v) => (Number.isFinite(v) ? Math.round(v * 10) / 10 : v ?? '-'), LAMP = { green: 'good', yellow: 'could be better', red: 'WRONG' };
const at = (o) => (Number.isFinite(o.x) ? ` [at ${n1(o.x)}, ${n1(o.z)}]` : '');

// seen: { verdict, says, fresh, runs, ways, weight, measured } as in editor-check.js
export function reportOf(map, seen, now = new Date()) {
  const { meta } = map, out = [], add = (...lines) => out.push(...lines), head = (t) => add('', `== ${t} ==`);
  add(`Report on the map "${meta.name || 'without a name'}", ${now.toISOString()}`, `Size ${map.size} m, look ${meta.look || 'northern'}, ${meta.ready ? 'ready' : 'work in progress'}`);
  head('What the editor says'); for (const q of seen.verdict) add(`${LAMP[q.c] || 'not known yet'}: ${q.text}${at(q)}`);
  head(`What the bots found${seen.runs.length ? seen.fresh ? '' : ' (before the last change)' : ': they have not played'}`); for (const q of seen.says) add(`${LAMP[q.c] || 'note'}: ${q.text}${at(q)}`);
  for (const r of seen.runs) {
    head(`Battle: ${r.mode ? 'Breakthrough' : 'Conquest'}, ${r.seconds} s`);
    add(`First fall after ${r.first} s, ${r.falls} fall a minute, an enemy near ${r.fighting}% of the time, longest calm ${r.calm} s`, `From dropping in to a fight: half within ${r.wait} s, nine of ten within ${r.late} s`);
    for (const f of r.flags) add(`Flag ${f.letter}${at(f)}: ${f.visits} minutes of visits, ${f.falls} fell, first reached after ${f.first ?? '-'} s`);
    for (const f of r.faults) add(`FAULT in the game: ${f}`); for (const f of r.found || []) add(`Odd: ${f.what}${f.more ? ` (${f.more})` : ''}${at(f)}`);
  }
  head('Ways that are blocked or poor'); const ways = (seen.ways?.out || []).filter((q) => !q.ok || q.poor); for (const q of ways) add(`${q.ok ? 'poor' : 'blocked'}: ${q.text}${at(q.block || {})}`); if (!ways.length) add(seen.ways ? 'none' : 'not looked at yet');
  head('The heaviest places, of what we allow'); for (const o of (seen.measured || seen.weight?.spots || []).slice(0, 8)) add(`${Math.round(o.share * 100)}%${o.name ? ` ${o.name}` : ''}${at(o)}${seen.measured ? ' measured' : ' estimated'}`);
  head('The map'); add(JSON.stringify({ battle: meta.battle, forts: meta.forts, params: meta.params, houses: map.houses?.list.length || 0, trees: map.trees?.n || 0 }));
  return `${out.join('\n')}\n`;
}
