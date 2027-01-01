// Makes a map without the editor:  node tools/make-map.js <name> ['{"seedLand":3,"lakes":4}']
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generate, encodeMap } from '../shared/terrain.js';
import { arrange } from '../shared/lay.js';
import { MapStore, sharedMaps } from '../server/maps.js';
const [name, params] = process.argv.slice(2), store = new MapStore(join(dirname(fileURLToPath(import.meta.url)), '..', 'maps'), undefined, sharedMaps(join(dirname(fileURLToPath(import.meta.url)), '..')));
const m = generate(params ? JSON.parse(params) : {}, console.log), missing = arrange(m, m.meta.params); store.save(name, encodeMap(m)); console.log(`maps/custom/${name}.g3map`, m.meta.made, m.houses?.list.length, 'houses', missing.length ? `missing: ${missing.join(', ')}` : '');
