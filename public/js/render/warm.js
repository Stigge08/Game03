// Everything the game may show is drawn once behind the loading screen, into a single point: its shaders are then ready
// and its pictures are with the graphics chip. Otherwise the first explosion, parachute or enemy stops the game for a moment.
// A shader is not finished when it is compiled: the chip builds the rest at the first real draw. So whatever has nothing in it
// yet (no rain, no sparks, no bullet holes) draws one of its pieces here; with none, the first storm stopped the game for a moment.
// Twice, since three.js draws the shadows before it has counted the lights, and a shadow's shader goes by that count: after the
// first picture alone, each of them was made anew when its first shadow fell in the match.
import { warmRack } from './rack.js';
// gives what is empty one piece to draw; returns what puts it back
export function fill(o) {
  const g = o.geometry, back = []; if (!g) return back; const one = (t, k, n) => { if (t[k] === 0) { t[k] = n; back.push(() => { t[k] = 0; }); } };
  if (o.isInstancedMesh) one(o, 'count', 1); if (g.isInstancedBufferGeometry) one(g, 'instanceCount', 1); one(g.drawRange, 'count', 6); return back;
}
export function warm(renderer, scene, camera, draw) {
  const back = [], empty = []; scene.traverse((o) => { if (o.isLight) return; empty.push(...fill(o)); back.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; });
  const { width, height } = renderer.domElement; renderer.setScissorTest(true); renderer.setScissor(0, 0, 1, 1); renderer.setViewport(0, 0, 1, 1);
  warmRack(scene, true); try { draw(); draw(); } finally { warmRack(scene, false); for (const f of empty) f(); renderer.setScissorTest(false); const p = renderer.getPixelRatio(); renderer.setViewport(0, 0, width / p, height / p); renderer.setScissor(0, 0, width / p, height / p); for (const [o, v, f] of back) { o.visible = v; o.frustumCulled = f; } }
}
