// The flags that are fought over: a pole with a cloth that hangs in still air and flies in wind, in the colour of who
// holds it as we see it (blue: us, red: them, white: nobody), as high as they hold it, and the edge of its ground.
import * as THREE from 'three';
import { heightAt } from '/shared/terrain.js';
import { ZONE } from '/shared/battle.js';
import { SHADE, lit } from './light.js';

const TALL = 6.4, COLOUR = { us: new THREE.Color(0.05, 0.17, 0.5), them: new THREE.Color(0.5, 0.045, 0.03), '': new THREE.Color(0.62, 0.62, 0.58) };
export class Flags {
  constructor(scene) { this.scene = scene; this.list = []; this.pole = new THREE.CylinderGeometry(0.035, 0.05, TALL, 10).translate(0, TALL / 2, 0); this.knob = new THREE.SphereGeometry(0.075, 12, 8).translate(0, TALL + 0.04, 0); this.foot = new THREE.CylinderGeometry(0.34, 0.42, 0.3, 14).translate(0, 0.1, 0); this.cloth = new THREE.PlaneGeometry(1.9, 1.2, 16, 5).translate(0.95, 0, 0); this.steel = lit(new THREE.MeshStandardMaterial({ color: 0x8b8f8c, roughness: 0.45, metalness: 0.5 }), { tag: 'pole' }); this.stone = lit(new THREE.MeshStandardMaterial({ color: 0x77746c, roughness: 0.95 }), { tag: 'pole' }); }
  make() {
    const g = new THREE.Group(), add = (geo, m) => { const o = new THREE.Mesh(geo, m); o.castShadow = o.receiveShadow = true; g.add(o); return o; }; add(this.pole, this.steel); add(this.knob, this.steel); add(this.foot, this.stone); const seed = { value: Math.random() * 50 }, m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, color: COLOUR[''].clone() });
    // it streams from the pole with the wind (0: it hangs), in waves that grow towards the free edge
    m.onBeforeCompile = (s) => { s.uniforms.seed = seed; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float seed; varying float vFold;').replace('#include <beginnormal_vertex>', `float along = position.x / 1.9, air = clamp(gale * 1.25 + .16 + .1 * sin(clock * .7 + seed), 0., 1.), t = clock * (3.5 + 5. * gale) + seed, w = sin(along * 7.5 - t + position.y * .9) * .15 + sin(along * 13. - t * 1.7) * .045, slope = cos(along * 7.5 - t + position.y * .9) * .15 * 3.9 * along; vec3 objectNormal = normalize(vec3(-slope, 0., 1.)); vFold = w * along;`)
      .replace('#include <begin_vertex>', 'float hang = (1. - air) * 1.25 * along; vec3 transformed = vec3(position.x * cos(hang), position.y - 1.9 * along * sin(hang) * .82, w * along * (.35 + .65 * air));').replace('void main() {', 'void main() {'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFold;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 1. + vFold * 1.6;'); };
    lit(m, { tag: 'flag' }); const cloth = add(this.cloth, m); cloth.rotation.y = -Math.atan2(0.55, 0.83); cloth.castShadow = false;
    // the edge of the ground that counts: small posts
    const ring = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 0.55, 0.09).translate(0, 0.2, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }), 20); ring.frustumCulled = false; g.add(ring); this.scene.add(g); return { g, cloth, ring, m, up: 0 };
  }
  // flags: from the battle; team: ours
  update(flags, team, map, dt) {
    while (this.list.length < flags.length) this.list.push(this.make()); while (this.list.length > flags.length) { const q = this.list.pop(); this.scene.remove(q.g); q.m.dispose(); q.ring.dispose(); }
    flags.forEach((f, i) => {
      const q = this.list[i], y = f.deck ?? heightAt(map, f.x, f.z), at = `${f.x},${f.z},${y}`; if (q.at !== at) { q.at = at; q.g.position.set(f.x, y, f.z); const M = new THREE.Matrix4(); for (let k = 0; k < 20; k++) { const a = k / 20 * Math.PI * 2, x = Math.sin(a) * ZONE, z = Math.cos(a) * ZONE; q.ring.setMatrixAt(k, M.makeTranslation(x, f.deck ? 0 : heightAt(map, f.x + x, f.z + z) - y, z)); } q.ring.instanceMatrix.needsUpdate = true; }
      const holder = f.owner || (f.hold > 0 ? 2 : f.hold < 0 ? 1 : 0), own = !f.owner ? '' : f.owner === team ? 'us' : 'them', to = holder ? Math.abs(f.hold) / 100 : f.owner ? 1 : 0; q.m.color.lerp(COLOUR[own], 1 - Math.exp(-dt * 5)); q.ring.material.color.copy(COLOUR[own]).multiplyScalar(1.5 * (0.15 + 0.85 * SHADE.bright.value.x)); q.up += (to - q.up) * (1 - Math.exp(-dt * 4)); q.cloth.position.y = 1.5 + (TALL - 2.2) * q.up;
    });
  }
}
