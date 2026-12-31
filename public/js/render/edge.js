// What lies beyond the edge of the map: the land goes on mirrored, and at the sides where the sea is open (shared/sea.js) only
// sea. Land, woods and the water's mirror all ask here, so that they agree.
import * as THREE from 'three';
import { heightAt } from '../../../shared/terrain.js';
const fold = (v, H) => { v = Math.abs(((v + H) % (4 * H) + 4 * H) % (4 * H)); return (v > 2 * H ? 4 * H - v : v) - H; };
// may a thing at the edge be seen mirrored on that side? (+x: 1, -x: 2, +z: 4, -z: 8)
export const mirrors = (map, side) => !((map.meta.sea?.open || 0) & side);
const along = (v, H, map, more, less) => (mirrors(map, v > 0 ? more : less) ? fold(v, H) : Math.max(-H, Math.min(H, v)));
export function edgeAt(map, x, z) { const H = map.half; return heightAt(map, along(x, H, map, 1, 2), along(z, H, map, 4, 8)) * (1 + Math.max(0, Math.max(Math.abs(x), Math.abs(z)) - H) / H * 0.25); }
// the way to the open sea as [x, z], [0, 0] with sea all round, or null on a map without one
export function seaward(map) { const s = map.meta.sea; if (!s) return null; const o = s.open, x = (o & 1 ? 1 : 0) - (o & 2 ? 1 : 0), z = (o & 4 ? 1 : 0) - (o & 8 ? 1 : 0), l = Math.hypot(x, z); return l ? [x / l, z / l] : [0, 0]; }
// how a picture of the whole map is read beyond its edge: mirrored as the land is, and at an open side as it is at the edge
export function wraps(t, map) { const o = map.meta.sea?.open || 0; t.wrapS = o & 3 ? THREE.ClampToEdgeWrapping : THREE.MirroredRepeatWrapping; t.wrapT = o & 12 ? THREE.ClampToEdgeWrapping : THREE.MirroredRepeatWrapping; }
