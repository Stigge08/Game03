// Temporary launch installation and tick-driven flight. Replace the two merged meshes with Workbench models when delivered.
import * as THREE from 'three';
import { CLOUDS } from './sparks.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { headquarters, RESORT, FLIGHT, IMPACT } from '/shared/last-resort.js';
import { heightAt } from '/shared/terrain.js';
import { TICK_RATE } from '/shared/sim.js';

const up = new THREE.Vector3(0, 1, 0), tau = Math.PI * 2;
const steel = 0x343b37, olive = 0x666c4d, stripe = 0xe7a542;
const unit = v => Math.min(1, Math.max(0, v));
function assembly(rocket) {
  const parts = [];
  function add(g, color, x, y, z, turn = 0) {
    const a = new THREE.Color(color), rgb = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < rgb.length; i += 3) a.toArray(rgb, i);
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    parts.push(g.rotateY(turn).translate(x, y, z));
  }
  const drum = (top, bottom, h, y, color) => add(new THREE.CylinderGeometry(top, bottom, h, 20), color, 0, y, 0);
  const box = (w, h, d, ...args) => add(new THREE.BoxGeometry(w, h, d), ...args);
  if (rocket) {
    drum(1.05, 0.8, 1.5, 0.75, steel);
    drum(1.65, 1.8, 11, 6.8, olive);
    drum(1.5, 1.65, 8, 16.3, 0xb5b39a);
    drum(1.3, 1.5, 2, 21.3, olive);
    drum(0.06, 1.3, 5.2, 24.9, 0x282e2e);
    for (const y of [2, 5, 11.9, 12.35, 19.7, 20.25]) {
      const r = y < 6 ? 1.82 : y < 13 ? 1.69 : 1.55;
      drum(r, r, 0.22, y, y === 12.35 || y === 19.7 ? stripe : steel);
    }
    for (let k = 0; k < 4; k++) {
      const a = k * tau / 4;
      box(0.16, 3.8, 1.5, steel, Math.sin(a) * 2.2, 3.5, Math.cos(a) * 2.2, a);
    }
  } else {
    drum(5.5, 6, 2, -0.5, 0x777770);
    drum(3.2, 3.5, 0.6, 0.8, steel);
    for (let i = 0; i < 16; i++) {
      const a = i * tau / 16;
      box(1.1, 0.06, 0.3, stripe, 4.7 * Math.sin(a), 0.54, 4.7 * Math.cos(a), a);
    }
    for (const x of [-1, 1]) box(0.35, 22, 0.6, steel, x, 11, -4);
    for (let i = 0; i < 10; i++) {
      add(new THREE.BoxGeometry(0.23, 3, 0.28).rotateZ(i % 2 ? 0.75 : -0.75), olive, 0, 1.6 + i * 2.1, -4);
    }
    for (const y of [8, 16, 22]) box(2.8, 0.35, 3, steel, 0, y, -3.4);
    box(0.48, 0.6, 0.48, 0xff4b21, 1, 22.5, -4);
  }
  return new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }));
}

// Use the same tiled smoke noise as the battlefield particles. Light and distort the billows in three dimensions.
function billows() {
  const shape = new THREE.IcosahedronGeometry(1, 3), pos = shape.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const scale = 1 + 0.13 * Math.sin(x * 7 + y * 4) * Math.sin(z * 8 - y * 3) + 0.06 * Math.cos(11 * (x + y + z));
    pos.setXYZ(i, x * scale, y * scale, z * scale);
  }
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, transparent: true, depthWrite: false });
  mat.onBeforeCompile = shader => {
    shader.uniforms.resortClouds = { value: CLOUDS };
    shader.vertexShader = 'varying vec3 plume;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nplume = position + 0.05 * instanceMatrix[3].xyz;');
    shader.fragmentShader = 'uniform sampler2D resortClouds; varying vec3 plume;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec2 uvSmoke = plume.xy + plume.z * vec2(.37, .82);
      vec2 billowNoise = texture2D(resortClouds, uvSmoke * .65).rg;
      float cloud = billowNoise.r * .5 + billowNoise.g * .3 + texture2D(resortClouds, uvSmoke * 1.8).r * .2;
      float facing = max(0., dot(normalize(vNormal), normalize(vViewPosition)));
      diffuseColor.a = smoothstep(.19, .65, cloud) * smoothstep(.0, .66, facing);
      diffuseColor.rgb *= .25 + 1.55 * smoothstep(.3, .7, cloud);
    `);
  };
  return new THREE.InstancedMesh(shape, mat, 184);
}

export class LaunchSites {
  constructor(scene) {
    this.root = new THREE.Group();
    scene.add(this.root);
    const tower = assembly(false), missile = assembly(true);
    this.sites = [0, 1].map(() => {
      const a = tower.clone(), b = missile.clone();
      this.root.add(a, b);
      return { tower: a, missile: b };
    });
  }
  place(map, bases) {
    this.root.visible = !!bases;
    if (!bases) return;
    this.sites.forEach(({ tower, missile }, i) => {
      tower.position.copy(headquarters(map, bases[i], true));
      missile.position.copy(tower.position).y += 1.1;
      missile.quaternion.identity();
      tower.visible = missile.visible = true;
    });
  }
  // Testing only. A small lateral offset avoids a straight overhead pass and keeps the horizon stable.
  track(camera, age) {
    const from = this.path.v0, to = this.target, dx = from.x - to.x, dz = from.z - to.z;
    const span = Math.hypot(dx, dz) || 1, offset = Math.min(95, span * 0.16);
    const x = -dz / span * offset, z = dx / span * offset;
    const y = Math.max(heightAt(this.map, 0, 0), heightAt(this.map, x, z), from.y, to.y) + 52;
    const q = age < 0 ? this.sites[1].missile.position : to;
    const rise = age < 0 ? 14 : 14 + 105 * (1 - Math.exp(-age * 0.35));
    camera.position.set(x, y, z);
    camera.lookAt(q.x, q.y + rise, q.z);
    camera.updateMatrixWorld();
  }
  effects() {
    const smoke = billows();
    smoke.frustumCulled = false;
    smoke.renderOrder = 3;   // after the transparent ocean, including its horizon
    const fire = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshBasicMaterial({ color: 0xffdb70, fog: false }));
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.95, 1, 80), new THREE.MeshBasicMaterial({
      color: 0xffe6c6, transparent: true, depthWrite: false, side: THREE.DoubleSide
    }));
    ring.rotation.x = -Math.PI / 2;
    const fx = new THREE.Group();
    fx.add(smoke, fire, ring);
    this.root.add(fx);
    Object.assign(this, { fx, smoke, fire, ring, dummy: new THREE.Object3D(), tint: new THREE.Color() });
  }
  scorch(map) {
    const { target } = this, width = RESORT.radius * 2;
    const geo = new THREE.PlaneGeometry(width, width, 64, 64).rotateX(-Math.PI / 2);
    const pos = geo.attributes.position, color = [];
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), distance = Math.hypot(x, z);
      const n = Math.sin(i * 83.3) * Math.cos(i * 3.8);
      const alpha = unit((RESORT.radius - distance + 6 * n) / 40);
      color.push(0.035 + 0.02 * n, 0.022, 0.018, alpha * 0.91);
      pos.setY(i, heightAt(map, target.x + x, target.z + z) + 0.14);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(color, 4));
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });
    this.mark = new THREE.Mesh(geo, mat);
    this.mark.position.set(target.x, 0, target.z);
    this.root.add(this.mark);
  }
  update(map, battle, tick) {
    const p = battle?.push, r = p?.resort;
    this.root.visible = !!p;
    if (!p) { this.began = null; return; }
    if (this.map !== map || this.began !== p.began || this.side !== p.side) {
      if (this.mark) {
        this.mark.removeFromParent();
        this.mark.geometry.dispose();
        this.mark.material.dispose();
        this.mark = null;
      }
      this.place(map, battle.bases);
      this.map = map;
      this.began = p.began;
      this.side = p.side;
      this.target = new THREE.Vector3().copy(headquarters(map, battle.bases[p.side - 1]));
      const origin = this.sites[2 - p.side].missile.position.clone();
      const high = Math.max(origin.y, this.target.y) + 360;
      this.path = new THREE.CubicBezierCurve3(origin, origin.clone().setY(high), this.target.clone().setY(high), this.target);
    }
    if (this.fx) this.fx.visible = false;
    if (p.turn || battle.winner) return;
    if (r?.phase !== FLIGHT && r?.phase !== IMPACT) return;
    const age = (tick - r.at) / TICK_RATE, t = unit(1 + age / RESORT.flight);
    const { missile } = this.sites[2 - p.side], enemy = this.sites[p.side - 1];
    missile.visible = age < 0;
    enemy.missile.visible = enemy.tower.visible = age < 0;
    if (age >= 0 && !this.mark) this.scorch(map);
    if (age >= RESORT.smoke) return;
    if (!this.fx) this.effects();
    const { smoke, fire, ring, fx, dummy, tint, path, target } = this;
    fx.visible = true;
    ring.visible = age >= 0 && age < 4;
    let count = 0;
    const puff = (x, y, z, radius, warmth, k) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(k, age * 0.09 + k, k * 0.47);
      dummy.scale.setScalar(radius);
      dummy.updateMatrix();
      smoke.setMatrixAt(count, dummy.matrix);
      tint.setRGB(0.12 + 1.6 * warmth, 0.115 + 0.38 * warmth, 0.11 + 0.03 * warmth).multiplyScalar(0.8 + 0.25 * Math.sin(k));
      smoke.setColorAt(count++, tint);
    };
    if (age < 0) {
      path.getPoint(t * t, missile.position);
      const dir = path.getTangent(t * t);
      missile.quaternion.setFromUnitVectors(up, dir);
      fire.visible = true;
      fire.position.copy(missile.position).addScaledVector(dir, -4);
      fire.quaternion.copy(missile.quaternion);
      fire.scale.set(1.4, 6 + Math.sin(age * 50), 1.4);
      for (let i = 1; i <= 105; i++) {
        const f = i / 106, u = t - f * 0.48;
        if (u < 0) break;
        const v = path.getPoint(u * u);
        puff(v.x + f * 4 * Math.sin(i), v.y + f * 8, v.z + f * 4 * Math.cos(i), 2 + f * 9, Math.exp(-f * 24), i);
      }
    } else {
      fire.visible = age < 6;
      fire.position.copy(target);
      fire.quaternion.identity();
      fire.scale.setScalar(100 * unit(age * 2) * unit(1 - age / 6));
      ring.position.copy(target).y += 3;
      ring.scale.setScalar(age * 125);
      ring.material.opacity = 0.8 * unit(1 - age / 4);
      const grow = 1 - Math.exp(-age * 0.24), fade = unit((RESORT.smoke - age) / 30);
      for (let i = 0; i < 180; i++) {
        const a = i * 2.39996 + age * 0.025, cap = i < 108, dust = i >= 152;
        const f = cap ? Math.sqrt(i / 108) : (i - 108) / 44;
        const radius = dust ? 115 + 18 * Math.sin(i) : cap ? f * 108 : 10 + 9 * Math.sin(i);
        const y = dust ? 5 : cap ? 260 - f * f * 40 + Math.sin(i * 5) * 12 : f * 230;
        if (dust && age >= 24) break;
        const size = dust ? (35 + 12 * Math.cos(i)) * unit(1 - age / 24) : cap ? 33 + 11 * Math.cos(i) : 25 + f * 13;
        const d = radius * grow;
        puff(target.x + Math.cos(a) * d, target.y + grow * y, target.z + Math.sin(a) * d,
          size * grow * fade, Math.exp(-age / 5) * (0.45 + 0.45 * Math.sin(i * 35)), i);
      }
    }
    smoke.count = count;
    smoke.instanceMatrix.needsUpdate = true;
    if (smoke.instanceColor) smoke.instanceColor.needsUpdate = true;
  }
}
