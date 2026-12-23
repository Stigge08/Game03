// Where sliding tyres tear up the ground: strips laid over the land behind each wheel, all of them one draw call. Like the
// scorched patches they darken what is under them, so they are right in any light. The oldest fade as new ones are laid.
import * as THREE from 'three';
import { heightAt } from '/shared/terrain.js';

const PIECES = 1500, WIDE = 0.17;
export class Skidmarks {
  constructor(group) {
    const g = new THREE.BufferGeometry(), idx = [], at = new Float32Array(PIECES * 12); for (let k = 0; k < PIECES; k++) { const q = k * 4; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); for (let i = 0; i < 4; i++) { at[(q + i) * 3] = i % 2 ? 1 : -1; at[(q + i) * 3 + 1] = k; } }
    this.p = new THREE.BufferAttribute(new Float32Array(PIECES * 12), 3).setUsage(THREE.DynamicDrawUsage); this.at = new THREE.BufferAttribute(at, 3).setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', this.p); g.setAttribute('at', this.at); g.setIndex(idx); this.head = { value: 0 }; this.next = 0;   // at: across the strip, which piece, how deep
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, side: THREE.DoubleSide, uniforms: { head: this.head },
      vertexShader: `attribute vec3 at; uniform float head; varying vec2 vAt; varying float vDark; void main(){ vec4 v = modelViewMatrix * vec4(position, 1.); vAt = vec2(at.x, position.x * 1.7 + position.z * 2.3); vDark = at.z * smoothstep(0., 200., mod(at.y - head, ${PIECES}.)) * (1. - smoothstep(70., 120., -v.z)); gl_Position = projectionMatrix * v; }`,
      fragmentShader: 'varying vec2 vAt; varying float vDark; void main(){ float rough = .5 + .25 * sin(vAt.y * 9.) + .25 * sin(vAt.y * 23. + vAt.x * 4.), k = vDark * smoothstep(1., .45 + .3 * rough, abs(vAt.x)) * (.72 + .28 * rough); if (k < .01) discard; gl_FragColor = vec4(mix(vec3(1.), vec3(.4, .31, .23), k), 1.); }' }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.mesh.visible = false; group.add(this.mesh);
  }
  clear() { this.p.array.fill(0); this.p.clearUpdateRanges(); this.p.needsUpdate = true; this.next = this.head.value = 0; this.mesh.visible = false; }
  // On from where this wheel was. last: what this gave back the last time (null: a new strip); vx, vz: the way it moves; k: how deep, 0..1
  lay(map, last, x, z, vx, vz, k) {
    const l = last ? Math.hypot(x - last.x, z - last.z) : 0; if (last && l < 0.26) return last; const v = Math.hypot(vx, vz) || 1, a = -vz / v * WIDE, b = vx / v * WIDE, now = { x, z, a, b, k: last ? k : 0 }; if (!last || l > 2) return { ...now, k: 0 };
    const q = this.next * 4, put = (i, X, Z, d) => { this.p.setXYZ(q + i, X, heightAt(map, X, Z) + 0.025, Z); this.at.setZ(q + i, d); };
    put(0, last.x - last.a, last.z - last.b, last.k); put(1, last.x + last.a, last.z + last.b, last.k); put(2, x - a, z - b, k); put(3, x + a, z + b, k); for (const t of [this.p, this.at]) { t.addUpdateRange(q * 3, 12); t.needsUpdate = true; }
    this.next = this.head.value = (this.next + 1) % PIECES; this.mesh.visible = true; return now;
  }
}
