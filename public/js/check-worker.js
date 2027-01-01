// Looks a map over while one works on it, off the page's own thread: is it too heavy, and do they all get where they are to go
import { decodeMap } from '/shared/terrain.js';
import { weigh } from '/shared/weight.js';
import { routes } from '/shared/routes.js';
onmessage = ({ data: { id, bytes } }) => { const map = decodeMap(bytes); postMessage({ id, weight: weigh(map) }); const q = routes(map); postMessage({ id, routes: q }); };
