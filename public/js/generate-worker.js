// New land and what stands on it, off the page's own thread. land: heights and water to use as they are, in place of new land. draw: a small
// picture of it too, and where no base on land fits, other land is tried (the six to choose from, editor-random.js)
import { cleanParams, decodeMap, encodeMap, generate, quantize } from '/shared/terrain.js';
import { arrange } from '/shared/lay.js';
import { unpackHouses, raise } from '/shared/houses.js';
import { modesOf } from '/shared/modes.js';
import { sketch } from '/js/sketch.js';
onmessage = ({ data: { id, params, keep = {}, land, bare, look, draw } }) => {
  const say = (text) => postMessage({ id, text }); if (keep.houses) keep.houses = keep.houses.length ? unpackHouses(keep.houses).map(raise) : []; let m, ground, missing, lacks;
  for (let t = 0; t < (draw ? 3 : 1); t++) {
    if (t) { const more = (k) => (params[k] + 7919 * t) % 1000000; params = { ...params, seedPlace: more('seedPlace'), ...(land || draw.fixed ? {} : { seedLand: more('seedLand'), seedSea: more('seedSea') }) }; }
    m = land ? decodeMap(land) : generate(params, say); if (land) m.meta.params = cleanParams(params); quantize(m); if (draw) { delete m.meta.look; if (look) m.meta.look = look; } ground = bare ? bare.slice() : m.h.slice(); say('Placing bases, flags and villages'); missing = arrange(m, m.meta.params, { ...keep }, ground); lacks = modesOf(m).flatMap((q) => q.lacks.map((l) => l.text)); if (!lacks.length) break;
  }
  const bytes = encodeMap(m), picture = draw && sketch(m, draw.size); postMessage({ id, bytes, bare: ground, missing, placed: !!land, lacks, picture }, [bytes.buffer, ground.buffer, ...(picture ? [picture.buffer] : [])]);
};
