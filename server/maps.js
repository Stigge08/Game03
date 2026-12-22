// The maps folder: finished maps in files (<name>.g3map), and the one being played, by the hash clients fetch it under.
import { readFileSync, writeFileSync, renameSync, readdirSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
import { decodeMap, encodeMap } from '../shared/terrain.js';

export const goodName = (n) => typeof n === 'string' && /^[a-z0-9][a-z0-9-]{0,39}$/.test(n);
export function prepare(bytes) { const map = decodeMap(bytes); return { map, bytes, gz: gzipSync(bytes, { level: 6 }), hash: createHash('sha256').update(bytes).digest('hex').slice(0, 16) }; }
export class MapStore {
  constructor(dir) { this.dir = dir; mkdirSync(dir, { recursive: true }); }
  list() { return readdirSync(this.dir).filter((f) => f.endsWith('.g3map')).map((f) => f.slice(0, -6)).filter(goodName).sort(); }
  read(name) { if (!goodName(name)) throw new Error('bad map name'); return readFileSync(join(this.dir, `${name}.g3map`)); }
  save(name, bytes) {   // written again from what was read, so only a sound map reaches the disk
    if (!goodName(name)) throw new Error('use small letters, digits and dashes for the name');
    const m = decodeMap(bytes); m.meta.name = name; const out = encodeMap(m), p = join(this.dir, `${name}.g3map`);
    writeFileSync(p + '.tmp', out); renameSync(p + '.tmp', p); return out;
  }
}
