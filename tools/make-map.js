// Makes a map without the editor:  node tools/make-map.js <name> ['{"seedLand":3,"lakes":4}']
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generate, encodeMap } from '../shared/terrain.js';
import { MapStore } from '../server/maps.js';
const [name, params] = process.argv.slice(2), store = new MapStore(join(dirname(fileURLToPath(import.meta.url)), '..', 'maps'));
const m = generate(params ? JSON.parse(params) : {}, console.log); store.save(name, encodeMap(m)); console.log(`maps/custom/${name}.g3map`, m.meta.made);
