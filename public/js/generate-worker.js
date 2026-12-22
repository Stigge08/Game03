import { generate, encodeMap } from '/shared/terrain.js';
onmessage = (e) => { const b = encodeMap(generate(e.data.params, (text) => postMessage({ id: e.data.id, text }))); postMessage({ id: e.data.id, bytes: b }, [b.buffer]); };
