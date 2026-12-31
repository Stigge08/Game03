// The maps folder: finished maps in files (<name>.g3map), and the one being played, by the hash clients fetch it under.
//   official/  the maps everyone plays. The editor opens them but never saves over them; one gets here only by `promote`
//   custom/    what the editor saves
//   backups/   what a save or a promotion replaced, <name>@<when>.g3map, the last KEEP of each name (not in git)
import { existsSync, readFileSync, writeFileSync, renameSync, readdirSync, statSync, mkdirSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
import { decodeMap, encodeMap } from '../shared/terrain.js';
import { readyFor } from '../shared/modes.js';

const KEEP = 10, EXT = '.g3map';
export const goodName = (n) => typeof n === 'string' && /^[a-z0-9][a-z0-9-]{0,39}$/.test(n);
const goodBackup = (n) => typeof n === 'string' && /^[a-z0-9][a-z0-9-]{0,39}@\d{4}-\d\d-\d\d-\d{6}(-\d+)?$/.test(n);
export function prepare(bytes) { const map = decodeMap(bytes); return { map, bytes, gz: gzipSync(bytes, { level: 6 }), hash: createHash('sha256').update(bytes).digest('hex').slice(0, 16) }; }
export class MapStore {
  constructor(dir, now = () => new Date()) { this.dir = dir; this.now = now; this.known = new Map(); for (const d of ['official', 'custom', 'backups']) mkdirSync(join(dir, d), { recursive: true }); }
  file(kind, name) { return join(this.dir, kind, name + EXT); }
  names(kind, good = goodName) { return readdirSync(join(this.dir, kind)).filter((f) => f.endsWith(EXT)).map((f) => f.slice(0, -EXT.length)).filter(good).sort(); }
  official(name) { return goodName(name) && existsSync(this.file('official', name)); }
  // the modes an official map is ready for (shared/modes.js), looked at once for each version of the file
  modes(name) { const { mtimeMs, size } = statSync(this.file('official', name)), key = `${mtimeMs}/${size}`, had = this.known.get(name); if (had?.key === key) return had.modes; let modes = []; try { modes = readyFor(decodeMap(readFileSync(this.file('official', name)))); } catch { /* (a broken file is ready for nothing) */ } this.known.set(name, { key, modes }); return modes; }
  ready() { return Object.fromEntries(this.names('official').map((n) => [n, this.modes(n)])); }
  // backups: the newest first
  list() { const official = this.names('official'), custom = this.names('custom').filter((n) => !official.includes(n)); return { official, custom, backups: this.names('backups', goodBackup).sort((a, b) => { const [m, s] = a.split('@'), [n, t] = b.split('@'); return m < n ? -1 : m > n ? 1 : s < t ? 1 : -1; }) }; }
  // name: a map's, or a backup's with its time
  read(name) { if (goodBackup(name)) return readFileSync(this.file('backups', name)); if (!goodName(name)) throw new Error('bad map name'); return readFileSync(this.file(this.official(name) ? 'official' : 'custom', name)); }
  save(name, bytes) {
    if (!goodName(name)) throw new Error('use small letters, digits and dashes for the name');
    if (this.official(name)) throw new Error(`"${name}" is an official map: save yours under another name`);
    return this.write('custom', name, bytes);
  }
  // makes one of the editor's maps official, under its own name or in place of another official one
  promote(name, as = name) {
    if (!goodName(name) || !goodName(as)) throw new Error('use small letters, digits and dashes for the name'); if (this.official(name)) throw new Error(`"${name}" is official already`);
    const out = this.write('official', as, readFileSync(this.file('custom', name))); rmSync(this.file('custom', name)); return out;
  }
  write(kind, name, bytes) {   // written again from what was read, so only a sound map reaches the disk
    const m = decodeMap(bytes); m.meta.name = name; const out = encodeMap(m), p = this.file(kind, name);
    if (existsSync(p)) { const old = readFileSync(p); if (old.equals(out)) return out; this.backup(name, old); }
    writeFileSync(p + '.tmp', out); renameSync(p + '.tmp', p); return out;
  }
  backup(name, bytes) {
    const d = this.now(), two = (v) => String(v).padStart(2, '0'), when = `${name}@${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;
    let id = when; for (let i = 1; existsSync(this.file('backups', id)); i++) id = `${when}-${i}`; writeFileSync(this.file('backups', id), bytes);
    for (const old of this.list().backups.filter((b) => b.startsWith(`${name}@`)).slice(KEEP)) rmSync(this.file('backups', old));
  }
}
