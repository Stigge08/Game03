// A weapon's side view as a white shape for the HUD, drawn from its own model: a new model brings its own icon.
import * as THREE from 'three';

export function weaponIcon(renderer, model, w = 96, h = 40) {
  const K = 4, scene = new THREE.Scene(), o = model.clone(true), flat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, side: THREE.DoubleSide });
  o.position.set(0, 0, 0); o.quaternion.identity(); o.traverse((q) => { if (q.isMesh) { q.material = flat; q.castShadow = false; } }); scene.add(o); o.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(o), c = b.getCenter(new THREE.Vector3()), d = b.getSize(new THREE.Vector3()), long = d.x >= d.z, len = Math.max(d.x, d.z), half = Math.max(len / 2, d.y / 2 * w / h) * 1.04;
  const cam = new THREE.OrthographicCamera(-half, half, half * h / w, -half * h / w, 0.01, 20); cam.position.copy(c).add(long ? new THREE.Vector3(0, 0, 5) : new THREE.Vector3(-5, 0, 0)); cam.lookAt(c);
  const rt = new THREE.WebGLRenderTarget(w * K, h * K), px = new Uint8Array(w * h * K * K * 4), was = { t: renderer.getRenderTarget(), a: renderer.getClearAlpha(), c: renderer.getClearColor(new THREE.Color()), s: renderer.shadowMap.enabled };
  renderer.shadowMap.enabled = false; renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(scene, cam); renderer.readRenderTargetPixels(rt, 0, 0, w * K, h * K, px);
  renderer.setRenderTarget(was.t); renderer.setClearColor(was.c, was.a); renderer.shadowMap.enabled = was.s; rt.dispose(); flat.dispose();
  const big = document.createElement('canvas'); big.width = w * K; big.height = h * K; const x = big.getContext('2d'), img = x.createImageData(w * K, h * K);
  for (let j = 0; j < h * K; j++) for (let i = 0; i < w * K; i++) { const a = (j * w * K + i) * 4, z = ((h * K - 1 - j) * w * K + i) * 4; img.data[z] = img.data[z + 1] = img.data[z + 2] = 255; img.data[z + 3] = px[a + 3]; }
  x.putImageData(img, 0, 0); const out = document.createElement('canvas'); out.width = w * 2; out.height = h * 2; const y = out.getContext('2d'); y.imageSmoothingQuality = 'high'; y.drawImage(big, 0, 0, w * 2, h * 2); return out;
}
