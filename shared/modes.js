// Which modes a map is ready for, and what is missing. The editor shows it and adds what is missing (editor.js, mend), the
// server draws only maps that are ready (matches.js), and the menu offers no others. A new mode is a line in NEEDS.
import { MODES, ZONE, inOrder, letter } from './battle.js';
import { heightAt, waterAt } from './terrain.js';
import { beyond, fortAt, fortsOf } from './fort.js';
import { shipFits } from './ships.js';

export const FLAGS = 3, APART = 30, STAGES = 25;   // FLAGS: the fewest; APART: m between two flags; STAGES: m at least from one sector of Breakthrough to the next
const wet = (map, p) => { const w = waterAt(map, p.x, p.z); return w !== null && w > heightAt(map, p.x, p.z); }, far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
// Each gives what is wrong as [{ fix, text }]. fix: 'base1', 'base2', 'flags' (some are missing or stand badly) or 'line' (they must all be placed anew)
const NEED = {
  bases(map) {
    const { battle, ships = [] } = map.meta; return [0, 1].flatMap((i) => {
      const b = battle?.bases[i], s = ships.find((q) => q[3] === i + 1), no = (text) => [{ fix: `base${i + 1}`, text: `Side ${i + 1} ${text}` }];
      if (!b || !(s || fortAt(map, b))) return no('needs a base on land or a hangar ship'); if (s && !shipFits(map, s)) return no('has a hangar ship in water that is too shallow'); return wet(map, b) ? no(s ? 'has its landing place under water' : 'has its base under water') : [];
    });
  },
  flags(map) {
    const flags = map.meta.battle?.flags || [], out = [], add = (text) => out.push({ fix: 'flags', text }), good = flags.filter((f, i) => { const why = badFlag(map, flags, i); if (why) add(`Flag ${letter(inOrder(flags, ...map.meta.battle.bases).indexOf(f))} ${why}`); return !why; });
    if (flags.length < FLAGS) add(`${flags.length ? `Only ${flags.length} flag${flags.length > 1 ? 's' : ''}` : 'No flags'}: at least ${FLAGS} are needed`); else if (good.length < FLAGS && !out.length) add('Too few flags'); return out;
  },
  // the flags, in three lots, lie one behind the other on the way from the attackers' base to the defenders'
  line(map) {
    const { bases, flags } = map.meta.battle || {}; if (!flags || flags.length < FLAGS) return []; const [a, b] = bases, l = far(a, b) || 1, all = inOrder(flags, a, b), one = Math.floor(all.length / 3), two = one + Math.ceil((all.length - one) / 2), at = [all.slice(0, one), all.slice(one, two), all.slice(two)].map((q) => { return q.reduce((v, f) => v + ((f.x - a.x) * (b.x - a.x) + (f.z - a.z) * (b.z - a.z)) / l, 0) / q.length; });
    return at[1] - at[0] < STAGES || at[2] - at[1] < STAGES ? [{ fix: 'line', text: 'The flags must lie one after the other on the way between the bases' }] : [];
  },
};
// why flag i can't be where it is, or ''. Of two that are too close the later one is the wrong one
export function badFlag(map, flags, i) { const f = flags[i]; return wet(map, f) ? 'is under water' : fortsOf(map).some((q) => beyond(q, f.x, f.z) < ZONE) ? 'is too close to a base' : flags.some((q, k) => k < i && far(f, q) < APART) ? 'is too close to another flag' : ''; }
const NEEDS = [['bases', 'flags'], ['bases', 'flags', 'line']];   // in the order of MODES
// [{ mode, name, ready, lacks: [{ fix, text }] }], one for each mode
export const modesOf = (map) => MODES.map((name, mode) => { const lacks = NEEDS[mode].flatMap((k) => NEED[k](map)); return { mode, name, ready: !lacks.length, lacks }; });
export const readyFor = (map) => modesOf(map).filter((q) => q.ready).map((q) => q.mode);
