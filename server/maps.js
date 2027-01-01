// The maps folder: finished maps in files (<name>.g3map), and the one being played, by the hash clients fetch it under.
//   official/  the maps everyone plays. The editor opens them but never saves over them; one gets here only by `promote`
//   custom/    what the editor saves
//   backups/   what a save or a promotion replaced, <name>@<when>.g3map, the last KEEP of each name (not in git)
//   drafts/    what the editor keeps by itself while somebody works on a map, until he saves it (not in git)
// custom, backups and drafts may lie in a folder outside the project (`sharedMaps`), the same for every copy of it on this computer: then no map
// is lost in one of them. maps/custom/ here is still read, but nothing is written there any more.
import { closeSync, existsSync, openSync, readFileSync, readSync, writeFileSync, renameSync, readdirSync, statSync, mkdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { decodeMap, encodeMap } from '../shared/terrain.js';
import { readyFor } from '../shared/modes.js';

const KEEP = 10, EXT = '.g3map';
export const goodName = (n) => typeof n === 'string' && /^[a-z0-9][a-z0-9-]{0,39}$/.test(n);
const goodBackup = (n) => typeof n === 'string' && /^[a-z0-9][a-z0-9-]{0,39}@\d{4}-\d\d-\d\d-\d{6}(-\d+)?$/.test(n);
export function prepare(bytes) { const map = decodeMap(bytes); return { map, bytes, gz: gzipSync(bytes, { level: 6 }), hash: createHash('sha256').update(bytes).digest('hex').slice(0, 16) }; }
// where this computer keeps its maps: MAPS_DIR, or the folder Game03-maps beside the project if there is one
export function sharedMaps(root, env = process.env) { if (env.MAPS_DIR) return env.MAPS_DIR; const dir = join(dirname(root), 'Game03-maps'); return existsSync(dir) ? dir : undefined; }
// what a map's file says of itself, without reading the land
function headOf(file) { const f = openSync(file, 'r'); try { const a = Buffer.alloc(8); readSync(f, a, 0, 8, 0); const n = a.readUInt32LE(4); if (a.toString('latin1', 0, 4) !== 'G3M1' || n > 65536) return {}; const b = Buffer.alloc(n); readSync(f, b, 0, n, 8); return JSON.parse(b.toString()); } catch { return {}; } finally { closeSync(f); } }
export class MapStore {
  constructor(dir, now = () => new Date(), yours = dir) { this.dir = dir; this.yours = yours || dir; this.now = now; this.known = new Map(); this.heads = new Map(); mkdirSync(join(dir, 'official'), { recursive: true }); for (const d of ['custom', 'backups', 'drafts']) mkdirSync(join(this.yours, d), { recursive: true }); }
  file(kind, name) { const p = join(kind === 'official' ? this.dir : this.yours, kind, name + EXT); if (kind !== 'custom' || this.yours === this.dir || existsSync(p)) return p; const q = join(this.dir, kind, name + EXT); return existsSync(q) ? q : p; }
  names(kind, good = goodName) { const dirs = kind === 'official' ? [this.dir] : kind === 'custom' ? [...new Set([this.yours, this.dir])] : [this.yours], all = dirs.map((d) => join(d, kind)).filter(existsSync).flatMap((d) => readdirSync(d)); return [...new Set(all.filter((f) => f.endsWith(EXT)).map((f) => f.slice(0, -EXT.length)))].filter(good).sort(); }
  // { ready, at }: whether whoever made it calls it ready, and when it was last saved
  about(kind, name) { const p = this.file(kind, name), { mtimeMs, size } = statSync(p), key = `${p}/${mtimeMs}/${size}`; let q = this.heads.get(key); if (!q) this.heads.set(key, (q = { ready: headOf(p).ready === true, at: Math.round(mtimeMs) })); return q; }
  // which official maps are on main as they are here, and so with everyone who has the newest version: [names], null where there is no git
  sent() { let tree; try { tree = execFileSync('git', ['-C', this.dir, 'ls-tree', '--full-tree', 'origin/main', 'maps/official/'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000 }); } catch { return null; } return this.names('official').filter((n) => { const b = readFileSync(this.file('official', n)); return tree.includes(createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex')); }); }
  official(name) { return goodName(name) && existsSync(this.file('official', name)); }
  // the modes an official map is ready for (shared/modes.js), looked at once for each version of the file
  modes(name) { const { mtimeMs, size } = statSync(this.file('official', name)), key = `${mtimeMs}/${size}`, had = this.known.get(name); if (had?.key === key) return had.modes; let modes = []; try { modes = readyFor(decodeMap(readFileSync(this.file('official', name)))); } catch { /* (a broken file is ready for nothing) */ } this.known.set(name, { key, modes }); return modes; }
  ready() { return Object.fromEntries(this.names('official').map((n) => [n, this.modes(n)])); }
  // backups: the newest first. about: each map's `about`. drafts: what was not saved, the newest first
  list() { const official = this.names('official'), custom = this.names('custom').filter((n) => !official.includes(n)); return { official, custom, backups: this.names('backups', goodBackup).sort((a, b) => { const [m, s] = a.split('@'), [n, t] = b.split('@'); return m < n ? -1 : m > n ? 1 : s < t ? 1 : -1; }) }; }
  more() { const { official, custom } = this.list(); return { about: Object.fromEntries([...official.map((n) => [n, this.about('official', n)]), ...custom.map((n) => [n, this.about('custom', n)])]), drafts: this.names('drafts').map((name) => ({ name, at: this.about('drafts', name).at })).sort((a, b) => b.at - a.at) }; }
  // name: a map's, or a backup's with its time
  read(name) { if (goodBackup(name)) return readFileSync(this.file('backups', name)); if (!goodName(name)) throw new Error('bad map name'); return readFileSync(this.file(this.official(name) ? 'official' : 'custom', name)); }
  save(name, bytes) {
    if (!goodName(name)) throw new Error('use small letters, digits and dashes for the name');
    if (this.official(name)) throw new Error(`"${name}" is an official map: save yours under another name`);
    return this.write('custom', name, bytes);
  }
  // what somebody works on, kept by itself in case he never saves it
  draft(name, bytes) { if (!goodName(name)) throw new Error('bad map name'); decodeMap(bytes); const p = this.file('drafts', name); writeFileSync(p + '.tmp', bytes); renameSync(p + '.tmp', p); }
  readDraft(name) { if (!goodName(name)) throw new Error('bad map name'); return readFileSync(this.file('drafts', name)); }
  dropDraft(name) { if (goodName(name)) rmSync(this.file('drafts', name), { force: true }); }
  // taken away: it is still among the earlier versions
  remove(name) { if (!goodName(name)) throw new Error('bad map name'); if (this.official(name)) throw new Error(`"${name}" is an official map and stays`); const p = this.file('custom', name); this.backup(name, readFileSync(p)); rmSync(p); this.dropDraft(name); }
  // makes one of the editor's maps official, under its own name or in place of another official one
  promote(name, as = name) {
    if (!goodName(name) || !goodName(as)) throw new Error('use small letters, digits and dashes for the name'); if (this.official(name)) throw new Error(`"${name}" is official already`);
    const out = this.write('official', as, readFileSync(this.file('custom', name))); rmSync(this.file('custom', name)); return out;
  }
  write(kind, name, bytes) {   // written again from what was read, so only a sound map reaches the disk
    const m = decodeMap(bytes); m.meta.name = name; if (kind === 'official') delete m.meta.ready; const out = encodeMap(m), had = this.file(kind, name), p = join(kind === 'official' ? this.dir : this.yours, kind, name + EXT); if (kind === 'custom') this.dropDraft(name);
    if (existsSync(had)) { const old = readFileSync(had); if (old.equals(out)) return out; this.backup(name, old); }
    writeFileSync(p + '.tmp', out); renameSync(p + '.tmp', p); return out;
  }
  backup(name, bytes) {
    const d = this.now(), two = (v) => String(v).padStart(2, '0'), when = `${name}@${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;
    let id = when; for (let i = 1; existsSync(this.file('backups', id)); i++) id = `${when}-${i}`; writeFileSync(this.file('backups', id), bytes);
    for (const old of this.list().backups.filter((b) => b.startsWith(`${name}@`)).slice(KEEP)) rmSync(this.file('backups', old));
  }
}
