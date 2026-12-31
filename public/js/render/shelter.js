// Where it is dry: how high the houses reach over each place round the camera, drawn from straight above into a small picture
// that rain and snow look up (rain.js). It is made from what is drawn of the houses, so it rains in where a roof is broken.
// Only while something falls and a house is near, and only when the camera has moved on or a house was hit.
import * as THREE from 'three';

const SIZE = 192, HALF = 19, MOVE = 4, NEAR = 24;   // points across; metres to each side; how far the camera goes before it is made anew (HALF - MOVE must reach as far as the drops, rain.js)
export const SHELTER = `
uniform sampler2D roofs; uniform vec4 roofsAt;
float roofOver(vec2 p){ vec2 q = (p - roofsAt.xy) / (roofsAt.z * 2.) + .5; if (roofsAt.z < 1. || q.x < 0. || q.y < 0. || q.x > 1. || q.y > 1.) return -1e4; vec4 h = textureLod(roofs, q, 0.); return h.a < .5 ? -1e4 : h.r + roofsAt.w; }`;
export class Shelter {
  constructor() {
    this.target = new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }); this.uniforms = { roofs: { value: this.target.texture }, roofsAt: { value: new THREE.Vector4(0, 0, 0, 0) } };
    this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false; this.eye = new THREE.OrthographicCamera(-HALF, HALF, HALF, -HALF, 1, 400); this.eye.up.set(0, 0, 1); this.base = { value: 0 }; this.old = new THREE.Color(); this.warm = false;
    this.mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { base: this.base }, vertexShader: 'uniform float base; varying float y; void main(){ vec4 w = modelMatrix * vec4(position, 1.); y = w.y - base; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: 'varying float y; void main(){ gl_FragColor = vec4(y, 0., 0., 1.); }' });
    this.pool = []; this.spare = new THREE.PlaneGeometry(0.01, 0.01); this.made = '';
  }
  // houses: Houses (houses.js); falls: whether anything does
  update(renderer, camera, houses, falls) {
    const { x, y, z } = camera.position, at = this.uniforms.roofsAt.value; if (this.warm && !(falls && houses.group.visible && (houses.list.some((v) => Math.hypot(v.h.x - x, v.h.z - z) < v.ball.radius + NEAR) || houses.ships?.some((s) => Math.hypot(s.h.x - x, s.h.z - z) < 92 + NEAR)))) { at.z = 0; this.made = ''; return; }
    if (this.made === `${houses.stamp}` && Math.max(Math.abs(x - at.x), Math.abs(z - at.y)) < MOVE && Math.abs(y - at.w) < 60) return; this.warm = true; this.made = `${houses.stamp}`; at.set(x, z, HALF, y); this.base.value = y;
    // (the picture's u runs with x and its v with z: seen from above with z upwards, x would run the other way)
    this.eye.position.set(x, y + 200, z); this.eye.lookAt(x, y, z); this.eye.updateMatrixWorld(); this.eye.projectionMatrix.makeOrthographic(HALF, -HALF, HALF, -HALF, 1, 400, this.eye.coordinateSystem, this.eye.reversedDepth); this.eye.projectionMatrixInverse.copy(this.eye.projectionMatrix).invert();
    let n = 0; const put = (g, matrix) => { let m = this.pool[n]; if (!m) { m = this.pool[n] = new THREE.Mesh(g, this.mat); m.matrixAutoUpdate = m.frustumCulled = false; this.scene.add(m); } m.geometry = g; m.visible = true; if (matrix) m.matrixWorld.copy(matrix); else m.matrixWorld.identity(); n++; }, back = [];
    put(this.spare, null); for (const [g, matrix, whole] of houses.roofs(x, z, HALF)) { put(g, matrix); if (whole) { const r = g.drawRange; back.push([r, r.start, r.count]); r.start = 0; r.count = Infinity; } } for (let i = n; i < this.pool.length; i++) this.pool[i].visible = false;
    const before = renderer.getRenderTarget(), alpha = renderer.getClearAlpha(); renderer.getClearColor(this.old); renderer.setClearColor(0, 0); renderer.setRenderTarget(this.target); renderer.render(this.scene, this.eye); renderer.setRenderTarget(before); renderer.setClearColor(this.old, alpha); for (const [r, a, b] of back) { r.start = a; r.count = b; }
  }
}
