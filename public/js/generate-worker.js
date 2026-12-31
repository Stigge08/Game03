// New land and what stands on it, off the page's own thread. land: heights and water to use as they are, in place of new land
import { cleanParams, decodeMap, encodeMap, generate, quantize } from '/shared/terrain.js';
import { arrange } from '/shared/lay.js';
import { unpackHouses, raise } from '/shared/houses.js';
onmessage = ({ data: { id, params, keep = {}, land, bare } }) => {
  const say = (text) => postMessage({ id, text }), m = land ? decodeMap(land) : generate(params, say); if (land) m.meta.params = cleanParams(params); quantize(m); const ground = bare || m.h.slice();
  say('Placing bases, flags and villages'); if (keep.houses) keep.houses = keep.houses.length ? unpackHouses(keep.houses).map(raise) : []; const missing = arrange(m, m.meta.params, keep, ground), bytes = encodeMap(m); postMessage({ id, bytes, bare: ground, missing, placed: !!land }, [bytes.buffer, ground.buffer]);
};
