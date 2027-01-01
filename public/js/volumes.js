// How loud each kind of sound is, 0 to 1: one list for the game (T) and the launch screen (Settings), and where the browser
// keeps it. Which kind a sound is of is told in sound.js (OF). `all` lies over everything, and `war` has a level of its own.
// `most` is how loud a kind is at 100%, where that is more than its sounds are made: the radio may be turned up over the battle.
export const VOLUMES = [
  { id: 'all', name: 'Everything', key: 'game03.volume', first: 0.7 },
  { id: 'music', name: 'Music', key: 'game03.volume.music', first: 0.7 },
  { id: 'weapons', name: 'Weapons and explosions', key: 'game03.volume.weapons', first: 1 },
  { id: 'vehicles', name: 'Vehicles', key: 'game03.volume.vehicles', first: 1 },
  { id: 'around', name: 'Surroundings', key: 'game03.volume.around', first: 1 },
  { id: 'radio', name: 'Radio', key: 'game03.volume.radio', first: 0.7, most: 1.5 },
  { id: 'screen', name: 'Interface', key: 'game03.volume.screen', first: 1 },
  { id: 'war', name: 'War in the distance', key: 'game03.warsound', first: 0 },
];
const entry = (id) => VOLUMES.find((q) => q.id === id);
export function volume(id) { const { key, first } = entry(id), kept = globalThis.localStorage?.getItem(key), v = kept === null || kept === undefined || kept === '' ? first : Number(kept); return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : first; }
export const gain = (id, v) => v * (entry(id).most ?? 1);
export function keep(id, v) { globalThis.localStorage?.setItem(entry(id).key, String(v)); }
export const shown = (v) => (v > 0 ? `${Math.round(v * 100)}%` : 'off');
