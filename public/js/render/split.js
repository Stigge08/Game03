// One shared scene and shadow map. The first pass clears the entire canvas.
// Disjoint viewports let the second pass keep both colour and depth.
export function renderPair(renderer, scene, first, second, layout, width, height, beforeSecond) {
  const horizontal = layout === 'horizontal';
  const w = horizontal ? width : width / 2, h = horizontal ? height / 2 : height;
  const { autoClear, shadowMap, info } = renderer, shadows = shadowMap.autoUpdate;
  const updateWorld = scene.matrixWorldAutoUpdate;
  try {
    renderer.setViewport(0, height - h, w, h);
    renderer.render(scene, first);
    const { calls, triangles } = info.render;
    renderer.autoClear = shadowMap.autoUpdate = false;
    renderer.setViewport(width - w, 0, w, h);
    beforeSecond?.();
    // The guest pass changes visibility and fog only. Three already traversed
    // the whole scene (including hidden objects) for the first camera.
    // The detached second camera and per-view render hooks still update.
    scene.matrixWorldAutoUpdate = false;
    renderer.render(scene, second);
    info.render.calls += calls;
    info.render.triangles += triangles;
  } finally {
    scene.matrixWorldAutoUpdate = updateWorld;
    renderer.autoClear = autoClear;
    shadowMap.autoUpdate = shadows;
    renderer.setViewport(0, 0, width, height);
  }
}
