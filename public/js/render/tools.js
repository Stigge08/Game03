// The binoculars and the flare gun, made in code until the workbench has models of them. Both look along +z.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lit } from './light.js';

const tube = (r, s, z0, z1, x, y = 0) => new THREE.CylinderGeometry(s, r, z1 - z0, 16).rotateX(Math.PI / 2).translate(x, y, (z0 + z1) / 2), box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z); let made = null;
function make() {
  if (made) return made; const rubber = lit(new THREE.MeshStandardMaterial({ color: 0x23261f, roughness: 0.85 }), { rim: true }), lens = lit(new THREE.MeshStandardMaterial({ color: 0x2a1420, roughness: 0.06, metalness: 0.85 })), steel = lit(new THREE.MeshStandardMaterial({ color: 0x33352f, roughness: 0.45, metalness: 0.6 }), { rim: true }), orange = lit(new THREE.MeshStandardMaterial({ color: 0xc4511a, roughness: 0.6 }), { rim: true });
  const half = (k) => [tube(0.017, 0.016, -0.06, -0.028, 0.032 * k), tube(0.021, 0.027, -0.028, 0.0, 0.034 * k), box(0.042, 0.05, 0.05, 0.036 * k, -0.002, 0.01), tube(0.025, 0.029, 0.03, 0.085, 0.045 * k), tube(0.031, 0.031, 0.08, 0.092, 0.045 * k)];
  return (made = { glass: [[mergeGeometries([...half(1), ...half(-1), box(0.05, 0.022, 0.04, 0, 0.004, 0.012), tube(0.009, 0.009, -0.02, 0.05, 0, 0.018)]), rubber], [mergeGeometries([1, -1].flatMap((k) => [new THREE.CircleGeometry(0.026, 18).translate(0.045 * k, 0, 0.0925), new THREE.CircleGeometry(0.013, 14).rotateY(Math.PI).translate(0.032 * k, 0, -0.0605)])), lens]],
    gun: [[mergeGeometries([tube(0.0195, 0.0195, -0.01, 0.125, 0, 0.035), tube(0.0225, 0.0225, 0.11, 0.128, 0, 0.035), box(0.026, 0.034, 0.075, 0, 0.022, 0.012)]), steel], [mergeGeometries([box(0.027, 0.1, 0.036, 0, -0.032, -0.014).rotateX(0.2), box(0.006, 0.026, 0.004, 0, -0.008, 0.045), box(0.008, 0.004, 0.034, 0, -0.022, 0.03)]), orange]] });
}
const build = (parts) => { const g = new THREE.Group(); for (const [geo, m] of parts) { const o = new THREE.Mesh(geo, m); o.castShadow = true; g.add(o); } return g; };
export const glasses = () => build(make().glass), flareGun = () => build(make().gun);
