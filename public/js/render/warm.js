// Everything the game may show is drawn once behind the loading screen, into a single point: its shaders are then ready
// and its pictures are with the graphics chip. Otherwise the first explosion, parachute or enemy stops the game for a moment.
import { warmRack } from './rack.js';
export function warm(renderer, scene, camera, draw) {
  const back = []; scene.traverse((o) => { if (o.isLight) return; back.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; });
  const { width, height } = renderer.domElement; renderer.setScissorTest(true); renderer.setScissor(0, 0, 1, 1); renderer.setViewport(0, 0, 1, 1);
  warmRack(scene, true); try { draw(); } finally { warmRack(scene, false); renderer.setScissorTest(false); const p = renderer.getPixelRatio(); renderer.setViewport(0, 0, width / p, height / p); renderer.setScissor(0, 0, width / p, height / p); for (const [o, v, f] of back) { o.visible = v; o.frustumCulled = f; } }
}
