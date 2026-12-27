// A separate portrait pose, as in Gridline f28df3a main.js portraitSoldier.
// Reuse the game's rig, class weapons and renderer. One portrait per frame,
// cached for the round so a class leader on the podium costs only one render.
import * as THREE from 'three';
import { newSoldier } from '/shared/sim.js';
import { SoldierView } from './soldier.js';

export function portrait(renderer, assets, map, team, kit) {
  const scene = new THREE.Scene(), view = new SoldierView(assets, scene);
  // Game03 lighting shaders use the world-space view ray supplied by USE_FOG.
  scene.fog = new THREE.Fog(0x293d48, 20, 40);
  const camera = new THREE.PerspectiveCamera(26, 1, .1, 10);
  camera.position.set(.56, 1.41, 2.85);
  camera.lookAt(0, 1.28, 0);
  const key = new THREE.DirectionalLight(0xffe6c6, 2.8), rim = new THREE.DirectionalLight(0xbdeaff, 4);
  key.position.set(-2,3,3);
  rim.position.set(1,2,-2);
  scene.add(key, rim, new THREE.HemisphereLight(0xd4eaff,0x806848,1.5));
  const size = 320, target = new THREE.WebGLRenderTarget(size,size);
  target.texture.colorSpace = THREE.SRGBColorSpace;
  const previous = renderer.getRenderTarget(), color = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
  try {
    view.wear(team, kit);
    const s = Object.assign(newSoldier(kit), { team, weapon: 1, yaw: -.2, aimYaw: -.2 });
    for (let i=0; i<10; i++) view.update(s, .05, map, camera.position);
    view.group.position.set(0,0,0);
    renderer.setRenderTarget(target);
    renderer.setClearColor(0,0);
    renderer.clear();
    renderer.render(scene,camera);
    const pixels = new Uint8Array(size*size*4);
    renderer.readRenderTargetPixels(target,0,0,size,size,pixels);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d'), data = ctx.createImageData(size,size);
    for (let y=0; y<size; y++) data.data.set(pixels.subarray(y*size*4,(y+1)*size*4),(size-y-1)*size*4);
    ctx.putImageData(data,0,0);
    return canvas;
  } finally {
    renderer.setRenderTarget(previous);
    renderer.setClearColor(color,alpha);
    target.dispose();
    view.dispose();
    view.skeleton.dispose();
    scene.traverse((o) => { if (o.isInstancedMesh) o.dispose(); });
  }
}
