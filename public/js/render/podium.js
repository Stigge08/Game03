// A separate portrait pose, as in Gridline f28df3a main.js portraitSoldier.
// Warm the rig once. Only live podium cards retain their rig after the first frame.
import * as THREE from 'three';
import { newSoldier } from '/shared/sim.js';
import { SoldierView } from './soldier.js';

export function portrait(renderer, assets, map, team, { kit, weapon = 1, helmet }, place = 0) {
  const scene = new THREE.Scene(), view = new SoldierView(assets, scene);
  // Game03 lighting shaders use the world-space view ray supplied by USE_FOG.
  scene.fog = new THREE.Fog(0x293d48, 20, 40);
  const camera = new THREE.PerspectiveCamera(26, 1, .1, 10);
  camera.position.set(place === 2 ? -.52 : .52, 1.44, place === 1 ? 2.65 : 2.85);
  camera.lookAt(0, 1.28, 0);
  const key = new THREE.DirectionalLight(0xffe6c6, 3.35), rim = new THREE.DirectionalLight(place === 1 ? 0xffc66b : 0xbdeaff, 5.2);
  key.position.set(-2,3,3);
  rim.position.set(place === 2 ? -2 : 2,1.8,-2);
  scene.add(key, rim, new THREE.HemisphereLight(0xd4eaff,0x806848,1.5));
  const size = 320, target = new THREE.WebGLRenderTarget(size,size);
  target.texture.colorSpace = THREE.SRGBColorSpace;
  const s = newSoldier(kit);
  const yaw = place === 2 ? .18 : -.18;
  Object.assign(s, { team, weapon, helmet:helmet ?? s.helmet, yaw, aimYaw:yaw });
  view.wear(team, kit);
  view.helm(s);
  for (let i=0; i<10+place*3; i++) view.update(s,.05,map,camera.position);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d'), data = ctx.createImageData(size,size);
  const pixels = new Uint8Array(size*size*4), color = new THREE.Color();
  let disposed = false, pending = false, last = 0, failed = false;
  function paint() {
    if (disposed) return;
    for (let y=0; y<size; y++) data.data.set(pixels.subarray(y*size*4,(y+1)*size*4),(size-y-1)*size*4);
    ctx.putImageData(data,0,0);
  }
  function draw(now) {
    if (disposed || failed || pending) return;
    if (now) view.update(s, Math.min(.12,(now-last)/1000),map,camera.position);
    last = now;
    view.group.position.set(0,0,0);
    const previous = renderer.getRenderTarget(), alpha = renderer.getClearAlpha();
    renderer.getClearColor(color);
    try {
      renderer.setRenderTarget(target);
      renderer.setClearColor(0,0);
      renderer.clear();
      renderer.render(scene,camera);
      if (!now) {
        // The archive needs a complete still immediately.
        renderer.readRenderTargetPixels(target,0,0,size,size,pixels);
        paint();
      } else {
        pending = true;
        renderer.readRenderTargetPixelsAsync(target,0,0,size,size,pixels)
          .then(paint).catch(() => { failed = true; }).finally(() => { pending = false; });
      }
    } finally {
      renderer.setRenderTarget(previous);
      renderer.setClearColor(color,alpha);
    }
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    target.dispose();
    view.dispose();
    view.skeleton.dispose();
    scene.traverse((o) => { if (o.isInstancedMesh) o.dispose(); });
  }
  try { draw(0); } catch (error) { dispose(); throw error; }
  return { canvas, draw, dispose };
}
